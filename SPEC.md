# Spec: NFSU2 Sticker Widget Maker — V1

Status: proposed

## Objective

A single-page website where ordinary Underground 2 Revived players can turn a
sticker or GIF into an in-game widget without writing code.

They drop an image, optionally tick **"Make background transparent"**, look at the
preview, and download a widget. They then install it from
`Mods > Widgets > Add widget`.

In game, the sticker stays on screen and plays its own frames at their original
timing, as on Giphy or wherever it came from. It does **not** react to music.

**User:** NFSU2 Revived players with no coding knowledge.

### User stories / acceptance criteria

1. **Drop:** the page shows one large drag-and-drop area, which also opens a file
   picker when clicked.
   - It accepts GIF, PNG, WebP and JPG up to 15 MB.
   - Anything else shows a plain-language error.
2. **Preview:** after a drop, the page plays a live animated preview over a dark,
   game-like backdrop. Each frame shows for its own original delay.
3. **Transparent checkbox:** "Make background transparent" is off by default.
   - **On:** the background is removed by growing a region from the image
     edges. It takes in pixels that have one of the common border colours and
     change only gradually from their neighbour. So a plain colour, a sky
     gradient and a floor all go, and a character's outline stops the region.
     Tolerances are fixed in V1.
     - Dithered specks where two background colours meet are cleaned up.
       Detached parts larger than 16 px or 0.05 % of the image are kept.
     - Only background connected to the border is removed. The same colour
       *inside* the character, such as white eyes, is kept.
     - Changed 2026-12-15: a 3D-scene GIF (sky gradient above grey ground) was
       left almost untouched by the original single corner-colour key.
     - The preview updates within 1 s for a 40-frame 480×480 GIF.
   - **Off:** pixels are kept exactly as they are. Already-transparent GIFs stay
     transparent.
4. **Download:** two buttons appear.
   - **".zip"** contains `widget.json`, `index.html`, `main.js`, `style.css`,
     `assets/sheet-1.png … sheet-N.png` (one per sticker) and
     `assets/sprite.json` (`{ stickers: [...] }`). See §11.
   - **".html"** is one self-contained file.
     - The manifest is a `<script type="application/json" id="nfsu2-widget">`
       tag, as in `speed-hud.html`.
     - Every sheet is embedded as a `data:` URL.
     - The button is disabled, with the reason shown, if the file would exceed
       4 MB.
5. **Fits the limits:**
   - Frames are scaled to 200 px high.
   - At most 40 frames are kept. When frames are thinned, their delays are added
     to the kept frames, so the total loop time stays the same.
   - The sheet is a grid, so no side goes over 4096 px.
   - Every file must be ≤ 4 MB, and the zip ≤ 8 MB with fewer than 64 files.
     Otherwise the page explains why and blocks the download.
6. **The generated widget, in game:**
   - It shows the sticker and plays every frame with its own delay, forever.
   - It is hidden outside the world and in menus or pause:
     `c.car && c.state.world && !c.state.menu`.
   - In-game settings:
     - `size`: "As placed on the website" (default), Smaller (75%) or
       Bigger (125%), each sticker scaled around its own centre.
     - The position presets were removed in §11: positions are set on the
       website.
   - Hotkey: Alt+J toggles all its stickers.
   - Feeds: `["car"]` only. No audio, no music, no fetch and no external URLs.
7. **Unique ids:** each generated widget gets the id
   `maker.<slug-of-filename>-<6 hex of image hash>`.
   - Several stickers can be installed side by side.
   - Re-making the same image updates the same widget.
   - The widget name comes from the filename.
8. **Privacy:** everything runs in the visitor's browser. There is no upload, no
   server and no analytics in V1.
