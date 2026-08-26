import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_LOOK } from '@/lib/look/types';

const providerMocks = vi.hoisted(() => ({
  enabled: true,
  allow: vi.fn(async () => true),
  turn: vi.fn(),
}));

vi.mock('@/lib/ai/budget', () => ({ allowAiCall: providerMocks.allow }));
vi.mock('@/lib/ai/provider', () => ({
  getAgentProvider: () => providerMocks.enabled ? { name: 'anthropic', turn: providerMocks.turn } : null,
}));

import { POST } from '@/app/api/agent/turn/route';

const body = {
  source: 'text',
  locale: 'en-IN',
  utterance: 'Search Zara black jackets',
  surface: 'mirror',
  lookState: EMPTY_LOOK,
  catalog: [],
};

describe('agent route privacy and fallback behavior', () => {
  beforeEach(() => {
    vi.stubEnv('SESSION_HMAC_SECRET', 'test-only-secret-that-is-longer-than-thirty-two-characters');
    providerMocks.enabled = true;
    providerMocks.allow.mockClear();
    providerMocks.turn.mockReset();
  });

  afterEach(() => vi.unstubAllEnvs());

  it('uses the server-issued session hash and does not log provider error contents', async () => {
    providerMocks.turn.mockRejectedValueOnce(new Error('private command leaked by provider'));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const response = await POST(new Request('http://localhost/api/agent/turn', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-wearirl-session': 'spoofed-budget-key' },
      body: JSON.stringify(body),
    }));
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('wearirl_session=');
    expect(providerMocks.allow).toHaveBeenCalledWith(expect.stringMatching(/^[0-9a-f]{64}$/));
    expect(providerMocks.allow).not.toHaveBeenCalledWith('spoofed-budget-key');
    expect(result).toMatchObject({ provider: 'heuristic', degraded: true });
    expect(JSON.stringify(warning.mock.calls)).not.toContain('private command leaked by provider');
    warning.mockRestore();
  });

  it('falls back without consuming AI budget when no provider key is configured', async () => {
    providerMocks.enabled = false;
    const response = await POST(new Request('http://localhost/api/agent/turn', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ provider: 'heuristic', degraded: true });
    expect(providerMocks.allow).not.toHaveBeenCalled();
  });
});
