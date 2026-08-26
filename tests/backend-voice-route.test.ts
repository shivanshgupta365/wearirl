import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const voiceMocks = vi.hoisted(() => ({
  transcribe: vi.fn(async () => 'private spoken command'),
  speak: vi.fn(async () => new Uint8Array([1, 2, 3])),
}));

vi.mock('@/lib/voice/sarvam', () => ({
  VoiceProviderUnavailableError: class VoiceProviderUnavailableError extends Error {},
  transcribeWithSarvam: voiceMocks.transcribe,
  speakWithSarvam: voiceMocks.speak,
}));

import { POST as transcribe } from '@/app/api/voice/transcribe/route';
import { POST as speak } from '@/app/api/voice/speak/route';

describe('voice route privacy and missing-key behavior', () => {
  beforeEach(() => {
    vi.stubEnv('SESSION_HMAC_SECRET', 'test-only-secret-that-is-longer-than-thirty-two-characters');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    vi.stubEnv('SARVAM_API_KEY', 'test-sarvam-key');
    voiceMocks.transcribe.mockClear();
    voiceMocks.speak.mockClear();
    (globalThis as unknown as { wearirlRateLimits?: Map<string, unknown> }).wearirlRateLimits?.clear();
  });

  afterEach(() => vi.unstubAllEnvs());

  it('keeps transient audio and transcript responses non-cacheable without logging their contents', async () => {
    const form = new FormData();
    form.set('audio', new File([new Uint8Array([1, 2, 3])], 'command.webm', { type: 'audio/webm' }));
    form.set('locale', 'hi-IN');
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const response = await transcribe(new Request('http://localhost/api/voice/transcribe', { method: 'POST', body: form }));

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('set-cookie')).toContain('HttpOnly');
    expect(await response.json()).toEqual({ transcript: 'private spoken command', locale: 'hi-IN' });
    expect(voiceMocks.transcribe).toHaveBeenCalledTimes(1);
    expect(JSON.stringify([...log.mock.calls, ...warning.mock.calls])).not.toContain('private spoken command');
    log.mockRestore();
    warning.mockRestore();
  });

  it('fails clearly before contacting Sarvam when the key is absent', async () => {
    vi.stubEnv('SARVAM_API_KEY', '');
    const response = await speak(new Request('http://localhost/api/voice/speak', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'hello', locale: 'en-IN' }),
    }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: 'Voice is not configured.', degraded: true });
    expect(voiceMocks.speak).not.toHaveBeenCalled();
  });
});
