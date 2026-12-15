import type { BuiltWidget } from '../lib/pipeline';
import { saveBytes } from '../lib/browser';

export function DownloadButtons({ widget }: { widget: BuiltWidget }) {
  const kb = (n: number) => `${Math.max(1, Math.round(n / 1024))} KB`;
  if (!widget.limits.ok) {
    return <p className="error" role="alert">{widget.limits.reason}</p>;
  }
  return (
    <div className="downloads">
      <button
        type="button"
        className="primary"
        data-testid="download-zip"
        onClick={() => saveBytes(widget.zip, `${widget.slug}-widget.zip`, 'application/zip')}
      >
        Download .zip <span className="size">{kb(widget.zip.byteLength)}</span>
      </button>
      <p className="install">
        In game: <strong>Mods → Widgets → Add widget</strong>, pick the file. It appears where you placed it;
        <kbd>Alt</kbd>+<kbd>J</kbd> shows or hides it. Making several stickers? Place each one in a different spot.
      </p>
    </div>
  );
}
