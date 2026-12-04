; =============================================================================
;  sndcmd.asm — sound commands used by the game logic (bank 0)
; =============================================================================
TEMPO0 = 7
; musMode: 0 off, 1 title, 2 game loop, 3 start jingle, 4 wave clear, 5 game over
MusicStart
    sta musMode
    tax
    lda SongLlo,x
    sta musL
    lda SongLhi,x
    sta musL+1
    lda SongBlo,x
    sta musB
    lda SongBhi,x
    sta musB+1
    lda #1
    sta musLt
    sta musBt
    sta musClk
    lda #0
    sta musLv
    sta musBv
    rts
SongLlo .byte 0,<MUS_TITLE_L,0,<MUS_START_L,<MUS_CLEAR_L,<MUS_OVER_L
SongLhi .byte 0,>MUS_TITLE_L,0,>MUS_START_L,>MUS_CLEAR_L,>MUS_OVER_L
SongBlo .byte 0,<MUS_TITLE_B,<MUS_GAME,<MUS_START_B,<MUS_CLEAR_B,<MUS_OVER_B
SongBhi .byte 0,>MUS_TITLE_B,>MUS_GAME,>MUS_START_B,>MUS_CLEAR_B,>MUS_OVER_B
NextMode .byte 0,1,2,2,0,0          ; what follows when the bass stream ends


; A = effect id. The death sound cannot be interrupted.
SfxPlay
    tay
    lda sfxId
    cmp #SFX_DEATH
    bne .ok
    cpy #SFX_DEATH
    bne .no
.ok sty sfxId
    lda SFXLO,y
    sta sfxP
    lda SFXHI,y
    sta sfxP+1
.no rts

; A = multiplier: short rising blip on channel 0
Tick0
    asl
    eor #$FF
    clc
    adc #24                 ; higher multiplier, higher pitch
    sta sfx0P+1
    lda #7
    sta sfx0P
    rts
