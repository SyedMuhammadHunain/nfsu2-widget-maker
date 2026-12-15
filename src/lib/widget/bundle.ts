import { strToU8, zipSync } from 'fflate';
import { makeManifest } from './manifest';
import runtimeHtml from '../../widget-runtime/index.html?raw';
import runtimeJs from '../../widget-runtime/main.js?raw';
import runtimeCss from '../../widget-runtime/style.css?raw';

import type { Place } from '../placement';

export interface SpriteMeta { cols: number; rows: number; frameW: number; frameH: number; delays: number[]; place?: Place }
export type FileMap = Record<string, Uint8Array>;

export const LIMITS = { fileBytes: 4 * 1024 * 1024, bundleBytes: 8 * 1024 * 1024, files: 64 };

export function makeWidgetFiles(o: { id: string; name: string; sheetPng: Uint8Array; meta: SpriteMeta }): FileMap {
  return {
    'widget.json': strToU8(JSON.stringify(makeManifest({ id: o.id, name: o.name }), null, 2)),
    'index.html': strToU8(runtimeHtml),
    'main.js': strToU8(runtimeJs),
    'style.css': strToU8(runtimeCss),
    'assets/sprite.json': strToU8(JSON.stringify(o.meta)),
    'assets/sheet.png': o.sheetPng,
  };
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
