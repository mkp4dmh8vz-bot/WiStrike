// Wegnetz aus der echten Map erzeugen:  node tools/engine/build-nav.mjs [--test]
// Schreibt assets/nav.json und prüft, ob alle Startpunkte die Bombenplätze erreichen. --test nimmt die Testhalle und schreibt nichts.
import { writeFile } from 'node:fs/promises';
import { World } from '../../src/engine/world.js';
import { buildNav, navFromJSON } from '../../src/engine/nav.js';

const test = process.argv.includes('--test');
const map = test ? (await import('../../src/map/testmap.js')).createTestMap() : (await import('../../src/map/data.js')).createMap();
const world = new World(map);
let t = performance.now();
const nav = buildNav(world), json = JSON.stringify(nav);
console.log(`${map.name}: ${map.colliders.length} Quader, ${map.movers.length} Mover, ${nav.count} Knoten, ${nav.linkTo.length} Sprünge, ${(json.length / 1024).toFixed(0)} KB, gebaut in ${((performance.now() - t) / 1000).toFixed(1)} s`);
t = performance.now(); const copy = navFromJSON(json); console.log(`Laden: ${(performance.now() - t).toFixed(0)} ms`);

let bad = 0;
const len = (p, from) => { let l = 0, a = from; for (const q of p) { l += Math.hypot(q.x - a.x, q.y - a.y, q.z - a.z); a = q; } return l; };
for (const [team, list] of Object.entries(map.spawns)) list.forEach((s, i) => {
  const hit = world.overlapBox([s.x - 0.4, s.y, s.z - 0.4], [s.x + 0.4, s.y + 1.83, s.z + 0.4]);
  if (hit) { bad++; console.log(`Startpunkt ${team}[${i}] (${s.x}, ${s.y}, ${s.z}) steckt in ${hit.mat} ${JSON.stringify(hit.min)}..${JSON.stringify(hit.max)}`); }
  for (const site of map.sites) {
    const [x, y, z] = site.center, p = copy.path(s, { x, y, z });
    if (!p) { bad++; console.log(`Kein Weg von ${team}[${i}] zu Platz ${site.id}`); } else if (i === 0) console.log(`${team} -> ${site.id}: ${len(p, s).toFixed(1)} m, ${(len(p, s) / 6.35).toFixed(1)} s, ${p.length} Punkte`);
  }
});
console.log(bad ? `${bad} Auffälligkeiten` : 'Alles erreichbar');
if (!test) { await writeFile(new URL('../../assets/nav.json', import.meta.url), json); console.log('assets/nav.json geschrieben'); }
