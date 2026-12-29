"""Bausteine der Klangerzeugung für WiStrike.

Alles hier rechnet mit numpy-Feldern (Gleitkomma, 48 000 Werte je Sekunde).
Grundidee: Jeder Klang entsteht aus Schichten.
  - Rauschen, bei dem jede Frequenz ihre eigene Lautstärke und Abklingzeit hat (tfnoise)
  - Eigenschwingungen von Platten, Stäben und Rohren (Modalsynthese: plate, bar, tube, strike)
  - Stöße und Tonhöhenfälle (blast, drop)
  - Zischen und Vorbeiflug über ein bewegliches Filter (sweep)
  - Körner für Splitter, Papier und Knistern (grains)
  - Sättigung, Echo und Hall
Schleifen werden von Anfang an als Kreis gerechnet, deshalb gibt es keine Nahtstelle.
"""
import os
import sys
import zlib

sys.dont_write_bytecode = True
os.environ.setdefault('NUMBA_CACHE_DIR', '/tmp/wistrike-numba')

import numpy as np
from scipy import signal
from scipy.fft import irfft, next_fast_len, rfft, rfftfreq

try:
    from numba import njit
except ImportError:                       # läuft auch ohne numba, nur viel langsamer
    def njit(*a, **k):
        return a[0] if a and callable(a[0]) else (lambda f: f)

SR = 48000
LN1000 = 6.907755                         # so viele Zeitkonstanten sind 60 dB


# ---------------------------------------------------------------- kleine Helfer
def n_(sec):
    """Sekunden in Abtastwerte."""
    return max(1, int(round(sec * SR)))


def t_(n):
    return np.arange(n) / SR


def db(x):
    return 10.0 ** (np.asarray(x, dtype=float) / 20.0)


def todb(x):
    return 20.0 * np.log10(np.maximum(np.abs(x), 1e-12))


def rnd(*key):
    """Zufall mit festem Startwert: gleicher Name, gleicher Klang."""
    return np.random.default_rng(zlib.crc32(':'.join(str(k) for k in key).encode()))


def rms(x):
    return float(np.sqrt(np.mean(np.square(x)) + 1e-24))


def peak(x):
    return float(np.max(np.abs(x))) if len(x) else 0.0


def unit(x):
    """Auf Spitzenwert 1 bringen."""
    p = peak(x)
    return x / p if p > 0 else x


def jit(r, v, amount):
    """Wert zufällig um einen Anteil verändern (z. B. 0.05 = rund 5 %)."""
    return v * (1.0 + amount * np.clip(r.standard_normal(), -2, 2))


def curve(points, f):
    """Kurve über der Frequenz: Stützstellen [(Hz, Wert), ...], dazwischen logarithmisch."""
    if np.isscalar(points):
        return np.full(np.shape(f), float(points))
    p = np.array(points, dtype=float)
    return np.interp(np.log2(np.maximum(f, 1.0)), np.log2(p[:, 0]), p[:, 1])


def mix(n, *parts):
    """Schichten zusammenlegen: Teile sind (Signal, Startzeit in s, Pegel in dB)."""
    out = np.zeros(n)
    for x, at, gain in parts:
        put(out, x, at, float(db(gain)))
    return out


def put(dst, x, at=0.0, gain=1.0):
    """Signal ab der Zeit at (s) dazurechnen, Überstand wird abgeschnitten."""
    i = int(round(at * SR))
    j = 0
    if i < 0:
        j, i = -i, 0
    m = min(len(x) - j, len(dst) - i)
    if m > 0:
        dst[i:i + m] += gain * x[j:j + m]
    return dst


def put_ring(dst, x, at=0.0, gain=1.0):
    """Wie put, aber im Kreis: Was hinten übersteht, kommt vorn wieder herein (für Schleifen)."""
    n = len(dst)
    i = int(round(at * SR)) % n
    idx = (i + np.arange(len(x))) % n
    np.add.at(dst, idx, gain * x)
    return dst


