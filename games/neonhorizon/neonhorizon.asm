; =====================================================================================
;  NEON HORIZON — a pseudo-3D synthwave rhythm flight for the Atari 2600
;  F6 bankswitching (16K, 4 banks):
;    bank 0  HUD (48-pixel score/logo) + sky kernel (gradient sky, banded sun, mountains)
;    bank 1  grid kernel (perspective floor, lane lines, ship, scaled objects) + bottom HUD
;    bank 2  "GO!" — a full-frame 4-bit PCM voice kernel
;    bank 3  reset, frame loop, game logic, music driver, projection tables
; =====================================================================================
    processor 6502
    include "../include/vcs.h"
    include "../include/macro.h"
    include "gen_const.inc"

; ------------------------------------------------------------------------------ RAM
    seg.u vars
    org $80
frame   ds 1
mode    ds 1        ; 0 title, 1 play, 2 game over
modeT   ds 1        ; frames in this mode (saturating)
tmp     ds 6
rnd     ds 1
stepCnt ds 1        ; 16th-note counter
stepAcc ds 1        ; fractional step accumulator
tempo   ds 1        ; added to stepAcc every frame
barCnt  ds 1        ; bars played this run
level   ds 1        ; music intensity 0..3
shipX   ds 1        ; ship left edge (colour clocks)
shipTop ds 1        ; ship top row (displayed pair)
shipFr  ds 1        ; 0 centre 1 left 2 right
score   ds 3        ; BCD, score+0 = high
hiScore ds 3
shields ds 1
combo   ds 1
stage   ds 1
flash   ds 1        ; screen flash timer
msgT    ds 1        ; HUD message timer
msgId   ds 1
objType ds 2        ; per slot: type 0-3, $FF empty
objLane ds 2
objAlt  ds 2
objArr  ds 2        ; arrival step
; ---- kernel
skyPtr  ds 2
sunPtr  ds 2
sunCPtr ds 2
mtnCPtr ds 2
dig     ds 12
hudCol  ds 1
bgA     ds 2
bgB     ds 2
hue     ds 1
pulse   ds 1
c0      ds 1
c1      ds 1
p0Gfx   ds 2
p0Col   ds 2
p0Cnt   ds 1
p0H     ds 1
p1Gfx   ds 2
p1Col   ds 2
p1Cnt   ds 1
p1H     ds 1
shGfx   ds 2
shCol   ds 2
shCnt   ds 1
shCoarse ds 1
shFine  ds 1
nus1    ds 1
posK    ds 3        ; coarse delay loops for P0, P1, M0 (computed in vblank)
posF    ds 3        ; HMxx fine values
objX0   = posK
objX1   = posK+1
horCol  ds 1
horCol2 ds 1
beacon  ds 1
skyN    ds 1        ; sky lines drawn (66, or fewer under the title logo)
hudN    ds 1        ; HUD 48-px lines
startStage ds 1
; ---- music + game state
mVol0   ds 1
mVol1   ds 1
sfxT    ds 1
sfxI    ds 1
drumT0  ds 1
drumI0  ds 1
drumT1  ds 1
drumI1  ds 1
bassNote ds 1
leadNote ds 1
newStep ds 1
prevIn  ds 1
goFlag  ds 1
gateLane ds 1
gateAlt ds 1
flashHue ds 1
sfxReq  ds 1
RAMEND  ds 0
    ECHO "RAM used up to", RAMEND

SHIP_H  = 6         ; pairs

    seg code

; =====================================================================================
;  bank-switch stubs (identical address in every bank): bit $FFFx switches, rts continues
; =====================================================================================
JKERNEL  = $FFC0
JGRID    = $FFC6
JOVER    = $FFCC
JGO      = $FFD2
JGODONE  = $FFD8
JMUSIC   = $FFDE
    MAC BANKTAIL
    ASSERT * <= $FFC0, bank overflows into the stubs
    org {1}+$FC0
    rorg $FFC0
    bit $FFF6               ; $FFC0 -> bank 0 Kernel0
    jmp Kernel0
    bit $FFF7               ; $FFC6 -> bank 1 Grid1
    jmp Grid1
    bit $FFF9               ; $FFCC -> bank 3 Overscan
    jmp Overscan
    bit $FFF8               ; $FFD2 -> bank 2 GoSeq
    jmp GoSeq
    bit $FFF9               ; $FFD8 -> bank 3 GoDone
    jmp GoDone
    bit $FFF8               ; $FFDE: call Music2 in bank 2 and come back
    jsr Music2
    bit $FFF9
    rts
    org {1}+$FF0
    rorg $FFF0
    bit $FFF9               ; reset: any bank -> bank 3
    jmp Reset3
    org {1}+$FFA
    rorg $FFFA
    .word $FFF0, $FFF0, $FFF0
    ENDM

