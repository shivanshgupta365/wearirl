import { createHash } from 'node:crypto';
import { nanoid } from 'nanoid';
import { analyzeImageBytes } from '@/lib/ai/analysis-service';
import { productImportDraftSchema } from '@/lib/contracts/import';
import { intentSignalSchema } from '@/lib/contracts/intent';
import { normalizeProductAsset } from '@/lib/import/normalize';
import { issueImportToken } from '@/lib/import/token';
import { defaultSlotForCategory } from '@/lib/look/slots';
import type { CatalogItem } from '@/lib/look/types';
import { recordIntentSignals } from '@/lib/intent/service';
import { ServerConfigurationError } from '@/lib/server/config';
import { checkRateLimit, rateLimitResponse } from '@/lib/server/rate-limit';
import { assertPublicUrl, domainMatches, fetchPublicResource } from '@/lib/server/remote-fetch';
import { sessionContext, withSessionCookie } from '@/lib/server/session';
import { issueShopToken } from '@/lib/server/shop-token';

export const runtime = 'nodejs';

const LAUNCH_CATEGORIES = new Set(['eyewear', 'headwear', 'top', 'jacket', 'nails']);

export async function POST(request: Request) {
  const parsed = productImportDraftSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Invalid import draft', details: parsed.error.flatten() }, { status: 400 });
  const draft = parsed.data;
  if (!domainMatches(draft.pageUrl, draft.sourceDomain)) return Response.json({ error: 'Source domain does not match the product page.' }, { status: 400 });
  let session;
  try {
    session = sessionContext(request);
  } catch (error) {
    if (error instanceof ServerConfigurationError) return Response.json({ error: 'Product import is not configured.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    throw error;
  }
  const limited = rateLimitResponse(await checkRateLimit({ scope: 'import', sessionHash: session.hash, limit: 8, windowSeconds: 600 }));
  if (limited) return withSessionCookie(limited, session);

  try {
    await assertPublicUrl(draft.pageUrl);
    const remote = await fetchPublicResource(draft.imageUrl, { maxBytes: 8_000_000, allowedTypes: /^image\/(?:jpeg|png|webp)$/ });
    const sha256 = createHash('sha256').update(remote.bytes).digest('hex');
    const normalized = await normalizeProductAsset({ bytes: remote.bytes, contentType: remote.contentType, sourceUrl: remote.finalUrl, sha256 });
    const analysisResult = await analyzeImageBytes({ assetSha256: sha256, bytes: remote.bytes, mediaType: remote.contentType as 'image/jpeg' | 'image/png' | 'image/webp', hint: [draft.title, draft.brandHint, draft.categoryHint].filter(Boolean).join(' · '), sessionId: session.hash });
    const analysis = analysisResult.analysis;
    const categorySupported = LAUNCH_CATEGORIES.has(analysis.category);
    const geometryOkay = analysis.anchors.length >= (analysis.category === 'eyewear' ? 3 : 1);
    const status = normalized.status !== 'ready'
      ? normalized.status
      : !categorySupported
        ? 'unsupported_category'
        : analysis.confidence < 0.75 || !geometryOkay
          ? 'needs_better_image'
          : 'ready';
    const itemId = `import-${nanoid(12)}`;
    const item: CatalogItem = {
      itemId,
      title: draft.title || `${draft.brandHint || draft.sourceDomain} product`,
      category: analysis.category,
      slot: defaultSlotForCategory(analysis.category) ?? undefined,
      assetUrl: normalized.url,
      assetSha256: sha256,
      analysis,
      importStatus: status,
      source: {
        merchant: draft.sourceDomain,
        brand: draft.brandHint,
        sourceDomain: draft.sourceDomain,
        productUrl: draft.pageUrl,
        priceCents: draft.price === undefined ? undefined : Math.round(draft.price * 100),
        currency: draft.currency,
        shopToken: issueShopToken({ url: draft.pageUrl, brand: draft.brandHint || draft.sourceDomain, sourceDomain: draft.sourceDomain }),
      },
    };
    const token = await issueImportToken(item);
    const importSignal = intentSignalSchema.parse({ brand: draft.brandHint || draft.sourceDomain, action: 'import', confidence: draft.brandHint ? 0.95 : 0.7, productId: itemId, category: analysis.category, sourceDomain: draft.sourceDomain });
    await recordIntentSignals({ signals: [importSignal], channel: 'extension', language: 'en-IN', sessionHash: session.hash }).catch(() => undefined);
    const reason = status === 'ready' ? undefined : normalized.reason || (status === 'unsupported_category' ? 'This category is saved with its source but is not in the live alpha.' : 'The image or analysis did not pass the live-render quality gate.');
    return withSessionCookie(Response.json({ token, itemId, status, item, reason }, { status: 201, headers: { 'cache-control': 'no-store' } }), session);
  } catch (error) {
    const configuration = error instanceof ServerConfigurationError;
    return withSessionCookie(Response.json(
      { error: configuration ? 'Product import is not configured.' : 'Product import failed', reason: configuration ? 'Required server infrastructure is unavailable.' : 'The selected product image could not be imported safely.' },
      { status: configuration ? 503 : 422, headers: { 'cache-control': 'no-store' } },
    ), session);
  }
}
