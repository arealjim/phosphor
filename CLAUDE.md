# phosphor — Atari 2600 emulator + three original cartridges (static PWA)

> **Facts** · purpose: a vanilla-JS Atari 2600 emulator in a static web page, with three original 2600 games (arcade MORNINGSTAR, action RPG ASHVALE, pseudo-3D NEON HORIZON) and a cartridge-shelf UI themed per game; installable PWA, fully offline · runs-on: any modern browser; built with Node ≥ 20 (no npm packages) · deploys-to: GitHub Pages from the repo root of `main` · depends-on: nothing at runtime
> **Traces** · the build writes only inside the repo (`roms/`, `games.json`, `sw.js`, `icons/`); the page stores the last-chosen game in `localStorage` and its own files in the browser's Cache Storage · **leaves the machine:** nothing — the page requests only files from its own origin (no fonts, analytics or CDNs)

## Read first
- `docs/DEV.md` — toolchain, assembler syntax, what the emulator emulates, the 262-line rule, headless runner.
- `games/<id>/README.md` — each game's design and hardware techniques.

## Commands
```
node tools/build-site.js        # build every ROM, games.json, icons, sw.js — run before committing a game or page change
node tests/cpu.js               # CPU spot checks
node tests/smoke.js             # every cartridge: 20 s scripted play, 262 lines/frame, no CPU jam
node tools/run.js roms/x.bin --frames 300 --png shot.png@120   # look at a frame
node tools/profile.js roms/x.bin --asm games/x/x.asm            # why a frame isn't 262 lines, and which labels ate the cycles
python3 -m http.server 8765 --bind 127.0.0.1                   # local preview at http://127.0.0.1:8765
```

## Rules
- Games are real 2600 ROMs: they must not rely on emulator quirks. Never change the emulator to make wrong game code work.
- `sw.js` is generated from `tools/sw.template.js`; a new page file must be added to the precache list in `tools/build-site.js`.
- All paths relative (the site lives under `/<repo>/` on GitHub Pages).
