/**
 * Category kill-switches and debug gating.
 *
 * PRD §20: "Feature flag to disable unstable categories during judging."
 * Stubbed from Phase 1 so nothing later has to retrofit a gate.
 *
 * Resolution order (last wins):
 *   1. built-in defaults
 *   2. NEXT_PUBLIC_ENABLED_CATEGORIES env  (comma separated, or "*")
 *   3. ?categories=eyewear,top query param (client only — stage override)
 */

export const ALL_CATEGORIES = [
  'eyewear',
  'top',
  'dress',
  'jacket',
  'hair',
  'headwear',
  'jewelry',
  'nails',
] as const;

export type Category = (typeof ALL_CATEGORIES)[number];

/** Only what the renderers actually support today. Widen as phases land. */
const DEFAULT_ENABLED: Category[] = ['eyewear', 'headwear', 'top', 'jacket', 'nails'];

function parseList(raw: string | null | undefined): Category[] | null {
  if (!raw) return null;
  if (raw.trim() === '*') return [...ALL_CATEGORIES];
  const wanted = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const valid = wanted.filter((s): s is Category =>
    (ALL_CATEGORIES as readonly string[]).includes(s),
  );
  return valid.length ? valid : null;
}

export function enabledCategories(search?: string): Set<Category> {
  const fromEnv = parseList(process.env.NEXT_PUBLIC_ENABLED_CATEGORIES);
  const fromQuery =
    typeof search === 'string'
      ? parseList(new URLSearchParams(search).get('categories'))
      : null;
  return new Set(fromQuery ?? fromEnv ?? DEFAULT_ENABLED);
}

export function isCategoryEnabled(c: Category, search?: string): boolean {
  return enabledCategories(search).has(c);
}

/**
 * Debug surfaces (/debug, FPS overlay, landmark overlay).
 * On in development; in production requires an explicit opt-in so judges
 * never see FPS counters or landmark dots (PRD §12).
 */
export const DEBUG_ENABLED =
  process.env.NODE_ENV !== 'production' ||
  process.env.NEXT_PUBLIC_ENABLE_DEBUG === '1';
