import { describe, expect, it } from 'vitest';
import { clampPlace, DEFAULT_PLACE, nudge, SIZE_MAX, SIZE_MIN, stickerWidthFrac } from '../../src/lib/placement';

const SCREEN = 16 / 9;

describe('stickerWidthFrac', () => {
  it('converts height share to width share of a 16:9 screen', () => {
    expect(stickerWidthFrac(0.18, 1, SCREEN)).toBeCloseTo(0.18 * 9 / 16);
  });
});

describe('clampPlace', () => {
  it('keeps the default fully on screen', () => {
    const p = clampPlace(DEFAULT_PLACE, 1, SCREEN);
    const w = stickerWidthFrac(p.h, 1, SCREEN);
    expect(p.x + w / 2).toBeLessThanOrEqual(1);
    expect(p.y - p.h / 2).toBeGreaterThanOrEqual(0);
  });
  it('pulls a sticker dragged off the right edge back on screen', () => {
    const p = clampPlace({ x: 1.2, y: 0.5, h: 0.2 }, 1, SCREEN);
    expect(p.x).toBeCloseTo(1 - stickerWidthFrac(0.2, 1, SCREEN) / 2);
  });
  it('pulls a sticker dragged off the top back on screen', () => {
    expect(clampPlace({ x: 0.5, y: -1, h: 0.2 }, 1, SCREEN).y).toBeCloseTo(0.1);
  });
  it('limits the size', () => {
    expect(clampPlace({ x: 0.5, y: 0.5, h: 0.01 }, 1, SCREEN).h).toBe(SIZE_MIN);
    expect(clampPlace({ x: 0.5, y: 0.5, h: 0.9 }, 1, SCREEN).h).toBe(SIZE_MAX);
  });
  it('rounds to 4 decimals so the meta stays small', () => {
    const p = clampPlace({ x: 0.123456789, y: 0.5, h: 0.2 }, 1, SCREEN);
    expect(p.x).toBe(0.1235);
  });
});

describe('nudge', () => {
  it('moves by 1% (or 5% with shift) and clamps', () => {
    const p = { x: 0.5, y: 0.5, h: 0.2 };
    expect(nudge(p, 'ArrowLeft', false, 1, SCREEN).x).toBeCloseTo(0.49);
    expect(nudge(p, 'ArrowDown', true, 1, SCREEN).y).toBeCloseTo(0.55);
    expect(nudge({ x: 0.5, y: 0.1, h: 0.2 }, 'ArrowUp', true, 1, SCREEN).y).toBeCloseTo(0.1);
  });
});
