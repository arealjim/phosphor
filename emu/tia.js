// TIA — Television Interface Adaptor. Rendered one colour clock at a time.
// 228 clocks per scanline: 68 of horizontal blank, 160 visible pixels.

export const FRAME_LINES = 320;
const W = 160;

// NUSIZ copy layouts: [offsets], scale
const COPIES = [
  [[0], 1], [[0, 16], 1], [[0, 32], 1], [[0, 16, 32], 1],
  [[0, 64], 1], [[0], 2], [[0, 32, 64], 1], [[0], 4],
];

// object bits for the collision table
const OP0 = 1, OP1 = 2, OM0 = 4, OM1 = 8, OBL = 16, OPF = 32;
// collision register bits: reg*2 + (0 = bit6, 1 = bit7)
const CXTAB = new Uint16Array(64);
(function buildCx() {
  const pairs = [
    // [objA, objB, reg, bit7?]
    [OM0, OP1, 0, 1], [OM0, OP0, 0, 0],
    [OM1, OP0, 1, 1], [OM1, OP1, 1, 0],
    [OP0, OPF, 2, 1], [OP0, OBL, 2, 0],
    [OP1, OPF, 3, 1], [OP1, OBL, 3, 0],
    [OM0, OPF, 4, 1], [OM0, OBL, 4, 0],
    [OM1, OPF, 5, 1], [OM1, OBL, 5, 0],
    [OBL, OPF, 6, 1],
    [OP0, OP1, 7, 1], [OM0, OM1, 7, 0],
  ];
  for (let m = 0; m < 64; m++) {
    let v = 0;
    for (const [a, b, r, hi] of pairs) if ((m & a) && (m & b)) v |= 1 << (r * 2 + hi);
    CXTAB[m] = v;
  }
})();

// polynomial counters for audio
function lfsr(bits, tap) {
  const n = (1 << bits) - 1, out = new Uint8Array(n);
  let r = n;
  for (let i = 0; i < n; i++) {
    out[i] = r & 1;
    const fb = ((r >> 0) ^ (r >> tap)) & 1;
    r = (r >> 1) | (fb << (bits - 1));
  }
  return out;
}
const POLY4 = lfsr(4, 1), POLY5 = lfsr(5, 2), POLY9 = lfsr(9, 4);
const DIV31 = new Uint8Array(31); DIV31[0] = 1; DIV31[18] = 1;

class AudioChannel {
  constructor() { this.c = 0; this.f = 0; this.v = 0; this.cnt = 0; this.max = 0; this.p4 = 0; this.p5 = 0; this.p9 = 0; this.out = 0; }
  update() {
    if (this.c === 0 || this.c === 0x0b) { this.max = 0; this.out = this.v; return; }
    let n = this.f + 1;
    if ((this.c & 0x0c) === 0x0c) n *= 3;
    if (n !== this.max) { this.max = n; if (this.cnt === 0 || n < this.cnt) this.cnt = n; }
  }
  tick() {
    if (this.max === 0) { this.out = this.v; return this.out; }
    if (this.cnt > 1) { this.cnt--; return this.out; }
    this.cnt = this.max;
    const c = this.c;
    this.p5 = (this.p5 + 1) % 31;
    if (((c & 0x02) === 0) || (((c & 0x01) === 0) && DIV31[this.p5]) || (((c & 0x01) === 1) && POLY5[this.p5])) {
      if (c & 0x04) {
        this.out = this.out ? 0 : this.v;
      } else if (c & 0x08) {
        if (c === 0x08) { this.p9 = (this.p9 + 1) % 511; this.out = POLY9[this.p9] ? this.v : 0; }
        else this.out = POLY5[this.p5] ? this.v : 0;
      } else {
        this.p4 = (this.p4 + 1) % 15; this.out = POLY4[this.p4] ? this.v : 0;
      }
    }
    // keep an "on" output tracking volume changes
    if (this.out) this.out = this.v;
    return this.out;
  }
}

