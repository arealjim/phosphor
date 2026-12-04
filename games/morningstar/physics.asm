; =============================================================================
;  physics.asm — bank 2: ship + orb physics (8.8 fixed point)
;  Entered from bank 0 through the stub at $FFC0 (bank 0) → $FFC3 (here).
; =============================================================================
Phys2
    lda gstate
    cmp #ST_DYING
    beq .o
    cmp #ST_OVER
    beq .o
    jsr ShipPhysics
.o  lda #0
    sta t11                 ; wall-hit flag for bank 0
    jmp OrbPhysics

; ----------------------------------------------------------------- ship physics
ACC    = 22
ShipPhysics
    lda t11                 ; joystick bits (SWCHA format)
    sta t10
    ldx #ACC
    lda INPT4
    bmi .nf
    lda gstate
    beq .nf                 ; (title demo never brakes)
    ldx #ACC/2
.nf stx t9
    lda t10
    bmi .nr
    lda shipVXL
    clc
    adc t9
    sta shipVXL
    bcc .nr
    inc shipVX
.nr lda t10
    and #$40
    bne .nl
    lda shipVXL
    sec
    sbc t9
    sta shipVXL
    bcs .nl
    dec shipVX
.nl lda t10
    and #$10
    bne .nu
    lda shipVYL
    clc
    adc t9
    sta shipVYL
    bcc .nu
    inc shipVY
.nu lda t10
    and #$20
    bne .nd
    lda shipVYL
    sec
    sbc t9
    sta shipVYL
    bcs .nd
    dec shipVY
.nd
    ; friction: v -= v/16 on odd frames, every frame while braking
    lda INPT4
    bmi .nbr
    lda gstate
    bne .fr
.nbr lda frame
    lsr
    bcc .nb
.fr ldx #shipVX
    jsr Friction
    ldx #shipVY
    jsr Friction
.nb
    ; integrate
    lda shipXL
    clc
    adc shipVXL
    sta shipXL
    lda shipX
    adc shipVX
    sta shipX
    lda shipYL
    clc
    adc shipVYL
    sta shipYL
    lda shipY
    adc shipVY
    sta shipY
    ; clamp
    lda shipX
    cmp #9
    bcs .x1
    lda #9
    sta shipX
    lda #0
    sta shipVX
    sta shipVXL
.x1 cmp #151
    bcc .x2
    lda #150
    sta shipX
    lda #0
    sta shipVX
    sta shipVXL
.x2 lda shipY
    cmp #5
    bcs .y1
    lda #5
    sta shipY
    lda #0
    sta shipVY
    sta shipVYL
.y1 lda R_KFIRST
    sec
    sbc #4
    cmp shipY
    bcs .y2
    sta shipY
    lda #0
    sta shipVY
    sta shipVYL
.y2 rts

; X = zp address of a velocity hi byte (lo follows). v -= v >> 4  (|v| < 8 px)
Friction
    lda 1,x
    lsr
    lsr
    lsr
    lsr
    sta t6
    lda 0,x
    asl
    asl
    asl
    asl
    ora t6
    sta t6
    lda 0,x
    and #$80
    beq .p
    lda #$FF
.p  sta t7
    lda 1,x
    sec
    sbc t6
    sta 1,x
    lda 0,x
    sbc t7
    sta 0,x
    rts

; ----------------------------------------------------------------- orb physics
OrbPhysics
    ; chain length: fire held → tighten (fast), released → let out (slower)
    lda gstate
    beq .lt
    ldx #LONG
    lda INPT4
    bmi .l1
    ldx #SHORT
.l1 stx t0
    lda chainL
    cmp t0
    beq .l3
    bcc .l2
    sec
    sbc #2                  ; tighten 2 px/frame
    cmp t0
    bcs .l4
    lda t0
    jmp .l4
.l2 adc #1
.l4 sta chainL
.l3
.lt
    ; dying / game over: the chain is broken, the orb flies free
    lda gstate
    cmp #ST_DYING
    beq .fr
    cmp #ST_OVER
    bne .spr
