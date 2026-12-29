"""Schritte, Springen, Landen, Leiter.

Schritte sind im Spiel wichtig: Jeder Untergrund hat ein eigenes Erkennungsmerkmal und genug helle Anteile
für die Ortung. Ein Schritt = Ferse, kurz danach Ballen, dazu die Antwort des Bodens.
"""
from synth import *
from registry import sound
from handling import cloth, grip, rattle


def sole(r, tone, t60, dur=.14, attack=.0009):
    """Schuhsohle trifft auf: gefärbtes, kurzes Geräusch."""
    return tfnoise(dur, r, tone, t60, attack=attack)


def weight(f0, f1, t60, attack=.002):
    """Körpergewicht: tiefer, weicher Schlag."""
    return drop(n_(.2), f0, f1, .012, t60, attack)


# ---------------------------------------------------------------- Untergründe
# Jede Funktion liefert die Antwort des Bodens auf einen Fußkontakt. hard 0..1: wie fest zugetreten wird.
def concrete(r, hard):
    x = np.zeros(n_(.30))
    put(x, weight(118, 66, .085), 0, 1.0)
    put(x, sole(r, [(150, -11), (400, -1), (900, 3), (1900, 4), (4000, 2), (9000, -6), (16000, -16)], [(200, .060), (1000, .044), (5000, .026)]), 0, 1.05)
    put(x, grains(.10, r, 46, lambda u: .06 * u ** 1.4, (2600, 9500), (.0006, .0035), 1.4), .001, 1.0 * hard)
    return x


def metal(r, hard):
    x = np.zeros(n_(.42))
    f, *_ = plate(1.15 * r.uniform(.93, 1.07), .78 * r.uniform(.93, 1.07), .0055, count=460)
    f = f[f > 190]
    main = r.permutation(f[f < 7500])[:80]
    x += 1.5 * strike(len(x), main, damp_t60(main, .26, .085), r, .42 / hard, -1.0, .9)
    high = r.permutation(f[f > 1500])[:60]
    put(x, strike(n_(.28), high, damp_t60(high, .20, .08), r, .12, 0, .8), .0006, .95 * hard)
    put(x, weight(125, 78, .08), 0, .55)
    put(x, sole(r, [(200, -10), (700, 0), (2200, 1), (6000, -4), (14000, -16)], [(300, .040), (3000, .022)]), 0, .42)
    return x


def grating(r, hard):
    x = np.zeros(n_(.42))
    d = r.uniform(.96, 1.04)
    long = np.concatenate([bar(.9 * d, .030, count=9), bar(.74 * d, .030, count=8), bar(1.05 * d, .030, count=9)])
    short = np.concatenate([bar(.098 * d * k, .0032, count=3) for k in (.94, .98, 1.0, 1.03, 1.07)])
    f = np.concatenate([long, short])
    f = f[(f > 140) & (f < 13000)] * (1 + .01 * r.standard_normal())
    x += 1.2 * strike(len(x), f, damp_t60(f, .20, .075), r, .5, -1.0, .7)
    # Der Rost hebt ab und schlägt mehrmals auf sein Auflager: das Scheppern
    t, g = r.uniform(.006, .012), .9 * hard
    for _ in range(r.integers(5, 8)):
        put(x, strike(n_(.22), short * (1 + .02 * r.standard_normal(len(short))), .085, r, .07, .8, .8), t, g * .75)
        put(x, strike(n_(.2), long, damp_t60(long, .10, .05), r, .16, 0, .8), t, g * .45)
        t += r.uniform(.007, .019)
        g *= r.uniform(.62, .86)
    put(x, weight(120, 82, .06), 0, .55)
    put(x, sole(r, [(300, -10), (1200, 0), (4000, 0), (10000, -8)], [(300, .04), (3000, .022)]), 0, .35)
    return x


def roller(r, hard):
    x = np.zeros(n_(.42))
    t = 0.0
    g = 1.0
    for k in range(r.integers(3, 5)):     # Fuß rutscht über mehrere Rollen: Klack, klack, klack
        f = tube(1.0 * r.uniform(.985, 1.015), .060, .0021)
        f = f[f > 200]
        put(x, strike(n_(.20), f, damp_t60(f, .080, .030), r, .20, .2, .5), t, 1.6 * g)
        put(x, tfnoise(.03, r, [(400, -18), (1800, 0), (5000, 0), (12000, -8)], .010), t, .5 * g)
        put(x, drop(n_(.06), 260, 190, .005, .035, .0005), t, .55 * g)
        t += r.uniform(.017, .034)
        g *= r.uniform(.55, .82)
    m = r.integers(9, 15)                 # Rollen laufen aus, die Lager ticken
    tt = t + np.cumsum(np.linspace(.007, .019, m) * r.uniform(.8, 1.2, m))
    for k, u in enumerate(tt):
        put(x, strike(n_(.03), [2350, 4100, 6900], .012, r, .07), u, .30 * hard * (1 - k / m) ** .8)
    put(x, weight(112, 74, .06), 0, .6)
    return x


