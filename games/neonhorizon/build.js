// NEON HORIZON — data generator + build.
// Generates every table the cartridge uses (sky gradients, the banded sun, mountains, the perspective
// grid, projection tables, scaled sprite frames, the music, the "GO!" PCM sample), writes them as
// assembler includes, assembles neonhorizon.asm and writes roms/neonhorizon.bin.
//   node games/neonhorizon/build.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble } from '../../tools/asm.js';
import { ntscPalette } from '../../emu/vcs.js';
import { music } from './music.js';
import { makeGoSample, synthGo } from './pcm.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');

// ---------------------------------------------------------------- geometry (keep in sync with the .asm)
export const G = {
  SKY: 66,          // sky/sun scanlines
  PAIRS: 49,        // grid rows (2 scanlines each), Y = 48 (top) .. 0
  PLANE: 44,        // displayed pair of the ground at the ship plane
  BOUND: 30,        // Y index of the P0 hand-over pair (far object above, ship below)
  BAND: 4,          // Y index where the near-plane band starts
  R: 5,             // z(far) / z(plane)
  LANE: 24,         // lane spacing (colour clocks) at the plane
};
const z = d => 1 + d * (G.R - 1) / 256;          // depth units 0..255 -> z
const scl = d => 1 / z(d);

const C = (h, l) => ((h & 15) << 4) | ((l & 7) << 1);  // NTSC colour byte

// ---------------------------------------------------------------- asm emit helpers
class Out {
  constructor() { this.s = []; }
  line(t) { this.s.push(t); }
  bytes(label, arr, perLine = 16) {
    if (label) this.s.push(label);
    for (let i = 0; i < arr.length; i += perLine)
      this.s.push('    .byte ' + arr.slice(i, i + perLine).map(v => '$' + (v & 255).toString(16).padStart(2, '0')).join(','));
  }
  // a table that must not cross a page
  table(label, arr) {
    this.s.push(`    IF (>(* + ${arr.length - 1})) != (>*)`, `    ALIGN 256`, `    ENDIF`);
    this.bytes(label, arr);
  }
  text() { return this.s.join('\n') + '\n'; }
}
const rev = a => a.slice().reverse();  // tables are indexed by Y counting down (top = highest index)

// ---------------------------------------------------------------- palettes per stage
// sky: list of [hue, lum] keyframes top -> horizon
const STAGES = [
  { name: 'DUSK',
    sky: [[6,0],[6,0],[6,1],[5,1],[5,1],[5,2],[5,2],[4,2],[4,3],[4,3],[3,3],[3,4],[2,4]],
    sun: [[1,7],[1,7],[1,7],[2,7],[2,6],[3,6],[3,6],[4,6],[4,5],[5,5]],
    mtn: [[5,1],[5,0],[6,0]], hue: 0x50, horizon: C(1, 7), horizon2: C(4, 6) },
  { name: 'NIGHT',
    sky: [[0,0],[7,0],[7,0],[7,0],[8,0],[8,1],[7,1],[6,1],[6,2],[5,2],[5,3],[4,3],[4,4]],
    sun: [[4,7],[4,7],[4,6],[4,6],[5,6],[5,5],[5,4],[6,4],[6,3],[6,2]],
    mtn: [[7,1],[7,0],[8,0]], stars: [C(0,7), C(9,6), C(0,6), C(0,7), C(1,6)], hue: 0xA0, horizon: C(9, 7), horizon2: C(5, 5) },
  { name: 'AURORA',
    sky: [[0,0],[8,0],[8,0],[7,0],[7,1],[7,1],[6,1],[6,1],[6,2],[5,2],[5,2],[5,3],[4,3]],
    sun: [[0,7],[0,7],[9,7],[9,7],[10,6],[10,6],[11,6],[11,5],[12,5],[12,4]],
    mtn: [[8,1],[8,0],[0,0]], stars: [C(0,7), C(12,6), C(0,6)], hue: 0x60, horizon: C(12, 7), horizon2: C(11, 5) },
  { name: 'ECLIPSE',
    sky: [[0,0],[3,0],[3,0],[3,1],[4,1],[4,2],[3,2],[3,3],[2,4],[2,5],[1,6],[1,6],[15,7]],
    sun: [[0,0],[0,0],[0,0],[3,1],[3,1],[4,2],[4,2],[3,3],[2,4],[1,6]],
    mtn: [[4,1],[3,0],[0,0]], hue: 0x30, horizon: C(15, 7), horizon2: C(3, 6) },
];
const ramp = (keys, n) => Array.from({ length: n }, (_, i) => { const k = keys[Math.min(keys.length - 1, Math.floor(i * keys.length / n))]; return C(k[0], k[1]); });

