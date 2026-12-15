import { decompressFrames, parseGIF } from 'gifuct-js';
import type { Frame, RGBAImage } from './types';

export type ImageKind = 'gif' | 'png' | 'jpeg' | 'webp';
export const MAX_INPUT_BYTES = 15 * 1024 * 1024;
const MAX_PIXELS = 4096 * 4096;

/** Detect the format from the file's first bytes. */
export function sniffType(b: Uint8Array): ImageKind | null {
  const s = (o: number, t: string) => [...t].every((c, i) => b[o + i] === c.charCodeAt(0));
  if (s(0, 'GIF8')) return 'gif';
  if (b[0] === 0x89 && s(1, 'PNG')) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (s(0, 'RIFF') && s(8, 'WEBP')) return 'webp';
  return null;
}

/** Browsers play delays under 20 ms at 100 ms; do the same so stickers keep their speed. */
export function normalizeDelay(ms: number): number {
  return !ms || ms < 20 ? 100 : ms;
}

interface DecodeOptions {
  /** Keep at most this many frames; skipped frames' delays are added to the kept one. */
  maxFrames?: number;
  /** Transform each kept frame right away (e.g. downscale) to save memory. */
  map?: (img: RGBAImage) => RGBAImage;
}

/** Decode every GIF frame onto a full-size canvas, honouring patch offsets and disposal. */
export function decodeGif(bytes: Uint8Array, opts: DecodeOptions = {}): Frame[] {
  const gif = parseGIF(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const W = gif.lsd.width, H = gif.lsd.height;
  if (!W || !H || W * H > MAX_PIXELS) throw new Error('This GIF is too large (over 4096 × 4096 pixels).');
  const raw = decompressFrames(gif, true);
  if (raw.length === 0) throw new Error('This GIF has no frames.');
  const step = Math.max(1, Math.ceil(raw.length / (opts.maxFrames ?? Infinity)));

  const canvas = new Uint8ClampedArray(W * H * 4);
  const out: Frame[] = [];
  for (let i = 0; i < raw.length; i++) {
    const f = raw[i];
    const { left, top, width, height } = f.dims;
    const before = f.disposalType === 3 ? canvas.slice() : null;

    for (let y = 0; y < height; y++) {
      const cy = top + y;
      if (cy < 0 || cy >= H) continue;
      for (let x = 0; x < width; x++) {
        const cx = left + x;
        if (cx < 0 || cx >= W) continue;
        const s = (y * width + x) * 4;
        if (f.patch[s + 3] === 0) continue; // transparent index: keep what is underneath
        const d = (cy * W + cx) * 4;
        canvas[d] = f.patch[s]; canvas[d + 1] = f.patch[s + 1]; canvas[d + 2] = f.patch[s + 2]; canvas[d + 3] = 255;
      }
    }

    const delay = normalizeDelay(f.delay);
    if (i % step === 0) {
      const img: RGBAImage = { width: W, height: H, data: canvas.slice() };
      out.push({ image: opts.map ? opts.map(img) : img, delayMs: delay });
    } else {
      out[out.length - 1].delayMs += delay;
    }

    if (f.disposalType === 2) {
      for (let y = Math.max(0, top); y < Math.min(H, top + height); y++) {
        canvas.fill(0, (y * W + Math.max(0, left)) * 4, (y * W + Math.min(W, left + width)) * 4);
      }
    } else if (before) {
      canvas.set(before);
    }
  }
  return out;
}

/** Still images (PNG/JPG/WebP) → one frame, via the browser's decoder. */
async function decodeStill(bytes: Uint8Array, kind: ImageKind): Promise<Frame[]> {
  const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type: `image/${kind}` }));
  if (bmp.width * bmp.height > MAX_PIXELS) throw new Error('This image is too large (over 4096 × 4096 pixels).');
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const id = ctx.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close();
  return [{ image: { width: id.width, height: id.height, data: id.data }, delayMs: 0 }];
}

export async function decodeFile(file: File, opts: DecodeOptions = {}): Promise<Frame[]> {
  if (file.size > MAX_INPUT_BYTES) throw new Error('That file is over 15 MB. Please pick a smaller GIF or image.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffType(bytes);
  if (!kind) throw new Error('That file is not a GIF, PNG, JPG or WebP image.');
  if (kind === 'gif') return decodeGif(bytes, opts);
  const frames = await decodeStill(bytes, kind);
  return opts.map ? frames.map((f) => ({ ...f, image: opts.map!(f.image) })) : frames;
}
