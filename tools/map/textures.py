# Erzeugt die kachelbaren Grundoberflächen: python3 tools/map/textures.py
# layers_c.webp: Farbe (untereinander, je 512 px), layers_n.webp: Normale x/y und Rauheit, floor.webp: Hallenboden
import os, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'textures'))
N = 512
rs = np.random.RandomState(7)
def noise(n, lo, hi, p=1.0, ax=(1, 1)):            # periodisches Rauschen im Frequenzband lo..hi (Wellen je Kachel)
    f = np.fft.fftfreq(n) * n; fx, fy = np.meshgrid(f * ax[0], f * ax[1]); r = np.hypot(fx, fy)
    a = np.where((r >= lo) & (r <= hi), 1 / np.maximum(r, 1) ** p, 0)
    v = np.fft.ifft2(np.fft.fft2(rs.randn(n, n)) * a).real
    return v / (v.std() + 1e-9)
def blur(a, s): return gaussian_filter(a, s, mode='wrap')
def scratches(n, count, lmin, lmax, ang=None, w=0.6):
    a = np.zeros((n, n)); 
    for _ in range(count):
        L = rs.uniform(lmin, lmax); t = rs.uniform(0, np.pi) if ang is None else ang + rs.normal(0, .05); x, y = rs.uniform(0, n, 2); s = np.arange(0, L, .5)
        b = rs.normal(0, .002); xx = (x + np.cos(t + b * s) * s).astype(int) % n; yy = (y + np.sin(t + b * s) * s).astype(int) % n; a[yy, xx] = np.maximum(a[yy, xx], rs.uniform(.3, 1))
    return blur(a, w)
def cells(n, k):                                    # Voronoi-Zellen für Zinkblume
    p = rs.uniform(0, n, (k, 2)); v = rs.uniform(0, 1, k); yy, xx = np.mgrid[0:n, 0:n]; best = np.full((n, n), 1e9); idx = np.zeros((n, n), int)
    for i, (x, y) in enumerate(p):
        dx = np.abs(xx - x); dx = np.minimum(dx, n - dx); dy = np.abs(yy - y); dy = np.minimum(dy, n - dy); d = dx * dx + dy * dy; m = d < best; best[m] = d[m]; idx[m] = i
    return v[idx]
