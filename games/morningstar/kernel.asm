; =============================================================================
;  kernel.asm — bank 1: frame loop, display kernels
; =============================================================================

R_INIT     = 0
R_VBLANK   = 1
R_OVERSCAN = 2

; ----------------------------------------------------------------- positioning
; A = x, X = object (0 P0, 1 P1, 2 M0, 3 M1, 4 BL). Uses one scanline.
PosObj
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
    ASSERT >.d == >(*-12), "PosObj loop crosses a page"

; ----------------------------------------------------------------- the play kernel
; Rows run from kFirst down to 0; each row is two scanlines (A, B).
;  line A: HMOVE (no motion), sprite graphics + colours, chain, bullet, ball motion prep
;  line B: HMOVE (ball/M0/P1 motion), ball shape + colour, background, preload next row
; Enemies are drawn by P1, re-used down the screen: each further enemy needs three
; "rep" rows above it in which P1 is moved (RESP1 at a timed cycle + HMP1).
PlayKernel
    sta WSYNC
    sta HMOVE
    tsx
    stx saveS
    ldx #secList-1
    txs
    ldy R_KFIRST
    lax (sP),y
    lda #EH-1
    dcp eRow
    bcc .o
    lda (eC),y
    sta tmpC
    lda (eP),y
    jmp .go
.o  lda bulCol
    sta tmpC
    lda #0
.go sta HMCLR

RowLoop
    sta WSYNC
; ---- line A
    sta HMOVE               ; 3
    sta GRP1                ; 6
    stx GRP0                ; 9
    lda tmpC                ; 12
    sta COLUP1              ; 15
    lda (sC),y              ; 20
    sta COLUP0              ; 23
    lda #CHH                ; 25
    dcp cRow                ; 30
    bcs .ch                 ; 32/33
    lda #0                  ; 34
    .byte $2C               ; 38
.ch lda (cP),y              ; 38
    sta HMM0                ; 41
    sta ENAM0               ; 44
    lda (bP),y              ; 49
    sta ENAM1               ; 52
    lda (oH),y              ; 57
    sta HMBL                ; 60
    lda (oP),y              ; 65
    sta WSYNC               ; 68 (+3 page crossings max)
; ---- line B
LineB
    sta HMOVE               ; 3
    sta ENABL               ; 6
    sta CTRLPF              ; 9
    lda (oC),y              ; 14
    sta COLUPF              ; 17
    lda (bgP),y             ; 22
    sta COLUBK              ; 25
    dey                     ; 27
    lax (sP),y              ; 32
    lda #EH-1               ; 34
    dcp eRow                ; 39
    bcc .out                ; 41
    lda (eC),y              ; 46
    sta tmpC                ; 49
    lda (eP),y              ; 54
    sta HMCLR               ; 57
    cpy nextRep             ; 60
    bne RowLoop             ; 63
    jmp Rep
.out
    lda bulCol              ; 45
    sta tmpC                ; 48
    lda #0                  ; 50
    sta HMCLR               ; 53
    cpy nextRep             ; 56
    bne RowLoop             ; 59
; ---- rep row R0, line A  (y = R0, X = ship gfx, GRP1 already 0)
Rep
    sta WSYNC
    sta HMOVE               ; 3
    stx GRP0                ; 6
    lda (sC),y              ; 11
    sta COLUP0              ; 14
    lda (bP),y              ; 19
    sta ENAM1               ; 22
    lda #CHH                ; 24
    dcp cRow                ; 29
    bcs .ch2                ; 31/32
    lda #0                  ; 33
    .byte $2C               ; 37
.ch2 lda (cP),y             ; 37
    sta HMM0                ; 40
    sta ENAM0               ; 43
    lda (oH),y              ; 48
    sta HMBL                ; 51
    pla                     ; 55  coarse: 0 = end of kernel
    tax                     ; 57
    bne .cont               ; 60
    jmp KDone
.cont
    bmi .late               ; 62
    lda (oP),y              ; 66
    sta WSYNC               ; 69
; ---- R0 line B, early RESP1 (cycle 11+5n)
    sta HMOVE               ; 3
    sta ENABL               ; 6
    sta CTRLPF              ; 9
.d1 dex
    bne .d1
    ASSERT >.d1 == >*, "rep delay loop crosses a page"
    sta RESP1
    dey
    lax (sP),y
    sta HMCLR
    jmp R1A
.late
    lda (oP),y              ; 67
    sta WSYNC               ; 70
