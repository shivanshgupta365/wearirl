import { z } from 'zod';
import { consumeImportToken } from '@/lib/import/token';
import { ServerConfigurationError } from '@/lib/server/config';

export const runtime = 'nodejs';

const schema = z.object({ token: z.string().min(20).max(1000) });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Invalid import token' }, { status: 400 });
  try {
    const item = await consumeImportToken(parsed.data.token);
    if (!item) return Response.json({ error: 'Import token is invalid, expired, or already used.' }, { status: 410, headers: { 'cache-control': 'no-store' } });
    return Response.json({ item }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    const configuration = error instanceof ServerConfigurationError;
    return Response.json({ error: configuration ? 'Import delivery is not configured.' : 'Import delivery is temporarily unavailable.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
