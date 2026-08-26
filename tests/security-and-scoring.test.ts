import { describe, expect, it } from 'vitest';
import { isPublicAddress } from '@/lib/server/remote-fetch';
import { dedupeWindow, scoreIntent } from '@/lib/intent/scoring';
import { searchUrl } from '@/lib/search/connectors';

describe('remote fetch defenses', () => {
  it.each(['127.0.0.1', '10.0.0.2', '172.20.0.1', '192.168.1.1', '169.254.1.2', '::1', 'fd00::1'])(`rejects private address %s`, (address) => expect(isPublicAddress(address)).toBe(false));
  it('allows a public address', () => expect(isPublicAddress('8.8.8.8')).toBe(true));
});

describe('intent scoring', () => {
  it('uses server-owned weights and rejects weak confidence', () => {
    expect(scoreIntent('shop_click', 1)).toBe(10);
    expect(scoreIntent('try_on', 0.9)).toBe(5);
    expect(scoreIntent('share', 0.4)).toBe(0);
  });
  it('uses a thirty-minute dedupe bucket', () => {
    expect(dedupeWindow(new Date('2026-01-01T00:01:00Z'))).toBe(dedupeWindow(new Date('2026-01-01T00:29:59Z')));
    expect(dedupeWindow(new Date('2026-01-01T00:01:00Z'))).not.toBe(dedupeWindow(new Date('2026-01-01T00:31:00Z')));
  });
});

describe('deterministic search connectors', () => {
  it('builds domain-scoped Zara search without accepting a URL', () => {
    const url = new URL(searchUrl('zara', 'black jacket'));
    expect(url.hostname).toBe('www.google.com');
    expect(url.searchParams.get('q')).toContain('site:zara.com/in');
  });
});
