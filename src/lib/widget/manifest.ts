export interface SettingOption { value: string; label: string }
export interface SettingDef {
  key: string; label: string; type: 'select' | 'bool' | 'color';
  default: string | boolean; options?: SettingOption[]; help?: string;
}
export interface HotkeyDef { id: string; label: string; default: string }
export interface Manifest {
  manifestVersion: 1; id: string; name: string; version: string; author: string;
  description: string; games: string[]; layer: 'overlay'; entry: string;
  feeds: string[]; rateHz: number; showWhenHudHidden: boolean; capabilities: string[];
  settings: SettingDef[]; hotkeys: HotkeyDef[];
}


export const MANIFEST_VERSION = '1.0.0';

export function makeManifest({ id, name }: { id: string; name: string }): Manifest {
  return {
    manifestVersion: 1,
    id,
    name: (name.trim() || 'Sticker').slice(0, 64),
    version: MANIFEST_VERSION,
    author: 'NFSU2 Sticker Widget Maker',
    description: 'Animated stickers on your HUD, placed on the NFSU2 Sticker Widget Maker. Alt+J shows or hides them.',
    games: ['ug2'],
    layer: 'overlay',
    entry: 'index.html',
    feeds: ['car'],
    rateHz: 10,
    showWhenHudHidden: false,
    capabilities: [],
    settings: [
      {
        key: 'size', label: 'Size', type: 'select', default: 'placed',
        options: [
          { value: 'placed', label: 'As placed on the website' },
          { value: 'smaller', label: 'Smaller (75%)' },
          { value: 'bigger', label: 'Bigger (125%)' },
        ],
      },
    ],
    hotkeys: [{ id: 'toggle', label: 'Show / hide', default: 'Alt+J' }],
  };
}
