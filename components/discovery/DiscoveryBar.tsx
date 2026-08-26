'use client';

import { useState } from 'react';
import type { SearchTarget } from '@/lib/contracts/agent';
import { searchUrl } from '@/lib/search/connectors';

export function DiscoveryBar() {
  const [query, setQuery] = useState('Zara black jackets');
  const [target, setTarget] = useState<SearchTarget>('google');
  const submit = (event: React.FormEvent) => { event.preventDefault(); window.open(searchUrl(target, query), '_blank', 'noopener,noreferrer'); };
  return <div className="border-y border-black/15 py-3"><form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row"><div className="flex min-w-0 flex-1 bg-white"><span className="flex items-center border-r border-line px-3 text-accent">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={240} aria-label="Fashion search" className="min-w-0 flex-1 px-3 py-3 text-sm outline-none"/><select aria-label="Search source" value={target} onChange={(event) => setTarget(event.target.value as SearchTarget)} className="border-l border-line bg-white px-3 text-xs outline-none"><option value="google">Google</option><option value="pinterest">Pinterest</option><option value="zara">Zara</option><option value="nike">Nike</option><option value="lifestyle">Lifestyle</option></select></div><button className="bg-ink px-5 py-3 text-sm font-medium text-white">Search the web ↗</button></form><p className="mt-2 text-[11px] text-ink-muted">Search opens the source directly. Use the extension or manual import only on an item you choose.</p></div>;
}
