"""Einschläge, Querschläger, vorbeizischende Kugeln und Treffer an Figuren."""
from synth import *
from registry import sound
from handling import cloth, grip, rattle, box_ring
from steps import weight

N = [(300, -18), (1200, -3), (4000, 2), (9000, 1), (16000, -5)]    # Klangfarbe eines harten Aufschlags


def crackn(r, n, tone=N, t60=((1000, .030), (6000, .014))):
    """Heller, sehr kurzer Aufschlag."""
    return tfnoise(n / SR, r, tone, list(t60))


def bits(n, dur, r, *a):
    """Splitterwolke, auf die Länge n aufgefüllt."""
    return put(np.zeros(n), grains(dur, r, *a))


def zip_in(r, level=1.0):
    """Geschoss kommt an: winziges Zischen direkt vor dem Schlag."""
    n = n_(.006)
    return level * hp(r.standard_normal(n), 3500) * np.linspace(0, 1, n) ** 3


# ---------------------------------------------------------------- Kugel trifft Oberfläche
def hit_concrete(r):
    n = n_(.55)
    x = np.zeros(n)
    x += 1.5 * drop(n, 330, 140, .006, .055, .0003)
    x += 1.5 * tfnoise(.55, r, [(150, -10), (500, -2), (1500, 2), (3800, 3), (9000, 0), (16000, -7)], [(200, .075), (1500, .060), (5000, .040), (12000, .022)])
    x += 1.9 * strike(n, jit(r, 1, .04) * np.array([1750, 2600, 3900, 5600]), .018, r, .08)
    chips = bits(n, .5, r, 95, lambda u: .02 + .42 * u ** 1.7, (1800, 9500), (.0015, .008), 1.9)
    x += chips * env(n, [(0, .4), (.05, 1), (.5, .25)]) * .75
    return x


def hit_metal(r):
    n = n_(.62)
    f, *_ = plate(.7 * r.uniform(.9, 1.1), .45 * r.uniform(.9, 1.1), .008, count=300)
    f = r.permutation(f[(f > 420)])[:48]
    x = 2.0 * strike(n, f, damp_t60(f, .32, .17), r, .06, 1.2, .9)
    ping = jit(r, 1, .09) * np.array([2350, 3480, 5150, 7600])
    x += 1.1 * strike(n, ping, [.42, .34, .22, .12], r, .05, 0, .6)
    x += 1.8 * crackn(r, n)
    x += 1.0 * drop(n, 420, 230, .004, .035, .0002)
    x += .45 * bits(n, .3, r, 60, lambda u: .008 + .25 * u ** 1.8, (5000, 13000), (.001, .006), 1.6)
    return x


def hit_sheet(r):
    n = n_(.5)
    f, *_ = plate(1.1 * r.uniform(.9, 1.1), .75 * r.uniform(.9, 1.1), .0009, count=700)
    lo = r.permutation(f[(f > 130) & (f < 900)])[:26]
    hi = r.permutation(f[f > 800])[:44]
    x = 1.5 * strike(n, lo, damp_t60(lo, .16, .04), r, .5, -1, .7) + 1.7 * strike(n, hi, damp_t60(hi, .15, .05), r, .08, .4, .8)
    x += 1.5 * crackn(r, n) + 1.1 * drop(n, 260, 150, .006, .06, .0003)
    x += .5 * bits(n, .25, r, 36, lambda u: .01 + .2 * u ** 1.6, (2500, 9000), (.002, .010), 1.6)   # Blech flattert
    return sat(unit(x), 4)


def hit_grating(r):
    n = n_(.6)
    x = np.zeros(n)
    short = np.concatenate([bar(.098 * k, .0032, count=3) for k in (.94, 1.0, 1.05)]) * r.uniform(.96, 1.04)
    long = bar(.9, .03, count=10) * r.uniform(.97, 1.03)
    x += 2.0 * strike(n, short, [.26, .20, .10] * 3, r, .04, .4, .7) + 1.3 * strike(n, long, damp_t60(long, .22, .09), r, .12)
    x += 1.3 * crackn(r, n)
    t, g = .012, .6
    for _ in range(6):
        put(x, strike(n_(.2), short, .09, r, .06, .6), t, g)
        t += r.uniform(.010, .030)
        g *= .7
    return x


