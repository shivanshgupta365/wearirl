import Link from 'next/link';
import { ManualImport } from '@/components/import/ManualImport';

export const metadata = { title: 'Import a product — wearIRL' };

export default function ImportPage() {
  return <main className="min-h-dvh bg-bone px-5 py-6 sm:px-8"><nav className="mx-auto flex max-w-4xl items-center justify-between border-b border-line pb-5"><Link href="/" className="text-sm font-semibold tracking-[0.18em] uppercase">wearIRL</Link><Link href="/mirror" className="text-sm text-ink-muted">Open mirror →</Link></nav><section className="mx-auto max-w-4xl py-10 sm:py-16"><p className="text-xs tracking-[0.18em] text-ink-muted uppercase">Manual import</p><h1 className="mt-4 max-w-2xl text-5xl font-medium tracking-[-0.05em]">Bring a selected product from anywhere.</h1><p className="mt-5 max-w-2xl text-base leading-7 text-ink-muted">Desktop Chrome users can use the side-panel extension for visual selection. This form is the explicit mobile and fallback path. Imported products render only if they pass category, resolution, transparency, geometry, and confidence checks.</p><ManualImport /></section></main>;
}
