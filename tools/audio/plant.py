"""Geräusche der Logistikanlage: Schleifen für laufende Technik, Einzelklänge, Grundrauschen je Raum.

Alle Schleifen werden im Kreis gerechnet. Motoren sind bei Nenngeschwindigkeit aufgenommen,
das Spiel verschiebt die Tonhöhe mit der Fahrt.
"""
from synth import *
from registry import sound
from handling import box_ring, cloth, rattle, scrape, seq, snap
from weapons import clack, far_ir


def motor(n, r, shaft, teeth, level=(1, .5, .22), side=.35, hum=.5):
    """Getriebemotor: Zahneingriff mit Obertönen, Seitenbänder der Wellendrehung, Netzbrummen, Lagergeräusch."""
    x = np.zeros(n)
    mesh = shaft * teeth
    for k, a in enumerate(level, 1):
        x += a * ring_osc(n, mesh * k, r)
        for s in (-2, -1, 1, 2):
            x += a * side / abs(s) * ring_osc(n, mesh * k + s * shaft, r)
    for k, a in ((1, .5), (2, 1), (3, .45), (4, .30), (6, .16)):
        x += hum * a * ring_osc(n, 50 * k, r)
    x *= 1 + .12 * ring_osc(n, shaft / 3, r) + .10 * ring_lfo(n, r, .5, 4)
    b = ring_noise(n, r, [(200, -14), (700, -2), (2200, 1), (6000, -3), (13000, -14)])
    return x * .42 + .30 * b * (1 + .45 * ring_osc(n, shaft, r))


def ticks(n, r, per_s, f, t60, ms=.08, level=1.0, wobble=.06, vary=.35, tilt=0.0):
    """Regelmäßige kleine Schläge: Kettenglieder, Rollen, Zahnriemen. Anzahl passt genau in die Schleife."""
    x = np.zeros(n)
    m = max(1, round(per_s * n / SR))
    gap = n / SR / m
    for k in range(m):
        put_ring(x, strike(n_(max(t60) * 1.1 if np.ndim(t60) else t60 * 1.1), np.asarray(f) * (1 + .015 * r.standard_normal()), t60, r, ms, tilt, .5),
                 (k + wobble * r.standard_normal()) * gap, level * (1 + vary * r.standard_normal()))
    return x


def rumble(n, r, tone, lo=3, hi=14, depth=.28):
    return ring_noise(n, r, tone) * (1 + depth * ring_lfo(n, r, lo, hi))


# ---------------------------------------------------------------- Förderer
@sound('roller_loop', 'anlage', 1, -27, loop=True, kbps=64)
def roller_loop(r, i):
    n = n_(5.0)
    x = .9 * rumble(n, r, [(40, -10), (90, 0), (180, 3), (400, 1), (900, -4), (2500, -11), (8000, -22)])
    x += .20 * ring_noise(n, r, [(1200, -24), (3500, 0), (7000, 1), (12000, -7)]) * (1 + .5 * ring_osc(n, 6.4, r))
    x += .55 * motor(n, r, 24, 16, (.8, .35, .15), hum=.6)
    for _ in range(5):                    # fünf Rollen mit eigener Unwucht
        x += ticks(n, r, r.uniform(5.6, 7.2), jit(r, 1, .12) * np.array([1500, 2350, 4100, 6900]), np.array([.030, .022, .014, .008]), .10, .42 * r.uniform(.4, 1), .02, .25)
    return x


@sound('chain_loop', 'anlage', 1, -27, loop=True, kbps=64)
def chain_loop(r, i):
    n = n_(5.0)
    x = 1.25 * ticks(n, r, 23.6, [980, 1720, 2850, 4400, 6300], np.array([.030, .028, .022, .015, .010]), .12, .8, .05, .30)
    x += .6 * ticks(n, r, 47.2, [2300, 3900, 6100], np.array([.012, .010, .007]), .07, .5, .10, .4)
    x += .55 * rumble(n, r, [(40, -10), (100, 2), (250, 2), (700, -2), (2000, -8), (7000, -18)])
    x += .7 * motor(n, r, 22, 19, (.9, .45, .2), hum=.8)
    return x


