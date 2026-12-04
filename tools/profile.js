// Frame-timing profiler: finds out WHY a frame is not 262 lines, and WHERE the time went.
//
//   node tools/profile.js roms/x.bin --asm games/x/x.asm [--frames 600] [--input "..."] [--top 8] [--from 0] [--json]
//   (or --sym games/x/x.sym instead of --asm; with neither, addresses are printed raw)
//
// Reports
//  1. Frame structure: for every frame, lines of VSYNC / top VBLANK / visible / bottom (VBLANK→VSYNC),
//     summarised as distributions, plus the worst frames.
//  2. Timer overruns: every RIOT timer period (a TIMxT write until the code first polls INTIM and
//     finds the timer finished) whose code ran past the budget — how many cycles over, which frame,
//     where the code was waiting, and the labels that spent the most cycles in that period.
//  3. Over-long kernel lines (visible area only): 77-151 cycles between two WSYNCs, i.e. a line that
//     ran a little past 76 cycles and silently cost the picture a scanline; with the labels responsible.
// Input syntax is the same as tools/run.js ("60:reset,100-300:right+fire").
import fs from 'node:fs';
import path from 'node:path';
import { VCS } from '../emu/vcs.js';
import { assemble } from './asm.js';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const romPath = args[0];
if (!romPath || romPath.startsWith('--')) { console.error('usage: node tools/profile.js rom.bin --asm src.asm [--frames N] [--input ...]'); process.exit(2); }
const frames = +opt('frames', 600), top = +opt('top', 8), from = +opt('from', 0), asJson = args.includes('--json');

// ---------- symbols: per-bank sorted code labels ----------
const byBank = new Map(); // bank -> [[addr13, name], ...] sorted
function addSym(name, addr, bank) {
  if (addr < 0x1000 || addr > 0xffff) return;   // code lives at $1000+ (mirrors included)
  const b = bank ?? -1;
  if (!byBank.has(b)) byBank.set(b, []);
  byBank.get(b).push([addr & 0x1fff, name]);
}
if (opt('asm')) {
  const f = path.resolve(opt('asm'));
  const r = assemble(fs.readFileSync(f, 'utf8'), { baseDir: path.dirname(f) });
  for (const [k, v] of r.symbols) if (r.banks.has(k)) addSym(k, v, r.banks.get(k));
} else if (opt('sym')) {
  for (const line of fs.readFileSync(opt('sym'), 'utf8').split('\n')) {
    const [a, n, b] = line.trim().split(/\s+/); if (!n) continue;
    addSym(n, parseInt(a, 16), b === undefined ? undefined : +b);
  }
}
for (const l of byBank.values()) l.sort((x, y) => x[0] - y[0]);
const cache = new Map();
function where(pc, bank) {
  const key = bank * 0x10000 + pc;
  if (cache.has(key)) return cache.get(key);
  let best = null;
  for (const list of [byBank.get(bank), byBank.get(-1)]) {
    if (!list) continue;
    let lo = 0, hi = list.length - 1, f = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m][0] <= pc) { f = m; lo = m + 1; } else hi = m - 1; }
    if (f >= 0 && (!best || list[f][0] > best[0])) best = list[f];
  }
  const s = best ? `${best[1]}${pc > best[0] ? '+' + (pc - best[0]) : ''}` : `$${(pc | 0x1000).toString(16)}`;
  const out = byBank.size ? `${s} [b${bank}]` : `$${(pc | 0xf000).toString(16)} [b${bank}]`;
  cache.set(key, out); return out;
}
// label only (no +offset) for aggregation
function label(pc, bank) { return where(pc, bank).replace(/\+\d+/, ''); }

// ---------- instrumented console ----------
const vcs = new VCS();
vcs.load(fs.readFileSync(romPath));
const tia = vcs.tia, riot = vcs.riot;

