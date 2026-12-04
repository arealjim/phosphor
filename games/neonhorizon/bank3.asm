; =====================================================================================
;  BANK 3 — reset, frame loop, game logic, music driver, kernel preparation
; =====================================================================================
    org $4000
    rorg $F000

Reset3
    CLEAN_START
    lda #$A7
    sta rnd
    jsr TitleInit

; ------------------------------------------------------------------------------ frame
MainFrame
    lda #2
    sta VBLANK
    sta WSYNC
    sta VSYNC
    sta WSYNC
    sta WSYNC
    lda #0
    sta WSYNC
    sta VSYNC
    lda #43
    sta TIM64T
    inc frame
    jsr Logic
    jsr JMUSIC
    jsr PrepKernel
.vb lda INTIM
    bne .vb
    jmp JKERNEL

Overscan
    lda #2
    sta VBLANK
    lda #35
    sta TIM64T
    jsr Input
    jsr PrepObjects
    lda goFlag
    beq .os
    lda #0
    sta goFlag
    jmp JGO                 ; bank 2 waits for the timer itself                 ; GO! voice frames (bank 2), returns to GoDone
.os lda INTIM
    bne .os
    jmp MainFrame
GoDone
    lda #1
    sta mode
    lda #0
    sta modeT
    jmp MainFrame

; ------------------------------------------------------------------------------ modes
TitleInit
    lda #0
    sta mode
    sta modeT
    sta stage
    sta combo
    sta stepCnt
    sta stepAcc
    sta barCnt
    lda #2
    sta level
    lda #34
    sta tempo
    lda #72
    sta shipX
    lda #30
    sta shipTop
    lda #$FF
    sta objType
    sta objType+1
    rts

NewGame
    lda #0
    sta score
    sta score+1
    sta score+2
    sta combo
    sta level
    sta stepCnt
    sta stepAcc
    sta flash
    sta msgT
    sta sfxT
    sta drumT0
    sta drumT1
    sta AUDV0
    sta AUDV1
    lda #3
    sta shields
    lda #72
    sta shipX
    lda #30
    sta shipTop
    lda #2
    sta gateLane
    lda #1
    sta gateAlt
    lda startStage
    sta stage
    asl
    asl
    asl
    asl
    sta barCnt
    lda stage
    asl
    adc stage
    adc #34
    sta tempo
    lda #$FF
    sta objType
    sta objType+1
    lda #1
    sta goFlag
    rts

; ------------------------------------------------------------------------------ input
Input
    ; console + fire: fresh presses only
    lda SWCHB
    and #3
    eor #3                  ; bit0 reset held, bit1 select held
    sta tmp
    lda INPT4
    and #$80
    eor #$80                ; $80 = fire held
    ora tmp
    tax
    eor prevIn
    stx prevIn
    and prevIn
    sta tmp+3               ; bit7 fresh fire, bit1 fresh select, bit0 fresh reset
    lda mode
    bne .notTitle
    lda tmp+3
    and #2
    beq .nosel
    ; SELECT: choose the starting stage
    lda startStage
    clc
    adc #1
    and #3
    sta startStage
    lda #MSG_STAGE
    sta msgId
    lda #90
    sta msgT
    lda #SFX_ORB
    jsr Sfx
.nosel
    lda tmp+3
    and #$81
    beq .ttl
    jmp NewGame
.ttl
    ; attract: the ship drifts with the music
    lda frame
    and #$7F
    tax
    lda Sway,x
    sta shipX
    rts
.notTitle
    cmp #2
    bne .play
    lda tmp+3
    and #1
    beq .go1
    jmp NewGame
.go1
    lda modeT
    cmp #90
    bcc .gox
    lda tmp+3
    bpl .gox
    jmp TitleInit
.gox rts
.play
    lda tmp+3
    and #1
    beq .p1
    jmp NewGame
.p1
    ; steering
    ldx #0
    lda SWCHA
    bmi .nr
    inc shipX
    inc shipX
    ldx #2
.nr asl
    bmi .nl
    dec shipX
    dec shipX
    ldx #1
.nl stx shipFr
    asl
    bmi .nd
    inc shipTop
.nd asl
    bmi .nu
    dec shipTop
.nu
    lda shipX
    cmp #16
    bcs .x1
    lda #16
.x1 cmp #129
    bcc .x2
    lda #128
.x2 sta shipX
    lda shipTop
    cmp #21
    bcs .y1
    lda #21