.fr jmp .free
.spr
    ; ---- spring: d = orb - ship
    lda orbX
    sec
    sbc shipX
    sta t0                  ; dx
    bpl .ax
    eor #$FF
    clc
    adc #1
.ax sta t2                  ; |dx|
    lda orbY
    sec
    sbc shipY
    sta t1                  ; dy
    bpl .ay
    eor #$FF
    clc
    adc #1
.ay sta t3                  ; |dy|
    ; len ≈ max + 3/8 min
    lda t2
    cmp t3
    bcs .mx
    lda t3
    ldx t2
    jmp .mm
.mx ldx t3
.mm sta t4                  ; max
    stx t5                  ; min
    txa
    lsr
    lsr
    sta t6
    lsr
    clc
    adc t6                  ; min/4 + min/8
    clc
    adc t4
    bcc .lc
    lda #127
.lc cmp #127
    bcc .lc2
    lda #127
.lc2 sta t4                 ; len
    sec
    sbc chainL
    bcc .sl
    bne .str
.sl jmp .slack
.str
    ; g = stretch*256/len
    sta t6                  ; stretch (remainder)
    lda #0
    sta t7                  ; quotient
    ldx #8
    lda t6
.dv asl
    cmp t4
    bcc .dz
    sbc t4
.dz rol t7
    dex
    bne .dv
    ; force x = |dx| * g / 8   (8.8)
    lda t2
    ldx t7
    jsr Mul8                ; t9:t8 = |dx|*g/8
    lda t0
    jsr ApplyX
    lda t3
    ldx t7
    jsr Mul8
    lda t1
    jsr ApplyY
.slack
.free
    ; damping: v -= v/16 every 4th frame
    lda frame
    and #3
    bne .nd
    ldx #orbVX
    jsr Friction
    ldx #orbVY
    jsr Friction
.nd
    ; speed cap ±6 px/frame
    ldx #orbVX
    jsr Cap
    ldx #orbVY
    jsr Cap
    ; integrate
    lda orbXL
    clc
    adc orbVXL
    sta orbXL
    lda orbX
    adc orbVX
    sta orbX
    lda orbYL
    clc
    adc orbVYL
    sta orbYL
    lda orbY
    adc orbVY
    sta orbY
    ; walls: bounce with loss
    lda orbX
    cmp #5
    bcs .w1
    lda #5
    sta orbX
    jmp .wx
.w1 cmp #155
    bcc .w2
    lda #154
    sta orbX
.wx ldx #orbVX
    jsr Bounce
.w2 lda orbY
    cmp #4
    bcs .w3
    lda #4
    sta orbY
    jmp .wy
.w3 lda R_KFIRST
    sec
    sbc #3
    cmp orbY
    bcs .w4
    sta orbY
.wy ldx #orbVY
    jsr Bounce
.w4
    ; keep the chain within the kernel's 31-row window
    lda orbY
    sec
    sbc shipY
    bpl .p
    eor #$FF
    clc
    adc #1
.p  cmp #29
    bcc .sp
    ; pull the orb back toward the ship vertically
    lda orbY
    cmp shipY
    bcc .below
    lda shipY
    clc
    adc #28
    sta orbY
    jmp .vy0
.below
    lda shipY
    sec
    sbc #28
    sta orbY
.vy0 lda #0
    sta orbVY
    sta orbVYL
.sp
    ; speed estimate: max + min/2, in 1/16 px per frame
    ldx #orbVX
    jsr Speed16
    sta t0
    ldx #orbVY
    jsr Speed16
    cmp t0
    bcs .s1
    ldx t0
    sta t0
    txa
.s1 lsr t0                  ; A = max, t0 = min
    clc
    adc t0
    bcc .s2
    lda #255
.s2 sta orbSpd
    ; spin accumulator for the spiked frame
    lsr
    clc
    adc R_SPIN
    sta W_SPIN
    lda R_BUMP
    beq .b
    sec
    sbc #1
    sta W_BUMP
.b  rts

