import { z } from 'zod';

export const supportedLocaleSchema = z.enum(['en-IN', 'hi-IN', 'kn-IN']);
export type SupportedLocale = z.infer<typeof supportedLocaleSchema>;

export const intentActionSchema = z.enum([
  'mention',
  'search',
  'import',
  'stack',
  'try_on',
  'save',
  'share',
  'shop_click',
]);
export type IntentAction = z.infer<typeof intentActionSchema>;

export const intentChannelSchema = z.enum(['manual', 'voice', 'gesture', 'extension']);
export type IntentChannel = z.infer<typeof intentChannelSchema>;

export const intentSignalSchema = z.object({
  brand: z.string().trim().min(1).max(100),
  action: intentActionSchema,
  confidence: z.number().min(0).max(1),
  productId: z.string().max(200).optional(),
  category: z.string().max(60).optional(),
  sourceDomain: z.string().max(255).optional(),
});
export type IntentSignal = z.infer<typeof intentSignalSchema>;

export interface NormalizedIntentEvent {
  brandId: string;
  action: IntentAction;
  channel: IntentChannel;
  language: SupportedLocale;
  sessionHash: string;
  productId?: string;
  category?: string;
  sourceDomain?: string;
  confidence: number;
  score: number;
  scoringVersion: number;
  occurredAt: string;
}
