import 'server-only';

import { put } from '@vercel/blob';
import sharp from 'sharp';
import { getMattingProvider } from '@/lib/import/matting';

export interface NormalizedAsset {
  status: 'ready' | 'needs_better_image' | 'normalization_unavailable';
  width: number;
  height: number;
  hasAlpha: boolean;
  bytes?: Uint8Array;
  url?: string;
  reason?: string;
}

async function hasUsefulTransparency(bytes: Uint8Array): Promise<boolean> {
  const stats = await sharp(bytes, { failOn: 'error', limitInputPixels: 40_000_000 }).ensureAlpha().extractChannel('alpha').stats();
  const alpha = stats.channels[0];
  return Boolean(alpha && alpha.min < 250 && alpha.max > 5);
}

export async function normalizeProductAsset(input: { bytes: Uint8Array; contentType: string; sourceUrl: string; sha256: string }): Promise<NormalizedAsset> {
  let metadata = await sharp(input.bytes, { failOn: 'error', limitInputPixels: 40_000_000 }).metadata();
  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;
  if (!width || !height || Math.min(width, height) < 512) return { status: 'needs_better_image', width, height, hasAlpha: false, reason: 'Select a product image at least 512 px on its shorter dimension.' };
  if (width > 8_000 || height > 8_000 || width * height > 40_000_000) return { status: 'needs_better_image', width, height, hasAlpha: false, reason: 'Select a product image below 40 megapixels and 8,000 px per side.' };

  let bytes = input.bytes;
  let hasAlpha = Boolean(metadata.hasAlpha) && await hasUsefulTransparency(input.bytes);
  if (!hasAlpha) {
    const provider = getMattingProvider();
    if (!provider) return { status: 'normalization_unavailable', width, height, hasAlpha: false, reason: 'This image needs background removal. Add FAL_KEY or select a transparent PNG.' };
    const matted = await provider.removeBackground({ imageUrl: input.sourceUrl, imageBytes: input.bytes, contentType: input.contentType });
    bytes = matted.bytes;
    metadata = await sharp(bytes, { failOn: 'error', limitInputPixels: 40_000_000 }).metadata();
    hasAlpha = Boolean(metadata.hasAlpha) && await hasUsefulTransparency(bytes);
  }
  if (!hasAlpha) return { status: 'normalization_unavailable', width, height, hasAlpha: false, reason: 'Background removal did not produce a transparent product cutout.' };
  if (process.env.NODE_ENV === 'production' && !process.env.BLOB_READ_WRITE_TOKEN) {
    return { status: 'normalization_unavailable', width, height, hasAlpha: true, reason: 'Product storage is temporarily unavailable.' };
  }

  const normalized = await sharp(bytes, { failOn: 'error', limitInputPixels: 40_000_000 }).rotate().resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true }).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
  let url: string;
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(`products/${input.sha256}.png`, normalized, { access: 'public', contentType: 'image/png', addRandomSuffix: false });
    url = blob.url;
  } else {
    url = `data:image/png;base64,${normalized.toString('base64')}`;
  }
  return { status: 'ready', width: metadata.width ?? width, height: metadata.height ?? height, hasAlpha: true, bytes: normalized, url };
}
