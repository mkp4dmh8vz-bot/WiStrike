# Baut die Zwillinge (Easteregg) und ihr Nachtlager: Wintermantel mit Flicken, Rauschebart, Wollmütze mit Bommel, zwei verschiedene Schuhe.
# Körperbau, Skelett und Schreibweise wie bei den Spielfiguren, siehe build_characters.py. Neu ist der Knochen „lid“ für die Augenlider.
# Aufruf: WS_TMP=<ordner> tools/heavy.sh /home/claude/tools-env/blender/bin/python tools/models/build_twins.py
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bpy
import glb, build_characters as bc
from build_characters import Fig, weights, write, sst, DIR, UP, FO, SH, EL, HA, BONES, BI, BP
from wlib import MID, ROOT, TMP, pack, box, cyl, lathe, tube, loft, ring, Q
from sdf import *

EYE = (0, 1.664, -0.100)
BONES.append(('lid', EYE)); BI['lid'] = len(BONES) - 1; BP['lid'] = np.array(EYE)
HEM = 0.790                                                                 # Saum des Mantels


def torus(g, c, R, r, squash=1.0, tilt=0.0):
    x, y, z = g.x - c[0], g.y - c[1], (g.z - c[2]) * squash; return np.sqrt((np.sqrt(x ** 2 + z ** 2) - R) ** 2 + (y - tilt * z) ** 2) - r


# ---------------------------------------------------------------- Körper
def body():
    g = Grid((-0.64, -0.005, -0.30), (0.64, 1.56, 0.26), 0.0066); X, Y, Z = g.x, g.y, g.z
    for s in (1, -1):                                                        # Beine in weiten Jeans
        g.add(cone(g, (s * 0.094, 0.92, 0.0), (s * 0.115, 0.50, -0.02), 0.105, 0.080), 0.03); g.add(cone(g, (s * 0.115, 0.50, -0.02), (s * 0.12, 0.13, 0.002), 0.079, 0.078), 0.02)
    leg = np.exp(-((Y - 0.50) / 0.12) ** 2) + 1.2 * np.exp(-((Y - 0.19) / 0.08) ** 2); r = np.random.default_rng(8).random(9) * 6.28
    g.d = g.d + (np.sin(Y * 82 + 2.2 * np.sin(X * 20 + r[0]) + 2.4 * np.sin(Z * 19 + r[1]) + r[2]) * leg * 0.0062 * (Y < 0.78)).astype(np.float32)
    # Mantel: eigene dicke Lage bis zur Mitte der Oberschenkel, unten offen
    t = ell(g, (0, 1.300, 0.004), (0.193, 0.200, 0.143)); t = smin(t, ell(g, (0, 1.060, 0.000), (0.190, 0.240, 0.146)), 0.08); t = smin(t, ell(g, (0, 0.860, 0.002), (0.205, 0.190, 0.158)), 0.08)
    for s in (1, -1):
        t = smin(t, cone(g, (s * 0.035, 1.470, 0.010), (s * 0.165, 1.428, 0), 0.066, 0.078), 0.05); t = smin(t, cone(g, SH * [s, 1, 1], EL * [s, 1, 1], 0.079, 0.066), 0.035); t = smin(t, cone(g, EL * [s, 1, 1], (HA - DIR * 0.030) * [s, 1, 1], 0.066, 0.056), 0.02)
    arm = (np.abs(X) - 0.178) * DIR[0] + (Y - 1.425) * DIR[1]; isarm = sst((np.abs(X) - 0.20) / 0.05) * (Y > 0.95)
    fa = np.sin(arm * 96 + 1.9 * np.sin(Z * 34 + r[3]) + r[4]) * (0.6 + np.exp(-((arm - UP) / 0.07) ** 2)) * 0.0050 * isarm; ft = np.sin(Y * 62 + 2.4 * np.sin(X * 15 + r[5]) + r[6]) * (0.35 + np.exp(-((Y - 1.02) / 0.07) ** 2)) * 0.0042 * (1 - isarm)
    t = t + (fa + ft).astype(np.float32); t = np.maximum(t, HEM + 0.010 * np.sin(X * 24 + 1.0) - Y); t = np.maximum(t, -(ell(g, (0, 0.74, 0.0), (0.188, 0.105, 0.140)))); g.add(t, 0.004)
    # Kragen und Kapuze im Nacken
    g.add(torus(g, (0, 1.476, 0.004), 0.094, 0.034, 0.93, 0.16), 0.02); g.add(ell(g, (0, 1.425, 0.128), (0.115, 0.078, 0.052)), 0.03)
    # Stiefel
    for s in (1, -1): g.add(cone(g, (s * 0.12, 0.17, 0.004), (s * 0.12, 0.085, 0.006), 0.060, 0.052), 0.006); g.add(cone(g, (s * 0.12, 0.064, 0.030), (s * 0.128, 0.054, -0.118), 0.052, 0.048), 0.03); g.d = np.maximum(g.d, 0.004 - Y); g.add(rbox(g, (s * 0.1235, 0.014, -0.042), (0.047, 0.014, 0.115), 0.014), 0.012)
    # Offene Hände: gestreckte Finger, der Daumen steht ab
    for s in (1, -1):
        c = HA * [s, 1, 1]; d = DIR * [s, 1, 1]; side = np.array([0, 0, -1.0]); pn = np.cross(d, side) * s; e = c + d * 0.050; g.add(cone(g, c - d * 0.03, e, 0.034, 0.038), 0.02)
        for i in range(4): k = e + side * (0.028 - i * 0.0190) + d * 0.022; L = (0.052, 0.060, 0.056, 0.044)[i]; a = k + d * L * 0.55 - pn * 0.002; b = k + d * L - pn * 0.008; g.add(cone(g, k, a, 0.0122, 0.0112), 0.006); g.add(cone(g, a, b, 0.0112, 0.0095), 0.004)
        g.add(cone(g, c + side * 0.022 + d * 0.014, c + side * 0.058 + d * 0.046 - pn * 0.010, 0.0145, 0.0110), 0.010)
    v, f = g.mesh(); v = smooth_mesh(v, f, 3); return decimate(v, f, 3000)


