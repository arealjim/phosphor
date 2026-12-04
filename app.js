// Phosphor front end: cartridge shelf, themed stage, emulator loop, audio, input, PWA.
import { VCS, ntscPalette } from './emu/vcs.js';
import { Backdrop } from './backdrops.js';

const $ = s => document.querySelector(s);
const Y0 = 34, H = 210;
const DEFAULT_THEME = { bg: '#0b0a12', bg2: '#1a1630', accent: '#ff9f43', accent2: '#5ee7ff', text: '#f3eee6' };

const state = { games: [], sel: 0, playing: false, sound: true, glow: true, audio: null, node: null, romCache: new Map() };
const backdrop = new Backdrop($('#backdrop'));
const vcs = new VCS();
const pal = ntscPalette();
const canvas = $('#screen-canvas'), g = canvas.getContext('2d', { alpha: false });
const img = g.createImageData(160, H), out = new Uint32Array(img.data.buffer), prev = new Uint32Array(160 * H);
let haveRom = false, frameReady = false;

vcs.tia.onFrame = tia => {
  const f = tia.frame;
  if (state.glow) {
    for (let i = 0, s = Y0 * 160; i < out.length; i++, s++) {
      const c = pal[f[s]], p = prev[i];
      // phosphor decay: brighter of the new pixel and ~55% of the old one, per channel
      const pr = ((p & 255) * 0.55) | 0, pg = (((p >> 8) & 255) * 0.55) | 0, pb = (((p >> 16) & 255) * 0.55) | 0;
      const r = Math.max(c & 255, pr), gg = Math.max((c >> 8) & 255, pg), b = Math.max((c >> 16) & 255, pb);
      const v = (255 << 24) | (b << 16) | (gg << 8) | r;
      out[i] = v; prev[i] = c;
    }
  } else {
    for (let i = 0, s = Y0 * 160; i < out.length; i++, s++) out[i] = prev[i] = pal[f[s]];
  }
  frameReady = true;
};

// ---------------- cartridges ----------------
async function loadGames() {
  let list = [];
  try { list = await (await fetch('games.json')).json(); } catch { list = []; }
  const metas = await Promise.all(list.map(async id => {
    try { const m = await (await fetch(`games/${id}/meta.json`)).json(); return m; } catch { return null; }
  }));
  state.games = metas.filter(Boolean);
  buildShelf();
  const want = new URLSearchParams(location.search).get('game') || localStorage.getItem('phosphor.game');
  const i = Math.max(0, state.games.findIndex(m => m.id === want));
  if (state.games.length) select(i, true);
  else showNoGames();
}

function showNoGames() {
  applyTheme(DEFAULT_THEME, '');
  $('#g-title').textContent = 'PHOSPHOR';
  $('#g-tagline').textContent = 'No cartridges found — load a ROM to play.';
}

function sprite(ch, scale = 1) {
  const rows = ch.pixels, w = Math.max(...rows.map(r => r.length)), c = document.createElement('canvas');
  c.width = w * 2 * scale; c.height = rows.length * scale;
  const x = c.getContext('2d');
  rows.forEach((r, y) => [...r].forEach((p, i) => {
    if (p === '.' || p === ' ') return;
    x.fillStyle = ch.palette[p] || '#fff'; x.fillRect(i * 2 * scale, y * scale, 2 * scale, scale);
  }));
  return c;
}

function cartLabel(m) {
  const c = document.createElement('canvas'); c.width = 160; c.height = 140;
  const x = c.getContext('2d'), t = m.theme;
  const grd = x.createLinearGradient(0, 0, 0, 140); grd.addColorStop(0, t.bg2); grd.addColorStop(1, t.bg);
  x.fillStyle = grd; x.fillRect(0, 0, 160, 140);
  // stripes, classic label style
  [t.accent, t.accent2, t.accent].forEach((col, i) => { x.fillStyle = col; x.globalAlpha = 0.85; x.fillRect(0, 96 + i * 5, 160, 3); });
  x.globalAlpha = 1;
  if (m.characters && m.characters[0]) {
    const s = sprite(m.characters[0], 3);
    const k = Math.min(64 / s.height, 1.6);
    x.imageSmoothingEnabled = false;
    x.drawImage(s, 80 - s.width * k / 2, 52 - s.height * k / 2, s.width * k, s.height * k);
  }
  x.fillStyle = t.text; x.font = '800 15px "Futura","Avenir Next",system-ui,sans-serif'; x.textAlign = 'center';
  x.fillText(m.title, 80, 130, 150);
  return c;
}

