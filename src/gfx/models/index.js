// Eingang zu allen Modellen und Effekten. Vertrag: docs/ARCHITEKTUR.md, Abschnitt 6.
import * as THREE from 'three';
import { WEAPONS, WEAPON_LIST } from '../../core/weapons.js';
import { loadShared } from './material.js';
import { loadWeapon, loadGLB, asset, nodes } from './loader.js';
import { ViewModel } from './viewmodel.js';
import { Character, loadCharacters } from './character.js';
import { Twin, loadTwins } from './twin.js';
import { Effects } from './effects.js';

const FIRST = ['cutter', 'kp9', 'wp45'];                                       // Startwaffen, vor dem Spielbeginn fertig
const ORDER = [...FIRST, 'he', 'flash', 'smoke', 'fire', 'bomb', 'kr762', 'wr556', 'rolli10', 'hochregal338'];

export async function loadModels({ gfx, onProgress } = {}) {
  const jobs = []; let done = 0;
  const step = (p) => { jobs.push(p); p.then(() => { done++; onProgress?.(done / jobs.length); }); return p; };
  const world = {}, info = {};
  await loadShared();
  const shared = { gfx, view: null };                                          // Ich-Sicht und Effekte teilen sich die Mündung
  for (const id of WEAPON_LIST) step(loadWeapon(id, 'world').then((w) => {
    world[id] = w; const n = nodes(w), m = n.muzzle?.position || { x: 0, y: 0.05, z: -0.2 };
    const p = (k, d) => (n[k] ? { x: n[k].position.x, y: n[k].position.y, z: n[k].position.z } : d);
    info[id] = { muzzle: { x: m.x, y: m.y, z: m.z }, gripL: p('gripL', { x: 0, y: 0, z: -0.02 }), eject: p('eject', { x: 0.02, y: 0.05, z: -0.05 }) };
  }).catch((e) => { console.warn('Waffe fehlt:', id, e.message); world[id] = new THREE.Group(); info[id] = { muzzle: { x: 0, y: 0.05, z: -0.2 }, gripL: { x: 0, y: 0, z: -0.02 }, eject: { x: 0, y: 0.05, z: 0 } }; }));
  for (const id of FIRST) step(loadWeapon(id, 'view').catch(() => null));
  const arms = step(loadGLB(asset('models/characters/arms.glb')).catch((e) => { console.warn('Arme fehlen', e.message); return null; }));
  const chars = step(loadCharacters().catch((e) => { console.warn('Figuren fehlen', e.message); return null; }));
  await Promise.all(jobs);
  const armsGltf = await arms; await chars;

  // Rest im Hintergrund, eine Waffe nach der anderen
  (async () => { for (const id of new Set([...ORDER, ...WEAPON_LIST])) { try { await loadWeapon(id, 'view'); } catch { /* fehlt noch */ } await new Promise((r) => setTimeout(r, 30)); } })();
  let twins = 'lädt'; loadTwins().then(() => { twins = 'da'; }).catch((e) => { twins = 'fehlt'; console.warn('Zwillinge fehlen', e.message); });

  const models = {
    worldWeapon(id) { const g = new THREE.Group(); g.name = id; if (world[id]) g.add(world[id].clone()); return g; },
    muzzle: (id) => ({ ...(info[id] || info.kp9).muzzle }),
    info: (id) => info[id] || info.kp9,                                        // zusätzlich: Griffpunkte für die Figuren
    icon: (id) => asset(`icons/${id === 'helm' ? 'vesthelm' : id}.webp`),
    killIcon: (id) => asset(`icons/kill/${id}.webp`),
    createCharacter: (team) => new Character(team, models),
    createTwin: (i) => (twins === 'da' ? new Twin(i, models) : twins === 'lädt' ? null : undefined),   // null: lädt noch, undefined: fehlt
    createViewModel: () => { const v = new ViewModel({ gfx, arms: armsGltf, models }); shared.view = v; return v; },
    createEffects: ({ world: w } = {}) => new Effects({ gfx, world: w, shared, models }),
    weapons: WEAPONS,
  };
  return models;
}
