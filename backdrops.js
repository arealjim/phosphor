// Animated full-page scenery, one per cartridge, cross-faded when the selection changes.
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function rgba(h, a) { const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; }

// ---------- MORNINGSTAR: deep space, parallax stars, swinging spiked orbs ----------
function morningstar(t) {
  const stars = Array.from({ length: 220 }, () => ({ x: Math.random(), y: Math.random(), z: rnd(0.2, 1), tw: rnd(0, TAU) }));
  const flails = Array.from({ length: 3 }, (_, i) => ({ ax: 0.15 + i * 0.36 + rnd(-0.05, 0.05), ay: rnd(0.08, 0.3), len: rnd(0.16, 0.28), ph: rnd(0, TAU), sp: rnd(0.5, 0.9) }));
  return (g, w, h, time) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, t.bg); grd.addColorStop(1, t.bg2);
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const neb = g.createRadialGradient(w * 0.75, h * 0.3, 0, w * 0.75, h * 0.3, w * 0.5);
    neb.addColorStop(0, rgba(t.accent2, 0.16)); neb.addColorStop(1, rgba(t.accent2, 0));
    g.fillStyle = neb; g.fillRect(0, 0, w, h);
    for (const s of stars) {
      const x = ((s.x + time * 0.004 * s.z) % 1) * w, y = s.y * h;
      g.globalAlpha = 0.35 + 0.65 * s.z * (0.6 + 0.4 * Math.sin(time * 2 + s.tw));
      g.fillStyle = s.z > 0.85 ? t.accent2 : '#fff';
      const sz = s.z * 2.2; g.fillRect(x, y, sz, sz);
    }
    g.globalAlpha = 1;
    for (const f of flails) {
      const ang = Math.sin(time * f.sp + f.ph) * 1.1;
      const ax = f.ax * w, ay = f.ay * h, L = f.len * Math.min(w, h) * 1.6;
      const ox = ax + Math.sin(ang) * L, oy = ay + Math.cos(ang) * L;
      g.strokeStyle = rgba(t.text, 0.16); g.setLineDash([3, 7]); g.lineWidth = 2;
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(ox, oy); g.stroke(); g.setLineDash([]);
      const R = Math.min(w, h) * 0.028;
      g.fillStyle = rgba(t.accent, 0.22);
      g.beginPath();
      for (let k = 0; k < 16; k++) { const a = k / 16 * TAU + time; const r = k % 2 ? R : R * 1.7; g.lineTo(ox + Math.cos(a) * r, oy + Math.sin(a) * r); }
      g.closePath(); g.fill();
      const glow = g.createRadialGradient(ox, oy, 0, ox, oy, R * 6);
      glow.addColorStop(0, rgba(t.accent, 0.18)); glow.addColorStop(1, rgba(t.accent, 0));
      g.fillStyle = glow; g.fillRect(ox - R * 6, oy - R * 6, R * 12, R * 12);
    }
  };
}

// ---------- ASHVALE: dusk forest silhouettes, drifting ash, rising embers ----------
function ashvale(t) {
  const layers = [0, 1, 2].map(l => Array.from({ length: 14 + l * 6 }, () => ({ x: Math.random(), hgt: rnd(0.18, 0.42) * (1 - l * 0.18), wd: rnd(0.03, 0.06) })));
  const ash = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), s: rnd(0.5, 2.2), v: rnd(0.01, 0.04), ph: rnd(0, TAU) }));
  const embers = Array.from({ length: 40 }, () => ({ x: Math.random(), y: Math.random(), v: rnd(0.02, 0.06), ph: rnd(0, TAU) }));
  return (g, w, h, time) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, t.bg); grd.addColorStop(0.65, t.bg2); grd.addColorStop(1, t.bg);
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const moon = g.createRadialGradient(w * 0.8, h * 0.2, 0, w * 0.8, h * 0.2, h * 0.4);
    moon.addColorStop(0, rgba(t.accent, 0.35)); moon.addColorStop(0.12, rgba(t.accent, 0.12)); moon.addColorStop(1, rgba(t.accent, 0));
    g.fillStyle = moon; g.fillRect(0, 0, w, h);
    layers.forEach((trees, l) => {
      const base = h * (0.78 + l * 0.08);
      g.fillStyle = `rgba(6,4,8,${0.45 + l * 0.22})`;
      for (const tr of trees) {
        const x = ((tr.x + time * 0.003 * (l + 1)) % 1.1 - 0.05) * w, th = tr.hgt * h, tw = tr.wd * w;
        g.beginPath(); g.moveTo(x, base - th);
        for (let k = 1; k <= 4; k++) { g.lineTo(x - tw * k / 4 * 1.2, base - th + th * k / 4.4); g.lineTo(x - tw * k / 8, base - th + th * k / 4.4); }
        g.lineTo(x + tw / 8, base); g.lineTo(x - tw / 8, base);
        for (let k = 4; k >= 1; k--) { g.lineTo(x + tw * k / 8, base - th + th * k / 4.4); g.lineTo(x + tw * k / 4 * 1.2, base - th + th * k / 4.4); }
        g.closePath(); g.fill();
      }
      g.fillRect(0, base, w, h - base);
    });
    for (const a of ash) {
      const y = ((a.y + time * a.v) % 1) * h, x = (a.x + Math.sin(time * 0.6 + a.ph) * 0.02) * w;
      g.fillStyle = rgba(t.text, 0.35); g.fillRect(x, y, a.s, a.s);
    }
    for (const e of embers) {
      const y = (1 - ((e.y + time * e.v) % 1)) * h, x = (e.x + Math.sin(time + e.ph) * 0.015) * w;
      const fl = 0.5 + 0.5 * Math.sin(time * 6 + e.ph);
      const gl = g.createRadialGradient(x, y, 0, x, y, 9);
      gl.addColorStop(0, rgba(t.accent, 0.9 * fl)); gl.addColorStop(1, rgba(t.accent, 0));
      g.fillStyle = gl; g.fillRect(x - 9, y - 9, 18, 18);
    }
  };
}