def hit_mesh(r):
    n = n_(.55)
    wires = np.concatenate([bar(.05 * k, .004, count=2) for k in (.9, 1, 1.1)] + [bar(.6, .008, count=9)]) * r.uniform(.95, 1.05)
    wires = wires[(wires > 240) & (wires < 15000)]
    x = 1.8 * strike(n, wires, damp_t60(wires, .26, .12), r, .05, .3, .8) + 1.0 * crackn(r, n, tone=[(500, -16), (3000, 0), (9000, 3), (16000, -2)])
    t, g = .02, .5
    for _ in range(9):                    # Gitter rasselt nach
        put(x, strike(n_(.15), wires, .06, r, .1, 0), t, g)
        t += r.uniform(.012, .034)
        g *= .76
    return x


def hit_roller(r):
    n = n_(.55)
    f = tube(1.0 * r.uniform(.96, 1.04), .060, .0021, count=8)
    f = f[f > 300]
    x = 2.4 * strike(n, f, damp_t60(f, .26, .11), r, .09, .3, .5) + 1.4 * crackn(r, n) + 1.0 * drop(n, 300, 195, .005, .06, .0003)
    m = 14                                # Rolle dreht aus
    tt = .05 + np.cumsum(np.linspace(.012, .034, m))
    for k, u in enumerate(tt):
        put(x, strike(n_(.03), [2350, 4100, 6900], .012, r, .07), u, .30 * (1 - k / m))
    return x


def hit_rubber(r):
    n = n_(.32)
    x = 2.2 * drop(n, 210, 88, .011, .095, .0005)
    x += 1.5 * tfnoise(.32, r, [(120, 0), (350, 3), (900, 1), (2500, -4), (7000, -12), (14000, -22)], [(150, .085), (900, .050), (4000, .025)])
    x += .9 * crackn(r, n, tone=[(500, -8), (1800, 2), (4500, 0), (9000, -10)], t60=((1000, .02), (6000, .010)))
    return sat(unit(x), 5)


def hit_cardboard(r):
    n = n_(.42)
    x = 1.7 * drop(n, 190, 98, .010, .085, .0005)
    x += 1.6 * tfnoise(.42, r, [(150, -6), (450, 1), (1200, 2), (3000, 0), (7000, -6), (14000, -15)], [(200, .090), (1200, .060), (5000, .035)])
    paper = bits(n, .42, r, 330, lambda u: .35 * u ** 1.7, (700, 7500), (.0006, .0040), 1.7)
    return x + 1.9 * paper * env(n, [(0, 1), (.08, .6), (.4, .15)])


def hit_wood(r):
    n = n_(.42)
    f = np.concatenate([bar(l * r.uniform(.94, 1.06), .021, 3700, 7) for l in (.50, .42, .36)])
    f = f[(f > 180) & (f < 9000)]
    x = 2.6 * strike(n, f, damp_t60(f, .070, .022), r, .14, -.3, .5) + 1.2 * drop(n, 300, 155, .006, .05, .0003)
    x += 1.3 * crackn(r, n, tone=[(300, -10), (1200, 1), (3500, 2), (8000, -3), (15000, -12)])
    split = bits(n, .35, r, 90, lambda u: .004 + .20 * u ** 2.0, (900, 6500), (.001, .007), 1.7)
    return x + 1.5 * split


def hit_plastic(r):
    n = n_(.42)
    f, *_ = plate(.55 * r.uniform(.9, 1.1), .38 * r.uniform(.9, 1.1), .0036, 1500, count=400)
    f = r.permutation(f[f > 380])[:60]
    x = 2.0 * strike(n, f, damp_t60(f, .055, .016), r, .10, .3, .8)
    x = peq(peq(x, 620 * r.uniform(.9, 1.1), 3, 8), 1500 * r.uniform(.9, 1.1), 3, 6)
    x += 1.4 * crackn(r, n, tone=[(400, -12), (1600, 0), (4500, 3), (9000, 0), (16000, -8)])
    x += .9 * bits(n, .4, r, 46, lambda u: .02 + .32 * u ** 1.5, (1600, 7500), (.002, .010), 1.7)
    return x


def hit_glass(r):
    n = n_(.85)
    f = jit(r, 1, .05) * np.array([1900, 2750, 3900, 5300, 7100, 9300, 11800])
    x = 1.6 * strike(n, f, [.09, .10, .12, .11, .09, .07, .05], r, .03, .6) + 1.9 * crackn(r, n, tone=[(500, -18), (2500, 0), (7000, 4), (13000, 2), (18000, -4)])
    shards = np.zeros(n)                  # Scherben fallen
    for _ in range(26):
        t = .03 + .70 * r.uniform() ** 1.5
        q = r.uniform(2800, 9500) * np.array([1, 1.62, 2.31])
        put(shards, strike(n_(.12), q, r.uniform(.03, .10), r, .04), t, r.uniform(.1, .55) * (1 - t))
    return x + .9 * shards


