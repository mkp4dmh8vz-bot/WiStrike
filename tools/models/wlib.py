# Baukasten für harte Oberflächen (Waffen, Granaten, Ausrüstung) in Blender.
# Koordinaten beim Bauen: r = rechts, f = nach vorn (Lauf), u = oben, in Metern. Ursprung = Mitte des Griffs.
# Im Spiel wird daraus x = r, y = u, z = -f.
import bpy, bmesh, math, os, re, json, subprocess, random
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
import glb

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'models', 'weapons')
TMP = os.environ.get('WS_TMP', '/tmp/claude-0/s/203821187260/scratchpad/models/build')
os.makedirs(TMP, exist_ok=True)
MATS = re.findall(r"^\s*P\('(\w+)'", open(os.path.join(ROOT, 'src/gfx/models/palette.js')).read(), re.M)
MID = {n: i for i, n in enumerate(MATS)}
DECALS = json.load(open(os.path.join(HERE, 'decals.json')))


class Q:
    lod = 0          # 1 = einfache Fassung für die Welt: keine Fasen, wenig Segmente, keine Kleinteile


# ---------------------------------------------------------------- Bausteine
class Prim:
    """Ein Baustein. Hält ein bmesh und lässt sich verschieben, drehen, spiegeln und ausschneiden."""
    def __init__(self, bm, angle=50):
        self.bm = bm; self.angle = angle

    def copy(self): return Prim(self.bm.copy(), self.angle)

    def tf(self, m):
        self.bm.transform(m)
        if m.determinant() < 0: bmesh.ops.reverse_faces(self.bm, faces=self.bm.faces[:])
        return self

    def move(self, r=0, f=0, u=0): return self.tf(Matrix.Translation((r, f, u)))

    def rot(self, axis, deg, p=(0, 0, 0)):
        """Drehen um eine Achse: 'r' kippt die Mündung nach oben, 'u' dreht nach links, 'f' rollt."""
        ax = {'r': 'X', 'f': 'Y', 'u': 'Z'}[axis]
        T = Matrix.Translation(p); return self.tf(T @ Matrix.Rotation(math.radians(deg), 4, ax) @ T.inverted())

    def scale(self, r=1, f=1, u=1, p=(0, 0, 0)):
        T = Matrix.Translation(p); return self.tf(T @ Matrix.Diagonal((r, f, u, 1)) @ T.inverted())

    def mirror(self): return self.tf(Matrix.Diagonal((-1, 1, 1, 1)))

    def cut(self, *others, mat=None):
        if Q.lod >= 2: return self
        for o in others: _boolean(self, o, 'DIFFERENCE', mat)
        return self

    def join(self, *others):
        for o in others: _boolean(self, o, 'UNION', None)
        return self

    def bevel(self, w, seg=1, angle=55):
        """Fase an allen scharfen Kanten."""
        if Q.lod: return self
        es = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(angle)]
        bmesh.ops.bevel(self.bm, geom=es, offset=w, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True); return self


