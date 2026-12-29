# Baut die beiden Arme der Ich-Sicht mit Arbeitshandschuhen und Ärmeln (Skelett, gewichtete Haut).
# Aufruf: tools/heavy.sh /home/claude/tools-env/blender/bin/python tools/models/build_arms.py
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bpy
import glb
from wlib import MID, ROOT, TMP, pack
from sdf import *
from hand_rig import *

bpy.ops.wm.read_factory_settings(use_empty=True)
smooth = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))

# ---------------- Hand als weiche Form
g = Grid((-0.062, -0.060, -0.200), (0.036, 0.095, 0.050), 0.0012)
palm = rbox(g, (0.0015, -0.0005, -0.050), (0.0150, 0.0395, 0.050), 0.0140); g.add(palm)
g.add(cone(g, (0, 0, 0.05), (0, 0, -0.03), 0.0300, 0.0270) * 1.0 + (np.abs(g.x) * 0.22), 0.020)                  # Handgelenk, flacher als breit
g.add(ell(g, (-0.0130, 0.0215, -0.040), (0.0170, 0.0200, 0.0330)), 0.014); g.add(ell(g, (-0.0095, -0.0240, -0.038), (0.0140, 0.0170, 0.0330)), 0.012)      # Daumen- und Handballen
for n in NAMES:
    f = FINGERS[n]; p = np.array(f['base']); c = Grid.__new__(Grid); c.x, c.y, c.z = g.x, g.y, g.z; d = None
    q = p.copy()
    for i in range(3):
        e = q + np.array((0, 0, -f['seg'][i])); r0, r1 = f['r'][i], f['r'][i + 1]
        if i == 2: e = e + np.array((0, 0, r1 * 0.8))
        k = cone(g, q, e, r0, r1); k = smin(k, ell(g, q, (r0 * 1.06, r0 * 1.02, r0 * 1.10)), 0.003); d = k if d is None else smin(d, k, 0.003); q = q + np.array((0, 0, -f['seg'][i]))
    d = smin(d, cone(g, p + np.array((-0.001, -p[1] * 0.25, 0.045)), p, 0.0125, f['r'][0] * 1.04), 0.006); g.add(d, 0.0055)
    g.add(ell(g, p + np.array((0.0085, 0, 0.0005)), (0.0068, 0.0086, 0.0125)), 0.006)                                          # Knöchelpolster
T = [np.array(p) for p in THUMB['pts']]; d = None
for i in range(3):
    e = T[i + 1] if i < 2 else T[2] + (T[3] - T[2]) * 0.72; k = cone(g, T[i], e, THUMB['r'][i], THUMB['r'][i + 1]); d = k if d is None else smin(d, k, 0.005)
g.add(d, 0.012)
# Bund des Handschuhs: Wulst und Klettriegel
cuff = np.sqrt((np.sqrt((g.x * 1.13) ** 2 + (g.y * 0.96) ** 2) - 0.0320) ** 2 + (g.z - 0.030) ** 2) - 0.0042; g.add(cuff, 0.004)
v, f = g.mesh(); v = smooth_mesh(v, f, 5); v, f = decimate(v, f, 3300)
keep = v[f].mean(1)[:, 2] < 0.0462; f = f[keep]

