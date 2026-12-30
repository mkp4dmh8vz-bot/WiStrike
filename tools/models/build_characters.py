# Baut die Spielfiguren beider Teams: weiche Körperform aus Abstandsfeldern, Ausrüstung aus harten Bausteinen, gemeinsame Cap.
# Aufruf: tools/heavy.sh /home/claude/tools-env/blender/bin/python tools/models/build_characters.py [a] [d]
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bpy, bmesh
import glb
from wlib import MID, ROOT, TMP, pack, Prim, box, cyl, lathe, tube, prism, poly, Q
from sdf import *
from cap_spec import lettering, crosshair, VISOR_ROWS

DIR = np.array([0.62, -0.785, 0.0]); DIR = DIR / np.linalg.norm(DIR); UP, FO = 0.275, 0.245; SH = np.array([0.178, 1.425, 0.0]); EL = SH + DIR * UP; HA = EL + DIR * FO
HEAD = np.array([0, 1.575, -0.012])
# Alle Knochen hängen flach am Ursprung, die Bewegung rechnet character.js im Raum der Figur
BONES = [('hips', (0, 0.955, 0)), ('spine', (0, 1.08, 0)), ('chest', (0, 1.24, 0)), ('neck', (0, 1.485, 0.005)), ('head', tuple(HEAD))]
for s, sx in (('R', 1), ('L', -1)): BONES += [('arm' + s, tuple(SH * [sx, 1, 1])), ('fore' + s, tuple(EL * [sx, 1, 1])), ('hand' + s, tuple(HA * [sx, 1, 1])), ('thigh' + s, (0.1 * sx, 0.92, 0)), ('shin' + s, (0.115 * sx, 0.5, -0.02)), ('foot' + s, (0.12 * sx, 0.08, 0))]
BI = {n: i for i, (n, _) in enumerate(BONES)}; BP = {n: np.array(p) for n, p in BONES}; sst = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))


class Fig:
    def __init__(self): self.V = []; self.F = []; self.N = []; self.W = []; self.M = []; self.A = []; self.n = 0
    def put(self, v, f, mat, w, n=None, ao=None, hard=False):
        """mat: Name oder Feld je Dreieck, w: Knochenname oder Gewichte (n, Knochen)."""
        v = np.asarray(v, float); f = np.asarray(f, int)
        if hard: v = v[f].reshape(-1, 3); w = w if isinstance(w, str) else w[f].reshape(-1, w.shape[1]); f = np.arange(len(v)).reshape(-1, 3)
        if isinstance(w, str): k = np.zeros((len(v), len(BONES))); k[:, BI[w]] = 1; w = k
        self.V.append(v); self.F.append(f + self.n); self.N.append(normals(v, f) if n is None else n); self.W.append(w); self.M.append(np.full(len(f), MID[mat]) if isinstance(mat, str) else mat); self.A.append(np.ones(len(v)) if ao is None else ao); self.n += len(v)
    def prim(self, P, mat, bone):
        """Harter Baustein aus wlib (r, f, u) mit geglätteten Fasen."""
        bm = P.bm; bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.verts.index_update(); v = np.array([(c.co.x, c.co.z, -c.co.y) for c in bm.verts]); f = np.array([[q.index for q in t.verts] for t in bm.faces]); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); ln = np.linalg.norm(fn, axis=1); u = fn / (ln[:, None] + 1e-15); adj = [[] for _ in v]
        for i, t in enumerate(f):
            for k in t: adj[k].append(i)
        N = np.array([[sum(fn[j] for j in adj[k] if u[j] @ u[i] > 0.62) for k in t] for i, t in enumerate(f)]).reshape(-1, 3); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-15; self.put(v[f].reshape(-1, 3), np.arange(len(f) * 3).reshape(-1, 3), mat, bone, N)
    def done(self): return [np.concatenate(x) for x in (self.V, self.F, self.N, self.W, self.M, self.A)]


