// Baut das Bild der Map aus der Stückliste (mapData.parts) und bewegt alles nach pose(t).
// Feste Teile liegen in Hallenfeldern gebündelt (Chunks), bewegte Teile in einem gemeinsamen BatchedMesh (Dyn).
import * as THREE from 'three';
import { loadSurfaces, createUber, createFloorMaterial, setZones, shared } from '../gfx/shade.js';
import { Shape, Chunks, M, mit } from './build/shape.js';
import { BUILD, buildHall, fullPallet, trayConv } from './build/parts.js';
import { paintAtlas } from './build/paint.js';
import { treeLights } from './build/tree.js';
import { STAGE } from './kit.js';

// Lichtstimmung der Bereiche
const ZONES = [
  { min: [-37.5, -1, -41], max: [5, 25, -21.4], col: [0.60, 0.68, 0.80], soft: 4 },          // Regalgassen: dunkler, kühl
  { min: [-14, -1, 24.6], max: [14, 15, 31.4], col: [0.66, 0.78, 0.84], soft: 2 },           // Tray-Lager
  { min: [-41.6, -1, 4.6], max: [-30.4, 3.9, 13.4], col: [0.52, 0.54, 0.58], soft: 1.2 },    // unter der Bühne
  { min: [12.6, -1, -7.4], max: [25.4, 3.8, 3.4], col: [0.60, 0.61, 0.64], soft: 1.6 },      // unter dem Leitstand
  { min: [12.2, 4.2, -7.8], max: [25.8, 7.4, 3.8], col: [0.60, 0.68, 0.82], soft: 0.4 },     // Leitstand
  { min: [-75, -1, -6], max: [-61, 3, 4], col: [0.78, 0.78, 0.82], soft: 1.5 }, { min: [61, -1, 13], max: [75, 3, 16], col: [0.78, 0.78, 0.82], soft: 1.5 },
  { min: [-60, -1, -14], max: [-43, 15, 40], col: [1.08, 1.01, 0.92], soft: 4 },             // Wareneingang: warm
  { min: [15, -1, 9], max: [39, 15, 40], col: [1.06, 1.01, 0.94], soft: 3 },                 // COM-Halle: warm, hell
];

