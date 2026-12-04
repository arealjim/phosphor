// A small DASM-flavoured 6502 assembler, enough to build Atari 2600 cartridges.
// Supports: labels (global, .local), = / EQU / SET, ORG / RORG, SEG / SEG.U, DS, .BYTE/BYTE/DC.B,
// .WORD/WORD/DC.W, HEX, ALIGN, REPEAT/REPEND, IF/IFCONST/IFNCONST/ELSE/ENDIF, MAC/ENDM ({1}..{9}),
// INCLUDE, INCBIN, ECHO, ERR, mnemonic.w to force absolute addressing, and illegal opcodes
// LAX SAX DCP ISB NOP(zp/imm/abs).
// Usage (node): node tools/asm.js in.asm out.bin [--sym out.sym]
import fs from 'node:fs';
import path from 'node:path';

const OPS = {
  adc: { imm: 0x69, zp: 0x65, zpx: 0x75, abs: 0x6d, absx: 0x7d, absy: 0x79, izx: 0x61, izy: 0x71 },
  and: { imm: 0x29, zp: 0x25, zpx: 0x35, abs: 0x2d, absx: 0x3d, absy: 0x39, izx: 0x21, izy: 0x31 },
  asl: { acc: 0x0a, zp: 0x06, zpx: 0x16, abs: 0x0e, absx: 0x1e },
  bcc: { rel: 0x90 }, bcs: { rel: 0xb0 }, beq: { rel: 0xf0 }, bmi: { rel: 0x30 },
  bne: { rel: 0xd0 }, bpl: { rel: 0x10 }, bvc: { rel: 0x50 }, bvs: { rel: 0x70 },
  bit: { zp: 0x24, abs: 0x2c }, brk: { imp: 0x00 },
  clc: { imp: 0x18 }, cld: { imp: 0xd8 }, cli: { imp: 0x58 }, clv: { imp: 0xb8 },
  cmp: { imm: 0xc9, zp: 0xc5, zpx: 0xd5, abs: 0xcd, absx: 0xdd, absy: 0xd9, izx: 0xc1, izy: 0xd1 },
  cpx: { imm: 0xe0, zp: 0xe4, abs: 0xec }, cpy: { imm: 0xc0, zp: 0xc4, abs: 0xcc },
  dec: { zp: 0xc6, zpx: 0xd6, abs: 0xce, absx: 0xde }, dex: { imp: 0xca }, dey: { imp: 0x88 },
  eor: { imm: 0x49, zp: 0x45, zpx: 0x55, abs: 0x4d, absx: 0x5d, absy: 0x59, izx: 0x41, izy: 0x51 },
  inc: { zp: 0xe6, zpx: 0xf6, abs: 0xee, absx: 0xfe }, inx: { imp: 0xe8 }, iny: { imp: 0xc8 },
  jmp: { abs: 0x4c, ind: 0x6c }, jsr: { abs: 0x20 },
  lda: { imm: 0xa9, zp: 0xa5, zpx: 0xb5, abs: 0xad, absx: 0xbd, absy: 0xb9, izx: 0xa1, izy: 0xb1 },
  ldx: { imm: 0xa2, zp: 0xa6, zpy: 0xb6, abs: 0xae, absy: 0xbe },
  ldy: { imm: 0xa0, zp: 0xa4, zpx: 0xb4, abs: 0xac, absx: 0xbc },
  lsr: { acc: 0x4a, zp: 0x46, zpx: 0x56, abs: 0x4e, absx: 0x5e }, nop: { imp: 0xea, imm: 0x80, zp: 0x04, zpx: 0x14, abs: 0x0c, absx: 0x1c },
  ora: { imm: 0x09, zp: 0x05, zpx: 0x15, abs: 0x0d, absx: 0x1d, absy: 0x19, izx: 0x01, izy: 0x11 },
  pha: { imp: 0x48 }, php: { imp: 0x08 }, pla: { imp: 0x68 }, plp: { imp: 0x28 },
  rol: { acc: 0x2a, zp: 0x26, zpx: 0x36, abs: 0x2e, absx: 0x3e },
  ror: { acc: 0x6a, zp: 0x66, zpx: 0x76, abs: 0x6e, absx: 0x7e },
  rti: { imp: 0x40 }, rts: { imp: 0x60 },
  sbc: { imm: 0xe9, zp: 0xe5, zpx: 0xf5, abs: 0xed, absx: 0xfd, absy: 0xf9, izx: 0xe1, izy: 0xf1 },
  sec: { imp: 0x38 }, sed: { imp: 0xf8 }, sei: { imp: 0x78 },
  sta: { zp: 0x85, zpx: 0x95, abs: 0x8d, absx: 0x9d, absy: 0x99, izx: 0x81, izy: 0x91 },
  stx: { zp: 0x86, zpy: 0x96, abs: 0x8e }, sty: { zp: 0x84, zpx: 0x94, abs: 0x8c },
  tax: { imp: 0xaa }, tay: { imp: 0xa8 }, tsx: { imp: 0xba }, txa: { imp: 0x8a }, txs: { imp: 0x9a }, tya: { imp: 0x98 },
  lax: { zp: 0xa7, zpy: 0xb7, abs: 0xaf, absy: 0xbf, izx: 0xa3, izy: 0xb3 },
  sax: { zp: 0x87, zpy: 0x97, abs: 0x8f, izx: 0x83 },
  dcp: { zp: 0xc7, zpx: 0xd7, abs: 0xcf, absx: 0xdf, absy: 0xdb },
  isb: { zp: 0xe7, zpx: 0xf7, abs: 0xef, absx: 0xff },
  alr: { imm: 0x4b }, anc: { imm: 0x0b }, sbx: { imm: 0xcb },
};
const SIZE = { imp: 1, acc: 1, imm: 2, zp: 2, zpx: 2, zpy: 2, abs: 3, absx: 3, absy: 3, ind: 3, izx: 2, izy: 2, rel: 2 };

