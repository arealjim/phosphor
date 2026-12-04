// NEON HORIZON — the "GO!" voice, synthesised at build time (no recordings).
// A small Klatt-style formant synthesiser: a glottal sawtooth with a falling pitch feeds three
// resonators (F1-F3) for the vowel /o/ gliding to /u/; the /g/ is a short voiced murmur and a
// velar noise burst. Output: 4-bit samples at 7860 Hz (one per two scanlines), packed two per byte.
export const RATE = 15720 / 2;

function resonator(f, bw) {
  const T = 1 / RATE;
  const C = -Math.exp(-2 * Math.PI * bw * T);
  const B = 2 * Math.exp(-Math.PI * bw * T) * Math.cos(2 * Math.PI * f * T);
  const A = 1 - B - C;
  let y1 = 0, y2 = 0;
  return { step(x, nf, nbw) {
    if (nf !== undefined) { const Cn = -Math.exp(-2 * Math.PI * nbw * T); const Bn = 2 * Math.exp(-Math.PI * nbw * T) * Math.cos(2 * Math.PI * nf * T); this.A = 1 - Bn - Cn; this.B = Bn; this.C = Cn; }
    const y = (this.A ?? A) * x + (this.B ?? B) * y1 + (this.C ?? C) * y2; y2 = y1; y1 = y; return y; } };
}
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
// piecewise-linear track: [[t, v], ...]
const track = (pts, t) => { for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (t - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])); return pts[pts.length - 1][1]; };

export function synthGo() {
  const dur = 0.50, n = Math.round(dur * RATE);
  const r1 = resonator(500, 80), r2 = resonator(900, 90), r3 = resonator(2400, 150), rb = resonator(1700, 300);
  let phase = 0, seed = 12345;
  const noise = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x3fffffff - 1; };
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const f0 = track([[0, 150], [0.06, 165], [0.25, 140], [0.5, 105]], t);
    const F1 = track([[0, 260], [0.05, 300], [0.10, 520], [0.30, 480], [0.5, 360]], t);
    const F2 = track([[0, 1250], [0.05, 1150], [0.12, 900], [0.35, 820], [0.5, 760]], t);
    const F3 = 2400;
    // amplitudes: murmur (0-40ms, quiet), burst at 40-52ms, vowel 52ms.., decay
    const av = track([[0, 0.08], [0.035, 0.12], [0.045, 0.0], [0.055, 0.6], [0.09, 1.0], [0.30, 0.95], [0.45, 0.4], [0.5, 0.0]], t);
    const an = track([[0, 0], [0.038, 0], [0.042, 1.0], [0.055, 0.3], [0.07, 0]], t);
    phase += f0 / RATE;
    if (phase >= 1) phase -= 1;
    const src = (1 - 2 * phase) * av;            // falling sawtooth
    let v = r1.step(src, F1, 80);
    v = r2.step(v, F2, 90);
    v = r3.step(v, F3, 150);
    v += rb.step(noise() * an, 1700, 300) * 0.8;
    out.push(v);
  }
  // pre-emphasis lifts F2/F3 above the 4-bit quantisation noise (intelligibility)
  for (let i = out.length - 1; i > 0; i--) out[i] = out[i] - 0.88 * out[i - 1];
  // normalise + gentle compression for 4-bit playback
  let peak = 0; for (const v of out) peak = Math.max(peak, Math.abs(v));
  return out.map(v => { const x = v / peak; return Math.tanh(1.8 * x) / Math.tanh(1.8); });
}

// 4-bit, centred on 8, fades in/out from 0 so the DC step does not click; padded to `lines` scanlines
export function makeGoSample(totalLines) {
  const s = synthGo();
  const q = [];
  const fade = 24;
  for (let i = 0; i < fade; i++) q.push(Math.round(8 * i / fade));
  for (const v of s) q.push(Math.max(0, Math.min(15, Math.round(8 + v * 7.4))));
  const samplesNeeded = Math.ceil(totalLines / 2);
  while (q.length < samplesNeeded - fade) q.push(8);
  for (let i = fade - 1; i >= 0; i--) q.push(Math.round(8 * i / fade));
  while (q.length % 2) q.push(0);
  const bytes = [];
  for (let i = 0; i < q.length; i += 2) bytes.push((q[i] << 4) | q[i + 1]);
  return bytes;
}
