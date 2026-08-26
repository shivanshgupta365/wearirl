import 'server-only';

import { createHash } from 'node:crypto';
import { Redis } from '@upstash/redis';
import type { IntentChannel, IntentSignal, SupportedLocale } from '@/lib/contracts/intent';
import { getPrisma } from '@/lib/db/prisma';
import { knownBrand, normalizeBrand, resolveKnownBrand } from '@/lib/intent/brands';
import { dedupeWindow, scoreIntent, SCORING_VERSION } from '@/lib/intent/scoring';

export interface IntentRecord {
  id: string;
  brandId: string;
  brandName: string;
  action: IntentSignal['action'];
  channel: IntentChannel;
  language: SupportedLocale;
  sessionHash: string;
  productId?: string;
  category?: string;
  sourceDomain?: string;
  confidence: number;
  score: number;
  occurredAt: string;
}

const DEDUPE_SECONDS = 30 * 60;
const globalStore = globalThis as unknown as {
  wearirlIntentEvents?: Map<string, IntentRecord>;
  wearirlIntentDedupe?: Map<string, number>;
};
const memoryEvents = globalStore.wearirlIntentEvents ?? new Map<string, IntentRecord>();
const memoryDedupe = globalStore.wearirlIntentDedupe ?? new Map<string, number>();
globalStore.wearirlIntentEvents = memoryEvents;
globalStore.wearirlIntentDedupe = memoryDedupe;
let redis: Redis | null | undefined;

const actionEnum = (value: IntentSignal['action']) => value.toUpperCase() as Uppercase<IntentSignal['action']>;
const channelEnum = (value: IntentChannel) => value.toUpperCase() as Uppercase<IntentChannel>;
const LANGUAGE_ENUM = { 'en-IN': 'EN_IN', 'hi-IN': 'HI_IN', 'kn-IN': 'KN_IN' } as const;
const languageEnum = (value: SupportedLocale): 'EN_IN' | 'HI_IN' | 'KN_IN' => LANGUAGE_ENUM[value];
const ENUM_LANGUAGE = { EN_IN: 'en-IN', HI_IN: 'hi-IN', KN_IN: 'kn-IN' } as const;

function redisClient(): Redis | null {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  redis = url && token ? new Redis({ url, token }) : null;
  return redis;
}

function hashedDedupeKey(identity: string, bucket: number): string {
  return createHash('sha256').update(`${identity}|${bucket}`).digest('hex');
}

async function claimDedupe(identity: string, now: Date): Promise<{ claimed: boolean; release: () => Promise<void> }> {
  const baseKey = createHash('sha256').update(identity).digest('hex');
  const key = `wearirl:intent:dedupe:${baseKey}`;
  const backend = redisClient();
  if (backend) {
    try {
      const result = await backend.set(key, now.toISOString(), { nx: true, ex: DEDUPE_SECONDS });
      return {
        claimed: result === 'OK',
        release: async () => { if (result === 'OK') await backend.del(key).catch(() => undefined); },
      };
    } catch {
      // The database uniqueness check and process-local claim remain available.
    }
  }

  const nowMs = now.getTime();
  const existing = memoryDedupe.get(baseKey);
  if (existing && existing > nowMs) return { claimed: false, release: async () => undefined };
  memoryDedupe.set(baseKey, nowMs + DEDUPE_SECONDS * 1_000);
  if (memoryDedupe.size > 10_000) {
    for (const [candidate, expiresAt] of memoryDedupe) if (expiresAt <= nowMs) memoryDedupe.delete(candidate);
  }
  return { claimed: true, release: async () => { memoryDedupe.delete(baseKey); } };
}

export async function recordIntentSignals(input: { signals: IntentSignal[]; channel: IntentChannel; language: SupportedLocale; sessionHash: string; now?: Date }): Promise<{ accepted: number; deduplicated: number; unresolved: number }> {
  const now = input.now ?? new Date();
  let accepted = 0;
  let deduplicated = 0;
  let unresolved = 0;
  const prisma = getPrisma();

  for (const signal of input.signals) {
    const known = knownBrand({ brand: signal.brand, sourceDomain: signal.sourceDomain });
    const brandIdentity = known?.slug ?? `candidate:${normalizeBrand(signal.brand) || signal.brand}`;
    const identity = [input.sessionHash, brandIdentity, signal.action, signal.productId || '-'].join('|');
    const claim = await claimDedupe(identity, now);
    if (!claim.claimed) {
      deduplicated += 1;
      continue;
    }

    if (!known) {
      unresolved += 1;
      if (prisma) {
        const normalizedName = normalizeBrand(signal.brand) || signal.brand.normalize('NFKC').toLowerCase().trim();
        try {
          await prisma.brandCandidate.upsert({
            where: { normalizedName },
            update: { occurrences: { increment: 1 }, confidence: Math.max(0, Math.min(1, signal.confidence)), sourceDomain: signal.sourceDomain },
            create: { displayName: signal.brand, normalizedName, confidence: Math.max(0, Math.min(1, signal.confidence)), sourceDomain: signal.sourceDomain },
          });
        } catch {
          await claim.release();
          throw new Error('Intent candidate storage is temporarily unavailable');
        }
      }
      continue;
    }

    let resolved;
    try {
      resolved = await resolveKnownBrand({ brand: signal.brand, sourceDomain: signal.sourceDomain });
    } catch {
      await claim.release();
      throw new Error('Intent storage is temporarily unavailable');
    }
    if (!resolved) {
      await claim.release();
      unresolved += 1;
      continue;
    }
    const brandId = 'id' in resolved ? resolved.id : resolved.slug;
    const bucket = dedupeWindow(now);
    const dedupeKey = hashedDedupeKey(identity, bucket);
    const score = scoreIntent(signal.action, signal.confidence);
    const record: IntentRecord = {
      id: dedupeKey.slice(0, 16), brandId, brandName: known.name, action: signal.action, channel: input.channel, language: input.language,
      sessionHash: input.sessionHash, productId: signal.productId, category: signal.category, sourceDomain: signal.sourceDomain,
      confidence: signal.confidence, score, occurredAt: now.toISOString(),
    };
    if (prisma && 'id' in resolved) {
      let created: boolean;
      try {
        const previousKey = hashedDedupeKey(identity, bucket - 1);
        const cutoff = new Date(now.getTime() - DEDUPE_SECONDS * 1_000);
        const existing = await prisma.intentEvent.findFirst({ where: { dedupeKey: { in: [dedupeKey, previousKey] }, occurredAt: { gte: cutoff } }, select: { id: true } });
        if (existing) {
          deduplicated += 1;
          continue;
        }
        const product = signal.productId ? await prisma.product.findUnique({ where: { id: signal.productId }, select: { id: true } }) : null;
        created = await prisma.intentEvent.create({
          data: {
            dedupeKey, sessionHash: input.sessionHash, brandId: resolved.id, productId: product?.id,
            action: actionEnum(signal.action), channel: channelEnum(input.channel), language: languageEnum(input.language),
            category: signal.category, sourceDomain: signal.sourceDomain, confidence: signal.confidence, score, scoringVersion: SCORING_VERSION, occurredAt: now,
          },
        }).then(() => true).catch((error: { code?: string }) => error.code === 'P2002' ? false : Promise.reject(error));
      } catch (error) {
        await claim.release();
        throw error;
      }
      if (!created) {
        deduplicated += 1;
        continue;
      }
    }
    memoryEvents.set(dedupeKey, record);
    accepted += 1;
  }
  return { accepted, deduplicated, unresolved };
}