export class TIA {
  constructor() {
    this.frame = new Uint8Array(W * FRAME_LINES);
    this.audio = [new AudioChannel(), new AudioChannel()];
    this.samples = new Float32Array(1024); this.nsamples = 0;
    this.onFrame = null;
    this.input = { fire0: false, fire1: false };
    this.reset();
  }
  reset() {
    this.hclock = 0; this.line = 0; this.frameCount = 0; this.lastFrameLines = 0;
    this.vsync = false; this.vblank = false; this.wsync = false;
    this.colup0 = 0; this.colup1 = 0; this.colupf = 0; this.colubk = 0;
    this.ctrlpf = 0; this.pf = 0; this.pf0 = 0; this.pf1 = 0; this.pf2 = 0;
    this.nusiz0 = 0; this.nusiz1 = 0; this.refp0 = false; this.refp1 = false;
    this.grp0 = 0; this.grp1 = 0; this.grp0d = 0; this.grp1d = 0; this.vdelp0 = false; this.vdelp1 = false;
    this.enam0 = false; this.enam1 = false; this.enabl = false; this.enabld = false; this.vdelbl = false;
    this.resmp0 = false; this.resmp1 = false;
    this.posP0 = 0; this.posP1 = 0; this.posM0 = 0; this.posM1 = 0; this.posBL = 0;
    this.hmp0 = 0; this.hmp1 = 0; this.hmm0 = 0; this.hmm1 = 0; this.hmbl = 0;
    this.hmoveBlank = false; this.cx = 0; this.inptLatch = false;
    this.firstVisible = -1;
  }

  // advance n colour clocks
  clock(n) {
    const fb = this.frame;
    while (n-- > 0) {
      const h = this.hclock;
      if (h >= 68) {
        const x = h - 68;
        if (this.line < FRAME_LINES) fb[this.line * W + x] = this.pixel(x);
      }
      if (h === 0 || h === 114) this.audioTick();
      if (++this.hclock === 228) {
        this.hclock = 0; this.line++; this.wsync = false; this.hmoveBlank = false;
      }
    }
  }

  audioTick() {
    const s = this.audio[0].tick() + this.audio[1].tick();
    if (this.nsamples < this.samples.length) this.samples[this.nsamples++] = s / 30;
  }

  playerBit(x, pos, nusiz, g, refl) {
    if (!g) return 0;
    const lay = COPIES[nusiz & 7], sc = lay[1], offs = lay[0];
    let d = x - pos; if (d < 0) d += W;
    for (let i = 0; i < offs.length; i++) {
      let dd = d - offs[i];
      if (dd < 0) dd += W;
      if (dd < 8 * sc) {
        const b = (dd / sc) | 0;
        return (g >> (refl ? b : 7 - b)) & 1;
      }
    }
    return 0;
  }
  missileBit(x, pos, nusiz) {
    const w = 1 << ((nusiz >> 4) & 3);
    const m = nusiz & 7;
    const offs = (m === 5 || m === 7) ? COPIES[0][0] : COPIES[m][0];
    let d = x - pos; if (d < 0) d += W;
    for (let i = 0; i < offs.length; i++) {
      let dd = d - offs[i]; if (dd < 0) dd += W;
      if (dd < w) return 1;
    }
    return 0;
  }

