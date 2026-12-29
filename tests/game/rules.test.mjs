// Regeln, Geld, Schaden, Rückstoß und Protokoll. Aufruf: node --test "tests/game/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../../src/core/const.js';
import { WEAPONS } from '../../src/core/weapons.js';
import { roundResult, roundIncome, lossBonus, isSideSwitch, checkBuy, priceFor, fallDamage, pickTeam, addMoney } from '../../src/game/rules.js';
import { startInventory, makeGun } from '../../src/game/inventory.js';
import { bulletDamage, knifeDamage, blastDamage } from '../../src/game/damage.js';
import { recoilPattern, Recoil, spreadOf } from '../../src/game/recoil.js';
import { cleanName, cleanChat, readFire, RateGuard } from '../../src/game/protocol.js';
import { beepGap } from '../../src/game/bomb.js';
import { Hands } from '../../src/game/hands.js';

const state = (o) => ({ aliveA: 3, aliveD: 3, planted: false, defused: false, exploded: false, timeUp: false, ...o });

test('Siegbedingungen', () => {
  assert.equal(roundResult(state()), null);
  assert.deepEqual(roundResult(state({ aliveA: 0 })), { winner: 'd', reason: 'elimination' });
  assert.deepEqual(roundResult(state({ aliveD: 0 })), { winner: 'a', reason: 'elimination' });
  assert.deepEqual(roundResult(state({ timeUp: true })), { winner: 'd', reason: 'time' });
  assert.equal(roundResult(state({ aliveA: 0, planted: true })), null, 'Bombe liegt: Runde läuft weiter');
  assert.deepEqual(roundResult(state({ aliveD: 0, planted: true })), { winner: 'a', reason: 'elimination' });
  assert.deepEqual(roundResult(state({ planted: true, defused: true, aliveA: 0 })), { winner: 'd', reason: 'defuse' });
  assert.deepEqual(roundResult(state({ planted: true, exploded: true, aliveD: 0, aliveA: 0 })), { winner: 'a', reason: 'bomb' });
});

test('Geld: Sieg, Verlustserie, Bombenbonus, Grenzen', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(lossBonus), [1400, 1900, 2400, 2900, 3400, 3400]);
  assert.equal(roundIncome({ team: 'a', winner: 'a', reason: 'bomb' }), RULES.winBomb);
  assert.equal(roundIncome({ team: 'd', winner: 'd', reason: 'time' }), RULES.winElimination);
  assert.equal(roundIncome({ team: 'a', winner: 'd', reason: 'defuse', lossStreak: 1, planted: true }), 1400 + 800);
  assert.equal(roundIncome({ team: 'd', winner: 'a', reason: 'bomb', lossStreak: 2, planted: true }), 1900);
  assert.equal(addMoney(15900, 3250), 16000); assert.equal(addMoney(100, -300), 0);
});

test('Seitenwechsel nach der Hälfte', () => {
  const rounds = []; for (let r = 1; r <= 13; r++) if (isSideSwitch(r, 7)) rounds.push(r);
  assert.deepEqual(rounds, [7]);
});

test('Kaufen', () => {
  const inv = startInventory('d'), me = { team: 'd', money: 3000, inv };
  assert.equal(checkBuy('kr762', me).reason, 'team');
  assert.equal(checkBuy('wr556', me).ok, true);
  assert.equal(checkBuy('hochregal338', me).reason, 'money');
  inv[1] = makeGun('wr556'); assert.equal(checkBuy('wr556', me).reason, 'owned');
  inv[4] = ['flash', 'flash']; assert.equal(checkBuy('flash', me).reason, 'full');
  inv.armor = 100; assert.equal(priceFor('vesthelm', inv), 350); assert.equal(checkBuy('vest', me).reason, 'owned');
});

test('Team wählen: mit Bots frei, ohne Bots ausgeglichen', () => {
  assert.equal(pickTeam('a', { a: 2, d: 0 }, { bots: true }).team, 'a');
  assert.deepEqual(pickTeam('a', { a: 1, d: 0 }, { bots: false }), { team: 'd', moved: true });
  assert.equal(pickTeam('auto', { a: 1, d: 0 }).team, 'd');
  assert.equal(pickTeam('a', { a: 5, d: 2 }).team, 'd');
});

