// Kollisionswelt: feste Quader in einem Gitter, bewegte Teile (Mover) als reine Funktion der Zeit.
// Läuft ohne DOM und ohne three.js, also auch in Node.
//
// Aufbau: Alle Quader stehen in einer großen Tabelle, zuerst die festen, dahinter die der Mover.
// Quader Nummer i belegt box[6*i] bis box[6*i+5] = minX, minY, minZ, maxX, maxY, maxZ.
// Die Mover-Quader rückt setTime(t) an ihre Stelle.
//
// Wer trifft was?
//   'solid'  Spielerkollision: alles außer solid:false
//   'bullet' Kugeln: alles außer clip
//   'sight'  Sicht: alles außer clip und außer sight:false (Zaun, Gitterrost, Glas sind durchsichtig)
//   'throw'  Granaten und Fallengelassenes: wie 'solid', aber ohne clip
// Leitern sind ohne eigene Angabe durchsichtig und durchschießbar (sie bestehen fast nur aus Luft).
import { SURFACE, MOVE } from '../core/const.js';

export const SOLID = 1, BULLET = 2, SIGHT = 4, THROW = 8;
const MODE = { solid: SOLID, bullet: BULLET, sight: SIGHT, throw: THROW };
export const LADDER = 1, CONVEYOR = 2; // Merkmale in trait[]

export const EPS = 1e-4;     // Überlappung bis 0,1 mm zählt als Berührung, nicht als Zusammenstoß
export const SHALLOW = 0.12; // bis zu dieser Tiefe gilt „steckt drin“ noch als Berührung
const CELL = 2;              // Kantenlänge einer Gitterzelle in m
const SEE_THROUGH = { mesh: true, grating: true, glass: true };

// Formen: 0 = Quader, 1..4 = Keil. 1: steigt nach +X, 2: nach -X, 3: nach +Z, 4: nach -Z
function shapeOf(c) {
  if (!c.ramp) return 0;
  return (c.ramp.axis === 'x' ? 1 : 3) + (c.ramp.dir > 0 ? 0 : 1);
}
function maskOf(c) {
  const solid = c.solid !== false;
  const sight = c.sight ?? !(SEE_THROUGH[c.mat] || c.ladder);
  let b = solid ? SOLID : 0;
  if (!c.clip) b |= BULLET | (sight ? SIGHT : 0) | (solid ? THROW : 0);
  return b;
}
// Anteil des Schadens, der nach dem Durchschuss übrig bleibt
export function bulletFactor(c) {
  return c.bullet ?? (c.ladder ? 1 : SURFACE[c.mat]?.bullet ?? 0);
}

// Liste von Quadern in der Nähe. Wird wiederverwendet, damit kein Speicher anfällt.
export class Near {
  constructor(size = 256) {
    this.idx = new Int32Array(size); this.n = 0;
    this.x0 = 0; this.y0 = 0; this.z0 = 0; this.x1 = -1; this.y1 = -1; this.z1 = -1;
  }
  push(i) {
    if (this.n === this.idx.length) { const b = new Int32Array(this.n * 2); b.set(this.idx); this.idx = b; }
    this.idx[this.n++] = i;
  }
}

