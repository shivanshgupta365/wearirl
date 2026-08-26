import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { analyzeImageBytes } from '@/lib/ai/analysis-service';
import { analyzeRequestSchema } from '@/lib/ai/schemas';
import { fetchPublicResource } from '@/lib/server/remote-fetch';
import { ServerConfigurationError } from '@/lib/server/config';
import { sessionContext, withSessionCookie } from '@/lib/server/session';

export const runtime = 'nodejs';

type SupportedMedia = 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';

function mediaTypeFor(contentType: string): SupportedMedia {
  if (contentType.includes('png')) return 'image/png';
  if (contentType.includes('gif')) return 'image/gif';
  if (contentType.includes('jpeg') || contentType.includes('jpg')) return 'image/jpeg';
  return 'image/webp';
}

async function selectedImage(assetUrl: string, request: Request): Promise<{ bytes: Uint8Array; hashBytes: Uint8Array; mediaType: SupportedMedia } | null> {
  try {
    const url = new URL(assetUrl);
    if (url.origin === new URL(request.url).origin && /^\/demo\/[a-zA-Z0-9._/-]+$/.test(url.pathname)) {
      const publicRoot = path.resolve(process.cwd(), 'public');
      const filePath = path.resolve(publicRoot, `.${url.pathname}`);
      if (!filePath.startsWith(`${publicRoot}${path.sep}`)) return null;
      const original = await readFile(filePath);
      if (original.byteLength > 4_000_000) return null;
      const bytes = url.pathname.endsWith('.svg') ? await sharp(original).png().toBuffer() : original;
      return { bytes, hashBytes: original, mediaType: url.pathname.endsWith('.svg') ? 'image/png' : mediaTypeFor(url.pathname) };
    }
    const remote = await fetchPublicResource(assetUrl, { maxBytes: 4_000_000, allowedTypes: /^image\/(?:jpeg|png|webp|gif)$/ });
    return { bytes: remote.bytes, hashBytes: remote.bytes, mediaType: mediaTypeFor(remote.contentType) };
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const parsed = analyzeRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Invalid analysis request', details: parsed.error.flatten() }, { status: 400 });
  let session;
  try {
    session = sessionContext(request);
  } catch (error) {
    if (error instanceof ServerConfigurationError) return Response.json({ error: 'Product analysis is temporarily unavailable.', degraded: true }, { status: 503, headers: { 'cache-control': 'no-store' } });
    throw error;
  }
  const image = await selectedImage(parsed.data.assetUrl, request);
  const suppliedHash = parsed.data.assetSha256.toLowerCase();
  if (image && createHash('sha256').update(image.hashBytes).digest('hex') !== suppliedHash) {
    return withSessionCookie(Response.json({ error: 'The image does not match its content hash.' }, { status: 409, headers: { 'cache-control': 'no-store' } }), session);
  }
  const result = await analyzeImageBytes({
    assetSha256: suppliedHash,
    bytes: image?.bytes,
    mediaType: image?.mediaType,
    hint: parsed.data.hint,
    sessionId: session.hash,
  });
  return withSessionCookie(Response.json(result, { headers: { 'cache-control': 'no-store' } }), session);
}
