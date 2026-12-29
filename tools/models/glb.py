# Kleiner GLB-Schreiber: Netze, Knoten, Skelett. Verdichtet wird danach mit pack.mjs.
import json, struct
import numpy as np

FLOAT, U32, U16, U8, I8, I16 = 5126, 5125, 5123, 5121, 5120, 5122
TYPES = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}


class Glb:
    def __init__(self):
        self.bin = bytearray(); self.views = []; self.accs = []; self.meshes = []; self.nodes = []; self.skins = []; self.materials = []

    def accessor(self, a, comp, target=None, norm=False, minmax=False):
        a = np.ascontiguousarray(a); w = 1 if a.ndim == 1 else a.shape[1]
        while len(self.bin) % 4: self.bin.append(0)
        off = len(self.bin); raw = a.tobytes(); self.bin += raw
        v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(raw)}
        if target: v['target'] = target
        self.views.append(v)
        c = {'bufferView': len(self.views) - 1, 'componentType': comp, 'count': int(a.shape[0]), 'type': TYPES[w]}
        if norm: c['normalized'] = True
        if minmax: c['min'] = [float(x) for x in np.atleast_1d(a.min(0))]; c['max'] = [float(x) for x in np.atleast_1d(a.max(0))]
        self.accs.append(c); return len(self.accs) - 1

    def material(self, name):
        for i, m in enumerate(self.materials):
            if m['name'] == name: return i
        self.materials.append({'name': name}); return len(self.materials) - 1

    def mesh(self, name, pos, nrm, idx, uv=None, mat4=None, joints=None, weights=None, material='surface', tangent=None):
        at = {'POSITION': self.accessor(np.asarray(pos, np.float32), FLOAT, 34962, minmax=True), 'NORMAL': self.accessor(np.asarray(nrm, np.float32), FLOAT, 34962)}
        if tangent is not None: at['TANGENT'] = self.accessor(np.asarray(tangent, np.float32), FLOAT, 34962)
        if uv is not None: at['TEXCOORD_0'] = self.accessor(np.asarray(uv, np.float32), FLOAT, 34962)
        if mat4 is not None: at['_MAT'] = self.accessor(np.asarray(mat4, np.uint8), U8, 34962)
        if joints is not None:
            at['JOINTS_0'] = self.accessor(np.asarray(joints, np.uint8), U8, 34962)
            at['WEIGHTS_0'] = self.accessor(np.asarray(weights, np.float32), FLOAT, 34962)
        idx = np.asarray(idx).reshape(-1); big = len(pos) > 65535
        i = self.accessor(idx.astype(np.uint32 if big else np.uint16), U32 if big else U16, 34963)
        self.meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': i, 'material': self.material(material)}]})
        return len(self.meshes) - 1

    def node(self, name, parent=None, t=None, q=None, mesh=None, skin=None, extras=None):
        n = {'name': name}
        if t is not None: n['translation'] = [float(x) for x in t]
        if q is not None: n['rotation'] = [float(x) for x in q]      # x, y, z, w
        if mesh is not None: n['mesh'] = mesh
        if skin is not None: n['skin'] = skin
        if extras: n['extras'] = extras
        self.nodes.append(n); i = len(self.nodes) - 1
        if parent is not None: self.nodes[parent].setdefault('children', []).append(i)
        return i

    def skin(self, joints, ibm):
        self.skins.append({'joints': list(joints), 'inverseBindMatrices': self.accessor(np.asarray(ibm, np.float32).reshape(-1, 16), FLOAT)})
        return len(self.skins) - 1

    def save(self, path, extras=None):
        kids = {c for n in self.nodes for c in n.get('children', [])}
        j = {'asset': {'version': '2.0', 'generator': 'WiStrike tools/models'}, 'scene': 0,
             'scenes': [{'nodes': [i for i in range(len(self.nodes)) if i not in kids]}],
             'nodes': self.nodes, 'meshes': self.meshes, 'accessors': self.accs, 'bufferViews': self.views, 'buffers': [{'byteLength': len(self.bin)}]}
        if self.materials: j['materials'] = self.materials
        if self.skins: j['skins'] = self.skins
        if extras: j['asset']['extras'] = extras
        js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
        b = bytes(self.bin) + b'\0' * (-len(self.bin) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(b)))
            f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
            f.write(struct.pack('<II', len(b), 0x004E4942)); f.write(b)


def weld(corners):
    """Gleiche Ecken zusammenfassen. corners: Liste von Feldern (n, k). Liefert (Indizes, erste Ecke je Punkt)."""
    key = np.concatenate([np.round(np.asarray(c, np.float64).reshape(len(c), -1) * s).astype(np.int64) for c, s in corners], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    order = np.argsort(first); rank = np.empty_like(order); rank[order] = np.arange(len(order))
    return rank[inv.reshape(-1)], first[order]