; =====================================================================================
;  BANK 0 — HUD + sky
; =====================================================================================
    org $1000
    rorg $F000

    ALIGN 256
Kernel0
    sta WSYNC               ; ---- visible line 0
    lda #0
    sta VBLANK
    sta COLUBK
    lda hudCol
    sta COLUP0
    sta COLUP1
    lda hudN
    sta tmp+1
    ldy hudN
    SLEEP 25
    jmp .enter              ; arrive at .enter on cycle 54
    ; 48-pixel loop, exactly 76 cycles per line (no WSYNC); critical store on cycle 44
.hud
    lda (dig+4),y
    sta GRP0
    lda (dig+10),y
    sta tmp
    lax (dig+8),y
    lda (dig+6),y
    ldy tmp
    sta GRP1
    stx GRP0
    sty GRP1
    sta GRP0
.enter
    dec tmp+1
    ldy tmp+1
    bmi .hudDone
    lda (dig+0),y
    sta GRP0
    lda (dig+2),y
    sta GRP1
    nop
    nop
    nop
    jmp .hud
.hudDone
    sta WSYNC               ; ---- line 15: clean up, set up the play field objects
    lda #0
    sta GRP0
    sta GRP1
    sta GRP0
    sta VDELP1
    sta NUSIZ0
    lda #1
    sta VDELP0
    sta CTRLPF              ; reflected playfield
    lda nus1
    sta NUSIZ1
    ; lines 16-18: constant-time positioning (fine HM first, then a coarse delay loop:
    ; RESP lands on cycle 5k+10 -> x = 15k-33, HMOVE adds the fine -7..+7)
    sta WSYNC
    lda posF
    sta HMP0
    ldy posK
.c0 dey
    bne .c0
    sta RESP0
    sta WSYNC
    lda posF+1
    sta HMP1
    ldy posK+1
.c1 dey
    bne .c1
    sta RESP1
    sta WSYNC
    lda posF+2
    sta HMM0
    ldy posK+2
.c2 dey
    bne .c2
    sta RESM0
    sta WSYNC               ; ---- line 19
    sta HMOVE
    ldy skyN
    lda (mtnCPtr),y         ; colour for the left half of the first sky line
    sta COLUPF
    dey
    SLEEP 9
    sta HMCLR
    ; ---- sky: 66 lines, sky gradient, mirrored-PF sun with scrolling cut-outs, mountains
.sky
    sta WSYNC
    lda (skyPtr),y          ; 5
    sta COLUBK              ; 8
    lda MtnPF0,y            ; 12
    sta PF0                 ; 15
    lda MtnPF1,y            ; 19
    sta PF1                 ; 22
    lda (sunPtr),y          ; 27
    sta PF2                 ; 30
    lda (sunCPtr),y         ; 35
    nop                     ; 37
    sta COLUPF              ; 40  sun colour from x=49
    lda (mtnCPtr),y         ; 45
    SLEEP 12                ; 57
    sta COLUPF              ; 60  mountain colour from x=109
    dey
    bpl .sky
    ; ---- horizon line 1 (line 86)
    sta WSYNC
    lda horCol
    sta COLUBK
    lda #0
    sta PF0
    sta PF1
    sta PF2
    jmp JGRID

    include "gen_bank0.inc"
    ECHO "bank 0 ends at", *
    BANKTAIL $1000

; =====================================================================================
;  BANK 1 — grid floor
; =====================================================================================
    org $2000
    rorg $F000

; one row-pair of the grid. {1}=P0 skip-draw counter, {2}=P0 height-1, {3}=P0 gfx, {4}=P0 colour
; {5}=exit Y, {6}=loop label
    MAC GRIDPAIR
{6}
    sta WSYNC
; --- line A
    sta COLUBK              ; 3
    stx GRP1                ; 6   commits the VDEL'd GRP0 too
    lda c0                  ; 9
    sta COLUP0              ; 12
    lda c1                  ; 15
    sta COLUP1              ; 18
    lda {2}                 ; 21
    dcp {1}                 ; 26
    bcs .a{uid}             ; 28
    lda #0                  ; 30
    .byte $2C               ; 34
.a{uid}
    lda ({3}),y             ; 34
    sta GRP0                ; 37
    lda ({4}),y             ; 42
    sta c0                  ; 45
    lda p1H                 ; 48
    dcp p1Cnt               ; 53
    bcs .b{uid}             ; 55
    lda #0                  ; 57
    .byte $2C               ; 61
