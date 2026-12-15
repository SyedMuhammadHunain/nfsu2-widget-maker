import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { clampPlace, nudge, SIZE_MAX, SIZE_MIN, stickerWidthFrac, SCREEN_ASPECT, type Place } from '../lib/placement';
import type { Frame } from '../lib/types';
import { AnimatedCanvas } from './AnimatedCanvas';

/** A 16:9 mock game screen: drag the sticker where it should appear, pick its size. */
export function Placement({ frames, place, onChange }: { frames: Frame[]; place: Place; onChange: (p: Place) => void }) {
  const screenRef = useRef<HTMLDivElement>(null);
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const aspect = frames[0].image.width / frames[0].image.height;
  const w = stickerWidthFrac(place.h, aspect, SCREEN_ASPECT);

  const toFrac = (e: PointerEvent) => {
    const r = screenRef.current!.getBoundingClientRect();
    return { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height };
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const { fx, fy } = toFrac(e);
    grab.current = { dx: place.x - fx, dy: place.y - fy };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!grab.current) return;
    const { fx, fy } = toFrac(e);
    onChange(clampPlace({ ...place, x: fx + grab.current.dx, y: fy + grab.current.dy }, aspect));
  };
  const onUp = () => { grab.current = null; };
  const onKey = (e: KeyboardEvent) => {
    const next = nudge(place, e.key, e.shiftKey, aspect);
    if (next !== place) { e.preventDefault(); onChange(next); }
  };

  return (
    <div className="placement">
      <div className="screen" ref={screenRef} data-testid="screen">
        <Hud />
        <div
          className="sticker"
          data-testid="sticker"
          role="button"
          tabIndex={0}
          aria-label="Sticker position. Drag it, or use the arrow keys (hold Shift for bigger steps)."
          style={{
            left: `${(place.x - w / 2) * 100}%`,
            top: `${(place.y - place.h / 2) * 100}%`,
            width: `${w * 100}%`,
            height: `${place.h * 100}%`,
          }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onKeyDown={onKey}
        >
          <AnimatedCanvas frames={frames} testId="preview" />
        </div>
      </div>
      <p className="hint">Drag the sticker to where it should appear in game.</p>
      <label className="size-row">
        <span>Size</span>
        <input
          type="range"
          data-testid="size"
          min={SIZE_MIN * 100}
          max={SIZE_MAX * 100}
          step={1}
          value={Math.round(place.h * 100)}
          onChange={(e) => onChange(clampPlace({ ...place, h: Number(e.target.value) / 100 }, aspect))}
        />
        <span className="size-val">{Math.round(place.h * 100)}%</span>
      </label>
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

/** The same game screen before a sticker is loaded. */
export function EmptyStage({ busy }: { busy: boolean }) {
  return (
    <div className="placement">
      <div className="screen screen--empty">
        <Hud />
        <p className="screen-note">{busy ? 'Getting your sticker ready…' : 'Your sticker shows up here. Then drag it where you want it in game.'}</p>
      </div>
    </div>
  );
}
