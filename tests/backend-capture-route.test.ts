import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const captureMocks = vi.hoisted(() => ({
  save: vi.fn(async (input: unknown) => { void input; return { id: 'look-test', state: {}, items: [], captureUrl: 'https://blob.example/look.webp', createdAt: new Date().toISOString() }; }),
  intent: vi.fn(async (input: unknown) => { void input; return { accepted: 0, deduplicated: 0, unresolved: 0 }; }),
}));

vi.mock('@/lib/looks/service', () => ({ savePublicLook: captureMocks.save }));
vi.mock('@/lib/intent/service', () => ({ recordIntentSignals: captureMocks.intent }));

import { POST } from '@/app/api/capture/route';

const metadata = {
  state: {
    slots: { eyes: { itemIds: ['demo-sun'], activeIndex: 0 } },
    focusedSlot: 'eyes',
    layerOrder: ['torso', 'head', 'eyes', 'hands'],
    overrides: {},
    version: 1,
  },
  items: [{
    itemId: 'demo-sun', title: 'Noir shield', category: 'eyewear', slot: 'eyes',
    assetUrl: '/demo/eyewear-sun.svg', assetSha256: '1'.repeat(64), importStatus: 'ready',
  }],
};

async function requestFor(value: unknown) {
  const png = await sharp({ create: { width: 8, height: 8, channels: 4, background: '#3366ffff' } }).png().toBuffer();
  const form = new FormData();
  form.set('image', new File([png], 'capture.png', { type: 'image/png' }));
  form.set('metadata', JSON.stringify(value));
  return new Request('http://localhost/api/capture', { method: 'POST', body: form });
}

describe('capture validation and privacy normalization', () => {
  beforeEach(() => {
    vi.stubEnv('SESSION_HMAC_SECRET', 'test-only-secret-that-is-longer-than-thirty-two-characters');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', '');
    vi.stubEnv('DATABASE_URL', '');
    captureMocks.save.mockClear();
    captureMocks.intent.mockClear();
    (globalThis as unknown as { wearirlRateLimits?: Map<string, unknown> }).wearirlRateLimits?.clear();
  });

  afterEach(() => vi.unstubAllEnvs());

  it('re-encodes an explicitly submitted image and persists only validated look metadata', async () => {
    const response = await POST(await requestFor(metadata));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ lookId: 'look-test', url: 'http://localhost/look/look-test' });
    expect(captureMocks.save).toHaveBeenCalledTimes(1);
    const stored = captureMocks.save.mock.calls[0][0] as { contentType: string; image: Uint8Array };
    expect(stored.contentType).toBe('image/webp');
    expect(Buffer.from(stored.image).subarray(0, 4).toString('ascii')).toBe('RIFF');
  });

  it('rejects untrusted item URLs and inconsistent stack metadata', async () => {
    const unsafe = structuredClone(metadata);
    unsafe.items[0].assetUrl = 'javascript:alert(1)';
    unsafe.state.slots.eyes.itemIds = ['missing-item'];
    const response = await POST(await requestFor(unsafe));
    expect(response.status).toBe(400);
    expect(captureMocks.save).not.toHaveBeenCalled();
  });
});