export async function createMapVisual({ gfx, mapData, onProgress = () => {} }) {
  const { scene, renderer } = gfx, group = new THREE.Group(); scene.add(group);
  onProgress(0.05);
  const surf = await loadSurfaces(renderer); onProgress(0.3);
  const atlas = paintAtlas(surf.aniso), uber = createUber(surf, atlas.tex);
  setZones(ZONES); onProgress(0.4);

  // ---------------------------------------------------------------- feste Teile
  const chunks = new Chunks(), c = { chunks, atlas, mesh: [], decks: [], glass: [] };
  for (const p of mapData.parts) { const f = BUILD[p.t]; if (f) f(p, c); else console.warn('[map] kein Bild für Bauteil', p.t); }
  buildHall(c);
  // Hochbahn für Trays von der Bühne zu den COM-Maschinen (nur Optik)
  const high = [{ axis: 'x', at: 4.7, from: 11.4, to: 15.3, dir: 1 }, { axis: 'z', at: 15.7, from: 4.3, to: 33.2, dir: 1 }, { axis: 'x', at: 33.6, from: 15.3, to: 37.6, dir: 1 }].map((l) => ({ ...l, speed: 2.2, y1: 6.95, y0: 6.1, w: 0.8, high: true }));
  for (const l of high) { const L = l.to - l.from, m = (l.from + l.to) / 2; chunks.add('high' + L.toFixed(1), (s) => trayConv(s, L, l.w, l.speed, false), ...(l.axis === 'x' ? [m, l.y0, l.at] : [l.at, l.y0, m]), l.axis === 'x' ? 0 : 3); }
  for (const d of [-0.17, 0.17]) { const s = chunks.own(15.7, 7.8); s.box(15.15, 6.6, 8 + d - 0.02, 16.25, 7.75, 8 + d + 0.02, M.schwarz); for (const x of [15.1, 16.3]) s.box(x - 0.05, 6.55, 8 + d - 0.04, x + 0.05, 7.8, 8 + d + 0.04, M.gelb); for (const y of [6.55, 7.8]) s.box(15.05, y - 0.05, 8 + d - 0.04, 16.35, y + 0.05, 8 + d + 0.04, M.gelb); }
  const statics = chunks.build(group, uber); onProgress(0.7);

  // Boden mit weicher Verdunklung rund um alles, was darauf steht
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(120.6, 80.6).rotateX(-Math.PI / 2), createFloorMaterial(surf, floorShade(mapData), [-60, -40, 120, 80]));
  floor.receiveShadow = true; floor.matrixAutoUpdate = false; group.add(floor);

  // Durchsichtiges: Gitterrost, Zaungitter, Glas. Je ein Zeichenaufruf
  const flat = (quads, material, order) => {
    const pos = [], uv = [], idx = [], nor = []; for (const q of quads) { const b = pos.length / 3; for (const v of q.p) pos.push(...v); for (const v of q.u) uv.push(...v); for (let i = 0; i < 4; i++) nor.push(...q.n); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, material); m.renderOrder = order; m.matrixAutoUpdate = false; group.add(m); return m;
  };
  const up = (o) => (o.axis === 'x' ? { p: [[o.a, o.y0, o.at], [o.b, o.y0, o.at], [o.b, o.y1, o.at], [o.a, o.y1, o.at]], n: [0, 0, 1] } : { p: [[o.at, o.y0, o.b], [o.at, o.y0, o.a], [o.at, o.y1, o.a], [o.at, o.y1, o.b]], n: [1, 0, 0] });
  const wire = gridTexture(64, 0.07, '#14171a'), rust = gridTexture(64, 0.16, '#8d969b');
  flat(c.mesh.map((o) => ({ ...up(o), u: [[o.a, o.y0], [o.b, o.y0], [o.b, o.y1], [o.a, o.y1]].map(([a, b]) => [a / 0.1, b / 0.1]) })), new THREE.MeshStandardMaterial({ map: wire, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.2 }), 2);
  const grate = new THREE.MeshStandardMaterial({ map: rust, transparent: true, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.65 });
  grate.onBeforeCompile = (s) => { THREE.MeshStandardMaterial.prototype.onBeforeCompile.call(grate, s); s.fragmentShader = s.fragmentShader.replace('#include <alphamap_fragment>', '// flacher Blick: die Stege verdecken sich, der Rost wird dicht\n  diffuseColor.a = mix( 1.0, diffuseColor.a, smoothstep( 0.12, 0.75, abs( dot( normalize( vViewPosition ), normalize( vNormal ) ) ) ) );'); };
  const deck = flat(c.decks.map((d) => ({ p: [[d.x0, d.y, d.z1], [d.x1, d.y, d.z1], [d.x1, d.y, d.z0], [d.x0, d.y, d.z0]], n: [0, 1, 0], u: [[d.x0, d.z1], [d.x1, d.z1], [d.x1, d.z0], [d.x0, d.z0]].map(([a, b]) => [a / 0.066, b / 0.2]) })), grate, 1);
  deck.receiveShadow = true;
  flat(c.glass.map((g) => ({ ...up({ ...g, a: g.from, b: g.to }), u: [[0, 0], [1, 0], [1, 1], [0, 1]] })), new THREE.MeshStandardMaterial({ color: 0x9fc4d4, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, roughness: 0.04, metalness: 0.1, envMapIntensity: 1.6 }), 3);
  onProgress(0.85);

  // ---------------------------------------------------------------- bewegte Teile
  const dyn = new Dyn(), steps = [], O = { x: 0, y: 0, z: 0, hidden: false }, P = { x: 0, y: 0, z: 0, hidden: false };
  defineShapes(dyn, atlas);
  const mach = mapData.machines, mv = mapData.movers;
  for (const m of mv) {
    const key = m.kind === 'pallet' ? 'pal|' + m.load : m.kind === 'layer' ? 'layer' : m.kind === 'crane' ? 'crane' + m.aisle : m.kind; if (m.kind === 'pallet') dyn.shape(key, (s) => fullPallet(s, m.load, atlas, true));
    const it = dyn.add(key), r = m.r ? 1 : 0; steps.push((t) => { m.pose(t, O); dyn.set(it, O.x, O.y, O.z, r, !O.hidden); });
    if (m.load === 'baum') { const a = dyn.add('baumlicht0'), b = dyn.add('baumlicht1'); steps.push((t) => { const on = (t * 0.8) % 1 < 0.5; m.pose(t, O); dyn.set(a, O.x, O.y, O.z, 0, on); dyn.set(b, O.x, O.y, O.z, 0, !on); }); }   // Lichterkette blinkt im Wechsel
  }
  for (const k of mach.cranes) { // Teleskopgabel in drei Stufen und Warnleuchte
    const forks = [dyn.add('fork1'), dyn.add('fork2')], lamp = dyn.add('lamp');
    steps.push((t) => { mv[k.cart].pose(t, O); const f = k.fork(t); dyn.set(forks[0], O.x, O.y, O.z + f * 1.2, 0, true); dyn.set(forks[1], O.x, O.y, O.z + f * 2.4, 0, true); dyn.set(lamp, O.x + 1.97, 2.3, O.z, 0, (t * 1.6) % 1 < 0.5); });
  }
  // Trays auf allen Tray-Bahnen, Pfeile auf den Gurten zum Mitfahren
  const lanes = mapData.parts.filter((p) => p.t === 'conv' && p.kind === 'tray').concat(high);
  lanes.forEach((l, n) => trayLane(dyn, steps, l, 1.35 + (n % 3) * 0.12, n, false));
  for (const l of mapData.parts) if (l.t === 'conv' && l.kind === 'belt') arrowLane(dyn, steps, l, 3);
  // Schnelle Tray-RBG hinter dem Gitter: je Gasse zwei übereinander
  [[25.8, 0.1, 6.2, 1], [25.8, 6.9, 6.2, 2], [30.2, 0.1, 6.2, 3], [30.2, 6.9, 6.2, 4]].forEach(([z, y0, h, seed]) => {
    const mast = dyn.add('tmast'), cart = dyn.add('tcart'), rnd = (i) => { const v = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); }, D = 2.7;
    steps.push((t) => { const u = t / D + seed * 0.37, i = Math.floor(u), k = Math.min((u - i) / 0.72, 1), s = k * k * (3 - 2 * k), x = -12.6 + 25.2 * (rnd(i) + (rnd(i + 1) - rnd(i)) * s), y = y0 + 0.5 + (h - 1.3) * (rnd(i + 50) + (rnd(i + 51) - rnd(i + 50)) * s); dyn.set(mast, x, y0, z, 0, true); dyn.set(cart, x, y, z, 0, true); });
  });
  // Greifer der Depalletierer
  const ease = (a, b, x) => { x = Math.min(Math.max((x - a) / (b - a), 0), 1); return x * x * (3 - 2 * x); };
  for (const d of mach.depal) {
    const head = dyn.add('gripper'), beam = dyn.add(d.n === 3 ? 'gripbeamX' : 'gripbeamZ'), held = dyn.add('layer'), side = d.n === 3;
    const len = side ? 2.9 : 4.2;                       // Weg vom Stapel zur Tray-Bahn
    steps.push((t) => {
      const u = ((t - d.start) % d.period + d.period) % d.period, busy = u < d.take * d.layers, j = busy ? Math.floor(u / d.take) : 0, s = busy ? u - j * d.take : 5;
      const top = (q) => 0.6 + (d.layers - q) * d.layerH, next = j + 1 < d.layers ? top(j + 1) : 2.9;
      let y = 2.9, go = 0; if (busy) { y = top(j) + (2.9 - top(j)) * ease(0.5, 1.2, s) - (2.9 - 1.25) * ease(2.3, 2.8, s) + (2.9 - 1.25) * ease(3.0, 3.5, s) - (2.9 - next) * ease(4.3, 5, s); go = ease(1.1, 2.3, s) - ease(3.4, 4.4, s); }
      const x = d.x - (side ? go * len : 0), z = d.z - (side ? 0 : go * len);
      dyn.set(beam, side ? x : d.x, 5.62, side ? d.z : z, 0, true); dyn.set(head, x, y, z, 0, true); dyn.set(held, x, y - d.layerH, z, 0, busy && s < 2.85);
    });
  }
  // COM: der Stapel wächst Lage für Lage, Schieber fahren vor und zurück
  for (const m of mach.com) {
    const base = dyn.add('pal|leer'), lay = Array.from({ length: 6 }, () => dyn.add('layer')), arm = dyn.add('pusher');
    steps.push((t) => { const u = ((t - m.start) % m.period + m.period) % m.period, k = (u - 7) / (m.period - 9); dyn.set(base, m.x, 0.45, m.z, 0, u > 5); for (let i = 0; i < 6; i++) dyn.set(lay[i], m.x, 0.6 + i * 0.295, m.z, i % 2 ? 2 : 0, u > 5 && k > (i + 0.6) / 6); dyn.set(arm, m.x, 0.85 + Math.min(Math.max(k, 0), 1) * 1.6, m.z + 0.95 - 0.5 * Math.max(0, Math.sin(t * 2.6 + m.n)) * (k > 0 && k < 1 ? 1 : 0), 0, true); });
  }
  // Folienwickler: der Ring fährt auf und ab und dreht sich um die Palette
  const ring = dyn.add('wrapring'), com = mapData.parts.find((p) => p.t === 'wrapper');
  steps.push((t) => { let y = 2.95, a = 0; for (const m of mach.com) { const u = ((t - m.wrap[0]) % m.period + m.period) % m.period, d = m.wrap[1] - m.wrap[0]; if (u < d) { const k = u / d; y = 2.95 - 2.35 * Math.sin(Math.PI * Math.min(k * 1.06, 1)); a = k * 26; } } dyn.set(ring, com.x, y, com.z, -a, true, true); });
  const dynMesh = dyn.build(group, uber);
  onProgress(1);

  return {
    update(t) { shared.uTime.value = ((t % 32) + 32) % 32; for (const s of steps) s(t); },
    setQuality(q) { const sh = q !== 'niedrig'; for (const m of statics) { m.castShadow = sh; m.userData.simplify(q !== 'hoch'); } dynMesh.castShadow = sh; },   // volle Einzelheiten nur bei „hoch“
    dispose() { scene.remove(group); group.traverse((o) => { o.geometry?.dispose(); o.dispose?.(); }); uber.dispose(); atlas.tex.dispose(); surf.layC.dispose(); surf.layN.dispose(); surf.floor.dispose(); },
    group,
  };
}

