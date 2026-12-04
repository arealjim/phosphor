// Dev helper: run the ROM with scripted input and report, per frame, the scanline
// (and cycle) at which chosen labels execute. Also total lines per frame.
//   node games/morningstar/tools/prof.mjs --frames 200 --input "..." --labels Lbl1,Lbl2 [--every 20]
import fs from 'node:fs';
import { VCS } from '../../../emu/vcs.js';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const here = new URL('..', import.meta.url).pathname;
const rom = fs.readFileSync(opt('rom', here + '../../roms/morningstar.bin'));
const sym = new Map(fs.readFileSync(here + 'morningstar.sym', 'utf8').trim().split('\n').map(l => { const [a, n] = l.split(' '); return [n, parseInt(a, 16)]; }));
const labels = (opt('labels', '') || '').split(',').filter(Boolean);
// "Label" or "Label/bank" (bank-qualified avoids matching other banks at the same address)
const addrs = new Map(labels.map(l => { const [n, b] = l.split('/'); return [sym.get(n) & 0x1fff, { n, b: b === undefined ? -1 : +b }]; }));
const frames = +opt('frames', 120), every = +opt('every', 1);
const events = [];
for (const e of (opt('input', '') || '').split(',').filter(Boolean)) { const [r, b] = e.split(':'); const [a, z] = r.split('-').map(Number); events.push({ a, b: z ?? a, btn: b }); }
const vcs = new VCS(); vcs.load(rom);
let hits = [];
const origStep = vcs.step.bind(vcs);
vcs.step = function () {
  if (curF === costF && vcs.cart.bank === costB) { const n = nearest(vcs.cpu.pc & 0x1fff); const c0 = vcs.cycles; const r = origStep(); costs.set(n, (costs.get(n) || 0) + vcs.cycles - c0); return r; }
  const pc = vcs.cpu.pc & 0x1fff; const a = addrs.get(pc); if (a && (a.b < 0 || a.b === vcs.cart.bank)) hits.push(`${a.n}@${vcs.tia.line}:${Math.floor(vcs.tia.hclock / 3)}`); return origStep(); };
const costSpec = opt('cost', null);
let costF = -1, costB = -1; const costs = new Map();
// bank-aware symbols from tools/asm.js --sym (addr name bank)
import { execFileSync } from 'node:child_process';
const bsymFile = '/tmp/ms_bank.sym';
execFileSync('node', [here + '../../tools/asm.js', here + 'morningstar.asm', '/tmp/ms_tmp.bin', '--sym', bsymFile]);
const bsyms = fs.readFileSync(bsymFile, 'utf8').trim().split('\n').map(l => l.split(' ')).filter(p => p.length === 3);
let syms = [];
const nearest = pc => { let lo = 0, hi = syms.length - 1, r = '?'; while (lo <= hi) { const m = (lo + hi) >> 1; if (syms[m][0] <= pc) { r = syms[m][1]; lo = m + 1; } else hi = m - 1; } return r; };
if (costSpec) { [costF, costB] = costSpec.split('/').map(Number); syms = bsyms.filter(p => +p[2] === costB).map(p => [parseInt(p[0], 16) & 0x1fff, p[1]]).sort((x, y) => x[0] - y[0]); }
let curF = 0;
let lines = [];
vcs.tia.onFrame = t => lines.push(t.lastFrameLines);
const max = {};
for (let f = 0; f < frames; f++) {
  const held = new Set(events.filter(e => f >= e.a && f <= e.b).flatMap(e => e.btn.split('+')));
  for (const d of ['up', 'down', 'left', 'right']) vcs.setJoy(0, d, held.has(d));
  vcs.setFire(0, held.has('fire')); vcs.setSwitch('reset', held.has('reset')); vcs.setSwitch('select', held.has('select'));
  hits = []; curF = f;
  vcs.runFrame();
  if (f % every === 0) console.log(f, lines[lines.length - 1], hits.join(' '));
  for (const h of hits) { const [n, rest] = h.split('@'); const ln = +rest.split(':')[0]; if (!(n in max) || ln > max[n]) max[n] = ln; }
}
console.log('latest line per label:', JSON.stringify(max));
if (costSpec) console.log([...costs].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([n, c]) => `${n}:${c}`).join('  '));
// --cost F/bank : cycles spent per label (nearest preceding symbol) during frame F in that bank
