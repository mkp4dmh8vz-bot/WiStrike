"""Handhabung: Ziehen, Leerschuss, Magazin, Verschluss, Repetieren, Hülsen, Zoom und das Cuttermesser."""
from synth import *
from registry import sound
from weapons import clack, part_modes, scrape, spring


# ---------------------------------------------------------------- gemeinsame Teile
def cloth(r, dur, lo=350, hi=3800, bumps=3):
    """Stoff und Gurtzeug: weiches Rascheln in unregelmäßigen Wellen."""
    n = n_(dur)
    x = tfnoise(dur, r, [(120, -24), (lo, -3), ((lo * hi) ** .5, 0), (hi, -5), (12000, -18)], 9.0)
    t = np.linspace(0, 1, n)
    e = np.zeros(n)
    for k in range(bumps):
        c, w = (k + .5 + .3 * r.standard_normal()) / bumps, .5 / bumps * r.uniform(.6, 1.2)
        e += r.uniform(.5, 1) * np.exp(-((t - c) / w) ** 2)
    x *= e * (1 + .35 * lp(r.standard_normal(n), 60, 2) / .05 * .3)
    return fade(x, .008, .02) * .15


def rattle(r, dur, count, f=(1500, 6500), t60=(.008, .035), level=1.0):
    """Lose Kleinteile: Riemenbügel, Ösen, Magazin."""
    return level * grains(dur, r, count, lambda u: u * (dur - .03), f, t60, 1.1)


def grip(r, f=170, level=1.0):
    """Hand greift zu: dumpfer, kurzer Schlag."""
    n = n_(.12)
    x = 1.3 * drop(n, f * 1.6, f, .006, .06, .0015)
    x += .55 * tfnoise(.12, r, [(150, -6), (500, 0), (1500, -4), (5000, -14)], [(200, .05), (3000, .02)])
    return level * x


def snap(r, f0, t60=.03, ms=.15, low=300, level=1.0):
    """Einrasten: heller Klick mit wenig Körper."""
    return level * clack(r, f0, t60, ms, low, -11, -4, .10)


def box_ring(r, size, wall, t60=.06, dur=.2, ms=.35):
    """Blechkasten (Magazin): dünne Platten schwingen kurz und hohl."""
    f, *_ = plate(size, size * .42, wall, count=34)
    f = f[f > 260]
    return strike(n_(dur), f, damp_t60(f, t60, t60 * .3), r, ms, -2.5)


def seq(dur, *parts):
    n = n_(dur)
    x = np.zeros(n)
    for at, y, g in parts:
        put(x, y, at, float(db(g)))
    return x


# ---------------------------------------------------------------- Ziehen
@sound('draw_pistol', 'waffen_mechanik', 3, -30)
def draw_pistol(r, i):
    a = jit(r, .23, .06)
    return seq(.5, (0, cloth(r, .20, 500, 4500, 2), 0), (.09, grip(r, 210), -5), (.10, rattle(r, .08, 9), -12),
               (a, scrape(r, .045, 2200, 7000, 90), -9), (a + .05, snap(r, 2300, .028), -1), (a + .055, box_ring(r, .16, .0011, .035), -9))


@sound('draw_smg', 'waffen_mechanik', 3, -29.5)
def draw_smg(r, i):
    a = jit(r, .30, .06)
    return seq(.62, (0, cloth(r, .28, 400, 4000, 3), 0), (.12, grip(r, 175), -3), (.12, rattle(r, .18, 16), -10),
               (a, scrape(r, .06, 1900, 6500, 75), -8), (a + .065, clack(r, 1900, .040, .2, 280, -8), -1), (a + .07, box_ring(r, .2, .0012, .045), -8))


@sound('draw_rifle', 'waffen_mechanik', 3, -29)
def draw_rifle(r, i):
    a = jit(r, .34, .06)
    return seq(.75, (0, cloth(r, .34, 300, 3600, 3), 0), (.13, grip(r, 150), -1), (.11, rattle(r, .24, 20, (1200, 5500), (.01, .05)), -9),
               (a, scrape(r, .075, 1500, 5600, 62), -7), (a + .08, clack(r, 1450, .055, .24, 220, -5), 0), (a + .085, spring(r, 1700, .16), -13),
               (a + .09, box_ring(r, .24, .0013, .06), -8))


