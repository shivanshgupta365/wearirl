import 'server-only';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { sessionHmacSecret } from '@/lib/server/config';

const payloadSchema = z.object({ url: z.string().url().max(2048), brand: z.string().min(1).max(100), sourceDomain: z.string().min(1).max(255), exp: z.number().int() }).strict();
export type ShopPayload = z.infer<typeof payloadSchema>;

const sign = (payload: string) => createHmac('sha256', sessionHmacSecret()).update(payload).digest('base64url');

export function issueShopToken(input: Omit<ShopPayload, 'exp'>): string {
  const payload = Buffer.from(JSON.stringify({ ...input, exp: Date.now() + 90 * 86_400_000 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function verifyShopToken(token: string): ShopPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature) return null;
  const expected = sign(payload);
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const result = payloadSchema.parse(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
    return result.exp >= Date.now() ? result : null;
  } catch { return null; }
}
