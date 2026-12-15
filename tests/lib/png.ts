// Tiny RGBA PNG encoder for test fixtures (node zlib only).
import { deflateSync, crc32 } from 'node:zlib';

function chunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}

export function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return new Uint8Array(Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array()),
  ]));
}

/** Grid sheet of solid-colour frames: frame i gets colours[i]. */
export function colourSheet(cols: number, rows: number, fw: number, fh: number, colours: [number, number, number, number][]): Uint8Array {
  const W = cols * fw, H = rows * fh;
  const px = new Uint8Array(W * H * 4);
  colours.forEach((c, i) => {
    const ox = (i % cols) * fw, oy = Math.floor(i / cols) * fh;
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) px.set(c, ((oy + y) * W + ox + x) * 4);
  });
  return encodePng(W, H, px);
}