# ---------------------------------------------------------------- Körper
def body(team):
    g = Grid((-0.62, -0.005, -0.27), (0.62, 1.56, 0.22), 0.0062); sy = lambda f: [f(1), f(-1)]; X, Y, Z = g.x, g.y, g.z
    g.add(ell(g, (0, 1.305, 0.004), (0.176, 0.195, 0.122))); g.add(ell(g, (0, 1.10, 0.0), (0.160, 0.20, 0.112)), 0.07); g.add(ell(g, (0, 0.955, 0.006), (0.168, 0.125, 0.126)), 0.06)
    for s in (1, -1):
        g.add(cone(g, (s * 0.035, 1.475, 0.006), (s * 0.160, 1.430, 0), 0.055, 0.066), 0.05); g.add(cone(g, SH * [s, 1, 1], EL * [s, 1, 1], 0.066, 0.053), 0.035); g.add(cone(g, EL * [s, 1, 1], (HA - DIR * 0.012) * [s, 1, 1], 0.053, 0.041), 0.02)
        g.add(cone(g, (s * 0.094, 0.90, 0.0), (s * 0.115, 0.50, -0.02), 0.096, 0.072), 0.03); g.add(cone(g, (s * 0.115, 0.50, -0.02), (s * 0.12, 0.13, 0.002), 0.071, 0.066), 0.02)
    # Falten: quer zu den Gliedern, stärker an Knie, Ellbogen, Hüfte und Taille
    r = np.random.default_rng(3).random(9) * 6.28; arm = (np.abs(X) - 0.178) * DIR[0] + (Y - 1.425) * DIR[1]; isarm = sst((np.abs(X) - 0.19) / 0.05) * (Y > 0.95)
    leg = np.exp(-((Y - 0.50) / 0.10) ** 2) + 0.9 * np.exp(-((Y - 0.17) / 0.06) ** 2) + 0.7 * np.exp(-((Y - 0.84) / 0.06) ** 2); fl = np.sin(Y * 105 + 2.2 * np.sin(X * 22 + r[0]) + 2.4 * np.sin(Z * 20 + r[1]) + r[2]) * leg * 0.0042 * (Y < 0.95)
    fa = np.sin(arm * 130 + 1.9 * np.sin(Z * 38 + r[3]) + r[4]) * (0.55 + np.exp(-((arm - UP) / 0.06) ** 2)) * 0.0032 * isarm; ft = np.sin(Y * 88 + 2.0 * np.sin(X * 17 + r[5]) + r[6]) * np.exp(-((Y - 1.06) / 0.07) ** 2) * 0.0030 * (1 - isarm); g.d = g.d + (fl + fa + ft).astype(np.float32)
    if team == 'd':                                                                                 # Warnweste als dickere Lage über dem Oberkörper
        t = ell(g, (0, 1.29, 0.004), (0.186, 0.215, 0.133)); t = smin(t, ell(g, (0, 1.08, 0.0), (0.176, 0.21, 0.126)), 0.07); t = np.maximum(t, np.maximum(0.972 - Y, np.abs(X) - 0.176 + np.clip(Y - 1.36, 0, 1) * 0.22)); t = np.maximum(t, -(np.sqrt(X ** 2 + (Z + 0.05) ** 2) - 0.062 - np.clip(1.47 - Y, 0, 0.3) * -0.02) if False else t); g.add(t, 0.004)
    # Stiefel: Schaft, Fuß, Sohle
    for s in (1, -1): g.add(cone(g, (s * 0.12, 0.17, 0.004), (s * 0.12, 0.085, 0.006), 0.060, 0.050), 0.006); g.add(cone(g, (s * 0.12, 0.062, 0.030), (s * 0.128, 0.050, -0.115), 0.050, 0.044), 0.03); g.d = np.maximum(g.d, 0.004 - Y); g.add(rbox(g, (s * 0.1235, 0.014, -0.040), (0.045, 0.014, 0.112), 0.014), 0.012)
    # Hände als halb geschlossene Handschuhe
    for s in (1, -1):
        c = HA * [s, 1, 1]; d = DIR * [s, 1, 1]; side = np.array([0, 0, -1.0]); pn = np.cross(d, side) * s; e = c + d * 0.045; g.add(cone(g, c - d * 0.02, e, 0.036, 0.040), 0.02)
        for i in range(4): k = e + side * (0.026 - i * 0.0185) + d * 0.030; a = k + d * 0.026 - pn * 0.010 * 0; b = a - pn * 0.036 - d * 0.004; g.add(cone(g, k, a, 0.0125, 0.0120), 0.006); g.add(cone(g, a, b, 0.0120, 0.0105), 0.004)
        g.add(cone(g, c + side * 0.022 + d * 0.012, c + side * 0.050 + d * 0.040 - pn * 0.018, 0.0150, 0.0120), 0.010)
    v, f = g.mesh(); v = smooth_mesh(v, f, 3); return decimate(v, f, 3000 if team == 'd' else 4600)


