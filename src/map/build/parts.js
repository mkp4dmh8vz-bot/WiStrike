// Aussehen der Bauteile. Jede Funktion bekommt einen Eintrag der Stückliste (p) und das Baufeld (c).
// Formen werden aus Quadern, Zylindern und Balken gebaut und über Chunks gebündelt.
import { Shape, M, mit } from './shape.js';
import { treeShape } from './tree.js';
import { LOADS } from '../loads.js';
import { RH, STAGE, H, HR } from '../kit.js';
import { rng } from '../../core/mathx.js';

const rot = (axis) => (axis === 'x' ? 0 : 3);           // lokales +x zeigt nach Osten oder Süden
const lineC = '#e9b200';
const LINE = { l: 14, c: lineC, r: 0, m: 0, e: 0, s: 1, v: 0 }, LINEW = { ...LINE, c: '#e4e6e6' }, LINER = { ...LINE, c: '#b8301f' };

// ---------------------------------------------------------------------------------------- Paletten und Ladung
export function euroPallet(s, fine = true) {
  if (!fine) { s.box(-0.6, 0.1, -0.4, 0.6, 0.144, 0.4, M.holz); for (const z of [-0.35, 0, 0.35]) s.box(-0.6, 0, z - 0.05, 0.6, 0.1, z + 0.05, M.holzalt, 0, 'tb'); return; }
  for (const [z, w] of [[-0.3275, 0.145], [-0.165, 0.1], [0, 0.145], [0.165, 0.1], [0.3275, 0.145]]) s.box(-0.6, 0.122, z - w / 2, 0.6, 0.144, z + w / 2, M.holz);
  for (const x of [-0.5275, 0, 0.5275]) { s.box(x - 0.0725, 0.1, -0.4, x + 0.0725, 0.122, 0.4, M.holzalt); for (const [z, w] of [[-0.35, 0.1], [0, 0.145], [0.35, 0.1]]) s.box(x - 0.0725, 0.022, z - w / 2, x + 0.0725, 0.1, z + w / 2, M.holz, 0, 'tb'); }
  for (const [z, w] of [[-0.35, 0.1], [0, 0.145], [0.35, 0.1]]) s.box(-0.6, 0, z - w / 2, 0.6, 0.022, z + w / 2, M.holzalt);
}
// Ladung: lagenweise Quader mit kleinem Versatz, Bilder aus dem Atlas. Fern reicht ein Quader
export function loadShape(s, id, atlas, fine = true, y0 = 0.15) {
  const L = LOADS[id]; if (L.kind === 'leer') return;
  if (L.kind === 'baum') { treeShape(s); return; }
  if (L.kind === 'stapel') { for (let i = 0; i < L.n; i++) { const q = new Shape(); euroPallet(q, fine && i > L.n - 4); s.put(q, (Math.sin(i * 7.3) * 0.012), i * 0.147, Math.cos(i * 5.1) * 0.01, i % 2 ? 2 : 0); } return; }
  const rand = rng(id.length * 91 + id.charCodeAt(id.length - 1) * 17), n = fine ? L.layers : 1, h = (L.h - 0.15) / n;
  const l = atlas.rect(id + '.l'), k = atlas.rect(id + '.s'), t = atlas.rect(id + '.t'), st = { l: 200, c: '#ffffff', r: L.kind === 'misch' ? -0.2 : 0, m: 0, e: 0, s: 1, v: 0 };
  for (let i = 0; i < n; i++) {
    const dx = fine ? (rand() - 0.5) * 0.016 : 0, dz = fine ? (rand() - 0.5) * 0.016 : 0, a = 0.585, b = 0.385, x0 = dx - a, x1 = dx + a, z0 = dz - b, z1 = dz + b, y = y0 + i * h, Y = y + h - (fine ? 0.004 : 0);
    const v = (r, q) => r[3] - (r[3] - r[1]) * q, va = (i * h) / (n * h), vb = ((i + 1) * h) / (n * h);
    s.quad([[x0, y, z1], [x1, y, z1], [x1, Y, z1], [x0, Y, z1]], [[l[0], v(l, va)], [l[2], v(l, va)], [l[2], v(l, vb)], [l[0], v(l, vb)]], st);
    s.quad([[x1, y, z0], [x0, y, z0], [x0, Y, z0], [x1, Y, z0]], [[l[0], v(l, va)], [l[2], v(l, va)], [l[2], v(l, vb)], [l[0], v(l, vb)]], st);
    s.quad([[x1, y, z1], [x1, y, z0], [x1, Y, z0], [x1, Y, z1]], [[k[0], v(k, va)], [k[2], v(k, va)], [k[2], v(k, vb)], [k[0], v(k, vb)]], st);
    s.quad([[x0, y, z0], [x0, y, z1], [x0, Y, z1], [x0, Y, z0]], [[k[0], v(k, va)], [k[2], v(k, va)], [k[2], v(k, vb)], [k[0], v(k, vb)]], st);
    s.quad([[x0, Y, z1], [x1, Y, z1], [x1, Y, z0], [x0, Y, z0]], [[t[0], t[3]], [t[2], t[3]], [t[2], t[1]], [t[0], t[1]]], st);
  }
}
export function fullPallet(s, load, atlas, fine) { if (LOADS[load].kind !== 'stapel') euroPallet(s, fine); loadShape(s, load, atlas, fine); }

// ---------------------------------------------------------------------------------------- Förderer (lokal entlang x, Länge L)
function drive(s, x, z, side) { // Getriebemotor am Rahmen
  s.box(x - 0.13, 0.16, z - 0.1, x + 0.13, 0.36, z + 0.1, M.blau, 0.015); s.cyl('x', x + 0.27, 0.27, z, 0.075, 0.28, M.blau, 10, true); s.cyl('x', x + 0.43, 0.27, z, 0.06, 0.05, M.dunkel, 10, true);
  s.box(x - 0.24, 0.14, z - side * 0.16 - 0.03, x + 0.1, 0.46, z - side * 0.16 + 0.03, M.gelb, 0.01);
}
function eye(s, x, w, top, side = 1) { // Lichtschranke mit Reflektor
  const z = side * (w / 2 + 0.03); s.box(x - 0.02, top - 0.12, z - 0.015, x + 0.02, top + 0.16, z + 0.015, M.zink); s.box(x - 0.025, top + 0.08, z - side * 0.03 - 0.02, x + 0.025, top + 0.14, z - side * 0.03 + 0.02, M.schwarz); s.box(x - 0.02, top - 0.12, -z - 0.015, x + 0.02, top + 0.15, -z + 0.015, M.zink); s.box(x - 0.028, top + 0.07, -z + side * 0.01 - 0.01, x + 0.028, top + 0.14, -z + side * 0.01 + 0.01, M.rot);
}
export function rollerConv(s, L, w, v, o = {}) {
  const top = o.top ?? RH, a = -L / 2, b = L / 2, R = 0.03, side = w / 2;
  for (const q of [-1, 1]) { s.box(a, top - 0.17, q * side - 0.03, b, top + 0.025, q * side + 0.03, M.grau, 0.006); s.box(a, top - 0.13, q * (side + 0.035) - 0.008, b, top - 0.07, q * (side + 0.035) + 0.008, M.zink); }
  const n = Math.max(1, Math.round(L / 0.111)); for (let i = 0; i < n; i++) s.cyl('z', a + ((i + 0.5) * L) / n, top - R, 0, R, w - 0.07, mit(M.rolle, { v: -v }), 8);
  const f = Math.max(2, Math.round(L / 1.7) + 1);
  for (let i = 0; i < f; i++) { const x = a + 0.12 + ((L - 0.24) * i) / (f - 1); for (const q of [-1, 1]) { s.box(x - 0.03, 0.01, q * side - 0.025, x + 0.03, top - 0.17, q * side + 0.025, M.grau, 0, 'tb'); s.box(x - 0.07, 0, q * side - 0.05, x + 0.07, 0.012, q * side + 0.05, M.zink); } s.box(x - 0.02, 0.1, -side, x + 0.02, 0.14, side, M.grau); }
  for (let x = a + 1.4; x < b - 0.8; x += 4.8) drive(s, x, side + 0.2 - 0.32, 1);
  for (let x = a + 0.6; x < b; x += 3.6) eye(s, x, w, top);
}
export function chainConv(s, L, w, v, o = {}) {
  const top = o.top ?? RH, a = -L / 2, b = L / 2, side = w / 2;
  for (const z of [-side + 0.11, 0, side - 0.11]) { s.box(a, top - 0.15, z - 0.05, b, top - 0.012, z + 0.05, M.grau, 0.006); s.quad([[a, top, z + 0.022], [b, top, z + 0.022], [b, top, z - 0.022], [a, top, z - 0.022]], [[0.25, a], [0.25, b], [0.75, b], [0.75, a]], mit(M.kette, { v: -v })); s.box(a, top - 0.012, z - 0.03, b, top - 0.004, z + 0.03, M.schwarz, 0, 'b'); }
  for (const q of [-1, 1]) { s.box(a, top - 0.2, q * side - 0.02, b, top + 0.02, q * side + 0.02, M.grau, 0.005); }
  const f = Math.max(2, Math.round(L / 1.5) + 1);
  for (let i = 0; i < f; i++) { const x = a + 0.1 + ((L - 0.2) * i) / (f - 1); s.box(x - 0.03, top - 0.23, -side, x + 0.03, top - 0.15, side, M.dunkel); for (const q of [-1, 1]) { s.box(x - 0.03, 0.01, q * (side - 0.05) - 0.03, x + 0.03, top - 0.2, q * (side - 0.05) + 0.03, M.grau, 0, 'tb'); s.box(x - 0.07, 0, q * (side - 0.05) - 0.06, x + 0.07, 0.012, q * (side - 0.05) + 0.06, M.zink); } }
  for (let x = a + 1; x < b - 0.6; x += 5) { s.cyl('z', x, top - 0.2, 0, 0.022, w, M.stahl, 8); drive(s, x, side * 0.5, 1); }
  for (let x = a + 0.7; x < b; x += 3.4) eye(s, x, w, top, -1);
}
function beltConv(s, L, w, v, h) {
  const a = -L / 2, b = L / 2, side = w / 2;
  s.quad([[a, h, side - 0.05], [b, h, side - 0.05], [b, h, -side + 0.05], [a, h, -side + 0.05]], [[0, a], [0, b], [w, b], [w, a]], mit(M.gurt, { v: -v }));
  for (const q of [-1, 1]) { s.box(a, 0.05, q * side - 0.04, b, h + 0.03, q * side + 0.04, M.grau, 0.01); s.box(a, h - 0.1, q * (side + 0.045) - 0.006, b, h - 0.06, q * (side + 0.045) + 0.006, M.warn); }
  for (const x of [a, b]) s.cyl('z', x, h - 0.05, 0, 0.05, w - 0.1, M.rolle, 10);
  const f = Math.round(L / 2) + 1; for (let i = 0; i < f; i++) { const x = a + 0.1 + ((L - 0.2) * i) / (f - 1); s.box(x - 0.04, 0, -side, x + 0.04, 0.08, side, M.dunkel); }
}
export function trayConv(s, L, w, v, legs = true) {
  const a = -L / 2, b = L / 2, side = w / 2, top = 0.85, n = Math.round(L / 0.13);
  for (const q of [-1, 1]) { s.box(a, top - 0.13, q * side - 0.025, b, top + 0.05, q * side + 0.025, M.hell, 0.006); s.box(a, top - 0.21, q * (side - 0.02) - 0.02, b, top - 0.15, q * (side - 0.02) + 0.02, M.zink); }
  for (let i = 0; i < n; i++) s.cyl('z', a + ((i + 0.5) * L) / n, top - 0.022, 0, 0.022, w - 0.06, mit(M.rolle, { v: -v }), 6);
  const f = Math.max(2, Math.round(L / 1.8) + 1);
  for (let i = 0; i < f; i++) { const x = a + 0.1 + ((L - 0.2) * i) / (f - 1); if (legs) { for (const q of [-1, 1]) s.box(x - 0.025, 0, q * (side - 0.03) - 0.025, x + 0.025, top - 0.13, q * (side - 0.03) + 0.025, M.grau, 0, 'tb'); s.box(x - 0.02, 0.22, -side, x + 0.02, 0.26, side, M.grau); } else for (const q of [-1, 1]) s.box(x - 0.012, top, q * (side + 0.05) - 0.012, x + 0.012, 12.1 - legs, q * (side + 0.05) + 0.012, M.zink, 0, 'tb'); if (i % 3 === 1) { s.box(x - 0.14, 0.42, -0.1, x + 0.14, 0.6, 0.1, M.plastikdunkel, 0.01); s.cyl('x', x + 0.2, 0.51, 0, 0.05, 0.16, M.zink, 8, true); } }
}

