// The console: 6507 + TIA + RIOT (6532) + cartridge, with cycle-placed register access.
import { CPU } from './cpu.js';
import { TIA, FRAME_LINES } from './tia.js';

export { FRAME_LINES };

export class Cart {
  constructor(rom) {
    this.rom = rom instanceof Uint8Array ? rom : new Uint8Array(rom);
    const n = this.rom.length;
    if (n <= 2048) this.type = '2K';
    else if (n === 4096) this.type = '4K';
    else if (n === 8192) this.type = 'F8';
    else if (n === 16384) this.type = 'F6';
    else if (n === 32768) this.type = 'F4';
    else throw new Error(`unsupported ROM size ${n}`);
    this.banks = Math.max(1, n >> 12);
    // Superchip (SC): 128 bytes of extra RAM — write port $1000-$107F, read port $1080-$10FF.
    // Detected the way Stella does: the first 256 bytes of every bank hold one repeated value.
    this.sc = false;
    if (this.banks > 1) {
      this.sc = true;
      for (let b = 0; b < this.banks && this.sc; b++)
        for (let i = 1; i < 256; i++) if (this.rom[b * 4096 + i] !== this.rom[b * 4096]) { this.sc = false; break; }
      if (this.sc) this.type += 'SC';
    }
    this.ram = new Uint8Array(128);
    this.reset();
  }
  reset() { this.bank = this.banks - 1; for (let i = 0; i < 128; i++) this.ram[i] = (Math.random() * 256) | 0; }
  hotspot(a) {
    const o = a & 0x0fff;
    const t = this.type.replace('SC', '');
    if (t === 'F8' && (o === 0xff8 || o === 0xff9)) this.bank = o - 0xff8;
    else if (t === 'F6' && o >= 0xff6 && o <= 0xff9) this.bank = o - 0xff6;
    else if (t === 'F4' && o >= 0xff4 && o <= 0xffb) this.bank = o - 0xff4;
  }
  read(a) {
    if (this.type === '2K') return this.rom[a & (this.rom.length - 1)];
    this.hotspot(a);
    const o = a & 0x0fff;
    if (this.sc && o < 0x100) return o >= 0x80 ? this.ram[o & 0x7f] : 0xff;
    return this.rom[(this.bank << 12) | o];
  }
  write(a, v) {
    this.hotspot(a);
    const o = a & 0x0fff;
    if (this.sc && o < 0x80) this.ram[o] = v;
  }
}

export class RIOT {
  constructor() { this.reset(); }
  reset() {
    this.ram = new Uint8Array(128);
    for (let i = 0; i < 128; i++) this.ram[i] = (Math.random() * 256) | 0;
    this.intim = (Math.random() * 256) | 0; this.interval = 1024; this.sub = 1024; this.expired = false; this.timint = 0;
    this.swcha = 0xff; this.swchb = 0x0b;
  }
  tick(c) {
    while (c > 0) {
      if (this.expired) { this.intim = (this.intim - c) & 0xff; return; }
      const s = Math.min(c, this.sub); this.sub -= s; c -= s;
      if (this.sub === 0) {
        if (this.intim === 0) { this.expired = true; this.intim = 0xff; this.timint = 0xc0; }
        else { this.intim--; this.sub = this.interval; }
      }
    }
  }
  read(a) {
    if (!(a & 0x200)) return this.ram[a & 0x7f];
    switch (a & 0x07) {
      case 0: return this.swcha;
      case 2: return this.swchb;
      case 4: case 6: return this.intim;
      case 5: case 7: { const t = this.timint; this.timint &= 0x40; return t; }
      default: return 0;
    }
  }
  write(a, v) {
    if (!(a & 0x200)) { this.ram[a & 0x7f] = v; return; }
    if ((a & 0x14) === 0x14) {
      this.interval = [1, 8, 64, 1024][a & 3];
      this.intim = v; this.sub = this.interval; this.expired = false; this.timint = 0;
    }
  }
}

