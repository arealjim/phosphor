# MORNINGSTAR

An Atari 2600 arcade game for Phosphor. You fly a small gyre-ship towing a spiked
orb on a chain, and you cannot shoot. You fight by flying so that the orb swings:
an orb moving fast enough smashes whatever it hits, and a slow orb only bumps it away.

## How to play

| Control  | Action |
|----------|--------|
| Joystick | Fly. The orb follows on its chain with spring physics, so circling the stick swings it around you. |
| Fire     | Hold to haul the chain in (anchor). The rope shortens, the ship brakes, and because angular momentum is kept the orb whips around faster. Releasing lets the chain out again. |
| Reset    | Start a game. During a game, restart it. |
| Select   | On the title screen, choose GAME 1 (normal), GAME 2 (starts at wave 4) or GAME 3 (faster enemies, 5 ships). |

The orb's colour shows its speed. Steel grey means too slow to hurt anything. Gold is
nearly there. Orange-hot smashes ordinary enemies, and white-hot also breaks armour.
Touching an enemy or an enemy bullet with the ship costs a ship. The orb can swat bullets.

### Enemies
- **Jelly** (drifter): wanders and bounces off the walls.
- **Hunter** (chaser): homes on your ship.
- **Blob** (splitter): bursts into two fast fragments when smashed.
- **Carapace** (armoured): only a white-hot orb breaks it. A slower hit clanks and flashes.
- **Saucer** (shooter): drifts and fires aimed shots, which you dodge or swat.

Enemies warp in with a sparkle and cannot hurt you while they materialise.

### Scoring
Points: Jelly 100, Hunter 150, Blob 200, fragment 50, Saucer 250, Carapace 300, swatted
bullet 50. Every smash is multiplied by the **chain multiplier** (x1 to x8, the meter at the
bottom right). Each smash raises it by one, but it only survives while the orb keeps moving.
Let the orb slow down and the meter drains three times as fast, and it resets to x1 when it
runs out. Clearing a wave pays 1000 times the wave number (capped at 9000). You get an extra
ship every 10,000 points, up to 6. The high score is kept until power-off and shown on the
title screen.

Waves 1 to 8 are scripted and introduce the enemy types one at a time. After wave 8,
waves 5 to 8 repeat with faster enemies.

## Design notes
- The weapon is the physics. The orb hangs on an elastic rope: no force while the chain is
  slack, and beyond the rest length a spring force along the chain. Damping is small, so energy
  you put in by circling stays in the orb. The ship feels a quarter of the reaction force, so a
  heavy swing tugs you. Hauling the chain in with Fire is the skill move: it turns a lazy orbit
  into a whip.
- Smashes give feedback: a 2-frame hit-stop, a short vertical screen shake, a background
  flash once the multiplier reaches 3, an explosion animation, a noise burst, and a rising
  blip whose pitch follows the multiplier.
- The title screen is an attract mode. The game's own kernel runs a demo ship that swings the
  orb into drifters.

## Hardware techniques
- **Cartridge:** F6 with Superchip RAM (16K plus 128 bytes). Bank 0 holds game logic, bank 1
  sound and the per-frame display builder, bank 2 ship and orb physics (with a quarter-square
  multiply table), and bank 3 the kernels and graphics. Banks call each other through stubs at
  fixed addresses in every bank.
- **Two-line kernel, HMOVE on every line**, so the 8-pixel HMOVE bar becomes a clean left border.
  - Line A writes the ship (P0) graphics and colour, the enemy (P1) graphics and colour, the
    chain (M0) and the bullet (M1), and loads the ball's motion for the next line.
  - Line B shapes the orb and sets the per-row background gradient.
- **The orb is the ball.** Each row changes the ball's width (CTRLPF) and nudges it sideways
  (HMBL), so it reads as a round orb or a 4-spiked star that flickers in as it spins. Its
  per-row colour gradient comes from a heat table.
- **The chain is M0, drawn as a line.** Each frame a 32-row table in Superchip RAM holds an
  HMM0 move and an ENAM0 bit per row. The kernel slides M0 between the three links with
  per-row HMOVEs. A link that cannot be reached (more than 8 px per row) alternates at 30 Hz.
  The chain is the only flickering object.
- **Enemy multiplexing.** P1 is reused down the screen without flicker: each further enemy
  needs three rows above it.
  - Row 1 strobes RESP1 at a timed cycle. There are early and late code paths so the full
    width is reachable.
  - Row 2 applies the HMP1 fine move.
  - Row 3 loads the next sprite pointers, pulled with `pla` from a section list the builder
    prepares in RAM (the stack pointer is aimed at it during the kernel).
  - Enemies are sorted with one bubble pass per frame. If two overlap vertically they
    alternate at 30 Hz.
- **Pointer-trick sprites:** zero-padded pages for the ship, orb and bullet, so most objects
  need no per-row bounds test. DCP skip-draw is used for the enemies and the chain window.
- **48-pixel score** using six-digit VDEL text, plus a playfield lives and multiplier meter in
  score mode. The title logo is an asymmetric playfield with a per-line chrome colour ramp.
- **Sound:** a two-voice step sequencer (16th-note steps, per-voice envelopes) with pure-tone
  and buzz note tables computed for tuning by build.js. The music is in F# minor because the
  2600 cannot play G4 in tune.
  - Title: a lead and bass theme.
  - In game: a driving buzz-bass loop on channel 0. Channel 1 carries the effects, and when
    nothing else is playing, a noise "whoosh" whose pitch and volume follow the orb's speed.
  - Multiplier ticks briefly take over channel 0.
  - Jingles play for game start, wave clear and game over.
- Every frame is 262 lines. VBLANK and overscan are timed with the RIOT timer and the waits
  test TIMINT, so a slow frame cannot lose sync. The playfield is 66 rows (132 lines) and the
  picture is 161 lines with taller black borders, leaving about 95 lines of CPU time a frame.

## Files
- `morningstar.asm`: memory map, bank layout, stubs. It includes `kernel.asm` (bank 3),
  `logic.asm` and `sndcmd.asm` (bank 0), `sound.asm` and `builder.asm` (bank 1), and
  `physics.asm` (bank 2).
- `build.js`: generates `gen_*.inc` (sprites from ASCII art, gradients, font, logo, music from
  note names, tuning tables, positioning tables), assembles, and writes `roms/morningstar.bin`.
  Run `node games/morningstar/build.js [--sym] [--tones]`.
- `tools/bot.mjs`: a scripted bot, for regression play-tests. `tools/prof.mjs` reports
  per-label scanlines and cycle costs. Both are developer helpers.