.y1 cmp #36
    bcc .y2
    lda #35
.y2 sta shipTop
    rts


; ------------------------------------------------------------------------------ logic
Logic
    lda modeT
    cmp #$FF
    beq .mt
    inc modeT
.mt
    lda msgT
    beq .m0
    dec msgT
.m0 lda flash
    beq .f0
    dec flash
.f0
    lda mode
    cmp #2
    bne .clock
    ; game over: the world slows to a stop
    lda frame
    and #3
    bne .clock
    lda tempo
    beq .stopped
    dec tempo
.clock
    lda #0
    sta newStep
    clc
    lda stepAcc
    adc tempo
    sta stepAcc
    bcc .stopped
    inc stepCnt
    inc newStep
    lda stepCnt
    and #15
    bne .nobar
    inc barCnt
    lda mode
    cmp #1
    bne .nobar
    lda #$05                ; distance: 5 points a bar
    jsr AddScore
.nobar
    lda mode
    cmp #1
    bne .stopped
    jsr Resolve
    jsr Spawn
    jsr StageTempo
.stopped
    rts

; stage from bars played; tempo from stage + intensity level
StageTempo
    lda stepCnt
    and #15
    bne .st9
    lda barCnt
    lsr
    lsr
    lsr
    lsr                     ; 16 bars per stage
    cmp stage
    beq .st1
    sta stage
    lda #SFX_STAGE
    jsr Sfx
    lda #60
    sta msgT
    lda #MSG_STAGE
    sta msgId
.st1
.st9
    ; level from combo
    lda combo
    ldx #3
    cmp #16
    bcs .lv
    dex
    cmp #8
    bcs .lv
    dex
    cmp #4
    bcs .lv
    dex
.lv stx level
    lda stage
    cmp #6
    bcc .s6
    lda #6
.s6 sta tmp
    asl
    adc tmp                 ; stage*3
    adc #34
    sta tmp
    lda level
    asl
    adc tmp
    sta tempo
    rts

; ------------------------------------------------------------------------------ arrivals
Resolve
    lda objType
    bmi .rn
    lda objArr
    cmp stepCnt
    beq .go
.rn rts
.go
    ; object 0 reaches the ship plane on this step
    ldx objType
    lda objAlt
    asl
    asl
    eor #$FF
    sec
    adc #PLANE              ; B at the plane = 44 - 4*alt
    asl
    sec
    sbc PlaneC2,x           ; object centre * 2
    sta tmp+2
    lda shipTop
    asl
    adc #SHIP_H-1           ; ship centre * 2
    sec
    sbc tmp+2
    bpl .ay
    eor #$FF
    clc
    adc #1
.ay sta tmp+2               ; |dy2|
    ldy objLane
    lda LaneX0,y            ; lane centre at the plane
    sta tmp+3
    lda shipX
    clc
    adc #8
    sec
    sbc tmp+3
    bpl .ax
    eor #$FF
    clc
    adc #1
.ax sta tmp+3               ; |dx|
    ; inside the object's box?
    cmp TolX,x
    bcs .outside
    lda tmp+2
    cmp TolY,x
    bcs .outside
    ; ---- contact
    lda ResolveHi,x
    pha
    lda ResolveLo,x
    pha
    rts
.outside
    cpx #0
    bne ResolveShift
    ; missed a gate
    lda #0
    sta combo
    lda #SFX_MISS
    jsr Sfx
ResolveShift
    lda objType+1
    sta objType
    lda objLane+1
    sta objLane
    lda objAlt+1
    sta objAlt
    lda objArr+1
    sta objArr
    lda #$FF
    sta objType+1
ResolveNone
    rts

HitGate
    lda #0
    sta flashHue
    inc combo
    lda combo
    cmp #99
    bcc .hg
    lda #99
    sta combo
.hg
    ; perfect?
    lda tmp+3
    cmp #4
    bcs .good
    lda tmp+2
    cmp #3
    bcs .good
    lda #MSG_PERFECT
    sta msgId
    lda #30
    sta msgT
    lda #SFX_PERFECT
    jsr Sfx
    lda #8
    sta flash
    ldx level
    lda PerfPts,x
    jsr AddScore
    jmp ResolveShift
.good
    lda #SFX_GATE
    jsr Sfx
    lda #4
    sta flash
    ldx level
    lda GatePts,x
    jsr AddScore
    jmp ResolveShift
