import sharp from 'sharp';
import { z } from 'zod';
import { ItemAnalysisSchema, itemCategorySchema } from '@/lib/ai/schemas';
import { recordIntentSignals } from '@/lib/intent/service';
import { savePublicLook } from '@/lib/looks/service';
import { slotIdSchema } from '@/lib/look/slots';
import type { CatalogItem, LookState } from '@/lib/look/types';
import { canonicalAppOrigin, ServerConfigurationError } from '@/lib/server/config';
import { checkRateLimit, rateLimitResponse } from '@/lib/server/rate-limit';
import { sessionContext, withSessionCookie } from '@/lib/server/session';

export const runtime = 'nodejs';

const httpUrlSchema = z.string().url().max(2_048).refine((value) => /^https?:\/\//i.test(value), 'Expected an HTTP(S) URL');
function safeCaptureAssetUrl(value: string): boolean {
  if (/^\/demo\/[a-zA-Z0-9._/-]+$/.test(value)) return true;
  if (process.env.NODE_ENV !== 'production' && /^data:image\/(?:png|webp|jpeg);base64,/i.test(value)) return true;
  try {
    const url = new URL(value);
    const appOrigin = process.env.NEXT_PUBLIC_APP_ORIGIN ? new URL(process.env.NEXT_PUBLIC_APP_ORIGIN).origin : '';
    return url.protocol === 'https:' && (url.hostname.endsWith('.public.blob.vercel-storage.com') || Boolean(appOrigin && url.origin === appOrigin));
  } catch {
    return false;
  }
}

const sourceSchema = z.object({
  merchant: z.string().trim().min(1).max(100).optional(),
  brand: z.string().trim().min(1).max(100).optional(),
  sourceDomain: z.string().trim().min(1).max(255).optional(),
  productUrl: httpUrlSchema,
  priceCents: z.number().int().nonnegative().max(10_000_000_000).optional(),
  currency: z.string().trim().max(8).optional(),
  sku: z.string().trim().max(100).optional(),
  shopToken: z.string().min(20).max(4_096).optional(),
}).strict();
const catalogItemSchema = z.object({
  itemId: z.string().min(1).max(200),
  title: z.string().trim().min(1).max(200),
  category: itemCategorySchema,
  slot: slotIdSchema.optional(),
  assetUrl: z.string().min(1).max(8_500_000).refine(safeCaptureAssetUrl, 'Unsafe asset URL').optional(),
  assetSha256: z.string().regex(/^[0-9a-f]{64}$/i).optional(),
  analysis: ItemAnalysisSchema.optional(),
  source: sourceSchema.optional(),
  importStatus: z.enum(['ready', 'analyzing', 'needs_better_image', 'unsupported_category', 'normalization_unavailable']).optional(),
}).strict();
const slotStackSchema = z.object({ itemIds: z.array(z.string().min(1).max(200)).max(40), activeIndex: z.number().int().nonnegative() }).strict();
const lookStateSchema = z.object({
  slots: z.object({ eyes: slotStackSchema.optional(), head: slotStackSchema.optional(), torso: slotStackSchema.optional(), hands: slotStackSchema.optional() }).strict(),
  focusedSlot: slotIdSchema.nullable(),
  layerOrder: z.array(slotIdSchema).min(1).max(4).refine((items) => new Set(items).size === items.length),
  overrides: z.record(z.string().min(1).max(200), z.object({
    width_ratio: z.number().finite().min(0.3).max(3).optional(),
    length_ratio: z.number().finite().min(0.3).max(3).optional(),
    smoothing: z.number().finite().min(0).max(1).optional(),
    offset_y: z.number().finite().min(-2).max(2).optional(),
    hex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  }).strict()),
  version: z.number().int().nonnegative().max(1_000_000),
}).strict();
const metadataSchema = z.object({ state: lookStateSchema, items: z.array(catalogItemSchema).max(40) }).strict().superRefine((value, context) => {
  const byId = new Map(value.items.map((item) => [item.itemId, item]));
  if (byId.size !== value.items.length) context.addIssue({ code: z.ZodIssueCode.custom, message: 'Catalog item IDs must be unique.', path: ['items'] });
  if (Object.keys(value.state.overrides).length > 40) context.addIssue({ code: z.ZodIssueCode.custom, message: 'Too many item overrides.', path: ['state', 'overrides'] });
  for (const [slot, stack] of Object.entries(value.state.slots)) {
    if (!stack) continue;
    if (stack.itemIds.length === 0 || stack.activeIndex >= stack.itemIds.length || new Set(stack.itemIds).size !== stack.itemIds.length) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid slot stack.', path: ['state', 'slots', slot] });
    }
    for (const itemId of stack.itemIds) {
      const item = byId.get(itemId);
      if (!item || item.slot !== slot) context.addIssue({ code: z.ZodIssueCode.custom, message: 'Slot stacks may reference only matching catalog items.', path: ['state', 'slots', slot, 'itemIds'] });
    }
  }
  for (const itemId of Object.keys(value.state.overrides)) if (!byId.has(itemId)) context.addIssue({ code: z.ZodIssueCode.custom, message: 'Overrides must reference a catalog item.', path: ['state', 'overrides', itemId] });
});

