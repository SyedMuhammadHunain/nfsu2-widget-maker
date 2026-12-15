import { useState } from 'react';
import { APP_TITLE } from './constants';
import { DropZone } from './components/DropZone';
import { Preview } from './components/Preview';
import { DownloadButtons } from './components/DownloadButtons';
import { decodeFile } from './lib/decode';
import { buildWidget, fitToFrame, type BuiltWidget } from './lib/pipeline';
import { MAX_FRAMES } from './lib/sheet';
import { encodePngInBrowser, nextPaint } from './lib/browser';
import type { Frame } from './lib/types';

type State =
  | { kind: 'idle' }
  | { kind: 'busy'; filename: string }
  | { kind: 'ready'; filename: string; frames: Frame[]; widget: BuiltWidget }
  | { kind: 'error'; message: string };

export default function App() {
  const [state, setState] = useState<State>({ kind: 'idle' });

  async function handleFile(file: File) {
    setState({ kind: 'busy', filename: file.name });
    await nextPaint();
    try {
      const frames = await decodeFile(file, { maxFrames: MAX_FRAMES, map: fitToFrame });
      const sourceBytes = new Uint8Array(await file.arrayBuffer());
      const widget = await buildWidget({ frames, filename: file.name, sourceBytes, encodePng: encodePngInBrowser });
      setState({ kind: 'ready', filename: file.name, frames, widget });
    } catch (e) {
      setState({ kind: 'error', message: e instanceof Error ? e.message : 'Something went wrong reading that file.' });
    }
  }

  return (
    <main className="page">
      <h1>{APP_TITLE}</h1>
      <p className="lead">Drop a sticker or GIF and get a widget for Underground 2 Revived. It plays at its own speed on your HUD.</p>

      <section className="card">
        <DropZone onFile={handleFile} compact={state.kind === 'ready'} />

        <label className="check">
          <input type="checkbox" disabled data-testid="transparent" />
          Make background transparent <span className="soon">(coming next)</span>
        </label>

        {state.kind === 'busy' && <p className="status" role="status">Working on {state.filename}…</p>}
        {state.kind === 'error' && <p className="error" role="alert">{state.message}</p>}
        {state.kind === 'ready' && (
          <>
            <Preview frames={state.frames} />
            <p className="meta" data-testid="meta">
              {state.widget.name} · {state.widget.meta.delays.length} frame{state.widget.meta.delays.length === 1 ? '' : 's'}
            </p>
            <DownloadButtons widget={state.widget} />
          </>
        )}
      </section>

      <footer>Everything happens in your browser; your images are never uploaded.</footer>
    </main>
  );
}
