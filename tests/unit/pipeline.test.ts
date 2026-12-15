import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { decodeGif } from '../../src/lib/decode';
import { buildWidget, fitToFrame, fitToWork, processFrames } from '../../src/lib/pipeline';
import { encodePng } from '../lib/png';

const fx = (name: string) => new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));
const enc = async (img: { width: number; height: number; data: Uint8ClampedArray }) =>
  encodePng(img.width, img.height, new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength));

describe('buildWidget', () => {
  it('turns decoded frames into an installable zip', async () => {
    const bytes = fx('many.gif');
    const frames = decodeGif(bytes, { maxFrames: 40, map: fitToFrame });
    const w = await buildWidget({ frames, filename: 'Green Dot.gif', sourceBytes: bytes, encodePng: enc });
    expect(w.limits).toEqual({ ok: true });
    expect(w.id).toMatch(/^maker\.green-dot-[0-9a-f]{6}$/);
    const files = unzipSync(w.zip);
    expect(Object.keys(files).sort()).toEqual(
      ['assets/sheet.png', 'assets/sprite.json', 'index.html', 'main.js', 'style.css', 'widget.json'],
    );
    const meta = JSON.parse(strFromU8(files['assets/sprite.json']));
    expect(meta.delays.length).toBeLessThanOrEqual(40);
    expect(meta.delays.reduce((a: number, b: number) => a + b, 0)).toBe(3000);
    expect(JSON.parse(strFromU8(files['widget.json'])).name).toBe('Green Dot');
  });

  it('gives the same id for the same image', async () => {
    const bytes = fx('white-bg.gif');
    const frames = decodeGif(bytes);
    const a = await buildWidget({ frames, filename: 'a.gif', sourceBytes: bytes, encodePng: enc });
    const b = await buildWidget({ frames, filename: 'a.gif', sourceBytes: bytes, encodePng: enc });
    expect(a.id).toBe(b.id);
  });
});

describe('fitToFrame', () => {
  it('scales 480x480 to 200x200', () => {
    const img = { width: 480, height: 480, data: new Uint8ClampedArray(480 * 480 * 4) };
    const out = fitToFrame(img);
    expect([out.width, out.height]).toEqual([200, 200]);
  });
});

describe('packageWidget place', () => {
  it('stores a clamped place in sprite.json', async () => {
    const bytes = fx('white-bg.gif');
    const w = await buildWidget({ frames: decodeGif(bytes), filename: 'a.gif', sourceBytes: bytes, encodePng: enc, place: { x: 2, y: 0.5, h: 0.2 } });
    const place = JSON.parse(strFromU8(unzipSync(w.zip)['assets/sprite.json'])).place;
    expect(place.x).toBeLessThan(1);
    expect(place.y).toBe(0.5);
    expect(place.h).toBe(0.2);
  });
});

describe('processFrames', () => {
  const bytes = fx('white-bg.gif');
  const source = decodeGif(bytes, { maxFrames: 40, map: fitToWork });
  it('with the checkbox off, gives the same pixels as before', () => {
    const out = processFrames(source, { transparent: false });
    const plain = decodeGif(bytes, { maxFrames: 40, map: fitToFrame });
    expect(out.map((f) => Array.from(f.image.data))).toEqual(plain.map((f) => Array.from(f.image.data)));
  });
  it('with the checkbox on, clears the white corners but keeps the disc', () => {
    const out = processFrames(source, { transparent: true });
    const a = (x: number, y: number) => out[0].image.data[(y * out[0].image.width + x) * 4 + 3];
    expect(a(0, 0)).toBe(0);
    expect(a(25, 16)).toBe(255);
    expect(a(25, 30)).toBe(255); // enclosed white eye
  });
});