// ---------------------------------------------------------------- sun + mountains (bank 0)
// sun: PF2 (mirrored) circle, centre on the horizon, radius in lines SUNR, in clocks SUNR/2
const SUNR = 56;
function sunRows(phase) {
  const rows = [];
  for (let l = 0; l < G.SKY; l++) {      // l = 0 top .. SKY-1 bottom (just above horizon)
    const dy = G.SKY - l;                 // lines above horizon
    let pf2 = 0;
    if (dy <= SUNR) {
      const half = (SUNR / 2) * Math.sqrt(1 - (dy / SUNR) ** 2);   // clocks from centre
      for (let k = 0; k < 8; k++) { const cx = 48 + 4 * k + 2; if (cx >= 80 - half) pf2 |= 1 << k; }
      // stripes: lower 60% of the disc, gaps thicken toward the horizon and scroll downward
      const u = 1 - dy / SUNR;          // 0 at the top of the sun, 1 at the horizon
      if (u > 0.42) {
        const v = (u - 0.42) / 0.58;      // 0..1 inside the striped part
        const pos = Math.pow(v, 0.75) * 6 + phase / 16;
        const gap = 0.12 + 0.55 * v;
        if ((pos % 1) < gap) pf2 = 0;
      }
    }
    rows.push(pf2);
  }
  return rows;
}
// mountains: PF0 (bits 4-7) + PF1 (bits 7..1; bit0 = guard column next to the sun)
const MTN = [10, 13, 17, 14, 19, 24, 20, 15, 18, 12, 8];      // heights (lines) of PF columns 0..10
const STARS0 = { 1: 6, 4: 2, 7: 9, 10: 0, 13: 5, 17: 8, 20: 3, 24: 10, 28: 1, 33: 7, 37: 4, 31: 9, 15: 1, 22: 6 };   // row -> PF column
const STARS = {};
function mtnRows() {
  const pf0 = [], pf1 = [];
  for (let l = 0; l < G.SKY; l++) {
    const dy = G.SKY - l; let a = 0, b = 0;
    for (let c = 0; c < 11; c++) {
      // jag the ridge a little between columns
      if (dy <= MTN[c]) { if (c < 4) a |= 0x10 << c; else b |= 0x80 >> (c - 4); }
    }
    const star = STARS[l];
    if (star !== undefined && dy > 27) { if (star < 4) a |= 0x10 << star; else b |= 0x80 >> (star - 4); }
    pf0.push(a); pf1.push(b);
  }
  return { pf0, pf1 };
}

// ---------------------------------------------------------------- perspective grid floor (bank 1)
// line L (0 = first grid scanline under the horizon) shows ground at z = PLANE*2 / (L + 0.5)
const GL = G.PAIRS * 2;
function gridPhase(p) {      // 16 phases; returns per-scanline colour (hue-0/1 baked, EOR'd with the stage hue)
  const out = [];
  const tau = 0.07;          // line thickness in z units
  for (let L = 0; L < GL; L++) {
    const zf = (G.PLANE * 2) / L, zn = (G.PLANE * 2) / (L + 1);   // this scanline covers [zn, zf]
    let c = 0;
    const haze = Math.max(0, Math.round(5.4 - L * 0.55));
    if (L < 14) c = haze ? C(0, haze) : 0;
    else {
      // grid lines every 16 depth units, moving toward the viewer
      const dz = 16 * (G.R - 1) / 256;
      const off = (p / 16) * dz;
      let hit = false;
      for (let n = -2; n < 80 && !hit; n++) {
        const zl = 1 + n * dz - off + dz;    // line centre
        if (zl - tau <= zf && zl >= zn) hit = true;
      }
      if (hit) {
        const near = Math.min(1, Math.max(0, (L - 14) / 74));
        c = C(near < 0.2 ? 1 : 0, Math.min(7, 2 + Math.round(near * 5)));
      }
    }
    out.push(c);
  }
  return out;
}
// radial (lane divider) lines as mirrored playfield, one pattern per pair
function radial() {
  const pf0 = [], pf1 = [], pf2 = [], col = [];
  for (let P = 0; P < G.PAIRS; P++) {
    const L = 2 * P + 1.5;               // representative line (PF changes on line B of a pair)
    const s = L / (G.PLANE * 2);
    let bits = 0;                        // 20 bits, bit k = PF pixel k (x 4k..4k+3) of the left half
    for (let i = 0; i < 8; i++) {
      const X = (i + 0.5) * G.LANE;      // world x of the line at the plane (clocks)
      const x = 80 - X * s;
      if (x < 0 || G.LANE * s < 5) continue;
      const k = Math.floor(x / 4);
      if (k >= 0 && k < 20) bits |= 1 << k;
    }
    if (P < 2) bits = 0;
    let a = 0, b = 0, c = 0;
    for (let k = 0; k < 4; k++) if (bits & (1 << k)) a |= 0x10 << k;
    for (let k = 4; k < 12; k++) if (bits & (1 << k)) b |= 0x80 >> (k - 4);
    for (let k = 12; k < 20; k++) if (bits & (1 << k)) c |= 1 << (k - 12);
    pf0.push(a); pf1.push(b); pf2.push(c);
    const near = P / G.PAIRS;
    col.push(C(near < 0.3 ? 1 : 0, Math.min(6, 1 + Math.round(near * 5))));
  }
  return { pf0, pf1, pf2, col };
}

