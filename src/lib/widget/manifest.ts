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

export const POSITIONS: SettingOption[] = [
  { value: 'right-mid', label: 'Right, above speedometer' },
  { value: 'left-mid', label: 'Left, above minimap' },
  { value: 'top-left', label: 'Top left' },
  { value: 'top-center', label: 'Top centre' },
  { value: 'top-right', label: 'Top right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-right', label: 'Bottom right' },
];

export const MANIFEST_VERSION = '1.0.0';

export function makeManifest({ id, name }: { id: string; name: string }): Manifest {
  return {
    manifestVersion: 1,
    id,
    name: (name.trim() || 'Sticker').slice(0, 64),
    version: MANIFEST_VERSION,
    author: 'NFSU2 Sticker Widget Maker',
    description: 'An animated sticker on your HUD. Change its position and size in the widget settings.',
    games: ['ug2'],
    layer: 'overlay',
    entry: 'index.html',
    feeds: ['car'],
    rateHz: 10,
    showWhenHudHidden: false,
    capabilities: [],
    settings: [
      {
        key: 'pos', label: 'Position', type: 'select', default: 'custom',
        options: [{ value: 'custom', label: 'Where I placed it on the website' }, ...POSITIONS],
      },
      {
        key: 'size', label: 'Size', type: 'select', default: 'custom',
        options: [
          { value: 'custom', label: 'Size I chose on the website' },
          { value: 's', label: 'Small' },
          { value: 'm', label: 'Medium' },
          { value: 'l', label: 'Large' },
        ],
      },
    ],
    hotkeys: [{ id: 'toggle', label: 'Show / hide', default: 'Alt+J' }],
  };
}
