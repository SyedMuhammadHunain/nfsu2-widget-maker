import type { Frame, RGBAImage } from './types';

/** Max per-channel difference still treated as "background colour". */
export const TOLERANCE = 40;

/** Background colour from the corners (median), or null if the corners are already transparent. */
export function keyColour(im: RGBAImage): [number, number, number] | null {
  const { width: w, height: h, data } = im;
  const corners = [0, w - 1, (h - 1) * w, (h - 1) * w + w - 1]
    .map((i) => i * 4)
    .filter((o) => data[o + 3] > 200);
  if (corners.length < 3) return null;
  const median = (c: number) => {
    const v = corners.map((o) => data[o + c]).sort((a, b) => a - b);
    return v[Math.floor((v.length - 1) / 2)];
  };
  return [median(0), median(1), median(2)];
}

function removeFromImage(im: RGBAImage, key: [number, number, number]): RGBAImage {
  const { width: w, height: h } = im;
  const data = new Uint8ClampedArray(im.data);
  const n = w * h;
  const dist = (p: number) => {
    const o = p * 4;
    return Math.max(Math.abs(data[o] - key[0]), Math.abs(data[o + 1] - key[1]), Math.abs(data[o + 2] - key[2]));
  };
  const isBg = (p: number) => data[p * 4 + 3] === 0 || dist(p) <= TOLERANCE;

  // flood fill from every border pixel through background-coloured (or transparent) pixels
  const removed = new Uint8Array(n);
  const stack = new Int32Array(n);
  let sp = 0;
  const push = (p: number) => { if (!removed[p] && isBg(p)) { removed[p] = 1; stack[sp++] = p; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (sp > 0) {
    const p = stack[--sp];
    const x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < n - w) push(p + w);
  }

  // soften light edge pixels next to the removed area (anti-aliasing halo)
  for (let p = 0; p < n; p++) {
    if (removed[p]) continue;
    const x = p % w;
    const touches = (x > 0 && removed[p - 1]) || (x < w - 1 && removed[p + 1])
      || (p >= w && removed[p - w]) || (p < n - w && removed[p + w]);
    if (!touches) continue;
    const d = dist(p);
    if (d <= TOLERANCE * 2) data[p * 4 + 3] = Math.round(data[p * 4 + 3] * ((d - TOLERANCE) / TOLERANCE));
  }
  for (let p = 0; p < n; p++) if (removed[p]) data[p * 4 + 3] = 0;
  return { width: w, height: h, data };
}

/**
 * Make the background transparent: the colour of the first frame's corners is removed
 * wherever it is connected to the image border. Returns the input unchanged if the
 * corners are already transparent.
 */
export function removeBackground(frames: Frame[]): Frame[] {
  if (frames.length === 0) return frames;
  const key = keyColour(frames[0].image);
  if (!key) return frames;
  return frames.map((f) => ({ ...f, image: removeFromImage(f.image, key) }));
}
