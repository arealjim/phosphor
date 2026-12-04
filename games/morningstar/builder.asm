; =============================================================================
;  builder.asm — per-frame kernel set-up (bank 0, runs in VBLANK)
;  Turns object positions into the pointers, counters and P1 section list the
;  play kernel walks down the screen.
; =============================================================================

BuildFrame
    ; ---------------------------------------------------------- ship
    lda shipY
    sec
    sbc #4
    sta t0                  ; bottom row
    lda #<SHIPCOLT
    sec
    sbc t0
    sta sC
    lda #>SHIPCOLT
    sbc #0
    sta sC+1
    lda gstate
    cmp #ST_DYING
    beq .hide
    cmp #ST_OVER
    beq .hide
    lda invul
    and #4
    bne .hide
    ; gyro frame turns with the orb's spin
    lda R_SPIN
    and #$40
    bne .f1
    lda #<SHIPGFX0
    sec
    sbc t0
    sta sP
    lda #>SHIPGFX0
    sbc #0
    sta sP+1
    jmp .sd
.f1 lda #<SHIPGFX1
    sec
    sbc t0
    sta sP
    lda #>SHIPGFX1
    sbc #0
    sta sP+1
    jmp .sd
.hide
    lda #<ZEROSRC
    sta sP
    lda #>ZEROSRC
    sta sP+1
.sd lda shipX
    sec
    sbc #4
    sta W_POSP0
    ; ---------------------------------------------------------- orb
    lda orbY
    sec
    sbc #3
    sta t0                  ; bottom row
    ; heat colour
    ldx #0
    lda orbSpd
    cmp #16
    bcc .h
    inx
    cmp #SMASHSPD
    bcc .h
    inx
    cmp #ARMORSPD
    bcc .h
    inx
.h  lda OrbColLo,x
    sec
    sbc t0
    sta oC
    lda OrbColHi,x
    sbc #0
    sta oC+1
    ; shape: spiked star flickers in as it spins fast
    ldx #0
    lda orbSpd
    cmp #20
    bcc .sh
    lda R_SPIN
    and #$20
    beq .sh
    ldx #1
.sh lda OrbEnaLo,x
    sec
    sbc t0
    sta oP
    lda OrbEnaHi,x
    sbc #0
    sta oP+1
    lda OrbHmLo,x
    sec
    sbc t0
    sta oH
    lda OrbHmHi,x
    sbc #0
    sta oH+1
    lda orbX
    sec
    sbc #3                  ; -4 to the left edge, +1 for the ball's RESBL offset
    clc
    adc OrbOff,x
    sta W_POSBL
    ; ---------------------------------------------------------- bullet
    lda R_BON
    beq .nob
    lda R_BY
    sec
    sbc #1
    sta t0
    lda #<BULLETGFX
    sec
    sbc t0
    sta bP
    lda #>BULLETGFX
    sbc #0
    sta bP+1
    lda R_BX
    sta W_POSM1
    jmp .bd
.nob
    lda #<ZEROSRC
    sta bP
    lda #>ZEROSRC
    sta bP+1
.bd lda frame
    and #4
    beq .bc
    lda #$0E
    .byte $2C
.bc lda #$48
    sta bulCol
    ; ---------------------------------------------------------- chain, enemies
    jsr BuildChain
    ; ---------------------------------------------------------- background, shake
    lda gstate
    bne .bgg
    lda #<BGTITLE
    ldx #>BGTITLE
    jmp .bgs
.bgg
    lda flash
    beq .nf
    dec flash
    lda #<BGFLASH
    ldx #>BGFLASH
    jmp .bgs
.nf lda wave
    and #3
    tay
    lda BgLo,y
    ldx BgHi,y
.bgs sta bgP
    stx bgP+1
    lda #1
    ldx shake
    beq .ns
    dec shake
    lda frame
    and #1
    asl
.ns sta shakeK
    rts