def paint(v, f, W):
    ax = lambda p: (np.abs(p[:, 0]) - SH[0]) * DIR[0] + (p[:, 1] - SH[1]) * DIR[1]; far = lambda p: np.abs(p[:, 0]) > 0.24; no = lambda ok, val: np.where(ok, val, -1.0); wrist, tips = UP + FO - 0.040, UP + FO + 0.066
    # Flicken: (Material, Bereich, Kanten)
    P = [('patch_z1', lambda p: (p[:, 2] < 0) & (np.abs(p[:, 0]) < 0.20) & (p[:, 1] > HEM), (-0.150, -0.045, 0.870, 0.965)), ('patch_z2', lambda p: (p[:, 2] < 0.02) & (p[:, 1] < 0.72) & (p[:, 0] > 0), (0.065, 0.170, 0.455, 0.565)), ('patch_z2', lambda p: (p[:, 2] > 0) & (np.abs(p[:, 0]) < 0.17) & (p[:, 1] > 1), (0.020, 0.115, 1.130, 1.235))]
    cuts = [lambda p: p[:, 1] - 0.155, lambda p: p[:, 1] - 0.022, lambda p: no(far(p), ax(p) - wrist), lambda p: no(far(p), ax(p) - tips)] + [lambda p, k=k: no((np.abs(p[:, 0]) > 0.21) & (p[:, 0] < 0), ax(p) - k) for k in (0.215, 0.320)]
    for _, where, (x0, x1, y0, y1) in P: cuts += [lambda p, w=where, a=a, k=k, y0=y0, y1=y1, x0=x0, x1=x1: no(w(p) & (p[:, 1] > y0 - 0.06) & (p[:, 1] < y1 + 0.06) & (p[:, 0] > x0 - 0.06) & (p[:, 0] < x1 + 0.06), p[:, a] - k) for a, k in ((0, x0), (0, x1), (1, y0), (1, y1))]
    for c in cuts: v, f, (W,), _ = split(v, f, [W], c(v))
    c = v[f].mean(1); a = ax(c); hand = far(c) & (a > wrist); low = np.abs(c[:, 0]) < 0.24; m = np.full(len(f), MID['parka_z']); m[low & (c[:, 1] < HEM + 0.002) & (np.sqrt((c[:, 0] / 0.2) ** 2 + (c[:, 2] / 0.155) ** 2) < 1.02)] = MID['jeans_z']; m[low & (c[:, 1] < 0.77)] = MID['jeans_z']
    m[low & (c[:, 1] < 0.155) & (c[:, 0] > 0)] = MID['boot']; m[low & (c[:, 1] < 0.155) & (c[:, 0] < 0)] = MID['boot_z']; m[low & (c[:, 1] < 0.022)] = MID['rubber']; m[hand] = MID['glove_z']; m[hand & (a > tips)] = MID['skin']; m[(c[:, 0] < -0.21) & (a > 0.215) & (a < 0.320) & ~hand] = MID['patch_z1']
    for mat, where, (x0, x1, y0, y1) in P: m[where(c) & (c[:, 0] > x0) & (c[:, 0] < x1) & (c[:, 1] > y0) & (c[:, 1] < y1)] = MID[mat]
    return v, f, W, m


