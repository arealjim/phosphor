; =============================================================================
;  MORNINGSTAR — an Atari 2600 arcade game for the Phosphor project
;  F8SC (8K + 128 bytes Superchip RAM).  Bank 1 = kernels + graphics,
;  bank 0 = game logic, physics, sound.  See README.md for the design notes.
; =============================================================================
    processor 6502
    include "../include/vcs.h"
    include "../include/macro.h"
    include "gen_consts.inc"

; ----------------------------------------------------------------- Superchip RAM
SCW     = $F000             ; write port
SCR     = $F080             ; read port
SC_CHAIN  = $00
SC_EX     = $20
SC_EY     = $27
SC_EXF    = $2E
SC_EYF    = $35
SC_EVX    = $3C
SC_EVY    = $43
SC_ET     = $4A
SC_ES     = $51
SC_EA     = $58
SC_HI     = $5F
SC_ORD    = $62
SC_BX     = $69
SC_BY     = $6A
SC_BXF    = $6B
SC_BYF    = $6C
SC_BVX    = $6D
SC_BVY    = $6E
SC_BON    = $6F
SC_SPL    = $70
SC_SPT    = $71
SC_WIX    = $72
SC_LVL    = $73
SC_VAR    = $74
SC_POSP0  = $75
SC_POSP1  = $76
SC_POSM0  = $77
SC_POSM1  = $78
SC_POSBL  = $79
SC_HUDCOL = $7A
SC_PREVSW = $7B
SC_SWEDGE = $7C
SC_KFIRST = $7D
SC_SPIN   = $7E
SC_BUMP   = $7F
W_CHAIN = SCW+SC_CHAIN
R_CHAIN = SCR+SC_CHAIN
W_EX = SCW+SC_EX
R_EX = SCR+SC_EX
W_EY = SCW+SC_EY
R_EY = SCR+SC_EY
W_EXF = SCW+SC_EXF
R_EXF = SCR+SC_EXF
W_EYF = SCW+SC_EYF
R_EYF = SCR+SC_EYF
W_EVX = SCW+SC_EVX
R_EVX = SCR+SC_EVX
W_EVY = SCW+SC_EVY
R_EVY = SCR+SC_EVY
W_ET = SCW+SC_ET
R_ET = SCR+SC_ET
W_ES = SCW+SC_ES
R_ES = SCR+SC_ES
W_EA = SCW+SC_EA
R_EA = SCR+SC_EA
W_HI = SCW+SC_HI
R_HI = SCR+SC_HI
W_ORD = SCW+SC_ORD
R_ORD = SCR+SC_ORD
W_BX = SCW+SC_BX
R_BX = SCR+SC_BX
W_BY = SCW+SC_BY
R_BY = SCR+SC_BY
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
W_POSP0 = SCW+SC_POSP0
R_POSP0 = SCR+SC_POSP0
W_POSP1 = SCW+SC_POSP1
R_POSP1 = SCR+SC_POSP1
W_POSM0 = SCW+SC_POSM0
R_POSM0 = SCR+SC_POSM0
W_POSM1 = SCW+SC_POSM1
R_POSM1 = SCR+SC_POSM1
W_POSBL = SCW+SC_POSBL
R_POSBL = SCR+SC_POSBL
W_HUDCOL = SCW+SC_HUDCOL
R_HUDCOL = SCR+SC_HUDCOL
W_PREVSW = SCW+SC_PREVSW
R_PREVSW = SCR+SC_PREVSW
W_SWEDGE = SCW+SC_SWEDGE
R_SWEDGE = SCR+SC_SWEDGE
W_KFIRST = SCW+SC_KFIRST
R_KFIRST = SCR+SC_KFIRST
W_SPIN = SCW+SC_SPIN
R_SPIN = SCR+SC_SPIN
W_BUMP = SCW+SC_BUMP
R_BUMP = SCR+SC_BUMP
CHAINW  = W_CHAIN
CHAINR  = R_CHAIN
NENEMY  = 7
CHH     = 31                ; chain window rows - 1

; ----------------------------------------------------------------- zero page RAM
    seg.u vars
    org $80
