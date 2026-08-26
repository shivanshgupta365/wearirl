import type { ItemAnalysis } from '@/lib/ai/schemas';
import type { SlotId } from '@/lib/look/slots';

export interface LookOverrides {
  width_ratio?: number;
  length_ratio?: number;
  smoothing?: number;
  offset_y?: number;
  hex?: string;
}

export interface SlotStack {
  itemIds: string[];
  activeIndex: number;
}

export interface LookState {
  slots: Partial<Record<SlotId, SlotStack>>;
  focusedSlot: SlotId | null;
  layerOrder: SlotId[];
  overrides: Record<string, LookOverrides>;
  version: number;
}

export interface ProductSourceMetadata {
  merchant?: string;
  brand?: string;
  sourceDomain?: string;
  productUrl: string;
  priceCents?: number;
  currency?: string;
  sku?: string;
  shopToken?: string;
}

export interface CatalogItem {
  itemId: string;
  title: string;
  category: ItemAnalysis['category'];
  slot?: SlotId;
  assetUrl?: string;
  assetSha256?: string;
  analysis?: ItemAnalysis;
  source?: ProductSourceMetadata;
  importStatus?:
    | 'ready'
    | 'analyzing'
    | 'needs_better_image'
    | 'unsupported_category'
    | 'normalization_unavailable';
}

export type CatalogSummary = Pick<CatalogItem, 'itemId' | 'title' | 'category' | 'slot' | 'source'>;

export const EMPTY_LOOK: LookState = {
  slots: {},
  focusedSlot: null,
  layerOrder: ['torso', 'head', 'eyes', 'hands'],
  overrides: {},
  version: 0,
};

export function activeItemId(state: LookState, slot: SlotId): string | null {
  const stack = state.slots[slot];
  if (!stack?.itemIds.length) return null;
  const safeIndex = Math.min(stack.itemIds.length - 1, Math.max(0, stack.activeIndex));
  return stack.itemIds[safeIndex] ?? null;
}

export function activeItem(state: LookState, slot: SlotId, items: Record<string, CatalogItem>): CatalogItem | null {
  const id = activeItemId(state, slot);
  return id ? items[id] ?? null : null;
}
