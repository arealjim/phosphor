    processor 6502
    include "../include/vcs.h"
    include "../include/macro.h"

    seg.u vars
    org $80
frame   ds 1
xpos    ds 1

    seg code
    org $F000
Reset
    CLEAN_START
    lda #20
    sta xpos
Main
    VERTICAL_SYNC
    lda #43
    sta TIM64T
    inc frame
    ; joystick
    lda SWCHA
    bmi .noR
    inc xpos
.noR
    asl
    bmi .noL
    dec xpos
.noL
    ; position P0
    lda xpos
    ldx #0
    jsr PosObj
    sta WSYNC
    sta HMOVE
    lda #$1e
    sta COLUP0
    lda #4
    sta AUDC0
    lda frame
    lsr
    lsr
    and #$1f
    sta AUDF0
    lda #6
    sta AUDV0
.wv lda INTIM
    bne .wv
    sta WSYNC
    sta VBLANK
    ; 192 lines: palette bars (hue per 12 lines, luma across?) using COLUBK per line
    ldy #0
.kern
    sta WSYNC
    tya
    sta COLUBK
    cpy #100
    bcc .nop0
    cpy #108
    bcs .nop0
    lda #%01111110
    sta GRP0
    jmp .k2
.nop0
    lda #0
    sta GRP0
.k2
    iny
    cpy #192
    bne .kern
    lda #2
    sta WSYNC
    sta VBLANK
    ldx #30
.ov sta WSYNC
    dex
    bne .ov
    jmp Main

; A = x position, X = object index
PosObj
    sta WSYNC
    sec
.div sbc #15
    bcs .div
    eor #7
    asl
    asl
    asl
    asl
    sta HMP0,x
    sta RESP0,x
    rts

    org $FFFC
    .word Reset
    .word Reset
