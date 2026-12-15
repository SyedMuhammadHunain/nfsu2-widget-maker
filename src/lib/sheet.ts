import type { Frame, RGBAImage } from './types';
import type { SpriteMeta } from './widget/bundle';

export const MAX_FRAMES = 40;
export const FRAME_MAX_H = 200;
export const FRAME_MAX_W = 400;
export const MAX_SIDE = 4096;

/** Keep at most `max` frames; dropped frames' delays go to the kept frame of their group. */
export function thinFrames(frames: Frame[], max = MAX_FRAMES): Frame[] {
  if (frames.length <= max) return frames;
  const step = Math.ceil(frames.length / max);
  const out: Frame[] = [];
  for (let i = 0; i < frames.length; i += step) {
    const group = frames.slice(i, i + step);
    out.push({ image: group[0].image, delayMs: group.reduce((s, f) => s + f.delayMs, 0) });
  }
  return out;
}

/** Box-filter downscale with premultiplied alpha (no dark fringes at transparent edges). */
export function scaleImage(src: RGBAImage, tw: number, th: number): RGBAImage {
  if (tw === src.width && th === src.height) return src;
  const out = new Uint8ClampedArray(tw * th * 4);
  const sx = src.width / tw, sy = src.height / th;
  for (let y = 0; y < th; y++) {
    const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.min(src.height, Math.ceil((y + 1) * sy)));
    for (let x = 0; x < tw; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.min(src.width, Math.ceil((x + 1) * sx)));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        let i = (yy * src.width + x0) * 4;
        for (let xx = x0; xx < x1; xx++, i += 4) {
          const al = src.data[i + 3];
          r += src.data[i] * al; g += src.data[i + 1] * al; b += src.data[i + 2] * al; a += al; n++;
        }
      }
      const o = (y * tw + x) * 4;
      if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; }
      out[o + 3] = a / n;
    }
  }
  return { width: tw, height: th, data: out };
}

/** Fit every frame into FRAME_MAX_W × FRAME_MAX_H (never upscale). */
export function scaleFrames(frames: Frame[]): Frame[] {
  if (frames.length === 0) return frames;
  const { width: w, height: h } = frames[0].image;
  const s = Math.min(1, FRAME_MAX_H / h, FRAME_MAX_W / w);
  const tw = Math.max(1, Math.round(w * s)), th = Math.max(1, Math.round(h * s));
  return frames.map((f) => ({ ...f, image: scaleImage(f.image, tw, th) }));
}

/** Near-square grid that keeps both sheet sides ≤ MAX_SIDE. */
export function layoutGrid(n: number, fw: number, fh: number): { cols: number; rows: number } {
  let cols = Math.max(1, Math.ceil(Math.sqrt(n)));
  cols = Math.min(cols, Math.max(1, Math.floor(MAX_SIDE / fw)));
  const rows = Math.ceil(n / cols);
  if (rows * fh > MAX_SIDE) throw new Error('Too many frames for one sheet');
  return { cols, rows };
}

/** Lay frames out in a grid (row-major) and return the sheet pixels plus runtime meta. */
export function composeSheet(frames: Frame[]): { image: RGBAImage; meta: SpriteMeta } {
  const fw = frames[0].image.width, fh = frames[0].image.height;
  const { cols, rows } = layoutGrid(frames.length, fw, fh);
  const W = cols * fw, H = rows * fh;
  const data = new Uint8ClampedArray(W * H * 4);
  frames.forEach((f, i) => {
    const ox = (i % cols) * fw, oy = Math.floor(i / cols) * fh;
    for (let y = 0; y < fh; y++) {
      data.set(f.image.data.subarray(y * fw * 4, (y + 1) * fw * 4), ((oy + y) * W + ox) * 4);
    }
  });
  return {
    image: { width: W, height: H, data },
    meta: { cols, rows, frameW: fw, frameH: fh, delays: frames.map((f) => f.delayMs) },
  };
}
