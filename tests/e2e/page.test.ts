// Full page flow against the production build: pick a file → preview → download zip.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import type { Server } from 'node:http';
import { launch, serveDir, sleep, type Page } from '../lib/browser';

const DIST = resolve('dist');
const FIX = resolve('tests/fixtures');
const BASE = process.env.E2E_URL; // set to test the live site instead of the local build

let browser: Awaited<ReturnType<typeof launch>>;
let server: Server | undefined;
let page: Page;
let downloads: string;

async function pick(...files: string[]) {
  const paths = files.map((f) => (f.startsWith('/') ? f : join(FIX, f)));
  const doc = await page.send('DOM.getDocument') as { root: { nodeId: number } };
  const q = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '[data-testid="file-input"]' }) as { nodeId: number };
  await page.send('DOM.setFileInputFiles', { nodeId: q.nodeId, files: paths });
}

async function waitFor(expr: string, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await page.eval<boolean>(expr)) return;
    await sleep(50);
  }
  throw new Error(`timed out waiting for ${expr}`);
}

async function download(testId: string, ext: string): Promise<{ name: string; bytes: Uint8Array }> {
  for (const f of readdirSync(downloads)) rmSync(join(downloads, f));
  await page.eval(`document.querySelector('[data-testid="${testId}"]').click()`);
  const end = Date.now() + 8000;
  while (Date.now() < end) {
    const done = readdirSync(downloads).find((f) => f.endsWith(ext));
    if (done) { await sleep(100); return { name: done, bytes: new Uint8Array(readFileSync(join(downloads, done))) }; }
    await sleep(50);
  }
  throw new Error(`${ext} was not downloaded`);
}

const downloadZip = async () => unzipSync((await download('download-zip', '.zip')).bytes);
type StickerMeta = { sheet: string; delays: number[]; place: { x: number; y: number; h: number } };
const stickersIn = (files: Record<string, Uint8Array>) => JSON.parse(strFromU8(files['assets/sprite.json'])).stickers as StickerMeta[];

const idle = `!document.querySelector('[role="status"]')`;
const queueText = () => page.eval<string[]>(`[...document.querySelectorAll('[data-testid="queue-item"]')].map((li) => li.textContent.replace(/Remove.*$/, '').trim())`);
const count = (testId: string) => page.eval<number>(`document.querySelectorAll('[data-testid="${testId}"]').length`);
/** Alpha of a pixel in the n-th sticker on the screen (0-based). */
const alpha = (n: number, x: number, y: number) => page.eval<number>(
  `document.querySelectorAll('[data-testid="sticker"]')[${n}].querySelector('canvas').getContext('2d').getImageData(${x}, ${y}, 1, 1).data[3]`);
const selectedIndex = () => page.eval<number>(`[...document.querySelectorAll('[data-testid="sticker"]')].findIndex((el) => el.dataset.selected === 'true')`);

async function clearAll() {
  while (await count('remove-sticker') > 0) await page.eval(`document.querySelector('[data-testid="remove-sticker"]').click()`);
  await waitFor(`!document.querySelector('[data-testid="queue-item"]')`);
}

async function addAndWait(n: number, ...files: string[]) {
  await pick(...files);
  await waitFor(`document.querySelectorAll('[data-testid="queue-item"]').length === ${n} && ${idle}`);
}

async function drag(n: number, fx: number, fy: number) {
  const r = await page.eval<{ sx: number; sy: number; left: number; top: number; width: number; height: number }>(`(() => {
    const s = document.querySelector('[data-testid="screen"]').getBoundingClientRect();
    const k = document.querySelectorAll('[data-testid="sticker"]')[${n}].getBoundingClientRect();
    return { sx: k.x + k.width / 2, sy: k.y + k.height / 2, left: s.x, top: s.y, width: s.width, height: s.height };
  })()`);
  const tx = r.left + r.width * fx, ty = r.top + r.height * fy;
  const mouse = (type: string, x: number, y: number) =>
    page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  await mouse('mousePressed', r.sx, r.sy);
  for (let i = 1; i <= 10; i++) await mouse('mouseMoved', r.sx + (tx - r.sx) * i / 10, r.sy + (ty - r.sy) * i / 10);
  await mouse('mouseReleased', tx, ty);
}