@sound('belt_loop', 'anlage', 1, -28, loop=True, kbps=56)
def belt_loop(r, i):
    n = n_(4.5)
    x = 1.0 * rumble(n, r, [(60, -8), (150, 0), (350, 3), (900, 1), (2200, -3), (5000, -8), (12000, -20)], 5, 22, .22)
    x += .55 * motor(n, r, 37, 11, (.7, .4, .2), hum=.35)
    for u in (.4, 1.9, 3.4):              # Verbindungsstelle des Gurts läuft über die Umlenkrolle
        put_ring(x, 1.1 * drop(n_(.12), 170, 95, .010, .07, .002) + .35 * tfnoise(.12, r, [(300, -4), (1200, 0), (4000, -6)], .05, attack=.002), u, 1.0)
    return x


@sound('roller_clack', 'anlage', 4, -25)
def roller_clack(r, i):
    """Palette rumpelt über Rollen und Stoßkanten."""
    x = np.zeros(n_(.95))
    t = .0
    for k in range(r.integers(3, 6)):
        f = tube(1.0 * r.uniform(.97, 1.03), .060, .0021)
        put(x, strike(n_(.25), f, damp_t60(f, .11, .035), r, .28, -.6, .5), t, r.uniform(.5, 1.1))
        w = np.concatenate([bar(l, .021, 3700, 5) for l in (.5, .42)])
        put(x, strike(n_(.2), w[w > 150], .05, r, .7, -1.5), t + .004, r.uniform(.6, 1.2))
        put(x, drop(n_(.14), 150, 88, .010, .09, .001), t, r.uniform(.5, .9))
        t += r.uniform(.06, .19)
    return x


def valve(r, on=.10, dur=.32, level=1.0, bright=0):
    """Druckluftventil: Klack, dann Zischen, das rasch nachlässt."""
    n = n_(dur + .1)
    x = np.zeros(n)
    put(x, snap(r, 2100, .016, .12, 520), 0, .8)
    h = tfnoise(dur + .1, r, [(400, -20), (1500, -5 - bright), (4000, 1), (8500, 3), (15000, -2)], [(1000, dur * 1.3), (6000, dur * 1.8)], attack=.004)
    put(x, h * env(n, [(0, 1), (on, .85), (dur, .10), (dur + .1, 0)]), .006, .42)
    return level * x


@sound('corner', 'anlage', 3, -25, kbps=64)
def corner(r, i):
    """Eckumsetzer: Ventil, Hub schlägt an, Ketten übernehmen, Ventil, Absenken."""
    x = np.zeros(n_(1.7))
    a = jit(r, .16, .1)
    b = jit(r, 1.02, .05)
    put(x, valve(r, .08, .26), 0)
    put(x, clack(r, 780, .09, .4, 130, 0), a, 1.0)
    put(x, box_ring(r, .5, .003, .12, .3), a + .004, .8)
    m = r.integers(9, 14)
    for k in range(m):
        put(x, strike(n_(.06), [1100, 1900, 3100, 4700], [.03, .025, .018, .01], r, .12), a + .12 + k * .052 * r.uniform(.96, 1.04), .22)
    put(x, valve(r, .12, .34, .9, 3), b)
    put(x, clack(r, 640, .10, .5, 105, 1), b + .20, .9)
    put(x, rattle(r, .2, 9, (900, 4200), (.01, .05)), b + .21, .3)
    return x