// ---------------------------------------------------------------------------------------- Kleine Helfer
const sig = (s, x, y, z, at = -1) => { s.cyl('y', x, y + 0.12, z, 0.018, 0.24, M.alu, 6); [[M.gruen, 0], [M.gelb, 1], [M.rot, 2]].forEach(([m, i]) => s.cyl('y', x, y + 0.29 + i * 0.09, z, 0.038, 0.084, mit(m, { e: i === at ? 0.5 : 0.03 }), 10, true)); };
const estop = (s, x, y, z, dir) => { const n = { 0: [0, 1], 1: [1, 0], 2: [0, -1], 3: [-1, 0] }[dir]; s.box(x - 0.045, y - 0.05, z - 0.045, x + 0.045, y + 0.05, z + 0.045, M.gelb, 0.008); s.cyl(n[0] ? 'x' : 'z', x + n[0] * 0.065, y, z + n[1] * 0.065, 0.026, 0.04, M.rot, 10, true); };
// Farbband an den Wänden hilft bei der Orientierung
function zoneBand(x, z) { if (x > 6 && x < 30 && z < -18) return M.orange; if (x > 14 && x < 40 && z > 8) return M.blau; if (x > 40 && z > -14 && z < 24) return mit(M.blau, { c: '#5d7f93', q: undefined }); if (x < -42 && z > -14 && z < 20) return mit(M.gelb, { c: '#c79a2c', q: undefined }); return null; }