; ---- R0 line B, late RESP1 (cycle 32+5m)
    sta HMOVE               ; 3
    sta ENABL               ; 6
    sta CTRLPF              ; 9
    dey                     ; 11
    lda (sP),y              ; 16
    sta tmpK                ; 19
    SLEEP 8                 ; 27
    sta HMCLR               ; 30
.d2 dex
    bmi .d2
    ASSERT >.d2 == >*, "rep delay loop crosses a page"
    sta RESP1
; ---- R1 line A (late copy: ship gfx in tmpK)
    sta WSYNC
    sta HMOVE               ; 3
    lda tmpK                ; 6
    sta GRP0                ; 9
    lda (sC),y              ; 14
    sta COLUP0              ; 17
    lda (bP),y              ; 22
    sta ENAM1               ; 25
    lda #CHH                ; 27
    dcp cRow                ; 32
    bcs .ch3                ; 34/35
    lda #0                  ; 36
    .byte $2C               ; 40
.ch3 lda (cP),y             ; 40
    sta HMM0                ; 43
    sta ENAM0               ; 46
    pla                     ; 50 fine
    sta HMP1                ; 53
    lda (oH),y              ; 58
    sta HMBL                ; 61
    lda (oP),y              ; 66
    jmp R1B                 ; 69
; ---- R1 line A (early copy: ship gfx in X)
R1A
    sta WSYNC
    sta HMOVE               ; 3
    stx GRP0                ; 6
    lda (sC),y              ; 11
    sta COLUP0              ; 14
    lda (bP),y              ; 19
    sta ENAM1               ; 22
    lda #CHH                ; 24
    dcp cRow                ; 29
    bcs .ch4                ; 31/32
    lda #0                  ; 33
    .byte $2C               ; 37
.ch4 lda (cP),y             ; 37
    sta HMM0                ; 40
    sta ENAM0               ; 43
    pla                     ; 47 fine
    sta HMP1                ; 50
    lda (oH),y              ; 55
    sta HMBL                ; 58
    lda (oP),y              ; 63
; ---- R1 line B: new enemy pointers
R1B
    sta WSYNC
    sta HMOVE               ; 3
    sta ENABL               ; 6
    sta CTRLPF              ; 9
    lda (oC),y              ; 14
    sta COLUPF              ; 17
    lda (bgP),y             ; 22
    sta COLUBK              ; 25
    dey                     ; 27
    lax (sP),y              ; 32
    sta HMCLR               ; 35
    pla                     ; 39 eP lo
    sta eP                  ; 42
    sta eC                  ; 45
    pla                     ; 49 nextRep
    sta nextRep             ; 52
    lda #EH                 ; 54
    sta eRow                ; 57
    lda bulCol              ; 60
    sta tmpC                ; 63
    lda #0                  ; 65
    jmp RowLoop             ; 68

KDone
    ldx saveS
    txs
    sta WSYNC
    sta HMOVE
    lda #0
    sta GRP0
    sta GRP1
    sta ENABL
    sta ENAM0
    sta ENAM1
    sta COLUBK
    sta CTRLPF
    sta HMCLR
    rts

Reset3
    CLEAN_START
    ldx #R_INIT
    jsr Call0
MainLoop
    VERTICAL_SYNC
    lda #VBLT
    sta TIM64T
    ldx #0
    jsr Call1
    jsr PosVblank
.wv lda TIMINT
    bpl .wv
    sta WSYNC
    lda #0
    sta VBLANK
    lda gstate
    bne .game
    jsr DrawTitle
    jmp .over
.game
    jsr DrawGame
.over
    lda #2
    sta VBLANK
    lda #OVST
    sta TIM64T
    ldx #R_OVERSCAN
    jsr Call0
.wo lda TIMINT
    bpl .wo
    jmp MainLoop

HUDX = 63
VBLT = 55
OVST = 57

PosVblank
    lda R_POSM0
    ldx #2
    jsr PosObj
    lda R_POSM1
    ldx #3
    jsr PosObj
    lda R_POSBL
    ldx #4
    jsr PosObj
    lda R_POSP0
    ldx #0
    jsr PosObj
    lda R_POSP1
    ldx #1
    jsr PosObj
    sta WSYNC
    sta HMOVE
    lda #$10                ; 2-pixel missiles, single players
    sta NUSIZ0
    sta NUSIZ1
    lda #0
    sta VDELP0
    sta VDELP1
    sta GRP0
    sta GRP1
    rts

; ----------------------------------------------------------------- 48-pixel text
; t0..t0+11 = six glyph pointers. 14 scanlines (7 rows x 2). Enters mid-line.
Draw48
    ldy #6
    sty tmpC