let curPc = 0, curBank = 0;
let period = null;           // { start, budget, frame, line, costs: Map, waitedAt }
const overruns = [];
const longLines = [];
let expectLine = -1, lastWsyncCycle = 0, lineCost = new Map();

const origWrite = vcs.write.bind(vcs), origRead = vcs.read.bind(vcs), origStep = vcs.step.bind(vcs);
vcs.write = (a, v) => {
  if ((a & 0x1280) === 0x280 && (a & 0x14) === 0x14) {           // TIMxT
    period = { start: vcs.cycles, budget: v * [1, 8, 64, 1024][a & 3], frame: frameNo, line: tia.line, costs: new Map() };
  }
  if ((a & 0x1080) === 0 && (a & 0x3f) === 0x02) {               // WSYNC
    // after the previous WSYNC the beam stood at the start of line `expectLine`; a WSYNC that
    // arrives on a later line means the code between them took more than one 76-cycle line
    const gap = vcs.cycles - lastWsyncCycle;
    // only gaps of 77..151 cycles: a line that ran slightly long. Longer gaps are deliberate
    // cycle-counted multi-line stretches and are not reported.
    if (expectLine >= 0 && tia.line === expectLine + 1 && gap > 76 && gap < 152 && !tia.vblank && frameNo >= from) {
      const worst = [...lineCost].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, c]) => `${k} ${c}c`).join(', ');
      longLines.push({ frame: frameNo, line: expectLine, cycles: vcs.cycles - lastWsyncCycle, at: where(curPc, curBank), worst });
    }
    expectLine = tia.hclock ? tia.line + 1 : tia.line; lastWsyncCycle = vcs.cycles; lineCost = new Map();
  }
  return origWrite(a, v);
};
vcs.read = a => {
  const v = origRead(a);
  if (period && (a & 0x1280) === 0x280 && (a & 0x05) === 0x04) { // INTIM poll
    if (riot.expired || v === 0) {
      const used = vcs.cycles - period.start;
      if (riot.expired && used > period.budget + 2 && period.frame >= from) {
        overruns.push({ frame: period.frame, startLine: period.line, budget: period.budget, used, over: used - period.budget,
          waitedAt: where(curPc, curBank), costs: [...period.costs].sort((x, y) => y[1] - x[1]).slice(0, top) });
      }
      period = null;
    }
  }
  return v;
};
vcs.step = () => {
  curPc = vcs.cpu.pc & 0x1fff; curBank = vcs.cart.bank;
  const c = origStep();
  if (period || byBank.size) {
    const l = label(curPc, curBank);
    if (period) period.costs.set(l, (period.costs.get(l) || 0) + c);
    lineCost.set(l, (lineCost.get(l) || 0) + c);
  }
  return c;
};

// ---------- frame structure ----------
let frameNo = 0;
const structs = [];
let vsLines = 0, topVb = 0, visible = 0, inVis = false, seenVis = false, lastLine = 0;
let lineState = [];
// sample VBLANK / VSYNC at the start of every line
const origClock = tia.clock.bind(tia);
tia.clock = n => {
  while (n > 0) {
    const step = Math.min(n, 228 - tia.hclock);
    origClock(step); n -= step;
    if (tia.hclock === 0) lineState.push(tia.vsync ? 'S' : tia.vblank ? 'B' : 'V');
  }
};
tia.onFrame = t => {
  expectLine = -1;
  const s = lineState; lineState = [];
  // lines run from VSYNC start: S... then B... (top) then V... then B... (bottom)
  let i = 0, vs = 0, tb = 0, vis = 0, bb = 0;
  while (i < s.length && s[i] === 'S') { vs++; i++; }
  while (i < s.length && s[i] === 'B') { tb++; i++; }
  while (i < s.length && s[i] === 'V') { vis++; i++; }
  for (; i < s.length; i++) bb++;
  structs.push({ frame: frameNo, lines: t.lastFrameLines, vsync: vs + 1, top: tb, visible: vis, bottom: bb });
};

