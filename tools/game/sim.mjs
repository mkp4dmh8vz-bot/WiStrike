// Spielt Bot-Partien im Zeitraffer und gibt eine Statistik aus.
//   node tools/game/sim.mjs [--map test|echt] [--runden 20] [--stufe 1] [--siege 7] [--saat 1] [--dm] [--still]
// Gleiche Saat = gleiche Partie, so lässt sich ein Fehler genau wiederholen.
// Lange Läufe bitte über tools/heavy.sh starten.
import { existsSync, readFileSync } from 'node:fs';
import { World } from '../../src/engine/world.js';
import { buildNav, navFromJSON } from '../../src/engine/nav.js';
import { GameServer } from '../../src/game/server.js';
import { rng } from '../../src/core/mathx.js';
import { clockedLoopback } from '../../tests/game/helpers.mjs';

const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const which = opt('map', 'test'), wanted = +opt('runden', 20), level = +opt('stufe', 1), wins = +opt('siege', 7), quiet = args.includes('--still'), dm = args.includes('--dm');
Math.random = rng(+opt('saat', 1));
const file = (p) => new URL('../../' + p, import.meta.url);
const mapData = which === 'test' ? (await import(file('src/map/testmap.js'))).createTestMap() : (await import(file('src/map/data.js'))).createMap();

const world = new World(mapData), t0 = performance.now();
const nav = which !== 'test' && existsSync(file('assets/nav.json')) ? navFromJSON(JSON.parse(readFileSync(file('assets/nav.json'), 'utf8'))) : buildNav(world, {});
if (!quiet) console.log(`Map ${mapData.name}, Wegnetz in ${(performance.now() - t0).toFixed(0)} ms bereit`);

// Zähler, die der Server während der Partie füllt
const S = { shots: {}, kills: {}, head: 0, wall: 0, team: 0, accidents: {}, dmg: {}, budget: {}, money: { a: [], d: [] }, bought: {}, grenades: {} };
const add = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
const stats = {
  shot: (p, w) => add(S.shots, w), damage: (by, q, w, n) => add(S.dmg, w, n), bought: (p, i) => add(S.bought, i), grenade: (p, w) => add(S.grenades, w), budget: (t, b) => add(S.budget, t + ':' + b),
  kill: (by, q, w, { head, wall }) => { if (!by) add(S.accidents, w); else { add(S.kills, w); if (head) S.head++; if (wall) S.wall++; if (by.team === q.team) S.team++; } },
};
const net = clockedLoopback();
net.client.close();                                          // niemand hört zu, das spart Zeit
const server = new GameServer({ mapData, world, nav, transport: net.host, stats, options: { bots: 5, botLevel: level, roundsToWin: wins, autoStart: true, mode: dm ? 'dm' : 'bomb' } });

const rounds = []; let lastRound = null, cost = 0, ticks = 0, worst = 0, sim = 0, matches = 0, end = dm ? 180 : wanted * 220, freezeMoney = 0;
const cpu = performance.now();
while (rounds.length < wanted && sim < end) {
  net.clock.t += 1 / 64; sim += 1 / 64;
  const a = performance.now(); server.tick(1 / 64); const d = performance.now() - a;
  cost += d; ticks++; if (d > worst) worst = d;
  const m = server.match, h = m.history.at(-1);
  if (h && h !== lastRound) { lastRound = h; rounds.push({ ...h, alive: { a: server.players.filter((p) => p.team === 'a' && p.alive).length, d: server.players.filter((p) => p.team === 'd' && p.alive).length } }); if (!quiet) process.stdout.write(h.winner === 'a' ? 'A' : 'D'); }
  if (m.phase === 'freeze' && freezeMoney !== m.start) { freezeMoney = m.start; for (const t of ['a', 'd']) { const l = server.players.filter((p) => p.team === t); S.money[t].push(Math.round(l.reduce((s, p) => s + p.money, 0) / l.length)); } }
  if (m.phase === 'matchend' && matches >= 0 && server._mt !== m.start) { server._mt = m.start; matches++; }
}
const n = rounds.length || 1, pct = (x) => `${((100 * x) / n).toFixed(0)} %`, count = (f) => rounds.filter(f).length;
const times = rounds.map((r) => r.time).sort((a, b) => a - b), mid = (q) => times[Math.floor((times.length - 1) * q)]?.toFixed(0);
const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ') || 'keine';
console.log(`\n${rounds.length} Runden, ${matches} Spiele beendet, Stufe ${level}, ${(sim / 60).toFixed(0)} Spielminuten in ${((performance.now() - cpu) / 1000).toFixed(0)} s gerechnet`);
console.log(`Siege: Angreifer ${count((r) => r.winner === 'a')} (${pct(count((r) => r.winner === 'a'))}), Verteidiger ${count((r) => r.winner === 'd')}`);
console.log(`Gründe: ausgeschaltet ${count((r) => r.reason === 'elimination')}, Explosion ${count((r) => r.reason === 'bomb')}, entschärft ${count((r) => r.reason === 'defuse')}, Zeit ${count((r) => r.reason === 'time')}, Bombe gelegt ${count((r) => r.planted)} (${pct(count((r) => r.planted))})`);
console.log(`Dauer: kürzeste ${mid(0)} s, Viertel ${mid(0.25)} s, Mitte ${mid(0.5)} s, Dreiviertel ${mid(0.75)} s, längste ${mid(1)} s`);
console.log(`Abschüsse: ${top(S.kills)} | Kopf ${S.head}, durch Wand ${S.wall}, eigenes Team ${S.team}`);
console.log(`Schüsse: ${top(S.shots)}`);
console.log(`Unfälle: ${top(S.accidents)}`);
console.log(`Einkauf: ${top(S.bought)}\nTeambudget: ${top(S.budget)}`);
console.log(`Geld je Kopf vor dem Kauf, Angreifer: ${S.money.a.slice(0, 26).join(' ')}\n                       Verteidiger: ${S.money.d.slice(0, 26).join(' ')}`);
console.log(`Hängende Bots (versetzt): ${server.bots.hung.length}`);
for (const h of server.bots.hung.slice(0, 12)) console.log(`   bei ${h.x.toFixed(1)}, ${h.y.toFixed(1)}, ${h.z.toFixed(1)} auf dem Weg nach ${h.to ? `${h.to.x.toFixed(1)}, ${h.to.y.toFixed(1)}, ${h.to.z.toFixed(1)}` : '?'}`);
console.log(`Rechenzeit je Takt: Mittel ${(cost / ticks).toFixed(3)} ms, schlechtester ${worst.toFixed(1)} ms`);
