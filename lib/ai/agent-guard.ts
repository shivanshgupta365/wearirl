import type { AgentAction, AgentTurnRequest, AgentTurnResult } from '@/lib/contracts/agent';
import type { IntentSignal } from '@/lib/contracts/intent';

export function guardAgentResult(request: AgentTurnRequest, result: AgentTurnResult): AgentTurnResult {
  const catalogIds = new Set(request.catalog.map((item) => item.itemId));
  const actions = result.actions.filter((action): action is AgentAction => {
    if (action.type === 'open_shop') return catalogIds.has(action.itemId);
    if (action.type !== 'mutate_look') return true;
    const mutation = action.mutation;
    if ('itemId' in mutation) return catalogIds.has(mutation.itemId);
    return true;
  }).slice(0, 6);

  const knownBrands = new Set(request.catalog.flatMap((item) => [item.source?.brand, item.source?.merchant]).filter(Boolean).map((value) => value!.toLowerCase()));
  const utterance = request.utterance.toLowerCase();
  const intentSignals = result.intentSignals.filter((signal): signal is IntentSignal => {
    const brand = signal.brand.toLowerCase();
    return knownBrands.has(brand) || utterance.includes(brand);
  }).slice(0, 8);

  return {
    actions: actions.length ? actions : [{ type: 'no_op', reason: 'Provider result contained no valid action.' }],
    intentSignals,
    reply: { ...result.reply, locale: request.locale, speak: request.source === 'voice' },
  };
}