def weights(v, f):
    from scipy.sparse import coo_matrix
    seg = [('hips', (0, 0.90, 0), (0, 1.0, 0), 0.13), ('spine', (0, 1.06, 0), (0, 1.16, 0), 0.13), ('chest', (0, 1.24, 0), (0, 1.40, 0), 0.14), ('neck', (0, 1.49, 0), (0, 1.55, 0), 0.055)]
    for s, sx in (('R', 1), ('L', -1)):
        k = np.array([sx, 1, 1]); seg += [('arm' + s, (SH + DIR * 0.03) * k, (EL - DIR * 0.02) * k, 0.058), ('fore' + s, (EL + DIR * 0.02) * k, (HA - DIR * 0.02) * k, 0.046), ('hand' + s, (HA + DIR * 0.015) * k, (HA + DIR * 0.10) * k, 0.035), ('thigh' + s, (0.105 * sx, 0.84, 0), (0.115 * sx, 0.53, -0.018), 0.085), ('shin' + s, (0.115 * sx, 0.47, -0.018), (0.12 * sx, 0.14, 0), 0.068), ('foot' + s, (0.12 * sx, 0.06, 0.02), (0.126 * sx, 0.05, -0.13), 0.045)]
    D = np.full((len(v), len(BONES)), 9.0)
    for n, a, b, r in seg: a = np.array(a, float); b = np.array(b, float); d = b - a; t = np.clip((v - a) @ d / (d @ d), 0, 1); D[:, BI[n]] = np.linalg.norm(v - (a + t[:, None] * d), axis=1) - r
    for s, sx in (('R', 1), ('L', -1)):                                                           # keine Gewichte über die Körpermitte hinweg
        for n in ('arm', 'fore', 'hand', 'thigh', 'shin', 'foot'): D[(v[:, 0] * sx < 0.004), BI[n + s]] = 9
        for n in ('fore', 'hand'): D[(np.abs(v[:, 0]) < 0.24), BI[n + s]] = 9
        D[v[:, 1] > 0.94, BI['thigh' + s]] += 0.05
    W = np.exp(-(D - D.min(1, keepdims=True)) / 0.010); W /= W.sum(1, keepdims=True); e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(v), len(v))).tocsr(); A.data[:] = 1; d = np.asarray(A.sum(1)).ravel()
    for _ in range(5): W = 0.45 * W + 0.55 * (A @ W) / d[:, None]
    return W


def colorize(v, f, W, team):
    """Kleidungsfarben mit glatten Grenzen: Netz an jeder Grenze zerschneiden, dann je Dreieck einfärben."""
    ax = lambda p: (np.abs(p[:, 0]) - SH[0]) * DIR[0] + (p[:, 1] - SH[1]) * DIR[1]; isarm = lambda p: np.abs(p[:, 0]) > 0.215
    cuts = [lambda p: p[:, 1] - 0.155, lambda p: p[:, 1] - 0.022, lambda p: np.where(isarm(p), 9, p[:, 1] - 0.985) if False else p[:, 1] - 0.985, lambda p: np.where(np.abs(p[:, 0]) > 0.3, ax(p) - (UP + FO - 0.030), -1.0)]
    band = (0.105, 0.150) if team == 'a' else (0.110, 0.145); cuts += [lambda p, b=b: np.where(np.abs(p[:, 0]) > 0.20, ax(p) - b, -1.0) for b in band]
    if team == 'd': cuts += [lambda p: np.where(p[:, 1] > 0.9, np.abs(p[:, 0]) - 0.178 + np.clip(p[:, 1] - 1.36, 0, 1) * 0.20, -1.0), lambda p: p[:, 1] - 1.468] + [lambda p, y=y: p[:, 1] - y for y in (1.035, 1.085, 1.155, 1.205)] + [lambda p, x=x: np.where(p[:, 1] > 1.18, np.abs(p[:, 0]) - x, -1.0) for x in (0.082, 0.122)]
    for c in cuts: v, f, (W,), _ = split(v, f, [W], c(v))
    c = v[f].mean(1); a = ax(c); arm = (np.abs(c[:, 0]) > 0.200) & (a > 0.045); n = normals(v, f)[f].mean(1); J = MID['jacket_a'] if team == 'a' else MID['sleeve_d']; m = np.full(len(f), J); m[c[:, 1] < 0.985] = MID['pants_' + team]; m[arm] = J; m[(c[:, 1] < 0.155) & ~arm] = MID['boot']; m[(c[:, 1] < 0.022) & ~arm] = MID['rubber']; m[arm & (a > UP + FO - 0.030)] = MID['glove_' + team]
    if team == 'a': m[arm & (a > band[0]) & (a < band[1]) & (c[:, 0] < 0)] = MID['fabric_orange']
    else:
        m[arm & (a > band[0]) & (a < band[1])] = MID['stripe']; ves = ~arm & (c[:, 1] > 0.985) & (np.abs(c[:, 0]) < 0.178 - np.clip(c[:, 1] - 1.36, 0, 1) * 0.20) & (c[:, 1] < 1.468); m[ves] = MID['hivis']; y = c[:, 1]; x = np.abs(c[:, 0])
        m[ves & (((y > 1.035) & (y < 1.085)) | ((y > 1.155) & (y < 1.205)) | ((y > 1.205) & (x > 0.082) & (x < 0.122)))] = MID['stripe']
    return v, f, W, m


