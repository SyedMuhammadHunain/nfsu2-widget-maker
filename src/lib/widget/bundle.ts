import { strToU8, zipSync } from 'fflate';
import { makeManifest } from './manifest';
import runtimeHtml from '../../widget-runtime/index.html?raw';
import runtimeJs from '../../widget-runtime/main.js?raw';
import runtimeCss from '../../widget-runtime/style.css?raw';

import type { Place } from '../placement';

export interface SpriteMeta { cols: number; rows: number; frameW: number; frameH: number; delays: number[]; place?: Place }
export type FileMap = Record<string, Uint8Array>;
/** One sticker going into a widget: its sheet and its meta (with the place the player set). */
export interface StickerInput { sheetPng: Uint8Array; meta: SpriteMeta }
interface WidgetInput { id: string; name: string; stickers: StickerInput[] }

const sheetName = (i: number) => `sheet-${i + 1}.png`;

export const LIMITS = { fileBytes: 4 * 1024 * 1024, bundleBytes: 8 * 1024 * 1024, files: 64 };

export function makeWidgetFiles(o: WidgetInput): FileMap {
  const files: FileMap = {
    'widget.json': strToU8(JSON.stringify(makeManifest({ id: o.id, name: o.name }), null, 2)),
    'index.html': strToU8(runtimeHtml),
    'main.js': strToU8(runtimeJs),
    'style.css': strToU8(runtimeCss),
    'assets/sprite.json': strToU8(JSON.stringify({ stickers: o.stickers.map((s, i) => ({ sheet: sheetName(i), ...s.meta })) })),
  };
  o.stickers.forEach((s, i) => { files[`assets/${sheetName(i)}`] = s.sheetPng; });
  return files;
}

export function makeZip(files: FileMap): Uint8Array {
  // PNG is already compressed; store it, deflate the text files.
  const entries = Object.fromEntries(
    Object.entries(files).map(([name, data]) => [name, [data, { level: name.endsWith('.png') ? 0 : 6 }]]),
  ) as Parameters<typeof zipSync>[0];
  return zipSync(entries);
}

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

export function checkLimits(files: FileMap): { ok: true } | { ok: false; reason: string } {
  const names = Object.keys(files);
  if (names.length >= LIMITS.files) return { ok: false, reason: `Too many files (${names.length}); the game allows fewer than 64.` };
  let total = 0;
  for (const name of names) {
    const size = files[name].byteLength;
    total += size;
    if (size > LIMITS.fileBytes) {
      return { ok: false, reason: `${name} is ${mb(size)}; the game allows 4 MB per file. Try a GIF with fewer frames or smaller size.` };
    }
  }
  if (total > LIMITS.bundleBytes) return { ok: false, reason: `The widget is ${mb(total)}; the game allows 8 MB in total.` };
  return { ok: true };
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** JSON that is safe inside a <script> element. */
const scriptJson = (v: unknown, indent?: number) => JSON.stringify(v, null, indent).replace(/</g, '\\u003c');

/** One self-contained .html widget: manifest tag, inline CSS/JS, sheet as a data: URL. */
export function makeSingleHtml(o: WidgetInput): string {
  const { entry: _entry, ...manifest } = makeManifest({ id: o.id, name: o.name }); // entry is zip-only
  void _entry;
  const data = { stickers: o.stickers.map((s) => ({ ...s.meta, url: `data:image/png;base64,${toBase64(s.sheetPng)}` })) };
  return [
    '<!doctype html>',
    '<meta charset="utf-8">',
    `<script type="application/json" id="nfsu2-widget">\n${scriptJson(manifest, 2)}\n</script>`,
    `<style>\n${runtimeCss}</style>`,
    '<div id="stickers" hidden></div>',
    `<script>window.__STICKERS__ = ${scriptJson(data)};</script>`,
    `<script id="runtime">\n${runtimeJs}</script>`,
    '',
  ].join('\n');
}

export function checkHtmlLimit(html: string): { ok: true } | { ok: false; reason: string } {
  const size = new Blob([html]).size;
  return size > LIMITS.fileBytes
    ? { ok: false, reason: `The single .html file would be ${mb(size)}; the game allows 4 MB per file. Use the .zip instead.` }
    : { ok: true };
}
