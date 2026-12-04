// ASHVALE build: generates all data includes from editable ASCII/notation sources, then
// assembles ashvale.asm into roms/ashvale.bin.   node games/ashvale/build.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble } from '../../tools/asm.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const hex = v => '$' + (v & 255).toString(16).padStart(2, '0');
const bytes = arr => {
  const out = [];
  for (let i = 0; i < arr.length; i += 16) out.push('    .byte ' + arr.slice(i, i + 16).map(hex).join(','));
  return out.join('\n');
};
const C = (h, l) => (h << 4) | (l << 1);   // NTSC colour from hue 0-15, lum 0-7

// ============================================================================================
// SPRITES — rows top to bottom, 8 pixels, one colour letter per row ('.' = off).
// ============================================================================================
const P = {
  H: 0x26, h: 0x24, F: 0x3c, f: 0x3a, C: 0x44, c: 0x42, D: 0x06, K: 0x22, S: 0x0c, s: 0x0a, G: 0x1c, L: 0x1e,
};
function sprite(rows, pal) {
  const g = [], c = [];
  for (const r of rows) {
    const s = r.padEnd(8, '.');
    let v = 0, col = null;
    for (let i = 0; i < 8; i++) if (s[i] !== '.') {
      v |= 0x80 >> i;
      if (col !== null && col !== s[i]) throw new Error('row mixes colours: ' + r);
      col = s[i];
    }
    g.push(v); c.push(col === null ? 0 : (pal[col] ?? (() => { throw new Error('no colour ' + col); })()));
  }
  return { rows, g, c, pal };
}

// --- Wren (hero), 8 rows; attack-up/down carry the blade in the sprite (12 rows) ---
const HERO = {
  down0: ['..HHHH..', '.HHHHHH.', '.F.FF.F.', '..FFFF..', '.CCCCCC.', 'C.CCCC.C', '..DDDD..', '..K..K..'],
  down1: ['..HHHH..', '.HHHHHH.', '.F.FF.F.', '..FFFF..', 'C.CCCC..', '.CCCCC.C', '..DDDD..', '.K....K.'],
  up0:   ['..HHHH..', '.HHHHHH.', '.HHHHHH.', '..hhhh..', '.CCCCCC.', 'C.CCCC.C', '..DDDD..', '..K..K..'],
  up1:   ['..HHHH..', '.HHHHHH.', '.HHHHHH.', '..hhhh..', '.CCCCC.C', 'C.CCCC..', '..DDDD..', '.K....K.'],
  side0: ['..HHHH..', '.HHHHHH.', '.FFFF.F.', '..FFFF..', '..CCCC..', '..CCCCC.', '..DDDD..', '..K..K..'],
  side1: ['..HHHH..', '.HHHHHH.', '.FFFF.F.', '..FFFF..', '..CCCC..', '.CCCCC..', '..DDDD..', '.K...K..'],
  atkside: ['..HHHH..', '.HHHHHH.', '.FFFF.F.', '..FFFF..', '..CCCC..', '...SSSSS', '..DDDD..', '.K...K..'],
  atkup: ['.....S..', '.....S..', '.....S..', '....GGG.', '..HHHH..', '.HHHHHH.', '.HHHHHH.', '..hhhh..', '.CCCCCC.', 'C.CCCC.C', '..DDDD..', '..K..K..'],
  atkdown: ['..HHHH..', '.HHHHHH.', '.F.FF.F.', '..FFFF..', '.CCCCCC.', 'C.CCCC.C', '..DDDD..', '....GGG.', '.....S..', '.....S..', '.....S..', '.....S..'],
};
const heroOrder = ['down0', 'down1', 'up0', 'up1', 'side0', 'side1', 'atkside', 'atkup', 'atkdown'];
const heroOff = { atkup: -4 };

// --- objects: enemies, bosses, items (drawn on P1, variable height) ---
const OBJ = {
  ash0: [['...AA...', '..AAAA..', '.E.EE.E.', '.AAAAAA.', 'aaaaaaaa', '.AAAAAA.', '.a.aa.a.'], { A: 0x08, a: 0x06, E: 0x36 }],
  ash1: [['........', '...AA...', '..AAAA..', '.E.EE.E.', 'AAAAAAAA', '.aaaaaa.', 'a..aa..a'], { A: 0x08, a: 0x06, E: 0x36 }],
  hnd0: [['......E.', 'B....BBB', 'BBBBBBBB', '.bbbbbb.', '.k.k..k.', '........'], { E: 0x34, B: 0x36, b: 0x32, k: 0x22 }],
  hnd1: [['......E.', 'B....BBB', 'BBBBBBBB', '.bbbbbb.', 'k..k.k..', '........'], { E: 0x34, B: 0x36, b: 0x32, k: 0x22 }],
  wsp0: [['...LL...', '..llll..', '.OO..OO.', '.R.RR.R.', '.OO..OO.', '..oooo..', '.ssssss.', 'tttttttt'], { L: 0x1e, l: 0x2c, O: 0x3a, R: 0x46, o: 0x26, s: 0x04, t: 0x02 }],
  wsp1: [['..L..L..', '...ll...', '.OO..OO.', '.R.RR.R.', '.OO..OO.', '..oooo..', '.ssssss.', 'tttttttt'], { L: 0x1e, l: 0x2c, O: 0x3a, R: 0x46, o: 0x26, s: 0x04, t: 0x02 }],
  shd0: [['..VVVV..', '.VVVVVV.', 'vv.vv.vv', 'vvvvvvvv', 'WWWWWWWW', 'WWWWWWWW', 'wwwwwwww', 'w.w.w.w.'], { V: 0x7c, v: 0x7a, W: 0x78, w: 0x74 }],
  shd1: [['..VVVV..', '.VVVVVV.', 'vv.vv.vv', 'vvvvvvvv', 'WWWWWWWW', 'WWWWWWWW', 'wwwwwwww', '.w.w.w.w'], { V: 0x7c, v: 0x7a, W: 0x78, w: 0x74 }],
  // Cinder Warden (D1 boss) — double width
  war0: [['..F..F..', '.FF..FF.', '.hhhhhh.', 'HHHHHHHH', 'H..HH..H', 'HHHHHHHH', '.m.mm.m.', '..hhhh..', 'SSSSSSSS', 'SS.SS.SS', 'ss.ss.ss', 'SSSSSSSS', '..kkkk..', '.kk..kk.', '.kk..kk.', 'kkk..kkk'],
    { F: 0x1e, h: 0x06, H: 0x08, m: 0x36, S: 0x34, s: 0x32, k: 0x22 }],
  war1: [['.F....F.', '.FF..FF.', '.hhhhhh.', 'HHHHHHHH', 'H..HH..H', 'HHHHHHHH', '.m.mm.m.', '..hhhh..', 'SSSSSSSS', 'SS.SS.SS', 'ss.ss.ss', 'SSSSSSSS', '..kkkk..', '.kk..kk.', 'kk....kk', 'kk....kk'],
    { F: 0x2c, h: 0x06, H: 0x08, m: 0x36, S: 0x34, s: 0x32, k: 0x22 }],
  // Hollow Mother (D2 boss) — crowned wraith
  mot0: [['.C.CC.C.', '.CCCCCC.', '..VVVV..', '.VVVVVV.', 'VV.VV.VV', 'VVVVVVVV', 'vv.vv.vv', 'vvv..vvv', 'WWWWWWWW', 'WWWWWWWW', 'wwwwwwww', 'wwwwwwww', 'w.ww.ww.', 'w..w..w.'],
    { C: 0x1c, V: 0x9e, v: 0x9a, W: 0x96, w: 0x92 }],
  mot1: [['.C.CC.C.', '.CCCCCC.', '..VVVV..', '.VVVVVV.', 'VV.VV.VV', 'VVVVVVVV', 'vv.vv.vv', 'vvv..vvv', 'WWWWWWWW', 'WWWWWWWW', 'wwwwwwww', 'wwwwwwww', '.ww.ww.w', '.w..w..w'],
    { C: 0x1e, V: 0x9e, v: 0x9a, W: 0x96, w: 0x92 }],
  // The Hollow (final) — a void eye wreathed in ash
  hol0: [['.A....A.', 'A.A..A.A', '..VVVV..', '.VVVVVV.', 'vvvvvvvv', 'vvv..vvv', 'EE.EE.EE', 'eee..eee', 'EE.EE.EE', 'vvv..vvv', 'vvvvvvvv', '.VVVVVV.', 'V.VVVV.V', '.w.ww.w.', 'w..ww..w', '.A....A.'],
    { A: 0x04, V: 0x64, v: 0x62, E: 0x1e, e: 0x46, w: 0x60 }],
  hol1: [['A......A', '.A.AA.A.', '..VVVV..', '.VVVVVV.', 'vvvvvvvv', 'vvv..vvv', 'EE.EE.EE', 'eee..eee', 'EE.EE.EE', 'vvv..vvv', 'vvvvvvvv', '.VVVVVV.', '.VVVVVV.', 'w.w..w.w', '.w....w.', 'A......A'],
    { A: 0x06, V: 0x66, v: 0x64, E: 0x1c, e: 0x44, w: 0x62 }],
  heart: [['.RR.RR..', 'RRRRRRR.', 'rrrrrrr.', '.rrrrr..', '..ddd...', '...d....'], { R: 0x48, r: 0x44, d: 0x42 }],
  key: [['..GGG...', '.G...G..', '..ggg...', '...g....', '...gg...', '...k....', '...kk...'], { G: 0x1e, g: 0x1a, k: 0x16 }],
  cont: [['.WW..WW.', 'RRRRRRRR', 'RRRRRRRR', 'RRRRRRRR', '.rrrrrr.', '..rrrr..', '...dd...'], { W: 0x0e, R: 0x46, r: 0x44, d: 0x42 }],
  lamp: [['...HH...', '..H..H..', '.CCCCCC.', '.L.LL.L.', '.LLLLLL.', '.l.ll.l.', '.CCCCCC.', '..BBBB..'], { H: 0x06, C: 0x16, L: 0x1e, l: 0x1a, B: 0x04 }],
  bcn0: [['........', '........', '........', '........', 'SSSSSSSS', '.ssssss.', '..ssss..', '...SS...', '..ssss..', '.tttttt.'], { S: 0x08, s: 0x06, t: 0x04 }],
  bcn1: [['...F....', '..FF.F..', '.fffff..', '.oooooo.', 'SSSSSSSS', '.ssssss.', '..ssss..', '...SS...', '..ssss..', '.tttttt.'], { F: 0x1e, f: 0x2c, o: 0x36, S: 0x08, s: 0x06, t: 0x04 }],
  bcn2: [['....F...', '..F.FF..', '..ffff..', '.oooooo.', 'SSSSSSSS', '.ssssss.', '..ssss..', '...SS...', '..ssss..', '.tttttt.'], { F: 0x1e, f: 0x2c, o: 0x36, S: 0x08, s: 0x06, t: 0x04 }],
  poof0: [['........', '........', '...PP...', '..P..P..', '...PP...', '........'], { P: 0x0c }],
  poof1: [['P......P', '.P....P.', '........', '........', '.P....P.', 'P......P'], { P: 0x08 }],
};
// object types: index → [frame0, frame1, nusiz]
const TYPES = [
  ['poof0', 'poof0', 0],  // 0 none (never drawn)
  ['ash0', 'ash1', 0],    // 1 ASHLING   wanderer
  ['hnd0', 'hnd1', 0],    // 2 CINDERHOUND charger
  ['wsp0', 'wsp1', 0],    // 3 EMBER WISP shooter
  ['shd0', 'shd1', 0],    // 4 HOLLOW SHADE ghost
  ['war0', 'war1', 5],    // 5 CINDER WARDEN boss 1
  ['mot0', 'mot1', 5],    // 6 HOLLOW MOTHER boss 2
  ['hol0', 'hol1', 5],    // 7 THE HOLLOW   final boss
  ['heart', 'heart', 0],  // 8 heart pickup
  ['key', 'key', 0],      // 9 key
  ['cont', 'cont', 0],    // 10 heart container
  ['lamp', 'lamp', 0],    // 11 lantern
  ['bcn0', 'bcn0', 0],    // 12 beacon (unlit)
  ['bcn1', 'bcn2', 0],    // 13 beacon (lit)
  ['poof0', 'poof1', 0],  // 14 poof (spawn / death)
];

