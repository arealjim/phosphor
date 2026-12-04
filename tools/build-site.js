// Build everything the static site needs:
//   node tools/build-site.js [--no-roms]
// 1. runs each games/<id>/build.js (assembles roms/<id>.bin)
// 2. writes games.json (ids with a meta.json and a ROM)
// 3. draws the PWA icons
// 4. writes sw.js with the full precache list and a content hash as the cache version
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { encodePng } from './png.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const rel = p => path.relative(root, p).split(path.sep).join('/');
const ORDER = ['morningstar', 'ashvale', 'neonhorizon'];

// 1. roms
const ids = fs.readdirSync(path.join(root, 'games')).filter(d => fs.existsSync(path.join(root, 'games', d, 'meta.json')));
if (!process.argv.includes('--no-roms')) {
  for (const id of ids) {
    const b = path.join(root, 'games', id, 'build.js');
    if (fs.existsSync(b)) { console.log(`building ${id}`); execFileSync(process.execPath, [b], { cwd: root, stdio: 'inherit' }); }
  }
}
// 2. games.json
const games = ids.filter(id => { const m = JSON.parse(fs.readFileSync(path.join(root, 'games', id, 'meta.json'), 'utf8')); return fs.existsSync(path.join(root, m.rom)); })
  .sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
fs.writeFileSync(path.join(root, 'games.json'), JSON.stringify(games) + '\n');
console.log('games:', games.join(', '));

// 3. icons — rainbow-banded screen with a glowing phosphor dot, drawn per pixel
function icon(size, maskable) {
  const px = new Uint8Array(size * size * 4);
  const bands = [[232, 86, 47], [240, 160, 48], [232, 208, 64], [95, 192, 96], [74, 144, 224]];
  const pad = maskable ? 0 : size * 0.06, r = maskable ? 0 : size * 0.2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = (y * size + x) * 4;
    // rounded square mask
    const dx = Math.max(pad + r - x, 0, x - (size - pad - r)), dy = Math.max(pad + r - y, 0, y - (size - pad - r));
    const inside = maskable || (x >= pad && y >= pad && x < size - pad && y < size - pad && dx * dx + dy * dy <= r * r);
    if (!inside) continue;
    let c = [11, 10, 18];
    const u = x / size, v = y / size;
    // stripes in the lower half (classic woodgrain-era bands), tilted
    const s = v - 0.55 + (u - 0.5) * 0.0;
    if (s > 0 && s < 0.3) c = bands[Math.min(4, Math.floor(s / 0.06))];
    // glowing dot
    const d = Math.hypot(u - 0.5, v - 0.36);
    const glow = Math.max(0, 1 - d / 0.26);
    c = c.map((k, i) => Math.min(255, k + glow * glow * [255, 200, 120][i]));
    if (d < 0.11) c = [255, 244, 214];
    // pixel grid feel: quantise to 16x16 blocks
    px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
  }
  return encodePng(size, size, px);
}
fs.writeFileSync(path.join(root, 'icons/icon-192.png'), icon(192, false));
fs.writeFileSync(path.join(root, 'icons/icon-512.png'), icon(512, false));
fs.writeFileSync(path.join(root, 'icons/icon-maskable-512.png'), icon(512, true));

// 4. service worker precache
const files = ['./', 'index.html', 'style.css', 'app.js', 'backdrops.js', 'manifest.webmanifest', 'games.json',
  'emu/cpu.js', 'emu/tia.js', 'emu/vcs.js', 'emu/audio-worklet.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
for (const id of games) {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'games', id, 'meta.json'), 'utf8'));
  files.push(`games/${id}/meta.json`, m.rom);
}
const h = crypto.createHash('sha256');
for (const f of files) if (f !== './') h.update(f).update(fs.readFileSync(path.join(root, f)));
const version = h.digest('hex').slice(0, 12);
const sw = fs.readFileSync(path.join(root, 'tools/sw.template.js'), 'utf8')
  .replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files, null, 2));
fs.writeFileSync(path.join(root, 'sw.js'), sw);
console.log(`sw.js: ${files.length} files, cache phosphor-${version}`);
