// NEON HORIZON — music data. A synthwave loop in A minor (Am F C G), tuned to the TIA.
// The TIA cannot play arbitrary pitches: each waveform divides a 31.4 kHz clock by an integer.
// For every note we pick the waveform/divider closest in pitch, and we pick the transposition
// of the whole song that minimises the total tuning error.
const CLK = 31440;
// voice -> list of [AUDC, divisor-per-step]
const VOICES = {
  bass: [[6, 31], [1, 15], [12, 6]],          // div-31 pure (low), poly4 buzz, div-6 square
  lead: [[4, 2], [12, 6]],                    // pure square high, div-6 square mid
};
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
function best(voice, f) {
  let b = null;
  for (const [c, div] of VOICES[voice]) for (let F = 0; F < 32; F++) {
    const g = CLK / (div * (F + 1)); const cents = 1200 * Math.log2(g / f);
    if (!b || Math.abs(cents) < Math.abs(b.cents)) b = { c, F, cents };
  }
  return b;
}

// ---- the song (MIDI note numbers). Step = 16th note. '.' = hold, '-' = rest
const ROOTS = [45, 45, 41, 41, 48, 48, 43, 43];            // A2 A2 F2 F2 C3 C3 G2 G2 (one per bar)
const BASS = {   // per level: offsets from the bar root; null = rest
  0: [0, null, 0, null, 0, null, 0, null, 0, null, 0, null, 0, null, 12, null],
  1: [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 12, 0, 12],
  2: [0, 12, 7, 12, 0, 12, 7, 12, 0, 12, 7, 12, 0, 12, 7, 10],
  3: [0, 12, 7, 12, 3, 12, 7, 12, 0, 12, 7, 12, 5, 12, 7, 12],
};
const N = n => ({ A4: 69, B4: 71, C5: 72, D5: 74, E5: 76, F5: 77, G5: 79, A5: 81, G4: 67, E4: 64, B5: 83, C6: 84 })[n];
const LEAD = [
  'A4 . . . C5 . E5 . D5 . C5 . A4 . . .',
  'G4 . A4 . . . E4 . . . . . - - - -',
  'A4 . . . C5 . F5 . E5 . C5 . A4 . . .',
  'C5 . . . D5 . C5 . A4 . . . - - - -',
  'G4 . . . C5 . E5 . G5 . E5 . C5 . . .',
  'E5 . . . D5 . C5 . D5 . . . - - - -',
  'B4 . . . D5 . G5 . F5 . E5 . D5 . . .',
  'E5 . . . . . D5 . B4 . . . - - - -',
].map(b => b.split(/\s+/));
// drums per level: k = kick, s = snare, h = hat (one char per step)
const DRUMS = {
  0: 'k.h.k.h.k.h.k.h.',
  1: 'k.h.s.h.k.h.s.hh',
  2: 'k.h.s.h.k.hks.hh',
  3: 'k.hhs.hhk.hks.hs',
};

