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

/** Max colour change between neighbouring background pixels (smooth gradients, GIF dither). */
export const STEP = 24;

const maxDiff = (d: Uint8ClampedArray, a: number, b: number) =>
  Math.max(Math.abs(d[a] - d[b]), Math.abs(d[a + 1] - d[b + 1]), Math.abs(d[a + 2] - d[b + 2]));

/**
 * Colours seen along the image border, as a 5-bit-per-channel lookup: lut[i] = 1 when
 * that colour is within TOLERANCE of a common border colour. Rare border colours (a
 * character touching the edge) are ignored.
 */
function borderColourLut(im: RGBAImage): Uint8Array {
  const { width: w, height: h, data } = im;
  const sums = new Map<number, [number, number, number, number]>();
  let total = 0;
  const add = (p: number) => {
    const o = p * 4;
    if (data[o + 3] < 200) return;
    const k = ((data[o] >> 4) << 8) | ((data[o + 1] >> 4) << 4) | (data[o + 2] >> 4);
    const e = sums.get(k) || [0, 0, 0, 0];
    e[0] += data[o]; e[1] += data[o + 1]; e[2] += data[o + 2]; e[3]++;
    sums.set(k, e);
    total++;
  };
  for (let x = 0; x < w; x++) { add(x); add((h - 1) * w + x); }
  for (let y = 1; y < h - 1; y++) { add(y * w); add(y * w + w - 1); }
  const min = Math.max(2, total * 0.005);
  const palette = [...sums.values()].filter((e) => e[3] >= min).map((e) => [e[0] / e[3], e[1] / e[3], e[2] / e[3]]);
  const lut = new Uint8Array(32768);
  const slack = TOLERANCE + 4; // half a 5-bit bucket
  for (let i = 0; i < 32768; i++) {
    const r = ((i >> 10) << 3) + 4, g = (((i >> 5) & 31) << 3) + 4, b = ((i & 31) << 3) + 4;
    for (const c of palette) {
      if (Math.max(Math.abs(r - c[0]), Math.abs(g - c[1]), Math.abs(b - c[2])) <= slack) { lut[i] = 1; break; }
    }
  }
  return lut;
}

function removeFromImage(im: RGBAImage): RGBAImage {
  const { width: w, height: h } = im;
  const data = new Uint8ClampedArray(im.data);
  const n = w * h;
  const lut = borderColourLut(im);
  const near = (p: number) => {
    const o = p * 4;
    return lut[((data[o] >> 3) << 10) | ((data[o + 1] >> 3) << 5) | (data[o + 2] >> 3)] === 1;
  };
  const clear = (p: number) => data[p * 4 + 3] === 0;

  // Grow from the border through pixels that look like a border colour and change only
  // gradually from their neighbour; a character's outline is a sharp change and stops it.
  const removed = new Uint8Array(n);
  const stack = new Int32Array(n);
  let sp = 0;
  const seed = (p: number) => { if (!removed[p] && (clear(p) || near(p))) { removed[p] = 1; stack[sp++] = p; } };
  const grow = (q: number, from: number) => {
    if (removed[q]) return;
    if (clear(q) || (near(q) && (clear(from) || maxDiff(data, q * 4, from * 4) <= STEP))) {
      removed[q] = 1; stack[sp++] = q;
    }
  };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (sp > 0) {
    const p = stack[--sp];
    const x = p % w;
    if (x > 0) grow(p - 1, p);
    if (x < w - 1) grow(p + 1, p);
    if (p >= w) grow(p - w, p);
    if (p < n - w) grow(p + w, p);
  }

  const neighbours = (p: number): number[] => {
    const x = p % w;
    return [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < n - w ? p + w : -1];
  };

  // Dither where two background colours meet cuts background pixels off from each other:
  // a background-coloured pixel with two or more removed neighbours goes too.
  for (let pass = 0; pass < 4; pass++) {
    let changed = 0;
    for (let p = 0; p < n; p++) {
      if (removed[p] || !near(p)) continue;
      let k = 0;
      for (const q of neighbours(p)) if (q >= 0 && removed[q]) k++;
      if (k >= 2) { removed[p] = 1; changed++; }
    }
    if (!changed) break;
  }

  // Drop tiny islands left behind (the in-between dither colours).
  const minIsland = Math.max(16, Math.round(n * 0.0005));
  const seen = new Uint8Array(n);
  const members = new Int32Array(n);
  for (let s0 = 0; s0 < n; s0++) {
    if (removed[s0] || seen[s0] || clear(s0)) continue;
    let count = 0;
    let top = 0;
    stack[top++] = s0; seen[s0] = 1;
    while (top > 0) {
      const p = stack[--top];
      members[count++] = p;
      for (const q of neighbours(p)) {
        if (q >= 0 && !removed[q] && !seen[q] && !clear(q)) { seen[q] = 1; stack[top++] = q; }
      }
    }
    if (count <= minIsland) for (let i = 0; i < count; i++) removed[members[i]] = 1;
  }

  // soften light edge pixels next to the removed area (anti-aliasing halo)
  const soft = STEP * 2.5;
  for (let p = 0; p < n; p++) {
    if (removed[p] || clear(p)) continue;
    const x = p % w;
    let d = Infinity;
    for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < n - w ? p + w : -1]) {
      if (q >= 0 && removed[q] && !clear(q)) d = Math.min(d, maxDiff(data, p * 4, q * 4));
    }
    if (d > STEP && d < soft) data[p * 4 + 3] = Math.round(data[p * 4 + 3] * ((d - STEP) / (soft - STEP)));
  }
  for (let p = 0; p < n; p++) if (removed[p]) data[p * 4 + 3] = 0;
  return { width: w, height: h, data };
}

/**
 * Make the background transparent: everything connected to the image border that has a
 * border colour and changes smoothly (a plain colour, a sky gradient, a floor) is removed.
 * Returns the input unchanged if the first frame's corners are already transparent.
 */
export function removeBackground(frames: Frame[]): Frame[] {
  if (frames.length === 0 || !keyColour(frames[0].image)) return frames;
  return frames.map((f) => ({ ...f, image: removeFromImage(f.image) }));
}
