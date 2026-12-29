// Prüft die Modelldateien ohne Browser: alles vorhanden, Knoten da, Größen und Dreiecke im Rahmen.   node tests/models/models.test.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import assert from 'node:assert';
import { WEAPONS, WEAPON_LIST, GEAR } from '../../src/core/weapons.js'; import { PALETTE } from '../../src/gfx/models/palette.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), A = path.join(root, 'assets'), size = (f) => fs.statSync(path.join(A, f)).size;
const json = (f) => { const b = fs.readFileSync(path.join(A, f)); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); }, tris = (j) => j.meshes.reduce((s, m) => s + m.primitives.reduce((t, p) => t + j.accessors[p.indices].count / 3, 0), 0);
let total = 0; for (const d of ['models/weapons', 'models/characters', 'icons', 'icons/kill']) for (const f of fs.readdirSync(path.join(A, d))) { const s = fs.statSync(path.join(A, d, f)); if (s.isFile()) total += s.size; }
for (const id of WEAPON_LIST) {
  const v = json(`models/weapons/${id}.glb`), w = json(`models/weapons/${id}_w.glb`), n = new Set(v.nodes.map((k) => k.name)), W = WEAPONS[id]; for (const k of ['muzzle', 'eject', 'gripR', 'gripL']) assert(n.has(k), `${id}: Knoten ${k} fehlt`);
  if (W.reload && !W.reload.perShell) assert(n.has('mag'), `${id}: mag fehlt`); if (W.cls === 'pistol') assert(n.has('slide'), `${id}: slide fehlt`); if (W.pump) assert(n.has('pump'), `${id}: pump fehlt`); if (['rifle', 'smg', 'sniper'].includes(W.cls)) assert(n.has('bolt') && n.has('trigger'), `${id}: bolt oder trigger fehlt`);
  assert(tris(v) <= 12000, `${id}: ${tris(v)} Dreiecke`); assert(tris(w) <= 4000, `${id} Welt: ${tris(w)}`); assert(size(`models/weapons/${id}.webp`) > 500); assert(size(`icons/${id}.webp`) > 300); assert(size(`icons/kill/${id}.webp`) > 100);
}
for (const id of Object.keys(GEAR)) assert(size(`icons/${id}.webp`) > 300); for (const k of ['head', 'wall', 'smoke', 'blind', 'crush', 'fall']) assert(size(`icons/kill/${k}.webp`) > 100);
const grips = JSON.parse(fs.readFileSync(path.join(A, 'models/weapons/grips.json'))); for (const id of WEAPON_LIST) assert(grips[id]?.R?.f.length === 16, `${id}: Griff fehlt`);
for (const t of ['a', 'd']) { const j = json(`models/characters/char_${t}.glb`), k = tris(j) - 638; assert(k > 6000 && k <= 12200, `Figur ${t}: ${k}`); } assert(new Set(PALETTE.map((p) => p.name)).size === PALETTE.length); assert(total < 9e6, 'zu groß');
console.log(`Modelle in Ordnung, zusammen ${(total / 1e6).toFixed(2)} MB`);