HITS = {'concrete': (hit_concrete, 4, -21), 'metal': (hit_metal, 4, -20), 'sheet': (hit_sheet, 4, -20), 'grating': (hit_grating, 3, -21), 'mesh': (hit_mesh, 3, -23),
        'roller': (hit_roller, 3, -20.5), 'rubber': (hit_rubber, 3, -22), 'cardboard': (hit_cardboard, 4, -22), 'wood': (hit_wood, 4, -21), 'plastic': (hit_plastic, 3, -21.5), 'glass': (hit_glass, 3, -20.5)}
for _k, (_f, _c, _l) in HITS.items():
    sound(f'hit_{_k}', 'einschlaege', _c, _l, sharp=True, kbps=72, note=f'Kugel trifft {_k}')(lambda r, i, f=_f: f(r))


# ---------------------------------------------------------------- Querschläger und Vorbeiflug
@sound('ricochet', 'einschlaege', 4, -24)
def ricochet(r, i):
    """Verformte Kugel taumelt davon: fallender, flatternder Heulton mit Luftanteil."""
    d = r.uniform(.42, .62)
    n = n_(d)
    t = t_(n)
    f0, f1 = r.uniform(3300, 4600), r.uniform(1300, 1900)
    f = f1 + (f0 - f1) * np.exp(-t / (d * .42))
    spin = r.uniform(70, 130) * np.exp(-t * .7)
    ph = 2 * np.pi * np.cumsum(spin) / SR
    f = f * (1 + .035 * np.sin(ph))
    air = sweep(r.standard_normal(n), f, 14) * 2.2 + sweep(r.standard_normal(n), f * 1.52, 16) * .8
    tone = np.sin(2 * np.pi * np.cumsum(f) / SR) * .34
    x = (air + tone) * (1 + .5 * np.sin(ph + 1)) * np.minimum(t / .012, 1) * np.exp(-t / (d * .30))
    y = np.zeros(n)
    put(y, 1.6 * strike(n_(.2), jit(r, 1, .08) * np.array([2900, 4300, 6700]), [.12, .09, .05], r, .05) + crackn(r, n_(.2)), 0, .55)
    return fade(y + x, 0, .08)


@sound('whiz', 'einschlaege', 5, -26)
def whiz(r, i):
    """Kugel zischt vorbei: kurzes Fauchen, das beim Vorbeiflug tiefer wird."""
    d = r.uniform(.12, .19)
    n = n_(d)
    u = np.linspace(-1, 1, n) * r.uniform(1.6, 2.6)
    dop = 1 - .42 * u / np.sqrt(1 + u * u)
    a = 1 / (1 + (1.9 * u) ** 2) ** 1.1
    fc = r.uniform(1900, 2900)
    x = sweep(r.standard_normal(n), fc * dop, 2.2) + .6 * sweep(r.standard_normal(n), fc * 2.4 * dop, 2.6)
    buzz = np.sin(2 * np.pi * np.cumsum(fc * .55 * dop) / SR) * .22
    return fade((x + buzz) * a, .004, .03)


@sound('crackby', 'einschlaege', 5, -22, sharp=True)
def crackby(r, i):
    """Überschallknall einer Kugel ganz nah am Kopf: trockener Peitschenschlag, dann kurzes Fauchen."""
    n = n_(.22)
    x = 2.4 * nwave(n, r.uniform(.20, .30)) + 1.0 * tfnoise(.22, r, [(400, -20), (1500, -5), (4500, 2), (10000, 2), (17000, -4)], [(1000, .030), (5000, .018), (12000, .010)])
    put(x, nwave(n_(.02), .22), r.uniform(.0035, .006), -.8)
    y = whiz(r, i)
    put(x, unit(y), 0, .28)
    return x


# ---------------------------------------------------------------- Treffer an Figuren
@sound('hit_body', 'treffer', 4, -22, sharp=True)
def hit_body(r, i):
    n = n_(.26)
    x = 1.7 * drop(n, 215, 92, .010, .090, .0005)
    x += 1.4 * tfnoise(.26, r, [(120, -2), (350, 2), (900, 1), (2200, -1), (5000, -6), (12000, -15)], [(150, .080), (900, .045), (4000, .022)])
    wet = sweep(r.standard_normal(n_(.05)), np.linspace(1700, 620, n_(.05)), 2.2) * decay(n_(.05), .06, .002)
    put(x, wet, .004, 1.3)
    return sat(unit(x), 4)


