# ASHVALE

*Carry the lantern. Relight the vale.*

An original top-down action adventure for the Atari 2600, a real 32K cartridge (F4 bankswitching
plus 128 bytes of Superchip RAM) written in 6502 assembly.

Ash has buried the vale, and the Hollow walks where the beacons once burned. Wren, the last
lantern-bearer, has to cross the grey country, go down into the Ember Barrow and the Drowned
Chapel, and carry fire back to all three beacon shrines. Each beacon you light brings colour
back to the world: the grey ash turns to olive, then to green, then to gold.

## How to play

| Control  | Action |
|----------|--------|
| Joystick | Walk in one of four directions. Walking off a room's edge flips to the next room. |
| Fire     | Swing the sword. Left and right throw a blade; up and down raise or lower it. |
| Reset    | Start a new game (on the title screen, Fire also starts). |
| Select   | Pause. Shows a map of the rooms you have seen, plus your keys and beacons. Select or Fire resumes. |

* **Hearts** sit on the top row of the status bar. Enemies and fireballs cost a heart (the Hollow
  costs two). Wren blinks and is untouchable for a moment after a hit, and gets knocked back.
  Defeated enemies sometimes leave a heart.
* The second row shows **keys** (with a count), the **lantern** once you have found it, and the
  three **beacons**.
* **Keys** open locked doorways. Walk into the sealed doorway while you hold a key.
* **Heart containers** add a heart and refill you. There are three.
* If you fall, Wren wakes at the last safe place (Emberhome, a dungeon's gate, or the Summit
  Gate) with three hearts. Everything you have found or opened stays found or opened.
* Some rooms keep their treasure until every enemy in them is gone. A chime means something has
  appeared.

### Enemies

* **Ashling**: wanders aimlessly. Takes one hit.
* **Cinderhound**: sniffs about, then charges in a straight line once you are level with it.
* **Ember Wisp**: a burning totem that turns to face you and spits fireballs. Your sword can
  knock fireballs out of the air.
* **Hollow Shade**: drifts straight at you, through walls.
* Three guardians, one at the end of each dungeon and one at the summit.

## Spoiler-light guide

1. You start in Emberhome, a safe clearing. The graves to the south-east are haunted. Clear
   them and something useful appears.
2. North of the lake shore is a locked shrine. It holds the thing that makes the dungeons
   bearable.
3. The Ember Barrow lies under the mound north of Emberhome. Without the lantern its halls are
   almost pitch black.
4. The Drowned Chapel is reached from the sunken fen in the far west.
5. The summit gate in the north-east will not open until two beacons are lit.
6. Not every wall is a wall. If a tree line or a boulder looks out of place, strike it.

A full playthrough takes roughly 15–25 minutes.

## Design notes

* **The lantern.** Dark rooms are not drawn with a hard cut-off. Every two-line band of the
  playfield gets its own colour and luminance, taken from a falloff table centred on Wren's
  row. Walls glow amber close to her and fade through red into black. The floor gets a fainter
  pool of light. The light flickers a little. Without the lantern you get only a dim ember glow
  a few lines high, so the lantern changes how the dungeons play. Ordinary enemies in dark rooms
  are also invisible until they enter the lantern's reach.
* **The vale brightens.** Playfield materials (trees, rocks, water, reeds, graves, ruins...)
  each have a colour ramp per *era*, and the era is the number of beacons lit. Lighting a
  beacon rebuilds the current room's colours on the spot.
* **Rooms read as strata.** Colour on the 2600 is per scanline, so each 16-line band of a room
  has one material with its own vertical gradient: tree canopies shade from light to dark,
  water bands shimmer, ember bands glow.
* **Fair combat.** Hits knock back both sides, then come invulnerability frames and a hurt
  flash. Enemies take a moment to appear (a puff of ash) and never appear right next to Wren.
  Bosses are immune to knockback.
* Difficulty rises with distance and with the beacons: later enemies have more health, hounds
  charge faster and wisps fire more often.

## Hardware techniques

* **F4SC banking (8 × 4K + Superchip RAM).** Bank 7 is home (boot and main loop). Every other
  bank is reached through an identical `FarCall`/`FarRet` trampoline at `$FFD0`, and every bank
  carries a reset stub that switches to bank 7. Superchip detection works the standard way:
  the first 256 bytes of each bank are a uniform fill.
* **Room kernel (160 lines, 2-line kernel, 152 cycles per pair).** The playfield is reflected.
  PF0 (the outer walls) and PF2 (the centre) are mirrored, and **PF1 is rewritten mid-line on
  every scanline**, which makes each room's left and right sides independent. In the same line
  pair the kernel also writes:
  * the hero (P0, padded pointer graphics, per-row colour);
  * the enemy, item or boss (P1, a skip-draw with `DCP` and variable height, per-row colour,
    double width for bosses);
  * the sword blade (M0) and the fireball (M1), both enabled with the `PHP` trick: the stack
    pointer aims at ENAM1/ENAM0, so `cpy`/`php` enables the missile on the matching pair;
  * a per-pair playfield colour and a per-pair background colour, both through pointers. In lit
    rooms they point at a 80-entry strip in Superchip RAM. In dark rooms they point into the
    lantern falloff tables, offset by Wren's row.
