// Ein Mensch spielt über Client und Server: schießen, sterben, zuschauen, legen, entschärfen, Warmspielen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../../src/core/const.js';
import { yawTo, pitchTo } from '../../src/core/mathx.js';
import { World } from '../../src/engine/world.js';
import { buildNav } from '../../src/engine/nav.js';
import { createTestMap } from '../../src/map/testmap.js';
import { setup } from './helpers.mjs';

const mapData = createTestMap(), nav = buildNav(new World(mapData), {});
const freeze = (g) => { for (const p of g.server.bots.list) p.brain.act = () => {}; };       // Bots stehen still
const until = (g, f, max = 60) => { for (let i = 0; i < max * 10 && !f(); i++) g.run(0.1); assert.ok(f(), 'Zustand kam nicht: ' + f); };
const aimAt = (g, q, up = 1.3) => { const c = g.client.camera, to = { x: q.x, y: q.y + up, z: q.z }; g.client.me.yaw = yawTo(c, to); g.client.me.pitch = pitchTo(c, to); };
// Figur an einen Ort setzen, im Client und im Server
const place = (g, x, y, z) => { Object.assign(g.client.me.motor, { x, y, z, vx: 0, vy: 0, vz: 0 }); g.run(0.3); };

test('Runde: Start, Kauf, Abschuss, Rundenende, Geld', () => {
  const g = setup({ mapData, nav, options: { bots: 1, roundsToWin: 3 } });
  g.run(0.2); g.client.cmd.join('d'); freeze(g);
  until(g, () => g.client.view.phase === 'freeze'); freeze(g);
  const v = g.client.view; g.run(0.3);
  assert.equal(v.me.money, RULES.startMoney); assert.equal(v.round, 1); assert.equal(v.players.length, 2); assert.ok(v.me.canBuy);
  g.client.cmd.buy('vest'); g.run(0.3); assert.equal(v.me.armor, 100); assert.equal(v.me.money, 150);
  g.input.hold('forward'); const x = g.client.camera.x; g.run(1); g.input.hold('forward', false); assert.ok(Math.abs(g.client.camera.x - x) < 0.01, 'Kaufphase: keine Bewegung');
  until(g, () => v.phase === 'live');
  const bot = g.server.bots.list[0];
  bot.motor.x = 15; bot.motor.z = -4; bot.takeMotor(g.server.world); place(g, 20, 0, -4);
  g.run(0.5);
  for (let i = 0; i < 6 && bot.alive; i++) { aimAt(g, bot); g.input.press('fire'); g.run(0.4); }
  assert.ok(!bot.alive, 'Bot getroffen'); assert.deepEqual(g.server.combat.rejected, {});
  assert.ok(g.events('hitmarker').some((e) => e.kill)); assert.equal(g.events('kill').at(-1).attacker, g.client.id);
  until(g, () => v.phase === 'end'); assert.equal(v.winner, 'd'); assert.equal(v.reason, 'elimination'); assert.equal(v.score.d, 1); assert.equal(v.mvp.id, g.client.id);
  assert.equal(v.me.money, 150 + 300 + RULES.winElimination);
  until(g, () => v.phase === 'freeze' && v.round === 2); assert.equal(v.me.armor, 100, 'Überlebende behalten ihre Ausrüstung');
});

test('Tod, Kamera, Zuschauen', () => {
  const g = setup({ mapData, nav, options: { bots: 2 } });
  g.run(0.2); g.client.cmd.join('a'); until(g, () => g.client.view.phase === 'live'); freeze(g);
  const mate = g.server.bots.list.find((p) => p.team === 'a'), foe = g.server.bots.list.find((p) => p.team === 'd'), p = g.me();
  g.server.combat.kill(p, { by: foe, weapon: 'wp45', part: 'head', head: true, dir: { x: 1, y: 0, z: 0 } });
  g.run(0.5); assert.equal(g.client.view.me.alive, false); assert.equal(g.client.camera.firstPerson, false);
  assert.ok(g.client.entities.players.some((e) => e.id === g.client.id && !e.alive), 'eigene Figur liegt sichtbar da');
  g.run(2.5); assert.equal(g.client.camera.firstPerson, true); assert.equal(g.client.camera.bodyId, mate.id); assert.equal(g.client.view.spectate.id, mate.id);
  assert.ok(!g.client.entities.players.some((e) => e.id === mate.id), 'beobachtete Figur wird nicht gezeichnet');
});