def fade(x, fin=0.0, fout=0.0):
    x = x.copy()
    a, b = n_(fin) if fin > 0 else 0, n_(fout) if fout > 0 else 0
    if a:
        x[:a] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)
    if b:
        b = min(b, len(x))
        x[-b:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(1, b + 1) / b)
    return x


def env(n, points):
    """Hüllkurve aus Stützstellen [(Zeit s, Wert), ...], gerade verbunden."""
    p = np.array(points, dtype=float)
    return np.interp(t_(n), p[:, 0], p[:, 1])


def decay(n, t60, attack=0.0):
    """Abklingen um 60 dB in t60 Sekunden, wahlweise mit weichem Einsatz."""
    e = np.exp(-LN1000 * t_(n) / t60)
    if attack > 0:
        a = min(n, n_(attack))
        e[:a] *= 0.5 - 0.5 * np.cos(np.pi * (np.arange(a) + 0.5) / a)
    return e


# ---------------------------------------------------------------- Filter
def _sos(kind, f, order):
    return signal.butter(order, f, kind, fs=SR, output='sos')


def lp(x, f, order=2):
    return signal.sosfilt(_sos('low', min(f, 23000), order), x)


def hp(x, f, order=2):
    return signal.sosfilt(_sos('high', f, order), x)


def bp(x, lo, hi, order=2):
    return signal.sosfilt(_sos('band', [lo, min(hi, 23000)], order), x)


def _rbj(kind, f, q, gain):
    a = 10 ** (gain / 40)
    w = 2 * np.pi * min(f, 23000) / SR
    c, s = np.cos(w), np.sin(w)
    al = s / (2 * q)
    if kind == 'peak':
        b0, b1, b2, a0, a1, a2 = 1 + al * a, -2 * c, 1 - al * a, 1 + al / a, -2 * c, 1 - al / a
    elif kind == 'low':
        k = 2 * np.sqrt(a) * al
        b0, b1, b2 = a * ((a + 1) - (a - 1) * c + k), 2 * a * ((a - 1) - (a + 1) * c), a * ((a + 1) - (a - 1) * c - k)
        a0, a1, a2 = (a + 1) + (a - 1) * c + k, -2 * ((a - 1) + (a + 1) * c), (a + 1) + (a - 1) * c - k
    else:
        k = 2 * np.sqrt(a) * al
        b0, b1, b2 = a * ((a + 1) + (a - 1) * c + k), -2 * a * ((a - 1) + (a + 1) * c), a * ((a + 1) + (a - 1) * c - k)
        a0, a1, a2 = (a + 1) - (a - 1) * c + k, 2 * ((a - 1) - (a + 1) * c), (a + 1) - (a - 1) * c - k
    return np.array([b0, b1, b2]) / a0, np.array([1.0, a1 / a0, a2 / a0])


def peq(x, f, q, gain):
    """Glockenfilter: hebt oder senkt einen Bereich um f."""
    b, a = _rbj('peak', f, q, gain)
    return signal.lfilter(b, a, x)


def shelf(x, f, gain, kind='low', q=0.71):
    b, a = _rbj(kind, f, q, gain)
    return signal.lfilter(b, a, x)


def ring_filter(fn, x):
    """Filter auf eine Schleife anwenden, ohne dass am Anfang ein Einschwingen hörbar wird."""
    n = len(x)
    return fn(np.concatenate([x, x, x]))[2 * n:3 * n]


@njit(cache=True, fastmath=True)
def _svf(x, g, k, mode):
    """Bewegliches Filter (Topologie-erhaltend). mode 0 Tief, 1 Band, 2 Hoch."""
    n = len(x)
    y = np.empty(n)
    s1 = 0.0
    s2 = 0.0
    for i in range(n):
        gi = g[i]
        ki = k[i]
        d = 1.0 / (1.0 + gi * (gi + ki))
        v3 = x[i] - s2
        v1 = d * (s1 + gi * v3)
        v2 = s2 + gi * v1
        s1 = 2.0 * v1 - s1
        s2 = 2.0 * v2 - s2
        if mode == 0:
            y[i] = v2
        elif mode == 1:
            y[i] = ki * v1
        else:
            y[i] = x[i] - ki * v1 - v2
    return y


