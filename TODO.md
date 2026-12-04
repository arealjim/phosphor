# TODO

## Now
- (nothing in flight — all three cartridges shipped 2026-12-04)

## Later
- MORNINGSTAR: rare 263-line frame (top VBLANK 49 instead of 48 lines, no timer overrun — likely the object-positioning code after the timer wait spilling a line; seen once at frame 538 with input "60-64:reset,100-300:right,300-500:down,500-700:left,700-850:up+fire"). Difficulty untuned for humans; splitter fragments and wave clears past wave 2 not seen in play-tests. Picture is 161 lines (taller borders) to fit the CPU budget.
- ASHVALE: knockback can push Wren through a doorway; left border lags 2 lines at band edges; some lead notes ~48 cents off (TIA pitch grid). Never played continuously start-to-finish without test pokes.
- Nobody has listened to any of the three soundtracks yet, or run the ROMs in Stella / on hardware.
- Extract shared bricks from the three games into `tools/` + `games/include/`: two-channel music driver + note-table compiler, ASCII sprite compiler, bank-switch trampoline template, scripted playtest with RAM-by-label assertions (NEON HORIZON's playtest.js / trace.js / sheet.js are the starting point).
- NEON HORIZON: 8-pixel notch + lane kink at the mid-grid sprite reposition (profiler: one long line at Kernel0.c2); difficulty switches unused.
- Test the ROMs in Stella (real-hardware fidelity check).
- A `.claude/skills/` skill for "build a 2600 game in this repo" once the shared bricks exist.

## Done
- 2026-12-04: MORNINGSTAR (F6SC, 8 waves + loop) and ASHVALE (F4SC, 2 dungeons + summit, ~15-25 min) shipped; all three pass tests/smoke.js.
- 2026-12-04: emulator, assembler, runner, profiler, themed PWA shelf; NEON HORIZON; repo + Pages live.
