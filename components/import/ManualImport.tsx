'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function ManualImport() {
  const router = useRouter();
  const [pageUrl, setPageUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [title, setTitle] = useState('');
  const [brandHint, setBrandHint] = useState('');
  const [categoryHint, setCategoryHint] = useState('');
  const [message, setMessage] = useState('Paste the product page and its main image URL. Nothing is fetched until you confirm.');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage('Normalizing the selected image…');
    try {
      const sourceDomain = new URL(pageUrl).hostname;
      const response = await fetch('/api/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pageUrl, imageUrl, title: title || undefined, brandHint: brandHint || undefined, categoryHint: categoryHint || undefined, sourceDomain, metadataSource: 'selected-image' }) });
      const result = await response.json() as { token?: string; reason?: string; error?: string };
      if (!response.ok || !result.token) throw new Error(result.reason || result.error || 'Import failed');
      router.push(`/mirror?import=${encodeURIComponent(result.token)}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Import failed'); setBusy(false); }
  };

  return <form onSubmit={submit} className="mt-8 space-y-5 border-t border-ink pt-5"><label className="block text-xs text-ink-muted">Product page URL<input required type="url" value={pageUrl} onChange={(event) => setPageUrl(event.target.value)} className="mt-2 block w-full border-b border-line bg-transparent py-2 text-base text-ink outline-none focus:border-ink" placeholder="https://merchant.com/product"/></label><label className="block text-xs text-ink-muted">Selected product image URL<input required type="url" value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} className="mt-2 block w-full border-b border-line bg-transparent py-2 text-base text-ink outline-none focus:border-ink" placeholder="https://cdn.merchant.com/item.png"/></label><div className="grid gap-5 sm:grid-cols-3"><label className="text-xs text-ink-muted">Title<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} className="mt-2 block w-full border-b border-line bg-transparent py-2 text-sm text-ink outline-none"/></label><label className="text-xs text-ink-muted">Brand<input value={brandHint} onChange={(event) => setBrandHint(event.target.value)} maxLength={100} className="mt-2 block w-full border-b border-line bg-transparent py-2 text-sm text-ink outline-none"/></label><label className="text-xs text-ink-muted">Category<input value={categoryHint} onChange={(event) => setCategoryHint(event.target.value)} maxLength={80} className="mt-2 block w-full border-b border-line bg-transparent py-2 text-sm text-ink outline-none" placeholder="jacket"/></label></div><button disabled={busy} className="bg-accent px-6 py-3 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Preparing…' : 'Confirm & open mirror'}</button><p role="status" className="text-xs leading-5 text-ink-muted">{message}</p></form>;
}
