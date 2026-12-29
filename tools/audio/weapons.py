"""Waffenklänge: Schüsse nah und fern, Mechanik, Hülsen, Messer.

Ein Schuss besteht aus: Druckwelle, hellem Riss, gefärbtem Rauschkörper, tiefem Schlag, Sättigung,
Verschlussbewegung (Zeiten aus der Feuerrate) und einem Hallenecho.
Die Tabelle GUNS gibt jeder Waffe ihren eigenen Charakter.
"""
from synth import *
from registry import sound

# T: Dauer der Druckphase in ms (großes Kaliber = länger = tiefer), crack: Pegel des Risses,
# body: Klangfarbe des Rauschkörpers, dec: Abklingzeiten in s, form: Klangfärbung (Hz, Güte, dB),
# thump: tiefer Schlag (von Hz, auf Hz, Zeitkonstante, Abklingzeit, Pegel), drive: Sättigung in dB,
# mech: Verschluss (zurück ms, vor ms, Grundton Hz, Pegel dB, Art), tail: Hallanteil dB, room: Nachhall in s
GUNS = {
    'kp9': dict(dur=0.75, T=0.34, blast=12, crack=1, crackf=5200, rpm=400, sup=0.0, farlp=3300, far=1.5,
        body=[(40, -30), (120, -12), (250, -4), (600, 1), (1200, 3), (2600, 2), (5200, -1), (11000, -7), (18000, -16)],
        dec=[(60, .10), (250, .085), (1000, .062), (4000, .040), (12000, .022)], form=[(760, 1.6, 5), (1650, 2.2, 4), (3300, 2.0, 3), (420, 1.2, -3)],
        thump=(230, 98, .012, .085, -5), drive=8, mech=(24, 58, 2350, -17, 'polymer'), tail=-13, room=.8),
    'wp45': dict(dur=0.6, T=0.9, blast=-3, crack=-22, crackf=3500, rpm=352, sup=0.0, farlp=1500, far=0.8, silenced=True,
        body=[(40, -30), (110, -10), (220, -1), (480, 3), (900, 2), (1800, -2), (3500, -9), (7000, -17), (14000, -28)],
        dec=[(60, .11), (250, .095), (1000, .075), (4000, .055), (12000, .04)], form=[(330, 1.3, 4), (1100, 2.0, 3), (620, 1.5, -3)],
        thump=(170, 82, .018, .10, -4), drive=3, mech=(21, 60, 1750, -5, 'steel'), tail=-17, room=.6),
    'komp357': dict(dur=0.8, T=0.40, blast=13, crack=3, crackf=6500, rpm=400, sup=0.6, farlp=3900, far=1.6,
        body=[(40, -30), (110, -10), (230, -4), (500, -1), (1000, 2), (2400, 4), (5000, 2), (11000, -4), (18000, -13)],
        dec=[(60, .11), (250, .09), (1000, .07), (4000, .050), (12000, .028)], form=[(980, 2.0, 5), (2350, 2.6, 6), (560, 1.4, -4), (4800, 2.5, 3)],
        thump=(200, 84, .013, .10, -4), drive=10, mech=(23, 56, 2900, -17, 'polymer'), tail=-12, room=.9),
    'stapler50': dict(dur=1.35, T=0.95, blast=14, crack=1, crackf=4200, rpm=267, sup=0.5, farlp=2600, far=2.3,
        body=[(35, -20), (80, -3), (170, 3), (380, 5), (800, 2), (1600, 1), (3500, -1), (8000, -6), (16000, -15)],
        dec=[(50, .28), (200, .22), (700, .16), (2500, .10), (12000, .04)], form=[(210, 1.2, 4), (460, 1.8, 6), (1150, 2.4, 5), (780, 1.4, -4)],
        thump=(150, 47, .030, .24, 2), drive=11, mech=(36, 92, 1500, -15, 'heavy'), tail=-9, room=1.3),
    'rolli10': dict(dur=0.62, T=0.46, blast=9, crack=-1, crackf=5200, rpm=800, sup=0.0, farlp=3000, far=1.3,
        body=[(40, -30), (100, -12), (220, -2), (520, 4), (1100, 3), (2300, 1), (4800, 0), (10000, -5), (18000, -14)],
        dec=[(60, .08), (250, .07), (1000, .055), (4000, .040), (12000, .024)], form=[(600, 2.2, 7), (1900, 3.0, 5), (3700, 3.0, 5), (1100, 1.5, -4)],
        thump=(180, 88, .012, .07, -4), drive=9, mech=(16, 50, 1650, -10, 'openbolt'), tail=-15, room=.7),
    'takt7': dict(dur=0.6, T=0.33, blast=10, crack=1, crackf=6000, rpm=750, sup=0.4, farlp=3600, far=1.3,
        body=[(40, -34), (100, -16), (220, -7), (520, -1), (1200, 5), (2500, 3), (5000, 0), (10000, -4), (18000, -12)],
        dec=[(60, .07), (250, .06), (1000, .052), (4000, .036), (12000, .020)], form=[(1320, 2.4, 6), (2900, 2.4, 4), (740, 1.6, -4), (260, 1.2, 2)],
        thump=(215, 104, .010, .06, -7), drive=7, mech=(27, 66, 2500, -16, 'polymer'), tail=-15, room=.7),
    'durchlauf50': dict(dur=0.52, T=0.24, blast=8, crack=4, crackf=8000, rpm=857, sup=0.7, farlp=4600, far=1.2,
        body=[(40, -40), (100, -20), (220, -11), (520, -6), (1200, 0), (2500, 4), (5000, 5), (10000, 2), (18000, -7)],
        dec=[(60, .06), (250, .05), (1000, .042), (4000, .034), (12000, .024)], form=[(1750, 2.4, 4), (4300, 2.2, 5), (8200, 2.5, 3), (900, 1.5, -3)],
        thump=(260, 128, .008, .05, -10), drive=6, mech=(24, 59, 3300, -15, 'polymer'), tail=-17, room=.6),
    'knacker': dict(dur=1.5, T=1.45, blast=11, crack=-3, crackf=3600, rpm=68, sup=0.0, farlp=2000, far=2.4,
        body=[(35, -16), (80, 0), (170, 5), (380, 5), (800, 3), (1600, 1), (3500, -2), (8000, -7), (16000, -16)],
        dec=[(50, .34), (200, .29), (700, .22), (2500, .15), (12000, .07)], form=[(240, 1.0, 5), (620, 1.3, 4), (1500, 1.3, 2)],
        thump=(122, 43, .034, .24, 1), drive=9, mech=None, tail=-8, room=1.4),
    'schuett12': dict(dur=1.15, T=1.05, blast=11, crack=-1, crackf=4500, rpm=171, sup=0.0, farlp=2400, far=2.0,
        body=[(35, -20), (80, -4), (170, 2), (380, 4), (800, 5), (1600, 3), (3500, 0), (8000, -5), (16000, -13)],
        dec=[(50, .24), (200, .20), (700, .15), (2500, .11), (12000, .05)], form=[(330, 1.3, 4), (900, 1.5, 5), (2200, 1.8, 4), (560, 1.6, -3)],
        thump=(135, 52, .026, .20, 1), drive=10, mech=(34, 88, 1350, -14, 'heavy'), tail=-10, room=1.1),
    'kr545': dict(dur=0.92, T=0.52, blast=13, crack=3, crackf=6000, rpm=666, sup=0.8, farlp=3500, far=1.7,
        body=[(40, -26), (90, -9), (190, -1), (420, 3), (900, 1), (2000, 3), (4200, 1), (9000, -4), (17000, -13)],
        dec=[(60, .16), (250, .13), (1000, .095), (4000, .060), (12000, .030)], form=[(500, 2.2, 6), (1950, 2.6, 5), (3500, 2.5, 4), (1050, 1.8, -5)],
        thump=(150, 62, .016, .13, -2), drive=11, mech=(31, 74, 1900, -16, 'stamped'), tail=-12, room=1.0),
    'wr223': dict(dur=0.85, T=0.42, blast=13, crack=4, crackf=7500, rpm=666, sup=0.9, farlp=4000, far=1.6,
        body=[(40, -30), (90, -13), (190, -6), (420, -1), (900, 4), (2000, 2), (4200, 4), (9000, 0), (17000, -9)],
        dec=[(60, .13), (250, .10), (1000, .080), (4000, .056), (12000, .032)], form=[(820, 2.6, 7), (1500, 2.4, -4), (4400, 2.2, 5), (2500, 3.0, 3)],
        thump=(175, 76, .013, .10, -4), drive=9, mech=(28, 69, 2700, -15, 'steel'), tail=-13, room=.9),
    'kr762': dict(dur=1.15, T=0.78, blast=14, crack=2, crackf=4600, rpm=600, sup=0.8, farlp=2900, far=2.0,
        body=[(35, -20), (80, -4), (170, 3), (350, 6), (750, 2), (1500, 3), (3200, 1), (7500, -5), (16000, -15)],
        dec=[(50, .24), (200, .19), (700, .13), (2500, .085), (12000, .034)], form=[(350, 1.9, 6), (1300, 2.4, 6), (2700, 2.2, 3), (720, 1.8, -5)],
        thump=(128, 46, .024, .20, 1), drive=13, mech=(36, 83, 1300, -14, 'stamped'), tail=-10, room=1.2),
    'wr556': dict(dur=0.95, T=0.50, blast=14, crack=5, crackf=7000, rpm=666, sup=1.0, farlp=3800, far=1.7,
        body=[(40, -26), (90, -8), (190, -2), (420, 0), (900, 2), (2000, 4), (4200, 2), (9000, -2), (17000, -11)],
        dec=[(60, .15), (250, .115), (1000, .080), (4000, .052), (12000, .030)], form=[(270, 1.6, 4), (1450, 2.4, 5), (3100, 2.6, 5), (600, 1.6, -4)],
        thump=(158, 64, .014, .125, 0), drive=10, mech=(30, 72, 2150, -16, 'buffer'), tail=-12, room=1.0),
    'komm308': dict(dur=1.7, T=0.88, blast=16, crack=6, crackf=5600, rpm=48, sup=1.0, farlp=3200, far=2.6,
        body=[(35, -18), (80, -4), (170, 1), (350, 3), (750, 2), (1500, 2), (3200, 2), (7500, -2), (16000, -11)],
        dec=[(50, .30), (200, .24), (700, .18), (2500, .125), (12000, .06)], form=[(300, 1.4, 3), (1000, 2.0, 4), (2600, 2.2, 4), (560, 1.6, -3)],
        thump=(120, 44, .028, .24, 1), drive=10, mech=None, tail=-8, room=1.6),
    'hochregal338': dict(dur=3.1, T=1.8, blast=16, crack=4, crackf=4400, rpm=41, sup=1.0, farlp=2400, far=3.4,
        body=[(28, -8), (60, 2), (130, 5), (300, 5), (700, 4), (1500, 3), (3200, 2), (7500, -1), (16000, -10)],
        dec=[(35, .60), (120, .46), (500, .32), (2000, .20), (12000, .08)], form=[(160, 1.0, 4), (520, 1.6, 4), (1250, 1.8, 3), (2600, 2.0, 2)],
        thump=(105, 33, .045, .42, 3), drive=12, mech=None, tail=-9, room=2.6),
}


