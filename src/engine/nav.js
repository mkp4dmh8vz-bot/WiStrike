// Wegnetz für Bots. Aus den Quadern der Map entsteht ein Raster (0,4 m) mit mehreren Ebenen übereinander.
//   buildNav(world)      rechnet das Netz aus (einige Sekunden, macht tools/engine/build-nav.mjs vorab)
//   navFromJSON(json)    lädt das fertige Netz
//   nav.path(von, nach)  Liste von Punkten { x, y, z, jump?, drop? } oder null
//     jump: diesen Punkt vom vorigen aus mit einem Sprung erreichen, drop: über die Kante hinunterlaufen
import { PLAYER } from '../core/const.js';
import { Near, SOLID, CONVEYOR } from './world.js';

const HW = PLAYER.halfWidth, TALL = PLAYER.height, STEP = PLAYER.stepHeight;
// Richtungen: 0 Ost, dann im Uhrzeigersinn (von oben gesehen) bis 7 Nordost
const DX = [1, 1, 0, -1, -1, -1, 0, 1], DZ = [0, 1, 1, 1, 0, -1, -1, -1];
// Kostenfaktor je Art der Zelle: frei, Förderer, Palettenbahn, Heber, tödlicher Fahrweg
const FACTOR = [1, 1.3, 2.5, 5, 14];
const JUMP = 1, DROP = 2;
// Schnelle Gurte (ab 3 m/s): mit der Fahrtrichtung geht es schneller, dagegen kaum voran.
// RIDE = Kostenfaktor nach Winkel zur Fahrtrichtung in 45-Grad-Schritten, RIDE_SIDE gilt am Rand und beim Abkürzen quer darüber
const RIDE_FROM = 3, RIDE = [0.75, 1, 1.5, 4, 4, 4, 1.5, 1], RIDE_SIDE = 2.2, EDGE = 8;
const rideDir = (v) => (!v || Math.hypot(v[0], v[2]) < RIDE_FROM ? -1 : Math.abs(v[0]) > Math.abs(v[2]) ? (v[0] > 0 ? 0 : 4) : v[2] > 0 ? 2 : 6);

// ---------------------------------------------------------------------- Netz bauen

