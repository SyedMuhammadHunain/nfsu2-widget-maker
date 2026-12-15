// Loads the generated widget in headless Chrome with a mock SDK and checks real behaviour.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8 } from 'fflate';
import type { Server } from 'node:http';
import { launch, serveDir, sleep, type Page } from '../lib/browser';
import { colourSheet } from '../lib/png';
import { makeSingleHtml, makeWidgetFiles, type SpriteMeta } from '../../src/lib/widget/bundle';

const meta: SpriteMeta = { cols: 2, rows: 2, frameW: 40, frameH: 50, delays: [100, 300, 100], place: { x: 0.25, y: 0.5, h: 0.3 } };
const sheet = colourSheet(2, 2, 40, 50, [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]]);
const files = makeWidgetFiles({ id: 'maker.test-000000', name: 'Test', sheetPng: sheet, meta });

const PRELUDE = `<script>
window.__ASSETS__ = ${JSON.stringify({ 'assets/sprite.json': strFromU8(files['assets/sprite.json']) })};
window.__log = [];
new MutationObserver(function () {
  var el = document.getElementById('sticker');
  var f = el && el.dataset.frame;
  var last = window.__log[window.__log.length - 1];
  if (f !== undefined && (!last || last[0] !== f)) window.__log.push([f, performance.now(), el.style.backgroundPositionX + ' ' + el.style.backgroundPositionY]);
}).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-frame'] });
</script><script src="mock-sdk.js"></script>`;

const zipHarness = strFromU8(files['index.html']).replace('<script src="main.js">', PRELUDE + '<script src="main.js">');
const single = makeSingleHtml({ id: 'maker.test-000000', name: 'Test', sheetPng: sheet, meta });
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

const box = () => page.eval<{ hidden: boolean; w: number; h: number; x: number; y: number }>(`(() => {
  const el = document.getElementById('sticker'); const r = el.getBoundingClientRect();
  return { hidden: el.hidden, w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y) };
})()`);

describe('behaviour', () => {
  it('stays hidden until the car feed says we are in the world', async () => {
    expect((await box()).hidden).toBe(true);
    await page.eval('__mock.car(true, false)');
    expect((await box()).hidden).toBe(false);
  });

  it('plays every frame with its own delay, in grid order', async () => {
    await sleep(1600);
    const log = await page.eval<[string, number, string][]>('window.__log');
    const order = log.map((l) => l[0]).join('');
    expect(order.startsWith('012012')).toBe(true);
    // frame i is held for delays[i]
    const held = log.slice(0, 6).slice(0, -1).map((l, i) => Math.round(log[i + 1][1] - l[1]));
    const want = [100, 300, 100, 100, 300];
    held.forEach((ms, i) => expect(Math.abs(ms - want[i])).toBeLessThan(60));
    // grid positions: frame 0 top-left, 1 top-right, 2 bottom-left
    expect(log[0][2]).toBe('0% 0%');
    expect(log[1][2]).toBe('100% 0%');
    expect(log[2][2]).toBe('0% 100%');
  });

  it('defaults to the place and size chosen on the website', async () => {
    const b = await box();
    expect(b.h).toBe(Math.round(746 * 0.3));
    expect(b.w).toBe(Math.round(b.h * 40 / 50));
    expect(Math.abs(b.x + b.w / 2 - 1536 * 0.25)).toBeLessThanOrEqual(1);
    expect(Math.abs(b.y + b.h / 2 - 746 * 0.5)).toBeLessThanOrEqual(1);
  });

  it('keeps the website place when only the size preset changes', async () => {
    await page.eval(`__mock.setSetting('size', 's')`);
    const b = await box();
    expect(b.h).toBe(Math.round(746 * 0.12));
    expect(Math.abs(b.x + b.w / 2 - 1536 * 0.25)).toBeLessThanOrEqual(1);
  });

  it('right-mid preset sits above the speedometer', async () => {
    await page.eval(`__mock.setSetting('size', 'm')`);
    await page.eval(`__mock.setSetting('pos', 'right-mid')`);
    const b = await box();
    expect(b.x + b.w).toBeGreaterThan(1536 * 0.9);
    expect(b.y + b.h).toBeLessThanOrEqual(746 * 0.6);
  });

  it('follows the size and position settings', async () => {
    await page.eval(`__mock.setSetting('size', 'l')`);
    expect((await box()).h).toBe(Math.round(746 * 0.26));
    await page.eval(`__mock.setSetting('pos', 'top-left')`);
    const b = await box();
    expect(b.x).toBeLessThan(40);
    expect(b.y).toBeLessThan(40);
    await page.eval(`__mock.setSetting('pos', 'bottom-right')`);
    const c = await box();
    expect(c.x + c.w).toBeGreaterThan(1536 - 40);
    expect(c.y + c.h).toBeGreaterThan(746 - 40);
  });

  it('hides in menus and comes back', async () => {
    await page.eval('__mock.car(true, true)');
    expect((await box()).hidden).toBe(true);
    await page.eval('__mock.car(true, false)');
    expect((await box()).hidden).toBe(false);
  });

  it('toggles with the hotkey', async () => {
    await page.eval(`__mock.hotkey('toggle')`);
    expect((await box()).hidden).toBe(true);
    await page.eval(`__mock.hotkey('toggle')`);
    expect((await box()).hidden).toBe(false);
  });

  it('loads the sheet from the right place', async () => {
    const bg = await page.eval<string>(`document.getElementById('sticker').style.backgroundImage`);
    expect(bg.startsWith(variant === 'html' ? 'url("data:image/png;base64,' : 'url("assets/sheet.png')).toBe(true);
  });

  it('logs no errors', () => {
    expect(page.errors).toEqual([]);
  });
});

});
