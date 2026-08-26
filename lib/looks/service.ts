import 'server-only';

import { put } from '@vercel/blob';
import { nanoid } from 'nanoid';
import type { Prisma } from '@prisma/client';
import { getPrisma } from '@/lib/db/prisma';
import type { CatalogItem, LookState } from '@/lib/look/types';

export interface StoredLook {
  id: string;
  state: LookState;
  items: CatalogItem[];
  captureUrl: string;
  createdAt: string;
}

const globalStore = globalThis as unknown as { wearirlLooks?: Map<string, StoredLook> };
const memory = globalStore.wearirlLooks ?? new Map<string, StoredLook>();
globalStore.wearirlLooks = memory;

export async function savePublicLook(input: { state: LookState; items: CatalogItem[]; image: Uint8Array; contentType: string; sessionHash: string }): Promise<StoredLook> {
  const id = nanoid(12);
  const captureUrl = process.env.BLOB_READ_WRITE_TOKEN
    ? (await put(`captures/${id}.webp`, Buffer.from(input.image), { access: 'public', contentType: input.contentType, addRandomSuffix: false })).url
    : `data:${input.contentType};base64,${Buffer.from(input.image).toString('base64')}`;
  const stored: StoredLook = { id, state: input.state, items: input.items, captureUrl, createdAt: new Date().toISOString() };
  memory.set(id, stored);
  const prisma = getPrisma();
  if (prisma) {
    await prisma.look.create({ data: { id, sessionId: input.sessionHash, state: { look: input.state, items: input.items } as unknown as Prisma.InputJsonValue, captureUrl, isPublic: true } });
  }
  return stored;
}

export async function getPublicLook(id: string): Promise<StoredLook | null> {
  const cached = memory.get(id);
  if (cached) return cached;
  const prisma = getPrisma();
  if (!prisma) return null;
  const row = await prisma.look.findFirst({ where: { id, isPublic: true } });
  if (!row?.captureUrl) return null;
  const data = row.state as unknown as { look?: LookState; items?: CatalogItem[] };
  if (!data.look || !Array.isArray(data.items)) return null;
  const stored = { id: row.id, state: data.look, items: data.items, captureUrl: row.captureUrl, createdAt: row.createdAt.toISOString() };
  memory.set(id, stored);
  return stored;
}