// ============================================================================================
// HUD glyphs (5 rows, each drawn 2 lines) and per-line HUD colours
// ============================================================================================
const GLYPH = {
  blank: ['', '', '', '', ''],
  hfull: ['.XX.XX..', 'XXXXXXX.', '.XXXXX..', '..XXX...', '...X....'],
  hempty: ['.XX.XX..', 'X..X..X.', '.X...X..', '..X.X...', '...X....'],
  key: ['.XX.....', 'X..XXXXX', '.XX..X.X', '........', '........'],
  lamp: ['..XXX...', '.X.X.X..', '.XXXXX..', '.X.X.X..', '..XXX...'],
  bon: ['...X....', '..XX.X..', '.XXXXX..', 'XXXXXXX.', '.XXXXX..'],
  boff: ['........', '........', '........', 'XXXXXXX.', '.XXXXX..'],
};
const DIG = ['XXX X.X X.X X.X XXX', '.X. XX. .X. .X. XXX', 'XXX ..X XXX X.. XXX', 'XXX ..X .XX ..X XXX', 'X.X X.X XXX ..X ..X',
  'XXX X.. XXX ..X XXX', 'XXX X.. XXX X.X XXX', 'XXX ..X .X. .X. .X.', 'XXX X.X XXX X.X XXX', 'XXX X.X XXX ..X XXX'];
DIG.forEach((d, i) => { GLYPH['d' + i] = d.split(' ').map(r => '..' + r + '...'); });
const glyphOrder = ['blank', 'hfull', 'hempty', 'key', 'lamp', 'bon', 'boff', ...DIG.map((_, i) => 'd' + i)];

// ============================================================================================
// COLOURS: materials per band (per era), backgrounds, lantern falloff
// ============================================================================================
// material: [hue per era 0..3, luminance top..bottom of band (8 entries), animated?]
const MAT = {
  T: { hue: [0xf, 0xe, 0xd, 0xc], lum: [4, 5, 4, 4, 3, 3, 2, 1] },      // trees
  R: { hue: [0x0, 0x2, 0x2, 0x2], lum: [6, 6, 5, 5, 4, 4, 3, 2] },      // rocks
  W: { hue: [0x9, 0x9, 0x9, 0x8], lum: [2, 3, 4, 5, 4, 3, 2, 3], anim: 1 }, // water
  C: { hue: [0x2, 0x2, 0x2, 0x2], lum: [5, 5, 4, 4, 3, 3, 2, 1] },      // cliff
  A: { hue: [0x0, 0x0, 0xf, 0xf], lum: [7, 6, 6, 5, 5, 4, 4, 3] },      // ash drift / boulders
  G: { hue: [0x0, 0x9, 0x9, 0x9], lum: [6, 6, 5, 4, 4, 4, 3, 2] },      // graves
  H: { hue: [0x5, 0x5, 0x6, 0x4], lum: [3, 4, 4, 3, 3, 2, 2, 1] },      // thorn hedge
  M: { hue: [0xf, 0xe, 0xe, 0xd], lum: [5, 4, 5, 4, 3, 3, 2, 2] },      // marsh reeds
  S: { hue: [0x6, 0x6, 0x6, 0x6], lum: [5, 4, 4, 3, 3, 3, 2, 1] },      // dungeon stone (lit rooms)
  B: { hue: [0x3, 0x3, 0x3, 0x3], lum: [4, 4, 3, 3, 3, 2, 2, 1] },      // brick
  L: { hue: [0x3, 0x3, 0x3, 0x3], lum: [3, 4, 5, 6, 5, 4, 3, 2], anim: 1 }, // embers
  F: { hue: [0x7, 0x7, 0x7, 0x7], lum: [5, 4, 4, 3, 3, 3, 2, 2] },      // ruins
  K: { hue: [0, 0, 0, 0], lum: [0, 0, 0, 0, 0, 0, 0, 0] },            // void
  P: { hue: [0x1, 0x1, 0x1, 0x1], lum: [7, 6, 6, 5, 5, 4, 3, 2] },      // pale gold (summit)
};
const matKeys = Object.keys(MAT);
const matGrad = [];  // era*128 + mat*8 + k
for (let e = 0; e < 4; e++) for (let m = 0; m < 16; m++) for (let k = 0; k < 8; k++) {
  const M = MAT[matKeys[m]];
  matGrad.push(M ? (M.lum[k] ? C(M.hue[e], M.lum[k]) : 0) : 0);
}
const animMats = matKeys.map((k, i) => MAT[k].anim ? i : -1).filter(i => i >= 0);

// background (ground) gradients, index y = 0..80 (80 = top pair)
function bgTable(fn) { const t = []; for (let y = 0; y <= 80; y++) t.push(fn(80 - y)); return t; } // fn(p) p=0 top
const BG = {
  ow0: bgTable(p => C(0x0, [1, 1, 1, 2][(p >> 4) & 3] + (p > 60 ? 0 : 0))),
  ow1: bgTable(p => C(0xf, p < 20 ? 1 : 2)),
  ow2: bgTable(p => C(0xf, p < 16 ? 1 : p < 56 ? 2 : 2)),
  ow3: bgTable(p => C(0x1, p < 12 ? 1 : p < 50 ? 2 : 3)),
  dlit: bgTable(p => C(0x0, (p & 8) ? 1 : 0)),
};
// lantern falloff "bright" sections (radius r, centred); stored inside the hero zero-gap chain.
function falloff(r, f) { const t = []; for (let d = -r; d <= r; d++) t.push(f(Math.abs(d))); return t; }
const ramp = (list, r) => falloff(r, d => { const e = list[d]; return e ? C(e[0], e[1]) : 0; });
const FALL = {
  lampD1: ramp([[2, 6], [2, 6], [2, 6], [2, 5], [2, 5], [2, 5], [2, 4], [2, 4], [3, 4], [3, 4], [3, 3], [3, 3], [3, 3], [3, 2], [3, 2], [4, 2], [4, 2],
    [4, 1], [4, 1], [4, 1], [5, 1], [5, 1], [5, 0], [5, 0]], 26),
  lampD2: ramp([[1, 6], [1, 6], [1, 5], [1, 5], [9, 5], [9, 5], [9, 4], [9, 4], [9, 4], [9, 3], [9, 3], [9, 3], [8, 3], [8, 2], [8, 2], [8, 2],
    [8, 1], [8, 1], [7, 1], [7, 1], [7, 1], [7, 0], [7, 0]], 26),
  ember: ramp([[3, 3], [3, 2], [3, 2], [3, 1], [3, 1], [4, 1], [4, 0]], 9),
  glow: ramp([[2, 2], [2, 2], [2, 1], [2, 1], [2, 1], [2, 1], [3, 1], [3, 1], [3, 0], [3, 0], [4, 0]], 18),
  glowE: ramp([[3, 1], [3, 1], [3, 0]], 6),
};

// ============================================================================================
// WORLD — rooms. Interior = 8 bands x 32 columns written "left8|centre8|right8 M" where the
// centre is mirrored automatically (reflected playfield). Borders generated from exits.
// ============================================================================================
// type ids
const T_ASH = 1, T_HND = 2, T_WSP = 3, T_SHD = 4, T_WAR = 5, T_MOT = 6, T_HOL = 7;
const I_HEART = 8, I_KEY = 9, I_CONT = 10, I_LAMP = 11, I_BCN = 12;
const ROOMS = [];
function room(id, o) { ROOMS[id] = o; }
// attr bits
const A_DARK = 0x80, A_DUNG = 0x40, A_BOSS = 0x20;
// lock kinds: 1 key, 2 seal (2 beacons), 3 secret (sword)
const L_KEY = 1, L_SEAL = 2, L_SECRET = 3;

// ---------------- overworld 8x4 : rooms 0..31 ----------------
room(0, { name: 'Windscar Ledge', ex: 'SE', b: 'C', en: [T_WSP, T_HND, 4], rows: [
  'CCCCC...|........|...CCCCC C', 'CC......|...CC...|......CC C', 'C.......|........|.......C A', '........|....C...|........ A',
  '........|....C...|........ A', 'C.......|........|.......C A', 'CC......|..CC....|......CC C', 'CCCC....|........|....CCCC C'] });
