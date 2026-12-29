# Erzeugt die gemeinsamen Texturen der Modelle: Feinstruktur, Abnutzung und Aufkleber.
# Aufruf: tools/heavy.sh /home/claude/tools-env/blender/bin/python tools/models/textures.py [detail] [wear] [decals]
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'models', 'weapons')
RNG = np.random.default_rng(4711)


def norm(a, lo=1, hi=99):
    """Werte auf 0..1 spreizen, Ausreißer abschneiden."""
    p, q = np.percentile(a, [lo, hi])
    return np.clip((a - p) / (q - p + 1e-9), 0, 1)


def band_noise(n, lo, hi, aniso=(1.0, 1.0), seed=0):
    """Kachelbares Rauschen: Wellenlängen zwischen lo und hi Pixeln. aniso > 1 streckt das Muster in dieser Achse."""
    r = np.random.default_rng(seed)
    f = np.fft.fft2(r.standard_normal((n, n)))
    fy = np.fft.fftfreq(n)[:, None] * aniso[1]
    fx = np.fft.fftfreq(n)[None, :] * aniso[0]
    k = np.sqrt(fx * fx + fy * fy)
    m = np.exp(-(k * lo * 0.7) ** 2) * (1 - np.exp(-(k * hi * 0.7) ** 2))
    a = np.real(np.fft.ifft2(f * m))
    return a / (a.std() + 1e-9)


def fractal(n, base, octaves=5, gain=0.55, seed=0, aniso=(1.0, 1.0)):
    out = np.zeros((n, n)); amp = 1.0
    for i in range(octaves):
        s = max(1.5, base / 2 ** i)
        out += amp * band_noise(n, s, s * 2.5, aniso, seed + i * 17); amp *= gain
    return out / out.std()


def worley(n, count, seed=0, jitter=0.9):
    """Kachelbare Zellen: liefert Abstand zum nächsten und zweitnächsten Punkt (in Pixeln)."""
    r = np.random.default_rng(seed)
    g = int(round(math.sqrt(count)))
    gx, gy = np.meshgrid(np.arange(g), np.arange(g))
    p = np.stack([gx, gy], -1).reshape(-1, 2) + 0.5 + (r.random((g * g, 2)) - 0.5) * jitter
    p = np.mod(p / g * n, n)
    t = cKDTree(p, boxsize=n)
    yy, xx = np.mgrid[0:n, 0:n]
    d, i = t.query(np.stack([xx, yy], -1).reshape(-1, 2) % n, k=2)
    return d[:, 0].reshape(n, n), d[:, 1].reshape(n, n), i[:, 0].reshape(n, n)