  pixel(x) {
    let m = 0;
    const pfi = x < 80 ? (x >> 2) : ((this.ctrlpf & 1) ? 19 - ((x - 80) >> 2) : (x - 80) >> 2);
    if ((this.pf >> pfi) & 1) m |= OPF;
    const g0 = this.vdelp0 ? this.grp0d : this.grp0;
    const g1 = this.vdelp1 ? this.grp1d : this.grp1;
    if (g0 && this.playerBit(x, this.posP0, this.nusiz0, g0, this.refp0)) m |= OP0;
    if (g1 && this.playerBit(x, this.posP1, this.nusiz1, g1, this.refp1)) m |= OP1;
    if (this.enam0 && !this.resmp0 && this.missileBit(x, this.posM0, this.nusiz0)) m |= OM0;
    if (this.enam1 && !this.resmp1 && this.missileBit(x, this.posM1, this.nusiz1)) m |= OM1;
    if (this.vdelbl ? this.enabld : this.enabl) {
      let d = x - this.posBL; if (d < 0) d += W;
      if (d < (1 << ((this.ctrlpf >> 4) & 3))) m |= OBL;
    }
    if (m & (m - 1)) this.cx |= CXTAB[m];
    if (this.vblank || (this.hmoveBlank && x < 8)) return 0;
    if (m === 0) return this.colubk;
    const pfcol = (this.ctrlpf & 2) ? (x < 80 ? this.colup0 : this.colup1) : this.colupf;
    if (this.ctrlpf & 4) {
      if (m & OPF) return pfcol;
      if (m & OBL) return this.colupf;
      if (m & (OP0 | OM0)) return this.colup0;
      if (m & (OP1 | OM1)) return this.colup1;
    } else {
      if (m & (OP0 | OM0)) return this.colup0;
      if (m & (OP1 | OM1)) return this.colup1;
      if (m & OPF) return pfcol;
      if (m & OBL) return this.colupf;
    }
    return this.colubk;
  }

  // position an object at the current beam location
  resPos(isPlayer) {
    const h = this.hclock;
    if (h < 68) return isPlayer ? 3 : 2;
    return (h - 68 + (isPlayer ? 5 : 4)) % W;
  }

  updatePF() {
    const p0 = this.pf0 >> 4, p1 = this.pf1, p2 = this.pf2;
    let v = p0 & 0xf;              // bits 0..3 = PF0 bits 4..7
    for (let i = 0; i < 8; i++) if (p1 & (0x80 >> i)) v |= 1 << (4 + i);
    v |= p2 << 12;                 // PF2 bit0 is leftmost of its 8
    this.pf = v;
  }

  read(a) {
    switch (a & 0x0f) {
      case 0x0: return ((this.cx >> 1) & 1) << 7 | (this.cx & 1) << 6;
      case 0x1: return ((this.cx >> 3) & 1) << 7 | ((this.cx >> 2) & 1) << 6;
      case 0x2: return ((this.cx >> 5) & 1) << 7 | ((this.cx >> 4) & 1) << 6;
      case 0x3: return ((this.cx >> 7) & 1) << 7 | ((this.cx >> 6) & 1) << 6;
      case 0x4: return ((this.cx >> 9) & 1) << 7 | ((this.cx >> 8) & 1) << 6;
      case 0x5: return ((this.cx >> 11) & 1) << 7 | ((this.cx >> 10) & 1) << 6;
      case 0x6: return ((this.cx >> 13) & 1) << 7;
      case 0x7: return ((this.cx >> 15) & 1) << 7 | ((this.cx >> 14) & 1) << 6;
      case 0xc: return this.input.fire0 ? 0x00 : 0x80;
      case 0xd: return this.input.fire1 ? 0x00 : 0x80;
      default: return 0;
    }
  }