room(1, { name: 'Ashfall Cliffs', ex: 'WSE', b: 'C', en: [T_WSP, T_WSP, 3], rows: [
  'CCCCCCCC|CC......|CCCCCCCC C', 'CCCC....|........|....CCCC C', '........|..AA....|........ A', '........|........|........ A',
  '........|........|........ A', '...AA...|........|...AA... A', 'CC......|........|......CC C', 'CCCCC...|........|...CCCCC C'] });
room(2, { name: 'Cinder Steps', ex: 'W', b: 'C', en: [T_HND, T_SHD, 4], rows: [
  'CCCCCCCC|CCCCCC..|CCCCCCCC C', 'CC......|........|......CC C', '........|..CC....|.......C L', '........|........|.....CCC L',
  '........|........|.....CCC L', '........|..CC....|.......C L', 'CC......|........|......CC C', 'CCCCCCCC|CCCCCC..|CCCCCCCC C'] });
room(3, { name: 'Old Shrine', ex: 'S', b: 'F', en: [T_SHD, T_SHD, 2], item: [I_LAMP, 2, 76, 28, 0], rows: [
  'FFFFFFFF|FFFFFFFF|FFFFFFFF F', 'FF.F....|........|....F.FF F', 'FF......|...FF...|......FF F', 'FF.F....|..F.....|....F.FF F',
  'FF......|..F.....|......FF F', 'FF.F....|...FF...|....F.FF F', 'FF......|........|......FF F', 'FFF.....|........|.....FFF F'] });
room(4, { name: 'Ruined Wall', ex: 'E', b: 'F', en: [T_SHD, T_WSP, 4], rows: [
  'FFFFFFFF|FFFFFFFF|FFFFFFFF F', 'F.......|F.......|.......F F', 'F..FF...|F...FF..|...FF..F F', 'F.......|........|........ A',
  'F.......|........|........ A', 'F..FF...|F...FF..|...FF..F F', 'F.......|F.......|.......F F', 'FFFFFFFF|FFFFFFFF|FFFFFFFF F'] });
room(5, { name: 'Ridge Path', ex: 'WS', b: 'R', en: [T_HND, T_HND, 4], rows: [
  'RRRRRRRR|RRRRRRRR|RRRRRRRR R', 'RR......|........|......RR R', '........|...RR...|.....RRR A', '........|........|.....RRR A',
  '........|........|.....RRR A', 'R.......|.RR.....|.......R A', 'RR......|........|......RR R', 'RRRRR...|........|...RRRRR R'] });
room(6, { name: 'Hermit Cairn', ex: 'S', b: 'R', item: [I_CONT, 8, 76, 24, 0], rows: [
  'RRRRRRRR|RRRRRRRR|RRRRRRRR R', 'RRR.....|........|.....RRR R', 'RR......|....AA..|......RR A', 'R.......|...A....|.......R A',
  'R.......|...A....|.......R A', 'RR......|....AA..|......RR A', 'RRR.....|........|.....RRR R', 'RRRRRR..|........|..RRRRRR R'] });
room(7, { name: 'Summit Beacon', ex: 'S', b: 'P', attr: A_BOSS, en: [T_HOL, 0, 1], rows: [
  'PPPPPPPP|PPPPPPPP|PPPPPPPP P', 'PP......|........|......PP P', 'P.......|........|.......P A', '........|........|........ K',
  '........|........|........ K', 'P.......|........|.......P A', 'PP......|........|......PP P', 'PPPPP...|........|...PPPPP P'] });
room(8, { name: 'Deadwood West', ex: 'NE', b: 'T', en: [T_SHD, T_SHD, 3], rows: [
  'TTTT....|........|....TTTT T', 'TT..T...|..T.....|...T..TT T', 'T....T..|.....T..|..T....T T', 'T..T....|...T....|........ A',
  'T.......|T.......|...T.... A', 'T...T...|.....T..|.T.....T T', 'TT......|..T.....|....T.TT T', 'TTTTTTTT|TTTTTTTT|TTTTTTTT T'] });
room(9, { name: 'Deadwood', ex: 'NSWE', b: 'T', en: [T_SHD, T_ASH, 3], rows: [
  'TTTTT...|........|...TTTTT T', 'TT...T..|...T....|..T...TT T', 'T..T....|........|....T..T T', '......T.|.T......|.T...... A',
  '........|.T......|........ A', 'T..T....|........|...T...T T', 'TT...T..|...T....|..T...TT T', 'TTTTT...|........|...TTTTT T'] });
room(10, { name: 'Mirror Lake North', ex: 'WES', b: 'T', en: [T_WSP, T_HND, 3], rows: [
  'TTTTTTTT|TTTTTTTT|TTTTTTTT T', 'TT......|........|......TT T', '....WWWW|WWWWWWWW|WWWW.... W', '........|..WWWWWW|........ W',
  '........|........|........ A', '..WWWW..|........|..WWWW.. W', 'TT......|........|......TT T', 'TTTT....|........|....TTTT T'] });
room(11, { name: 'Lake Shore', ex: 'NWES', b: 'T', en: [T_ASH, T_WSP, 3], lock: [L_KEY, 1, 'N'], rows: [
  'TTTTT...|........|...TTTTT T', 'TT......|........|......TT T', 'WWW.....|........|.....WWW W', '........|...WW...|........ W',
  '........|...WW...|........ W', 'WWW.....|........|.....WWW W', 'TT......|........|......TT T', 'TTTTT...|........|...TTTTT T'] });
room(12, { name: 'Barrow Mound', ex: 'NWES', b: 'R', en: [T_HND, T_ASH, 3], rows: [
  'RRRRRRRR|RRRRR...|RRRRRRRR R', 'RRRRRRR.|...R....|.RRRRRRR R', 'RR......|...R....|......RR A', '........|........|........ A',
  '........|........|........ A', 'R...RR..|........|..RR...R A', 'R.......|........|.......R A', 'RRRR....|........|....RRRR R'] });
room(13, { name: 'Northern Plain', ex: 'NWES', b: 'A', en: [T_HND, T_ASH, 3], rows: [
  'AAAA....|........|....AAAA A', 'A.......|........|.......A A', '..AA....|....AA..|....AA.. A', '........|........|........ A',
  '........|........|........ A', '.....AA.|..AA....|.AA..... A', 'A.......|........|.......A A', 'AAAA....|........|....AAAA A'] });
room(14, { name: 'Boulder Field', ex: 'NWES', b: 'R', en: [T_HND, T_WSP, 4], lock: [L_SECRET, 8, 'N'], rows: [
  'RRRRRRRR|RRRRR...|RRRRRRRR R', 'R..RR...|..RR....|...RR..R R', '........|........|........ A', '..RR....|....RR..|....RR.. A',
  '........|........|........ A', '...RR...|.RR.....|..RR.... A', 'R.......|........|.......R A', 'RRRR....|........|....RRRR R'] });
room(15, { name: 'Summit Gate', ex: 'NWS', b: 'P', en: [T_SHD, T_HND, 4], lock: [L_SEAL, 6, 'N'], rows: [
  'PPPPPPPP|PPPPP...|PPPPPPPP P', 'PPPPPP..|...P....|..PPPPPP P', 'PP......|...P....|......PP R', '........|........|......PP R',
  '........|........|......PP R', 'PP......|........|......PP R', 'PPP.....|........|.....PPP P', 'PPPPP...|........|...PPPPP P'] });
room(16, { name: 'Sunken Fen', ex: 'NES', b: 'M', en: [T_SHD, T_WSP, 4], rows: [
  'MMMMMMMM|MMMMM...|MMMMMMMM M', 'MM......|....M...|......MM M', 'MM..WWWW|WW......|WWWW.... W', 'M.......|........|........ M',
  'M.......|........|........ M', 'MM..WWWW|WW......|WWWW..MM W', 'MM......|........|......MM M', 'MMMMM...|........|...MMMMM M'] });
room(17, { name: 'Reedfen', ex: 'NWES', b: 'M', en: [T_ASH, T_SHD, 3], rows: [
  'MMMMM...|........|...MMMMM M', 'M...M...|..M.....|...M...M M', '........|.....M..|........ M', '..M.....|........|....M... M',
  '........|...M....|........ M', 'M...M...|........|..M....M M', 'MM......|..M.....|......MM M', 'MMMMM...|........|...MMMMM M'] });
room(18, { name: 'Mirror Lake South', ex: 'NWES', b: 'T', en: [T_WSP, T_WSP, 2], rows: [
  'TTTT....|........|....TTTT T', 'TT......|........|......TT T', 'WWWW....|..WWWWWW|....WWWW W', '........|........|........ A',
  '........|........|........ A', 'WWWWWW..|........|..WWWWWW W', 'TT......|........|......TT T', 'TTTT....|........|....TTTT T'] });
room(19, { name: 'Crossroads', ex: 'NWES', b: 'T', en: [T_ASH, T_ASH, 2], rows: [
  'TTTTT...|........|...TTTTT T', 'TTT.....|........|.....TTT T', 'T.......|..R.....|.......T T', '........|........|........ A',
  '........|........|........ A', 'T.......|..R.....|.......T T', 'TTT.....|........|.....TTT T', 'TTTTT...|........|...TTTTT T'] });
room(20, { name: 'Emberhome', ex: 'NWES', b: 'T', rows: [
  'TTTT....|........|....TTTT T', 'TT......|...TT...|......TT T', 'T.......|........|.......T A', '........|.....A..|........ A',
  '........|.....A..|........ A', 'T.......|........|.......T A', 'TT......|...TT...|......TT T', 'TTTT....|........|....TTTT T'] });
room(21, { name: 'East Field', ex: 'NWES', b: 'T', en: [T_ASH, T_ASH, 3], rows: [
  'TTTTT...|........|...TTTTT T', 'T.......|........|.......T T', '...TT...|....T...|.TT..... A', '........|........|........ A',
  '........|........|........ A', '..TT....|....T...|...TT... A', 'T.......|........|.......T T', 'TTTTT...|........|...TTTTT T'] });