def rubber(r, hard):
    x = np.zeros(n_(.32))
    put(x, weight(92, 54, .12, .0025), 0, 1.5)
    put(x, sole(r, [(90, -3), (220, 2), (550, 3), (1400, 0), (3500, -5), (9000, -15)], [(150, .080), (900, .045), (4000, .026)], attack=.0011), 0, 1.25)
    f, *_ = plate(1.0, .7, .002, count=160)
    f = f[f > 160]
    put(x, strike(n_(.2), f, damp_t60(f, .060, .016), r, 1.4, -2), .001, .35)
    if r.uniform() < .4:                  # Sohle quietscht beim Abstoßen
        d = r.uniform(.035, .06)
        m = n_(d)
        tone = np.linspace(r.uniform(850, 1100), r.uniform(1250, 1700), m)
        sq = sweep(r.standard_normal(m), tone, 18) * np.sin(np.linspace(0, np.pi, m)) ** 1.5
        put(x, sq, r.uniform(.085, .115), .9 * hard)
    return x


def wood(r, hard):
    x = np.zeros(n_(.34))
    f = np.concatenate([bar(l * r.uniform(.96, 1.04), .021, 3700, 6) for l in (.52, .46, .38, .60)])
    f = f[(f > 130) & (f < 8000)]
    x += 2.3 * strike(len(x), f, damp_t60(f, .080, .020), r, .34, -.7, .5)
    put(x, weight(165, 118, .060, .0012), 0, .95)
    put(x, sole(r, [(200, -8), (600, 0), (1800, 1), (5000, -4), (12000, -14)], [(300, .035), (3000, .018)]), 0, .6)
    put(x, strike(n_(.15), f * 1.06, damp_t60(f, .05, .014), r, .25, -.8, .7), r.uniform(.016, .032), .65 * hard)
    if r.uniform() < .35:                 # Brett knarzt
        d = r.uniform(.07, .11)
        pulses = np.zeros(n_(d))
        u = 0.0
        while u < d:
            pulses[min(len(pulses) - 1, n_(u))] = r.uniform(.4, 1)
            u += r.uniform(.006, .011)
        put(x, conv(pulses, strike(n_(.05), f[:9], .022, r, .2)), .10, .45)
    return x


def cardboard(r, hard):
    n = n_(.34)
    x = np.zeros(n)
    put(x, weight(128, 84, .070, .002), 0, .95)
    e = env(n, [(0, .9), (.018, 1), (.06, .5), (.13, .22), (.24, 0)])
    crunch = grains(.34, r, 300, lambda u: .24 * u ** 1.15, (480, 6000), (.0007, .0046), 1.7) * e
    x += crunch * 2.1 * hard
    x += 1.0 * tfnoise(.34, r, [(150, -9), (450, 0), (1100, 2), (2600, 1), (6000, -4), (12000, -13)], [(200, .075), (1500, .075), (8000, .050)], attack=.002)
    # Pappe federt zurück
    put(x, grains(.10, r, 60, lambda u: .08 * u, (700, 5200), (.0007, .004), 1.6), r.uniform(.12, .16), .55)
    return x


def plastic(r, hard):
    x = np.zeros(n_(.32))
    f, *_ = plate(.60 * r.uniform(.95, 1.05), .40 * r.uniform(.95, 1.05), .0042, 1500, count=300)
    f = f[(f > 210)]
    y = 1.6 * strike(len(x), f, damp_t60(f, .055, .013), r, .38, -.6, .6)
    y = peq(peq(y, 330 * r.uniform(.95, 1.05), 3.5, 9), 760 * r.uniform(.95, 1.05), 3.5, 7)
    x += y
    put(x, weight(150, 112, .045, .001), 0, .45)
    put(x, sole(r, [(300, -8), (1200, 0), (3500, 1), (9000, -7)], [(400, .025), (4000, .014)], attack=.0005), 0, .5)
    for _ in range(r.integers(1, 3)):     # Behälterwand knackt um
        put(x, strike(n_(.08), jit(r, 1, .08) * np.array([1150, 1900, 3150, 4700]), .016, r, .12), r.uniform(.012, .07), .75 * hard)
    return x


