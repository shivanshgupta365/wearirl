import { createDecartClient } from '@decartai/sdk';
import { canonicalAppOrigin, ServerConfigurationError } from '@/lib/server/config';
import { checkRateLimit, rateLimitResponse } from '@/lib/server/rate-limit';
import { sessionContext, withSessionCookie } from '@/lib/server/session';

export const runtime = 'nodejs';

const MODEL = 'lucy-vton-latest';

export async function POST(request: Request) {
  let session;
  try {
    session = sessionContext(request);
  } catch (error) {
    if (error instanceof ServerConfigurationError) return Response.json({ error: 'Natural motion is not configured.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    throw error;
  }
  const limited = rateLimitResponse(await checkRateLimit({ scope: 'decart-session', sessionHash: session.hash, limit: 8, windowSeconds: 600 }));
  if (limited) return withSessionCookie(limited, session);

  const apiKey = process.env.DECART_API_KEY?.trim();
  if (!apiKey) {
    return withSessionCookie(Response.json(
      { error: 'Natural motion needs DECART_API_KEY.', code: 'DECART_NOT_CONFIGURED' },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    ), session);
  }

  try {
    const client = createDecartClient({ apiKey, telemetry: false });
    const token = await client.tokens.create({
      expiresIn: 600,
      allowedModels: [MODEL],
      allowedOrigins: [canonicalAppOrigin(request)],
      constraints: { realtime: { maxSessionDuration: 900 } },
      metadata: { surface: 'wearirl-motion-mirror', session: session.hash.slice(0, 16) },
    });
    return withSessionCookie(Response.json(
      { apiKey: token.apiKey, expiresAt: token.expiresAt, model: MODEL },
      { headers: { 'cache-control': 'no-store' } },
    ), session);
  } catch {
    return withSessionCookie(Response.json(
      { error: 'The natural-motion provider is temporarily unavailable.', code: 'DECART_UNAVAILABLE' },
      { status: 502, headers: { 'cache-control': 'no-store' } },
    ), session);
  }
}