OrbColLo .byte <ORBCOL0,<ORBCOL1,<ORBCOL2,<ORBCOL3
OrbColHi .byte >ORBCOL0,>ORBCOL1,>ORBCOL2,>ORBCOL3
OrbEnaLo .byte <ORBENA0,<ORBENA1
OrbEnaHi .byte >ORBENA0,>ORBENA1
OrbHmLo  .byte <ORBHM0,<ORBHM1
OrbHmHi  .byte >ORBHM0,>ORBHM1
OrbOff   .byte ORBOFF0,ORBOFF1
BgLo     .byte <BG0,<BG1,<BG2,<BG3
BgHi     .byte >BG0,>BG1,>BG2,>BG3

; ----------------------------------------------------------------- chain links
; Three links at 1/4, 1/2, 3/4 between ship and orb, drawn by M0. The kernel moves
; M0 with HMOVE each row, so a link is drawable if it is reachable from the one
; above it (up to 8 px right / 7 px left per row). Unreachable links alternate.
LX = t3                     ; t3,t4,t5 link x
LY = t6                     ; t6,t7,t8 link row
BuildChain
    ; links at ship + d/4, + d/2, + 3d/4 (integer pixels / rows)
    lda orbX
    sec
    sbc shipX
    cmp #$80
    ror
    cmp #$80
    ror
    sta t0
    clc
    adc shipX
    sta LX
    clc
    adc t0
    sta LX+1
    clc
    adc t0
    sta LX+2
    lda orbY
    sec
    sbc shipY
    cmp #$80
    ror
    cmp #$80
    ror
    sta t0
    clc
    adc shipY
    sta LY
    clc
    adc t0
    sta LY+1
    clc
    adc t0
    sta LY+2
    ; order links top → bottom
    lda LY+2
    cmp LY
    bcc .ord
    ldx LY
    sta LY
    stx LY+2
    lda LX
    ldx LX+2
    sta LX+2
    stx LX
.ord
    lda #3
    sta t9                  ; link count
    lda #0
    sta t11                 ; last drawn link
    ; odd frames: if the top two links clash, start from the second
    lda frame
    lsr
    bcc .even
    ldx #1
    jsr Reach
    bcs .even
    lda LX+1
    sta LX
    lda LX+2
    sta LX+1
    lda LY+1
    sta LY
    lda LY+2
    sta LY+1
    dec t9
.even
    ; table window: rows LY-31 .. LY
    lda #<(CHAINR+CHH)
    sec
    sbc LY
    sta cP
    lda #>(CHAINR+CHH)
    sbc #0
    sta cP+1
    lda #CHH+1
    clc
    adc R_KFIRST
    sec
    sbc LY
    sta cRow
    lda LX
    sta W_POSM0             ; 2-px link: x-1, +1 for RESM0
    ; clear the table
    lda #0
.k  SET 0
    REPEAT CHH
    sta CHAINW+.k
.k  SET .k+1
    REPEND
    lda #2
    sta CHAINW+CHH
    ; walk the remaining links
    ldx #1
.walk
    cpx t9
    bcs .done
    stx t10
    jsr Reach
    bcc .skip
    ; spread the x move over the rows just below the current link
    ldy t11
    lda LY,y
    sec
    sbc LY
    clc
    adc #CHH
    tay                     ; table index of the current link's row
    lda t2
    sta t1                  ; move still needed (signed)
.mv lda t1
    beq .link
    dey
    lda t1
    bmi .ng
    cmp #9
    bcc .mm
    lda #8
    bne .mm
.ng cmp #$F9
    bcs .mm
    lda #$F9
.mm sta t2                  ; this row's move m (-7..8)
    clc
    adc #7
    tax
    lda HmTab,x
    sta CHAINW,y
    lda t1
    sec
    sbc t2
    sta t1
    jmp .mv
.link
    ldx t10
    lda LY,x
    sec
    sbc LY
    clc
    adc #CHH
    tay
    lda CHAINR,y
    ora #2
    sta CHAINW,y
    stx t11
.skip
    ldx t10
    inx
    jmp .walk
.done
    rts
HmTab .byte $70,$60,$50,$40,$30,$20,$10,$00,$F0,$E0,$D0,$C0,$B0,$A0,$90,$80