.b{uid}
    lda (p1Gfx),y           ; 61
    tax                     ; 63
    lda (bgB),y             ; 68
    eor hue                 ; 71
    sta WSYNC
; --- line B
    sta COLUBK              ; 3
    lda RadPF0,y            ; 7
    sta PF0                 ; 10
    lda RadPF1,y            ; 14
    sta PF1                 ; 17
    lda RadPF2,y            ; 21
    sta PF2                 ; 24
    lda RadCol,y            ; 28
    ora pulse               ; 31
    eor hue                 ; 34
    sta COLUPF              ; 37
    lda (p1Col),y           ; 42
    sta c1                  ; 45
    dey                     ; 47
    lda (bgA),y             ; 52
    eor hue                 ; 55
    cpy #{5}                ; 57
    bne {6}                 ; 60
    ENDM

    ALIGN 256
Grid1
    sta WSYNC               ; ---- horizon line 2 (line 87)
    lda horCol2
    sta COLUBK
    ldy #PAIRS-1
    ldx #0
    lda (bgA),y
    eor hue
    jmp UpperLoop

    ALIGN 256
    GRIDPAIR p0Cnt, p0H, p0Gfx, p0Col, BOUND, UpperLoop
    ; ---- hand-over pair: reposition P0 from the far object to the ship
    lda shFine              ; 63
    sta HMP0                ; 66
    sta WSYNC
    sta COLUBK              ; 3
    stx GRP1                ; 6
    lda c1                  ; 9
    sta COLUP1              ; 12
    ldx shCoarse            ; 15
.co dex
    bne .co
    sta RESP0
    sta WSYNC
    sta HMOVE               ; 3
    lda (bgB),y             ; 8
    eor hue                 ; 11
    sta COLUBK              ; 14
    lda p1H                 ; 17
    dcp p1Cnt               ; 22
    bcs .hb                 ; 24
    lda #0                  ; 26
    .byte $2C               ; 30
.hb lda (p1Gfx),y           ; 30
    tax                     ; 32
    lda #0                  ; 34
    sta HMP0                ; 37
    sta GRP0                ; 40
    lda #$35                ; 42  ship: double width, 8-clock missile (shadow)
    sta NUSIZ0              ; 45
    lda (p1Col),y           ; 50
    sta c1                  ; 53
    dey                     ; 55
    lda (bgA),y             ; 60
    eor hue                 ; 63
    jmp LowerLoop           ; 66

    ALIGN 256
    GRIDPAIR shCnt, #SHIP_H-1, shGfx, shCol, BAND, LowerLoop
    ; ---- band in front of the ship plane: ground beacon (M0), lines rushing past
    sta WSYNC
    sta COLUBK              ; pair 4, line A
    stx GRP1
    lda c0
    sta COLUP0
    lda c1
    sta COLUP1
    lda #0
    sta GRP0
    lda (bgB),y
    eor hue
    sta WSYNC
    sta COLUBK              ; pair 4, line B
    lda #0
    sta GRP1                ; clears P1 and P0
    lda RadPF0,y
    sta PF0
    lda RadPF1,y
    sta PF1
    lda RadPF2,y
    sta PF2
    lda beacon
    sta COLUP0
    lda #2
    sta ENAM0
    lda RadCol,y
    ora pulse
    eor hue
    sta COLUPF
    dey
.band
    sta WSYNC
    lda (bgA),y             ; 5
    eor hue                 ; 8
    sta COLUBK              ; 11
    lda (bgB),y
    eor hue
    tax
    lda BeaconTab,y
    sta ENAM0
    sta WSYNC
    stx COLUBK              ; 3
    lda RadPF0,y            ; 7
    sta PF0                 ; 10
    lda RadPF1,y            ; 14
    sta PF1                 ; 17
    lda RadPF2,y            ; 21
    sta PF2                 ; 24
    lda RadCol,y
    ora pulse
    eor hue
    sta COLUPF
    dey
    bpl .band
    ; ---- bottom HUD: shields (left) and combo meter (right), 6 lines
    sta WSYNC
    lda #0
    sta COLUBK
    sta PF0
    sta PF1
    sta PF2
    sta ENAM0
    sta CTRLPF
    ldx shields
    lda ShieldBits,x
    sta shieldPF
    ldx combo
    cpx #8
    bcc .cb
    ldx #8
.cb lda ComboBits,x
    sta comboPF
    ldx level
    lda LevelCol,x
    sta comboCol
    ldy #3