def make_detail(n=512):
    """Vier Höhenbilder in einem Bild. R Metall, G Kunststoff, B Holz, A Gewebe."""
    # Metall: gestrahltes Korn mit feinen Bearbeitungsspuren längs
    grain = band_noise(n, 1.6, 5, seed=1)
    brush = band_noise(n, 1.4, 6, aniso=(1.0, 28), seed=2)
    metal = 0.62 * grain + 0.55 * brush + 0.25 * band_noise(n, 10, 40, seed=3)
    # Kunststoff: Erodierstruktur aus kleinen Noppen
    d1, d2, _ = worley(n, 74 * 74, seed=5, jitter=1.0)
    peb = np.clip(d2 - d1, 0, 4) / 4
    poly = 1.1 * gaussian_filter(peb, 0.7, mode='wrap') + 0.12 * band_noise(n, 2, 6, seed=6)
    # Holz: Jahresringe in Längsrichtung (v), Poren als kurze dunkle Striche
    yy, xx = np.mgrid[0:n, 0:n] / n
    warp = 0.020 * band_noise(n, 90, 300, aniso=(1.0, 5.0), seed=8) + 0.0035 * band_noise(n, 14, 60, aniso=(1.0, 14), seed=9)
    ph = xx * 13 + warp * 13; rings = ph % 1.0
    rings = np.where(rings < 0.78, 1 - (rings / 0.78) ** 2.0, (rings - 0.78) / 0.22)
    depth = 0.55 + 0.45 * np.sin(np.floor(ph) * 2.4 + 0.7)          # jeder Jahresring anders kräftig
    pores = band_noise(n, 1.3, 5, aniso=(1.0, 24), seed=10)
    wood = 1 - (1 - gaussian_filter(rings, (3, 1.2), mode='wrap')) * 0.55 * depth - 0.12 * np.clip(pores - 0.5, 0, 3) + 0.05 * band_noise(n, 2, 9, aniso=(1.0, 30), seed=11)
    # Gewebe: Köper mit schrägen Rippen
    k = 48
    u = xx * k; v = yy * k
    twill = np.sin((u + v) * 2 * math.pi) * 0.5 + 0.5
    thread = np.abs(np.sin((u - v * 0.0) * math.pi * 2)) * 0.35 + np.abs(np.sin(v * math.pi * 2)) * 0.35
    fab = twill ** 0.8 * 0.75 + thread * 0.45 + 0.10 * band_noise(n, 2, 7, seed=13) + 0.10 * band_noise(n, 20, 90, seed=14)
    img = np.stack([norm(metal), norm(poly, 0.5, 99.5), norm(wood), norm(fab)], -1)
    # Alpha nicht auf 0 fallen lassen, sonst verwirft der Kompressor die Farbwerte darunter
    img[..., 3] = 0.12 + 0.88 * img[..., 3]
    Image.fromarray((img * 255 + 0.5).astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'detail.webp'), quality=88, method=6, exact=True, alpha_quality=80)
    return img


def make_wear(n=512):
    """R grobes Bruchmuster für Kanten, G Kratzer, B Schmutz und Fingerspuren."""
    chip = 0.75 * fractal(n, 48, 5, 0.62, seed=21) + 0.35 * band_noise(n, 3, 9, seed=22)
    S = 2; big = Image.new('L', (n * S, n * S), 0); dr = ImageDraw.Draw(big)
    r = np.random.default_rng(23)
    for i in range(190):
        x, y = r.random(2) * n * S
        L = r.choice([18, 34, 60, 130], p=[0.4, 0.3, 0.2, 0.1]) * S * (0.5 + r.random())
        a = r.normal(0.12, 0.35) if r.random() < 0.7 else r.random() * math.pi
        bend = r.normal(0, 0.12); lum = int(70 + 185 * r.random() ** 1.6)
        pts = []
        for t in np.linspace(0, 1, 9):
            pts.append((x + math.cos(a + bend * t) * L * t, y + math.sin(a + bend * t) * L * t))
        for ox in (-n * S, 0, n * S):
            for oy in (-n * S, 0, n * S):
                q = [(px + ox, py + oy) for px, py in pts]
                if max(p[0] for p in q) < 0 or min(p[0] for p in q) > n * S or max(p[1] for p in q) < 0 or min(p[1] for p in q) > n * S:
                    continue
                dr.line(q, fill=lum, width=1 if r.random() < 0.7 else 2)
    scr = np.asarray(big.resize((n, n), Image.LANCZOS), float) / 255
    scr = np.clip(scr * 1.7, 0, 1) * (0.55 + 0.45 * norm(band_noise(n, 30, 90, seed=24)))
    dirt = norm(fractal(n, 150, 6, 0.6, seed=31))
    img = np.stack([norm(chip, 0.5, 99.5), scr, dirt], -1)
    Image.fromarray((img * 255 + 0.5).astype(np.uint8), 'RGB').save(os.path.join(OUT, 'wear.webp'), quality=88, method=6)
    return img


# ---------------------------------------------------------------- Aufkleber und Aufdrucke
F = '/usr/share/fonts'
def font(kind, size):
    paths = {
        'narrow': F + '/truetype/liberation/LiberationSansNarrow-Bold.ttf',
        'anton': F + '/truetype/google-fonts/ofl/anton/Anton-Regular.ttf',
        'mono': F + '/truetype/dejavu/DejaVuSansMono-Bold.ttf',
        'sans': F + '/truetype/dejavu/DejaVuSans-Bold.ttf',
    }
    return ImageFont.truetype(paths[kind], size)


