import { supportedLocaleSchema } from '@/lib/contracts/intent';
import { transcribeWithSarvam, VoiceProviderUnavailableError } from '@/lib/voice/sarvam';
import { ServerConfigurationError } from '@/lib/server/config';
import { checkRateLimit, rateLimitResponse } from '@/lib/server/rate-limit';
import { sessionContext, withSessionCookie } from '@/lib/server/session';

export const runtime = 'nodejs';

const MAX_AUDIO_BYTES = 4_000_000;
const ALLOWED_AUDIO = new Set(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-wav']);

export async function POST(request: Request) {
  if (!process.env.SARVAM_API_KEY) return Response.json({ error: 'Voice is not configured.', degraded: true }, { status: 503, headers: { 'cache-control': 'no-store' } });
  let session;
  try {
    session = sessionContext(request);
  } catch (error) {
    if (error instanceof ServerConfigurationError) return Response.json({ error: 'Voice is not configured.', degraded: true }, { status: 503, headers: { 'cache-control': 'no-store' } });
    throw error;
  }
  const limited = rateLimitResponse(await checkRateLimit({ scope: 'voice-transcribe', sessionHash: session.hash, limit: 12, windowSeconds: 60 }));
  if (limited) return withSessionCookie(limited, session);
  const form = await request.formData().catch(() => null);
  if (!form) return withSessionCookie(Response.json({ error: 'Invalid audio form' }, { status: 400, headers: { 'cache-control': 'no-store' } }), session);
  const audio = form.get('audio');
  const locale = supportedLocaleSchema.safeParse(form.get('locale'));
  if (!(audio instanceof File) || !locale.success || audio.size < 1 || audio.size > MAX_AUDIO_BYTES || !ALLOWED_AUDIO.has(audio.type.split(';')[0])) {
    return withSessionCookie(Response.json({ error: 'Provide a supported audio recording under 4 MB and a launch locale.' }, { status: 400, headers: { 'cache-control': 'no-store' } }), session);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const transcript = await transcribeWithSarvam({ audio, locale: locale.data, signal: controller.signal });
    return withSessionCookie(Response.json({ transcript, locale: locale.data }, { headers: { 'cache-control': 'no-store' } }), session);
  } catch (error) {
    const unavailable = error instanceof VoiceProviderUnavailableError;
    return withSessionCookie(Response.json({ error: unavailable ? 'Voice is not configured.' : 'Voice transcription is temporarily unavailable.', degraded: true }, { status: unavailable ? 503 : 502, headers: { 'cache-control': 'no-store' } }), session);
  } finally {
    clearTimeout(timeout);
  }
}