export async function POST(request: Request) {
  if (process.env.NODE_ENV === 'production' && (!process.env.BLOB_READ_WRITE_TOKEN || !process.env.DATABASE_URL)) {
    return Response.json({ error: 'Public capture storage is not configured.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }

  let session: ReturnType<typeof sessionContext>;
  try {
    session = sessionContext(request);
  } catch (error) {
    if (error instanceof ServerConfigurationError) return Response.json({ error: 'Public capture storage is not configured.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    throw error;
  }
  const limited = rateLimitResponse(await checkRateLimit({ scope: 'capture', sessionHash: session.hash, limit: 10, windowSeconds: 600 }));
  if (limited) return withSessionCookie(limited, session);

  const form = await request.formData().catch(() => null);
  if (!form) return withSessionCookie(Response.json({ error: 'Invalid capture request' }, { status: 400, headers: { 'cache-control': 'no-store' } }), session);
  const image = form.get('image');
  const rawMetadata = form.get('metadata');
  if (!(image instanceof File) || typeof rawMetadata !== 'string' || image.size < 1 || image.size > 5_000_000 || !/^image\/(?:webp|png|jpeg)$/.test(image.type)) {
    return withSessionCookie(Response.json({ error: 'Capture must be a WebP, PNG, or JPEG under 5 MB.' }, { status: 400, headers: { 'cache-control': 'no-store' } }), session);
  }
  let parsedJson: unknown;
  try { parsedJson = JSON.parse(rawMetadata); } catch { return withSessionCookie(Response.json({ error: 'Invalid capture metadata' }, { status: 400, headers: { 'cache-control': 'no-store' } }), session); }
  const metadata = metadataSchema.safeParse(parsedJson);
  if (!metadata.success) return withSessionCookie(Response.json({ error: 'Invalid capture metadata' }, { status: 400, headers: { 'cache-control': 'no-store' } }), session);

  let safeImage: Buffer;
  try {
    safeImage = await sharp(new Uint8Array(await image.arrayBuffer()), { failOn: 'error', limitInputPixels: 24_000_000 })
      .rotate()
      .resize({ width: 2_048, height: 2_048, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88 })
      .toBuffer();
  } catch {
    return withSessionCookie(Response.json({ error: 'Capture image data is invalid.' }, { status: 400, headers: { 'cache-control': 'no-store' } }), session);
  }

  try {
    const origin = canonicalAppOrigin(request);
    const state = metadata.data.state as LookState;
    const items = metadata.data.items as CatalogItem[];
    const stored = await savePublicLook({ state, items, image: new Uint8Array(safeImage), contentType: 'image/webp', sessionHash: session.hash });
    const brands = [...new Set(items.map((item) => item.source?.brand).filter((brand): brand is string => Boolean(brand)))];
    if (brands.length) await recordIntentSignals({ signals: brands.map((brand) => ({ brand, action: 'save', confidence: 1 })), channel: 'manual', language: 'en-IN', sessionHash: session.hash }).catch(() => undefined);
    return withSessionCookie(Response.json({ lookId: stored.id, url: `${origin}/look/${stored.id}` }, { status: 201, headers: { 'cache-control': 'no-store' } }), session);
  } catch (error) {
    const configuration = error instanceof ServerConfigurationError;
    return withSessionCookie(Response.json({ error: configuration ? 'Public capture storage is not configured.' : 'Capture storage is temporarily unavailable.' }, { status: 503, headers: { 'cache-control': 'no-store' } }), session);
  }
}