@sound('draw_shotgun', 'waffen_mechanik', 2, -29)
def draw_shotgun(r, i):
    return seq(.75, (0, cloth(r, .34, 280, 3200, 3), 0), (.15, grip(r, 135), 0), (.14, rattle(r, .22, 14, (900, 4200), (.012, .05)), -9),
               (jit(r, .36, .06), clack(r, 1050, .055, .32, 170, -3), -2), (.42, box_ring(r, .3, .0016, .06), -9))


@sound('draw_sniper', 'waffen_mechanik', 2, -28.5)
def draw_sniper(r, i):
    return seq(.9, (0, cloth(r, .42, 260, 3200, 4), 0), (.17, grip(r, 120), 1), (.15, rattle(r, .32, 20, (900, 5000), (.012, .06)), -9),
               (jit(r, .40, .05), scrape(r, .07, 1300, 5000, 50), -8), (jit(r, .49, .04), clack(r, 1200, .07, .26, 160, -3), -1), (.53, spring(r, 1350, .2), -15))


@sound('draw_grenade', 'waffen_mechanik', 2, -31)
def draw_grenade(r, i):
    can = tube(.10, .058, .0016, count=3, rings=3)
    return seq(.45, (0, cloth(r, .24, 700, 6500, 2), 1), (.13, grip(r, 230), -4), (jit(r, .20, .08), strike(n_(.12), can, damp_t60(can, .06, .02), r, .3), -5),
               (.22, rattle(r, .12, 10, (3000, 8500), (.01, .04)), -10))


@sound('draw_bomb', 'waffen_mechanik', 1, -29)
def draw_bomb(r, i):
    f, *_ = plate(.34, .24, .002, c=2300, count=30)
    n = n_(.09)
    chirp = np.sin(2 * np.pi * 1870 * t_(n)) * np.sin(np.linspace(0, np.pi, n)) ** .5
    return seq(.8, (0, cloth(r, .3, 260, 3000, 2), 0), (.17, grip(r, 110), 2), (.20, strike(n_(.25), f, damp_t60(f, .09, .02), r, .8, -3), 0),
               (.24, rattle(r, .2, 12, (1500, 5000)), -9), (.52, chirp * .3, -9))


# ---------------------------------------------------------------- Leerschuss, Zoom
@sound('dry_pistol', 'waffen_mechanik', 3, -31)
def dry_pistol(r, i):
    return seq(.16, (0, snap(r, 2900, .020, .12, 420), 0), (.012, snap(r, 1900, .018, .2, 380), -7))


@sound('dry_rifle', 'waffen_mechanik', 3, -30)
def dry_rifle(r, i):
    return seq(.2, (0, clack(r, 2100, .030, .16, 300, -9), 0), (.014, box_ring(r, .2, .0012, .04), -8), (.05, spring(r, 2100, .08), -18))


@sound('zoom_in', 'waffen_mechanik', 1, -36)
def zoom_in(r, i):
    return seq(.2, (0, snap(r, 3600, .014, .1, 700), -3), (.02, scrape(r, .07, 2500, 8000, 160), -8), (.088, snap(r, 4300, .016, .1, 800), 0))


@sound('zoom_out', 'waffen_mechanik', 1, -37)
def zoom_out(r, i):
    return seq(.16, (0, scrape(r, .05, 2200, 7000, 150), -8), (.055, snap(r, 3000, .015, .13, 650), 0))


# ---------------------------------------------------------------- Magazin
def mag_out(r, f0, size, wall, low, heavy):
    d = .06 + .05 * heavy
    return seq(.34 + .1 * heavy, (0, snap(r, f0 * 1.5, .022, .14, low * 1.6), -4), (.022, scrape(r, d, 1500, 5600, 85), -4),
               (.022 + d, box_ring(r, size, wall, .05 + .03 * heavy, .22, .45), 0), (.026 + d, grip(r, low), -6), (.05 + d, rattle(r, .09, 7, (1800, 5200)), -14))


