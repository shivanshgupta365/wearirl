import 'server-only';

import type { SupportedLocale } from '@/lib/contracts/intent';

const SARVAM_BASE = 'https://api.sarvam.ai';

export class VoiceProviderUnavailableError extends Error {}

function key(): string {
  const value = process.env.SARVAM_API_KEY;
  if (!value) throw new VoiceProviderUnavailableError('Sarvam voice is not configured');
  return value;
}

export async function transcribeWithSarvam(input: { audio: File; locale: SupportedLocale; signal?: AbortSignal }): Promise<string> {
  const body = new FormData();
  body.set('file', input.audio, 'wearirl-command.webm');
  body.set('model', process.env.SARVAM_STT_MODEL || 'saaras:v3');
  body.set('mode', 'codemix');
  body.set('language_code', input.locale);
  const response = await fetch(`${SARVAM_BASE}/speech-to-text`, {
    method: 'POST',
    headers: { 'api-subscription-key': key() },
    body,
    signal: input.signal,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Sarvam transcription failed (${response.status})`);
  const result = await response.json() as { transcript?: string };
  const transcript = result.transcript?.trim();
  if (!transcript) throw new Error('Sarvam returned an empty transcript');
  return transcript.slice(0, 500);
}

export async function speakWithSarvam(input: { text: string; locale: SupportedLocale; signal?: AbortSignal }): Promise<Uint8Array> {
  const response = await fetch(`${SARVAM_BASE}/text-to-speech`, {
    method: 'POST',
    headers: { 'api-subscription-key': key(), 'content-type': 'application/json' },
    body: JSON.stringify({
      text: input.text,
      target_language_code: input.locale,
      model: process.env.SARVAM_TTS_MODEL || 'bulbul:v3',
      speaker: process.env.SARVAM_TTS_SPEAKER || 'priya',
      pace: 1,
      speech_sample_rate: 24_000,
    }),
    signal: input.signal,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Sarvam speech generation failed (${response.status})`);
  const result = await response.json() as { audios?: string[] };
  const encoded = result.audios?.[0];
  if (!encoded) throw new Error('Sarvam returned no audio');
  return Buffer.from(encoded, 'base64');
}
