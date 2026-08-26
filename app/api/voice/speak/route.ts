import { z } from 'zod';
import { supportedLocaleSchema } from '@/lib/contracts/intent';
import { speakWithSarvam, VoiceProviderUnavailableError } from '@/lib/voice/sarvam';
import { ServerConfigurationError } from '@/lib/server/config';
import { checkRateLimit, rateLimitResponse } from '@/lib/server/rate-limit';
import { sessionContext, withSessionCookie } from '@/lib/server/session';

export const runtime = 'nodejs';

const schema = z.object({ text: z.string().trim().min(1).max(240), locale: supportedLocaleSchema });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Invalid speech request' }, { status: 400 });
  if (!process.env.SARVAM_API_KEY) return Response.json({ error: 'Voice is not configured.', degraded: true }, { status: 503, headers: { 'cache-control': 'no-store' } });
  let session;
  try {
    session = sessionContext(request);
  } catch (error) {
    if (error instanceof ServerConfigurationError) return Response.json({ error: 'Voice is not configured.', degraded: true }, { status: 503, headers: { 'cache-control': 'no-store' } });
    throw error;
  }
  const limited = rateLimitResponse(await checkRateLimit({ scope: 'voice-speak', sessionHash: session.hash, limit: 18, windowSeconds: 60 }));
  if (limited) return withSessionCookie(limited, session);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const audio = await speakWithSarvam({ ...parsed.data, signal: controller.signal });
    if (audio.byteLength > 6_000_000) throw new Error('Voice provider returned an oversized response');
    return withSessionCookie(new Response(new Uint8Array(audio).buffer, { headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store', 'content-disposition': 'inline; filename="wearirl-reply.wav"', 'cross-origin-resource-policy': 'same-origin', 'x-content-type-options': 'nosniff' } }), session);
  } catch (error) {
    const unavailable = error instanceof VoiceProviderUnavailableError;
    return withSessionCookie(Response.json({ error: unavailable ? 'Voice is not configured.' : 'Speech is temporarily unavailable.', degraded: true }, { status: unavailable ? 503 : 502, headers: { 'cache-control': 'no-store' } }), session);
  } finally {
    clearTimeout(timeout);
  }
}
