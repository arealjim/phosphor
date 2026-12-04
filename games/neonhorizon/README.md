# NEON HORIZON

*A pseudo-3D synthwave rhythm flight for the Atari 2600, built to show what the machine
can do that nobody expects of it.*

You fly the VECTOR runner down an endless perspective grid toward a striped setting sun.
Neon gates, crystal pylons, spiked mines and energy orbs come at you from the horizon,
always in time with the soundtrack, and grow as they approach. Thread the gates on the beat
to build a combo. The combo adds layers to the music and raises the tempo, and at the top
level the floor pulses with every beat. Every 16 bars the sky moves on, from dusk to night
to aurora to eclipse.

`roms/neonhorizon.bin` is a 16K F6 cartridge (four 4K banks). It is plain 6502 code: 262
scanlines every frame, VBLANK and overscan timed by the RIOT timer, and nothing that depends
on the web page.

## How to play

| Input | Action |
|---|---|
| Joystick left/right | Steer. The ship banks as it turns. |
| Joystick up/down | Climb and dive. The glowing beacon on the grid under you marks your ground position. |
| Fire | Start from the title screen, or return to the title after GAME OVER. |
| Reset | Start a run, or restart one already in progress. |
| Select | On the title screen, choose the starting stage (1-4). |

- **Neon gate** (cyan frame): fly through it. Each pass adds +1 combo. Pass close to the
  centre and you get **PERFECT** for double points. Missing a gate resets the combo.
- **Crystal pylon** (orange): stands on the ground. Dodge it sideways, or climb over it.
- **Spiked mine** (yellow): floats at gate height. Dodge it.
- **Energy orb** (green): collect it for a shield (up to 4) and 50 points.
- A pylon or mine hit costs a shield, resets the combo and turns the floor red for a
  moment. The run ends when the last shield is gone; the world then slows to a stop.

**Scoring.** A gate is worth 10 × (intensity level + 1), and PERFECT doubles it. Each bar
survived adds 5 distance points. The high score is kept until power-off and appears on the
title screen now and then.

**Combo, intensity and speed.** At combo 4, 8 and 16 the intensity level goes up:

| Level | Combo | Music | Display |
|---|---|---|---|
| 0 | 0-3 | Bass on eighths, kick and hats | Lane lines flash on the beat |
| 1 | 4-7 | 16th-note octave bass, snare | |
| 2 | 8-15 | Arpeggio bass, and the lead melody comes in | |
| 3 | 16+ | Busier drums and bass | FEVER: the floor colour swings on every beat |

Each level adds about 7 BPM. Each stage (16 bars) adds about 10 BPM more, from 120 BPM up
to about 200 BPM. The bottom bar shows your shields on the left and the combo meter, in the
level's colour, on the right.

## Why this is surprising on a 2600

The 2600 has no frame buffer. Each frame, the program draws the picture by rewriting TIA
registers as the beam crosses the screen. It has 76 CPU cycles per scanline, 128 bytes of
RAM, two 8-pixel sprites, two missiles, a ball and a 40-bit playfield. Everything below is
built from those.

### Screen layout: five kernels in one frame

```
line   0-15   HUD          48-pixel score / logo / messages (6 sprite copies, VDEL)     bank 0
      16-19   positioning  constant-time RESP0/RESP1/RESM0 + HMOVE
      20-85   sky          gradient sky, banded sun, mountains, stars (1-line kernel)
      86-87   horizon      two glow lines; bank switch to bank 1 here
      88-185  grid         2-line kernel: floor lines, lane lines, ship, 2 objects     bank 1
     186-191  bottom HUD   shields + combo meter (asymmetric playfield)
```

On the title screen the HUD grows to 31 lines for the two-line logo, and the sky gives up
17 lines at the top so the total stays the same.

### Sky: a colour change on every line, and twice inside each line

The sky kernel writes six registers on every scanline: COLUBK (sky gradient), PF0 and PF1
(mountains, mirrored), PF2 (the sun disc), and COLUPF twice. The sun and the mountains are
both playfield, and the playfield has only one colour register. So COLUPF is switched to
the sun colour at pixel 49, after the last mountain column and before the first sun column,
and back to the mountain colour at pixel 109. The playfield therefore has two colours on
each line, and the sun has its own per-line gradient (yellow to orange to pink at dusk).

