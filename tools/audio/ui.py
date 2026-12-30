"""Bedienung und Rundensignale. Leitidee: Handscanner, Schütze und Hallenton statt beliebiger Pieptöne."""
from synth import *
from registry import sound
from handling import scrape, seq, snap
from weapons import clack


def scan(f, dur, soft=.004):
    """Ton eines Handscanners: Grundton mit Obertönen durch einen kleinen Lautsprecher."""
    n = n_(dur)
    t = t_(n)
    x = np.sin(2 * np.pi * f * t) + .30 * np.sin(4 * np.pi * f * t + .3) + .16 * np.sin(6 * np.pi * f * t)
    return x * env(n, [(0, 0), (soft, 1), (max(soft, dur - .02), .8), (dur, 0)])


@sound('ui_hover', 'bedienung', 2, -40, kbps=56)
def ui_hover(r, i):
    return seq(.07, (0, snap(r, 3400, .010, .16, 900), 0))


@sound('ui_click', 'bedienung', 2, -34, kbps=56)
def ui_click(r, i):
    return seq(.13, (0, snap(r, 2300, .016, .18, 480), 0), (.042, snap(r, 3100, .012, .14, 700), -5))


@sound('ui_open', 'bedienung', 1, -35, kbps=56)
def ui_open(r, i):
    return seq(.30, (0, snap(r, 1900, .02, .2, 380), 0), (.012, scrape(r, .15, 1200, 5200, 130), -3), (.165, clack(r, 2000, .022, .18, 340, -8), -3))


@sound('ui_close', 'bedienung', 1, -35, kbps=56)
def ui_close(r, i):
    return seq(.26, (0, scrape(r, .11, 1100, 4600, 120), -3), (.115, clack(r, 1500, .028, .22, 260, -5), 0))


@sound('ui_buy', 'bedienung', 2, -29, kbps=64)
def ui_buy(r, i):
    """Gekauft: Scanner piept, Ware fällt ins Fach."""
    return seq(.42, (0, scan(1975, .075), -6), (.095, clack(r, 1500, .040, .24, 210, -3), 0), (.150, snap(r, 2500, .022, .15, 420), -5))


@sound('ui_deny', 'bedienung', 1, -30, kbps=64)
def ui_deny(r, i):
    x = np.zeros(n_(.34))
    for k, f in enumerate((233, 196)):
        m = n_(.11)
        t = t_(m)
        y = np.tanh(2.2 * np.sin(2 * np.pi * f * t)) + .4 * np.sin(2 * np.pi * f * 3.01 * t)
        put(x, lp(y, 1900, 2) * env(m, [(0, 0), (.004, 1), (.09, .8), (.11, 0)]), .135 * k, .8)
    return x


@sound('ui_chat', 'bedienung', 1, -37, kbps=56)
def ui_chat(r, i):
    return seq(.22, (0, modes(n_(.2), [1245, 2490, 3735], [.12, .07, .04], [1, .3, .12]), 0), (.055, modes(n_(.16), [1661, 3322], [.12, .06], [1, .25]), -3))


@sound('ui_ping', 'bedienung', 1, -30, kbps=64)
def ui_ping(r, i):
    """Ping auf der Karte: heller Zweiklang wie ein Rufzeichen, gut zu hören, aber kurz."""
    return seq(.55, (0, modes(n_(.34), [1318.5, 2637, 3955], [.22, .10, .05], [1, .32, .12]), 0), (.10, modes(n_(.44), [1975.5, 3951, 5926], [.30, .12, .06], [1, .26, .08]), -1), (0, snap(r, 3000, .012, .12, 700), -12))


# ---------------------------------------------------------------- Rundensignale
def horn(f, dur, bright=1.0):
    """Signalhorn: gestapelte Obertöne, die Helligkeit folgt dem Anblasen."""
    n = n_(dur)
    t = t_(n)
    x = np.zeros(n)
    for det in (-.004, 0, .0045):
        ph = 2 * np.pi * f * (1 + det) * t
        for k in range(1, 15):
            if f * k < 9000:
                x += np.sin(k * ph + k * .7) / k ** 1.05
    e = env(n, [(0, 0), (.018, 1), (dur * .6, .8), (dur, 0)])
    return sweep(x * e, 350 + 3000 * bright * e ** 1.5, .8, 'low')


def bell(f, t60=1.4, dur=2.0):
    return modes(n_(dur), [f, f * 2.0, f * 2.76, f * 4.07, f * 5.4], [t60, t60 * .7, t60 * .45, t60 * .3, t60 * .18], [1, .45, .30, .16, .08])


def pad(fs, dur, cut=1400):
    n = n_(dur)
    t = t_(n)
    x = np.zeros(n)
    for f in fs:
        for d in (-.006, .005):
            for k in range(1, 9):
                x += np.sin(2 * np.pi * f * (1 + d) * k * t + k) / k ** 1.3
    return lp(x, cut, 2) * env(n, [(0, 0), (dur * .16, 1), (dur * .5, .7), (dur, 0)])


