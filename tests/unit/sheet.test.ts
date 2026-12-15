import { describe, expect, it } from 'vitest';
import { composeSheet, layoutGrid, scaleFrames, scaleImage, thinFrames, MAX_FRAMES, MAX_SIDE } from '../../src/lib/sheet';
import type { Frame, RGBAImage } from '../../src/lib/types';

function solid(w: number, h: number, rgba: [number, number, number, number]): RGBAImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(rgba, i * 4);
  return { width: w, height: h, data };
}
const frames = (n: number, delay = 40, w = 8, h = 8): Frame[] =>
  Array.from({ length: n }, (_, i) => ({ image: solid(w, h, [i, 0, 0, 255]), delayMs: delay }));
const total = (f: Frame[]) => f.reduce((s, x) => s + x.delayMs, 0);

describe('thinFrames', () => {
  it('keeps short animations untouched', () => {
    const f = frames(5);
    expect(thinFrames(f)).toBe(f);
  });
  it('reduces 75 frames to at most 40 with the same total time', () => {
    const out = thinFrames(frames(75, 40));
    expect(out.length).toBeLessThanOrEqual(MAX_FRAMES);
    expect(total(out)).toBe(75 * 40);
  });
  it('keeps varying delays summed per group', () => {
    const f = frames(4).map((x, i) => ({ ...x, delayMs: [10, 20, 30, 40][i] }));
    const out = thinFrames(f, 2);
    expect(out.map((x) => x.delayMs)).toEqual([30, 70]);
    expect(out[1].image.data[0]).toBe(2);
  });
});

describe('scaleImage', () => {
  it('downscales by averaging', () => {
    const img = solid(4, 4, [0, 0, 0, 0]);
    // left half white opaque, right half transparent
    for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) img.data.set([255, 255, 255, 255], (y * 4 + x) * 4);
    const out = scaleImage(img, 2, 2);
    expect([out.width, out.height]).toEqual([2, 2]);
    expect(Array.from(out.data.slice(0, 4))).toEqual([255, 255, 255, 255]);
    expect(out.data[7]).toBe(0);
  });
  it('does not darken edges next to transparent pixels (premultiplied)', () => {
    const img = solid(2, 1, [0, 0, 0, 0]);
    img.data.set([200, 100, 50, 255], 0);
    const out = scaleImage(img, 1, 1);
    expect(Array.from(out.data)).toEqual([200, 100, 50, 128]);
  });
});

describe('scaleFrames', () => {
  it('fits frames into 200 px high', () => {
    const out = scaleFrames(frames(2, 40, 480, 480));
    expect([out[0].image.width, out[0].image.height]).toEqual([200, 200]);
  });
  it('keeps small images at their size', () => {
    const out = scaleFrames(frames(1, 40, 50, 30));
    expect([out[0].image.width, out[0].image.height]).toEqual([50, 30]);
  });
  it('caps very wide images at 400 px wide', () => {
    const out = scaleFrames(frames(1, 40, 2000, 200));
    expect([out[0].image.width, out[0].image.height]).toEqual([400, 40]);
  });
});

describe('layoutGrid', () => {
  it('uses a near-square grid', () => {
    expect(layoutGrid(40, 200, 200)).toEqual({ cols: 7, rows: 6 });
    expect(layoutGrid(1, 200, 200)).toEqual({ cols: 1, rows: 1 });
  });
  it('never exceeds the max side', () => {
    for (const [n, w, h] of [[40, 400, 200], [40, 355, 200], [3, 400, 200], [40, 200, 200]]) {
      const g = layoutGrid(n, w, h);
      expect(g.cols * g.rows).toBeGreaterThanOrEqual(n);
      expect(g.cols * w).toBeLessThanOrEqual(MAX_SIDE);
      expect(g.rows * h).toBeLessThanOrEqual(MAX_SIDE);
    }
  });
});

describe('composeSheet', () => {
  it('places frames in grid order and returns runtime meta', () => {
    const f = frames(3, 0, 2, 2).map((x, i) => ({ ...x, delayMs: [100, 300, 100][i] }));
    const { image, meta } = composeSheet(f);
    expect(meta).toEqual({ cols: 2, rows: 2, frameW: 2, frameH: 2, delays: [100, 300, 100] });
    expect([image.width, image.height]).toEqual([4, 4]);
    const at = (x: number, y: number) => image.data[(y * 4 + x) * 4];
    expect([at(0, 0), at(2, 0), at(0, 2)]).toEqual([0, 1, 2]);
    expect(image.data[(3 * 4 + 3) * 4 + 3]).toBe(0); // unused cell is transparent
  });
  it('handles a single still image', () => {
    const { meta } = composeSheet(frames(1, 0));
    expect(meta.cols * meta.rows).toBe(1);
    expect(meta.delays).toEqual([0]);
  });
});
