import 'server-only';

import { Redis } from '@upstash/redis';

const callsBySession = new Map<string, { count: number; expiresAt: number }>();
const globalState = globalThis as unknown as { wearirlAiCalls?: { day: string; count: number } };
let redis: Redis | null | undefined;

export function positiveLimit(value: string | undefined, fallback: number, maximum: number): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? Math.min(parsed, maximum) : fallback;
}

function getRedis(): Redis | null {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  redis = url && token ? new Redis({ url, token }) : null;
  return redis;
}

export async function allowAiCall(sessionId: string): Promise<boolean> {
  const perSession = positiveLimit(process.env.AI_SESSION_CALL_LIMIT, 20, 1_000);
  const globalLimit = positiveLimit(process.env.AI_GLOBAL_CALL_LIMIT, 500, 1_000_000);
  const day = new Date().toISOString().slice(0, 10);
  const backend = getRedis();
  if (backend) {
    const sessionKey = `wearirl:ai:session:${day}:${sessionId}`;
    const globalKey = `wearirl:ai:global:${day}`;
    try {
      const [sessionCalls, totalCalls] = await Promise.all([backend.incr(sessionKey), backend.incr(globalKey)]);
      if (sessionCalls === 1) await backend.expire(sessionKey, 86_400);
      if (totalCalls === 1) await backend.expire(globalKey, 86_400);
      return sessionCalls <= perSession && totalCalls <= globalLimit;
    } catch {
      return false;
    }
  }

  // Development-only fallback. Production health reports Redis as degraded.
  if (process.env.NODE_ENV === 'production') return false;
  const now = Date.now();
  const current = callsBySession.get(sessionId);
  const sessionCalls = !current || current.expiresAt < now ? 0 : current.count;
  const global = globalState.wearirlAiCalls?.day === day ? globalState.wearirlAiCalls.count : 0;
  if (sessionCalls >= perSession || global >= globalLimit) return false;
  callsBySession.set(sessionId, { count: sessionCalls + 1, expiresAt: now + 86_400_000 });
  globalState.wearirlAiCalls = { day, count: global + 1 };
  return true;
}