; can link X be reached from the last drawn link t11? C set if so, t2 = x move
Reach
    ldy t11
    lda LY,y
    sec
    sbc LY,x
    beq .no
    sta t1                  ; rows between
    lda LX,x
    sec
    sbc LX,y
    sta t2                  ; move needed
    lda t1
    cmp #16
    bcs .yes
    asl
    asl
    asl
    sta t0                  ; 8 px per row to the right
    lda t2
    bmi .left
    cmp t0
    beq .yes
    bcc .yes
.no clc
    rts
.left
    lda t0
    sec
    sbc t1
    sta t0                  ; 7 px per row to the left
    lda #0
    sec
    sbc t2
    cmp t0
    beq .yes
    bcs .no
.yes sec
    rts

; ----------------------------------------------------------------- enemy sections
; draw as many enemies as fit (11 rows apart, top→bottom); the ones skipped get
; priority next frame (30 Hz flicker only when crowded)
ND = t9                     ; drawn count
DL = t3                     ; t3..t8 drawn list
BuildEnemies
    ; ORD holds every slot; one bubble pass per frame keeps it sorted top→bottom
    ; (enemies move slowly). Empty slots sort as row 0, i.e. last.
    ldx R_ORD
    lda R_ET,x
    beq .k0
    lda R_EY,x
.k0 sta t1                  ; key of the element at ORD[y]
    ldy #0
.bp ldx R_ORD+1,y
    lda R_ET,x
    beq .k1
    lda R_EY,x
.k1 cmp t1
    bcc .ns
    beq .ns
    ; ORD[y+1] is higher up: swap (the current key stays t1)
    lda R_ORD,y
    sta W_ORD+1,y
    txa
    sta W_ORD,y
    jmp .nx0
.ns sta t1
.nx0
    iny
    cpy #NENEMY-1
    bne .bp
    ; greedy schedule: an enemy fits if its row is 11+ below the last one drawn.
    ; Clashes alternate by frame parity (30 Hz flicker only when crowded).
    lda #0
    sta ND
    tay
.sc ldx R_ORD,y
    lda R_ET,x
    bne .live               ; empties are sorted last
    jmp .emit
.live
    sty t1
    ldy ND
    beq .take
    lda DL-1,y              ; last drawn
    tay
    lda R_EY,y
    sec
    sbc R_EY,x
    bcc .conf
    cmp #11
    bcc .conf
    lda ND
    cmp #6
    bcc .take
    bcs .nx
.conf
    lda frame
    lsr
    bcc .nx                 ; even frames keep the upper one
    ldy ND
    cpy #2
    bcc .swap
    lda DL-2,y
    tay
    lda R_EY,y
    sec
    sbc R_EY,x
    bcc .nx
    cmp #11
    bcc .nx
.swap
    ldy ND
    txa
    sta DL-1,y
    jmp .nx
.take
    ldy ND
    txa
    sta DL,y
    inc ND
.nx ldy t1
    iny
    cpy #NENEMY
    bne .sc
.emit
    lda ND
    bne .some
    lda #$FF
    sta eRow
    lda #0
    sta nextRep
    sta secList
    sta W_POSP1
    lda #>ENEMYGFX_PG
    sta eP+1
    lda #>ENEMYCOL_PG
    sta eC+1
    rts
.some
    lda #>ENEMYGFX_PG
    sta eP+1
    lda #>ENEMYCOL_PG
    sta eC+1
    ; first enemy: positioned in VBLANK
    ldx DL
    jsr ELo
    sta eP
    sta eC
    lda R_EY,x
    clc
    adc #3
    sta t0                  ; top
    lda #EH
    clc
    adc R_KFIRST
    sec
    sbc t0
    sta eRow
    lda R_EX,x
    sec
    sbc #4
    sta W_POSP1
    ; following sections: coarse, fine, eP lo, nextRep
    lda #0
    sta nextRep
    sta t10                 ; secList write index
    ldy #1                  ; k
.sec
    cpy ND
    bcs .end
    sty t1
    ldx DL,y
    lda R_EY,x
    clc
    adc #6                  ; R0 = top + 3: the previous section ends here
    ldy t10
    bne .pr
    sta nextRep
    beq .pr2
