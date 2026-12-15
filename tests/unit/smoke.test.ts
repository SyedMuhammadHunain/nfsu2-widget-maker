import { describe, expect, it } from 'vitest';
import { APP_TITLE } from '../../src/constants';

describe('smoke', () => {
  it('has the app title', () => {
    expect(APP_TITLE).toBe('NFSU2 Sticker Widget Maker');
  });
});