class AsmError extends Error {}

export function assemble(source, opts = {}) {
  const readFile = opts.readFile || (p => fs.readFileSync(p, 'utf8'));
  const baseDir = opts.baseDir || '.';
  let symbols = new Map(), prevSymbols = new Map();
  let result;
  for (let pass = 0; pass < 12; pass++) {
    const st = runPass(source, { readFile, baseDir, prev: prevSymbols, final: false });
    let changed = st.symbols.size !== prevSymbols.size;
    if (!changed) for (const [k, v] of st.symbols) if (prevSymbols.get(k) !== v) { changed = true; break; }
    prevSymbols = st.symbols;
    if (!changed && pass > 0) { result = runPass(source, { readFile, baseDir, prev: prevSymbols, final: true }); break; }
  }
  if (!result) result = runPass(source, { readFile, baseDir, prev: prevSymbols, final: true });
  return result;
}

function runPass(source, ctx) {
  const st = {
    symbols: new Map(), prev: ctx.prev, final: ctx.final,
    pc: 0, rorgDelta: 0, firstOrg: null, uninit: false,
    out: new Map(), maxOff: 0, lastGlobal: '', macros: new Map(), echo: [],
    readFile: ctx.readFile, baseDir: ctx.baseDir, unresolved: false, uid: 0, banks: new Map(),
  };
  processLines(splitLines(source, 'main'), st, ctx.baseDir);
  // build binary
  const size = st.maxOff;
  const bin = new Uint8Array(size).fill(0xff);
  for (const [o, b] of st.out) if (o >= 0 && o < size) bin[o] = b;
  return { bin, symbols: st.symbols, banks: st.banks, echo: st.echo };
}

function splitLines(src, file) {
  return src.split(/\r?\n/).map((t, i) => ({ t, file, n: i + 1 }));
}

