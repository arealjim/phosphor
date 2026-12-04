; =============================================================================
;  logic.asm — bank 0: game logic, physics, enemies, sound, frame builder
; =============================================================================

W_BX  = SCW+SC_BX
R_BX  = SCR+SC_BX
W_BY  = SCW+SC_BY
R_BY  = SCR+SC_BY
W_BXF = SCW+SC_BXF
R_BXF = SCR+SC_BXF
W_BYF = SCW+SC_BYF
R_BYF = SCR+SC_BYF
W_BVX = SCW+SC_BVX
R_BVX = SCR+SC_BVX
W_BVY = SCW+SC_BVY
R_BVY = SCR+SC_BVY
W_BON = SCW+SC_BON
R_BON = SCR+SC_BON
W_SPL = SCW+SC_SPL
R_SPL = SCR+SC_SPL
W_SPT = SCW+SC_SPT
R_SPT = SCR+SC_SPT
W_WIX = SCW+SC_WIX
R_WIX = SCR+SC_WIX
W_LVL = SCW+SC_LVL
R_LVL = SCR+SC_LVL
W_VAR = SCW+SC_VAR
R_VAR = SCR+SC_VAR
W_DEMO = SCW+SC_DEMO
R_DEMO = SCR+SC_DEMO

; game states
ST_TITLE = 0
ST_PLAY  = 1
ST_DYING = 2
ST_CLEAR = 3
ST_OVER  = 4
ST_READY = 5

; enemy types
T_DRIFT = 1
T_CHASE = 2
T_SPLIT = 3
T_BIT   = 4
T_ARMOR = 5
T_SHOOT = 6
T_BOOM  = 7
T_WARP  = 8

TROWS   = 40                ; title demo playfield rows
SMASHSPD = 24               ; orb speed (1/16 px per frame) that smashes
ARMORSPD = 44               ; ... needed for armour
LONG    = 22                ; chain rest length (px)
SHORT   = 9                 ; tightened (fire held)
MAXACT  = 5                 ; simultaneous enemies

Dispatch0
    lda D0HI,x
    pha
    lda D0LO,x
    pha
    rts
D0LO .byte <(Init0-1),0,<(Overscan0-1)
D0HI .byte >(Init0-1),0,>(Overscan0-1)

; ----------------------------------------------------------------- init
Init0
    ldx #$7F
    lda #0
.c  sta SCW,x
    dex
    bpl .c
    ldx #NENEMY-1
.o  txa
    sta W_ORD,x
    dex
    bpl .o
    lda #$A5
    sta rnd
    jsr GoTitle
    jmp Return3

; ----------------------------------------------------------------- per-frame entry points
Overscan0
    inc frame
    jsr Random
    jsr Switches
    lda gstate
    asl
    tax
    lda StateTab+1,x
    pha
    lda StateTab,x
    pha
    rts
StateTab
    .word TitleTick-1, PlayTick-1, DyingTick-1, ClearTick-1, OverTick-1, ReadyTick-1
StateDone
    jmp Return3

; ----------------------------------------------------------------- console switches
; swEdge bit = 1 when that switch went down this frame (bit0 RESET, bit1 SELECT)
Switches
    lda SWCHB
    tax
    eor #$FF
    and R_PREVSW
    sta W_SWEDGE
    stx W_PREVSW
    lda gstate
    beq .r
    lda R_SWEDGE
    lsr
    bcc .r
    ; RESET during a game restarts it
    pla
    pla
    jsr StartGame
    jmp StateDone
.r  rts

; ----------------------------------------------------------------- title / attract
GoTitle
    lda #ST_TITLE
    sta gstate
    lda #TROWS-1
    sta W_KFIRST
    jsr ClearEnemies
    lda #80
    sta shipX
    lda #22
    sta shipY
    lda #80
    sta orbX
    lda #6
    sta orbY
    lda #0
    sta shipVX
    sta shipVY
    sta orbVX
    sta orbVY
    sta invul
    lda #16
    sta chainL
    lda #1
    sta gtimer              ; fire must be released before it starts a game
    jsr MusicStart
    rts

TitleTick
    ; start the game on RESET or FIRE (edge)
    lda R_SWEDGE
    lsr
    bcc .nr
    jmp .start
