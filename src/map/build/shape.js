// Formenbauer: sammelt Quader, Zylinder, Balken und Schilder in einer Geometrie für das Sammelmaterial.
// Eine Oberfläche ist { l: Lage der Textur, c: Farbe, r: Rauheit (0 = wie Textur), m: Metall, e: Leuchten, s: Kacheln je Meter, v: Laufgeschwindigkeit }.
import * as THREE from 'three';

const col = new THREE.Color();
const S = (l, c, o = {}) => ({ l, c, r: 0, m: 0, e: 0, s: 1, v: 0, ...o });
export const M = {
  grau: S(0, '#c3c8ca'), hell: S(0, '#dfe2e3'), mittel: S(0, '#8b9399'), dunkel: S(0, '#3b4147'), schwarz: S(0, '#191b1e'),
  blau: S(0, '#1d5c9b'), gelb: S(0, '#f2b200'), orange: S(0, '#dc5a14'), rot: S(0, '#b1241b'), gruen: S(0, '#1f8a4c'), weiss: S(0, '#d9dddd'),
  zink: S(1, '#b7bdc1', { m: 0.7, s: 2 }), stahl: S(2, '#c0c4c7', { m: 0.9, s: 2 }), alu: S(2, '#d4d8db', { m: 0.85, r: 0.05, s: 1 }),
  holz: S(3, '#ffffff', { g: 1 }), holzalt: S(3, '#c9bfb2', { g: 1 }), karton: S(4, '#ffffff', { s: 2 }), gurt: S(5, '#3a3e42'), gurtgruen: S(5, '#3f8f63'),
  beton: S(6, '#a9aaa7', { s: 0.5 }), betondunkel: S(6, '#777b7d', { s: 0.5 }), trapez: S(7, '#dfe4e7'), paneel: S(8, '#ccd2d4', { s: 0.8333 }), paneelgrau: S(8, '#a3adb3', { s: 0.8333 }),
  folie: S(9, '#e8eef0', { r: -0.05 }), plastikblau: S(10, '#2a6db0', { s: 2 }), plastikgrau: S(10, '#7f878d', { s: 2 }), plastikdunkel: S(10, '#33383d', { s: 2 }), plastikrot: S(10, '#a92a22', { s: 2 }),
  warn: S(11, '#ffffff', { s: 2.5 }), rolle: S(12, '#aeb3b6', { m: 0.8 }), kette: S(13, '#c9ccce', { m: 0.5 }), lamelle: S(15, '#c9ced1', { s: 1 }), plane: S(14, '#dfe3e4', { s: 0.5 }),
  licht: S(14, '#ffffff', { e: 1 }), gummi: S(10, '#1b1c1e', { r: 0.2 }),
};
// Variante einer Oberfläche, z. B. mit(M.rolle, { v: 1.3 })
export const mit = (st, o) => ({ ...st, ...o });

