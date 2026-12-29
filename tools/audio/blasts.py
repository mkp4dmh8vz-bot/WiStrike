"""Granaten und Bombe: Explosionen, Blendung, Rauch, Feuer, Legen, Piepen, Entschärfen."""
from synth import *
from registry import sound
from handling import box_ring, cloth, grip, rattle, scrape, seq, snap, swish
from weapons import clack, far_ir, spring


# ---------------------------------------------------------------- Handhabung
@sound('pin', 'sprengung', 2, -29)
def pin(r, i):
    ring = strike(n_(.30), jit(r, 1, .03) * np.array([4100, 6350, 9200, 12100]), [.20, .14, .09, .05], r, .06)
    return seq(.42, (0, scrape(r, .05, 2600, 8500, 180), -5), (.050, snap(r, 3300, .02, .1, 700), 0), (.052, ring, -5), (.13, rattle(r, .16, 9, (3800, 10500), (.012, .06)), -13))


@sound('throw', 'sprengung', 3, -29)
def throw(r, i):
    lever = strike(n_(.28), jit(r, 1, .03) * np.array([2700, 4350, 6900, 9800]), [.16, .12, .08, .04], r, .06)
    return seq(.42, (0, cloth(r, .20, 300, 3200, 2), 3), (.02, swish(r, .24, 380, 1350, 520, 1.1), -4), (.075, lever, -13))


def can(r, ms, t60=.10):
    """Granatenkörper: kleine Stahldose."""
    f = tube(.115, .060, .0022, count=3, rings=4)
    return strike(n_(.30), f[f < 12000] * r.uniform(.96, 1.04), damp_t60(f[f < 12000], t60, t60 * .5), r, ms, 0, .6)


@sound('bounce_hard', 'sprengung', 3, -25, sharp=True)
def bounce_hard(r, i):
    n = n_(.34)
    return 1.6 * put(np.zeros(n), can(r, .10)) + 1.2 * drop(n, 520, 260, .004, .040, .0002) + .8 * tfnoise(.34, r, [(400, -10), (2000, 0), (6000, 0), (14000, -8)], .014)


@sound('bounce_metal', 'sprengung', 3, -24, sharp=True)
def bounce_metal(r, i):
    n = n_(.48)
    f, *_ = plate(1.1, .8, .005, count=460)
    f = r.permutation(f[f > 170])[:90]
    return 1.2 * put(np.zeros(n), can(r, .08)) + 1.7 * strike(n, f, damp_t60(f, .24, .10), r, .16, -.5) + .8 * drop(n, 320, 180, .005, .06, .0003)


@sound('bounce_wood', 'sprengung', 2, -26, sharp=True)
def bounce_wood(r, i):
    n = n_(.30)
    f = np.concatenate([bar(k, .021, 3700, 6) for k in (.5, .43, .37)])
    f = f[(f > 180) & (f < 8000)]
    return 2.0 * strike(n, f, damp_t60(f, .07, .02), r, .20, -.5) + .5 * put(np.zeros(n), can(r, .16, .05)) + 1.0 * drop(n, 260, 160, .006, .05, .0004)


@sound('bounce_soft', 'sprengung', 2, -29, sharp=True)
def bounce_soft(r, i):
    n = n_(.26)
    return 1.6 * drop(n, 190, 105, .008, .07, .0008) + 1.1 * tfnoise(.26, r, [(150, -2), (500, 1), (1500, -2), (5000, -11)], [(200, .06), (2000, .03)]) + .22 * put(np.zeros(n), can(r, .3, .03))