.nr lda INPT4
    bmi .nf
    lda gtimer              ; gtimer used as fire-release latch on the title
    bne .nf2
    jmp .start
.nf lda #0
    sta gtimer
    jmp .sel
.nf2
.sel
    ; SELECT cycles the variant
    lda R_SWEDGE
    and #2
    beq .ns
    lda R_VAR
    clc
    adc #1
    cmp #3
    bcc .v
    lda #0
.v  sta W_VAR
    lda #SFX_SWAT
    jsr SfxPlay
.ns
    ; demo: steer the ship in a slow circle and swing the orb
    jsr DemoSteer
    jsr Physics
    jsr EnemiesUpdate
    jsr Collide
    ; keep two drifters alive in the demo
    jsr CountEnemies
    cmp #2
    bcs .ok
    lda R_SPT
    beq .sp
    sec
    sbc #1
    sta W_SPT
    jmp .ok
.sp lda #40
    sta W_SPT
    lda #T_DRIFT
    jsr SpawnEnemy
.ok jmp StateDone
.start
    jsr StartGame
    jmp StateDone

; demo joystick: rotate through 8 directions
DemoSteer
    lda frame
    lsr
    lsr
    lsr
    lsr
    and #7
    tax
    lda DemoDir,x
    sta t11
    rts
DemoDir .byte $7F,$5F,$DF,$9F,$BF,$AF,$EF,$6F   ; R, R+D, D, L+D, L, L+U, U, R+U

; ----------------------------------------------------------------- game start / waves
StartGame
    lda #PFROWS-1
    sta W_KFIRST
    lda #0
    sta score
    sta score+1
    sta score+2
    sta W_BON
    lda #1
    sta mult
    lda #0
    sta combo
    ldx R_VAR
    lda VarWave,x
    sta wave
    lda VarLevel,x
    sta W_LVL
    lda VarLives,x
    sta lives
    jsr ClearEnemies
    jsr PlaceShip
    lda #3
    jsr MusicStart          ; start jingle → game loop
    jsr StartWave
    rts
VarWave  .byte 0,3,0
VarLevel .byte 0,1,3
VarLives .byte 3,3,5

PlaceShip
    lda #80
    sta shipX
    lda #40
    sta shipY
    lda #80
    sta orbX
    lda #22
    sta orbY
    lda #0
    sta shipVX
    sta shipVXL
    sta shipVY
    sta shipVYL
    sta orbVX
    sta orbVXL
    sta orbVY
    sta orbVYL
    lda #LONG
    sta chainL
    lda #120
    sta invul
    rts

StartWave
    lda #ST_READY
    sta gstate
    lda #100
    sta gtimer
    ; wave script index; waves past 8 loop 5..8, faster
    lda wave
    cmp #8
    bcc .w
    sec
.ww sbc #4
    cmp #8
    bcs .ww
.w  tax
    lda WaveStart,x
    sta W_WIX
    lda WaveCount,x
    sta W_SPL
    lda #20
    sta W_SPT
    rts

; wave scripts (enemy types), 8 waves
WaveScript
W1  .byte 1,1,1,1,1,1
W2  .byte 1,1,2,1,2,1,2,2
W3  .byte 3,1,3,2,1,3,2,1
W4  .byte 2,2,5,2,1,2,5,2,1
W5  .byte 6,1,1,6,2,3,6,1,2
W6  .byte 5,3,2,5,6,2,3,5,6,2
W7  .byte 2,2,2,2,6,5,5,3,3,2,2
W8  .byte 6,6,5,5,3,3,2,2,2,2,6,5
WEnd
WaveStart .byte W1-WaveScript,W2-WaveScript,W3-WaveScript,W4-WaveScript,W5-WaveScript,W6-WaveScript,W7-WaveScript,W8-WaveScript
WaveCount .byte W2-W1,W3-W2,W4-W3,W5-W4,W6-W5,W7-W6,W8-W7,WEnd-W8

ReadyTick
    jsr PlayCommon
    dec gtimer
    bne .r
    lda #ST_PLAY
    sta gstate
.r  jmp StateDone

PlayTick
    jsr PlayCommon
    jsr WaveSpawn
    jmp StateDone

PlayCommon
    lda hitstop
    beq .go
    dec hitstop
    rts
