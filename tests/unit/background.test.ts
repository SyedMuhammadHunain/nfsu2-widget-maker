import { describe, expect, it } from 'vitest';
import { keyColour, removeBackground, TOLERANCE } from '../../src/lib/background';
import type { Frame, RGBAImage } from '../../src/lib/types';

type C = [number, number, number, number];
function img(w: number, h: number, fill: C): RGBAImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(fill, i * 4);
  return { width: w, height: h, data };
}
const set = (im: RGBAImage, x: number, y: number, c: C) => im.data.set(c, (y * im.width + x) * 4);
const get = (im: RGBAImage, x: number, y: number) => Array.from(im.data.slice((y * im.width + x) * 4, (y * im.width + x) * 4 + 4));
const frame = (image: RGBAImage): Frame => ({ image, delayMs: 100 });

const WHITE: C = [255, 255, 255, 255];
const RED: C = [220, 20, 20, 255];

/** 12x12 white canvas, red ring at 3..8, white "eye" enclosed at its centre. */
function sticker(): RGBAImage {
  const im = img(12, 12, WHITE);
  for (let y = 3; y <= 8; y++) for (let x = 3; x <= 8; x++) set(im, x, y, RED);
  set(im, 5, 5, WHITE); set(im, 6, 5, WHITE); set(im, 5, 6, WHITE); set(im, 6, 6, WHITE);
  return im;
}

describe('keyColour', () => {
  it('uses the corner colour when the corners are opaque', () => {
    expect(keyColour(sticker())).toEqual([255, 255, 255]);
  });
  it('returns null when the image already has transparent corners', () => {
    const im = sticker();
    for (const [x, y] of [[0, 0], [11, 0], [0, 11], [11, 11]]) set(im, x, y, [0, 0, 0, 0]);
    expect(keyColour(im)).toBe(null);
  });
});

describe('removeBackground', () => {
  it('removes the border-connected background', () => {
    const [out] = removeBackground([frame(sticker())]);
    expect(get(out.image, 0, 0)[3]).toBe(0);
    expect(get(out.image, 11, 6)[3]).toBe(0);
    expect(get(out.image, 3, 3)).toEqual(RED);
  });

  it('keeps the same colour when it is enclosed inside the character', () => {
    const [out] = removeBackground([frame(sticker())]);
    expect(get(out.image, 5, 5)).toEqual(WHITE);
    expect(get(out.image, 6, 6)).toEqual(WHITE);
  });

  it('removes near-white noise within the tolerance (e.g. JPEG artefacts)', () => {
    const im = sticker();
    set(im, 1, 1, [248, 250, 245, 255]);
    const [out] = removeBackground([frame(im)]);
    expect(get(out.image, 1, 1)[3]).toBe(0);
  });

  it('softens light anti-aliased edge pixels instead of leaving a white halo', () => {
    const im = sticker();
    set(im, 2, 6, [205, 205, 205, 255]); // between tolerance and 2x tolerance from white
    const [out] = removeBackground([frame(im)]);
    const a = get(out.image, 2, 6)[3];
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(255);
  });

  it('leaves already-transparent images untouched', () => {
    const im = sticker();
    for (const [x, y] of [[0, 0], [11, 0], [0, 11], [11, 11]]) set(im, x, y, [0, 0, 0, 0]);
    const frames = [frame(im)];
    expect(removeBackground(frames)).toBe(frames);
  });

  it('uses the first frame key for every frame and never touches the input', () => {
    const a = sticker(), b = sticker();
    const before = Array.from(a.data);
    const out = removeBackground([frame(a), frame(b)]);
    expect(get(out[1].image, 0, 0)[3]).toBe(0);
    expect(Array.from(a.data)).toEqual(before);
    expect(out[1].delayMs).toBe(100);
  });

  it('processes 40 frames of 400x400 in under a second', () => {
    const frames = Array.from({ length: 40 }, () => {
      const im = img(400, 400, WHITE);
      for (let y = 100; y < 300; y++) for (let x = 100; x < 300; x++) set(im, x, y, RED);
      return frame(im);
    });
    const t = performance.now();
    removeBackground(frames);
    expect(performance.now() - t).toBeLessThan(1000);
  });

  it('has a sensible fixed tolerance', () => {
    expect(TOLERANCE).toBeGreaterThan(10);
    expect(TOLERANCE).toBeLessThan(80);
  });
});
