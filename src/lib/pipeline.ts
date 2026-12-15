import { removeBackground } from './background';
import { makeWidgetId, slugify } from './ids';
import { DEFAULT_PLACE, clampPlace, type Place } from './placement';
import { composeSheet, FRAME_MAX_H, FRAME_MAX_W, scaleImage, thinFrames } from './sheet';
import type { Frame, RGBAImage } from './types';
import { checkHtmlLimit, checkLimits, makeSingleHtml, makeWidgetFiles, makeZip, LIMITS, type FileMap, type SpriteMeta } from './widget/bundle';

/** Downscale one image to fit the widget frame box (never upscale). */
export function fitToFrame(img: RGBAImage): RGBAImage {
  const s = Math.min(1, FRAME_MAX_H / img.height, FRAME_MAX_W / img.width);
  return scaleImage(img, Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s)));
}

/**
 * Working size kept in memory for re-processing (2x the final frame box), so the
 * background is removed on sharp pixels before the final downscale.
 */
export function fitToWork(img: RGBAImage): RGBAImage {
  const s = Math.min(1, (FRAME_MAX_H * 2) / img.height, (FRAME_MAX_W * 2) / img.width);
  return scaleImage(img, Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s)));
}

/** Apply the page options to the working frames and scale to the final frame size. */
export function processFrames(source: Frame[], o: { transparent: boolean }): Frame[] {
  const frames = o.transparent ? removeBackground(source) : source;
  return frames.map((f) => ({ ...f, image: fitToFrame(f.image) }));
}

/** Display name from a filename: "Happy Chibi Sticker.gif" → "Happy Chibi Sticker". */
export function nameFromFile(filename: string): string {
  return filename.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim().slice(0, 64) || 'Sticker';
}

/** The expensive part (sheet + PNG), done once per image. */
export interface PreparedSticker { id: string; name: string; slug: string; meta: SpriteMeta; sheetPng: Uint8Array }

export interface BuiltWidget extends PreparedSticker {
  files: FileMap;
  zip: Uint8Array;
  limits: ReturnType<typeof checkLimits>;
  /** Built on demand (it embeds the whole sheet as base64). */
  html: () => { text: string; limit: ReturnType<typeof checkHtmlLimit> };
}

export async function prepareSticker(o: {
  frames: Frame[];
  filename: string;
  sourceBytes: Uint8Array;
  encodePng: (img: RGBAImage) => Promise<Uint8Array>;
}): Promise<PreparedSticker> {
  const { image, meta } = composeSheet(thinFrames(o.frames));
  return {
    id: makeWidgetId(o.filename, o.sourceBytes),
    name: nameFromFile(o.filename),
    slug: slugify(o.filename),
    meta,
    sheetPng: await o.encodePng(image),
  };
}

/** The cheap part, redone whenever the place changes. */
export function packageWidget(p: PreparedSticker, place: Place = DEFAULT_PLACE): BuiltWidget {
  const meta: SpriteMeta = { ...p.meta, place: clampPlace(place, p.meta.frameW / p.meta.frameH) };
  const files = makeWidgetFiles({ id: p.id, name: p.name, sheetPng: p.sheetPng, meta });
  const zip = makeZip(files);
  const limits = checkLimits(files);
  let html: { text: string; limit: ReturnType<typeof checkHtmlLimit> } | null = null;
  return {
    ...p, meta, files, zip,
    html: () => {
      if (!html) {
        const text = makeSingleHtml({ id: p.id, name: p.name, sheetPng: p.sheetPng, meta });
        html = { text, limit: checkHtmlLimit(text) };
      }
      return html;
    },
    limits: limits.ok && zip.byteLength > LIMITS.bundleBytes ? { ok: false, reason: 'The widget zip is over 8 MB.' } : limits,
  };
}

export async function buildWidget(o: Parameters<typeof prepareSticker>[0] & { place?: Place }): Promise<BuiltWidget> {
  return packageWidget(await prepareSticker(o), o.place);
}