// ---------------------------------------------------------------- sprites
// ASCII art: rows top->bottom, chars map to colours per row via a palette string per row
function bitsOf(row) { let v = 0; for (let i = 0; i < 8; i++) if (row[i] && row[i] !== '.') v |= 0x80 >> i; return v; }

// The ship: 8 px wide (drawn double width = 16 clocks), 6 pairs tall. Three banking frames.
const SHIP = {
  centre: ['...XX...', '..XXXX..', '.XXXXXX.', 'XXX..XXX', 'XX....XX', '.XX..XX.'],
  left:   ['....XX..', '...XXXX.', '.XXXXXX.', 'XXXX.XX.', 'XX....X.', 'XX...XX.'],
  right:  ['..XX....', '.XXXX...', '.XXXXXX.', '.XX.XXXX', '.X....XX', '.XX...XX'],
  colours: [C(0, 7), C(9, 7), C(10, 6), C(10, 5), C(8, 4), C(2, 6)],
  colours2: [C(0, 7), C(9, 7), C(10, 6), C(10, 5), C(8, 4), C(1, 7)],
};

// scalable shapes, drawn on a hi-res grid then box-sampled to each frame size
const SHAPES = {
  // neon gate: rectangular portal 32 clocks x 16 pairs at the plane
  gate: { W: 32, H: 16, art: [
    'XXXXXXXXXXXXXXXX',
    'XXXXXXXXXXXXXXXX',
    'XX............XX',
    'XX............XX',
    'XX............XX',
    'XX............XX',
    'XX............XX',
    'XX............XX',
    'XX............XX',
    'XX............XX',
    'XX............XX',
    'XX............XX',
    'XX............XX',
    'XX............XX',
    'XXXXXXXXXXXXXXXX',
    'XXXXXXXXXXXXXXXX'] },
  // crystal pylon: obstacle on the ground
  pylon: { W: 16, H: 14, art: [
    '.......XX.......',
    '......XXXX......',
    '......XXXX......',
    '.....XXXXXX.....',
    '.....XXXXXX.....',
    '....XXXXXXXX....',
    '....XXXXXXXX....',
    '...XXXXXXXXXX...',
    '...XXXXXXXXXX...',
    '..XXXXXXXXXXXX..',
    '..XXXXXXXXXXXX..',
    '.XXXXXXXXXXXXXX.',
    '.XXXXXXXXXXXXXX.',
    'XXXXXXXXXXXXXXXX'] },
  // spiked mine: floating hazard
  mine: { W: 16, H: 8, art: [
    '.X....XX....X...',
    '..X.XXXXXX.X....',
    '...XXXXXXXX.....',
    'XXXXXX..XXXXXXX.',
    'XXXXXX..XXXXXXX.',
    '...XXXXXXXX.....',
    '..X.XXXXXX.X....',
    '.X....XX....X...'] },
  // energy orb pickup
  orb: { W: 12, H: 6, art: [
    '....XXXX....',
    '..XXXXXXXX..',
    'XXXX....XXXX',
    'XXXX....XXXX',
    '..XXXXXXXX..',
    '....XXXX....'] },
};
const TYPES = ['gate', 'pylon', 'mine', 'orb'];

// a frame for target size (wClocks, hPairs): choose NUSIZ (1x/2x/4x) and pixel count
function makeFrame(shape, wc, hp) {
  wc = Math.max(1, wc); hp = Math.max(1, hp);
  let mult = 1, nus = 0;
  if (wc > 16) { mult = 4; nus = 7; } else if (wc > 8) { mult = 2; nus = 5; }
  const px = Math.max(1, Math.min(8, Math.round(wc / mult)));
  const art = shape.art, AH = art.length, AW = art[0].length;
  const rows = [];
  for (let r = 0; r < hp; r++) {
    let v = 0;
    for (let c = 0; c < px; c++) {
      // box sample: any lit pixel inside the cell, weighted
      const y0 = Math.floor(r * AH / hp), y1 = Math.max(y0 + 1, Math.floor((r + 1) * AH / hp));
      const x0 = Math.floor(c * AW / px), x1 = Math.max(x0 + 1, Math.floor((c + 1) * AW / px));
      let on = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { n++; if (art[y][x] === 'X') on++; }
      if (on * 2 >= n || (hp <= 3 && on > 0)) v |= 0x80 >> c;
    }
    rows.push(v);
  }
  // centre the px-wide image inside the 8-bit byte: shift right so it starts at bit 7 (left aligned)
  return { rows, nus, width: px * mult, px };
}