function processLines(lines, st, dir) {
  const condStack = [];
  const active = () => condStack.every(c => c.on);
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    try {
      const p = parseLine(L.t);
      const op = p.op ? p.op.toLowerCase() : '';
      // conditionals are processed even when inactive
      if (op === 'if' || op === 'ifconst' || op === 'ifnconst') {
        let on = false;
        if (active()) {
          if (op === 'if') on = !!evalExpr(p.args, st, true);
          else { const known = isKnown(p.args.trim(), st); on = op === 'ifconst' ? known : !known; }
        }
        condStack.push({ on, parentOn: active(), done: on });
        continue;
      }
      if (op === 'else') { const c = condStack[condStack.length - 1]; c.on = !c.done && condStack.slice(0, -1).every(x => x.on); c.done = true; continue; }
      if (op === 'endif' || op === 'eif') { condStack.pop(); continue; }
      if (!active()) continue;

      if (op === 'mac' || op === 'macro') {
        const name = p.args.trim().toLowerCase(); const body = [];
        i++;
        while (i < lines.length && !/^\s*endm\b/i.test(lines[i].t)) { body.push(lines[i]); i++; }
        st.macros.set(name, body);
        continue;
      }
      if (op === 'repeat' || op === 'rept') {
        const n = evalExpr(p.args, st, true) | 0; const body = []; let depth = 1;
        i++;
        while (i < lines.length) {
          const o = (parseLine(lines[i].t).op || '').toLowerCase();
          if (o === 'repeat' || o === 'rept') depth++;
          if (o === 'repend' || o === 'endr') { if (--depth === 0) break; }
          body.push(lines[i]); i++;
        }
        if (p.label) defineLabel(p.label, st);
        for (let k = 0; k < n; k++) processLines(body, st, dir);
        continue;
      }

      if (p.label && !(op === '=' || op === 'equ' || op === 'set')) defineLabel(p.label, st);
      if (!op) continue;

      if (op === '=' || op === 'equ' || op === 'set') {
        const name = qualify(p.label, st);
        const v = evalExpr(p.args, st, false);
        if (v !== undefined) st.symbols.set(name, v);
        continue;
      }
      if (st.macros.has(op)) {
        const args = splitArgs(p.args);
        const id = ++st.uid;
        const body = st.macros.get(op).map(l => ({ ...l, t: l.t.replace(/\{(\d)\}/g, (_, d) => args[+d - 1] ?? '').replace(/\{uid\}/gi, String(id)) }));
        processLines(body, st, dir);
        continue;
      }
      directiveOrOp(op, p, st, dir, L);
    } catch (e) {
      if (e instanceof AsmError || e instanceof Error) {
        if (!e.located) { e.message = `${L.file}:${L.n}: ${e.message}\n    ${L.t}`; e.located = true; }
      }
      throw e;
    }
  }
}

