import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/analyze/route';

describe('analysis content-addressing', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('rejects a client hash that does not match the selected image bytes', async () => {
    vi.stubEnv('SESSION_HMAC_SECRET', 'test-only-secret-that-is-longer-than-thirty-two-characters');
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const response = await POST(new Request('http://localhost/api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        assetSha256: '0'.repeat(64),
        assetUrl: 'http://localhost/demo/eyewear-sun.svg',
        hint: 'black sunglasses',
      }),
    }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'The image does not match its content hash.' });
  });
});
