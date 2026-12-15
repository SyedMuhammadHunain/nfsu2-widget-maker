import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { decodeGif } from '../../src/lib/decode';
import { buildWidget, fitToFrame, fitToWork, packageWidget, prepareSticker, processFrames } from '../../src/lib/pipeline';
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
      ['assets/sheet-1.png', 'assets/sprite.json', 'index.html', 'main.js', 'style.css', 'widget.json'],
    );
    const meta = JSON.parse(strFromU8(files['assets/sprite.json'])).stickers[0];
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
    const place = JSON.parse(strFromU8(unzipSync(w.zip)['assets/sprite.json'])).stickers[0].place;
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

describe('packageWidget with several stickers', () => {
  it('puts every sticker in one widget with its own place, named after the first', async () => {
    const a = fx('white-bg.gif'), b = fx('transparent.gif'), c = fx('still.png');
    const sa = await prepareSticker({ frames: decodeGif(a), filename: 'Happy Chibi.gif', sourceBytes: a, encodePng: enc });
    const sb = await prepareSticker({ frames: decodeGif(b), filename: 'Blush.gif', sourceBytes: b, encodePng: enc });
    const w = packageWidget([
      { sticker: sa, place: { x: 0.2, y: 0.3, h: 0.2 } },
      { sticker: sb, place: { x: 0.8, y: 0.3, h: 0.1 } },
    ]);
    expect(w.name).toBe('Happy Chibi + 1 more');
    expect(w.id).toMatch(/^maker\.happy-chibi-plus-1-[0-9a-f]{6}$/);
    expect(w.id.length).toBeLessThanOrEqual(64);
    const files = unzipSync(w.zip);
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['assets/sheet-1.png', 'assets/sheet-2.png']));
    const st = JSON.parse(strFromU8(files['assets/sprite.json'])).stickers;
    expect(st.map((s: { place: { x: number } }) => s.place.x)).toEqual([0.2, 0.8]);
    expect(w.limits).toEqual({ ok: true });
    expect(w.html().text).toContain('Happy Chibi + 1 more');
    void c;
  });

  it('changes the id when the stickers change, and keeps it when they do not', async () => {
    const a = fx('white-bg.gif'), b = fx('transparent.gif');
    const sa = await prepareSticker({ frames: decodeGif(a), filename: 'a.gif', sourceBytes: a, encodePng: enc });
    const sb = await prepareSticker({ frames: decodeGif(b), filename: 'b.gif', sourceBytes: b, encodePng: enc });
    const p = { x: 0.5, y: 0.5, h: 0.2 };
    const ab = packageWidget([{ sticker: sa, place: p }, { sticker: sb, place: p }]).id;
    expect(packageWidget([{ sticker: sa, place: { ...p, x: 0.3 } }, { sticker: sb, place: p }]).id).toBe(ab);
    expect(packageWidget([{ sticker: sb, place: p }, { sticker: sa, place: p }]).id).not.toBe(ab);
    expect(packageWidget([{ sticker: sa, place: p }]).id).toBe(sa.id);
  });
});
