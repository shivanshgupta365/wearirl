import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyzeImageBytes } from '@/lib/ai/analysis-service';
import { positiveLimit } from '@/lib/ai/budget';

describe('analysis fallback and budget configuration', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('does not poison the success cache with a missing-provider fallback', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('DATABASE_URL', '');
    const sha = 'd'.repeat(64);
    const first = await analyzeImageBytes({ assetSha256: sha, hint: 'blue nail polish', sessionId: 'session' });
    const second = await analyzeImageBytes({ assetSha256: sha, hint: 'blue nail polish', sessionId: 'session' });
    expect(first).toMatchObject({ cached: false, degraded: true, analysis: { category: 'nails' } });
    expect(second).toMatchObject({ cached: false, degraded: true, analysis: { category: 'nails' } });
  });

  it('replaces invalid or excessive budget configuration with bounded values', () => {
    expect(positiveLimit('not-a-number', 20, 1_000)).toBe(20);
    expect(positiveLimit('-1', 20, 1_000)).toBe(20);
    expect(positiveLimit('50000', 20, 1_000)).toBe(1_000);
  });
});
