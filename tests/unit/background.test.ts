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

  it('removes a scene background: sky gradient on top, grey ground below (bug: user GIF, 2026-12-15)', () => {
    // 60x80: sky fades from (130,160,200) at the top to (198,227,239) at the horizon (y=50),
    // grey ground (106,99,96) below, with GIF-like dither noise; a character with a dark
    // outline and brown/white fill stands across the horizon.
    const W = 60, H = 80;
    const im = img(W, H, [0, 0, 0, 255]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const n = ((x * 7 + y * 13) % 5) - 2; // ±2 dither
      if (y < 50) {
        const t = y / 49;
        set(im, x, y, [130 + 68 * t + n, 160 + 67 * t + n, 200 + 39 * t + n, 255]);
      } else {
        set(im, x, y, [106 + n, 99 + n, 96 + n, 255]);
      }
    }
    for (let y = 20; y <= 70; y++) for (let x = 20; x <= 40; x++) {
      const edge = y === 20 || y === 70 || x === 20 || x === 40;
      set(im, x, y, edge ? [40, 30, 30, 255] : y < 45 ? [150, 80, 50, 255] : [245, 245, 250, 255]);
    }
    const [out] = removeBackground([frame(im)]);
    const a = (x: number, y: number) => get(out.image, x, y)[3];
    for (const [x, y] of [[0, 0], [59, 0], [0, 79], [59, 79], [30, 5], [5, 40], [5, 49], [50, 50], [10, 65], [30, 76]]) {
      expect(a(x, y), `background at ${x},${y}`).toBe(0);
    }
    for (const [x, y] of [[30, 30], [30, 60], [20, 20], [40, 70]]) {
      expect(a(x, y), `character at ${x},${y}`).toBe(255);
    }
  });

  it('clears dithered speckles where sky meets ground, but keeps small separate details', () => {
    const W = 60, H = 80;
    const im = img(W, H, [0, 0, 0, 255]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      set(im, x, y, y < 40 ? [198, 227, 239, 255] : [106, 99, 96, 255]);
    }
    // horizon band dithered between sky, ground and an in-between colour seen nowhere on the border
    for (let y = 38; y <= 42; y++) for (let x = 0; x < W; x++) {
      const k = (x + 2 * y) % 3;
      set(im, x, y, k === 0 ? [198, 227, 239, 255] : k === 1 ? [106, 99, 96, 255] : [160, 170, 175, 255]);
    }
    for (let y = 30; y <= 60; y++) for (let x = 25; x <= 35; x++) set(im, x, y, y === 30 || y === 60 || x === 25 || x === 35 ? [20, 20, 20, 255] : [150, 80, 50, 255]);
    // a small separate sparkle (5x5) away from the character
    for (let y = 10; y < 15; y++) for (let x = 45; x < 50; x++) set(im, x, y, [255, 200, 0, 255]);
    const [out] = removeBackground([frame(im)]);
    const a = (x: number, y: number) => get(out.image, x, y)[3];
    let left = 0;
    for (let y = 38; y <= 42; y++) for (let x = 0; x < 20; x++) if (a(x, y) > 0) left++;
    expect(left, 'speckles left in the horizon band').toBe(0);
    expect(a(30, 45)).toBe(255);
    expect(a(47, 12), 'sparkle kept').toBe(255);
  });

  it('has a sensible fixed tolerance', () => {
    expect(TOLERANCE).toBeGreaterThan(10);
    expect(TOLERANCE).toBeLessThan(80);
  });
});
