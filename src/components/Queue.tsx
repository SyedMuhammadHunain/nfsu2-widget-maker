import type { Frame } from '../lib/types';
import { AnimatedCanvas } from './AnimatedCanvas';

export interface QueueEntry { key: number; name: string; frames: Frame[]; frameCount: number }

/** The stickers in this widget, newest last. Click one to select it. */
export function Queue({ entries, selected, onSelect, onRemove }: {
  entries: QueueEntry[];
  selected: number | null;
  onSelect: (key: number) => void;
  onRemove: (key: number) => void;
}) {
  return (
    <ul className="queue" data-testid="queue" aria-label="Stickers in this widget">
      {entries.map((e) => (
        <li key={e.key} className="queue-item" data-testid="queue-item" aria-current={e.key === selected ? 'true' : undefined}>
          <button type="button" className="queue-select" data-testid="queue-select" onClick={() => onSelect(e.key)}>
            <span className="queue-thumb"><AnimatedCanvas frames={e.frames} testId="thumb" /></span>
            <span className="queue-meta">
              <span className="queue-name">{e.name}</span>, {e.frameCount} frame{e.frameCount === 1 ? '' : 's'}
            </span>
          </button>
          <button
            type="button"
            className="queue-remove"
            data-testid="remove-sticker"
            aria-label={`Remove ${e.name}`}
            onClick={() => onRemove(e.key)}
          >
            Remove
          </button>
        </li>
      ))}
    </ul>
  );
}