function buildShelf() {
  const row = $('#cart-row'); row.innerHTML = '';
  state.games.forEach((m, i) => {
    const b = document.createElement('button');
    b.className = 'cart'; b.setAttribute('role', 'option'); b.title = m.title;
    b.appendChild(cartLabel(m));
    b.onclick = () => { if (state.sel === i) play(); else select(i); };
    row.appendChild(b);
  });
}

function applyTheme(t, id) {
  const r = document.body.style;
  for (const k of ['bg', 'bg2', 'accent', 'accent2', 'text']) r.setProperty('--' + k, t[k] || DEFAULT_THEME[k]);
  document.body.dataset.game = id;
  document.querySelector('meta[name="theme-color"]').content = t.bg || DEFAULT_THEME.bg;
  backdrop.set(id, { ...DEFAULT_THEME, ...t });
}

function fillInfo(m) {
  $('#g-genre').textContent = m.genre || '';
  $('#g-title').textContent = m.title;
  $('#g-tagline').textContent = m.tagline || '';
  $('#g-story').textContent = m.story || '';
  const cast = $('#g-cast'); cast.innerHTML = '';
  for (const ch of (m.characters || []).slice(0, 4)) {
    const d = document.createElement('div'); d.className = 'actor';
    d.appendChild(sprite(ch, 4));
    const b = document.createElement('b'); b.textContent = ch.name;
    const s = document.createElement('span'); s.textContent = ch.role || '';
    d.append(b, s); cast.appendChild(d);
  }
  const dl = $('#g-controls'); dl.innerHTML = '';
  for (const [k, v] of (m.controls || [])) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    dl.append(dt, dd);
  }
}

let swapTimer = 0;
async function select(i, instant = false) {
  const n = state.games.length; if (!n) return;
  state.sel = ((i % n) + n) % n;
  const m = state.games[state.sel];
  localStorage.setItem('phosphor.game', m.id);
  [...$('#cart-row').children].forEach((c, k) => c.setAttribute('aria-selected', k === state.sel));
  $('#cart-row').children[state.sel]?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: instant ? 'auto' : 'smooth' });
  applyTheme(m.theme || DEFAULT_THEME, m.id);
  const info = $('.info');
  clearTimeout(swapTimer);
  if (instant) fillInfo(m);
  else { info.classList.add('swap-out'); swapTimer = setTimeout(() => { fillInfo(m); info.classList.remove('swap-out'); }, 260); }
  await bootRom(m.rom);
}

async function fetchRom(url) {
  if (state.romCache.has(url)) return state.romCache.get(url);
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  state.romCache.set(url, buf); return buf;
}

async function bootRom(urlOrBytes) {
  try {
    const rom = typeof urlOrBytes === 'string' ? await fetchRom(urlOrBytes) : urlOrBytes;
    vcs.load(rom); haveRom = true; prev.fill(0);
    flushAudio();
    const sc = $('#screen'); sc.classList.remove('power'); void sc.offsetWidth; sc.classList.add('power');
    status(vcs.cart.type + ' cartridge');
  } catch (e) {
    haveRom = false; status('Could not load ROM: ' + e.message, 4000);
  }
}

let statusTimer = 0;
function status(msg, ms = 1600) {
  const s = $('#status'); s.textContent = msg; s.classList.add('show');
  clearTimeout(statusTimer); statusTimer = setTimeout(() => s.classList.remove('show'), ms);
}

// ---------------- audio ----------------
async function ensureAudio() {
  if (state.audio) { if (state.audio.state !== 'running') await state.audio.resume(); return; }
  try {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule('emu/audio-worklet.js');
    const node = new AudioWorkletNode(ctx, 'tia-output', { outputChannelCount: [2] });
    node.connect(ctx.destination);
    state.audio = ctx; state.node = node;
  } catch (e) { console.warn('audio unavailable', e); }
}
function flushAudio() { state.node?.port.postMessage({ flush: true }); }
function pushAudio() {
  if (!state.node || !state.playing || !state.sound) return;
  state.node.port.postMessage({ samples: vcs.tia.samples.slice(0, vcs.tia.nsamples) });
}