# ---------------------------------------------------------------- Explosionen
def boom(r, dur, ms, sub, tone, t60, drive, debris=0, tear=1.0):
    """Explosion: Druckwelle, Zerreißen, Feuerball, tiefer Schlag, Trümmer."""
    n = n_(dur)
    t = t_(n)
    x = 6.0 * blast(n, ms, 1.1)
    put(x, blast(n_(.08), ms * 2.2, 1.2), ms * .0021, -2.6)
    x += 2.4 * tfnoise(dur, r, tone, t60, per_oct=4, t60b=[(40, dur * .9), (400, dur * .7), (4000, dur * .35), (14000, dur * .15)], mixb=-24)
    x += tear * 2.4 * put(np.zeros(n), grains(.22, r, 420, lambda u: .20 * u ** 2.0, (900, 9000), (.0008, .006), 1.3))
    f0, f1, tau, d, g = sub
    x += float(db(g + 9)) * drop(n, f0, f1, tau, d, .0015)
    ref = np.sort(np.abs(x[:n_(.05)]))[-n_(.003)]
    y = sat(x / ref, drive, .1)
    y += .35 * hp(blast(n, ms * .5, 1.3), 400, 1)
    if debris:
        d = grains(dur, r, int(debris), lambda u: .10 + (dur * .72) * u ** 1.7, (700, 8000), (.004, .045), 2.2)
        y += .26 * d * env(n, [(0, 0), (.12, .6), (.35, 1), (dur, .12)])
    return hp(y, 24, 2)


@sound('explode_he', 'sprengung', 3, -9.5, sharp=True, kbps=96)
def explode_he(r, i):
    dur = 2.4
    x = boom(r, dur, 3.4, (105, 34, .045, .55, 2), [(30, -12), (70, 0), (160, 4), (400, 5), (1000, 3), (2600, 1), (6000, -3), (14000, -11)],
             [(40, .75), (150, .60), (600, .38), (2500, .20), (9000, .09)], 7, 120)
    er, tail = far_ir(r, 1.9)
    return fade(x + .30 * conv(x, tail, len(x)), 0, .6)


@sound('explode_he_far', 'sprengung', 2, -15, kbps=72)
def explode_he_far(r, i):
    dur = 2.8
    x = boom(r, 1.2, 4.6, (92, 34, .04, .40, 1), [(30, -12), (70, 0), (160, 4), (400, 4), (1000, 0), (2600, -5), (6000, -12)], [(40, .55), (150, .42), (600, .24), (2500, .12)], 4, 0, .5)
    x = lp(lp(x, 2600, 1), 5200, 2)
    er, tail = far_ir(r, 2.6)
    n = n_(dur)
    return fade(conv(x, er, n) * .9 + conv(x, tail, n) * .55, .0004, .8)


@sound('explode_flash', 'sprengung', 2, -10.5, sharp=True, kbps=96)
def explode_flash(r, i):
    """Blendgranate: heller, harter Knall mit metallischem Nachklang."""
    dur = 1.5
    n = n_(dur)
    x = boom(r, dur, 1.15, (170, 62, .020, .20, -4), [(40, -18), (120, -6), (300, 0), (900, 4), (2600, 6), (6000, 4), (14000, -3)],
             [(60, .22), (300, .19), (1200, .14), (4000, .10), (12000, .055)], 7, 0, 1.2)
    x += .5 * strike(n, jit(r, 1, .03) * np.array([1850, 2740, 4080, 6100, 8800]), [.40, .32, .22, .14, .08], r, .06)
    er, tail = far_ir(r, 1.3, 1.6)
    return fade(x + .24 * conv(x, tail, n), 0, .4)


@sound('flash_ring', 'sprengung', 1, -27, kbps=64)
def flash_ring(r, i):
    """Pfeifen im Ohr: mehrere eng liegende Töne mit Schwebung und etwas Rauschen, klingt langsam ab."""
    dur = 4.6
    n = n_(dur)
    t = t_(n)
    x = np.zeros(n)
    for f, a, d in ((3180, 1, 4.6), (3197, .8, 4.2), (4260, .5, 3.4), (4281, .4, 3.2), (6350, .28, 2.4), (2110, .22, 2.0)):
        x += a * np.sin(2 * np.pi * f * t + r.uniform(0, 6) + .35 * np.sin(2 * np.pi * r.uniform(.3, .9) * t)) * decay(n, d * 1.5)
    x += .9 * sweep(r.standard_normal(n), np.full(n, 3300.0), 9) * decay(n, 3.8)
    x += 1.2 * tfnoise(dur, r, [(60, 4), (200, 0), (800, -14), (4000, -30)], [(100, 3.0), (1000, 1.5)])
    return fade(x, .012, 1.2)