export class World {
  constructor(mapData) {
    this.mapData = mapData;
    const stat = mapData.colliders, mov = mapData.movers || [];
    let total = stat.length;
    for (const d of mov) total += d.boxes.length;
    this.nStatic = stat.length;
    this.count = total;
    this.box = new Float64Array(total * 6);
    this.shape = new Uint8Array(total);
    this.mask = new Uint8Array(total);
    this.trait = new Uint8Array(total);
    this.owner = new Int16Array(total).fill(-1);   // Mover-Id oder -1
    this.slope = new Float64Array(total);          // Keil: Höhe je Meter
    this.sn = new Float64Array(total);             // Keil: Normale der Schräge, waagerechter und
    this.cs = new Float64Array(total);             // senkrechter Anteil
    this.cols = new Array(total);                  // zugehöriger Collider aus den Map-Daten

    for (let i = 0; i < stat.length; i++) this._fill(i, stat[i]);
    let k = stat.length;
    this.movers = mov.map((d, id) => {
      const mv = {
        id, kind: d.kind, deadly: d.deadly ?? 0, pose: d.pose,
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, hidden: false,
        velTime: NaN, first: k, last: k + d.boxes.length, mask: 0,
        x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity, // Hülle, lokal
        def: d,
      };
      for (const c of d.boxes) {
        this._fill(k, c); this.owner[k] = id; mv.mask |= this.mask[k];
        mv.x0 = Math.min(mv.x0, c.min[0]); mv.y0 = Math.min(mv.y0, c.min[1]); mv.z0 = Math.min(mv.z0, c.min[2]);
        mv.x1 = Math.max(mv.x1, c.max[0]); mv.y1 = Math.max(mv.y1, c.max[1]); mv.z1 = Math.max(mv.z1, c.max[2]);
        k++;
      }
      return mv;
    });

    this._buildGrid();
    this._stampOf = new Int32Array(total); this._stamp = 0;
    this._pose = { x: 0, y: 0, z: 0, hidden: false };
    // Ergebnis der letzten Verschiebung (sweep)
    this.hit = { t: 1, nx: 0, ny: 0, nz: 0, i: -1, axis: -1, at: 0, inside: false };
    this._axis = -1; this._sign = 0; this._at = 0; this._inside = false;
    // Zwischenwerte der Strahlprüfung
    this._near = 0; this._far = 0; this._rayAxis = -1;
    this._tmp = new Near(64);
    this.time = NaN;
    this.setTime(0);
  }

  _fill(i, c) {
    const j = i * 6, B = this.box;
    for (let a = 0; a < 3; a++) { B[j + a] = Math.min(c.min[a], c.max[a]); B[j + 3 + a] = Math.max(c.min[a], c.max[a]); }
    const s = this.shape[i] = shapeOf(c);
    this.mask[i] = maskOf(c);
    this.trait[i] = (c.ladder ? LADDER : 0) | (c.conveyor ? CONVEYOR : 0);
    this.cols[i] = c;
    if (s) {
      const run = s < 3 ? B[j + 3] - B[j] : B[j + 5] - B[j + 2], rise = B[j + 4] - B[j + 1];
      const l = Math.sqrt(run * run + rise * rise) || 1;
      this.slope[i] = rise / (run || 1); this.sn[i] = rise / l; this.cs[i] = run / l;
    }
  }