function trayLane(dyn, steps, l, gap, seed, empty) {
  const n = Math.ceil((l.to - l.from) / gap), span = n * gap, y = l.y1, r = l.axis === 'x' ? 0 : 1, items = [];
  for (let i = 0; i < n; i++) items.push(dyn.add(empty ? 'tray0' : 'tray' + (1 + ((i * 7 + seed * 3) % 6))));
  steps.push((t) => { for (let i = 0; i < n; i++) { let q = (i * gap + l.speed * t) % span; if (l.dir < 0) q = span - q; const w = l.from + q; dyn.set(items[i], l.axis === 'x' ? w : l.at, y, l.axis === 'x' ? l.at : w, r, w > l.from + 0.3 && w < l.to - 0.3); } });
}

// Aufgedruckte Pfeile laufen mit dem Gurt mit und zeigen, wohin er fährt
function arrowLane(dyn, steps, l, gap) {
  const n = Math.floor((l.to - l.from) / gap), span = l.to - l.from, items = Array.from({ length: n }, () => dyn.add('gurtpfeil')), r = (l.axis === 'x' ? 0 : 3) + (l.dir > 0 ? 0 : 2);
  steps.push((t) => { for (let i = 0; i < n; i++) { let q = ((i * span) / n + l.speed * t) % span; if (l.dir < 0) q = span - q; const w = l.from + q; dyn.set(items[i], l.axis === 'x' ? w : l.at, l.y1, l.axis === 'x' ? l.at : w, r % 4, w > l.from + 0.7 && w < l.to - 0.7); } });
}

