"""Who dances. Adults only: every shape here is mixed from the 25-year-old targets."""


def macro(gender, race, muscle=0., thin=0., tall=0., ideal=0., cup=0., firm=0., soft=0.):
    """muscle 0..1 from average to maximum; thin 0..1 from average to lean; tall 0..1 from average to maximum."""
    m = {}
    for r, w in race.items():
        m[f'macrodetails/{r}-{gender}-young'] = w
    mus = {'averagemuscle': 1 - muscle, 'maxmuscle': muscle}
    wei = {'averageweight': 1 - thin, 'minweight': thin}
    for a, wa in mus.items():
        for b, wb in wei.items():
            w = wa * wb
            if not w:
                continue
            m[f'macrodetails/universal-{gender}-young-{a}-{b}'] = w
            if tall > 0:
                m[f'macrodetails/height/{gender}-young-{a}-{b}-maxheight'] = w * tall
            if ideal:
                m[f'macrodetails/proportions/{gender}-young-{a}-{b}-idealproportions'] = w * ideal
            if gender == 'female':
                if cup:
                    m[f"breast/female-young-{a}-{b}-{'maxcup' if cup > 0 else 'mincup'}-averagefirmness"] = w * abs(cup)
                if firm:
                    m[f'breast/female-young-{a}-{b}-averagecup-maxfirmness'] = w * firm
    return m


def both(name, w):
    return {name.replace('*', 'l'): w, name.replace('*', 'r'): w}


SMILE = {'expression/units/caucasian/mouth-corner-puller': .75, 'expression/units/caucasian/mouth-elevation': .12, 'expression/units/caucasian/eye-left-slit': .25, 'expression/units/caucasian/eye-right-slit': .25}
BLINK = {'expression/units/caucasian/eye-left-closure': 1., 'expression/units/caucasian/eye-right-closure': 1.}
FACES = {'smile': SMILE, 'blink': BLINK}

CALM = {'expression/units/caucasian/eyebrows-left-inner-up': .38, 'expression/units/caucasian/eyebrows-right-inner-up': .38, 'expression/units/caucasian/mouth-corner-puller': .16}
EYES = lambda k: {**both('eyes/*-eye-scale-incr', k), **both('eyes/*-eye-corner2-up', .25), **both('eyes/*-eye-height2-incr', k * .5)}
LIPS = lambda k: {'mouth/mouth-lowerlip-volume-incr': k, 'mouth/mouth-upperlip-volume-incr': k * .7, 'mouth/mouth-cupidsbow-incr': .4, 'mouth/mouth-scale-horiz-incr': .1}
FACE = {'eyes': 'eyes_high-poly', 'lashes': 'eyelashes_eyelashes03', 'brows': 'eyebrows_eyebrow004'}

PEOPLE = {
    # the classical soloist
    'asha': {
        'shape': {**macro('female', {'caucasian': .55, 'asian': .3, 'african': .15}, muscle=.12, thin=.38, tall=.17, ideal=.75, cup=.12, firm=.4), **CALM,
                  **EYES(.42), **LIPS(.5), 'head/head-oval': .55, 'chin/chin-triangle': .3, **both('cheek/*-cheek-bones-incr', .25), 'nose/nose-scale-horiz-decr': .35, 'nose/nose-width2-decr': .3, 'hip/hip-scale-horiz-incr': .15},
        'parts': {**FACE, 'hair_bun': 'hair_rehmanpolanski_hair_bun_brown', 'hair_long': 'hair_long01'},
    },
    # rounder face, dimples, the one who laughs
    'mira': {
        'shape': {**macro('female', {'caucasian': .5, 'asian': .42, 'african': .08}, muscle=.05, thin=.22, tall=.13, ideal=.6, cup=.2, firm=.35), **CALM,
                  **EYES(.55), **LIPS(.62), 'head/head-round': .3, 'head/head-oval': .25, **both('cheek/*-cheek-volume-incr', .3), 'mouth/mouth-dimples-in': .5, 'nose/nose-scale-vert-decr': .3, 'nose/nose-scale-horiz-decr': .2, 'chin/chin-width-decr': .35, 'hip/hip-scale-horiz-incr': .3},
        'parts': {**FACE, 'hair_long': 'hair_long01', 'hair_bun': 'hair_rehmanpolanski_hair_bun_brown'},
    },
    # long lines, strong cheekbones
    'lena': {
        'shape': {**macro('female', {'caucasian': .82, 'asian': .1, 'african': .08}, muscle=.18, thin=.5, tall=.23, ideal=.85, cup=.08, firm=.45), **CALM,
                  **EYES(.35), **LIPS(.55), 'head/head-diamond': .4, 'head/head-oval': .3, **both('cheek/*-cheek-bones-incr', .5), 'chin/chin-prominent-incr': .15, 'nose/nose-scale-horiz-decr': .5, 'nose/nose-greek-incr': .15, 'hip/hip-scale-horiz-incr': .1},
        'parts': {**FACE, 'hair_long': 'hair_long01', 'hair_bob': 'hair_toigo_curled_under_bob', 'hair_bun': 'hair_rehmanpolanski_hair_bun_brown'},
    },
    'zuri': {
        'shape': {**macro('female', {'african': .82, 'caucasian': .18}, muscle=.25, thin=.42, tall=.21, ideal=.8, cup=.1, firm=.5), **CALM,
                  **EYES(.35), **LIPS(.35), 'head/head-oval': .5, **both('cheek/*-cheek-bones-incr', .45), 'chin/chin-width-decr': .3, 'nose/nose-scale-horiz-decr': .15, 'hip/hip-scale-horiz-incr': .2},
        'parts': {**FACE, 'hair_afro': 'hair_afro01', 'hair_long': 'hair_long01', 'hair_bun': 'hair_rehmanpolanski_hair_bun_brown'},
    },
    'arjun': {
        'male': True,
        'shape': {**macro('male', {'caucasian': .62, 'asian': .28, 'african': .1}, muscle=.42, thin=.2, tall=.13, ideal=.6), 'expression/units/caucasian/mouth-corner-puller': .15,
                  **both('eyes/*-eye-scale-incr', .2), 'head/head-square': .2, 'head/head-oval': .3, 'nose/nose-hump-incr': .15, 'chin/chin-prominent-incr': .2},
        'parts': {'eyes': 'eyes_high-poly', 'lashes': 'eyelashes_eyelashes03', 'brows': 'eyebrows_eyebrow010', 'hair_short': 'hair_short04', 'fit_shirt': 'outfit_male_casualsuit01', 'shoe': 'shoes_shoes03'},
    },
    'leo': {
        'male': True,
        'shape': {**macro('male', {'caucasian': .8, 'asian': .1, 'african': .1}, muscle=.38, thin=.3, tall=.16, ideal=.7), 'expression/units/caucasian/mouth-corner-puller': .1,
                  **both('cheek/*-cheek-bones-incr', .3), 'head/head-rectangular': .3, 'chin/chin-prominent-incr': .25, 'chin/chin-cleft-incr': .3},
        'parts': {'eyes': 'eyes_high-poly', 'lashes': 'eyelashes_eyelashes03', 'brows': 'eyebrows_eyebrow010', 'hair_crop': 'hair_short02', 'fit_suit': 'outfit_toigo_suit_with_jacket_and_bowtie', 'fit_shirt': 'outfit_male_casualsuit01', 'shoe': 'shoes_shoes03'},
    },
}
for _p in PEOPLE.values():
    _p['faces'] = FACES
    _p['hair'] = {'hair_long': {'swing': True}}