def space(x, r, dur, amount=.30, t60=1.4):
    """Etwas Raum, damit das Signal nicht aufgeklebt wirkt."""
    ir = tail_ir(t60, r, [(150, t60), (1500, t60 * .8), (6000, t60 * .4)], 0, .012, .03)
    n = n_(dur)
    return fade(put(np.zeros(n), x) + amount * conv(x, ir, n), 0, min(.6, dur * .3))


@sound('round_start', 'runde', 1, -20, kbps=80)
def round_start(r, i):
    """Schichtbeginn: tiefer Schlag, zwei Hornstöße."""
    x = np.zeros(n_(1.6))
    put(x, drop(n_(.7), 96, 48, .04, .5, .002), 0, 1.3)
    for t, f, d in ((0, 293.7, .20), (.23, 440.0, .62)):
        put(x, horn(f, d) + .5 * horn(f / 2, d, .7), t, .34)
    put(x, clack(r, 1100, .08, .3, 150, -2), 0, .45)
    return space(x, r, 2.0)


@sound('round_bomb', 'runde', 1, -20, kbps=80)
def round_bomb(r, i):
    """Bombe liegt: dreimal Zweiklang-Alarm über dunklem Grund."""
    x = np.zeros(n_(2.0))
    for k in range(3):
        put(x, horn(622.3, .17, 1.2) + .7 * horn(311.1, .17, 1), .42 * k, .32)
        put(x, horn(466.2, .17, 1.2) + .7 * horn(233.1, .17, 1), .42 * k + .19, .32)
    put(x, pad((58.3, 87.3), 1.9, 420), 0, .55)
    put(x, drop(n_(.8), 88, 44, .05, .6, .002), 0, 1.0)
    return space(x, r, 2.4)


@sound('round_win', 'runde', 1, -20, kbps=80)
def round_win(r, i):
    x = np.zeros(n_(2.6))
    for t, f in ((0, 293.7), (.15, 370.0), (.30, 440.0), (.47, 587.3)):
        put(x, bell(f * 2, 1.5), t, .30)
        put(x, horn(f, .30 if t < .4 else 1.1, .8), t, .16)
    put(x, pad((146.8, 220.0, 293.7, 370.0), 2.3), .42, .16)
    put(x, drop(n_(.6), 98, 73.4, .03, .5, .002), .47, .9)
    return space(x, r, 3.0)


@sound('round_lose', 'runde', 1, -21, kbps=80)
def round_lose(r, i):
    x = np.zeros(n_(2.6))
    for t, f in ((0, 440.0), (.22, 349.2), (.46, 261.6)):
        put(x, horn(f, .30 if t < .4 else 1.3, .45), t, .20)
        put(x, bell(f, 1.3), t, .18)
    put(x, pad((65.4, 98.0, 130.8, 155.6), 2.3, 800), .40, .22)
    put(x, drop(n_(.9), 82, 41, .06, .8, .003), .46, 1.0)
    return space(x, r, 3.0)


@sound('match_win', 'runde', 1, -19, kbps=80)
def match_win(r, i):
    x = np.zeros(n_(4.2))
    for t, f, d in ((0, 293.7, .2), (.22, 293.7, .12), (.36, 440.0, .34), (.74, 370.0, .22), (.98, 440.0, .22), (1.22, 587.3, 1.9)):
        put(x, horn(f, d, 1.0) + .6 * horn(f / 2, d, .7), t, .24)
        put(x, bell(f * 2, 1.8, 2.4), t, .20)
    put(x, pad((73.4, 146.8, 220.0, 293.7, 370.0), 3.0, 2000), 1.15, .17)
    for t in (0, .36, 1.22):
        put(x, drop(n_(.8), 98, 49, .04, .6, .002), t, 1.0)
    return space(x, r, 4.6, .34, 1.9)


@sound('match_lose', 'runde', 1, -20, kbps=80)
def match_lose(r, i):
    x = np.zeros(n_(4.0))
    for t, f, d in ((0, 349.2, .45), (.5, 311.1, .45), (1.0, 261.6, .45), (1.5, 233.1, 1.8)):
        put(x, horn(f, d, .4) + .7 * horn(f / 2, d, .4), t, .22)
        put(x, bell(f, 1.6, 2.2), t, .14)
    put(x, pad((58.3, 87.3, 116.5, 138.6), 3.0, 700), 1.0, .24)
    put(x, drop(n_(1.2), 78, 37, .08, 1.0, .003), 1.5, 1.1)
    return space(x, r, 4.4, .34, 1.9)


@sound('round_last10', 'runde', 1, -22, kbps=72)
def round_last10(r, i):
    x = np.zeros(n_(1.0))
    put(x, horn(466.2, .13, 1.1), 0, .30)
    put(x, horn(466.2, .13, 1.1), .19, .30)
    put(x, clack(r, 1700, .04, .18, 260, -4), 0, .6)
    put(x, drop(n_(.5), 98, 58, .03, .3, .002), 0, .8)
    return space(x, r, 1.3, .22, .9)


@sound('round_tick', 'runde', 1, -27, kbps=64)
def round_tick(r, i):
    """Relais schaltet: eine Sekunde ist um."""
    return seq(.24, (0, clack(r, 1700, .035, .18, 260, -3), 0), (0, scan(932, .05), -14), (.060, snap(r, 2400, .018, .14, 420), -9))