.go lda SWCHA
    sta t11
    jsr Physics
    jsr EnemiesUpdate
    jsr BulletUpdate
    jsr Collide
    jsr ComboTick
    lda invul
    beq .i
    dec invul
.i  rts

WaveSpawn
    lda R_SPL
    beq .none
    lda R_SPT
    beq .t
    sec
    sbc #1
    sta W_SPT
    rts
.t  jsr CountEnemies
    cmp #MAXACT
    bcs .wait
    ldx R_WIX
    lda WaveScript,x
    jsr SpawnEnemy
    bcs .wait               ; no slot
    lda R_WIX
    clc
    adc #1
    sta W_WIX
    lda R_SPL
    sec
    sbc #1
    sta W_SPL
    lda R_LVL
    asl
    asl
    asl
    sta t0
    lda #70
    sec
    sbc t0
    bcc .d
    cmp #20
    bcs .d2
.d  lda #20
.d2 sta W_SPT
    rts
.wait
    lda #10
    sta W_SPT
    rts
.none
    ; wave over when nothing is left alive
    jsr CountAll
    bne .r
    lda #ST_CLEAR
    sta gstate
    lda #150
    sta gtimer
    lda #4
    jsr MusicStart
    ; bonus: 1000 x wave number (max 9000)
    lda wave
    clc
    adc #1
    cmp #10
    bcc .b
    lda #9
.b  asl
    asl
    asl
    asl
    sta t0                  ; n thousands in BCD
    sed
    lda score+1
    clc
    adc t0
    sta score+1
    lda score
    adc #0
    sta score
    cld
    jsr CheckHi
.r  rts

ClearTick
    lda SWCHA
    sta t11
    jsr Physics
    jsr EnemiesUpdate
    dec gtimer
    bne .r
    inc wave
    lda wave
    cmp #8
    bcc .nl
    and #3
    bne .nl
    lda R_LVL
    clc
    adc #1
    sta W_LVL
.nl lda #2
    jsr MusicStart
    jsr StartWave
.r  jmp StateDone

DyingTick
    lda #$FF                ; no input
    sta t11
    jsr Physics
    jsr EnemiesUpdate
    jsr BulletUpdate
    dec gtimer
    bne .r
    lda lives
    bne .respawn
    lda #ST_OVER
    sta gstate
    lda #200
    sta gtimer
    lda #5
    jsr MusicStart
    jsr CheckHi
    jmp .r
.respawn
    jsr PlaceShip
    lda #0
    sta W_BON
    lda #ST_PLAY
    sta gstate
.r  jmp StateDone

OverTick
    lda #$FF
    sta t11
    jsr Physics
    jsr EnemiesUpdate
    dec gtimer
    bne .r
    jsr GoTitle
.r  jmp StateDone

; ----------------------------------------------------------------- combo / multiplier
ComboTick
    lda combo
    beq .r
    ldx #1
    lda orbSpd
    cmp #SMASHSPD
    bcs .f
    ldx #3                  ; orb slowed: the chain decays fast
.f  stx t0
    lda combo
    sec
    sbc t0
    bcs .s
    lda #0
.s  sta combo
    bne .r
    lda #1
    sta mult
.r  rts

; ----------------------------------------------------------------- physics (bank 2)
Call2 = $FFC0
Physics
    jsr Call2
    lda t11                 ; the orb hit a wall fast
    beq .r
    lda #SFX_WALL
    jsr SfxPlay
    lda gstate
    beq .r
    lda #4
    sta shake
.r  rts

; ----------------------------------------------------------------- enemies
ClearEnemies
    ldx #NENEMY-1
    lda #0
.c  sta W_ET,x
    dex
    bpl .c
    sta W_BON
    sta W_SPL
    rts

; A = number of live (non-explosion) enemies incl. warping
CountEnemies
    ldx #NENEMY-1
    ldy #0
.c  lda R_ET,x
    beq .n
    cmp #T_BOOM
    beq .n
    iny
.n  dex
    bpl .c
    tya
    rts
; Z set when no slot is in use at all
CountAll
    ldx #NENEMY-1
    lda #0
.c  ora R_ET,x
    dex
    bpl .c
    tax
    rts

; A = type. Finds a slot, warps it in away from the ship. C set = no slot.
SpawnEnemy
    sta t0
    ldx #NENEMY-1
.f  lda R_ET,x
    beq .got
    dex
    bpl .f
    sec
    rts