def mag_in(r, f0, size, wall, low, heavy):
    d = .07 + .05 * heavy
    k = jit(r, .011, .2)
    return seq(.40 + .1 * heavy, (0, box_ring(r, size, wall, .035, .15, .5), -7), (.012, scrape(r, d, 1300, 5200, 95), -3),
               (.012 + d, clack(r, f0, .036 + .02 * heavy, .22, low, -4), 0), (.012 + d + k, clack(r, f0 * 1.32, .03, .16, low * 1.3, -8), -3),
               (.014 + d, grip(r, low * .8), 0), (.016 + d, box_ring(r, size, wall, .05, .2, .4), -6))


MAGS = {  # Grundton, Kastengröße, Blechstärke, tiefer Anteil, Schwere 0..1
    'pistol': (2400, .13, .0010, 260, 0.0), 'smg': (2050, .19, .0011, 230, .3),
    'rifle': (1500, .22, .0010, 185, .7), 'sniper': (1250, .16, .0016, 160, 1.0),
}
for _k, _a in MAGS.items():
    sound(f'magout_{_k}', 'waffen_mechanik', 2, -30 + _a[4], note=f'Magazin raus: {_k}')(lambda r, i, a=_a: mag_out(r, *a))
    sound(f'magin_{_k}', 'waffen_mechanik', 2, -28 + _a[4], note=f'Magazin rein: {_k}')(lambda r, i, a=_a: mag_in(r, *a))


# ---------------------------------------------------------------- Verschluss
def bolt(r, f0, low, pull, heavy, spr):
    """Zurückziehen, Anschlag, loslassen, nach vorn schlagen."""
    rel = .03 + pull + .05 + .02 * r.uniform()
    return seq(rel + .28, (0, snap(r, f0 * 1.4, .018, .16, low * 1.5), -10), (.006, scrape(r, pull, 1400, 5400, 75), -5), (.01, spring(r, spr, pull + .08), -17),
               (.008 + pull, clack(r, f0 * .92, .035 + .02 * heavy, .26, low, -5), -3),
               (rel, scrape(r, .022, 1800, 6500, 120), -8), (rel + .018, clack(r, f0, .050 + .03 * heavy, .18, low * .9, -2), 1), (rel + .02, spring(r, spr * 1.2, .16), -15))


BOLTS = {'pistol': (2250, 250, .055, 0, 2300), 'smg': (1800, 220, .065, .3, 2000), 'rifle': (1380, 170, .085, .8, 1600), 'shotgun': (1150, 150, .080, 1, 1350)}
for _k, _a in BOLTS.items():
    sound(f'bolt_{_k}', 'waffen_mechanik', 2, -27.5, note=f'Verschluss: {_k}')(lambda r, i, a=_a: bolt(r, *a))


def bolt_action(r, f0, low, gap):
    """Repetieren von Hand: Hebel hoch, zurück, vor, Hebel runter."""
    t1, t2, t3 = gap, gap * 2.55, gap * 3.7
    return seq(t3 + .32, (0, clack(r, f0 * 1.15, .030, .2, low * 1.3, -7), -3), (.02, scrape(r, gap * .55, 1500, 5200, 60), -12),
               (t1, scrape(r, gap * .8, 1200, 5000, 48), -3), (t1 + gap * .8, clack(r, f0 * .9, .055, .28, low, -3), 0), (t1 + gap * .82, spring(r, 1500, .14), -17),
               (t2, scrape(r, gap * .75, 1400, 5600, 58), -4), (t2 + gap * .78, clack(r, f0, .045, .2, low, -4), -1),
               (t3, clack(r, f0 * 1.3, .040, .18, low * 1.2, -5), 1), (t3 + .006, grip(r, low * .8), -5))


sound('cycle_sniper', 'waffen_mechanik', 2, -27, note='Repetieren leichtes Scharfschützengewehr')(lambda r, i: bolt_action(r, 1650, 200, jit(r, .165, .04)))
sound('cycle_heavy', 'waffen_mechanik', 2, -26, note='Repetieren Hochregal .338')(lambda r, i: bolt_action(r, 1150, 135, jit(r, .205, .04)))