// ---------------- play / shelf modes ----------------
async function play() {
  if (!haveRom) return;
  await ensureAudio();
  state.playing = true; document.body.classList.add('playing');
  $('#overlay').hidden = true;
  flushAudio();
  canvas.focus?.();
}
function toShelf() {
  state.playing = false; document.body.classList.remove('playing');
  $('#overlay').hidden = false; releaseAll();
}

// ---------------- emulation loop ----------------
let acc = 0, last = performance.now();
const FRAME_MS = 1000 / 59.94;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(100, now - last); last = now;
  if (!haveRom || document.hidden) return;
  pollGamepads();
  acc += dt;
  let n = 0;
  while (acc >= FRAME_MS && n < 3) {
    vcs.runFrame(); pushAudio(); acc -= FRAME_MS; n++;
    if (vcs.cpu.jammed) { status(`CPU halted at $${vcs.cpu.jamPc.toString(16)}`, 4000); haveRom = false; break; }
  }
  if (acc > FRAME_MS * 3) acc = 0;
  if (frameReady) { g.putImageData(img, 0, 0); frameReady = false; }
}
requestAnimationFrame(loop);

// ---------------- input ----------------
const held = new Map(); // source -> Set of buttons
function setHeld(src, btn, on) {
  let s = held.get(src); if (!s) held.set(src, s = new Set());
  if (on) s.add(btn); else s.delete(btn);
  applyInput();
}
function releaseAll() { held.clear(); applyInput(); }
function applyInput() {
  const all = new Set(); for (const s of held.values()) for (const b of s) all.add(b);
  const live = state.playing;
  for (const d of ['up', 'down', 'left', 'right']) vcs.setJoy(0, d, live && all.has(d));
  vcs.setFire(0, live && all.has('fire'));
  // console switches work from the panel even in attract mode
  vcs.setSwitch('reset', all.has('reset'));
  vcs.setSwitch('select', all.has('select'));
}
const KEYS = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Space: 'fire', KeyZ: 'fire', KeyK: 'fire', KeyX: 'fire',
  Enter: 'reset', Digit2: 'reset', ShiftLeft: 'select', ShiftRight: 'select', Digit1: 'select',
};
addEventListener('keydown', e => {
  if (e.target.closest?.('dialog') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'KeyM') { toggleSound(); return; }
  if (e.code === 'KeyF') { fullscreen(); return; }
  if (!state.playing) {
    if (e.code === 'ArrowRight' || e.code === 'KeyE') { select(state.sel + 1); e.preventDefault(); }
    else if (e.code === 'ArrowLeft' || e.code === 'KeyQ') { select(state.sel - 1); e.preventDefault(); }
    else if (e.code === 'Enter' || e.code === 'Space') { if (document.activeElement?.tagName !== 'BUTTON' || e.code === 'Enter') { play(); e.preventDefault(); } }
    return;
  }
  if (e.code === 'Escape') { toShelf(); return; }
  const b = KEYS[e.code];
  if (b) { setHeld('kb', b, true); e.preventDefault(); }
});
addEventListener('keyup', e => { const b = KEYS[e.code]; if (b) setHeld('kb', b, false); });
addEventListener('blur', releaseAll);

// console switches (pointer)
function hold(el, btn) {
  const on = e => { e.preventDefault(); el.classList.add('down'); setHeld('panel', btn, true); };
  const off = () => { el.classList.remove('down'); setHeld('panel', btn, false); };
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointerleave', off); el.addEventListener('pointercancel', off);
}
hold($('#sw-select'), 'select'); hold($('#sw-reset'), 'reset');
$('#sw-diff').onclick = e => { const b = e.currentTarget, on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.querySelector('b').textContent = on ? 'A' : 'B'; vcs.setDifficulty(0, on); };
$('#sw-phos').onclick = e => { state.glow = !state.glow; e.currentTarget.setAttribute('aria-pressed', state.glow); };
$('#sw-sound').onclick = () => toggleSound();
$('#sw-full').onclick = () => fullscreen();
function toggleSound() {
  state.sound = !state.sound; $('#sw-sound').setAttribute('aria-pressed', state.sound);
  state.node?.port.postMessage({ gain: state.sound ? 0.6 : 0, flush: !state.sound });
  status(state.sound ? 'Sound on' : 'Sound off');
}
function fullscreen() {
  const el = $('#screen');
  if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen?.().catch(() => {});
}