9. **Placement (added 2026-12-15 after Checkpoint A):** two stickers made on the
   site both appeared above the speedometer, on top of each other. So, after a
   drop, the page shows a small 16:9 "game screen" with the minimap and the
   speedometer marked, and the sticker on it.
   - The player **drags the sticker** to where it should appear. Arrow keys move
     it too (Shift for bigger steps).
   - A **Size** slider sets its height from 8% to 40% of the screen height
     (default 18%).
   - The sticker always stays fully on screen.
   - The choice is saved in `assets/sprite.json` as
     `place: {x, y, h}` (centre x/y and height, as fractions of the game picture).
     The in-game defaults use it.
   - Re-making the same image with a new place updates the same widget, because
     the `custom` setting value stays and the assets change.
11. **Several stickers in one widget (added 2026-12-15, from
   `SPEC-multi-sticker.md`):** the player can pick up to 8 files at once or one
   by one. They show in a queue under the drop area and all together on the
   game screen. Each sticker keeps its own place and size; the transparent
   checkbox applies to all of them (transparent ones stay as they are).
   The download is one widget holding them all.
10. **One-line footer:** "Use art you're allowed to use. Don't share zips that
   contain other people's art without their permission."

## Tech Stack

- React 19, Vite 8, TypeScript 6 (strict), Vitest 5, ESLint 10.
- No UI library; plain CSS.
- `gifuct-js` decodes GIF frames and their delays. It works in every browser,
  unlike `ImageDecoder`.
- `fflate` builds the zip. It is small and needs no workers.
- The Canvas API scales frames, runs the flood-fill and encodes the PNG
  (`toBlob`).
- Hosting is Vercel (a static Vite build). The source lives on GitHub, managed
  with `gh`.

## Commands

```
Install:  npm install
Dev:      npm run dev                  # http://localhost:5173
Test:     npm test                     # vitest run (unit + widget runtime)
E2E:      npm run e2e                  # headless Chrome: drop fixture GIF → download zip → inspect
Lint:     npm run lint                 # eslint + tsc --noEmit
Build:    npm run build                # vite build → dist/
Deploy:   vercel deploy --prod         # after first `vercel link` (or auto-deploy from GitHub)
Push:     git push origin main
```

## Project Structure

```
src/
  App.tsx              → the single page: DropZone, checkbox, Preview, download buttons, footer
  components/          → DropZone.tsx, Preview.tsx, DownloadButtons.tsx
  lib/
    decode.ts          → file → Frame[] {ImageData, delayMs}   (gifuct-js; <img> for stills)
    background.ts      → removeBackground(frames, tolerance)   (edge flood-fill, pure)
    sheet.ts           → thinFrames, scaleFrames, layoutGrid, buildSheet → {png, meta}
    widget/
      template.ts      → generated widget source (index.html, main.js, style.css) as strings
      manifest.ts      → makeManifest(name, id)
      bundle.ts        → makeZip(...), makeSingleHtml(...), checkLimits(...)
    ids.ts             → slugify, shortHash
tests/
  unit/                → *.test.ts for every lib module
  fixtures/            → tiny script-generated GIFs (white bg, transparent, many frames, odd delays)
  e2e/                 → widget-runtime check + full page flow (headless Chrome)
public/                → favicon only
SPEC.md, tasks/        → spec, plan, todo
```

## Code Style

```ts
// Pure, typed functions in lib/; components stay thin.
export interface Frame { image: ImageData; delayMs: number }

export function thinFrames(frames: Frame[], max = 40): Frame[] {
  if (frames.length <= max) return frames;
  const step = Math.ceil(frames.length / max);
  const out: Frame[] = [];
  for (let i = 0; i < frames.length; i += step) {
    const group = frames.slice(i, i + step);
    out.push({ image: group[0].image, delayMs: group.reduce((s, f) => s + f.delayMs, 0) });
  }
  return out;
}
```

- Use named exports. The only default export is `App`.
- Component files are named after the component (`DropZone.tsx`). Other files
  are camelCase or kebab-case.
- No `any`.
- Error messages for users are short, plain English, and say what to do next.
- The generated widget code is plain ES2020 with no framework, and is kept as
  small as `speed-hud.html` allows.

## Testing Strategy

