import { recordIntentSignals } from '@/lib/intent/service';
import { ServerConfigurationError } from '@/lib/server/config';
import { assertPublicUrl, domainMatches } from '@/lib/server/remote-fetch';
import { sessionContext, withSessionCookie } from '@/lib/server/session';
import { verifyShopToken } from '@/lib/server/shop-token';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token') || '';
  if (token.length > 4_096) return Response.json({ error: 'Invalid merchant link' }, { status: 400, headers: { 'cache-control': 'no-store' } });
  let payload;
  try {
    payload = verifyShopToken(token);
  } catch (error) {
    if (error instanceof ServerConfigurationError) return Response.json({ error: 'Merchant links are not configured.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    throw error;
  }
  if (!payload || !domainMatches(payload.url, payload.sourceDomain)) return Response.json({ error: 'Invalid merchant link' }, { status: 400 });
  try { await assertPublicUrl(payload.url); }
  catch { return Response.json({ error: 'Merchant URL is not public' }, { status: 400 }); }
  let session;
  try {
    session = sessionContext(request);
  } catch (error) {
    if (error instanceof ServerConfigurationError) return Response.json({ error: 'Merchant links are not configured.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    throw error;
  }
  await recordIntentSignals({ signals: [{ brand: payload.brand, action: 'shop_click', confidence: 1, sourceDomain: payload.sourceDomain }], channel: 'manual', language: 'en-IN', sessionHash: session.hash }).catch(() => undefined);
  const response = Response.redirect(payload.url, 302);
  response.headers.set('cache-control', 'no-store');
  response.headers.set('referrer-policy', 'no-referrer');
  return withSessionCookie(response, session);
}
