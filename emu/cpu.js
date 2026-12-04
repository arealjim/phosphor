// MOS 6507 (6502 core, 13-bit address bus) — NMOS, decimal mode, common illegal opcodes.
// Bus contract: bus.read(addr), bus.write(addr, v). Before executing an opcode the CPU
// sets `this.base` to the opcode's base cycle count so the bus can place a register write
// on the instruction's last cycle (where real stores land).

const C = 1, Z = 2, I = 4, D = 8, B = 16, U = 32, V = 64, N = 128;

// base cycles per opcode (documented + the illegal ones we implement)
const CYC = [
  7,6,2,8,3,3,5,5,3,2,2,2,4,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7,
  6,6,2,8,3,3,5,5,4,2,2,2,4,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7,
  6,6,2,8,3,3,5,5,3,2,2,2,3,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7,
  6,6,2,8,3,3,5,5,4,2,2,2,5,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7,
  2,6,2,6,3,3,3,3,2,2,2,2,4,4,4,4, 2,6,2,6,4,4,4,4,2,5,2,5,5,5,5,5,
  2,6,2,6,3,3,3,3,2,2,2,2,4,4,4,4, 2,5,2,5,4,4,4,4,2,4,2,4,4,4,4,4,
  2,6,2,8,3,3,5,5,2,2,2,2,4,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7,
  2,6,2,8,3,3,5,5,2,2,2,2,4,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7,
];

export class CPU {
  constructor(bus) {
    this.bus = bus;
    this.a = 0; this.x = 0; this.y = 0; this.s = 0xfd; this.p = U | I; this.pc = 0;
    this.base = 2; this.jammed = false;
  }
  reset() {
    this.a = this.x = this.y = 0; this.s = 0xfd; this.p = U | I; this.jammed = false;
    this.pc = this.rd(0x1ffc) | (this.rd(0x1ffd) << 8);
  }
  rd(a) { return this.bus.read(a & 0x1fff); }
  wr(a, v) { this.bus.write(a & 0x1fff, v & 0xff); }
  fetch() { const v = this.rd(this.pc); this.pc = (this.pc + 1) & 0xffff; return v; }
  fetch16() { const lo = this.fetch(); return lo | (this.fetch() << 8); }
  push(v) { this.wr(0x100 | this.s, v); this.s = (this.s - 1) & 0xff; }
  pop() { this.s = (this.s + 1) & 0xff; return this.rd(0x100 | this.s); }
  nz(v) { this.p = (this.p & ~(N | Z)) | (v & N) | (v ? 0 : Z); return v; }

  // addressing — each returns an effective address; `extra` collects page-cross cycles
  zp() { return this.fetch(); }
  zpx() { return (this.fetch() + this.x) & 0xff; }
  zpy() { return (this.fetch() + this.y) & 0xff; }
  abs() { return this.fetch16(); }
  absx(pen) { const b = this.fetch16(), a = (b + this.x) & 0xffff; if (pen && (a & 0xff00) !== (b & 0xff00)) this.extra++; return a; }
  absy(pen) { const b = this.fetch16(), a = (b + this.y) & 0xffff; if (pen && (a & 0xff00) !== (b & 0xff00)) this.extra++; return a; }
  izx() { const z = (this.fetch() + this.x) & 0xff; return this.rd(z) | (this.rd((z + 1) & 0xff) << 8); }
  izy(pen) { const z = this.fetch(); const b = this.rd(z) | (this.rd((z + 1) & 0xff) << 8); const a = (b + this.y) & 0xffff; if (pen && (a & 0xff00) !== (b & 0xff00)) this.extra++; return a; }

