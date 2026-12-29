# Berechnet, wie die Hände jede Waffe greifen: Hand anlegen bis zum Kontakt, dann jedes Fingerglied beugen, bis es aufliegt.
# Ergebnis: assets/models/weapons/grips.json.  Aufruf wie build_weapons.py, danach ausführen.
import sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_weapons import *
import wlib
from hand_rig import *
from mathutils.bvhtree import BVHTree

rx = lambda a: rotAxis((1, 0, 0), math.radians(a)); ry = lambda a: rotAxis((0, 1, 0), math.radians(a)); rz = lambda a: rotAxis((0, 0, 1), math.radians(a))


def quat(R):
    q = Matrix(R.tolist()).to_quaternion(); return [q.x, q.y, q.z, q.w]


class Hand:
    """Rechte Hand gegen ein Netz. Linke Hände werden gespiegelt gerechnet."""
    def __init__(self, tris, R, p, inflate=0.0):
        self.tree = BVHTree.FromPolygons([Vector(t) for t in tris.reshape(-1, 3)], [(i, i + 1, i + 2) for i in range(0, len(tris) * 3, 3)]) if len(tris) else None
        self.R = R; self.p = np.array(p, float); self.inf = inflate

    def gap(self, q):
        """Abstand eines Punktes (Handkoordinaten) zur Oberfläche, innen negativ."""
        w = self.R @ q + self.p; h = self.tree.find_nearest(Vector(w)); d = (Vector(w) - h[0]); s = -1 if d.dot(h[1]) < 0 and h[3] < 0.02 else 1; return s * h[3] - self.inf

    def slide(self, d, pts, limit=0.06):
        """Hand in Richtung d (Waffenkoordinaten) schieben, bis einer der Punkte (Ort, Radius) aufliegt."""
        d = np.array(d, float); s = 0
        while s < limit and min(self.gap(np.array(q)) - r for q, r in pts) > 0: self.p = self.p + d * 0.0008; s += 0.0008
        return s

    def finger(self, n, lim=(88, 108, 66), start=(0, 6, 4)):
        F = FINGERS[n]; b = np.array(F['base']); A = [math.radians(a) for a in start]
        def pts(A, k):
            R = np.eye(3); q = b.copy(); out = []
            for i in range(3):
                R = R @ rotY(A[i]); e = q + R @ np.array((0, 0, -F['seg'][i]))
                if i == k: out = [(q + (e - q) * t, F['r'][i] + (F['r'][i + 1] - F['r'][i]) * t) for t in (0.35, 0.65, 0.95)]
                q = e
            return out
        for k in range(3):
            while A[k] < math.radians(lim[k]) and min(self.gap(q) - r * 0.93 for q, r in pts(A, k)) > 0: A[k] += math.radians(2)
        return [round(math.degrees(a), 1) for a in A]

    def thumb(self, opp=12, lim=(48, 50, 45), start=(-14, 0, 0)):
        P = [np.array(p) for p in THUMB['pts']]; TA = np.array((-0.35, 0.93, 0)); TA = TA / np.linalg.norm(TA); A = [math.radians(a) for a in start]; Z = rotAxis((0, 0, 1), -math.radians(opp))
        def pts(A, k):
            R = Z @ rotAxis(TA, A[0]); q = P[0]; out = []
            for i in range(3):
                if i: R = R @ rotAxis(TA, A[i])
                e = q + R @ (P[i + 1] - P[i])
                if i == k: out = [(q + (e - q) * t, THUMB['r'][i] * 0.95) for t in (0.55, 0.95)]
                q = e
            return out
        for k in range(3):
            while A[k] < math.radians(lim[k]) and min(self.gap(q) - r for q, r in pts(A, k)) > 0: A[k] += math.radians(2)
        return [opp] + [round(math.degrees(a), 1) for a in A]

    def result(self, f, mirror=False):
        q = quat(self.R); p = list(self.p)
        if mirror: p[0] = -p[0]; q = [q[0], -q[1], -q[2], q[3]]
        return dict(p=[round(float(x), 5) for x in p], q=[round(float(x), 5) for x in q], f=f)

    def all(self, idx=None): return (idx or self.finger('index')) + self.finger('middle') + self.finger('ring') + self.finger('pinky')