HitHazard
    lda #0
    sta combo
    lda #SFX_HIT
    jsr Sfx
    lda #24
    sta flash
    lda #$40
    sta flashHue
    dec shields
    bne .hz
    ; out of shields
    lda #2
    sta mode
    lda #0
    sta modeT
    lda #MSG_OVER
    sta msgId
    lda #$FF
    sta msgT
    ; keep the high score
    lda hiScore
    cmp score
    bcc .newhi
    bne .hz
    lda hiScore+1
    cmp score+1
    bcc .newhi
    bne .hz
    lda hiScore+2
    cmp score+2
    bcs .hz
.newhi
    lda score
    sta hiScore
    lda score+1
    sta hiScore+1
    lda score+2
    sta hiScore+2
.hz jmp ResolveShift
HitOrb
    lda #SFX_ORB
    jsr Sfx
    lda #$50
    jsr AddScore
    lda shields
    cmp #4
    bcs .ho
    inc shields
.ho lda #6
    sta flash
    lda #$C0
    sta flashHue
    jmp ResolveShift

ResolveLo .byte <(HitGate-1), <(HitHazard-1), <(HitHazard-1), <(HitOrb-1)
ResolveHi .byte >(HitGate-1), >(HitHazard-1), >(HitHazard-1), >(HitOrb-1)
GatePts   .byte $10, $20, $30, $40   ; 10 x (intensity level + 1)
PerfPts   .byte $20, $40, $60, $80   ; perfect: double
PlaneC2   .byte 15, 13, 7, 5     ; plane height - 1 (centre*2 = 2B - this)
TolX      .byte 9, 13, 12, 11
TolY      .byte 7, 17, 11, 10

; A = BCD points added to the score
AddScore
    sed
    clc
    adc score+2
    sta score+2
    lda score+1
    adc #0
    sta score+1
    lda score
    adc #0
    sta score
    cld
    rts

; ------------------------------------------------------------------------------ spawning
Rand
    lda rnd
    lsr
    bcc .r1
    eor #$B4
.r1 sta rnd
    rts

Spawn
    lda stepCnt
    and #7
    bne .sp9
    ; free slot
    ldx #0
    lda objType
    bmi .slot
    inx
    lda objType+1
    bmi .slot
.sp9 rts
.slot
    lda stepCnt
    clc
    adc #16
    sta objArr,x
    lda stepCnt
    and #8
    bne .second
    ; ---- downbeat: a gate that walks from the previous one
.gate
    jsr Rand
    and #3
    tay
    lda gateLane
    clc
    adc LaneStep,y
    bpl .g1
    lda #1
.g1 cmp #5
    bcc .g2
    lda #3
.g2 sta gateLane
    sta objLane,x
    jsr Rand
    and #3
    tay
    lda gateAlt
    clc
    adc LaneStep,y
    bpl .g3
    lda #1
.g3 cmp #4
    bcc .g4
    lda #2
.g4 sta gateAlt
    sta objAlt,x
    lda #0
    sta objType,x
    rts
.second
    ; ---- mid-bar: hazard, orb or a second gate; hazards get likelier each stage
    jsr Rand
    and #15
    sta tmp
    lda stage
    clc
    adc #6
    cmp tmp
    bcs .hazard
    lda tmp
    cmp #14
    bcs .orb
    jmp .gate
.orb
    lda #3
    sta objType,x
    jsr Rand
    and #3
    sta objAlt,x
    jsr Rand
    and #3
    sta objLane,x
    inc objLane,x
    rts
.hazard
    jsr Rand
    and #1
    clc
    adc #1
    sta objType,x           ; 1 pylon or 2 mine
    ; aim at the lane the player would take to the next gate
    jsr Rand
    and #1
    beq .h1
    lda gateLane
    jmp .h2
.h1 jsr Rand
    and #3
    clc
    adc #0
.h2 sta objLane,x
    lda objType,x
    cmp #1
    bne .h3
    lda #0                  ; pylons stand on the ground
    sta objAlt,x
    rts
.h3 lda gateAlt
    sta objAlt,x
    rts

LaneStep .byte $FF, 0, 1, 0
LaneX0   .byte 80-2*LANE, 80-LANE, 80, 80+LANE, 80+2*LANE

; ------------------------------------------------------------------------------ sound
; A = effect number, plays on channel 1 (overrides drums and lead)
Sfx
    clc
    adc #1
    sta sfxReq
    rts

