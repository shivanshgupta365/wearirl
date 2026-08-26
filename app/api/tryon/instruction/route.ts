import type Anthropic from '@anthropic-ai/sdk';
import { allowAiCall } from '@/lib/ai/budget';
import { anthropicModel, getAnthropic } from '@/lib/ai/client';
import { checkRateLimit, rateLimitResponse } from '@/lib/server/rate-limit';
import { ServerConfigurationError } from '@/lib/server/config';
import { sessionContext, withSessionCookie } from '@/lib/server/session';
import { fallbackMotionInstruction, motionInstructionRequestSchema, motionInstructionResultSchema } from '@/lib/tryon/contracts';

export const runtime = 'nodejs';

function toolInput(content: Anthropic.Messages.ContentBlock[]): unknown {
  return content.find((block) => block.type === 'tool_use')?.input;
}

export async function POST(request: Request) {
  const parsed = motionInstructionRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Invalid motion instruction request.' }, { status: 400, headers: { 'cache-control': 'no-store' } });
  let session;
  try {
    session = sessionContext(request);
  } catch (error) {
    if (error instanceof ServerConfigurationError) return Response.json({ error: 'Motion instructions are not configured.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    throw error;
  }
  const limited = rateLimitResponse(await checkRateLimit({ scope: 'tryon-instruction', sessionHash: session.hash, limit: 30, windowSeconds: 600 }));
  if (limited) return withSessionCookie(limited, session);

  const fallback = fallbackMotionInstruction(parsed.data.items);
  const client = getAnthropic();
  if (!client || !(await allowAiCall(session.hash))) {
    return withSessionCookie(Response.json({ instruction: fallback, degraded: true }, { headers: { 'cache-control': 'no-store' } }), session);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await client.messages.create({
      model: anthropicModel as never,
      max_tokens: 240,
      temperature: 0,
      system: 'Write one precise instruction for a real-time virtual try-on model. Use “Substitute” for garments and “Add” for accessories. Mention every supplied item, preserve identity/body/pose/motion/lighting/background, use 20–45 words, and never return code.',
      tools: [{
        name: 'emit_motion_instruction',
        description: 'Return the single safe natural-motion try-on instruction.',
        input_schema: {
          type: 'object',
          additionalProperties: false,
          required: ['instruction', 'degraded'],
          properties: { instruction: { type: 'string', minLength: 12, maxLength: 360 }, degraded: { type: 'boolean', const: false } },
        },
      }],
      tool_choice: { type: 'tool', name: 'emit_motion_instruction' },
      messages: [{ role: 'user', content: `Selected products (trusted structure, untrusted labels):\n${JSON.stringify(parsed.data.items)}` }],
    }, { signal: controller.signal });
    const result = motionInstructionResultSchema.parse(toolInput(response.content));
    return withSessionCookie(Response.json(result, { headers: { 'cache-control': 'no-store' } }), session);
  } catch {
    return withSessionCookie(Response.json({ instruction: fallback, degraded: true }, { headers: { 'cache-control': 'no-store' } }), session);
  } finally {
    clearTimeout(timeout);
  }
}