# ---------------------------------------------------------------- Mechanik
def part_modes(r, f0, k=9):
    """Eigenfrequenzen eines kleinen Stahlteils: krumme Verhältnisse, je Waffe leicht anders."""
    ratios = np.array([1, 1.47, 1.93, 2.62, 3.18, 3.96, 4.71, 5.83, 7.1, 8.6])[:k]
    return f0 * ratios * (1 + 0.03 * r.standard_normal(k))


def clack(r, f0, t60=.045, ms=.22, body=240, low=-8, noise=-13, dur=.18):
    """Zwei Metallteile schlagen aufeinander, prallen kurz nach, der Waffenkörper gibt einen tiefen Anteil dazu."""
    n = n_(dur)
    f = part_modes(r, f0)
    x = 1.7 * strike(n, f, damp_t60(f, t60 * 1.3, t60 * .45), r, ms, -1.0, .45)
    put(x, strike(n, f * 1.03, damp_t60(f, t60, t60 * .35), r, ms * 1.3, -1.5, .7), r.uniform(.0016, .0042), r.uniform(.45, .8))
    x += db(noise) * tfnoise(dur, r, [(300, -20), (1500, -3), (4000, 2), (9000, 0), (16000, -8)], [(1000, .016), (6000, .009)])
    x += db(low) * 1.3 * drop(n, body * 1.5, body, .004, .045, .0004)
    return x