  // Gitter: zu jeder Zelle die Liste der festen Quader, die hineinragen
  _buildGrid() {
    const B = this.box, n = this.nStatic;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], B[i * 6 + a]); hi[a] = Math.max(hi[a], B[i * 6 + 3 + a]);
    }
    if (!n) { lo.fill(0); hi.fill(1); }
    let size = CELL;
    const cells = () => hi.reduce((p, h, a) => p * Math.max(1, Math.ceil((h - lo[a]) / size + 1e-9)), 1);
    while (cells() > 400000) size *= 1.5;  // Notbremse bei riesigen Quadern
    const g = this.grid = {
      size, x: lo[0], y: lo[1], z: lo[2], hx: hi[0], hy: hi[1], hz: hi[2],
      nx: Math.max(1, Math.ceil((hi[0] - lo[0]) / size + 1e-9)),
      ny: Math.max(1, Math.ceil((hi[1] - lo[1]) / size + 1e-9)),
      nz: Math.max(1, Math.ceil((hi[2] - lo[2]) / size + 1e-9)),
      start: null, items: null,
    };
    const each = (i, fn) => {
      const j = i * 6;
      const cx0 = this._cell(B[j] - lo[0], g.nx), cx1 = this._cell(B[j + 3] - lo[0], g.nx);
      const cy0 = this._cell(B[j + 1] - lo[1], g.ny), cy1 = this._cell(B[j + 4] - lo[1], g.ny);
      const cz0 = this._cell(B[j + 2] - lo[2], g.nz), cz1 = this._cell(B[j + 5] - lo[2], g.nz);
      for (let y = cy0; y <= cy1; y++) for (let z = cz0; z <= cz1; z++) for (let x = cx0; x <= cx1; x++) fn((y * g.nz + z) * g.nx + x);
    };
    const num = g.nx * g.ny * g.nz;
    const start = g.start = new Int32Array(num + 1);
    for (let i = 0; i < n; i++) each(i, (c) => { start[c + 1]++; });
    for (let c = 0; c < num; c++) start[c + 1] += start[c];
    const items = g.items = new Int32Array(start[num]), fill = start.slice(0, num);
    for (let i = 0; i < n; i++) each(i, (c) => { items[fill[c]++] = i; });
  }
  _cell(v, n) { const c = Math.floor(v / (this.grid ? this.grid.size : CELL)); return c < 0 ? 0 : c >= n ? n - 1 : c; }

  // ------------------------------------------------------------------ bewegte Teile

  // Lage eines Movers zu einer beliebigen Zeit, ohne die Welt zu verändern
  poseAt(mv, t, out) {
    out.hidden = false;
    const p = mv.pose(t, out) || out;
    if (p !== out) { out.x = p.x; out.y = p.y; out.z = p.z; out.hidden = !!p.hidden; }
    if (!(Math.abs(out.x) < 1e6 && Math.abs(out.y) < 1e6 && Math.abs(out.z) < 1e6)) { out.x = 0; out.y = -1000; out.z = 0; out.hidden = true; }
    return out;
  }

  setTime(t) {
    if (t === this.time) return;
    this.time = t;
    const B = this.box, p = this._pose;
    for (let q = 0; q < this.movers.length; q++) {
      const mv = this.movers[q];
      this.poseAt(mv, t, p);
      mv.x = p.x; mv.y = p.y; mv.z = p.z; mv.hidden = !!p.hidden;
      for (let i = mv.first; i < mv.last; i++) {
        const c = this.cols[i], j = i * 6, a = c.min, b = c.max;
        B[j] = a[0] + p.x; B[j + 1] = a[1] + p.y; B[j + 2] = a[2] + p.z;
        B[j + 3] = b[0] + p.x; B[j + 4] = b[1] + p.y; B[j + 5] = b[2] + p.z;
      }
    }
  }

  // Lage und Geschwindigkeit eines Movers zur eingestellten Zeit. Das Objekt wird wiederverwendet.
  mover(id) {
    const mv = this.movers[id];
    if (!mv) return null;
    if (mv.velTime !== this.time) this._velocity(mv);
    return mv;
  }
  _velocity(mv) {
    const h = MOVE.tick, p = this.poseAt(mv, this.time - h, this._pose);
    const dx = mv.x - p.x, dy = mv.y - p.y, dz = mv.z - p.z;
    // Ein Sprung im Fahrplan (Teil taucht woanders wieder auf) ist keine Geschwindigkeit
    const jump = p.hidden || mv.hidden || dx * dx + dy * dy + dz * dz > 1;
    mv.vx = jump ? 0 : dx / h; mv.vy = jump ? 0 : dy / h; mv.vz = jump ? 0 : dz / h;
    mv.velTime = this.time;
  }

  // ------------------------------------------------------------------ Nachbarschaft

  // Sammelt alle Quader, die den Bereich berühren, in die Liste L
  gather(L, x0, y0, z0, x1, y1, z1, mask, withMovers = true) {
    L.n = 0; L.x0 = x0; L.y0 = y0; L.z0 = z0; L.x1 = x1; L.y1 = y1; L.z1 = z1;
    const B = this.box, M = this.mask, g = this.grid, S = this._stampOf, id = ++this._stamp;
    if (x1 >= g.x && x0 <= g.hx && y1 >= g.y && y0 <= g.hy && z1 >= g.z && z0 <= g.hz) {
      const cx0 = this._cell(x0 - g.x, g.nx), cx1 = this._cell(x1 - g.x, g.nx);
      const cy0 = this._cell(y0 - g.y, g.ny), cy1 = this._cell(y1 - g.y, g.ny);
      const cz0 = this._cell(z0 - g.z, g.nz), cz1 = this._cell(z1 - g.z, g.nz);
      for (let cy = cy0; cy <= cy1; cy++) for (let cz = cz0; cz <= cz1; cz++) {
        const row = (cy * g.nz + cz) * g.nx;
        for (let k = g.start[row + cx0], e = g.start[row + cx1 + 1]; k < e; k++) {
          const i = g.items[k];
          if (S[i] === id) continue;
          S[i] = id;
          const j = i * 6;
          if ((M[i] & mask) && B[j] <= x1 && B[j + 3] >= x0 && B[j + 1] <= y1 && B[j + 4] >= y0 && B[j + 2] <= z1 && B[j + 5] >= z0) L.push(i);
        }
      }
    }
    if (withMovers) for (let q = 0; q < this.movers.length; q++) {
      const mv = this.movers[q];
      if (mv.hidden || !(mv.mask & mask)) continue;
      if (mv.x + mv.x0 > x1 || mv.x + mv.x1 < x0 || mv.y + mv.y0 > y1 || mv.y + mv.y1 < y0 || mv.z + mv.z0 > z1 || mv.z + mv.z1 < z0) continue;
      for (let i = mv.first; i < mv.last; i++) {
        const j = i * 6;
        if ((M[i] & mask) && B[j] <= x1 && B[j + 3] >= x0 && B[j + 1] <= y1 && B[j + 4] >= y0 && B[j + 2] <= z1 && B[j + 5] >= z0) L.push(i);
      }
    }
    return L;
  }

  // Höhe der Auftrittsfläche von Quader i unter einem Grundriss mit halber Breite hw
  topAt(i, x, z, hw = 0) {
    const B = this.box, j = i * 6, s = this.shape[i];
    if (!s) return B[j + 4];
    const u = s === 1 ? x + hw - B[j] : s === 2 ? B[j + 3] - x + hw : s === 3 ? z + hw - B[j + 2] : B[j + 5] - z + hw;
    const y = B[j + 1] + this.slope[i] * (u < 0 ? 0 : u);
    return y > B[j + 4] ? B[j + 4] : y;
  }

  // Überlappt der Körper (Breite 2*hw, Höhe h, Fußpunkt x,y,z) den Quader i um mehr als die Toleranz?
  overlaps(i, x, y, z, hw, h) {
    const B = this.box, j = i * 6;
    return x + hw > B[j] + EPS && x - hw < B[j + 3] - EPS && y + h > B[j + 1] + EPS && y < B[j + 4] - EPS
      && z + hw > B[j + 2] + EPS && z - hw < B[j + 5] - EPS && (this.shape[i] === 0 || y < this.topAt(i, x, z, hw) - EPS);
  }
  // Erster Quader aus L, der den Körper überlappt, sonst -1. skip = Mover-Id, die nicht zählt
  firstOverlap(L, x, y, z, hw, h, skip = -2) {
    for (let k = 0; k < L.n; k++) {
      const i = L.idx[k];
      if (this.owner[i] !== skip && this.overlaps(i, x, y, z, hw, h)) return i;
    }
    return -1;
  }

  // ------------------------------------------------------------------ Verschieben mit Zusammenstoß

  // Verschiebt einen Körper um (dx,dy,dz) gegen den einen Quader i.
  // Rückgabe: Anteil 0..1 bis zur Berührung, oder 2 = kein Zusammenstoß.
  // _axis: 0 x, 1 y, 2 z, 3 Schräge. _at: genaue Lage des Fußpunkts auf dieser Achse.
  _sweepOne(i, x, y, z, dx, dy, dz, hw, h) {
    const B = this.box, j = i * 6;
    // Quader um die Körpermaße vergrößern, dann reicht es, einen Punkt zu verschieben
    const lx = B[j] - hw, hx = B[j + 3] + hw;
    if (dx > 0 ? (x + dx <= lx + EPS || x >= hx - EPS) : (x <= lx + EPS || x + dx >= hx - EPS)) return 2;
    const lz = B[j + 2] - hw, hz = B[j + 5] + hw;
    if (dz > 0 ? (z + dz <= lz + EPS || z >= hz - EPS) : (z <= lz + EPS || z + dz >= hz - EPS)) return 2;
    const ly = B[j + 1] - h, hy = B[j + 4];
    if (dy > 0 ? (y + dy <= ly + EPS || y >= hy - EPS) : (y <= ly + EPS || y + dy >= hy - EPS)) return 2;

    let tin = -1, tout = 2, axis = -1, sign = 0, at = 0, d = 1, q;
    if (dx > 0) {
      if (x <= lx + EPS) { tin = (lx + EPS - x) / dx; axis = 0; sign = -1; at = lx; d = dx; }
      q = (hx - EPS - x) / dx; if (q < tout) tout = q;
    } else if (dx < 0) {
      if (x >= hx - EPS) { tin = (hx - EPS - x) / dx; axis = 0; sign = 1; at = hx; d = -dx; }
      q = (lx + EPS - x) / dx; if (q < tout) tout = q;
    }
    if (dy > 0) {
      if (y <= ly + EPS) { q = (ly + EPS - y) / dy; if (q > tin) { tin = q; axis = 1; sign = -1; at = ly; d = dy; } }
      q = (hy - EPS - y) / dy; if (q < tout) tout = q;
    } else if (dy < 0) {
      if (y >= hy - EPS) { q = (hy - EPS - y) / dy; if (q > tin) { tin = q; axis = 1; sign = 1; at = hy; d = -dy; } }
      q = (ly + EPS - y) / dy; if (q < tout) tout = q;
    }
    if (dz > 0) {
      if (z <= lz + EPS) { q = (lz + EPS - z) / dz; if (q > tin) { tin = q; axis = 2; sign = -1; at = lz; d = dz; } }
      q = (hz - EPS - z) / dz; if (q < tout) tout = q;
    } else if (dz < 0) {
      if (z >= hz - EPS) { q = (hz - EPS - z) / dz; if (q > tin) { tin = q; axis = 2; sign = 1; at = hz; d = -dz; } }
      q = (lz + EPS - z) / dz; if (q < tout) tout = q;
    }

    const s = this.shape[i];
    let g0 = 0;
    if (s) {
      // Schräge: g < 0 heißt, die vordere untere Kante des Körpers liegt im Keil
      const sn = this.sn[i], cs = this.cs[i];
      const u = s === 1 ? x - lx : s === 2 ? hx - x : s === 3 ? z - lz : hz - z;
      const du = s === 1 ? dx : s === 2 ? -dx : s === 3 ? dz : -dz;
      g0 = cs * (y - B[j + 1]) - sn * u;
      const gd = cs * dy - sn * du;
      if (g0 >= -EPS) {
        if (gd >= 0) return 2;
        q = (-EPS - g0) / gd;
        if (q > 1) return 2;
        if (q > tin) { tin = q; axis = 3; sign = 1; at = 0; d = -gd; }
      } else if (gd > 0) { q = (-EPS - g0) / gd; if (q < tout) tout = q; }
    }

    if (axis >= 0) {
      if (tin >= tout) return 2;
      this._axis = axis; this._sign = sign; this._at = at; this._inside = false;
      const t = tin - EPS / d;
      return t > 0 ? t : 0;
    }
    // Der Körper steckt schon im Quader. Flach: nicht tiefer hineinlassen. Tief: ignorieren, damit er herauskommt.
    let depth = x - lx; axis = 0; sign = -1; at = lx;
    if (hx - x < depth) { depth = hx - x; sign = 1; at = hx; }
    if (z - lz < depth) { depth = z - lz; axis = 2; sign = -1; at = lz; }
    if (hz - z < depth) { depth = hz - z; axis = 2; sign = 1; at = hz; }
    if (y - ly < depth) { depth = y - ly; axis = 1; sign = -1; at = ly; }
    if (hy - y < depth) { depth = hy - y; axis = 1; sign = 1; at = hy; }
    if (s && -g0 < depth) { depth = -g0; axis = 3; sign = 1; at = 0; }
    if (depth > SHALLOW) return 2;
    if (axis === 3) {
      const du = s === 1 ? dx : s === 2 ? -dx : s === 3 ? dz : -dz;
      if (this.cs[i] * dy - this.sn[i] * du >= 0) return 2;
    } else if ((axis === 0 ? dx : axis === 1 ? dy : dz) * sign >= 0) return 2;
    this._axis = axis; this._sign = sign; this._at = at; this._inside = true;
    return 0;
  }

  // Verschiebt einen Körper gegen alle Quader der Liste. true = Zusammenstoß, Einzelheiten in this.hit.
  sweep(L, x, y, z, dx, dy, dz, hw, h, skip = -2) {
    const H = this.hit;
    H.t = 1; H.i = -1;
    let best = 1.5;
    for (let k = 0; k < L.n; k++) {
      const i = L.idx[k];
      if (this.owner[i] === skip) continue;
      const t = this._sweepOne(i, x, y, z, dx, dy, dz, hw, h);
      if (t < best) { best = t; H.i = i; H.axis = this._axis; H.nx = this._sign; H.at = this._at; H.inside = this._inside; }
    }
    if (H.i < 0) return false;
    H.t = best;
    this._normal(H);
    return true;
  }
  _normal(H) {
    const sign = H.nx, i = H.i;
    H.nx = H.ny = H.nz = 0;
    if (H.axis === 0) H.nx = sign;
    else if (H.axis === 1) H.ny = sign;
    else if (H.axis === 2) H.nz = sign;
    else {
      const s = this.shape[i];
      H.ny = this.cs[i];
      if (s === 1) H.nx = -this.sn[i]; else if (s === 2) H.nx = this.sn[i];
      else if (s === 3) H.nz = -this.sn[i]; else H.nz = this.sn[i];
    }
  }

  // ------------------------------------------------------------------ Strahlen

  // Strahl gegen Quader i. true = Treffer, Eintritt in _near (negativ: Start liegt innen), Austritt in _far
  _rayBox(i, ox, oy, oz, dx, dy, dz) {
    const B = this.box, j = i * 6;
    let n = -Infinity, f = Infinity, ax = -1, a, b;
    if (dx !== 0) {
      if (dx > 0) { a = (B[j] - ox) / dx; b = (B[j + 3] - ox) / dx; } else { a = (B[j + 3] - ox) / dx; b = (B[j] - ox) / dx; }
      if (a > n) { n = a; ax = 0; } if (b < f) f = b;
    } else if (ox <= B[j] || ox >= B[j + 3]) return false;
    if (dy !== 0) {
      if (dy > 0) { a = (B[j + 1] - oy) / dy; b = (B[j + 4] - oy) / dy; } else { a = (B[j + 4] - oy) / dy; b = (B[j + 1] - oy) / dy; }
      if (a > n) { n = a; ax = 1; } if (b < f) f = b;
    } else if (oy <= B[j + 1] || oy >= B[j + 4]) return false;
    if (dz !== 0) {
      if (dz > 0) { a = (B[j + 2] - oz) / dz; b = (B[j + 5] - oz) / dz; } else { a = (B[j + 5] - oz) / dz; b = (B[j + 2] - oz) / dz; }
      if (a > n) { n = a; ax = 2; } if (b < f) f = b;
    } else if (oz <= B[j + 2] || oz >= B[j + 5]) return false;
    if (n >= f || f <= 0) return false;
    const s = this.shape[i];
    if (s) {
      const u = s === 1 ? ox - B[j] : s === 2 ? B[j + 3] - ox : s === 3 ? oz - B[j + 2] : B[j + 5] - oz;
      const du = s === 1 ? dx : s === 2 ? -dx : s === 3 ? dz : -dz;
      const g0 = this.cs[i] * (oy - B[j + 1]) - this.sn[i] * u, gd = this.cs[i] * dy - this.sn[i] * du;
      if (gd < 0) { a = -g0 / gd; if (a > n) { n = a; ax = 3; } } else if (gd > 0) { b = -g0 / gd; if (b < f) f = b; } else if (g0 >= 0) return false;
      if (n >= f || f <= 0) return false;
    }
    this._near = n; this._far = f; this._rayAxis = ax;
    return true;
  }

  // Läuft den Strahl durch das Gitter. Ohne Liste: nächster Treffer (Index, Werte in _bn/_bf/_ba). Mit Liste: alle.
  _trace(ox, oy, oz, dx, dy, dz, max, mask, all) {
    if (!(dx * dx + dy * dy + dz * dz > 0)) return -1; // ungültige Richtung (auch NaN) trifft nichts
    const M = this.mask, S = this._stampOf, g = this.grid, id = ++this._stamp;
    let best = max, bi = -1;
    this._bn = 0; this._bf = 0; this._ba = -1;
    // Eintritt in den Bereich des Gitters
    let t0 = 0, t1 = max, a, b;
    if (dx !== 0) { a = (g.x - ox) / dx; b = (g.hx - ox) / dx; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; } else if (ox < g.x || ox > g.hx) t1 = -1;
    if (dy !== 0) { a = (g.y - oy) / dy; b = (g.hy - oy) / dy; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; } else if (oy < g.y || oy > g.hy) t1 = -1;
    if (dz !== 0) { a = (g.z - oz) / dz; b = (g.hz - oz) / dz; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; } else if (oz < g.z || oz > g.hz) t1 = -1;
    if (t0 <= t1) {
      const sz = g.size;
      let cx = this._cell(ox + dx * t0 - g.x, g.nx), cy = this._cell(oy + dy * t0 - g.y, g.ny), cz = this._cell(oz + dz * t0 - g.z, g.nz);
      const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz1 = dz > 0 ? 1 : -1;
      let tx = dx !== 0 ? (g.x + (cx + (dx > 0 ? 1 : 0)) * sz - ox) / dx : Infinity;
      let ty = dy !== 0 ? (g.y + (cy + (dy > 0 ? 1 : 0)) * sz - oy) / dy : Infinity;
      let tz = dz !== 0 ? (g.z + (cz + (dz > 0 ? 1 : 0)) * sz - oz) / dz : Infinity;
      const ax = dx !== 0 ? sz / Math.abs(dx) : Infinity, ay = dy !== 0 ? sz / Math.abs(dy) : Infinity, az = dz !== 0 ? sz / Math.abs(dz) : Infinity;
      for (;;) {
        const c = (cy * g.nz + cz) * g.nx + cx;
        for (let k = g.start[c], e = g.start[c + 1]; k < e; k++) {
          const i = g.items[k];
          if (S[i] === id) continue;
          S[i] = id;
          if (!(M[i] & mask) || !this._rayBox(i, ox, oy, oz, dx, dy, dz)) continue;
          if (all) { if (this._near <= max) all.push(this._makeHit(i, this._near, this._far, this._rayAxis, ox, oy, oz, dx, dy, dz, {})); }
          else if (this._near < best || (bi < 0 && this._near <= best)) { best = this._near; bi = i; this._bn = this._near; this._bf = this._far; this._ba = this._rayAxis; }
        }
        const te = tx < ty ? (tx < tz ? tx : tz) : (ty < tz ? ty : tz);
        if ((!all && bi >= 0 && best <= te) || te > t1) break;
        if (te === tx) { cx += sx; tx += ax; if (cx < 0 || cx >= g.nx) break; }
        else if (te === ty) { cy += sy; ty += ay; if (cy < 0 || cy >= g.ny) break; }
        else { cz += sz1; tz += az; if (cz < 0 || cz >= g.nz) break; }
      }
    }
    // Bewegte Teile
    for (let q = 0; q < this.movers.length; q++) {
      const mv = this.movers[q];
      if (mv.hidden || !(mv.mask & mask)) continue;
      // Grobprüfung gegen die Hülle des Movers
      let n = 0, f = best;
      a = mv.x + mv.x0; b = mv.x + mv.x1;
      if (dx !== 0) { const p = (a - ox) / dx, r = (b - ox) / dx; if (p < r) { if (p > n) n = p; if (r < f) f = r; } else { if (r > n) n = r; if (p < f) f = p; } } else if (ox < a || ox > b) continue;
      a = mv.y + mv.y0; b = mv.y + mv.y1;
      if (dy !== 0) { const p = (a - oy) / dy, r = (b - oy) / dy; if (p < r) { if (p > n) n = p; if (r < f) f = r; } else { if (r > n) n = r; if (p < f) f = p; } } else if (oy < a || oy > b) continue;
      a = mv.z + mv.z0; b = mv.z + mv.z1;
      if (dz !== 0) { const p = (a - oz) / dz, r = (b - oz) / dz; if (p < r) { if (p > n) n = p; if (r < f) f = r; } else { if (r > n) n = r; if (p < f) f = p; } } else if (oz < a || oz > b) continue;
      if (n > f) continue;
      for (let i = mv.first; i < mv.last; i++) {
        if (!(M[i] & mask) || !this._rayBox(i, ox, oy, oz, dx, dy, dz)) continue;
        if (all) { if (this._near <= max) all.push(this._makeHit(i, this._near, this._far, this._rayAxis, ox, oy, oz, dx, dy, dz, {})); }
        else if (this._near < best || (bi < 0 && this._near <= best)) { best = this._near; bi = i; this._bn = this._near; this._bf = this._far; this._ba = this._rayAxis; }
      }
    }
    return bi;
  }

  _makeHit(i, n, f, ax, ox, oy, oz, dx, dy, dz, h) {
    const c = this.cols[i], inside = n < 0, t = inside ? 0 : n;
    h.dist = t; h.exitDist = f;
    h.x = ox + dx * t; h.y = oy + dy * t; h.z = oz + dz * t;
    h.nx = 0; h.ny = 0; h.nz = 0;
    if (inside) { h.nx = -dx; h.ny = -dy; h.nz = -dz; }       // Start liegt schon im Quader
    else if (ax === 0) h.nx = dx > 0 ? -1 : 1;
    else if (ax === 1) h.ny = dy > 0 ? -1 : 1;
    else if (ax === 2) h.nz = dz > 0 ? -1 : 1;
    else {
      const s = this.shape[i];
      h.ny = this.cs[i];
      if (s === 1) h.nx = -this.sn[i]; else if (s === 2) h.nx = this.sn[i]; else if (s === 3) h.nz = -this.sn[i]; else h.nz = this.sn[i];
    }
    h.mat = c.mat; h.bullet = bulletFactor(c); h.moverId = this.owner[i]; h.collider = c; h.inside = inside;
    return h;
  }

  // Nächster Treffer oder null. o = Startpunkt, d = Richtung (Länge 1), max = Reichweite.
  // out (freiwillig): vorhandenes Objekt wiederverwenden, spart Speicher in Schleifen.
  raycast(o, d, max = 500, mode = 'bullet', out) {
    const i = this._trace(o.x, o.y, o.z, d.x, d.y, d.z, max, MODE[mode] || BULLET, null);
    return i < 0 ? null : this._makeHit(i, this._bn, this._bf, this._ba, o.x, o.y, o.z, d.x, d.y, d.z, out || {});
  }

  // Alle Treffer entlang des Strahls, nach Entfernung sortiert
  raycastAll(o, d, max = 500, mode = 'bullet') {
    const list = [];
    this._trace(o.x, o.y, o.z, d.x, d.y, d.z, max, MODE[mode] || BULLET, list);
    return list.length > 1 ? list.sort((a, b) => a.dist - b.dist || a.exitDist - b.exitDist) : list;
  }

  // Freie Sicht zwischen zwei Punkten? Schneller Weg für Bots, ohne Speicherbedarf.
  sees(a, b, mode = 'sight') {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l < 1e-6) return true;
    return this._trace(a.x, a.y, a.z, dx / l, dy / l, dz / l, l - 1e-3, MODE[mode] || SIGHT, null) < 0;
  }

  // ------------------------------------------------------------------ Abfragen

  // Ragt etwas Festes in den Quader? min und max als {x,y,z} oder [x,y,z]
  overlapBox(min, max, mode = 'solid') {
    const ax = min.x ?? min[0], ay = min.y ?? min[1], az = min.z ?? min[2];
    const bx = max.x ?? max[0], by = max.y ?? max[1], bz = max.z ?? max[2];
    const L = this.gather(this._tmp, ax, ay, az, bx, by, bz, MODE[mode] || SOLID);
    const hx = (bx - ax) / 2, hz = (bz - az) / 2, cx = (ax + bx) / 2, cz = (az + bz) / 2, B = this.box;
    for (let k = 0; k < L.n; k++) {
      const i = L.idx[k], j = i * 6, s = this.shape[i];
      if (bx <= B[j] + EPS || ax >= B[j + 3] - EPS || by <= B[j + 1] + EPS || ay >= B[j + 4] - EPS || bz <= B[j + 2] + EPS || az >= B[j + 5] - EPS) continue;
      if (s && ay >= this.topAt(i, cx, cz, s < 3 ? hx : hz) - EPS) continue;
      return this.cols[i];
    }
    return null;
  }

  // Boden unter dem Punkt: höchste Fläche zwischen y (plus 2 cm) und y - maxDown.
  // conveyor = Schubgeschwindigkeit [vx,0,vz] oder null. Die Fahrt eines Movers kommt extra: world.mover(moverId).
  ground(x, y, z, maxDown = 100, mode = 'throw', out) {
    const up = 0.02;
    const i = this._trace(x, y + up, z, 0, -1, 0, maxDown + up, MODE[mode] || THROW, null);
    if (i < 0) return null;
    let gy = y + up - this._bn;
    if (this._bn < 0) { gy = this.topAt(i, x, z); if (gy - y > 0.5) return null; } // Punkt steckt in etwas Hohem
    const o = out || {};
    o.y = gy; o.mat = this.cols[i].mat; o.moverId = this.owner[i]; o.conveyor = this.cols[i].conveyor || null; o.collider = this.cols[i];
    return o;
  }
}