export const BUILD = {
  // ------------------------------------------------------------------ Gebäude
  wall(p, c) {
    const { axis, at, from, to, thick, style, holes, y0, y1 } = p, A = c.atlas, t = thick / 2;
    const upper = style === 'office' ? M.weiss : style === 'trennwand' ? M.paneelgrau : M.paneel;
    const run = (s, a, b, ya, yb, st, ex = 0, skip = '') => (axis === 'x' ? s.box(a, ya, at - t - ex, b, yb, at + t + ex, st, 0, skip) : s.box(at - t - ex, ya, a, at + t + ex, yb, b, st, 0, skip));
    const cuts = [from, to]; for (let q = Math.ceil(from / 12) * 12; q < to; q += 12) if (q > from + 1) cuts.push(q); for (const h of holes) cuts.push(h.a, h.b);
    const list = [...new Set(cuts)].sort((a, b) => a - b);
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i], b = list[i + 1], m = (a + b) / 2, s = axis === 'x' ? c.chunks.own(m, at) : c.chunks.own(at, m); let y = y0;
      const free = holes.filter((h) => h.a < m && h.b > m).sort((k, l) => (k.y0 ?? 0) - (l.y0 ?? 0));
      const part = (lo, hi) => {
        if (hi - lo < 0.01) return;
        if (lo < 0.05 && style !== 'office') { const q = Math.min(1.1, hi); run(s, a, b, 0, q, M.betondunkel, 0.02, 'b'); run(s, a, b, q, q + 0.05, M.zink, 0.03); lo = q + 0.05; }
        if (hi > lo) run(s, a, b, lo, hi, upper);
        if (lo < 2.6 && hi > 3 && style !== 'office') for (const d of [-1, 1]) { const x = axis === 'x' ? m : at + d, z = axis === 'x' ? at + d : m, band = zoneBand(x, z); if (band) { const o = at + d * (t + 0.004); axis === 'x' ? s.box(a, 2.62, o - 0.004, b, 2.94, o + 0.004, band, 0, 'tbew') : s.box(o - 0.004, 2.62, a, o + 0.004, 2.94, b, band, 0, 'tbns'); } }
      };
      for (const h of free) { part(y, h.y0 ?? 0); y = Math.max(y, h.y1); }
      part(y, y1);
    }
    // Rahmen der Öffnungen und Schilder
    for (const h of holes) {
      const m = (h.a + h.b) / 2, lo = h.y0 ?? 0, s = axis === 'x' ? c.chunks.own(m, at) : c.chunks.own(at, m), e = t + 0.05;
      const bar = (a, b, ya, yb, st) => (axis === 'x' ? s.box(a, ya, at - e, b, yb, at + e, st, 0.008) : s.box(at - e, ya, a, at + e, yb, b, st, 0.008));
      if (h.kind === 'glas') { for (let q = h.a; q <= h.b + 0.01; q += (h.b - h.a) / Math.max(1, Math.round((h.b - h.a) / 1.6))) bar(q - 0.035, q + 0.035, lo, h.y1, M.dunkel); bar(h.a, h.b, lo - 0.03, lo + 0.03, M.dunkel); bar(h.a, h.b, h.y1 - 0.03, h.y1 + 0.03, M.dunkel); continue; }
      if (h.kind === 'frei') continue;
      const w = h.kind === 'tuer' ? 0.06 : 0.14, low = h.kind === 'tor' || h.kind === 'dock' || h.kind === 'gate' ? 1.25 : 0;
      for (const [a, b] of [[h.a - w, h.a], [h.b, h.b + w]]) { if (low) bar(a, b, lo, lo + low, M.warn); bar(a, b, lo + low, h.y1 + w, h.kind === 'tuer' ? M.dunkel : M.mittel); }
      bar(h.a - w, h.b + w, h.y1, h.y1 + w, h.kind === 'tuer' ? M.dunkel : h.kind === 'lauf' ? M.warn : M.mittel);
      if (h.kind === 'lauf') for (let q = h.a + 0.08; q < h.b - 0.05; q += 0.2) bar(q, q + 0.17, h.y1 - 0.42 - 0.06 * Math.sin(q * 40), h.y1, M.plastikdunkel);
      if (h.mark) for (const d of [-1, 1]) { const o = at + d * (t + 0.05), dir = axis === 'x' ? (d > 0 ? 0 : 2) : (d > 0 ? 1 : 3); axis === 'x' ? s.sign(A.rect('site' + h.mark), m, h.y1 + 1.35, o, 1.7, 1.7, dir) : s.sign(A.rect('site' + h.mark), o, h.y1 + 1.35, m, 1.7, 1.7, dir); }
    }
  },
  gate(p, c) { // Sektionaltor mit Fensterband
    c.chunks.add('gate', (s) => { for (let i = 0; i < 5; i++) { const y = i * 0.54; s.box(-0.04, y, -1.25, 0.04, y + 0.53, 1.25, mit(M.lamelle, { l: 0, c: '#d9dee0', q: undefined }), 0.012); } for (const z of [-0.75, 0, 0.75]) s.box(-0.05, 1.7, z - 0.3, 0.05, 2.0, z + 0.3, mit(M.licht, { e: 0.35, c: '#cfe2f2', q: undefined })); s.box(-0.07, 0.02, -1.2, 0.07, 0.1, 1.2, M.gummi); }, p.x, 0, p.z);
    BUILD.dockSign(p, c, p.x - p.side * 0.2, p.z, p.side);
  },
  dockSign(p, c, x, z, side) { const n = side < 0 ? { '-10': 1, '-4.5': 2, 2.5: 3, 8: 4 }[z] : { '-9.5': 5, '-4': 6, 9.5: 7, 14.5: 8, 19.5: 9 }[z]; const s = c.chunks.own(x - side, z); s.sign(c.atlas.rect('tor' + n), x - side * 0.03, 3.45, z, 0.8, 0.8, side < 0 ? 1 : 3); for (const q of [-1, 1]) { s.box(x - 0.09, 0, z + q * 1.62 - 0.07, x + 0.09, 1.1, z + q * 1.62 + 0.07, M.gelb, 0.02); } s.cyl('x', x - side * 0.12, 2.5, z + 1.75, 0.09, 0.16, mit(M.licht, { e: 0.5, c: side < 0 ? '#59d98a' : '#ff6a4d', q: undefined }), 12, true); },
  trailer(p, c) { // Auflieger: Plane, Holzboden, Zurrschienen, Tageslicht durch das helle Dach
    const d = p.side, x0 = p.x, x1 = p.x + d * 13.9, a = Math.min(x0, x1), b = Math.max(x0, x1), s = c.chunks.own(p.x, p.z), Z = p.z;
    s.box(a, -0.06, Z - 1.27, b, 0, Z + 1.27, M.holzalt, 0, 'b'); for (let x = a + 0.3; x < b; x += 0.6) s.box(x - 0.006, -0.001, Z - 1.25, x + 0.006, 0.002, Z + 1.25, M.schwarz, 0, 'b');
    for (const q of [-1, 1]) { s.box(a, 0, Z + q * 1.25 - 0.02, b, 0.34, Z + q * 1.25 + 0.02, M.alu); s.box(a, 0.34, Z + q * 1.26 - 0.01, b, 2.7, Z + q * 1.26 + 0.01, mit(M.plane, { e: 0.05 })); for (let y = 0.75; y < 2.6; y += 0.55) s.box(a, y, Z + q * 1.225 - 0.012, b, y + 0.1, Z + q * 1.225 + 0.012, M.alu); for (let x = a + 1.6; x < b; x += 2.7) s.box(x - 0.05, 0, Z + q * 1.21 - 0.03, x + 0.05, 2.7, Z + q * 1.21 + 0.03, M.zink); }
    s.box(a, 2.7, Z - 1.27, b, 2.72, Z + 1.27, mit(M.plane, { e: 0.3 })); for (let x = a + 0.8; x < b; x += 1.35) s.box(x - 0.03, 2.62, Z - 1.25, x + 0.03, 2.7, Z + 1.25, M.zink);
    s.box(x1 - 0.06, 0, Z - 1.27, x1 + 0.06, 2.7, Z + 1.27, M.hell); s.box(x0 - 0.25, 0.001, Z - 1.2, x0 + 0.6, 0.02, Z + 1.2, M.zink);
    for (const q of [-1, 1]) s.box(x0 - d * 0.02 - 0.2, 0, Z + q * 1.28 - 0.09, x0 - d * 0.02 + 0.2, 2.75, Z + q * 1.28 + 0.09, M.gummi, 0.04); s.box(x0 - 0.2, 2.68, Z - 1.35, x0 + 0.2, 2.9, Z + 1.35, M.gummi, 0.04);
    BUILD.dockSign(p, c, d < 0 ? -60 : 60, Z, d);
    if (p.load) { const n = p.load === 'voll' ? 8 : p.load === 'teil' ? 4 : 0; for (let i = 0; i < n; i++) for (const q of [-1, 1]) BUILD.pallet({ x: x1 - d * (0.6 + i * 1.22), y: 0, z: Z + q * 0.55, r: 0, load: ['voll2', 'misch1', 'voll5', 'voll8'][(i + (q > 0 ? 2 : 0)) % 4] }, c); }
  },
  floor() {},
  techroom(p, c) { // Technikraum unter der Bühne: Paneelwände, Lüftungsgitter, Türen
    const { x0, x1, z0, z1, y1, hole } = p, A = c.atlas;
    for (let x = x0; x < x1 - 0.1; x += 12) { const b = Math.min(x1, x + 12), s = c.chunks.own((x + b) / 2, z0 - 0.1); s.box(x, 0, z0, b, 0.9, z0 + 0.1, M.betondunkel, 0, 'b'); s.box(x, 0.9, z0, b, y1, z0 + 0.1, M.paneelgrau); }
    const w = (s, a, b, lo) => { if (lo === 0) s.box(a, 0, z1 - 0.1, b, 0.9, z1, M.betondunkel, 0, 'b'); s.box(a, Math.max(lo, 0.9), z1 - 0.1, b, y1, z1, M.paneelgrau); }, S = c.chunks.own(-24, z1);
    w(S, x0, hole[0], 0); w(S, hole[0], hole[1], 2.6); w(S, hole[1], -15.9, 0); for (const q of hole) S.box(q - 0.06, 0, z1 - 0.12, q + 0.06, 2.66, z1 + 0.05, M.warn); S.box(hole[0], 0, z1 - 3.4, hole[1], 2.6, z1 - 3.3, M.schwarz); for (const q of hole) S.box(q - 0.03, 0, z1 - 3.4, q + 0.03, 2.6, z1 - 0.1, M.schwarz);
    const W = c.chunks.own(x0 - 0.1, 9), E = c.chunks.own(x1 + 0.2, 9); W.box(x0 - 0.05, 0, z0, x0, 0.9, z1, M.betondunkel); W.box(x0 - 0.05, 0.9, z0, x0, y1, z1, M.paneelgrau); E.box(x1, 0, z0, x1 + 0.05, 0.9, z1, M.betondunkel); E.box(x1, 0.9, z0, x1 + 0.05, y1, z1, M.paneelgrau);
    W.sign(A.rect('technik'), x0 - 0.06, 2.6, 9, 1.8, 0.3, 3); E.sign(A.rect('technik'), x1 + 0.06, 2.6, 6.4, 1.8, 0.3, 1); W.box(x0 - 0.08, 0, 11.4, x0 - 0.04, 2.1, 12.4, M.mittel); W.box(x0 - 0.12, 1.0, 11.5, x0 - 0.08, 1.05, 11.65, M.zink);
    for (const x of [-15, -11, 9]) { const s = c.chunks.own(x, 4.5); s.box(x - 0.6, 2.4, z0 - 0.03, x + 0.6, 3.2, z0, M.lamelle); }
    for (let x = x0; x < x1; x += 12) c.chunks.own(x + 1, 9).box(x, y1, z0, Math.min(x1, x + 12), y1 + 0.02, z1, M.dunkel);
  },
  serverRoom(p, c) { const s = c.chunks.own(19, -2), t = 0.02; s.box(p.x0 - t, 0, p.z0 - t, p.x1 + t, 1.0, p.z1 + t, M.betondunkel, 0, 'b'); s.box(p.x0, 1, p.z0, p.x1, p.y1, p.z1, M.paneelgrau); s.sign(c.atlas.rect('server'), 19, 2.5, p.z1 + 0.01, 1.7, 0.28, 0); s.sign(c.atlas.rect('server'), 19, 2.5, p.z0 - 0.01, 1.7, 0.28, 2); s.box(18.5, 0, p.z1, 19.5, 2.1, p.z1 + 0.04, M.mittel, 0.01); s.box(p.x0 - 0.05, 1.4, -3, p.x0, 2.6, -1.4, M.lamelle); s.sign(c.atlas.rect('toAR'), p.x0 - 0.03, 2.3, -3.2, 1.3, 0.54, 3); s.sign(c.atlas.rect('toBR'), p.x0 - 0.03, 1.5, -0.8, 1.3, 0.54, 3); },
  controlFloor(p, c) { const s = c.chunks.own(19, -2); s.box(p.x0, p.y - 0.3, p.z0, p.x1, p.y - 0.02, p.z1, M.grau); s.box(p.x0 + 0.1, p.y - 0.02, p.z0 + 0.1, p.x1 - 0.1, p.y, p.z1 - 0.1, mit(M.plane, { c: '#5b656c', q: undefined, s: 1 })); s.box(p.x0 - 0.06, p.y - 0.36, p.z0 - 0.06, p.x1 + 0.06, p.y - 0.06, p.z0 + 0.06, M.blau); s.box(p.x0 - 0.06, p.y - 0.36, p.z1 - 0.06, p.x1 + 0.06, p.y - 0.06, p.z1 + 0.06, M.blau); s.box(p.x0 - 0.06, p.y - 0.36, p.z0, p.x0 + 0.06, p.y - 0.06, p.z1, M.blau); s.box(p.x1 - 0.06, p.y - 0.36, p.z0, p.x1 + 0.06, p.y - 0.06, p.z1, M.blau); for (const z of [-6, 2]) for (const x of [14.5, 23.5]) s.box(x - 0.7, p.y - 0.36, z - 0.06, x + 0.7, p.y - 0.3, z + 0.06, M.licht); },
  controlRoof(p, c) { const s = c.chunks.own(19, -2); s.box(p.x0 - 0.2, p.y, p.z0 - 0.2, p.x1 + 0.2, p.y + 0.22, p.z1 + 0.2, M.grau, 0.02); for (const x of [14, 17, 20, 23]) for (const z of [-5.6, -2, 1.6]) s.box(x - 0.6, p.y - 0.03, z - 0.15, x + 0.6, p.y, z + 0.15, mit(M.licht, { e: 0.55 })); s.sign(c.atlas.rect('leitstand'), 11.98, 7.02, -2, 2.6, 0.42, 3); s.sign(c.atlas.rect('leitstand'), 26.02, 7.02, -3, 2.6, 0.42, 1); },

  // ------------------------------------------------------------------ Schutz und Tragwerk
  fence(p, c) {
    const L = p.to - p.from, n = Math.max(1, Math.round(L / 1.9)), s = c.chunks.own(...(p.axis === 'x' ? [(p.from + p.to) / 2, p.at] : [p.at, (p.from + p.to) / 2]));
    const bx = (a, b, ya, yb, w, st) => (p.axis === 'x' ? s.box(a, ya, p.at - w / 2, b, yb, p.at + w / 2, st) : s.box(p.at - w / 2, ya, a, p.at + w / 2, yb, b, st));
    for (let i = 0; i <= n; i++) { const q = p.from + (L * i) / n; bx(q - 0.03, q + 0.03, p.y, p.y + p.h + 0.03, 0.06, M.gelb); bx(q - 0.08, q + 0.08, p.y, p.y + 0.012, 0.16, M.gelb); }
    for (const y of [0.1, p.h - 0.02]) bx(p.from, p.to, p.y + y - 0.012, p.y + y + 0.012, 0.024, M.schwarz);
    c.mesh.push({ axis: p.axis, at: p.at, a: p.from, b: p.to, y0: p.y + 0.1, y1: p.y + p.h - 0.02 });
    if (L > 3) { const q = p.from + L * 0.5, d = p.axis === 'x' ? 0 : 1; for (const k of [-1, 1]) p.axis === 'x' ? s.sign(c.atlas.rect(k > 0 ? 'verbot' : 'gefahr'), q, p.y + 1.55, p.at + k * 0.035, 0.32, 0.32, k > 0 ? 0 : 2) : s.sign(c.atlas.rect(k > 0 ? 'verbot' : 'gefahr'), p.at + k * 0.035, p.y + 1.55, q, 0.32, 0.32, k > 0 ? 1 : 3); }
  },
  railing(p, c) {
    const L = p.to - p.from, n = Math.max(1, Math.round(L / 1.5)), m = (p.from + p.to) / 2, s = c.chunks.own(...(p.axis === 'x' ? [m, p.at] : [p.at, m]));
    for (const y of [1.08, 0.58]) p.axis === 'x' ? s.cyl('x', m, p.y + y, p.at, 0.022, L, M.gelb, 7) : s.cyl('z', p.at, p.y + y, m, 0.022, L, M.gelb, 7);
    for (let i = 0; i <= n; i++) { const q = p.from + 0.02 + ((L - 0.04) * i) / n; p.axis === 'x' ? s.cyl('y', q, p.y + 0.54, p.at, 0.02, 1.08, M.gelb, 6) : s.cyl('y', p.at, p.y + 0.54, q, 0.02, 1.08, M.gelb, 6); }
    p.axis === 'x' ? s.box(p.from, p.y, p.at - 0.004, p.to, p.y + 0.12, p.at + 0.004, M.gelb) : s.box(p.at - 0.004, p.y, p.from, p.at + 0.004, p.y + 0.12, p.to, M.gelb);
  },
  stairs(p, c) {
    const L = p.to - p.from, hgt = p.y1 - p.y0, n = Math.round(hgt / 0.2), key = `st${L.toFixed(2)}|${p.w}|${n}|${p.rails}`;
    c.chunks.add(key, (s) => { // lokal: steigt nach +x
      const w = p.w / 2, z = w - 0.055; for (const q of [-1, 1]) { const a = [-L / 2, 0, q * z], b = [L / 2, 0, q * z], t = [L / 2, hgt - 0.1, q * z], u = [[0, 0], [L * 0.8, 0], [L * 0.8, hgt * 0.8], [L * 0.8, hgt * 0.8]]; q > 0 ? s.quad([a, b, t, t], u, M.paneelgrau) : s.quad([t, b, a, a], [u[2], u[1], u[0], u[0]], M.paneelgrau); } s.box(L / 2 - 0.03, 0, -z, L / 2, hgt - 0.2, z, M.paneelgrau);
      for (let i = 0; i < n; i++) { const x = -L / 2 + (L * i) / n, y = ((i + 1) * hgt) / n; s.box(x - 0.02, y - 0.035, -w + 0.05, x + L / n + 0.01, y, w - 0.05, M.zink); s.box(x - 0.025, y - 0.04, -w + 0.05, x + 0.02, y + 0.003, w - 0.05, M.gelb); }
      for (const q of [-1, 1]) { s.beam([-L / 2 - 0.05, -0.02, q * (w - 0.025)], [L / 2, hgt - 0.12, q * (w - 0.025)], 0.05, 0.26, M.blau); if (p.rails === 'none' || (typeof p.rails === 'number' && p.rails !== q)) continue; for (const y of [1.05, 0.55]) s.beam([-L / 2, y, q * (w - 0.03)], [L / 2, hgt + y, q * (w - 0.03)], 0.04, 0.04, M.gelb); for (let i = 0; i <= 4; i++) { const k = i / 4; s.box(-L / 2 + L * k - 0.02, hgt * k - 0.05, q * (w - 0.03) - 0.02, -L / 2 + L * k + 0.02, hgt * k + 1.05, q * (w - 0.03) + 0.02, M.gelb); } }
    }, ...(p.axis === 'x' ? [(p.from + p.to) / 2, p.y0, p.c, p.dir > 0 ? 0 : 2] : [p.c, p.y0, (p.from + p.to) / 2, p.dir > 0 ? 3 : 1]));
  },
  deck(p, c) {
    c.decks.push(p); const s = c.chunks.own((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2), y = p.y - 0.03, w = p.x1 - p.x0, d = p.z1 - p.z0;
    for (const z of [p.z0 + 0.05, p.z1 - 0.05]) s.box(p.x0, y - 0.2, z - 0.05, p.x1, y, z + 0.05, M.blau, 0.006); for (const x of [p.x0 + 0.05, p.x1 - 0.05]) s.box(x - 0.05, y - 0.2, p.z0, x + 0.05, y, p.z1, M.blau, 0.006);
    if (!p.solidBelow) { for (let q = 1.2; q < Math.max(w, d) - 0.5; q += 1.2) w > d ? s.box(p.x0 + q - 0.03, y - 0.12, p.z0, p.x0 + q + 0.03, y, p.z1, M.blau) : s.box(p.x0, y - 0.12, p.z0 + q - 0.03, p.x1, y, p.z0 + q + 0.03, M.blau); }
    if (p.y === STAGE && w > 6 && !p.solidBelow) for (let x = p.x0 + 2; x < p.x1; x += 4) for (const z of [6.4, 11.6]) s.box(x - 0.6, y - 0.18, z - 0.06, x + 0.6, y - 0.12, z + 0.06, M.licht);
  },
  column(p, c) { const key = `col${p.y1.toFixed(1)}|${p.w}|${p.guard}`; c.chunks.add(key, (s) => { const w = p.w / 2, st = p.guard ? M.grau : M.blau; for (const q of [-1, 1]) s.box(-w, 0, q * w - (q > 0 ? 0.03 : 0), w, p.y1, q * w + (q > 0 ? 0 : 0.03), st, 0, 'tb'); s.box(-0.02, 0, -w + 0.03, 0.02, p.y1, w - 0.03, st, 0, 'tb'); s.box(-w - 0.05, 0, -w - 0.05, w + 0.05, 0.03, w + 0.05, st); if (p.guard) { for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s.box(x * 0.29 - 0.03, 0, z * 0.29 - 0.03, x * 0.29 + 0.03, 1.1, z * 0.29 + 0.03, M.gelb); for (const y of [0.12, 0.62]) { for (const q of [-1, 1]) { s.box(-0.32, y, q * 0.3 - 0.02, 0.32, y + 0.42, q * 0.3 + 0.02, M.warn, 0.006); s.box(q * 0.3 - 0.02, y, -0.32, q * 0.3 + 0.02, y + 0.42, 0.32, M.warn, 0.006); } } } }, p.x, p.y0, p.z); if (p.guard && p.y1 > 8) { const s = c.chunks.own(p.x, p.z); s.box(p.x - 0.09, 1.2, p.z + 0.2, p.x + 0.09, 1.72, p.z + 0.36, M.rot, 0.04); s.sign(c.atlas.rect('loescher'), p.x, 2.15, p.z + 0.215, 0.3, 0.3, 0); } },
  post(p, c) { c.chunks.own(p.x, p.z).box(p.x - p.w / 2, p.y0, p.z - p.w / 2, p.x + p.w / 2, p.y1, p.z + p.w / 2, M.blau, 0.008); },
  glass(p, c) { c.glass.push(p); },
  comFill(p, c) { const s = c.chunks.own(26, 36); for (const x of [14.53, 20.5, 26.5, 32.5]) { const w = x < 15 ? 0.37 : 0.4; s.box(x - w, 0, 31, x + w, 3.2, 31.1, M.lamelle); s.box(x - w, 3.2, 31, x + w, 6, 31.1, M.mittel); } s.box(38.1, 0, 31.4, 39.85, 6, 31.5, M.paneelgrau); s.sign(c.atlas.rect('achtung'), 38.97, 2.2, 31.39, 1.6, 0.26, 2); },

  // ------------------------------------------------------------------ Fördertechnik
  conv(p, c) {
    const L = p.to - p.from, m = (p.from + p.to) / 2, v = p.dir * p.speed, key = `${p.kind}|${L.toFixed(2)}|${p.w}|${v}`, h = p.y1 - p.y0;
    c.chunks.add(key, (s) => (p.kind === 'roller' ? rollerConv(s, L, p.w, v) : p.kind === 'chain' ? chainConv(s, L, p.w, v) : p.kind === 'belt' ? beltConv(s, L, p.w, v, h) : trayConv(s, L, p.w, v)), ...(p.axis === 'x' ? [m, p.y0, p.at] : [p.at, p.y0, m]), rot(p.axis));
  },
  corner(p, c) { // Eckumsetzer: Rollen, dazwischen Kettenstränge quer
    c.chunks.add(`corner|${p.wx}|${p.wz}`, (s) => { const x = p.wx / 2, z = p.wz / 2; s.box(-x, 0.12, -z, x, 0.3, z, M.dunkel, 0.01); for (const q of [-1, 1]) { s.box(-x, 0.28, q * z - 0.03, x, 0.47, q * z + 0.03, M.gelb, 0.006); } for (const [a, b] of [[-x + 0.1, -z + 0.1], [x - 0.1, -z + 0.1], [-x + 0.1, z - 0.1], [x - 0.1, z - 0.1]]) s.box(a - 0.05, 0, b - 0.05, a + 0.05, 0.12, b + 0.05, M.grau);
      const n = Math.round(p.wx / 0.15); for (let i = 0; i < n; i++) if (i % 4 !== 1) s.cyl('z', -x + ((i + 0.5) * p.wx) / n, 0.42, 0, 0.03, p.wz - 0.08, mit(M.rolle, { v: -1 }), 8); else { const a = -x + ((i + 0.5) * p.wx) / n; s.box(a - 0.035, 0.32, -z + 0.03, a + 0.035, 0.44, z - 0.03, M.mittel); s.quad([[a - 0.022, 0.446, z - 0.03], [a + 0.022, 0.446, z - 0.03], [a + 0.022, 0.446, -z + 0.03], [a - 0.022, 0.446, -z + 0.03]], [[0.25, 1], [0.75, 1], [0.75, 0], [0.25, 0]], M.kette); }
      s.box(x + 0.02, 0.1, -0.2, x + 0.05, 0.4, 0.2, M.plastikdunkel); }, p.x, 0, p.z);
  },
  gravity(p, c) { const L = p.x1 - p.x0, m = (p.x0 + p.x1) / 2; c.chunks.add('gravity' + L, (s) => { const a = -L / 2, f = (x) => 0.45 - ((x - a) / L) * 0.15; for (const q of [-1, 1]) s.beam([a, f(a) - 0.06, q * 0.55], [L / 2, f(L / 2) - 0.06, q * 0.55], 0.05, 0.16, M.orange); for (let i = 0; i < L / 0.12; i++) { const x = a + 0.06 + i * 0.12; if (x < L / 2) s.cyl('z', x, f(x) - 0.03, 0, 0.03, 1.04, M.rolle, 7); } for (let x = a + 0.2; x < L / 2; x += 1.75) for (const q of [-1, 1]) s.box(x - 0.03, 0, q * 0.55 - 0.03, x + 0.03, f(x) - 0.13, q * 0.55 + 0.03, M.grau); s.box(L / 2 - 0.08, 0.2, -0.5, L / 2, 0.52, 0.5, M.gelb, 0.01); }, m, 0, p.z); },
  craneRail(p, c) { for (let x = p.x0; x < p.x1; x += 11.1) { const b = Math.min(p.x1, x + 11.1), s = c.chunks.own((x + b) / 2, p.z); s.box(x, 0, p.z - 0.06, b, 0.012, p.z + 0.06, M.dunkel); s.box(x, 0.012, p.z - 0.032, b, 0.058, p.z + 0.032, M.stahl, 0.006); for (let q = x + 0.4; q < b; q += 0.9) s.box(q - 0.05, 0, p.z - 0.1, q + 0.05, 0.022, p.z + 0.1, M.zink); s.box(x, 23.1, p.z - 0.07, b, 23.3, p.z + 0.07, M.grau); s.box(x, 0, p.z - 1.62, b, 0.004, p.z - 1.54, LINE); s.box(x, 0, p.z + 1.54, b, 0.004, p.z + 1.62, LINE); }
    for (const x of [p.x0 - 0.05, p.x1 + 0.05]) { const s = c.chunks.own(x, p.z); s.box(x - 0.08, 0, p.z - 0.18, x + 0.08, 0.36, p.z + 0.18, M.warn, 0.01); }
    const W = c.chunks.own(-38.5, p.z), E = c.chunks.own(6.4, p.z); W.box(-38.36, 5, p.z - 1.7, -38.3, 5.1, p.z + 1.7, M.warn); W.sign(c.atlas.rect('gasse' + p.n), -38.33, 5.75, p.z, 2.6, 0.8, 3); W.sign(c.atlas.rect('gasse' + p.n), -37.97, 5.75, p.z, 2.6, 0.8, 1); E.box(5.35, 5.2, p.z - 1.7, 5.45, 5.32, p.z + 1.7, M.orange); E.sign(c.atlas.rect('gasse' + p.n), 5.47, 5.75, p.z, 2.6, 0.8, 1); E.sign(c.atlas.rect('gasse' + p.n), 5.33, 5.75, p.z, 2.6, 0.8, 3); },
  carRail(p, c) { const s = c.chunks.own(p.x, (p.z0 + p.z1) / 2); for (const q of [-0.55, 0.55]) { s.box(p.x + q - 0.09, 0, p.z0, p.x + q + 0.09, 0.012, p.z1, M.dunkel); s.box(p.x + q - 0.03, 0.012, p.z0, p.x + q + 0.03, 0.05, p.z1, M.stahl, 0.006); } for (const q of [-1.02, 1.02]) s.box(p.x + q - 0.05, 0, p.z0, p.x + q + 0.05, 0.004, p.z1, LINER); for (const z of [p.z0, p.z1]) s.box(p.x - 0.75, 0, z - 0.08, p.x + 0.75, 0.34, z + 0.08, M.warn, 0.01); },

  // ------------------------------------------------------------------ Lager
  rack(p, c) {
    const { x0, bay, bays, z0, z1, levels, pitch, base, open, station, id } = p, z = (z0 + z1) / 2, blue = id === 'R2N' || id === 'R3N';
    for (let i = 0; i <= bays; i++) c.chunks.add('rackframe', (s) => { for (const q of [-1, 1]) { s.box(-0.045, 0, q * 0.66 - 0.035, 0.045, 23.2, q * 0.66 + 0.035, M.zink, 0, 'tb'); s.box(-0.08, 0, q * 0.66 - 0.07, 0.08, 0.012, q * 0.66 + 0.07, M.zink); } for (let y = 0.3, k = 0; y < 22.4; y += 1.15, k++) { s.beam([0, y, k % 2 ? 0.63 : -0.63], [0, y + 1.15, k % 2 ? -0.63 : 0.63], 0.03, 0.03, M.zink); } }, x0 + i * bay, 0, z);
    for (let b = 0; b < bays; b++) for (let l = 0; l < levels; l++) {
      if (l === 0 && (open.includes(b) || station.includes(b))) continue;
      c.chunks.add(blue ? 'beamB' : 'beamO', (s) => { for (const q of [-1, 1]) s.box(-1.35, -0.13, q * 0.66 - 0.025, 1.35, 0, q * 0.66 + 0.025, blue ? M.blau : M.orange, 0, 'ew'); }, x0 + (b + 0.5) * bay, base + l * pitch, z);
    }
    p.cells.forEach(([x, y, zz, load, flip], i) => { const fine = y < 4; c.chunks.add(`pal${fine ? 'r' : 'g'}|${load}`, (s) => fullPallet(s, load, c.atlas, fine), x, y, zz, flip ? 3 : 1); if (fine) c.chunks.simple(`palr|${load}`, `palg|${load}`, (s) => fullPallet(s, load, c.atlas, false)); });
    // Rammschutz unten an den Gassenecken
    for (const b of [...open]) { const s = c.chunks.own(x0 + b * bay, z), f = p.side < 0 ? z1 : z0; for (const x of [x0 + b * bay, x0 + (b + 1) * bay]) s.box(x - 0.09, 0, f - 0.09, x + 0.09, 0.42, f + 0.09, M.gelb, 0.02); }
  },
  aisleCabinet(p, c) { c.chunks.add('aisleCab', (s) => { s.box(-0.45, 0.1, -0.66, 0.45, 2.3, 0.66, M.grau, 0.012); s.box(-0.42, 0, -0.62, 0.42, 0.1, 0.62, M.dunkel); for (const q of [-1, 1]) s.sign(c.atlas.rect(q < 0 ? 'schrank1' : 'schrank0'), 0.456, 1.2, q * 0.33, 0.64, 2.12, 1); sig(s, 0.2, 2.3, 0, 0); }, p.x, 0, p.z, p.r === 1 ? 0 : 2); },
  trayRack(p, c) { // Tray-Regal: Module 2,8 m breit, 6 Ebenen je 0,35 m, sechs Varianten
    const W = 2.79, HM = 2.1; let k = 0; for (let x = p.x0; x < p.x1 - 0.1; x += W) for (let y = 0.15; y < p.h - 1; y += HM) { const n = (k++ * 5 + Math.floor(y)) % 6;
      c.chunks.add('traymod' + n, (s) => { const r = rng(n * 77 + 5); for (let l = 0; l < 6; l++) { const Y = l * 0.35; s.box(-W / 2, Y - 0.02, -0.03, W / 2, Y, 0.01, M.alu, 0, 'ewn'); for (let i = 0; i < 4; i++) { const X = -W / 2 + 0.35 + i * 0.7; if (r() < 0.08) continue; s.box(X - 0.31, Y + 0.005, -0.5, X + 0.31, Y + 0.07, -0.02, M.plastikgrau, 0, 'bn'); if (r() < 0.12) continue; const w = 0.18 + r() * 0.1, h = 0.12 + r() * 0.13; s.sign(c.atlas.rect('k' + Math.floor(r() * 6)), X, Y + 0.03 + h / 2, -0.06, w * 2, h, 0); s.box(X - w, Y + 0.03, -0.44, X + w, Y + 0.03 + h, -0.061, M.karton, 0, 'bns'); } } for (let i = 0; i <= 4; i++) s.box(-W / 2 + i * 0.7 - 0.018, 0, -0.03, -W / 2 + i * 0.7 + 0.018, HM, 0.02, M.alu, 0, 'tbn'); }, x + W / 2, y, p.z, p.dir > 0 ? 0 : 2); }
    const s = c.chunks.own(0, p.z - p.dir); s.box(p.x0, 0, p.z - p.dir * 0.55 - 0.02, p.x1, p.h, p.z - p.dir * 0.55 + 0.02, M.schwarz); const zc = p.z + p.dir * 0.7; s.box(p.x0, 0, zc - 0.05, p.x1, 0.05, zc + 0.05, M.stahl); s.box(p.x0, 6.7, p.z + p.dir * 0.02 - 0.04, p.x1, 6.8, p.z + p.dir * 0.02 + 0.04, M.alu);
  },
  pallet(p, c) { c.chunks.add(`palf|${p.load}`, (s) => fullPallet(s, p.load, c.atlas, true), p.x, p.y, p.z, p.r); },
  rollcage(p, c) {
    const full = p.load !== 'leer'; c.chunks.add('cage' + p.load, (s) => { for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { s.cyl('x', x * 0.27, 0.06, z * 0.32, 0.06, 0.035, M.gummi, 10, true); s.box(x * 0.27 - 0.03, 0.06, z * 0.32 - 0.03, x * 0.27 + 0.03, 0.15, z * 0.32 + 0.03, M.zink); s.cyl('y', x * 0.34, 0.9, z * 0.385, 0.014, 1.5, M.zink, 6); } s.box(-0.35, 0.15, -0.4, 0.35, 0.19, 0.4, M.zink, 0.005);
      for (const x of [-0.34, 0.34]) { for (let y = 0.35; y < 1.66; y += 0.26) s.box(x - 0.004, y, -0.385, x + 0.004, y + 0.008, 0.385, M.zink); for (let z = -0.3; z < 0.31; z += 0.1) s.box(x - 0.004, 0.19, z - 0.003, x + 0.004, 1.64, z + 0.003, M.zink); }
      if (full) { let y = 0.19; const r = rng(3); for (let i = 0; i < 5; i++) { const h = 0.22 + r() * 0.1; for (const z of [-0.19, 0.19]) { const k = c.atlas.rect('k' + Math.floor(r() * 6)); s.box(-0.31, y, z - 0.185, 0.31, y + h - 0.005, z + 0.185, M.karton, 0, 'ns'); s.sign(k, 0, y + h / 2, z + 0.186, 0.62, h - 0.006, 0); s.sign(k, 0, y + h / 2, z - 0.186, 0.62, h - 0.006, 2); s.sign(k, 0.312, y + h / 2, z, 0.37, h - 0.006, 1); s.sign(k, -0.312, y + h / 2, z, 0.37, h - 0.006, 3); } y += h; } } }, p.x, p.y, p.z, p.r); },

  // ------------------------------------------------------------------ Geräte
  cabinets(p, c) { c.chunks.add(`cab${p.n}|${p.h}`, (s) => { const w = p.n * 0.4; for (let i = 0; i < p.n; i++) { const x = -w + 0.4 + i * 0.8; s.box(x - 0.395, 0.1, -0.24, x + 0.395, p.h, 0.22, M.grau, 0.008); s.sign(c.atlas.rect('schrank' + ((i * 2 + p.n) % 3)), x, 0.1 + (p.h - 0.1) / 2, 0.232, 0.78, p.h - 0.12, 0); } s.box(-w, 0, -0.22, w, 0.1, 0.2, M.dunkel); s.box(-w, p.h, -0.2, w, p.h + 0.07, 0.1, M.zink); sig(s, w - 0.2, p.h, 0.12, 0); }, p.x, p.y, p.z, p.r); },
  cycloneCabinet(p, c) { BUILD.cabinets({ ...p, n: 1, h: 1.9 }, c); },
  phone(p, c) { const s = c.chunks.own(p.x, p.z); s.box(p.x, 1.2, p.z - 0.12, p.x + 0.12, 1.6, p.z + 0.12, M.dunkel, 0.02); s.sign(c.atlas.rect('ausgang'), p.x + 0.02, 2.6, p.z, 0.8, 0.36, 1, { e: 0.12 }); },
  desk(p, c) { c.chunks.add('desk', (s) => { s.box(-0.8, 0, -0.38, 0.8, 0.95, 0.3, M.grau, 0.015); s.box(-0.82, 0.95, -0.4, 0.82, 1.0, 0.4, M.dunkel, 0.01); s.box(-0.06, 1.0, -0.2, 0.06, 1.2, -0.14, M.dunkel); s.box(-0.32, 1.12, -0.2, 0.32, 1.5, -0.16, M.schwarz, 0.01); s.sign(c.atlas.rect('bild0'), 0, 1.31, -0.157, 0.6, 0.34, 0, { e: 0.14 }); s.box(-0.24, 1.0, 0.02, 0.24, 1.02, 0.18, M.schwarz); s.sign(c.atlas.rect('schrank1'), 0.4, 0.5, 0.301, 0.5, 0.86, 0); }, p.x, p.y, p.z, p.r); },
  console(p, c) { c.chunks.add('console' + (p.short ? 1 : 0), (s) => { const w = p.short ? 2.4 : 3.4; s.box(-w, 0.72, -0.45, w, 0.77, 0.45, mit(M.plastikgrau, { c: '#b9c0c4', q: undefined }), 0.01); for (let x = -w + 0.05; x <= w; x += (2 * w - 0.1) / 3) s.box(x - 0.03, 0, -0.4, x + 0.03, 0.72, 0.4, M.dunkel); const n = p.short ? 4 : 6; for (let i = 0; i < n; i++) { const x = -w + 0.55 + i * ((2 * w - 1.1) / (n - 1)); s.box(x - 0.03, 0.77, 0.16, x + 0.03, 0.95, 0.2, M.dunkel); s.box(x - 0.31, 0.87, 0.16, x + 0.31, 1.24, 0.195, M.schwarz, 0.008); s.sign(c.atlas.rect('bild' + (i % 4)), x, 1.055, 0.158, 0.59, 0.335, 2, { e: 0.16 }); if (i % 2 === 0) { s.box(x - 0.22, 0.77, -0.24, x + 0.22, 0.79, -0.08, M.schwarz); s.box(x - 0.24, 0.42, -0.95, x + 0.24, 0.5, -0.5, M.dunkel, 0.03); s.box(x - 0.22, 0.52, -1.0, x + 0.22, 1.05, -0.94, M.dunkel, 0.03); s.cyl('y', x, 0.21, -0.72, 0.03, 0.42, M.zink, 6); s.box(x - 0.26, 0.02, -0.75, x + 0.26, 0.06, -0.69, M.dunkel); } } }, p.x, p.y, p.z, 3); },
  mediaWall(p, c) { const s = c.chunks.own(p.x, p.z), X = p.x - 0.15, y = p.y; s.box(p.x - 0.14, y, p.z - 2.6, p.x + 0.14, y + 2.6, p.z + 2.6, M.dunkel, 0.01); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) s.sign(c.atlas.rect('bild' + ((i + j * 2) % 4)), X, y + 1.0 + j * 0.92, p.z - 1.62 + i * 1.62, 1.58, 0.89, 3, { e: 0.15 }); s.sign(c.atlas.rect('firma'), p.x + 0.145, y + 1.7, p.z, 3.6, 0.44, 1); },
  forklift(p, c) { // Gegengewichtsstapler, Gabel zeigt nach -z
    c.chunks.add('forklift', (s) => { s.box(-0.52, 0.2, -0.45, 0.52, 0.72, 1.05, M.orange, 0.05); s.box(-0.5, 0.72, 0.35, 0.5, 1.12, 1.06, M.dunkel, 0.06); s.box(-0.27, 0.72, -0.1, 0.27, 0.86, 0.36, M.schwarz, 0.04); s.box(-0.26, 0.86, 0.26, 0.26, 1.34, 0.36, M.schwarz, 0.04); for (const x of [-0.46, 0.46]) { s.beam([x, 0.72, -0.42], [x, 2.08, -0.16], 0.05, 0.06, M.dunkel); s.beam([x, 1.1, 0.98], [x, 2.08, 0.6], 0.05, 0.06, M.dunkel); } for (let z = -0.16; z < 0.62; z += 0.15) s.box(-0.48, 2.07, z, 0.48, 2.11, z + 0.05, M.dunkel); for (const [x, z, r] of [[-0.46, -0.3, 0.3], [0.46, -0.3, 0.3], [-0.42, 0.78, 0.23], [0.42, 0.78, 0.23]]) { s.cyl('x', x, r, z, r, 0.2, M.gummi, 16, true); s.cyl('x', x * 1.02, r, z, r * 0.5, 0.21, M.hell, 12, true); } for (const x of [-0.3, 0.3]) { s.box(x - 0.045, 0.06, -0.72, x + 0.045, 2.1, -0.6, M.dunkel); s.box(x - 0.05, 0.06, -1.95, x + 0.05, 0.1, -0.76, M.schwarz); s.box(x - 0.05, 0.06, -0.8, x + 0.05, 0.6, -0.74, M.schwarz); } for (const y of [0.3, 0.55, 1.2, 2.04]) s.box(-0.36, y, -0.74, 0.36, y + 0.07, -0.68, M.dunkel); s.beam([0, 1.0, -0.36], [0, 1.18, -0.1], 0.03, 0.03, M.schwarz); s.cyl('y', 0, 2.17, 0.3, 0.05, 0.1, mit(M.gelb, { e: 0.3, q: undefined }), 10, true); }, p.x, 0, p.z, p.r); },
  handtruck(p, c) { c.chunks.add('handtruck', (s) => { for (const x of [-0.19, 0.19]) { s.box(x - 0.08, 0.08, -0.95, x + 0.08, 0.13, 0.35, M.gelb, 0.012); s.cyl('x', x, 0.04, -0.75, 0.04, 0.09, M.gummi, 8, true); } s.box(-0.27, 0.08, 0.3, 0.27, 0.36, 0.52, M.gelb, 0.03); s.cyl('y', 0, 0.42, 0.5, 0.05, 0.3, M.dunkel, 8, true); s.cyl('x', 0, 0.09, 0.52, 0.09, 0.16, M.gummi, 12, true); s.beam([0, 0.45, 0.5], [0, 1.18, 0.72], 0.035, 0.035, M.gelb); s.beam([-0.12, 1.2, 0.73], [0.12, 1.2, 0.73], 0.03, 0.03, M.schwarz); }, p.x, 0, p.z, p.r); },
  toolcart(p, c) { c.chunks.add('toolcart', (s) => { s.box(-0.48, 0.14, -0.33, 0.48, 0.96, 0.33, M.rot, 0.02); for (let i = 0; i < 5; i++) { s.box(-0.44, 0.2 + i * 0.15, 0.33, 0.44, 0.33 + i * 0.15, 0.345, M.mittel, 0.004); s.box(-0.3, 0.28 + i * 0.15, 0.345, 0.3, 0.3 + i * 0.15, 0.365, M.zink); } s.box(-0.5, 0.96, -0.35, 0.5, 1.0, 0.35, M.schwarz, 0.01); for (const x of [-0.4, 0.4]) for (const z of [-0.25, 0.25]) s.cyl('z', x, 0.07, z, 0.07, 0.04, M.gummi, 10, true); }, p.x, 0, p.z, p.r); },
  magazine(p, c) { // Leerpaletten-Magazin: Rahmen, Stapel, Greiferarme
    const s = c.chunks.own(p.x, p.z), X = p.x, Z = p.z; for (const a of [-1, 1]) for (const b of [-1, 1]) s.box(X + a * 1.4 - 0.08, 0, Z + b * 1.1 - 0.08, X + a * 1.4 + 0.08, 2.9, Z + b * 1.1 + 0.08, M.blau, 0.01); for (const b of [-1, 1]) s.box(X - 1.48, 2.72, Z + b * 1.1 - 0.08, X + 1.48, 2.9, Z + b * 1.1 + 0.08, M.blau, 0.01); for (const a of [-1, 1]) { s.box(X + a * 1.4 - 0.08, 2.72, Z - 1.1, X + a * 1.4 + 0.08, 2.9, Z + 1.1, M.blau, 0.01); s.box(X + a * 1.12 - 0.05, 0.9, Z - 0.5, X + a * 1.12 + 0.05, 1.1, Z + 0.5, M.gelb, 0.01); s.cyl('y', X + a * 1.2, 1.7, Z, 0.05, 1.9, M.stahl, 10); }
    s.box(X - 1.3, 0, Z - 0.9, X + 1.3, 0.3, Z + 0.9, M.dunkel, 0.02); const q = new Shape(); loadShape(q, 'stapel14', c.atlas); s.put(q, X - 0.02, 0.32, Z, 0); s.box(X - 1.1, 2.9, Z - 0.35, X + 0.2, 3.25, Z + 0.35, M.grau, 0.02); sig(s, X + 1.4, 2.9, Z + 1.1, 1); s.sign(c.atlas.rect('schrank0'), X + 1.49, 1.2, Z + 0.4, 0.5, 1.3, 1); for (const b of [-1, 1]) { s.box(X - 1.32, 0.2, Z + b * 1.13 - 0.01, X + 1.32, 2.7, Z + b * 1.13 + 0.01, M.lamelle); s.sign(c.atlas.rect('achtung'), X, 2.45, Z + b * 1.15, 1.6, 0.26, b > 0 ? 0 : 2); }
  },
  labeler(p, c) { const s = c.chunks.own(p.x, p.z), X = p.x, Z = p.z; s.box(X - 1.7, 0.12, Z - 0.7, X + 1.7, 2.3, Z + 0.7, M.grau, 0.03); s.box(X - 1.66, 0, Z - 0.66, X + 1.66, 0.12, Z + 0.66, M.dunkel); for (const x of [-1.1, 1.1]) s.sign(c.atlas.rect('schrank2'), X + x, 1.15, Z + 0.705, 0.8, 1.9, 0); for (const x of [-1.1, 0, 1.1]) s.sign(c.atlas.rect('schrank0'), X + x, 1.15, Z - 0.705, 0.9, 1.9, 2); s.box(X - 0.55, 0.1, Z + 0.7, X + 0.55, 1.05, Z + 1.5, M.mittel, 0.02); s.box(X - 0.3, 1.05, Z + 0.8, X + 0.3, 1.5, Z + 1.2, M.dunkel, 0.03); s.sign(c.atlas.rect('bild1'), X, 1.75, Z + 0.71, 0.62, 0.35, 0, { e: 0.16 }); sig(s, X - 1.5, 2.3, Z, 0); s.box(X - 1.72, 1.9, Z - 0.72, X + 1.72, 2.02, Z + 0.72, M.blau); estop(s, X + 0.5, 1.15, Z + 1.5, 0); },
  contour(p, c) { const s = c.chunks.own(p.x, p.z), X = p.x, Z = p.z; for (const a of [-0.6, 0.6]) for (const b of [-0.95, 0.95]) { s.box(X + a - 0.05, 0, Z + b - 0.05, X + a + 0.05, 2.9, Z + b + 0.05, M.gelb, 0.008); s.box(X + a - 0.03, 0.5, Z + b * 0.93 - 0.02, X + a + 0.03, 2.5, Z + b * 0.93 + 0.02, M.schwarz); for (let y = 0.6; y < 2.5; y += 0.16) s.box(X + a - 0.012, y, Z + b * 0.9 - 0.008, X + a + 0.012, y + 0.02, Z + b * 0.9 + 0.008, mit(M.rot, { e: 0.6, q: undefined })); } s.box(X - 0.7, 2.72, Z - 1.05, X + 0.7, 2.95, Z + 1.05, M.grau, 0.02); s.sign(c.atlas.rect('kontur'), X, 2.84, Z + 1.06, 1.36, 0.22, 0); sig(s, X + 0.5, 2.95, Z + 0.8, 0); },
  hoist(p, c) { const s = c.chunks.own(p.x, p.z), X = p.x, Z = p.z; s.box(X - 0.88, 0.1, Z - 0.68, X + 0.88, 1.5, Z + 0.68, M.blau, 0.03); s.box(X - 0.85, 0, Z - 0.65, X + 0.85, 0.1, Z + 0.65, M.dunkel); s.box(X - 0.7, 1.5, Z - 0.5, X + 0.7, 2.36, Z + 0.5, M.grau, 0.03); for (const b of [-1, 1]) { s.box(X - 0.6, 0.35, Z + b * 0.68 - 0.012, X + 0.6, 1.2, Z + b * 0.68 + 0.012, M.lamelle); s.sign(c.atlas.rect('achtung'), X, 1.92, Z + b * 0.505, 1.2, 0.2, b > 0 ? 0 : 2); } s.cyl('y', X - 0.4, 2.5, Z, 0.14, 0.3, M.zink, 12, true); sig(s, X + 0.55, 2.36, Z, 0); },
  scanner(p, c) { // Portal über den Bahnen: half = halbe Breite, post = Dicke der Stützen
    const s = c.chunks.own(p.x, p.z), X = p.x, Y = p.y, Z = p.z, W = p.half, m = W - p.post / 2, i = W - p.post - 0.05; for (const b of [-1, 1]) s.box(X - 0.7, Y, Z + b * m - p.post / 2, X + 0.7, Y + 2.6, Z + b * m + p.post / 2, M.blau, 0.02); s.box(X - 0.7, Y + 2.4, Z - W, X + 0.7, Y + 2.75, Z + W, M.grau, 0.02);
    for (const x of [-0.71, 0.71]) { s.box(X + x - 0.01, Y + 2.42, Z - i, X + x + 0.01, Y + 2.7, Z + i, M.dunkel); s.box(X + x - 0.02, Y + 2.38, Z - i, X + x + 0.02, Y + 2.41, Z + i, mit(M.rot, { e: 0.9, q: undefined })); } sig(s, X, Y + 2.75, Z + W - 0.15, 0);
  },
  trayLift(p, c) { const h = p.h; c.chunks.add('traylift' + h, (s) => { for (const a of [-0.55, 0.55]) for (const b of [-0.45, 0.45]) s.box(a - 0.04, 0, b - 0.04, a + 0.04, h, b + 0.04, M.alu, 0.006); s.box(-0.6, h - 0.16, -0.5, 0.6, h, 0.5, M.grau, 0.015); s.box(-0.6, 0, -0.5, 0.6, 0.35, 0.5, M.grau, 0.015); s.box(-0.5, 0.35, -0.47, 0.5, h - 0.16, -0.45, M.lamelle); for (const a of [-0.57, 0.57]) s.box(a - 0.006, 0.35, -0.42, a + 0.006, h - 0.16, 0.42, mit(M.plastikdunkel, { c: '#4a545c', q: undefined })); s.cyl('y', 0, h / 2, -0.38, 0.03, h - 0.5, M.stahl, 8); s.box(-0.32, h * 0.4, -0.3, 0.32, h * 0.4 + 0.06, 0.38, M.plastikblau); s.box(-0.2, h - 0.0, -0.2, 0.2, h + 0.3, 0.2, M.blau, 0.03); s.sign(c.atlas.rect('gefahr'), 0.3, 1.5, 0.455, 0.24, 0.24, 0); sig(s, 0.45, h, 0.35, 0); }, p.x, p.y, p.z, p.r); },
  portal(p, c) { // Depalletierer: vier Stützen, Laufträger. Der Greifer ist beweglich (visual.js)
    const s = c.chunks.own(p.x, p.z), X = p.x, Z = p.z, side = p.dir === 2; const xs = side ? [-1.7, 1.9] : [-2, 2], posts = side ? [[X - 1.7, Z - 1.3], [X + 1.9, Z - 1.3], [X - 1.7, Z + 1.3], [X + 1.9, Z + 1.3]] : [[X - 2, Z - 1.3], [X + 2, Z - 1.3], [X - 2, Z + 3.7], [X + 2, Z + 3.7]];
    for (const [a, b] of posts) { s.box(a - 0.13, 0, b - 0.13, a + 0.13, 5.4, b + 0.13, M.blau, 0.015); s.box(a - 0.2, 0, b - 0.2, a + 0.2, 0.03, b + 0.2, M.blau); s.box(a - 0.15, 0.2, b - 0.15, a + 0.15, 1.0, b + 0.15, M.warn, 0.01); }
    if (side) { for (const b of [-1.3, 1.3]) s.box(X - 3.6, 5.22, Z + b - 0.14, X + 2.05, 5.56, Z + b + 0.14, M.blau, 0.015); s.box(X - 3.6, 5.22, Z - 1.4, X - 3.35, 5.56, Z + 1.4, M.blau, 0.015); s.box(X + 1.8, 5.22, Z - 1.4, X + 2.05, 5.56, Z + 1.4, M.blau, 0.015); } else { for (const a of [-2, 2]) s.box(X + a - 0.14, 5.22, Z - 1.5, X + a + 0.14, 5.56, Z + 3.9, M.blau, 0.015); for (const b of [-1.4, 3.8]) s.box(X - 2.1, 5.22, Z + b - 0.12, X + 2.1, 5.56, Z + b + 0.12, M.blau, 0.015); }
    const f = side ? 1.45 : -1.45; s.sign(c.atlas.rect('depal'), X + (side ? 0.1 : 0), 4.9, Z + f, 2.6, 0.42, side ? 0 : 2); sig(s, posts[0][0], 5.56, posts[0][1], 0);
  },
  com(p, c) { // Kommissioniermaschine: Verkleidung, Packecke mit Lichtvorhang, Tray-Einlauf oben
    const s = c.chunks.own(p.x, p.z + 0.1), X = p.x, Z = p.z, A = c.atlas;
    for (const a of [-1, 1]) { const x0 = a < 0 ? X - 2.6 : X + 1.05, x1 = a < 0 ? X - 1.05 : X + 2.6, m = (x0 + x1) / 2; s.box(x0, 0.12, Z, x1, 4.4, Z + 2.9, M.weiss, 0.03); s.box(x0 + 0.03, 0, Z + 0.03, x1 - 0.03, 0.12, Z + 2.9, M.dunkel); s.box(x0 + 0.14, 0.4, Z - 0.012, x1 - 0.14, 2.3, Z + 0.01, M.mittel, 0.004); s.box(x0 + 0.24, 1.15, Z - 0.02, x1 - 0.24, 2.18, Z, mit(M.schwarz, { r: -0.35, q: undefined })); s.box(x0, 2.5, Z - 0.02, x1, 2.74, Z + 0.02, M.blau); s.box((a < 0 ? x1 : x0) - 0.05, 0, Z - 0.06, (a < 0 ? x1 : x0) + 0.05, 2.9, Z + 0.04, M.gelb, 0.01); for (let y = 0.3; y < 2.6; y += 0.12) s.box((a < 0 ? x1 : x0) - 0.012, y, Z - 0.068, (a < 0 ? x1 : x0) + 0.012, y + 0.03, Z - 0.06, M.schwarz); if (a > 0) { s.box(m - 0.22, 1.2, Z - 0.16, m + 0.22, 1.62, Z - 0.02, M.grau, 0.01); s.sign(A.rect('bild2'), m, 1.42, Z - 0.162, 0.38, 0.24, 2, { e: 0.16 }); estop(s, m, 1.02, Z - 0.07, 2); } else s.sign(A.rect('achtung'), m, 0.72, Z - 0.014, 1.1, 0.18, 2); }
    s.box(X - 2.6, 2.9, Z, X + 2.6, 6.2, Z + 2.9, M.weiss, 0.04); s.box(X - 2.5, 0, Z + 2.9, X + 2.5, 6.2, Z + 9.5, M.paneelgrau); s.box(X - 1.05, 0, Z + 2.84, X + 1.05, 2.9, Z + 2.9, M.schwarz); for (const y of [0.9, 1.6, 2.3]) s.box(X - 1.05, y, Z + 2.78, X + 1.05, y + 0.06, Z + 2.86, M.zink);
    s.sign(A.rect('com' + p.n), X, 5.35, Z - 0.012, 2.5, 0.78, 2, { e: 0.02 }); s.box(X - 2.35, 3.2, Z - 0.012, X + 2.35, 4.55, Z + 0.01, mit(M.schwarz, { r: -0.4, q: undefined })); for (let i = 0; i <= 4; i++) s.box(X - 2.35 + i * 1.175 - 0.03, 3.2, Z - 0.03, X - 2.35 + i * 1.175 + 0.03, 4.55, Z, M.alu); sig(s, X + 2.3, 6.2, Z + 0.4, 0);
    for (const a of [-0.78, 0.78]) s.box(X + a - 0.03, 0.62, Z + 1.0, X + a + 0.03, 2.5, Z + 2.2, M.alu, 0.01);
  },
  wrapper(p, c) { const s = c.chunks.own(p.x, p.z), X = p.x, Z = p.z; for (const a of [-1.2, 1.2]) for (const b of [-1.2, 1.2]) { s.box(X + a - 0.1, 0, Z + b - 0.1, X + a + 0.1, 3.4, Z + b + 0.1, M.orange, 0.015); s.box(X + a - 0.12, 0, Z + b - 0.12, X + a + 0.12, 0.5, Z + b + 0.12, M.warn, 0.01); } for (const b of [-1.2, 1.2]) s.box(X - 1.3, 3.2, Z + b - 0.1, X + 1.3, 3.5, Z + b + 0.1, M.orange, 0.015); for (const a of [-1.2, 1.2]) s.box(X + a - 0.1, 3.2, Z - 1.2, X + a + 0.1, 3.5, Z + 1.2, M.orange, 0.015); sig(s, X - 1.2, 3.5, Z - 1.2, 1); },
  lift(p, c) { const s = c.chunks.own(p.x, p.z), X = p.x, Z = p.z, h = p.y1 + 1.6; for (const b of [-1, 1]) { s.box(X - 0.09, 0, Z + b * 1.03 - 0.05, X + 0.09, h, Z + b * 1.03 + 0.05, M.gelb, 0.01); s.box(X - 0.03, 0.1, Z + b * 0.985 - 0.012, X + 0.03, h - 0.1, Z + b * 0.985 + 0.012, M.stahl); } s.box(X - 0.12, h, Z - 1.1, X + 0.12, h + 0.16, Z + 1.1, M.gelb, 0.015); s.box(X - 0.25, h + 0.16, Z - 0.2, X + 0.25, h + 0.5, Z + 0.2, M.blau, 0.03); s.box(X - 0.98, 0, Z - 0.98, X + 0.98, 0.004, Z - 0.9, LINER); s.box(X - 0.98, 0, Z + 0.9, X + 0.98, 0.004, Z + 0.98, LINER); },
};