.pr sta secList-1,y
.pr2
    lda R_EX,x
    sec
    sbc #4
    tay
    lda REPCOARSE,y
    sta t0
    lda REPFINE,y
    ldy t10
    sta secList+1,y
    lda t0
    sta secList,y
    jsr ELo
    ldy t10
    sta secList+2,y
    lda #0
    sta secList+3,y
    tya
    clc
    adc #4
    sta t10
    ldy t1
    iny
    jmp .sec
.end
    ldy t10
    lda #0
    sta secList,y
    rts

; X = enemy → A = graphics pointer low byte for its current frame
ELo
    ldy R_ET,x
    lda R_EA,x
    cpy #T_BOOM
    bne .an
    lsr
    and #3
    jmp .ad
.an and FrBit-1,y
    beq .ad
    lda #1
.ad clc
    adc FrBase-1,y
    cpy #T_ARMOR
    bne .f
    tay
    lda R_ES,x
    and #2
    beq .nf
    ldy #F_ARMOR_F
.nf tya
.f  asl
    asl
    asl
    clc
    adc #EFRAME0+4
    sec
    sbc R_EY,x
    rts
FrBit   .byte 8,2,4,2,4,4,0,2
FrBase  .byte F_DRIFT_A,F_CHASE_A,F_SPLIT_A,F_BIT_A,F_ARMOR_A,F_SHOOT_A,F_BOOM_1,F_WARP_1

; ----------------------------------------------------------------- HUD text
BuildHud
    lda #>FONT
    sta t0+1
    sta t0+3
    sta t0+5
    sta t0+7
    sta t0+9
    sta t0+11
    ldx gstate
    lda HudKind,x
    beq .digits
    cmp #1
    bne .msg
    jmp .score
.msg
    ; message: kind 2 = READY (WAVE n), 3 = CLEAR, 4 = OVER
    cmp #2
    bne .m3
    ldy #MSG_WAVE*6
    jsr Msg
    ; wave number in the last two places
    lda wave
    clc
    adc #1
    ldx #0
.tn cmp #10
    bcc .on
    sbc #10
    inx
    jmp .tn
.on asl
    asl
    asl
    sta t0+10
    txa
    beq .z
    asl
    asl
    asl
    sta t0+8
.z  lda #$AE
    sta W_HUDCOL
    rts
.m3 cmp #3
    bne .m4
    ldy #MSG_CLEAR*6
    jsr Msg
    lda frame
    and #4
    beq .c1
    lda #$1E
    .byte $2C
.c1 lda #$CE
    sta W_HUDCOL
    rts
.m4 ldy #MSG_GAME*6
    lda gtimer
    and #$20
    beq .m5
    ldy #MSG_OVER*6
.m5 jsr Msg
    lda #$46
    sta W_HUDCOL
    rts
.digits
    ; title: high score, PRESS, FIRE, GAME n
    lda frame
    and #$C0
    beq .hs
    ldx #$0E
    stx W_HUDCOL
    cmp #$40
    bne .t2
    ldy #MSG_PRESS*6
    jmp Msg
.t2 cmp #$80
    bne .t3
    ldy #MSG_FIRE*6
    jmp Msg
.t3 ldy #MSG_GAME*6
    jsr Msg
    lda R_VAR
    clc
    adc #1
    asl
    asl
    asl
    sta t0+10
    lda #$1C
    sta W_HUDCOL
    rts
.hs lda R_HI
    sta tmpC
    lda R_HI+1
    sta tmpK
    lda R_HI+2
    sta saveS
    lda #$9C
    sta W_HUDCOL
    jmp .dg
.score
    lda score
    sta tmpC
    lda score+1
    sta tmpK
    lda score+2
    sta saveS
    lda #$1E
    sta W_HUDCOL
.dg ; six digits (arcade style, leading zeros shown)
    ldx #0
    ldy #0
.d  lda tmpC,y
    and #$F0
    lsr
    sta t0,x
    lda tmpC,y
    and #$0F
    asl
    asl
    asl
    sta t0+2,x
    inx
    inx
    inx
    inx
    iny
    cpy #3
    bne .d
    rts
; Y = message offset
Msg
    ldx #0
.l  lda MESSAGES,y
    asl
    asl
    asl
    sta t0,x
    iny
    inx
    inx
    cpx #12
    bne .l
    rts
HudKind .byte 0,1,1,3,4,2