def sweep(x, f, q=1.0, mode='band'):
    """Filter mit bewegter Frequenz. f und q dürfen Felder sein."""
    n = len(x)
    f = np.broadcast_to(np.asarray(f, dtype=float), (n,))
    q = np.broadcast_to(np.asarray(q, dtype=float), (n,))
    g = np.tan(np.pi * np.clip(f, 10, 0.45 * SR) / SR)
    return _svf(x.astype(np.float64), g, 1.0 / np.maximum(q, 0.05), {'low': 0, 'band': 1, 'high': 2}[mode])


# ---------------------------------------------------------------- Rauschen
def white(n, r):
    return r.standard_normal(n)


def tfnoise(dur, r, gain, t60, per_oct=3, lo=25.0, hi=20000.0, t60b=None, mixb=-30.0, attack=None):
    """Rauschen mit eigener Lautstärke und Abklingzeit je Frequenz.

    gain  Kurve in dB, 0 überall = rosa Rauschen (fürs Ohr ausgewogen)
    t60   Kurve in Sekunden bis -60 dB; t60b/mixb: zweite, längere Stufe mit Pegel mixb in dB
    attack  Kurve in Sekunden: weicher Einsatz je Frequenz
    Ergebnis hat am Anfang den Effektivwert 1.
    """
    n = n_(dur)
    m = next_fast_len(n + 4096)
    X = rfft(r.standard_normal(m))
    f = rfftfreq(m, 1 / SR)
    lf = np.log2(np.maximum(f, 1.0))
    X = X / np.sqrt(np.maximum(f, 10.0))
    cs = 2.0 ** np.arange(np.log2(lo), np.log2(hi) + 1e-9, 1.0 / per_oct)
    g = db(curve(gain, cs))
    T = curve(t60, cs)
    Tb = curve(t60b, cs) if t60b is not None else None
    A = curve(attack, cs) if attack is not None else None
    t = t_(n)
    out = np.zeros(n)
    ref = 0.0
    for i, c in enumerate(cs):
        d = np.abs(lf - np.log2(c)) * per_oct
        sel = np.nonzero(d < 1.0)[0]
        if not len(sel) or g[i] < 1e-5:
            continue
        a, b = sel[0], sel[-1] + 1
        Y = np.zeros(len(X), dtype=complex)
        Y[a:b] = X[a:b] * np.cos(np.pi / 2 * d[a:b])
        band = irfft(Y, m)[:n]
        band /= np.sqrt(np.mean(band ** 2)) + 1e-12
        e = np.exp(-LN1000 * t / max(T[i], 1e-4))
        if Tb is not None:
            e = e + db(mixb) * np.exp(-LN1000 * t / max(Tb[i], 1e-4))
        if A is not None and A[i] > 0:
            e = e * (1.0 - np.exp(-3.0 * t / A[i]))
        out += g[i] * band * e
        ref += g[i] ** 2
    return out / np.sqrt(ref + 1e-12)


def ring_noise(n, r, gain, hi=20000.0):
    """Nahtlos laufendes Rauschen der Länge n mit Klangfarbe gain (dB über rosa), Effektivwert 1."""
    f = rfftfreq(n, 1 / SR)
    mag = db(curve(gain, f)) / np.sqrt(np.maximum(f, 15.0))
    mag[(f < 16) | (f > hi)] = 0
    ph = r.uniform(0, 2 * np.pi, len(f))
    mag = mag * np.sqrt(r.chisquare(2, len(f)) / 2)
    x = irfft(mag * np.exp(1j * ph), n)
    return x / rms(x)


