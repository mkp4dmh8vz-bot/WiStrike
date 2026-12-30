// Baukasten der Map. Jede Funktion setzt ein Bauteil und liefert zwei Dinge auf einmal:
// Kollisionsquader für die Engine und einen Eintrag in der Stückliste (parts), aus dem visual.js das Bild baut.
// Achse 'x' heißt: das Teil läuft von Westen nach Osten. Achse 'z': von Norden nach Süden.
import { LOADS, PALLET_H } from './loads.js';

export const RH = 0.45;     // Oberkante der Palettenfördertechnik
export const STAGE = 4.2;   // Oberkante der Bühne
export const H = 14;        // Hallenhöhe
export const HR = 24;       // Höhe über dem Hochregallager

export function createKit() {
  const colliders = [], parts = [], movers = [], emitters = [], occluders = [];

  const box = (min, max, mat, extra) => { const c = { min, max, mat, ...extra }; colliders.push(c); return c; };
  const part = (t, data) => { const p = { t, ...data }; parts.push(p); return p; };
  // Quader entlang einer Achse: a..b = Verlauf, c = Mitte quer dazu, w = Breite quer dazu
  const run = (axis, a, b, c, w, y0, y1) => (axis === 'x'
    ? [[a, y0, c - w / 2], [b, y1, c + w / 2]] : [[c - w / 2, y0, a], [c + w / 2, y1, b]]);

  // Nur für die Lichtberechnung: Körper, die Schatten werfen, aber keine Kollision haben
  const shade = (min, max) => occluders.push({ min, max });

  // ---------------------------------------------------------------- Gebäude

  // Wand mit Öffnungen. holes: [{ a, b, y0, y1, kind }] entlang des Verlaufs
  function wall(axis, at, from, to, o = {}) {
    const { y0 = 0, y1 = H, thick = 0.3, mat = 'concrete', holes = [], style = 'panel', ...rest } = o;
    const cuts = [...new Set([from, to, ...holes.flatMap((h) => [h.a, h.b])])].sort((p, q) => p - q);
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i], b = cuts[i + 1], m = (a + b) / 2;
      let y = y0;
      for (const h of holes.filter((k) => k.a < m && k.b > m).sort((p, q) => (p.y0 ?? 0) - (q.y0 ?? 0))) {
        const h0 = h.y0 ?? 0;
        if (h0 > y + 0.01) box(...run(axis, a, b, at, thick, y, h0), mat);
        y = Math.max(y, h.y1);
      }
      if (y < y1 - 0.01) box(...run(axis, a, b, at, thick, y, y1), mat);
    }
    return part('wall', { axis, at, from, to, y0, y1, thick, mat, style, holes, ...rest });
  }

  // Unsichtbare Wand nur für Spieler
  const clip = (min, max) => box(min, max, 'concrete', { clip: true, solid: true, sight: false, tag: 'clip' });
  // Nicht begehbarer Hohlraum: voll gefüllt, damit niemand hineingerät
  const fill = (min, max) => box(min, max, 'concrete', { tag: 'fill' });

  // Schutzzaun mit Lücken. gaps: [[a, b], …]
  function fence(axis, at, from, to, o = {}) {
    const { y = 0, h = 2.2, gaps = [], style = 'zaun' } = o;
    let a = from;
    for (const [g0, g1] of [...gaps, [to, to]]) {
      if (g0 - a > 0.05) {
        box(...run(axis, a, g0, at, 0.06, y, y + h), 'mesh', { sight: false });
        part('fence', { axis, at, from: a, to: g0, y, h, style });
      }
      a = g1;
    }
  }

  // Geländer: hält Spieler, lässt Kugeln durch
  function railing(axis, at, from, to, y, gaps = []) {
    let a = from;
    for (const [g0, g1] of [...gaps, [to, to]]) {
      if (g0 - a > 0.05) {
        box(...run(axis, a, g0, at, 0.06, y, y + 1.1), 'mesh', { sight: false });
        part('railing', { axis, at, from: a, to: g0, y });
      }
      a = g1;
    }
  }

  // Treppe. Für die Füße ist sie ein glatter Keil, das Bild zeigt Stufen.
  // dir = Richtung, in der es nach oben geht. rails: 'both' | 'none' | -1 | 1 (Seite quer zur Laufrichtung)
  function stairs(axis, dir, from, to, c, w, y0, y1, rails = 'both') {
    box(...run(axis, from, to, c, w, y0, y1), 'grating', { ramp: { axis, dir }, sight: true, bullet: 0.5 });
    const n = Math.max(3, Math.round((to - from) / 1.05));
    for (const side of [-1, 1]) {
      if (rails === 'none' || (typeof rails === 'number' && rails !== side)) continue;
      const at = c + side * (w / 2 - 0.03);
      for (let i = 0; i < n; i++) {
        const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n;
        const lo = dir > 0 ? i / n : 1 - (i + 1) / n;
        box(...run(axis, a, b, at, 0.06, y0 + (y1 - y0) * lo, y0 + (y1 - y0) * (lo + 1 / n) + 1.0), 'mesh', { sight: false });
      }
    }
    part('stairs', { axis, dir, from, to, c, w, y0, y1, rails });
  }

  // Bühnenboden aus Gitterrost
  function deck(x0, z0, x1, z1, y, o = {}) {
    box([x0, y - 0.15, z0], [x1, y, z1], 'grating');
    part('deck', { x0, z0, x1, z1, y, ...o });
  }

  // Hallenstütze mit gelb-schwarzem Anfahrschutz
  function column(x, z, y1 = H, o = {}) {
    const { y0 = 0, w = 0.4, guard = true } = o;
    box([x - w / 2, y0, z - w / 2], [x + w / 2, y1, z + w / 2], 'metal');
    if (guard) box([x - 0.32, y0, z - 0.32], [x + 0.32, y0 + 1.1, z + 0.32], 'metal');
    part('column', { x, z, y0, y1, w, guard });
  }

  // ---------------------------------------------------------------- Fördertechnik

  // Förderstrecke. kind: 'roller' (Rollen), 'chain' (Ketten), 'belt' (Gurt), 'tray' (Tray-Bahn, hoch)
  function conv(kind, axis, at, from, to, dir, speed, o = {}) {
    const w = o.w ?? { roller: 1.1, chain: 1.4, belt: 1.4, tray: 0.8 }[kind];
    const y0 = o.y0 ?? 0, y1 = o.y1 ?? y0 + (kind === 'tray' ? 0.85 : RH);
    const mat = kind === 'belt' || kind === 'tray' ? 'rubber' : 'roller';
    const v = dir * speed;
    box(...run(axis, from, to, at, w, y0, y1), mat, v ? { conveyor: axis === 'x' ? [v, 0, 0] : [0, 0, v] } : {});
    return part('conv', { kind, axis, at, from, to, dir, speed, w, y0, y1, legs: o.legs ?? true, ...o });
  }

  // Eckumsetzer: Rollen und Ketten übereinander, die Palette wechselt die Richtung
  function corner(x, z, out, speed, o = {}) {
    const wx = o.wx ?? 1.5, wz = o.wz ?? 1.1;
    box([x - wx / 2, 0, z - wz / 2], [x + wx / 2, RH, z + wz / 2], 'roller', { conveyor: [out[0] * speed, 0, out[1] * speed] });
    part('corner', { x, z, wx, wz, out, speed });
  }

  // ---------------------------------------------------------------- Ware

  // Kollisionsquader einer Palette mit Ladung, Mitte unten im Ursprung. r = 1: lange Seite zeigt nach Norden/Süden
  function palletBoxes(load, r = 0) {
    const L = LOADS[load], a = r % 2 ? 0.4 : 0.6, b = r % 2 ? 0.6 : 0.4;
    const out = [{ min: [-a, 0, -b], max: [a, L.kind === 'stapel' ? L.h : PALLET_H, b], mat: 'wood' }];
    if (L.kind === 'baum') for (const [w, y0, y1] of L.tiers) out.push({ min: [-w, y0, -w], max: [w, y1, w], mat: L.mat });
    else if (L.kind !== 'stapel' && L.kind !== 'leer') out.push({ min: [-a + 0.01, PALLET_H, -b + 0.01], max: [a - 0.01, L.h, b - 0.01], mat: L.mat });
    return out;
  }
  function pallet(x, z, load, r = 0, y = 0) {
    for (const b of palletBoxes(load, r)) {
      box([b.min[0] + x, b.min[1] + y, b.min[2] + z], [b.max[0] + x, b.max[1] + y, b.max[2] + z], b.mat);
    }
    part('pallet', { x, y, z, r, load });
  }

  // Rollcontainer: Gitterwagen auf Rollen, 0,72 x 0,81 x 1,65 m
  function rollcage(x, z, load = 'voll', r = 0, y = 0) {
    const a = r % 2 ? 0.405 : 0.36, b = r % 2 ? 0.36 : 0.405;
    box([x - a, y, z - b], [x + a, y + 1.65, z + b], load === 'leer' ? 'mesh' : 'cardboard', load === 'leer' ? { sight: false } : {});
    part('rollcage', { x, y, z, r, load });
  }

  // ---------------------------------------------------------------- Geräte

  // Schaltschrankreihe. r = Blickrichtung der Türen: 0 Süden, 1 Osten, 2 Norden, 3 Westen
  function cabinets(x, z, r, n, o = {}) {
    const w = n * 0.8, d = 0.5, h = o.h ?? 2.1, y = o.y ?? 0;
    const a = r % 2 ? d / 2 : w / 2, b = r % 2 ? w / 2 : d / 2;
    box([x - a, y, z - b], [x + a, y + h, z + b], 'sheet', { bullet: 0.3 });
    part('cabinets', { x, y, z, r, n, h });
  }

  // Beliebige Maschine oder Kulisse: Kollision als Quader, Optik über den Namen
  function prop(name, x, y, z, r, boxes, extra = {}) {
    for (const [min, max, mat, ex] of boxes) box([min[0] + x, min[1] + y, min[2] + z], [max[0] + x, max[1] + y, max[2] + z], mat, ex);
    return part(name, { x, y, z, r, ...extra });
  }

  // Lkw-Auflieger, am Tor angedockt. side -1 = Westwand, 1 = Ostwand. Innen 13,6 x 2,5 x 2,7 m
  function trailer(side, wallX, z, o = {}) {
    const x0 = wallX, x1 = wallX + side * 13.9, a = Math.min(x0, x1), b = Math.max(x0, x1);
    box([a, -0.3, z - 1.35], [b, 0, z + 1.35], 'wood');
    box([a, 0, z - 1.35], [b, 2.8, z - 1.25], 'sheet');
    box([a, 0, z + 1.25], [b, 2.8, z + 1.35], 'sheet');
    box([a, 2.7, z - 1.35], [b, 2.9, z + 1.35], 'sheet');
    box([x1 - 0.1, 0, z - 1.35], [x1 + 0.1, 2.8, z + 1.35], 'sheet');
    part('trailer', { side, x: wallX, z, ...o });
  }

  return { colliders, parts, movers, emitters, occluders, box, part, run, shade, wall, clip, fill, fence, railing, stairs, deck, column,
    conv, corner, pallet, palletBoxes, rollcage, cabinets, prop, trailer };
}