def scrape(r, dur, lo=1800, hi=6500, rough=60, level=1.0, shape=None):
    """Reibung: rauer, heller Strich, unregelmäßig wie Haften und Gleiten."""
    n = n_(dur)
    x = tfnoise(dur, r, [(200, -30), (lo * .7, -10), (lo, -3), ((lo * hi) ** .5, 2), (hi, 0), (16000, -14)], 5.0)
    w = bp(r.standard_normal(n + 4000), rough * .6, rough * 3, 1)[4000:]
    e = shape if shape is not None else np.sin(np.linspace(0, np.pi, n)) ** .8
    x = x * np.maximum(.12, 1 + .8 * w / rms(w)) * e
    return level * .16 * x + grains(dur, r, int(dur * 420), lambda u: u * dur * .96, (lo, hi * 1.4), (.0008, .005), 1.5) * .22 * level * e


def spring(r, f0=1700, dur=.22, level=1.0):
    """Feder schwingt nach: dicht liegende Töne mit leichtem Zittern."""
    n = n_(dur)
    t = t_(n)
    x = np.zeros(n)
    for k in range(7):
        f = f0 * (1 + .31 * k) * (1 + .01 * r.standard_normal())
        wob = .012 * np.sin(2 * np.pi * (28 + 5 * k) * t + r.uniform(0, 6))
        x += np.sin(2 * np.pi * f * (t + np.cumsum(wob) / SR)) * decay(n, dur * (1.1 - .1 * k), .002) / (1 + .6 * k)
    return level * x * .4