; ------------------------------------------------------------------------------ kernel prep
PrepKernel
    lda stage
    and #3
    ldx mode
    bne .pk0
    lda startStage
    ldx msgT
    bne .pk0
    ; title: cycle the stage palettes every 8 bars
    lda barCnt
    lsr
    lsr
    lsr
    and #3
.pk0
    tax
    stx tmp+5
    lda SkyLo,x
    sta skyPtr
    lda SkyHi,x
    sta skyPtr+1
    cpx #2
    bne .noAur
    ; aurora: four animation frames of drifting curtains
    lda frame
    lsr
    lsr
    lsr
    and #3
    tay
    lda AurLo,y
    sta skyPtr
    lda AurHi,y
    sta skyPtr+1
.noAur
    lda SunColLo,x
    sta sunCPtr
    lda SunColHi,x
    sta sunCPtr+1
    lda MtnColLo,x
    sta mtnCPtr
    lda MtnColHi,x
    sta mtnCPtr+1
    lda StageHue,x
    sta hue
    lda level
    cmp #3
    bne .nofever
    lda mode
    beq .nofever
    lda stepCnt
    and #4
    asl
    asl
    eor hue
    sta hue
.nofever
    lda StageHorizon,x
    sta horCol
    lda StageHorizon2,x
    sta horCol2
    ; flash: a hit turns the floor red, a gate brightens the lane lines
    lda flash
    beq .nofl
    lda flashHue
    beq .nofl
    lda frame
    and #2
    beq .nofl
    lda flashHue
    sta hue
.nofl
    ; sun stripes scroll with the beat (16 phases per beat)
    lda stepCnt
    asl
    asl
    sta tmp
    lda stepAcc
    lsr
    lsr
    lsr
    lsr
    lsr
    lsr
    ora tmp
    and #15
    tax
    lda SunPhLo,x
    sta sunPtr
    lda SunPhHi,x
    sta sunPtr+1
    ; beat pulse on the lane lines
    ldx #0
    lda stepCnt
    and #3
    bne .pu
    ldx #4
    lda stepAcc
    bpl .pu
    ldx #2
.pu stx pulse
    lda flash
    beq .pu2
    lda flashHue
    bne .pu2
    lda #6
    sta pulse
.pu2
    ; ---- HUD contents
    lda #SKY
    sta skyN
    lda #14
    sta hudN
    lda mode
    bne .hud1
    lda msgT
    bne .hud1
    lda frame
    and #$C0
    cmp #$C0
    bne .logo
    lda hiScore
    ora hiScore+1
    ora hiScore+2
    beq .logo
    ldx #0
    ldy #0
.hi lda hiScore,y
    lsr
    lsr
    lsr
    lsr
    jsr DigitPtr
    lda hiScore,y
    and #15
    jsr DigitPtr
    iny
    cpy #3
    bne .hi
    lda #$2E
    sta hudCol
    jmp .hudOk
.logo
    ; title logo
    lda #LOGO_LINES
    sta hudN
    lda #SKY+14-LOGO_LINES
    sta skyN
    ldx #10
.lg lda LogoPtr,x
    sta dig,x
    lda #>Logo0
    sta dig+1,x
    dex
    dex
    bpl .lg
    lda frame
    lsr
    lsr
    and #$0F
    tax
    lda LogoCols,x
    sta hudCol
    jmp .hudOk
.hud1
    lda msgT
    beq .score
    lda msgId
    cmp #MSG_OVER
    bne .msg
    lda frame
    and #$40
    beq .score
.msg
    ; message text (PERFECT / STAGE / GAMEOVER)
    lda msgId
    asl
    adc msgId               ; *3
    asl
    asl                     ; *12
    tay
    ldx #0
.mt1 lda MsgPtrs,y
    sta dig,x
    iny
    inx
    cpx #12
    bne .mt1
    lda msgId
    cmp #MSG_STAGE
    bne .mt2
    ldx stage
    lda mode
    bne .mt3
    ldx startStage
.mt3 inx
    cpx #10
    bcc .mt4
    ldx #9
.mt4 lda DigLo,x
    sta dig+10
    lda #>Digits
    sta dig+11
.mt2
    jmp .hudCol
.score
    ldx #0
    ldy #0
