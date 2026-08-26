import { z } from 'zod';
import { supportedLocaleSchema, intentSignalSchema } from '@/lib/contracts/intent';
import { itemCategorySchema } from '@/lib/ai/schemas';
import { lookMutationSchema } from '@/lib/look/mutations';
import { slotIdSchema } from '@/lib/look/slots';
import type { CatalogSummary, LookState } from '@/lib/look/types';

export const agentSourceSchema = z.enum(['text', 'voice']);
export const agentSurfaceSchema = z.enum(['discovery', 'mirror', 'extension']);

export const searchTargetSchema = z.enum(['google', 'pinterest', 'zara', 'nike', 'lifestyle', 'web']);
export type SearchTarget = z.infer<typeof searchTargetSchema>;

export const agentActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('open_search'), target: searchTargetSchema, query: z.string().trim().min(1).max(240) }),
  z.object({ type: z.literal('open_mirror') }),
  z.object({ type: z.literal('mutate_look'), mutation: lookMutationSchema }),
  z.object({ type: z.literal('capture') }),
  z.object({ type: z.literal('share') }),
  z.object({ type: z.literal('open_shop'), itemId: z.string().min(1).max(200) }),
  z.object({ type: z.literal('no_op'), reason: z.string().max(160) }),
]);
export type AgentAction = z.infer<typeof agentActionSchema>;

const catalogSummarySchema = z.object({
  itemId: z.string().min(1).max(200),
  title: z.string().max(160),
  category: itemCategorySchema,
  slot: slotIdSchema.optional(),
  source: z.object({
    merchant: z.string().max(100).optional(),
    brand: z.string().max(100).optional(),
    sourceDomain: z.string().max(255).optional(),
    productUrl: z.string().url().max(2048),
    priceCents: z.number().int().nonnegative().optional(),
    currency: z.string().max(8).optional(),
    sku: z.string().max(100).optional(),
  }).optional(),
});

export const agentTurnRequestSchema = z.object({
  source: agentSourceSchema,
  locale: supportedLocaleSchema,
  utterance: z.string().trim().min(1).max(500),
  surface: agentSurfaceSchema,
  lookState: z.custom<LookState>((value) => typeof value === 'object' && value !== null),
  catalog: z.array(catalogSummarySchema).max(100),
});

export const agentTurnResultSchema = z.object({
  actions: z.array(agentActionSchema).max(6),
  intentSignals: z.array(intentSignalSchema).max(8),
  reply: z.object({
    text: z.string().max(240),
    locale: supportedLocaleSchema,
    speak: z.boolean(),
  }),
});

export type AgentTurnRequest = z.infer<typeof agentTurnRequestSchema> & {
  lookState: LookState;
  catalog: CatalogSummary[];
};
export type AgentTurnResult = z.infer<typeof agentTurnResultSchema>;