# ---------------------------------------------------------------- Kopf
def head(fig):
    g = Grid((-0.115, 1.44, -0.185), (0.115, 1.83, 0.125), 0.0034)
    g.add(ell(g, (0, 1.705, -0.018), (0.0765, 0.094, 0.0965))); g.add(ell(g, (0, 1.632, -0.052), (0.0590, 0.076, 0.0620)), 0.035); g.add(cone(g, (0, 1.44, 0.012), (0, 1.62, -0.008), 0.0600, 0.0530), 0.03); g.add(ell(g, (0, 1.578, -0.088), (0.030, 0.020, 0.022)), 0.022)
    g.add(cone(g, (0, 1.674, -0.106), (0, 1.644, -0.126), 0.0095, 0.0150), 0.012); g.add(ell(g, (0, 1.640, -0.132), (0.0195, 0.0165, 0.0165)), 0.008); g.add(ell(g, (0, 1.690, -0.092), (0.054, 0.012, 0.020)), 0.016)                 # Knollennase
    for s in (1, -1): g.sub(ell(g, (s * 0.030, 1.665, -0.112), (0.017, 0.0115, 0.014)), 0.012); g.add(ell(g, (s * 0.0790, 1.655, -0.006), (0.0100, 0.032, 0.020)), 0.006); g.add(ell(g, (s * 0.043, 1.634, -0.082), (0.024, 0.020, 0.022)), 0.02)
    v, f = g.mesh(); v = smooth_mesh(v, f, 2); v, f = decimate(v, f, 1100); f = f[(v[f][:, :, 1].min(1) > 1.446) & ~((v[f][:, :, 1].min(1) > 1.745))]; W = np.zeros((len(v), len(BONES))); h = sst((v[:, 1] - 1.500) / 0.055); W[:, BI['head']] = h; W[:, BI['neck']] = 1 - h
    hair = lambda p: np.where(p[:, 2] > 0.004, 0.02 + p[:, 1] - 1.560, -1); v, f, (W,), _ = split(v, f, [W], hair(v)); c = v[f].mean(1); m = np.full(len(f), MID['skin']); m[hair(c) > 0] = MID['beard_z']; m[(np.abs(c[:, 0]) > 0.078) & (c[:, 1] > 1.62) & (c[:, 1] < 1.69)] = MID['skin']; fig.put(v, f, m, W)
    for s in (1, -1):
        fig.prim(lathe([(-0.0095, 0), (-0.007, 0.0075), (0, 0.0108), (0.007, 0.0075), (0.0095, 0)], 10).move(s * 0.0300, 0.1000, 1.6640), 'white', 'head'); fig.prim(lathe([(0.0088, 0.0050), (0.0102, 0.0030), (0.0104, 0)], 10).move(s * 0.0300, 0.1003, 1.6640), 'eye', 'head')
        fig.prim(tube([(s * 0.0120, 0.1130, 1.6850), (s * 0.0260, 0.1170, 1.6905), (s * 0.0420, 0.1070, 1.6890), (s * 0.0540, 0.0920, 1.6800)], [0.0052, 0.0070, 0.0066, 0.0040], 6), 'beard_z', 'head')                                    # buschige Brauen
        # Lid: halbe Kugelschale vor dem Auge, geschlossen in Ruhelage. Unten eine dunkle Wimpernkante.
        n, k = 10, 4; R = 0.0128; V = [(s * 0.0300 + R * math.sin(p) * math.cos(t), EYE[1] + R * math.sin(p) * math.sin(t), EYE[2] - R * math.cos(p)) for p in np.linspace(0, math.pi / 2 * 1.04, k + 1)[1:] for t in np.linspace(0, 2 * math.pi, n, endpoint=False)] + [(s * 0.0300, EYE[1], EYE[2] - R)]
        F = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n) for j in range(k - 1) for i in range(n)] + [(j * n + i, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(k - 1) for i in range(n)] + [(len(V) - 1, (i + 1) % n, i) for i in range(n)]
        V, F = np.array(V), np.array(F); q = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); o = V[F].mean(1) - np.array([s * 0.03, EYE[1], EYE[2]]); F = np.where(((q * o).sum(1) < 0)[:, None], F[:, ::-1], F); fig.put(V, F, 'skin', 'lid')
        fig.prim(tube([(s * 0.0300 + math.cos(t) * R * 0.99, -EYE[2] + math.sin(-t) * R * 0.55 * -1 * (1 if t < 0 else 1) + 0.0040, EYE[1] - 0.0048 - math.sin(-t) * R * 0.30) for t in np.linspace(-math.pi + 0.35, -0.35, 7)], 0.0013, 4), 'hair', 'lid')
    # Rauschebart mit Schnurrbart
    g = Grid((-0.12, 1.39, -0.195), (0.12, 1.70, 0.06), 0.0036); X, Y, Z = g.x, g.y, g.z; b = ell(g, (0, 1.568, -0.082), (0.070, 0.066, 0.056)); b = smin(b, ell(g, (0, 1.500, -0.112), (0.056, 0.082, 0.042)), 0.05)
    for s in (1, -1): b = smin(b, cone(g, (s * 0.0745, 1.668, -0.020), (s * 0.054, 1.590, -0.066), 0.0150, 0.0340), 0.03); b = smin(b, cone(g, (s * 0.006, 1.617, -0.131), (s * 0.046, 1.596, -0.112), 0.0135, 0.0085), 0.010)
    b = b + (0.0034 * np.sin(X * 210 + 2.6 * np.sin(Y * 42) + 1.5 * np.sin(Z * 60)) + 0.0020 * np.sin(Y * 90 + 3 * np.sin(X * 50))).astype(np.float32); b = np.maximum(b, -(ell(g, (0, 1.5985, -0.140), (0.0215, 0.0065, 0.030)))); g.add(b); v, f = g.mesh(); v = smooth_mesh(v, f, 1); v, f = decimate(v, f, 1050)
    W = np.zeros((len(v), len(BONES))); W[:, BI['head']] = 1; fig.put(v, f, 'beard_z', W); fig.prim(lathe([(0, 0.016), (0.004, 0.012), (0.005, 0)], 10).scale(1.25, 1, 0.45).move(0, 0.112, 1.5985), 'hole', 'head')