# ---------------------------------------------------------------- Kopf und Cap
def head(fig, team):
    g = Grid((-0.115, 1.44, -0.175), (0.115, 1.83, 0.125), 0.0034); X, Y, Z = g.x, g.y, g.z
    g.add(ell(g, (0, 1.705, -0.018), (0.0765, 0.094, 0.0965))); g.add(ell(g, (0, 1.632, -0.052), (0.0590, 0.076, 0.0620)), 0.035); g.add(cone(g, (0, 1.44, 0.012), (0, 1.62, -0.008), 0.0600, 0.0530), 0.03); g.add(ell(g, (0, 1.578, -0.088), (0.030, 0.020, 0.022)), 0.022)       # Kinn
    g.add(cone(g, (0, 1.672, -0.106), (0, 1.636, -0.124), 0.0085, 0.0125), 0.012); g.add(ell(g, (0, 1.690, -0.092), (0.054, 0.012, 0.020)), 0.016); g.add(ell(g, (0, 1.606, -0.106), (0.024, 0.0095, 0.011)), 0.010)
    for s in (1, -1): g.sub(ell(g, (s * 0.030, 1.665, -0.112), (0.017, 0.0115, 0.014)), 0.012); g.add(ell(g, (s * 0.0790, 1.655, -0.006), (0.0095, 0.030, 0.019)), 0.006); g.add(ell(g, (s * 0.043, 1.634, -0.080), (0.022, 0.020, 0.022)), 0.02)
    v, f = g.mesh(); v = smooth_mesh(v, f, 2); v, f = decimate(v, f, 1150); f = f[(v[f][:, :, 1].min(1) > 1.446) & ~((v[f][:, :, 1].min(1) > 1.745))]; W = np.zeros((len(v), len(BONES))); h = sst((v[:, 1] - 1.500) / 0.055); W[:, BI['head']] = h; W[:, BI['neck']] = 1 - h
    
    if team == 'a': f = f[v[f].mean(1)[:, 1] > 1.640]                                              # Rest verdeckt das Schlauchtuch
    hair = lambda p: np.where(p[:, 2] > 0.012, p[:, 1] - 1.632 + (p[:, 2] - 0.05) * 0.4, -1) if True else 0; v, f, (W,), _ = split(v, f, [W], hair(v)); c = v[f].mean(1); m = np.full(len(f), MID['skin']); m[hair(c) > 0] = MID['hair']; fig.put(v, f, m, W)
    for s in (1, -1): e = lathe([(-0.0095, 0), (-0.007, 0.0075), (0, 0.0108), (0.007, 0.0075), (0.0095, 0)], 10).move(s * 0.0300, 0.1000, 1.6640); fig.prim(e, 'white', 'head'); fig.prim(lathe([(0.0088, 0.0050), (0.0102, 0.0030), (0.0104, 0)], 10).move(s * 0.0300, 0.1003, 1.6640), 'eye', 'head'); fig.prim(box(s * 0.016, s * 0.046, 0.106, 0.1125, 1.6815, 1.6865, 0.002), 'hair', 'head')
    if team == 'a':
        # Schlauchtuch über Mund und Nase bis in den Kragen
        g = Grid((-0.12, 1.43, -0.175), (0.12, 1.70, 0.12), 0.0040); X, Y, Z = g.x, g.y, g.z; d = ell(g, (0, 1.632, -0.050), (0.0675, 0.088, 0.0820)); d = smin(d, ell(g, (0, 1.665, -0.012), (0.0815, 0.085, 0.0930)), 0.04); d = smin(d, cone(g, (0, 1.44, 0.008), (0, 1.60, -0.008), 0.0740, 0.0640), 0.03); d = smin(d, cone(g, (0, 1.672, -0.106), (0, 1.630, -0.128), 0.011, 0.015), 0.014)
        top = 1.652 + 0.030 * np.clip((-Z - 0.02) / 0.10, 0, 1) - 0.012 * np.clip(np.abs(X) / 0.08, 0, 1); d = d + 0.0022 * np.sin(Y * 175 + 2.0 * np.sin(X * 34) + 1.4 * np.sin(Z * 40)) * np.clip((1.645 - Y) / 0.05, 0, 1); d = np.maximum(d, Y - top); d = np.maximum(d, 1.448 - Y); g.add(d); v, f = g.mesh(); v = smooth_mesh(v, f, 2); v, f = decimate(v, f, 900); W = np.zeros((len(v), len(BONES))); h = sst((v[:, 1] - 1.495) / 0.06); W[:, BI['head']] = h; W[:, BI['neck']] = 1 - h; fig.put(v, f, 'scarf', W)
    else:
        # Headset über der Cap: Bügel, Ohrmuscheln, Mikrofon; dazu klare Schutzbrille mit dunklem Glas
        a = np.linspace(-0.05, math.pi + 0.05, 15); fig.prim(tube([(math.cos(t) * 0.0960, 0.004, 1.690 + math.sin(t) * 0.1420) for t in a], 0.0055, 6, up=(0, 1, 0)), 'poly_black', 'head')
        for s in (1, -1): fig.prim(lathe([(-0.014, 0.020), (-0.012, 0.030), (0.006, 0.031), (0.012, 0.024), (0.013, 0)], 14).rot('u', -90 * s).move(s * 0.0880, 0.004, 1.660), 'poly_black', 'head'); fig.prim(lathe([(0.0125, 0.016), (0.0150, 0.014), (0.0152, 0)], 12).rot('u', -90 * s).move(s * 0.0880, 0.004, 1.660), 'blue', 'head')
        fig.prim(tube([(-0.0960, 0.020, 1.645), (-0.0900, 0.070, 1.612), (-0.0600, 0.112, 1.600), (-0.0280, 0.132, 1.602)], 0.0030, 5), 'poly_black', 'head'); fig.prim(lathe([(-0.008, 0), (-0.006, 0.006), (0.006, 0.006), (0.008, 0)], 8).move(-0.024, 0.134, 1.602), 'rubber', 'head')
        fig.prim(tube([(math.sin(t) * 0.0760, math.cos(t) * 0.1180 + 0.006, 1.6660) for t in np.linspace(-0.95, 0.95, 11)], 0.0150, 8, up=(0, 0, 1), flat=1.0).scale(1, 1, 1), 'glass', 'head') if False else None
        for s in (1, -1): fig.prim(tube([(s * 0.0080, 0.1215, 1.6640), (s * 0.0300, 0.1200, 1.6650), (s * 0.0540, 0.1060, 1.6650), (s * 0.0680, 0.0820, 1.6640)], [0.0100, 0.0155, 0.0150, 0.0080], 10, up=(0, 1, 0), flat=0.22), 'glass', 'head'); fig.prim(tube([(s * 0.066, 0.086, 1.669), (s * 0.0800, 0.030, 1.668)], 0.0022, 5), 'poly_black', 'head')
        fig.prim(box(-0.009, 0.009, 0.1195, 0.1230, 1.6665, 1.6705, 0.001), 'poly_black', 'head')


