import 'server-only';

import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { agentTurnResultJsonSchema } from '@/lib/ai/json-schemas';
import { COMMAND_SYSTEM } from '@/lib/ai/prompts';
import { getAnthropic, anthropicModel } from '@/lib/ai/client';
import { agentTurnResultSchema, type AgentTurnRequest, type AgentTurnResult } from '@/lib/contracts/agent';

export interface AgentProvider {
  readonly name: 'anthropic' | 'openai';
  turn(request: AgentTurnRequest, signal?: AbortSignal): Promise<AgentTurnResult>;
}

const payload = (request: AgentTurnRequest) => JSON.stringify({
  source: request.source,
  locale: request.locale,
  surface: request.surface,
  lookState: request.lookState,
  catalog: request.catalog,
  utterance: request.utterance,
});

function extractAnthropicToolInput(content: Anthropic.Messages.ContentBlock[]): unknown {
  return content.find((block) => block.type === 'tool_use')?.input;
}

class AnthropicAgentProvider implements AgentProvider {
  readonly name = 'anthropic' as const;

  constructor(private client: Anthropic) {}

  async turn(request: AgentTurnRequest, signal?: AbortSignal): Promise<AgentTurnResult> {
    const response = await this.client.messages.create({
      model: anthropicModel as never,
      max_tokens: 1_200,
      temperature: 0,
      system: COMMAND_SYSTEM,
      tools: [{ name: 'emit_agent_turn', description: 'Emit validated WearIRL actions, intent signals, and a short localized reply.', input_schema: agentTurnResultJsonSchema }],
      tool_choice: { type: 'tool', name: 'emit_agent_turn' },
      messages: [{ role: 'user', content: `Trusted application state and untrusted user input:\n${payload(request)}` }],
    }, { signal });
    return agentTurnResultSchema.parse(extractAnthropicToolInput(response.content));
  }
}

class OpenAiAgentProvider implements AgentProvider {
  readonly name = 'openai' as const;

  constructor(private client: OpenAI) {}

  async turn(request: AgentTurnRequest, signal?: AbortSignal): Promise<AgentTurnResult> {
    const response = await this.client.responses.parse({
      model: process.env.OPENAI_MODEL || 'gpt-5.6-sol',
      instructions: COMMAND_SYSTEM,
      input: payload(request),
      reasoning: { effort: 'low' },
      text: { format: zodTextFormat(agentTurnResultSchema, 'wearirl_agent_turn') },
    }, { signal });
    if (!response.output_parsed) throw new Error('OpenAI returned no structured result');
    return agentTurnResultSchema.parse(response.output_parsed);
  }
}

let openai: OpenAI | null = null;

export function getAgentProvider(): AgentProvider | null {
  const preferred = process.env.AI_PROVIDER?.toLowerCase() || 'anthropic';
  if (preferred === 'openai' && process.env.OPENAI_API_KEY) {
    openai ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    return new OpenAiAgentProvider(openai);
  }
  const anthropic = getAnthropic();
  if (anthropic) return new AnthropicAgentProvider(anthropic);
  if (process.env.OPENAI_API_KEY) {
    openai ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    return new OpenAiAgentProvider(openai);
  }
  return null;
}
