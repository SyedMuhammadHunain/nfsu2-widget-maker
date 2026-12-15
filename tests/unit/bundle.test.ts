import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { checkLimits, makeZip, makeWidgetFiles, LIMITS } from '../../src/lib/widget/bundle';

const meta = { cols: 2, rows: 1, frameW: 10, frameH: 20, delays: [100, 300], place: { x: 0.25, y: 0.5, h: 0.3 } };
const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);

describe('makeWidgetFiles', () => {
  const files = makeWidgetFiles({ id: 'maker.cat-abc123', name: 'Cat', sheetPng: png, meta });
  it('produces the six widget files', () => {
    expect(Object.keys(files).sort()).toEqual(
      ['assets/sheet.png', 'assets/sprite.json', 'index.html', 'main.js', 'style.css', 'widget.json'],
    );
  });
  it('writes a parseable manifest and sprite meta', () => {
    expect(JSON.parse(strFromU8(files['widget.json'])).id).toBe('maker.cat-abc123');
    expect(JSON.parse(strFromU8(files['assets/sprite.json']))).toEqual(meta);
  });
  it('ships the real runtime CSS (not an empty file)', () => {
    expect(strFromU8(files['style.css'])).toMatch(/#sticker\s*\{[^}]*position:\s*fixed/);
    expect(strFromU8(files['main.js'])).toMatch(/nfsu2Widget/);
  });
  it('never references external URLs or network APIs', () => {
    for (const name of ['index.html', 'main.js', 'style.css']) {
      const text = strFromU8(files[name]);
      expect(text).not.toMatch(/https?:\/\//);
      expect(text).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket/);
    }
  });
});

describe('makeZip', () => {
  it('round-trips with widget.json at the root', () => {
    const files = makeWidgetFiles({ id: 'maker.cat-abc123', name: 'Cat', sheetPng: png, meta });
    const out = unzipSync(makeZip(files));
    expect(Object.keys(out)).toContain('widget.json');
    expect(out['assets/sheet.png']).toEqual(png);
  });
});

describe('checkLimits', () => {
  const big = (n: number) => new Uint8Array(n);
  it('accepts a normal bundle', () => {
    expect(checkLimits({ 'a.png': big(1000) })).toEqual({ ok: true });
  });
  it('rejects a file over 4 MB', () => {
    const r = checkLimits({ 'assets/sheet.png': big(LIMITS.fileBytes + 1) });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/sheet\.png.*4 MB/);
  });
  it('rejects a bundle over 8 MB', () => {
    const r = checkLimits({ a: big(3e6), b: big(3e6), c: big(3e6) });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/8 MB/);
  });
  it('rejects 64 or more files', () => {
    const files = Object.fromEntries(Array.from({ length: 64 }, (_, i) => [`f${i}`, big(1)]));
    expect(checkLimits(files).ok).toBe(false);
  });
});