A0, B0, YB, ZC, HC = 0.0865, 0.1055, 1.7060, -0.0175, 0.1140
def crown(th, t, lift=0.0):
    """Punkt auf der Kalotte. th = 0 vorn (nach -z), t = 0 Rand, 1 Spitze. Sechs Felder mit Nähten bei 0, 60, 120 Grad ..."""
    th = np.asarray(th, float); t = np.asarray(t, float); ph = t * math.pi / 2; wf = sst((np.cos(th) - 0.10) / 0.75); e1 = 0.92 - 0.36 * wf; e2 = 0.96 + 0.10 * wf
    rho = np.cos(np.clip(ph, 0, math.pi / 2 - 1e-6)) ** e1; k = ((th / (math.pi / 3) + 0.5) % 1.0) - 0.5; dist = np.abs(k) * (math.pi / 3) * 0.095 * rho; rho = rho * (1 + 0.016 * np.cos(k * math.pi) * np.sin(ph * 2)) - 0.012 * np.exp(-(dist / 0.0022) ** 2) * (rho > 0.05)
    y = YB - 0.012 * (1 - np.cos(th)) / 2 * (1 - t) + HC * np.sin(ph) ** e2; return np.stack([np.sin(th) * (A0 * rho + lift), y + lift * np.sin(ph), ZC - np.cos(th) * (B0 * rho + lift)], -1)


