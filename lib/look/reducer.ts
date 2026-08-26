import type { LookMutation } from '@/lib/look/mutations';
import { activeItemId, type LookState, type SlotStack } from '@/lib/look/types';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function normalizedStack(stack: SlotStack | undefined): SlotStack {
  if (!stack?.itemIds.length) return { itemIds: [], activeIndex: 0 };
  return {
    itemIds: [...new Set(stack.itemIds)],
    activeIndex: Math.min(stack.itemIds.length - 1, Math.max(0, stack.activeIndex)),
  };
}

export function applyLookMutation(state: LookState, mutation: LookMutation): LookState {
  switch (mutation.op) {
    case 'stack_item': {
      const current = normalizedStack(state.slots[mutation.slot]);
      const existingIndex = current.itemIds.indexOf(mutation.itemId);
      const itemIds = existingIndex >= 0 ? current.itemIds : [...current.itemIds, mutation.itemId];
      const activeIndex = existingIndex >= 0 ? existingIndex : itemIds.length - 1;
      return {
        ...state,
        slots: { ...state.slots, [mutation.slot]: { itemIds, activeIndex } },
        focusedSlot: mutation.slot,
        version: state.version + 1,
      };
    }
    case 'remove_item': {
      const current = normalizedStack(state.slots[mutation.slot]);
      const removedIndex = current.itemIds.indexOf(mutation.itemId);
      if (removedIndex < 0) return state;
      const itemIds = current.itemIds.filter((id) => id !== mutation.itemId);
      const slots = { ...state.slots };
      if (!itemIds.length) delete slots[mutation.slot];
      else {
        const activeIndex = Math.min(itemIds.length - 1, removedIndex <= current.activeIndex ? Math.max(0, current.activeIndex - 1) : current.activeIndex);
        slots[mutation.slot] = { itemIds, activeIndex };
      }
      const overrides = { ...state.overrides };
      delete overrides[mutation.itemId];
      return { ...state, slots, overrides, version: state.version + 1 };
    }
    case 'activate_item': {
      const current = normalizedStack(state.slots[mutation.slot]);
      const activeIndex = current.itemIds.indexOf(mutation.itemId);
      if (activeIndex < 0) return state;
      return {
        ...state,
        slots: { ...state.slots, [mutation.slot]: { ...current, activeIndex } },
        focusedSlot: mutation.slot,
        version: state.version + 1,
      };
    }
    case 'cycle_slot': {
      const current = normalizedStack(state.slots[mutation.slot]);
      if (current.itemIds.length < 2) return { ...state, focusedSlot: mutation.slot };
      const delta = mutation.direction === 'next' ? 1 : -1;
      const activeIndex = (current.activeIndex + delta + current.itemIds.length) % current.itemIds.length;
      return {
        ...state,
        slots: { ...state.slots, [mutation.slot]: { ...current, activeIndex } },
        focusedSlot: mutation.slot,
        version: state.version + 1,
      };
    }
    case 'focus_slot':
      return state.focusedSlot === mutation.slot ? state : { ...state, focusedSlot: mutation.slot, version: state.version + 1 };
    case 'clear_slot': {
      if (!state.slots[mutation.slot]) return state;
      const slots = { ...state.slots };
      delete slots[mutation.slot];
      return { ...state, slots, version: state.version + 1 };
    }
    case 'adjust': {
      const itemId = activeItemId(state, mutation.slot);
      if (!itemId) return state;
      const bounds = {
        width_ratio: [0.3, 3],
        length_ratio: [0.3, 3],
        smoothing: [0, 1],
        offset_y: [-1, 1],
      } as const;
      const [min, max] = bounds[mutation.field];
      return {
        ...state,
        overrides: {
          ...state.overrides,
          [itemId]: { ...state.overrides[itemId], [mutation.field]: clamp(mutation.value, min, max) },
        },
        version: state.version + 1,
      };
    }
    case 'no_op':
      return state;
  }
}

export function applyLookMutations(state: LookState, mutations: LookMutation[]): LookState {
  return mutations.reduce(applyLookMutation, state);
}