* **Rooms are compressed.** Each room is 10 indices into a dictionary of 101 unique 4-byte
  playfield rows, plus a material per band. The loader decompresses a room into Superchip RAM
  and builds the colour strip. Locked doors, seals and secret walls are patched into Superchip
  RAM when the room loads and patched out when they open.
* **Status bar.** A 48-pixel six-glyph display (VDEL, three close copies of both players) is
  drawn twice: hearts, then keys, digit, lantern and beacons.
* **Flicker** happens only when two objects share P1 at the same time, and then at 30 Hz.
  Missiles and the hero never flicker.
* **Sound.** A two-channel music driver with per-note decay envelopes. Notes are chosen from
  AUDC 4/12 (lead) and 6/12/1 (bass) to sit nearest to equal temperament. The themes are title,
  overworld, dungeon, boss, ending, death and beacon fanfare. Sound effects (sword, hit, hurt,
  pick-up, door, secret chime, fireball, kill, bump, heart) take over the bass channel while
  they play, and the melody carries on.
* **Timing.** Every frame is exactly 262 lines in all modes (title, play, room loading, pause,
  ending). VBLANK and overscan are timed with the RIOT timer. Object positioning runs a fixed
  number of lines whatever the x position.

## Building

```
node games/ashvale/build.js          # generates gen_*.inc + meta.json, assembles roms/ashvale.bin
node games/ashvale/build.js --sym    # also writes ashvale.sym
```

All content lives in `build.js`, so it stays easy to edit:

* sprites are ASCII art with one colour letter per row;
* rooms are ASCII interiors (`left|centre|right material`); borders and doorways are generated
  from each room's exits;
* materials are colour ramps per era;
* music is note-name tracks (`A4/12 C5/12 ...`);
* SFX are frame tables;
* the font and the logo are ASCII.

The build checks that mirrored playfield sections really are symmetric, that doors are open on
the inside, that links between rooms are reciprocal, that items sit on open floor, and that no
bank overflows.

## Spoilers

### World map

```
 Overworld (8 x 4), north at the top.  -- and | are open passages.

 [00]--[01]--[02]  [03]  [04]--[05]  [06]  [07]
  |     |           #           |     :     $
 [08]--[09]--[10]--[11]--[12]--[13]--[14]--[15]
        |     |     |     |     |     |     |
 [16]--[17]--[18]--[19]--[20]--[21]--[22]--[23]
  |     |     |     |     |     |     |
 [24]--[25]--[26]--[27]--[28]--[29]--[30]::[31]

  # locked door (key)      : secret wall (strike it)      $ beacon seal (two beacons)
  [12] north -> Ember Barrow (32)      [16] north -> Drowned Chapel (40)

 00 Windscar Ledge   01 Ashfall Cliffs   02 Cinder Steps     03 Old Shrine (LANTERN)
 04 Ruined Wall      05 Ridge Path       06 Hermit Cairn (HEART CONTAINER)  07 Summit Beacon (THE HOLLOW)
 08 Deadwood West    09 Deadwood         10 Mirror Lake N    11 Lake Shore
 12 Barrow Mound     13 Northern Plain   14 Boulder Field    15 Summit Gate
 16 Sunken Fen       17 Reedfen          18 Mirror Lake S    19 Crossroads
 20 Emberhome (START) 21 East Field      22 Thornwood        23 Thornwood Edge
 24 Marsh Hollow     25 Black Marsh      26 River Ford       27 Old Bridge
 28 South Field      29 Lantern Graves (KEY, after clearing)  30 Deepwood   31 Hidden Grove (HEART CONTAINER)

 Ember Barrow (dark)                   Drowned Chapel (dark)

        [38] Warden Hall (boss)        [45] Flooded   [46] Reliquary   [47] Sanctum (boss)
         #                              Crypt KEY C   KEY D             #
        [36] Antechamber   [37] KEY B    |             |               [44] Choir of Shades
         #                  |           [42]--------[41]--------[43]    #
 KEY A [34]-----[33]-------[35]          W.Aisle      | Nave    E.Aisle |
                 |                                   [41] north door ---'
                [32] Barrow Gate                     [40] Chapel Steps
                 |                                    |
                [12]                                 [16]
```

### Walkthrough

1. 20 → east 21 → south 29: clear the graves to get **key 1**. Then east 30: strike the
   east-wall tree line in the middle band, and the way into 31 opens (**heart container**).
2. Back through 29 → 21 → 20 → north 12 → west 11. Open the north door with the key and
   take the **lantern** in 3.
3. 11 → 12 → north into the **Ember Barrow** (32 → 33). West to 34: clear it, **key A**.
   East to 35 → north 37: clear it, **key B**. Back to 33, open the north door to 36, then open
   36's north door. The **Cinder Warden** waits in 38. It patrols, fires and charges. Beat it,
   take the **heart container** and touch the beacon.
4. From 12 go west to 11 → 10 → south 18 → west 17 → 16 → north into the **Drowned Chapel**.
   Go 41 → west 42 → north 45 for **key C**, then back to 41 → east 43 → north 46 for **key D**.
   Open 41's north door, then 44's. The **Hollow Mother** in 47 vanishes and reappears to fire
   at you. Light the second beacon.
5. With two beacons lit, the seal at 15 (north) breaks. On the Summit, **the Hollow** chases
   Wren through everything and fires often. Defeat it and light the last beacon.
6. Optional: in 14 (Boulder Field), strike the top wall above the north doorway to reach 6
   (**heart container**).