def cap(fig, team):
    C, S = 'cap_' + team, 'seam_' + team; n, m = 48, 10; th = np.linspace(0, 2 * math.pi, n, endpoint=False); ts = 1 - (1 - np.linspace(0, 1, m + 1)[:-1]) ** 1.15; V = [crown(th, t) for t in ts]; V = np.concatenate(V + [crown(np.array([0.0]), np.array([1.0]))]); F = []
    for j in range(m - 1):
        for i in range(n): a, b = j * n + i, j * n + (i + 1) % n; F += [(a, b, b + n), (a, b + n, a + n)]
    F += [((m - 1) * n + i, (m - 1) * n + (i + 1) % n, m * n) for i in range(n)]; F = np.array(F); c = V[F].mean(1) - np.array([0, YB, ZC]); nn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    if (nn * c).sum() < 0: F = F[:, ::-1]
    fig.put(V, F, C, 'head')
    # Rand nach innen umschlagen, damit man von unten nicht hindurchsieht
    lo = crown(th, 0.0); li = lo * np.array([0.90, 1, 1]) + np.array([0, 0.004, 0]); li[:, 2] = ZC + (lo[:, 2] - ZC) * 0.90; R = np.concatenate([lo, li]); fig.put(R, np.array([(i, i + n, (i + 1) % n) for i in range(n)] + [((i + 1) % n, i + n, (i + 1) % n + n) for i in range(n)]), S, 'head')
    def strip(P, N_, w, mat, side=None):
        """Schmales Band entlang der Punkte P, liegt knapp über der Fläche mit Normale N_."""
        P = np.asarray(P); N_ = np.asarray(N_); T = np.gradient(P, axis=0); B = np.cross(T, N_); B /= np.linalg.norm(B, axis=1, keepdims=True) + 1e-12; Q_ = np.concatenate([P - B * w / 2, P + B * w / 2]); k = len(P); f = []
        for i in range(k - 1): f += [(i, i + 1, i + k), (i + 1, i + 1 + k, i + k)]
        f = np.array(f); fn = np.cross(Q_[f[0][1]] - Q_[f[0][0]], Q_[f[0][2]] - Q_[f[0][0]]); f = f if fn @ N_[0] > 0 else f[:, ::-1]; fig.put(Q_, f, mat, 'head', np.concatenate([N_, N_]))
    def cn(tt, t): e = 1e-3; a = crown(tt + e, t) - crown(tt - e, t); b = crown(tt, np.minimum(t + e, 1)) - crown(tt, t - e); q = np.cross(b, a); q /= np.linalg.norm(q, axis=-1, keepdims=True) + 1e-12; s = np.sign((q * (crown(tt, t) - np.array([0, YB, ZC]))).sum(-1, keepdims=True)); return q * s
    tt = np.linspace(0.02, 0.93, 9)
    for k in range(6):
        for s in (1, -1): r = np.cos(tt * math.pi / 2) ** 0.75 * 0.095 + 1e-4; a = k * math.pi / 3 + s * np.minimum(0.0040 / r, 0.35); N_ = cn(a, tt); strip(crown(a, tt) + N_ * 0.0006, N_, 0.0011, S)
        # gesticktes Luftloch: Ring und dunkle Mitte
        a, t = k * math.pi / 3 + math.pi / 6, 0.56; N_ = cn(np.array([a]), np.array([t]))[0]; c = crown(a, t) + N_ * 0.0010; u = np.cross(N_, [0, 1, 0]); u /= np.linalg.norm(u); w = np.cross(N_, u); o = np.arange(12) * math.pi / 6; ri = np.concatenate([c + (np.cos(o)[:, None] * u + np.sin(o)[:, None] * w) * q + N_ * h for q, h in ((0.0046, -0.0006), (0.0034, 0.0004), (0.0020, 0.0000))]); f = []
        for j in range(2):
            for i in range(12): p, q = j * 12 + i, j * 12 + (i + 1) % 12; f += [(p, q, q + 12), (p, q + 12, p + 12)]
        f = np.array(f); fn = np.cross(ri[f[0][1]] - ri[f[0][0]], ri[f[0][2]] - ri[f[0][0]]); fig.put(ri, f if fn @ N_ > 0 else f[:, ::-1], S, 'head'); d = np.concatenate([ri[24:], [c - N_ * 0.0002]]); f = np.array([(i, (i + 1) % 12, 12) for i in range(12)]); fn = np.cross(d[1] - d[0], d[12] - d[0]); fig.put(d, f if fn @ N_ > 0 else f[:, ::-1], 'hole', 'head')
    top = crown(0.0, 1.0); fig.prim(lathe([(-0.002, 0.0072), (0.0010, 0.0072), (0.0030, 0.0056), (0.0040, 0.0026), (0.0042, 0)], 14).rot('r', 90).move(0, -top[2], top[1] - 0.0008), C, 'head')
    # Schirm: gebogen, oben und unten Stoff, mehrere parallele Ziernähte
    half = 1.10; ns, nv = 18, 4
    def visor(s, v, h=0.0): a = s * half; p = crown(a, 0.02); z = p[..., 2] - v * 0.0740 * np.cos(np.clip(np.abs(s), 0, 1) * math.pi / 2) ** 0.55; x = p[..., 0] * (1 + 0.10 * v * (1 - np.abs(s) ** 4)); y = p[..., 1] + 0.0010 - 0.0135 * v - 2.9 * x ** 2 * (0.35 + 0.65 * v) + h; return np.stack([x, y, z], -1)
    ss = np.linspace(-1, 1, ns + 1); vs = np.linspace(0, 1, nv + 1)
    for h, flip, mat in ((0.0016, False, C), (-0.0016, True, S if team == 'a' else C)):
        V = np.concatenate([visor(ss, v, h) for v in vs]); f = []
        for j in range(nv):
            for i in range(ns): a = j * (ns + 1) + i; b = a + 1; q = a + ns + 1; f += [(a, b, b + ns + 1), (a, b + ns + 1, q)]
        f = np.array(f); fn = np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]]).sum(0)[1]; fig.put(V, f if (fn > 0) != flip else f[:, ::-1], mat, 'head')
    fig.prim(tube([(p[0], -p[2], p[1]) for p in visor(ss, 1.0)], 0.0021, 6, up=(0, 0, 1)), C, 'head')
    for k in range(VISOR_ROWS):
        v = 0.12 + 0.78 * k / (VISOR_ROWS - 1); s = np.linspace(-0.93, 0.93, 17); P = visor(s, v, 0.0021); e = 1e-3; N_ = np.cross(visor(s + e, v) - visor(s - e, v), visor(s, v + e) - visor(s, v - e)); N_ /= np.linalg.norm(N_, axis=1, keepdims=True); N_ *= np.sign(N_[:, 1:2]); strip(P, N_, 0.0011, S)
    # Stickerei: Schriftzug und Fadenkreuz, leicht erhaben, folgt der Wölbung
    tg = np.linspace(0, 0.98, 200); hy = crown(np.zeros(200), tg)[:, 1]; arc = lambda x: -x / 0.1000                         # von vorn gelesen läuft die Schrift nach -x
    def emb(polys, size, y0):
        for P, _ in polys:
            P = np.array(P) * size; k = len(P); a = arc(P[:, 0]); t = np.interp(YB + y0 + P[:, 1], hy, tg); N_ = cn(a + 1e-5, t); b = crown(a, t); hi = b + N_ * 0.0016; lo_ = b - N_ * 0.0006; f = np.array([(0, i, i + 1) for i in range(1, k - 1)]); fn = np.cross(hi[1] - hi[0], hi[2] - hi[0]); inv = fn @ N_[0] < 0; fig.put(hi, f[:, ::-1] if inv else f, 'thread', 'head', N_)
            for i in range(k): j = (i + 1) % k; q = np.array([lo_[i], lo_[j], hi[j], hi[i]]); f = np.array([(0, 1, 2), (0, 2, 3)]); fig.put(q, f[:, ::-1] if inv else f, 'thread', 'head')
    L, _tot = lettering(); emb(L, 0.0170, 0.0330); emb(crosshair(), 0.0150, 0.0560)