def beanie(fig):
    """Wollmütze: umgeschlagener Rand mit Rippen, Bommel obendrauf. Farbe hat_z1, twin.js tauscht sie für Christian."""
    A, B, Y0, ZC, n = 0.0885, 0.1085, 1.7000, -0.0175, 54; th = np.linspace(0, 2 * math.pi, n, endpoint=False); drop = -0.030 * (1 - np.cos(th)) / 2                       # hinten tiefer, über die Ohren
    def row(r, y, rib, k, back=0.0): e = r + rib * np.cos(th * k); return np.stack([np.sin(th) * (A + e), Y0 + y + drop * (1 - min(1, max(0, y) / 0.12)), ZC - np.cos(th) * (B + e) + back], -1)
    def skin(rows, mat, top=False):
        V = np.concatenate(rows); m = len(rows); F = []
        for j in range(m - 1):
            for i in range(n): a, b = j * n + i, j * n + (i + 1) % n; F += [(a, b, b + n), (a, b + n, a + n)]
        if top: V = np.concatenate([V, rows[-1].mean(0)[None] + [0, 0.004, 0]]); F += [((m - 1) * n + i, (m - 1) * n + (i + 1) % n, m * n) for i in range(n)]
        F = np.array(F); q = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); o = V[F].mean(1) - V.mean(0); return V, F if (q[:, [0, 2]] * o[:, [0, 2]]).sum() > 0 else F[:, ::-1], mat          # Außenseite nach außen
    dome = []
    for t in np.linspace(0, 0.97, 9): ph = t * math.pi / 2; k = math.cos(ph) ** 0.60; dome.append(np.stack([np.sin(th) * (A * k + 0.0014 * np.cos(th * 36) * k), np.full(n, Y0 + 0.018 + 0.136 * math.sin(ph) ** 0.95) + drop * (1 - t), ZC - np.cos(th) * (B * k + 0.0014 * np.cos(th * 36) * k) + 0.030 * t * t], -1))
    V, F, _ = skin(dome, None, True); fig.put(V, F, 'hat_z1', 'head')
    V, F, _ = skin([row(-0.006, -0.002, 0, 36), row(0.010, -0.006, 0.0022, 36), row(0.0145, 0.008, 0.0026, 36), row(0.0150, 0.030, 0.0026, 36), row(0.0110, 0.044, 0.0020, 36), row(0.0010, 0.047, 0.0010, 36)], None); fig.put(V, F, 'hat_z1', 'head')
    g = Grid((-0.055, 1.82, -0.05), (0.055, 1.925, 0.075), 0.0040); d = ell(g, (0, 1.872, 0.013), (0.038, 0.036, 0.038)) + (0.0042 * np.sin(g.x * 260) * np.sin(g.y * 250) * np.sin(g.z * 255)).astype(np.float32); g.add(d); v, f = g.mesh(); v, f = decimate(v, f, 300); fig.put(v, f, 'wool_z', 'head')


