import { removeBackground } from './background';
import { strToU8 } from 'fflate';
import { makeWidgetId, shortHash, slugify } from './ids';
import { DEFAULT_PLACE, clampPlace, type Place } from './placement';
import { composeSheet, FRAME_MAX_H, FRAME_MAX_W, scaleImage, thinFrames } from './sheet';
import type { Frame, RGBAImage } from './types';
import { checkHtmlLimit, checkLimits, makeSingleHtml, makeWidgetFiles, makeZip, LIMITS, type FileMap, type SpriteMeta, type StickerInput } from './widget/bundle';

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

export interface BuiltWidget {
  id: string;
  name: string;
  slug: string;
  files: FileMap;
  zip: Uint8Array;
  limits: ReturnType<typeof checkLimits>;
  /** Built on demand (it embeds every sheet as base64). */
  html: () => { text: string; limit: ReturnType<typeof checkHtmlLimit> };
}

export interface PlacedSticker { sticker: PreparedSticker; place: Place }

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

/** The cheap part, redone whenever a place changes: one widget holding every sticker. */
export function packageWidget(items: PlacedSticker[]): BuiltWidget {
  if (items.length === 0) throw new Error('No stickers to package.');
  const first = items[0].sticker;
  const many = items.length > 1;
  const id = many
    ? `maker.${first.slug.slice(0, 32).replace(/-+$/, '')}-plus-${items.length - 1}-${shortHash(strToU8(items.map((i) => i.sticker.id).join('|')))}`
    : first.id;
  const name = many ? `${first.name.slice(0, 48)} + ${items.length - 1} more` : first.name;
  const stickers: StickerInput[] = items.map(({ sticker, place }) => ({
    sheetPng: sticker.sheetPng,
    meta: { ...sticker.meta, place: clampPlace(place, sticker.meta.frameW / sticker.meta.frameH) },
  }));
  const files = makeWidgetFiles({ id, name, stickers });
  const zip = makeZip(files);
  const limits = checkLimits(files);
  let html: { text: string; limit: ReturnType<typeof checkHtmlLimit> } | null = null;
  return {
    id, name, slug: many ? `${first.slug}-plus-${items.length - 1}` : first.slug, files, zip,
    limits: limits.ok && zip.byteLength > LIMITS.bundleBytes ? { ok: false, reason: 'The widget zip is over 8 MB.' } : limits,
    html: () => {
      if (!html) {
        const text = makeSingleHtml({ id, name, stickers });
        html = { text, limit: checkHtmlLimit(text) };
      }
      return html;
    },
  };
}

export async function buildWidget(o: Parameters<typeof prepareSticker>[0] & { place?: Place }): Promise<BuiltWidget> {
  return packageWidget([{ sticker: await prepareSticker(o), place: o.place ?? DEFAULT_PLACE }]);
}
