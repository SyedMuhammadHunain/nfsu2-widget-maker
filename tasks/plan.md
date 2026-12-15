Source spec: SPEC.md

# Plan: NFSU2 Sticker Widget Maker — V1

## Approach

Build in vertical slices. After every slice the site still builds, passes its
tests and is pushed.

The biggest risk is whether the generated widget actually works in game. So the
first usable slice (T4) is "drop a GIF, download a zip that installs". The user
can then test in game early, before any polish.

Reuse what the Idol Player already proved:
- `anchorToPx`, `visibleFromCar`, and the sprite-sheet `background-position`
- the mock-SDK harness
- the headless-Chrome CDP check

Two things change from the Idol Player:
- The sheet becomes a grid (x and y), which avoids the canvas-width limit.
- Each frame keeps its own delay, instead of a single `loopMs`.

## Dependency graph

```
T1 scaffold + repo
 ├─ T2 widget package (manifest, ids, runtime template, bundle/limits)   ← pure, no UI
 ├─ T3 frames → sheet (thin, scale, grid, PNG)                           ← pure, no UI
 └─ T4 page: drop → decode → preview → download zip   (needs T2, T3)
      ├─ T5 transparent checkbox (removeBackground)
      ├─ T6 single .html download
      └─ T7 E2E + errors/limits UX + footer
           └─ T8 Vercel deploy + GitHub auto-deploy
```

T2 and T3 are independent. They are done one after the other, with T2 first,
because T2 carries the most risk (the in-game contract).

## Tasks

### T1: Scaffold, tooling, public GitHub repo

Steps:
- Set up Vite + React 19 + TypeScript (strict), with `vitest`, `eslint`,
  `gifuct-js` and `fflate`.
- `.gitignore`: `node_modules`, `dist`, `.vercel`, `.env*`.
- README with a one-paragraph description and the commands.
- `git init`, then
  `gh repo create SyedMuhammadHunain/nfsu2-widget-maker --public --source . --push`.

Acceptance:
- `npm test`, `npm run lint` and `npm run build` are green (one smoke test).
- The repo is visible on GitHub with a `main` branch.

Verify: run the three commands, then `gh repo view --json visibility,url`.

Files: package.json, vite/ts/eslint configs, src/main.tsx, src/App.tsx,
README.md, .gitignore.

### T2: Widget package (no UI)

Modules:
- `ids.ts`: `slugify` and `shortHash` (FNV-1a over the bytes, 6 hex).
- `manifest.ts`: `makeManifest({id, name})` with:
  - `layer: overlay` and `feeds: ["car"]`
  - settings `pos` (7 anchors, default `right-mid`) and `size` (s/m/l)
  - hotkey `toggle` on Alt+J
- `template.ts`: the widget's `index.html`, `main.js` and `style.css` as strings.
  - `main.js` reads `assets/sprite.json`: `{cols, rows, frameW, frameH, delays[]}`.
  - It steps frames with `setTimeout`, using each frame's own delay.
  - It handles car visibility, the anchor, the size and the toggle hotkey.
- `bundle.ts`:
  - `makeZip(files)` using fflate.
  - `checkLimits(files)`: 4 MB per file, 8 MB in total, fewer than 64 files.

Acceptance:
- Unit tests for ids, manifest, limits and zip contents (unzip round-trip).
- Runtime test: serve the generated files with a mock SDK and a fixture sheet
  in headless Chrome. It must show that:
  - frames advance with their own delays (e.g. 100/300/100 ms);
  - the widget is hidden on the menu;
  - `pos` and `size` move and resize it;
  - Alt+J toggles it;
  - there are 0 console errors.

Verify: `npm test`, then `npm run test:runtime`.

