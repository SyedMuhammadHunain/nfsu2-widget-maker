# Spec Delta: Several stickers in one widget

Status: implemented

## Objective

Players want to pick several stickers or GIFs at once and see them in a queue
under the drop area. All of them should show on the game screen together, so
the player can set each one's position and size while seeing the others. This
promotes the deferred item "Several stickers in one widget" from `SPEC.md`.

**Decision (user, 2026-12-15):** the download is **one widget with all
stickers**. It is installed once, and Alt+J hides or shows them all together.

## Current behaviour

See `SPEC.md` §1–§9:
- one file at a time;
- one sticker per widget;
- `assets/sheet.png` and `assets/sprite.json` hold one sheet and one `place`;
- in-game `pos`/`size` settings are presets, with `custom` as the default.

## New behaviour

1. **Pick many.** The drop area and the file picker accept several files at
   once. More can be added later, one or many at a time.
   - The limit is **8 stickers**. Extra files are refused with a message.
   - Each file is decoded on its own. A bad file shows its own error, and the
     other files still load.
2. **Queue.** A row of thumbnails sits under the drop area, one per sticker.
   - Each thumbnail shows the animated sticker, its name, its frame count and
     a **Remove** button.
   - Clicking a thumbnail selects that sticker, and the selected one is
     marked.
   - The newest sticker starts selected.
3. **One screen, all stickers.** Every sticker in the queue appears on the
   mock game screen together.
   - Dragging a sticker or clicking it selects it.
   - Arrow keys move the focused sticker.
   - The **Size** slider applies to the selected sticker only.
   - **Make background transparent** is one checkbox for all stickers (changed
     2026-12-15 after the user's review): every sticker with a plain
     background loses it, already-transparent stickers stay unchanged, and new
     files follow the checkbox.
4. **Starting places.** A new sticker is placed so it doesn't land exactly on
   the others. It starts at the default place, moves left by its own width for
   each sticker already there, wraps to the row above when the screen runs out,
   and is clamped to the screen. Stickers of very different widths can still
   overlap a little; the player drags them apart.
5. **Download.** The `.zip` and `.html` contain **all** stickers.
   - The zip holds `assets/sheet-1.png … sheet-N.png` and
     `assets/sprite.json = { "stickers": [ { "sheet": "sheet-1.png", cols,
     rows, frameW, frameH, delays, place }, … ] }`.
   - The html embeds every sheet as a `data:` URL.
   - The limits are unchanged: 4 MB per file and 8 MB per zip. The page shows
     the total size, and if it is over the limit it blocks the download and
     says why.
6. **Widget id and name.**
   - One sticker: unchanged (`maker.<slug>-<hash>`, named from the file).
   - Several stickers: the id is `maker.<slug of first>-plus-<n-1>-<hash of
     all bytes in order>`, and the name is "<first name> + N more".
   - Adding or removing a sticker makes a new widget, and the page says to
     remove the old one in game.
7. **In-game settings.**
   - `size`: "As placed on the website" (default), Smaller (75 %) or Bigger
     (125 %). Each sticker is scaled around its own centre.
   - The single-position presets (`pos`) are removed, because positions are
     now set on the website.
   - The Alt+J hotkey toggles all the stickers.
8. **Runtime.**
   - Each sticker plays its own frames with its own delays, independently of
     the others, and is clamped on screen.
   - The visibility rules (world, menu, hotkey) apply to all stickers
     together.

## Success criteria

- [ ] Picking 3 GIFs at once gives 3 thumbnails in the queue and 3 stickers on
      the screen.
- [ ] Dragging sticker 2 moves only sticker 2. The slider changes only the
      selected sticker. The checkbox clears every background and leaves
      transparent stickers alone.
- [ ] Remove takes a sticker off the queue and off the screen. When the queue
      is empty, the empty state comes back.
- [ ] The downloaded zip has N sheets and N `stickers` entries with the places
      the player set. The html behaves the same in the runtime test.
- [ ] Runtime test, with two stickers that have different delays:
  - they animate independently and land at their own places;
  - `size` Smaller/Bigger scales both;
  - the menu and Alt+J hide both.
- [ ] A 9th file is refused. A broken file among good ones shows an error,
      and the good ones load.
- [ ] Everything in `SPEC.md` still holds for a single sticker, and the tests
      stay green. The only test changes are updates for the new format and
      settings.

## Boundaries

Only these change:
- Ask first before raising the 8-sticker cap.
- Never let one widget exceed the host limits.
- Never drop a sticker the player placed without telling them.
