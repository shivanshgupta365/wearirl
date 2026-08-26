import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { intentDashboard, recordIntentSignals } from '@/lib/intent/service';

const input = (now: string, brand = 'Zara') => recordIntentSignals({
  signals: [{ brand, action: 'search' as const, confidence: 1 }],
  channel: 'voice' as const,
  language: 'hi-IN' as const,
  sessionHash: 'a'.repeat(64),
  now: new Date(now),
});

describe('intent idempotency and privacy', () => {
  beforeEach(() => {
    vi.stubEnv('DATABASE_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    const globals = globalThis as unknown as {
      wearirlIntentEvents?: Map<string, unknown>;
      wearirlIntentDedupe?: Map<string, unknown>;
    };
    globals.wearirlIntentEvents?.clear();
    globals.wearirlIntentDedupe?.clear();
  });

  afterEach(() => vi.unstubAllEnvs());

  it('deduplicates across a clock-bucket boundary for a true sliding thirty-minute window', async () => {
    expect(await input('2026-08-09T00:29:00Z')).toEqual({ accepted: 1, deduplicated: 0, unresolved: 0 });
    expect(await input('2026-08-09T00:31:00Z')).toEqual({ accepted: 0, deduplicated: 1, unresolved: 0 });
    expect(await input('2026-08-09T01:00:01Z')).toEqual({ accepted: 1, deduplicated: 0, unresolved: 0 });
  });

  it('deduplicates unresolved candidate counts too', async () => {
    expect(await input('2026-08-09T02:00:00Z', 'Unlisted Brand')).toEqual({ accepted: 0, deduplicated: 0, unresolved: 1 });
    expect(await input('2026-08-09T02:05:00Z', 'Unlisted Brand')).toEqual({ accepted: 0, deduplicated: 1, unresolved: 0 });
  });

  it('redacts session hashes from the admin feed while preserving normalized language', async () => {
    await input(new Date().toISOString());
    const dashboard = await intentDashboard(Number.NaN);
    expect(dashboard.days).toBe(30);
    expect(dashboard.feed[0]).toMatchObject({ sessionHash: '[redacted]', language: 'hi-IN' });
    expect(dashboard.totals.sessions).toBe(1);
  });

  it('computes aggregate query breakdowns from all normalized events', async () => {
    const now = new Date().toISOString();
    await input(now, 'Zara');
    await input(now, 'Nike');
    const dashboard = await intentDashboard(30);
    expect(dashboard.breakdowns.language).toContainEqual(expect.objectContaining({ label: 'hi-IN', events: 2, distinctSessions: 1, qualifiedScore: 4 }));
  });
});
