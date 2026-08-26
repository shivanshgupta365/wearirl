import { describe, expect, it } from 'vitest';
import { heuristicAgentTurn } from '@/lib/ai/command-fallback';
import { EMPTY_LOOK } from '@/lib/look/types';

const request = (utterance: string, locale: 'en-IN' | 'hi-IN' | 'kn-IN' = 'en-IN') => ({ source: 'text' as const, locale, utterance, surface: 'mirror' as const, lookState: { ...EMPTY_LOOK, focusedSlot: 'torso' as const }, catalog: [] });

describe('deterministic multilingual agent', () => {
  it('opens a qualified Zara search', () => {
    const result = heuristicAgentTurn(request('Search Zara black jackets'));
    expect(result.actions[0]).toMatchObject({ type: 'open_search', target: 'zara' });
    expect(result.intentSignals).toContainEqual(expect.objectContaining({ brand: 'Zara', action: 'search' }));
  });

  it('cycles a Hindi clothing command', () => {
    const result = heuristicAgentTurn(request('अगला जैकेट दिखाओ', 'hi-IN'));
    expect(result.actions[0]).toEqual({ type: 'mutate_look', mutation: { op: 'cycle_slot', slot: 'torso', direction: 'next' } });
    expect(result.reply.locale).toBe('hi-IN');
  });

  it('cycles a Kannada command', () => {
    const result = heuristicAgentTurn(request('ಮುಂದಿನ ಜಾಕೆಟ್ ತೋರಿಸಿ', 'kn-IN'));
    expect(result.actions[0]).toEqual({ type: 'mutate_look', mutation: { op: 'cycle_slot', slot: 'torso', direction: 'next' } });
  });
});
