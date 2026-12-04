# Phosphor

An Atari 2600 emulator written in plain JavaScript, running in a static web page, with three
original cartridges written in 6502 assembly:

- **MORNINGSTAR** — arcade: no gun, just a spiked orb on a chain and momentum.
- **ASHVALE** — top-down action RPG: overworld, dungeons, a lantern that lights the dark.
- **NEON HORIZON** — pseudo-3D synthwave flight, synced to its own soundtrack.

The cartridge shelf re-themes the page around whichever game you pick. Installable as a PWA;
after the first visit everything works offline.

**Play:** open the GitHub Pages site, or serve the repo root locally (`python3 -m http.server`).
Keys: arrows/WASD, Space = fire, Enter = reset, Shift = select, Esc = back to the shelf. Gamepads and touch work too.

**Develop:** see [docs/DEV.md](docs/DEV.md). No dependencies beyond Node ≥ 20.

```
node tools/build-site.js   # assemble ROMs, regenerate games.json, icons and the service worker
node tests/cpu.js && node tests/smoke.js
```

The emulator: cycle-stepped 6507 CPU (with decimal mode and common illegal opcodes), TIA video
rendered per colour clock with all objects, collisions and HMOVE, TIA audio with all 16 waveforms,
RIOT timer/RAM/IO, and 2K/4K/F8/F6/F4 (+Superchip) cartridges.
