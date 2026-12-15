import type { RGBAImage } from './types';

/** RGBA pixels → PNG bytes using the browser's encoder. */
export async function encodePngInBrowser(img: RGBAImage): Promise<Uint8Array> {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Could not create the sprite image in this browser.');
  return new Uint8Array(await blob.arrayBuffer());
}

/** Save bytes as a file download. */
export function saveBytes(bytes: Uint8Array | string, filename: string, type: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Let the UI paint before heavy synchronous work. */
export const nextPaint = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
