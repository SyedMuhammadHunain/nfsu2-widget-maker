import { useState, type DragEvent } from 'react';

export const ACCEPT = 'image/gif,image/png,image/jpeg,image/webp,.gif,.png,.jpg,.jpeg,.webp';

export function DropZone({ onFile, compact }: { onFile: (file: File) => void; compact?: boolean }) {
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file) onFile(file);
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
        data-testid="file-input"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }}
      />
      <span className="drop-title">{compact ? 'Drop another sticker or click to choose' : 'Drop your sticker or GIF here'}</span>
      {!compact && <span className="drop-hint">or click to choose. GIF, PNG, JPG or WebP, up to 15&nbsp;MB.</span>}
    </label>
  );
}