// touch controls
const coarse = matchMedia('(pointer: coarse)');
const setCoarse = () => document.body.classList.toggle('coarse', coarse.matches);
coarse.addEventListener?.('change', setCoarse); setCoarse();
const dpad = $('#dpad');
function dpadAt(e) {
  const r = dpad.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
  const dead = r.width * 0.12, dirs = new Set();
  if (Math.hypot(x, y) > dead) {
    const a = Math.atan2(y, x) * 180 / Math.PI; // 8-way
    if (a > -67.5 && a < 67.5) dirs.add('right');
    if (a > 112.5 || a < -112.5) dirs.add('left');
    if (a > 22.5 && a < 157.5) dirs.add('down');
    if (a < -22.5 && a > -157.5) dirs.add('up');
  }
  return dirs;
}
function dpadSet(dirs) {
  for (const d of ['up', 'down', 'left', 'right']) { setHeld('touch', d, dirs.has(d)); dpad.querySelector(`[data-d="${d}"]`).classList.toggle('on', dirs.has(d)); }
}
dpad.addEventListener('pointerdown', e => { dpad.setPointerCapture(e.pointerId); dpadSet(dpadAt(e)); e.preventDefault(); });
dpad.addEventListener('pointermove', e => { if (dpad.hasPointerCapture(e.pointerId)) dpadSet(dpadAt(e)); });
dpad.addEventListener('pointerup', () => dpadSet(new Set()));
dpad.addEventListener('pointercancel', () => dpadSet(new Set()));
for (const b of document.querySelectorAll('.touch-btns button')) {
  const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('on'); setHeld('touch', k, true); navigator.vibrate?.(8); });
  const up = () => { b.classList.remove('on'); setHeld('touch', k, false); };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
}

// gamepads (standard mapping)
let padPrev = { left: false, right: false };
function pollGamepads() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const s = new Set();
  for (const p of pads) {
    if (!p) continue;
    const bt = i => p.buttons[i]?.pressed;
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    if (bt(12) || ay < -0.5) s.add('up'); if (bt(13) || ay > 0.5) s.add('down');
    if (bt(14) || ax < -0.5) s.add('left'); if (bt(15) || ax > 0.5) s.add('right');
    if (bt(0) || bt(1) || bt(2) || bt(7)) s.add('fire');
    if (bt(9)) s.add('reset'); if (bt(8)) s.add('select');
  }
  if (!state.playing && state.games.length) {
    // shelf navigation with the pad
    if (s.has('right') && !padPrev.right) select(state.sel + 1);
    if (s.has('left') && !padPrev.left) select(state.sel - 1);
    if (s.has('fire') && !padPrev.fire) play();
    padPrev = { left: s.has('left'), right: s.has('right'), fire: s.has('fire') };
    return;
  }
  if (s.has('select') && s.has('reset')) { toShelf(); return; }
  const cur = held.get('pad') || new Set();
  if (cur.size !== s.size || [...s].some(b => !cur.has(b))) { held.set('pad', s); applyInput(); }
}

// ---------------- chrome ----------------
$('#btn-play').onclick = () => play();
$('#screen').addEventListener('click', e => { if (!state.playing && e.target.id !== 'btn-play') play(); });
$('#cart-prev').onclick = () => select(state.sel - 1);
$('#cart-next').onclick = () => select(state.sel + 1);
$('#btn-help').onclick = () => $('#help').showModal();
$('#file-rom').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  const rom = new Uint8Array(await f.arrayBuffer());
  applyTheme(DEFAULT_THEME, '');
  fillInfo({ title: f.name.replace(/\.[^.]+$/, '').toUpperCase(), genre: 'Your cartridge', tagline: `${rom.length} bytes`, story: 'A cartridge from your own shelf, running on the Phosphor emulator.', controls: [['Joystick', 'Arrows / WASD'], ['Fire', 'Space'], ['Reset', 'Enter'], ['Select', 'Shift']] });
  [...$('#cart-row').children].forEach(c => c.setAttribute('aria-selected', false));
  await bootRom(rom); play();
};
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); last = performance.now(); acc = 0; });

// PWA
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw', e));
  // a new version took over: reload now if nobody is mid-game, else say so
  let reloading = false;
  const hadController = !!navigator.serviceWorker.controller; // first install is not an update
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !hadController) return;
    if (!state.playing) { reloading = true; location.reload(); } else status('Update ready — it loads next time', 5000);
  });
}
let deferredInstall = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; $('#btn-install').hidden = false; });
$('#btn-install').onclick = async () => { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; $('#btn-install').hidden = true; };

loadGames();
