import { describe, expect, it } from 'vitest';
import { makeManifest, POSITIONS } from '../../src/lib/widget/manifest';

const m = makeManifest({ id: 'maker.cat-abc123', name: 'Happy Chibi Sticker' });

describe('makeManifest', () => {
  it('has the required host fields', () => {
    expect(m.manifestVersion).toBe(1);
    expect(m.id).toBe('maker.cat-abc123');
    expect(m.layer).toBe('overlay');
    expect(m.entry).toBe('index.html');
    expect(m.feeds).toEqual(['car']);
    expect(m.games).toEqual(['ug2']);
    expect(m.version.length).toBeGreaterThan(0);
    expect(m.version.length).toBeLessThanOrEqual(24);
  });
  it('limits name and description lengths', () => {
    const long = makeManifest({ id: 'maker.x-000000', name: 'n'.repeat(100) });
    expect(long.name.length).toBeLessThanOrEqual(64);
    expect(long.description.length).toBeLessThanOrEqual(160);
    expect(long.author.length).toBeLessThanOrEqual(48);
  });
  it('defaults pos and size to what the player chose on the website, presets still available', () => {
    const pos = m.settings.find((s) => s.key === 'pos')!;
    const size = m.settings.find((s) => s.key === 'size')!;
    expect(pos.default).toBe('custom');
    expect(pos.options!.map((o) => o.value)).toEqual(['custom', ...POSITIONS.map((p) => p.value)]);
    expect(size.default).toBe('custom');
    expect(size.options!.map((o) => o.value)).toEqual(['custom', 's', 'm', 'l']);
  });
  it('has one Alt toggle hotkey', () => {
    expect(m.hotkeys).toEqual([{ id: 'toggle', label: 'Show / hide', default: 'Alt+J' }]);
  });
  it('does not ask for audio or capabilities', () => {
    expect(m.capabilities).toEqual([]);
    expect(JSON.stringify(m)).not.toMatch(/audio|http/);
  });
});