.row
    sta WSYNC
    lda (t0),y
    sta GRP0
    lda (t0+2),y
    sta GRP1
    lda (t0+4),y
    sta GRP0
    lda (t0+10),y
    sta tmpK
    lax (t0+8),y
    lda (t0+6),y
    ldy tmpK
    sta GRP1
    stx GRP0
    sty GRP1
    sta GRP0
    ldy tmpC
    sta WSYNC
    lda (t0),y
    sta GRP0
    lda (t0+2),y
    sta GRP1
    lda (t0+4),y
    sta GRP0
    lda (t0+10),y
    sta tmpK
    lax (t0+8),y
    lda (t0+6),y
    ldy tmpK
    sta GRP1
    stx GRP0
    sty GRP1
    sta GRP0
    dec tmpC
    ldy tmpC
    bpl .row
    rts

; ----------------------------------------------------------------- 48-pixel line at the bottom
; ends the current line, positions P0/P1 for the text (constant x, so constant
; timing), draws the six glyphs in t0..t11. 18 lines.
BottomText
    sta WSYNC
    lda #0
    sta COLUBK
    lda #HUDX
    ldx #0
    jsr PosObj
    lda #HUDX+8
    ldx #1
    jsr PosObj
    sta WSYNC
    sta HMOVE
    lda #3
    sta NUSIZ0
    sta NUSIZ1
    lda #1
    sta VDELP0
    sta VDELP1
    lda R_HUDCOL
    sta COLUP0
    sta COLUP1
    jsr Draw48
    sta WSYNC
    lda #0
    sta GRP0
    sta GRP1
    sta GRP0
    sta VDELP0
    sta VDELP1
    rts

; ----------------------------------------------------------------- game frame
DrawGame
    ldx shakeK
    inx
.sk sta WSYNC
    dex
    bne .sk
    jsr PlayKernel          ; 1 setup line + 164
    lda #2
    sec
    sbc shakeK
    tax
    beq .ns2
.sk2 sta WSYNC
    dex
    bne .sk2
.ns2
    jsr BottomText
    jmp BottomHud

; ----------------------------------------------------------------- title frame
DrawTitle
    sta WSYNC
    sta WSYNC
    lda #0
    sta CTRLPF
    ldy #LOGOLINES-1
.ll sta WSYNC
    ldx LOGOROW,y           ; 7
    lda LOGOCOL,y
    sta COLUPF              ; 14
    lda LOGO0,x
    sta PF0                 ; 21
    lda LOGO1,x
    sta PF1                 ; 28
    lda LOGO2,x
    sta PF2                 ; 35
    lda LOGO3,x
    sta PF0                 ; 42
    lda LOGO4,x
    sta PF1                 ; 49
    lda LOGO5,x
    sta PF2                 ; 56
    dey
    bpl .ll
    sta WSYNC
    lda #0
    sta PF0
    sta PF1
    sta PF2
    ldx #TGAP
.g  sta WSYNC
    dex
    bne .g
    jsr PlayKernel
    jsr BottomText
    IF TBLANK
    ldx #TBLANK
.z  sta WSYNC
    dex
    bne .z
    ENDIF
    rts
TGAP = 6
TBLANK = 0

; ----------------------------------------------------------------- bottom HUD (6 lines)
; lives as blocks on the left, the multiplier as a meter on the right
BottomHud
    sta WSYNC
    lda #2
    sta CTRLPF
    lda #$1C
    sta COLUP0
    ldx mult
    lda MultCol,x
    ldy combo
    cpy #60
    bcs .mc
    lda frame
    and #8
    beq .mc2
    lda #$04
    bne .mc
.mc2 lda MultCol+1
.mc sta COLUP1
    lda MultPF,x
    sta tmpC
    ldx lives
    cpx #4
    bcc .l3
    ldx #3
.l3 lda LivesPF,x
    sta tmpK
    ldx #3
.l  sta WSYNC
    lda tmpK                ; 3
    sta PF1                 ; 6
    lda #0                  ; 8
    sta PF2                 ; 11
    sta PF0                 ; 14
    SLEEP 26                ; 40
    sta PF1                 ; 43 (A = 0): blank the right copy of the lives
    lda tmpC                ; 46
    SLEEP 6                 ; 52
    sta PF2                 ; 55
    dex
    bpl .l
    sta WSYNC
    lda #0
    sta PF1
    sta PF2
    sta CTRLPF
    rts
LivesPF  .byte $00,$C0,$D8,$DB
MultPF   .byte $00,$01,$03,$07,$0F,$1F,$3F,$7F,$FF
MultCol  .byte $08,$08,$0C,$1C,$1E,$2C,$3A,$46,$48