room(22, { name: 'Thornwood', ex: 'NWES', b: 'H', en: [T_HND, T_HND, 3], rows: [
  'HHHHH...|........|...HHHHH H', 'HH..HH..|..HH....|..HH..HH H', 'H.......|........|.......H H', '...HH...|.....H..|...HH... A',
  '........|.....H..|........ A', 'H.......|........|.......H H', 'HH..HH..|..HH....|..HH..HH H', 'HHHHH...|........|...HHHHH H'] });
room(23, { name: 'Thornwood Edge', ex: 'NW', b: 'H', en: [T_HND, T_WSP, 4], rows: [
  'HHHHH...|........|...HHHHH H', 'H.......|........|.....HHH H', '..HH....|...HH...|......HH H', '........|........|.......H A',
  '........|........|.......H A', '..HH....|...HH...|......HH H', 'H.......|........|.....HHH H', 'HHHHHHHH|HHHHHHHH|HHHHHHHH H'] });
room(24, { name: 'Marsh Hollow', ex: 'NE', b: 'M', en: [T_WSP, T_SHD, 3], rows: [
  'MMMMM...|........|...MMMMM M', 'M.......|........|.......M M', 'M..WWWWW|WW......|WWWWW... W', 'M.......|........|........ M',
  'M.......|........|........ M', 'M..WWWWW|WWWWWW..|WWWWW..M W', 'MM......|........|......MM M', 'MMMMMMMM|MMMMMMMM|MMMMMMMM M'] });
room(25, { name: 'Black Marsh', ex: 'NWE', b: 'M', en: [T_ASH, T_WSP, 3], rows: [
  'MMMMM...|........|...MMMMM M', 'MM......|........|......MM M', '...WWW..|..WW....|..WWW... W', '........|........|........ M',
  '........|........|........ M', '..WWWW..|....WW..|..WWWW.. W', 'MM......|........|......MM M', 'MMMMMMMM|MMMMMMMM|MMMMMMMM M'] });
room(26, { name: 'River Ford', ex: 'NWE', b: 'T', en: [T_WSP, T_ASH, 3], rows: [
  'TTTTT...|........|...TTTTT T', 'TT......|........|......TT T', '..WWWWWW|WWWW....|WWWWWW.. W', '........|........|........ W',
  '........|........|........ W', '..WWWWWW|WWWW....|WWWWWW.. W', 'TT......|........|......TT T', 'TTTTTTTT|TTTTTTTT|TTTTTTTT T'] });
room(27, { name: 'Old Bridge', ex: 'NWE', b: 'T', en: [T_ASH, T_ASH, 2], rows: [
  'TTTTT...|........|...TTTTT T', 'T.......|........|.......T T', 'WWWWWWWW|WWWWW...|WWWWWWWW W', '........|........|........ R',
  '........|........|........ R', 'WWWWWWWW|WWWWW...|WWWWWWWW W', 'T.......|........|.......T T', 'TTTTTTTT|TTTTTTTT|TTTTTTTT T'] });
room(28, { name: 'South Field', ex: 'NWE', b: 'T', en: [T_ASH, T_HND, 3], rows: [
  'TTTTT...|........|...TTTTT T', 'T.......|........|.......T T', '..A.....|...A....|.....A.. A', '........|........|........ A',
  '........|........|........ A', '....A...|.A......|...A.... A', 'T.......|........|.......T T', 'TTTTTTTT|TTTTTTTT|TTTTTTTT T'] });
room(29, { name: 'Lantern Graves', ex: 'NWE', b: 'T', en: [T_SHD, T_ASH, 4], item: [I_KEY, 1, 76, 36, 1], rows: [
  'TTTTT...|........|...TTTTT T', 'T.......|........|.......T T', '..G..G..|.G..G...|..G..G.. G', '........|........|........ A',
  '........|........|........ A', '..G..G..|.G..G...|..G..G.. G', 'T.......|........|.......T T', 'TTTTTTTT|TTTTTTTT|TTTTTTTT T'] });
room(30, { name: 'Deepwood', ex: 'NWE', b: 'T', en: [T_HND, T_SHD, 4], lock: [L_SECRET, 7, 'E'], rows: [
  'TTTTT...|........|...TTTTT T', 'TT..T...|..T.....|...T.TTT T', 'T.......|.....T..|......TT T', '...T....|........|........ T',
  '........|...T....|........ T', 'T...T...|........|......TT T', 'TT......|..T.....|...T.TTT T', 'TTTTTTTT|TTTTTTTT|TTTTTTTT T'] });
room(31, { name: 'Hidden Grove', ex: 'W', b: 'T', item: [I_CONT, 7, 76, 28, 0], rows: [
  'TTTTTTTT|TTTTTTTT|TTTTTTTT T', 'TTT.....|........|.....TTT T', 'TT......|..T..T..|......TT T', '........|........|.......T A',
  '........|........|.......T A', 'TT......|..T..T..|......TT T', 'TTT.....|........|.....TTT T', 'TTTTTTTT|TTTTTTTT|TTTTTTTT T'] });

// ---------------- Dungeon 1: the Ember Barrow (32..38) ----------------
room(32, { name: 'Barrow Gate', ex: 'NS', b: 'B', attr: A_DUNG, rows: [
  'BBBBBBBB|BBBBB...|BBBBBBBB B', 'BB......|........|......BB B', 'B..BB...|........|...BB..B L', 'B.......|..B.....|.......B B',
  'B.......|..B.....|.......B B', 'B..BB...|........|...BB..B L', 'BB......|........|......BB B', 'BBBBBB..|........|..BBBBBB B'] });
room(33, { name: 'Hall of Ash', ex: 'NSWE', b: 'B', attr: A_DUNG | A_DARK, en: [T_ASH, T_HND, 3], lock: [L_KEY, 2, 'N'], rows: [
  'BBBBBBBB|BBBBB...|BBBBBBBB B', 'B.......|........|.......B B', 'B..BB...|..BB....|...BB..B B', '........|........|........ B',
  '........|........|........ B', 'B..BB...|..BB....|...BB..B B', 'B.......|........|.......B B', 'BBBBBBBB|BBBBB...|BBBBBBBB B'] });
room(34, { name: 'West Crypt', ex: 'E', b: 'B', attr: A_DUNG | A_DARK, en: [T_HND, T_ASH, 4], item: [I_KEY, 3, 40, 28, 1], rows: [
  'BBBBBBBB|BBBBBBBB|BBBBBBBB B', 'B.......|........|.......B B', 'B.BBBB..|.BB..BB.|..BBBB.. B', 'B.......|........|........ B',
  'B.......|........|........ B', 'B.BBBB..|.BB..BB.|..BBBB.. B', 'B.......|........|.......B B', 'BBBBBBBB|BBBBBBBB|BBBBBBBB B'] });
room(35, { name: 'East Crypt', ex: 'NW', b: 'B', attr: A_DUNG | A_DARK, en: [T_WSP, T_ASH, 3], rows: [
  'BBBBBBBB|BBBBB...|BBBBBBBB B', 'B.......|...B....|.......B B', 'B..B....|...B....|....B..B B', '........|........|.......B B',
  '........|........|.......B B', 'B..B....|BB......|....B..B B', 'B.......|........|.......B B', 'BBBBBBBB|BBBBBBBB|BBBBBBBB B'] });
room(36, { name: 'Antechamber', ex: 'NS', b: 'B', attr: A_DUNG | A_DARK, en: [T_HND, T_HND, 4], lock: [L_KEY, 3, 'N'], rows: [
  'BBBBBBBB|BBBBB...|BBBBBBBB B', 'BB......|........|......BB B', 'B...BB..|........|..BB...B L', 'B.......|..BB....|.......B B',
  'B.......|..BB....|.......B B', 'B...BB..|........|..BB...B L', 'BB......|........|......BB B', 'BBBBBBBB|BBBBB...|BBBBBBBB B'] });
room(37, { name: 'Bone Gallery', ex: 'S', b: 'B', attr: A_DUNG | A_DARK, en: [T_WSP, T_HND, 4], item: [I_KEY, 4, 76, 16, 1], rows: [
  'BBBBBBBB|BBBBBBBB|BBBBBBBB B', 'B.......|........|.......B B', 'B.B.B.B.|..B.B...|.B.B.B.B B', 'B.......|........|.......B B',
  'B.......|........|.......B B', 'B.B.B.B.|..B.B...|.B.B.B.B B', 'B.......|........|.......B B', 'BBBBBBBB|BBBBB...|BBBBBBBB B'] });
room(38, { name: 'Warden Hall', ex: 'S', b: 'L', attr: A_DUNG | A_DARK | A_BOSS, en: [T_WAR, 0, 1], rows: [
  'LLLLLLLL|LLLLLLLL|LLLLLLLL L', 'L.......|........|.......L B', 'L.......|........|.......L B', 'L.......|........|.......L B',
  'L.......|........|.......L B', 'L.......|........|.......L B', 'L.......|........|.......L B', 'LLLLLLLL|LLLLL...|LLLLLLLL L'] });
// ---------------- Dungeon 2: the Drowned Chapel (40..47) ----------------
room(40, { name: 'Chapel Steps', ex: 'NS', b: 'S', attr: A_DUNG, rows: [
  'SSSSSSSS|SSSSS...|SSSSSSSS S', 'SS......|........|......SS S', 'S.S.S...|........|...S.S.S W', 'S.......|...S....|.......S S',
  'S.......|...S....|.......S S', 'S.S.S...|........|...S.S.S W', 'SS......|........|......SS S', 'SSSSSS..|........|..SSSSSS S'] });
room(41, { name: 'Drowned Nave', ex: 'NSWE', b: 'S', attr: A_DUNG | A_DARK, en: [T_SHD, T_ASH, 4], lock: [L_KEY, 4, 'N'], rows: [
  'SSSSSSSS|SSSSS...|SSSSSSSS S', 'S.......|........|.......S S', 'S.S..S..|.S......|..S..S.S S', '........|........|........ S',
  '........|........|........ S', 'S.S..S..|.S......|..S..S.S S', 'S.......|........|.......S S', 'SSSSSSSS|SSSSS...|SSSSSSSS S'] });