def trigger_finger(h, target):
    F = FINGERS['index']; b = np.array(F['base']); best = None
    for a0 in range(-6, 50, 4):
        for a1 in range(4, 90, 4):
            for a2 in range(0, 50, 7):
                R = rotY(math.radians(a0)); q = b + R @ np.array((0, 0, -F['seg'][0])); R = R @ rotY(math.radians(a1)); q = q + R @ np.array((0, 0, -F['seg'][1])); R = R @ rotY(math.radians(a2)); e = q + R @ np.array((0, 0, -F['seg'][2] * 0.8)); w = h.R @ e + h.p
                c = np.linalg.norm(w - target) + 0.00002 * abs(a0 - 14) + 0.00001 * abs(a2 - 18)
                if best is None or c < best[0]: best = (c, [a0, a1, a2])
    return [float(x) for x in best[1]]


PALM = [((-0.0005, y, z), 0.0140) for y in (-0.022, 0.0, 0.020) for z in (-0.035, -0.055, -0.075)]
WEB = [((-0.0070, 0.036, -0.055), 0.0085)]


def solve(idn):
    reset(); Q.lod = 0; m = Model(idn, seed=1); ALL[idn](m); m.finish(bake=False); G = lambda a: np.stack([a[..., 0], a[..., 2], -a[..., 1]], -1); T = G(m.pos).reshape(-1, 3, 3); part = m.fpart; I = {k: v['i'] for k, v in m.parts.items()}
    sel = lambda *n: T[np.isin(part, [I[k] for k in n if k in I])]; mir = lambda t: (t * np.array([-1, 1, 1]))[:, ::-1]; E = {n: np.array((p[0], p[2], -p[1])) for n, p, r, q in m.empties}; cls = CLS[idn]; out = {}
    if cls in ('pistol', 'smg', 'shotgun', 'rifle', 'sniper'):
        body = sel('body', 'mag')
        h = Hand(body, ry(7) @ rx(-17 if idn != 'rolli10' else -5) @ rz(-4), (0.056, 0.002, 0.135)); h.slide((0, 0, -1), [((q[0] - 0.02, q[1], q[2]), r) for q, r in WEB], 0.045); h.slide((-1, 0, 0), PALM, 0.05)
        t = sel('trigger'); c = t.reshape(-1, 3); lo, hi = c.min(0), c.max(0); target = np.array((0.002, lo[1] + (hi[1] - lo[1]) * 0.42, lo[2] - 0.0045)); idx = trigger_finger(h, target); f = h.all(idx) + h.thumb(16); out['R'] = h.result(f)
        if cls == 'pistol':
            h = Hand(mir(body), ry(16) @ rx(-20) @ rz(-10), (0.075, -0.016, 0.118), 0.0125); h.slide((-1, 0, 0), PALM, 0.06); f = h.all() + h.thumb(4, (30, 30, 25)); out['L'] = h.result(f, True)
            g = E['boltGrip'] * np.array([-1, 1, 1]); h = Hand(mir(sel('slide')), ry(50) @ rz(72), g + np.array((0.085, 0.052, 0.050))); d = ry(50) @ rz(72) @ np.array((-1, 0, 0)); h.slide(d, PALM, 0.07); out['B'] = h.result(h.all() + h.thumb(20), True)
        else:
            g = E['gripL'] * np.array([-1, 1, 1]); steep = idn in ('rolli10', 'wr223', 'durchlauf50'); src = mir(sel('body', 'pump'))
            if steep: h = Hand(src, ry(14) @ rx(-6), (0.075, g[1] + 0.002, g[2] + 0.078)); h.slide((-1, 0, 0), PALM, 0.07)
            else: Rm = ry(48) @ rz(82) @ rx(4); h = Hand(src, Rm, g + np.array((0, -0.045, 0)) - Rm @ np.array((-0.002, 0, -0.058))); h.slide((0, 1, 0), PALM, 0.06)
            out['L'] = h.result(h.all() + h.thumb(8), True)
            if 'boltGrip' in E and cls != 'sniper' and idn != 'schuett12':
                g = E['boltGrip'] * np.array([-1, 1, 1]); h = Hand(mir(sel('bolt')), ry(16) @ rx(-4) @ rz(20), g + np.array((0.016, -0.004, 0.118))); out['B'] = h.result([52, 74, 34, 58, 78, 36, 64, 80, 40, 66, 80, 40, 6, 14, 12, 8], True)
            if cls == 'sniper': g = E['boltGrip']; h = Hand(sel('bolt'), ry(12) @ rx(-8) @ rz(-14), g + np.array((0.020, -0.012, 0.100))); out['B'] = h.result([46, 70, 34, 50, 74, 36, 58, 78, 40, 62, 78, 40, 14, 16, 16, 10])
        if 'mag' in I:
            g = E['magGrip'] * np.array([-1, 1, 1]); src = mir(sel('mag'))
            if idn == 'durchlauf50': Rm = ry(20) @ rz(70); h = Hand(src, Rm, g + np.array((0.02, 0.075, 0.0)) - Rm @ np.array((-0.002, 0, -0.058))); h.slide((0, -1, 0), PALM, 0.07)
            elif cls == 'pistol' or idn == 'rolli10': Rm = ry(20) @ rz(-86); h = Hand(src, Rm, g + np.array((0.0, -0.060, 0.0)) - Rm @ np.array((-0.002, 0, -0.062))); h.slide((0, 1, 0), PALM, 0.07)
            else: h = Hand(src, ry(12) @ rx(4), (0.070, g[1], g[2] + 0.076)); h.slide((-1, 0, 0), PALM, 0.07)
            out['M'] = h.result(h.all() + h.thumb(8), True)
    elif cls == 'knife':
        Rm = ry(4) @ rx(6) @ rz(-28); h = Hand(sel('body'), Rm, np.array((0.045, 0.000, 0.078))); h.slide((-1, 0.0, 0), PALM, 0.05); out['R'] = h.result(h.all() + h.thumb(24))
    elif cls == 'grenade':
        Rm = ry(8) @ rx(6); h = Hand(sel('body'), Rm, np.array((0.080, -0.004, 0.066))); h.slide((-1, 0, 0), PALM, 0.06); out['R'] = h.result(h.all() + h.thumb(14))
    elif cls == 'bomb':
        for k, mm in (('R', False), ('L', True)): h = Hand(mir(T) if mm else T, ry(6) @ rz(-62) @ rx(0), np.array((0.180, 0.012, 0.100))); h.slide((-1, 0, 0), PALM, 0.09); out[k] = h.result(h.all() + h.thumb(20), mm)
    return out


CLS = {'cutter': 'knife', 'kp9': 'pistol', 'wp45': 'pistol', 'komp357': 'pistol', 'stapler50': 'pistol', 'rolli10': 'smg', 'takt7': 'smg', 'durchlauf50': 'smg', 'knacker': 'shotgun', 'schuett12': 'shotgun', 'kr545': 'rifle', 'wr223': 'rifle',
       'kr762': 'rifle', 'wr556': 'rifle', 'komm308': 'sniper', 'hochregal338': 'sniper', 'he': 'grenade', 'flash': 'grenade', 'smoke': 'grenade', 'fire': 'grenade', 'bomb': 'bomb'}
if __name__ == '__main__':
    path = os.path.join(OUT, 'grips.json'); ids = [a for a in sys.argv[1:] if a in CLS] or list(CLS); old = json.load(open(path)) if os.path.exists(path) else {}
    for i in ids: old[i] = solve(i); print(i, {k: (v['p'], v['f']) for k, v in old[i].items() if k in 'RL'}, flush=True)
    json.dump(old, open(path, 'w'), separators=(',', ':'))
