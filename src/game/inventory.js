// Was ein Spieler bei sich trägt.
//
// Aufbau: { 1: Hauptwaffe, 2: Pistole, 3: Messer, 4: [Granaten], 5: hat Bombe, armor, helmet, kit }
// Eine Schusswaffe ist { id, uid, mag, reserve }. Jede einzelne Waffe hat eine eigene Nummer (uid),
// damit Server und Mitspieler immer über dieselbe Waffe reden, auch wenn sie den Besitzer wechselt.
import { WEAPONS, LOADOUT } from '../core/weapons.js';

let nextUid = 1;

export function makeGun(id, mag, reserve) {
  const w = WEAPONS[id];
  return { id, uid: nextUid++, mag: mag ?? w.mag, reserve: reserve ?? w.reserve };
}

// Startausrüstung: Messer und Pistole des Teams
export function startInventory(team) {
  const inv = { 1: null, 2: null, 3: { id: 'cutter' }, 4: [], 5: false, armor: 0, helmet: false, kit: false };
  for (const id of LOADOUT[team] || LOADOUT.a) {
    const slot = WEAPONS[id].slot;
    if (slot === 1 || slot === 2) inv[slot] = makeGun(id);
  }
  return inv;
}

// Neue Runde für Überlebende: Magazine und Reserve wieder voll.
// Die Waffen bekommen neue Nummern, daran erkennt der Client, dass die Munition vom Server kommt.
export function refill(inv) {
  for (const slot of [1, 2]) if (inv[slot]) inv[slot] = makeGun(inv[slot].id);
  inv[5] = false;
  return inv;
}

// Waffe im Platz: liefert die Kennung oder null
export function idInSlot(inv, slot) {
  if (slot === 3) return 'cutter';
  if (slot === 4) return inv[4][0] || null;
  if (slot === 5) return inv[5] ? 'bomb' : null;
  return inv[slot]?.id || null;
}
export function owns(inv, id) {
  const w = WEAPONS[id];
  if (!w) return false;
  if (w.slot === 3) return true;
  if (w.slot === 4) return inv[4].includes(id);
  if (w.slot === 5) return inv[5];
  return inv[w.slot]?.id === id;
}
// Beste verfügbare Schusswaffe, sonst das Messer
export const bestSlot = (inv) => (inv[1] ? 1 : inv[2] ? 2 : 3);

export function removeGrenade(inv, id) {
  const i = inv[4].indexOf(id);
  if (i < 0) return false;
  inv[4].splice(i, 1);
  return true;
}

// Für die Übertragung: eine Kopie, damit niemand versehentlich das Original ändert
const copyGun = (g) => (g ? { id: g.id, uid: g.uid, mag: g.mag, reserve: g.reserve } : null);
export function packInventory(inv) {
  return { 1: copyGun(inv[1]), 2: copyGun(inv[2]), 3: { id: 'cutter' }, 4: [...inv[4]], 5: !!inv[5],
    armor: Math.ceil(inv.armor), helmet: !!inv.helmet, kit: !!inv.kit };
}

// Stand vom Server übernehmen. Für eine Waffe, die der Client schon hat, gilt sein eigener Zähler:
// Er weiß als Erster von seinen Schüssen, die Nachricht vom Server ist da schon wieder etwas alt.
export function mergeInventory(mine, fresh) {
  for (const slot of [1, 2]) {
    const a = mine[slot], b = fresh[slot];
    if (!a || !b || a.uid !== b.uid) mine[slot] = copyGun(b);
  }
  mine[3] = { id: 'cutter' };
  mine[4] = [...fresh[4]];
  mine[5] = fresh[5]; mine.armor = fresh.armor; mine.helmet = fresh.helmet; mine.kit = fresh.kit;
  return mine;
}
