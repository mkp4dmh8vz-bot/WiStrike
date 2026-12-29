# Zeichnet das Radarbild aus den Map-Daten: python3 tools/map/radar.py
import json, os, subprocess
from PIL import Image, ImageDraw, ImageFont
root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
js = "import('%s/src/map/data.js').then(m=>{const d=m.createMap();const p=d.parts.map(o=>o.t==='rack'?{...o,cells:undefined}:o);process.stdout.write(JSON.stringify({p,r:d.radar,c:d.colliders,s:d.sites}))})" % root
D = json.loads(subprocess.run(['node', '-e', js], capture_output=True, text=True, check=True).stdout)
N, S = 1024, 3                                   # Bildgröße, Kantenglättung durch Verkleinern
(x0, z0), (x1, z1) = D['r']['min'], D['r']['max']
k = N * S / (x1 - x0)
P = lambda x, z: ((x - x0) * k, (z - z0) * k)
img = Image.new('RGBA', (N * S, N * S), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
def rect(ax, az, bx, bz, fill=None, line=None, w=1.0):
    d.rectangle([*P(min(ax, bx), min(az, bz)), *P(max(ax, bx), max(az, bz))], fill=fill, outline=line, width=int(w * S))
def run(o, w): 
    return (o['from'], o['at'] - w / 2, o['to'], o['at'] + w / 2) if o['axis'] == 'x' else (o['at'] - w / 2, o['from'], o['at'] + w / 2, o['to'])
rect(-60, -40, 60, 40, fill=(38, 48, 57, 215))
for t in [o for o in D['p'] if o['t'] == 'trailer']: rect(t['x'], t['z'] - 1.3, t['x'] + t['side'] * 13.8, t['z'] + 1.3, fill=(38, 48, 57, 215))
for c in D['c']:                                 # gesperrte Räume ausstanzen
    if c.get('tag') == 'fill' and c['max'][1] > 5.5: d.rectangle([*P(c['min'][0], c['min'][2]), *P(c['max'][0], c['max'][2])], fill=(0, 0, 0, 0))
for s in D['s']:
    for b in s['boxes']: rect(b['min'][0], b['min'][2], b['max'][0], b['max'][2], fill=(226, 92, 62, 90), line=(240, 120, 80, 255), w=1.6)
for o in D['p']:
    t = o['t']
    if t == 'rack': rect(o['x0'], o['z0'], o['x1'], o['z1'], fill=(92, 112, 130, 255))
    if t == 'trayRack': rect(o['x0'], o['z'] - o['dir'] * 0.9, o['x1'], o['z'], fill=(92, 112, 130, 255))
    if t == 'deck': rect(o['x0'], o['z0'], o['x1'], o['z1'], fill=(70, 98, 120, 235))
    if t == 'controlFloor': rect(o['x0'], o['z0'], o['x1'], o['z1'], fill=(84, 116, 142, 235), line=(170, 205, 230, 255), w=1.4)
for o in D['p']:
    t = o['t']
    if t == 'conv': rect(*run(o, o['w']), fill=(196, 160, 58, 255) if o['kind'] in ('roller', 'chain') else (150, 128, 66, 255))
    if t in ('corner',): rect(o['x'] - o['wx'] / 2, o['z'] - o['wz'] / 2, o['x'] + o['wx'] / 2, o['z'] + o['wz'] / 2, fill=(226, 186, 70, 255))
    if t == 'gravity': rect(o['x0'], o['z'] - .55, o['x1'], o['z'] + .55, fill=(150, 128, 66, 255))
    if t in ('craneRail',): d.line([*P(o['x0'], o['z']), *P(o['x1'], o['z'])], fill=(226, 120, 60, 255), width=int(2 * S))
    if t == 'carRail': d.line([*P(o['x'], o['z0']), *P(o['x'], o['z1'])], fill=(226, 120, 60, 255), width=int(2 * S))
    if t == 'stairs':
        rect(*run({**o, 'at': o['c']}, o['w']), fill=(120, 150, 172, 255))
        n = int((o['to'] - o['from']) / 0.7)
        for i in range(1, n):
            q = o['from'] + (o['to'] - o['from']) * i / n; w = o['w'] / 2
            a, b = ((q, o['c'] - w), (q, o['c'] + w)) if o['axis'] == 'x' else ((o['c'] - w, q), (o['c'] + w, q))
            d.line([*P(*a), *P(*b)], fill=(50, 66, 80, 255), width=S)
for c in D['c']:                                 # Deckung
    h = c['max'][1]; w = max(c['max'][0] - c['min'][0], c['max'][2] - c['min'][2])
    if c['mat'] in ('cardboard', 'wood', 'plastic', 'sheet', 'metal') and c['min'][1] < 0.5 and h > 0.7 and w < 7.5 and c.get('tag') != 'stuetze': rect(c['min'][0], c['min'][2], c['max'][0], c['max'][2], fill=(128, 146, 160, 255))
for o in D['p']:
    if o['t'] == 'wall' and o.get('y0', 0) < 5:
        cuts = sorted({o['from'], o['to'], *[v for h in o['holes'] if h.get('y0', 0) < 1 or h.get('kind') == 'tuer' for v in (h['a'], h['b'])]})
        for a, b in zip(cuts, cuts[1:]):
            m = (a + b) / 2
            if any(h['a'] < m < h['b'] and (h.get('y0', 0) < 1 or h.get('kind') == 'tuer') and h.get('kind') != 'gate' for h in o['holes']): continue
            rect(*run({**o, 'from': a, 'to': b}, max(o['thick'], 0.4)), fill=(232, 240, 246, 255))
    if o['t'] == 'fence': rect(*run(o, 0.22), fill=(236, 200, 60, 255))
f = ImageFont.truetype('/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf', int(5.2 * k))
for s in D['s']: d.text(P(s['center'][0], s['center'][2]), s['id'], font=f, fill=(255, 236, 224, 235), anchor='mm')
img = img.resize((N, N), Image.LANCZOS); out = root + '/assets/radar.webp'; img.save(out, quality=88, method=6)
bg = Image.new('RGBA', img.size, (18, 22, 26, 255)); bg.alpha_composite(img); bg.convert('RGB').crop((0, 150, 1024, 874)).save('/tmp/claude-0/s/203821187260/scratchpad/map/radar.png')
print(out, os.path.getsize(out) // 1024, 'KB')
