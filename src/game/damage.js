// Treffer und Schaden. Reine Rechenfunktionen, sie laufen beim Schützen (Client) und beim Server gleich.
import { SURFACE, HIT_PART } from '../core/const.js';
import { WEAPONS } from '../core/weapons.js';
import { rayPlayer } from '../core/hitbox.js';
import { GUN, PENETRATION } from './tuning.js';

// ------------------------------------------------------------------ Schaden eines Treffers

// Schaden ohne Weste: Grundwert, Entfernung, Trefferzone, Durchschuss (wall = Anteil, der noch übrig ist)
export function rawDamage(weapon, dist, part, wall = 1) {
  const w = WEAPONS[weapon];
  return w.dmg * Math.pow(w.falloff ?? 1, dist / 12.7) * (HIT_PART[part]?.mul ?? 1) * wall;
}

// Die Weste lässt den Anteil "pen" durch. Vom Rest zehrt die Hälfte an der Weste.
// Reicht die Weste nicht mehr, geht der Überschuss an die Gesundheit.
export function throughArmor(dmg, pen, armor) {
  if (!(armor > 0)) return { hp: dmg, armor: 0 };
  let hp = dmg * pen, loss = (dmg - hp) * 0.5;
  if (loss > armor) { loss = armor; hp = dmg - armor * 2; }
  return { hp, armor: loss };
}

// Schützt die Ausrüstung diese Stelle? Der Helm zählt nur zusammen mit einer Weste, die noch hält.
export function isArmored(part, armor, helmet) {
  const need = HIT_PART[part]?.armor;
  return armor > 0 && (need === 'vest' || (need === 'helmet' && helmet));
}

// Kompletter Kugelschaden in ganzen Punkten: { hp, armor }
export function bulletDamage({ weapon, dist, part, armor = 0, helmet = false, wall = 1 }) {
  const raw = rawDamage(weapon, dist, part, wall);
  const r = isArmored(part, armor, helmet) ? throughArmor(raw, WEAPONS[weapon].pen, armor) : { hp: raw, armor: 0 };
  return { hp: Math.max(1, Math.floor(r.hp)), armor: Math.ceil(r.armor) };
}

// Messer: erster Hieb stark, schnelle Folgehiebe schwächer, von hinten tödlich
export function knifeDamage({ weapon = 'cutter', heavy, fast, back, armor = 0 }) {
  const w = WEAPONS[weapon];
  const raw = back ? w.dmgBack : heavy ? w.dmgHeavy : fast ? w.dmgFast : w.dmg;
  const r = throughArmor(raw, w.pen, armor);
  return { hp: Math.floor(r.hp), armor: Math.ceil(r.armor) };
}

// Trifft der Stich den Rücken? Beide schauen dann ungefähr in dieselbe Richtung.
export function isBackstab(attackerYaw, victimYaw) {
  return Math.cos(attackerYaw - victimYaw) > 0.5;
}

// Explosion: in der Mitte voll, nach außen weich abfallend, am Rand praktisch null
export function blastDamage(weapon, dist, armor = 0) {
  const w = WEAPONS[weapon];
  if (dist > w.radius) return { hp: 0, armor: 0 };
  const sigma = w.radius / 3;
  const r = throughArmor(w.dmg * Math.exp((-dist * dist) / (2 * sigma * sigma)), w.pen ?? 1, w.pen != null ? armor : 0);
  return { hp: Math.floor(r.hp), armor: Math.ceil(r.armor) };
}

// ------------------------------------------------------------------ Flug einer Kugel

const byDist = (a, b) => a.dist - b.dist;

// Verfolgt eine Kugel durch die Welt und durch Spieler.
// targets = [{ id, x, y, z, yaw, pitch, crouch }] (nur die, die getroffen werden dürfen)
// Ergebnis: { hits: [{ id, part, dist, x,y,z, wall, walls }], impacts: [{ x,y,z, nx,ny,nz, mat, moverId, exit }], end }
//   wall = Anteil des Schadens nach allen Durchschüssen, walls = Zahl der durchschlagenen Wände
export function traceBullet(world, o, d, weapon, targets) {
  const cls = WEAPONS[weapon].cls;
  const solids = world.raycastAll(o, d, GUN.maxRange, 'bullet');
  const bodies = [];
  for (const s of targets) {
    const r = rayPlayer(o, d, s, GUN.maxRange);
    if (r) bodies.push({ id: s.id, part: r.part, dist: r.dist });
  }
  if (bodies.length > 1) bodies.sort(byDist);
  const hits = [], impacts = [];
  const P = (k) => ({ x: o.x + d.x * k, y: o.y + d.y * k, z: o.z + d.z * k });
  let power = 1, budget = PENETRATION[cls] ?? 0, walls = 0, b = 0, end = GUN.maxRange;
  // Körper, die vor der Entfernung "limit" liegen
  const takeBodies = (limit) => {
    while (b < bodies.length && bodies[b].dist < limit) {
      const h = bodies[b++];
      hits.push({ ...h, ...P(h.dist), wall: power, walls });
      power *= SURFACE.flesh.bullet;
    }
  };
  for (const s of solids) {
    takeBodies(s.dist);
    const pass = s.bullet ?? SURFACE[s.mat]?.bullet ?? 0;
    if (pass >= 1) continue;                      // Zaun: die Kugel fliegt einfach durch
    impacts.push({ x: s.x, y: s.y, z: s.z, nx: s.nx, ny: s.ny, nz: s.nz, mat: s.mat, moverId: s.moverId ?? -1, exit: false });
    const thick = Math.max(0, (s.exitDist ?? Infinity) - s.dist);
    if (!(pass > 0) || !(thick <= budget) || power * pass < 0.08) { power = 0; end = s.dist; break; }
    budget -= thick; power *= pass; walls++;
    const q = P(s.exitDist);
    impacts.push({ ...q, nx: d.x, ny: d.y, nz: d.z, mat: s.mat, moverId: s.moverId ?? -1, exit: true });
  }
  if (power > 0) takeBodies(Infinity);
  return { hits, impacts, end };
}

// Wie viel Schaden kommt auf dem Weg von o bis zum Abstand dist noch an? 0 = Wand dazwischen.
export function powerUntil(world, o, d, dist, weapon) {
  let power = 1, budget = PENETRATION[WEAPONS[weapon].cls] ?? 0, walls = 0;
  for (const s of world.raycastAll(o, d, dist, 'bullet')) {
    if (s.dist >= dist) break;
    const pass = s.bullet ?? SURFACE[s.mat]?.bullet ?? 0;
    if (pass >= 1) continue;
    const thick = Math.max(0, (s.exitDist ?? Infinity) - s.dist);
    if (!(pass > 0) || !(thick <= budget)) return { power: 0, walls };
    budget -= thick; power *= pass; walls++;
  }
  return { power, walls };
}

// Schneidet die Strecke a-b eine Rauchwolke? smokes = [{ x, y, z, radius }]
export function throughSmoke(a, b, smokes) {
  if (!smokes.length) return false;
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l2 = dx * dx + dy * dy + dz * dz || 1e-9;
  for (const s of smokes) {
    let k = ((s.x - a.x) * dx + (s.y - a.y) * dy + (s.z - a.z) * dz) / l2;
    k = k < 0 ? 0 : k > 1 ? 1 : k;
    const ex = a.x + dx * k - s.x, ey = a.y + dy * k - s.y, ez = a.z + dz * k - s.z;
    const r = s.radius * 0.86;                    // am Rand ist der Rauch dünn
    if (ex * ex + ey * ey + ez * ez < r * r) return true;
  }
  return false;
}