def ring_lfo(n, r, lo, hi):
    """Langsame Zufallsbewegung zwischen lo und hi Hertz, nahtlos, ungefähr im Bereich -1 bis 1."""
    f = rfftfreq(n, 1 / SR)
    sel = (f >= lo) & (f <= hi)
    if not sel.any():
        sel = np.zeros(len(f), bool)
        sel[1] = True
    m = np.zeros(len(f), dtype=complex)
    k = int(sel.sum())
    m[sel] = np.exp(1j * r.uniform(0, 2 * np.pi, k)) * np.sqrt(r.chisquare(2, k) / 2)
    x = irfft(m, n)
    return x / (np.max(np.abs(x)) + 1e-12)


def ring_osc(n, f, r=None, phase=None):
    """Sinus, dessen Frequenz so gerundet ist, dass er in die Schleife passt."""
    k = max(1, round(f * n / SR))
    ph = phase if phase is not None else (r.uniform(0, 2 * np.pi) if r is not None else 0.0)
    return np.sin(2 * np.pi * k * np.arange(n) / n + ph)


# ---------------------------------------------------------------- Eigenschwingungen
@njit(cache=True, fastmath=True)
def _modes(n, w, d, a, p):
    out = np.zeros(n)
    for k in range(len(w)):
        c = np.cos(w[k])
        s = np.sin(w[k])
        e = np.exp(-d[k])
        re = a[k] * np.cos(p[k])
        im = a[k] * np.sin(p[k])
        cr = c * e
        ci = s * e
        for i in range(n):
            out[i] += im
            t = re * cr - im * ci
            im = re * ci + im * cr
            re = t
            if (i & 1023) == 0 and abs(re) + abs(im) < 1e-7:
                break
    return out


def modes(n, f, t60, a, phase=None):
    """Summe abklingender Schwingungen."""
    f = np.asarray(f, dtype=float)
    ok = (f > 20) & (f < 21000)
    f = f[ok]
    t60 = np.broadcast_to(np.asarray(t60, dtype=float), ok.shape)[ok]
    a = np.broadcast_to(np.asarray(a, dtype=float), ok.shape)[ok]
    p = np.zeros(len(f)) if phase is None else np.broadcast_to(np.asarray(phase, dtype=float), ok.shape)[ok]
    if not len(f):
        return np.zeros(n)
    return _modes(n, 2 * np.pi * f / SR, LN1000 / (np.maximum(t60, 1e-4) * SR), a.copy(), p.copy())


def contact(f, ms):
    """Wie stark ein Stoß von ms Millisekunden Dauer die Frequenz f anregt (halber Sinus)."""
    x = 2 * np.asarray(f, dtype=float) * ms * 1e-3
    den = 1 - x ** 2
    den = np.where(np.abs(den) < 1e-3, 1e-3, den)
    return np.minimum(np.abs(np.cos(np.pi * x / 2) / den) + 0.02 / (1 + x), 1.0)


def plate(a, b, h, c=5200.0, fmax=12000.0, count=140):
    """Biegeschwingungen einer Platte (Maße in m, c = Schallgeschwindigkeit im Material)."""
    k = 0.4534 * c * h
    m = np.arange(1, 60)
    f = k * ((m[:, None] / a) ** 2 + (m[None, :] / b) ** 2)
    M, N = np.meshgrid(m, m, indexing='ij')
    sel = f < fmax
    f, M, N = f[sel], M[sel], N[sel]
    o = np.argsort(f)[:count]
    return f[o], M[o], N[o]


def bar(length, h, c=5100.0, count=9):
    """Biegeschwingungen eines freien Stabs mit Dicke h."""
    k = np.arange(1, count + 1)
    lam = (2 * k + 1) * np.pi / 2
    lam[0] = 4.730
    return lam ** 2 / (2 * np.pi * length ** 2) * c * h / np.sqrt(12)


def tube(length, d, wall, c=5100.0, count=6, rings=4):
    """Rohr oder Rolle: Biegung des ganzen Rohrs und Schwingen des Querschnitts."""
    inner = d - 2 * wall
    kap = np.sqrt(d * d + inner * inner) / 4
    k = np.arange(1, count + 1)
    lam = (2 * k + 1) * np.pi / 2
    lam[0] = 4.730
    bend = lam ** 2 / (2 * np.pi * length ** 2) * c * kap
    rad = (d - wall) / 2
    q = np.arange(2, 2 + rings)
    oval = wall / (np.sqrt(12) * rad * rad) * c * q * (q * q - 1) / np.sqrt(q * q + 1) / (2 * np.pi)
    return np.concatenate([bend, oval])