- **Unit tests (Vitest)** cover the following. ImageData is built from plain
  arrays.
  - `thinFrames` keeps the total loop time.
  - `removeBackground` removes the border colour, keeps the same colour when it
    is enclosed inside the character, and leaves transparent input unchanged.
  - `layoutGrid` keeps every side ≤ 4096 px.
  - `makeManifest` produces valid keys, an Alt hotkey and `feeds:["car"]`.
  - `checkLimits` rejects files over 4 MB, bundles over 8 MB and more than 64
    files.
  - `slugify` and `shortHash` give stable results.
- **Widget runtime test:** load the generated `index.html` with a mock
  `window.nfsu2Widget` (the same approach as the Idol Player harness). It checks:
  - frames advance with per-frame delays;
  - the widget is hidden in menus;
  - several stickers play with their own delays and land at their own places;
  - the `size` setting scales them;
  - the toggle hotkey works;
  - there are no console errors.
- **E2E test (headless Chrome via CDP, like the Idol Player checks):**
  - Open the page, drop the fixture GIF and tick the checkbox.
  - Confirm the corner alpha of the preview canvas is 0.
  - Download the zip, unzip it in the test, and check the file list and limits.
- **Manual test (user, in game):** install the zip and the html made from two
  stickers, one with a white background and one transparent GIF. Check
  position, size, the hotkey, hiding in menus, and fps.
- TDD: each lib function gets a failing test first.

## Boundaries

- **Always:**
  - Run `npm test && npm run lint && npm run build` before every commit and push.
  - Keep all processing client-side.
  - Generated widgets use only `window.nfsu2Widget` and bundle-local or `data:`
    assets.
  - Enforce size limits before any download.
- **Ask first:**
  - Adding any runtime dependency beyond react, react-dom, gifuct-js,
    fflate and the self-hosted fonts `@fontsource/bowlby-one-sc` and
    `@fontsource/sofia-sans` (approved 2026-12-15; never a font CDN), or dev tooling beyond vite, typescript, vitest, eslint and their
    type/plugin packages (`@types/*`, `typescript-eslint`, `@vitejs/plugin-react`).
  - Changing the repo's visibility.
  - Changing Vercel project or domain settings.
  - Adding analytics or server code.
- **Never:**
  - Upload user images anywhere.
  - Generate widgets that touch game memory, show other players, use
    fetch/XHR, or load external URLs.
  - Commit anyone's character art. Test fixtures are plain coloured shapes made
    by a script.
  - Commit secrets, `.vercel/` or `.env*`.
  - Force-push.

## Success Criteria

- [ ] On the live Vercel URL, dropping a white-background sticker with the
      checkbox on gives a transparent preview. The downloaded zip installs in
      game and plays at the original speed.
- [ ] A transparent GIF processed with the checkbox off installs and looks
      identical to the source.
- [ ] A 75-frame 480×480 GIF is thinned to ≤ 40 frames. The loop duration stays
      the same (within one frame's delay) and the zip is ≤ 8 MB.
- [ ] The `.html` download installs and works the same as the `.zip`.
- [ ] Two different stickers installed together appear as two separate widgets.
- [ ] All unit, runtime and E2E tests pass, `npm run build` is clean, and there
      are no console errors on the page or in the widget.
- [ ] The code is on GitHub (`main`) and every completed task has been pushed.

## Out of Scope (Deferred)

- AI background removal: heavy model download. V2, if colour-key isn't enough.
- Tolerance slider and click-to-remove-colour: the user wants only the checkbox
  in V1. V2.
- Music-reactive dancing (it already exists in Idol Player): V2 option.
- Video input (MP4/WebM), a gallery or sharing, accounts, an Urdu UI: later.

## Decisions (resolved 2026-12-15)

1. **GitHub:** new **public** repo `SyedMuhammadHunain/nfsu2-widget-maker`,
   created with `gh`. Every completed task is pushed to `main`.
2. **Vercel:** deploy on the user's own Vercel account (the one they named in
   chat) as project `nfsu2-widget-maker`.
3. **Page language:** simple English.

4. **Vercel account:** the user confirmed it is the CLI's logged-in account
   (`hunainsince2005-3120`, team "hun's projects").

## Open Questions

None.