export class Shape {
  constructor() { this.p = []; this.n = []; this.u = []; this.t = []; this.a = []; this.i = []; }
  get empty() { return this.i.length === 0; }
  // Eckpunkt mit allen Werten
  vert(x, y, z, nx, ny, nz, u, v, st) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz, 0); this.u.push(u, v);
    if (!st.q) { col.set(st.c); st.q = [Math.sqrt(col.r), Math.sqrt(col.g), Math.sqrt(col.b)]; }
    this.t.push(st.q[0], st.q[1], st.q[2], (128 + Math.round(st.v * 32)) / 255); this.a.push(st.l / 255, 0.5 + st.r, st.m, st.e);
    return this.p.length / 3 - 1;
  }
  // Quader. bevel = Fase in m. skip = Seiten weglassen, z. B. 'b' (unten), 't' oben, 'n' 's' 'w' 'e'
  box(x0, y0, z0, x1, y1, z1, st, bevel = 0, skip = '') {
    const s = st.s, b = Math.min(bevel, (x1 - x0) / 2.01, (y1 - y0) / 2.01, (z1 - z0) / 2.01), o = st.g ? (x0 * 3.17 + z0 * 1.71 + y0 * 5.3) % 1 : 0;
    const long = st.g && z1 - z0 > x1 - x0;                 // Maserung folgt der langen Seite
    const f = (id, nx, ny, nz, pts) => {
      if (skip.includes(id)) return null;
      return pts.map(([x, y, z]) => {
        let u = nx ? z : x, v = ny ? z : y; if (long && ny) [u, v] = [v, u];
        return this.vert(x, y, z, nx, ny, nz, u * s + o, (ny ? v : -v) * s + o, st);
      });
    };
    const e = f('e', 1, 0, 0, [[x1, y0 + b, z1 - b], [x1, y0 + b, z0 + b], [x1, y1 - b, z0 + b], [x1, y1 - b, z1 - b]]);
    const w = f('w', -1, 0, 0, [[x0, y0 + b, z0 + b], [x0, y0 + b, z1 - b], [x0, y1 - b, z1 - b], [x0, y1 - b, z0 + b]]);
    const t = f('t', 0, 1, 0, [[x0 + b, y1, z1 - b], [x1 - b, y1, z1 - b], [x1 - b, y1, z0 + b], [x0 + b, y1, z0 + b]]);
    const d = f('b', 0, -1, 0, [[x0 + b, y0, z0 + b], [x1 - b, y0, z0 + b], [x1 - b, y0, z1 - b], [x0 + b, y0, z1 - b]]);
    const so = f('s', 0, 0, 1, [[x0 + b, y0 + b, z1], [x1 - b, y0 + b, z1], [x1 - b, y1 - b, z1], [x0 + b, y1 - b, z1]]);
    const no = f('n', 0, 0, -1, [[x1 - b, y0 + b, z0], [x0 + b, y0 + b, z0], [x0 + b, y1 - b, z0], [x1 - b, y1 - b, z0]]);
    const q = (a, b2, c, d2) => { if ([a, b2, c, d2].every((k) => k !== undefined)) this.i.push(a, b2, c, a, c, d2); };
    for (const k of [e, w, t, d, so, no]) if (k) q(k[0], k[1], k[2], k[3]);
    if (b > 0) {                                            // Fasen: die Normalen laufen weich über die Kante
      const T = t ?? [], D = d ?? [], E = e ?? [], W = w ?? [], O = so ?? [], N = no ?? [];
      q(O[3], O[2], T[1], T[0]); q(N[3], N[2], T[3], T[2]); q(E[3], E[2], T[2], T[1]); q(W[3], W[2], T[0], T[3]);
      q(D[3], D[2], O[1], O[0]); q(D[1], D[0], N[1], N[0]); q(D[2], D[1], E[1], E[0]); q(D[0], D[3], W[1], W[0]);
      q(O[1], E[0], E[3], O[2]); q(E[1], N[0], N[3], E[2]); q(N[1], W[0], W[3], N[2]); q(W[1], O[0], O[3], W[2]);
      const tri = (a, b2, c) => { if ([a, b2, c].every((k) => k !== undefined)) this.i.push(a, b2, c); };
      tri(O[2], E[3], T[1]); tri(E[2], N[3], T[2]); tri(N[2], W[3], T[3]); tri(W[2], O[3], T[0]);
    }
    return this;
  }
  // Zylinder entlang einer Achse, Mitte bei (x,y,z). Umfang läuft in v, damit Rollen drehen können
  cyl(axis, x, y, z, r, len, st, seg = 10, caps = false) {
    const at = (a, c, s) => (axis === 'x' ? [a, c, s] : axis === 'y' ? [c, a, -s] : [-c, s, a]);
    const base = this.p.length / 3, s = st.s;
    for (let i = 0; i <= seg; i++) {
      const w = (i / seg) * Math.PI * 2, c = Math.cos(w), q = Math.sin(w), n = at(0, c, q);
      for (const h of [-len / 2, len / 2]) { const p = at(h, c * r, q * r); this.vert(x + p[0], y + p[1], z + p[2], n[0], n[1], n[2], (h + len / 2) * s, w * r * s, st); }
    }
    for (let i = 0; i < seg; i++) { const a = base + i * 2; this.i.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    if (caps) for (const h of [-1, 1]) {
      const n = at(h, 0, 0), k = this.p.length / 3, p0 = at((h * len) / 2, 0, 0);
      this.vert(x + p0[0], y + p0[1], z + p0[2], ...n, 0, 0, st);
      for (let i = 0; i <= seg; i++) { const w = (i / seg) * Math.PI * 2, p = at((h * len) / 2, Math.cos(w) * r, Math.sin(w) * r); this.vert(x + p[0], y + p[1], z + p[2], ...n, Math.cos(w) * r * s, Math.sin(w) * r * s, st); }
      for (let i = 0; i < seg; i++) h > 0 ? this.i.push(k, k + 1 + i, k + 2 + i) : this.i.push(k, k + 2 + i, k + 1 + i);
    }
    return this;
  }
  // Balken mit rechteckigem Querschnitt zwischen zwei Punkten, für schräge Teile
  beam(a, b, w, h, st) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); d.normalize();
    const u = Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const r = new THREE.Vector3().crossVectors(d, u).normalize(), t = new THREE.Vector3().crossVectors(r, d);
    for (const [n, k, wn, wk] of [[r, t, w, h], [t, r.clone().negate(), h, w], [r.clone().negate(), t.clone().negate(), w, h], [t.clone().negate(), r, h, w]]) {
      const v = [[0, -1], [L, -1], [L, 1], [0, 1]].map(([q, s]) => this.vert(a[0] + d.x * q + n.x * wn / 2 + k.x * s * wk / 2, a[1] + d.y * q + n.y * wn / 2 + k.y * s * wk / 2, a[2] + d.z * q + n.z * wn / 2 + k.z * s * wk / 2, n.x, n.y, n.z, q * st.s, s * wk / 2 * st.s, st));
      this.i.push(v[0], v[1], v[2], v[0], v[2], v[3]);
    }
    return this;
  }
  // Freies Viereck aus vier Punkten (gegen den Uhrzeigersinn) mit eigenen Texturkoordinaten
  quad(pts, uv, st) {
    const [a, b, c] = pts, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const k = pts.map((p, i) => this.vert(p[0], p[1], p[2], nx, ny, nz, uv[i][0], uv[i][1], st));
    this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]);
    return this;
  }
  // Schild aus dem Atlas. dir: 0 zeigt nach Süden, 1 Osten, 2 Norden, 3 Westen, 4 oben (Schrift lesbar von Süden), 5 unten
  sign(rect, x, y, z, w, h, dir, o = {}) {
    const [u0, v0, u1, v1] = rect, a = w / 2, b = h / 2, st = SIGN(o);
    const P = { 0: [[-a, -b, 0], [a, -b, 0], [a, b, 0], [-a, b, 0]], 1: [[0, -b, a], [0, -b, -a], [0, b, -a], [0, b, a]], 2: [[a, -b, 0], [-a, -b, 0], [-a, b, 0], [a, b, 0]],
      3: [[0, -b, -a], [0, -b, a], [0, b, a], [0, b, -a]], 4: [[-a, 0, b], [a, 0, b], [a, 0, -b], [-a, 0, -b]], 5: [[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b]] }[dir];
    let q = P; if (dir === 4 && o.turn) { const c = [1, 0, -1, 0][o.turn % 4], s = [0, 1, 0, -1][o.turn % 4]; q = P.map(([px, py, pz]) => [px * c + pz * s, py, -px * s + pz * c]); }
    return this.quad(q.map((p) => [p[0] + x, p[1] + y, p[2] + z]), [[u0, v1], [u1, v1], [u1, v0], [u0, v0]], st);
  }
  // Fertige Form an anderer Stelle anhängen. r = Vierteldrehungen
  put(other, x = 0, y = 0, z = 0, r = 0) {
    const c = [1, 0, -1, 0][((r % 4) + 4) % 4], s = [0, 1, 0, -1][((r % 4) + 4) % 4], base = this.p.length / 3;
    for (let i = 0; i < other.p.length; i += 3) { const a = other.p[i], b = other.p[i + 2]; this.p.push(a * c + b * s + x, other.p[i + 1] + y, -a * s + b * c + z); }
    for (let i = 0; i < other.n.length; i += 4) { const a = other.n[i], b = other.n[i + 2]; this.n.push(a * c + b * s, other.n[i + 1], -a * s + b * c, 0); }
    for (const v of other.u) this.u.push(v); for (const v of other.t) this.t.push(v); for (const v of other.a) this.a.push(v); for (const v of other.i) this.i.push(v + base);
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry(), u8 = (a) => Uint8Array.from(a, (v) => Math.min(255, Math.max(0, Math.round(v * 255))));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.n, (v) => Math.round(v * 127)), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2));
    g.setAttribute('tint', new THREE.BufferAttribute(u8(this.t), 4, true)); g.setAttribute('amat', new THREE.BufferAttribute(u8(this.a), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.i), 1));
    return g;
  }
}
const SIGNS = new Map();
function SIGN(o) { const k = `${o.e ?? 0}|${o.r ?? 0}|${o.m ?? 0}|${o.c ?? ''}`; if (!SIGNS.has(k)) SIGNS.set(k, S(200, o.c ?? '#ffffff', { e: o.e ?? 0, r: o.r ?? 0, m: o.m ?? 0 })); return SIGNS.get(k); }