.got
    lda #T_WARP
    sta W_ET,x
    lda t0
    sta W_ES,x
    lda #0
    sta W_EA,x
    sta W_EXF,x
    sta W_EYF,x
    ; position: try a few random spots far from the ship
    ldy #4
.try
    jsr Random
    and #$7F
    clc
    adc #16
    sta t1                  ; x 16..143
    jsr Random
    and #$3F
    clc
    adc #8
    sta t2                  ; y 8..71
    lda R_KFIRST
    sec
    sbc #6
    cmp t2
    bcs .yok
    sta t2
.yok
    lda t1
    sec
    sbc shipX
    bcs .a1
    eor #$FF
    adc #1
.a1 cmp #36
    bcs .far
    lda t2
    sec
    sbc shipY
    bcs .a2
    eor #$FF
    adc #1
.a2 cmp #20
    bcs .far
    dey
    bne .try
.far
    lda t1
    sta W_EX,x
    lda t2
    sta W_EY,x
    ; initial velocity: random direction, slow
    jsr Random
    and #$0F
    sec
    sbc #8
    sta W_EVX,x
    jsr Random
    and #$07
    sec
    sbc #4
    sta W_EVY,x
    lda #SFX_SPAWN
    jsr SfxPlay
    clc
    rts

; Each enemy is updated every other frame (even slots on even frames), with the
; velocity applied twice — halves the cost, nobody can see the difference.
EnemiesUpdate
    lda frame
    and #1
    tax
.loop
    lda R_ET,x
    bne .live
    jmp .next
.live
    cmp #T_BOOM
    bne .nb
    ; explosion: 4 frames x 2 updates
    lda R_EA,x
    clc
    adc #1
    sta W_EA,x
    cmp #8
    bcc .bn
    lda #0
    sta W_ET,x
.bn jmp .next
.nb cmp #T_WARP
    bne .nw
    lda R_EA,x
    clc
    adc #1
    sta W_EA,x
    cmp #22
    bcc .wn
    lda R_ES,x
    sta W_ET,x
    ldy #0
    cmp #T_ARMOR
    beq .wa
    ldy #30                 ; shooters wait a moment before the first shot
.wa tya
    sta W_ES,x
    lda #0
    sta W_EA,x
.wn jmp .next
.nw
    sta t0                  ; type
    lda R_EA,x
    clc
    adc #1
    sta W_EA,x
    ; ---- behaviour
    lda t0
    cmp #T_CHASE
    beq .chase
    cmp #T_ARMOR
    beq .armor
    cmp #T_SHOOT
    beq .shoot
    jmp .move
.chase
    lda R_LVL
    clc
    adc #13
    sta t1                  ; top speed
    lda #3
    jsr Home
    jmp .move
.armor
    lda R_ES,x              ; flash timer
    beq .af
    sec
    sbc #1
    sta W_ES,x
.af lda R_LVL
    clc
    adc #6
    sta t1
    lda #2
    jsr Home
    jmp .move
.shoot
    lda R_ES,x
    beq .fire
    sec
    sbc #1
    sta W_ES,x
    jmp .move
.fire
    lda gstate
    cmp #ST_PLAY
    bne .move
    lda R_BON
    bne .move
    jsr FireBullet
    jsr Random
    and #$1F
    clc
    adc #36
    sta W_ES,x
.move
    ; knocked enemies slow back down to their cruising speed
    ldy t0
    lda Cruise-1,y
    sta t1
    lda R_EVX,x
    jsr Relax
    sta W_EVX,x
    tay
    ; integrate x: two frames of velocity (tables: v*2 in 8.8)
    lda R_EXF,x
    clc
    adc V2LO,y
    sta W_EXF,x
    lda R_EX,x
    adc V2HI,y
    sta W_EX,x
    lda R_EVY,x
    jsr Relax
    sta W_EVY,x
    tay
    lda R_EYF,x
    clc
    adc V2LO,y
    sta W_EYF,x
    lda R_EY,x
    adc V2HI,y
    sta W_EY,x
    ; walls
    lda R_EX,x
    cmp #9
    bcs .x1
    lda #9
    sta W_EX,x
    jmp .fx
.x1 cmp #151
    bcc .x2
    lda #150
    sta W_EX,x
