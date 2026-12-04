# TODO

## Now
- MORNINGSTAR: finish (builder agent running as of 2026-12-04); fix CPU jam after RESET and the top-VBLANK timer overrun the profiler shows.
- ASHVALE: finish (builder agent running as of 2026-12-04); verify the flagged long kernel lines.
- When each lands: profile + smoke + look at frames, replace placeholder meta.json, `node tools/build-site.js`, commit, push.

## Later
- Extract shared bricks from the three games into `tools/` + `games/include/`: two-channel music driver + note-table compiler, ASCII sprite compiler, bank-switch trampoline template, scripted playtest with RAM-by-label assertions (NEON HORIZON's playtest.js / trace.js / sheet.js are the starting point).
- NEON HORIZON: 8-pixel notch + lane kink at the mid-grid sprite reposition (profiler: one long line at Kernel0.c2); difficulty switches unused.
- Test the ROMs in Stella (real-hardware fidelity check).
- A `.claude/skills/` skill for "build a 2600 game in this repo" once the shared bricks exist.

## Done
- 2026-12-04: emulator, assembler, runner, profiler, themed PWA shelf; NEON HORIZON; repo + Pages live.
