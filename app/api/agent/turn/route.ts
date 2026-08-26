import { guardAgentResult } from '@/lib/ai/agent-guard';
import { heuristicAgentTurn } from '@/lib/ai/command-fallback';
import { getAgentProvider } from '@/lib/ai/provider';
import { allowAiCall } from '@/lib/ai/budget';
import { agentTurnRequestSchema } from '@/lib/contracts/agent';
import { ServerConfigurationError } from '@/lib/server/config';
import { sessionContext, withSessionCookie } from '@/lib/server/session';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = agentTurnRequestSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: 'Invalid agent turn', details: parsed.error.flatten() }, { status: 400 });

  const input = parsed.data;
  if (Buffer.byteLength(JSON.stringify(input.lookState), 'utf8') > 50_000) {
    return Response.json({ error: 'Look state is too large.' }, { status: 413, headers: { 'cache-control': 'no-store' } });
  }
  const fallback = heuristicAgentTurn(input);
  const provider = getAgentProvider();
  let session;
  try {
    session = sessionContext(request);
  } catch (error) {
    if (error instanceof ServerConfigurationError) return Response.json({ error: 'The agent is temporarily unavailable.', degraded: true }, { status: 503, headers: { 'cache-control': 'no-store' } });
    throw error;
  }
  if (!provider || !(await allowAiCall(session.hash))) {
    return withSessionCookie(Response.json({ ...fallback, provider: 'heuristic', degraded: true }, { headers: { 'cache-control': 'no-store' } }), session);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const raw = await provider.turn(input, controller.signal);
    const result = guardAgentResult(input, raw);
    return withSessionCookie(Response.json({ ...result, provider: provider.name, degraded: false }, { headers: { 'cache-control': 'no-store' } }), session);
  } catch {
    console.warn('[agent] provider unavailable; using deterministic parser');
    return withSessionCookie(Response.json({ ...fallback, provider: 'heuristic', degraded: true }, { headers: { 'cache-control': 'no-store' } }), session);
  } finally {
    clearTimeout(timeout);
  }
}