.fx lda R_EVX,x
    eor #$FF
    clc
    adc #1
    sta W_EVX,x
.x2 lda R_EY,x
    cmp #5
    bcs .y1
    lda #5
    sta W_EY,x
    jmp .fy
.y1 lda R_KFIRST
    sec
    sbc #4
    cmp R_EY,x
    bcs .y2
    sta W_EY,x
.fy lda R_EVY,x
    eor #$FF
    clc
    adc #1
    sta W_EVY,x
.y2
.next
    inx
    inx
    cpx #NENEMY
    bcs .done
    jmp .loop
.done rts

Cruise .byte 10,16,8,24,10,6
; signed A: if |A| > t1, move it one step toward zero
Relax
    bmi .n
    cmp t1
    bcc .r
    beq .r
    sbc #1
.r  rts
.n  sta t4
    lda #0
    sec
    sbc t4
    cmp t1
    bcc .r2
    beq .r2
    lda t4
    clc
    adc #1
    rts
.r2 lda t4
    rts

; A = signed 4.4 velocity → t3:t2 = 8.8 (hi:lo)
Vel44
    sta t3
    asl
    asl
    asl
    asl
    sta t2
    lda t3
    cmp #$80
    ror
    cmp #$80
    ror
    cmp #$80
    ror
    cmp #$80
    ror
    sta t3
    rts

; steer enemy X toward the ship: A = accel, t1 = top speed
Home
    sta t2
    lda gstate
    cmp #ST_PLAY
    beq .h
    cmp #ST_READY
    beq .h
    rts
.h  lda shipX
    cmp R_EX,x
    lda R_EVX,x
    bcc .l
    clc
    adc t2
    jmp .sx
.l  sec
    sbc t2
.sx jsr Clamp1
    sta W_EVX,x
    lda shipY
    cmp R_EY,x
    lda R_EVY,x
    bcc .d
    clc
    adc t2
    jmp .sy
.d  sec
    sbc t2
.sy jsr Clamp1
    sta W_EVY,x
    rts
; clamp signed A to ±t1
Clamp1
    bmi .n
    cmp t1
    bcc .r
    lda t1
.r  rts
.n  sta t4
    lda #0
    sec
    sbc t1
    cmp t4
    bcc .r2
    rts                     ; A = -t1 (t4 was below)
.r2 lda t4
    rts

; enemy X fires at the ship
FireBullet
    lda R_EX,x
    sta W_BX
    lda R_EY,x
    sta W_BY
    lda #0
    sta W_BXF
    sta W_BYF
    lda shipX
    sec
    sbc R_EX,x
    sta t2
    lda shipY
    sec
    sbc R_EY,x
    sta t3
    ; shrink the vector until both parts fit ±20 (1/16 px)
    ldy #5
.s  lda t2
    jsr Fits
    bcc .sh
    lda t3
    jsr Fits
    bcs .ok
.sh lda t2
    cmp #$80
    ror
    sta t2
    lda t3
    cmp #$80
    ror
    sta t3
    dey
    bne .s
.ok lda t2
    sta W_BVX
    lda t3
    sta W_BVY
    lda #1
    sta W_BON
    lda #SFX_SHOT
    jsr SfxPlay
    rts
; C set if signed A within ±20
Fits
    clc
    adc #20
    cmp #41
    bcc .y
    clc
    rts
.y  sec
    rts

BulletUpdate
    lda R_BON
    beq .r
    lda R_BVX
    asl
    asl
    asl
    asl
    sta t2
    lda R_BVX
    jsr Vel44
    lda R_BXF
    clc
    adc t2
    sta W_BXF
    lda R_BX
    adc t3
    sta W_BX
    lda R_BVY
    jsr Vel44
    lda R_BYF
    clc
    adc t2
    sta W_BYF
    lda R_BY
    adc t3
    sta W_BY
    ; off screen?
    lda R_BX
    cmp #4
    bcc .off
    cmp #156
    bcs .off
    lda R_BY
    cmp #2
    bcc .off
    cmp R_KFIRST
    bcs .off
.r  rts
.off
    lda #0
    sta W_BON
    rts

; ----------------------------------------------------------------- collisions
Collide
    ldx #NENEMY-1
