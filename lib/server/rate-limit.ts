import 'server-only';

import { Redis } from '@upstash/redis';

export interface RateLimitResult {
  allowed: boolean;
  retryAfter: number;
  backend: 'redis' | 'memory' | 'unavailable';
}

const globalStore = globalThis as unknown as { wearirlRateLimits?: Map<string, { count: number; expiresAt: number }> };
const memory = globalStore.wearirlRateLimits ?? new Map<string, { count: number; expiresAt: number }>();
globalStore.wearirlRateLimits = memory;
let redis: Redis | null | undefined;

function redisClient(): Redis | null {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  redis = url && token ? new Redis({ url, token }) : null;
  return redis;
}

export async function checkRateLimit(input: { scope: string; sessionHash: string; limit: number; windowSeconds: number; now?: number }): Promise<RateLimitResult> {
  const now = input.now ?? Date.now();
  const limit = Math.max(1, Math.min(10_000, Math.trunc(input.limit)));
  const windowSeconds = Math.max(1, Math.min(86_400, Math.trunc(input.windowSeconds)));
  const window = Math.floor(now / (windowSeconds * 1_000));
  const retryAfter = Math.max(1, Math.ceil(((window + 1) * windowSeconds * 1_000 - now) / 1_000));
  const key = `wearirl:rate:${input.scope}:${window}:${input.sessionHash}`;
  const backend = redisClient();

  if (backend) {
    try {
      const count = await backend.incr(key);
      if (count === 1) await backend.expire(key, windowSeconds + 1);
      return { allowed: count <= limit, retryAfter, backend: 'redis' };
    } catch {
      return { allowed: false, retryAfter, backend: 'unavailable' };
    }
  }
  if (process.env.NODE_ENV === 'production') return { allowed: false, retryAfter, backend: 'unavailable' };

  const existing = memory.get(key);
  const expiresAt = (window + 1) * windowSeconds * 1_000;
  const count = existing && existing.expiresAt > now ? existing.count + 1 : 1;
  memory.set(key, { count, expiresAt });
  if (memory.size > 10_000) for (const [candidate, value] of memory) if (value.expiresAt <= now) memory.delete(candidate);
  return { allowed: count <= limit, retryAfter, backend: 'memory' };
}

export function rateLimitResponse(result: RateLimitResult): Response | null {
  if (result.allowed) return null;
  const unavailable = result.backend === 'unavailable';
  return Response.json(
    { error: unavailable ? 'Request protection is temporarily unavailable.' : 'Too many requests. Try again shortly.', degraded: unavailable },
    { status: unavailable ? 503 : 429, headers: { 'cache-control': 'no-store', 'retry-after': String(result.retryAfter) } },
  );
}