export function music() {
  // choose the transposition with least total error
  let bestT = 0, bestErr = 1e9;
  for (let t = -6; t <= 6; t++) {
    let e = 0;
    for (const r of ROOTS) for (const off of [0, 3, 5, 7, 10, 12]) e += Math.abs(best('bass', hz(r + off + t)).cents);
    for (const bar of LEAD) for (const n of bar) if (N(n)) e += 2 * Math.abs(best('lead', hz(N(n) + t)).cents);
    if (e < bestErr) { bestErr = e; bestT = t; }
  }
  // note table: index = midi - 24 (0..71)
  const bassC = [], bassF = [], leadC = [], leadF = [];
  for (let m = 24; m < 96; m++) {
    const b = best('bass', hz(m + bestT)), l = best('lead', hz(m + bestT));
    bassC.push(b.c); bassF.push(b.F); leadC.push(l.c); leadF.push(l.F);
  }
  const L = [];
  const by = (label, arr) => { L.push(label); for (let i = 0; i < arr.length; i += 16) L.push('    .byte ' + arr.slice(i, i + 16).map(v => '$' + (v & 255).toString(16).padStart(2, '0')).join(',')); };
  by('BassC', bassC); by('BassF', bassF); by('LeadC', leadC); by('LeadF', leadF);
  by('SongRoot', ROOTS.map(r => r - 24));
  // bass patterns: $FF = rest, else offset
  for (let lv = 0; lv < 4; lv++) by(`BassPat${lv}`, BASS[lv].map(v => v === null ? 0xff : v));
  L.push('BassPatLo', '    .byte ' + [0, 1, 2, 3].map(l => `<BassPat${l}`).join(','));
  L.push('BassPatHi', '    .byte ' + [0, 1, 2, 3].map(l => `>BassPat${l}`).join(','));
  // lead: 128 steps: note index (midi-24), $FE = hold, $FF = rest
  const lead = [];
  for (const bar of LEAD) for (let i = 0; i < 16; i++) { const t = bar[i]; lead.push(t === '.' ? 0xfe : t === '-' ? 0xff : N(t) - 24); }
  by('LeadSeq', lead);
  // drums: bit0 kick, bit1 snare, bit2 hat
  for (let lv = 0; lv < 4; lv++) by(`Drum${lv}`, DRUMS[lv].split('').map(c => c === 'k' ? 1 : c === 's' ? 2 : c === 'h' ? 4 : 0));
  L.push('DrumLo', '    .byte ' + [0, 1, 2, 3].map(l => `<Drum${l}`).join(','));
  L.push('DrumHi', '    .byte ' + [0, 1, 2, 3].map(l => `>Drum${l}`).join(','));
  // sound effects / drum voices: frames of (AUDC, AUDF, AUDV)
  const SFX = {
    kick:   [[6, 2, 15], [6, 5, 13], [6, 9, 10], [6, 14, 7], [6, 20, 4]],
    snare:  [[8, 5, 12], [8, 6, 10], [8, 7, 7], [8, 8, 5], [8, 9, 3], [8, 10, 1]],
    hat:    [[8, 0, 5], [8, 0, 2]],
    gate:   [[4, 15, 10], [4, 15, 10], [4, 11, 10], [4, 11, 9], [4, 9, 9], [4, 9, 8], [4, 7, 7], [4, 7, 6], [4, 7, 4], [4, 7, 2]],
    perfect:[[4, 11, 12], [4, 11, 12], [4, 8, 12], [4, 8, 11], [4, 6, 11], [4, 6, 10], [4, 5, 10], [4, 5, 9], [4, 5, 7], [4, 5, 5], [4, 5, 3], [4, 5, 2]],
    hit:    [[8, 30, 15], [8, 28, 15], [15, 20, 14], [8, 26, 13], [15, 24, 12], [8, 28, 10], [8, 30, 9], [8, 31, 8], [8, 31, 6], [8, 31, 5], [8, 31, 4], [8, 31, 3], [8, 31, 2], [8, 31, 1]],
    orb:    [[12, 14, 9], [12, 12, 9], [12, 10, 9], [12, 8, 9], [12, 7, 9], [12, 6, 8], [12, 5, 7], [12, 4, 5], [12, 4, 3]],
    miss:   [[1, 20, 8], [1, 22, 7], [1, 24, 6], [1, 26, 5], [1, 28, 4], [1, 30, 2]],
    stage:  [[4, 15, 9], [4, 15, 9], [4, 15, 0], [4, 11, 9], [4, 11, 9], [4, 11, 0], [4, 9, 9], [4, 9, 9], [4, 9, 0], [4, 7, 10], [4, 7, 10], [4, 7, 9], [4, 7, 8], [4, 7, 6], [4, 7, 4], [4, 7, 2]],
  };
  const names = Object.keys(SFX);
  const sc = [], sf = [], sv = [], start = [], len = [];
  for (const k of names) { start.push(sc.length); len.push(SFX[k].length); for (const [c, f, v] of SFX[k]) { sc.push(c); sf.push(f); sv.push(v); } }
  by('SfxC', sc); by('SfxF', sf); by('SfxV', sv);
  by('SfxStart', start); by('SfxLen', len);
  const consts = names.map((k, i) => `SFX_${k.toUpperCase()} = ${i}`).join('\n') + `\nSFX_BYTES = ${sc.length}`;
  return { asm: L.join('\n'), consts, transpose: bestT, err: bestErr };
}
