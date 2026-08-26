import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canonicalAppOrigin, ServerConfigurationError } from '@/lib/server/config';
import { domainMatches, isPublicAddress, normalizedHostname } from '@/lib/server/remote-fetch';
import { sessionContext } from '@/lib/server/session';
import { checkRateLimit } from '@/lib/server/rate-limit';
import { issueShopToken, verifyShopToken } from '@/lib/server/shop-token';
import { consumeImportToken, issueImportToken } from '@/lib/import/token';
import type { CatalogItem } from '@/lib/look/types';

const item: CatalogItem = { itemId: 'test-item', title: 'Test frame', category: 'eyewear', slot: 'eyes', importStatus: 'ready' };

describe('backend URL and address controls', () => {
  it.each([
    '127.0.0.1', '10.0.0.2', '100.64.0.1', '169.254.1.2', '172.20.0.1', '192.0.2.10',
    '192.168.1.1', '198.18.0.1', '198.51.100.2', '203.0.113.9', '224.0.0.1', '255.255.255.255',
    '::1', '::ffff:127.0.0.1', '2001:db8::1', 'fc00::1', 'fe80::1', 'ff02::1',
  ])('rejects non-global address %s', (address) => expect(isPublicAddress(address)).toBe(false));

  it('allows representative public IPv4 and IPv6 addresses', () => {
    expect(isPublicAddress('8.8.8.8')).toBe(true);
    expect(isPublicAddress('2606:4700:4700::1111')).toBe(true);
  });

  it('requires an exact normalized source host instead of trusting a parent or child claim', () => {
    expect(domainMatches('https://www.zara.com/in/item', 'zara.com')).toBe(true);
    expect(domainMatches('https://shop.zara.com/item', 'zara.com')).toBe(false);
    expect(domainMatches('https://zara.com/item', 'attacker.zara.com')).toBe(false);
    expect(domainMatches('https://example.com/item', 'com')).toBe(false);
    expect(domainMatches('file:///etc/passwd', '')).toBe(false);
    expect(normalizedHostname('HTTPS://WWW.ZARA.COM/path')).toBe('zara.com');
  });
});

describe('backend token and secret controls', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-09T00:00:00Z'));
    vi.stubEnv('SESSION_HMAC_SECRET', 'test-only-secret-that-is-longer-than-thirty-two-characters');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    (globalThis as unknown as { wearirlImportTokens?: Map<string, unknown> }).wearirlImportTokens?.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('consumes import tokens exactly once and rejects suffix smuggling', async () => {
    const token = await issueImportToken(item);
    const [first, second] = await Promise.all([consumeImportToken(token), consumeImportToken(token)]);
    expect([first, second].filter(Boolean)).toHaveLength(1);
    expect(await consumeImportToken(`${token}.ignored`)).toBeNull();
  });

  it('expires import tokens after ten minutes', async () => {
    const token = await issueImportToken(item);
    vi.advanceTimersByTime(601_000);
    expect(await consumeImportToken(token)).toBeNull();
  });

  it('rejects malformed shop tokens and fails closed without a production secret', () => {
    const token = issueShopToken({ url: 'https://zara.com/item', brand: 'Zara', sourceDomain: 'zara.com' });
    expect(verifyShopToken(token)?.brand).toBe('Zara');
    expect(verifyShopToken(`${token}.ignored`)).toBeNull();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SESSION_HMAC_SECRET', '');
    expect(() => issueShopToken({ url: 'https://zara.com/item', brand: 'Zara', sourceDomain: 'zara.com' })).toThrow(ServerConfigurationError);
  });

  it('requires Redis for production single-use import delivery', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    await expect(issueImportToken(item)).rejects.toThrow(ServerConfigurationError);
  });

  it('recovers from malformed cookies without reflecting their value', () => {
    const context = sessionContext(new Request('http://localhost/api', { headers: { cookie: 'wearirl_session=%E0%A4%A' } }));
    expect(context.id).toMatch(/^[a-zA-Z0-9_-]{20,80}$/);
    expect(context.setCookie).toContain('HttpOnly');
  });

  it('requires a canonical HTTPS origin in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_APP_ORIGIN', 'http://wearirl.example');
    expect(() => canonicalAppOrigin(new Request('https://wearirl.example/api'))).toThrow(ServerConfigurationError);
    vi.stubEnv('NEXT_PUBLIC_APP_ORIGIN', 'https://wearirl.example/path');
    expect(canonicalAppOrigin(new Request('https://ignored.example/api'))).toBe('https://wearirl.example');
  });

  it('limits expensive development requests and fails closed without production Redis', async () => {
    (globalThis as unknown as { wearirlRateLimits?: Map<string, unknown> }).wearirlRateLimits?.clear();
    expect((await checkRateLimit({ scope: 'test', sessionHash: 'a'.repeat(64), limit: 1, windowSeconds: 60 })).allowed).toBe(true);
    expect((await checkRateLimit({ scope: 'test', sessionHash: 'a'.repeat(64), limit: 1, windowSeconds: 60 })).allowed).toBe(false);
    vi.stubEnv('NODE_ENV', 'production');
    expect(await checkRateLimit({ scope: 'other', sessionHash: 'b'.repeat(64), limit: 1, windowSeconds: 60 })).toMatchObject({ allowed: false, backend: 'unavailable' });
  });
});