# ---------------------------------------------------------------- Ausrüstung
def gear(fig, team):
    fig.prim(loop_belt(), 'fabric_black' if team == 'd' else 'rig_a', 'hips'); fig.prim(box(-0.024, 0.024, 0.128, 0.140, 0.972, 1.006, 0.004), 'steel_dark', 'hips')
    for s in (1, -1): fig.prim(box(s * 0.150, s * 0.196, -0.030, 0.040, 0.925, 1.010, 0.010, 2), 'fabric_black' if team == 'd' else 'rig_a', 'hips')
    if team == 'a':
        fig.prim(box(-0.120, 0.120, 0.110, 0.134, 1.145, 1.270, 0.012, 2), 'rig_a', 'chest')
        for i in range(3): fig.prim(box(-0.112 + i * 0.076, -0.040 + i * 0.076, 0.128, 0.158, 1.135, 1.240, 0.009, 2), 'rig_a', 'chest'); fig.prim(box(-0.096 + i * 0.076, -0.056 + i * 0.076, 0.156, 0.161, 1.205, 1.244, 0.002), 'fabric_orange' if i == 1 else 'fabric_black', 'chest')
        for s in (1, -1): fig.prim(tube([(s * 0.092, 0.122, 1.262), (s * 0.108, 0.098, 1.380), (s * 0.106, 0.045, 1.462), (s * 0.098, -0.030, 1.478), (s * 0.086, -0.108, 1.400), (s * 0.070, -0.125, 1.240)], 0.0195, 6, up=(1, 0, 0), flat=1.0).scale(1, 1, 1), 'rig_a', 'chest')
        fig.prim(box(-0.075, 0.075, -0.134, -0.118, 1.300, 1.352, 0.006), 'fabric_orange', 'chest')
    else:
        fig.prim(box(0.070, 0.128, 0.118, 0.142, 1.215, 1.300, 0.008, 2), 'poly_black', 'chest'); fig.prim(cyl((0.112, 0.130, 1.300), (0.112, 0.126, 1.365), 0.0050, 8), 'rubber', 'chest'); fig.prim(box(-0.128, -0.068, 0.121, 0.131, 1.262, 1.292, 0.002), 'blue', 'chest'); fig.prim(box(-0.085, 0.085, -0.142, -0.130, 1.250, 1.306, 0.005), 'blue', 'chest')
    for s in ('R', 'L'): x = 0.115 if s == 'R' else -0.115; fig.prim(prism('ru', poly([(x - 0.046, 0.415, 0.018), (x + 0.046, 0.415, 0.018), (x + 0.050, 0.515, 0.022), (x - 0.050, 0.515, 0.022)]), 0.060, 0.094, 0.012, 2), 'rubber', 'shin' + s)


