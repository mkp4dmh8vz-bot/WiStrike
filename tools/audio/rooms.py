"""Raumantworten: frühe Rückwürfe aus einem Quadermodell des Raums, danach dichter Nachhall. Stereo."""
from synth import *
from registry import sound

# Maße in m, Rückwurf je Wand, Nachhallzeiten in s je Frequenz, Länge, Verhältnis früh zu spät in dB, Klangfarbe des Nachhalls
ROOMS = {
    'hall':    ((60, 14, 42), .80, [(80, 2.3), (250, 2.2), (1000, 1.9), (3000, 1.25), (8000, .55)], 2.6, -3, [(80, -4), (250, 0), (1500, 0), (5000, -4), (12000, -12)]),
    'rack':    ((40, 16, 3.6), .74, [(80, 1.6), (250, 1.4), (1000, 1.05), (3000, .70), (8000, .34)], 1.7, 1, [(80, -6), (250, 0), (1500, -1), (5000, -5), (12000, -14)]),
    'room':    ((13, 3.2, 11), .58, [(80, .60), (250, .50), (1000, .42), (3000, .36), (8000, .24)], .62, 2, [(80, -6), (250, 0), (1500, 0), (5000, -3), (12000, -9)]),
    'trailer': ((13.4, 2.6, 2.5), .70, [(80, .55), (250, .50), (1000, .36), (3000, .24), (8000, .13)], .55, 4, [(80, 0), (200, 4), (700, 1), (3000, -5), (12000, -16)]),
    'outdoor': ((90, 60, 70), .30, [(80, 1.1), (250, 1.2), (1000, .9), (3000, .5), (8000, .2)], 1.3, 3, [(80, -6), (250, 0), (1500, -2), (5000, -8), (12000, -18)]),
}


def room_ir(r, dims, refl, t60, dur, early_db, tone):
    n = n_(dur)
    out = np.zeros((n, 2))
    L = np.array(dims, dtype=float)
    src, ear = L * [.38, .12, .55], L * [.55, .12, .40]
    if L[1] < 5:
        src[1], ear[1] = 1.4, 1.6
    direct = np.linalg.norm(src - ear)
    order = 5
    k = np.arange(-order, order + 1)
    for a in k:
        for b in k:
            for c in k:
                m = np.array([a, b, c])
                o = np.abs(m).sum()
                if o == 0 or o > order:
                    continue
                img = np.where(m % 2 == 0, m * L + src, m * L + L - src)
                v = img - ear
                d = np.linalg.norm(v)
                t = (d - direct) / 343 + .0025
                if t > min(.16, dur * .5):
                    continue
                g = refl ** o / d * direct
                side = v[0] / d
                q = np.zeros(n_(.003))
                q[0] = 1
                q = lp(q, max(900, 9500 * .80 ** o), 1)
                for ch, s in ((0, -1), (1, 1)):
                    put(out[:, ch], q, t + (s * -side + 1) * .00031, g * (1 + .5 * s * side) * r.choice([1, -1], p=[.8, .2]))
    early = np.sqrt(np.sum(out ** 2) / 2)
    out *= float(db(early_db)) / early
    start = min(.055, .02 + (np.prod(L) ** (1 / 3)) / 343 * .6)
    for ch in (0, 1):
        x = tfnoise(dur, r, tone, t60, per_oct=2, lo=50, hi=15000)
        f = rfftfreq(n, 1 / SR)
        x = irfft(rfft(x) * np.sqrt(np.maximum(f, 60) / 1000), n)
        b = n_(start * 1.6)
        x[:b] *= np.sin(np.linspace(0, np.pi / 2, b)) ** 2
        out[:, ch] += x / np.sqrt(np.sum(x ** 2))
    out = np.stack([fade(hp(out[:, ch], 60, 2), 0, dur * .25) for ch in (0, 1)], axis=1)
    return out / np.sqrt(np.sum(out ** 2) / 2)


for _k, _a in ROOMS.items():
    sound(f'ir_{_k}', 'raum', 1, 0, ir=True, kbps=112, note=f'Raumantwort {_k}')(lambda r, i, a=_a: room_ir(r, *a))
