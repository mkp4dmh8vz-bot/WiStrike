# Kleine Sammlung für weiche Formen: Abstandsfelder auf einem Gitter, daraus ein Netz, vereinfacht mit Blender.
import numpy as np, bpy
from skimage.measure import marching_cubes


class Grid:
    def __init__(self, lo, hi, h):
        self.lo = np.array(lo, np.float32); self.h = h; n = np.ceil((np.array(hi) - self.lo) / h).astype(int) + 1
        ax = [self.lo[i] + np.arange(n[i], dtype=np.float32) * h for i in range(3)]
        self.x, self.y, self.z = np.meshgrid(*ax, indexing='ij', sparse=True); self.d = np.full(tuple(n), 9.0, np.float32)

    def add(self, d, k=0.0):
        self.d = smin(self.d, d, k) if k > 0 else np.minimum(self.d, d); return self

    def sub(self, d, k=0.0):
        self.d = -smin(-self.d, d, k) if k > 0 else np.maximum(self.d, -d); return self

    def mesh(self, iso=0.0):
        v, f, _, _ = marching_cubes(self.d, iso, spacing=(self.h,) * 3); v = v + self.lo
        a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
        if np.einsum('ij,ij->i', a, np.cross(b, c)).sum() < 0: f = f[:, ::-1]
        return v.astype(np.float64), f.astype(np.int64)


def smin(a, b, k):
    h = np.clip(k - np.abs(a - b), 0, None) / k; return np.minimum(a, b) - h * h * k * 0.25


def cone(g, a, b, ra, rb):
    """Abgerundeter Kegel von a nach b."""
    a = np.array(a, np.float32); b = np.array(b, np.float32); d = b - a; L2 = float(d @ d) + 1e-12
    px, py, pz = g.x - a[0], g.y - a[1], g.z - a[2]; t = np.clip((px * d[0] + py * d[1] + pz * d[2]) / L2, 0, 1)
    return np.sqrt((px - t * d[0]) ** 2 + (py - t * d[1]) ** 2 + (pz - t * d[2]) ** 2) - (ra + (rb - ra) * t)


def ell(g, c, r, R=None):
    """Ellipsoid, R = Drehmatrix (Spalten = Achsen)."""
    p = [g.x - c[0], g.y - c[1], g.z - c[2]]
    if R is not None: p = [p[0] * R[0][i] + p[1] * R[1][i] + p[2] * R[2][i] for i in range(3)]
    k0 = np.sqrt(sum((p[i] / r[i]) ** 2 for i in range(3))); k1 = np.sqrt(sum((p[i] / r[i] ** 2) ** 2 for i in range(3))) + 1e-9
    return k0 * (k0 - 1) / k1


def rbox(g, c, s, r, R=None):
    """Quader mit runden Kanten, s = halbe Maße."""
    p = [g.x - c[0], g.y - c[1], g.z - c[2]]
    if R is not None: p = [p[0] * R[0][i] + p[1] * R[1][i] + p[2] * R[2][i] for i in range(3)]
    q = [np.abs(p[i]) - s[i] + r for i in range(3)]
    return np.sqrt(sum(np.maximum(k, 0) ** 2 for k in q)) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r


def smooth_mesh(v, f, it=6, lam=0.5):
    from scipy.sparse import coo_matrix
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); n = len(v); A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr(); A.data[:] = 1
    d = np.asarray(A.sum(1)).ravel()
    for i in range(it):
        for s in (lam, -lam * 1.04): v = v + s * (A @ v / d[:, None] - v)
    return v


def decimate(v, f, target):
    me = bpy.data.meshes.new('d'); me.from_pydata(v.tolist(), [], f.tolist()); ob = bpy.data.objects.new('d', me); bpy.context.scene.collection.objects.link(ob)
    mo = ob.modifiers.new('d', 'DECIMATE'); mo.ratio = min(1, target / len(f)); mo.use_collapse_triangulate = True
    m = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); m.calc_loop_triangles()
    V = np.empty(len(m.vertices) * 3); m.vertices.foreach_get('co', V); T = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('vertices', T)
    bpy.data.objects.remove(ob); return V.reshape(-1, 3), T.reshape(-1, 3).astype(np.int64)


def normals(v, f):
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); N = np.zeros_like(v)
    for i in range(3): np.add.at(N, f[:, i], n)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)


def split(v, f, fields, val):
    """Dreiecke entlang val(v) = 0 zerschneiden, damit Farbgrenzen glatt verlaufen. fields: Felder, die mit interpoliert werden."""
    s = val; v = list(map(np.array, v)); F = [list(map(np.array, a)) for a in fields]; s = list(s); out = []; cache = {}
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in cache:
            t = s[a] / (s[a] - s[b]); v.append(v[a] + (v[b] - v[a]) * t); s.append(0.0)
            for x in F: x.append(x[a] + (x[b] - x[a]) * t)
            cache[k] = len(v) - 1
        return cache[k]
    for t in f:
        sg = [s[i] > 0 for i in t]
        if all(sg) or not any(sg): out.append(tuple(t)); continue
        i = sg.index(True) if sum(sg) == 1 else sg.index(False); a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; p, q = mid(a, b), mid(a, c)
        out += [(a, p, q), (p, b, c), (p, c, q)]
    return np.array(v), np.array(out), [np.array(x) for x in F], np.array(s)


def vertex_ao(v, f, n, dist=0.12, rays=40, seed=2, extra=None):
    """Eckenverdunklung je Punkt (0..255)."""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    V, T = (v, f) if extra is None else (np.concatenate([v, extra[0]]), np.concatenate([f, extra[1] + len(v)]))
    tree = BVHTree.FromPolygons(V.tolist(), T.tolist()); r = np.random.default_rng(seed).standard_normal((rays, 3)); r /= np.linalg.norm(r, axis=1, keepdims=True); out = np.zeros(len(v))
    for i in range(len(v)):
        nn = n[i]; o = Vector(v[i] + nn * 0.0015); d = r + nn * 0.35; d = np.where((d @ nn)[:, None] < 0, -d, d); h = 0.0
        for k in d:
            hit = tree.ray_cast(o, Vector(k).normalized(), dist)
            if hit[0] is not None: h += 1 - hit[3] / dist * 0.8
        out[i] = 1 - h / rays
    return np.clip(out * 1.08, 0.1, 1)
