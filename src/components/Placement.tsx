import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { clampPlace, nudge, SIZE_MAX, SIZE_MIN, stickerWidthFrac, SCREEN_ASPECT, type Place } from '../lib/placement';
import type { Frame } from '../lib/types';
import { AnimatedCanvas } from './AnimatedCanvas';

export interface StageSticker { key: number; name: string; frames: Frame[]; place: Place }

const aspectOf = (s: StageSticker) => s.frames[0].image.width / s.frames[0].image.height;

/** A 16:9 mock game screen with every sticker on it: drag one to move it, then size the selected one. */
export function Placement({ stickers, selected, onSelect, onChange }: {
  stickers: StageSticker[];
  selected: number | null;
  onSelect: (key: number) => void;
  onChange: (key: number, p: Place) => void;
}) {
  const screenRef = useRef<HTMLDivElement>(null);
  const grab = useRef<{ key: number; dx: number; dy: number } | null>(null);
  const current = stickers.find((s) => s.key === selected) ?? null;

  const toFrac = (e: PointerEvent) => {
    const r = screenRef.current!.getBoundingClientRect();
    return { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height };
  };

  return (
    <div className="placement">
      <div className="screen" ref={screenRef} data-testid="screen">
        <Hud />
        {stickers.map((s) => {
          const aspect = aspectOf(s);
          const w = stickerWidthFrac(s.place.h, aspect, SCREEN_ASPECT);
          const isSel = s.key === selected;
          const onDown = (e: PointerEvent<HTMLDivElement>) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onSelect(s.key);
            const { fx, fy } = toFrac(e);
            grab.current = { key: s.key, dx: s.place.x - fx, dy: s.place.y - fy };
          };
          const onMove = (e: PointerEvent<HTMLDivElement>) => {
            if (grab.current?.key !== s.key) return;
            const { fx, fy } = toFrac(e);
            onChange(s.key, clampPlace({ ...s.place, x: fx + grab.current.dx, y: fy + grab.current.dy }, aspect));
          };
          const onUp = () => { grab.current = null; };
          const onKey = (e: KeyboardEvent) => {
            const next = nudge(s.place, e.key, e.shiftKey, aspect);
            if (next !== s.place) { e.preventDefault(); onChange(s.key, next); }
          };
          return (
            <div
              key={s.key}
              className={`sticker${isSel ? ' is-selected' : ''}`}
              data-testid="sticker"
              data-selected={isSel ? 'true' : 'false'}
              role="button"
              tabIndex={0}
              aria-pressed={isSel}
              aria-label={`${s.name}. Drag it, or use the arrow keys (hold Shift for bigger steps).`}
              style={{
                left: `${(s.place.x - w / 2) * 100}%`,
                top: `${(s.place.y - s.place.h / 2) * 100}%`,
                width: `${w * 100}%`,
                height: `${s.place.h * 100}%`,
                zIndex: isSel ? 2 : 1,
              }}
              onFocus={() => onSelect(s.key)}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onKeyDown={onKey}
            >
              <AnimatedCanvas frames={s.frames} testId={isSel ? 'preview' : undefined} />
            </div>
          );
        })}
      </div>
      <p className="hint">Drag each sticker to where it should appear in game. The slider sizes the selected one.</p>
      {current && (
        <label className="size-row">
          <span>Size</span>
          <input
            type="range"
            data-testid="size"
            min={SIZE_MIN * 100}
            max={SIZE_MAX * 100}
            step={1}
            value={Math.round(current.place.h * 100)}
            onChange={(e) => onChange(current.key, clampPlace({ ...current.place, h: Number(e.target.value) / 100 }, aspectOf(current)))}
          />
          <span className="size-val">{Math.round(current.place.h * 100)}%</span>
        </label>
      )}
    </div>
  );
}

function Hud() {
  return (
    <>
      <div className="hud-minimap" aria-hidden="true"><span>minimap</span></div>
      <div className="hud-speedo" aria-hidden="true"><span>speedometer</span></div>
    </>
  );
}

/** The same game screen before any sticker is loaded. */
export function EmptyStage({ busy }: { busy: boolean }) {
  return (
    <div className="placement">
      <div className="screen screen--empty">
        <Hud />
        <p className="screen-note">{busy ? 'Getting your stickers ready…' : 'Your stickers show up here. Then drag each one where you want it in game.'}</p>
      </div>
    </div>
  );
}