.loop
    lda R_ET,x
    beq .next
    cmp #T_BOOM
    bcs .next               ; explosions + warps are harmless
    sta t5
    ; ---- orb vs enemy
    lda orbX
    sec
    sbc R_EX,x
    bcs .a
    eor #$FF
    adc #1
.a  cmp #8
    bcs .ship
    lda orbY
    sec
    sbc R_EY,x
    bcs .b
    eor #$FF
    adc #1
.b  cmp #6
    bcs .ship
    lda gstate
    cmp #ST_DYING
    beq .ship
    cmp #ST_OVER
    beq .ship
    ; hit! fast enough?
    lda #SMASHSPD
    ldy t5
    cpy #T_ARMOR
    bne .t
    lda #ARMORSPD
.t  cmp orbSpd
    beq .smash
    bcc .smash
    lda R_BUMP
    bne .ship
    jsr Bump
    jmp .ship
.smash
    jmp Smash               ; one smash per frame keeps the overscan bounded
.ship
    ; ---- ship vs enemy
    lda gstate
    cmp #ST_PLAY
    bne .next
    lda invul
    bne .next
    lda shipX
    sec
    sbc R_EX,x
    bcs .c
    eor #$FF
    adc #1
.c  cmp #5
    bcs .next
    lda shipY
    sec
    sbc R_EY,x
    bcs .d
    eor #$FF
    adc #1
.d  cmp #4
    bcs .next
    jsr KillShip
    rts
.next
    dex
    bmi .bul
    jmp .loop
.bul
    ; ---- bullet vs orb / ship
    lda R_BON
    beq .r
    lda R_BX
    sec
    sbc orbX
    bcs .e
    eor #$FF
    adc #1
.e  cmp #6
    bcs .bs
    lda R_BY
    sec
    sbc orbY
    bcs .f
    eor #$FF
    adc #1
.f  cmp #4
    bcs .bs
    lda #0
    sta W_BON
    lda #SFX_SWAT
    jsr SfxPlay
    lda gstate
    beq .r
    lda #PTS_SWAT-PTS
    jsr AddPoints
    rts
.bs lda gstate
    cmp #ST_PLAY
    bne .r
    lda invul
    bne .r
    lda R_BX
    sec
    sbc shipX
    bcs .g
    eor #$FF
    adc #1
.g  cmp #4
    bcs .r
    lda R_BY
    sec
    sbc shipY
    bcs .h
    eor #$FF
    adc #1
.h  cmp #4
    bcs .r
    lda #0
    sta W_BON
    jsr KillShip
.r  rts

; enemy X smashed by the orb
Smash
    lda t5
    sta t6                  ; type
    lda #T_BOOM
    sta W_ET,x
    lda #0
    sta W_EA,x
    lda #SFX_SMASH
    jsr SfxPlay
    lda #2
    sta hitstop
    lda #6
    sta shake
    ; the orb loses a little speed
    ldy #orbVX
    jsr Shave
    ldy #orbVY
    jsr Shave
    lda gstate
    bne .scr
    ; demo: no scoring
    rts
.scr
    ; splitter: two bits fly out
    lda t6
    cmp #T_SPLIT
    bne .ns
    stx t4
    jsr SpawnBits
    ldx t4
.ns
    ; points x multiplier
    ldy t6
    lda PtsTab-1,y
    jsr AddPoints
    ; multiplier up (max 8) — a chain needs a fast orb
    lda mult
    cmp #8
    bcs .m
    inc mult
.m  lda #200
    sta combo
    lda mult
    cmp #3
    bcc .nf
    lda #3
    sta flash
.nf lda mult
    jsr Tick0
    rts
PtsTab .byte PTS_DRIFT-PTS,PTS_CHASE-PTS,PTS_SPLIT-PTS,PTS_BIT-PTS,PTS_ARMOR-PTS,PTS_SHOOT-PTS

; Y = orb velocity hi address: v -= v/8  (|v| < 8 px)
Shave
    lda 1,y
    lsr
    lsr
    lsr
    sta t8
    lda 0,y
    asl
    asl
    asl
    asl
    asl
    ora t8
    sta t8
    lda 0,y
    and #$80
    beq .p
    lda #$FF
.p  sta t7
    lda 1,y
    sec
    sbc t8
    sta 1,y
    lda 0,y
    sbc t7
    sta 0,y
    rts