# ---------------------------------------------------------------- Regalbediengerät
@sound('crane_drive_loop', 'anlage', 1, -23, loop=True, kbps=72)
def crane_drive_loop(r, i):
    n = n_(4.0)
    x = 1.0 * motor(n, r, 48, 17, (1, .55, .30, .12), .40, .25)
    x += .30 * ring_osc(n, 240, r) + .22 * ring_osc(n, 480, r)
    x += .10 * (ring_osc(n, 4000, r) + .6 * ring_osc(n, 3904, r) + .6 * ring_osc(n, 4096, r)) * (1 + .3 * ring_lfo(n, r, 2, 9))
    x += .40 * rumble(n, r, [(50, -4), (120, 2), (300, 0), (900, -4), (3000, -10), (9000, -20)])
    return x


@sound('crane_rail_loop', 'anlage', 1, -24, loop=True, kbps=64)
def crane_rail_loop(r, i):
    n = n_(4.8)
    x = 1.0 * rumble(n, r, [(35, -5), (80, 3), (160, 3), (400, -1), (1200, -6), (4000, -13), (10000, -24)], 3, 11, .30) * (1 + .15 * ring_osc(n, 5, r))
    sing = ring_noise(n, r, [(1500, -40), (2050, 0), (2150, 0), (2700, -30), (3350, -6), (3450, -6), (4200, -40)])
    x += .20 * sing * np.maximum(0, ring_lfo(n, r, .4, 2.0)) ** 1.5
    rail = bar(6, .12, count=16)
    rail = rail[rail > 60]
    for u in (.5, 2.9):                   # Schienenstoß: zwei Räder kurz nacheinander
        for k, d in enumerate((0, .13)):
            put_ring(x, strike(n_(.4), rail, damp_t60(rail, .30, .08), r, .8, -1.5), u + d, 2.0 - .5 * k)
    return x


@sound('crane_hoist_loop', 'anlage', 1, -25, loop=True, kbps=64)
def crane_hoist_loop(r, i):
    n = n_(4.0)
    x = 1.0 * motor(n, r, 62, 23, (.8, .30, .12), .45, .30)
    x += .55 * ring_osc(n, 713, r) * (1 + .2 * ring_lfo(n, r, 3, 12))
    x += .55 * ticks(n, r, 31, [860, 1650, 2700, 4300], np.array([.028, .024, .018, .010]), .15, .8, .06, .35)
    x += .35 * rumble(n, r, [(60, -4), (150, 2), (400, 0), (1500, -8), (6000, -18)])
    return x


@sound('crane_start', 'anlage', 2, -24, kbps=64)
def crane_start(r, i):
    """Schütz zieht an, Bremse löst, Motor zieht hoch."""
    n = n_(1.0)
    m = n_(.8)
    f = np.linspace(90, 430, m) ** 1.0
    w = np.sin(2 * np.pi * np.cumsum(f) / SR) + .5 * np.sin(4 * np.pi * np.cumsum(f) / SR) + .25 * np.sin(6 * np.pi * np.cumsum(f) / SR)
    x = np.zeros(n)
    put(x, clack(r, 1250, .05, .25, 190, -2), 0, .9)
    put(x, valve(r, .03, .12), .05, .6)
    put(x, clack(r, 820, .08, .4, 120, 0), .11, .8)
    put(x, w * env(m, [(0, 0), (.1, .8), (.45, .7), (.8, 0)]), .12, .30)
    return x


@sound('crane_brake', 'anlage', 2, -23, kbps=64)
def crane_brake(r, i):
    """Bremse greift: Quietschen fällt ab, Mast schwingt nach."""
    n = n_(1.5)
    x = np.zeros(n)
    m = n_(.62)
    f = np.linspace(jit(r, 1850, .06), jit(r, 1250, .06), m) * (1 + .012 * lp(r.standard_normal(m), 40, 2) / .03 * .3)
    sq = sweep(r.standard_normal(m), f, 26) * 2.0 + .5 * sweep(r.standard_normal(m), f * 2.02, 30)
    put(x, sq * env(m, [(0, 0), (.08, .7), (.40, 1), (.62, 0)]), 0, .50)
    put(x, tfnoise(.7, r, [(60, 0), (200, 2), (800, 0), (3000, -6), (9000, -16)], 8.0) * env(n_(.7), [(0, .6), (.5, .5), (.7, 0)]), 0, .45)
    put(x, clack(r, 700, .12, .5, 95, 2, dur=.4), .60, 1.2)
    t = t_(n_(.8))
    put(x, np.sin(2 * np.pi * 74 * t) * (.5 + .5 * np.sin(2 * np.pi * 9 * t)) * decay(len(t), .7, .01), .62, .5)
    put(x, rattle(r, .5, 22, (500, 3600), (.02, .09)), .63, .35)
    return x


