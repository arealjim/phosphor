// MORNINGSTAR — data generator + build.
// Generates the include files (sprites, tables, music) from editable sources below,
// assembles morningstar.asm and writes roms/morningstar.bin.
//   node games/morningstar/build.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble } from '../../tools/asm.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

const PFROWS = 66;           // playfield rows (2 scanlines each); row 0 = bottom
const EH = 8;                // enemy sprite height (rows)
const SH = 8;                // ship sprite height (rows)
const OH = 7;                // orb height (rows)
const PAD = 85;              // zero padding each side of pointer-trick tables

// ---------------------------------------------------------------- helpers
const out = [];
const hex = v => '$' + (v & 0xff).toString(16).padStart(2, '0').toUpperCase();
const bytes = (arr, per = 16) => {
  const l = [];
  for (let i = 0; i < arr.length; i += per) l.push('    .byte ' + arr.slice(i, i + per).map(hex).join(','));
  return l.join('\n');
};
const bits = rows => rows.map(r => parseInt(r.replace(/[^.]/g, '1').replace(/\./g, '0'), 2));
// sprite rows are written top→bottom; the kernel reads bottom-up (index 0 = bottom row)
const up = a => a.slice().reverse();

// ---------------------------------------------------------------- palette helpers
const C = (hue, lum) => ((hue & 15) << 4) | ((lum & 7) << 1);

// ---------------------------------------------------------------- ship (P0)
const SHIP = [
  [ // gyro, upright
    '...XX...',
    '.X.XX.X.',
    '..XXXX..',
    'XXX..XXX',
    'XXX..XXX',
    '..XXXX..',
    '.X.XX.X.',
    '...XX...',
  ],
  [ // gyro, turned 45 degrees
    'X......X',
    '.XX..XX.',
    '.XXXXXX.',
    '..X..X..',
    '..X..X..',
    '.XXXXXX.',
    '.XX..XX.',
    'X......X',
  ],
];
const SHIPCOL = [C(0, 7), C(10, 7), C(10, 6), C(10, 5), C(9, 5), C(9, 4), C(9, 3), C(8, 3)];
const CHAINCOL = C(1, 4);    // the chain links (M0 shares COLUP0)

// ---------------------------------------------------------------- orb (ball)
const ORB = [
  { w: [2, 4, 8, 8, 8, 4, 2], o: [3, 2, 0, 0, 0, 2, 3] },   // round
  { w: [2, 2, 4, 8, 4, 2, 2], o: [3, 3, 2, 0, 2, 3, 3] },   // spiked star
];
const ORBCOL = [ // by heat, top→bottom
  [C(0, 7), C(0, 6), C(0, 5), C(0, 4), C(0, 4), C(0, 3), C(0, 2)],        // cold steel
  [C(1, 7), C(1, 6), C(2, 6), C(2, 5), C(2, 4), C(2, 3), C(2, 2)],        // warm gold
  [C(2, 7), C(3, 7), C(3, 6), C(3, 5), C(3, 4), C(4, 3), C(4, 2)],        // hot orange
  [C(0, 7), C(0, 7), C(1, 7), C(0, 7), C(1, 7), C(2, 6), C(3, 6)],        // white hot
];
const sizeBits = { 1: 0x00, 2: 0x10, 4: 0x20, 8: 0x30 };

// ---------------------------------------------------------------- enemies (P1)
// each frame: 8 rows top→bottom + 8 colours. Order defines frame numbers (F_ constants).
const E = {};
E.DRIFT_A = [[
  '..XXXX..',
  '.XXXXXX.',
  'XX.XX.XX',
  'XXXXXXXX',
  '.XXXXXX.',
  '.X.X.X.X',
  'X.X.X.X.',
  '.X.X.X..'], [C(5, 7), C(5, 6), C(5, 5), C(5, 5), C(5, 4), C(6, 4), C(6, 3), C(7, 3)]];
E.DRIFT_B = [[
  '..XXXX..',
  '.XXXXXX.',
  'XX.XX.XX',
  'XXXXXXXX',
  '.XXXXXX.',
  'X.X.X.X.',
  '.X.X.X.X',
  '..X.X.X.'], E.DRIFT_A[1]];
E.CHASE_A = [[
  'X......X',
  'XX....XX',
  'XXX..XXX',
  '.XXXXXX.',
  '.X.XX.X.',
  '..XXXX..',
  '...XX...',
  '........'], [C(4, 5), C(4, 5), C(4, 4), C(3, 5), C(2, 7), C(3, 4), C(4, 3), C(4, 3)]];
E.CHASE_B = [[
  '........',
  '........',
  '..X..X..',
  'XXXXXXXX',
  'XX.XX.XX',
  'X.XXXX.X',
  '...XX...',
  '........'], [C(4, 5), C(4, 5), C(4, 5), C(3, 5), C(2, 7), C(3, 4), C(4, 3), C(4, 3)]];
E.SPLIT_A = [[
  '..XXXX..',
  '.XXXXXX.',
  'XXX.XXXX',
  'XX.XXXXX',
  'XXXXX.XX',
  'XXXX.XXX',
  '.XXXXXX.',
  '..XXXX..'], [C(13, 7), C(13, 6), C(12, 6), C(12, 5), C(12, 4), C(12, 4), C(11, 3), C(11, 2)]];