SURF = {'concrete': concrete, 'metal': metal, 'grating': grating, 'roller': roller, 'rubber': rubber, 'wood': wood, 'cardboard': cardboard, 'plastic': plastic}
LEVEL = {'concrete': 0, 'metal': 1, 'grating': 2, 'roller': 1.5, 'rubber': -1.5, 'wood': 0, 'cardboard': -.5, 'plastic': 0}


def step(r, surf):
    n = n_(.46)
    fn = SURF[surf]
    x = np.zeros(n)
    put(x, fn(r, 1.0), 0, 1.0)
    toe = r.uniform(.050, .078)           # Ballen rollt nach, leiser und heller
    put(x, hp(fn(r, .7), 180, 1), toe, r.uniform(.24, .38))
    put(x, cloth(r, .15, 700, 5200, 1), .01, .22)
    if r.uniform() < .6:
        put(x, rattle(r, .10, 4, (2800, 7500), (.006, .02)), r.uniform(.01, .06), .10)
    return hp(sat(unit(x), 2), 45, 2)


def land(r, surf):
    n = n_(.62)
    fn = SURF[surf]
    x = np.zeros(n)
    put(x, fn(r, 1.25), 0, 1.0)
    put(x, fn(r, 1.0), r.uniform(.014, .030), .8)
    put(x, fn(r, .6), r.uniform(.11, .15), .28)
    put(x, weight(98, 49, .17, .002), 0, 1.35)
    put(x, cloth(r, .26, 450, 4600, 1), .01, .60)
    put(x, rattle(r, .22, 14, (1400, 6500), (.008, .035)), .02, .30)
    return hp(sat(unit(x), 4), 38, 2)


for _s in SURF:
    sound(f'step_{_s}', 'schritte', 6, -26 + LEVEL[_s], sharp=True, kbps=80, note=f'Schritt auf {_s}')(lambda r, i, s=_s: step(r, s))
    sound(f'land_{_s}', 'schritte', 2, -21.5 + LEVEL[_s] * .6, sharp=True, kbps=80, note=f'Landen auf {_s}')(lambda r, i, s=_s: land(r, s))


@sound('jump', 'schritte', 3, -31)
def jump(r, i):
    n = n_(.34)
    x = np.zeros(n)
    put(x, cloth(r, .26, 350, 4200, 2), 0, 2.4)
    put(x, weight(130, 85, .06), .004, .5)
    put(x, sole(r, [(300, -8), (1000, 0), (3000, 0), (8000, -8)], [(400, .05), (3000, .03)], attack=.006), .002, .30)
    put(x, rattle(r, .16, 9, (1800, 6800), (.007, .03)), .03, .22)
    return x


@sound('ladder', 'schritte', 5, -26, sharp=True)
def ladder(r, i):
    x = np.zeros(n_(.46))
    f = np.concatenate([tube(.42 * r.uniform(.97, 1.03), .033, .0026), bar(1.9, .02, count=9)])
    f = f[(f > 140) & (f < 12000)]
    x += 1.6 * strike(len(x), f, damp_t60(f, .22, .08), r, .22, -.3, .6)
    put(x, strike(n_(.25), f * 1.02, damp_t60(f, .10, .04), r, .2, -.5, .8), r.uniform(.02, .05), .5)
    put(x, grip(r, 180), 0, .6)
    put(x, cloth(r, .24, 500, 4500, 2), .05, .8)
    return x


@sound('body_fall', 'schritte', 3, -23)
def body_fall(r, i):
    """Getroffene Figur fällt: Knie, Körper, Ausrüstung klappert nach."""
    x = np.zeros(n_(.95))
    a, b = jit(r, .11, .15), jit(r, .27, .1)
    for t, g in ((0, .55), (a, 1.0), (b, .6)):
        put(x, weight(104, 52, .17, .003), t, 1.7 * g)
        put(x, tfnoise(.2, r, [(90, 0), (300, 1), (900, -3), (3000, -9), (9000, -18)], [(150, .11), (1000, .06), (5000, .03)], attack=.002), t, 1.0 * g)
    put(x, cloth(r, .5, 300, 3800, 3), 0, 1.1)
    put(x, rattle(r, .5, 34, (1100, 6000), (.010, .05)), a, .45)
    f = np.array([1450, 2130, 3280, 4600, 6100]) * jit(r, 1, .05)
    put(x, strike(n_(.2), f, .06, r, .2), b + .05, .55)
    put(x, strike(n_(.2), f * .9, .05, r, .25), b + .14, .3)
    return x