  adc(v) {
    const c = this.p & C;
    if (this.p & D) {
      let lo = (this.a & 0x0f) + (v & 0x0f) + c;
      let hi = (this.a & 0xf0) + (v & 0xf0);
      if (lo > 9) { lo += 6; }
      if (lo > 0x0f) hi += 0x10;
      const bin = (this.a + v + c) & 0xff;
      this.p = (this.p & ~(Z | N | V | C)) | (bin ? 0 : Z) | (hi & N) | ((~(this.a ^ v) & (this.a ^ hi) & 0x80) ? V : 0);
      if (hi > 0x90) hi += 0x60;
      if (hi > 0xff) this.p |= C;
      this.a = ((hi & 0xf0) | (lo & 0x0f)) & 0xff;
    } else {
      const r = this.a + v + c;
      this.p = (this.p & ~(V | C)) | ((~(this.a ^ v) & (this.a ^ r) & 0x80) ? V : 0) | (r > 0xff ? C : 0);
      this.a = this.nz(r & 0xff);
    }
  }
  sbc(v) {
    const c = this.p & C ? 0 : 1;
    const r = this.a - v - c;
    const flagsV = ((this.a ^ v) & (this.a ^ r) & 0x80) ? V : 0;
    if (this.p & D) {
      let lo = (this.a & 0x0f) - (v & 0x0f) - c;
      let hi = (this.a & 0xf0) - (v & 0xf0);
      if (lo & 0x10) { lo -= 6; hi -= 0x10; }
      if (hi & 0x100) hi -= 0x60;
      this.p = (this.p & ~(V | C | N | Z)) | flagsV | (r >= 0 ? C : 0) | ((r & 0xff) ? 0 : Z) | (r & N);
      this.a = ((hi & 0xf0) | (lo & 0x0f)) & 0xff;
    } else {
      this.p = (this.p & ~(V | C)) | flagsV | (r >= 0 ? C : 0);
      this.a = this.nz(r & 0xff);
    }
  }
  cmp(r, v) { const t = r - v; this.p = (this.p & ~C) | (t >= 0 ? C : 0); this.nz(t & 0xff); }
  asl(v) { this.p = (this.p & ~C) | (v >> 7); return this.nz((v << 1) & 0xff); }
  lsr(v) { this.p = (this.p & ~C) | (v & 1); return this.nz(v >> 1); }
  rol(v) { const r = ((v << 1) | (this.p & C)) & 0xff; this.p = (this.p & ~C) | (v >> 7); return this.nz(r); }
  ror(v) { const r = (v >> 1) | ((this.p & C) << 7); this.p = (this.p & ~C) | (v & 1); return this.nz(r); }
  bit(v) { this.p = (this.p & ~(N | V | Z)) | (v & (N | V)) | ((v & this.a) ? 0 : Z); }
  branch(cond) {
    const off = this.fetch();
    if (cond) {
      const t = (this.pc + ((off ^ 0x80) - 0x80)) & 0xffff;
      this.extra += ((t & 0xff00) !== (this.pc & 0xff00)) ? 2 : 1;
      this.pc = t;
    }
  }
  rmw(a, f) { const v = this.rd(a); this.wr(a, v); const r = f.call(this, v); this.wr(a, r); return r; }

