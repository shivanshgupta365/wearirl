import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fallbackMotionInstruction, motionInstructionRequestSchema } from '@/lib/tryon/contracts';
import { POST as createMotionToken } from '@/app/api/tryon/token/route';
import { POST as createMotionInstruction } from '@/app/api/tryon/instruction/route';

const selectedItems = [
  { itemId: 'jacket-1', title: 'Cobalt work jacket', category: 'jacket' as const, subtype: 'work jacket', dominantColor: '#2446d8' },
  { itemId: 'frames-1', title: 'Vector frames', category: 'eyewear' as const, subtype: 'sunglasses', dominantColor: '#2446d8' },
];

describe('natural motion try-on contracts', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('SESSION_HMAC_SECRET', 'test-only-secret-that-is-longer-than-thirty-two-characters');
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('DECART_API_KEY', '');
  });

  afterEach(() => vi.unstubAllEnvs());

  it('builds a bounded multi-item instruction that preserves the person and motion', () => {
    const instruction = fallbackMotionInstruction(selectedItems);
    expect(instruction).toContain('Substitute the current outfit');
    expect(instruction).toContain('add Vector frames');
    expect(instruction).toContain('Preserve the person');
    expect(instruction.length).toBeLessThanOrEqual(360);
  });

  it('rejects executable or oversized client payload fields through the closed schema', () => {
    expect(motionInstructionRequestSchema.safeParse({ items: [{ ...selectedItems[0], javascript: 'alert(1)' }] }).success).toBe(false);
    expect(motionInstructionRequestSchema.safeParse({ items: [] }).success).toBe(false);
  });

  it('fails honestly when the natural-motion provider key is missing', async () => {
    const response = await createMotionToken(new Request('http://localhost:3000/api/tryon/token', { method: 'POST' }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'DECART_NOT_CONFIGURED' });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('uses the safe Claude-free instruction fallback when Anthropic is not configured', async () => {
    const response = await createMotionInstruction(new Request('http://localhost:3000/api/tryon/instruction', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ items: selectedItems }),
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ degraded: true, instruction: expect.stringContaining('Cobalt work jacket') });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});