yy, xx = np.mgrid[0:N, 0:N] / N
G = lambda v: np.repeat(np.clip(v, 0, 1)[..., None], 3, 2)
L = []                                             # (Farbe, Höhe, Rauheit, Normalenstärke)
def add(c, h, r, k): L.append((c if c.ndim == 3 else G(c), h, np.clip(r, .04, 1) if np.ndim(r) else np.full((N, N), r), k))
fine, mid, big = noise(N, 60, 250, .3), noise(N, 6, 60, .8), noise(N, 1, 6, .6)
# 0 Lack
s = scratches(N, 26, 20, 120); add(.80 + .010 * mid + .012 * big - .03 * np.clip(noise(N, 20, 90, .5) - 1.9, 0, 2) + .05 * s, .25 * noise(N, 40, 120, .4) - s, .46 + .03 * mid + .1 * s, .35)
# 1 Verzinkt
z = cells(N, 420); add(.74 + .10 * (z - .5) + .012 * fine + .02 * big, .4 * z + .1 * fine, .42 + .12 * (z - .5) + .03 * big, .25)
# 2 Stahl gebürstet
b = noise(N, 1, 250, .2, (.04, 1)); add(.74 + .04 * b + .02 * big, b, .30 + .04 * b, .18)
# 3 Holz (Maserung längs u)
w = noise(N, 2, 60, .9, (.05, 1)); g = np.sin((yy * 9 + .22 * noise(N, 1, 5, .8, (.2, 1))) * 2 * np.pi); f = noise(N, 20, 250, .3, (.03, 1)); v = np.clip(.62 + .07 * w + .035 * g + .05 * f - .02 * big, .2, 1)
c = np.stack([v * 1.05, v * .86, v * .62], 2); knots = blur((rs.rand(N, N) > .99996).astype(float), 5) * 260; c *= 1 - .5 * np.clip(knots, 0, 1)[..., None]; add(np.clip(c, 0, 1), w + f, .78 + .04 * w, .6)
# 4 Karton
fb = noise(N, 30, 250, .2, (.35, 1)); v = .66 + .018 * fb + .015 * mid + .02 * big + .008 * np.sin(yy * 2 * np.pi * 80); add(np.clip(np.stack([v * 1.04, v * .82, v * .585], 2), 0, 1), fb * .5, .82, .25)
# 5 Gurt (Gewebe, eine Verbindungsnaht je Meter)
weave = np.sin(xx * 2 * np.pi * 128) * np.sin(yy * 2 * np.pi * 128); seam = np.exp(-((np.minimum(yy, 1 - yy)) / .006) ** 2); sc = scratches(N, 30, 60, 300, np.pi / 2, 1.2)
add(np.clip(.62 + .03 * weave + .05 * mid + .10 * sc + .22 * seam + .03 * big, 0, 1), weave + 3 * seam, .62 - .1 * sc, .4)
# 6 Beton (Wand, Sockel)
pores = blur((rs.rand(N, N) > .9985).astype(float), .8) * 3; add(.72 + .035 * mid + .05 * big + .01 * fine - .18 * np.clip(pores, 0, 1), mid * .6 - 2 * pores, .78, .5)
# 7 Trapezblech: vier Rippen je Kachel
q = (xx * 4) % 1; rib = np.clip((np.abs(q - .5) - .16) / .08, 0, 1); add(.80 - .10 * (1 - rib) * 1 + .012 * mid, rib * 26, .5, 1.0)
# 8 Sandwichpaneel: Fuge am Rand, feine Linien
e = np.minimum(xx, 1 - xx); joint = np.exp(-(e / .006) ** 2); ln = np.exp(-(((xx * 8) % 1 - .5) / .03) ** 2); add(.86 - .45 * joint - .012 * ln + .008 * mid + .012 * big, -8 * joint - .8 * ln + .2 * mid, .45 + .03 * mid + .3 * joint, .7)
# 9 Folie: schräge Falten
u = noise(N, 3, 120, .7, (.25, 1)); add(.82 + .05 * u, u * 4, np.clip(.22 + .06 * u, .08, .6), .9)
# 10 Kunststoff
add(.80 + .008 * fine + .015 * big + .05 * scratches(N, 40, 10, 60), .3 * fine, .48 + .03 * mid, .3)
# 11 Warnstreifen
st = ((xx + yy) * 2 % 1) < .5; wear = np.clip(noise(N, 8, 120, .6) - 1.5, 0, 1); c = np.where(st[..., None], np.array([.93, .70, .06]), np.array([.07, .07, .075])); c = c * (1 - .4 * wear[..., None]) + .25 * wear[..., None]; add(np.clip(c, 0, 1), mid * .2, .5 + .2 * wear, .3)
# 12 Rolle: Stahl mit Laufspuren quer, damit man das Drehen sieht
m = noise(N, 6, 60, .4, (.05, 1)); mark = np.exp(-((((yy * 5.2) % 1) - .5) / .06) ** 2) * (np.abs(xx - .5) < .42); add(np.clip(.66 + .05 * m - .16 * mark + .03 * big, 0, 1), m * .4, .34 + .05 * m + .1 * mark, .2)
# 13 Kette: Glieder längs v
q = (yy * 26) % 1; link = (np.abs(q - .5) < .36) & (np.abs(xx - .5) < .34); pin = (np.hypot((q - .5) / 1.0, (xx - .5) * 2.4) < .16); add(np.clip(.22 + .30 * link + .22 * pin + .02 * fine, 0, 1), 9. * blur(link.astype(float), 2) + 5 * pin, np.where(link, .36, .8), .8)
# 14 Stoff, Dämmung, Plane
wv = np.sin(xx * 2 * np.pi * 64) + np.sin(yy * 2 * np.pi * 64); add(.8 + .02 * wv + .02 * big, wv + mid, .85, .3)
# 15 Schwarzes Lochblech / Lamellen
q = (yy * 12) % 1; add(.55 + .35 * np.clip((q - .2) / .5, 0, 1), 10 * np.abs(q - .5), .55, .9)
col = np.concatenate([np.clip(l[0], 0, 1) for l in L], 0); nor = []
for _, h, r, k in L:
    h = h.astype(float); gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k * .22; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k * .22; l = np.sqrt(gx * gx + gy * gy + 1); nor.append(np.stack([-gx / l * .5 + .5, -gy / l * .5 + .5, r], 2))
save = lambda a, n, q: (Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{root}/{n}', quality=q, method=6), print(n, a.shape, os.path.getsize(f'{root}/{n}') // 1024, 'KB'))
save(col, 'layers_c.webp', 86); save(np.concatenate(nor, 0), 'layers_n.webp', 88)
# Hallenboden 1024 px = 6 m: R Helligkeit, G Rauheit, B Höhe
n = 1024; big, mid, fine = noise(n, 1, 7, .5), noise(n, 5, 70, .9), noise(n, 80, 500, .2); cloud = noise(n, 2, 40, 1.1)
tr = np.zeros((n, n))
for _ in range(16):                                 # Reifenspuren
    a = rs.uniform(0, 2 * np.pi); c = rs.normal(0, .0012); p = rs.uniform(0, n, 2); s = np.arange(0, rs.uniform(400, 1500)); h = a + c * s
    x = p[0] + np.cumsum(np.cos(h)); y = p[1] + np.cumsum(np.sin(h)); fade = np.sin(np.linspace(0, np.pi, len(s))) * rs.uniform(.25, .9)
    for o in np.linspace(-9, 9, 19): tr[(y + np.sin(h + np.pi / 2) * o).astype(int) % n, (x + np.cos(h + np.pi / 2) * o).astype(int) % n] += fade * .5
tr = np.clip(blur(tr, 1.6), 0, 1) * np.clip(.7 + .3 * noise(n, 10, 120, .5), 0, 1); sc = scratches(n, 90, 20, 160, None, .7); sp = np.clip(noise(n, 20, 200, .6) - 2.3, 0, 1); dust = np.clip(cloud * .5 + .3, 0, 1)
lum = .60 + .030 * big + .028 * cloud + .012 * mid + .010 * fine - .13 * tr - .10 * sp + .06 * sc; ro = .34 + .05 * cloud + .10 * dust + .10 * tr + .03 * mid + .16 * sc
save(np.stack([lum, ro, .5 + .06 * mid + .05 * fine - .2 * sc], 2), 'floor.webp', 86)
