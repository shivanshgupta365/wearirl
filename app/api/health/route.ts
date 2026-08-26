import { access } from 'node:fs/promises';
import path from 'node:path';
import { adminAuthConfigured } from '@/lib/auth';
import { getPrisma } from '@/lib/db/prisma';

export const runtime = 'nodejs';

async function settlesWithin<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function validProductionOrigin(): boolean {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_APP_ORIGIN || '');
    return url.protocol === 'https:' && !url.username && !url.password && url.origin !== 'null';
  } catch {
    return false;
  }
}

export async function GET() {
  const visionFiles = ['face_landmarker.task', 'pose_landmarker_lite.task', 'hand_landmarker.task', 'selfie_multiclass_256x256.tflite'];
  const vision = await Promise.all(visionFiles.map((file) => access(path.join(process.cwd(), 'public/mediapipe', file)).then(() => true).catch(() => false)));
  const prisma = getPrisma();
  const database = prisma ? Boolean(await settlesWithin(prisma.$queryRaw`SELECT 1`, 2_500)) : false;
  const redisConfigured = Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
  const production = process.env.NODE_ENV === 'production';
  const sessionHmacConfigured = (process.env.SESSION_HMAC_SECRET?.trim().length ?? 0) >= 32;
  const originConfigured = validProductionOrigin();
  const checks = {
    database: { ok: database, configured: Boolean(process.env.DATABASE_URL) },
    storage: { ok: Boolean(process.env.BLOB_READ_WRITE_TOKEN), configured: Boolean(process.env.BLOB_READ_WRITE_TOKEN) },
    agent: { ok: Boolean(process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY), configured: Boolean(process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY) },
    motionTryOn: { ok: Boolean(process.env.DECART_API_KEY), configured: Boolean(process.env.DECART_API_KEY), model: 'lucy-vton-latest' },
    sarvam: { ok: Boolean(process.env.SARVAM_API_KEY), configured: Boolean(process.env.SARVAM_API_KEY) },
    matting: { ok: Boolean(process.env.FAL_KEY), configured: Boolean(process.env.FAL_KEY), localTransparentAssets: true },
    redis: { ok: redisConfigured, configured: redisConfigured },
    visionAssets: { ok: vision.every(Boolean), files: Object.fromEntries(visionFiles.map((file, index) => [file, vision[index]])) },
    sessionHmac: { ok: production ? sessionHmacConfigured : true, configured: sessionHmacConfigured },
    canonicalOrigin: { ok: production ? originConfigured : true, configured: Boolean(process.env.NEXT_PUBLIC_APP_ORIGIN) },
    adminAuth: { ok: adminAuthConfigured(), configured: adminAuthConfigured() },
  };
  const critical = checks.visionAssets.ok && checks.sessionHmac.ok && checks.canonicalOrigin.ok;
  return Response.json({ status: critical ? (Object.values(checks).every((check) => check.ok) ? 'ok' : 'degraded') : 'error', checks, timestamp: new Date().toISOString() }, { status: critical ? 200 : 503, headers: { 'cache-control': 'no-store' } });
}
