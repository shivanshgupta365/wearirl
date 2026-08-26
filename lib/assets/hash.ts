const bytesToHex = (bytes: ArrayBuffer): string =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');

export async function sha256Hex(input: Blob | ArrayBuffer | string): Promise<string> {
  const data =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : input instanceof Blob
        ? await input.arrayBuffer()
        : input;
  return bytesToHex(await crypto.subtle.digest('SHA-256', data));
}

export async function downscaleImageToWebp(file: Blob, maxEdge = 768): Promise<Blob> {
  if (typeof window === 'undefined') return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) return file;
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise<Blob>((resolve) => {
    canvas.toBlob((result) => resolve(result ?? file), 'image/webp', 0.88);
  });
}