def strike(n, f, t60, r, ms=0.4, tilt=0.0, spread=0.6, gains=None):
    """Schlag auf einen Körper mit den Eigenfrequenzen f.

    ms = Dauer des Stoßes (kurz = hart und hell), tilt = dB je Oktave, spread = Zufall der Einzelstärken.
    """
    f = np.asarray(f, dtype=float)
    a = contact(f, ms) * 2.0 ** (tilt / 6.02 * np.log2(np.maximum(f, 20) / 1000.0))
    a = a * np.exp(spread * r.standard_normal(len(f)))
    if gains is not None:
        a = a * gains
    x = modes(n, f, t60, a * r.choice([-1.0, 1.0], len(f)))
    return x / (np.sqrt(np.sum(a ** 2)) + 1e-12)


def damp_t60(f, low, high, ref=1000.0):
    """Abklingzeit je Eigenschwingung: tiefe klingen low Sekunden, bei 10 kHz nur noch high."""
    f = np.asarray(f, dtype=float)
    p = np.log(high / low) / np.log(10000.0 / ref)
    return low * np.maximum(f / ref, 0.3) ** p


# ---------------------------------------------------------------- Stöße
def blast(n, ms, b=1.1, rise=0.02):
    """Druckwelle: harter Anstieg, Abfall, Unterdruck (Friedlander-Form). ms = Dauer der Druckphase."""
    t = t_(n) * 1000.0 / ms
    x = (1 - t) * np.exp(-b * t)
    a = max(1, n_(rise / 1000.0))
    x[:a] *= np.arange(1, a + 1) / a
    return x


def drop(n, f0, f1, tau, t60, attack=0.0008, phase=0.0):
    """Tiefer Schlag: Sinus, dessen Tonhöhe von f0 auf f1 fällt (tau = Zeitkonstante in s)."""
    t = t_(n)
    f = f1 + (f0 - f1) * np.exp(-t / tau)
    ph = 2 * np.pi * np.cumsum(f) / SR + phase
    return np.sin(ph) * decay(n, t60, attack)


def nwave(n, ms):
    """Überschallknall eines Geschosses: Form wie ein N."""
    m = max(4, n_(ms / 1000.0))
    x = np.zeros(n)
    x[:min(m, n)] = np.linspace(1, -1, m)[:n]
    return lp(x, 19000, 2)


@njit(cache=True, fastmath=True)
def _grains(n, pos, f, d, a, ph):
    out = np.zeros(n)
    for k in range(len(pos)):
        w = 2 * np.pi * f[k] / 48000.0
        c = np.cos(w)
        s = np.sin(w)
        e = np.exp(-6.907755 / (d[k] * 48000.0))
        re = a[k] * np.cos(ph[k])
        im = a[k] * np.sin(ph[k])
        m = min(n - pos[k], int(d[k] * 48000.0 * 1.2) + 2)
        for i in range(m):
            out[pos[k] + i] += im
            t = e * (re * c - im * s)
            im = e * (re * s + im * c)
            re = t
    return out


def grains(dur, r, count, when, f, t60, amp_pow=1.6, floor=0.02):
    """Wolke aus vielen winzigen Schlägen: Splitter, Papier, Knistern.

    when = Funktion, die aus gleichverteiltem Zufall 0..1 Zeiten in s macht
    f, t60 = (kleinster, größter) Wert; amp_pow: groß = wenige laute, viele leise Körner
    """
    n = n_(dur)
    t = np.clip(when(r.uniform(0, 1, count)), 0, dur - 0.002)
    pos = (t * SR).astype(np.int64)
    ff = np.exp(r.uniform(np.log(f[0]), np.log(f[1]), count))
    d = np.exp(r.uniform(np.log(t60[0]), np.log(t60[1]), count))
    a = floor + r.uniform(0, 1, count) ** (amp_pow * 2)
    a = a * r.choice([-1.0, 1.0], count)
    return _grains(n, pos, ff, d, a, r.uniform(0, 1.2, count))


