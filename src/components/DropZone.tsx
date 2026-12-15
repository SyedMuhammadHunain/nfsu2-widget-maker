import { useState, type DragEvent } from 'react';

export const ACCEPT = 'image/gif,image/png,image/jpeg,image/webp,.gif,.png,.jpg,.jpeg,.webp';

export function DropZone({ onFiles, compact }: { onFiles: (files: File[]) => void; compact?: boolean }) {
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const files = [...e.dataTransfer.files];
    if (files.length) onFiles(files);
  };
  return (
    <label
      className={`drop${over ? ' over' : ''}${compact ? ' compact' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <input
        className="visually-hidden"
        type="file"
        accept={ACCEPT}
        multiple
        data-testid="file-input"
        onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) onFiles(f); e.target.value = ''; }}
      />
      <span className="drop-title">{compact ? 'Add more stickers: drop them or click to choose' : 'Drop your stickers or GIFs here'}</span>
      {!compact && <span className="drop-hint">or click to choose one or several. GIF, PNG, JPG or WebP, up to 15&nbsp;MB each.</span>}
    </label>
  );
}