@sound('pump', 'waffen_mechanik', 3, -25)
def pump(r, i):
    a, b = jit(r, .11, .05), jit(r, .235, .04)
    hull = strike(n_(.14), [820, 1490, 2350, 3500], [.03, .02, .015, .01], r, .5)
    return seq(.52, (0, scrape(r, a, 900, 4200, 44), -3), (a, clack(r, 1050, .060, .32, 165, 0), 0), (a + .01, hull, -12),
               (b - .075, scrape(r, .075, 1100, 4800, 55), -4), (b, clack(r, 1280, .055, .24, 150, 1), 2), (b + .004, box_ring(r, .28, .0018, .07), -5))


@sound('shell_load', 'waffen_mechanik', 4, -29)
def shell_load(r, i):
    a = jit(r, .075, .12)
    hull = strike(n_(.1), jit(r, 1, .04) * np.array([740, 1310, 2200, 3300]), [.030, .02, .015, .01], r, .6)
    return seq(.32, (0, hull, -4), (.008, scrape(r, a, 900, 3800, 70), -4), (a + .01, clack(r, 1900, .028, .2, 260, -7), 0), (a + .034, snap(r, 2700, .022), -4),
               (a + .012, spring(r, 1200, .1), -16))


# ---------------------------------------------------------------- Hülsen
def casing(r, ring, t60, surface, dull=0.0, first=.0):
    """Hülse springt und kullert: Klingen der Hülse, bei Metallboden dazu der Boden selbst."""
    n = n_(.85)
    x = np.zeros(n)
    ring = np.asarray(ring) * (1 + .02 * r.standard_normal())
    t, gap, lvl = first, jit(r, .135, .15), 1.0
    floor, *_ = plate(.9, .6, .005, count=400)
    floor = r.permutation(floor[floor > 260])[:110]
    for k in range(r.integers(4, 6)):
        ms = (.09 + .25 * dull) * r.uniform(.8, 1.4)
        h = strike(n_(.3), ring, t60 * r.uniform(.7, 1.1), r, ms, 0, .9)
        put(x, h, t, lvl)
        put(x, tfnoise(.02, r, [(500, -16), (2500, -3), (7000, 0), (15000, -6)], .008), t, lvl * .35 * (1 - .5 * dull))
        if surface == 'metal':
            put(x, strike(n_(.35), floor, damp_t60(floor, .15, .05), r, .18, -.8), t, lvl * .42)
        else:
            put(x, drop(n_(.03), 900, 500, .003, .012), t, lvl * .25)
        t += gap
        gap *= r.uniform(.5, .68)
        lvl *= r.uniform(.42, .62)
    m = r.integers(5, 10)                 # Ausrollen
    tt = t + np.cumsum(r.uniform(.008, .022, m))
    for u in tt:
        put(x, strike(n_(.08), ring, t60 * .5, r, .12), min(u, .75), lvl * r.uniform(.3, .8))
    return x


CASES = {'pistol': ([6900, 9700, 13100, 5200], .085, 0), 'rifle': ([4700, 6600, 8900, 3400, 11800], .13, 0), 'shot': ([1350, 2450, 3900, 6100], .020, 1.0)}
for _k, (_f, _t, _d) in CASES.items():
    for _s in ('concrete', 'metal'):
        sound(f'shell_{_k}_{_s}', 'waffen_mechanik', 3, -37, kbps=56, note='Hülse fällt')(lambda r, i, f=_f, t=_t, d=_d, s=_s: casing(r, f, t, s, d))


# ---------------------------------------------------------------- Cuttermesser
def ratchet(r, count, t0, dt, f0=3100):
    """Klinge rastet beim Schieben ein: Folge kurzer Klicks, die schneller werden."""
    x = np.zeros(n_(.45))
    t = t0
    for k in range(count):
        put(x, snap(r, f0 * (1 + .02 * k), .010, .1, 900), t, .55 + .45 * k / count)
        t += dt * (1 - .05 * k) * r.uniform(.9, 1.1)
    return x, t


