/** Plain RGBA pixels (same layout as ImageData, but usable outside the browser). */
export interface RGBAImage { width: number; height: number; data: Uint8ClampedArray }
export interface Frame { image: RGBAImage; delayMs: number }