def action(r, kind, back, fwd, f0):
    """Verschlussbewegung nach dem Schuss: Anschlag hinten, dann Schlag nach vorn."""
    n = n_(.30)
    x = np.zeros(n)
    b, f = max(.004, back / 1000 + .0012 * r.standard_normal()), fwd / 1000 + .0015 * r.standard_normal()
    if kind == 'polymer':
        put(x, clack(r, f0 * 1.15, .022, .18, 420, -12), b, .55)
        put(x, clack(r, f0, .030, .16, 360, -8), f, 1.0)
    elif kind == 'steel':
        put(x, clack(r, f0 * 1.1, .035, .2, 330, -9), b, .6)
        put(x, clack(r, f0, .050, .18, 280, -6), f, 1.0)
        put(x, spring(r, f0 * .8, .12), b, .10)
    elif kind == 'heavy':
        put(x, clack(r, f0, .060, .3, 210, -4), b, .75)
        put(x, clack(r, f0 * 1.2, .070, .26, 180, -3), f, 1.0)
        put(x, scrape(r, max(.02, f - b), 1300, 4200, 70), b, .18)
    elif kind == 'openbolt':
        put(x, clack(r, f0 * .8, .045, .25, 260, -4), b, .8)
        put(x, clack(r, f0, .060, .2, 300, -5), f, 1.0)
        put(x, grains(.06, r, 24, lambda u: u * .055, (2200, 7000), (.004, .016), 1.2), b, .35)
    elif kind == 'stamped':
        put(x, clack(r, f0, .055, .28, 230, -5), b, .7)
        put(x, clack(r, f0 * 1.25, .075, .2, 200, -4), f, 1.0)
        m, *_ = plate(.24, .07, .0011, count=26)
        put(x, strike(n_(.16), m, damp_t60(m, .07, .03), r, .3, -2), f, .55)
    elif kind == 'buffer':
        put(x, clack(r, f0 * .9, .030, .24, 250, -8), b, .55)
        put(x, clack(r, f0, .048, .18, 240, -6), f, 1.0)
        put(x, spring(r, 1850, .20), b, .20)
    return x


