import { useMemo } from 'react';
import type { BuiltWidget } from '../lib/pipeline';
import { saveBytes } from '../lib/browser';

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function DownloadButtons({ widget }: { widget: BuiltWidget }) {
  const html = useMemo(() => widget.html(), [widget]);
  const htmlBytes = useMemo(() => new Blob([html.text]).size, [html]);

  if (!widget.limits.ok) {
    return <p className="error" role="alert">{widget.limits.reason}</p>;
  }
  return (
    <div className="downloads">
      <div className="buttons">
        <button
          type="button"
          className="primary"
          data-testid="download-zip"
          onClick={() => saveBytes(widget.zip, `${widget.slug}-widget.zip`, 'application/zip')}
        >
          Download .zip <span className="size">{kb(widget.zip.byteLength)}</span>
        </button>
        <button
          type="button"
          className="secondary"
          data-testid="download-html"
          disabled={!html.limit.ok}
          aria-describedby={html.limit.ok ? undefined : 'html-limit'}
          onClick={() => saveBytes(html.text, `${widget.slug}-widget.html`, 'text/html')}
        >
          Download .html <span className="size">{kb(htmlBytes)}</span>
        </button>
      </div>
      {!html.limit.ok && <p className="note" id="html-limit">{html.limit.reason}</p>}
      <p className="install">
        In game: <strong>Mods → Widgets → Add widget</strong>, pick either file. It appears where you placed it;{' '}
        <kbd>Alt</kbd>+<kbd>J</kbd> shows or hides it. Making several stickers? Place each one in a different spot.
      </p>
    </div>
  );
}