.bh sta WSYNC
    lda shieldPF            ; 3
    sta PF1                 ; 6
    lda #$9C                ; 8
    sta COLUPF              ; 11
    SLEEP 30                ; 41
    lda comboPF             ; 44
    sta PF1                 ; 47
    lda comboCol            ; 50
    sta COLUPF              ; 53
    dey
    bpl .bh
    sta WSYNC
    lda #0
    sta PF1
    sta WSYNC               ; end of visible line 191
    jmp JOVER

BeaconTab
    .byte 0,0,0,2,0         ; Y = 0..4 (pair 4 handled above)
ShieldBits .byte $00,$C0,$D8,$DB,$DB
ComboBits  .byte $00,$80,$C0,$E0,$F0,$F8,$FC,$FE,$FF
LevelCol   .byte $56,$9A,$CC,$1E
shieldPF = tmp
comboPF  = tmp+1
comboCol = tmp+2


    include "gen_bank1.inc"
    ECHO "bank 1 ends at", *
    BANKTAIL $2000

; =====================================================================================
;  BANK 2 — GO! PCM
; =====================================================================================
    org $3000
    rorg $F000
; ---- GO!: whole frames in which every scanline writes a 4-bit sample to AUDV0 (AUDC0 = 0, so
;      the channel outputs its volume level directly). 7860 Hz: one sample per two scanlines,
;      two samples per byte. Entered at the end of an overscan; leaves at the end of one.
pcmPtr = tmp
pcmPh  = tmp+2
goCnt  = tmp+3
; one scanline's PCM step (<= 36 cycles): phase 0 high nibble, phase 2 low nibble + advance
    MAC PCMSTEP
    lda pcmPh
    inc pcmPh
    lsr
    bcs .x{uid}
    lsr
    ldy #0
    lda (pcmPtr),y
    bcs .lo{uid}
    lsr
    lsr
    lsr
    lsr
    sta AUDV0
    jmp .x{uid}
.lo{uid}
    sta AUDV0
    inc pcmPtr
    bne .x{uid}
    inc pcmPtr+1
.x{uid}
    ENDM
GoSeq
.wt lda INTIM
    bne .wt
    sta WSYNC               ; ends the caller's last overscan line -> line 0
    lda #2
    sta VSYNC
    sta VBLANK
    lda #0
    sta AUDC0
    sta AUDV1
    sta GRP0
    sta GRP1
    sta GRP0
    sta ENAM0
    sta ENABL
    sta CTRLPF
    sta PF0
    sta PF1
    sta PF2
    sta COLUBK
    sta pcmPh
    lda #<GoSample
    sta pcmPtr
    lda #>GoSample
    sta pcmPtr+1
    lda #GO_FRAMES
    sta goCnt
    jmp .f0
.frame
    lda #2
    sta WSYNC               ; line 0
    sta VSYNC
    sta VBLANK
    PCMSTEP
.f0
    sta WSYNC               ; 1
    PCMSTEP
    sta WSYNC               ; 2
    PCMSTEP
    lda #0
    sta WSYNC               ; 3
    sta VSYNC
    PCMSTEP
    ldx #36
.vb sta WSYNC               ; 4..39
    PCMSTEP
    dex
    bne .vb
    sta WSYNC               ; 40: first visible line
    lda #0
    sta VBLANK
    PCMSTEP
    ldx #53
.top sta WSYNC
    PCMSTEP
    dex
    bne .top
    ldx #0
.row
    sta WSYNC
    lda GoPF1,x
    sta PF1
    lda GoPF2,x
    sta PF2
    lda GoCol,x
    sta COLUPF
    PCMSTEP
    lda #11
    sta goCnt+1
.rl sta WSYNC
    PCMSTEP
    dec goCnt+1
    bne .rl
    inx
    cpx #7
    bne .row
    ldx #54
.bot sta WSYNC
    lda #0
    sta PF0
    sta PF1
    sta PF2
    PCMSTEP
    dex
    bne .bot
    ldx #29
.ov sta WSYNC
    lda #2
    sta VBLANK
    PCMSTEP
    dex
    bne .ov
    sta WSYNC               ; line 261 (no sample: leaves time to exit)
    dec goCnt
    beq .done
    jmp .frame
.done
    lda #0
    sta AUDV0
    jmp JGODONE

    include "music.asm"
    include "gen_bank2.inc"
    ECHO "bank 2 ends at", *
    BANKTAIL $3000

; =====================================================================================
;  BANK 3 — main
; =====================================================================================
    include "bank3.asm"
