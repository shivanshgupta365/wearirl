'use client';

import type { AgentAction } from '@/lib/contracts/agent';

export type InteractionSource = 'manual' | 'voice' | 'gesture' | 'extension' | 'agent';

export interface InteractionEnvelope {
  action: AgentAction;
  source: InteractionSource;
  emittedAt: number;
}

type Listener = (event: InteractionEnvelope) => void;

class InteractionBus {
  private listeners = new Set<Listener>();

  dispatch(action: AgentAction, source: InteractionSource): void {
    const envelope = { action, source, emittedAt: performance.now() };
    for (const listener of this.listeners) listener(envelope);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const interactionBus = new InteractionBus();