def loop_belt():
    from wlib import loft, ring
    return loft([ring((0, -0.004, u), (0, 0, 1), 0.176, 0.134, 28, 2.25, up=(0, 1, 0)) for u in (0.968, 0.972, 1.004, 1.008)])


def backpack(fig):
    """Rucksack mit Sprengsatz, eigenes Netz, nur beim Bombenträger sichtbar."""
    fig.prim(box(-0.135, 0.135, -0.285, -0.118, 1.055, 1.425, 0.040, 3), 'rig_a', 'chest'); fig.prim(box(-0.105, 0.105, -0.318, -0.270, 1.085, 1.265, 0.022, 3), 'fabric_black', 'chest'); fig.prim(box(-0.120, 0.120, -0.300, -0.262, 1.290, 1.330, 0.006), 'yellow', 'chest'); fig.prim(box(0.030, 0.078, -0.306, -0.290, 1.345, 1.395, 0.006), 'poly_black', 'chest'); fig.prim(lathe([(0, 0.010), (0.006, 0.008), (0.009, 0)], 10).rot('u', 180).move(-0.050, -0.288, 1.372), 'glow_red', 'chest')
    for s in (1, -1): fig.prim(tube([(s * 0.092, -0.110, 1.400), (s * 0.110, 0.000, 1.492), (s * 0.118, 0.100, 1.380), (s * 0.120, 0.128, 1.240), (s * 0.130, 0.040, 1.120), (s * 0.110, -0.110, 1.110)], 0.0165, 6, up=(1, 0, 0)), 'fabric_black', 'chest')


def write(G, root, name, parts, joints, skin):
    V, F, N, W, M, A = parts; vi = F.reshape(-1); p, n, w = V[vi], N[vi], W[vi]; mt = np.stack([np.repeat(M, 3), np.clip(A[vi] * 255, 0, 255).astype(int), np.full(len(vi), 128), np.zeros(len(vi), int)], 1); o = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, o, 1); ww = np.where(ww < 0.03, 0, ww); ww /= ww.sum(1, keepdims=True) + 1e-9; o = np.where(ww > 0, o, 0)
    idx, first = glb.weld([(p, 1e6), (n, 300), (mt, 1)]); mesh = G.mesh(name, p[first], n[first], idx, None, mt[first], o[first], ww[first]); G.node(name, root, mesh=mesh, skin=skin)


if __name__ == '__main__':
    for team in [a for a in sys.argv[1:] if a in 'ad'] or ['a', 'd']:
        bpy.ops.wm.read_factory_settings(use_empty=True); Q.lod = 0; fig = Fig(); v, f = body(team); W = weights(v, f); v, f, W, m = colorize(v, f, W, team); fig.put(v, f, m, W); nb = len(f); head(fig, team); nh = sum(len(x) for x in fig.F) - nb; cap(fig, team); nc = sum(len(x) for x in fig.F) - nb - nh; gear(fig, team); P = fig.done(); P[5] = vertex_ao(P[0], P[1], P[2], 0.16, 36); pk = Fig(); backpack(pk); K = pk.done(); K[5] = vertex_ao(K[0], K[1], K[2], 0.10, 24)
        G = glb.Glb(); root = G.node('figur_' + team); ids = [G.node(n, root, p) for n, p in BONES]; ibm = [np.array([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [-p[0], -p[1], -p[2], 1]]) for _, p in BONES]; sk = G.skin(ids, ibm); write(G, root, 'koerper', P, ids, sk); write(G, root, 'rucksack', K, ids, sk); raw = os.path.join(TMP, f'char_{team}.glb'); G.save(raw)
        print(f'Figur {team}: {len(P[1])} Dreiecke (Körper {nb}, Kopf {nh}, Cap {nc}), Rucksack {len(K[1])},', pack(raw, os.path.join(ROOT, f'assets/models/characters/char_{team}.glb')), flush=True)
