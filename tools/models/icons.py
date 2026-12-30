# Macht aus den gerenderten PNG die Symbole: assets/icons/<id>.webp (384x160) und assets/icons/kill/<id>.webp (weiße Silhouette 192x64),
# dazu die kleinen Zeichen head, wall, smoke, blind, crush, fall, zwilling.   Aufruf: python tools/models/icons.py <png-ordner>
import os, sys, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); OUT = os.path.join(ROOT, 'assets/icons'); os.makedirs(OUT + '/kill', exist_ok=True); src = sys.argv[1]; tot = 0
for f in sorted(os.listdir(src)):
    im = Image.open(os.path.join(src, f)).convert('RGBA'); a = np.asarray(im).astype(float); al = a[..., 3:] / 255; rgb = a[..., :3]
    # Leuchtdichte leicht anheben, damit schwarze Waffen auf dunklem Grund lesbar bleiben
    x = np.clip(rgb / 255, 0, 1); x = x ** 0.86 * 0.95 + 0.05; pre = np.concatenate([x * al, al], -1); sm = np.stack([np.asarray(Image.fromarray((pre[..., i] * 65535).astype(np.uint16).astype(np.int32), 'I').resize((384, 160), Image.LANCZOS)) / 65535 for i in range(4)], -1); A = np.clip(sm[..., 3:], 0, 1); C = np.clip(sm[..., :3] / np.maximum(A, 1e-4), 0, 1)
    p = os.path.join(OUT, f[:-4] + '.webp'); Image.fromarray((np.concatenate([C, A], -1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(p, quality=86, method=6); tot += os.path.getsize(p)
    box = im.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox(); m = im.getchannel('A').crop(box); k = min(188 / m.width, 60 / m.height); m = m.resize((max(1, round(m.width * k)), max(1, round(m.height * k))), Image.LANCZOS).point(lambda v: min(255, int(v * 1.15))); K = Image.new('L', (192, 64), 0); K.paste(m, ((192 - m.width) // 2, (64 - m.height) // 2)); w = Image.new('RGBA', (192, 64), (255, 255, 255, 0)); w.putalpha(K); p = os.path.join(OUT, 'kill', f[:-4] + '.webp'); w.save(p, quality=90, method=6); tot += os.path.getsize(p)
S = 8
def sym(name, fn):
    global tot; im = Image.new('L', (64 * S, 64 * S), 0); d = ImageDraw.Draw(im); q = lambda *p: [(x * S, y * S) for x, y in p]; fn(d, q); K = im.resize((64, 64), Image.LANCZOS); w = Image.new('RGBA', (64, 64), (255, 255, 255, 0)); w.putalpha(K); p = os.path.join(OUT, 'kill', name + '.webp'); w.save(p, quality=90, method=6); tot += os.path.getsize(p)
circ = lambda d, x, y, r, f=255, w=0: d.ellipse([(x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S], fill=None if w else f, outline=f if w else None, width=w * S)
def head(d, q): circ(d, 32, 32, 22, 255, 5); [d.rectangle([a * S, b * S, c * S, e * S], fill=255) for a, b, c, e in ((29, 3, 35, 18), (29, 46, 35, 61), (3, 29, 18, 35), (46, 29, 61, 35))]; circ(d, 32, 32, 6)
def wall(d, q):
    for y in range(4):
        for x in range(-1, 3): a = 26 + x * 15 + (y % 2) * 7; d.rectangle([max(22, a) * S, (8 + y * 12.4) * S, min(46, a + 13) * S, (18.4 + y * 12.4) * S], fill=255) if min(46, a + 13) > max(22, a) else None
    d.rectangle([2 * S, 27 * S, 62 * S, 37 * S], fill=0); d.rectangle([3 * S, 30 * S, 52 * S, 34 * S], fill=255); d.polygon(q((50, 24), (62, 32), (50, 40)), fill=255)
def smoke(d, q): [circ(d, x, y, r) for x, y, r in ((20, 38, 13), (33, 27, 15), (46, 37, 12), (32, 42, 12))]; d.rectangle([12 * S, 50 * S, 54 * S, 55 * S], fill=255)
def blind(d, q): d.polygon(q(*[(32 + math.cos(t) * 28, 32 - math.sin(t) * 15) for t in np.linspace(0, 6.28, 40)]), fill=255); circ(d, 32, 32, 11, 0); circ(d, 32, 32, 6); d.line(q((10, 56), (56, 8)), fill=0, width=11 * S); d.line(q((10, 56), (56, 8)), fill=255, width=5 * S)
def crush(d, q): d.rectangle([8 * S, 4 * S, 56 * S, 16 * S], fill=255); d.rectangle([27 * S, 14 * S, 37 * S, 24 * S], fill=255); d.polygon(q((20, 23), (44, 23), (32, 34)), fill=255); circ(d, 32, 43, 5.5); d.rounded_rectangle([12 * S, 49 * S, 52 * S, 57 * S], radius=4 * S, fill=255)
def fall(d, q): circ(d, 40, 14, 7); d.line(q((36, 22), (26, 38), (38, 46), (32, 60)), fill=255, width=7 * S, joint='curve'); d.line(q((34, 25), (18, 20), (10, 30)), fill=255, width=5 * S, joint='curve'); d.line(q((34, 26), (48, 34), (56, 26)), fill=255, width=5 * S, joint='curve')
def zwilling(d, q):
    for x, y, k, w in ((5, 61, 29, 7), (31, 37, 19, 5), (48, 17, 12, 4)): d.line(q((x, y - k), (x + k, y - k), (x, y), (x + k, y)), fill=255, width=w * S, joint='curve')          # Zzz
for n, f in (('head', head), ('wall', wall), ('smoke', smoke), ('blind', blind), ('crush', crush), ('fall', fall), ('zwilling', zwilling)):
    if n == 'smoke': os.replace(os.path.join(OUT, 'kill/smoke.webp'), os.path.join(OUT, 'kill/smoke_granate.webp'))          # smoke.webp ist das Zeichen „durch Rauch“, die Granate heißt smoke_granate
    sym(n, f)
print('Symbole zusammen', tot // 1024, 'KB')
