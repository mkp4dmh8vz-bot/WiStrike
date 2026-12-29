# Baut Waffen und Ausrüstung.  Aufruf: tools/heavy.sh /home/claude/tools-env/blender/bin/python tools/models/build_weapons.py [id ...] [--nobake] [--noworld]
import sys, os, time, glob, importlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wlib
from wlib import *
from PIL import Image

ALL = {}
for p in sorted(glob.glob(os.path.join(HERE, 'weapons_*.py'))):
    mod = importlib.import_module(os.path.basename(p)[:-3])
    for k, v in vars(mod).items():
        if k.startswith('WEAPONS_'): ALL.update(v)


def build(idn, bake=True, world=True):
    t = time.time(); reset(); Q.lod = 0
    m = Model(idn, seed=len(idn) * 7 + 1); ALL[idn](m); m.finish(bake=bake)
    raw = os.path.join(TMP, idn + '.glb'); inf = m.export(raw); s1 = pack(raw, os.path.join(OUT, idn + '.glb'))
    if bake: Image.fromarray(m.mask, 'RGB').save(os.path.join(OUT, idn + '.webp'), quality=80, method=6)
    print(f'{idn}: {m.tris} Dreiecke {inf}, verdeckt entfernt {m.culled}, {s1}', end=' ')
    if bake: print(f'Maske {os.path.getsize(os.path.join(OUT, idn + ".webp")) // 1024} KB', end=' ')
    if world:
        reset(); Q.lod = 1; w = Model(idn, seed=len(idn) * 7 + 1); ALL[idn](w)
        if 'shell' in w.parts: bmesh.ops.delete(w.bm, geom=[f for f in w.bm.faces if f[w.lp] == w.parts['shell']['i']], context='FACES')      # einzelne Patrone nur in Ich-Sicht
        w.finish(bake=False); w.dec = []
        ao = w.vertex_ao(); w.fpart[:] = 0; keep = w.empties; w.empties = [(n, p, r, 'body') for n, p, r, q in keep]; w.parts = {'body': w.parts['body']}
        raw = os.path.join(TMP, idn + '_w.glb'); w.export(raw, ao); s2 = pack(raw, os.path.join(OUT, idn + '_w.glb')); print(f'| Welt: {w.tris} Dreiecke {s2}', end=' ')
        Q.lod = 0
    print(f'({time.time() - t:.1f} s)', flush=True)


if __name__ == '__main__':
    a = sys.argv[1:]; ids = [x for x in a if not x.startswith('--')] or list(ALL)
    for i in ids: build(i, '--nobake' not in a, '--noworld' not in a)
