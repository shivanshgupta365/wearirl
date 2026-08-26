import type { Metadata } from 'next';
/* eslint-disable @next/next/no-img-element -- captures may be a Blob URL or a development data URL */
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPublicLook } from '@/lib/looks/service';

export async function generateMetadata({ params }: PageProps<'/look/[id]'>): Promise<Metadata> {
  const { id } = await params;
  const look = await getPublicLook(id);
  if (!look) return { title: 'Look not found — wearIRL', robots: { index: false } };
  return { title: 'A look made in wearIRL', description: 'Try this look in the wearIRL motion mirror.', openGraph: { title: 'Try this wearIRL look', images: look.captureUrl.startsWith('http') ? [look.captureUrl] : [] } };
}

export default async function PublicLookPage({ params }: PageProps<'/look/[id]'>) {
  const { id } = await params;
  const look = await getPublicLook(id);
  if (!look) notFound();
  return (
    <main className="min-h-dvh bg-bone px-5 py-6 sm:px-8 sm:py-8">
      <nav className="mx-auto flex max-w-6xl items-center justify-between border-b border-line pb-5">
        <Link href="/" className="text-sm font-semibold tracking-[0.18em] uppercase">wearIRL</Link>
        <Link href={`/mirror?look=${look.id}`} className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white">Try this look</Link>
      </nav>
      <section className="mx-auto grid max-w-6xl gap-8 py-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,.65fr)]">
        <div className="overflow-hidden bg-stage"><img src={look.captureUrl} alt="Captured wearIRL look" className="h-full max-h-[76dvh] w-full object-contain" /></div>
        <div className="flex flex-col justify-between border-t border-line pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
          <div><p className="text-xs tracking-[0.18em] text-ink-muted uppercase">Shared look</p><h1 className="mt-4 text-4xl font-medium tracking-tight">The internet, worn now.</h1><p className="mt-4 text-ink-muted">Created {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(look.createdAt))}. Visualisation only; fit and sizing are not measured.</p></div>
          <div className="mt-10 space-y-1 border-t border-line pt-4">
            {look.items.map((item) => (
              <div key={item.itemId} className="flex items-center justify-between gap-4 border-b border-line py-3"><div><p className="text-sm font-medium">{item.title}</p><p className="text-xs text-ink-muted">{item.source?.brand || item.category}</p></div>{item.source?.shopToken ? <a href={`/api/shop?token=${encodeURIComponent(item.source.shopToken)}`} target="_blank" rel="noreferrer" className="text-sm text-accent">Shop ↗</a> : <span className="text-xs text-ink-muted">Demo</span>}</div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