test('Sprengsatz: legen, Piepen, Explosion', () => {
  const g = setup({ mapData, nav, options: { bots: 1 } });
  g.run(0.2); g.client.cmd.join('a'); until(g, () => g.client.view.phase === 'live'); freeze(g);
  const v = g.client.view; assert.equal(v.me.hasBomb, true); assert.equal(v.me.slots[5], true);
  place(g, 9.5, 0, -7); assert.equal(v.me.site, 'A'); assert.match(v.me.hint, /legen/);
  g.input.hold('use'); g.run(1.5); assert.equal(v.me.progress.kind, 'plant'); assert.ok(v.me.progress.value > 0.4);
  g.input.hold('forward'); g.run(0.2); g.input.hold('forward', false); g.input.hold('use', false); g.run(0.2); assert.equal(v.me.progress, null, 'Bewegung bricht ab'); assert.equal(v.phase, 'live');
  g.input.hold('use'); g.run(RULES.plantTime + 0.4); g.input.hold('use', false);
  assert.equal(v.phase, 'planted'); assert.equal(v.bomb.state, 'planted'); assert.equal(v.bomb.site, 'A'); assert.equal(v.me.hasBomb, false); assert.equal(g.client.entities.bomb.visible, true);
  place(g, -20, 0, -4); g.run(38); const beeps = g.events('bomb').filter((e) => e.state === 'beep').length; assert.ok(beeps > 45, `${beeps} Pieptöne`);
  until(g, () => v.phase === 'end', 5); assert.equal(v.reason, 'bomb'); assert.equal(v.winner, 'a'); assert.ok(g.events('bomb').some((e) => e.state === 'explode'));
});

test('Entschärfen durch einen Menschen und durch einen Bot', () => {
  for (const human of [true, false]) {
    const g = setup({ mapData, nav, options: { bots: 2 } });
    g.run(0.2); g.client.cmd.join(human ? 'd' : 'a'); until(g, () => g.client.view.phase === 'live');
    const s = g.server, a = s.players.find((p) => p.team === 'a' && p.inv[5]) || s.players.find((p) => p.team === 'a');
    freeze(g);
    if (!a.inv[5]) a.inv[5] = true;
    Object.assign(a, { x: 9.5, y: 0, z: -7 }); s.bomb.carrier = a.id; s.bomb.planted(a);
    for (const p of s.players) if (p.team === 'a') s.combat.kill(p, { weapon: 'fall' });
    if (human) { g.client.me.inv.kit = g.me().inv.kit = true; place(g, 9.5, 0, -6.4); g.input.hold('use'); g.run(1); assert.equal(g.client.view.me.progress.kind, 'defuse'); g.run(4.6); }
    else { for (const p of s.bots.list) delete p.brain.act; until(g, () => g.client.view.phase !== 'planted', 39); }
    until(g, () => g.client.view.phase === 'end', 2); assert.equal(g.client.view.reason, 'defuse'); assert.equal(g.client.view.winner, 'd');
  }
});

test('Warmspielen: Wiedereinstieg, freies Kaufen, Punkte', () => {
  const g = setup({ mapData, nav, options: { mode: 'dm', bots: 3, botLevel: 2 } });
  g.run(0.2); g.client.cmd.join('a'); until(g, () => g.client.view.phase === 'live');
  g.client.cmd.buy('kr762'); g.run(0.5); assert.equal(g.client.view.me.slots[1], 'kr762');
  g.server.combat.kill(g.me(), { weapon: 'fall' }); g.run(0.3); assert.equal(g.client.view.me.alive, false);
  g.run(RULES.dmRespawn + 0.5); assert.equal(g.client.view.me.alive, true); assert.equal(g.client.view.me.slots[1], 'kr762', 'Wahl bleibt nach dem Tod erhalten');
  g.run(40); assert.ok(g.client.view.score.a + g.client.view.score.d > 0);
});

test('Host geht, Raum voll, Host-Befehle', () => {
  const g = setup({ mapData, nav, options: { bots: true } });
  g.run(0.2); g.client.cmd.join('a'); g.run(1); assert.equal(g.client.view.players.length, 10);
  g.client.cmd.admin({ t: 'option', key: 'botLevel', value: 3 }); g.run(0.2); assert.equal(g.server.options.botLevel, 3); assert.equal(g.client.view.options.botLevel, 3);
  g.client.cmd.admin({ t: 'option', key: 'bots', value: false }); g.run(0.5); assert.equal(g.client.view.players.length, 1);
  g.client.cmd.chat('  Hallo\u0007 Halle  '); g.run(0.2); assert.equal(g.events('chat').at(-1).text, 'Hallo Halle');
  g.server.dispose(); g.run(0.1); assert.equal(g.client.view.connected, false); assert.match(g.events('notice').at(-1).text, /Gastgeber/);
});
