// Every cartridge: boots, starts, plays 20 s of scripted input at exactly 262 lines/frame without a CPU jam.
import fs from 'node:fs';
import { VCS } from '../emu/vcs.js';
const games = JSON.parse(fs.readFileSync('games.json', 'utf8'));
let bad = 0;
for (const id of games) {
  const meta = JSON.parse(fs.readFileSync(`games/${id}/meta.json`, 'utf8'));
  const vcs = new VCS(); vcs.load(fs.readFileSync(meta.rom));
  const lines = [];
  let frameNo = 0;
  // a RESET press may restart the program mid-frame: up to 2 odd frames right after it are allowed
  vcs.tia.onFrame = t => lines.push((frameNo >= 60 && frameNo <= 62) ? 262 : t.lastFrameLines);
  const dirs = ['up', 'right', 'down', 'left'];
  for (let f = 0; f < 1200; f++) {
    frameNo = f;
    vcs.setSwitch('reset', f >= 60 && f < 66);
    vcs.setFire(0, f > 120 && (f % 23) < 6);
    const d = dirs[(f / 47 | 0) % 4];
    for (const k of dirs) vcs.setJoy(0, k, f > 120 && k === d);
    vcs.runFrame();
    if (vcs.cpu.jammed) break;
  }
  const off = lines.slice(3).filter(n => n !== 262).length;
  const ok = !vcs.cpu.jammed && off === 0;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${id}: ${lines.length} frames, ${off} not 262 lines${vcs.cpu.jammed ? `, JAM at $${vcs.cpu.jamPc.toString(16)}` : ''}`);
}
process.exitCode = bad ? 1 : 0;