# ---------------- Gewichte: je Finger entlang der Achse, dazwischen weich
J = joints(); JN = [j[0] for j in J]; JI = {n: i for i, n in enumerate(JN)}
def weights(v):
    W = np.zeros((len(v), len(J))); chains = {}
    for n in NAMES:
        F = FINGERS[n]; b = np.array(F['base']); dy = v[:, 1] - b[1]; dx = v[:, 0] - b[0]; t = b[2] - v[:, 2]; chains[n] = (np.hypot(dx, dy) + np.clip(-t, 0, None) * 0.6, t, F)
    D = np.stack([chains[n][0] for n in NAMES], 1); P = np.stack([np.array(p) for p in THUMB['pts']]); td = np.full(len(v), 9.0); tt = np.zeros(len(v)); acc = 0
    for i in range(3):
        a, b = P[i], P[i + 1]; L = np.linalg.norm(b - a); u = np.clip(((v - a) @ (b - a)) / L ** 2, 0 if i else -0.6, 1 if i < 2 else 1.6); dd = np.linalg.norm(v - (a + u[:, None] * (b - a)), axis=1) - THUMB['r'][i] * 0.9; m = dd < td; td = np.where(m, dd, td); tt = np.where(m, acc + u * L, tt); acc += L
    fd = np.min(D, 1) - 0.0105; isth = smooth((fd - td + 0.004) / 0.009) * smooth((v[:, 1] - 0.018 + np.clip(-v[:, 0] - 0.004, 0, 0.02)) / 0.012)
    S = np.exp(-(D - D.min(1, keepdims=True)) / 0.0022); S /= S.sum(1, keepdims=True)
    for k, n in enumerate(NAMES):
        _, t, F = chains[n]; a0 = smooth((t + 0.010) / 0.018); a1 = smooth((t - F['seg'][0] + 0.0065) / 0.013); a2 = smooth((t - F['seg'][0] - F['seg'][1] + 0.0055) / 0.011); s = S[:, k] * (1 - isth)
        W[:, JI['hand']] += s * (1 - a0); W[:, JI[n + '1']] += s * a0 * (1 - a1); W[:, JI[n + '2']] += s * a0 * a1 * (1 - a2); W[:, JI[n + '3']] += s * a0 * a1 * a2
    L0 = np.linalg.norm(P[1] - P[0]); L1 = np.linalg.norm(P[2] - P[1]); a0 = smooth((tt + 0.012) / 0.030); a1 = smooth((tt - L0 + 0.009) / 0.018); a2 = smooth((tt - L0 - L1 + 0.007) / 0.014)
    W[:, JI['hand']] += isth * (1 - a0); W[:, JI['thumb1']] += isth * a0 * (1 - a1); W[:, JI['thumb2']] += isth * a0 * a1 * (1 - a2); W[:, JI['thumb3']] += isth * a0 * a1 * a2
    w = smooth((v[:, 2] - 0.002) / 0.040); W[:, JI['fore']] = W[:, JI['hand']] * w; W[:, JI['hand']] *= 1 - w; return W

# ---------------- Farbgrenze: Beschichtung auf Handfläche und Fingerkuppen, Strick auf dem Handrücken
W = weights(v); val = -(v[:, 0] - (0.0045 + 0.0020 * np.sin(v[:, 2] * 190))) ; tip = np.maximum.reduce([FINGERS[n]['base'][2] - v[:, 2] - sum(FINGERS[n]['seg'][:2]) - 0.004 - np.abs(v[:, 1] - FINGERS[n]['base'][1]) * 9 * (np.abs(v[:, 1] - FINGERS[n]['base'][1]) > 0.0098) for n in NAMES])
val = np.maximum(val, tip); val = np.minimum(val, (0.012 - v[:, 2])); v, f, (W,), val = split(v, f, [W], val)
mat = np.where(val[f].mean(1) > 0, MID['coat_a'], MID['glove_a']); c = v[f].mean(1); mat[(c[:, 2] > 0.0235)] = MID['coat_a']; nrm = normals(v, f); ao = vertex_ao(v, f, nrm, 0.03, 32)