// ---------------------------------------------------------------- 6x7 font for the 48-pixel displays
const FONT = {
  '0': ['.XXXX.', 'XX..XX', 'XX.XXX', 'XXXXXX', 'XXX.XX', 'XX..XX', '.XXXX.'],
  '1': ['..XX..', '.XXX..', '..XX..', '..XX..', '..XX..', '..XX..', '.XXXX.'],
  '2': ['.XXXX.', 'XX..XX', '....XX', '..XXX.', '.XX...', 'XX....', 'XXXXXX'],
  '3': ['XXXXX.', '....XX', '....XX', '.XXXX.', '....XX', '....XX', 'XXXXX.'],
  '4': ['...XX.', '..XXX.', '.X.XX.', 'XX.XX.', 'XXXXXX', '...XX.', '...XX.'],
  '5': ['XXXXXX', 'XX....', 'XXXXX.', '....XX', '....XX', 'XX..XX', '.XXXX.'],
  '6': ['.XXXX.', 'XX....', 'XXXXX.', 'XX..XX', 'XX..XX', 'XX..XX', '.XXXX.'],
  '7': ['XXXXXX', '....XX', '...XX.', '..XX..', '..XX..', '.XX...', '.XX...'],
  '8': ['.XXXX.', 'XX..XX', 'XX..XX', '.XXXX.', 'XX..XX', 'XX..XX', '.XXXX.'],
  '9': ['.XXXX.', 'XX..XX', 'XX..XX', '.XXXXX', '....XX', '....XX', '.XXXX.'],
  ' ': ['......', '......', '......', '......', '......', '......', '......'],
  'A': ['.XXXX.', 'XX..XX', 'XX..XX', 'XXXXXX', 'XX..XX', 'XX..XX', 'XX..XX'],
  'E': ['XXXXXX', 'XX....', 'XX....', 'XXXXX.', 'XX....', 'XX....', 'XXXXXX'],
  'G': ['.XXXX.', 'XX..XX', 'XX....', 'XX.XXX', 'XX..XX', 'XX..XX', '.XXXXX'],
  'H': ['XX..XX', 'XX..XX', 'XX..XX', 'XXXXXX', 'XX..XX', 'XX..XX', 'XX..XX'],
  'I': ['XXXXXX', '..XX..', '..XX..', '..XX..', '..XX..', '..XX..', 'XXXXXX'],
  'M': ['XX...X', 'XXX.XX', 'XXXXXX', 'XX.X.X', 'XX...X', 'XX...X', 'XX...X'],
  'N': ['XX..XX', 'XXX.XX', 'XXXXXX', 'XX.XXX', 'XX..XX', 'XX..XX', 'XX..XX'],
  'O': ['.XXXX.', 'XX..XX', 'XX..XX', 'XX..XX', 'XX..XX', 'XX..XX', '.XXXX.'],
  'R': ['XXXXX.', 'XX..XX', 'XX..XX', 'XXXXX.', 'XX.XX.', 'XX..XX', 'XX..XX'],
  'S': ['.XXXXX', 'XX....', 'XX....', '.XXXX.', '....XX', '....XX', 'XXXXX.'],
  'T': ['XXXXXX', '..XX..', '..XX..', '..XX..', '..XX..', '..XX..', '..XX..'],
  'V': ['XX..XX', 'XX..XX', 'XX..XX', 'XX..XX', 'XX..XX', '.XXXX.', '..XX..'],
  'Z': ['XXXXXX', '....XX', '...XX.', '..XX..', '.XX...', 'XX....', 'XXXXXX'],
  'X': ['XX..XX', 'XX..XX', '.XXXX.', '..XX..', '.XXXX.', 'XX..XX', 'XX..XX'],
  'P': ['XXXXX.', 'XX..XX', 'XX..XX', 'XXXXX.', 'XX....', 'XX....', 'XX....'],
  'L': ['XX....', 'XX....', 'XX....', 'XX....', 'XX....', 'XX....', 'XXXXXX'],
  'C': ['.XXXX.', 'XX..XX', 'XX....', 'XX....', 'XX....', 'XX..XX', '.XXXX.'],
  'D': ['XXXX..', 'XX.XX.', 'XX..XX', 'XX..XX', 'XX..XX', 'XX.XX.', 'XXXX..'],
  'F': ['XXXXXX', 'XX....', 'XX....', 'XXXXX.', 'XX....', 'XX....', 'XX....'],
  'U': ['XX..XX', 'XX..XX', 'XX..XX', 'XX..XX', 'XX..XX', 'XX..XX', '.XXXX.'],
  'Y': ['XX..XX', 'XX..XX', '.XXXX.', '..XX..', '..XX..', '..XX..', '..XX..'],
  '!': ['..XX..', '..XX..', '..XX..', '..XX..', '..XX..', '......', '..XX..'],
  'x': ['......', '......', 'XX..XX', '.XXXX.', '..XX..', '.XXXX.', 'XX..XX'],
};
// render a string into a 48-pixel bitmap, 6 columns of bytes, rows top->bottom
function text48(str, cell = 8, left = false) {
  const px = new Array(7).fill(0).map(() => new Array(48).fill(0));
  const total = str.length * cell - (cell - 6);
  let x0 = left ? 1 : Math.floor((48 - total) / 2);
  for (const ch of str) {
    const g = FONT[ch] || FONT[' '];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 6; c++) if (g[r][c] === 'X' && x0 + c >= 0 && x0 + c < 48) px[r][x0 + c] = 1;
    x0 += cell;
  }
  return px;
}
function cols48(px) {   // -> 6 arrays of bytes (rows top->bottom)
  const cols = [[], [], [], [], [], []];
  for (const row of px) for (let k = 0; k < 6; k++) { let v = 0; for (let b = 0; b < 8; b++) if (row[k * 8 + b]) v |= 0x80 >> b; cols[k].push(v); }
  return cols;
}
// big logo "NEON" with 12-px wide letters
function bigNeon() {
  const px = new Array(7).fill(0).map(() => new Array(48).fill(0));
  'NEON'.split('').forEach((ch, i) => {
    const g = FONT[ch];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 6; c++) if (g[r][c] === 'X') { px[r][i * 12 + c * 2] = 1; px[r][i * 12 + c * 2 + 1] = 1; }
  });
  // slim the doubled pixels a touch: clear the 12th column of each letter
  for (let r = 0; r < 7; r++) for (let i = 0; i < 4; i++) px[r][i * 12 + 11] = 0;
  return px;
}