// Bewegliche Teile: ein BatchedMesh für alles
class Dyn {
  constructor() { this.geo = new Map(); this.items = []; this.m = new THREE.Matrix4(); }
  shape(key, fn) { if (!this.geo.has(key)) { const s = new Shape(); fn(s); this.geo.set(key, s.geometry()); } }
  add(key) { if (!this.geo.has(key)) throw new Error('Form fehlt: ' + key); this.items.push(key); return this.items.length - 1; }
  build(scene, material) {
    let v = 0, i = 0; const used = new Set(this.items); for (const k of used) { const g = this.geo.get(k); v += g.attributes.position.count; i += g.index.count; }
    const b = this.mesh = new THREE.BatchedMesh(this.items.length, v, i, material), ids = new Map(); for (const k of used) ids.set(k, b.addGeometry(this.geo.get(k)));
    for (const k of this.items) b.addInstance(ids.get(k));
    b.sortObjects = false; b.frustumCulled = false; b.castShadow = b.receiveShadow = true; scene.add(b); return b;
  }
  // r = Vierteldrehungen, bei free ein Winkel in Radiant
  set(id, x, y, z, r, visible, free) {
    const b = this.mesh; if (b.getVisibleAt(id) !== visible) b.setVisibleAt(id, visible); if (!visible) return;
    const e = this.m.elements, c = free ? Math.cos(r) : r === 0 ? 1 : r === 2 ? -1 : 0, s = free ? Math.sin(r) : r === 1 ? 1 : r === 3 ? -1 : 0;
    e[0] = c; e[2] = -s; e[8] = s; e[10] = c; e[12] = x; e[13] = y; e[14] = z; b.setMatrixAt(id, this.m);
  }
}