async function setSize(pct: number) {
  await page.eval(`(() => {
    const el = document.querySelector('[data-testid="size"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '${pct}');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
}

beforeAll(async () => {
  if (!BASE && !existsSync(join(DIST, 'index.html'))) throw new Error('Run `npm run build` first');
  let url = BASE;
  if (!url) {
    const s = await serveDir(DIST, { 'favicon.ico': new Uint8Array() });
    server = s.server; url = s.url;
  }
  downloads = mkdtempSync(join(tmpdir(), 'wm-dl-'));
  browser = await launch();
  page = await browser.open(url! + '/', 1280, 900);
  await page.send('DOM.enable');
  await page.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
});

afterAll(async () => {
  await page?.close();
  browser?.close();
  server?.close();
  if (downloads) rmSync(downloads, { recursive: true, force: true });
});

describe('sticker widget maker page', () => {
  it('shows the drop area, the transparent checkbox and an empty screen', async () => {
    expect(await page.eval<string>(`document.querySelector('.drop-title').textContent`)).toMatch(/Drop your stickers/);
    expect(await page.eval<boolean>(`!!document.querySelector('[data-testid="transparent"]')`)).toBe(true);
    expect(await page.eval<boolean>(`document.querySelector('[data-testid="file-input"]').multiple`)).toBe(true);
    expect(await count('queue-item')).toBe(0);
    expect(await page.eval<string>(`document.querySelector('.screen-note').textContent`)).toMatch(/stickers show up here/);
  });

  it('takes one file and previews it with its own frames', async () => {
    await addAndWait(1, 'white-bg.gif');
    expect(await queueText()).toEqual(['white-bg, 3 frames']);
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      seen.add(await page.eval<string>(`document.querySelector('[data-testid="preview"]').dataset.frame`));
      await sleep(50);
    }
    expect(seen.size).toBe(3);
  });

  it('downloads an installable zip for one sticker', async () => {
    const files = await downloadZip();
    expect(Object.keys(files).sort()).toEqual(
      ['assets/sheet-1.png', 'assets/sprite.json', 'index.html', 'main.js', 'style.css', 'widget.json'],
    );
    expect(JSON.parse(strFromU8(files['widget.json'])).id).toMatch(/^maker\.white-bg-[0-9a-f]{6}$/);
    expect(stickersIn(files)[0].delays).toEqual([100, 300, 100]);
  });

  it('downloads a single .html widget too', async () => {
    const { name, bytes } = await download('download-html', '.html');
    expect(name).toBe('white-bg-widget.html');
    const html = strFromU8(bytes);
    const m = JSON.parse(html.match(/<script type="application\/json" id="nfsu2-widget">([\s\S]*?)<\/script>/)![1]);
    expect(m.id).toMatch(/^maker\.white-bg-[0-9a-f]{6}$/);
    expect(html).toContain('data:image/png;base64,');
    expect(html).toMatch(/"place":\{"x":/);
  });

  it('adds several files at once to the queue and the screen', async () => {
    await addAndWait(3, 'transparent.gif', 'still.png');
    expect(await queueText()).toEqual(['white-bg, 3 frames', 'transparent, 2 frames', 'still, 1 frame']);
    expect(await count('sticker')).toBe(3);
    expect(await selectedIndex()).toBe(2);
    const centres = await page.eval<string[]>(`[...document.querySelectorAll('[data-testid="sticker"]')].map((el) => {
      const r = el.getBoundingClientRect(); return Math.round(r.x + r.width / 2) + ',' + Math.round(r.y + r.height / 2);
    })`);
    expect(new Set(centres).size).toBe(3);
  });

  it('puts every sticker into one widget', async () => {
    const files = await downloadZip();
    const manifest = JSON.parse(strFromU8(files['widget.json']));
    expect(manifest.id).toMatch(/^maker\.white-bg-plus-2-[0-9a-f]{6}$/);
    expect(manifest.name).toBe('white-bg + 2 more');
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['assets/sheet-1.png', 'assets/sheet-2.png', 'assets/sheet-3.png']));
    expect(stickersIn(files).map((s) => s.delays.length)).toEqual([3, 2, 1]);
    const { bytes } = await download('download-html', '.html');
    expect(strFromU8(bytes).match(/data:image\/png;base64,/g)!.length).toBe(3);
  });

  it('drags one sticker without moving the others, and selects it', async () => {
    const before = stickersIn(await downloadZip()).map((s) => s.place);
    await drag(0, 0.25, 0.5);
    expect(await selectedIndex()).toBe(0);
    const after = stickersIn(await downloadZip()).map((s) => s.place);
    expect(after[0].x).toBeCloseTo(0.25, 1);
    expect(after[0].y).toBeCloseTo(0.5, 1);
    expect(after.slice(1)).toEqual(before.slice(1));
  });

  it('changes only the selected sticker with the size slider', async () => {
    const before = stickersIn(await downloadZip()).map((s) => s.place.h);
    await setSize(30);
    const after = stickersIn(await downloadZip()).map((s) => s.place.h);
    expect(after).toEqual([0.3, before[1], before[2]]);
  });

  it('selects a sticker from the queue', async () => {
    await page.eval(`document.querySelectorAll('[data-testid="queue-select"]')[1].click()`);
    expect(await selectedIndex()).toBe(1);
    expect(await page.eval<string>(`document.querySelectorAll('[data-testid="queue-item"]')[1].getAttribute('aria-current')`)).toBe('true');
    await setSize(10);
    expect(stickersIn(await downloadZip()).map((s) => s.place.h)[1]).toBe(0.1);
  });

  it('moves the focused sticker with the arrow keys', async () => {
    const before = stickersIn(await downloadZip()).map((s) => s.place);
    await page.eval(`document.querySelectorAll('[data-testid="sticker"]')[2].focus()`);
    for (const type of ['rawKeyDown', 'keyUp']) {
      await page.send('Input.dispatchKeyEvent', { type, key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
    }
    const after = stickersIn(await downloadZip()).map((s) => s.place);
    expect(after[2].x).toBeCloseTo(before[2].x - 0.01, 3);
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
    expect(await selectedIndex()).toBe(2);
  });

  it('removes a sticker from the queue and the screen', async () => {
    await page.eval(`document.querySelectorAll('[data-testid="remove-sticker"]')[1].click()`);
    await waitFor(`document.querySelectorAll('[data-testid="queue-item"]').length === 2`);
    expect(await queueText()).toEqual(['white-bg, 3 frames', 'still, 1 frame']);
    expect(await count('sticker')).toBe(2);
    expect(stickersIn(await downloadZip()).length).toBe(2);
  });

  it('shows the empty screen again when the last sticker is removed', async () => {
    await clearAll();
    expect(await count('sticker')).toBe(0);
    expect(await page.eval<boolean>(`!!document.querySelector('.screen-note')`)).toBe(true);
    expect(await page.eval<boolean>(`!!document.querySelector('[data-testid="download-zip"]')`)).toBe(false);
  });

  it('removes the background of every sticker that has one, and leaves transparent ones alone', async () => {
    await addAndWait(3, 'white-bg.gif', 'transparent.gif', 'white-bg.gif');
    expect(await alpha(0, 0, 0)).toBe(255);
    expect(await alpha(2, 0, 0)).toBe(255);
    await page.eval(`document.querySelectorAll('[data-testid="queue-select"]')[1].click()`);
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await waitFor(`document.querySelector('[data-testid="transparent"]').checked && ${idle}`);
    await sleep(100);
    expect(await alpha(0, 0, 0)).toBe(0);
    expect(await alpha(0, 30, 30)).toBe(255);
    expect(await alpha(2, 0, 0)).toBe(0);
    expect(await alpha(1, 0, 0)).toBe(0);
    expect(await page.eval<number[]>(
      `Array.from(document.querySelectorAll('[data-testid="sticker"]')[1].querySelector('canvas').getContext('2d').getImageData(10, 10, 1, 1).data)`)).toEqual([0, 0, 255, 255]);
  });

  it('keeps one checkbox for all stickers whichever is selected', async () => {
    await page.eval(`document.querySelectorAll('[data-testid="queue-select"]')[0].click()`);
    expect(await page.eval<boolean>(`document.querySelector('[data-testid="transparent"]').checked`)).toBe(true);
  });

  it('puts every background back when the checkbox is unticked', async () => {
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await waitFor(`!document.querySelector('[data-testid="transparent"]').checked && ${idle}`);
    await sleep(100);
    expect(await alpha(0, 0, 0)).toBe(255);
    expect(await alpha(2, 0, 0)).toBe(255);
    await clearAll();
  });

  it('ends up consistent when the checkbox is clicked twice quickly', async () => {
    await addAndWait(3, 'white-bg.gif', 'white-bg.gif', 'white-bg.gif');
    await page.eval(`(() => { const c = document.querySelector('[data-testid="transparent"]'); c.click(); })()`);
    await sleep(30);
    await page.eval(`(() => { const c = document.querySelector('[data-testid="transparent"]'); c.disabled = false; c.click(); })()`);
    await sleep(200);
    await waitFor(idle);
    await sleep(100);
    expect(await page.eval<boolean>(`document.querySelector('[data-testid="transparent"]').checked`)).toBe(false);
    for (const n of [0, 1, 2]) expect(await alpha(n, 0, 0)).toBe(255);
  });

  it('does not bring back a sticker removed while backgrounds are being cleared', async () => {
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await page.eval(`document.querySelectorAll('[data-testid="remove-sticker"]')[2].click()`);
    await sleep(200);
    await waitFor(idle);
    await sleep(100);
    expect(await count('sticker')).toBe(2);
    for (const n of [0, 1]) expect(await alpha(n, 0, 0)).toBe(0);
    expect(stickersIn(await downloadZip()).length).toBe(2);
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await waitFor(idle);
    await clearAll();
  });

  it('uses the last checkbox choice for new files', async () => {
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await waitFor(idle);
    await addAndWait(1, 'white-bg.gif');
    await sleep(100);
    expect(await alpha(0, 0, 0)).toBe(0);
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await waitFor(idle);
    await clearAll();
  });

  it('refuses more than 8 stickers and says so', async () => {
    const nine = Array.from({ length: 9 }, () => 'still.png');
    await pick(...nine);
    await waitFor(`document.querySelectorAll('[data-testid="queue-item"]').length === 8 && ${idle}`);
    expect(await page.eval<string>(`document.querySelector('.error').textContent`)).toMatch(/8 stickers/);
    await clearAll();
  });

  it('loads the good files and explains a bad one', async () => {
    await pick('white-bg.gif', 'not-image.txt');
    await waitFor(`document.querySelectorAll('[data-testid="queue-item"]').length === 1 && ${idle} && !!document.querySelector('.error')`);
    expect(await page.eval<string>(`document.querySelector('.error').textContent`)).toMatch(/not-image\.txt.*not a GIF, PNG, JPG or WebP/);
    await clearAll();
  });

  it('thins a 75-frame GIF to 40 and keeps its total time', async () => {
    await addAndWait(1, 'many.gif');
    expect(await queueText()).toEqual(['many, 38 frames']);
    const [meta] = stickersIn(await downloadZip());
    expect(meta.delays.length).toBeLessThanOrEqual(40);
    expect(meta.delays.reduce((a, b) => a + b, 0)).toBe(3000);
    await clearAll();
  });

  it('leaves an already-transparent GIF unchanged with the checkbox on', async () => {
    await addAndWait(1, 'transparent.gif');
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await waitFor(`document.querySelector('[data-testid="transparent"]').checked && ${idle}`);
    await sleep(100);
    const px = (x: number, y: number) => page.eval<number[]>(
      `Array.from(document.querySelector('[data-testid="preview"]').getContext('2d').getImageData(${x}, ${y}, 1, 1).data)`);
    expect((await px(0, 0))[3]).toBe(0);
    expect(await px(10, 10)).toEqual([0, 0, 255, 255]);
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await waitFor(idle);
    await clearAll();
  });

  it('explains when the file is over 15 MB', async () => {
    const big = join(downloads, 'huge.gif');
    const bytes = new Uint8Array(15 * 1024 * 1024 + 10);
    bytes.set([71, 73, 70, 56, 57, 97]);
    writeFileSync(big, bytes);
    await pick(big);
    await waitFor(`!!document.querySelector('.error')`);
    expect(await page.eval<string>(`document.querySelector('.error').textContent`)).toMatch(/over 15 MB/);
    rmSync(big);
  });

  it('clears the error with the next file', async () => {
    await addAndWait(1, 'white-bg.gif');
    expect(await page.eval<boolean>(`!!document.querySelector('.error')`)).toBe(false);
  });

  it('shows the art permission note in the footer', async () => {
    expect(await page.eval<string>(`document.querySelector('footer').textContent`))
      .toMatch(/Use art you're allowed to use\. Don't share zips that contain other people's art without their permission\./);
  });

  it('labels every control', async () => {
    const labels = await page.eval<string[]>(`['file-input', 'transparent', 'size'].map((t) => {
      const el = document.querySelector('[data-testid="' + t + '"]');
      return el.labels && el.labels[0] ? el.labels[0].textContent.trim() : '';
    })`);
    expect(labels.every((l) => l.length > 0)).toBe(true);
    expect(await page.eval<string>(`document.querySelector('[data-testid="sticker"]').getAttribute('aria-label')`)).toMatch(/white-bg.*arrow keys/);
    expect(await page.eval<string>(`document.querySelector('[data-testid="remove-sticker"]').getAttribute('aria-label')`)).toBe('Remove white-bg');
  });

  it('reaches the file picker first with Tab on a fresh page', async () => {
    await page.send('Page.reload');
    await waitFor(`!!document.querySelector('[data-testid="file-input"]')`);
    await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    expect(await page.eval<string>(`document.activeElement.dataset.testid`)).toBe('file-input');
  });

  it('has a page title and description', async () => {
    expect(await page.eval<string>('document.title')).toBe('NFSU2 Sticker Widget Maker');
    expect(await page.eval<string>(`document.querySelector('meta[name=description]').content`)).toMatch(/widget/);
  });

  it('logs no errors', () => {
    expect(page.errors).toEqual([]);
  });
});
