import { useEffect, useRef } from 'react';
import type { Frame } from '../lib/types';

/** Plays frames with their own delays on a canvas over a dark, game-like backdrop. */
export function Preview({ frames }: { frames: Frame[] }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || frames.length === 0) return;
    const { width, height } = frames[0].image;
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    const images = frames.map((f) => new ImageData(new Uint8ClampedArray(f.image.data), width, height));
    let i = 0;
    let timer = 0;
    const step = () => {
      ctx.putImageData(images[i], 0, 0);
      canvas.dataset.frame = String(i);
      const delay = Math.max(20, frames[i].delayMs || 100);
      i = (i + 1) % images.length;
      if (images.length > 1) timer = window.setTimeout(step, delay);
    };
    step();
    return () => window.clearTimeout(timer);
  }, [frames]);

  return (
    <div className="preview" aria-label="Preview of your sticker in game">
      <canvas ref={ref} data-testid="preview" />
    </div>
  );
}