# ---------------------------------------------------------------- Schüsse
def gun_dry(p, r, dur=None, short=1.0, less=0.0):
    """Trockener Schuss ohne Mechanik und Raum. short kürzt das Abklingen, less nimmt Sättigung weg."""
    dur = dur or min(p['dur'], 1.4)
    n = n_(dur)
    t = t_(n)
    lv = lambda v, a=.5: float(db(v + a * np.clip(r.standard_normal(), -1.5, 1.5)))
    pitch = 1 + .018 * np.clip(r.standard_normal(), -2, 2)
    # Druckwelle: Hauptstoß und ein schwächerer zweiter, wie ihn die Mündung nachschiebt
    x = blast(n, p['T'] / pitch, 1.15) * lv(p['blast'], .4)
    put(x, blast(n_(.03), p['T'] * 1.7, 1.4), jit(r, p['T'] * .0033, .12), -lv(p['blast'] - 8))
    # Riss: heller, sehr kurzer Anteil, dazu winzige Einzelstöße (Reißen)
    cf = p['crackf']
    crack = tfnoise(.16, r, [(cf / 12, -40), (cf / 4, -14), (cf / 2, -3), (cf, 1), (cf * 2, -1), (18000, -10)],
                    [(cf / 4, .060), (cf, .040), (16000, .018)], t60b=[(cf / 4, .16), (16000, .06)], mixb=-15)
    put(x, crack, 0, lv(p['crack'] + 4))
    if p['crack'] > -10:
        put(x, grains(.03, r, 46, lambda u: .016 * u ** 1.6, (cf * .5, cf * 2), (.0006, .0030), 1.4), .0004, lv(p['crack'] + 9))
    # Körper: gefärbtes Rauschen, Tiefen klingen länger als Höhen. Unter 150 Hz übernimmt der tiefe Schlag.
    tone = [(f * pitch, g + .6 * r.standard_normal() - 9 * max(0.0, np.log2(170 / f)) ** .7) for f, g in p['body']]
    body = tfnoise(dur, r, tone, [(f, jit(r, min(d, .26) * 1.75 * short, .05)) for f, d in p['dec']],
                   t60b=[(f, min(d, .5) * 4.2 * short) for f, d in p['dec']], mixb=-25, per_oct=4, lo=30)
    turb = lp(r.standard_normal(n), 190, 2)
    x += body * (1 + .45 * turb / rms(turb) * np.exp(-t / .05)) * lv(3, .4)
    f0, f1, tau, t60, g = p['thump']
    x += drop(n, f0 * pitch, f1 * pitch, tau, t60 * 1.55 * short, .0012) * lv(g + 8, .4)
    for f, q, gain in p['form']:
        x = peq(x, f * pitch, q, gain + .5 * r.standard_normal())
    # Sättigung verdichtet, der erste Stoß wird danach wieder etwas herausgehoben
    ref = np.sort(np.abs(x[:n_(.03)]))[-n_(.0012)]
    y = sat(x / ref, p['drive'] - 6 - less, .12)
    y += .30 * hp(blast(n, p['T'] / pitch, 1.3), 500, 1)
    return hp(y, 26, 2)


def room_echo(r, room, big=1.0):
    """Hallenecho: Boden, Decke, ferne Wände, dann dichter Nachhall."""
    ir = tail_ir(min(room * 1.25, 3.2), r, [(80, room * 1.25), (250, room * 1.1), (1000, room), (4000, room * .55), (12000, room * .25)],
                 [(60, -5), (150, 0), (900, 0), (3000, -3), (9000, -10)], .011, .030 * big)
    er = taps(len(ir), [(jit(r, .0052, .05), -9, 6000), (jit(r, .021, .1), -15, 4200), (jit(r, .043, .08), -17, 3600),
                        (jit(r, .074, .06), -19, 3000), (jit(r, .118, .06), -21, 2400), (jit(r, .171, .05), -24, 2000)])
    return ir * .9, er


