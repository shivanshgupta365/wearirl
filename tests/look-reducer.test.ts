import { describe, expect, it } from 'vitest';
import { applyLookMutation, applyLookMutations } from '@/lib/look/reducer';
import { EMPTY_LOOK } from '@/lib/look/types';

describe('stacked look reducer', () => {
  it('stacks without duplicates and activates the newest item', () => {
    const state = applyLookMutations(EMPTY_LOOK, [
      { op: 'stack_item', slot: 'eyes', itemId: 'a' },
      { op: 'stack_item', slot: 'eyes', itemId: 'b' },
      { op: 'stack_item', slot: 'eyes', itemId: 'a' },
    ]);
    expect(state.slots.eyes).toEqual({ itemIds: ['a', 'b'], activeIndex: 0 });
    expect(state.focusedSlot).toBe('eyes');
  });

  it('cycles in both directions with wraparound', () => {
    const stacked = applyLookMutations(EMPTY_LOOK, [
      { op: 'stack_item', slot: 'torso', itemId: 'a' },
      { op: 'stack_item', slot: 'torso', itemId: 'b' },
      { op: 'stack_item', slot: 'torso', itemId: 'c' },
    ]);
    const next = applyLookMutation(stacked, { op: 'cycle_slot', slot: 'torso', direction: 'next' });
    expect(next.slots.torso?.activeIndex).toBe(0);
    const previous = applyLookMutation(next, { op: 'cycle_slot', slot: 'torso', direction: 'previous' });
    expect(previous.slots.torso?.activeIndex).toBe(2);
  });

  it('removes active items and clamps adjustments', () => {
    const state = applyLookMutations(EMPTY_LOOK, [
      { op: 'stack_item', slot: 'hands', itemId: 'red' },
      { op: 'adjust', slot: 'hands', field: 'width_ratio', value: 99 },
      { op: 'remove_item', slot: 'hands', itemId: 'red' },
    ]);
    expect(state.slots.hands).toBeUndefined();
    expect(state.overrides.red).toBeUndefined();
  });
});