# ---------------------------------------------------------------- Kleinteile am Mantel
def gear(fig, v, f, W):
    from scipy.spatial import cKDTree
    from mathutils.bvhtree import BVHTree
    near = cKDTree(v); skin = BVHTree.FromPolygons(v.tolist(), f.tolist()); out = lambda o, d: skin.ray_cast(o, d)[3]
    def on(prim, mat): fig.prim(prim, mat, 'spine'); fig.W[-1] = W[near.query(fig.V[-1])[1]]                                  # bewegt sich mit dem Stoff darunter
    front = lambda x, y: 1 - out((x, y, -1), (0, 0, 1))                                                                         # so weit steht der Mantel vorn vor
    for y, mat in ((0.900, 'wool_z'), (1.125, 'patch_z2'), (1.235, 'wool_z'), (1.345, 'yellow')): on(lathe([(-0.004, 0.0155), (0.004, 0.0155), (0.007, 0.0115), (0.007, 0)], 10).move(0.030, front(0.030, y), y), mat)          # kein Knopf passt zum anderen
    # Seil als Gürtel, vorn verknotet
    y = 1.012; ring_ = [(math.sin(t), math.cos(t)) for t in np.linspace(0, 2 * math.pi, 30, endpoint=False)]; far = [0.31 - out((s * 0.31, y, -c * 0.31), (-s, 0, c)) + 0.003 for s, c in ring_]
    on(tube([(s * r, c * r, y) for (s, c), r in zip(ring_, far)], 0.0085, 6, closed=True, up=(0, 0, 1)), 'rope_z'); f0 = front(-0.006, y) + 0.008
    on(lathe([(-0.013, 0), (-0.009, 0.012), (0, 0.016), (0.009, 0.012), (0.013, 0)], 8).move(-0.006, f0, y - 0.002), 'rope_z')
    for s, l in ((1, 0.120), (-1, 0.085)): on(tube([(-0.006, f0, y - 0.006), (-0.006 + s * 0.016, f0 + 0.006, y - 0.027), (-0.006 + s * 0.022, front(-0.006 + s * 0.022, y - l) + 0.006, y - l)], 0.0065, 5), 'rope_z')


# ---------------------------------------------------------------- Nachtlager: Karton, Kissen, Schlafsack. Füße bei z = 0, Kopf bei z = 1,7
def bed(fig):
    fig.prim(box(-0.43, 0.43, -1.98, 0.20, 0.0, 0.007, 0.002), 'paper', 'hips'); fig.prim(box(-0.36, 0.40, -1.20, 0.34, 0.0, 0.006, 0.002).rot('u', 7).move(-0.10, 0, 0.007), 'paper', 'hips'); fig.prim(box(-0.30, 0.30, 0.0, 0.16, 0.0, 0.005, 0.002).rot('r', 28).move(0.02, 0.19, 0.004), 'paper', 'hips')
    g = Grid((-0.30, 0.004, 1.45), (0.30, 0.16, 1.95), 0.0072); d = rbox(g, (0, 0.058, 1.70), (0.225, 0.050, 0.150), 0.048) + (0.0060 * np.sin(g.x * 30 + 2 * np.sin(g.z * 24)) + 0.010 * np.exp(-((g.x / 0.11) ** 2 + ((g.z - 1.70) / 0.09) ** 2))).astype(np.float32); g.add(d); v, f = g.mesh(); v = smooth_mesh(v, f, 2); v, f = decimate(v, f, 420); fig.put(v, f, 'wool_z', 'hips')