# ---------------------------------------------------------------- Rauch und Feuer
@sound('smoke_pop', 'sprengung', 2, -20, sharp=True)
def smoke_pop(r, i):
    n = n_(1.1)
    x = 2.2 * blast(n, 1.0) + 1.6 * drop(n, 260, 110, .010, .10, .0004)
    x += 1.2 * tfnoise(1.1, r, [(200, -8), (700, 0), (2200, 2), (6000, 1), (14000, -6)], [(300, .09), (3000, .05)])
    hiss = tfnoise(1.1, r, [(300, -18), (1200, -4), (3500, 2), (8000, 2), (15000, -4)], 6.0, attack=.08)
    return fade(x + .75 * hiss * env(n, [(0, .2), (.06, 1), (.5, .8), (1.1, .3)]), 0, .3)


def loop_n(sec):
    return n_(sec)


@sound('smoke_loop', 'sprengung', 1, -25, loop=True, kbps=56)
def smoke_loop(r, i):
    n = loop_n(3.2)
    x = ring_noise(n, r, [(200, -24), (800, -9), (2400, 0), (5500, 3), (10000, 1), (16000, -6)])
    jet = ring_noise(n, r, [(900, -30), (2600, -4), (3300, 6), (4200, -4), (9000, -26)])
    puff = ring_noise(n, r, [(80, -4), (200, 2), (600, 0), (1500, -10), (4000, -26)])
    return x * (1 + .28 * ring_lfo(n, r, 2, 14)) + .5 * jet * (1 + .4 * ring_lfo(n, r, 1, 7)) + .45 * puff * (1 + .7 * ring_lfo(n, r, .5, 5))


@sound('fire_start', 'sprengung', 2, -17, sharp=True, kbps=80)
def fire_start(r, i):
    """Flasche zerbricht, dann zieht die Flamme mit einem tiefen Wusch auf."""
    dur = 1.7
    n = n_(dur)
    x = np.zeros(n)
    x += 1.4 * tfnoise(dur, r, [(500, -14), (2500, 0), (7000, 4), (14000, 0)], [(1000, .04), (7000, .03)])
    for _ in range(24):
        q = r.uniform(2600, 9000) * np.array([1, 1.61, 2.27])
        put(x, strike(n_(.12), q, r.uniform(.03, .09), r, .04), .22 * r.uniform() ** 1.6, r.uniform(.15, .75))
    w = tfnoise(dur, r, [(40, 0), (90, 6), (220, 4), (600, -2), (2000, -10), (7000, -18)], 8.0)
    x += 2.6 * w * env(n, [(0, 0), (.05, .15), (.20, 1), (.42, .62), (1.0, .28), (dur, 0)])
    x += 1.5 * drop(n, 120, 46, .08, .55, .05)
    x += 1.2 * grains(dur, r, 160, lambda u: .12 + 1.35 * u, (1200, 6500), (.001, .008), 2.0)
    return fade(x, 0, .3)


@sound('fire_loop', 'sprengung', 1, -22, loop=True, kbps=72)
def fire_loop(r, i):
    n = loop_n(5.0)
    roar = ring_noise(n, r, [(40, -6), (90, 2), (220, 2), (600, -3), (1800, -10), (6000, -20)])
    x = roar * (1 + .38 * ring_lfo(n, r, .6, 3) + .30 * ring_lfo(n, r, 4, 12))
    x += .22 * ring_noise(n, r, [(700, -14), (2500, 0), (7000, 2), (14000, -5)]) * (1 + .6 * ring_lfo(n, r, 2, 11))
    c = np.zeros(n)
    for _ in range(300):                  # Knistern: wenige laute, viele leise Knacke, oft in kleinen Gruppen
        t, a = r.uniform(0, n / SR), .10 + 1.4 * r.uniform() ** 6
        for _k in range(1 + int(r.uniform() < .3) * r.integers(1, 5)):
            f = np.exp(r.uniform(np.log(900), np.log(6800)))
            put_ring(c, strike(n_(.03), [f, f * 1.7], r.uniform(.002, .012), r, .06), t, a)
            t += r.uniform(.004, .03)
    return x + 1.5 * c


# ---------------------------------------------------------------- Bombe
def key_tone(f, dur, r=None, click=True):
    """Tastenton: Rechteckton durch einen kleinen Lautsprecher, dazu der Tastenklick."""
    n = n_(dur)
    t = t_(n)
    x = sum(np.sin(2 * np.pi * f * k * t) / k for k in (1, 3, 5)) * .7 + .18 * np.sin(2 * np.pi * f * 1.5 * t)
    x = bp(x, 700, 6500, 1) * env(n, [(0, 0), (.0025, 1), (dur - .012, .85), (dur, 0)])
    y = np.zeros(n + n_(.05))
    put(y, x, .004)
    if click and r is not None:
        put(y, snap(r, 2600, .012, .12, 600), 0, .8)
    return y