.dg lda score,y
    lsr
    lsr
    lsr
    lsr
    jsr DigitPtr
    lda score,y
    and #15
    jsr DigitPtr
    iny
    cpy #3
    bne .dg
.hudCol
    lda #$8E
    ldx msgT
    beq .hc
    lda frame
    asl
    asl
    ora #$0A
.hc sta hudCol
.hudOk
    ; HUD sprite positions (P0 53, P1 61, three close copies, vertical delay)
    lda #53                 ; centres the 48-px store windows (stores land on x = 64,73,82,91)
    ldx #0
    jsr PosObj3
    lda #61
    ldx #1
    jsr PosObj3
    sta WSYNC
    sta HMOVE
    lda #3
    sta NUSIZ0
    sta NUSIZ1
    lda #1
    sta VDELP0
    sta VDELP1
    ; grid phase = (stepCnt*16 + stepAcc/16) & 15
    lda stepAcc
    lsr
    lsr
    lsr
    lsr
    tax
    lda GridALo,x
    sta bgA
    lda GridAHi,x
    sta bgA+1
    lda GridBLo,x
    sta bgB
    lda GridBHi,x
    sta bgB+1
    sta HMCLR
    ; ship
    jsr PrepShip
    lda frame
    and #8
    lsr
    ora #$98
    sta beacon
    rts

DigitPtr
    sta tmp
    stx tmp+1
    tax
    lda DigLo,x
    ldx tmp+1
    sta dig,x
    lda #>Digits
    sta dig+1,x
    inx
    inx
    rts

ShipColLo .byte <ShipCol, <ShipCol2
ShipColHi .byte >ShipCol, >ShipCol2
LogoPtr  .byte <Logo0,0,<Logo1,0,<Logo2,0,<Logo3,0,<Logo4,0,<Logo5,0
LogoCols .byte $5E,$5C,$4E,$4C,$3E,$2E,$1E,$1C,$9E,$9C,$AE,$AC,$8E,$7E,$6E,$5E

MSG_PERFECT = 0
MSG_STAGE   = 1
MSG_OVER    = 2
MsgPtrs
    .word TxtPerfect0, TxtPerfect1, TxtPerfect2, TxtPerfect3, TxtPerfect4, TxtPerfect5
    .word TxtStage0, TxtStage1, TxtStage2, TxtStage3, TxtStage4, TxtStage5
    .word TxtGameOver0, TxtGameOver1, TxtGameOver2, TxtGameOver3, TxtGameOver4, TxtGameOver5

; ship pointers: B = shipTop + 5; cnt0 = B - 19 (lower loop starts at Y = BOUND-1)
PrepShip
    ldx shipFr
    lda mode
    bne .ps0
    ldx #0
.ps0
    lda shipTop
    clc
    adc #SHIP_H-1
    sta tmp                 ; B
    sec
    sbc #48-(BOUND-1)
    sta shCnt
    lda tmp
    sec
    sbc #49
    sta tmp+1               ; B - 49 (negative)
    clc
    adc ShipLo,x
    sta shGfx
    lda ShipHi,x
    adc #$FF
    sta shGfx+1
    ldy #0                  ; engine flame flickers between two colour tables
    lda frame
    and #2
    beq .fl
    ldy #1
.fl lda tmp+1
    clc
    adc ShipColLo,y
    sta shCol
    lda ShipColHi,y
    adc #$FF
    sta shCol+1
    ; hand-over RESP0: x = 15n - 15 - hm
    lda shipX
    clc
    adc #22
    ldx #0
.cdiv
    inx
    sec
    sbc #15
    bcs .cdiv
    dex
    stx shCoarse
    txa
    asl
    asl
    asl
    asl
    sec
    sbc shCoarse
    sec
    sbc #15
    sec
    sbc shipX
    asl
    asl
    asl
    asl
    sta shFine
    lda shipX
    clc
    adc #5                  ; missile: one clock left of a player at the same strobe
    jsr CalcPos
    sty posK+2
    sta posF+2
    rts

; ------------------------------------------------------------------------------ objects -> sprites
; For each live object: depth d = (arr - step)*16 - acc/16; d >= 128 -> P0 (far, above the
; hand-over row), else P1 (near). Frame, rows and x come from the projection tables.
PrepObjects
    lda #0
    sta p0Cnt
    sta p0H
    sta p1Cnt
    sta p1H
    sta nus1
    lda #80
    sta objX1
    lda shipX
    sta objX0
    lda #<OCol_gate
    sta p0Col
    sta p1Col
    lda #>OCol_gate
    sta p0Col+1
    sta p1Col+1
    ldx #1