// Statische Teile nach Hallenfeldern bündeln, damit unsichtbare Felder wegfallen
export class Chunks {
  constructor(cx = 24, cz = 20) { this.cx = cx; this.cz = cz; this.cells = new Map(); this.geo = new Map(); this.low = new Map(); }
  cell(x, z) { const k = `${Math.floor((x + 60) / this.cx)},${Math.floor((z + 40) / this.cz)}`; let c = this.cells.get(k); if (!c) this.cells.set(k, c = { own: new Shape(), list: [] }); return c; }
  // Wiederholteil: key benennt die Form, fn baut sie beim ersten Mal
  add(key, fn, x, y, z, r = 0) {
    if (!this.geo.has(key)) { const s = new Shape(); fn(s); this.geo.set(key, s.geometry()); }
    this.cell(x, z).list.push([key, x, y, z, r]);
  }
  // Einfachere Ersatzform für die Stufe „niedrig“
  simple(key, lowKey, fn) { if (this.low.has(key)) return; if (!this.geo.has(lowKey)) { const s = new Shape(); fn(s); this.geo.set(lowKey, s.geometry()); } this.low.set(key, lowKey); }
  // Einzelstück in Hallenkoordinaten
  own(x, z) { return this.cell(x, z).own; }
  // Häufige Teile werden instanziert (ein Zeichenaufruf je Form), seltene zu einem Stück verschmolzen.
  // Ein BatchedMesh wäre bequemer, zeichnet unter Windows aber jedes Teil einzeln, das bremst Laptops.
  build(scene, material) {
    const out = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
    const put = (o) => { o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; scene.add(o); return o; };
    for (const { own, list } of this.cells.values()) {
      const by = new Map(), rare = []; for (const l of list) { if (!by.has(l[0])) by.set(l[0], []); by.get(l[0]).push(l); }
      for (const [k, items] of by) {
        if (items.length < 5) { rare.push(...items); continue; }
        const make = (g) => { const im = new THREE.InstancedMesh(g, material, items.length); items.forEach(([, x, y, z, r], i) => im.setMatrixAt(i, m.compose(p.set(x, y, z), q.setFromAxisAngle(Y, (r * Math.PI) / 2), one))); im.computeBoundingSphere(); return put(im); };
        const fine = make(this.geo.get(k)), coarse = this.low.has(k) ? make(this.geo.get(this.low.get(k))) : null;
        if (coarse) coarse.visible = false;
        fine.userData.simplify = (low) => { if (coarse) { fine.visible = !low; coarse.visible = low; } }; out.push(fine);
        if (coarse) { coarse.userData.simplify = () => {}; out.push(coarse); }
      }
      const parts = rare.map(([k, x, y, z, r]) => [this.geo.get(k), x, y, z, r]); if (!own.empty) parts.push([own.geometry(), 0, 0, 0, 0]);
      if (!parts.length) continue;
      const g = merge(parts); g.computeBoundingSphere();
      const o = put(new THREE.Mesh(g, material)); o.userData.simplify = () => {}; out.push(o);
    }
    return out;
  }
}