function defineShapes(d, atlas) {
  for (const g of [0, 1]) d.shape('baumlicht' + g, (s) => treeLights(s, g));
  d.shape('gurtpfeil', (s) => { const st = mit(M.plane, { c: '#e6ad00', q: undefined, s: 1 }), y = 0.009; for (const x of [-0.4, 0.2]) for (const q of [-1, 1]) { const p = [[x + 0.3, y, 0], [x + 0.12, y, 0], [x - 0.18, y, q * 0.42], [x, y, q * 0.42]]; s.quad(q > 0 ? [p[1], p[2], p[3], p[0]] : [p[0], p[3], p[2], p[1]], [[0, 0], [0.2, 0], [0.2, 0.5], [0, 0.5]], st); } });
  d.shape('pal|leer', (s) => fullPallet(s, 'leer', atlas, true));
  d.shape('layer', (s) => { for (const [x, k] of [[-0.39, 0], [0, 3], [0.39, 5]]) for (const z of [-0.19, 0.19]) { const r = atlas.rect('k' + ((k + (z > 0 ? 1 : 0)) % 6)); s.box(x - 0.19, 0, z - 0.185, x + 0.19, 0.325, z + 0.185, M.karton, 0, 'bns'); s.sign(r, x, 0.1625, z + 0.186, 0.38, 0.325, 0); s.sign(r, x, 0.1625, z - 0.186, 0.38, 0.325, 2); } });
  for (const a of [1, 2, 3]) d.shape('crane' + a, (s) => { // Fahrwerk, zwei Masten, Kopfträger, Schaltkasten
    s.box(-2.1, 0.12, -0.17, 2.1, 0.42, 0.17, M.gelb, 0.02); for (const x of [-1.75, 1.75]) { s.box(x - 0.34, 0.06, -0.38, x + 0.34, 0.4, 0.38, M.gelb, 0.03); s.cyl('z', x, 0.21, 0, 0.16, 0.8, M.stahl, 16, true); } s.box(-2.12, 0.14, -0.3, -2.02, 0.34, 0.3, M.warn); s.box(2.02, 0.14, -0.3, 2.12, 0.34, 0.3, M.warn);
    for (const x of [-1.55, 1.55]) { for (let y = 0.42; y < 22.5; y += 5.55) { s.box(x - 0.16, y, -0.19, x + 0.16, Math.min(22.6, y + 5.54), 0.19, M.hell, 0.012, 'tb'); s.box(x - 0.18, y - 0.04, -0.21, x + 0.18, y + 0.06, 0.21, M.mittel); } s.box(x - 0.02, 0.5, 0.19, x + 0.02, 22.4, 0.215, M.stahl); s.box(x - 0.02, 0.5, -0.215, x + 0.02, 22.4, -0.19, M.stahl); }
    for (const z of [-0.12, 0.12]) s.box(1.72, 2.3, z - 0.012, 1.745, 22.4, z + 0.012, M.zink); for (let y = 2.5; y < 22.3; y += 0.6) s.box(1.72, y, -0.12, 1.745, y + 0.025, 0.12, M.zink);
    s.box(-1.8, 22.6, -0.24, 1.8, 23, 0.24, M.gelb, 0.02); s.box(1.75, 0.42, -0.42, 2.2, 2.2, 0.42, M.grau, 0.015); s.sign(atlas.rect('schrank1'), 2.205, 1.3, 0, 0.8, 1.72, 1); for (const z of [-1, 1]) s.sign(atlas.rect('gefahr'), 1.97, 1.7, z * 0.425, 0.26, 0.26, z > 0 ? 0 : 2); s.box(-2.1, 0.42, -0.36, -1.75, 0.95, 0.36, M.blau, 0.03); s.cyl('z', -1.93, 1.08, 0, 0.13, 0.5, M.dunkel, 12, true);
    s.cyl('y', 1.97, 2.24, 0, 0.06, 0.09, M.schwarz, 10, true); for (const z of [-1, 1]) s.sign(atlas.rect('gasse' + a), 0, 0.275, z * 0.175, 0.72, 0.22, z > 0 ? 0 : 2);
  });
  d.shape('carriage', (s) => { s.box(-1.25, -0.1, -0.6, 1.25, -0.02, 0.6, M.gelb, 0.01); s.box(-1.2, -0.02, -0.55, -0.55, 0, 0.55, M.zink); s.box(0.55, -0.02, -0.55, 1.2, 0, 0.55, M.zink); for (const x of [-1.31, 1.31]) { for (const z of [-0.42, 0.42]) s.box(x - 0.05, -0.1, z - 0.05, x + 0.05, 1.5, z + 0.05, M.gelb, 0.008); for (const y of [0.6, 1.42]) s.box(x - 0.04, y, -0.42, x + 0.04, y + 0.08, 0.42, M.gelb); s.box(x - 0.012, 0, -0.38, x + 0.012, 0.6, 0.38, M.lamelle); } for (const x of [-0.27, 0.27]) s.box(x - 0.1, -0.03, -0.58, x + 0.1, 0.01, 0.58, M.dunkel); });
  d.shape('fork1', (s) => { for (const x of [-0.27, 0.27]) s.box(x - 0.08, 0.008, -0.58, x + 0.08, 0.034, 0.58, M.stahl, 0.004); });
  d.shape('fork2', (s) => { for (const x of [-0.27, 0.27]) s.box(x - 0.06, 0.034, -0.56, x + 0.06, 0.058, 0.56, M.alu, 0.004); });
  d.shape('lamp', (s) => s.cyl('y', 0, 0.06, 0, 0.055, 0.12, mit(M.licht, { c: '#ff9a1f', q: undefined, e: 0.9 }), 12, true));
  d.shape('transfer', (s) => { s.box(-0.75, -0.36, -0.85, 0.75, -0.16, 0.85, M.gelb, 0.02); for (const x of [-0.6, 0, 0.6]) { s.box(x - 0.045, -0.16, -0.62, x + 0.045, -0.012, 0.62, M.grau, 0.006); } for (const z of [-0.6, 0.6]) for (const x of [-0.55, 0.55]) s.cyl('x', x, -0.29, z, 0.11, 0.1, M.stahl, 12, true); s.box(-0.74, -0.16, 0.64, 0.74, 0.0, 0.84, M.grau, 0.01); s.box(-0.74, -0.16, -0.84, 0.74, 0.0, -0.64, M.grau, 0.01); for (const z of [-0.853, 0.853]) s.box(-0.74, -0.34, z - 0.004, 0.74, -0.2, z + 0.004, M.warn); for (const x of [-0.6, 0, 0.6]) s.quad([[x + 0.022, 0, 0.62], [x + 0.022, 0, -0.62], [x - 0.022, 0, -0.62], [x - 0.022, 0, 0.62]], [[0.25, 1.24], [0.25, 0], [0.75, 0], [0.75, 1.24]], M.kette); });
  d.shape('lift', (s) => { s.box(-0.94, -0.12, -0.94, 0.94, -0.004, 0.94, M.mittel, 0.01); s.box(-0.9, -0.004, -0.9, 0.9, 0, 0.9, M.zink); for (const [a, b, e, f] of [[-0.94, -0.94, 0.94, -0.84], [-0.94, 0.84, 0.94, 0.94]]) s.box(a, -0.003, b, e, 0.003, f, M.warn); for (const z of [-0.945, 0.945]) s.box(-0.9, -0.1, z - 0.004, 0.9, -0.02, z + 0.004, M.warn); });
  for (let i = 0; i < 7; i++) d.shape('tray' + i, (s) => { s.box(-0.3, 0, -0.22, 0.3, 0.03, 0.22, i ? M.plastikgrau : M.plastikblau); for (const z of [-0.215, 0.215]) s.box(-0.3, 0.03, z - 0.008, 0.3, 0.075, z + 0.008, i ? M.plastikgrau : M.plastikblau); for (const x of [-0.295, 0.295]) s.box(x - 0.008, 0.03, -0.22, x + 0.008, 0.075, 0.22, i ? M.plastikgrau : M.plastikblau); if (i) { const w = 0.15 + (i % 3) * 0.05, h = 0.14 + (i % 4) * 0.045, b = 0.17, r = atlas.rect('k' + (i - 1)); s.box(-w, 0.03, -b, w, 0.03 + h, b, M.karton, 0.004, 'bns'); s.sign(r, 0, 0.03 + h / 2, b, w * 2, h, 0); s.sign(r, 0, 0.03 + h / 2, -b, w * 2, h, 2); } });
  d.shape('tmast', (s) => { s.box(-0.5, 0, -0.14, 0.5, 0.2, 0.14, M.blau, 0.02); s.box(-0.07, 0.2, -0.09, 0.07, 6.2, 0.09, M.alu, 0.01); s.box(-0.2, 6.1, -0.1, 0.2, 6.28, 0.1, M.blau, 0.015); s.box(-0.46, 0.2, -0.12, -0.18, 0.8, 0.12, M.grau, 0.015); });
  d.shape('tcart', (s) => { s.box(0.07, -0.05, -0.3, 1.45, 0, 0.3, M.alu, 0.008); s.box(0.06, -0.12, -0.12, 0.2, 0.45, 0.12, M.orange, 0.01); for (const x of [0.45, 1.12]) { s.box(x - 0.3, 0, -0.22, x + 0.3, 0.07, 0.22, M.plastikgrau, 0.006); const r = atlas.rect(x < 1 ? 'k2' : 'k5'); s.box(x - 0.2, 0.07, -0.17, x + 0.2, 0.28, 0.17, M.karton, 0, 'bns'); s.sign(r, x, 0.175, 0.171, 0.4, 0.21, 0); s.sign(r, x, 0.175, -0.171, 0.4, 0.21, 2); } });
  d.shape('gripper', (s) => { s.box(-0.62, 0, -0.42, 0.62, 0.12, 0.42, M.grau, 0.015); for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) s.cyl('y', -0.48 + i * 0.24, -0.03, -0.27 + j * 0.27, 0.05, 0.07, M.gummi, 8); for (const x of [-0.63, 0.63]) s.box(x - 0.015, -0.24, -0.36, x + 0.015, 0.1, 0.36, M.gelb, 0.004); s.box(-0.2, 0.12, -0.2, 0.2, 0.4, 0.2, M.orange, 0.02); s.box(-0.08, 0.4, -0.08, 0.08, 4.9, 0.08, M.alu, 0.01); s.box(-0.14, 0.12, 0.2, 0.14, 0.3, 0.34, M.blau, 0.02); });
  d.shape('gripbeamZ', (s) => { s.box(-2.12, 0, -0.16, 2.12, 0.26, 0.16, M.orange, 0.02); s.box(-0.32, -0.3, -0.26, 0.32, 0.36, 0.26, M.grau, 0.02); s.cyl('z', -0.2, 0.44, 0.1, 0.09, 0.34, M.blau, 10, true); });
  d.shape('gripbeamX', (s) => { s.box(-0.16, 0, -1.42, 0.16, 0.26, 1.42, M.orange, 0.02); s.box(-0.26, -0.3, -0.32, 0.26, 0.36, 0.32, M.grau, 0.02); s.cyl('x', 0.1, 0.44, -0.2, 0.09, 0.34, M.blau, 10, true); });
  d.shape('pusher', (s) => { s.box(-0.7, 0, 0, 0.7, 0.34, 0.03, M.alu, 0.006); for (const x of [-0.45, 0.45]) s.box(x - 0.03, 0.14, 0.03, x + 0.03, 0.2, 0.95, M.stahl); });
  d.shape('wrapring', (s) => { const n = 24, R = 1.02; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; s.beam([Math.cos(a) * R, 0, Math.sin(a) * R], [Math.cos(b) * R, 0, Math.sin(b) * R], 0.07, 0.12, M.gelb); } s.cyl('y', R - 0.12, 0.02, 0, 0.09, 0.5, M.folie, 14, true); s.box(R - 0.26, -0.27, -0.09, R + 0.06, -0.23, 0.09, M.dunkel); s.box(R - 0.26, 0.27, -0.09, R + 0.06, 0.31, 0.09, M.dunkel); s.box(-R - 0.1, -0.12, -0.14, -R + 0.1, 0.12, 0.14, M.dunkel, 0.02); });
}

