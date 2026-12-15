import { describe, expect, it } from 'vitest';
import { makeWidgetId, shortHash, slugify } from '../../src/lib/ids';

describe('slugify', () => {
  it('turns a filename into a lowercase slug without extension', () => {
    expect(slugify('Happy Chibi Sticker.gif')).toBe('happy-chibi-sticker');
  });
  it('drops symbols and collapses dashes', () => {
    expect(slugify('Grass Gen 5 Sticker by Pokémon!!.GIF')).toBe('grass-gen-5-sticker-by-pokemon');
  });
  it('falls back to "sticker" when nothing is left', () => {
    expect(slugify('★★★.png')).toBe('sticker');
  });
  it('caps the length at 40', () => {
    expect(slugify('a'.repeat(100) + '.gif').length).toBe(40);
  });
});

describe('shortHash', () => {
  it('is 6 lowercase hex chars and stable', () => {
    const bytes = new Uint8Array([1, 2, 3, 4, 5]);
    expect(shortHash(bytes)).toMatch(/^[0-9a-f]{6}$/);
    expect(shortHash(bytes)).toBe(shortHash(new Uint8Array([1, 2, 3, 4, 5])));
  });
  it('differs for different bytes', () => {
    expect(shortHash(new Uint8Array([1]))).not.toBe(shortHash(new Uint8Array([2])));
  });
});

describe('makeWidgetId', () => {
  it('matches the host id rule', () => {
    const id = makeWidgetId('Happy Chibi Sticker.gif', new Uint8Array([9, 9, 9]));
    expect(id).toMatch(/^[a-z0-9][a-z0-9._-]{1,63}$/);
    expect(id.startsWith('maker.happy-chibi-sticker-')).toBe(true);
  });
  it('stays within 64 chars for long names', () => {
    expect(makeWidgetId('x'.repeat(200) + '.gif', new Uint8Array([1])).length).toBeLessThanOrEqual(64);
  });
});