export interface LeaderboardRow {
  brandId: string;
  brandName: string;
  qualifiedScore: number;
  distinctSessions: number;
  shopClicks: number;
  mentions: number;
  events: number;
}

export interface IntentBreakdownRow {
  label: string;
  qualifiedScore: number;
  distinctSessions: number;
  shopClicks: number;
  mentions: number;
  events: number;
}

function intentBreakdown(records: IntentRecord[], key: (record: IntentRecord) => string): IntentBreakdownRow[] {
  const groups = new Map<string, IntentBreakdownRow & { sessions: Set<string> }>();
  for (const event of records) {
    const label = key(event);
    const group = groups.get(label) ?? { label, qualifiedScore: 0, distinctSessions: 0, shopClicks: 0, mentions: 0, events: 0, sessions: new Set<string>() };
    group.qualifiedScore += event.score;
    group.shopClicks += event.action === 'shop_click' ? 1 : 0;
    group.mentions += event.action === 'mention' ? 1 : 0;
    group.events += 1;
    group.sessions.add(event.sessionHash);
    groups.set(label, group);
  }
  return [...groups.values()].map(({ sessions, ...row }) => ({ ...row, distinctSessions: sessions.size }));
}

export async function intentDashboard(days = 30) {
  const normalizedDays = Number.isFinite(days) ? Math.max(1, Math.min(90, Math.trunc(days))) : 30;
  const since = new Date(Date.now() - normalizedDays * 86_400_000);
  const prisma = getPrisma();
  let records: IntentRecord[];
  if (prisma) {
    const rows = await prisma.intentEvent.findMany({ where: { occurredAt: { gte: since } }, include: { brand: true }, orderBy: { occurredAt: 'desc' }, take: 10_000 });
    records = rows.map((row) => ({
      id: row.id.toString(), brandId: row.brandId, brandName: row.brand.name,
      action: row.action.toLowerCase() as IntentRecord['action'], channel: row.channel.toLowerCase() as IntentChannel,
      language: ENUM_LANGUAGE[row.language], sessionHash: row.sessionHash,
      productId: row.productId ?? undefined, category: row.category ?? undefined, sourceDomain: row.sourceDomain ?? undefined,
      confidence: row.confidence, score: row.score, occurredAt: row.occurredAt.toISOString(),
    }));
  } else {
    records = [...memoryEvents.values()].filter((event) => new Date(event.occurredAt) >= since).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  }
  const groups = new Map<string, LeaderboardRow & { sessions: Set<string> }>();
  for (const event of records) {
    const group = groups.get(event.brandId) ?? { brandId: event.brandId, brandName: event.brandName, qualifiedScore: 0, distinctSessions: 0, shopClicks: 0, mentions: 0, events: 0, sessions: new Set<string>() };
    group.qualifiedScore += event.score;
    group.shopClicks += event.action === 'shop_click' ? 1 : 0;
    group.mentions += event.action === 'mention' ? 1 : 0;
    group.events += 1;
    group.sessions.add(event.sessionHash);
    groups.set(event.brandId, group);
  }
  const leaderboard = [...groups.values()].map(({ sessions, ...row }) => ({ ...row, distinctSessions: sessions.size })).sort((a, b) => b.qualifiedScore - a.qualifiedScore || b.distinctSessions - a.distinctSessions || b.shopClicks - a.shopClicks);
  const feed = records.slice(0, 100).map((event) => ({ ...event, sessionHash: '[redacted]' }));
  const breakdowns = {
    action: intentBreakdown(records, (event) => event.action),
    channel: intentBreakdown(records, (event) => event.channel),
    language: intentBreakdown(records, (event) => event.language),
  };
  return { days: normalizedDays, generatedAt: new Date().toISOString(), totals: { qualifiedScore: records.reduce((sum, event) => sum + event.score, 0), events: records.length, brands: leaderboard.length, sessions: new Set(records.map((event) => event.sessionHash)).size }, leaderboard, breakdowns, feed };
}
