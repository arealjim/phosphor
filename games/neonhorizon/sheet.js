// Dev tool: write a PNG contact sheet (4 per row) of captured TIA frames.
import fs from 'node:fs'; import zlib from 'node:zlib';
import { ntscPalette } from '../../emu/vcs.js';
export function writeSheet(out, shots, Y0 = 34, H = 210, sc = 1) {
  const pal = ntscPalette();
  const cols = Math.min(4, shots.length), rows = Math.ceil(shots.length / cols), fw = 320 * sc, FH = H * sc, w = cols * fw + (cols - 1) * 4, h = rows * FH + (rows - 1) * 4;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  shots.forEach((fr, k) => { const ox = (k % cols) * (fw + 4), oy = ((k / cols) | 0) * (FH + 4);
    for (let y = 0; y < FH; y++) for (let x = 0; x < fw; x++) { const c = pal[fr[(Y0 + ((y / sc) | 0)) * 160 + ((x / (2 * sc)) | 0)]]; const o = (oy + y) * (w * 3 + 1) + 1 + (ox + x) * 3; raw[o] = c & 255; raw[o + 1] = (c >> 8) & 255; raw[o + 2] = (c >> 16) & 255; } });
  const crcT = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