  // execute one instruction; returns cycles consumed
  step() {
    if (this.jammed) return 2;
    const op = this.fetch();
    this.base = CYC[op]; this.extra = 0;
    let a, v;
    switch (op) {
      // loads
      case 0xa9: this.a = this.nz(this.fetch()); break;
      case 0xa5: this.a = this.nz(this.rd(this.zp())); break;
      case 0xb5: this.a = this.nz(this.rd(this.zpx())); break;
      case 0xad: this.a = this.nz(this.rd(this.abs())); break;
      case 0xbd: this.a = this.nz(this.rd(this.absx(1))); break;
      case 0xb9: this.a = this.nz(this.rd(this.absy(1))); break;
      case 0xa1: this.a = this.nz(this.rd(this.izx())); break;
      case 0xb1: this.a = this.nz(this.rd(this.izy(1))); break;
      case 0xa2: this.x = this.nz(this.fetch()); break;
      case 0xa6: this.x = this.nz(this.rd(this.zp())); break;
      case 0xb6: this.x = this.nz(this.rd(this.zpy())); break;
      case 0xae: this.x = this.nz(this.rd(this.abs())); break;
      case 0xbe: this.x = this.nz(this.rd(this.absy(1))); break;
      case 0xa0: this.y = this.nz(this.fetch()); break;
      case 0xa4: this.y = this.nz(this.rd(this.zp())); break;
      case 0xb4: this.y = this.nz(this.rd(this.zpx())); break;
      case 0xac: this.y = this.nz(this.rd(this.abs())); break;
      case 0xbc: this.y = this.nz(this.rd(this.absx(1))); break;
      // stores
      case 0x85: this.wr(this.zp(), this.a); break;
      case 0x95: this.wr(this.zpx(), this.a); break;
      case 0x8d: this.wr(this.abs(), this.a); break;
      case 0x9d: this.wr(this.absx(0), this.a); break;
      case 0x99: this.wr(this.absy(0), this.a); break;
      case 0x81: this.wr(this.izx(), this.a); break;
      case 0x91: this.wr(this.izy(0), this.a); break;
      case 0x86: this.wr(this.zp(), this.x); break;
      case 0x96: this.wr(this.zpy(), this.x); break;
      case 0x8e: this.wr(this.abs(), this.x); break;
      case 0x84: this.wr(this.zp(), this.y); break;
      case 0x94: this.wr(this.zpx(), this.y); break;
      case 0x8c: this.wr(this.abs(), this.y); break;
      // transfers
      case 0xaa: this.x = this.nz(this.a); break;
      case 0xa8: this.y = this.nz(this.a); break;
      case 0x8a: this.a = this.nz(this.x); break;
      case 0x98: this.a = this.nz(this.y); break;
      case 0xba: this.x = this.nz(this.s); break;
      case 0x9a: this.s = this.x; break;
      // stack
      case 0x48: this.push(this.a); break;
      case 0x08: this.push(this.p | B | U); break;
      case 0x68: this.a = this.nz(this.pop()); break;
      case 0x28: this.p = (this.pop() & ~B) | U; break;
      // logic / arithmetic
      case 0x29: this.a = this.nz(this.a & this.fetch()); break;
      case 0x25: this.a = this.nz(this.a & this.rd(this.zp())); break;
      case 0x35: this.a = this.nz(this.a & this.rd(this.zpx())); break;
      case 0x2d: this.a = this.nz(this.a & this.rd(this.abs())); break;
      case 0x3d: this.a = this.nz(this.a & this.rd(this.absx(1))); break;
      case 0x39: this.a = this.nz(this.a & this.rd(this.absy(1))); break;
      case 0x21: this.a = this.nz(this.a & this.rd(this.izx())); break;
      case 0x31: this.a = this.nz(this.a & this.rd(this.izy(1))); break;
      case 0x09: this.a = this.nz(this.a | this.fetch()); break;
      case 0x05: this.a = this.nz(this.a | this.rd(this.zp())); break;
      case 0x15: this.a = this.nz(this.a | this.rd(this.zpx())); break;
      case 0x0d: this.a = this.nz(this.a | this.rd(this.abs())); break;
      case 0x1d: this.a = this.nz(this.a | this.rd(this.absx(1))); break;
      case 0x19: this.a = this.nz(this.a | this.rd(this.absy(1))); break;
      case 0x01: this.a = this.nz(this.a | this.rd(this.izx())); break;
      case 0x11: this.a = this.nz(this.a | this.rd(this.izy(1))); break;
      case 0x49: this.a = this.nz(this.a ^ this.fetch()); break;
      case 0x45: this.a = this.nz(this.a ^ this.rd(this.zp())); break;
      case 0x55: this.a = this.nz(this.a ^ this.rd(this.zpx())); break;
      case 0x4d: this.a = this.nz(this.a ^ this.rd(this.abs())); break;
      case 0x5d: this.a = this.nz(this.a ^ this.rd(this.absx(1))); break;
      case 0x59: this.a = this.nz(this.a ^ this.rd(this.absy(1))); break;
      case 0x41: this.a = this.nz(this.a ^ this.rd(this.izx())); break;
      case 0x51: this.a = this.nz(this.a ^ this.rd(this.izy(1))); break;
      case 0x69: this.adc(this.fetch()); break;
      case 0x65: this.adc(this.rd(this.zp())); break;
      case 0x75: this.adc(this.rd(this.zpx())); break;
      case 0x6d: this.adc(this.rd(this.abs())); break;
      case 0x7d: this.adc(this.rd(this.absx(1))); break;
      case 0x79: this.adc(this.rd(this.absy(1))); break;
      case 0x61: this.adc(this.rd(this.izx())); break;
      case 0x71: this.adc(this.rd(this.izy(1))); break;
      case 0xe9: case 0xeb: this.sbc(this.fetch()); break;
      case 0xe5: this.sbc(this.rd(this.zp())); break;
      case 0xf5: this.sbc(this.rd(this.zpx())); break;
      case 0xed: this.sbc(this.rd(this.abs())); break;
      case 0xfd: this.sbc(this.rd(this.absx(1))); break;
      case 0xf9: this.sbc(this.rd(this.absy(1))); break;
      case 0xe1: this.sbc(this.rd(this.izx())); break;
      case 0xf1: this.sbc(this.rd(this.izy(1))); break;
      case 0xc9: this.cmp(this.a, this.fetch()); break;
      case 0xc5: this.cmp(this.a, this.rd(this.zp())); break;
      case 0xd5: this.cmp(this.a, this.rd(this.zpx())); break;
      case 0xcd: this.cmp(this.a, this.rd(this.abs())); break;
      case 0xdd: this.cmp(this.a, this.rd(this.absx(1))); break;
      case 0xd9: this.cmp(this.a, this.rd(this.absy(1))); break;
      case 0xc1: this.cmp(this.a, this.rd(this.izx())); break;
      case 0xd1: this.cmp(this.a, this.rd(this.izy(1))); break;
      case 0xe0: this.cmp(this.x, this.fetch()); break;
      case 0xe4: this.cmp(this.x, this.rd(this.zp())); break;
      case 0xec: this.cmp(this.x, this.rd(this.abs())); break;
      case 0xc0: this.cmp(this.y, this.fetch()); break;
      case 0xc4: this.cmp(this.y, this.rd(this.zp())); break;
      case 0xcc: this.cmp(this.y, this.rd(this.abs())); break;
      case 0x24: this.bit(this.rd(this.zp())); break;
      case 0x2c: this.bit(this.rd(this.abs())); break;
      // inc / dec
      case 0xe6: this.rmw(this.zp(), v => this.nz((v + 1) & 0xff)); break;
      case 0xf6: this.rmw(this.zpx(), v => this.nz((v + 1) & 0xff)); break;
      case 0xee: this.rmw(this.abs(), v => this.nz((v + 1) & 0xff)); break;
      case 0xfe: this.rmw(this.absx(0), v => this.nz((v + 1) & 0xff)); break;
      case 0xc6: this.rmw(this.zp(), v => this.nz((v - 1) & 0xff)); break;
      case 0xd6: this.rmw(this.zpx(), v => this.nz((v - 1) & 0xff)); break;
      case 0xce: this.rmw(this.abs(), v => this.nz((v - 1) & 0xff)); break;
      case 0xde: this.rmw(this.absx(0), v => this.nz((v - 1) & 0xff)); break;
      case 0xe8: this.x = this.nz((this.x + 1) & 0xff); break;
      case 0xca: this.x = this.nz((this.x - 1) & 0xff); break;
      case 0xc8: this.y = this.nz((this.y + 1) & 0xff); break;
      case 0x88: this.y = this.nz((this.y - 1) & 0xff); break;
      // shifts
      case 0x0a: this.a = this.asl(this.a); break;
      case 0x06: this.rmw(this.zp(), this.asl); break;
      case 0x16: this.rmw(this.zpx(), this.asl); break;
      case 0x0e: this.rmw(this.abs(), this.asl); break;
      case 0x1e: this.rmw(this.absx(0), this.asl); break;
      case 0x4a: this.a = this.lsr(this.a); break;
      case 0x46: this.rmw(this.zp(), this.lsr); break;
      case 0x56: this.rmw(this.zpx(), this.lsr); break;
      case 0x4e: this.rmw(this.abs(), this.lsr); break;
      case 0x5e: this.rmw(this.absx(0), this.lsr); break;
      case 0x2a: this.a = this.rol(this.a); break;
      case 0x26: this.rmw(this.zp(), this.rol); break;
      case 0x36: this.rmw(this.zpx(), this.rol); break;
      case 0x2e: this.rmw(this.abs(), this.rol); break;
      case 0x3e: this.rmw(this.absx(0), this.rol); break;
      case 0x6a: this.a = this.ror(this.a); break;
      case 0x66: this.rmw(this.zp(), this.ror); break;
      case 0x76: this.rmw(this.zpx(), this.ror); break;
      case 0x6e: this.rmw(this.abs(), this.ror); break;
      case 0x7e: this.rmw(this.absx(0), this.ror); break;
      // jumps
      case 0x4c: this.pc = this.fetch16(); break;
      case 0x6c: { a = this.fetch16(); const hi = (a & 0xff00) | ((a + 1) & 0xff); this.pc = this.rd(a) | (this.rd(hi) << 8); break; }
      case 0x20: { a = this.fetch16(); const r = (this.pc - 1) & 0xffff; this.push(r >> 8); this.push(r & 0xff); this.pc = a; break; }
      case 0x60: { const lo = this.pop(); this.pc = ((lo | (this.pop() << 8)) + 1) & 0xffff; break; }
      case 0x40: { this.p = (this.pop() & ~B) | U; const lo = this.pop(); this.pc = lo | (this.pop() << 8); break; }
      case 0x00: { this.pc = (this.pc + 1) & 0xffff; this.push(this.pc >> 8); this.push(this.pc & 0xff); this.push(this.p | B | U); this.p |= I; this.pc = this.rd(0x1ffe) | (this.rd(0x1fff) << 8); break; }
      // branches
      case 0x10: this.branch(!(this.p & N)); break;
      case 0x30: this.branch(this.p & N); break;
      case 0x50: this.branch(!(this.p & V)); break;
      case 0x70: this.branch(this.p & V); break;
      case 0x90: this.branch(!(this.p & C)); break;
      case 0xb0: this.branch(this.p & C); break;
      case 0xd0: this.branch(!(this.p & Z)); break;
      case 0xf0: this.branch(this.p & Z); break;
      // flags
      case 0x18: this.p &= ~C; break;
      case 0x38: this.p |= C; break;
      case 0x58: this.p &= ~I; break;
      case 0x78: this.p |= I; break;
      case 0xb8: this.p &= ~V; break;
      case 0xd8: this.p &= ~D; break;
      case 0xf8: this.p |= D; break;
      case 0xea: break;
      // ---- illegal opcodes commonly used by 2600 code ----
      case 0x1a: case 0x3a: case 0x5a: case 0x7a: case 0xda: case 0xfa: break;          // NOP
      case 0x80: case 0x82: case 0x89: case 0xc2: case 0xe2: this.fetch(); break;          // NOP #imm
      case 0x04: case 0x44: case 0x64: this.rd(this.zp()); break;                          // NOP zp
      case 0x14: case 0x34: case 0x54: case 0x74: case 0xd4: case 0xf4: this.rd(this.zpx()); break;
      case 0x0c: this.rd(this.abs()); break;                                                // NOP abs (SKW)
      case 0x1c: case 0x3c: case 0x5c: case 0x7c: case 0xdc: case 0xfc: this.rd(this.absx(1)); break;
      case 0xa7: this.a = this.x = this.nz(this.rd(this.zp())); break;                     // LAX
      case 0xb7: this.a = this.x = this.nz(this.rd(this.zpy())); break;
      case 0xaf: this.a = this.x = this.nz(this.rd(this.abs())); break;
      case 0xbf: this.a = this.x = this.nz(this.rd(this.absy(1))); break;
      case 0xa3: this.a = this.x = this.nz(this.rd(this.izx())); break;
      case 0xb3: this.a = this.x = this.nz(this.rd(this.izy(1))); break;
      case 0x87: this.wr(this.zp(), this.a & this.x); break;                                // SAX
      case 0x97: this.wr(this.zpy(), this.a & this.x); break;
      case 0x8f: this.wr(this.abs(), this.a & this.x); break;
      case 0x83: this.wr(this.izx(), this.a & this.x); break;
      case 0xc7: v = this.rmw(this.zp(), v => (v - 1) & 0xff); this.cmp(this.a, v); break;  // DCP
      case 0xd7: v = this.rmw(this.zpx(), v => (v - 1) & 0xff); this.cmp(this.a, v); break;
      case 0xcf: v = this.rmw(this.abs(), v => (v - 1) & 0xff); this.cmp(this.a, v); break;
      case 0xdf: v = this.rmw(this.absx(0), v => (v - 1) & 0xff); this.cmp(this.a, v); break;
      case 0xdb: v = this.rmw(this.absy(0), v => (v - 1) & 0xff); this.cmp(this.a, v); break;
      case 0xe7: v = this.rmw(this.zp(), v => (v + 1) & 0xff); this.sbc(v); break;          // ISB
      case 0xf7: v = this.rmw(this.zpx(), v => (v + 1) & 0xff); this.sbc(v); break;
      case 0xef: v = this.rmw(this.abs(), v => (v + 1) & 0xff); this.sbc(v); break;
      case 0xff: v = this.rmw(this.absx(0), v => (v + 1) & 0xff); this.sbc(v); break;
      case 0x4b: this.a = this.lsr(this.a & this.fetch()); break;                            // ALR
      case 0x0b: case 0x2b: this.a = this.nz(this.a & this.fetch()); this.p = (this.p & ~C) | (this.a >> 7); break; // ANC
      case 0xcb: { const t = (this.a & this.x) - this.fetch(); this.p = (this.p & ~C) | (t >= 0 ? C : 0); this.x = this.nz(t & 0xff); break; } // SBX
      default:
        this.jammed = true; this.jamOp = op; this.jamPc = (this.pc - 1) & 0xffff;
    }
    return this.base + this.extra;
  }
}
