import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeGif, normalizeDelay, sniffType } from '../../src/lib/decode';

const fx = (name: string) => new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));
const px = (img: { width: number; data: Uint8ClampedArray }, x: number, y: number) =>
  Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

describe('sniffType', () => {
  it('recognises formats by their bytes, not the filename', () => {
    expect(sniffType(fx('white-bg.gif'))).toBe('gif');
    expect(sniffType(fx('still.png'))).toBe('png');
    expect(sniffType(fx('not-image.txt'))).toBe(null);
  });
});

describe('normalizeDelay', () => {
  it('treats tiny delays like browsers do (100 ms)', () => {
    expect(normalizeDelay(0)).toBe(100);
    expect(normalizeDelay(10)).toBe(100);
    expect(normalizeDelay(20)).toBe(20);
    expect(normalizeDelay(300)).toBe(300);
  });
});

describe('decodeGif', () => {
  it('returns full-size frames with their own delays', () => {
    const f = decodeGif(fx('white-bg.gif'));
    expect(f.map((x) => x.delayMs)).toEqual([100, 300, 100]);
    expect([f[0].image.width, f[0].image.height]).toEqual([60, 60]);
    expect(px(f[0].image, 0, 0)).toEqual([255, 255, 255, 255]);
    expect(px(f[0].image, 25, 16)).toEqual([255, 0, 0, 255]);
  });

  it('composites partial patches on top of the previous frame', () => {
    const f = decodeGif(fx('optimized.gif'));
    expect(f.length).toBe(2);
    const second = f[1].image;
    expect([second.width, second.height]).toEqual([50, 50]);
    expect(px(second, 2, 2)).toEqual([0, 0, 0, 255]); // kept from frame 1
    expect(px(second, 25, 25)).toEqual([255, 255, 0, 255]); // yellow kept
    expect(px(second, 45, 45)).toEqual([0, 0, 0, 255]); // new patch
  });

  it('honours disposal "restore to background" (no smearing)', () => {
    const f = decodeGif(fx('transparent.gif'));
    expect(px(f[1].image, 8, 8)[3]).toBe(0); // first square cleared
    expect(px(f[1].image, 25, 25)).toEqual([0, 0, 255, 255]);
  });

  it('decodes long GIFs', () => {
    expect(decodeGif(fx('many.gif')).length).toBe(75);
  });
});

describe('decodeGif options', () => {
  it('thins while decoding and keeps total time', () => {
    const f = decodeGif(fx('many.gif'), { maxFrames: 40 });
    expect(f.length).toBeLessThanOrEqual(40);
    expect(f.reduce((s, x) => s + x.delayMs, 0)).toBe(75 * 40);
  });
  it('maps each kept frame', () => {
    const f = decodeGif(fx('white-bg.gif'), { map: (img) => ({ ...img, width: 1 }) });
    expect(f.every((x) => x.image.width === 1)).toBe(true);
  });
});
