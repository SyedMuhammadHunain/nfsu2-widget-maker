import { useMemo, useState } from 'react';
import { APP_TITLE } from './constants';
import { DropZone } from './components/DropZone';
import { EmptyStage, Placement } from './components/Placement';
import { DownloadButtons } from './components/DownloadButtons';
import { decodeFile } from './lib/decode';
import { fitToWork, packageWidget, prepareSticker, processFrames, type PreparedSticker } from './lib/pipeline';
import { DEFAULT_PLACE, clampPlace, type Place } from './lib/placement';
import { MAX_FRAMES } from './lib/sheet';
import { encodePngInBrowser, nextPaint } from './lib/browser';
import type { Frame } from './lib/types';

type State =
  | { kind: 'idle' }
  | { kind: 'busy'; filename: string }
  | { kind: 'ready'; file: File; source: Frame[]; frames: Frame[]; sticker: PreparedSticker }
  | { kind: 'error'; message: string };

export default function App() {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [place, setPlace] = useState<Place>(DEFAULT_PLACE);
  const widget = useMemo(() => (state.kind === 'ready' ? packageWidget(state.sticker, place) : null), [state, place]);

  const [transparent, setTransparent] = useState(false);

  async function build(file: File, source: Frame[], removeBg: boolean) {
    setState({ kind: 'busy', filename: file.name });
    await nextPaint();
    try {
      const frames = processFrames(source, { transparent: removeBg });
      const sourceBytes = new Uint8Array(await file.arrayBuffer());
      const sticker = await prepareSticker({ frames, filename: file.name, sourceBytes, encodePng: encodePngInBrowser });
      setPlace((p) => clampPlace(p, sticker.meta.frameW / sticker.meta.frameH));
      setState({ kind: 'ready', file, source, frames, sticker });
    } catch (e) {
      setState({ kind: 'error', message: e instanceof Error ? e.message : 'Something went wrong reading that file.' });
    }
  }

  async function handleFile(file: File) {
    setState({ kind: 'busy', filename: file.name });
    await nextPaint();
    try {
      const source = await decodeFile(file, { maxFrames: MAX_FRAMES, map: fitToWork });
      await build(file, source, transparent);
    } catch (e) {
      setState({ kind: 'error', message: e instanceof Error ? e.message : 'Something went wrong reading that file.' });
    }
  }

  function toggleTransparent(on: boolean) {
    setTransparent(on);
    if (state.kind === 'ready') void build(state.file, state.source, on);
  }

  const frameCount = widget ? widget.meta.delays.length : 0;

  return (
    <div className="app">
      <header className="topbar">
        <h1>{APP_TITLE}</h1>
        <p className="lead">Drop a sticker or GIF and get a widget for Underground 2 Revived. It plays at its own speed on your HUD.</p>
      </header>

      <main className="workspace">
        <section className="panel" aria-label="Your sticker">
          <DropZone onFile={handleFile} compact={state.kind === 'ready'} />

          <label className="check">
            <input
              type="checkbox"
              data-testid="transparent"
              checked={transparent}
              disabled={state.kind === 'busy'}
              onChange={(e) => toggleTransparent(e.target.checked)}
            />
            <span className="check-text">
              Make background transparent
              <span className="soon">removes the plain background around the edges</span>
            </span>
          </label>

          {state.kind === 'busy' && <p className="status" role="status">Working on {state.filename}…</p>}
          {state.kind === 'error' && <p className="error" role="alert">{state.message}</p>}
          {state.kind === 'ready' && widget && (
            <>
              <p className="meta" data-testid="meta">
                <span className="meta-name">{widget.name}</span>, {frameCount} frame{frameCount === 1 ? '' : 's'}
              </p>
              <DownloadButtons widget={widget} />
            </>
          )}
        </section>

        <section className="stage" aria-label="Where it appears in game">
          {state.kind === 'ready'
            ? <Placement frames={state.frames} place={place} onChange={setPlace} />
            : <EmptyStage busy={state.kind === 'busy'} />}
        </section>
      </main>

      <footer className="footer">
        <p>Everything happens in your browser; your images are never uploaded.</p>
        <p>Use art you're allowed to use. Don't share zips that contain other people's art without their permission.</p>
      </footer>
    </div>
  );
}
