// Spielregeln als reine Rechenfunktionen: Geld, Kaufen, Siegbedingungen, Seitenwechsel.
// Hier wird nichts gespeichert und nichts verschickt, deshalb lässt sich jede Regel einzeln testen.
import { RULES, MOVE, PLAYER } from '../core/const.js';
import { WEAPONS, GEAR } from '../core/weapons.js';
import { clamp } from '../core/mathx.js';

export const otherTeam = (team) => (team === 'a' ? 'd' : 'a');

// ------------------------------------------------------------------ Runden

// Runden bis zum Seitenwechsel: Bei 7 Siegen sind es höchstens 13 Runden, gewechselt wird nach 6.
export const halfLength = (roundsToWin) => Math.max(1, roundsToWin - 1);
// Muss vor dieser Runde (gezählt ab 1) die Seite gewechselt werden?
export const isSideSwitch = (round, roundsToWin) => roundsToWin > 1 && round === halfLength(roundsToWin) + 1;

// Ist die Runde entschieden? Liefert { winner, reason } oder null.
// Reihenfolge ist wichtig: Eine Explosion zählt immer, danach das Entschärfen, dann die Überlebenden.
export function roundResult({ aliveA, aliveD, planted, defused, exploded, timeUp }) {
  if (exploded) return { winner: 'a', reason: 'bomb' };
  if (defused) return { winner: 'd', reason: 'defuse' };
  // Liegt die Bombe, gewinnen die Angreifer erst, wenn kein Verteidiger mehr entschärfen kann.
  if (planted) return aliveD === 0 ? { winner: 'a', reason: 'elimination' } : null;
  if (aliveA === 0) return { winner: 'd', reason: 'elimination' };
  if (aliveD === 0) return { winner: 'a', reason: 'elimination' };
  if (timeUp) return { winner: 'd', reason: 'time' };
  return null;
}

// ------------------------------------------------------------------ Geld

export const addMoney = (money, amount) => clamp(money + amount, 0, RULES.maxMoney);

// Trostgeld nach verlorener Runde. streak = Niederlagen in Folge, die letzte mitgezählt.
export const lossBonus = (streak) =>
  Math.min(RULES.lossMax, RULES.lossBase + RULES.lossStep * Math.max(0, streak - 1));

// Geld am Rundenende für einen Spieler des Teams "team"
export function roundIncome({ team, winner, reason, lossStreak, planted }) {
  if (team === winner) return reason === 'bomb' || reason === 'defuse' ? RULES.winBomb : RULES.winElimination;
  let money = lossBonus(lossStreak);
  if (team === 'a' && planted) money += RULES.plantTeamBonus; // Bombe lag, trotzdem verloren
  return money;
}

// Prämie für einen Abschuss mit dieser Waffe
export const killReward = (weapon) => WEAPONS[weapon]?.reward ?? 0;

// ------------------------------------------------------------------ Kaufen

export const itemInfo = (item) => WEAPONS[item] || GEAR[item] || null;

// Preis für diesen Spieler. Wer schon eine volle Weste trägt, zahlt für den Helm nur den Aufpreis.
export function priceFor(item, inv) {
  if (item === 'vesthelm' && inv && inv.armor >= 100 && !inv.helmet) return GEAR.vesthelm.price - GEAR.vest.price;
  return itemInfo(item)?.price ?? 0;
}

// Darf der Spieler das kaufen? Liefert { ok, price, reason }.
// Gründe: 'team', 'owned', 'full', 'money' (die Texte dazu stehen im Kaufmenü)
export const MAX_GRENADES = 4;
export function checkBuy(item, { team, money, inv, free = false }) {
  const info = itemInfo(item);
  if (!info || info.cls === 'bomb' || info.cls === 'knife') return { ok: false, price: 0, reason: 'unknown' };
  if (info.team && info.team !== team) return { ok: false, price: 0, reason: 'team' };
  const price = free ? 0 : priceFor(item, inv);
  const no = (reason) => ({ ok: false, price, reason });
  if (item === 'vest' && inv.armor >= 100) return no('owned');
  if (item === 'vesthelm' && inv.armor >= 100 && inv.helmet) return no('owned');
  if (item === 'kit' && inv.kit) return no('owned');
  if (info.cls === 'grenade') {
    const same = inv[4].filter((id) => id === item).length;
    if (same >= info.max || inv[4].length >= MAX_GRENADES) return no('full');
  } else if (info.slot && inv[info.slot]?.id === item) return no('owned');
  if (money < price) return no('money');
  return { ok: true, price, reason: null };
}

// ------------------------------------------------------------------ Unfälle

// Fallschaden: bis safeFall nichts, ab deadlyFall tödlich, dazwischen gleichmäßig mehr
export function fallDamage(speed) {
  if (!(speed > MOVE.safeFall)) return 0;
  return Math.round(clamp((speed - MOVE.safeFall) / (MOVE.deadlyFall - MOVE.safeFall), 0, 1) * PLAYER.maxHp);
}

// ------------------------------------------------------------------ Bester Spieler der Runde

// players: [{ id, team, roundKills, roundDamage }], hero = Spieler, der gelegt oder entschärft hat
export function pickMvp({ players, winner, reason, hero }) {
  if ((reason === 'bomb' || reason === 'defuse') && hero != null) {
    const h = players.find((p) => p.id === hero && p.team === winner);
    if (h) return { id: h.id, why: reason };
  }
  let best = null;
  for (const p of players) {
    if (p.team !== winner) continue;
    if (!best || p.roundKills > best.roundKills || (p.roundKills === best.roundKills && p.roundDamage > best.roundDamage)) best = p;
  }
  return best ? { id: best.id, why: 'kills' } : null;
}

// ------------------------------------------------------------------ Teams

// Wohin mit einem neuen Spieler? counts = Menschen je Team, current = bisheriges Team.
// Füllen Bots auf (bots = true), darf jeder frei wählen, auch alle zusammen auf eine Seite.
// Ohne Bots gleicht der Server aus: höchstens ein Spieler Unterschied.
export const TEAM_SIZE = 5;
export function pickTeam(wish, counts, { current = null, bots = true, random = Math.random } = {}) {
  const n = { a: counts.a, d: counts.d };
  if (current) n[current]--;
  if (wish !== 'a' && wish !== 'd') {
    const team = n.a === n.d ? current || (random() < 0.5 ? 'a' : 'd') : n.a < n.d ? 'a' : 'd';
    return { team, moved: false };
  }
  const other = otherTeam(wish);
  const full = n[wish] >= TEAM_SIZE && n[other] < TEAM_SIZE;
  const uneven = !bots && n[wish] + 1 - n[other] > 1;
  return full || uneven ? { team: other, moved: true } : { team: wish, moved: false };
}