test('Schaden: nachgerechnete Werte', () => {
  // KR-762: 36 * 4 (Kopf) = 144, mit Helm * 0,775 = 111
  assert.equal(bulletDamage({ weapon: 'kr762', dist: 0, part: 'head' }).hp, 144);
  assert.equal(bulletDamage({ weapon: 'kr762', dist: 0, part: 'head', armor: 100, helmet: true }).hp, 111);
  // WR-556: 33 * 4 * 0,7 = 92, tötet also nicht durch den Helm
  assert.equal(bulletDamage({ weapon: 'wr556', dist: 0, part: 'head', armor: 100, helmet: true }).hp, 92);
  // Brust mit Weste: 36 * 0,775 = 27,9 und halber Rest an der Weste: 4,05
  assert.deepEqual(bulletDamage({ weapon: 'kr762', dist: 0, part: 'chest', armor: 100 }), { hp: 27, armor: 5 });
  // Beine ohne Westenschutz: 36 * 0,75 = 27; Entfernung: 36 * 0,98^(25,4 / 12,7) = 34,5
  assert.equal(bulletDamage({ weapon: 'kr762', dist: 0, part: 'legs', armor: 100 }).hp, 27);
  assert.equal(bulletDamage({ weapon: 'kr762', dist: 25.4, part: 'chest' }).hp, 34);
  assert.equal(bulletDamage({ weapon: 'kr762', dist: 0, part: 'chest', wall: 0.5 }).hp, 18);
  assert.ok(bulletDamage({ weapon: 'hochregal338', dist: 20, part: 'chest', armor: 100 }).hp >= 100, 'Scharfschützengewehr tötet mit einem Brusttreffer');
  assert.ok(knifeDamage({ back: true, armor: 100 }).hp >= 100); assert.ok(knifeDamage({ heavy: true }).hp < 100);
  assert.ok(blastDamage('he', 0).hp >= 90 && blastDamage('he', 9).hp === 0 && blastDamage('he', 2).hp > blastDamage('he', 5).hp);
  assert.equal(fallDamage(10), 0); assert.equal(fallDamage(26), 100); assert.ok(fallDamage(20) > 30 && fallDamage(20) < 70);
});

test('Rückstoß: fest, erster Schuss genau, Erholung', () => {
  for (const w of Object.values(WEAPONS)) if (w.recoil) { const p = recoilPattern(w.id); assert.deepEqual(p[0], { up: 0, side: 0 }); assert.ok(p[1].up > 0); assert.equal(recoilPattern(w.id), p); }
  const r = new Recoil(); r.setWeapon('kr762');
  for (let i = 0; i < 10; i++) r.shot(i * 0.1);
  assert.ok(r.up > 6 && r.up < 12);
  for (let t = 0.9; t < 2; t += 1 / 64) r.update(t, 1 / 64);
  assert.equal(r.heat, 0); assert.equal(r.up, 0);
  assert.ok(spreadOf('kr762', {}) < 0.15 && spreadOf('kr762', { move: 1 }) > 4 && spreadOf('kr762', { air: 1 }) > 8);
});

test('Feuerrate, Nachladen, Einzelladen', () => {
  const inv = startInventory('a'); inv[1] = makeGun('kr762');
  const got = []; let t = 0; const h = new Hands({ inv, emit: (k, d) => got.push([k, d.phase]) });
  const run = (s, f = {}) => { for (let i = Math.round(s * 60); i > 0; i--) { t += 1 / 60; h.update(t, 1 / 60, { fire: false, yaw: 0, pitch: 0, ...f }, { speed: 0, maxSpeed: 5, onGround: true, crouch: 0 }); } };
  run(1.05); run(2, { fire: true });
  const n = got.filter((g) => g[0] === 'fire').length; assert.ok(Math.abs(n - 20) <= 1, `600 je Minute, gezählt ${n} in 2 s`);
  run(2); assert.equal(inv[1].mag, 30 - n); run(0.02, { reload: true }); run(2.6); assert.equal(inv[1].mag, 30); assert.equal(inv[1].reserve, 90 - n);
});

test('Protokoll: Namen, Chat, falsche Meldungen', () => {
  assert.equal(cleanName('  Rolf\u202e\u0000  der   Große  '), 'Rolf der Große'); assert.equal(cleanName(''), 'Gast'); assert.equal(cleanName(null), 'Gast');
  assert.equal(cleanName('Ralf', ['ralf']), 'Ralf 2'); assert.ok([...cleanName('x'.repeat(99))].length <= 16); assert.ok(cleanChat('a'.repeat(500)).length <= 120);
  const ok = { uid: 1, w: 'kr762', t: 1, o: [0, 1, 0], d: [[0, 0, -1]], h: [[2, 'head', 5, 0]] };
  assert.equal(readFire(ok).hits.length, 1);
  for (const bad of [{ w: 'bomb' }, { o: [NaN, 0, 0] }, { d: [] }, { d: [[0, 0, 0]] }, { d: [[0, 0, 1], [0, 0, 1]] }, { h: [[1, 2, 3, 4]] }, { uid: 'x' }]) assert.equal(readFire({ ...ok, ...bad }), null);
  const g = new RateGuard(); let passed = 0; for (let i = 0; i < 100; i++) if (g.allow('kr762', i * 0.01)) passed++;
  assert.ok(passed < 20, `100 Schüsse in 1 s gemeldet, ${passed} angenommen`);
});

test('Piepen wird schneller', () => { assert.ok(beepGap(40) > beepGap(20) && beepGap(20) > beepGap(5) && beepGap(0) >= 0.1); });