@sound('crane_fork', 'anlage', 2, -26, kbps=64)
def crane_fork(r, i):
    """Teleskopgabel fährt aus: Antrieb schnurrt hoch und runter, Anschlag, Palette setzt auf."""
    n = n_(1.9)
    m = n_(1.15)
    f = env(m, [(0, 180), (.22, 610), (.85, 640), (1.15, 150)]) * jit(r, 1, .04)
    ph = 2 * np.pi * np.cumsum(f) / SR
    w = np.sin(ph) + .55 * np.sin(2 * ph) + .3 * np.sin(3.02 * ph) + .2 * np.sin(5 * ph)
    e = env(m, [(0, 0), (.06, .8), (.9, .8), (1.15, 0)])
    x = np.zeros(n)
    put(x, clack(r, 1500, .03, .2, 260, -6), 0, .5)
    put(x, w * e, .03, .22)
    put(x, tfnoise(1.15, r, [(200, -6), (800, 0), (2500, 0), (7000, -9)], 9.0) * e * (1 + .5 * np.sin(ph / 7)), .03, .35)
    put(x, clack(r, 560, .13, .6, 100, 2, dur=.4), 1.20, 1.0)
    put(x, box_ring(r, .6, .004, .16, .4, .6), 1.205, .8)
    put(x, drop(n_(.25), 130, 70, .015, .16, .002), 1.36, .9)
    return x


@sound('tray_loop', 'anlage', 1, -24, loop=True, kbps=72)
def tray_loop(r, i):
    """Tray-Kran bei voller Fahrt: heller Servo, Zahnriemen, Luftzug."""
    n = n_(3.0)
    x = .8 * motor(n, r, 95, 20, (1, .45, .18), .45, .05)
    x += .5 * ticks(n, r, 160, [1450, 2900, 4300], np.array([.008, .006, .004]), .06, .6, .04, .2)
    x += .55 * rumble(n, r, [(150, -14), (400, -3), (1200, 1), (3500, 2), (8000, -2), (14000, -10)], 6, 24, .25)
    x += .25 * ring_osc(n, 320, r) + .18 * ring_osc(n, 640, r)
    return x


@sound('tray_shift', 'anlage', 4, -27, kbps=64)
def tray_shift(r, i):
    """Tray wird übergeben: Servo zirpt, Kunststoff klackt ein."""
    n = n_(.62)
    m = n_(jit(r, .24, .1))
    f = env(m, [(0, 900), (len(range(m)) / SR * .4, 2500), (m / SR, 1300)]) * jit(r, 1, .06)
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.zeros(n)
    put(x, (np.sin(ph) + .4 * np.sin(2 * ph)) * np.sin(np.linspace(0, np.pi, m)) ** .7, 0, .16)
    put(x, tfnoise(m / SR, r, [(500, -10), (2500, 0), (8000, -2)], 5.0) * np.sin(np.linspace(0, np.pi, m)), 0, .22)
    p, *_ = plate(.65, .45, .0035, 1500, count=240)
    p = p[p > 300]
    for t, g in ((m / SR, 1.0), (m / SR + r.uniform(.03, .07), .55)):
        put(x, strike(n_(.12), p, damp_t60(p, .045, .012), r, .25, -.5), t, 1.2 * g)
        put(x, snap(r, 1900, .016, .15, 420), t, .5 * g)
    return x