# ---------------------------------------------------------------- Sättigung, Echo, Hall
def sat(x, drive=6.0, bias=0.0, over=4):
    """Weiche Sättigung mit Überabtastung. drive in dB, bias macht gerade Obertöne."""
    g = float(db(drive))
    y = signal.resample_poly(x, over, 1) if over > 1 else x
    y = np.tanh(g * y + bias) - np.tanh(bias)
    y /= np.tanh(g + abs(bias)) + abs(np.tanh(bias)) * 0.5
    y = signal.resample_poly(y, 1, over) if over > 1 else y
    return y[:len(x)]


def conv(x, ir, n=None):
    y = signal.fftconvolve(x, ir)
    return y[:n] if n else y


def taps(n, points, r=None, lpf=None):
    """Einzelne Rückwürfe: [(Zeit s, Pegel dB, Grenzfrequenz Hz), ...] als Raumantwort."""
    ir = np.zeros(n)
    for t, g, f in points:
        m = n_(0.004)
        d = np.zeros(m)
        d[0] = 1.0
        d = lp(d, f, 1)
        put(ir, d, t, float(db(g)))
    return ir


def tail_ir(dur, r, t60, gain=0.0, predelay=0.008, build=0.02):
    """Dichter Nachhall als Raumantwort, Energie 1."""
    x = tfnoise(dur, r, gain, t60, per_oct=2, lo=60, hi=16000)
    b = n_(build)
    x[:b] *= np.sin(np.linspace(0, np.pi / 2, b)) ** 1.5
    # Rosa Rauschen ist für eine Raumantwort zu dunkel, deshalb um 3 dB je Oktave anheben
    f = rfftfreq(len(x), 1 / SR)
    x = irfft(rfft(x) * np.sqrt(np.maximum(f, 40) / 1000.0), len(x))
    ir = np.concatenate([np.zeros(n_(predelay)), x])
    return ir / np.sqrt(np.sum(ir ** 2))


# ---------------------------------------------------------------- Messen
def _kw():
    """Bewertungsfilter nach ITU-R BS.1770 für 48 kHz."""
    return ([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585],
            [1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621])


def kweight(x):
    b1, a1, b2, a2 = _kw()
    return signal.lfilter(b2, a2, signal.lfilter(b1, a1, x, axis=0), axis=0)


def loudness(x, win=0.4):
    """Größte Lautheit in einem Fenster von win Sekunden (LUFS). Kurze Klänge werden mit Stille aufgefüllt."""
    y = np.atleast_2d(x.T).T if x.ndim > 1 else x[:, None]
    w = n_(win)
    p = np.sum(kweight(np.vstack([y, np.zeros((w, y.shape[1]))])) ** 2, axis=1)
    c = np.concatenate([[0.0], np.cumsum(p)])
    e = (c[w:] - c[:-w]) / w
    return float(-0.691 + 10 * np.log10(np.max(e) + 1e-14))


def centroid(x):
    """Klangschwerpunkt in Hertz."""
    p = np.abs(rfft(x)) ** 2
    f = rfftfreq(len(x), 1 / SR)
    return float(np.sum(f * p) / (np.sum(p) + 1e-20))


def trim(x, floor=-62.0, tail=0.01):
    """Stille am Ende abschneiden und weich ausblenden."""
    y = np.abs(x)
    th = peak(x) * float(db(floor))
    k = n_(0.005)
    e = np.convolve(y, np.ones(k) / k, 'same')
    idx = np.nonzero(e > th)[0]
    end = min(len(x), (idx[-1] if len(idx) else 0) + n_(tail))
    return fade(x[:end], 0, min(tail * 2, end / SR * 0.5))