room(42, { name: 'West Aisle', ex: 'NE', b: 'S', attr: A_DUNG | A_DARK, en: [T_SHD, T_WSP, 4], rows: [
  'SSSSSSSS|SSSSS...|SSSSSSSS S', 'S.......|........|.......S S', 'S.WWWW..|..WW....|..WWWW.. W', 'S.......|........|........ S',
  'S.......|........|........ S', 'S.WWWW..|..WW....|..WWWW.. W', 'S.......|........|.......S S', 'SSSSSSSS|SSSSSSSS|SSSSSSSS S'] });
room(43, { name: 'East Aisle', ex: 'NW', b: 'S', attr: A_DUNG | A_DARK, en: [T_WSP, T_HND, 4], rows: [
  'SSSSSSSS|SSSSS...|SSSSSSSS S', 'S.......|........|.......S S', 'S..SS...|...S....|...SS..S S', '........|........|.......S S',
  '........|........|.......S S', 'S..SS...|...S....|...SS..S S', 'S.......|........|.......S S', 'SSSSSSSS|SSSSSSSS|SSSSSSSS S'] });
room(44, { name: 'Choir of Shades', ex: 'NS', b: 'S', attr: A_DUNG | A_DARK, en: [T_HND, T_SHD, 5], lock: [L_KEY, 5, 'N'], rows: [
  'SSSSSSSS|SSSSS...|SSSSSSSS S', 'S.......|........|.......S S', 'S.SS.SS.|.SS.....|.SS.SS.S S', 'S.......|........|.......S S',
  'S.......|........|.......S S', 'S.SS.SS.|.SS.....|.SS.SS.S S', 'S.......|........|.......S S', 'SSSSSSSS|SSSSS...|SSSSSSSS S'] });
room(45, { name: 'Flooded Crypt', ex: 'S', b: 'S', attr: A_DUNG | A_DARK, en: [T_SHD, T_SHD, 4], item: [I_KEY, 5, 76, 20, 1], rows: [
  'SSSSSSSS|SSSSSSSS|SSSSSSSS S', 'S.......|........|.......S S', 'S..WWWWW|WW......|WWWWW..S W', 'S.......|........|.......S S',
  'S.......|........|.......S S', 'S..WWWWW|WW......|WWWWW..S W', 'S.......|........|.......S S', 'SSSSSSSS|SSSSS...|SSSSSSSS S'] });
room(46, { name: 'Reliquary', ex: 'S', b: 'S', attr: A_DUNG | A_DARK, en: [T_SHD, T_WSP, 5], item: [I_KEY, 6, 76, 20, 1], rows: [
  'SSSSSSSS|SSSSSSSS|SSSSSSSS S', 'S.......|........|.......S S', 'S.S.S.S.|........|.S.S.S.S S', 'S.......|...SS...|.......S S',
  'S.......|...SS...|.......S S', 'S.S.S.S.|........|.S.S.S.S S', 'S.......|........|.......S S', 'SSSSSSSS|SSSSS...|SSSSSSSS S'] });
room(47, { name: 'Sanctum', ex: 'S', b: 'W', attr: A_DUNG | A_DARK | A_BOSS, en: [T_MOT, 0, 1], rows: [
  'WWWWWWWW|WWWWWWWW|WWWWWWWW W', 'W.......|........|.......W S', 'W.......|........|.......W S', 'W.......|........|.......W S',
  'W.......|........|.......W S', 'W.......|........|.......W S', 'W.......|........|.......W S', 'WWWWWWWW|WWWWW...|WWWWWWWW W'] });

// explicit neighbours (N,S,W,E); overworld grid neighbours are derived from exits
const LINK = {
  12: { N: 32 }, 32: { S: 12, N: 33 }, 33: { S: 32, N: 36, W: 34, E: 35 }, 34: { E: 33 }, 35: { W: 33, N: 37 },
  37: { S: 35 }, 36: { S: 33, N: 38 }, 38: { S: 36 },
  16: { N: 40 }, 40: { S: 16, N: 41 }, 41: { S: 40, N: 44, W: 42, E: 43 }, 42: { E: 41, N: 45 }, 45: { S: 42 },
  43: { W: 41, N: 46 }, 46: { S: 43 }, 44: { S: 41, N: 47 }, 47: { S: 44 },
};
const NROOMS = 48;
const DIRS = ['N', 'S', 'W', 'E'];
const rowDict = new Map(); const rowList = [];
function rowId(r) { const k = r.join(','); if (!rowDict.has(k)) { rowDict.set(k, rowList.length); rowList.push(r); } return rowDict.get(k); }
// 40-column bit row → [PF0, PF1L, PF2, PF1R] (reflected playfield)
function encodeRow(cols) {
  let pf0 = 0, pf1 = 0, pf2 = 0, pf1r = 0;
  for (let c = 0; c < 4; c++) if (cols[c]) pf0 |= 0x10 << c;
  for (let c = 4; c < 12; c++) if (cols[c]) pf1 |= 0x80 >> (c - 4);
  for (let c = 12; c < 20; c++) if (cols[c]) pf2 |= 1 << (c - 12);
  for (let c = 28; c < 36; c++) if (cols[c]) pf1r |= 1 << (c - 28);
  // checks: mirrored parts
  for (let c = 0; c < 4; c++) if (!!cols[c] !== !!cols[39 - c]) throw new Error('PF0 not symmetric');
  for (let c = 12; c < 20; c++) if (!!cols[c] !== !!cols[39 - c]) throw new Error('PF2 not symmetric');
  return [pf0, pf1, pf2, pf1r];
}
const R = { rows: [], mats: [], N: [], S: [], W: [], E: [], attr: [], enA: [], enB: [], enN: [], item: [], itemId: [], itemX: [], itemY: [], lock: [], lockId: [], names: [] };
const doorBands = [4, 5];
for (let id = 0; id < NROOMS; id++) {
  const rm = ROOMS[id];
  if (!rm) { for (const k of Object.keys(R)) R[k].push(k === 'rows' || k === 'mats' ? new Array(10).fill(0) : (['N', 'S', 'W', 'E'].includes(k) ? 255 : 0)); R.names[id] = ''; continue; }
  const ex = rm.ex;
  const nb = {};
  for (const d of DIRS) if (ex.includes(d)) {
    if (LINK[id] && LINK[id][d] !== undefined) nb[d] = LINK[id][d];
    else if (id < 32) nb[d] = { N: id - 8, S: id + 8, W: id - 1, E: id + 1 }[d];
  }
  // full 40x10 grid
  const grid = [];
  const side = ex.includes('W') || ex.includes('E');
  for (let b = 0; b < 10; b++) {
    const cols = new Array(40).fill(1);
    if (b === 0 || b === 9) {
      const d = b === 0 ? 'N' : 'S';
      if (ex.includes(d)) for (let c = 17; c <= 22; c++) cols[c] = 0;
    } else {
      const src = rm.rows[b - 1].split(' ')[0].split('|');
      if (src.length !== 3 || src.some(s => s.length !== 8)) throw new Error(`room ${id} row ${b} bad: ${rm.rows[b - 1]}`);
      const [l, c, r] = src;
      const line = l + c + [...c].reverse().join('') + r;
      for (let i = 0; i < 32; i++) cols[4 + i] = line[i] === '.' ? 0 : 1;
      if (side && doorBands.includes(b)) {
        for (let k = 0; k < 4; k++) { cols[k] = 0; cols[39 - k] = 0; }
        cols[4] = ex.includes('W') ? 0 : 1;
        cols[35] = ex.includes('E') ? 0 : 1;
      }
    }
    grid.push(cols);
  }
  // sanity: doors open into the room
  if (ex.includes('W') && (grid[4][5] || grid[5][5])) console.warn(`room ${id}: west door blocked inside`);
  if (ex.includes('E') && (grid[4][34] || grid[5][34])) console.warn(`room ${id}: east door blocked inside`);
  if (ex.includes('N') && grid[1].slice(17, 23).some(v => v)) console.warn(`room ${id}: north door blocked inside`);
  if (ex.includes('S') && grid[8].slice(17, 23).some(v => v)) console.warn(`room ${id}: south door blocked inside`);
  R.rows.push(grid.map(cols => rowId(encodeRow(cols))));
  const mats = [rm.b, ...rm.rows.map(s => s.split(' ')[1]), rm.b].map(m => { const i = matKeys.indexOf(m); if (i < 0) throw new Error('bad material ' + m); return i; });
  R.mats.push(mats);
  for (const d of DIRS) R[d].push(nb[d] ?? 255);
  R.attr.push(rm.attr || 0);
  const en = rm.en || [0, 0, 0];
  R.enA.push(en[0]); R.enB.push(en[1] || en[0]); R.enN.push(en[2]);
  const it = rm.item || [0, 0, 0, 0, 0];
  R.item.push(it[0] | (it[4] ? 0x80 : 0)); R.itemId.push(it[1]); R.itemX.push(it[2]); R.itemY.push(it[3]);
  const lk = rm.lock || [0, 0, 'N'];
  R.lock.push(lk[0] ? (lk[0] << 6) | (DIRS.indexOf(lk[2]) << 4) | 0 : 0); R.lockId.push(lk[1]);
  R.names[id] = rm.name;
  if (rm.item) {   // the item must sit on open floor
    const [kind, , ix, iy] = rm.item; const H = OBJ[TYPES[kind][0]][0].length;
    for (let y = iy; y < iy + H; y++) for (let x = ix; x < ix + 8; x++) if (grid[y >> 3][x >> 2]) { console.warn(`room ${id}: item overlaps wall at ${x},${y}`); y = 99; break; }
  }
}
// verify links are reciprocal (except secret/seal one-way knowledge)
for (let id = 0; id < NROOMS; id++) for (const [d, o] of [['N', 'S'], ['S', 'N'], ['W', 'E'], ['E', 'W']]) {
  const n = R[d][id]; if (n === 255) continue;
  if (R[o][n] !== id) console.warn(`link ${id} ${d}->${n} not reciprocal (${n}.${o}=${R[o][n]})`);
}
if (rowList.length > 255) throw new Error('too many rows');

