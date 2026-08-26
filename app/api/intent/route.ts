import { z } from 'zod';
import { intentChannelSchema, intentSignalSchema, supportedLocaleSchema } from '@/lib/contracts/intent';
import { recordIntentSignals } from '@/lib/intent/service';
import { ServerConfigurationError } from '@/lib/server/config';
import { checkRateLimit, rateLimitResponse } from '@/lib/server/rate-limit';
import { sessionContext, withSessionCookie } from '@/lib/server/session';

export const runtime = 'nodejs';

const bodySchema = z.object({ signals: z.array(intentSignalSchema).min(1).max(12), channel: intentChannelSchema, language: supportedLocaleSchema });

export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Invalid intent payload', details: parsed.error.flatten() }, { status: 400 });
  let session;
  try {
    session = sessionContext(request);
  } catch (error) {
    if (error instanceof ServerConfigurationError) return Response.json({ error: 'Intent analytics is not configured.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    throw error;
  }
  const limited = rateLimitResponse(await checkRateLimit({ scope: 'intent', sessionHash: session.hash, limit: 120, windowSeconds: 60 }));
  if (limited) return withSessionCookie(limited, session);
  try {
    const result = await recordIntentSignals({ ...parsed.data, sessionHash: session.hash });
    return withSessionCookie(Response.json(result, { headers: { 'cache-control': 'no-store' } }), session);
  } catch {
    return withSessionCookie(Response.json({ error: 'Intent analytics is temporarily unavailable.' }, { status: 503, headers: { 'cache-control': 'no-store' } }), session);
  }
}