def gun_near(p, r):
    n = n_(p['dur'])
    dry = gun_dry(p, r)
    x = np.zeros(n)
    put(x, dry, 0, 1.0)
    if p['mech']:
        back, fwd, f0, lvl, kind = p['mech']
        put(x, unit(action(r, kind, back, fwd, f0 * (1 + .012 * r.standard_normal()))), 0, float(db(lvl)) * peak(dry))
    if p.get('silenced'):   # Gas strömt aus dem Dämpfer
        g = tfnoise(.16, r, [(300, -14), (1200, 0), (3000, 0), (8000, -9)], [(300, .12), (3000, .10), (9000, .06)], attack=.006)
        put(x, g, .002, .16)
    ir, er = room_echo(r, p['room'])
    wet = conv(dry, ir, n) * float(db(p['tail'] - 2)) + conv(dry, er, n) * .75
    x += wet
    return fade(x, 0, min(.25, p['dur'] * .3))


def far_ir(r, dur, bright=1.0):
    """Weit weg in der Halle: verschmierter Anfang, einzelne Echos von Wand zu Wand, langer dunkler Hall."""
    t60 = [(60, dur * .8), (200, dur * .9), (600, dur * .8), (2000, dur * .5 * bright), (6000, dur * .24 * bright)]
    tail = tail_ir(dur, r, t60, [(60, -8), (150, -2), (500, 0), (2000, -3), (6000, -12)], .010, .050)
    pts = [(0.0, 0, 12000)]
    for k in range(8):                    # dichtes Bündel in den ersten 35 ms
        pts.append((.0025 + .033 * r.uniform() ** 1.2, -11 - 9 * r.uniform(), 6200 - 300 * k))
    for t, g in [(.088, -11), (.149, -14), (.236, -16), (.318, -20), (.42, -23)]:
        pts.append((jit(r, t, .06), g, 3000 - 4200 * t))
    return taps(len(tail), pts), tail


def gun_far(p, r):
    dur = p['far']
    n = n_(dur)
    heavy = p['T'] > .7
    dry = gun_dry(p, r, min(.9, p['dur']), .62, 5)
    boom = lp(lp(dry, p['farlp'] * 1.25, 1), p['farlp'] * 2.6, 2)
    boom = unit(hp(boom, 55 if heavy else 85, 2))
    er, tail = far_ir(r, dur)
    x = np.zeros(n)
    at = 0.0
    if p['sup'] > 0:                      # Überschallknall kommt vor dem Mündungsknall an
        k = n_(.06)
        c = nwave(k, .34) + tfnoise(.06, r, [(400, -20), (1500, -4), (3500, 0), (9000, -6)], [(1000, .035), (6000, .014)]) * .30
        c = conv(lp(c, 9000, 1), taps(n_(.05), [(0, 0, 14000), (.0031, -7, 8000), (.0085, -11, 6000), (.017, -14, 5000), (.029, -17, 4000)]))
        at = .014 + .012 * r.uniform() + .012 * heavy
        put(x, unit(c), 0, .72 * p['sup'])
    put(x, conv(boom, er, n), at, .95)
    put(x, conv(boom, tail, n), at, float(db((-9 if heavy else -13))))
    if p.get('silenced'):
        x = lp(x, 1800, 1)
    x = sat(unit(x), 1, .05)
    return fade(x, .0003, dur * .35)


def variants(id):
    p = GUNS[id]
    auto = p['rpm'] > 500
    return (5 if auto else 3 if p['rpm'] < 100 else 4), (3 if auto else 2)


for _id, _p in GUNS.items():
    _near, _far = variants(_id)
    # Zielpegel (Lautheit): laute Kaliber lauter, schallgedämpft deutlich leiser
    _loud = {'wp45': -25, 'kp9': -15.5, 'komp357': -14.5, 'stapler50': -11.5, 'rolli10': -16, 'takt7': -16, 'durchlauf50': -16.5,
             'knacker': -11, 'schuett12': -12, 'kr545': -13.5, 'wr223': -13.5, 'kr762': -12.3, 'wr556': -13.2, 'komm308': -11, 'hochregal338': -9}[_id]
    sound(f'shot_{_id}', 'waffen', _near, _loud, sharp=True, kbps=96, note=f'Schuss nah {_id}')(lambda r, i, p=_p: gun_near(p, r))
    sound(f'far_{_id}', 'waffen_fern', _far, _loud - 5 if _id != 'wp45' else -36, kbps=72, note=f'Schuss fern {_id}')(lambda r, i, p=_p: gun_far(p, r))
