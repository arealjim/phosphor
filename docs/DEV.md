# Phosphor — developer guide

Phosphor is an Atari 2600 emulator in vanilla JavaScript plus three original cartridges,
served as a static, offline-capable web page. The games are **real 2600 ROMs**: 6502
assembly, assembled by our own assembler, run by our own emulator. Nothing in a game may
depend on the web page; a ROM should run on real hardware or in Stella.

## Layout

```
emu/          cpu.js (6507), tia.js (video + audio), vcs.js (RIOT, cartridge, console, palette)
tools/asm.js  DASM-flavoured assembler        node tools/asm.js in.asm out.bin --sym out.sym
tools/run.js  headless runner                 node tools/run.js rom.bin --frames 300 --png a.png@120
games/include vcs.h (register names), macro.h (SLEEP, VERTICAL_SYNC, CLEAN_START)
games/<id>/   one directory per game: <id>.asm, build.js (data generation), meta.json, README.md
roms/<id>.bin built cartridges the page loads
```

Build a game: `node games/<id>/build.js` (generates data includes, assembles, writes `roms/<id>.bin`).

## Assembler (tools/asm.js)

DASM subset. Labels start in column 0 (optional `:`); `.local` labels scope to the last
global label (or `SUBROUTINE`). `NAME = expr` / `EQU` / `SET`. Directives: `PROCESSOR`,
`INCLUDE "f"`, `INCBIN "f"`, `SEG` / `SEG.U` (uninitialised — use for RAM variables),
`ORG addr[,fill]`, `RORG addr`, `DS n[,fill]`, `.BYTE`/`DC.B` (numbers, `"strings"`),
`.WORD`/`DC.W`, `HEX`, `ALIGN n[,fill]`, `REPEAT n`/`REPEND`, `IF`/`IFCONST`/`IFNCONST`/`ELSE`/`ENDIF`,
`MAC name`/`ENDM` with `{1}`..`{9}` and `{uid}` (unique per expansion), `ECHO`, `ERR`, `ASSERT expr[,msg]`.
Expressions: `$hex %bin 'c' decimal`, `+ - * / % & | ^ << >> == != < > <= >= && ||`, unary `- ~ ! < (lo) > (hi)`,
`*` or `.` = current address, grouping with `( )` or `[ ]`. `lda.w` forces absolute addressing
(the classic 1-cycle delay). Illegal opcodes: `lax sax dcp isb alr anc sbx`, `nop zp/imm/abs`.
Zero-page vs absolute is chosen from the operand's value, iterating passes until stable.

Bankswitching: `ORG` sets the file offset (relative to the first ORG); `RORG` sets the address
code runs at. F8 (8K) example: `org $1000 / rorg $F000 ... org $2000 / rorg $F000`.
Put reset vectors and a bank-switch stub in every bank.

## Emulator behaviour you can rely on

- **Cartridges:** 2K, 4K, F8 (8K), F6 (16K), F4 (32K), and the Superchip variants (128 bytes
  extra RAM: write $1000-$107F, read $1080-$10FF). SC is detected when the first 256 bytes of
  every bank hold one repeated value (fill them with `ds 256,$FF` after `org`/`rorg`). Start bank = last bank.
- **CPU:** cycle counts per instruction incl. page-cross and branch penalties; register writes land
  on the instruction's last cycle (so `sta RESP0` timing is real). Decimal mode works.
- **TIA:** per-colour-clock rendering; playfield (PF0/1/2, reflect, score mode, priority), both players
  (NUSIZ copies and sizes, REFP, VDELP), both missiles (sizes, RESMP), ball (size, VDELBL),
  HMOVE (with the 8-pixel HMOVE bar when strobed at line start), collisions + CXCLR, INPT4/5.
  `RESPx` places a player at beam pixel + 5 (missiles/ball + 4); during HBLANK at pixel 3 (2).
  Mid-line playfield/colour writes work (asymmetric playfields, per-line colour gradients).
- **Audio:** both channels, all 16 AUDC waveforms (poly4/5/9, div-31, div-6, div-93), AUDF, AUDV.
  Sampled twice per scanline (~31.4 kHz) so AUDV writes once per line play back as 4-bit PCM.
- **RIOT:** 128 bytes RAM, TIM1T/TIM8T/TIM64T/T1024T, INTIM, SWCHA (P0 joystick high nibble:
  bit7 right, 6 left, 5 down, 4 up, 0 = pressed), SWCHB (bit0 RESET, bit1 SELECT, bit3 colour,
  bit6/7 difficulty, 0 = pressed), INPT4 bit7 = P0 fire (0 = pressed).
- Not emulated: paddles, the "HMOVE at odd cycles" artefacts, RSYNC, PAL.

## Rules every cartridge follows

- **Exactly 262 scanlines every frame** (3 VSYNC, ~37 VBLANK, 192 visible, ~30 overscan) — use the
  RIOT timer for VBLANK/overscan. `tools/run.js` prints a histogram; anything but `{"262":N}` is a bug.
- Fire button, joystick, RESET (start/restart) and SELECT (mode/difficulty) are the only inputs.
  The web page maps keyboard, touch and gamepad onto them.
- Attract/title screen on power-up; RESET or fire starts.
- No flicker worse than 30 Hz on any important object; prefer flicker-free designs.

## Headless runner (tools/run.js)

```
node tools/run.js roms/x.bin --frames 600 \
  --input "30:fire,60-200:right,210-260:up+fire" \   # held ranges; buttons: up down left right fire reset select
  --png shot.png@150 --strip sheet.png@300,8 \          # single frame / contact sheet of 8 consecutive frames
  --wav out.wav --ram 80-ff@200
```
PNGs are 2× scaled with 2:1 wide pixels (looks like a TV). Use them — look at your frames.
WAV is the raw TIA output at 31440 Hz.

## Profiler (tools/profile.js) — when a frame is not 262 lines

```
node tools/profile.js roms/x.bin --asm games/x/x.asm --frames 600 --input "60-64:reset,100-300:right+fire"
```
Prints the frame structure (VSYNC / top VBLANK / visible / bottom line counts, worst frames), every
**timer overrun** (a VBLANK or overscan period whose code was still running when the RIOT timer hit 0,
how many cycles over, and the labels that cost the most cycles in that period), **long kernel lines**
(77–151 cycles between two WSYNCs in the visible area: a line that ran long and swallowed a scanline —
check whether it is deliberate), and a CPU jam with its label. `--asm` re-assembles the source to get
bank-aware labels (`--sym file` also works; the assembler's `--sym` output now carries a bank column).
`--from N` ignores frames before N, `--json` for machine-readable output.
