; music driver (bank 2) — called once per frame through the JMUSIC stub
Music2
    lda mode
    cmp #2
    bne .mu0
    lda tempo
    bne .mu0
    lda #0
    sta AUDV0
    sta AUDV1
    rts
.mu0
    ldx sfxReq
    beq .nreq
    dex
    lda SfxStart,x
    sta sfxI
    lda SfxLen,x
    sta sfxT
    lda #0
    sta sfxReq
.nreq
    lda newStep
    bne .step
    jmp .noStep
.step
    ; ---------- step events
    lda stepCnt
    and #15
    sta tmp                 ; step in bar
    ldx level
    lda DrumLo,x
    sta tmp+2
    lda DrumHi,x
    sta tmp+3
    ldy tmp
    lda (tmp+2),y
    sta tmp+1               ; drum bits
    lsr
    bcc .nokick
    ldx #SFX_KICK
    lda SfxStart,x
    sta drumI0
    lda SfxLen,x
    sta drumT0
.nokick
    lda tmp+1
    and #2
    beq .nosn
    ldx #SFX_SNARE
    bne .d1
.nosn
    lda tmp+1
    and #4
    beq .nod1
    lda level
    cmp #2
    bcs .nod1               ; the lead owns channel 1 from level 2
    ldx #SFX_HAT
.d1 lda SfxStart,x
    sta drumI1
    lda SfxLen,x
    sta drumT1
.nod1
    ; bass
    ldx level
    lda BassPatLo,x
    sta tmp+2
    lda BassPatHi,x
    sta tmp+3
    ldy tmp
    lda (tmp+2),y
    bmi .nobass
    sta tmp+1
    lda stepCnt
    lsr
    lsr
    lsr
    lsr
    and #7
    tax
    lda SongRoot,x
    clc
    adc tmp+1
    sta bassNote
    lda #9
    sta mVol0
.nobass
    ; lead (128-step melody)
    lda stepCnt
    and #$7F
    tay
    lda LeadSeq,y
    cmp #$FE
    beq .noStep
    bcc .ln
    lda #0
    sta mVol1
    beq .noStep
.ln sta leadNote
    lda #8
    sta mVol1
.noStep
    ; ---------- channel 0: kick or bass
    lda drumT0
    beq .bass
    dec drumT0
    ldx drumI0
    inc drumI0
    lda SfxC,x
    sta AUDC0
    lda SfxF,x
    sta AUDF0
    lda SfxV,x
    sta AUDV0
    jmp .ch1
.bass
    ldx bassNote
    lda BassC,x
    sta AUDC0
    lda BassF,x
    sta AUDF0
    lda mVol0
    sta AUDV0
    lda frame
    and #3
    bne .ch1
    lda mVol0
    cmp #4
    bcc .ch1
    dec mVol0
.ch1
    ; ---------- channel 1: effect, drum or lead
    lda sfxT
    beq .noSfx
    dec sfxT
    ldx sfxI
    inc sfxI
    bne .play1
.noSfx
    lda drumT1
    beq .lead
    dec drumT1
    ldx drumI1
    inc drumI1
.play1
    lda SfxC,x
    sta AUDC1
    lda SfxF,x
    sta AUDF1
    lda SfxV,x
    sta AUDV1
    rts
.lead
    lda level
    cmp #2
    bcc .mute
    ldx leadNote
    lda LeadC,x
    sta AUDC1
    lda LeadF,x
    sta AUDF1
    lda mVol1
    sta AUDV1
    lda frame
    and #7
    bne .l9
    lda mVol1
    cmp #3
    bcc .l9
    dec mVol1
.l9 rts
.mute
    lda #0
    sta AUDV1
    rts

