// Loads the generated widget in headless Chrome with a mock SDK and checks real behaviour.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8 } from 'fflate';
import type { Server } from 'node:http';
import { launch, serveDir, sleep, type Page } from '../lib/browser';
import { colourSheet } from '../lib/png';
import { makeSingleHtml, makeWidgetFiles, type StickerInput } from '../../src/lib/widget/bundle';

// sticker A: 3 frames (100/300/100 ms) in a 2x2 grid, 40x50, left of centre
// sticker B: 2 frames (250/250 ms) in a 2x1 grid, 60x30, right side
const stickers: StickerInput[] = [
  {
    sheetPng: colourSheet(2, 2, 40, 50, [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]]),
    meta: { cols: 2, rows: 2, frameW: 40, frameH: 50, delays: [100, 300, 100], place: { x: 0.25, y: 0.5, h: 0.3 } },
  },
  {
    sheetPng: colourSheet(2, 1, 60, 30, [[255, 255, 0, 255], [0, 255, 255, 255]]),
    meta: { cols: 2, rows: 1, frameW: 60, frameH: 30, delays: [250, 250], place: { x: 0.75, y: 0.3, h: 0.1 } },
  },
];
const files = makeWidgetFiles({ id: 'maker.test-000000', name: 'Test', stickers });

const PRELUDE = `<script>
window.__ASSETS__ = ${JSON.stringify({ 'assets/sprite.json': strFromU8(files['assets/sprite.json']) })};
window.__log = [[], []];
new MutationObserver(function (records) {
  records.forEach(function (r) {
    var el = r.target, i = Number(el.dataset.index), f = el.dataset.frame, log = window.__log[i];
    if (!log) return;
    var last = log[log.length - 1];
    if (f !== undefined && (!last || last[0] !== f)) log.push([f, performance.now(), el.style.backgroundPositionX + ' ' + el.style.backgroundPositionY]);
  });
}).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-frame'] });
</script><script src="mock-sdk.js"></script>`;

const zipHarness = strFromU8(files['index.html']).replace('<script src="main.js">', PRELUDE + '<script src="main.js">');
const single = makeSingleHtml({ id: 'maker.test-000000', name: 'Test', stickers });
const htmlHarness = single.replace('<script id="runtime">', PRELUDE + '<script id="runtime">');

describe.each(['zip', 'html'] as const)('generated widget runtime (%s)', (variant) => {
  let browser: Awaited<ReturnType<typeof launch>>;
  let server: Server;
  let page: Page;

  beforeAll(async () => {
    const served = await serveDir('/nonexistent', {
      ...files,
      'index.html': variant === 'zip' ? zipHarness : htmlHarness,
      'favicon.ico': new Uint8Array(),
      'mock-sdk.js': readFileSync(new URL('./mock-sdk.js', import.meta.url)),
    });
    server = served.server;
    browser = await launch();
    page = await browser.open(served.url + '/index.html', 1536, 746);
  });

  afterAll(async () => {
    await page?.close();
    browser?.close();
    server?.close();
  });

  const boxes = () => page.eval<{ hidden: boolean; list: { w: number; h: number; cx: number; cy: number }[] }>(`(() => ({
    hidden: document.getElementById('stickers').hidden,
    list: [...document.querySelectorAll('.sticker')].map((el) => {
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), cx: r.x + r.width / 2, cy: r.y + r.height / 2 };
    }),
  }))()`);

  it('creates one element per sticker and stays hidden until in the world', async () => {
    const b = await boxes();
    expect(b.list.length).toBe(2);
    expect(b.hidden).toBe(true);
    await page.eval('__mock.car(true, false)');
    expect((await boxes()).hidden).toBe(false);
  });

  it('plays each sticker with its own delays, independently', async () => {
    await sleep(1600);
    const [a, b] = await page.eval<[string, number, string][][]>('window.__log');
    expect(a.map((l) => l[0]).join('').startsWith('012012')).toBe(true);
    const heldA = a.slice(0, 5).slice(0, -1).map((l, i) => Math.round(a[i + 1][1] - l[1]));
    [100, 300, 100, 100].forEach((want, i) => expect(Math.abs(heldA[i] - want)).toBeLessThan(60));
    expect(a[0][2]).toBe('0% 0%');
    expect(a[1][2]).toBe('100% 0%');
    expect(a[2][2]).toBe('0% 100%');
    expect(b.map((l) => l[0]).join('').startsWith('0101')).toBe(true);
    const heldB = b.slice(0, 3).slice(0, -1).map((l, i) => Math.round(b[i + 1][1] - l[1]));
    heldB.forEach((ms) => expect(Math.abs(ms - 250)).toBeLessThan(60));
  });

  it('places each sticker where it was put on the website', async () => {
    const [a, b] = (await boxes()).list;
    expect(a.h).toBe(Math.round(746 * 0.3));
    expect(a.w).toBe(Math.round(a.h * 40 / 50));
    expect(Math.abs(a.cx - 1536 * 0.25)).toBeLessThanOrEqual(1);
    expect(Math.abs(a.cy - 746 * 0.5)).toBeLessThanOrEqual(1);
    expect(b.h).toBe(Math.round(746 * 0.1));
    expect(b.w).toBe(Math.round(b.h * 2));
    expect(Math.abs(b.cx - 1536 * 0.75)).toBeLessThanOrEqual(1);
    expect(Math.abs(b.cy - 746 * 0.3)).toBeLessThanOrEqual(1);
  });

  it('scales every sticker around its own centre with the size setting', async () => {
    await page.eval(`__mock.setSetting('size', 'bigger')`);
    let [a, b] = (await boxes()).list;
    expect(a.h).toBe(Math.round(746 * 0.3 * 1.25));
    expect(b.h).toBe(Math.round(746 * 0.1 * 1.25));
    expect(Math.abs(a.cx - 1536 * 0.25)).toBeLessThanOrEqual(1);
    await page.eval(`__mock.setSetting('size', 'smaller')`);
    [a, b] = (await boxes()).list;
    expect(a.h).toBe(Math.round(746 * 0.3 * 0.75));
    expect(Math.abs(b.cx - 1536 * 0.75)).toBeLessThanOrEqual(1);
    await page.eval(`__mock.setSetting('size', 'placed')`);
  });

  it('hides all stickers in menus and with the hotkey', async () => {
    await page.eval('__mock.car(true, true)');
    expect((await boxes()).hidden).toBe(true);
    await page.eval('__mock.car(true, false)');
    expect((await boxes()).hidden).toBe(false);
    await page.eval(`__mock.hotkey('toggle')`);
    expect((await boxes()).hidden).toBe(true);
    await page.eval(`__mock.hotkey('toggle')`);
    expect((await boxes()).hidden).toBe(false);
  });

  it('loads each sheet from the right place', async () => {
    const bgs = await page.eval<string[]>(`[...document.querySelectorAll('.sticker')].map((el) => el.style.backgroundImage)`);
    if (variant === 'html') bgs.forEach((bg) => expect(bg.startsWith('url("data:image/png;base64,')).toBe(true));
    else expect(bgs).toEqual(['url("assets/sheet-1.png")', 'url("assets/sheet-2.png")']);
  });

  it('logs no errors', () => {
    expect(page.errors).toEqual([]);
  });
});