Files: src/lib/ids.ts, src/lib/widget/{manifest,template,bundle}.ts,
tests/unit/*, tests/runtime/{harness.html,mock-sdk.js,run.mjs}.

### T3: Frames → sheet (no UI)

`sheet.ts` contains:
- `thinFrames(frames, 40)`: keeps the sum of the delays.
- `scaleFrames(frames, 200)`.
- `layoutGrid(n, w, h)`: `cols = ceil(sqrt(n))`, and both sides ≤ 4096.
- `buildSheet(frames)`: returns `{blob, meta}`. Uses OffscreenCanvas, with a
  fallback to a normal canvas.

Acceptance — unit tests show that:
- 75 frames become ≤ 40 with the same total time;
- the layout of 40 frames at 355×200 stays ≤ 4096 on both sides;
- a still image gives 1 frame;
- the meta round-trips into the format the T2 runtime expects.

Verify: `npm test`.

Files: src/lib/sheet.ts, src/lib/types.ts, tests/unit/sheet.test.ts.

### T4: Page MVP: drop → preview → download zip

Parts:
- `decode.ts`:
  - GIF → frames via gifuct-js. Patches are composited with their disposal
    methods.
  - PNG/JPG/WebP → 1 frame via `createImageBitmap`.
  - A delay of 0 or 10 ms becomes 100 ms, as browsers do.
- `DropZone`: drag-and-drop or click to pick. It accepts the allowed types up to
  15 MB, and shows a friendly error for anything else.
- `Preview`: a canvas that plays the frames on a dark backdrop with their real
  delays.
- `DownloadButtons`: `.zip` download (`<name>-widget.zip`).
- One card on the page. The checkbox is present but disabled until T5.

Acceptance:
- Running locally, dropping the fixture GIF shows an animated preview.
- The downloaded zip passes `checkLimits` and contains the 6 expected files.

Verify: `npm test`, a dev-server headless check (drop via CDP
`DOM.setFileInputFiles`), and `unzip -l`.

Files: src/lib/decode.ts, src/components/{DropZone,Preview,DownloadButtons}.tsx,
src/App.tsx, src/App.css.

**Checkpoint A (user, in game):** install a zip made from one of the user's own
GIFs (e.g. Happy Chibi). Confirm that it shows, animates at the right speed,
hides on the menu, and that `pos`, `size` and Alt+J work. T5 does not start
until it works in game.

### T4b: Placement and size on the website (added after Checkpoint A)

Why: two stickers made on the site both landed above the speedometer, on top of
each other (user's screenshots, 2026-12-15).

- `placement.ts` (pure):
  - `DEFAULT_PLACE`;
  - `clampPlace(place, stickerAspect, screenAspect)`, which keeps the sticker
    fully on screen and h within 0.08–0.40;
  - `nudge`.
- `Placement.tsx`: a 16:9 mock screen with the minimap and speedometer marked.
  The sticker can be dragged with the pointer or moved with the arrow keys, and
  a size slider sits below it.
- Manifest: `pos` and `size` default to `custom`, and the presets stay
  available.
- `sprite.json` gains `place`.
- Runtime: `custom` uses `place` and clamps to the real picture.

Acceptance:
- Unit tests for clamp/nudge/manifest/meta.
- Runtime test: a custom place lands at the expected pixels, and the presets
  still override it.
- E2E: dragging the sticker and moving the size slider changes the `place` in
  the downloaded zip.

Files: src/lib/placement.ts, src/components/Placement.tsx, manifest.ts,
bundle.ts, widget-runtime/main.js, App.tsx/App.css, tests.

### T5: Transparent checkbox

`background.ts`: `removeBackground(frames, tol=32)`:
- Corner colour = the median of the 4 corners. If all corners are already
  transparent, do nothing.
- Scanline flood-fill from every border pixel that is within tolerance, setting
  its alpha to 0.
- A 1 px edge-softening pass lowers the alpha of remaining pixels that are close
  to the key colour.

The checkbox always reprocesses from the original frames, so it can be toggled
freely.

Acceptance:
- Unit tests:
  - a white border is removed, while a white "eye" inside the shape is kept;
  - transparent input is unchanged;
  - with the checkbox off, the output is byte-identical to the input.
- 40 frames at 480² take < 1 s (perf test on the build).

Verify: `npm test`, plus a headless check that the preview's corner alpha is 0
and its centre alpha is > 0.

Files: src/lib/background.ts, tests/unit/background.test.ts, App.tsx.

### T6: Single `.html` download

- `makeSingleHtml(...)` inlines the manifest
  `<script type="application/json" id="nfsu2-widget">`, the CSS, the JS, and the
  sheet as a `data:` URL.
- The button is disabled, with the reason shown, if the file is > 4 MB.

Acceptance:
- Unit test: the HTML has a manifest tag that parses, and no external URLs.
- The T2 runtime checks also pass against the single HTML file.

Verify: `npm test`, then `npm run test:runtime`.

Files: src/lib/widget/bundle.ts, DownloadButtons.tsx, tests.

### T7: E2E, error UX, footer

E2E script:
1. Build and serve `dist`.
2. Drop these fixtures: a white-background GIF, a transparent GIF, a 75-frame
   GIF and a `.txt` file.
3. Tick the checkbox.
4. Capture both downloads and unzip them.
5. Assert the file list, the limits, frames ≤ 40, and the total time.

Page polish:
- footer art note;
- a loading state while processing;
- a "Choose another" reset;
- basic a11y: a labelled input and a drop area reachable by keyboard.

Acceptance: `npm run e2e` is green with 0 console errors, and the `.txt` error
message is shown.

Verify: `npm run e2e`.

Files: tests/e2e/*, tests/fixtures/make-fixtures.mjs, small UI edits.

**Checkpoint B:** the user reviews the page locally (screenshot) and tests in
game again: a sticker made with the checkbox on, plus the `.html` download.

### T8: Deploy

Precondition: the user has confirmed which Vercel account to use (spec Open
Question 1).

Steps:
- `vercel link` (project `nfsu2-widget-maker`).
- `vercel git connect`, so every push auto-deploys.
- `vercel deploy --prod`.
- Add the live URL to the README and push.

Acceptance:
- The production URL loads.
- A headless E2E run against the live URL passes.
- A push triggers a deployment.

Verify: `npm run e2e -- --url https://<prod-url>`, then
`vercel ls nfsu2-widget-maker`.

Files: README.md only (`.vercel/` stays ignored).

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| The exact id format and the grid sprite are not yet proven in game | T2 runtime test, then Checkpoint A in game before building further |
| GIF disposal modes produce broken frames | gifuct-js patch compositing, plus a fixture GIF that uses disposal 2 |
| A big GIF freezes the tab | Thin to 40 frames *before* removing the background; process in chunks, yielding with `await` |
| The flood-fill eats parts of the character that share the edge colour | Only border-connected pixels are filled; the checkbox is off by default; the preview shows the result |
| Wrong Vercel account | T8 is blocked until the user confirms the account |

## Commit/push rule

Each task is one commit, or a few small ones. Before every commit and push, run
`npm test && npm run lint && npm run build`. Push to `origin main` after each
task.