# ---------------------------------------------------------------- Wagen, Heber, Sauger, Wickler
@sound('transfer_loop', 'anlage', 1, -24, loop=True, kbps=64)
def transfer_loop(r, i):
    n = n_(4.0)
    x = 1.0 * motor(n, r, 36, 19, (.9, .5, .22), .40, .45)
    x += .8 * rumble(n, r, [(35, -4), (80, 3), (180, 2), (500, -2), (1500, -9), (5000, -18)], 3, 10, .3) * (1 + .2 * ring_osc(n, 7, r))
    return x + .3 * ticks(n, r, 14, [620, 1150, 2100], np.array([.05, .04, .02]), .3, .7, .05, .4)


@sound('lift_loop', 'anlage', 1, -25, loop=True, kbps=64)
def lift_loop(r, i):
    n = n_(4.0)
    x = .9 * motor(n, r, 26, 20, (.9, .5, .25), .35, .9)
    x += .9 * ticks(n, r, 18, [740, 1380, 2300, 3700], np.array([.045, .036, .026, .015]), .22, .8, .05, .3)
    return x + .35 * rumble(n, r, [(60, 0), (200, 2), (700, -2), (3000, -9), (9000, -14)])


@sound('lift_clunk', 'anlage', 2, -23, kbps=64)
def lift_clunk(r, i):
    x = np.zeros(n_(.9))
    put(x, clack(r, 1300, .04, .2, 210, -4), 0, .5)
    put(x, clack(r, 520, .16, .6, 85, 3, dur=.5), .06, 1.2)
    f, *_ = plate(1.8, 1.8, .008, count=200)
    f = f[f > 90]
    put(x, strike(n_(.6), f, damp_t60(f, .32, .07), r, .9, -2), .062, 1.3)
    put(x, rattle(r, .3, 14, (700, 3600), (.015, .07)), .08, .3)
    return x


@sound('vacuum_loop', 'anlage', 1, -26, loop=True, kbps=64)
def vacuum_loop(r, i):
    n = n_(4.0)
    x = np.zeros(n)
    for k, a in ((1, 1), (2, .7), (3, .35), (4, .25), (6, .12)):
        x += a * (ring_osc(n, 290 * k, r) + .6 * ring_osc(n, 292.5 * k, r))
    x = x * .22 * (1 + .12 * ring_lfo(n, r, 1, 6))
    x += .8 * rumble(n, r, [(120, -8), (400, 0), (1200, 2), (3500, 1), (8000, -5), (15000, -16)], 4, 18, .2)
    return x


@sound('depal', 'anlage', 3, -25, kbps=64)
def depal(r, i):
    """Sauger greift einen Karton, hebt ab und lässt ihn mit einem Luftstoß los."""
    x = np.zeros(n_(2.0))
    m = n_(.42)
    suck = sweep(r.standard_normal(m), env(m, [(0, 700), (.30, 2600), (.42, 3400)]), 1.6) * env(m, [(0, 0), (.25, .9), (.33, 1), (.42, 0)])
    put(x, suck, 0, .9)
    put(x, 1.3 * drop(n_(.12), 210, 120, .008, .06, .001) + .4 * tfnoise(.12, r, [(400, 0), (1500, 0), (5000, -8)], .03), .36, 1.0)
    d = jit(r, 1.15, .06)
    put(x, valve(r, .10, .42, 1.2), d)
    c = grains(.3, r, 90, lambda u: .22 * u, (500, 4500), (.001, .005), 1.6)
    put(x, 1.2 * drop(n_(.2), 125, 82, .012, .10, .0015), d + .16, 1.0)
    put(x, c, d + .16, .7)
    return x