SS = 3            # Überabtastung
PX = 6.0          # Bildpunkte je Millimeter im fertigen Bild
INVENTORY = ['cutter', 'kp9', 'wp45', 'komp357', 'stapler50', 'rolli10', 'takt7', 'durchlauf50', 'knacker', 'schuett12', 'kr545', 'wr223',
             'kr762', 'wr556', 'komm308', 'hochregal338', 'he', 'flash', 'smoke', 'fire', 'bomb', 'vest', 'helm', 'kit']


def canvas(w_mm, h_mm, bg=(255, 255, 255, 0)):
    im = Image.new('RGBA', (int(w_mm * PX * SS), int(h_mm * PX * SS)), bg)
    return im, ImageDraw.Draw(im), PX * SS


def text(dr, xy, s, f, fill, anchor='mm'):
    dr.text(xy, s, font=f, fill=fill, anchor=anchor)


def fit_text(im, dr, s, kind, box, fill):
    """Text so groß wie möglich in das Feld setzen (x0, y0, x1, y1 in Bildpunkten)."""
    x0, y0, x1, y1 = box; size = int((y1 - y0) * 1.6)
    while size > 4:
        f = font(kind, size); b = dr.textbbox((0, 0), s, font=f)
        if b[2] - b[0] <= x1 - x0 and b[3] - b[1] <= y1 - y0: break
        size -= 1
    dr.text(((x0 + x1) / 2 - (b[0] + b[2]) / 2, (y0 + y1) / 2 - (b[1] + b[3]) / 2), s, font=f, fill=fill)


def barcode(dr, x0, y0, x1, y1, seed, fill=(18, 18, 18, 255)):
    r = np.random.default_rng(seed); x = x0; unit = (x1 - x0) / 62
    on = True
    while x < x1 - unit:
        w = unit * r.choice([1, 1, 2, 3])
        if on: dr.rectangle([x, y0, min(x + w, x1), y1], fill=fill)
        x += w; on = not on


def stripes(dr, w, h, step, c1, c2):
    dr.rectangle([0, 0, w, h], fill=c1)
    x = -h - step
    while x < w + h:
        dr.polygon([(x, h), (x + step, h), (x + step + h, 0), (x + h, 0)], fill=c2); x += step * 2


def worn(im, amount=0.35, seed=0, scale=10):
    """Abgegriffene Ränder und Löcher im Aufdruck."""
    a = np.asarray(im).copy(); h, w = a.shape[:2]
    r = np.random.default_rng(seed)
    def fld(s):
        k = r.standard_normal((h, w)); k = gaussian_filter(k, s); return k / (k.std() + 1e-9)
    nse = 0.6 * fld(scale) + 0.4 * fld(scale / 3.5)
    yy, xx = np.mgrid[0:h, 0:w]
    edge = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy)) / (PX * SS)
    m = np.clip((nse + 2.2 - amount * 3.0 + np.clip(edge, 0, 2.0) * 0.7) * 2.0, 0, 1)
    a[..., 3] = (a[..., 3] * m).astype(np.uint8)
    return Image.fromarray(a, 'RGBA')


WHITE = (236, 236, 230, 255); BLACK = (16, 17, 18, 255); YEL = (242, 183, 5, 255); ORA = (232, 118, 28, 255); BLU = (60, 138, 214, 255); RED = (206, 42, 30, 255)