- **Sun stripes.** The horizontal cut-outs widen toward the horizon and scroll downward,
  locked to the beat. There are 16 precomputed PF2 phase tables, and the phase comes from
  the music's step clock.
- **Stars** (night and aurora). They are extra pixels in the mountain playfield above the
  ridge line, lit by the mountain colour table. In the dusk and eclipse stages that table
  matches the sky gradient on those rows, so the stars disappear.
- **Aurora.** Four animation frames of drifting green curtains.
- **Eclipse.** A black sun with red stripes over a burning sky.

### Perspective grid floor

- **Floor lines.** The horizontal lines are the background colour, set per scanline from a
  table built from `z = H / line`. There are 16 phase tables, one per sixteenth of a line
  spacing, so the lines rush toward you with correct 1/z spacing and get thicker and
  brighter as they near. Beyond about z = 6 they fade into a haze gradient. Each value is
  EORed with the stage hue at run time, so one set of tables serves every palette.
- **Lane lines.** These recede to the vanishing point, so they never move while you fly
  forward. They are a mirrored playfield pattern, one per row, with a per-row colour, and
  the whole set flashes on every beat.

### Two objects plus the ship, with no flicker

The grid is a 2-line kernel. Only one HBLANK (about 22 cycles) per pair can be used to
change sprites, and that is not enough to load and store two sprites and two colours. The
fix uses **VDELP0**. The ship's GRP0 byte is written *during the previous line* into the
delayed register. A single GRP1 store in HBLANK then commits both sprites at once.
Skip-draw with the illegal `DCP` opcode makes each sprite cost a constant 15 cycles.

- **P1** draws the near object, from depth 127 down to the ship.
- **P0** draws the far object in the upper part of the grid.
- **Mid-screen hand-over.** At a fixed row the kernel takes P0 from the far object and
  gives it to the ship. A cycle-counted `RESP0` delay loop does the coarse position, an
  `HMOVE` on the next line does the fine adjustment, and the loop then continues with the
  ship's pointers.

So three moving objects share the grid without flicker. Objects are spawned exactly half a
bar apart, so there is always at most one near and one far.

### Objects scale as they approach

Every object has a depth `d`. That depth is *derived from the music clock*:
`d = (arrival_step - step) * 16 - stepAcc/16`. Objects therefore arrive on the beat at any
tempo, and a tempo change moves the music and the world together.

Projection tables built at build time from `s = 1/z` give each object:

- its bottom row (`44·s`, minus altitude),
- its lane x position (`80 ± lane·24·s`),
- a sprite **frame chosen by depth**.

Each shape (gate, pylon, mine, orb) is drawn as ASCII art and box-sampled by `build.js`
into one frame per height in rows, 1 to 16. Frames wider than 8 pixels use **NUSIZ double
or quad width**, so a gate grows from a 4-pixel dot at the horizon to a 32-pixel portal
around the ship. Colour tables are indexed by screen row, so an object also changes colour
as it comes closer (blue in the distance, bright cyan up close).

### A 48-pixel HUD

The score, the logo and messages such as PERFECT, STAGE n and GAMEOVER use the classic
six-copy sprite trick: both players set to three close copies, with vertical delay. A
cycle-exact 76-cycle loop with no WSYNC lands the four critical stores on pixels 64, 73, 82
and 91. The "NEON" logo letters are 12 pixels wide.

### Music: two channels, four intensity layers, tuned to the TIA

The TIA cannot play arbitrary pitches; each waveform divides a 31.4 kHz clock by an integer
from 1 to 32. `music.js` searches every transposition of the song. For each note it picks
the waveform and divider closest in pitch: AUDC 6/1/12 for the bass, AUDC 4/12 for the
lead. It keeps the transposition with the least total tuning error.

The song is an 8-bar synthwave loop in A minor (Am-F-C-G):

- **Channel 0** plays the bass pattern for the current intensity level. Kick drums take
  over the channel for a few frames on each beat.
- **Channel 1** plays hats and snare, the lead melody from level 2, and the sound effects.
  Each has its own priority.

The driver lives in bank 2 and is called through a bank-switch trampoline.

### "GO!": a 4-bit PCM voice

