// Weihnachtsbaum auf einer Europalette, er fährt im Palettenkreisel mit.
// Höhen zählen ab Unterkante der Palette. Unter dem Überstieg sind 2,1 m Platz, darum endet der Stern bei 2,05 m.
import { M, mit } from './shape.js';
import { rng } from '../../core/mathx.js';

const LOW = 0.42, HIGH = 1.8, WIDE = 0.57;                  // unterste und oberste Zweigspitzen, größter Halbmesser
const paint = (base, c, o = {}) => mit(base, { c, q: undefined, ...o });
const GREEN = ['#1c5a2c', '#256a35', '#16481f', '#2f7a3e'].map((c) => paint(M.gurt, c, { s: 5, r: 0.2 }));
const DARK = paint(M.gurt, '#0d2814', { s: 5, r: 0.2 });
const RED = paint(M.stahl, '#c3161c', { m: 0.55, r: -0.12 }), GOLD = paint(M.stahl, '#e2a21c', { m: 0.8, r: -0.1 }), SILVER = paint(M.stahl, '#dfe5ea', { m: 0.85, r: -0.12 });
const BULB = { an: paint(M.licht, '#ffd48a', { e: 0.9 }), aus: paint(M.plastikgrau, '#f1dfb4', { e: 0.12, r: -0.3 }) };

const share = (y) => (y - LOW) / (HIGH - LOW);
const radius = (y) => 0.05 + (WIDE - 0.05) * Math.pow(1 - Math.min(1, Math.max(0, share(y))), 0.92);
const norm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

// Ein Zweig: vier Dreiecke mit leichtem Grat, dasselbe noch einmal für die Unterseite
function frond(s, a, y0, r1, y1, w, st) {
  const c = Math.cos(a), q = Math.sin(a), at = (r, side, y) => [c * r - q * side, y, q * r + c * side];
  const mid = r1 * 0.52, ym = y0 + (y1 - y0) * 0.42;
  const pts = [at(0.02, 0, y0), at(mid, -w / 2, ym - 0.03), at(mid, w / 2, ym - 0.03), at(r1, 0, y1), at(mid, 0, ym + 0.012)];
  for (const up of [1, -1]) {
    const k = pts.map((p, i) => { const side = i === 1 ? -0.5 : i === 2 ? 0.5 : 0, n = norm(c * 0.55 - q * side, 0.8 * up, q * 0.55 + c * side); return s.vert(...p, ...n, p[0], p[2] + p[1], up > 0 ? st : DARK); });
    for (const [x, y, z] of [[0, 1, 4], [0, 4, 2], [1, 3, 4], [4, 3, 2]]) up > 0 ? s.i.push(k[x], k[z], k[y]) : s.i.push(k[x], k[y], k[z]);
  }
}
// Kegelstumpf ohne Deckel
function cone(s, y0, r0, y1, r1, st, seg = 10) {
  const slope = (r0 - r1) / (y1 - y0), k = [];
  for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), n = norm(c, slope, q); k.push([s.vert(c * r0, y0, q * r0, ...n, a, 0, st), s.vert(c * r1, y1, q * r1, ...n, a, y1 - y0, st)]); }
  for (let i = 0; i < seg; i++) s.i.push(k[i][0], k[i][1], k[i + 1][1], k[i][0], k[i + 1][1], k[i + 1][0]);
}
function ball(s, x, y, z, r, st, seg = 8, rings = 5) {
  const base = s.p.length / 3;
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) { const v = (j / rings) * Math.PI, u = (i / seg) * Math.PI * 2, n = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)]; s.vert(x + n[0] * r, y + n[1] * r, z + n[2] * r, ...n, u * r, v * r, st); }
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = base + j * (seg + 1) + i, b = a + seg + 1; if (j > 0) s.i.push(a, a + 1, b + 1); if (j < rings - 1) s.i.push(a, b + 1, b); }
}
// Fünfzackiger Stern mit Grat, Fläche quer zur Achse (0 = zeigt nach Süden, 1 = nach Osten)
function star(s, y, R, axis, st) {
  const at = (u, v, w) => (axis ? [w, y + v, -u] : [u, y + v, w]), p = Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? R * 0.42 : R; return [Math.cos(a) * r, Math.sin(a) * r]; });
  for (const d of [1, -1]) for (let i = 0; i < 10; i++) {
    const a = p[i], b = p[(i + 1) % 10], n0 = norm(a[0] + b[0], a[1] + b[1], 0), n = axis ? [d * 0.8, n0[1] * 0.6, -n0[0] * 0.6] : [n0[0] * 0.6, n0[1] * 0.6, d * 0.8];
    const k = [at(0, 0, d * R * 0.24), at(a[0], a[1], 0), at(b[0], b[1], 0)].map((v) => s.vert(...v, ...n, v[0], v[1], st));
    d > 0 ? s.i.push(k[0], k[1], k[2]) : s.i.push(k[0], k[2], k[1]);
  }
}
function present(s, x, z, w, h, d, paper, band) {
  const y = 0.15, e = 0.004, b = 0.017;
  s.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, paper, 0.004, 'b');
  s.box(x - b, y, z - d / 2 - e, x + b, y + h + e, z + d / 2 + e, band, 0, 'b'); s.box(x - w / 2 - e, y, z - b, x + w / 2 + e, y + h + e, z + b, band, 0, 'b');
  for (const q of [-1, 1]) s.beam([x, y + h + 0.004, z], [x + q * 0.055, y + h + 0.04, z + q * 0.03], 0.03, 0.012, band);
}
// Lämpchen auf einer Schraubenlinie um den Baum. group: 0 und 1 blinken abwechselnd, 2 leuchtet immer
function bulbs(fn) {
  const n = 54; for (let i = 0; i < n; i++) { const y = LOW + 0.03 + (HIGH - LOW - 0.1) * Math.pow(i / (n - 1), 0.86), a = i * 0.73 + 0.4, r = radius(y) * 0.97 + 0.012; fn(Math.cos(a) * r, y, Math.sin(a) * r, i % 3); }
}