// ============================================================================================
// MUSIC — note names → (AUDC, AUDF). Two instruments: lead (AUDC 4/12) and bass (AUDC 6/12).
// ============================================================================================
const NOTE_NAMES = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const freqOf = n => { const m = n.match(/^([A-G]#?)(\d)$/); return 440 * Math.pow(2, (NOTE_NAMES[m[1]] + 12 * (+m[2] + 1) - 69) / 12); };
const WAVES = { 4: 15720, 12: 5240, 6: 31440 / 31, 1: 31440 / 15 };
function bestNote(f, wavs) {
  let best = null;
  for (const c of wavs) for (let F = 0; F < 32; F++) {
    const fr = WAVES[c] / (F + 1); const err = Math.abs(1200 * Math.log2(fr / f));
    if (!best || err < best.err) best = { c, F, err };
  }
  return best;
}
const noteTab = [[0, 0]]; const noteMap = new Map();
function noteIdx(name, inst) {
  const key = name + inst; if (noteMap.has(key)) return noteMap.get(key);
  const b = bestNote(freqOf(name), inst === 'L' ? [4, 12] : [6, 12, 1]);
  if (b.err > 45) console.warn(`note ${name}/${inst} off by ${b.err.toFixed(0)} cents`);
  noteTab.push([b.c, b.F]); noteMap.set(key, noteTab.length - 1); return noteTab.length - 1;
}
// track notation: "A4/8 C5/8 -/16 ..." (- rest); trailing "|" loops, "." ends
function track(src, inst) {
  const out = []; const toks = src.trim().split(/\s+/);
  for (const t of toks) {
    if (t === '|') { out.push(255); return out; }
    if (t === '.') { out.push(254); return out; }
    const [n, d] = t.split('/');
    out.push(n === '-' ? 0 : noteIdx(n, inst), +d);
  }
  out.push(255); return out;
}
const rep = (s, n) => Array(n).fill(s).join(' ');
const SONGS = {
  title: [
    'A4/24 C5/12 B4/12 A4/24 E4/24 F4/24 G4/12 F4/12 E4/48 A4/24 C5/12 D5/12 E5/24 D5/12 C5/12 B4/24 G4/24 A4/48 -/24 |',
    rep('A2/24 A2/24 E2/24 E2/24', 2) + ' ' + rep('F2/24 F2/24 G2/24 G2/24', 1) + ' A2/24 A2/24 E2/24 E2/24 A2/24 A2/24 A2/24 -/24 |'],
  over: [
    'E4/8 E4/8 A4/16 B4/8 C5/8 D5/16 E5/16 D5/8 C5/8 B4/16 G4/16 A4/24 -/8 E4/8 E4/8 A4/16 B4/8 C5/8 D5/16 G5/16 E5/8 D5/8 E5/32 -/16 ' +
    'C5/8 D5/8 E5/16 C5/16 D5/8 C5/8 B4/16 G4/16 A4/8 B4/8 C5/16 A4/16 B4/8 A4/8 G4/16 E4/16 F4/16 G4/16 A4/16 B4/16 A4/32 -/16 |',
    rep('A2/16 E3/16', 4) + ' ' + rep('F2/16 C3/16', 2) + ' ' + rep('G2/16 D3/16', 2) + ' ' + rep('A2/16 E3/16', 4) + ' ' +
    rep('F2/16 C3/16', 2) + ' ' + rep('G2/16 D3/16', 2) + ' ' + rep('E2/16 B2/16', 2) + ' ' + rep('A2/16 E3/16', 2) + ' |'],
  dung: [
    '-/32 E4/16 -/16 F4/16 E4/16 -/32 C4/16 -/16 B3/16 C4/16 -/32 E4/16 G4/16 F4/32 E4/32 D4/48 -/16 |',
    rep('A2/16 -/16 A2/16 -/16', 2) + ' ' + rep('F2/16 -/16 F2/16 -/16', 1) + ' ' + rep('E2/16 -/16 E2/16 -/16', 1) + ' |'],
  boss: [
    'E4/6 E4/6 G4/6 E4/6 A4/6 G4/6 E4/6 D4/6 E4/6 E4/6 G4/6 E4/6 B4/6 A4/6 G4/6 A4/6 ' +
    'C5/12 B4/12 A4/12 G4/12 F4/12 G4/12 E4/24 |',
    rep('E2/6 E2/6 E3/6 E2/6', 4) + ' ' + rep('C3/6 C3/6 C2/6 C3/6', 1) + ' ' + rep('D3/6 D3/6 D2/6 D3/6', 1) + ' ' + rep('E2/6 E3/6', 2) + ' |'],
  ending: [
    'A4/12 C5/12 E5/12 A5/24 G5/12 E5/12 C5/12 D5/24 E5/36 -/12 F5/12 E5/12 D5/12 C5/12 D5/12 E5/12 C5/24 A4/12 B4/12 C5/48 -/24 ' +
    'E5/12 D5/12 C5/12 B4/12 A4/12 B4/12 C5/12 E5/12 A5/48 -/48 |',
    rep('A2/12 E3/12', 4) + ' ' + rep('F2/12 C3/12', 4) + ' ' + rep('G2/12 D3/12', 4) + ' ' + rep('A2/12 E3/12', 4) + ' ' +
    rep('F2/12 C3/12', 2) + ' ' + rep('G2/12 D3/12', 2) + ' ' + rep('A2/12 E3/12', 4) + ' |'],
  death: ['E5/10 D5/10 C5/10 B4/10 A4/10 G4/10 F4/10 E4/40 .', 'A2/20 G2/20 F2/20 E2/40 .'],
  beacon: ['A4/6 C5/6 E5/6 A5/12 E5/6 A5/6 C5/6 E5/30 -/30 .', 'A2/24 E3/24 A2/40 .'],
};
const songOrder = ['title', 'over', 'dung', 'boss', 'ending', 'death', 'beacon'];
const songData = songOrder.map(k => [track(SONGS[k][0], 'L'), track(SONGS[k][1], 'B')]);

// SFX: frames of [AUDC, AUDF, AUDV] (each step lasts 1 frame), 0-terminated
const SFX = {
  sword: [[8, 4, 6], [8, 3, 6], [8, 2, 5], [8, 2, 3], [8, 1, 2]],
  hit: [[3, 12, 10], [3, 14, 9], [3, 16, 7], [3, 20, 5], [3, 24, 3]],
  hurt: [[6, 6, 12], [6, 8, 11], [6, 10, 9], [6, 12, 8], [6, 14, 6], [6, 16, 4], [6, 18, 2]],
  pick: [[4, 15, 8], [4, 15, 8], [4, 11, 8], [4, 11, 8], [4, 9, 8], [4, 9, 8], [4, 7, 8], [4, 7, 6], [4, 7, 4], [4, 7, 2]],
  door: [[1, 20, 10], [1, 22, 9], [1, 24, 8], [1, 26, 6], [15, 28, 6], [15, 30, 4], [15, 31, 2]],
  secret: [[4, 19, 6], [4, 19, 6], [4, 15, 7], [4, 15, 7], [4, 12, 8], [4, 12, 8], [4, 9, 8], [4, 9, 8], [4, 7, 8], [4, 7, 7], [4, 7, 6], [4, 7, 5], [4, 7, 4], [4, 7, 3], [4, 7, 2]],
  shoot: [[8, 8, 6], [8, 10, 5], [8, 12, 4], [8, 14, 3]],
  kill: [[8, 20, 10], [8, 24, 8], [8, 28, 6], [8, 31, 4], [8, 31, 2]],
  bump: [[6, 28, 6], [6, 30, 4]],
  heart: [[4, 11, 7], [4, 11, 7], [4, 8, 8], [4, 8, 8], [4, 8, 5], [4, 8, 3]],
};
const sfxOrder = ['sword', 'hit', 'hurt', 'pick', 'door', 'secret', 'shoot', 'kill', 'bump', 'heart'];

// ============================================================================================
// FONT (5x7 within 8px) for title/pause/ending text; PF logo
// ============================================================================================
const FONT = {
  A: '.XXX. X...X X...X XXXXX X...X X...X X...X', B: 'XXXX. X...X XXXX. X...X X...X X...X XXXX.', C: '.XXX. X...X X.... X.... X.... X...X .XXX.',
  D: 'XXXX. X...X X...X X...X X...X X...X XXXX.', E: 'XXXXX X.... X.... XXXX. X.... X.... XXXXX', F: 'XXXXX X.... X.... XXXX. X.... X.... X....',
  G: '.XXX. X...X X.... X.XXX X...X X...X .XXXX', H: 'X...X X...X X...X XXXXX X...X X...X X...X', I: 'XXXXX ..X.. ..X.. ..X.. ..X.. ..X.. XXXXX',
  K: 'X...X X..X. X.X.. XX... X.X.. X..X. X...X', L: 'X.... X.... X.... X.... X.... X.... XXXXX', M: 'X...X XX.XX X.X.X X.X.X X...X X...X X...X',
  N: 'X...X XX..X X.X.X X..XX X...X X...X X...X', O: '.XXX. X...X X...X X...X X...X X...X .XXX.', P: 'XXXX. X...X X...X XXXX. X.... X.... X....',
  R: 'XXXX. X...X X...X XXXX. X.X.. X..X. X...X', S: '.XXXX X.... X.... .XXX. ....X ....X XXXX.', T: 'XXXXX ..X.. ..X.. ..X.. ..X.. ..X.. ..X..',
  U: 'X...X X...X X...X X...X X...X X...X .XXX.', V: 'X...X X...X X...X X...X X...X .X.X. ..X..', W: 'X...X X...X X...X X.X.X X.X.X XX.XX X...X',
  Y: 'X...X X...X .X.X. ..X.. ..X.. ..X.. ..X..', ' ': '..... ..... ..... ..... ..... ..... .....', '!': '..X.. ..X.. ..X.. ..X.. ..X.. ..... ..X..',
  '0': '.XXX. X...X X..XX X.X.X XX..X X...X .XXX.', '1': '..X.. .XX.. ..X.. ..X.. ..X.. ..X.. .XXX.', '2': '.XXX. X...X ....X ...X. ..X.. .X... XXXXX',
  '3': 'XXXX. ....X ....X .XXX. ....X ....X XXXX.', '4': '...X. ..XX. .X.X. X..X. XXXXX ...X. ...X.', '5': 'XXXXX X.... XXXX. ....X ....X X...X .XXX.',
  '6': '.XXX. X.... X.... XXXX. X...X X...X .XXX.', ':': '..... ..X.. ..... ..... ..... ..X.. .....', '.': '..... ..... ..... ..... ..... ..... ..X..',
  '-': '..... ..... ..... XXXXX ..... ..... .....', "'": '..X.. ..X.. ..... ..... ..... ..... .....',
};
const TEXTS = {
  press: ['PRESS ', ' FIRE '],
  paused: ['PAUSED'],
  end1: [' THE  ', ' VALE ', 'BURNS ', 'BRIGHT'],
  end2: ['THANKS', ' FOR  ', 'PLAY- ', ' ING! '],
  keys: ['KEYS  '], lit: ['LIT   '],
};
const fontChars = [...new Set(Object.values(TEXTS).flat().join('') + '0123456')];
const LOGO = [  // 40 columns, 7 rows (each drawn 4 lines)
  '..XX...XXX.X..X.X..X..XX..X....XXXX.....',
  '.X..X.X....X..X.X..X.X..X.X....X........',
  '.X..X.X....X..X.X..X.X..X.X....X........',
  '.XXXX..XX..XXXX.X..X.XXXX.X....XXX......',
  '.X..X....X.X..X.X..X.X..X.X....X........',
  '.X..X....X.X..X..XX..X..X.X....X........',
  '.X..X.XXX..X..X..XX..X..X.XXXX.XXXX.....',
];
function logoRow(s) {  // non-reflected 6 regs: PF0L PF1L PF2L PF0R PF1R PF2R
  const c = [...s].map(ch => ch === 'X' ? 1 : 0);
  const enc = (o) => {
    let p0 = 0, p1 = 0, p2 = 0;
    for (let i = 0; i < 4; i++) if (c[o + i]) p0 |= 0x10 << i;
    for (let i = 0; i < 8; i++) if (c[o + 4 + i]) p1 |= 0x80 >> i;
    for (let i = 0; i < 8; i++) if (c[o + 12 + i]) p2 |= 1 << i;
    return [p0, p1, p2];
  };
  return [...enc(0), ...enc(20)];
}
// shift logo right by 2 columns to centre (35 used columns)
const logoData = LOGO.map(s => logoRow(('..' + s).slice(0, 40)));

// ============================================================================================
// EMIT INCLUDES
// ============================================================================================
const lines0 = [], lines1 = [], lines2 = [], lines3 = [], linesC = [], linesP = [], linesT = [];
const LP = s => linesP.push(s), LT = s => linesT.push(s);
const L0 = s => lines0.push(s), L1 = s => lines1.push(s), L2 = s => lines2.push(s), L3 = s => lines3.push(s), LC = s => linesC.push(s);

LC('; generated by build.js — constants');
LC(`NROOMS = ${NROOMS}`);
Object.entries({ T_ASH, T_HND, T_WSP, T_SHD, T_WAR, T_MOT, T_HOL, I_HEART, I_KEY, I_CONT, I_LAMP, I_BCN, A_DARK, A_DUNG, A_BOSS, L_KEY, L_SEAL, L_SECRET })
  .forEach(([k, v]) => LC(`${k} = ${v}`));
LC(`I_BCNLIT = 13`); LC(`T_POOF = 14`);
sfxOrder.forEach((k, i) => LC(`SFX_${k.toUpperCase()} = ${i + 1}`));
songOrder.forEach((k, i) => LC(`SONG_${k.toUpperCase()} = ${i}`));
animMats.forEach((m, i) => LC(`MAT_ANIM${i} = ${m}`));
LC(`NANIM = ${animMats.length}`);

// ---- bank 0: kernel graphics ----
L0('; generated by build.js — bank 0 graphics');
// chain: Z80, hero frames and falloff sections separated by 80 zero bytes
const chain = [];
const GAP = 80;
const heroSpr = heroOrder.map(k => sprite(HERO[k], P));
const fallKeys = Object.keys(FALL);
L0('    align 256');
L0('Chain');
L0(`    ds ${GAP},0`);
const heroLabels = [];
heroOrder.forEach((k, i) => {
  const s = heroSpr[i];
  L0(`HG_${k}`); L0(bytes([...s.g].reverse())); L0(`    ds ${GAP},0`);
  heroLabels.push(k);
  if (i < fallKeys.length) {
    const f = FALL[fallKeys[i]]; const r = (f.length - 1) / 2;
    L0(`FA_${fallKeys[i]}`); L0(bytes(f)); L0(`FC_${fallKeys[i]} = FA_${fallKeys[i]}+${r}`); L0(`    ds ${GAP},0`);
  }
});
L0('ZeroGap = Chain+8');
// hero colours
heroOrder.forEach((k, i) => { L0(`HC_${k}`); L0(bytes([...heroSpr[i].c].reverse())); });
// object sprites (compact)
const objNames = Object.keys(OBJ);
const objSpr = {};
for (const k of objNames) objSpr[k] = sprite(OBJ[k][0], OBJ[k][1]);
for (const k of objNames) { L0(`OG_${k}`); L0(bytes([...objSpr[k].g].reverse())); }
for (const k of objNames) { L0(`OC_${k}`); L0(bytes([...objSpr[k].c].reverse())); }
// flash colours (hurt) — long enough for the tallest object
L0('FlashCol'); L0(bytes(new Array(16).fill(0).map((_, i) => (i & 1) ? 0x0e : 0x46)));
// background tables
for (const [k, t] of Object.entries(BG)) { L0(`BG_${k}`); L0(bytes(t)); }
// band lookup by y (1..80): band 0 at top; y=0 → $FF
L0('    align 256');
L0('BandOf');
L0(bytes([0xff, ...Array.from({ length: 80 }, (_, i) => 9 - (i >> 3))]));
// HUD glyphs (each 10 bytes, bottom-up: row index 9..0 drawn top..bottom via dey)
L0('    align 256');
L0('Glyphs');
glyphOrder.forEach(k => {
  const s = sprite(GLYPH[k].map(r => r.padEnd(8, '.')), { X: 1 });
  const rows = []; for (const v of s.g) { rows.push(v, v); }
  L0(`GL_${k}`); L0(bytes(rows.reverse()));
});
L0(`HudCol1`); L0(bytes([0x42, 0x44, 0x44, 0x46, 0x46, 0x48, 0x48, 0x4a, 0x4a, 0x4c].reverse()));
L0(`HudCol2`); L0(bytes([0x16, 0x18, 0x18, 0x1a, 0x1a, 0x1c, 0x1c, 0x1e, 0x1e, 0x1e].reverse()));

// ---- bank 1: rooms (rows + materials) ----
L1('; generated by build.js — bank 1 world');
['PF0', 'PF1L', 'PF2', 'PF1R'].forEach((n, j) => { L1(`Row${n}`); L1(bytes(rowList.map(r => r[j]))); });
for (let b = 0; b < 10; b++) { L1(`RoomRow${b}`); L1(bytes(R.rows.map(r => r[b]))); }
for (let b = 0; b < 10; b++) { L1(`RoomMat${b}`); L1(bytes(R.mats.map(r => r[b]))); }
L1('MatGrad'); L1(bytes(matGrad));
L1('RoomAttrB1'); L1(bytes(R.attr));
L1('RoomLockB1'); L1(bytes(R.lock));
L1('RoomLockIdB1'); L1(bytes(R.lockId));

// ---- bank 2: room headers + sprite frame tables ----
L2('; generated by build.js — bank 2 tables');
for (const d of DIRS) { L2(`Room${d}`); L2(bytes(R[d])); }
L2('RoomAttr'); L2(bytes(R.attr));
L2('RoomEnA'); L2(bytes(R.enA)); L2('RoomEnB'); L2(bytes(R.enB)); L2('RoomEnN'); L2(bytes(R.enN));
L2('RoomItem'); L2(bytes(R.item)); L2('RoomItemId'); L2(bytes(R.itemId)); L2('RoomItemX'); L2(bytes(R.itemX)); L2('RoomItemY'); L2(bytes(R.itemY));
L2('RoomLock'); L2(bytes(R.lock)); L2('RoomLockId'); L2(bytes(R.lockId));
LP('HFLo'); LP('    .byte ' + heroOrder.map(k => `<HG_${k}`).join(','));
LP('HFHi'); LP('    .byte ' + heroOrder.map(k => `>HG_${k}`).join(','));
LP('HCLo'); LP('    .byte ' + heroOrder.map(k => `<HC_${k}`).join(','));
LP('HCHi'); LP('    .byte ' + heroOrder.map(k => `>HC_${k}`).join(','));
LP('HFH'); LP(bytes(heroSpr.map(s => s.g.length)));
LP('HFOff'); LP(bytes(heroOrder.map(k => heroOff[k] || 0)));
// object frame tables: index = type*2 + anim
const of = TYPES.flatMap(t => [t[0], t[1]]);
LP('OFLo'); LP('    .byte ' + of.map(k => `<OG_${k}`).join(','));
LP('OFHi'); LP('    .byte ' + of.map(k => `>OG_${k}`).join(','));
LP('OCLo'); LP('    .byte ' + of.map(k => `<OC_${k}`).join(','));
LP('OCHi'); LP('    .byte ' + of.map(k => `>OC_${k}`).join(','));
LP('OFH'); LP(bytes(of.map(k => objSpr[k].g.length)));
LP('ONus'); LP(bytes(TYPES.map(t => t[2])));
LP('GLo'); glyphOrder.forEach(k => LP(`GLO_${k} = <GL_${k}`));
LP('GlyphLoTab'); LP('    .byte ' + glyphOrder.map(k => `<GL_${k}`).join(','));
glyphOrder.forEach((k, i) => LP(`GI_${k} = ${i}`));
LP('FallLo'); LP('    .byte ' + fallKeys.map(k => `<FC_${k}`).join(',')); LP('FallHi'); LP('    .byte ' + fallKeys.map(k => `>FC_${k}`).join(','));
fallKeys.forEach((k, i) => LP(`FALL_${k.toUpperCase()} = ${i}`));
LP('BgLo'); LP('    .byte ' + Object.keys(BG).map(k => `<BG_${k}`).join(',')); LP('BgHi'); LP('    .byte ' + Object.keys(BG).map(k => `>BG_${k}`).join(','));

L2('OFHL'); L2(bytes(of.map(k => objSpr[k].g.length)));
L2('ONusL'); L2(bytes(TYPES.map(t => t[2])));
// collision column lookup (40 playfield columns → SC table offset + bit)
const colOff = [], colMask = [];
for (let c = 0; c < 40; c++) {
  if (c < 4) { colOff.push(0); colMask.push(0x10 << c); }
  else if (c < 12) { colOff.push(10); colMask.push(0x80 >> (c - 4)); }
  else if (c < 20) { colOff.push(20); colMask.push(1 << (c - 12)); }
  else if (c < 28) { colOff.push(20); colMask.push(1 << (27 - c)); }
  else if (c < 36) { colOff.push(30); colMask.push(1 << (c - 28)); }
  else { colOff.push(0); colMask.push(0x10 << (39 - c)); }
}
L2('ColOff'); L2(bytes(colOff)); L2('ColMask'); L2(bytes(colMask));
fs.writeFileSync(path.join(DIR, 'gen_b6.inc'), ['ColOff6', bytes(colOff), 'ColMask6', bytes(colMask), 'OFH6', bytes(of.map(k => objSpr[k].g.length))].join('\n') + '\n');
L1('RoomMatLo'); L1('    .byte ' + Array.from({ length: 10 }, (_, b) => `<RoomMat${b}`).join(','));
L1('RoomMatHi'); L1('    .byte ' + Array.from({ length: 10 }, (_, b) => `>RoomMat${b}`).join(','));
L1('AnimMat'); L1(bytes(matKeys.map(k => MAT[k].anim ? 1 : 0)));

// ---- bank 3: music, font, logo, text ----
L3('; generated by build.js — bank 3 music + text');
L3('NoteC'); L3(bytes(noteTab.map(n => n[0]))); L3('NoteF'); L3(bytes(noteTab.map(n => n[1])));
songData.forEach((s, i) => { L3(`Song${i}a`); L3(bytes(s[0])); L3(`Song${i}b`); L3(bytes(s[1])); });
L3('SongLoA'); L3('    .byte ' + songData.map((_, i) => `<Song${i}a`).join(','));
L3('SongHiA'); L3('    .byte ' + songData.map((_, i) => `>Song${i}a`).join(','));
L3('SongLoB'); L3('    .byte ' + songData.map((_, i) => `<Song${i}b`).join(','));
L3('SongHiB'); L3('    .byte ' + songData.map((_, i) => `>Song${i}b`).join(','));
const sfxBytes = []; const sfxStart = [];
sfxOrder.forEach(k => { sfxStart.push(sfxBytes.length); for (const [c, f, v] of SFX[k]) sfxBytes.push((c << 4) | v, f); sfxBytes.push(0); });
L3('SfxData'); L3(bytes(sfxBytes)); L3('SfxStart'); L3(bytes([0, ...sfxStart]));
// font: each char 7 rows drawn 2 lines each (14 bytes, bottom-up); glyphs never straddle a page
LT('    align 256');
LT('Font');
{ let off = 0;
  fontChars.forEach((ch, i) => {
    if ((off & 255) + 14 > 256) { const pad = 256 - (off & 255); LT(`    ds ${pad},0`); off += pad; }
    const rows = FONT[ch].split(' ').map(r => '.' + r + '..');
    const g = sprite(rows, { X: 1 }).g; const d = []; for (const v of g) d.push(v, v);
    LT(`FG_${i}`); LT(bytes(d.reverse())); off += 14;
  });
}
LT('FontLo'); LT('    .byte ' + fontChars.map((_, i) => `<FG_${i}`).join(','));
LT('FontHi'); LT('    .byte ' + fontChars.map((_, i) => `>FG_${i}`).join(','));
for (const [k, rows] of Object.entries(TEXTS)) {
  LT(`TX_${k}`);
  for (const r of rows) LT('    .byte ' + [...r.padEnd(6)].map(ch => fontChars.indexOf(ch)).join(','));
}
LT('DigitFN'); LT('    .byte ' + '0123456'.split('').map(ch => fontChars.indexOf(ch)).join(','));
LT('Logo'); ['0L', '1L', '2L', '0R', '1R', '2R'].forEach((n, j) => { LT(`Logo${n}`); LT(bytes([...logoData.map(r => r[j])].reverse())); });
// Wren for the title (side view, large: drawn double width)
const tw = sprite(HERO.side0, P);
LT('TitleWrenG'); LT(bytes([...tw.g].reverse())); LT('TitleWrenC'); LT(bytes([...tw.c].reverse()));
// overworld map colours for the pause screen: per overworld row a colour
LT('SkyGrad'); LT(bytes(Array.from({length:41},(_,y)=>{const p=40-y; return p<8?0x00:p<16?0x50:p<24?0x52:p<30?0x42:p<36?0x44:0x40;})));
{ const H = ['....................', '....................', '..........X.........', '.........XXX........', '.........XXX........', '........XXXXX.......',
    '.XX.....XXXXX.......', 'XXXX...XXXXXXX......', 'XXXXXXXXXXXXXXX..XXX', 'XXXXXXXXXXXXXXXXXXXX', 'XXXXXXXXXXXXXXXXXXXX', 'XXXXXXXXXXXXXXXXXXXX'];
  const p0 = [], p1 = [], p2 = [];
  for (const r of H) { const c = [...r].map(ch => ch === 'X'); let a = 0, b = 0, d = 0;
    for (let i = 0; i < 4; i++) if (c[i]) a |= 0x10 << i; for (let i = 0; i < 8; i++) if (c[4 + i]) b |= 0x80 >> i; for (let i = 0; i < 8; i++) if (c[12 + i]) d |= 1 << i;
    p0.push(a); p1.push(b); p2.push(d); }
  LT('HillPF0'); LT(bytes(p0.reverse())); LT('HillPF1'); LT(bytes(p1.reverse())); LT('HillPF2'); LT(bytes(p2.reverse()));
  const hc = [0x00, 0x60, 0x62, 0x42, 0x44, 0x36, 0x38, 0x2a, 0x2c, 0x1e, 0x1c, 0x1a]; const t = [];
  for (const c of hc) for (let k = 0; k < 4; k++) t.push(c);
  LT('HorizonCol'); LT(bytes(t.reverse())); }
LT('LogoCol'); LT(bytes([0x1e, 0x2e, 0x2c, 0x2a, 0x38, 0x36, 0x34, 0x32].reverse()));
// room names are not shown in-game (kept in README)

fs.writeFileSync(path.join(DIR, 'gen_const.inc'), linesC.join('\n') + '\n');
fs.writeFileSync(path.join(DIR, 'gen_b0.inc'), lines0.join('\n') + '\n');
fs.writeFileSync(path.join(DIR, 'gen_b1.inc'), lines1.join('\n') + '\n');
fs.writeFileSync(path.join(DIR, 'gen_b2.inc'), lines2.join('\n') + '\n');
fs.writeFileSync(path.join(DIR, 'gen_snd.inc'), lines3.join('\n') + '\n');
fs.writeFileSync(path.join(DIR, 'gen_prep.inc'), linesP.join('\n') + '\n');
fs.writeFileSync(path.join(DIR, 'gen_txt.inc'), linesT.join('\n') + '\n');

// export data for meta / docs tools
export const DATA = { HERO, OBJ, P, R, ROOMS, objSpr };
if (process.argv.includes("--map")) { globalThis.__R = R; }

// ---- assemble ----
const src = fs.readFileSync(path.join(DIR, 'ashvale.asm'), 'utf8');
const res = assemble(src, { baseDir: DIR });
for (const e of res.echo) console.log(e);
if (res.bin.length !== 32768) throw new Error('ROM size ' + res.bin.length);
fs.mkdirSync(path.join(ROOT, 'roms'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'roms/ashvale.bin'), res.bin);
if (process.argv.includes('--sym')) fs.writeFileSync(path.join(DIR, 'ashvale.sym'), [...res.symbols].sort((a, b) => a[1] - b[1]).map(([k, v]) => `${v.toString(16).padStart(4, '0')} ${k}`).join('\n') + '\n');
console.log(`roms/ashvale.bin: ${res.bin.length} bytes, ${rowList.length} unique rows, ${noteTab.length} notes`);

// ---- meta.json for the web UI (cast drawn from the real in-game sprites) ----
{
  const { ntscPalette } = await import('../../emu/vcs.js');
  const pal = ntscPalette();
  const hexOf = c => { const v = pal[c >> 1]; return '#' + [v & 255, (v >> 8) & 255, (v >> 16) & 255].map(x => x.toString(16).padStart(2, '0')).join(''); };
  const cast = (name, role, rows, p) => {
    const palette = {}; for (const r of rows) for (const ch of r) if (ch !== '.') palette[ch] = hexOf(p[ch]);
    return { name, role, pixels: rows.map(r => r.padEnd(8, '.')), palette };
  };
  const meta = {
    id: 'ashvale', title: 'ASHVALE', tagline: 'Carry the lantern. Relight the vale.', genre: 'Action RPG', rom: 'roms/ashvale.bin',
    story: 'Ash has buried the vale and the Hollow walks where the beacons once burned. Wren, the last lantern-bearer, must cross the grey country, brave the Ember Barrow and the Drowned Chapel, and carry fire back to all three shrines.',
    controls: [['Joystick', 'Walk (one of four directions)'], ['Fire', 'Swing the sword'], ['Reset', 'Start / restart the game'], ['Select', 'Pause: map of the vale, keys and beacons']],
    theme: { bg: '#100b0a', bg2: '#2b1913', accent: '#ff8a3d', accent2: '#c9a05a', text: '#f3e6d2' },
    characters: [
      cast('Wren', 'the lantern-bearer', HERO.down0, P),
      cast('Hollow Shade', 'drifts through walls', OBJ.shd0[0], OBJ.shd0[1]),
      cast('Cinder Warden', 'keeper of the Ember Barrow', OBJ.war0[0].slice(0, 16), OBJ.war0[1]),
      cast('Beacon', 'one of three shrines to relight', OBJ.bcn1[0], OBJ.bcn1[1]),
    ],
  };
  fs.writeFileSync(path.join(DIR, 'meta.json'), JSON.stringify(meta, null, 1) + '\n');
}