def build_decals():
    items = []
    def put(name, im): items.append((name, im))
    def label(name, w, h, s, kind='narrow', fill=WHITE, wear=0.25, seed=1):
        im, dr, k = canvas(w, h, fill[:3] + (0,)); fit_text(im, dr, s, kind, (k * 0.3, k * 0.25, im.width - k * 0.3, im.height - k * 0.25), fill)
        put(name, worn(im, wear, seed) if wear else im)

    label('ws', 44, 6.5, 'WS LOGISTIK', 'anton', WHITE, 0.28, 2)
    label('ws_dark', 44, 6.5, 'WS LOGISTIK', 'anton', BLACK, 0.2, 3)
    label('ws_orange', 44, 6.5, 'WS LOGISTIK', 'anton', ORA, 0.28, 4)
    label('ws_blue', 44, 6.5, 'WS LOGISTIK', 'anton', BLU, 0.28, 5)
    label('wlz', 46, 3.6, 'WiStrike Logistikzentrum · Werk 7', 'narrow', WHITE, 0.15, 6)
    label('wlz_dark', 46, 3.6, 'WiStrike Logistikzentrum · Werk 7', 'narrow', BLACK, 0.15, 7)
    for nm, c1, c2, sd in [('hazard', YEL, BLACK, 8), ('hazard_orange', ORA, BLACK, 9), ('hazard_blue', BLU, WHITE, 10), ('hazard_red', RED, WHITE, 11)]:
        im, dr, k = canvas(64, 8); stripes(dr, im.width, im.height, k * 5.2, c1, c2); put(nm, worn(im, 0.42, sd, 12))
    # Inventaraufkleber, je Gerät einer
    for i, idn in enumerate(INVENTORY):
        im, dr, k = canvas(21, 9.4)
        dr.rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius=k * 1.1, fill=(238, 238, 232, 255))
        dr.rectangle([0, 0, im.width, k * 2.3], fill=(30, 74, 128, 255) if i % 2 else (40, 42, 46, 255))
        fit_text(im, dr, 'WS LOGISTIK  INVENTAR', 'narrow', (k * 0.8, k * 0.35, im.width - k * 0.8, k * 1.95), (255, 255, 255, 255))
        barcode(dr, k * 1.2, k * 2.9, im.width - k * 1.2, k * 6.2, 100 + i)
        no = f'{(i * 7919 + 1207) % 9000 + 1000}-{(i * 389 + 41) % 900 + 100}'
        fit_text(im, dr, 'NR. ' + no, 'narrow', (k * 1.0, k * 6.6, im.width - k * 1.0, k * 8.8), BLACK)
        # Ecken bleiben rund: Maske neu anwenden
        m = Image.new('L', im.size, 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius=k * 1.1, fill=255)
        im.putalpha(m); put('inv_' + idn, worn(im, 0.30, 60 + i, 16))
    # Prüfplakette mit Monatsring
    for nm, col, sd in [('pruef_gelb', (240, 190, 30, 255), 31), ('pruef_gruen', (70, 158, 84, 255), 32), ('pruef_blau', (64, 130, 200, 255), 33)]:
        im, dr, k = canvas(14, 14); c = im.width / 2; R = c - 2
        dr.ellipse([c - R, c - R, c + R, c + R], fill=col); dr.ellipse([c - R * 0.94, c - R * 0.94, c + R * 0.94, c + R * 0.94], outline=BLACK, width=int(k * 0.18))
        dr.ellipse([c - R * 0.62, c - R * 0.62, c + R * 0.62, c + R * 0.62], outline=BLACK, width=int(k * 0.16))
        for m in range(12):
            a = m * math.pi / 6 - math.pi / 2
            text(dr, (c + math.cos(a) * R * 0.78, c + math.sin(a) * R * 0.78), str(m + 1), font('narrow', int(k * 1.7)), BLACK)
        text(dr, (c, c - k * 1.1), 'GEPRÜFT', font('narrow', int(k * 1.65)), BLACK); text(dr, (c, c + k * 1.0), '2027', font('narrow', int(k * 2.6)), BLACK)
        put(nm, im)
    # Feuerwahl: Sicher, Einzel, Dauer
    im, dr, k = canvas(17, 5)
    for x, s, c in [(2.6, 'S', WHITE), (8.5, 'E', RED), (14.4, 'D', RED)]: text(dr, (k * x, k * 2.5), s, font('sans', int(k * 3.6)), c)
    put('wahl_sed', im)
    im, dr, k = canvas(11, 5)
    for x, s, c in [(2.6, 'S', WHITE), (8.4, 'F', RED)]: text(dr, (k * x, k * 2.5), s, font('sans', int(k * 3.6)), c)
    put('wahl_sf', im)
    # Kaliber und Bezeichnungen
    for nm, s in [('kal_762', 'KR-762  ·  7,62 mm'), ('kal_545', 'KR-545  ·  5,45 mm'), ('kal_556', 'WR-556  ·  5,56 mm'), ('kal_223', 'WR-223  ·  5,56 mm'), ('kal_308', 'KOMMISSIONIERER 308'),
                  ('kal_338', 'HOCHREGAL .338'), ('kal_9', 'KP-9  ·  9 mm'), ('kal_45', 'WP-45  ·  .45'), ('kal_357', 'KOMPAKT 357'), ('kal_50', 'STAPLER .50'),
                  ('kal_10', 'ROLLI 10  ·  9 mm'), ('kal_t7', 'TAKT 7  ·  7 mm'), ('kal_d50', 'DURCHLAUF 50  ·  5,7 mm'), ('kal_k12', 'PALETTENKNACKER  ·  12'), ('kal_s12', 'SCHÜTTGUT 12  ·  12/70')]:
        label(nm, 34, 3.8, s, 'narrow', WHITE, 0.12, 200 + len(items))
    label('werk', 30, 2.8, 'WERK 7 · LOS 0417 · DE', 'narrow', WHITE, 0.1, 230)
    # Brandstempel für Holz
    im, dr, k = canvas(34, 13); B = (38, 20, 10, 235)
    dr.rounded_rectangle([k * 0.5, k * 0.5, im.width - k * 0.5, im.height - k * 0.5], radius=k, outline=B, width=int(k * 0.55))
    dr.line([k * 11.5, k * 0.6, k * 11.5, im.height - k * 0.6], fill=B, width=int(k * 0.5))
    fit_text(im, dr, 'WS', 'anton', (k * 1.6, k * 2.6, k * 10.4, k * 10.4), B); fit_text(im, dr, 'DE - 0762', 'narrow', (k * 12.6, k * 1.8, k * 32.6, k * 6.2), B); fit_text(im, dr, 'PAL · HT · 27', 'narrow', (k * 12.6, k * 7.0, k * 32.6, k * 11.2), B)
    put('stempel', worn(im, 0.38, 41, 9))
    # Versandzeichen
    im, dr, k = canvas(12, 12); c = WHITE
    for x in (3.3, 8.7): dr.polygon([(k * x, k * 1.2), (k * (x + 2.3), k * 4.6), (k * (x + 0.8), k * 4.6), (k * (x + 0.8), k * 8.6), (k * (x - 0.8), k * 8.6), (k * (x - 0.8), k * 4.6), (k * (x - 2.3), k * 4.6)], fill=c)
    dr.rectangle([k * 0.8, k * 9.6, k * 11.2, k * 10.6], fill=c); put('oben', worn(im, 0.2, 43))
    im, dr, k = canvas(26, 8); dr.rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius=k * 0.6, fill=RED)
    fit_text(im, dr, 'NICHT STAPELN', 'anton', (k * 1.2, k * 1.4, im.width - k * 1.2, k * 6.6), (255, 255, 255, 255)); put('stapeln', worn(im, 0.35, 44, 14))
    # Punktcode
    im, dr, k = canvas(9, 9, (240, 240, 236, 255)); r = np.random.default_rng(45)
    for i in range(12):
        for j in range(12):
            if i == 0 or j == 11 or (j == 0 and i % 2 == 0) or (i == 11 and j % 2 == 1) or (0 < i < 11 and 0 < j < 11 and r.random() < 0.5):
                dr.rectangle([k * (0.8 + i * 0.617), k * (0.8 + j * 0.617), k * (0.8 + (i + 1) * 0.617), k * (0.8 + (j + 1) * 0.617)], fill=BLACK)
    put('code', im)
    # Regalplatz-Schild
    for nm, s, sd in [('platz_a', 'A-12-04', 46), ('platz_b', 'B-07-31', 47)]:
        im, dr, k = canvas(28, 8, YEL); fit_text(im, dr, s, 'anton', (k * 1.2, k * 1.2, k * 19.5, k * 6.8), BLACK)
        dr.polygon([(k * 21.5, k * 6.2), (k * 26.5, k * 6.2), (k * 24, k * 1.8)], fill=BLACK); put(nm, worn(im, 0.3, sd, 14))
    # Warnzeichen
    def tri(name, draw, seed):
        im, dr, k = canvas(13, 12); dr.polygon([(k * 6.5, k * 0.3), (k * 12.8, k * 11.5), (k * 0.2, k * 11.5)], fill=BLACK)
        dr.polygon([(k * 6.5, k * 1.9), (k * 11.5, k * 10.8), (k * 1.5, k * 10.8)], fill=YEL); draw(dr, k); put(name, worn(im, 0.2, seed, 12))
    def ausruf(dr, k): dr.polygon([(k * 5.7, k * 4.2), (k * 7.3, k * 4.2), (k * 6.9, k * 8.2), (k * 6.1, k * 8.2)], fill=BLACK); dr.ellipse([k * 5.75, k * 8.7, k * 7.25, k * 10.2], fill=BLACK)
    def flamme(dr, k):
        dr.polygon([(k * p[0], k * p[1]) for p in [(6.6, 3.8), (7.1, 5.4), (8.4, 6.6), (8.6, 8.4), (7.9, 9.6), (5.2, 9.6), (4.4, 8.3), (4.7, 6.9), (5.4, 7.3), (5.6, 5.6)]], fill=BLACK)
        dr.polygon([(k * p[0], k * p[1]) for p in [(6.5, 7.0), (7.2, 8.4), (6.9, 9.6), (6.0, 9.6), (5.8, 8.6)]], fill=YEL); dr.rectangle([k * 4.0, k * 9.8, k * 9.0, k * 10.3], fill=BLACK)
    def spreng(dr, k):
        c = (6.5, 7.8)
        for i in range(9):
            a = -math.pi * (i / 8.0); r1 = 1.4; r2 = 3.4 if i % 2 else 2.6
            dr.line([(k * (c[0] + math.cos(a) * r1), k * (c[1] + math.sin(a) * r1)), (k * (c[0] + math.cos(a) * r2), k * (c[1] + math.sin(a) * r2))], fill=BLACK, width=int(k * 0.42))
        dr.ellipse([k * 5.6, k * 6.9, k * 7.4, k * 8.7], fill=BLACK)
        for x in (4.0, 5.5, 7.4, 9.0): dr.rectangle([k * x, k * 9.2, k * (x + 0.7), k * 9.9], fill=BLACK)
    tri('warn', ausruf, 48); tri('warn_feuer', flamme, 49); tri('warn_spreng', spreng, 50)
    # Füllstand am Magazin
    im, dr, k = canvas(7, 34)
    for i, s in enumerate(['30', '20', '10']):
        y = k * (4 + i * 12); dr.rectangle([k * 0.4, y - k * 0.3, k * 2.2, y + k * 0.3], fill=WHITE); text(dr, (k * 4.8, y), s, font('narrow', int(k * 3.4)), WHITE)
    put('mag_30', worn(im, 0.15, 51))
    # Skala für Zieltürme
    im, dr, k = canvas(44, 5)
    for i in range(45):
        h = 2.6 if i % 5 == 0 else 1.5; dr.rectangle([k * (i * 0.99) , k * (5 - h), k * (i * 0.99 + 0.28), k * 5], fill=WHITE)
        if i % 10 == 5: text(dr, (k * i * 0.99, k * 1.2), str(i // 10 + 1), font('narrow', int(k * 2.4)), WHITE)
    put('skala', im)
    # Klebeband in Teamfarben
    for nm, col, sd in [('band_orange', (222, 108, 24, 255), 52), ('band_blau', (44, 112, 190, 255), 53), ('band_grau', (122, 126, 130, 255), 54)]:
        im, dr, k = canvas(40, 12, col); a = np.asarray(im).astype(float); h, w = a.shape[:2]
        n1 = gaussian_filter(np.random.default_rng(sd).standard_normal((h, w)), (2, 26)); a[..., :3] *= (1 + 0.16 * n1 / n1.std())[..., None].clip(0.6, 1.35)
        im = Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA')
        put(nm, worn(im, 0.12, sd, 14))
    # Abzeichen: Zahnrad mit Blitz (Saboteure), Schild (Werkschutz)
    im, dr, k = canvas(16, 16); c = 8 * k
    for i in range(10):
        a = i * math.pi / 5; q = [(c + math.cos(a + o) * k * r, c + math.sin(a + o) * k * r) for o, r in [(-0.2, 5.4), (-0.13, 7.6), (0.13, 7.6), (0.2, 5.4)]]; dr.polygon(q, fill=ORA)
    dr.ellipse([c - 5.9 * k, c - 5.9 * k, c + 5.9 * k, c + 5.9 * k], fill=ORA); dr.ellipse([c - 4.2 * k, c - 4.2 * k, c + 4.2 * k, c + 4.2 * k], fill=(24, 22, 20, 255))
    dr.polygon([(k * p[0], k * p[1]) for p in [(9.2, 3.9), (5.6, 8.6), (7.7, 8.6), (6.7, 12.2), (10.5, 7.2), (8.4, 7.2)]], fill=ORA); put('abz_a', im)
    im, dr, k = canvas(16, 18); S = [(8, 0.6), (15.2, 2.6), (15.2, 9), (13, 14), (8, 17.4), (3, 14), (0.8, 9), (0.8, 2.6)]
    dr.polygon([(k * x, k * y) for x, y in S], fill=(226, 234, 242, 255)); c0 = (8, 8.8)
    dr.polygon([(k * (c0[0] + (x - c0[0]) * 0.87), k * (c0[1] + (y - c0[1]) * 0.87)) for x, y in S], fill=(28, 88, 160, 255))
    fit_text(im, dr, 'WS', 'anton', (k * 3.2, k * 4.4, k * 12.8, k * 11.6), WHITE); put('abz_d', im)
    # Anzeige der Bombe (leuchtet im Modell)
    im, dr, k = canvas(34, 12, (6, 12, 8, 255)); fit_text(im, dr, 'SCAN BEREIT', 'mono', (k * 1.5, k * 1.2, k * 32.5, k * 4.2), (90, 240, 120, 255)); fit_text(im, dr, '00:40', 'mono', (k * 1.5, k * 5.0, k * 32.5, k * 11.0), (255, 70, 40, 255)); put('anzeige', im)
    im, dr, k = canvas(16, 20, (22, 24, 26, 255))
    for i, s in enumerate('123456789*0#'):
        x, y = i % 3, i // 4 if False else i // 3; dr.rounded_rectangle([k * (0.8 + x * 5), k * (0.7 + y * 4.8), k * (5.2 + x * 5), k * (5.0 + y * 4.8)], radius=k * 0.7, fill=(196, 200, 202, 255)); text(dr, (k * (3 + x * 5), k * (2.9 + y * 4.8)), s, font('narrow', int(k * 3.4)), BLACK)
    put('tasten', im)
    # Gefahrgut-Rauten für Granaten
    for nm, col, fn, sd in [('gef_feuer', RED, 'f', 55), ('gef_spreng', ORA, 's', 56), ('gef_gas', (70, 150, 84, 255), 'g', 57)]:
        im, dr, k = canvas(13, 13); dr.polygon([(k * 6.5, 0), (k * 13, k * 6.5), (k * 6.5, k * 13), (0, k * 6.5)], fill=(250, 250, 250, 255)); dr.polygon([(k * 6.5, k * 0.8), (k * 12.2, k * 6.5), (k * 6.5, k * 12.2), (k * 0.8, k * 6.5)], fill=col)
        if fn == 'f': dr.polygon([(k * p[0], k * p[1]) for p in [(6.6, 2.4), (7.3, 4.6), (8.9, 6.2), (9, 8.2), (7.9, 9.6), (5.1, 9.6), (4.1, 8.2), (4.4, 6.4), (5.3, 7.0), (5.5, 4.8)]], fill=WHITE)
        elif fn == 's':
            for i in range(8):
                a = i * math.pi / 4 + 0.2; dr.line([(k * 6.5, k * 6.3), (k * (6.5 + math.cos(a) * 3.6), k * (6.3 + math.sin(a) * 3.6))], fill=BLACK, width=int(k * 0.55))
            dr.ellipse([k * 5.1, k * 4.9, k * 7.9, k * 7.7], fill=BLACK)
        else:
            for i, (x, y, r) in enumerate([(5.0, 7.4, 1.7), (7.0, 6.2, 2.0), (8.4, 7.8, 1.5), (6.4, 8.4, 1.5)]): dr.ellipse([k * (x - r), k * (y - r), k * (x + r), k * (y + r)], fill=WHITE)
        put(nm, im)
    label('blend', 30, 6, 'BLENDSATZ 1,6 s', 'narrow', BLACK, 0.2, 58)
    label('rauch', 30, 6, 'RAUCH · GRAU · 18 s', 'narrow', WHITE, 0.2, 59)
    label('split', 30, 6, 'SPLITTER · 1,6 s', 'narrow', YEL, 0.2, 60)
    label('brand', 30, 6, 'BRANDSATZ', 'anton', WHITE, 0.2, 61)
    label('vorsicht', 30, 6.5, 'VORSICHT', 'anton', BLACK, 0.25, 62)
    label('pfeile', 24, 6, '>>>>', 'anton', WHITE, 0.25, 63)

    # Packen: einfache Regale nach Höhe sortiert
    W = 1024; pad = 4
    small = []
    for n, im in items:
        s = im.resize((max(2, round(im.width / SS)), max(2, round(im.height / SS))), Image.LANCZOS); small.append((n, s))
    small.sort(key=lambda t: (-t[1].height, -t[1].width))
    rects = {}; x = y = pad; row = 0; H = 0; place = []
    for n, s in small:
        if x + s.width + pad > W: x = pad; y += row + pad * 2; row = 0
        place.append((n, s, x, y)); row = max(row, s.height); x += s.width + pad * 2; H = max(H, y + row + pad)
    H2 = 1024 if H <= 1024 else 2048
    atlas = np.zeros((H2, W, 4), np.uint8)
    for n, s, x, y in place:
        a = np.asarray(s); h, w = a.shape[:2]
        # Rand mit der Farbe des Aufklebers verlängern, damit beim Verkleinern nichts dunkel ausfranst
        ext = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), mode='edge'); ext[:pad, :, 3] = 0; ext[-pad:, :, 3] = 0; ext[:, :pad, 3] = 0; ext[:, -pad:, 3] = 0
        atlas[y - pad:y + h + pad, x - pad:x + w + pad] = ext
        rects[n] = [round(x / W, 6), round(y / H2, 6), round((x + w) / W, 6), round((y + h) / H2, 6), round(w / PX / 1000, 5), round(h / PX / 1000, 5)]
    im = Image.fromarray(atlas, 'RGBA'); im.save(os.path.join(OUT, 'decals.webp'), quality=90, method=6, exact=True, alpha_quality=92)
    json.dump(rects, open(os.path.join(ROOT, 'tools', 'models', 'decals.json'), 'w'), indent=0)
    print('Aufkleber', len(items), 'Höhe', H, 'von', H2)
    return im


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    what = sys.argv[1:] or ['detail', 'wear', 'decals']
    if 'detail' in what: make_detail()
    if 'wear' in what: make_wear()
    if 'decals' in what: build_decals()
    for f in ('detail.webp', 'wear.webp', 'decals.webp'):
        p = os.path.join(OUT, f)
        if os.path.exists(p): print(f, os.path.getsize(p) // 1024, 'KB')
