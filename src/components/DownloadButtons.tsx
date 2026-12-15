import { useMemo } from 'react';
import type { BuiltWidget } from '../lib/pipeline';
import { saveBytes } from '../lib/browser';

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * `widget` drives the sizes and limits shown (it may lag a drag by a moment);
 * `fresh` packages the stickers exactly as they are at the click.
 */
export function DownloadButtons({ widget, fresh, count }: { widget: BuiltWidget; fresh: () => BuiltWidget; count: number }) {
  const html = useMemo(() => widget.html(), [widget]);
  const htmlBytes = useMemo(() => new Blob([html.text]).size, [html]);

  if (!widget.limits.ok) {
    return <p className="error" role="alert">{widget.limits.reason} Remove a sticker or use smaller ones.</p>;
  }
  const one = count === 1;
  return (
    <div className="downloads">
      <div className="buttons">
        <button
          type="button"
          className="primary"
          data-testid="download-zip"
          onClick={() => { const w = fresh(); saveBytes(w.zip, `${w.slug}-widget.zip`, 'application/zip'); }}
        >
          Download .zip <span className="size">{kb(widget.zip.byteLength)}</span>
        </button>
        <button
          type="button"
          className="secondary"
          data-testid="download-html"
          disabled={!html.limit.ok}
          aria-describedby={html.limit.ok ? undefined : 'html-limit'}
          onClick={() => { const w = fresh(); saveBytes(w.html().text, `${w.slug}-widget.html`, 'text/html'); }}
        >
          Download .html <span className="size">{kb(htmlBytes)}</span>
        </button>
      </div>
      {!html.limit.ok && <p className="note" id="html-limit">{html.limit.reason}</p>}
      <p className="install">
        In game: <strong>Mods → Widgets → Add widget</strong>, pick either file.{' '}
        {one ? 'It appears where you placed it' : `All ${count} stickers appear where you placed them`};{' '}
        <kbd>Alt</kbd>+<kbd>J</kbd> shows or hides {one ? 'it' : 'them'}. Changed the stickers later? Remove the old widget in game first.
      </p>
    </div>
  );
}