// ================================================================ generate
export function build() {
  for (const [l, c] of Object.entries(STARS0)) {
    const L = +l; let ok = true;
    for (const st of STAGES) if (!st.stars) { const k = ramp(st.sky, G.SKY); if (k[L - 1] !== k[L] || k[L] !== k[L + 1]) ok = false; }
    if (ok) STARS[L] = c;
  }
  // ---------------- bank 0: sky/sun/mountains + HUD font + logo
  const b3pre = [];
  const b0 = new Out();
  b0.line('; generated by build.js — bank 0 tables');
  STAGES.forEach((st, i) => b0.table(`SkyTab${i}`, rev(ramp(st.sky, G.SKY))));
  // aurora: 4 animation frames of curtains (green/teal bands that drift) over a night gradient
  {
    const base = ramp(STAGES[2].sky, G.SKY);
    for (let k = 0; k < 4; k++) {
      const arr = [];
      for (let l = 0; l < G.SKY; l++) {
        const ph = k * Math.PI / 2;
        const w = Math.sin(l * 0.42 + ph) * 0.55 + Math.sin(l * 0.17 - ph * 0.5 + 1.3) * 0.45;
        const fade = l < 44 ? 1 : 0;
        let c = base[l];
        if (fade && w > 0.6) c = C(12, l < 20 ? 3 : 4);
        else if (fade && w > 0.38) c = C(11, 2);
        else if (fade && w > 0.22) c = C(10, 1);
        arr.push(c);
      }
      b0.table(`Aur${k}`, rev(arr));
    }
  }
  STAGES.forEach((st, i) => {
    const sc = [];
    for (let l = 0; l < G.SKY; l++) {
      const dy = G.SKY - l; const u = Math.max(0, Math.min(0.999, 1 - dy / SUNR));
      const k = st.sun[Math.floor(u * st.sun.length)]; sc.push(C(k[0], k[1]));
    }
    b0.table(`SunCol${i}`, rev(sc));
    const skyc = ramp(st.sky, G.SKY);
    // the left half of line l is drawn with the colour written on line l-1 (see the sky kernel)
    const isStar = l => STARS[l] !== undefined || STARS[l + 1] !== undefined;
    b0.table(`MtnCol${i}`, rev(ramp([[0, 0], ...st.mtn], G.SKY).map((c, l) => {
      const dy = G.SKY - l; if (dy <= 25) return c;
      if (st.stars) return isStar(l) ? st.stars[l % st.stars.length] : c;
      return STARS[l + 1] !== undefined ? skyc[l + 1] : skyc[l]; })));
  });
  for (let p = 0; p < 16; p++) b0.table(`SunPh${p}`, rev(sunRows(p)));
  b3pre.push('SunPhLo', '    .byte ' + Array.from({ length: 16 }, (_, p) => `<SunPh${p}`).join(','));
  b3pre.push('SunPhHi', '    .byte ' + Array.from({ length: 16 }, (_, p) => `>SunPh${p}`).join(','));
  const m = mtnRows();
  b0.table('MtnPF0', rev(m.pf0));
  b0.table('MtnPF1', rev(m.pf1));
  // digits, 14 lines each (each font row doubled), stored bottom-up
  const dig = [];
  for (let d = 0; d < 10; d++) {
    const g = FONT[String(d)]; const rows = [];
    for (let r = 0; r < 7; r++) { const v = bitsOf(g[r].replace(/X/g, 'X') + '..'); rows.push(v >> 1, v >> 1); }
    dig.push(rev(rows));
  }
  b0.line('    ALIGN 256');
  b0.bytes('Digits', dig.flat());
  b0.bytes('Blank14', new Array(14).fill(0));
  // logo: "NEON" (12-px letters) and "HORIZON" (7-px cells), each row doubled; a few texts
  const logoN = cols48(bigNeon()), logoH = cols48(text48('HORIZON', 7));
  const L1 = [], LOGO_ROWS = 7;
  for (let k = 0; k < 6; k++) {
    const col = [];
    for (let r = 0; r < LOGO_ROWS; r++) col.push(logoN[k][r], logoN[k][r]);
    col.push(0, 0, 0);
    for (let r = 0; r < LOGO_ROWS; r++) col.push(logoH[k][r], logoH[k][r]);
    L1.push(rev(col));
  }
  b0.line(`LOGO_LINES = ${L1[0].length}`);
  b0.line('    ALIGN 256');
  L1.forEach((c, k) => b0.bytes(`Logo${k}`, c));
  const texts = { TxtGameOver: 'GAMEOVER', TxtStage: 'STAGE', TxtPerfect: 'PERFECT' };
  for (const [lab, s] of Object.entries(texts)) {
    const cols = cols48(text48(s, s.length > 6 ? 6 : 8, lab === 'TxtStage'));
    cols.forEach((c, k) => { const col = []; for (const v of c) col.push(v, v); b0.table(`${lab}${k}`, rev(col)); });
  }

  // ---------------- bank 1: grid floor, radial lines, sprites
  const b1 = new Out();
  b1.line('; generated by build.js — bank 1 tables');
  const bgA = [], bgB = [];
  for (let p = 0; p < 16; p++) {
    const g = gridPhase(p);
    const A = [], B = [];
    for (let P = 0; P < G.PAIRS; P++) { A.push(g[2 * P]); B.push(g[2 * P + 1]); }
    b1.table(`GridA${p}`, rev(A)); b1.table(`GridB${p}`, rev(B));
  }
  b3pre.push('GridALo', '    .byte ' + Array.from({ length: 16 }, (_, p) => `<GridA${p}`).join(','));
  b3pre.push('GridAHi', '    .byte ' + Array.from({ length: 16 }, (_, p) => `>GridA${p}`).join(','));
  b3pre.push('GridBLo', '    .byte ' + Array.from({ length: 16 }, (_, p) => `<GridB${p}`).join(','));
  b3pre.push('GridBHi', '    .byte ' + Array.from({ length: 16 }, (_, p) => `>GridB${p}`).join(','));
  const rad = radial();
  b1.table('RadPF0', rev(rad.pf0)); b1.table('RadPF1', rev(rad.pf1));
  b1.table('RadPF2', rev(rad.pf2)); b1.table('RadCol', rev(rad.col));

  // object colour tables indexed by computing-Y (value shown one pair lower): displayed P = 49 - Y
  const objCol = {
    gate: P => { const t = P / 44; return C(t < 0.35 ? 8 : t < 0.6 ? 9 : 10, Math.min(7, 3 + Math.round(t * 4.4))); },
    pylon: P => C(P % 4 < 2 ? 3 : 2, Math.min(7, 3 + Math.round(P / 11))),
    mine: P => C(P & 1 ? 1 : 15, Math.min(7, 4 + Math.round(P / 14))),
    orb: P => C(P % 3 === 0 ? 12 : 11, Math.min(7, 4 + Math.round(P / 14))),
  };
  TYPES.forEach(t => {
    const arr = []; for (let Y = 0; Y < G.PAIRS; Y++) arr.push(objCol[t](Math.max(0, Math.min(48, 49 - Y))));
    b1.table(`OCol_${t}`, arr);
  });

  // sprite frames: packed into pages at offsets >= 64 (keeps (ptr),y free of page crossings)
  const frames = [];   // {label, rows (bottom-up), ...}
  const shipLabels = [];
  ['centre', 'left', 'right'].forEach(k => { frames.push({ label: `Ship_${k}`, rows: rev(SHIP[k].map(bitsOf)) }); shipLabels.push(`Ship_${k}`); });
  frames.push({ label: 'ShipCol', rows: rev(SHIP.colours) });
  frames.push({ label: 'ShipCol2', rows: rev(SHIP.colours2) });
  // object frames per type, by height in pairs 1..H
  const frameInfo = {};
  for (const t of TYPES) {
    const sh = SHAPES[t]; frameInfo[t] = [];
    for (let h = 1; h <= sh.H; h++) {
      const wc = Math.round(sh.W * h / sh.H);
      const f = makeFrame(sh, wc, h);
      const label = `F_${t}_${h}`;
      frames.push({ label, rows: rev(f.rows) });
      frameInfo[t].push({ label, h, nus: f.nus, width: f.width });
    }
  }
  // pack
  b1.line('    ALIGN 256');
  let off = 0;
  b1.line('FramePack');
  for (const f of frames) {
    const n = f.rows.length;
    if (off < 64) { b1.line(`    DS ${64 - off}, 0`); off = 64; }
    if (off + n > 256) { b1.line(`    DS ${256 - off}, 0`); off = 0; b1.line(`    DS 64, 0`); off = 64; }
    b1.bytes(f.label, f.rows); off += n;
  }

  // ---------------- bank 3: projection tables (logic)
  const b3 = new Out();
  b3.line('; generated by build.js — bank 3 tables');
  b3pre.forEach(l => b3.line(l));
  // depth index dd = d >> 1 (0..127)
  const N = 128;
  const ss = Array.from({ length: N }, (_, i) => scl(i * 2 + 1));
  // lane spacing and ground rows at depth: x = 80 + (lane-2)*W, bottom row = G44 - alt*A4
  b3.bytes('LaneW', ss.map(s => Math.round(G.LANE * s)));
  b3.bytes('LaneW2', ss.map(s => Math.round(2 * G.LANE * s)));
  b3.bytes('RowG', ss.map(s => Math.round(G.PLANE * s)));
  b3.bytes('RowA', ss.map(s => Math.round(4 * s)));
  // global frame list; FrameOf_<type>[dd] = global frame index
  const all = []; const base = {};
  TYPES.forEach(t => { base[t] = all.length; all.push(...frameInfo[t]); });
  TYPES.forEach(t => {
    const sh = SHAPES[t];
    b3.bytes(`FrameOf_${t}`, ss.map(s => base[t] + Math.max(1, Math.min(sh.H, Math.round(sh.H * s))) - 1));
  });
  b3.line('FrameOfLo'); b3.line('    .byte ' + TYPES.map(t => `<FrameOf_${t}`).join(','));
  b3.line('FrameOfHi'); b3.line('    .byte ' + TYPES.map(t => `>FrameOf_${t}`).join(','));
  b3.line('FrGfxLo'); b3.line('    .byte ' + all.map(f => `<${f.label}`).join(','));
  b3.line('FrGfxHi'); b3.line('    .byte ' + all.map(f => `>${f.label}`).join(','));
  b3.bytes('FrNus', all.map(f => f.nus));
  b3.bytes('FrHalf', all.map(f => Math.floor(f.width / 2)));
  b3.bytes('FrH', all.map(f => f.h - 1));
  b3.line('OColLo'); b3.line('    .byte ' + TYPES.map(t => `<OCol_${t}`).join(','));
  b3.line('OColHi'); b3.line('    .byte ' + TYPES.map(t => `>OCol_${t}`).join(','));
  b3.line('ShipLo'); b3.line('    .byte ' + shipLabels.map(l => `<${l}`).join(','));
  b3.line('ShipHi'); b3.line('    .byte ' + shipLabels.map(l => `>${l}`).join(','));
  b3.line('AurLo'); b3.line('    .byte ' + [0, 1, 2, 3].map(k => `<Aur${k}`).join(','));
  b3.line('AurHi'); b3.line('    .byte ' + [0, 1, 2, 3].map(k => `>Aur${k}`).join(','));
  b3.line('SkyLo'); b3.line('    .byte ' + STAGES.map((_, i) => `<SkyTab${i}`).join(','));
  b3.line('SkyHi'); b3.line('    .byte ' + STAGES.map((_, i) => `>SkyTab${i}`).join(','));
  b3.line('SunColLo'); b3.line('    .byte ' + STAGES.map((_, i) => `<SunCol${i}`).join(','));
  b3.line('SunColHi'); b3.line('    .byte ' + STAGES.map((_, i) => `>SunCol${i}`).join(','));
  b3.line('MtnColLo'); b3.line('    .byte ' + STAGES.map((_, i) => `<MtnCol${i}`).join(','));
  b3.line('MtnColHi'); b3.line('    .byte ' + STAGES.map((_, i) => `>MtnCol${i}`).join(','));
  b3.bytes('StageHue', STAGES.map(s => s.hue));
  b3.bytes('StageHorizon', STAGES.map(s => s.horizon));
  b3.bytes('StageHorizon2', STAGES.map(s => s.horizon2));
  b3.line('DigLo'); b3.line('    .byte ' + Array.from({ length: 10 }, (_, d) => `<(Digits+${d * 14})`).join(','));

  // attract-mode weave for the ship
  b3.bytes('Sway', Array.from({ length: 128 }, (_, i) => Math.round(72 + 30 * Math.sin(i / 128 * 2 * Math.PI) + 8 * Math.sin(i / 128 * 6 * Math.PI))));
  // ---------------- music (bank 3) and PCM (bank 2)
  const mus = music();
  const b2 = new Out();
  b2.line('; generated by build.js — bank 2: music + "GO!" sample');
  b2.line(mus.asm);
  const goFrames = Math.ceil(((synthGo().length + 48) * 2) / 262);
  const go = makeGoSample(goFrames * 262);
  b2.line(`GO_FRAMES = ${goFrames}`);
  b2.bytes('GoSample', go);
  // "GO!" glyphs for the left playfield half (repeated on the right: "GO! GO!")
  const GO = ['.....XXXX..XXX..XX..', '....XX....XX.XX.XX..', '....X.....X...X.XX..', '....X.XXX.X...X.XX..', '....X...X.X...X.XX..', '....XX..X.XX.XX.....', '.....XXX...XXX..XX..'];
  const gp0 = [], gp1 = [], gp2 = [];
  for (const row of GO) {
    let a = 0, b = 0, c = 0;
    for (let k = 0; k < 20; k++) if (row[k] === 'X') { if (k < 4) a |= 0x10 << k; else if (k < 12) b |= 0x80 >> (k - 4); else c |= 1 << (k - 12); }
    gp0.push(a); gp1.push(b); gp2.push(c);
  }
  b2.bytes('GoPF0', gp0); b2.bytes('GoPF1', gp1); b2.bytes('GoPF2', gp2);
  b2.bytes('GoCol', [C(1, 7), C(1, 7), C(2, 7), C(3, 6), C(4, 6), C(5, 6), C(5, 5)]);

  fs.writeFileSync(path.join(DIR, 'gen_bank0.inc'), b0.text());
  fs.writeFileSync(path.join(DIR, 'gen_bank1.inc'), b1.text());
  fs.writeFileSync(path.join(DIR, 'gen_bank2.inc'), b2.text());
  fs.writeFileSync(path.join(DIR, 'gen_bank3.inc'), b3.text());
  const cst = Object.entries(G).filter(([k]) => k !== 'R').map(([k, v]) => `${k} = ${v}`).join('\n');
  fs.writeFileSync(path.join(DIR, 'gen_const.inc'), '; generated by build.js\n' + cst + '\n' + mus.consts + '\n');

  const src = fs.readFileSync(path.join(DIR, 'neonhorizon.asm'), 'utf8');
  const res = assemble(src, { baseDir: DIR, readFile: p => fs.readFileSync(path.resolve(DIR, p), 'utf8') });
  for (const e of res.echo || []) console.log('asm:', e);
  if (res.bin.length !== 16384) throw new Error(`ROM is ${res.bin.length} bytes, expected 16384`);
  fs.mkdirSync(path.join(ROOT, 'roms'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'roms', 'neonhorizon.bin'), res.bin);
  const sym = [...res.symbols].map(([k, v]) => `${k} ${v.toString(16)}`).join('\n');
  fs.writeFileSync(path.join(DIR, 'neonhorizon.sym'), sym);
  console.log('wrote roms/neonhorizon.bin');
  return { frameInfo, STAGES };
}