E.SPLIT_B = [[
  '...XXX..',
  '.XXXXXX.',
  'XX.XXXXX',
  'XXX.XXXX',
  'XXXX.XXX',
  'XXXXX.XX',
  '.XXXXXX.',
  '..XXX...'], E.SPLIT_A[1]];
E.BIT_A = [[
  '........',
  '........',
  '..XXX...',
  '.XXXXX..',
  '.XX.XX..',
  '.XXXXX..',
  '..XXX...',
  '........'], [0, 0, C(14, 7), C(14, 6), C(13, 5), C(13, 4), C(13, 3), 0]];
E.BIT_B = [[
  '........',
  '........',
  '...XXX..',
  '..XXXXX.',
  '..XX.XX.',
  '..XXXXX.',
  '...XXX..',
  '........'], E.BIT_A[1]];
E.ARMOR_A = [[
  '..XXXX..',
  '.XXXXXX.',
  'XX.XX.XX',
  'XXXXXXXX',
  'X.XXXX.X',
  'XXXXXXXX',
  '.X.XX.X.',
  'X......X'], [C(0, 7), C(0, 6), C(1, 6), C(0, 5), C(1, 5), C(0, 4), C(1, 4), C(0, 3)]];
E.ARMOR_B = [[
  '..XXXX..',
  '.XXXXXX.',
  'XX.XX.XX',
  'XXXXXXXX',
  'X.XXXX.X',
  'XXXXXXXX',
  '.X.XX.X.',
  '.X....X.'], E.ARMOR_A[1]];
E.ARMOR_F = [E.ARMOR_A[0], [C(0, 7), C(0, 7), C(0, 7), C(0, 7), C(0, 7), C(0, 7), C(0, 7), C(0, 7)]];
E.SHOOT_A = [[
  '...XX...',
  '..XXXX..',
  '.XXXXXX.',
  'XXXXXXXX',
  'X.X.X.X.',
  'XXXXXXXX',
  '.XXXXXX.',
  '..X..X..'], [C(1, 7), C(2, 7), C(2, 6), C(2, 5), C(1, 7), C(2, 4), C(2, 3), C(3, 3)]];
E.SHOOT_B = [[
  '...XX...',
  '..XXXX..',
  '.XXXXXX.',
  'XXXXXXXX',
  '.X.X.X.X',
  'XXXXXXXX',
  '.XXXXXX.',
  '..X..X..'], [C(1, 7), C(2, 7), C(2, 6), C(2, 5), C(4, 6), C(2, 4), C(2, 3), C(3, 3)]];
E.BOOM_1 = [[
  '........',
  '...X....',
  '..XXX.X.',
  '.XXXXX..',
  '..XXXXX.',
  '.X.XXX..',
  '....X...',
  '........'], [C(0, 7), C(1, 7), C(1, 7), C(0, 7), C(1, 7), C(1, 6), C(2, 6), C(2, 5)]];
E.BOOM_2 = [[
  'X..X...X',
  '.X.X.XX.',
  '..XXXX..',
  'XXX..XXX',
  '.XX..XX.',
  '..XXXX..',
  '.X.X..X.',
  'X...X..X'], [C(1, 7), C(1, 7), C(2, 7), C(1, 7), C(2, 6), C(2, 6), C(3, 6), C(3, 5)]];
E.BOOM_3 = [[
  'X...X..X',
  '........',
  '..X..X..',
  'X......X',
  '.X....X.',
  '..X..X..',
  '........',
  'X..X...X'], [C(2, 6), C(2, 6), C(3, 6), C(3, 5), C(3, 5), C(4, 5), C(4, 4), C(4, 4)]];
E.BOOM_4 = [[
  '........',
  '.X....X.',
  '........',
  '...X....',
  'X......X',
  '........',
  '..X..X..',
  '........'], [C(4, 4), C(4, 4), C(4, 3), C(4, 3), C(4, 3), C(4, 2), C(4, 2), C(4, 2)]];
E.WARP_1 = [[
  '........',
  '........',
  '...XX...',
  '..X..X..',
  '..X..X..',
  '...XX...',
  '........',
  '........'], [0, 0, C(10, 7), C(10, 6), C(10, 6), C(10, 7), 0, 0]];
E.WARP_2 = [[
  '...XX...',
  '.X....X.',
  '........',
  'X..XX..X',
  'X..XX..X',
  '........',
  '.X....X.',
  '...XX...'], [C(0, 7), C(10, 7), C(10, 6), C(9, 7), C(9, 7), C(10, 6), C(10, 7), C(0, 7)]];
E.SKULL = [[ // the ship's own wreck (used for the death explosion's last frame)
  '.XXXXXX.',
  'XX.XX.XX',
  'X..XX..X',
  'XXXXXXXX',
  '.XX..XX.',
  '..XXXX..',
  '..X..X..',
  '........'], [C(0, 6), C(0, 6), C(0, 5), C(0, 5), C(0, 4), C(0, 4), C(0, 3), C(0, 3)]];
