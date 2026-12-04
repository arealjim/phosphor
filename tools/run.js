// Headless runner: play a ROM for N frames with scripted input; dump frames as PNG,
// audio as WAV, and per-frame scanline counts (every frame should be 262 lines).
//
// node tools/run.js rom.bin [--frames 300] [--png out.png@120,out2.png@240] [--wav out.wav]
//        [--input "60:fire,90-140:right,200:reset"] [--ram 80-9f@120] [--strip out.png@100,8]
//        [--scale 2]
// Input events: F:button (one frame) or A-B:button (held); buttons: up down left right fire reset select
import fs from 'node:fs';
import zlib from 'node:zlib';
import { VCS, ntscPalette } from '../emu/vcs.js';

const args = process.argv.slice(2);
const romPath = args[0];
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const frames = +opt('frames', 300);
const pal = ntscPalette();
const Y0 = +opt('y0', 34), H = +opt('h', 210);

const vcs = new VCS();
vcs.load(fs.readFileSync(romPath));

const events = [];
for (const e of (opt('input', '') || '').split(',').filter(Boolean)) {
  const [range, btn] = e.split(':');
  const [a, b] = range.split('-').map(Number);
  events.push({ a, b: b ?? a, btn });
}
const pngs = (opt('png', '') || '').split(',').filter(Boolean).map(s => { const [f, n] = s.split('@'); return { f, n: +n }; });
const strip = opt('strip', null); // out.png@start,count  — a contact sheet of consecutive frames
const ramDump = opt('ram', null);
const wavPath = opt('wav', null);
const scale = +opt('scale', 2);

const lineCounts = [];
const audio = [];
let stripFrames = [];
let stripSpec = null;
if (strip) { const [f, rest] = strip.split('@'); const [s, c] = rest.split(',').map(Number); stripSpec = { f, s, c: c || 8 }; }

function setInputs(frame) {
  const held = new Set(events.filter(e => frame >= e.a && frame <= e.b).flatMap(e => e.btn.split('+')));
  for (const d of ['up', 'down', 'left', 'right']) vcs.setJoy(0, d, held.has(d));
  vcs.setFire(0, held.has('fire'));
  vcs.setSwitch('reset', held.has('reset'));
  vcs.setSwitch('select', held.has('select'));
}

let captured = null;
vcs.tia.onFrame = (tia) => { captured = tia.frame.slice(); lineCounts.push(tia.lastFrameLines); };

for (let f = 0; f < frames; f++) {
  setInputs(f);
  vcs.runFrame();
  for (let i = 0; i < vcs.tia.nsamples; i++) audio.push(vcs.tia.samples[i]);
  if (vcs.cpu.jammed) { console.log(`CPU JAM at frame ${f}: op $${vcs.cpu.jamOp.toString(16)} pc $${vcs.cpu.jamPc.toString(16)}`); break; }
  for (const p of pngs) if (p.n === f && captured) writePng(p.f, [captured]);
  if (stripSpec && f >= stripSpec.s && f < stripSpec.s + stripSpec.c && captured) stripFrames.push(captured);
  if (ramDump) {
    const [range, at] = ramDump.split('@');
    if (+at === f) {
      const [lo, hi] = range.split('-').map(x => parseInt(x, 16));
      const bytes = [];
      for (let a = lo; a <= hi; a++) bytes.push(vcs.riot.ram[a & 0x7f].toString(16).padStart(2, '0'));
      console.log(`RAM ${range} @${f}: ${bytes.join(' ')}`);
    }
  }
}
if (stripSpec) writePng(stripSpec.f, stripFrames);
if (wavPath) writeWav(wavPath, audio);

// summarise scanline counts
const hist = {};
for (const n of lineCounts.slice(2)) hist[n] = (hist[n] || 0) + 1;
console.log(`frames: ${lineCounts.length}  scanlines/frame: ${JSON.stringify(hist)}  cpu pc=$${vcs.cpu.pc.toString(16)} bank=${vcs.cart.bank}`);
const bad = lineCounts.map((n, i) => [i, n]).filter(([i, n]) => i > 2 && n !== 262);
if (bad.length) console.log(`NON-262 frames (first 10): ${bad.slice(0, 10).map(([i, n]) => `${i}:${n}`).join(' ')}`);

function writePng(file, list) {
  const cols = Math.min(list.length, 4), rows = Math.ceil(list.length / cols);
  const fw = 160 * scale * 2, fh = H * scale; // pixels are ~2:1 wide
  const w = cols * fw + (cols - 1) * 4, h = rows * fh + (rows - 1) * 4;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  list.forEach((fr, k) => {
    const ox = (k % cols) * (fw + 4), oy = ((k / cols) | 0) * (fh + 4);
    for (let y = 0; y < fh; y++) {
      const sy = Y0 + ((y / scale) | 0);
      for (let x = 0; x < fw; x++) {
        const c = pal[fr[sy * 160 + ((x / (scale * 2)) | 0)]];
        const o = (oy + y) * (w * 3 + 1) + 1 + (ox + x) * 3;
        raw[o] = c & 255; raw[o + 1] = (c >> 8) & 255; raw[o + 2] = (c >> 16) & 255;
      }
    }
  });
  fs.writeFileSync(file, encodePng(w, h, raw));
  console.log(`wrote ${file}`);
}

function encodePng(w, h, raw) {
  const crcT = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function writeWav(file, s) {
  const rate = 31440, n = s.length, buf = Buffer.alloc(44 + n * 2);
  let mean = 0; for (const v of s) mean += v; mean /= n || 1;
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round((s[i] - mean) * 30000))), 44 + i * 2);
  fs.writeFileSync(file, buf);
  console.log(`wrote ${file} (${(n / rate).toFixed(1)} s)`);
}
