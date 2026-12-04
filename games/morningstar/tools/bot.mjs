// Dev helper: a simple bot that plays MORNINGSTAR (circle the stick while drifting
// toward the nearest enemy). Prints a timeline of state/score/lives/wave.
//   node games/morningstar/tools/bot.mjs [frames] [--png file@frame,...]
import fs from 'node:fs';
import { VCS } from '../../../emu/vcs.js';
const here = new URL('..', import.meta.url).pathname;
const frames = +(process.argv[2] || 6000);
const vcs = new VCS(); vcs.load(fs.readFileSync(here + '../../roms/morningstar.bin'));
const sym = new Map(fs.readFileSync(here + 'morningstar.sym', 'utf8').trim().split('\n').map(l => { const [a, n] = l.split(' '); return [n, parseInt(a, 16)]; }));
const zp = n => vcs.riot.ram[sym.get(n) & 0x7f];
const sc = n => vcs.cart.ram[sym.get(n) & 0x7f];
const dirs = [['right'], ['right', 'up'], ['up'], ['up', 'left'], ['left'], ['left', 'down'], ['down'], ['down', 'right']];
let lines = new Map(), last = ''; const rec = [];
vcs.tia.onFrame = t => lines.set(t.lastFrameLines, (lines.get(t.lastFrameLines) || 0) + 1);
for (let f = 0; f < frames; f++) {
  const gs = zp('gstate');
  vcs.setSwitch('reset', f >= 60 && f < 64);
  vcs.setSwitch('select', process.argv.includes('--game2') && f >= 30 && f < 34);
  let d = [];
  if (f > 100 && gs !== 0) {
    d = dirs[Math.floor(f / 6) % 8];
    // every third phase steer toward the nearest enemy
    if (Math.floor(f / 6) % 9 === 0) {
      let best = null;
      for (let i = 0; i < 7; i++) { const t = vcs.cart.ram[(sym.get('SC_ET') + i) & 0x7f]; if (t >= 1 && t <= 6) { const ex = vcs.cart.ram[(sym.get('SC_EX') + i) & 0x7f], ey = vcs.cart.ram[(sym.get('SC_EY') + i) & 0x7f]; const dd = Math.abs(ex - zp('shipX')) + Math.abs(ey - zp('shipY')); if (!best || dd < best.dd) best = { ex, ey, dd }; } }
      if (best && best.dd > 24) { d = []; if (best.ex > zp('shipX') + 6) d.push('right'); else if (best.ex < zp('shipX') - 6) d.push('left'); if (best.ey > zp('shipY') + 4) d.push('up'); else if (best.ey < zp('shipY') - 4) d.push('down'); }
    }
  }
  for (const k of ['up', 'down', 'left', 'right']) vcs.setJoy(0, k, d.includes(k));
  vcs.setFire(0, false);
  { const b = [...d]; if (f >= 60 && f < 64) b.push('reset'); if (process.argv.includes('--game2') && f >= 30 && f < 34) b.push('select'); if (b.length) rec.push(`${f}:${b.join('+')}`); }
  if (process.argv.includes('--wave8') && f === 62) { vcs.riot.ram[sym.get('wave') & 0x7f] = 7; vcs.cart.ram[sym.get('SC_WIX') & 0x7f] = 61; vcs.cart.ram[sym.get('SC_SPL') & 0x7f] = 12; }  // test only
  if (process.argv.includes('--invul')) vcs.riot.ram[sym.get('invul') & 0x7f] = 100;   // test harness only
  vcs.runFrame();
  if (process.argv.includes('--near')) for (let i = 0; i < 7; i++) { const t = vcs.cart.ram[(sym.get('SC_ET') + i) & 0x7f]; if (t >= 1 && t <= 6) { const ex = vcs.cart.ram[(sym.get('SC_EX') + i) & 0x7f], ey = vcs.cart.ram[(sym.get('SC_EY') + i) & 0x7f]; if (Math.abs(ex - zp('orbX')) < 12 && Math.abs(ey - zp('orbY')) < 9) console.log(f, 'near', i, 't', t, 'dx', ex - zp('orbX'), 'dy', ey - zp('orbY'), 'spd', zp('orbSpd')); } }
  if (vcs.cpu.jammed) { console.log('JAM', f); break; }
  const s = `state ${zp('gstate')} score ${[0, 1, 2].map(k => vcs.riot.ram[(sym.get('score') + k) & 0x7f].toString(16).padStart(2, '0')).join('')} lives ${zp('lives')} wave ${zp('wave') + 1} mult ${zp('mult')}`;
  if (s !== last) { console.log(String(f).padStart(5), s); last = s; }
}
const oi = process.argv.indexOf('--rec'); if (oi > 0) fs.writeFileSync(process.argv[oi + 1], rec.join(','));
console.log('lines', JSON.stringify([...lines]));
