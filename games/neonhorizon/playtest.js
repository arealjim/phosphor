// Dev tool: an autopilot that reads game RAM and steers through gates, to exercise combos,
// intensity levels and stage changes. node games/neonhorizon/playtest.js [frames] [--dodge] [--idle]
import fs from 'node:fs';
import { VCS } from '../../emu/vcs.js';
const DIR = new URL('.', import.meta.url).pathname;
const sym = Object.fromEntries(fs.readFileSync(DIR + 'neonhorizon.sym', 'utf8').split('\n').map(l => l.split(' ')).map(([k, v]) => [k, parseInt(v, 16)]));
const args = process.argv.slice(2);
const N = +(args.find(a => /^\d+$/.test(a)) || 3000);
const idle = args.includes('--idle'); const crash = args.includes('--crash');
const shots = (args[args.indexOf('--shots') + 1] || '').split(',').filter(Boolean).map(Number); const caps = [];
const vcs = new VCS(); vcs.load(fs.readFileSync(DIR + '../../roms/neonhorizon.bin'));
const R = n => vcs.riot.ram[sym[n] & 0x7f];
const R2 = (n, i) => vcs.riot.ram[(sym[n] + i) & 0x7f];
const hist = {}; let last = {};
const LANE = [32, 56, 80, 104, 128];
for (let f = 0; f < N; f++) {
  let press = new Set();
  if (f === 60 || (process.env.REFIRE && R('mode') !== 1 && f % 50 === 0)) press.add('fire');
  if (!idle && R('mode') === 1) {
    // target: the nearest object; gates/orbs -> go there, hazards -> avoid
    const t0 = R2('objType', 0);
    let tx = 72, tt = 30;
    if (t0 !== 0xff) {
      const lane = R2('objLane', 0), alt = R2('objAlt', 0);
      const B = 44 - 4 * alt;
      const pc2 = [15, 13, 7, 5][t0];
      const ctr2 = 2 * B - pc2;               // object centre*2
      if (crash) { tx = LANE[lane] - 8; tt = Math.round((ctr2 - 5) / 2); }
      else if (t0 === 0 || t0 === 3) { tx = LANE[lane] - 8; tt = Math.round((ctr2 - 5) / 2); }
      else { tx = LANE[lane] - 8 + (lane < 2 ? 40 : -40); tt = t0 === 1 ? 21 : (alt > 1 ? 34 : 22); }
    }
    const sx = R('shipX'), st = R('shipTop');
    if (sx < tx - 1) press.add('right'); else if (sx > tx + 1) press.add('left');
    if (st < tt) press.add('down'); else if (st > tt) press.add('up');
  }
  for (const d of ['up', 'down', 'left', 'right']) vcs.setJoy(0, d, press.has(d));
  vcs.setSwitch('reset', process.env.RESETAT && +process.env.RESETAT === f);
  vcs.setFire(0, press.has('fire'));
  vcs.runFrame();
  if (shots.includes(f)) caps.push(vcs.tia.frame.slice());
  const lines = vcs.tia.lastFrameLines; if (f > 2) { hist[lines] = (hist[lines] || 0) + 1; if (lines !== 262 && process.env.SHOWBAD) console.log("BAD", f, lines, "objs", R2("objType",0), R2("objType",1), "newStep", R("newStep"), "mode", R("mode")); }
  const now = { mode: R('mode'), combo: R('combo'), level: R('level'), stage: R('stage'), shields: R('shields'),
    score: [0, 1, 2].map(i => R2('score', i).toString(16).padStart(2, '0')).join(''), tempo: R('tempo') };
  for (const k of Object.keys(now)) if (now[k] !== last[k] && f > 0 && !(k === 'score')) console.log(`f${f} ${k}: ${last[k]} -> ${now[k]}  (score ${now.score})`);
  last = now;
}
if (caps.length) { const { writeSheet } = await import('./sheet.js'); if (process.env.SINGLE) caps.forEach((c, i) => writeSheet(process.env.SINGLE.split(',')[i], [c], 34, 210, 2)); else writeSheet(process.env.SHOT || 'sheet.png', caps); }
console.log('lines', JSON.stringify(hist), 'final', JSON.stringify(last));
// optional: --shots a,b,c writes a contact sheet of those frames to $SHOT (needs rerun with same inputs)