function parseLine(text) {
  // strip comments (not inside quotes)
  let s = '', q = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { s += c; if (c === q) q = null; continue; }
    if (c === '"' || (c === "'" && /[#,(\s]|^$/.test(s.slice(-1)))) { q = c; s += c; continue; }
    if (c === ';') break;
    s += c;
  }
  let label = null, rest = s;
  if (/^[^\s]/.test(s)) {
    const m = s.match(/^([.A-Za-z_][\w.]*):?/);
    if (m) { label = m[1]; rest = s.slice(m[0].length); }
  }
  rest = rest.trim();
  if (!rest) return { label, op: null, args: '' };
  // "name = value" form
  let m = rest.match(/^(=|equ\b|set\b)\s*(.*)$/i);
  if (m) return { label, op: m[1].toLowerCase(), args: m[2] };
  m = rest.match(/^([.\w]+)\s*(.*)$/);
  if (!m) throw new AsmError(`cannot parse "${rest}"`);
  return { label, op: m[1], args: m[2] };
}

function qualify(name, st) {
  if (name.startsWith('.')) return st.lastGlobal + name;
  return name;
}
function defineLabel(name, st) {
  if (!name.startsWith('.')) st.lastGlobal = name;
  st.symbols.set(qualify(name, st), st.pc);
  // remember which 4K bank of the file a code label lives in (for profilers / debuggers)
  if (!st.uninit && st.firstOrg !== null) st.banks.set(qualify(name, st), (st.pc - st.rorgDelta - st.firstOrg) >> 12);
}
function isKnown(name, st) { return st.symbols.has(qualify(name, st)) || st.prev.has(qualify(name, st)); }

function emit(st, b) {
  if (st.uninit) { st.pc++; return; }
  if (st.firstOrg === null) throw new AsmError('code before ORG');
  const off = st.pc - st.rorgDelta - st.firstOrg;
  st.out.set(off, b & 0xff);
  if (off + 1 > st.maxOff) st.maxOff = off + 1;
  st.pc++;
}

function directiveOrOp(op, p, st, dir, L) {
  const d = op.replace(/^\./, '');
  switch (d) {
    case 'processor': return;
    case 'list': case 'subroutine': if (d === 'subroutine') st.lastGlobal = '_sub' + (++st.uid); return;
    case 'include': {
      const f = p.args.trim().replace(/^["']|["']$/g, '');
      const full = path.resolve(dir, f);
      const src = st.readFile(full);
      processLines(splitLines(src, f), st, path.dirname(full));
      return;
    }
    case 'incbin': {
      const f = p.args.trim().replace(/^["']|["']$/g, '');
      const data = fs.readFileSync(path.resolve(dir, f));
      for (const b of data) emit(st, b);
      return;
    }
    case 'seg': st.uninit = false; return;
    case 'seg.u': st.uninit = true; return;
    case 'org': {
      const [a, fill] = splitArgs(p.args).map(x => evalExpr(x, st, true));
      if (st.uninit) { st.pc = a; return; }
      if (st.firstOrg === null) st.firstOrg = a;
      const newOff = a - st.firstOrg;
      if (fill !== undefined) { // pad from current to new
        let off = st.pc - st.rorgDelta - st.firstOrg;
        while (off < newOff) { st.out.set(off, fill & 0xff); off++; }
      }
      st.pc = a; st.rorgDelta = 0;
      if (newOff > st.maxOff) st.maxOff = newOff;
      return;
    }
    case 'rorg': {
      const a = evalExpr(p.args, st, true);
      const off = st.pc - st.rorgDelta; // file-address
      st.rorgDelta = a - off; st.pc = a; return;
    }
    case 'rend': st.pc -= st.rorgDelta; st.rorgDelta = 0; return;
    case 'ds': case 'ds.b': {
      const [n, fill] = splitArgs(p.args).map(x => evalExpr(x, st, true));
      for (let k = 0; k < n; k++) emit(st, fill ?? 0);
      return;
    }
    case 'byte': case 'db': case 'dc.b': case 'dc': {
      for (const a of splitArgs(p.args)) {
        const t = a.trim();
        if (t.startsWith('"')) { for (const ch of t.slice(1, -1)) emit(st, ch.charCodeAt(0)); }
        else emit(st, evalExpr(t, st, false) ?? 0);
      }
      return;
    }
    case 'word': case 'dw': case 'dc.w': {
      for (const a of splitArgs(p.args)) { const v = evalExpr(a, st, false) ?? 0; emit(st, v); emit(st, v >> 8); }
      return;
    }
    case 'hex': {
      const h = p.args.replace(/\s+/g, '');
      for (let k = 0; k < h.length; k += 2) emit(st, parseInt(h.substr(k, 2), 16));
      return;
    }
    case 'align': {
      const [n, fill] = splitArgs(p.args).map(x => evalExpr(x, st, true));
      while (st.pc % n) emit(st, fill ?? 0);
      return;
    }
    case 'echo': {
      if (st.final) st.echo.push(splitArgs(p.args).map(a => { const t = a.trim(); if (t.startsWith('"')) return t.slice(1, -1); const v = evalExpr(t, st, false); return v === undefined ? '?' : '$' + v.toString(16); }).join(' '));
      return;
    }
    case 'err': throw new AsmError('ERR: ' + p.args);
    case 'assert': {
      if (st.final) { const [e, ...msg] = splitArgs(p.args); if (!evalExpr(e, st, true)) throw new AsmError('assert failed: ' + (msg.join(',') || e)); }
      return;
    }
  }
  instruction(op, p.args, st);
}

function instruction(opRaw, argStr, st) {
  let op = opRaw.toLowerCase(), forceAbs = false;
  if (op.endsWith('.w')) { forceAbs = true; op = op.slice(0, -2); }
  if (op.endsWith('.b')) op = op.slice(0, -2);
  const modes = OPS[op];
  if (!modes) throw new AsmError(`unknown instruction "${opRaw}"`);
  const a = argStr.trim();
  let mode, val;
  if (!a) mode = modes.imp !== undefined ? 'imp' : 'acc';
  else if (/^a$/i.test(a) && modes.acc !== undefined) mode = 'acc';
  else if (a.startsWith('#')) { mode = 'imm'; val = evalExpr(a.slice(1), st, false); }
  else if (modes.rel !== undefined) { mode = 'rel'; val = evalExpr(a, st, false); }
  else {
    let m;
    if ((m = a.match(/^\((.*)\)\s*,\s*y$/i))) { mode = 'izy'; val = evalExpr(m[1], st, false); }
    else if ((m = a.match(/^\((.*),\s*x\s*\)$/i))) { mode = 'izx'; val = evalExpr(m[1], st, false); }
    else if (op === 'jmp' && (m = a.match(/^\((.*)\)$/))) { mode = 'ind'; val = evalExpr(m[1], st, false); }
    else {
      let idx = '';
      if ((m = a.match(/^(.*),\s*([xy])$/i))) { idx = m[2].toLowerCase(); val = evalExpr(m[1], st, false); }
      else val = evalExpr(a, st, false);
      const small = val !== undefined && val >= 0 && val < 256 && !forceAbs;
      const zpm = idx ? 'zp' + idx : 'zp', abm = idx ? 'abs' + idx : 'abs';
      if (small && modes[zpm] !== undefined) mode = zpm;
      else if (modes[abm] !== undefined) mode = abm;
      else if (modes[zpm] !== undefined) mode = zpm;
      else throw new AsmError(`bad addressing mode for ${op}`);
    }
  }
  const code = modes[mode];
  if (code === undefined) throw new AsmError(`${op} does not support ${mode}`);
  if (val === undefined && SIZE[mode] > 1) { if (st.final) throw new AsmError(`undefined symbol in "${a}"`); val = 0; }
  if (val === undefined) val = 0;
  emit(st, code);
  if (mode === 'rel') {
    const off = val - (st.pc + 1);
    if (st.final && (off < -128 || off > 127)) throw new AsmError(`branch out of range (${off})`);
    emit(st, off & 0xff);
  } else if (SIZE[mode] === 2) {
    if (st.final && mode === 'imm' && (val < -128 || val > 255)) throw new AsmError(`immediate value out of range ${val}`);
    emit(st, val);
  } else if (SIZE[mode] === 3) { emit(st, val); emit(st, val >> 8); }
}

function splitArgs(s) {
  const out = []; let cur = '', depth = 0, q = null;
  for (const c of s) {
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === '"') { q = c; cur += c; continue; }
    if (c === '(' || c === '[') depth++;
    if (c === ')' || c === ']') depth--;
    if (c === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim() !== '') out.push(cur);
  return out.map(x => x.trim());
}

// ---- expression evaluator (returns undefined when a symbol is not yet known) ----
function evalExpr(src, st, required) {
  const toks = tokenize(src);
  let i = 0, unknown = false;
  const peek = () => toks[i], next = () => toks[i++];
  function primary() {
    const t = next();
    if (!t) throw new AsmError(`bad expression "${src}"`);
    if (t.t === 'num') return t.v;
    if (t.t === 'op' && (t.v === '(' || t.v === '[')) { const v = binary(0); next(); return v; }
    if (t.t === 'op' && t.v === '-') return -primary();
    if (t.t === 'op' && t.v === '~') return ~primary();
    if (t.t === 'op' && t.v === '!') return primary() ? 0 : 1;
    if (t.t === 'op' && t.v === '<') return primary() & 0xff;
    if (t.t === 'op' && t.v === '>') return (primary() >> 8) & 0xff;
    if (t.t === 'op' && (t.v === '*' || t.v === '.')) return st.pc;
    if (t.t === 'id') {
      const name = qualify(t.v, st);
      if (st.symbols.has(name)) return st.symbols.get(name);
      if (st.prev.has(name)) return st.prev.get(name);
      unknown = true; return 0;
    }
    throw new AsmError(`unexpected "${t.v}" in "${src}"`);
  }
  const PREC = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };
  function binary(minP) {
    let l = primary();
    for (;;) {
      const t = peek();
      if (!t || t.t !== 'op' || !(t.v in PREC)) break;
      const p = PREC[t.v]; if (p <= minP) break;
      next();
      const r = binary(p);
      switch (t.v) {
        case '+': l = l + r; break; case '-': l = l - r; break; case '*': l = l * r; break;
        case '/': l = r ? Math.trunc(l / r) : 0; break; case '%': l = r ? l % r : 0; break;
        case '&': l = l & r; break; case '|': l = l | r; break; case '^': l = l ^ r; break;
        case '<<': l = l << r; break; case '>>': l = l >> r; break;
        case '==': l = +(l === r); break; case '!=': l = +(l !== r); break;
        case '<': l = +(l < r); break; case '>': l = +(l > r); break; case '<=': l = +(l <= r); break; case '>=': l = +(l >= r); break;
        case '&&': l = +(l && r); break; case '||': l = +(l || r); break;
      }
    }
    return l;
  }
  const v = binary(0);
  if (i < toks.length) throw new AsmError(`trailing junk in expression "${src}"`);
  if (unknown) { if (required && st.final) throw new AsmError(`undefined symbol in "${src}"`); return required ? 0 : undefined; }
  return v;
}

function tokenize(s) {
  const out = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    let m;
    const r = s.slice(i);
    if ((m = r.match(/^\$[0-9a-fA-F]+/))) { out.push({ t: 'num', v: parseInt(m[0].slice(1), 16) }); i += m[0].length; continue; }
    if ((m = r.match(/^%[01]+/))) { out.push({ t: 'num', v: parseInt(m[0].slice(1), 2) }); i += m[0].length; continue; }
    if ((m = r.match(/^[0-9]+/))) { out.push({ t: 'num', v: parseInt(m[0], 10) }); i += m[0].length; continue; }
    if ((m = r.match(/^'(.)'?/))) { out.push({ t: 'num', v: m[1].charCodeAt(0) }); i += m[0].length; continue; }
    if ((m = r.match(/^[A-Za-z_][\w.]*|^\.[A-Za-z_][\w.]*/))) { out.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
    if ((m = r.match(/^(<<|>>|==|!=|<=|>=|&&|\|\|)/))) { out.push({ t: 'op', v: m[0] }); i += 2; continue; }
    out.push({ t: 'op', v: c }); i++;
  }
  return out;
}

// ---- CLI ----
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const [inp, outp, ...rest] = process.argv.slice(2);
  if (!inp || !outp) { console.error('usage: node tools/asm.js in.asm out.bin [--sym out.sym]'); process.exit(2); }
  try {
    const src = fs.readFileSync(inp, 'utf8');
    const r = assemble(src, { baseDir: path.dirname(path.resolve(inp)) });
    fs.writeFileSync(outp, r.bin);
    for (const e of r.echo) console.log(e);
    const si = rest.indexOf('--sym');
    if (si >= 0) fs.writeFileSync(rest[si + 1], [...r.symbols].sort((a, b) => a[1] - b[1]).map(([k, v]) => `${v.toString(16).padStart(4, '0')} ${k}${r.banks.has(k) ? ' ' + r.banks.get(k) : ''}`).join('\n') + '\n');
    console.log(`${outp}: ${r.bin.length} bytes`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
