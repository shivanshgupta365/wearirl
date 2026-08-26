import 'server-only';

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Redis } from '@upstash/redis';
import type { CatalogItem } from '@/lib/look/types';
import { ServerConfigurationError, sessionHmacSecret } from '@/lib/server/config';

const TTL_SECONDS = 600;
const globalStore = globalThis as unknown as { wearirlImportTokens?: Map<string, { item: CatalogItem; expiresAt: number }> };
const memory = globalStore.wearirlImportTokens ?? new Map<string, { item: CatalogItem; expiresAt: number }>();
globalStore.wearirlImportTokens = memory;

function redisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? new Redis({ url, token }) : null;
}

function sign(value: string): string {
  return createHmac('sha256', sessionHmacSecret()).update(value).digest('base64url');
}

export async function issueImportToken(item: CatalogItem): Promise<string> {
  const nonce = randomBytes(24).toString('base64url');
  const expiresAt = Date.now() + TTL_SECONDS * 1000;
  const payload = Buffer.from(JSON.stringify({ nonce, expiresAt })).toString('base64url');
  const signature = sign(payload);
  const backend = redisClient();
  if (backend) await backend.set(`wearirl:import:${nonce}`, item, { ex: TTL_SECONDS });
  else if (process.env.NODE_ENV === 'production') throw new ServerConfigurationError('Redis is required for production import tokens.');
  else {
    if (memory.size > 1_000) for (const [candidate, value] of memory) if (value.expiresAt < Date.now()) memory.delete(candidate);
    memory.set(nonce, { item, expiresAt });
  }
  return `${payload}.${signature}`;
}

export async function consumeImportToken(token: string): Promise<CatalogItem | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature) return null;
  const expected = sign(payload);
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  let decoded: { nonce: string; expiresAt: number };
  try { decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { nonce: string; expiresAt: number }; } catch { return null; }
  if (!decoded.nonce || decoded.expiresAt < Date.now()) return null;
  const backend = redisClient();
  if (backend) {
    const key = `wearirl:import:${decoded.nonce}`;
    return backend.getdel<CatalogItem>(key);
  }
  if (process.env.NODE_ENV === 'production') throw new ServerConfigurationError('Redis is required for production import tokens.');
  const value = memory.get(decoded.nonce);
  memory.delete(decoded.nonce);
  return value && value.expiresAt >= Date.now() ? value.item : null;
}