; kernel pointers / state (bank 1 kernel reads these)
sP      ds 2                ; ship graphics
sC      ds 2                ; ship colours (padded with the chain colour)
oP      ds 2                ; orb ENABL/CTRLPF
oH      ds 2                ; orb HMBL
oC      ds 2                ; orb colours
bP      ds 2                ; bullet (ENAM1)
cP      ds 2                ; chain table (in SC RAM)
eP      ds 2                ; current enemy graphics
eC      ds 2                ; current enemy colours
bgP     ds 2                ; background gradient
eRow    ds 1
cRow    ds 1
nextRep ds 1
tmpC    ds 1
tmpK    ds 1
saveS   ds 1                ; (tmpC,tmpK,saveS also hold the BCD digits while the HUD is built)
bulCol  ds 1
secList ds 21               ; 5 sections x (coarse, fine, eP lo, nextRep) + sentinel
shakeK  ds 1                ; 0..2 lines of vertical shake
t0      ds 12               ; HUD 48-pixel pointers / logic temps
; game state
frame   ds 1
gstate  ds 1
gtimer  ds 1
rnd     ds 1
shipX   ds 1
shipXL  ds 1
shipY   ds 1
shipYL  ds 1
shipVX  ds 1
shipVXL ds 1
shipVY  ds 1
shipVYL ds 1
orbX    ds 1
orbXL   ds 1
orbY    ds 1
orbYL   ds 1
orbVX   ds 1
orbVXL  ds 1
orbVY   ds 1
orbVYL  ds 1
chainL  ds 1
orbSpd  ds 1
score   ds 3
lives   ds 1
wave    ds 1
mult    ds 1
combo   ds 1
hitstop ds 1
flash   ds 1
shake   ds 1
invul   ds 1
; sound
musL    ds 2
musB    ds 2
musLt   ds 1
musBt   ds 1
musLv   ds 1
musBv   ds 1
musClk  ds 1
musMode ds 1
sfxP    ds 2
sfxId   ds 1
sfx0P   ds 2
skipMsk ds 1
bassC   ds 1
bassF   ds 1
leadC   ds 1
leadF   ds 1
ramEnd
t1 = t0+1
t2 = t0+2
t3 = t0+3
t4 = t0+4
t5 = t0+5
t6 = t0+6
t7 = t0+7
t8 = t0+8
t9 = t0+9
t10 = t0+10
t11 = t0+11
    ECHO "zero page used up to", ramEnd

;  F6SC bank map: 0 = game logic, 1 = sound + frame builder, 2 = spare,
;  3 = kernels + graphics (the start bank). Bank 3 calls into 0/1 through
;  stubs at fixed addresses; every bank returns through Return3 ($FFE6).
; =============================================================================
Return3 = $FFE6

    MAC BANKSTUBS           ; {1} = bank number
    org $1FC0 + {1}*$1000
    rorg $FFC0
    bit $1FF8               ; $FFC0: (bank 0) → bank 2
    IF {1} == 2
    jsr Phys2               ; $FFC3
    ELSE
    nop
    nop
    nop
    ENDIF
    bit $1FF6               ; $FFC6: (bank 2) → back to bank 0
    rts                     ; $FFC9: (bank 0) return to the caller
    org $1FD0 + {1}*$1000
    rorg $FFD0
    bit $1FF7               ; $FFD0: (bank 3) → bank 1
    IF {1} == 1
    jmp Dispatch1           ; $FFD3
    ELSE
    nop
    nop
    nop
    ENDIF
    org $1FE0 + {1}*$1000
    rorg $FFE0
    bit $1FF6               ; $FFE0: (bank 3) → bank 0
    IF {1} == 0
    jmp Dispatch0           ; $FFE3
    ELSE
    nop
    nop
    nop
    ENDIF
    bit $1FF9               ; $FFE6: back to bank 3
    rts                     ; $FFE9: (bank 3) return to the caller
    org $1FF0 + {1}*$1000
    rorg $FFF0
    bit $1FF9               ; reset: go to bank 3
    jmp Reset3
    org $1FFC + {1}*$1000
    rorg $FFFC
    .word $FFF0
    .word $FFF0
    ENDM

; =============================================================================
;  BANK 0 — game logic
; =============================================================================
    seg code
    org $1000
    rorg $F000
    ds 256, 0               ; Superchip RAM window (must be one repeated value)
    include "logic.asm"
    include "gen_bank0.inc"
Bank0End
    ECHO "bank 0 free:", $FFC0 - Bank0End
    BANKSTUBS 0

; =============================================================================
;  BANK 1 — sound + frame builder
; =============================================================================
    org $2000
    rorg $F000
    ds 256, 0
    include "sound.asm"
    include "builder.asm"
    include "gen_sound.inc"
Bank1End
    ECHO "bank 1 free:", $FFC0 - Bank1End
    BANKSTUBS 1

; =============================================================================
;  BANK 2 — physics
; =============================================================================
    org $3000
    rorg $F000
    ds 256, 0
    include "physics.asm"
Bank2End
    ECHO "bank 2 free:", $FFC0 - Bank2End
    BANKSTUBS 2

; =============================================================================
;  BANK 3 — kernels and graphics
; =============================================================================
    org $4000
    rorg $F000
    ds 256, 0
    include "kernel.asm"
    include "gen_bank1.inc"
Bank3End
    ECHO "bank 3 free:", $FFC0 - Bank3End
    BANKSTUBS 3
Call1 = $FFD0
Call0 = $FFE0