export function buildNav(world, opts = {}) {
  const cell = opts.cell ?? 0.4, jumpUp = opts.jumpUp ?? 1.1, dropMax = opts.drop ?? 4.3;
  const g = world.grid, b = world.mapData.bounds;
  const low = (a, i) => (b ? Math.max(a, b.min[i]) : a), high = (a, i) => (b ? Math.min(a, b.max[i]) : a);
  const x0 = Math.floor(low(g.x, 0) / cell) * cell, z0 = Math.floor(low(g.z, 2) / cell) * cell;
  const nx = Math.ceil((high(g.hx, 0) - x0) / cell), nz = Math.ceil((high(g.hz, 2) - z0) / cell);
  const cx = (ix) => x0 + (ix + 0.5) * cell, cz = (iz) => z0 + (iz + 0.5) * cell;
  const L = new Near(256), M = new Near(256);
  const free = (x, y, z, h) => { world.gather(M, x - HW, y, z - HW, x + HW, y + h, z + HW, SOLID, false); return world.firstOverlap(M, x, y, z, HW, h) < 0; };

  // 1. Standhöhen je Rasterfeld
  const start = new Int32Array(nx * nz + 1), Y = [], K = [], C = [], R = [];   // R = Fahrtrichtung eines schnellen Gurts, EDGE = am Rand, -1 = kein Gurt
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const x = cx(ix), z = cz(iz), col = iz * nx + ix, first = Y.length;
    world.gather(L, x - HW, g.y - 1, z - HW, x + HW, g.hy + 1, z + HW, SOLID, false);
    const tops = [];
    for (let k = 0; k < L.n; k++) {
      const i = L.idx[k];
      if (world.shape[i] && world.cs[i] < 0.7) continue;                    // zu steil
      const j = i * 6, B = world.box;
      if (Math.min(B[j + 3] - B[j], B[j + 5] - B[j + 2]) < 0.24) continue;  // Geländer und Zäune sind kein Weg
      const y = world.topAt(i, x, z, HW);
      if (!tops.some((q) => Math.abs(q - y) < 0.01)) tops.push(y);
    }
    tops.sort((p, q) => p - q);
    for (const y of tops) {
      if (world.firstOverlap(L, x, y, z, HW, TALL) >= 0) continue;
      // Unter der Körpermitte (und 6 cm darum herum) muss auch etwas sein, sonst hängt die Figur nur an einer Kante
      let belt = -1, firm = true;
      for (let q = 0; q < 5 && firm; q++) {
        const px = x + (q === 1 ? 0.06 : q === 2 ? -0.06 : 0), pz = z + (q === 3 ? 0.06 : q === 4 ? -0.06 : 0);
        let base = -Infinity;
        for (let k = 0; k < L.n; k++) {
          const i = L.idx[k], j = i * 6, B = world.box;
          if (B[j] > px || B[j + 3] < px || B[j + 2] > pz || B[j + 5] < pz) continue;
          const h = world.topAt(i, px, pz, 0);
          if (h <= y + 0.01 && h > base) { base = h; if (q === 0) belt = world.trait[i] & CONVEYOR ? i : -1; }
        }
        firm = y - base <= STEP;
      }
      if (!firm) continue;
      if (Y.length > first && y - Y[Y.length - 1] < 0.3) { Y[Y.length - 1] = y; K[K.length - 1] = belt < 0 ? 0 : 1; R[R.length - 1] = lane(world, belt, x, z); continue; }
      Y.push(y); K.push(belt < 0 ? 0 : 1); C.push(col); R.push(lane(world, belt, x, z));
    }
    start[col + 1] = Y.length;
  }
  const N = Y.length;
  const at = (ix, iz, y, tol) => {                                          // Knoten im Feld, der y am nächsten liegt
    if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) return -1;
    const c = iz * nx + ix; let best = -1, d = tol + 1e-6;
    for (let n = start[c]; n < start[c + 1]; n++) { const q = Math.abs(Y[n] - y); if (q < d) { d = q; best = n; } }
    return best;
  };

  // 2. Laufverbindungen: gerade Richtungen prüfen, schräg nur, wenn beide Umwege frei sind
  const nb = new Int32Array(N * 8).fill(-1);
  for (let n = 0; n < N; n++) {
    const ix = C[n] % nx, iz = (C[n] / nx) | 0;
    for (const d of [0, 2]) {
      const m = at(ix + DX[d], iz + DZ[d], Y[n], STEP);
      if (m < 0) continue;
      const up = Math.max(Y[n], Y[m]), lowN = Y[n] < Y[m] ? n : m;
      if (up - Y[lowN] > 0.02 && !free(cx(C[lowN] % nx), up, cz((C[lowN] / nx) | 0), TALL)) continue;
      nb[n * 8 + d] = m;
      if (nb[m * 8 + d + 4] < 0) nb[m * 8 + d + 4] = n;
    }
  }
  for (let n = 0; n < N; n++) for (const d of [1, 3, 5, 7]) {
    const a = nb[n * 8 + d - 1], c = nb[n * 8 + ((d + 1) & 7)];
    if (a < 0 || c < 0) continue;
    const m = nb[a * 8 + ((d + 1) & 7)];
    if (m >= 0 && m === nb[c * 8 + d - 1]) nb[n * 8 + d] = m;
  }

  // 3. Sprünge hinauf und Kanten hinunter
  const links = [];
  for (let n = 0; n < N; n++) {
    const ix = C[n] % nx, iz = (C[n] / nx) | 0, x = cx(ix), z = cz(iz), y = Y[n];
    for (const d of [0, 2, 4, 6]) {
      if (nb[n * 8 + d] >= 0) continue;
      let up = false, down = false, clear = true;                           // clear: waagerechter Weg auf Höhe y ist frei
      for (let s = 1; s <= 3 && !(up && down); s++) {
        const jx = ix + DX[d] * s, jz = iz + DZ[d] * s;
        if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) break;
        const c = jz * nx + jx, px = cx(jx), pz = cz(jz);
        if (clear) clear = free(px, y + 0.01, pz, TALL);
        for (let m = start[c + 1] - 1; m >= start[c]; m--) {
          const h = Y[m] - y;
          if (!up && h > STEP && h <= jumpUp && free(x, y + 0.01, z, TALL + h + 0.1)) {
            let ok = true;
            for (let q = 1; q < s && ok; q++) ok = free(cx(ix + DX[d] * q), Y[m] + 0.02, cz(iz + DZ[d] * q), TALL);
            if (ok) { links.push(n, m, JUMP); up = true; }
          }
          if (!down && clear && h < -STEP && h >= -dropMax && free(px, Y[m] + 0.01, pz, TALL - h)) { links.push(n, m, DROP); down = true; }
        }
      }
    }
  }

  // 4. Fahrwege der Mover über den Fahrplan abtasten und verteuern
  sampleMovers(world, opts, (x, z, r0, r1, by0, by1, kind) => {
    const a0 = Math.max(0, Math.floor((x - r0 - HW - x0) / cell)), a1 = Math.min(nx - 1, Math.floor((x + r0 + HW - x0) / cell));
    const b0 = Math.max(0, Math.floor((z - r1 - HW - z0) / cell)), b1 = Math.min(nz - 1, Math.floor((z + r1 + HW - z0) / cell));
    for (let iz = b0; iz <= b1; iz++) for (let ix = a0; ix <= a1; ix++) {
      const c = iz * nx + ix;
      for (let n = start[c]; n < start[c + 1]; n++) if (K[n] < kind && Y[n] < by1 - 0.02 && Y[n] + TALL > by0) K[n] = kind;
    }
  });

  // 5. Nur behalten, was von einem Startpunkt aus erreichbar ist (keine Dächer und Hohlräume)
  const keep = new Uint8Array(N), stack = [];
  const linkOf = new Map();
  for (let i = 0; i < links.length; i += 3) { if (!linkOf.has(links[i])) linkOf.set(links[i], []); linkOf.get(links[i]).push(links[i + 1]); }
  const add = (n) => { if (n >= 0 && !keep[n]) { keep[n] = 1; stack.push(n); } };
  for (const list of Object.values(world.mapData.spawns || {})) for (const s of list) {
    const ix = Math.floor((s.x - x0) / cell), iz = Math.floor((s.z - z0) / cell);
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) add(at(ix + a, iz + c, s.y, 0.6));
  }
  if (!stack.length) keep.fill(1);
  while (stack.length) { const n = stack.pop(); for (let d = 0; d < 8; d++) add(nb[n * 8 + d]); for (const m of linkOf.get(n) || []) add(m); }

  // 6. Neu nummerieren
  const id = new Int32Array(N).fill(-1); let k = 0;
  for (let n = 0; n < N; n++) if (keep[n]) id[n] = k++;
  const counts = new Uint8Array(nx * nz), y = new Int16Array(k), kind = new Uint8Array(k), walk = new Uint8Array(k);
  for (let n = 0; n < N; n++) {
    if (!keep[n]) continue;
    counts[C[n]]++; y[id[n]] = Math.round(Y[n] * 100); kind[id[n]] = K[n];
    for (let d = 0; d < 8; d++) if (nb[n * 8 + d] >= 0 && keep[nb[n * 8 + d]]) walk[id[n]] |= 1 << d;
  }
  const lk = [], ride = [];
  for (let n = 0; n < N; n++) if (keep[n] && R[n] >= 0) ride.push(id[n], R[n]);
  for (let i = 0; i < links.length; i += 3) if (keep[links[i]] && keep[links[i + 1]]) lk.push(id[links[i]], id[links[i + 1]], links[i + 2]);
  return new Nav({ cell, x0, z0, nx, nz, counts, y, kind, walk, links: Int32Array.from(lk), rides: Int32Array.from(ride) });
}

