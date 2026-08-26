import { z } from 'zod';

export const importStatusSchema = z.enum([
  'ready',
  'analyzing',
  'needs_better_image',
  'unsupported_category',
  'normalization_unavailable',
]);
export type ImportStatus = z.infer<typeof importStatusSchema>;

export const productImportDraftSchema = z.object({
  pageUrl: z.string().url().max(2048),
  imageUrl: z.string().url().max(2048),
  title: z.string().trim().max(200).optional(),
  brandHint: z.string().trim().max(100).optional(),
  categoryHint: z.string().trim().max(80).optional(),
  price: z.number().nonnegative().max(100_000_000).optional(),
  currency: z.string().trim().toUpperCase().length(3).optional(),
  sourceDomain: z.string().trim().toLowerCase().max(255),
  metadataSource: z.enum(['jsonld', 'opengraph', 'selected-image']),
});
export type ProductImportDraft = z.infer<typeof productImportDraftSchema>;

export const importResultSchema = z.object({
  token: z.string().min(20),
  itemId: z.string().min(1),
  status: importStatusSchema,
  item: z.unknown().optional(),
  reason: z.string().max(240).optional(),
});
export type ImportResult = z.infer<typeof importResultSchema>;
