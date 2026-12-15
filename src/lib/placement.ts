/** Where the sticker sits on the game picture: centre x/y and height, all as 0–1 fractions. */
export interface Place { x: number; y: number; h: number }

export const SIZE_MIN = 0.08;
export const SIZE_MAX = 0.4;
export const SCREEN_ASPECT = 16 / 9;
/** Right side, above the speedometer (like the earlier default). */
export const DEFAULT_PLACE: Place = { x: 0.92, y: 0.45, h: 0.18 };

const r4 = (n: number) => Math.round(n * 10000) / 10000;
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

/** Sticker width as a share of screen width. */
export function stickerWidthFrac(h: number, stickerAspect: number, screenAspect = SCREEN_ASPECT): number {
  return (h * stickerAspect) / screenAspect;
}

/** Keep the size in range and the whole sticker on screen. */
export function clampPlace(p: Place, stickerAspect: number, screenAspect = SCREEN_ASPECT): Place {
  let h = clamp(p.h, SIZE_MIN, SIZE_MAX);
  let w = stickerWidthFrac(h, stickerAspect, screenAspect);
  if (w > 1) { h = clamp(screenAspect / stickerAspect, SIZE_MIN, SIZE_MAX); w = stickerWidthFrac(h, stickerAspect, screenAspect); }
  return {
    x: r4(clamp(p.x, w / 2, 1 - w / 2)),
    y: r4(clamp(p.y, h / 2, 1 - h / 2)),
    h: r4(h),
  };
}

const STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

/** Arrow-key move: 1% per press, 5% with Shift. Unknown keys return the place unchanged. */
export function nudge(p: Place, key: string, big: boolean, stickerAspect: number, screenAspect = SCREEN_ASPECT): Place {
  const d = STEPS[key];
  if (!d) return p;
  const s = big ? 0.05 : 0.01;
  return clampPlace({ ...p, x: p.x + d[0] * s, y: p.y + d[1] * s }, stickerAspect, screenAspect);
}
