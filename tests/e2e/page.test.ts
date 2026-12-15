// Full page flow against the production build: pick a file → preview → download zip.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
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
  const doc = await page.send('DOM.getDocument') as { root: { nodeId: number } };
  const q = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '[data-testid="file-input"]' }) as { nodeId: number };
  await page.send('DOM.setFileInputFiles', { nodeId: q.nodeId, files: [join(FIX, file)] });
}

async function waitFor(expr: string, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await page.eval<boolean>(expr)) return;
    await sleep(50);
  }
  throw new Error(`timed out waiting for ${expr}`);
}

async function downloadZip(): Promise<Record<string, Uint8Array>> {
  for (const f of readdirSync(downloads)) rmSync(join(downloads, f));
  await page.eval(`document.querySelector('[data-testid="download-zip"]').click()`);
  const end = Date.now() + 8000;
  while (Date.now() < end) {
    const done = readdirSync(downloads).find((f) => f.endsWith('.zip'));
    if (done) { await sleep(100); return unzipSync(new Uint8Array(readFileSync(join(downloads, done)))); }
    await sleep(50);
  }
  throw new Error('zip was not downloaded');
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

  it('logs no errors', () => {
    expect(page.errors).toEqual([]);
  });
});
