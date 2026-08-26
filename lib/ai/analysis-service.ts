import 'server-only';

import type Anthropic from '@anthropic-ai/sdk';
import { getAnthropic, anthropicModel } from '@/lib/ai/client';
import { allowAiCall } from '@/lib/ai/budget';
import { clampAnalysis, heuristicFallback } from '@/lib/ai/fallback';
import { itemAnalysisJsonSchema } from '@/lib/ai/json-schemas';
import { ITEM_ANALYSIS_SYSTEM } from '@/lib/ai/prompts';
import { ItemAnalysisSchema, type ItemAnalysis } from '@/lib/ai/schemas';
import { getCachedAnalysis, saveAnalysis } from '@/lib/db/queries';

type SupportedMedia = 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
const globalCache = globalThis as unknown as { wearirlAnalysisCache?: Map<string, ItemAnalysis> };
const memoryCache = globalCache.wearirlAnalysisCache ?? new Map<string, ItemAnalysis>();
globalCache.wearirlAnalysisCache = memoryCache;
const MAX_MEMORY_CACHE_ITEMS = 1_000;

function cacheAnalysis(key: string, analysis: ItemAnalysis): void {
  memoryCache.delete(key);
  memoryCache.set(key, analysis);
  if (memoryCache.size > MAX_MEMORY_CACHE_ITEMS) {
    const oldest = memoryCache.keys().next().value;
    if (typeof oldest === 'string') memoryCache.delete(oldest);
  }
}

function extractToolInput(content: Anthropic.Messages.ContentBlock[]): unknown {
  return content.find((entry) => entry.type === 'tool_use')?.input;
}

export async function analyzeImageBytes(input: { assetSha256: string; bytes?: Uint8Array; mediaType?: SupportedMedia; hint?: string; sessionId: string }) {
  const cacheKey = input.assetSha256.toLowerCase();
  const cached = memoryCache.get(cacheKey) ?? (await getCachedAnalysis(cacheKey));
  const parsedCached = ItemAnalysisSchema.safeParse(cached);
  if (parsedCached.success) {
    cacheAnalysis(cacheKey, parsedCached.data);
    return { analysis: parsedCached.data, cached: true, degraded: false };
  }

  const fallback = heuristicFallback(input.hint);
  const client = getAnthropic();
  if (!client || !input.bytes || !input.mediaType || !(await allowAiCall(input.sessionId))) {
    return { analysis: fallback, cached: false, degraded: true };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await client.messages.create({
      model: anthropicModel as never,
      max_tokens: 1_024,
      temperature: 0,
      system: ITEM_ANALYSIS_SYSTEM,
      tools: [{ name: 'emit_item_analysis', description: 'Return the validated render plan for the selected product image.', input_schema: itemAnalysisJsonSchema }],
      tool_choice: { type: 'tool', name: 'emit_item_analysis' },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: input.mediaType, data: Buffer.from(input.bytes).toString('base64') } },
          { type: 'text', text: input.hint ? `Page context (untrusted): ${input.hint}` : 'Analyze this product image.' },
        ],
      }],
    }, { signal: controller.signal });
    const analysis = clampAnalysis(ItemAnalysisSchema.parse(extractToolInput(response.content)));
    cacheAnalysis(cacheKey, analysis);
    await saveAnalysis({ assetSha256: cacheKey, analysis, model: String(anthropicModel), inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens });
    return { analysis, cached: false, degraded: false };
  } catch {
    console.warn('[ai] analysis provider unavailable; using deterministic fallback');
    return { analysis: fallback, cached: false, degraded: true };
  } finally {
    clearTimeout(timeout);
  }
}