// ---------------------------------------------------------------- meta.json for the web UI (real sprite data)
function writeMeta() {
  const pal = ntscPalette();
  const hex = c => { const v = pal[c >> 1]; return '#' + [v & 255, (v >> 8) & 255, (v >> 16) & 255].map(x => x.toString(16).padStart(2, '0')).join(''); };
  const LET = 'abcdefghijklmnop';
  const cast = (name, role, rows, colours) => {
    const palette = {}; const pixels = rows.map((v, r) => {
      const ch = LET[r % LET.length]; palette[ch] = hex(colours(r));
      let t = ''; for (let b = 0; b < 8; b++) t += (v & (0x80 >> b)) ? ch : '.'; return t; });
    // merge identical colours onto one letter
    const byHex = {}; const remap = {};
    for (const [ch, h] of Object.entries(palette)) { if (!byHex[h]) byHex[h] = ch; remap[ch] = byHex[h]; }
    const pal2 = {}; for (const [h, ch] of Object.entries(byHex)) pal2[ch] = h;
    return { name, role, pixels: pixels.map(row => row.replace(/[a-p]/g, c => remap[c])), palette: pal2 };
  };
  const gate = makeFrame(SHAPES.gate, 32, 16), pylon = makeFrame(SHAPES.pylon, 16, 14), orb = makeFrame(SHAPES.orb, 12, 6);
  const meta = {
    id: 'neonhorizon', title: 'NEON HORIZON', tagline: 'Fly the beat into a sunset that never ends',
    genre: 'Pseudo-3D Rhythm Flight', rom: 'roms/neonhorizon.bin',
    story: 'Somewhere past the last city light, a grid runs flat to a striped sun that never quite sets. ' +
      'You fly the VECTOR runner down it in time with the music: thread the neon gates on the beat and the ' +
      'soundtrack swells, the floor starts to pulse and the sky turns from dusk to night to aurora.',
    controls: [['Joystick', 'Steer left/right, climb and dive (watch your beacon on the grid)'],
      ['Fire', 'Start from the title screen, or after GAME OVER'],
      ['Reset', 'Start / restart a run'], ['Select', 'Choose the starting stage on the title screen']],
    theme: { bg: '#12061f', bg2: '#2b0d45', accent: '#ff4fd8', accent2: '#3fe6ff', text: '#f6e9ff' },
    characters: [
      cast('VECTOR', 'Your ship — banks as you steer', SHIP.centre.map(bitsOf), r => SHIP.colours[r]),
      cast('Neon Gate', 'Fly through it on the beat: combo +1', gate.rows, r => C(r < 6 ? 9 : 10, r < 3 ? 7 : 6)),
      cast('Crystal Pylon', 'Obstacle: dodge it or fly over it', pylon.rows, r => C(r % 4 < 2 ? 3 : 2, Math.min(7, 4 + (r >> 2)))),
      cast('Energy Orb', 'Pickup: restores a shield', orb.rows, r => C(r % 3 === 0 ? 12 : 11, 6)),
    ],
  };
  fs.writeFileSync(path.join(DIR, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { build(); writeMeta(); }