const EFRAMES = Object.keys(E);
if (EFRAMES.length > 21) throw new Error('too many enemy frames');

// ---------------------------------------------------------------- backgrounds
// stops: [rowFromTop, colour]; produces PFROWS colours stored bottom-up, with dithered seams
function gradient(stops) {
  stops = stops.map(([r, c]) => [Math.round(r * PFROWS / 82), c]);
  const top = [];
  for (let r = 0; r < PFROWS; r++) {
    let c = stops[0][1];
    for (let i = 0; i < stops.length; i++) if (r >= stops[i][0]) c = stops[i][1];
    // dither: the two rows before a stop alternate with the next colour
    for (let i = 1; i < stops.length; i++) {
      const s = stops[i][0];
      if (r === s - 2 || r === s - 4) c = stops[i][1];
    }
    top.push(c);
  }
  return up(top);
}
const BGS = [
  gradient([[0, C(9, 0)], [26, C(8, 0)], [44, C(7, 0)], [58, C(6, 0)], [68, C(6, 1)], [75, C(5, 1)], [79, C(4, 2)]]),   // indigo dusk
  gradient([[0, C(5, 0)], [24, C(4, 0)], [42, C(3, 0)], [58, C(3, 1)], [68, C(2, 1)], [76, C(2, 2)], [80, C(1, 3)]]),   // crimson
  gradient([[0, C(10, 0)], [24, C(9, 0)], [42, C(10, 0)], [58, C(10, 1)], [68, C(11, 1)], [76, C(12, 2)], [80, C(13, 3)]]), // teal deep
  gradient([[0, C(8, 0)], [22, C(7, 0)], [40, C(6, 0)], [56, C(5, 0)], [66, C(5, 1)], [74, C(3, 1)], [79, C(2, 2)]]),   // violet/gold
];
const BGFLASH = gradient([[0, C(0, 2)], [20, C(8, 2)], [40, C(7, 2)], [60, C(6, 3)], [74, C(5, 4)], [79, C(4, 5)]]);
const BGTITLE = gradient([[0, 0x00], [30, C(8, 0)], [48, C(7, 0)], [62, C(6, 0)], [70, C(5, 1)], [76, C(4, 1)], [80, C(3, 2)]]);