@sound('wrapper_loop', 'anlage', 1, -26, loop=True, kbps=72)
def wrapper_loop(r, i):
    """Folienwickler: Ring dreht, Folie wird knisternd gereckt."""
    n = n_(5.0)
    turn = .5 + .5 * ring_osc(n, .6, phase=0)
    film = np.zeros(n)
    m = 2600
    pos = r.integers(0, n, m)
    f = np.exp(r.uniform(np.log(1800), np.log(9500), m))
    for p, q, a in zip(pos, f, r.uniform(0, 1, m) ** 4):
        put_ring(film, strike(n_(.004), [q, q * 1.6], .0025, r, .04), p / SR, .12 + a)
    x = 1.1 * film * (.35 + .65 * turn)
    x += .42 * ring_noise(n, r, [(500, -20), (1800, -4), (4500, 2), (9000, 0), (15000, -9)]) * (.4 + .6 * turn) * (1 + .3 * ring_lfo(n, r, 8, 30))
    x += .75 * motor(n, r, 28, 15, (.8, .4, .2), hum=.5) * (.75 + .25 * turn)
    return x


# ---------------------------------------------------------------- Lüftung, Schaltschrank, Halle
@sound('vent_loop', 'anlage', 1, -29, loop=True, kbps=56)
def vent_loop(r, i):
    n = n_(5.0)
    x = 1.0 * rumble(n, r, [(35, -4), (80, 3), (200, 3), (500, 0), (1300, -5), (4000, -13), (10000, -24)], .4, 3, .14)
    return x + .30 * ring_osc(n, 88, r) * (1 + .2 * ring_lfo(n, r, .5, 3)) + .13 * ring_osc(n, 176, r) + .06 * ring_osc(n, 264, r)


@sound('hum_loop', 'anlage', 1, -36, loop=True, kbps=48)
def hum_loop(r, i):
    n = n_(4.0)
    x = sum(a * ring_osc(n, f, r) for f, a in ((50, .25), (100, 1), (150, .3), (200, .5), (300, .35), (400, .16), (600, .10), (1100, .04)))
    x = x * .35 * (1 + .06 * ring_lfo(n, r, .5, 3))
    x += .40 * rumble(n, r, [(100, -10), (300, 0), (900, 0), (2500, -4), (8000, -14)], .5, 4, .08)
    for u in (.8, 2.7):
        put_ring(x, snap(r, 2600, .012, .12, 700), u, .22)
    return x


@sound('gate_far', 'anlage', 1, -30, kbps=56)
def gate_far(r, i):
    """Rolltor weit hinten: Motor, klappernde Lamellen, Anschlag am Boden, viel Halle."""
    d = 3.6
    n = n_(d)
    x = np.zeros(n)
    m = n_(2.6)
    f = env(m, [(0, 60), (.3, 210), (2.3, 215), (2.6, 70)])
    ph = 2 * np.pi * np.cumsum(f) / SR
    x[:m] += (np.sin(ph) + .6 * np.sin(2 * ph) + .3 * np.sin(5 * ph)) * env(m, [(0, 0), (.2, .5), (2.4, .5), (2.6, 0)]) * .5
    for k in range(17):
        put(x, clack(r, 640 * r.uniform(.9, 1.1), .10, .5, 130, -3, dur=.25), .25 + k * .138 * r.uniform(.97, 1.03), r.uniform(.3, .8))
    put(x, drop(n_(.5), 95, 45, .03, .35, .002), 2.62, 2.0)
    er, tail = far_ir(r, 2.2)
    return fade(lp(conv(x, tail, n) * .9 + conv(x, er, n) * .35, 2400, 2), .05, .8)


@sound('clank_far', 'anlage', 3, -31, kbps=56)
def clank_far(r, i):
    """Irgendwo in der Halle setzt eine Maschine auf: dunkel, weit weg, mit langem Hall."""
    n = n_(2.4)
    x = np.zeros(n)
    f, *_ = plate(r.uniform(1.0, 2.2), r.uniform(.7, 1.4), .006, count=200)
    f = f[f > 80]
    put(x, strike(n_(.8), f, damp_t60(f, .5, .1), r, 1.0, -2), 0, 1.5)
    put(x, drop(n_(.4), 130, 62, .02, .22, .002), 0, 1.2)
    put(x, valve(r, .1, .4), r.uniform(.25, .5), .35)
    er, tail = far_ir(r, 2.2)
    return fade(lp(conv(x, tail, n) + conv(x, er, n) * .3, 1700, 2), .008, .7)