// Fahrtrichtung des schnellen Gurts i an dieser Stelle. Nah am Rand (20 cm) zählt er nicht als Fahrspur.
function lane(world, i, x, z) {
  const d = i < 0 ? -1 : rideDir(world.cols[i].conveyor); if (d < 0) return -1;
  const j = i * 6, B = world.box, p = d % 4 ? x : z, lo = d % 4 ? B[j] : B[j + 2], hi = d % 4 ? B[j + 3] : B[j + 5];
  return p < lo + 0.2 || p > hi - 0.2 ? EDGE : d;
}

function sampleMovers(world, opts, mark) {
  const T = opts.sampleTime ?? 240, dt = 0.1, p = { x: 0, y: 0, z: 0, hidden: false };
  for (const mv of world.movers) {
    let lx = NaN, ly = 0, lz = 0, px = NaN, py = 0, pz = 0, fast = 0, vert = 0;
    const spots = [];
    for (let t = 0; t <= T; t += dt) {
      world.poseAt(mv, t, p);
      if (p.hidden) { px = NaN; continue; }
      if (px === px) { const v = Math.hypot(p.x - px, p.y - py, p.z - pz) / dt; if (v < 20) { fast = Math.max(fast, v); vert = Math.max(vert, Math.abs(p.y - py) / dt); } }
      px = p.x; py = p.y; pz = p.z;
      if (Math.abs(p.x - lx) + Math.abs(p.y - ly) + Math.abs(p.z - lz) < 0.15) continue;
      lx = p.x; ly = p.y; lz = p.z; spots.push(lx, ly, lz);
    }
    const kind = mv.deadly > 0 && fast > mv.deadly ? 4 : mv.kind === 'lift' || vert > 0.2 ? 3 : 2;
    for (let i = mv.first; i < mv.last; i++) {
      if (!(world.mask[i] & SOLID)) continue;
      const c = world.cols[i], mx = (c.min[0] + c.max[0]) / 2, mz = (c.min[2] + c.max[2]) / 2, rx = (c.max[0] - c.min[0]) / 2 + 0.2, rz = (c.max[2] - c.min[2]) / 2 + 0.2;
      for (let s = 0; s < spots.length; s += 3) mark(spots[s] + mx, spots[s + 2] + mz, rx, rz, spots[s + 1] + c.min[1], spots[s + 1] + c.max[1], kind);
    }
  }
}

