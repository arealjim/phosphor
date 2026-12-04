HFLo
    .byte <HG_down0,<HG_down1,<HG_up0,<HG_up1,<HG_side0,<HG_side1,<HG_atkside,<HG_atkup,<HG_atkdown
HFHi
    .byte >HG_down0,>HG_down1,>HG_up0,>HG_up1,>HG_side0,>HG_side1,>HG_atkside,>HG_atkup,>HG_atkdown
HCLo
    .byte <HC_down0,<HC_down1,<HC_up0,<HC_up1,<HC_side0,<HC_side1,<HC_atkside,<HC_atkup,<HC_atkdown
HCHi
    .byte >HC_down0,>HC_down1,>HC_up0,>HC_up1,>HC_side0,>HC_side1,>HC_atkside,>HC_atkup,>HC_atkdown
HFH
    .byte $08,$08,$08,$08,$08,$08,$08,$0c,$0c
HFOff
    .byte $00,$00,$00,$00,$00,$00,$00,$fc,$00
OFLo
    .byte <OG_poof0,<OG_poof0,<OG_ash0,<OG_ash1,<OG_hnd0,<OG_hnd1,<OG_wsp0,<OG_wsp1,<OG_shd0,<OG_shd1,<OG_war0,<OG_war1,<OG_mot0,<OG_mot1,<OG_hol0,<OG_hol1,<OG_heart,<OG_heart,<OG_key,<OG_key,<OG_cont,<OG_cont,<OG_lamp,<OG_lamp,<OG_bcn0,<OG_bcn0,<OG_bcn1,<OG_bcn2,<OG_poof0,<OG_poof1
OFHi
    .byte >OG_poof0,>OG_poof0,>OG_ash0,>OG_ash1,>OG_hnd0,>OG_hnd1,>OG_wsp0,>OG_wsp1,>OG_shd0,>OG_shd1,>OG_war0,>OG_war1,>OG_mot0,>OG_mot1,>OG_hol0,>OG_hol1,>OG_heart,>OG_heart,>OG_key,>OG_key,>OG_cont,>OG_cont,>OG_lamp,>OG_lamp,>OG_bcn0,>OG_bcn0,>OG_bcn1,>OG_bcn2,>OG_poof0,>OG_poof1
OCLo
    .byte <OC_poof0,<OC_poof0,<OC_ash0,<OC_ash1,<OC_hnd0,<OC_hnd1,<OC_wsp0,<OC_wsp1,<OC_shd0,<OC_shd1,<OC_war0,<OC_war1,<OC_mot0,<OC_mot1,<OC_hol0,<OC_hol1,<OC_heart,<OC_heart,<OC_key,<OC_key,<OC_cont,<OC_cont,<OC_lamp,<OC_lamp,<OC_bcn0,<OC_bcn0,<OC_bcn1,<OC_bcn2,<OC_poof0,<OC_poof1
OCHi
    .byte >OC_poof0,>OC_poof0,>OC_ash0,>OC_ash1,>OC_hnd0,>OC_hnd1,>OC_wsp0,>OC_wsp1,>OC_shd0,>OC_shd1,>OC_war0,>OC_war1,>OC_mot0,>OC_mot1,>OC_hol0,>OC_hol1,>OC_heart,>OC_heart,>OC_key,>OC_key,>OC_cont,>OC_cont,>OC_lamp,>OC_lamp,>OC_bcn0,>OC_bcn0,>OC_bcn1,>OC_bcn2,>OC_poof0,>OC_poof1
OFH
    .byte $06,$06,$07,$07,$06,$06,$08,$08,$08,$08,$10,$10,$0e,$0e,$10,$10
    .byte $06,$06,$07,$07,$07,$07,$08,$08,$0a,$0a,$0a,$0a,$06,$06
ONus
    .byte $00,$00,$00,$00,$00,$05,$05,$05,$00,$00,$00,$00,$00,$00,$00
GLo
GLO_blank = <GL_blank
GLO_hfull = <GL_hfull
GLO_hempty = <GL_hempty
GLO_key = <GL_key
GLO_lamp = <GL_lamp
GLO_bon = <GL_bon
GLO_boff = <GL_boff
GLO_d0 = <GL_d0
GLO_d1 = <GL_d1
GLO_d2 = <GL_d2
GLO_d3 = <GL_d3
GLO_d4 = <GL_d4
GLO_d5 = <GL_d5
GLO_d6 = <GL_d6
GLO_d7 = <GL_d7
GLO_d8 = <GL_d8
GLO_d9 = <GL_d9
GlyphLoTab
    .byte <GL_blank,<GL_hfull,<GL_hempty,<GL_key,<GL_lamp,<GL_bon,<GL_boff,<GL_d0,<GL_d1,<GL_d2,<GL_d3,<GL_d4,<GL_d5,<GL_d6,<GL_d7,<GL_d8,<GL_d9
GI_blank = 0
GI_hfull = 1
GI_hempty = 2
GI_key = 3
GI_lamp = 4
GI_bon = 5
GI_boff = 6
GI_d0 = 7
GI_d1 = 8
GI_d2 = 9
GI_d3 = 10
GI_d4 = 11
GI_d5 = 12
GI_d6 = 13
GI_d7 = 14
GI_d8 = 15
GI_d9 = 16
FallLo
    .byte <FC_lampD1,<FC_lampD2,<FC_ember,<FC_glow,<FC_glowE
FallHi
    .byte >FC_lampD1,>FC_lampD2,>FC_ember,>FC_glow,>FC_glowE
FALL_LAMPD1 = 0
FALL_LAMPD2 = 1
FALL_EMBER = 2
FALL_GLOW = 3
FALL_GLOWE = 4
BgLo
    .byte <BG_ow0,<BG_ow1,<BG_ow2,<BG_ow3,<BG_dlit
BgHi
    .byte >BG_ow0,>BG_ow1,>BG_ow2,>BG_ow3,>BG_dlit