# ---------------- Ärmel: Ringe mit Falten, am Ellbogen dichter
def sleeve():
    zs = np.concatenate([np.linspace(0.022, 0.060, 5), np.linspace(0.075, 0.225, 14), np.linspace(0.236, 0.300, 9), np.linspace(0.320, 0.560, 10)]); n = 26; r = np.random.default_rng(9); V = []; ph = r.random(12) * 6.28
    for i, z in enumerate(zs):
        R = np.interp(z, [0.022, 0.030, 0.045, 0.12, 0.22, 0.265, 0.31, 0.45, 0.56], [0.0350, 0.0372, 0.0365, 0.0420, 0.0490, 0.0510, 0.0530, 0.0590, 0.0640]); fold = np.interp(z, [0.02, 0.05, 0.075, 0.12, 0.20, 0.265, 0.33, 0.45], [0.0, 0.0012, 0.0030, 0.0016, 0.0022, 0.0042, 0.0024, 0.0012])
        for k in range(n):
            a = 2 * math.pi * k / n; w = math.sin(z * 150 + 1.6 * math.sin(a + ph[0]) + ph[1]) * 0.6 + math.sin(z * 260 + 2.2 * math.sin(a * 2 + ph[2]) + ph[3]) * 0.4 + 0.4 * math.sin(3 * a + z * 40 + ph[4])
            q = R + fold * w; V.append((math.cos(a) * q * 0.95, math.sin(a) * q * 1.03, z))
    F = []
    for i in range(len(zs) - 1):
        for k in range(n): a, b = i * n + k, i * n + (k + 1) % n; F += [(a, b, b + n), (a, b + n, a + n)]
    m = len(V); V.append((0, 0, 0.026)); F += [(k, m, (k + 1) % n) for k in range(n)]
    V = np.array(V); F = np.array(F); N0 = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); cc = V[F].mean(1); out = np.where(((N0 * (cc - np.array([0, 0, 0.2])) * np.array([1, 1, 0])).sum(1) < 0) & (cc[:, 2] > 0.0225)); F[out] = F[out][:, ::-1]; return V, F
sv, sf = sleeve(); sn = normals(sv, sf); sw = np.zeros((len(sv), len(J))); e = smooth((sv[:, 2] - FORE + 0.035) / 0.07); wr = smooth((0.045 - sv[:, 2]) / 0.03) * 0.35; sw[:, JI['upper']] = e; sw[:, JI['fore']] = (1 - e) * (1 - wr); sw[:, JI['hand']] = (1 - e) * wr
cz = sv[sf].mean(1)[:, 2]; nq = (len(sf) - 26) // 2; cz[:nq * 2] = np.repeat((cz[0:nq * 2:2] + cz[1:nq * 2:2]) / 2, 2)      # Farben je Viereck, sonst Zackenrand
 sm = np.where((cz > 0.030) & (cz < 0.0365), MID['fabric_black'], MID['sleeve_a']); sm = np.where((cz > 0.120) & (cz < 0.152), MID['fabric_orange'], sm)
sao = np.clip(0.55 + 0.45 * smooth((sv[:, 2] - 0.02) / 0.03), 0, 1)

V = np.concatenate([v, sv]); F = np.concatenate([f, sf + len(v)]); N = np.concatenate([nrm, sn]); Wt = np.concatenate([W, sw]); M = np.concatenate([mat, sm]); A = np.concatenate([ao, sao])
print('Hand', len(f), 'Ärmel', len(sf), 'Dreiecke je Arm')

# ---------------- Schreiben, linker Arm gespiegelt
G = glb.Glb(); root = G.node('arms')
for side, sx in (('R', 1), ('L', -1)):
    k = np.array([sx, 1, 1.0]); vi = F.reshape(-1); p = V[vi] * k; n = N[vi] * k; w = Wt[vi]; mt = np.stack([np.repeat(M, 3), (A[vi] * 255).astype(int), np.full(len(vi), 128), np.zeros(len(vi), int)], 1)
    o = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, o, 1); ww /= ww.sum(1, keepdims=True) + 1e-9; o = np.where(ww > 1e-4, o, 0)
    idx, first = glb.weld([(p, 1e6), (n, 500), (mt, 1)]); idx = idx.reshape(-1, 3)
    if sx < 0: idx = idx[:, ::-1]
    mesh = G.mesh('arm' + side, p[first], n[first], idx, None, mt[first], o[first], ww[first]); ids = {}
    for nme, par, pos in J:
        pp = np.array(pos) * k; q = np.array(J[JI[par]][2]) * k if par else np.zeros(3); ids[nme] = G.node(nme + side, ids[par] if par else root, pp - q)
    ibm = [np.array([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [*(-np.array(pos) * k), 1]]) for _, _, pos in J]
    G.node('arm' + side, root, mesh=mesh, skin=G.skin([ids[n] for n in JN], ibm))
raw = os.path.join(TMP, 'arms.glb'); G.save(raw); print(pack(raw, os.path.join(ROOT, 'assets/models/characters/arms.glb')))
