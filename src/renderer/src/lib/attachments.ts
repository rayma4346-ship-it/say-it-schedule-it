import type { Attachment } from '../../../shared/types';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;
const MAX_IMAGE_BYTES = 4.5 * 1024 * 1024;
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_SIDE = 2000;

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Shrink big photos (phone pictures are often 4000px+ and over the 5 MB API limit). */
async function downscale(file: Blob): Promise<{ data: string; mediaType: 'image/jpeg' }> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const url = canvas.toDataURL('image/jpeg', 0.85);
  return { data: url.slice(url.indexOf(',') + 1), mediaType: 'image/jpeg' };
}

/** Turn a pasted/dropped/picked file into an attachment, or throw a friendly error. */
export async function fileToAttachment(file: File): Promise<Attachment> {
  const name = file.name || 'pasted image';
  if (file.type === 'application/pdf' || /\.pdf$/i.test(name)) {
    if (file.size > MAX_PDF_BYTES) throw new Error(`"${name}" is over 20 MB.`);
    return { name, mediaType: 'application/pdf', data: toBase64(await file.arrayBuffer()) };
  }
  if (/heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(name)) throw new Error(`"${name}" is an iPhone HEIC photo. Take a screenshot of it, or export it as JPEG.`);
  if (!file.type.startsWith('image/')) throw new Error(`"${name}" isn't an image or PDF.`);
  const supported = (IMAGE_TYPES as readonly string[]).includes(file.type);
  if (!supported || file.size > MAX_IMAGE_BYTES) {
    const d = await downscale(file);
    return { name, ...d };
  }
  // Also shrink very large dimensions even when the file is small enough.
  const bmp = await createImageBitmap(file);
  const big = Math.max(bmp.width, bmp.height) > MAX_SIDE * 1.25;
  bmp.close();
  if (big) return { name, ...(await downscale(file)) };
  return { name, mediaType: file.type as Attachment['mediaType'], data: toBase64(await file.arrayBuffer()) };
}

export const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,application/pdf,.pdf';

/** A file shared from another phone app (base64) back into a normal File, so it goes through the same checks. */
export function sharedToFile(f: { name: string; type: string; data: string }): File {
  return new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name, { type: f.type });
}