.po
    lda objType,x
    bmi .skip
    lda objArr,x
    sec
    sbc stepCnt
    beq .skip
    cmp #16
    bcc .live
.skip jmp .poNext
.live
    asl
    asl
    asl
    asl
    sta tmp
    lda stepAcc
    lsr
    lsr
    lsr
    lsr
    eor #$FF
    sec
    adc tmp                 ; d = diff*16 - acc/16
    sta tmp+4               ; d
    lsr
    tay                     ; dd
    stx tmp+5
    ; global frame number
    lda objType,x
    tax
    lda FrameOfLo,x
    sta tmp
    lda FrameOfHi,x
    sta tmp+1
    lda OColLo,x
    sta tmp+2
    lda OColHi,x
    sta tmp+3
    lda (tmp),y
    pha                     ; g
    ; bottom row = RowG - alt*RowA
    ldx tmp+5
    lda RowG,y
    sta tmp+1
    lda objAlt,x
    beq .alt0
    sta tmp
.alt lda tmp+1
    sec
    sbc RowA,y
    sta tmp+1
    dec tmp
    bne .alt
.alt0
    ; lane centre x = 80 + (lane-2)*W
    lda objLane,x
    tax
    lda #80
    cpx #2
    beq .lx
    bcs .lr
    cpx #1
    beq .l1
    sec
    sbc LaneW2,y
    jmp .lx
.l1 sec
    sbc LaneW,y
    jmp .lx
.lr cpx #3
    beq .l3
    clc
    adc LaneW2,y
    jmp .lx
.l3 clc
    adc LaneW,y
.lx sta tmp                 ; xc
    pla
    tax                     ; g
    lda tmp
    sec
    sbc FrHalf,x
    sta tmp                 ; left edge
    lda tmp+4
    bmi .far
    ; ---- near: P1
    lda tmp
    sta objX1
    lda FrNus,x
    sta nus1
    lda FrH,x
    sta p1H
    lda tmp+1
    sta p1Cnt
    sec
    sbc #49
    clc
    adc FrGfxLo,x
    sta p1Gfx
    lda FrGfxHi,x
    adc #$FF
    sta p1Gfx+1
    lda tmp+2
    sta p1Col
    lda tmp+3
    sta p1Col+1
    jmp .poDone
.far
    lda tmp
    sta objX0
    lda FrH,x
    sta p0H
    lda tmp+1
    sta p0Cnt
    sec
    sbc #49
    clc
    adc FrGfxLo,x
    sta p0Gfx
    lda FrGfxHi,x
    adc #$FF
    sta p0Gfx+1
    lda tmp+2
    sta p0Col
    lda tmp+3
    sta p0Col+1
.poDone
    ldx tmp+5
.poNext
    dex
    bmi .po9
    jmp .po
.po9
    ; coarse/fine for the kernel's positioning lines
    lda objX0
    jsr CalcPos
    sty posK
    sta posF
    lda objX1
    jsr CalcPos
    sty posK+1
    sta posF+1
    rts

; A = x (player). Returns Y = coarse loop count, A = HM value (high nibble).
; RESP on cycle 5k+10 gives x = 15k-33 (k >= 3); k = 2 strobes in HBLANK (x = 3).
CalcPos
    cmp #11
    bcs .cp1
    eor #$FF
    sec
    adc #3                  ; hm = 3 - x
    ldy #2
    bne .cp9
.cp1
    sta tmp+5
    clc
    adc #40
    ldy #0
.cp2 iny
    sec
    sbc #15
    bcs .cp2
    dey                     ; k = floor((x+40)/15)
    tya
    asl
    asl
    asl
    asl
    sec
    sbc tmp+5               ; 16k - x
    sty tmp+4
    sec
    sbc tmp+4               ; 15k - x
    sec
    sbc #33                 ; hm = 15k - 33 - x
.cp9
    asl
    asl
    asl
    asl
    rts

PosObj3
    sta WSYNC
    sec
.d  sbc #15
    bcs .d
    eor #7
    asl
    asl
    asl
    asl
    sta HMP0,x
    sta RESP0,x
    rts

    include "gen_bank3.inc"
    ECHO "bank 3 ends at", *
    BANKTAIL $4000