@sound('hit_vest', 'treffer', 4, -21.5, sharp=True)
def hit_vest(r, i):
    """Weste fängt die Kugel: fester, trockener Schlag auf Platte und Gewebe."""
    n = n_(.26)
    f = jit(r, 1, .05) * np.array([640, 1130, 1820, 2750, 4100])
    x = 1.9 * drop(n, 185, 100, .008, .075, .0004) + 1.9 * strike(n, f, [.040, .032, .024, .016, .012], r, .16)
    x += 1.3 * tfnoise(.26, r, [(200, -6), (600, 0), (1800, 2), (4500, 0), (10000, -9)], [(250, .05), (1500, .032), (6000, .016)])
    put(x, cloth(r, .12, 900, 6000, 1), .004, 2.2)
    return sat(unit(x), 3)


@sound('hit_head', 'treffer', 3, -20.5, sharp=True)
def hit_head(r, i):
    n = n_(.30)
    x = 1.6 * drop(n, 300, 128, .008, .070, .0003)
    x += 1.8 * strike(n, jit(r, 1, .05) * np.array([980, 1620, 2500, 3700]), [.030, .024, .017, .012], r, .11)
    x += 1.4 * tfnoise(.30, r, [(200, -5), (700, 1), (2000, 3), (5000, 0), (11000, -8)], [(250, .060), (1500, .040), (6000, .020)])
    x += 1.2 * bits(n, .30, r, 60, lambda u: .003 + .075 * u ** 1.5, (900, 5200), (.001, .006), 1.5)
    return sat(unit(x), 5)


@sound('hit_helmet', 'treffer', 3, -19, sharp=True)
def hit_helmet(r, i):
    """Helm klingt: heller Metallschlag mit kurzem Nachklang, gut wiederzuerkennen."""
    n = n_(.55)
    f = jit(r, 1, .018) * np.array([1480, 2190, 3060, 4320, 5710, 7350, 9400])
    x = 2.3 * strike(n, f, [.34, .30, .25, .19, .14, .10, .07], r, .05, .3, .35) + 1.5 * crackn(r, n) + 1.2 * drop(n, 380, 190, .005, .045, .0002)
    return sat(unit(x), 2)


@sound('hurt_self', 'treffer', 4, -21, sharp=True)
def hurt_self(r, i):
    """Eigener Treffer: dumpfer Schlag im Körper, Druck auf den Ohren."""
    n = n_(.34)
    x = 2.0 * drop(n, 160, 56, .016, .17, .0006)
    x += 1.2 * tfnoise(.34, r, [(80, 0), (250, 2), (700, 1), (1800, -3), (5000, -12), (12000, -22)], [(120, .13), (700, .07), (3000, .030)])
    x += .7 * strike(n, jit(r, 1, .06) * np.array([520, 910, 1460, 2300]), [.05, .04, .03, .02], r, .25)
    put(x, cloth(r, .16, 500, 3500, 1), .01, 1.5)
    return sat(unit(x), 6)


# ---------------------------------------------------------------- Rückmeldung für den Schützen
def tick(r, f, t60, ms=.10, body=0.0, dur=.12):
    """Kurzer Metallklick aus wenigen Tönen."""
    n = n_(dur)
    x = strike(n, np.asarray(f), t60, r, ms, 0, .1)
    put(x, crackn(r, n_(.03), t60=((1500, .010), (8000, .005))), 0, .20)
    if body:
        x += body * drop(n, 420, 300, .004, .035, .0004)
    return x


@sound('hitmark', 'treffer', 2, -27, sharp=True)
def hitmark(r, i):
    return tick(r, [1650, 2480, 3890], [.030, .022, .014], .14, .5, .09)


@sound('hitmark_head', 'treffer', 2, -25, sharp=True)
def hitmark_head(r, i):
    x = tick(r, [2450, 3680, 5390], [.050, .040, .024], .08, .4, .16)
    put(x, tick(r, [3270, 4900, 7200], [.060, .040, .02], .08, 0, .12), .034, .75)
    return x


@sound('hitmark_kill', 'treffer', 2, -23, sharp=True)
def hitmark_kill(r, i):
    """Abschuss: tiefer Schlag mit zwei Metalltönen darüber, klar anders als der normale Treffer."""
    n = n_(.42)
    x = 1.3 * drop(n, 230, 118, .012, .13, .0006)
    put(x, tick(r, [1240, 1865, 2960, 4410], [.17, .13, .08, .05], .12, .3, .35), 0, 1.0)
    put(x, tick(r, [1655, 2490, 3950], [.24, .17, .09], .12, 0, .33), .070, .85)
    return x