// ---------- NEON HORIZON: dusk gradient, banded sun, rushing perspective grid ----------
function neonhorizon(t) {
  const stars = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random() * 0.5, tw: rnd(0, TAU) }));
  return (g, w, h, time) => {
    const hz = h * 0.58;
    const sky = g.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, t.bg); sky.addColorStop(0.6, t.bg2); sky.addColorStop(1, rgba(t.accent, 0.55));
    g.fillStyle = sky; g.fillRect(0, 0, w, hz);
    for (const s of stars) { g.globalAlpha = 0.3 + 0.5 * Math.sin(time * 1.5 + s.tw) ** 2; g.fillStyle = '#fff'; g.fillRect(s.x * w, s.y * h, 1.5, 1.5); }
    g.globalAlpha = 1;
    // sun
    const R = Math.min(w, h) * 0.2, cx = w * 0.5, cy = hz - R * 0.35;
    g.save(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.clip();
    const sg = g.createLinearGradient(0, cy - R, 0, cy + R);
    sg.addColorStop(0, '#ffe96a'); sg.addColorStop(0.55, t.accent); sg.addColorStop(1, t.accent2);
    g.fillStyle = sg; g.fillRect(cx - R, cy - R, R * 2, R * 2);
    g.fillStyle = t.bg2;
    for (let k = 0; k < 7; k++) { const yy = cy + R * (0.05 + k * 0.14) + ((time * 12) % (R * 0.14)); g.fillRect(cx - R, yy, R * 2, 2 + k * 1.6); }
    g.restore();
    const halo = g.createRadialGradient(cx, cy, R * 0.8, cx, cy, R * 2.4);
    halo.addColorStop(0, rgba(t.accent, 0.3)); halo.addColorStop(1, rgba(t.accent, 0));
    g.fillStyle = halo; g.fillRect(0, 0, w, hz);
    // mountains
    g.fillStyle = 'rgba(10,4,24,0.9)'; g.beginPath(); g.moveTo(0, hz);
    for (let x = 0; x <= w; x += w / 24) g.lineTo(x, hz - (Math.sin(x * 0.013) * 0.5 + Math.sin(x * 0.031 + 1) * 0.35 + 0.9) * h * 0.05);
    g.lineTo(w, hz); g.fill();
    // floor
    const fl = g.createLinearGradient(0, hz, 0, h);
    fl.addColorStop(0, '#0a0318'); fl.addColorStop(1, t.bg);
    g.fillStyle = fl; g.fillRect(0, hz, w, h - hz);
    g.strokeStyle = t.accent2; g.lineWidth = 1.5;
    const off = (time * 0.9) % 1;
    for (let i = 0; i < 18; i++) {
      const z = i + 1 - off; const y = hz + (h - hz) * (1 / z) * 0.9;
      if (y > h) continue;
      g.globalAlpha = Math.min(1, 1.4 / z); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    }
    g.globalAlpha = 0.85;
    for (let k = -14; k <= 14; k++) { g.beginPath(); g.moveTo(cx + k * w * 0.012, hz); g.lineTo(cx + k * w * 0.16, h); g.stroke(); }
    g.globalAlpha = 1;
  };
}

// ---------- generic: soft phosphor dots ----------
function generic(t) {
  return (g, w, h, time) => {
    const grd = g.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, t.bg); grd.addColorStop(1, t.bg2);
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) {
      const x = w * (0.5 + 0.4 * Math.sin(time * 0.2 + i)), y = h * (0.5 + 0.4 * Math.cos(time * 0.17 + i * 2));
      const r = g.createRadialGradient(x, y, 0, x, y, h * 0.4);
      r.addColorStop(0, rgba(i % 2 ? t.accent : t.accent2, 0.12)); r.addColorStop(1, rgba(t.accent, 0));
      g.fillStyle = r; g.fillRect(0, 0, w, h);
    }
  };
}

const SCENES = { morningstar, ashvale, neonhorizon };

export class Backdrop {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d');
    this.cur = null; this.prev = null; this.fade = 1; this.t0 = performance.now(); this.paused = false;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.off = document.createElement('canvas'); this.og = this.off.getContext('2d');
    addEventListener('resize', () => this.resize()); this.resize();
    const loop = () => { this.draw(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  resize() {
    const d = Math.min(devicePixelRatio || 1, 1.5);
    this.c.width = this.off.width = Math.round(innerWidth * d);
    this.c.height = this.off.height = Math.round(innerHeight * d);
  }
  set(id, theme) {
    this.prev = this.cur; this.fade = 0;
    this.cur = (SCENES[id] || generic)(theme);
  }
  draw() {
    if (!this.cur) return;
    const now = performance.now();
    if (this.paused && this.fade >= 1) return;
    const time = this.reduced ? 0 : (now - this.t0) / 1000;
    const { width: w, height: h } = this.c;
    if (this.prev && this.fade < 1) {
      this.fade = Math.min(1, this.fade + 0.025);
      this.prev(this.g, w, h, time);
      this.og.clearRect(0, 0, w, h); this.cur(this.og, w, h, time);
      this.g.globalAlpha = this.fade; this.g.drawImage(this.off, 0, 0); this.g.globalAlpha = 1;
    } else {
      this.fade = 1;
      this.cur(this.g, w, h, time);
    }
  }
}
