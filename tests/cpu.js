// CPU spot checks against known 6502 results (flat 8K bus).
import { CPU } from '../emu/cpu.js';
import { assemble } from '../tools/asm.js';
let fails = 0;
function run(src, check) {
  const { bin } = assemble(`  org $1000\n${src}\n  .byte $02\n  org $1ffc\n  .word $1000\n  .word $1000\n`);
  const mem = new Uint8Array(0x2000); mem.set(bin, 0x1000);
  const cpu = new CPU({ read: a => mem[a], write: (a, v) => { mem[a] = v; } });
  cpu.reset(); let n = 0;
  while (!cpu.jammed && n++ < 100000) cpu.step();
  const r = check(cpu, mem);
  if (r !== true) { fails++; console.log('FAIL', JSON.stringify(src.trim().split('\n').slice(0, 3)), r); }
}
const flag = (c, f) => (c.p & f) ? 1 : 0;
run(`  sed\n  clc\n  lda #$58\n  adc #$46`, c => c.a === 0x04 && flag(c, 1) === 1 || `a=${c.a.toString(16)}`);
run(`  sed\n  sec\n  lda #$46\n  sbc #$12`, c => c.a === 0x34 && flag(c, 1) === 1 || `a=${c.a.toString(16)}`);
run(`  sed\n  sec\n  lda #$12\n  sbc #$21`, c => c.a === 0x91 && flag(c, 1) === 0 || `a=${c.a.toString(16)}`);
run(`  cld\n  clc\n  lda #$7f\n  adc #$01`, c => c.a === 0x80 && flag(c, 64) === 1 || `v`);
run(`  ldx #5\n  lda #0\nl clc\n  adc #3\n  dex\n  bne l`, c => c.a === 15 || `a=${c.a}`);
run(`  ldx #$ff\n  txs\n  lda #$42\n  pha\n  lda #0\n  pla`, c => c.a === 0x42 && c.s === 0xff || `a=${c.a}`);
run(`  jsr sub\n  lda #1\n  .byte $02\nsub ldx #9\n  rts`, c => c.a === 1 && c.x === 9 || 'jsr');
run(`  lda #$80\n  sta $90\n  asl $90\n  lda $90`, c => (c.a === 0 && flag(c, 1) === 1 && flag(c, 2) === 1) || 'asl');
run(`  lda #$34\n  sta $90\n  lax $90`, c => c.x === 0x34 || 'lax');
run(`  lda #5\n  sta $90\n  lda #4\n  dcp $90`, c => flag(c, 2) === 1 || 'dcp');
console.log(fails ? `${fails} CPU checks FAILED` : 'cpu: all checks pass');
process.exitCode = fails ? 1 : 0;
