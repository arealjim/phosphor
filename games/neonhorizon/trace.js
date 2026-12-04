// Dev tool: log TIA writes (line, pixel) for one frame, to verify kernel store timing.
// node games/neonhorizon/trace.js roms/neonhorizon.bin FRAME [regs] [--input ...] [--lines a-b]
import fs from 'node:fs';
import { VCS } from '../../emu/vcs.js';
const args = process.argv.slice(2);
const rom = args[0], F = +args[1];
const regsArg = args[2] && !args[2].startsWith('--') ? args[2].split(',') : null;
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const NAMES = ['VSYNC','VBLANK','WSYNC','RSYNC','NUSIZ0','NUSIZ1','COLUP0','COLUP1','COLUPF','COLUBK','CTRLPF','REFP0','REFP1','PF0','PF1','PF2','RESP0','RESP1','RESM0','RESM1','RESBL','AUDC0','AUDC1','AUDF0','AUDF1','AUDV0','AUDV1','GRP0','GRP1','ENAM0','ENAM1','ENABL','HMP0','HMP1','HMM0','HMM1','HMBL','VDELP0','VDELP1','VDELBL','RESMP0','RESMP1','HMOVE','HMCLR','CXCLR'];
const vcs = new VCS(); vcs.load(fs.readFileSync(rom));
const events = [];
for (const e of (opt('input', '') || '').split(',').filter(Boolean)) {
  const [range, btn] = e.split(':'); const [a, b] = range.split('-').map(Number); events.push({ a, b: b ?? a, btn });
}
const [la, lb] = (opt('lines', '0-400')).split('-').map(Number);
let log = null;
const w = vcs.tia.write.bind(vcs.tia);
vcs.tia.write = (a, v) => {
  if (log) { const n = NAMES[a & 0x3f] || ('$' + (a & 0x3f).toString(16)); if (!regsArg || regsArg.includes(n)) { const l = vcs.tia.line; if (l >= la && l <= lb) log.push(`${l}\t${vcs.tia.hclock - 68}\t${(vcs.tia.hclock / 3).toFixed(1)}\t${n}\t$${v.toString(16)}\tpc=$${vcs.cpu.pc.toString(16)}`); } }
  w(a, v);
};
for (let f = 0; f <= F; f++) {
  const held = new Set(events.filter(e => f >= e.a && f <= e.b).flatMap(e => e.btn.split('+')));
  for (const d of ['up', 'down', 'left', 'right']) vcs.setJoy(0, d, held.has(d));
  vcs.setFire(0, held.has('fire')); vcs.setSwitch('reset', held.has('reset')); vcs.setSwitch('select', held.has('select'));
  if (f === F) log = [];
  vcs.runFrame();
}
console.log('line\tpixel\tcycle\treg\tval\tpc');
console.log(log.join('\n'));