// ---------- run ----------
const events = [];
for (const e of (opt('input', '') || '').split(',').filter(Boolean)) {
  const [r, b] = e.split(':'); const [a, z] = r.split('-').map(Number); events.push({ a, b: z ?? a, btn: b });
}
for (frameNo = 0; frameNo < frames; frameNo++) {
  const held = new Set(events.filter(e => frameNo >= e.a && frameNo <= e.b).flatMap(e => e.btn.split('+')));
  for (const d of ['up', 'down', 'left', 'right']) vcs.setJoy(0, d, held.has(d));
  vcs.setFire(0, held.has('fire')); vcs.setSwitch('reset', held.has('reset')); vcs.setSwitch('select', held.has('select'));
  vcs.runFrame();
  if (vcs.cpu.jammed) { console.log(`CPU JAM frame ${frameNo} at ${where(vcs.cpu.jamPc & 0x1fff, vcs.cart.bank)} (opcode $${vcs.cpu.jamOp.toString(16)})`); break; }
}

// ---------- report ----------
const rel = structs.filter(s => s.frame >= Math.max(from, 2));
const dist = k => { const h = {}; for (const s of rel) h[s[k]] = (h[s[k]] || 0) + 1; return h; };
const bad = rel.filter(s => s.lines !== 262);
const report = {
  frames: rel.length, framesNot262: bad.length,
  lines: dist('lines'), vsync: dist('vsync'), topVblank: dist('top'), visible: dist('visible'), bottom: dist('bottom'),
  worstFrames: [...bad].sort((a, b) => Math.abs(b.lines - 262) - Math.abs(a.lines - 262)).slice(0, 5),
  timerOverruns: overruns.length, longLines: longLines.length,
};
if (asJson) { console.log(JSON.stringify({ ...report, overruns: overruns.slice(0, 50), longLinesList: longLines.slice(0, 50) }, null, 1)); process.exit(0); }

const fmt = h => Object.entries(h).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k}×${v}`).join('  ');
console.log(`frames ${report.frames}   not-262: ${bad.length}`);
console.log(`  total lines  ${fmt(report.lines)}`);
console.log(`  vsync        ${fmt(report.vsync)}`);
console.log(`  top vblank   ${fmt(report.topVblank)}      (aim ~37)`);
console.log(`  visible      ${fmt(report.visible)}      (aim 192)`);
console.log(`  bottom       ${fmt(report.bottom)}      (overscan, aim ~30)`);
for (const w of report.worstFrames) console.log(`  worst: frame ${w.frame}: ${w.lines} lines = ${w.vsync} vsync + ${w.top} top + ${w.visible} visible + ${w.bottom} bottom`);

if (overruns.length) {
  console.log(`\nTIMER OVERRUNS: ${overruns.length} periods ran past their budget (code still busy when the timer hit 0)`);
  const bySite = new Map();
  for (const o of overruns) { const k = `${o.startLine < 100 ? 'top' : 'bottom'} @ ${o.waitedAt}`; (bySite.get(k) || bySite.set(k, []).get(k)).push(o); }
  for (const [k, list] of bySite) {
    const worst = list.reduce((a, b) => (b.over > a.over ? b : a));
    console.log(`  ${list.length}× timer set on line ~${worst.startLine} (${k}): worst +${worst.over} cycles (+${(worst.over / 76).toFixed(1)} lines) over ${worst.budget}, frame ${worst.frame}`);
    for (const [l, c] of worst.costs) console.log(`      ${String(c).padStart(6)}c  ${l}`);
  }
} else console.log('\nno timer overruns');
if (longLines.length) {
  console.log(`\nLONG KERNEL LINES: ${longLines.length} lines took more than 76 cycles between WSYNCs (first 8):`);
  for (const l of longLines.slice(0, 8)) console.log(`  frame ${l.frame} line ${l.line}: ${l.cycles} cycles; WSYNC at ${l.at}; costliest: ${l.worst}`);
}
