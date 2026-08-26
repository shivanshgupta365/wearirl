export {};

interface Draft {
  pageUrl: string; imageUrl: string; title?: string; brandHint?: string; categoryHint?: string;
  price?: number; currency?: string; sourceDomain: string; metadataSource: 'jsonld' | 'opengraph' | 'selected-image';
}

const selectButton = document.querySelector<HTMLButtonElement>('#select')!;
const confirmButton = document.querySelector<HTMLButtonElement>('#confirm')!;
const cancelButton = document.querySelector<HTMLButtonElement>('#cancel')!;
const preview = document.querySelector<HTMLElement>('#preview')!;
const intro = document.querySelector<HTMLElement>('#intro')!;
const image = document.querySelector<HTMLImageElement>('#image')!;
const title = document.querySelector<HTMLInputElement>('#title')!;
const brand = document.querySelector<HTMLInputElement>('#brand')!;
const category = document.querySelector<HTMLInputElement>('#category')!;
const statusEl = document.querySelector<HTMLElement>('#status')!;
let draft: Draft | null = null;

async function selector(): Promise<Draft | null> {
  const scripts = [...document.querySelectorAll<HTMLScriptElement>('script[type="application/ld+json"]')];
  let product: Record<string, unknown> | null = null;
  for (const script of scripts) {
    try {
      const value = JSON.parse(script.textContent || 'null');
      const candidates = Array.isArray(value) ? value : Array.isArray(value?.['@graph']) ? value['@graph'] : [value];
      const found = candidates.find((entry: unknown) => typeof entry === 'object' && entry && (entry as Record<string, unknown>)['@type'] === 'Product');
      if (found) { product = found as Record<string, unknown>; break; }
    } catch { /* Ignore malformed merchant metadata. */ }
  }
  const meta = (property: string) => document.querySelector<HTMLMetaElement>(`meta[property="${property}"],meta[name="${property}"]`)?.content;
  const brandValue = typeof product?.brand === 'object' && product.brand ? String((product.brand as Record<string, unknown>).name || '') : typeof product?.brand === 'string' ? product.brand : undefined;
  const offers = typeof product?.offers === 'object' && product.offers ? product.offers as Record<string, unknown> : null;

  return new Promise((resolve) => {
    const candidates = [...document.images].filter((entry) => entry.currentSrc && entry.naturalWidth >= 300 && entry.naturalHeight >= 300);
    const banner = document.createElement('div');
    banner.textContent = 'WearIRL: click the product image · Esc to cancel';
    Object.assign(banner.style, { position: 'fixed', zIndex: '2147483647', left: '50%', top: '18px', transform: 'translateX(-50%)', background: '#111110', color: '#fff', padding: '12px 18px', font: '600 13px system-ui', boxShadow: '0 8px 30px #0005' });
    document.documentElement.appendChild(banner);
    const cleanup = () => { banner.remove(); candidates.forEach((entry) => { entry.style.outline = ''; entry.style.cursor = ''; entry.removeEventListener('click', choose, true); entry.removeEventListener('mouseenter', enter); entry.removeEventListener('mouseleave', leave); }); window.removeEventListener('keydown', escape, true); };
    const enter = (event: Event) => { (event.currentTarget as HTMLImageElement).style.outline = '4px solid #2b4dff'; };
    const leave = (event: Event) => { (event.currentTarget as HTMLImageElement).style.outline = ''; };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { cleanup(); resolve(null); } };
    const choose = (event: Event) => {
      event.preventDefault(); event.stopImmediatePropagation();
      const selected = event.currentTarget as HTMLImageElement;
      cleanup();
      const price = offers?.price === undefined ? undefined : Number(offers.price);
      resolve({
        pageUrl: location.href, imageUrl: selected.currentSrc || selected.src,
        title: String(product?.name || meta('og:title') || document.title || '').slice(0, 200),
        brandHint: brandValue?.slice(0, 100), categoryHint: String(product?.category || '').slice(0, 80) || undefined,
        price: Number.isFinite(price) ? price : undefined, currency: String(offers?.priceCurrency || '').slice(0, 3) || undefined,
        sourceDomain: location.hostname, metadataSource: product ? 'jsonld' : meta('og:title') ? 'opengraph' : 'selected-image',
      });
    };
    candidates.forEach((entry) => { entry.style.cursor = 'crosshair'; entry.addEventListener('click', choose, true); entry.addEventListener('mouseenter', enter); entry.addEventListener('mouseleave', leave); });
    window.addEventListener('keydown', escape, true);
    if (!candidates.length) { cleanup(); resolve(null); }
  });
}

async function chooseImage() {
  statusEl.textContent = 'Move to the page and click its product image.';
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab.id) throw new Error('No active page');
  const result = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: selector });
  draft = result[0]?.result ?? null;
  if (!draft) { statusEl.textContent = 'No image selected. Try a product page with a larger image.'; return; }
  image.src = draft.imageUrl;
  title.value = draft.title || '';
  brand.value = draft.brandHint || '';
  category.value = draft.categoryHint || '';
  intro.hidden = true;
  preview.hidden = false;
  statusEl.textContent = 'Confirm only if this is the product you chose.';
}

async function appOrigin(): Promise<string> {
  const stored = await chrome.storage.local.get('appOrigin');
  return typeof stored.appOrigin === 'string' ? stored.appOrigin : 'http://localhost:3000';
}

async function importProduct() {
  if (!draft) return;
  confirmButton.disabled = true;
  statusEl.textContent = 'Normalizing and understanding the selected product…';
  const origin = await appOrigin();
  const response = await fetch(`${origin}/api/import`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...draft, title: title.value || undefined, brandHint: brand.value || undefined, categoryHint: category.value || undefined }) });
  const result = await response.json() as { token?: string; status?: string; reason?: string; error?: string };
  if (!response.ok || !result.token) throw new Error(result.reason || result.error || 'Import failed');
  const mirrors = await chrome.tabs.query({ url: `${origin}/mirror*` });
  if (mirrors[0]?.id) {
    await chrome.scripting.executeScript({ target: { tabId: mirrors[0].id }, func: (token: string) => { const channel = new BroadcastChannel('wearirl-imports'); channel.postMessage({ token }); channel.close(); window.focus(); }, args: [result.token] });
    await chrome.tabs.update(mirrors[0].id, { active: true });
    statusEl.textContent = result.status === 'ready' ? 'Sent to your open mirror.' : result.reason || 'Saved, but not admitted to live rendering.';
  } else {
    await chrome.tabs.create({ url: `${origin}/mirror?import=${encodeURIComponent(result.token)}` });
    statusEl.textContent = 'Opening your mirror.';
  }
  confirmButton.disabled = false;
}

selectButton.addEventListener('click', () => void chooseImage().catch((error) => { statusEl.textContent = error instanceof Error ? error.message : 'Selection failed'; }));
cancelButton.addEventListener('click', () => { draft = null; preview.hidden = true; intro.hidden = false; statusEl.textContent = ''; });
confirmButton.addEventListener('click', () => void importProduct().catch((error) => { confirmButton.disabled = false; statusEl.textContent = error instanceof Error ? error.message : 'Import failed'; }));
