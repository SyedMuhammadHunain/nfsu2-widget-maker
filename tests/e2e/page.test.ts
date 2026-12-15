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

async function pick(file: string) {
  const path = file.startsWith('/') ? file : join(FIX, file);
  const doc = await page.send('DOM.getDocument') as { root: { nodeId: number } };
  const q = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '[data-testid="file-input"]' }) as { nodeId: number };
  await page.send('DOM.setFileInputFiles', { nodeId: q.nodeId, files: [path] });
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
  it('shows the drop area and the transparent checkbox', async () => {
    expect(await page.eval<string>(`document.querySelector('.drop-title').textContent`)).toMatch(/Drop your sticker/);
    expect(await page.eval<boolean>(`!!document.querySelector('[data-testid="transparent"]')`)).toBe(true);
  });

  it('previews an animated GIF with its own frames', async () => {
    await pick('white-bg.gif');
    await waitFor(`!!document.querySelector('[data-testid="preview"]')`);
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      seen.add(await page.eval<string>(`document.querySelector('[data-testid="preview"]').dataset.frame`));
      await sleep(50);
    }
    expect(seen.size).toBe(3);
    expect(await page.eval<string>(`document.querySelector('[data-testid="meta"]').textContent`)).toMatch(/white-bg · 3 frames/);
  });

  it('downloads an installable zip', async () => {
    const files = await downloadZip();
    expect(Object.keys(files).sort()).toEqual(
      ['assets/sheet.png', 'assets/sprite.json', 'index.html', 'main.js', 'style.css', 'widget.json'],
    );
    const manifest = JSON.parse(strFromU8(files['widget.json']));
    expect(manifest.id).toMatch(/^maker\.white-bg-[0-9a-f]{6}$/);
    expect(JSON.parse(strFromU8(files['assets/sprite.json'])).delays).toEqual([100, 300, 100]);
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

  it('places the sticker where it is dragged on the mock game screen', async () => {
    const r = await page.eval<{ sx: number; sy: number; left: number; top: number; width: number; height: number }>(`(() => {
      const s = document.querySelector('[data-testid="screen"]').getBoundingClientRect();
      const k = document.querySelector('[data-testid="sticker"]').getBoundingClientRect();
      return { sx: k.x + k.width / 2, sy: k.y + k.height / 2, left: s.x, top: s.y, width: s.width, height: s.height };
    })()`);
    const tx = r.left + r.width * 0.25, ty = r.top + r.height * 0.5;
    const mouse = (type: string, x: number, y: number) =>
      page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    await mouse('mousePressed', r.sx, r.sy);
    for (let i = 1; i <= 10; i++) await mouse('mouseMoved', r.sx + (tx - r.sx) * i / 10, r.sy + (ty - r.sy) * i / 10);
    await mouse('mouseReleased', tx, ty);
    const place = JSON.parse(strFromU8((await downloadZip())['assets/sprite.json'])).place;
    expect(place.x).toBeCloseTo(0.25, 1);
    expect(place.y).toBeCloseTo(0.5, 1);
  });

  it('changes the size with the slider', async () => {
    await page.eval(`(() => {
      const el = document.querySelector('[data-testid="size"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '30');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    const place = JSON.parse(strFromU8((await downloadZip())['assets/sprite.json'])).place;
    expect(place.h).toBe(0.3);
  });

  it('moves the sticker with the arrow keys', async () => {
    const before = JSON.parse(strFromU8((await downloadZip())['assets/sprite.json'])).place;
    await page.eval(`document.querySelector('[data-testid="sticker"]').focus()`);
    for (const type of ['rawKeyDown', 'keyUp']) {
      await page.send('Input.dispatchKeyEvent', { type, key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    }
    const after = JSON.parse(strFromU8((await downloadZip())['assets/sprite.json'])).place;
    expect(after.x).toBeCloseTo(before.x + 0.01, 3);
  });

  it('makes a white background transparent when the checkbox is ticked', async () => {
    await pick('white-bg.gif');
    await waitFor(`/white-bg · 3 frames/.test(document.querySelector('[data-testid="meta"]')?.textContent || '')`);
    const alpha = (x: number, y: number) => page.eval<number>(
      `document.querySelector('[data-testid="preview"]').getContext('2d').getImageData(${x}, ${y}, 1, 1).data[3]`);
    expect(await alpha(0, 0)).toBe(255);
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await waitFor(`document.querySelector('[data-testid="transparent"]').checked && !document.querySelector('[role="status"]')`);
    await sleep(100);
    expect(await alpha(0, 0)).toBe(0);
    expect(await alpha(30, 30)).toBe(255);
    const files = await downloadZip();
    expect(Object.keys(files)).toContain('assets/sheet.png');
  });

  it('puts the background back when the checkbox is unticked', async () => {
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await waitFor(`!document.querySelector('[data-testid="transparent"]').checked && !document.querySelector('[role="status"]')`);
    await sleep(100);
    expect(await page.eval<number>(
      `document.querySelector('[data-testid="preview"]').getContext('2d').getImageData(0, 0, 1, 1).data[3]`)).toBe(255);
  });

  it('keeps the checkbox choice for the next file', async () => {
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await waitFor(`!document.querySelector('[role="status"]')`);
    await pick('white-bg.gif');
    await sleep(300);
    await waitFor(`!!document.querySelector('[data-testid="preview"]') && !document.querySelector('[role="status"]')`);
    await sleep(100);
    expect(await page.eval<number>(
      `document.querySelector('[data-testid="preview"]').getContext('2d').getImageData(0, 0, 1, 1).data[3]`)).toBe(0);
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await waitFor(`!document.querySelector('[role="status"]')`);
  });

  it('thins a 75-frame GIF to 40 and keeps its total time', async () => {
    await pick('many.gif');
    await waitFor(`/many · 38 frames/.test(document.querySelector('[data-testid="meta"]')?.textContent || '')`);
    const meta = JSON.parse(strFromU8((await downloadZip())['assets/sprite.json']));
    expect(meta.delays.length).toBeLessThanOrEqual(40);
    expect(meta.delays.reduce((a: number, b: number) => a + b, 0)).toBe(3000);
  });

  it('explains when the file is not an image', async () => {
    await pick('not-image.txt');
    await waitFor(`!!document.querySelector('.error')`);
    expect(await page.eval<string>(`document.querySelector('.error').textContent`)).toMatch(/not a GIF, PNG, JPG or WebP/);
  });

  it('accepts a still PNG', async () => {
    await pick('still.png');
    await waitFor(`/still · 1 frame$/.test(document.querySelector('[data-testid="meta"]')?.textContent || '')`);
  });

  it('leaves an already-transparent GIF unchanged with the checkbox on', async () => {
    await pick('transparent.gif');
    await waitFor(`/transparent · 2 frames/.test(document.querySelector('[data-testid="meta"]')?.textContent || '')`);
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await waitFor(`document.querySelector('[data-testid="transparent"]').checked && !document.querySelector('[role="status"]')`);
    await sleep(100);
    const px = (x: number, y: number) => page.eval<number[]>(
      `Array.from(document.querySelector('[data-testid="preview"]').getContext('2d').getImageData(${x}, ${y}, 1, 1).data)`);
    expect((await px(0, 0))[3]).toBe(0);
    expect(await px(10, 10)).toEqual([0, 0, 255, 255]);
    await page.eval(`document.querySelector('[data-testid="transparent"]').click()`);
    await waitFor(`!document.querySelector('[role="status"]')`);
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

  it('recovers from an error with the next file', async () => {
    await pick('white-bg.gif');
    await waitFor(`/white-bg · 3 frames/.test(document.querySelector('[data-testid="meta"]')?.textContent || '')`);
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
    expect(await page.eval<string>(`document.querySelector('[data-testid="sticker"]').getAttribute('aria-label')`)).toMatch(/arrow keys/);
  });

  it('reaches the file picker first with Tab on a fresh page', async () => {
    const loaded = page.send('Page.reload');
    await loaded;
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