def sack(fig):
    g = Grid((-0.42, 0.012, -0.22), (0.42, 0.47, 1.36), 0.0085); X, Y, Z = g.x, g.y, g.z
    wide = 0.300 + 0.022 * np.clip(Z / 0.9, 0, 1); high = 0.342 + 0.065 * np.exp(-((Z - 0.04) / 0.24) ** 2)
    k = np.sqrt((X / wide) ** 2 + ((Y - 0.012) / high) ** 2); d = (k - 1) * 0.28; d = np.maximum(d, Z - 1.235); d = np.maximum(d, np.sqrt((X / (wide + 0.02)) ** 2 + ((np.minimum(Z, 0.10) - 0.10) / 0.27) ** 2 + ((Y - 0.012) / (high + 0.01)) ** 2) * 0.27 - 0.27)
    quilt = np.abs(np.sin(Z * math.pi / 0.135)) ** 0.35; d = d + (0.013 * (1 - quilt) * sst(Z / 0.10) + 0.004 * np.sin(X * 26 + 3 * np.sin(Z * 14))).astype(np.float32); d = np.maximum(d, -((np.sqrt((X / (wide - 0.035)) ** 2 + ((Y - 0.012) / (high - 0.035)) ** 2) - 1) * 0.28 + 0.0) - 9 * (Z < 1.02)); g.add(d.astype(np.float32)); v, f = g.mesh(); v = smooth_mesh(v, f, 2); v, f = decimate(v, f, 1500)
    c = v[f].mean(1); n = normals(v, f)[f].mean(1); r = np.sqrt((c[:, 0] / 0.32) ** 2 + ((c[:, 1] - 0.012) / 0.35) ** 2); m = np.full(len(f), MID['bag_z']); m[(c[:, 2] > 1.02) & ((n[:, 2] > 0.6) | ((n[:, 0] * c[:, 0] + n[:, 1] * c[:, 1]) < -0.02))] = MID['lining_z']; fig.put(v, f, m, 'hips')
    a = np.linspace(-0.06, math.pi + 0.06, 15); fig.prim(tube([(math.cos(t) * 0.322, -1.235, 0.014 + max(0, math.sin(t)) * 0.350) for t in a], 0.026, 7, up=(0, 1, 0)), 'lining_z', 'hips')                    # umgeschlagener Rand


def static(G, root, name, parts):
    V, F, N, W, M, A = parts; vi = F.reshape(-1); p, n = V[vi], N[vi]; mt = np.stack([np.repeat(M, 3), np.clip(A[vi] * 255, 0, 255).astype(int), np.full(len(vi), 128), np.zeros(len(vi), int)], 1)
    idx, first = glb.weld([(p, 1e6), (n, 300), (mt, 1)]); G.node(name, root, mesh=G.mesh(name, p[first], n[first], idx, None, mt[first]))


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True); Q.lod = 0; fig = Fig(); v, f = body(); W = weights(v, f); v, f, W, m = paint(v, f, W); fig.put(v, f, m, W); nb = len(f); head(fig); nh = sum(len(x) for x in fig.F) - nb; beanie(fig); gear(fig, v, f, W); P = fig.done(); P[5] = vertex_ao(P[0], P[1], P[2], 0.16, 36)
    parts = {}
    for name, fn in (('lager', bed), ('schlafsack', sack)): b = Fig(); fn(b); parts[name] = b.done(); parts[name][5] = vertex_ao(*parts[name][:3], 0.12, 24)
    G = glb.Glb(); root = G.node('zwilling'); ids = [G.node(n, root, p) for n, p in BONES]; ibm = [np.array([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [-p[0], -p[1], -p[2], 1]]) for _, p in BONES]; sk = G.skin(ids, ibm); write(G, root, 'koerper', P, ids, sk)
    for name, q in parts.items(): static(G, root, name, q)
    raw = os.path.join(TMP, 'twin.glb'); G.save(raw)
    print(f'Zwilling: {len(P[1])} Dreiecke (Körper {nb}, Kopf {nh}), Lager {len(parts["lager"][1])}, Schlafsack {len(parts["schlafsack"][1])},', pack(raw, os.path.join(ROOT, 'assets/models/characters/twin.glb')), flush=True)
