import type { SearchTarget } from '@/lib/contracts/agent';

const SEARCH_BASE: Record<Exclude<SearchTarget, 'web'>, string> = {
  google: 'https://www.google.com/search',
  pinterest: 'https://www.pinterest.com/search/pins/',
  zara: 'https://www.google.com/search',
  nike: 'https://www.nike.com/in/w',
  lifestyle: 'https://www.google.com/search',
};

function cleanQuery(query: string): string {
  return query.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240);
}

export function searchUrl(target: SearchTarget, rawQuery: string): string {
  const query = cleanQuery(rawQuery);
  if (!query) throw new Error('Search query is empty');
  if (target === 'pinterest') return `${SEARCH_BASE.pinterest}?q=${encodeURIComponent(query)}`;
  if (target === 'nike') return `${SEARCH_BASE.nike}?vst=${encodeURIComponent(query.replace(/\bnike\b/ig, '').trim() || query)}`;
  if (target === 'zara') return `${SEARCH_BASE.zara}?q=${encodeURIComponent(`site:zara.com/in ${query}`)}`;
  if (target === 'lifestyle') return `${SEARCH_BASE.lifestyle}?q=${encodeURIComponent(`site:lifestylestores.com ${query}`)}`;
  return `${SEARCH_BASE.google}?q=${encodeURIComponent(query)}`;
}

export function targetFromMerchant(value: string): SearchTarget {
  const normalized = value.toLowerCase();
  if (normalized.includes('pinterest')) return 'pinterest';
  if (normalized.includes('zara')) return 'zara';
  if (normalized.includes('nike')) return 'nike';
  if (normalized.includes('lifestyle')) return 'lifestyle';
  return 'google';
}
