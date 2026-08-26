'use client';

import { useEffect, useState } from 'react';
import type { LeaderboardRow, IntentRecord } from '@/lib/intent/service';

interface DashboardData {
  days: number;
  generatedAt: string;
  totals: { qualifiedScore: number; events: number; brands: number; sessions: number };
  leaderboard: LeaderboardRow[];
  feed: IntentRecord[];
}

export function Dashboard({ initial, authConfigured }: { initial: DashboardData; authConfigured: boolean }) {
  const [data, setData] = useState(initial);
  const [question, setQuestion] = useState('Which brands have the strongest qualified intent this month?');
  const [answer, setAnswer] = useState<string | null>(null);
  useEffect(() => {
    const timer = window.setInterval(async () => {
      const response = await fetch('/api/admin/analytics?days=30', { cache: 'no-store' }).catch(() => null);
      if (response?.ok) setData(await response.json() as DashboardData);
    }, 5_000);
    return () => window.clearInterval(timer);
  }, []);

  const query = async (event: React.FormEvent) => {
    event.preventDefault();
    setAnswer('Reading aggregate metrics…');
    const response = await fetch('/api/admin/query', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question }) });
    const result = await response.json() as { rows?: Array<{ label: string; value: number }>; note?: string; error?: string };
    setAnswer(response.ok ? `${result.rows?.map((row) => `${row.label}: ${row.value}`).join(' · ') || 'No results'}. ${result.note || ''}` : result.error || 'Query unavailable');
  };

  return (
    <main className="min-h-dvh bg-[#f3f0ea] text-ink">
      <header className="border-b border-line bg-ink px-5 py-5 text-white sm:px-8">
        <div className="mx-auto flex max-w-[1500px] items-end justify-between gap-5"><div><p className="text-xs tracking-[0.2em] text-white/45 uppercase">wearIRL / internal</p><h1 className="mt-2 text-3xl font-medium tracking-tight">Intent engine</h1></div><div className="text-right text-xs text-white/50"><p>Live · 5s refresh</p><p>{new Date(data.generatedAt).toLocaleTimeString('en-IN')}</p></div></div>
      </header>
      {!authConfigured ? <div className="border-b border-amber-300 bg-amber-50 px-5 py-2 text-center text-xs text-amber-900">Local development access. Production remains locked until Google OAuth and the admin allowlist are configured.</div> : null}
      <div className="mx-auto max-w-[1500px] px-5 py-6 sm:px-8">
        <section className="grid border-y border-line sm:grid-cols-2 xl:grid-cols-4">
          {[['Qualified score', data.totals.qualifiedScore], ['Intent events', data.totals.events], ['Distinct sessions', data.totals.sessions], ['Ranked brands', data.totals.brands]].map(([label, value], index) => <div key={String(label)} className={`py-5 sm:px-5 ${index ? 'sm:border-l sm:border-line' : ''}`}><p className="text-xs text-ink-muted">{label}</p><p className="mt-2 text-4xl font-medium tracking-tight tabular-nums">{value}</p><p className="mt-1 text-[11px] text-ink-muted">Last 30 days</p></div>)}
        </section>
        <div className="mt-7 grid gap-7 xl:grid-cols-[minmax(0,1.35fr)_minmax(360px,.65fr)]">
          <section className="border-t border-ink pt-3"><div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Qualified brand leaderboard</h2><span className="text-[11px] text-ink-muted">Score → sessions → shop clicks</span></div>
            {data.leaderboard.length ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[680px] border-collapse text-left text-sm"><thead className="border-y border-line text-[11px] text-ink-muted"><tr><th className="py-2 font-normal">#</th><th className="py-2 font-normal">Brand</th><th className="py-2 text-right font-normal">Qualified</th><th className="py-2 text-right font-normal">Sessions</th><th className="py-2 text-right font-normal">Shop clicks</th><th className="py-2 text-right font-normal">Raw mentions</th></tr></thead><tbody>{data.leaderboard.map((row, index) => <tr key={row.brandId} className="border-b border-line"><td className="py-3 text-ink-muted">{String(index + 1).padStart(2, '0')}</td><td className="py-3 font-medium">{row.brandName}</td><td className="py-3 text-right text-xl font-medium tabular-nums">{row.qualifiedScore}</td><td className="py-3 text-right tabular-nums">{row.distinctSessions}</td><td className="py-3 text-right tabular-nums">{row.shopClicks}</td><td className="py-3 text-right tabular-nums text-ink-muted">{row.mentions}</td></tr>)}</tbody></table></div> : <div className="mt-4 border border-dashed border-line p-8"><p className="font-medium">No qualifying activity yet.</p><p className="mt-2 max-w-lg text-sm text-ink-muted">Brand rows appear only after real, normalized consumer actions. Demo data is intentionally not fabricated.</p></div>}
          </section>
          <section className="border-t border-ink pt-3"><h2 className="text-sm font-semibold">Live normalized feed</h2><div className="mt-4 max-h-[480px] overflow-y-auto border-y border-line">{data.feed.length ? data.feed.map((event) => <div key={event.id} className="grid grid-cols-[1fr_auto] gap-3 border-b border-line py-3 text-xs"><div><p className="font-medium">{event.brandName} <span className="font-normal text-ink-muted">· {event.action.replace('_', ' ')}</span></p><p className="mt-1 text-ink-muted">{event.channel} / {event.language} {event.category ? `/ ${event.category}` : ''}</p></div><div className="text-right"><p className="text-base font-medium text-accent">+{event.score}</p><p className="text-[10px] text-ink-muted">{new Date(event.occurredAt).toLocaleTimeString('en-IN')}</p></div></div>) : <p className="py-8 text-sm text-ink-muted">Waiting for the first real event.</p>}</div></section>
        </div>
        <section className="mt-8 grid gap-7 border-t border-ink pt-4 lg:grid-cols-2"><div><h2 className="text-sm font-semibold">Ask aggregate analytics</h2><p className="mt-2 text-xs leading-5 text-ink-muted">Questions compile to a closed metric/grouping spec. No raw transcripts and no arbitrary SQL.</p></div><form onSubmit={query}><div className="flex border border-line bg-white"><input value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={300} className="min-w-0 flex-1 px-3 py-3 text-sm outline-none"/><button className="bg-ink px-4 text-sm text-white">Ask</button></div>{answer ? <p className="mt-3 text-xs leading-5 text-ink-muted">{answer}</p> : null}</form></section>
      </div>
    </main>
  );
}