// Drahtgitter als kleine Kachel mit Durchsicht
function gridTexture(n, w, color) {
  const cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), q = Math.max(1, Math.round(n * w)); g.fillStyle = color; for (const k of [0, n / 2]) { g.fillRect(k, 0, q, n); g.fillRect(0, k, n, q); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

// Karte der Bodenverdunklung aus den Grundflächen der Kollisionsquader, weichgezeichnet
function floorShade(map) {
  const W = 1200, H = 800, near = new Float32Array(W * H), wide = new Float32Array(W * H);
  const fill = (a, x0, z0, x1, z1, v) => { const i0 = Math.max(0, Math.round((x0 + 60) * 10)), i1 = Math.min(W, Math.round((x1 + 60) * 10)), j0 = Math.max(0, Math.round((z0 + 40) * 10)), j1 = Math.min(H, Math.round((z1 + 40) * 10)); for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) a[j * W + i] = Math.max(a[j * W + i], v); };
  for (const c of map.colliders) { if (c.clip || c.tag === 'boden' || c.mat === 'mesh') continue; if (c.min[1] < 0.3) fill(near, c.min[0], c.min[2], c.max[0], c.max[2], 1); else if (c.min[1] < 5) fill(wide, c.min[0], c.min[2], c.max[0], c.max[2], c.mat === 'grating' ? 0.55 : 0.8); }
  const tmp = new Float32Array(W * H), blur = (a, r) => { for (let n = 0; n < 2; n++) { for (let j = 0; j < H; j++) { let s = 0; for (let i = -r; i <= r; i++) s += a[j * W + Math.min(Math.max(i, 0), W - 1)]; for (let i = 0; i < W; i++) { tmp[j * W + i] = s / (2 * r + 1); s += a[j * W + Math.min(i + r + 1, W - 1)] - a[j * W + Math.max(i - r, 0)]; } } for (let i = 0; i < W; i++) { let s = 0; for (let j = -r; j <= r; j++) s += tmp[Math.min(Math.max(j, 0), H - 1) * W + i]; for (let j = 0; j < H; j++) { a[j * W + i] = s / (2 * r + 1); s += tmp[Math.min(j + r + 1, H - 1) * W + i] - tmp[Math.max(j - r, 0) * W + i]; } } } };
  const far = near.slice(); blur(near, 2); blur(far, 9); blur(wide, 8);
  const px = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) { const v = (1 - 0.62 * near[i]) * (1 - 0.42 * far[i]) * (1 - 0.6 * wide[i]); px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = Math.round(255 * v); px[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(px, W, H); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