When a run starts, the cartridge says **"GO!"**. The voice is synthesised at build time by
`pcm.js`, a small Klatt-style formant synthesiser, from a falling-pitch glottal sawtooth:

- three resonators for the vowel /o/ gliding to /u/,
- a voiced murmur and a velar noise burst for the /g/,
- pre-emphasis so the second formant stays above the 4-bit noise floor.

It is played on real hardware terms. AUDC0 is set to 0, so the channel outputs its volume
level directly. The program then writes AUDV0 on *every scanline of the whole frame*:
VSYNC, VBLANK, the visible picture and the overscan. That gives one 4-bit sample every two
lines (7.86 kHz), packed two to a byte, for about 0.5 s (31 frames). During those frames
bank 2 draws a flashing "GO! GO!" with the same per-line loop. The PCM step is a fixed
macro of at most 36 cycles, so every frame is still exactly 262 lines.

### Bank layout

| Bank | Contents |
|---|---|
| 0 | HUD and sky kernels, sky/sun/mountain/aurora tables, digits, logo, texts |
| 1 | Grid kernel, floor phase tables, lane lines, all sprite frames (packed into pages at offset 64 or more, so `(ptr),y` never crosses a page) |
| 2 | Music driver and data, the GO! PCM kernel and sample |
| 3 | Reset, frame loop, game logic, spawning, collision, projection tables |

Bank changes go through fixed stubs at `$FFC0`-`$FFE7`, identical in every bank. Every
bank's reset vector switches to bank 3, so the cartridge starts correctly whichever bank
the hardware powers up in.

## Building

```
node games/neonhorizon/build.js     # generates gen_*.inc + meta.json, assembles, writes roms/neonhorizon.bin
```

`build.js` is the only content source. Edit the palettes, the shapes (ASCII art), the
geometry constants, the song (`music.js`) or the voice (`pcm.js`), then rebuild. It uses
Node only, with no npm packages.

These development tools live in this folder; they are not part of the cartridge:

- `playtest.js`: an autopilot that reads game RAM through `neonhorizon.sym` and steers.
  `--crash` aims for hazards and `--idle` does nothing. `REFIRE=1` restarts after each game
  over, `RESETAT=n` presses Reset on frame n, `SINGLE=a.png,b.png ... --shots f1,f2`
  writes screenshots, and the run reports the scanline histogram.
- `trace.js`: logs every TIA write of one frame with its line and pixel, to check kernel
  store timing.
- `sheet.js`: writes contact sheets.

## Verification (headless runner)

- **Scanline count.** The histogram is `{"262": N}` on every run checked:
  - title (attract mode),
  - GO! PCM frames and the hand-back to the game,
  - a 12,000-frame autopilot run through stage 9, combo 99 and the 58 tempo cap,
  - three full game-over → title → restart cycles,
  - RESET during play,
  - SELECT stage choice.
- **Kernel timing.** Checked with `trace.js`:
  - HUD stores land on pixels 64/73/82/91, inside each copy's window (P0 at 53, P1 at 61).
  - Sky colour splits land on pixels 49 and 109.
  - Grid line A ends with WSYNC by cycle 73; sprite tables are packed so `(ptr),y` never
    pays a page-crossing cycle.
  - Every kernel loop and branch target is checked to sit within one page.
- **Audio.** Register traces show the bass, kick, snare and lead values changing per step.
  A spectrogram of the emulator's WAV output shows the GO! voicing harmonics under a
  moving formant.

## Known limitations

- The P0 hand-over row strobes HMOVE at the start of the line, so that one scanline shows
  the usual 8-pixel black HMOVE comb at the left edge of the grid. The lane lines also hold
  their previous pattern for that pair.
- Objects are spawned at most every half bar, so at most two hazards or gates are on screen.
  This keeps the kernel flicker-free.
- The PCM voice is synthesised rather than recorded. It sounds like a voice saying "go", not
  a person. It was checked by spectrogram; no one has listened to it on a real TV.
- The cartridge has not been run on real hardware or in Stella. It was written to real-TIA
  rules: HBLANK-only sprite changes, no reliance on odd-cycle HMOVE, HMxx writes at least 24
  cycles after HMOVE, and reset stubs in every bank. All results above come from this
  project's emulator.
- The difficulty switches are not used.
