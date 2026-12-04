; =============================================================================
;  sound.asm — two-voice music driver + sound effects (bank 0)
;  Channel 0: bass voice (mult/extra-life ticks override it briefly)
;  Channel 1: lead voice in the title and jingles; in play it carries the
;             sound effects, and the orb's whoosh when nothing else plays.
; =============================================================================
TEMPO = 7
BASSV = 9
LEADV = 9

; musMode: 0 off, 1 title, 2 game loop, 3 start jingle, 4 wave clear, 5 game over
MusicStart1
    sta musMode
    tax
    lda SongLlo1,x
    sta musL
    lda SongLhi1,x
    sta musL+1
    lda SongBlo1,x
    sta musB
    lda SongBhi1,x
    sta musB+1
    lda #1
    sta musLt
    sta musBt
    sta musClk
    lda #0
    sta musLv
    sta musBv
    rts
SongLlo1 .byte 0,<MUS_TITLE_L,0,<MUS_START_L,<MUS_CLEAR_L,<MUS_OVER_L
SongLhi1 .byte 0,>MUS_TITLE_L,0,>MUS_START_L,>MUS_CLEAR_L,>MUS_OVER_L
SongBlo1 .byte 0,<MUS_TITLE_B,<MUS_GAME,<MUS_START_B,<MUS_CLEAR_B,<MUS_OVER_B
SongBhi1 .byte 0,>MUS_TITLE_B,>MUS_GAME,>MUS_START_B,>MUS_CLEAR_B,>MUS_OVER_B
NextMode1 .byte 0,1,2,2,0,0          ; what follows when the bass stream ends


; ---- per-frame entry from bank 3 (VBLANK)
Dispatch1                   ; X = 0: VBLANK work, X = 1: end-of-overscan work
    jsr Sound
    jsr BuildFrame
    jsr BuildEnemies
    jsr BuildHud            ; last: the HUD pointers live in the shared temps
    jmp Return3

Sound
    jsr MusicTick
    ; ---- channel 0
    lda sfx0P
    beq .bass
    dec sfx0P
    lda #12
    sta AUDC0
    lda sfx0P+1
    sec
    sbc sfx0P
    sta AUDF0
    lda sfx0P
    asl
    sta AUDV0
    jmp .ch1
.bass
    lda bassC
    sta AUDC0
    lda bassF
    sta AUDF0
    lda musBv
    sta AUDV0
.ch1
    ; ---- channel 1: effects > lead > whoosh
    lda sfxId
    beq .nosfx
    ldy #0
    lda (sfxP),y
    bne .play
    sta sfxId
    jmp .nosfx
.play
    sta AUDC1               ; low nibble = waveform
    lsr
    lsr
    lsr
    lsr
    sta AUDV1
    iny
    lda (sfxP),y
    sta AUDF1
    lda sfxP
    clc
    adc #2
    sta sfxP
    bcc .r
    inc sfxP+1
.r  rts
.nosfx
    lda musL+1
    beq .whoosh
    lda leadC
    sta AUDC1
    lda leadF
    sta AUDF1
    lda musLv
    sta AUDV1
    rts
.whoosh
    ldx gstate
    lda WhooshOK,x
    beq .quiet
    lda orbSpd
    cmp #22
    bcc .quiet
    lsr
    lsr
    lsr
    lsr                     ; 1..15
    sta t0
    lda #22
    sec
    sbc t0
    bcc .f1
    cmp #2
    bcs .f2
.f1 lda #2
.f2 sta AUDF1
    lda #8
    sta AUDC1
    lda orbSpd
    sec
    sbc #14
    lsr
    lsr
    lsr
    lsr
    cmp #6
    bcc .v
    lda #6
.v  sta AUDV1
    rts
.quiet
    lda #0
    sta AUDV1
    rts
WhooshOK .byte 0,1,0,1,0,1
MusicTick
    lda musMode
    bne .on
    sta musBv
    sta musLv
    rts
.on dec musClk
    bne .env
    lda #TEMPO
    sta musClk
    dec musBt
    bne .nb
    jsr NextBass
    lda musMode             ; (a jingle may have ended)
    beq .r
.nb lda musL+1
    beq .env
    dec musLt
    bne .env
    jsr NextLead
.env
    ; envelopes: bass decays every 2nd frame to 5, lead every 4th to 5
    lda frame
    and #1
    bne .e2
    lda musBv
    cmp #6
    bcc .e2
    dec musBv
.e2 lda frame
    and #3
    bne .r
    lda musLv
    cmp #6
    bcc .r
    dec musLv
.r  rts

NextBass
    ldy #0
    lda (musB),y
    cmp #$FF
    bne .n
    ; stream end: loop or move on
    ldx musMode
    lda NextMode1,x
    cmp musMode
    beq .loop
    jsr MusicStart1
    lda musMode
    bne NextBass
    rts
.loop
    lda SongBlo1,x
    sta musB
    lda SongBhi1,x
    sta musB+1
    jmp NextBass
.n  inc musB
    bne .i
    inc musB+1
.i  pha
    lsr
    lsr
    lsr
    lsr
    lsr
    tax
    lda DURTAB,x
    sta musBt
    pla
    and #31
    tax
    beq .rest
    lda BASSC,x
    sta bassC
    lda BASSF,x
    sta bassF
    lda #BASSV
    sta musBv
    rts
.rest
    lda #0
    sta musBv
    rts

NextLead
    ldy #0
    lda (musL),y
    cmp #$FF
    bne .n
    ldx musMode
    lda SongLlo1,x
    sta musL
    lda SongLhi1,x
    sta musL+1
    lda (musL),y
.n  inc musL
    bne .i
    inc musL+1
.i  pha
    lsr
    lsr
    lsr
    lsr
    lsr
    tax
    lda DURTAB,x
    sta musLt
    pla
    and #31
    tax
    beq .rest
    lda LEADC,x
    sta leadC
    lda LEADF,x
    sta leadF
    lda #LEADV
    sta musLv
    rts
.rest
    lda #0
    sta musLv
    rts
