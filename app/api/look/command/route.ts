import { POST as agentTurn } from '@/app/api/agent/turn/route';

export const runtime = 'nodejs';

// Backward-compatible route for early clients. New clients call /api/agent/turn.
export const POST = agentTurn;