; two small fragments from a splitter (slot X becomes the explosion)
SpawnBits
    lda R_EX,x
    sta t1
    lda R_EY,x
    sta t2
    ldy #1
.b  ldx #NENEMY-1
.f  lda R_ET,x
    beq .got
    dex
    bpl .f
    rts
.got
    lda #T_BIT
    sta W_ET,x
    lda #0
    sta W_EA,x
    sta W_ES,x
    sta W_EXF,x
    sta W_EYF,x
    lda t1
    sta W_EX,x
    lda t2
    sta W_EY,x
    lda BitVX,y
    sta W_EVX,x
    lda BitVY,y
    sta W_EVY,x
    dey
    bpl .b
    lda #SFX_SPLIT
    jsr SfxPlay
    rts
BitVX .byte $EC,$14
BitVY .byte $0C,$F4

; the orb nudges enemy X without destroying it
Bump
    lda #10
    sta W_BUMP
    ; the enemy is knocked along the orb's velocity (x8 in 4.4 units)
    lda orbVXL
    sta t6
    lda orbVX
    asl t6
    rol
    asl t6
    rol
    asl t6
    rol
    sta W_EVX,x
    lda orbVYL
    sta t6
    lda orbVY
    asl t6
    rol
    asl t6
    rol
    asl t6
    rol
    sta W_EVY,x
    ; the orb rebounds at half speed
    ldy #orbVX
    jsr NegHalf
    ldy #orbVY
    jsr NegHalf
    lda t5
    cmp #T_ARMOR
    bne .n
    lda #4
    sta W_ES,x
    lda #SFX_CLANK
    jmp SfxPlay
.n  lda #SFX_BUMP
    jmp SfxPlay
; Y = velocity hi address: v = -v/2
NegHalf
    lda 1,y
    eor #$FF
    clc
    adc #1
    sta 1,y
    lda 0,y
    eor #$FF
    adc #0
    cmp #$80
    ror
    sta 0,y
    lda 1,y
    ror
    sta 1,y
    rts

KillShip
    lda #ST_DYING
    sta gstate
    lda #110
    sta gtimer
    dec lives
    lda #1
    sta mult
    lda #0
    sta combo
    lda #12
    sta shake
    lda #4
    sta flash
    lda #SFX_DEATH
    jsr SfxPlay
    ; ship explosion in a free slot (or slot 7)
    ldx #NENEMY-1
.f  lda R_ET,x
    beq .got
    dex
    bpl .f
    ldx #NENEMY-1
.got
    lda #T_BOOM
    sta W_ET,x
    lda #0
    sta W_EA,x
    lda shipX
    sta W_EX,x
    lda shipY
    sta W_EY,x
    lda #0
    sta W_EVX,x
    sta W_EVY,x
    rts

; ----------------------------------------------------------------- score
; A = offset of a 2-byte BCD value in PTS (hi, lo); adds it mult times
PTS
PTS_DRIFT .byte $01,$00
PTS_CHASE .byte $01,$50
PTS_SPLIT .byte $02,$00
PTS_BIT   .byte $00,$50
PTS_ARMOR .byte $03,$00
PTS_SHOOT .byte $02,$50
PTS_SWAT  .byte $00,$50
AddPoints
    tay
    lda mult
    sta t7
    lda score
    sta t8                  ; to detect 10,000 crossings
    sed
.l  lda score+2
    clc
    adc PTS+1,y
    sta score+2
    lda score+1
    adc PTS,y
    sta score+1
    lda score
    adc #0
    sta score
    dec t7
    bne .l
    cld
    ; extra life every 10,000
    lda score
    cmp t8
    beq .ne
    lda lives
    cmp #6
    bcs .ne
    inc lives
    lda #SFX_LIFE
    jsr SfxPlay
.ne
CheckHi
    lda score
    cmp R_HI
    bcc .r
    bne .new
    lda score+1
    cmp R_HI+1
    bcc .r
    bne .new
    lda score+2
    cmp R_HI+2
    bcc .r
.new
    lda score
    sta W_HI
    lda score+1
    sta W_HI+1
    lda score+2
    sta W_HI+2
.r  rts

; ----------------------------------------------------------------- random
Random
    lda rnd
    lsr
    bcc .n
    eor #$B4
.n  sta rnd
    rts
    include "sndcmd.asm"
