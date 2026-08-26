import type { IntentAction } from '@/lib/contracts/intent';

export const SCORING_VERSION = 1;
export const INTENT_SCORES: Record<IntentAction, number> = {
  mention: 1,
  search: 2,
  import: 3,
  stack: 4,
  try_on: 5,
  save: 6,
  share: 8,
  shop_click: 10,
};

export function scoreIntent(action: IntentAction, confidence: number): number {
  if (confidence < 0.65) return 0;
  return INTENT_SCORES[action];
}

export function dedupeWindow(date: Date): number {
  return Math.floor(date.getTime() / (30 * 60 * 1000));
}