@sound('bomb_plant', 'sprengung', 1, -25, kbps=72)
def bomb_plant(r, i):
    """Legen (3,2 s): Koffer absetzen, sieben Tasten, Riegel."""
    x = np.zeros(n_(3.2))
    put(x, grip(r, 120), .02, 1.0)
    put(x, box_ring(r, .34, .002, .08), .03, .7)
    put(x, scrape(r, .12, 1500, 5500, 60), .16, 1.4)
    put(x, clack(r, 1700, .04, .2, 260), .30, .55)
    tones = [1319, 1568, 1319, 1760, 1568, 2093, 1760]
    for t, f in zip([.62, .92, 1.20, 1.52, 1.80, 2.06, 2.38], tones):
        put(x, key_tone(f, .085, r), t, .55)
    put(x, clack(r, 1350, .05, .24, 200), 2.72, .7)
    put(x, cloth(r, .3, 300, 3000, 2), 2.7, 1.5)
    put(x, snap(r, 2400, .03), 2.95, .5)
    return x


@sound('bomb_armed', 'sprengung', 1, -19, kbps=72)
def bomb_armed(r, i):
    x = np.zeros(n_(1.1))
    put(x, clack(r, 1150, .07, .3, 150, -2), 0, 1.0)
    for k, f in enumerate((1568, 2093, 2637)):
        put(x, key_tone(f, .10, r, False), .10 + .115 * k, .75)
    put(x, key_tone(2637, .26, r, False), .47, .8)
    return x


@sound('bomb_beep', 'sprengung', 1, -18, sharp=True, kbps=72)
def bomb_beep(r, i):
    """Piepen der gelegten Bombe: kurz, durchdringend, gut zu orten (Oberton und Klick)."""
    n = n_(.16)
    t = t_(n)
    f = 2350
    x = np.sin(2 * np.pi * f * t) + .40 * np.sin(2 * np.pi * 2 * f * t + .4) + .24 * np.sin(2 * np.pi * 3 * f * t)
    x *= env(n, [(0, 0), (.0012, 1), (.055, .9), (.075, .10), (.16, 0)])
    return x + .5 * tfnoise(.16, r, [(800, -8), (3000, 0), (9000, 0)], .010) + .5 * drop(n, 700, 420, .004, .03, .0003)


@sound('defuse_loop', 'sprengung', 1, -27, loop=True, kbps=64)
def defuse_loop(r, i):
    """Entschärfen: Schrauben, Zange, Drähte, leise Prüftöne."""
    n = loop_n(5.0)
    x = np.zeros(n)
    t = .1
    while t < 4.6:
        if r.uniform() < .45:             # Ratsche
            for k in range(r.integers(5, 10)):
                put_ring(x, snap(r, 3000 + 60 * k, .010, .1, 800), t, .45)
                t += r.uniform(.028, .045)
        elif r.uniform() < .5:            # Zange schneidet
            put_ring(x, clack(r, 2500, .03, .12, 500, -10), t, .8)
            put_ring(x, spring(r, 2600, .08), t + .01, .25)
            t += .1
        else:                             # Draht und Verkleidung
            put_ring(x, scrape(r, .14, 2200, 7500, 80), t, 1.3)
            t += .15
        t += r.uniform(.10, .30)
    for u in (.9, 2.6, 4.1):
        put_ring(x, key_tone(1976, .05, r, False), u, .16)
    put_ring(x, cloth(r, .7, 400, 3500, 3), 1.4, .8)
    put_ring(x, cloth(r, .6, 400, 3500, 3), 3.5, .8)
    return x