  write(a, v) {
    switch (a & 0x3f) {
      case 0x00: { // VSYNC
        const on = !!(v & 2);
        if (on && !this.vsync) this.endFrame();
        this.vsync = on; break;
      }
      case 0x01: {
        const was = this.vblank; this.vblank = !!(v & 2);
        if (was && !this.vblank && this.firstVisible < 0) this.firstVisible = this.line;
        break;
      }
      case 0x02: this.wsync = true; break;
      case 0x03: break; // RSYNC
      case 0x04: this.nusiz0 = v; break;
      case 0x05: this.nusiz1 = v; break;
      case 0x06: this.colup0 = v >> 1; break;
      case 0x07: this.colup1 = v >> 1; break;
      case 0x08: this.colupf = v >> 1; break;
      case 0x09: this.colubk = v >> 1; break;
      case 0x0a: this.ctrlpf = v; break;
      case 0x0b: this.refp0 = !!(v & 8); break;
      case 0x0c: this.refp1 = !!(v & 8); break;
      case 0x0d: this.pf0 = v; this.updatePF(); break;
      case 0x0e: this.pf1 = v; this.updatePF(); break;
      case 0x0f: this.pf2 = v; this.updatePF(); break;
      case 0x10: this.posP0 = this.resPos(true); break;
      case 0x11: this.posP1 = this.resPos(true); break;
      case 0x12: this.posM0 = this.resPos(false); break;
      case 0x13: this.posM1 = this.resPos(false); break;
      case 0x14: this.posBL = this.resPos(false); break;
      case 0x15: this.audio[0].c = v & 0x0f; this.audio[0].update(); break;
      case 0x16: this.audio[1].c = v & 0x0f; this.audio[1].update(); break;
      case 0x17: this.audio[0].f = v & 0x1f; this.audio[0].update(); break;
      case 0x18: this.audio[1].f = v & 0x1f; this.audio[1].update(); break;
      case 0x19: this.audio[0].v = v & 0x0f; this.audio[0].update(); break;
      case 0x1a: this.audio[1].v = v & 0x0f; this.audio[1].update(); break;
      case 0x1b: this.grp0 = v; this.grp1d = this.grp1; break;
      case 0x1c: this.grp1 = v; this.grp0d = this.grp0; this.enabld = this.enabl; break;
      case 0x1d: this.enam0 = !!(v & 2); break;
      case 0x1e: this.enam1 = !!(v & 2); break;
      case 0x1f: this.enabl = !!(v & 2); break;
      case 0x20: this.hmp0 = sx(v); break;
      case 0x21: this.hmp1 = sx(v); break;
      case 0x22: this.hmm0 = sx(v); break;
      case 0x23: this.hmm1 = sx(v); break;
      case 0x24: this.hmbl = sx(v); break;
      case 0x25: this.vdelp0 = !!(v & 1); break;
      case 0x26: this.vdelp1 = !!(v & 1); break;
      case 0x27: this.vdelbl = !!(v & 1); break;
      case 0x28: this.setResmp(0, !!(v & 2)); break;
      case 0x29: this.setResmp(1, !!(v & 2)); break;
      case 0x2a: { // HMOVE
        this.posP0 = mod(this.posP0 - this.hmp0); this.posP1 = mod(this.posP1 - this.hmp1);
        this.posM0 = mod(this.posM0 - this.hmm0); this.posM1 = mod(this.posM1 - this.hmm1);
        this.posBL = mod(this.posBL - this.hmbl);
        if (this.hclock < 68) this.hmoveBlank = true;
        break;
      }
      case 0x2b: this.hmp0 = this.hmp1 = this.hmm0 = this.hmm1 = this.hmbl = 0; break;
      case 0x2c: this.cx = 0; break;
    }
  }
  setResmp(i, on) {
    if (i === 0) {
      if (this.resmp0 && !on) this.posM0 = mod(this.posP0 + centre(this.nusiz0));
      this.resmp0 = on;
    } else {
      if (this.resmp1 && !on) this.posM1 = mod(this.posP1 + centre(this.nusiz1));
      this.resmp1 = on;
    }
  }
  endFrame() {
    this.lastFrameLines = this.line;
    this.frameCount++;
    if (this.onFrame) this.onFrame(this);
    this.line = 0; this.firstVisible = -1;
  }
}

function sx(v) { return ((v >> 4) ^ 8) - 8; }          // high nibble, signed
function mod(p) { p %= W; return p < 0 ? p + W : p; }
function centre(n) { const m = n & 7; return m === 5 ? 8 : m === 7 ? 16 : 4; }