def _outward(bm):
    """Normalen sicher nach außen drehen (Vorzeichen des Rauminhalts prüfen)."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bm.calc_volume(signed=True) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])


_dummy = []
def _slots(me):
    while len(_dummy) < 64: _dummy.append(bpy.data.materials.new(f'm{len(_dummy)}'))
    for m in _dummy: me.materials.append(m)


def _to_mesh(bm):
    me = bpy.data.meshes.new('t'); bm.to_mesh(me); _slots(me); return me


def _boolean(a, b, op, mat):
    if mat is not None:
        for f in b.bm.faces: f.material_index = MID[mat] + 1
    A = bpy.data.objects.new('a', _to_mesh(a.bm)); B = bpy.data.objects.new('b', _to_mesh(b.bm)); va = abs(a.bm.calc_volume(signed=True)); best = None
    sc = bpy.context.scene.collection; sc.objects.link(A); sc.objects.link(B)
    mo = A.modifiers.new('b', 'BOOLEAN'); mo.object = B; mo.operation = op
    for solver in ('MANIFOLD', 'EXACT'):                       # Ergebnis am Rauminhalt prüfen, sonst anderes Verfahren
        mo.solver = solver
        if solver == 'EXACT': mo.material_mode = 'INDEX'
        dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(A.evaluated_get(dg)); bm = bmesh.new(); bm.from_mesh(me); bpy.data.meshes.remove(me)
        v = bm.calc_volume(signed=True) if len(bm.faces) else 0
        if (op == 'DIFFERENCE' and va * 0.05 < v <= va * 1.0001) or (op == 'UNION' and v >= va * 0.999): best = bm; break
        bm.free()
    if best is None: print('  Ausschnitt misslungen, Baustein bleibt voll')
    else: a.bm.free(); a.bm = best; bmesh.ops.remove_doubles(best, verts=best.verts, dist=1e-6); bmesh.ops.dissolve_degenerate(best, edges=best.edges, dist=1e-6)
    ma, mb = A.data, B.data
    bpy.data.objects.remove(A); bpy.data.objects.remove(B)
    for m in (ma, mb): bpy.data.meshes.remove(m)


def poly(corners, k=1.0):
    """Vieleck mit Eckradien: Punkte (x, y) oder (x, y, Radius) oder (x, y, Radius, Stufen)."""
    corners = [c for i, c in enumerate(corners) if math.hypot(c[0] - corners[i - 1][0], c[1] - corners[i - 1][1]) > 1e-6]
    out = []; n = len(corners)
    for i, c in enumerate(corners):
        p = Vector(c[:2]); rad = c[2] if len(c) > 2 else 0
        if rad <= 0: out.append((p.x, p.y)); continue
        a = Vector(corners[i - 1][:2]) - p; b = Vector(corners[(i + 1) % n][:2]) - p
        la, lb = a.length, b.length; a.normalize(); b.normalize()
        ang = a.angle(b); t = rad / max(1e-6, math.tan(ang / 2)); m = min(la, lb) * 0.499
        if t > m: rad *= m / t; t = m
        turn = math.pi - ang
        seg = c[3] if len(c) > 3 else max(1, round(turn / math.radians(24) * k))
        if Q.lod: seg = max(1, seg // 2)
        bis = (a + b).normalized(); ce = p + bis * (rad / math.sin(ang / 2))
        s = p + a * t; e = p + b * t
        a0 = math.atan2(s.y - ce.y, s.x - ce.x); a1 = math.atan2(e.y - ce.y, e.x - ce.x); d = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        for j in range(seg + 1):
            w = a0 + d * j / seg; out.append((ce.x + math.cos(w) * rad, ce.y + math.sin(w) * rad))
    res = []
    for q in out:
        if not res or math.hypot(q[0] - res[-1][0], q[1] - res[-1][1]) > 1e-6: res.append(q)
    if math.hypot(res[0][0] - res[-1][0], res[0][1] - res[-1][1]) < 1e-6: res.pop()
    return res


def circle(x, y, r, n=16, a0=0): return [(x + math.cos(a0 + i * 2 * math.pi / n) * r, y + math.sin(a0 + i * 2 * math.pi / n) * r) for i in range(n)]
def slot(x0, x1, y, h, n=4):
    """Langloch von x0 bis x1 mit Höhe h."""
    r = h / 2; return [(x0 + r - math.sin(i / n * math.pi) * r, y - math.cos(i / n * math.pi) * -r) for i in range(n + 1)] + [(x1 - r + math.sin(i / n * math.pi) * r, y - math.cos(i / n * math.pi) * r) for i in range(n + 1)]


def prism(plane, pts, a0, a1, bevel=0.0006, seg=1, holes=(), angle=50):
    """Vieleck ausdehnen. plane 'fu' = Seitenansicht (Dicke entlang r), 'ru' = Querschnitt (Länge entlang f), 'rf' = Draufsicht (Höhe entlang u)."""
    if Q.lod: bevel = 0 if bevel < 0.004 else bevel; seg = 1
    bevel = min(bevel, abs(a1 - a0) * 0.49)
    cu = bpy.data.curves.new('c', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    for loop in [pts, *holes]:
        sp = cu.splines.new('POLY'); sp.points.add(len(loop) - 1)
        for i, q in enumerate(loop): sp.points[i].co = (q[0] * 100, q[1] * 100, 0, 1)
        sp.use_cyclic_u = True
    cu.extrude = max(1e-6, abs(a1 - a0) / 2 - bevel) * 100
    if bevel > 0: cu.bevel_depth = bevel * 100; cu.bevel_resolution = seg - 1; cu.offset = -bevel * 100
    ob = bpy.data.objects.new('c', cu); bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bm = bmesh.new(); bm.from_mesh(me)
    bpy.data.objects.remove(ob); bpy.data.curves.remove(cu); bpy.data.meshes.remove(me)
    bmesh.ops.scale(bm, vec=(0.01, 0.01, 0.01), verts=bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-6)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
    mid = (a0 + a1) / 2
    if plane == 'fu': M = Matrix(((0, 0, 1, mid), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    elif plane == 'ru': M = Matrix(((1, 0, 0, 0), (0, 0, -1, mid), (0, 1, 0, 0), (0, 0, 0, 1)))
    else: M = Matrix(((1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 1, mid), (0, 0, 0, 1)))
    bm.transform(M); _outward(bm)
    for f in bm.faces: f.smooth = True; f.material_index = 0
    return Prim(bm, angle)


def box(r0, r1, f0, f1, u0, u1, bevel=0.0006, seg=1):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bm.transform(Matrix.Translation(((r0 + r1) / 2, (f0 + f1) / 2, (u0 + u1) / 2)) @ Matrix.Diagonal((abs(r1 - r0), abs(f1 - f0), abs(u1 - u0), 1)))
    if bevel and not (Q.lod and bevel < 0.004):
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, abs(r1 - r0) * .45, abs(f1 - f0) * .45, abs(u1 - u0) * .45), segments=1 if Q.lod else seg, profile=0.5, affect='EDGES', clamp_overlap=True)
    for f in bm.faces: f.smooth = True
    return Prim(bm)


def cbox(c, s, bevel=0.0006, seg=1): return box(c[0] - s[0] / 2, c[0] + s[0] / 2, c[1] - s[1] / 2, c[1] + s[1] / 2, c[2] - s[2] / 2, c[2] + s[2] / 2, bevel, seg)


def _skin_rings(rings, cap0=True, cap1=True, closed=False, angle=50):
    bm = bmesh.new(); V = []
    for ring in rings:
        if len(ring) == 1: V.append([bm.verts.new(ring[0])])
        else: V.append([bm.verts.new(p) for p in ring])
    m = len(V)
    for i in range(m if closed else m - 1):
        A, B = V[i], V[(i + 1) % m]; n = max(len(A), len(B))
        for j in range(n):
            k = (j + 1) % n
            q = [A[j % len(A)], A[k % len(A)], B[k % len(B)], B[j % len(B)]]; u = []
            for v in q:
                if v not in u: u.append(v)
            if len(u) >= 3:
                try: bm.faces.new(u)
                except ValueError: pass
    if not closed:
        if cap0 and len(V[0]) > 2: bm.faces.new(V[0][::-1])
        if cap1 and len(V[-1]) > 2: bm.faces.new(V[-1])
    _outward(bm)
    for f in bm.faces: f.smooth = True
    return Prim(bm, angle)


def lathe(profile, n=24, r=0.0, u=0.0, angle=50, a0=None):
    """Drehteil um die Laufachse. profile: [(f, Radius), ...]"""
    if Q.lod: n = max(6, n // 2)
    a0 = math.pi / n if a0 is None else a0
    rings = []
    for f, rad in profile:
        rings.append([(r, f, u)] if rad <= 1e-7 else [(r + math.cos(a0 + i * 2 * math.pi / n) * rad, f, u + math.sin(a0 + i * 2 * math.pi / n) * rad) for i in range(n)])
    return _skin_rings(rings, angle=angle)


def cyl(p0, p1, rad, n=16, ch=0.0005, rad1=None):
    """Zylinder zwischen zwei Punkten mit kleiner Fase."""
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0; L = d.length; rad1 = rad if rad1 is None else rad1
    ch = 0 if Q.lod else min(ch, rad * 0.6, L * 0.4)
    pr = [(0, rad - ch), (ch, rad), (L - ch, rad1), (L, rad1 - ch)] if ch else [(0, rad), (L, rad1)]
    P = lathe(pr, n); q = Vector((0, 1, 0)).rotation_difference(d.normalized()); P.tf(Matrix.Translation(p0) @ q.to_matrix().to_4x4()); return P


def tube(path, rad, n=8, closed=False, up=(1, 0, 0), flat=1.0):
    """Rohr entlang eines Pfades. rad: Zahl oder Liste. flat < 1 drückt das Rohr in Richtung up zusammen."""
    if Q.lod: n = max(4, n // 2)
    P = [Vector(p) for p in path]; m = len(P); rings = []; prev = Vector(up).normalized()
    for i in range(m):
        if closed: t = (P[(i + 1) % m] - P[i - 1])
        else: t = P[min(i + 1, m - 1)] - P[max(i - 1, 0)]
        t.normalize(); a = prev - t * prev.dot(t)
        if a.length < 1e-6: a = t.orthogonal()
        a.normalize(); b = t.cross(a); prev = a; R = rad[i] if isinstance(rad, (list, tuple)) else rad
        rings.append([P[i] + a * (math.cos(j * 2 * math.pi / n + math.pi / n) * R * flat) + b * (math.sin(j * 2 * math.pi / n + math.pi / n) * R) for j in range(n)])
    return _skin_rings(rings, closed=closed)


def ring(center, axis, a, b, n=20, p=2.0, up=(0, 0, 1)):
    """Querschnitt für loft: Superellipse. a = halbe Breite (quer), b = halbe Höhe (entlang up). p: 2 rund, größer = kastiger."""
    c = Vector(center); ax = Vector(axis).normalized(); w = Vector(up); w = (w - ax * w.dot(ax)).normalized(); s = w.cross(ax).normalized(); out = []
    if Q.lod: n = max(6, n // 2)
    for i in range(n):
        t = 2 * math.pi * (i + 0.5) / n; x = math.cos(t); y = math.sin(t)
        x = math.copysign(abs(x) ** (2 / p), x) * a; y = math.copysign(abs(y) ** (2 / p), y) * b
        out.append(c + s * x + w * y)
    return out


def loft(rings, cap=0.0, angle=50):
    """Haut über Querschnitte ziehen. cap > 0 rundet beide Enden etwas ab."""
    if cap and not Q.lod:
        def shrink(r, nxt):
            c = sum((Vector(p) for p in r), Vector()) / len(r); d = (c - sum((Vector(p) for p in nxt), Vector()) / len(nxt)).normalized()
            return [Vector(p) + (c - Vector(p)).normalized() * cap + d * cap * 0.8 for p in r]
        rings = [shrink(rings[0], rings[1])] + list(rings) + [shrink(rings[-1], rings[-2])]
    return _skin_rings(rings, angle=angle)


# ---------------------------------------------------------------- Modell aus Teilen
class Model:
    def __init__(self, id, seed=1):
        self.id = id; self.bm = bmesh.new(); self.lm = self.bm.faces.layers.int.new('mat'); self.lp = self.bm.faces.layers.int.new('part'); self.lv = self.bm.faces.layers.int.new('var')
        self.parts = {'body': dict(i=0, pivot=(0, 0, 0), parent=None)}; self.cur = 'body'; self.empties = []; self.dec = []; self.rnd = random.Random(seed); self.variation = 1.0

    def part(self, name, pivot=None, parent='body'):
        if name not in self.parts: self.parts[name] = dict(i=len(self.parts), pivot=pivot or (0, 0, 0), parent=parent)
        self.cur = name; return self

    def add(self, prim, mat, detail=False, var=None):
        """Baustein aufnehmen. detail = Kleinteil, entfällt in der einfachen Fassung. var = Helligkeitsabweichung 0..1."""
        if prim is None or (detail and Q.lod): return prim
        bm = prim.bm; lm = bm.faces.layers.int.new('mat'); lp = bm.faces.layers.int.new('part'); lv = bm.faces.layers.int.new('var')
        ca = math.radians(prim.angle); v = int(255 * (self.rnd.random() if var is None else var))
        for e in bm.edges: e.smooth = not (len(e.link_faces) != 2 or e.calc_face_angle(math.pi) > ca)
        for f in bm.faces:
            f[lm] = f.material_index - 1 if f.material_index > 0 else MID[mat]; f[lp] = self.parts[self.cur]['i']; f[lv] = v; f.material_index = 0; f.smooth = True
        me = bpy.data.meshes.new('p'); bm.to_mesh(me); self.bm.from_mesh(me); bpy.data.meshes.remove(me); return prim

    def sym(self, make, mat, detail=False):
        """Baustein rechts und gespiegelt links. make() liefert die rechte Fassung."""
        self.add(make(), mat, detail); self.add(make().mirror(), mat, detail)

    def screw(self, pos, face='L', d=0.006, mat='steel_dark', kind='hex', h=0.0012):
        """Schraubenkopf auf einer Fläche: L links, R rechts, T oben, B unten, K hinten, F vorn."""
        if Q.lod: return
        n = {'L': (-1, 0, 0), 'R': (1, 0, 0), 'T': (0, 0, 1), 'B': (0, 0, -1), 'K': (0, -1, 0), 'F': (0, 1, 0)}[face] if isinstance(face, str) else face
        q = Vector((0, 1, 0)).rotation_difference(Vector(n).normalized()).to_matrix().to_4x4(); M = Matrix.Translation(pos) @ q
        self.add(lathe([(-0.001, d / 2), (h * 0.55, d / 2), (h, d / 2 * 0.78), (h, d / 2 * 0.5), (h * 0.35, d / 2 * 0.46), (h * 0.35, 0)] if kind == 'hex' else [(-0.001, d / 2), (h * 0.5, d / 2), (h, d / 2 * 0.72), (h, 0)], 12).tf(M), mat)
        if kind == 'hex': self.add(lathe([(h * 0.36, d * 0.2), (h * 0.36, 0)], 6).tf(M), 'hole')
        if kind == 'slot': self.add(box(-d * 0.42, d * 0.42, h - 0.0004, h + 0.00006, -d * 0.07, d * 0.07, 0).rot('f', self.rnd.randrange(180)).tf(M), 'hole')

    def pin(self, f, u, hw, d=0.004, mat='steel_dark'):
        """Querstift, steht auf beiden Seiten minimal vor."""
        self.add(cyl((-hw - 0.0004, f, u), (hw + 0.0004, f, u), d / 2, 12, 0.0004), mat, True)

    def rail(self, f0, f1, u, w=0.0212, mat='alu_black', r=0.0, pitch=0.0102, down=False):
        """Montageschiene mit Querrillen. u = Unterkante."""
        s = -1 if down else 1; pts = [(-w * 0.36, 0), (-w * 0.36, 0.0022), (-w * 0.5, 0.0040), (-w * 0.5, 0.0052), (-w * 0.41, 0.0066), (w * 0.41, 0.0066), (w * 0.5, 0.0052), (w * 0.5, 0.0040), (w * 0.36, 0.0022), (w * 0.36, 0)]
        P = lambda q: [(r + x, u + y * s) for x, y in q]
        if Q.lod: self.add(prism('ru', P([(-w * .36, 0), (-w * .5, .0045), (-w * .41, .0066), (w * .41, .0066), (w * .5, .0045), (w * .36, 0)]), f0, f1, 0), mat); return
        self.add(prism('ru', P([(-w * 0.36, -0.001), (-w * 0.36, 0.0022), (-w * 0.43, 0.0033), (w * 0.43, 0.0033), (w * 0.36, 0.0022), (w * 0.36, -0.001)]), f0, f1, 0.0003), mat)
        n = int((f1 - f0) / pitch); off = (f1 - f0 - n * pitch) / 2
        for i in range(n): a = f0 + off + i * pitch; self.add(prism('ru', P(pts[1:-1]), a + pitch * 0.24, a + pitch * 0.76 + 0.0002, 0.0003), mat)

    def empty(self, name, pos, rot=None, part=None):
        """Leerer Knoten. rot = Matrix mit den Achsen (r, f, u) des Knotens in Spalten."""
        self.empties.append((name, tuple(pos), rot, part or self.cur))

    def decal(self, name, pos, face='L', w=None, h=None, rot=0, lift=0.00018, crop=None, bend=None, glow=False):
        """Aufkleber. Breite w in m, Höhe folgt dem Seitenverhältnis. crop = Ausschnitt (0..1 waagerecht).
        bend = (Radius, Achse) legt ihn um einen Zylinder mit Achse 'f' (Radius > 0)."""
        x0, y0, x1, y1, dw, dh = DECALS[name]
        if crop: a, b = crop; x0, x1 = x0 + (x1 - x0) * a, x0 + (x1 - x0) * b; dw *= b - a
        w = w or dw; h = h or w * dh / dw
        nrm, uax, vax = {'L': ((-1, 0, 0), (0, -1, 0), (0, 0, 1)), 'R': ((1, 0, 0), (0, 1, 0), (0, 0, 1)), 'T': ((0, 0, 1), (1, 0, 0), (0, 1, 0)), 'B': ((0, 0, -1), (-1, 0, 0), (0, 1, 0)),
                         'K': ((0, -1, 0), (1, 0, 0), (0, 0, 1)), 'F': ((0, 1, 0), (-1, 0, 0), (0, 0, 1))}[face] if isinstance(face, str) else face
        n, U, V = Vector(nrm).normalized(), Vector(uax).normalized(), Vector(vax).normalized(); c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot)); U, V = U * c + V * s, V * c - U * s
        P = Vector(pos) + n * lift; nu, nv = (1, 1)
        if bend: nu, nv = (10, 1) if bend[1] == 'u' else (1, 8)
        vs = []; uvs = []; ns = []
        for j in range(nv + 1):
            for i in range(nu + 1):
                a, b = i / nu - 0.5, j / nv - 0.5; x, y = a * w, b * h; q = P + U * x + V * y; nn = n
                if bend:
                    R = bend[0]; t = (x if bend[1] == 'u' else y) / R; T = U if bend[1] == 'u' else V; o = V * y if bend[1] == 'u' else U * x
                    q = P - n * R + n * ((R + lift) * math.cos(t)) + T * ((R + lift) * math.sin(t)) + o; nn = n * math.cos(t) + T * math.sin(t)
                vs.append(q); ns.append(nn); uvs.append((x0 + (x1 - x0) * (a + 0.5), y1 + (y0 - y1) * (b + 0.5)))
        F = []
        for j in range(nv):
            for i in range(nu): k = j * (nu + 1) + i; F += [(k, k + 1, k + nu + 2), (k, k + nu + 2, k + nu + 1)]
        self.dec.append((self.cur, vs, ns, uvs, F, glow))

    # ------------------------------------------------------------ Abschluss
    def finish(self, bake=True, size=768, samples=14):
        me = bpy.data.meshes.new(self.id); self._cull(); bmesh.ops.triangulate(self.bm, faces=[f for f in self.bm.faces if len(f.verts) > 4], quad_method='BEAUTY', ngon_method='BEAUTY')
        self.bm.to_mesh(me); ob = bpy.data.objects.new(self.id, me); bpy.context.scene.collection.objects.link(ob)
        bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        if not Q.lod:
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
            bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=0.0022, shape_method='AABB')
            bpy.ops.object.mode_set(mode='OBJECT')
        mo = ob.modifiers.new('n', 'WEIGHTED_NORMAL'); mo.keep_sharp = True; mo.weight = 60; mo.mode = 'FACE_AREA_WITH_ANGLE'
        tr = ob.modifiers.new('t', 'TRIANGULATE'); tr.keep_custom_normals = True
        dg = bpy.context.evaluated_depsgraph_get(); m2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); self.mesh = m2
        ob.modifiers.clear()
        if bake and not Q.lod: self._bake(ob, size, samples)
        self._read(m2); return self

    def _cull(self):
        """Flächen entfernen, die von außen nie zu sehen sind (im Inneren anderer Bausteine)."""
        rnd = random.Random(3); dirs = []
        while len(dirs) < 48:
            v = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1)))
            if v.length > 0.1: dirs.append(v.normalized())
        bm = self.bm; bm.faces.ensure_lookup_table(); bm.verts.index_update(); co = [v.co.copy() for v in bm.verts]; kill = []; self.culled = 0
        for p in self.parts.values():
            fs = [f for f in bm.faces if f[self.lp] == p['i']]
            if not fs: continue
            tree = BVHTree.FromPolygons(co, [[v.index for v in f.verts] for f in fs], epsilon=0.0)
            for f in fs:
                c = f.calc_center_median(); n = f.normal; vis = False
                pts = [c] + [v.co.lerp(c, 0.12) for v in list(f.verts)[:: max(1, len(f.verts) // 6)]] + [v.co.lerp(c, 0.5) for v in list(f.verts)[:: max(1, len(f.verts) // 4)]]
                for q in pts:
                    o = q + n * 0.00012
                    for d in dirs:
                        dd = d if d.dot(n) > 0.05 else -d
                        if dd.dot(n) < 0.05: continue
                        if tree.ray_cast(o, dd, 1.5)[0] is None: vis = True; break
                    if vis: break
                if not vis: kill.append(f)
        self.culled = len(kill); bmesh.ops.delete(bm, geom=kill, context='FACES')

    def _bake(self, ob, size, samples):
        sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = False
        sc.render.threads_mode = 'FIXED'; sc.render.threads = int(os.environ.get('WS_THREADS', '2')); sc.render.bake.margin = 5; sc.render.bake.use_clear = True
        img = bpy.data.images.new(self.id + '_m', size, size, float_buffer=True, is_data=True)
        ma = bpy.data.materials.new('bake'); ma.use_nodes = True; nt = ma.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
        def ao(dist, inside, smp):
            n = N('ShaderNodeAmbientOcclusion'); n.samples = smp; n.inside = inside; n.only_local = False; n.inputs['Distance'].default_value = dist; return n.outputs['AO']
        co = N('ShaderNodeCombineColor'); L(ao(0.0013, True, 3), co.inputs[0]); L(ao(0.0045, False, 3), co.inputs[1]); L(ao(0.075, False, 5), co.inputs[2])
        em = N('ShaderNodeEmission'); L(co.outputs[0], em.inputs['Color']); out = N('ShaderNodeOutputMaterial'); L(em.outputs[0], out.inputs['Surface'])
        ti = N('ShaderNodeTexImage'); ti.image = img; nt.nodes.active = ti
        ob.data.materials.clear(); ob.data.materials.append(ma)
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='EMIT')
        a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(size, size, 4)[::-1, :, :3]
        from scipy.ndimage import gaussian_filter
        a = np.stack([gaussian_filter(a[..., i], s) for i, s in enumerate((0.8, 0.8, 1.6))], -1)
        edge = np.clip((1 - a[..., 0]) * 1.75 - 0.05, 0, 1) * np.clip(a[..., 1] * 1.6 - 0.6, 0, 1); small = a[..., 1]; big = a[..., 2]
        aoo = np.clip(big ** 1.15 * (0.35 + 0.65 * small), 0, 1)
        res = np.stack([edge, aoo, small], -1); self.mask = (res * 255 + 0.5).astype(np.uint8); bpy.data.images.remove(img); bpy.data.materials.remove(ma)

    def _read(self, m):
        nl = len(m.loops); vi = np.empty(nl, np.int32); m.loops.foreach_get('vertex_index', vi)
        co = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        nr = np.empty(nl * 3, np.float32); m.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3)
        uv = np.zeros((nl, 2), np.float32)
        if m.uv_layers: t = np.empty(nl * 2, np.float32); m.uv_layers[0].uv.foreach_get('vector', t); uv = t.reshape(-1, 2)
        fl = lambda k: self._attr(m, k)
        self.pos = co[vi]; self.nrm = nr; self.uv = np.stack([uv[:, 0], 1 - uv[:, 1]], 1); self.fmat, self.fpart, self.fvar = fl('mat'), fl('part'), fl('var')
        self.tris = nl // 3

    @staticmethod
    def _attr(m, k): a = np.empty(len(m.polygons), np.int32); m.attributes[k].data.foreach_get('value', a); return a

    def vertex_ao(self, dist=0.12, rays=40):
        """Einfache Eckenverdunklung für die Welt-Fassung."""
        tree = BVHTree.FromPolygons([Vector(p) for p in self.pos], [(i, i + 1, i + 2) for i in range(0, len(self.pos), 3)]); rnd = random.Random(5); cache = {}; out = np.zeros(len(self.pos), np.uint8)
        D = []
        while len(D) < rays:
            v = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1)))
            if v.length > 0.1: D.append(v.normalized())
        for i in range(len(self.pos)):
            t = i - i % 3; c = (self.pos[t] + self.pos[t + 1] + self.pos[t + 2]) / 3; p = self.pos[i] + (c - self.pos[i]) * 0.08; n = Vector(self.nrm[i]); key = (tuple(np.round(self.pos[i], 4)), tuple(np.round(self.nrm[i], 1)))
            if key not in cache:
                o = Vector(p) + n * 0.0006; hit = 0
                for d in D:
                    dd = d if d.dot(n) > 0 else -d; r = tree.ray_cast(o, dd, dist)
                    if r[0] is not None: hit += 1 - r[3] / dist * 0.7
                cache[key] = int(255 * max(0.12, 1 - hit / rays * 1.15))
            out[i] = cache[key]
        return out

    def export(self, path, ao=None):
        """GLB schreiben: je Teil ein Knoten mit Drehpunkt, dazu Aufkleber und leere Knoten."""
        g = glb.Glb(); root = g.node(self.id); G = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1); ids = {}; info = {}
        c3 = lambda p: (p[0], p[2], -p[1])
        tm = np.repeat(self.fmat, 3); tp = np.repeat(self.fpart, 3); tv = np.repeat(self.fvar, 3); aoa = ao if ao is not None else np.full(len(tm), 255, np.uint8)
        for name, p in self.parts.items():
            sel = tp == p['i']; pv = np.array(p['pivot'], np.float32); mesh = None
            if sel.any():
                pos = self.pos[sel] - pv; nr = self.nrm[sel]; uv = self.uv[sel]; mt = np.stack([tm[sel], aoa[sel], tv[sel], np.zeros(sel.sum(), int)], 1)
                idx, first = glb.weld([(pos, 1e6), (nr, 200), (uv, 16000), (mt, 1)])
                mesh = g.mesh(name, G(pos[first]), G(nr[first]), idx, None if Q.lod else uv[first], mt[first])
            par = root if p['parent'] is None else ids[p['parent']]; pp = np.zeros(3) if p['parent'] is None else np.array(self.parts[p['parent']]['pivot'])
            ids[name] = g.node(name, par, c3(np.array(p['pivot']) - pp), mesh=mesh); info[name] = int(sel.sum() // 3)
            for glow in (False, True):
                ds = [d for d in self.dec if d[0] == name and d[5] == glow]
                if not ds: continue
                P, N_, U_, I = [], [], [], []
                for _, vs, ns, uvs, F, _g in ds: b = len(P); P += [tuple(v - Vector(p['pivot'])) for v in vs]; N_ += [tuple(n) for n in ns]; U_ += uvs; I += [tuple(k + b for k in t) for t in F]
                mi = g.mesh(name + '_dec', G(np.array(P, np.float32)), G(np.array(N_, np.float32)), np.array(I), np.array(U_, np.float32), material='glow' if glow else 'decal'); g.node(name + ('_glow' if glow else '_dec'), ids[name], mesh=mi); info['dec'] = info.get('dec', 0) + len(I)
        for name, pos, rot, part in self.empties:
            p = np.array(pos) - np.array(self.parts[part]['pivot']); q = None
            if rot is not None:
                C = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0))); R = C @ rot.to_3x3() @ C.transposed(); k = R.to_quaternion(); q = (k.x, k.y, k.z, k.w)
            g.node(name, ids[part], c3(p), q)
        g.save(path); return info

    def bvh(self): return BVHTree.FromPolygons([Vector(p) for p in self.pos], [(i, i + 1, i + 2) for i in range(0, len(self.pos), 3)])


def reset(): bpy.ops.wm.read_factory_settings(use_empty=True); _dummy.clear()


def pack(src, dst):
    r = subprocess.run(['node', os.path.join(HERE, 'pack.mjs'), src, dst], capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr[-800:])
    return r.stdout.strip()