@sound('beeper', 'anlage', 1, -29, kbps=56)
def beeper(r, i):
    """Warnpiepser der Wagen: zwei kurze Töne aus einem kleinen Hornlautsprecher."""
    x = np.zeros(n_(.75))
    m = n_(.17)
    t = t_(m)
    tone = np.tanh(1.8 * np.sin(2 * np.pi * 1230 * t)) + .35 * np.sin(2 * np.pi * 2460 * t + .5)
    tone = bp(tone, 600, 5200, 1) * env(m, [(0, 0), (.005, 1), (.155, .9), (.17, 0)])
    for u in (0, .30):
        put(x, tone, u, 1.0)
    er, tail = far_ir(r, .5)
    return fade(x + .12 * conv(x, tail, len(x)), 0, .1)


@sound('gong', 'anlage', 1, -29, kbps=64)
def gong(r, i):
    """Hallengong vor einer Durchsage: drei Töne über alte Lautsprecher, lange Halle."""
    n = n_(4.2)
    x = np.zeros(n)
    for k, f in enumerate((659.3, 523.3, 392.0)):
        put(x, modes(n_(2.2), [f, f * 2, f * 2.99, f * 4.1, f * 5.4], [1.7, 1.1, .6, .35, .2], [1, .42, .22, .12, .06]), .02 + .52 * k, .8)
    x = bp(sat(unit(x), 3), 280, 4200, 2)
    er, tail = far_ir(r, 2.6)
    return fade(x * .55 + conv(x, tail, n) * .6 + conv(x, er, n) * .25, .002, 1.0)


# ---------------------------------------------------------------- Grundrauschen je Raum (Stereo)
def bed(r, tone, tones=(), width=.75, swell=.16, dur=7.0, extra=None):
    n = n_(dur)
    mid = ring_noise(n, r, tone)
    out = np.zeros((n, 2))
    slow = ring_lfo(n, r, .15, .9)
    for c in (0, 1):
        x = np.sqrt(1 - width ** 2) * mid + width * ring_noise(n, r, tone)
        x = x * (1 + swell * slow + .06 * ring_lfo(n, r, .5, 3))
        for f, a in tones:
            x += a * ring_osc(n, f, r) * (1 + .3 * ring_lfo(n, r, .2, 1.2))
        out[:, c] = x if extra is None else x + extra(n, r)
    return out


BEDS = {
    'hall': ([(28, -4), (60, 2), (120, 2), (250, -1), (600, -5), (1500, -10), (4000, -17), (10000, -28)], [(49, .10), (98, .16), (147, .07), (294, .05), (441, .025)], -37),
    'rack': ([(28, -4), (60, 2), (130, 3), (280, -1), (600, -8), (1500, -15), (4000, -25)], [(98, .12), (196, .08), (392, .03)], -39),
    'room': ([(40, -12), (100, 0), (240, 2), (600, 0), (1500, -4), (4000, -9), (9000, -15)], [(100, .22), (200, .12), (300, .08), (1180, .02)], -42),
    'trailer': ([(28, 0), (60, 4), (120, 2), (250, -6), (600, -16), (1500, -28)], [(98, .08)], -42),
    'outdoor': ([(28, 0), (70, 2), (180, 1), (450, -1), (1200, -4), (3500, -9), (9000, -16)], [(74, .04)], -40),
}
for _k, (_t, _s, _l) in BEDS.items():
    sound(f'bed_{_k}', 'anlage', 1, _l, loop=True, kbps=56, note=f'Grundrauschen {_k}')(lambda r, i, t=_t, s=_s, k=_k: bed(r, t, s, .8, .5 if k == 'outdoor' else .14))
