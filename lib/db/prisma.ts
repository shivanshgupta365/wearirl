import 'server-only';
import { PrismaClient } from '@prisma/client';

/**
 * Dev-safe singleton. Without this, Next.js hot reload constructs a new
 * PrismaClient on every file save until the local connection pool is
 * exhausted. See TECH-PLAN-wearirl.md §9.1.
 *
 * Route handlers import from lib/db/queries.ts, never from here directly —
 * that keeps the "DB never reaches a client bundle" boundary greppable.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * Keep Prisma lazy so the public demo can run without a database during the
 * camera-only phase. Routes that need persistence call this after checking
 * their own fallback path.
 */
export function getPrisma(): PrismaClient | null {
  if (!process.env.DATABASE_URL) return null;
  const client =
    globalForPrisma.prisma ??
    new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
  if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = client;
  return client;
}
