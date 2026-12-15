import { makeWidgetId, slugify } from './ids';
import { composeSheet, FRAME_MAX_H, FRAME_MAX_W, scaleImage, thinFrames } from './sheet';
import type { Frame, RGBAImage } from './types';
import { checkLimits, makeWidgetFiles, makeZip, type FileMap, type SpriteMeta } from './widget/bundle';

/** Downscale one image to fit the widget frame box (never upscale). */
export function fitToFrame(img: RGBAImage): RGBAImage {
  const s = Math.min(1, FRAME_MAX_H / img.height, FRAME_MAX_W / img.width);
  return scaleImage(img, Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s)));
}

export interface BuiltWidget {
  id: string;
  name: string;
  slug: string;
  meta: SpriteMeta;
  files: FileMap;
  zip: Uint8Array;
  limits: ReturnType<typeof checkLimits>;
}

/** Display name from a filename: "Happy Chibi Sticker.gif" → "Happy Chibi Sticker". */
export function nameFromFile(filename: string): string {
  return filename.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim().slice(0, 64) || 'Sticker';
}

export async function buildWidget(o: {
  frames: Frame[];
  filename: string;
  sourceBytes: Uint8Array;
  encodePng: (img: RGBAImage) => Promise<Uint8Array>;
}): Promise<BuiltWidget> {
  const frames = thinFrames(o.frames);
  const { image, meta } = composeSheet(frames);
  const sheetPng = await o.encodePng(image);
  const id = makeWidgetId(o.filename, o.sourceBytes);
  const name = nameFromFile(o.filename);
  const files = makeWidgetFiles({ id, name, sheetPng, meta });
  const zip = makeZip(files);
  const limits = checkLimits(files);
  return { id, name, slug: slugify(o.filename), meta, files, zip, limits: limits.ok && zip.byteLength > 8 * 1024 * 1024
    ? { ok: false, reason: 'The widget zip is over 8 MB.' } : limits };
}
