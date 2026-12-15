import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APP_TITLE } from './constants';
import { DropZone } from './components/DropZone';
import { EmptyStage, Placement } from './components/Placement';
import { Queue } from './components/Queue';
import { DownloadButtons } from './components/DownloadButtons';
import { decodeFile } from './lib/decode';
import { fitToWork, packageWidget, prepareSticker, processFrames, type PreparedSticker } from './lib/pipeline';
import { clampPlace, MAX_STICKERS, startPlace, type Place } from './lib/placement';
import { MAX_FRAMES } from './lib/sheet';
import { encodePngInBrowser, nextPaint } from './lib/browser';
import type { Frame } from './lib/types';

interface Item {
  key: number;
  file: File;
  source: Frame[];
  frames: Frame[];
  sticker: PreparedSticker;
  place: Place;
  transparent: boolean;
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong reading that file.');
const aspectOf = (s: PreparedSticker) => s.meta.frameW / s.meta.frameH;
const pack = (items: Item[]) => packageWidget(items.map((i) => ({ sticker: i.sticker, place: i.place })));

async function makeSticker(file: File, source: Frame[], transparent: boolean) {
  const frames = processFrames(source, { transparent });
  const sourceBytes = new Uint8Array(await file.arrayBuffer());
  const sticker = await prepareSticker({ frames, filename: file.name, sourceBytes, encodePng: encodePngInBrowser });
  return { frames, sticker };
}

/** The value, but only after it has stopped changing for `ms`. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return settled;
}

export default function App() {
  const [items, setItems] = useState<Item[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [transparent, setTransparent] = useState(false);

  // the latest list for handlers and queued jobs; every change goes through commit()
  const itemsRef = useRef<Item[]>([]);
  const commit = (list: Item[]) => { itemsRef.current = list; setItems(list); };
  // the checkbox, for queued jobs: it applies to every sticker and to new files
  const transparentRef = useRef(false);
  const nextKey = useRef(1);
  const work = useRef<Promise<void>>(Promise.resolve());
  /** Runs jobs one after another so files and checkbox changes never race. */
  const enqueue = (job: () => Promise<void>) => { work.current = work.current.then(job, job); };


  // Packaging every sticker on every drag step is heavy; sizes and limits follow once it settles.
  const settled = useSettled(items, 150);
  const widget = useMemo(() => (settled.length ? pack(settled) : null), [settled]);
  const fresh = useCallback(() => pack(itemsRef.current), []);

  function handleFiles(files: File[]) {
    setErrors([]);
    enqueue(async () => {
      const room = MAX_STICKERS - itemsRef.current.length;
      const take = files.slice(0, Math.max(0, room));
      const skipped = files.slice(take.length);
      const errs: string[] = [];
      if (skipped.length) {
        errs.push(`One widget holds up to ${MAX_STICKERS} stickers, so ${skipped.length === 1 ? `${skipped[0].name} was` : `${skipped.length} files were`} left out.`);
      }
      const removeBg = transparentRef.current;
      for (const file of take) {
        setBusy(file.name);
        await nextPaint();
        try {
          const source = await decodeFile(file, { maxFrames: MAX_FRAMES, map: fitToWork });
          const { frames, sticker } = await makeSticker(file, source, removeBg);
          const key = nextKey.current++;
          const n = itemsRef.current.length;
          const item: Item = { key, file, source, frames, sticker, transparent: removeBg, place: startPlace(n, aspectOf(sticker)) };
          commit([...itemsRef.current, item]);
          setSelected(key);
        } catch (e) {
          errs.push(take.length + skipped.length > 1 ? `${file.name}: ${message(e)}` : message(e));
        }
      }
      setBusy(null);
      setErrors(errs);
    });
  }

  /** One checkbox for all: stickers with a plain background lose it; transparent ones stay as they are. */
  function toggleTransparent(on: boolean) {
    setTransparent(on);
    transparentRef.current = on;
    enqueue(async () => {
      const errs: string[] = [];
      for (const target of itemsRef.current) {
        if (transparentRef.current !== on) return; // toggled again meanwhile; that job redoes the rest
        if (target.transparent === on || !itemsRef.current.some((i) => i.key === target.key)) continue;
        setBusy(target.file.name);
        await nextPaint();
        try {
          const { frames, sticker } = await makeSticker(target.file, target.source, on);
          commit(itemsRef.current.map((i) => (i.key === target.key
            ? { ...i, frames, sticker, transparent: on, place: clampPlace(i.place, aspectOf(sticker)) }
            : i)));
        } catch (e) {
          errs.push(`${target.file.name}: ${message(e)}`);
        }
      }
      setBusy(null);
      setErrors(errs);
    });
  }

  function remove(key: number) {
    const list = itemsRef.current.filter((i) => i.key !== key);
    commit(list);
    if (selected === key) setSelected(list.length ? list[list.length - 1].key : null);
  }

  function move(key: number, place: Place) {
    commit(itemsRef.current.map((i) => (i.key === key ? { ...i, place } : i)));
  }

  const count = items.length;

  return (
    <div className="app">
      <header className="topbar">
        <h1>{APP_TITLE}</h1>
        <p className="lead">Drop stickers or GIFs and get one widget for Underground 2 Revived. Each plays at its own speed on your HUD.</p>
      </header>

      <main className="workspace">
        <section className="panel" aria-label="Your stickers">
          <DropZone onFiles={handleFiles} compact={count > 0} />

          {count > 0 && (
            <Queue
              entries={items.map((i) => ({ key: i.key, name: i.sticker.name, frames: i.frames, frameCount: i.sticker.meta.delays.length }))}
              selected={selected}
              onSelect={setSelected}
              onRemove={remove}
            />
          )}

          <label className="check">
            <input
              type="checkbox"
              data-testid="transparent"
              checked={transparent}
              disabled={busy !== null}
              onChange={(e) => toggleTransparent(e.target.checked)}
            />
            <span className="check-text">
              Make background transparent
              <span className="soon">
                for every sticker with a plain background around the edges; ones that are already transparent stay as they are
              </span>
            </span>
          </label>

          {busy !== null && <p className="status" role="status">Working on {busy}…</p>}
          {errors.length > 0 && (
            <div className="error" role="alert">
              {errors.map((e, i) => <p key={i}>{e}</p>)}
            </div>
          )}
          {widget && count > 0 && (
            <>
              <p className="meta" data-testid="meta">
                <span className="meta-name">{widget.name}</span>, {count} sticker{count === 1 ? '' : 's'} of {MAX_STICKERS} in one widget
              </p>
              <DownloadButtons widget={widget} fresh={fresh} count={count} />
            </>
          )}
        </section>

        <section className="stage" aria-label="Where they appear in game">
          {count > 0
            ? <Placement
                stickers={items.map((i) => ({ key: i.key, name: i.sticker.name, frames: i.frames, place: i.place }))}
                selected={selected}
                onSelect={setSelected}
                onChange={move}
              />
            : <EmptyStage busy={busy !== null} />}
        </section>
      </main>

      <footer className="footer">
        <p>Everything happens in your browser; your images are never uploaded.</p>
        <p>Use art you're allowed to use. Don't share zips that contain other people's art without their permission.</p>
      </footer>
    </div>
  );
}