export class VCS {
  constructor() {
    this.tia = new TIA();
    this.riot = new RIOT();
    this.cpu = new CPU(this);
    this.cart = null;
    this.done = 0;          // cycles already advanced inside the current instruction
    this.cycles = 0;
  }
  load(rom) { this.cart = new Cart(rom); this.reset(); }
  reset() {
    this.tia.reset(); this.riot.reset(); if (this.cart) this.cart.reset();
    this.cpu.reset();
  }
  advance(c) { this.tia.clock(c * 3); this.riot.tick(c); this.cycles += c; }
  sync() { const c = this.cpu.base - 1 - this.done; if (c > 0) { this.advance(c); this.done += c; } }
  read(a) {
    if (a & 0x1000) return this.cart.read(a);
    if (!(a & 0x80)) { this.sync(); return this.tia.read(a); }
    if (a & 0x200) this.sync();
    return this.riot.read(a);
  }
  write(a, v) {
    if (a & 0x1000) { this.cart.write(a, v); return; }
    if (!(a & 0x80)) { this.sync(); this.tia.write(a, v); return; }
    if (a & 0x200) this.sync();
    this.riot.write(a, v);
  }
  step() {
    this.done = 0;
    const c = this.cpu.step();
    if (c > this.done) this.advance(c - this.done);
    if (this.tia.wsync) {
      const h = this.tia.hclock;
      this.tia.wsync = false;
      if (h !== 0) this.advance(Math.ceil((228 - h) / 3));
    }
    return c;
  }
  // run until the TIA finishes a frame (VSYNC) or a safety limit passes
  runFrame() {
    const start = this.tia.frameCount;
    this.tia.nsamples = 0;
    const limit = this.cycles + 76 * 400;
    while (this.tia.frameCount === start) {
      this.step();
      if (this.cpu.jammed) { this.tia.endFrame(); break; }
      if (this.cycles > limit) { this.tia.endFrame(); break; }
    }
  }
  // joystick / console switches
  setJoy(p, dir, on) {
    const bit = { right: 0x80, left: 0x40, down: 0x20, up: 0x10 }[dir] >> (p ? 4 : 0);
    if (on) this.riot.swcha &= ~bit; else this.riot.swcha |= bit;
  }
  setFire(p, on) { if (p) this.tia.input.fire1 = on; else this.tia.input.fire0 = on; }
  setSwitch(name, on) {
    const bit = { reset: 1, select: 2 }[name];
    if (on) this.riot.swchb &= ~bit; else this.riot.swchb |= bit;
  }
  setDifficulty(p, hard) { const bit = p ? 0x80 : 0x40; if (hard) this.riot.swchb |= bit; else this.riot.swchb &= ~bit; }
}

// NTSC palette (128 entries, index = colour register >> 1), generated from YIQ.
export function ntscPalette() {
  const pal = new Uint32Array(128);
  const lumas = [0, 0.11, 0.22, 0.33, 0.45, 0.58, 0.72, 0.88];
  for (let hue = 0; hue < 16; hue++) {
    for (let l = 0; l < 8; l++) {
      const Y = 0.06 + lumas[l] * 0.92;
      let i = 0, q = 0;
      if (hue > 0) {
        const ang = 2.36 - (hue - 1) * 0.454; // hue 1 gold, round through red, purple, blue, cyan, green
        const sat = 0.26 - Math.abs(lumas[l] - 0.45) * 0.08;
        i = Math.sin(ang) * sat; q = Math.cos(ang) * sat;
      }
      let r = Y + 0.956 * i + 0.621 * q;
      let g = Y - 0.272 * i - 0.647 * q;
      let b = Y - 1.106 * i + 1.703 * q;
      const c = v => Math.max(0, Math.min(255, Math.round(Math.pow(Math.max(0, v), 0.9) * 255)));
      pal[hue * 8 + l] = (255 << 24) | (c(b) << 16) | (c(g) << 8) | c(r); // little-endian ABGR for ImageData
    }
  }
  return pal;
}