// ---------------------------------------------------------------- font (HUD, 48-pixel)
const FONT = {
  '0': ['.XXX.', 'XX.XX', 'XX.XX', 'XX.XX', 'XX.XX', 'XX.XX', '.XXX.'],
  '1': ['..XX.', '.XXX.', '..XX.', '..XX.', '..XX.', '..XX.', '.XXXX'],
  '2': ['.XXX.', 'XX.XX', '...XX', '..XX.', '.XX..', 'XX...', 'XXXXX'],
  '3': ['XXXX.', '...XX', '...XX', '.XXX.', '...XX', '...XX', 'XXXX.'],
  '4': ['...XX', '..XXX', '.X.XX', 'XX.XX', 'XXXXX', '...XX', '...XX'],
  '5': ['XXXXX', 'XX...', 'XXXX.', '...XX', '...XX', 'XX.XX', '.XXX.'],
  '6': ['.XXX.', 'XX...', 'XXXX.', 'XX.XX', 'XX.XX', 'XX.XX', '.XXX.'],
  '7': ['XXXXX', '...XX', '..XX.', '..XX.', '.XX..', '.XX..', '.XX..'],
  '8': ['.XXX.', 'XX.XX', 'XX.XX', '.XXX.', 'XX.XX', 'XX.XX', '.XXX.'],
  '9': ['.XXX.', 'XX.XX', 'XX.XX', '.XXXX', '...XX', '...XX', '.XXX.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  'A': ['.XXX.', 'XX.XX', 'XX.XX', 'XXXXX', 'XX.XX', 'XX.XX', 'XX.XX'],
  'C': ['.XXX.', 'XX.XX', 'XX...', 'XX...', 'XX...', 'XX.XX', '.XXX.'],
  'D': ['XXXX.', 'XX.XX', 'XX.XX', 'XX.XX', 'XX.XX', 'XX.XX', 'XXXX.'],
  'E': ['XXXXX', 'XX...', 'XX...', 'XXXX.', 'XX...', 'XX...', 'XXXXX'],
  'G': ['.XXX.', 'XX.XX', 'XX...', 'XX.XX', 'XX.XX', 'XX.XX', '.XXXX'],
  'H': ['XX.XX', 'XX.XX', 'XX.XX', 'XXXXX', 'XX.XX', 'XX.XX', 'XX.XX'],
  'I': ['XXXX.', '.XX..', '.XX..', '.XX..', '.XX..', '.XX..', 'XXXX.'],
  'L': ['XX...', 'XX...', 'XX...', 'XX...', 'XX...', 'XX...', 'XXXXX'],
  'M': ['X...X', 'XX.XX', 'XXXXX', 'X.X.X', 'X...X', 'X...X', 'X...X'],
  'N': ['XX..X', 'XXX.X', 'XXXXX', 'XX.XX', 'XX..X', 'XX..X', 'XX..X'],
  'O': ['.XXX.', 'XX.XX', 'XX.XX', 'XX.XX', 'XX.XX', 'XX.XX', '.XXX.'],
  'P': ['XXXX.', 'XX.XX', 'XX.XX', 'XXXX.', 'XX...', 'XX...', 'XX...'],
  'R': ['XXXX.', 'XX.XX', 'XX.XX', 'XXXX.', 'XX.X.', 'XX.XX', 'XX.XX'],
  'S': ['.XXXX', 'XX...', 'XX...', '.XXX.', '...XX', '...XX', 'XXXX.'],
  'T': ['XXXXX', 'XXXXX', '..XX.', '..XX.', '..XX.', '..XX.', '..XX.'],
  'V': ['XX.XX', 'XX.XX', 'XX.XX', 'XX.XX', 'XX.XX', '.XXX.', '..X..'],
  'W': ['X...X', 'X...X', 'X...X', 'X.X.X', 'XXXXX', 'XX.XX', 'X...X'],
  'X': ['XX.XX', 'XX.XX', '.XXX.', '..X..', '.XXX.', 'XX.XX', 'XX.XX'],
  'Y': ['XX.XX', 'XX.XX', '.XXX.', '..X..', '..X..', '..X..', '..X..'],
  '-': ['.....', '.....', '.....', '.XXX.', '.....', '.....', '.....'],
  '!': ['..XX.', '..XX.', '..XX.', '..XX.', '..XX.', '.....', '..XX.'],
};
const GLYPHS = Object.keys(FONT);
const FH = 7;

// HUD messages: 6 chars each (index = message id)
const MESSAGES = ['WAVE  ', 'GAME  ', ' OVER ', 'READY!', 'HI    ', 'PRESS ', ' FIRE ', 'SELECT', 'CLEAR!', 'BONUS ', 'EXTRA ', ' LIFE '];

// ---------------------------------------------------------------- title logo (40-pixel playfield)
const L5 = {
  M: ['X...X', 'XX.XX', 'X.X.X', 'X.X.X', 'X...X', 'X...X', 'X...X'],
  O: ['.XXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
  R: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X.X..', 'X..X.', 'X...X'],
  N: ['X...X', 'XX..X', 'X.X.X', 'X.X.X', 'X..XX', 'X...X', 'X...X'],
  I: ['XXX', '.X.', '.X.', '.X.', '.X.', '.X.', 'XXX'],
  G: ['.XXX.', 'X...X', 'X....', 'X..XX', 'X...X', 'X...X', '.XXX.'],
};
const L7 = {
  S: ['.XXXXX.', 'XX...XX', 'XX.....', '.XXXXX.', '.....XX', 'XX...XX', '.XXXXX.'],
  T: ['XXXXXXX', 'XXXXXXX', '..XXX..', '..XXX..', '..XXX..', '..XXX..', '..XXX..'],
  A: ['..XXX..', '.XX.XX.', 'XX...XX', 'XX...XX', 'XXXXXXX', 'XX...XX', 'XX...XX'],
  R: ['XXXXXX.', 'XX...XX', 'XX...XX', 'XXXXXX.', 'XX.XX..', 'XX..XX.', 'XX...XX'],
};
function word(letters, font, gap) {
  const h = font[letters[0]].length, rows = [];
  for (let r = 0; r < h; r++) rows.push(letters.split('').map(ch => font[ch][r]).join('.'.repeat(gap)));
  const w = rows[0].length, l = Math.floor((40 - w) / 2);
  return rows.map(s => ('.'.repeat(l) + s).padEnd(40, '.'));
}
const LOGO1 = word('MORNING', L5, 1);
const LOGO2 = word('STAR', L7, 2);
function pfRow(s) {
  const b = [...s].map(c => c !== '.' ? 1 : 0);
  const half = o => {
    let pf0 = 0, pf1 = 0, pf2 = 0;
    for (let i = 0; i < 4; i++) if (b[o + i]) pf0 |= 0x10 << i;
    for (let i = 0; i < 8; i++) if (b[o + 4 + i]) pf1 |= 0x80 >> i;
    for (let i = 0; i < 8; i++) if (b[o + 12 + i]) pf2 |= 1 << i;
    return [pf0, pf1, pf2];
  };
  return [...half(0), ...half(20)];
}

// ---------------------------------------------------------------- rep-row positioning tables
// Kernel rep row: early path RESP1 lands at cycle 11+5n (n=2..9), late path at 32+5m (m=1..8).
// Emulator/hardware: RESP1 write at hclock 3*(T-1); in HBLANK => pixel 3; else 3T-66.
function resPos(T) { const h = 3 * (T - 1); return h < 68 ? 3 : h - 68 + 5; }
const REPC = [], REPF = [];
for (let x = 0; x < 160; x++) {
  let best = null;
  for (let n = 2; n <= 9; n++) { const c = resPos(11 + 5 * n), v = c - x; if (v >= -8 && v <= 7) { best = [n, v]; break; } }
  if (!best) for (let m = 1; m <= 8; m++) { const c = resPos(32 + 5 * m), v = c - x; if (v >= -8 && v <= 7) { best = [0x80 + m - 1, v]; break; } }
  if (!best) best = [0x80 + 7, -8]; // beyond the right edge: clamp
  REPC.push(best[0]); REPF.push((best[1] & 15) << 4);
}

// ---------------------------------------------------------------- music
// Pure-tone pitch: AUDC 12 -> 5240/(F+1) Hz, AUDC 4 -> 15720/(F+1), AUDC 1 (buzz) -> 2096/(F+1), AUDC 6 -> 1014/(F+1)
const WAVES = { 12: 5240, 4: 15720, 1: 2096, 6: 1014, 7: 1014 };
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteHz = n => { const m = /^([A-G]#?)(\d)$/.exec(n); const k = NOTE_NAMES.indexOf(m[1]) + 12 * (+m[2] + 1); return 440 * Math.pow(2, (k - 69) / 12); };
function bestTone(name, waves) {
  const hz = noteHz(name);
  let best = null;
  for (const w of waves) for (let f = 0; f < 32; f++) {
    const p = WAVES[w] / (f + 1), cents = 1200 * Math.log2(p / hz);
    if (!best || Math.abs(cents) < Math.abs(best.cents)) best = { w, f, cents };
  }
  return best;
}
// song text: "F#5:4 C#6:4 -:2" (duration in steps); voices use their own note tables
const DUR = [1, 2, 3, 4, 6, 8, 12, 16];
function encodeVoice(text, table, waves, label) {
  const outb = [];
  for (const tok of text.trim().split(/\s+/)) {
    const [n, dstr] = tok.split(':');
    let d = +dstr;
    let idx = 0;
    if (n !== '-') {
      idx = table.indexOf(n);
      if (idx < 0) { table.push(n); idx = table.length - 1; }
      if (idx > 30) throw new Error('note table overflow ' + label);
    }
    while (d > 0) {
      let k = DUR.length - 1; while (DUR[k] > d) k--;
      outb.push((k << 5) | idx);
      d -= DUR[k];
      if (d > 0 && idx) { /* tie: continue same note */ outb.push(0xe0 | 31); outb.pop(); }
    }
  }
  return outb;
}
const LEADT = ['-'], BASST = ['-'];
const LEADW = [12, 4], BASSW = [1];
const R = s => s.replace(/\|/g, ' ');
const SONG = {};
// Title theme, F# minor. 16 steps per bar.
SONG.TITLE_L = R(`
 F#5:4 C#6:4 B5:2 A5:2 G#5:2 A5:2 | B5:6 A5:2 F#5:4 E5:4 | F#5:4 A5:4 C#6:2 E6:2 C#6:2 B5:2 | C#6:12 -:4
 A5:4 G#5:4 F#5:2 E5:2 F#5:2 G#5:2 | A5:6 B5:2 C#6:4 B5:4 | A5:4 G#5:2 E5:2 F#5:4 C#5:4 | F#5:12 -:4
 C#5:2 F#5:2 A5:2 C#6:2 B5:2 A5:2 F#5:2 A5:2 | B5:2 D5:2 F#5:2 B5:2 A5:2 F#5:2 D5:2 F#5:2
 E5:2 A5:2 C#6:2 E6:2 C#6:2 A5:2 E5:2 A5:2 | G#5:4 F#5:2 E5:2 F#5:8`);
SONG.TITLE_B = R(`
 F#2:2 -:2 F#2:2 C#3:2 F#2:2 -:2 A2:2 C#3:2 | D2:2 -:2 D2:2 A2:2 D2:2 -:2 F#2:2 A2:2
 B2:2 -:2 B2:2 F#2:2 B2:2 -:2 D3:2 B2:2 | C#3:2 -:2 C#3:2 G#2:2 C#3:4 -:4
 F#2:2 -:2 F#2:2 C#3:2 F#2:2 -:2 A2:2 C#3:2 | D2:2 -:2 D2:2 A2:2 D2:2 -:2 F#2:2 A2:2
 B2:2 -:2 B2:2 F#2:2 C#3:2 -:2 C#3:2 G#2:2 | F#2:4 C#3:4 F#2:4 -:4
 F#2:2 F#2:2 C#3:2 F#2:2 F#2:2 C#3:2 F#2:2 C#3:2 | B2:2 B2:2 F#2:2 B2:2 B2:2 F#2:2 B2:2 D3:2
 A2:2 A2:2 E2:2 A2:2 A2:2 E2:2 A2:2 C#3:2 | C#3:2 C#3:2 G#2:2 C#3:2 F#2:8`);
// In-game loop (channel 0 only): driving buzz bass riff with melodic turns.
SONG.GAME = R(`
 F#2:2 F#2:1 -:1 F#2:2 A2:2 F#2:2 B2:2 F#2:2 C#3:2 | F#2:2 F#2:1 -:1 F#2:2 A2:2 B2:2 A2:2 F#2:2 E2:2
 D2:2 D2:1 -:1 D2:2 F#2:2 D2:2 A2:2 D2:2 B2:2 | C#3:2 C#3:1 -:1 C#3:2 B2:2 A2:2 G#2:2 A2:2 B2:2
 F#2:2 F#2:1 -:1 F#2:2 A2:2 F#2:2 B2:2 F#2:2 C#3:2 | F#2:2 F#2:1 -:1 F#2:2 A2:2 B2:2 C#3:2 B2:2 A2:2
 B2:2 B2:1 -:1 B2:2 D3:2 B2:2 A2:2 F#2:2 A2:2 | C#3:2 G#2:2 C#3:2 G#2:2 C#3:2 B2:2 A2:2 G#2:2`);
// Wave clear fanfare
SONG.CLEAR_L = R(`C#5:2 E5:2 F#5:2 A5:2 C#6:2 -:1 C#6:1 E6:6 -:2`);
SONG.CLEAR_B = R(`F#2:2 A2:2 C#3:2 F#2:2 A2:2 -:1 A2:1 C#3:6 -:2`);
// Game over
SONG.OVER_L = R(`F#5:4 E5:4 C#5:4 B4:4 A4:6 C#5:2 F#4:12 -:4`);
SONG.OVER_B = R(`F#2:4 E2:4 D2:4 C#3:4 B2:8 F#2:16 -:4`);
// Start jingle
SONG.START_L = R(`F#4:2 A4:2 C#5:2 F#5:2 A5:2 C#6:6 -:2`);
SONG.START_B = R(`F#2:4 C#3:4 F#2:8 -:2`);

const ENC = {};
for (const k of Object.keys(SONG)) {
  const isBass = /_B$|^GAME$/.test(k);
  ENC[k] = encodeVoice(SONG[k], isBass ? BASST : LEADT, isBass ? BASSW : LEADW, k);
}
const tones = (table, waves) => table.map(n => n === '-' ? { w: 0, f: 0, cents: 0 } : bestTone(n, waves));
const LEADTONES = tones(LEADT, LEADW), BASSTONES = tones(BASST, BASSW);

// ---------------------------------------------------------------- sound effects
// frames: [audc, audf, audv]; terminated by 0
const SFX = {
  SMASH: [[8, 4, 15], [8, 6, 14], [8, 8, 13], [3, 10, 12], [8, 12, 11], [8, 14, 10], [8, 16, 9], [8, 18, 8], [8, 20, 7], [8, 22, 6], [8, 24, 5], [8, 26, 4], [8, 28, 3], [8, 30, 2], [8, 31, 1]],
  BUMP: [[6, 6, 12], [6, 8, 9], [6, 10, 6], [6, 12, 3]],
  CLANK: [[12, 2, 13], [4, 3, 11], [12, 2, 9], [4, 3, 7], [12, 2, 5], [4, 3, 3], [12, 2, 2]],
  SWAT: [[4, 6, 10], [4, 4, 8], [4, 2, 6], [4, 1, 4]],
  SHOT: [[12, 6, 8], [12, 8, 7], [12, 10, 6], [12, 12, 5], [12, 14, 3]],
  DEATH: [[8, 2, 15], [8, 3, 15], [8, 4, 14], [8, 6, 14], [8, 8, 13], [8, 10, 13], [8, 12, 12], [8, 14, 12], [8, 16, 11], [8, 18, 11], [8, 20, 10], [8, 22, 10], [8, 24, 9], [8, 26, 9], [8, 28, 8], [8, 30, 8], [8, 31, 7], [8, 31, 6], [8, 31, 5], [8, 31, 4], [8, 31, 3], [8, 31, 2], [8, 31, 1]],
  SPAWN: [[4, 20, 4], [4, 16, 5], [4, 12, 5], [4, 16, 4], [4, 12, 3], [4, 8, 2]],
  WALL: [[2, 10, 8], [2, 14, 5], [2, 18, 3]],
  LIFE: [[4, 14, 8], [4, 14, 8], [4, 11, 8], [4, 11, 8], [4, 8, 8], [4, 8, 8], [4, 6, 8], [4, 6, 8], [4, 6, 6], [4, 6, 4], [4, 6, 2]],
  SPLIT: [[8, 10, 12], [12, 6, 10], [12, 4, 8], [12, 6, 6], [12, 4, 4]],
};
const SFXNAMES = Object.keys(SFX);

// ---------------------------------------------------------------- emit include files
const g1 = [];  // bank 1 (kernel) data
const g0 = [];  // bank 0 (logic) data
{ // enemy velocity (signed 1/16 px per frame) applied over two frames, as 8.8
  const lo = [], hi = [];
  for (let v = 0; v < 256; v++) { const sv = v < 128 ? v : v - 256; const d = sv * 32; lo.push(d & 255); hi.push((d >> 8) & 255); }
  g0.push(`V2LO\n${bytes(lo)}`, `V2HI\n${bytes(hi)}`);
}
const consts = [];
consts.push(`PFROWS = ${PFROWS}`, `EH = ${EH}`, `SH = ${SH}`, `OH = ${OH}`, `CHAINCOL = ${hex(CHAINCOL)}`);
EFRAMES.forEach((k, i) => consts.push(`F_${k} = ${i}`));
GLYPHS.forEach((k, i) => consts.push(`G_${/[A-Z0-9]/.test(k) ? k : { ' ': 'SP', '-': 'DASH', '!': 'BANG' }[k]} = ${i}`));
MESSAGES.forEach((m, i) => consts.push(`MSG_${m.trim().replace(/!/g, '').replace(/\s+/g, '_') || 'BLANK'}${MESSAGES.indexOf(m) !== i ? i : ''} = ${i}`));
SFXNAMES.forEach((k, i) => consts.push(`SFX_${k} = ${i + 1}`));

// page builder for pointer-trick tables: [PAD zeros][data][PAD zeros][rest zero]
// reads span frame-80 .. frame+80, so offsets 166..255 are free for another table
function padPage(label, data, fill = 0, extra = null) {
  const p = new Array(256).fill(fill);
  for (let i = 0; i < data.length; i++) p[PAD + i] = data[i];
  let ex = '';
  if (extra) {
    if (extra.data.length > 90) throw new Error('hole too small');
    for (let i = 0; i < 256 - 166; i++) p[166 + i] = 0;
    extra.data.forEach((v, i) => { p[166 + i] = v; });
    ex = `\n${extra.label} = ${label}_PG + 166`;
  }
  return `    ALIGN 256\n${label}_PG\n${label} = ${label}_PG + ${PAD}${ex}\n${bytes(p)}`;
}
// ship frames
g1.push('; ---- ship frames (pointer-trick pages)');
SHIP.forEach((s, i) => g1.push(padPage(`SHIPGFX${i}`, up(bits(s)), 0, { label: `BG${i}`, data: BGS[i] })));
g1.push(padPage('SHIPCOLT', up(SHIPCOL), CHAINCOL, { label: 'BG2', data: BGS[2] }));
// bullet page (also the zero source)
g1.push(padPage('BULLETGFX', [0, 2, 2], 0, { label: 'BG3', data: BGS[3] }));
consts.push(`ZEROSRC = BULLETGFX_PG + 1`);
// enemy graphics + colour pages: frames at offsets 84.. so that ptr = frame - bottom never borrows
{
  const gp = new Array(256).fill(0), cp = new Array(256).fill(0);
  EFRAMES.forEach((k, i) => {
    const [rows, cols] = E[k];
    const g = up(bits(rows)), c = up(cols);
    for (let r = 0; r < 8; r++) { gp[84 + i * 8 + r] = g[r]; cp[84 + i * 8 + r] = c[r]; }
  });
  BGFLASH.forEach((v, i) => { gp[i] = v; });   // the low 84 bytes of these pages are never read by the enemy pointers
  BGTITLE.forEach((v, i) => { cp[i] = v; });
  g1.push(`    ALIGN 256\nENEMYGFX_PG\n${bytes(gp)}\n    ALIGN 256\nENEMYCOL_PG\n${bytes(cp)}\nBGFLASH = ENEMYGFX_PG\nBGTITLE = ENEMYCOL_PG`);
  consts.push('EFRAME0 = 84');
}
// font: glyphs bottom-up, 8 bytes each (row 7 = 0) so a glyph address is FONT + 8*g
{
  const f = [];
  GLYPHS.forEach(k => { const rows = FONT[k].map(r => ('.' + r + '..').slice(0, 8)); const b = up(bits(rows)); f.push(...b, 0); });
  g1.push(`    ALIGN 256\nFONT\n${bytes(f)}`);
  if (f.length > 256) throw new Error('font > 1 page');
}
// orb tables, packed with shared zero runs
{
  const lines = ['; ---- orb tables (packed, shared zero padding)', `ORBPACK`];
  const arr = [];
  const labels = [];
  const put = (label, data) => { labels.push([label, arr.length]); arr.push(...data); for (let i = 0; i < PAD; i++) arr.push(0); };
  for (let i = 0; i < PAD; i++) arr.push(0);
  ORB.forEach((o, i) => {
    const top = o.w.map(w => sizeBits[w] | 0x06);           // ENABL bit1 + CTRLPF: size | PFP priority | (score bit harmless)
    put(`ORBENA${i}`, up(top));
  });
  ORB.forEach((o, i) => {
    const hm = o.o.map((off, r) => r === 0 ? 0 : ((-(off - o.o[r - 1])) & 15) << 4);
    put(`ORBHM${i}`, up(hm));
  });
  lines.push(bytes(arr));
  labels.forEach(([l, o]) => lines.push(`${l} = ORBPACK + ${o}`));
  ORB.forEach((o, i) => lines.push(`ORBOFF${i} = ${o.o[0]}`));
  g1.push(lines.join('\n'));
}
g1.push('; ---- orb colours by heat');
ORBCOL.forEach((c, i) => g1.push(`ORBCOL${i}\n${bytes(up(c))}`));
// logo: one table entry per scanline (row index into the PF tables, colour)
{
  const rows1 = LOGO1.map(pfRow), rows2 = LOGO2.map(pfRow);
  const all = [...rows1, ...rows2, [0, 0, 0, 0, 0, 0]];          // last = blank row
  const n = all.length, blank = 0;                               // stored bottom-up: index 0 = blank
  const stored = up(all);
  for (let j = 0; j < 6; j++) g1.push(`LOGO${j}\n${bytes(stored.map(r => r[j]))}`);
  // scanline plan, top → bottom
  const idxOf = k => n - 1 - k;                                  // row k (top-down) → stored index
  const lineRow = [], lineCol = [];
  const chrome1 = [C(1, 7), C(1, 7), C(1, 6), C(2, 6), C(2, 5), C(3, 5), C(3, 4)];
  rows1.forEach((r, k) => { for (let i = 0; i < 3; i++) { lineRow.push(idxOf(k)); lineCol.push(chrome1[k]); } });
  for (let i = 0; i < 3; i++) { lineRow.push(blank); lineCol.push(0); }
  const chrome2 = [C(0, 7), C(0, 7), C(1, 7), C(1, 7), C(1, 6), C(2, 6), C(2, 6), C(2, 5), C(3, 5), C(3, 5), C(3, 4), C(4, 4), C(4, 4), C(4, 3), C(4, 3), C(5, 3), C(5, 3), C(5, 2), C(6, 2), C(6, 2), C(6, 1), C(7, 1), C(7, 1), C(7, 1), C(8, 1), C(8, 1), C(8, 0), C(8, 0)];
  let li = 0;
  rows2.forEach((r, k) => { for (let i = 0; i < 4; i++) { lineRow.push(idxOf(rows1.length + k)); lineCol.push(chrome2[li++]); } });
  g1.push(`LOGOROW\n${bytes(up(lineRow))}`, `LOGOCOL\n${bytes(up(lineCol))}`);
  consts.push(`LOGOLINES = ${lineRow.length}`);
}
// bank 0: positioning tables, messages, music, sfx
const gs = [];  // sound + builder bank
gs.push(`REPCOARSE\n${bytes(REPC)}`, `REPFINE\n${bytes(REPF)}`);
gs.push('MESSAGES\n' + bytes(MESSAGES.flatMap(m => [...m].map(ch => GLYPHS.indexOf(ch)))));
gs.push(`LEADC\n${bytes(LEADTONES.map(t => t.w))}`, `LEADF\n${bytes(LEADTONES.map(t => t.f))}`);
gs.push(`BASSC\n${bytes(BASSTONES.map(t => t.w))}`, `BASSF\n${bytes(BASSTONES.map(t => t.f))}`);
gs.push(`DURTAB\n${bytes(DUR)}`);
for (const k of Object.keys(ENC)) gs.push(`MUS_${k}\n${bytes([...ENC[k], 0xff])}`);
{
  const lines = [];
  SFXNAMES.forEach(k => { gs.push(`SFXD_${k}\n` + bytes([...SFX[k].flatMap(([c, f, v]) => [(v << 4) | c, f]), 0])); });
  lines.push('SFXLO\n    .byte 0,' + SFXNAMES.map(k => `<SFXD_${k}`).join(','));
  lines.push('SFXHI\n    .byte 0,' + SFXNAMES.map(k => `>SFXD_${k}`).join(','));
  g0.push(lines.join('\n'));
}

fs.writeFileSync(path.join(here, 'gen_consts.inc'), '; generated by build.js — do not edit\n' + consts.join('\n') + '\n');
fs.writeFileSync(path.join(here, 'gen_bank1.inc'), '; generated by build.js — do not edit\n' + g1.join('\n') + '\n');
fs.writeFileSync(path.join(here, 'gen_bank0.inc'), '; generated by build.js — do not edit\n' + g0.join('\n') + '\n');
{
  const lo = [], hi = [];
  for (let n = 0; n < 512; n++) { const q = Math.floor(n * n / 32); lo.push(q & 255); hi.push(q >> 8); }
  fs.writeFileSync(path.join(here, 'gen_sq.inc'), '; generated by build.js — quarter squares n*n/4, divided by 8\n    ALIGN 256\nSQLO\n' + bytes(lo) + '\nSQHI\n' + bytes(hi) + '\n');
}
fs.writeFileSync(path.join(here, 'gen_sound.inc'), '; generated by build.js — do not edit\n' + gs.join('\n') + '\n');

// report tuning
if (process.argv.includes('--tones')) {
  console.log('lead:', LEADT.map((n, i) => `${n}=${LEADTONES[i].w}/${LEADTONES[i].f}(${LEADTONES[i].cents.toFixed(0)}c)`).join(' '));
  console.log('bass:', BASST.map((n, i) => `${n}=${BASSTONES[i].w}/${BASSTONES[i].f}(${BASSTONES[i].cents.toFixed(0)}c)`).join(' '));
}

// ---------------------------------------------------------------- assemble
const src = path.join(here, 'morningstar.asm');
let res;
try { res = assemble(fs.readFileSync(src, 'utf8'), { baseDir: here }); }
catch (e) { console.error('ASM ERROR: ' + e.message); process.exit(1); }
for (const e of res.echo) console.log(e);
fs.writeFileSync(path.join(root, 'roms/morningstar.bin'), Buffer.from(res.bin));
if (process.argv.includes('--sym')) {
  fs.writeFileSync(path.join(here, 'morningstar.sym'), [...res.symbols].sort((a, b) => a[1] - b[1]).map(([k, v]) => `${v.toString(16).padStart(4, '0')} ${k}`).join('\n') + '\n');
}
console.log(`roms/morningstar.bin: ${res.bin.length} bytes`);