// ---------------------------------------------------------------------------------------- Dach, Leuchten, Bodenmarkierung, Schilder
export function buildHall(c) {
  const ch = c.chunks, A = c.atlas, roof = (x0, z0, x1, z1, y) => { for (let x = x0; x < x1; x += 24) for (let z = z0; z < z1; z += 20) { const a = Math.min(x1, x + 24), b = Math.min(z1, z + 20), s = ch.own((x + a) / 2, (z + b) / 2); s.quad([[x, y, z], [a, y, z], [a, y, b], [x, y, b]], [[x, z], [a, z], [a, b], [x, b]].map(([u, v]) => [u, v]), M.trapez); } };
  roof(-60, -21, 60, 40, H); roof(-60, -40, -38, -21, H); roof(6, -40, 60, -21, H); roof(-38, -40, 6, -21, HR);
  const inRack = (x) => x > -38 && x < 6;
  for (let x = -54; x <= 54; x += 12) { // Binder von Norden nach Süden
    const z0 = inRack(x) ? -20.8 : -39.8; for (let z = z0; z < 39; z += 20) { const b = Math.min(39.8, z + 20), s = ch.own(x, (z + b) / 2); s.box(x - 0.11, 13.45, z, x + 0.11, 13.65, b, M.grau); s.box(x - 0.09, 12.1, z, x + 0.09, 12.28, b, M.grau); for (let q = z, k = 0; q < b - 0.5; q += 2, k++) { const e = Math.min(b, q + 2); s.beam([x, k % 2 ? 13.45 : 12.28, q], [x, k % 2 ? 12.28 : 13.45, e], 0.07, 0.07, M.grau); } }
  }
  const band = (s) => { for (let i = 0; i < 4; i++) { const x = -6 + i * 3 + 0.06; s.box(x, 0, -0.09, x + 2.88, 0.09, 0.09, M.hell, 0, 'b'); s.box(x + 0.02, -0.02, -0.075, x + 2.86, 0, 0.075, M.licht, 0, 't'); } };
  for (let z = -18.5; z < 39; z += 5.2) for (let x = -54; x <= 54; x += 12) { if (x > -20 && x < 14 && z > 15) continue; ch.add('band', band, x, 11.75, z); }
  for (let z = -37.5; z < -20; z += 5.2) for (const x of [-54, -45, 12, 24, 36, 48]) ch.add('band', band, x, 11.75, z);
  for (const z of [-36.7, -30.5, -24.3]) for (const x of [-31, -16, -1]) ch.add('band', band, x, 23.4, z);
  for (const x of [-7.8, 0, 7.8]) ch.add('band', band, x, 12.9, 28);
  for (let z = -15.9; z < 39; z += 10.4) for (let x = -48; x <= 48; x += 24) ch.own(x, z).cyl('x', x, 12.55, z, 0.05, 24, M.rot, 8);   // Sprinklerrohre
  for (const z of [-16.6, 1.6, 23]) for (let x = -48; x <= 48; x += 24) { if (z === 23 && Math.abs(x) < 20) continue; const s = ch.own(x, z); s.cyl('x', x, 10.6, z, 0.42, 24, M.zink, 14); for (let q = x - 12; q < x + 12; q += 3) s.cyl('x', q, 10.6, z, 0.45, 0.06, M.zink, 14); }
  for (let x = -36; x <= 36; x += 24) { const s = ch.own(x, 0); s.box(x - 12, 9.3, 3.2, x + 12, 9.32, 3.7, M.zink); for (const z of [3.2, 3.7]) s.box(x - 12, 9.3, z - 0.01, x + 12, 9.4, z + 0.01, M.zink); s.box(x - 12, 9.32, 3.26, x + 12, 9.37, 3.6, M.schwarz); }

  // Bodenmarkierung
  const line = (x0, z0, x1, z1, st = LINE, w = 0.1) => { const X0 = Math.min(x0, x1) - w / 2, X1 = Math.max(x0, x1) + w / 2, Z0 = Math.min(z0, z1) - w / 2, Z1 = Math.max(z0, z1) + w / 2, L = Math.max(X1 - X0, Z1 - Z0), n = Math.max(1, Math.ceil(L / 20)); for (let i = 0; i < n; i++) { const a = X1 - X0 > Z1 - Z0 ? [X0 + ((X1 - X0) * i) / n, Z0, X0 + ((X1 - X0) * (i + 1)) / n, Z1] : [X0, Z0 + ((Z1 - Z0) * i) / n, X1, Z0 + ((Z1 - Z0) * (i + 1)) / n]; ch.own((a[0] + a[2]) / 2, (a[1] + a[3]) / 2).box(a[0], 0, a[1], a[2], 0.005, a[3], st, 0, 'b'); } };
  const frame = (x0, z0, x1, z1, st, w) => { line(x0, z0, x1, z0, st, w); line(x0, z1, x1, z1, st, w); line(x0, z0, x0, z1, st, w); line(x1, z0, x1, z1, st, w); };
  frame(-30.6, -14.4, 8.6, -1.6, LINE); frame(14, -36, 26, -22, { ...LINE, c: '#d9531e' }, 0.16); frame(19, 12.5, 33, 24.5, { ...LINE, c: '#2a72bd' }, 0.16);
  line(-41, -15.6, -40.9, -15.6); line(-40, 1.8, -31.4, 1.8); line(-46.4, -39, -46.4, -18); line(-41.5, 21.9, -17, 21.9); line(-41.5, 30.6, -17, 30.6); line(14.5, 25.9, 39.5, 25.9); line(47.6, 7.6, 47.6, 23); line(41, -14, 41, 11); line(8.9, -39, 8.9, -19); line(31, -26, 41.5, -26); line(43.2, -35, 43.2, -15);
  const floorSign = (n, x, z, w, h, turn = 0) => ch.own(x, z).sign(A.rect(n), x, 0.008, z, w, h, 4, { turn, r: 0.12 });
  floorSign('siteA', 19.4, -29, 3, 3, 1); floorSign('siteB', 26.6, 18.9, 3, 3, 0); floorSign('toAR', -40, -12.4, 2.4, 1, 0); floorSign('toAU', 11.8, -15.6, 2.4, 1, 0); floorSign('toBR', -41, 12.4, 2.4, 1, 0); floorSign('toBU', 26.2, 5.6, 2.4, 1, 2); floorSign('toBR', -44.6, 26.5, 2.4, 1, 0); floorSign('toAU', -47, -15.8, 2.4, 1, 0); floorSign('toAU', 48, -12, 2.4, 1, 0); floorSign('toBL', 42.4, 15, 2.4, 1, 0);

  // Hängende Wegweiser und Hallenschilder
  const hang = (n, x, y, z, w, h, axis) => { const s = ch.own(x, z); axis === 'z' ? s.box(x - 0.03, y - h / 2 - 0.03, z - w / 2 - 0.03, x + 0.03, y + h / 2 + 0.03, z + w / 2 + 0.03, M.dunkel) : s.box(x - w / 2 - 0.03, y - h / 2 - 0.03, z - 0.03, x + w / 2 + 0.03, y + h / 2 + 0.03, z + 0.03, M.dunkel); for (const q of [-1, 1]) axis === 'z' ? s.box(x - 0.008, y + h / 2, z + q * w * 0.4 - 0.008, x + 0.008, 12.1, z + q * w * 0.4 + 0.008, M.schwarz) : s.box(x + q * w * 0.4 - 0.008, y + h / 2, z - 0.008, x + q * w * 0.4 + 0.008, 12.1, z + 0.008, M.schwarz); const [a, b] = Array.isArray(n) ? n : [n, n]; axis === 'z' ? (s.sign(A.rect(a), x - 0.036, y, z, w, h, 3), s.sign(A.rect(b), x + 0.036, y, z, w, h, 1)) : (s.sign(A.rect(a), x, y, z + 0.036, w, h, 0), s.sign(A.rect(b), x, y, z - 0.036, w, h, 2)); };
  hang(['toAL', 'toAR'], 6.4, 6, -15.6, 2.4, 1, 'z'); hang(['toBR', 'toBL'], 10.6, 6, 0.4, 2.4, 1, 'z'); hang('kreisel', -14.5, 6.4, -8, 4.4, 0.7, 'z'); hang(['toAL', 'toAR'], -44.5, 6, -7, 2.4, 1, 'z'); hang(['toBR', 'toBL'], -47, 6.2, 16.6, 2.4, 1, 'z'); hang(['toBU', 'toBU'], 36, 6, 4.4, 2.4, 1, 'z'); hang(['toAR', 'toAL'], 43, 6, -9, 2.4, 1, 'z');
  const wall = (n, x, y, z, w, h, dir, o) => ch.own(x, z).sign(A.rect(n), x, y, z, w, h, dir, o);
  wall('firma', -41.82, 9.4, 3, 11, 1.34, 1); wall('firma', 39.82, 9.4, 26, 11, 1.34, 3); wall('firma', -48, 9.2, -13.82, 9, 1.1, 0); wall('firma', 50, 9.2, 23.82, 9, 1.1, 2); wall('wareneingang', -42.18, 6.2, -6.5, 4.4, 0.7, 3); wall('warenausgang', 40.18, 6.2, -6.5, 4.4, 0.7, 1); wall('warenausgang', 39.82, 6.4, -6.5, 4.4, 0.7, 3); wall('nordgang', -46.75, 5.5, -13.82, 4, 0.64, 0); wall('traylager', -16.18, 3.6, 28, 3.6, 0.58, 3); wall('traylager', 14.18, 3.6, 28, 3.6, 0.58, 1); wall('depal', -42.18, 5.4, 26.5, 4, 0.64, 3); wall('gasse5', -16.18, 4.4, 28, 2.6, 0.8, 3); wall('gasse5', 14.18, 4.4, 28, 2.6, 0.8, 1); wall('siteB', -16.18, 6.1, 28, 1.7, 1.7, 3);
  for (const [x, z, d] of [[-46.75, -14.18, 2], [-49.2, 19.82, 2], [-41.82, -2.6, 1], [11.75, -17.82, 0], [29.82, -26.2, 3], [47.9, -13.82, 0], [40.18, 11.2, 1], [-41.82, 22.2, 1], [26.2, 8.18, 0], [39.82, 19, 3], [30.18, -26.2, 1]]) wall('ausgang', x, d % 2 ? 3.1 : 5.05, z, 0.9, 0.41, d, { e: 0.13 });
}
