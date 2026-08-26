import { describe, expect, it } from 'vitest';
import { agentActionSchema } from '@/lib/contracts/agent';
import { productImportDraftSchema } from '@/lib/contracts/import';
import { ItemAnalysisSchema } from '@/lib/ai/schemas';

describe('closed API contracts', () => {
  it('rejects arbitrary URLs from agent actions', () => {
    expect(agentActionSchema.safeParse({ type: 'open_url', url: 'javascript:alert(1)' }).success).toBe(false);
  });
  it('normalizes import currency and rejects unknown metadata sources', () => {
    const result = productImportDraftSchema.parse({ pageUrl: 'https://zara.com/in/item', imageUrl: 'https://cdn.example.com/item.png', sourceDomain: 'ZARA.COM', currency: 'inr', metadataSource: 'selected-image' });
    expect(result.currency).toBe('INR');
    expect(productImportDraftSchema.safeParse({ ...result, metadataSource: 'scraper' }).success).toBe(false);
  });
  it('keeps analysis confidence and fit bounded', () => {
    expect(ItemAnalysisSchema.safeParse({ category: 'eyewear', subtype: 'x', renderer_mode: 'face', anchors: ['nose_bridge'], occlusion: { arms: 'none', hair: 'none' }, fit: { width_ratio: 9, length_ratio: 1 }, layer_order: ['front'], motion: { smoothing: 0.5 }, dominant_color: '#000000', confidence: 1, fallback: 'x' }).success).toBe(false);
  });
});
