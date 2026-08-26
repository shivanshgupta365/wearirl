import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { heuristicAnalyticsSpec } from '@/lib/admin/query';
import { intentDashboard } from '@/lib/intent/service';

export const runtime = 'nodejs';
const schema = z.object({ question: z.string().trim().min(2).max(300) });

export async function POST(request: Request) {
  const headers = { 'cache-control': 'private, no-store' };
  try {
    const access = await requireAdmin();
    if (!access.allowed) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: 'Invalid analytics question' }, { status: 400, headers });
    // The closed spec is deterministic when AI is absent. It never accepts SQL.
    const spec = heuristicAnalyticsSpec(parsed.data.question);
    const dashboard = await intentDashboard(spec.days);
    const rows = spec.groupBy === 'brand'
      ? dashboard.leaderboard.map((row) => ({ label: row.brandName, value: row[spec.metric === 'distinct_sessions' ? 'distinctSessions' : spec.metric === 'shop_clicks' ? 'shopClicks' : spec.metric === 'qualified_score' ? 'qualifiedScore' : spec.metric] }))
      : dashboard.breakdowns[spec.groupBy].map((row) => ({ label: row.label, value: row[spec.metric === 'distinct_sessions' ? 'distinctSessions' : spec.metric === 'shop_clicks' ? 'shopClicks' : spec.metric === 'qualified_score' ? 'qualifiedScore' : spec.metric] }));
    rows.sort((a, b) => spec.direction === 'desc' ? b.value - a.value : a.value - b.value);
    return Response.json({ spec, rows: rows.slice(0, spec.limit), note: dashboard.totals.events ? 'Computed from qualified normalized events.' : 'No qualifying activity has occurred in this period.' }, { headers });
  } catch {
    return Response.json({ error: 'Analytics are temporarily unavailable.' }, { status: 503, headers });
  }
}