; A = signed dx; force (t8:A = lo:hi... see Shr3) in t9:t8 → applied toward the ship
ApplyX
    bmi .neg
    ; orb is right of the ship: orb.vx -= F, ship.vx += F/4
    lda orbVXL
    sec
    sbc t8
    sta orbVXL
    lda orbVX
    sbc t9
    sta orbVX
    jsr Quarter
    lda shipVXL
    clc
    adc t8
    sta shipVXL
    lda shipVX
    adc t9
    sta shipVX
    rts
.neg
    lda orbVXL
    clc
    adc t8
    sta orbVXL
    lda orbVX
    adc t9
    sta orbVX
    jsr Quarter
    lda shipVXL
    sec
    sbc t8
    sta shipVXL
    lda shipVX
    sbc t9
    sta shipVX
    rts
ApplyY
    bmi .neg
    lda orbVYL
    sec
    sbc t8
    sta orbVYL
    lda orbVY
    sbc t9
    sta orbVY
    jsr Quarter
    lda shipVYL
    clc
    adc t8
    sta shipVYL
    lda shipVY
    adc t9
    sta shipVY
    rts
.neg
    lda orbVYL
    clc
    adc t8
    sta orbVYL
    lda orbVY
    adc t9
    sta orbVY
    jsr Quarter
    lda shipVYL
    sec
    sbc t8
    sta shipVYL
    lda shipVY
    sbc t9
    sta shipVY
    rts
; t9:t8 >>= 2 (unsigned)
Quarter
    lsr t9
    ror t8
    lsr t9
    ror t8
    rts

; A * X (unsigned, A < 128) → t9:t8 (hi:lo), quarter-square tables
Mul8
    sta t8
    stx t9
    txa
    clc
    adc t8                  ; a+b
    tay
    bcs .hi
    lda SQLO,y
    sta t6
    lda SQHI,y
    sta t7
    jmp .sub
.hi lda SQLO+256,y
    sta t6
    lda SQHI+256,y
    sta t7
.sub
    lda t9
    sec
    sbc t8
    bcs .p
    eor #$FF
    adc #1
.p  tay                     ; |b-a|
    lda t6
    sec
    sbc SQLO,y
    sta t8
    lda t7
    sbc SQHI,y
    sta t9
    rts
; t9:t8 >>= 3
Shr3
    lsr t9
    ror t8
    lsr t9
    ror t8
    lsr t9
    ror t8
    rts

; X = velocity hi address: v -= v/64  (|v| < 64 px)
Damp
    lda 1,x
    sta t6
    lda 0,x
    asl t6
    rol
    asl t6
    rol
    sta t6
    lda 0,x
    and #$80
    beq .p
    lda #$FF
.p  sta t7
    lda 1,x
    sec
    sbc t6
    sta 1,x
    lda 0,x
    sbc t7
    sta 0,x
    rts
; X = velocity hi: clamp to ±6
Cap
    lda 0,x
    bmi .n
    cmp #6
    bcc .r
    lda #6
    sta 0,x
    lda #0
    sta 1,x
.r  rts
.n  cmp #$FA
    bcs .r
    lda #$FA
    sta 0,x
    lda #0
    sta 1,x
    rts
; X = velocity hi: v = -v * 3/4, plus a wall clank if fast
Bounce
    lda 1,x
    eor #$FF
    clc
    adc #1
    sta 1,x
    lda 0,x
    eor #$FF
    adc #0
    sta 0,x
    ; *3/4: v - v/4
    sta t7
    lda 1,x
    sta t6
    lda t7
    cmp #$80
    ror t7
    ror t6
    lda t7
    cmp #$80
    ror t7
    ror t6
    lda 1,x
    sec
    sbc t6
    sta 1,x
    lda 0,x
    sbc t7
    sta 0,x
    lda orbSpd
    cmp #24
    bcc .q
    lda #1
    sta t11
.q  rts
; X = velocity hi → A ≈ |v| in 1/16 px (|v| < 8 px, ones' complement for negatives)
Speed16
    lda 1,x
    lsr
    lsr
    lsr
    lsr
    sta t6
    lda 0,x
    asl
    asl
    asl
    asl
    ora t6
    ldy 0,x
    bpl .p
    eor #$FF
.p  rts


    include "gen_sq.inc"