// Mehrere Formen an ihren Plätzen zu einer Geometrie zusammenfassen. r = Vierteldrehungen um die Hochachse
function merge(parts) {
  let nv = 0, ni = 0; for (const [g] of parts) { nv += g.attributes.position.count; ni += g.index.count; }
  const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), U = new Float32Array(nv * 2), T = new Uint8Array(nv * 4), A = new Uint8Array(nv * 4), I = new Uint32Array(ni);
  let v = 0, i = 0;
  for (const [g, x, y, z, r] of parts) {
    const a = g.attributes, n = a.position.count, c = [1, 0, -1, 0][r & 3], s = [0, 1, 0, -1][r & 3], pp = a.position.array, nn = a.normal.array;
    for (let k = 0; k < n; k++) {
      const px = pp[k * 3], pz = pp[k * 3 + 2], w = v + k; P[w * 3] = x + px * c + pz * s; P[w * 3 + 1] = y + pp[k * 3 + 1]; P[w * 3 + 2] = z - px * s + pz * c;
      const nx = nn[k * 4], nz = nn[k * 4 + 2]; N[w * 4] = nx * c + nz * s; N[w * 4 + 1] = nn[k * 4 + 1]; N[w * 4 + 2] = -nx * s + nz * c; N[w * 4 + 3] = nn[k * 4 + 3];
    }
    U.set(a.uv.array, v * 2); T.set(a.tint.array, v * 4); A.set(a.amat.array, v * 4);
    const src = g.index.array; for (let k = 0; k < src.length; k++) I[i + k] = src[k] + v;
    v += n; i += src.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('tint', new THREE.BufferAttribute(T, 4, true)); g.setAttribute('amat', new THREE.BufferAttribute(A, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1));
  return g;
}