@sound('bomb_defused', 'sprengung', 1, -18, kbps=72)
def bomb_defused(r, i):
    """Entschärft: Riegel fällt, Strom fährt herunter, zwei ruhige Töne."""
    dur = 1.9
    n = n_(dur)
    x = np.zeros(n)
    put(x, clack(r, 1500, .06, .22, 180, -2), 0, 1.0)
    m = n_(.75)
    f = np.geomspace(1500, 90, m)
    whine = np.sin(2 * np.pi * np.cumsum(f) / SR) + .35 * np.sin(4 * np.pi * np.cumsum(f) / SR)
    put(x, whine * env(m, [(0, 0), (.03, .8), (.75, 0)]), .06, .45)
    for k, q in enumerate((1047, 1568)):
        put(x, modes(n_(1.0), [q, q * 2, q * 3.01], [.9, .5, .25], [1, .25, .1]), .62 + .16 * k, .55)
    return fade(x, 0, .3)


@sound('explode_bomb', 'sprengung', 1, -8, sharp=True, kbps=96)
def explode_bomb(r, i):
    """Die große Explosion: Schlag, zweite Welle, Halle ächzt, Trümmer regnen."""
    dur = 5.5
    n = n_(dur)
    x = boom(r, dur, 7.5, (92, 24, .09, 1.5, 5), [(26, 0), (60, 5), (140, 6), (350, 5), (900, 3), (2400, 0), (6000, -4), (14000, -12)],
             [(30, 2.2), (120, 1.7), (500, 1.0), (2000, .50), (9000, .18)], 9, 420)
    second = boom(r, 2.5, 5.0, (80, 28, .06, .8, 3), [(40, 0), (140, 5), (500, 3), (2000, 0), (8000, -10)], [(40, 1.0), (500, .5), (5000, .15)], 7)
    put(x, lp(second, 3000, 1), .135, .55)
    f, *_ = plate(4.5, 2.6, .006, count=900)
    f = r.permutation(f[(f > 45) & (f < 1500)])[:70]
    groan = strike(n, f, damp_t60(f, 2.6, .5), r, 2.0, -3)
    put(x, groan * env(n, [(0, 0), (.25, 1), (3, .5), (dur, 0)]), .05, .5)
    er, tail = far_ir(r, 3.2)
    return fade(x + .30 * conv(x, tail, n), 0, 1.6)


@sound('bomb_rumble', 'sprengung', 1, -17, kbps=96)
def bomb_rumble(r, i):
    """Nachbeben rundherum (Stereo): Grollen, klappernde Regale, rieselnder Staub."""
    dur = 6.0
    n = n_(dur)
    out = np.zeros((n, 2))
    e = env(n, [(0, 0), (.08, 1), (.7, .8), (2.5, .35), (dur, 0)])
    for c in (0, 1):
        x = 1.0 * tfnoise(dur, r, [(26, 4), (60, 6), (140, 2), (400, -6), (1500, -16), (6000, -26)], [(30, 7), (300, 4), (3000, 2.5)]) * (1 + .5 * lp(r.standard_normal(n), 9, 2) / .02 * .3) * e
        for _ in range(60):
            f = r.uniform(240, 2600) * np.array([1, 1.52, 2.31, 3.4])
            put(x, strike(n_(.35), f, r.uniform(.05, .30), r, .3), .25 + 4.6 * r.uniform() ** 1.5, .30 * r.uniform() ** 1.6)
        x += .10 * tfnoise(dur, r, [(1200, -20), (4000, 0), (9000, 2), (15000, -4)], 6.0, attack=1.2) * env(n, [(0, 0), (.6, 1), (3, .7), (dur, 0)])
        out[:, c] = x
    return out


@sound('crush', 'sprengung', 1, -15, sharp=True)
def crush(r, i):
    """Von der Anlage erfasst: schwerer dumpfer Schlag, Blech und Gestell geben nach."""
    n = n_(1.1)
    f, *_ = plate(1.4, .9, .003, count=500)
    f = r.permutation(f[f > 90])[:100]
    x = 2.6 * drop(n, 120, 42, .025, .32, .0008) + 1.5 * strike(n, f, damp_t60(f, .55, .12), r, .5, -1.5)
    x += 1.6 * tfnoise(1.1, r, [(80, 0), (300, 2), (1200, 0), (4000, -6), (12000, -16)], [(100, .30), (1000, .14), (6000, .05)])
    put(x, clack(r, 700, .16, .5, 110, 0), .16, 1.0)
    put(x, clack(r, 900, .12, .4, 140, -2), .31, .6)
    return sat(unit(x), 5)
