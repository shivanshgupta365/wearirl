import { z } from 'zod';

export const SLOT_IDS = ['eyes', 'head', 'torso', 'hands'] as const;

export const slotIdSchema = z.enum(SLOT_IDS);
export type SlotId = (typeof SLOT_IDS)[number];

export const SLOT_LABELS: Record<SlotId, string> = {
  eyes: 'Eyewear',
  head: 'Headwear',
  torso: 'Tops & jackets',
  hands: 'Nails',
};

export function slotsForRenderer(mode: string): SlotId[] {
  switch (mode) {
    case 'face':
      return ['eyes', 'head'];
    case 'body':
      return ['torso'];
    case 'hand':
      return ['hands'];
    default:
      return [];
  }
}

export function defaultSlotForCategory(category: string): SlotId | null {
  switch (category) {
    case 'eyewear':
      return 'eyes';
    case 'headwear':
      return 'head';
    case 'top':
    case 'jacket':
      return 'torso';
    case 'nails':
      return 'hands';
    default:
      return null;
  }
}