// ---------------------------------------------------------------------- Netz benutzen

export class Nav {
  constructor(d) {
    Object.assign(this, d);
    const n = this.count = d.y.length, { nx, nz } = d;
    this.start = new Int32Array(nx * nz + 1);
    this.col = new Int32Array(n);
    for (let c = 0, k = 0; c < nx * nz; c++) { for (let q = d.counts[c]; q > 0; q--) this.col[k++] = c; this.start[c + 1] = k; }
    this.nb = new Int32Array(n * 8).fill(-1);
    this.factor = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const ix = this.col[i] % nx, iz = (this.col[i] / nx) | 0;
      for (let q = 0; q < 8; q++) if (d.walk[i] & (1 << q)) this.nb[i * 8 + q] = this._at(ix + DX[q], iz + DZ[q], d.y[i], STEP * 100 + 1);
    }
    // Etwas Abstand zu Wänden und Kanten halten: direkt daneben 90 % teurer, eine Zelle weiter 30 %
    for (let i = 0; i < n; i++) {
      let edge = d.walk[i] === 255 ? 0 : 0.9;
      if (!edge) for (let q = 0; q < 8; q++) if (d.walk[this.nb[i * 8 + q]] !== 255) { edge = 0.3; break; }
      this.factor[i] = FACTOR[d.kind[i]] + edge;
    }
    // Schnelle Gurte: Fahrtrichtung je Knoten
    this.rides = d.rides || new Int32Array(0); this.ride = new Int8Array(n).fill(-1);
    for (let i = 0; i < this.rides.length; i += 2) { const k = this.rides[i]; this.ride[k] = this.rides[i + 1]; this.factor[k] += (this.ride[k] === EDGE ? RIDE_SIDE + 0.8 : RIDE_SIDE) - FACTOR[d.kind[k]]; }
    // Sprungverbindungen je Startknoten hintereinander
    const m = d.links.length / 3;
    this.linkStart = new Int32Array(n + 1); this.linkTo = new Int32Array(m); this.linkType = new Uint8Array(m);
    for (let i = 0; i < m; i++) this.linkStart[d.links[i * 3] + 1]++;
    for (let i = 0; i < n; i++) this.linkStart[i + 1] += this.linkStart[i];
    const fill = this.linkStart.slice();
    for (let i = 0; i < m; i++) { const k = fill[d.links[i * 3]]++; this.linkTo[k] = d.links[i * 3 + 1]; this.linkType[k] = d.links[i * 3 + 2]; }
    // Arbeitsspeicher der Suche
    this._g = new Float64Array(n); this._from = new Int32Array(n); this._via = new Uint8Array(n); this._seen = new Int32Array(n); this._done = new Int32Array(n);
    this._extra = new Float32Array(n); this._run = 0; this._heap = new Int32Array(1024); this._key = new Float32Array(1024); this._size = 0;
    this._biggest();
  }

  toJSON() {
    const { cell, x0, z0, nx, nz } = this;
    return { v: 1, cell, x0, z0, nx, nz, counts: pack(this.counts), y: pack(this.y), kind: pack(this.kind), walk: pack(this.walk), links: pack(this.links), rides: pack(this.rides) };
  }

  _at(ix, iz, y, tol) {
    if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) return -1;
    const c = iz * this.nx + ix; let best = -1, d = tol;
    for (let n = this.start[c]; n < this.start[c + 1]; n++) { const q = Math.abs(this.y[n] - y); if (q <= d) { d = q; best = n; } }
    return best;
  }
  // Größtes zusammenhängendes Gebiet, für Zufallspunkte
  _biggest() {
    const n = this.count, nb = this.nb, label = new Int32Array(n), queue = new Int32Array(n);
    let best = 0, size = 0;
    for (let s = 0, id = 0; s < n; s++) {
      if (label[s]) continue;
      let head = 0, tail = 0;
      label[s] = ++id; queue[tail++] = s;
      while (head < tail) { const k = queue[head++] * 8; for (let d = 0; d < 8; d++) { const m = nb[k + d]; if (m >= 0 && !label[m]) { label[m] = id; queue[tail++] = m; } } }
      if (tail > size) { size = tail; best = id; }
    }
    const pick = (ok) => { let k = 0; for (let i = 0; i < n; i++) if (label[i] === best && ok(i)) queue[k++] = i; return queue.slice(0, k); };
    this.main = pick((i) => this.kind[i] < 2 && this.walk[i] === 255);
    if (!this.main.length) this.main = pick(() => true);
  }
  point(n) { const c = this.col[n]; return { x: this.x0 + (c % this.nx + 0.5) * this.cell, y: this.y[n] / 100, z: this.z0 + (((c / this.nx) | 0) + 0.5) * this.cell }; }

  // Knoten zum Punkt: möglichst nah, lieber etwas darunter als darüber
  nearestNode(p, radius = 3) {
    const fx = (p.x - this.x0) / this.cell - 0.5, fz = (p.z - this.z0) / this.cell - 0.5, ix = Math.round(fx), iz = Math.round(fz), R = Math.ceil(radius / this.cell);
    let best = -1, score = Infinity;
    for (let r = 0; r <= R && (r - 1) * this.cell < score; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b += Math.abs(a) === r ? 1 : 2 * r || 1) {
      const jx = ix + a, jz = iz + b;
      if (jx < 0 || jz < 0 || jx >= this.nx || jz >= this.nz) continue;
      const c = jz * this.nx + jx, h = Math.sqrt((jx - fx) * (jx - fx) + (jz - fz) * (jz - fz)) * this.cell;
      for (let n = this.start[c]; n < this.start[c + 1]; n++) {
        const dy = this.y[n] / 100 - p.y, s = h + (dy > 0.6 ? 3 + dy * 4 : dy > 0 ? dy : -dy * 0.8);
        if (s < score) { score = s; best = n; }
      }
    }
    return best;
  }
  nearest(p) { const n = this.nearestNode(p); return n < 0 ? null : this.point(n); }
  randomPoint(rand = Math.random) { return this.point(this.main[Math.min(this.main.length - 1, Math.floor(rand() * this.main.length))]); }

  // Weg suchen. avoid: [{ x, y, z, r, cost? }] macht Bereiche teurer (Vorgabe: 8 Meter Umweg je Meter)
  path(from, to, { avoid } = {}) {
    const s = this.nearestNode(from), e = this.nearestNode(to);
    if (s < 0 || e < 0) return null;
    const marked = this._mark(avoid);
    const nodes = this._search(s, e), way = nodes && this._smooth(nodes, to);
    for (const n of marked) this._extra[n] = 0;
    return way;
  }

  _mark(avoid) {
    const X = this._extra, { y, nx, cell } = this, marked = [];
    for (const a of avoid || []) {
      const r = Math.ceil(a.r / cell), ix = Math.round((a.x - this.x0) / cell - 0.5), iz = Math.round((a.z - this.z0) / cell - 0.5);
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dz * dz > r * r || ix + dx < 0 || iz + dz < 0 || ix + dx >= nx || iz + dz >= this.nz) continue;
        const c = (iz + dz) * nx + ix + dx;
        for (let n = this.start[c]; n < this.start[c + 1]; n++) if (a.y == null || Math.abs(y[n] / 100 - a.y) < 2.5) { X[n] += a.cost ?? 8; marked.push(n); }
      }
    }
    return marked;
  }

  _search(s, e) {
    const run = ++this._run, { nb, col, y, nx, cell, factor, ride, _extra: X, _g: G, _from: F, _via: V, _seen: S, _done: D } = this;
    const ex = col[e] % nx, ez = (col[e] / nx) | 0, ey = y[e];
    const guess = (n) => { const a = col[n] % nx - ex, b = ((col[n] / nx) | 0) - ez, h = (y[n] - ey) / 100; return Math.sqrt((a * a + b * b) * cell * cell + h * h); };
    this._size = 0; G[s] = 0; F[s] = -1; S[s] = run; this._push(s, guess(s));
    const relax = (n, m, cost, via) => {
      if (D[m] === run) return;                                               // schon fertig
      const g = G[n] + cost;
      if (S[m] === run && g >= G[m]) return;
      G[m] = g; F[m] = n; V[m] = via; S[m] = run;
      this._push(m, g + guess(m));
    };
    let found = false;
    while (this._size) {
      const n = this._pop();
      if (D[n] === run) continue;
      D[n] = run;
      if (n === e) { found = true; break; }
      for (let d = 0; d < 8; d++) {
        const m = nb[n * 8 + d]; if (m < 0) continue;
        const f = ride[n] >= 0 && ride[n] < EDGE && ride[n] === ride[m] ? RIDE[(d - ride[n]) & 7] : (factor[n] + factor[m]) * 0.5;
        relax(n, m, cell * (d & 1 ? 1.4142 : 1) * (f + X[m]), 0);
      }
      for (let k = this.linkStart[n]; k < this.linkStart[n + 1]; k++) {
        const m = this.linkTo[k], h = Math.abs(y[m] - y[n]) / 100;
        relax(n, m, (this.linkType[k] === JUMP ? 3.5 + h * 2 : 1.2 + h * 0.6) + factor[m] - 1 + X[m], this.linkType[k]);
      }
    }
    if (!found) return null;
    const out = []; for (let n = e; n >= 0; n = F[n]) out.push(n);
    return out.reverse();
  }

  _push(n, key) {
    if (this._size === this._heap.length) { const h = new Int32Array(this._size * 2), k = new Float32Array(this._size * 2); h.set(this._heap); k.set(this._key); this._heap = h; this._key = k; }
    const H = this._heap, K = this._key; let i = this._size++;
    while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= key) break; H[i] = H[p]; K[i] = K[p]; i = p; }
    H[i] = n; K[i] = key;
  }
  _pop() {
    const H = this._heap, K = this._key, top = H[0], n = H[--this._size], key = K[this._size], size = this._size; let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= size) break; if (c + 1 < size && K[c + 1] < K[c]) c++; if (K[c] >= key) break; H[i] = H[c]; K[i] = K[c]; i = c; }
    H[i] = n; K[i] = key;
    return top;
  }

  // Ist der gerade Weg zwischen zwei Knoten frei? Geprüft werden alle Felder, die der Körper unterwegs berührt.
  _line(a, b, worst) {
    const { nx, col, nb, factor, ride, _extra: X } = this;
    const ax = col[a] % nx, az = (col[a] / nx) | 0, bx = col[b] % nx, bz = (col[b] / nx) | 0;
    const flat = Math.abs(bx - ax) >= Math.abs(bz - az), len = flat ? Math.abs(bx - ax) : Math.abs(bz - az);
    if (!len) return false;
    const main = flat ? (bx > ax ? 0 : 4) : (bz > az ? 2 : 6), side = flat ? 2 : 0;       // Laufrichtung und Querrichtung
    const step = Math.sign(flat ? bx - ax : bz - az), slope = (flat ? bz - az : bx - ax) / len, u0 = flat ? ax : az, v0 = flat ? az : ax;
    let cur = a, curV = v0;
    for (let k = 0; k < len; k++) {
      const p = v0 + slope * k, q = v0 + slope * (k + 1), lo = Math.floor(Math.min(p, q) + 1e-6), hi = Math.ceil(Math.max(p, q) - 1e-6);
      // aktuellen Knoten in die unterste Reihe bringen, dann Reihe für Reihe prüfen
      let n = cur;
      for (let v = curV; v > lo; v--) { n = nb[n * 8 + side + 4]; if (n < 0) return false; }
      for (let v = curV; v < lo; v++) { n = nb[n * 8 + side]; if (n < 0) return false; }
      let prev = -1, next = -1; const goal = Math.round(q);
      for (let v = lo; v <= hi; v++) {
        const m = nb[n * 8 + main];
        if (ride[n] >= 0 && ride[n] < EDGE && ((main - ride[n]) & 7) === 4) return false;           // nie gegen einen schnellen Gurt abkürzen
        if (m < 0 || (k > 1 && k < len - 2 && (factor[n] + X[n] > worst || factor[m] + X[m] > worst)) || (prev >= 0 && nb[prev * 8 + side] !== m)) return false;
        if (v === goal) next = m;
        prev = m;
        if (v < hi) { n = nb[n * 8 + side]; if (n < 0) return false; }
      }
      if (next < 0) return false;
      cur = next; curV = goal;
    }
    return cur === b;
  }

  _smooth(nodes, to) {
    const out = [], V = this._via, price = (n) => this.factor[n] + this._extra[n];
    let i = 0;
    while (i < nodes.length - 1) {
      if (V[nodes[i + 1]]) {                                                  // Sprung oder Kante: Punkt davor und danach behalten
        const last = out[out.length - 1], a = this.point(nodes[i]), b = this.point(nodes[i + 1]);
        if (!last || last.x !== a.x || last.z !== a.z) out.push(a);
        if (V[nodes[i + 1]] === JUMP) b.jump = true; else b.drop = true;
        out.push(b); i++; continue;
      }
      // Abkürzen, solange die gerade Linie nicht näher an Wände oder Fahrwege führt als der gefundene Weg
      let j = i + 1, worst = 1;
      while (j + 1 < nodes.length && !V[nodes[j + 1]]) {
        const w = j - 1 > i + 1 ? Math.max(worst, price(nodes[j - 1])) : worst;
        if (!this._line(nodes[i], nodes[j + 1], w)) break;
        worst = w; j++;
      }
      out.push(this.point(nodes[j])); i = j;
    }
    const end = this.point(nodes[nodes.length - 1]);
    if (!out.length) out.push(end);
    const l = out[out.length - 1];
    if (!l.jump && !l.drop && Math.hypot(to.x - end.x, to.z - end.z) < this.cell * 0.75 && Math.abs(to.y - end.y) < 0.6) { l.x = to.x; l.z = to.z; }
    return out;
  }
}

// ---------------------------------------------------------------------- Speichern und Laden

function pack(a) {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
  return btoa(s);
}
function unpack(s, Type) {
  const t = atob(s), b = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i);
  return new Type(b.buffer);
}
export function navFromJSON(json) {
  const j = typeof json === 'string' ? JSON.parse(json) : json;
  return new Nav({ cell: j.cell, x0: j.x0, z0: j.z0, nx: j.nx, nz: j.nz, counts: unpack(j.counts, Uint8Array), y: unpack(j.y, Int16Array),
    kind: unpack(j.kind, Uint8Array), walk: unpack(j.walk, Uint8Array), links: unpack(j.links, Int32Array), rides: j.rides ? unpack(j.rides, Int32Array) : null });
}