@sound('draw_knife', 'messer', 3, -31)
def draw_knife(r, i):
    clicks, end = ratchet(r, 7, .07, .021)
    blade = strike(n_(.25), jit(r, 1, .02) * np.array([3350, 5200, 7900, 10900]), [.13, .10, .07, .04], r, .12)
    return seq(.5, (0, cloth(r, .1, 600, 5000, 1), -2), (0, clicks, 0), (.07, scrape(r, end - .07, 3000, 9500, 200), -10), (end, snap(r, 3600, .016), 1), (end + .002, blade, -12))


def swish(r, dur, lo, mid, hi, q=1.1, bright=0.0):
    """Hieb durch die Luft: Rauschen, dessen Tonlage mit der Geschwindigkeit steigt und fällt."""
    n = n_(dur)
    t = np.linspace(0, 1, n)
    c = r.uniform(.42, .55)
    v = np.where(t < c, np.sin(np.pi / 2 * t / c) ** 2, np.abs(np.cos(np.pi / 2 * (t - c) / (1 - c))) ** 1.6)
    f = np.where(t < c, lo + (mid - lo) * v, hi + (mid - hi) * v)
    x = sweep(pinkish(n, r), f, q) + .5 * sweep(pinkish(n, r), f * 2.3, 1.6) + bright * hp(r.standard_normal(n), 6000) * .25 * v
    flut = 1 + .25 * lp(r.standard_normal(n), 90, 2) / .05 * .3
    return x * v ** 1.5 * flut * .6


def pinkish(n, r):
    m = next_fast_len(n + 512)
    X = rfft(r.standard_normal(m)) / np.sqrt(np.maximum(rfftfreq(m, 1 / SR), 30) / 1000)
    return irfft(X, m)[:n]


@sound('knife_light', 'messer', 4, -31)
def knife_light(r, i):
    return seq(.24, (0, swish(r, jit(r, .15, .08), 700, jit(r, 2300, .08), 900, 1.2, .5), 0), (.01, cloth(r, .1, 300, 2500, 1), -9))


@sound('knife_heavy', 'messer', 3, -29)
def knife_heavy(r, i):
    d = jit(r, .23, .06)
    return seq(.36, (0, cloth(r, .16, 250, 2400, 1), -4), (.03, swish(r, d, 420, jit(r, 1650, .08), 500, 1.1, .3), 0), (.06, swish(r, d * .7, 900, 3100, 1200, 1.6), -9))


@sound('knife_cardboard', 'messer', 3, -25, sharp=True)
def knife_cardboard(r, i):
    n = n_(.28)
    rip = grains(.28, r, 640, lambda u: .24 * u ** 1.5, (900, 7500), (.0006, .004), 1.3) * decay(n, .55)
    x = rip * 1.6 + .8 * tfnoise(.28, r, [(150, -8), (600, 0), (2500, 2), (7000, -5), (14000, -16)], [(200, .10), (2000, .13), (9000, .08)])
    x += 1.5 * drop(n, 230, 120, .012, .075, .0006)
    return x


@sound('knife_metal', 'messer', 3, -25, sharp=True)
def knife_metal(r, i):
    n = n_(.42)
    blade = jit(r, 1, .02) * np.array([3300, 5150, 7700, 10800])
    f, *_ = plate(.6, .4, .002, count=60)
    x = strike(n, blade, [.30, .22, .15, .08], r, .08) + .7 * strike(n, f[f > 300], damp_t60(f[f > 300], .16, .05), r, .15, -1.5)
    put(x, scrape(r, .13, 3200, 11000, 260, 3.0, decay(n_(.13), .16)), .001, .9)
    return x + .5 * tfnoise(.42, r, [(800, -10), (4000, 0), (12000, 0)], .012)


@sound('knife_body', 'messer', 3, -24, sharp=True)
def knife_body(r, i):
    n = n_(.26)
    x = 1.7 * drop(n, 190, 85, .014, .10, .0006)
    x += tfnoise(.26, r, [(100, -4), (300, 1), (800, 0), (2200, -3), (6000, -10)], [(150, .09), (1000, .055), (6000, .025)])
    cut = sweep(pinkish(n_(.09), r), np.linspace(4200, 1500, n_(.09)), 1.2) * np.sin(np.linspace(0, np.pi, n_(.09)))
    put(x, cut, .006, .8)
    return sat(x, 4)
