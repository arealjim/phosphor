; macro.h — common 2600 macros (phosphor project)

; SLEEP n — burn exactly n cycles (n >= 2)
    MAC SLEEP
    IF {1} & 1
    nop $80          ; 3 cycles (illegal NOP zp)
    REPEAT ({1}-3)/2
    nop
    REPEND
    ELSE
    REPEAT {1}/2
    nop
    REPEND
    ENDIF
    ENDM

; VERTICAL_SYNC — 3 lines of VSYNC
    MAC VERTICAL_SYNC
    lda #2
    sta WSYNC
    sta VSYNC
    sta WSYNC
    sta WSYNC
    lda #0
    sta WSYNC
    sta VSYNC
    ENDM

; CLEAN_START — clear RAM and TIA, set stack
    MAC CLEAN_START
    sei
    cld
    ldx #0
    txa
    tay
.cs{uid}
    dex
    txs
    pha
    bne .cs{uid}
    ENDM