export function treeShape(s) {
  const r = rng(2412);
  // Ständer, Stamm und ein dunkler Kern, damit man nicht hindurchsieht
  s.cyl('y', 0, 0.25, 0, 0.13, 0.2, RED, 14, true); s.cyl('y', 0, 0.345, 0, 0.137, 0.02, GOLD, 14, true); s.cyl('y', 0, 0.42, 0, 0.04, 0.3, M.holzalt, 8);
  cone(s, LOW + 0.05, WIDE * 0.6, HIGH + 0.05, 0.02, DARK);
  const L = 11, tips = [];
  for (let l = 0; l < L; l++) {
    const t = l / (L - 1), y = LOW + (HIGH - LOW) * Math.pow(t, 0.95), R = radius(y), n = Math.round(17 - 9 * t), up = 0.2 - 0.08 * t, w = ((Math.PI * R) / n) * 1.9 + 0.03;
    for (let i = 0; i < n; i++) {
      const a = ((i + (l % 2) * 0.5 + (r() - 0.5) * 0.5) / n) * Math.PI * 2, R1 = R * (0.9 + r() * 0.18), y1 = y + (r() - 0.5) * 0.05;
      frond(s, a, y + up, R1, y1, w * (0.85 + r() * 0.3), GREEN[Math.floor(r() * 4)]); tips.push([a, R1, y1, l]);
    }
  }
  frond(s, 0.4, HIGH + 0.08, 0.05, HIGH + 0.14, 0.04, GREEN[1]); frond(s, 3.6, HIGH + 0.08, 0.05, HIGH + 0.14, 0.04, GREEN[3]);
  // Kugeln hängen an jeder dritten bis vierten Zweigspitze
  tips.forEach(([a, R, y, l], i) => { if (l > 9 || (i * 5 + l) % 17 > 4) return; const k = 0.046 - l * 0.0018, st = [RED, GOLD, RED, SILVER][(i + l) % 4]; ball(s, Math.cos(a) * (R - 0.015), y - k * 0.9, Math.sin(a) * (R - 0.015), k, st); });
  // Goldene Girlande
  const G = 84; let p = null; for (let i = 0; i <= G; i++) { const q = i / G, a = -q * Math.PI * 2 * 5.5, y = LOW + 0.1 + (HIGH - LOW - 0.16) * Math.pow(q, 0.9), R = radius(y) * 0.92 + 0.012, c = [Math.cos(a) * R, y - 0.012 * Math.abs(Math.sin(i * 0.9)), Math.sin(a) * R]; if (p) s.beam(p, c, 0.017, 0.017, GOLD); p = c; }
  bulbs((x, y, z, g) => ball(s, x, y, z, 0.013, g === 2 ? BULB.an : BULB.aus, 5, 3));
  star(s, 1.935, 0.115, 0, paint(GOLD, '#ffc93c', { e: 0.22 })); star(s, 1.935, 0.115, 1, paint(GOLD, '#ffc93c', { e: 0.22 }));
  present(s, 0.43, 0.24, 0.26, 0.17, 0.2, paint(M.plane, '#1f5fa8', { s: 1 }), SILVER); present(s, -0.42, 0.21, 0.22, 0.24, 0.24, paint(M.plane, '#b3181d', { s: 1 }), GOLD);
  present(s, 0.44, -0.23, 0.2, 0.12, 0.26, paint(M.plane, '#e9e4d6', { s: 1 }), RED); present(s, -0.43, -0.24, 0.27, 0.15, 0.18, paint(M.plane, '#1d6b3a', { s: 1 }), GOLD);
}
// Leuchtende Lämpchen einer Blinkgruppe, liegen über den ausgeschalteten
export function treeLights(s, group) { bulbs((x, y, z, g) => { if (g === group) ball(s, x, y, z, 0.0165, BULB.an, 5, 3); }); }
