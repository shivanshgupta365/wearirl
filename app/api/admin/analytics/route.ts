import { requireAdmin } from '@/lib/auth';
import { intentDashboard } from '@/lib/intent/service';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const headers = { 'cache-control': 'private, no-store' };
  try {
    const access = await requireAdmin();
    if (!access.allowed) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
    const rawDays = new URL(request.url).searchParams.get('days');
    const days = rawDays && /^\d{1,2}$/.test(rawDays) ? Number(rawDays) : 30;
    return Response.json(await intentDashboard(days), { headers });
  } catch {
    return Response.json({ error: 'Analytics are temporarily unavailable.' }, { status: 503, headers });
  }
}
