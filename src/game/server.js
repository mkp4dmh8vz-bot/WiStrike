// Der Spielserver. Läuft im Browser des Hosts und in Node (Tests, Simulation).
// Er allein entscheidet über Leben, Geld, Ausrüstung, Runden, Bombe, Granaten und Bots.
// Ihre Bewegung rechnen die Mitspieler selbst und schicken dem Server ihre Lage.
import { MOVE, NET, RULES, FLAG, PLAYER, PING } from '../core/const.js';
import { WEAPONS } from '../core/weapons.js';

import { encodeStates, decodeStates, isStates } from '../engine/net/codec.js';
import { Player } from './player.js';
import { Match } from './match.js';
import { Combat } from './combat.js';
import { Bomb, inAnyBox } from './bomb.js';
import { Grenades } from './grenades.js';
import { Drops } from './drops.js';
import { Vision, updateSpotted } from './vision.js';
import { BotManager } from './bots.js';
import { Twins } from './twins.js';
import { startInventory, packInventory, makeGun, owns, removeGrenade } from './inventory.js';
import { checkBuy, pickTeam, fallDamage, TEAM_SIZE } from './rules.js';
import { PROTOCOL, cleanName, cleanChat, readFire, readThrow, num, isNum, vec, packPos } from './protocol.js';
import { FLOW, HEAR } from './tuning.js';

const TICK = MOVE.tick;
const MAX_STEPS = 12;           // so viele Schritte holt ein Aufruf höchstens nach

// Einstellungen in feste Form bringen. bots: true = beide Teams auf 5 auffüllen, Zahl = Teamgröße, false = keine
export function readOptions(o = {}, old = {}) {
  const v = { mode: 'bomb', roundsToWin: RULES.roundsToWin, bots: true, botLevel: 1, friendlyFire: false, ...old, ...o };
  return {
    mode: v.mode === 'dm' ? 'dm' : 'bomb',
    roundsToWin: Math.round(num(v.roundsToWin, 1, 30, RULES.roundsToWin)),
    bots: v.bots === true ? TEAM_SIZE : v.bots === false || v.bots == null ? 0 : Math.round(num(v.bots, 0, TEAM_SIZE, 0)),
    botLevel: Math.round(num(v.botLevel, 0, 3, 1)),
    friendlyFire: !!v.friendlyFire,
    autoStart: !!v.autoStart,     // nur für Tests: Partie beginnt auch ohne Menschen
    twins: v.twins === 'nah' ? 'nah' : 'halle',   // 'nah': Die Zwillinge schlafen beim Einstieg direkt vor dem Spieler, zum Ausprobieren
  };
}

export class GameServer {
  constructor({ mapData, world, nav = null, transport, options = {}, stats = null }) {
    this.map = mapData; this.world = world; this.nav = nav; this.net = transport; this.stats = stats;
    this.options = readOptions(options);
    this.time = Math.floor(transport.now() / TICK) * TICK;
    this.players = []; this.byId = new Map(); this.byPeer = new Map();
    this.hostPeer = null; this.closed = false;
    this.nextSnap = 0; this.nextRoster = 0; this.nextPing = 0; this.turn = 0; this.rosterDirty = false; this.scoreDirty = false;
    this.lastSpotted = '';
    this.vision = new Vision(this);
    this.combat = new Combat(this);
    this.drops = new Drops(this);
    this.grenades = new Grenades(this);
    this.bomb = new Bomb(this);
    this.match = new Match(this);
    this.bots = new BotManager(this);
    this.twins = new Twins(this);
    transport.onPeer?.((peer) => this.onPeer(peer));
    transport.onLeave?.((peer) => this.onLeave(peer));
    transport.onMessage((peer, msg, reliable) => { if (!this.closed) this.onMessage(peer, msg, reliable); });
    world.setTime(this.time);
  }

  // ================================================================ Takt

  tick() {
    if (this.closed) return;
    const now = this.net.now();
    // Der Rechner hat geschlafen oder hing: nicht alles nachspielen, sondern weitermachen
    if (now - this.time > 1) { this.skip(now - this.time - TICK); }
    for (let i = 0; i < MAX_STEPS && this.time + TICK <= now + 1e-6; i++) this.step(this.time + TICK);
    if (now >= this.nextSnap) { this.nextSnap = Math.max(now, this.nextSnap + 1 / NET.snapshotRate); this.sendSnapshot(); }
    if (this.rosterDirty && now >= this.nextRoster) { this.nextRoster = now + 0.2; this.rosterDirty = false; this.sendRoster(); }
    if (now >= this.nextPing) { this.nextPing = now + 2; this.measurePings(); }
  }
  // Zeit überspringen: alle laufenden Fristen um dieselbe Spanne verschieben
  skip(gap) {
    gap = Math.ceil(gap / TICK) * TICK;
    this.time += gap;
    if (Number.isFinite(this.match.until)) this.match.until += gap;
    this.match.start += gap;
    if (this.bomb.state === 'planted') { this.bomb.explodeAt += gap; this.bomb.beepAt += gap; }
    this.broadcast({ m: 'phase', ...this.match.info() });
    if (this.bomb.state === 'planted') this.bomb.tell('sync');
  }

  step(t) {
    this.time = t; this.turn++;
    this.world.setTime(t);
    for (const p of this.players) if (p.alive && p.human) { p.place(this.world); this.humanSteps(p); }
    this.match.update(t);
    this.updateUse(t);
    this.bots.update(t, TICK);
    this.grenades.update(t, TICK);
    this.drops.update(t, TICK);
    this.bomb.update(t);
    this.twins.update(t, TICK);
    for (const p of this.players) if (p.alive) {
      p.remember(t);
      if (p.y < this.map.bounds.min[1] - 6) this.combat.accident(p, 'fall');
    }
    if (this.turn % 8 === 0) this.updateSpotted(t);
    if (this.scoreDirty && this.turn % 16 === 0) { this.scoreDirty = false; this.broadcast({ m: 'phase', ...this.match.info() }); }
  }

  // Schritte der Menschen sind für Bots hörbar
  humanSteps(p) {
    const v = Math.hypot(p.vx, p.vz);
    if (!(p.flags & FLAG.GROUND) || p.flags & (FLAG.WALK | FLAG.CROUCH) || v < 3.4) { p.stepWay = Math.min(p.stepWay, 1.2); return; }
    p.stepWay += v * TICK;
    if (p.stepWay > 2.2) { p.stepWay = 0; this.noise(p.x, p.y, p.z, HEAR.step, 'step', p); }
  }

  updateSpotted(t) {
    updateSpotted(this, t, this.turn >> 3);
    const ids = this.players.filter((p) => p.alive && p.spottedUntil > t).map((p) => p.id), key = ids.join();
    if (key !== this.lastSpotted) { this.lastSpotted = key; this.broadcast({ m: 'spotted', ids }); }
  }

  // Ein Geräusch: Bots in Hörweite bekommen es mit
  noise(x, y, z, range, kind, by) { this.bots.noise(x, y, z, range, kind, by); }

  // ================================================================ Senden

  send(p, msg) { if (p.peer != null) this.net.send(p.peer, msg, true); }
  broadcast(msg, except = null) { if (!this.closed) this.net.broadcast(msg, true, except ?? undefined); }
  // Kurze Meldung für einen Spieler (player) oder alle (null). kind: 'info'|'gut'|'schlecht'|'bombe'
  notice(player, text, kind = 'info', time = 3) {
    const msg = { m: 'notice', text, kind, time };
    if (!player) this.broadcast(msg); else if (player.human) this.send(player, msg);
  }
  teamNotice(team, text, kind, time, exceptId = null) { for (const p of this.players) if (p.human && p.team === team && p.id !== exceptId) this.notice(p, text, kind, time); }

  sendSnapshot() {
    const list = [], t = this.time, frozen = this.match.phase === 'freeze';
    for (const p of this.players) if (p.alive && !p.waiting) list.push(p.toState(t, frozen));
    if (this.byPeer.size) this.net.broadcast(encodeStates(t, list), false);
  }
  rosterRow(p) {
    return { id: p.id, name: p.name, team: p.team, bot: p.bot, alive: p.alive, hp: p.hp, k: p.k, d: p.d, a: p.a, mvp: p.mvp, money: p.money, ping: p.ping, bomb: !!p.inv[5], w: p.weapon };
  }
  sendRoster() { this.broadcast({ m: 'roster', l: this.players.map((p) => this.rosterRow(p)) }); }
  // Ausrüstung und Geld an den Besitzer. select: diesen Platz soll er in die Hand nehmen
  sendInventory(p, select = 0) { if (p.human) this.send(p, { m: 'inv', inv: packInventory(p.inv), money: p.money, hp: p.hp, select }); }
  sendMoney(p) { if (p.human) this.send(p, { m: 'money', money: p.money }); this.rosterDirty = true; }

  measurePings() {
    for (const p of this.players) if (p.peer != null) {
      const rtt = this.net.rtt?.(p.peer) ?? 0;
      p.ping = Math.round((Number.isFinite(rtt) ? rtt : 0) * (rtt < 5 ? 1000 : 1));    // Angabe in s oder ms
    }
    if (this.byPeer.size) this.rosterDirty = true;
  }

  // Alles, was ein neuer Mitspieler wissen muss
  welcome(p) {
    const t = this.time;
    this.send(p, {
      m: 'welcome', v: PROTOCOL, id: p.id, name: p.name, host: p.peer === this.hostPeer, options: { ...this.options }, phase: this.match.info(),
      roster: this.players.map((q) => this.rosterRow(q)), bomb: this.bomb.info(),
      drops: this.drops.list.map((d) => this.drops.pack(d)),
      effects: [...this.grenades.smokes, ...this.grenades.fires].map((e) => ({ gid: e.gid, w: e.type, p: packPos(e), radius: e.radius, duration: Math.max(0.1, e.until - t) })),
      dead: this.players.filter((q) => q.team && !q.alive).map((q) => q.id), twins: this.twins.pack(),
    });
  }

  // ================================================================ Kommen und Gehen

  onPeer() { /* gewartet wird auf "hello", vorher ist der Name unbekannt */ }

  addPlayer({ name, bot = false, peer = null }) {
    let id = 1; while (this.byId.has(id)) id++;
    const p = new Player(id, { name: cleanName(name, this.players.map((q) => q.name)), bot, peer });
    this.players.push(p); this.byId.set(id, p); if (peer != null) this.byPeer.set(peer, p);
    p.money = this.match.relaxed ? RULES.maxMoney : RULES.startMoney;
    this.rosterDirty = true;
    return p;
  }
  removePlayer(p) {
    if (p.alive) { if (p.use) this.stopUse(p); this.dropAll(p); p.alive = false; }
    this.players.splice(this.players.indexOf(p), 1); this.byId.delete(p.id); if (p.peer != null) this.byPeer.delete(p.peer);
    this.rosterDirty = true;
    this.broadcast({ m: 'left', id: p.id, name: p.name, bot: p.bot });
  }
  hello(peer, msg) {
    if (this.byPeer.has(peer)) return;
    if (msg.v !== PROTOCOL) { this.net.send(peer, { m: 'full', text: 'Deine Seite ist auf einem anderen Stand als die des Gastgebers. Ladet beide die Seite neu.' }, true); return; }
    if (this.byPeer.size >= NET.maxPlayers) { this.net.send(peer, { m: 'full', text: `Der Raum ist voll, es spielen schon ${NET.maxPlayers} Leute mit. Versuch es später noch einmal.` }, true); return; }
    if (this.hostPeer === null) this.hostPeer = this.net.peers?.().includes('local') ? 'local' : peer;   // 'local' = Spieler im selben Browser
    const p = this.addPlayer({ name: msg.name, peer });
    this.welcome(p);
    this.broadcast({ m: 'joined', id: p.id, name: p.name, bot: false }, peer);
  }
  onLeave(peer) {
    const p = this.byPeer.get(peer); if (!p) return;
    this.removePlayer(p);
  }

  setTeam(p, wish) {
    const counts = { a: 0, d: 0 };
    for (const q of this.players) if (q.human && q.team) counts[q.team]++;
    const { team, moved } = pickTeam(wish, counts, { current: p.team, bots: this.options.bots > 0 });
    if (moved) this.notice(p, 'Das Team ist schon voll, du kommst auf die andere Seite', 'info', 4);
    if (team === p.team) { this.rosterDirty = true; return; }
    if (p.alive) { if (p.use) this.stopUse(p); this.dropAll(p); p.alive = false; this.broadcast({ m: 'gone', id: p.id }); }
    p.team = team; p.survived = false; p.inv = startInventory(team);
    this.bots.makeRoom(team);
    const ph = this.match.phase;
    if (this.match.relaxed || ph === 'freeze') { p.respawnAt = 0; if (ph === 'freeze') this.spawn(p); }
    else if (ph !== 'matchend') this.notice(p, 'Du steigst zur nächsten Runde ein', 'info', 4);
    this.rosterDirty = true;
    this.sendInventory(p);
  }

  // ================================================================ Einstieg

  spawnTeam(team) {
    const list = this.players.filter((p) => p.team === team), spots = shuffle([...this.map.spawns[team]]);
    list.forEach((p, i) => this.spawn(p, spots[i % spots.length], Math.floor(i / spots.length)));
  }
  // Einen Spieler in die Welt setzen. extra: verschiebt ihn, wenn mehr Spieler als Plätze da sind
  spawn(p, spot = null, extra = 0) {
    const t = this.time;
    spot ||= this.match.relaxed ? this.freeSpot(p) : this.freeTeamSpot(p);
    p.life++; p.alive = true; p.hp = PLAYER.maxHp; p.use = null; p.reloading = null; p.damageBy.clear(); p.history.length = 0;
    p.x = spot.x + extra * 0.9; p.y = spot.y; p.z = spot.z; p.vx = p.vy = p.vz = 0; p.yaw = spot.yaw; p.pitch = 0; p.crouch = 0; p.flags = FLAG.GROUND;
    p.mover = -1; p.rx = p.x; p.ry = p.y; p.rz = p.z; p.stateTime = t; p.blindUntil = 0; p.slowUntil = 0;
    p.weapon = p.inv[1]?.id || p.inv[2]?.id || 'cutter';
    p.shieldUntil = this.match.mode === 'dm' ? t + FLOW.spawnShield : 0;
    p.waiting = p.human;
    this.sendInventory(p);
    this.broadcast({ m: 'spawn', id: p.id, n: p.life, team: p.team, p: packPos(p), yaw: p.yaw, w: p.weapon });
    if (p.bot) this.bots.spawned(p);
    this.rosterDirty = true;
  }
  // Platz des eigenen Teams, an dem gerade niemand steht
  freeTeamSpot(p) {
    const free = this.map.spawns[p.team].filter((s) => !this.players.some((q) => q.alive && q !== p && Math.hypot(q.x - s.x, q.z - s.z) < 0.9));
    return pick(free.length ? free : this.map.spawns[p.team]);
  }
  // Warmspielen: weit weg von Gegnern, dabei etwas Zufall
  freeSpot(p) {
    const all = this.match.phase === 'warmup' ? this.map.spawns[p.team] : this.map.spawns.dm;
    let best = all[0], score = -1;
    for (const s of all) {
      let near = 60;
      for (const q of this.players) if (q.alive && q !== p) near = Math.min(near, Math.hypot(q.x - s.x, q.z - s.z) * (q.team === p.team ? 3 : 1));
      const v = Math.min(near, 30) + Math.random() * 14;
      if (v > score) { score = v; best = s; }
    }
    return best;
  }
  clearField() { this.drops.clear(); this.grenades.clear(); this.bomb.reset(); this.bomb.tell('reset'); this.twins.scatter(); for (const p of this.players) p.use = null; }

  // ================================================================ Kaufen und Ablegen

  canBuy(p) {
    const m = this.match;
    if (!p.alive || !p.team) return false;
    if (m.relaxed) return m.phase !== 'matchend';
    if (m.phase !== 'freeze' && !(m.phase === 'live' && this.time < m.start + RULES.buyTime)) return false;
    return inAnyBox(p, this.map.buyZones[p.team]);
  }
  buy(p, item) {
    const free = this.match.relaxed;
    const no = (reason) => { this.send(p, { m: 'buy', ok: false, item, reason }); return false; };
    if (!this.canBuy(p)) return no(p.alive && this.match.inRound && this.time >= this.match.start + RULES.buyTime ? 'time' : 'zone');
    const c = checkBuy(item, { team: p.team, money: p.money, inv: p.inv, free });
    if (!c.ok) return no(c.reason);
    p.money -= c.price;
    const w = WEAPONS[item];
    let select = 0;
    if (item === 'vest') p.inv.armor = 100;
    else if (item === 'vesthelm') { p.inv.armor = 100; p.inv.helmet = true; }
    else if (item === 'kit') p.inv.kit = true;
    else if (w.slot === 4) p.inv[4].push(item);
    else {
      if (p.inv[w.slot]) { if (free) p.inv[w.slot] = null; else this.dropGun(p, w.slot); }
      p.inv[w.slot] = makeGun(item); select = w.slot;
      if (free) { p.wish ||= {}; p.wish[w.slot] = item; }     // beim Warmspielen kommt die Wahl nach jedem Tod wieder
    }
    if (free && !w) { p.wish ||= {}; p.wish.armor = Math.max(p.wish.armor || 0, item === 'vesthelm' ? 2 : 1); }
    this.stats?.bought(p, item, c.price);
    this.send(p, { m: 'buy', ok: true, item });
    this.sendInventory(p, select);
    this.rosterDirty = true;
    return true;
  }
  // Ausrüstung aus den letzten Käufen (Aufwärmen und Warmspielen)
  wishInventory(p) {
    const inv = startInventory(p.team), w = p.wish || {};
    for (const slot of [1, 2]) if (w[slot] && (!WEAPONS[w[slot]].team || WEAPONS[w[slot]].team === p.team)) inv[slot] = makeGun(w[slot]);
    if (w.armor) { inv.armor = 100; inv.helmet = w.armor > 1; }
    return inv;
  }

  // Waffe aus dem Platz vor die Füße werfen
  dropGun(p, slot, far = false) {
    const g = p.inv[slot]; if (!g) return null;
    p.inv[slot] = null;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), v = far ? 4.2 : 1.6;
    return this.drops.add(g.id, { x: p.x, y: p.eye - 0.35, z: p.z }, { x: -s * v + p.vx * 0.6, y: far ? 2.2 : 1.2, z: -c * v + p.vz * 0.6 }, { gun: g, by: p, yaw: p.yaw });
  }
  // Taste "ablegen": was gerade in der Hand ist
  dropHeld(p, id) {
    if (!p.alive || !owns(p.inv, id)) return;
    const w = WEAPONS[id], s = Math.sin(p.yaw), c = Math.cos(p.yaw), v = { x: -s * 4.2, y: 2.2, z: -c * 4.2 };
    if (id === 'bomb') this.bomb.drop(p, v);
    else if (w.slot === 4) { removeGrenade(p.inv, id); this.drops.add(id, { x: p.x, y: p.eye - 0.35, z: p.z }, v, { by: p }); }
    else if (w.slot === 1 || w.slot === 2) this.dropGun(p, w.slot, true);
    this.sendInventory(p);
  }
  // Beim Tod fällt alles herunter: Hauptwaffe (sonst Pistole), Granaten und die Bombe
  dropAll(p) {
    if (p.inv[5]) this.bomb.drop(p);
    if (!this.match.relaxed && this.match.phase !== 'matchend') {
      if (p.inv[1]) this.dropGun(p, 1);
      if (p.inv[2] && (!p.inv[1] || !WEAPONS[p.inv[2].id].start)) this.dropGun(p, 2);
      for (const id of p.inv[4].slice(0, 3)) this.drops.add(id, { x: p.x, y: p.y + 0.8, z: p.z }, { x: Math.random() * 3 - 1.5, y: 1.5, z: Math.random() * 3 - 1.5 }, { by: null });
    }
    const empty = startInventory(p.team || 'a'); empty[1] = empty[2] = null;
    p.inv = empty;
    this.sendInventory(p);
  }

  // ================================================================ Legen und Entschärfen

  startUse(p) {
    if (p.use || !p.alive || p.waiting) return false;
    const kind = this.bomb.canPlant(p) ? 'plant' : this.bomb.canDefuse(p) ? 'defuse' : null;
    if (!kind) return false;
    const need = kind === 'plant' ? RULES.plantTime : p.inv.kit ? RULES.defuseTimeKit : RULES.defuseTime;
    p.use = { kind, start: this.time, until: this.time + need, mover: p.mover, x: p.rx, y: p.ry, z: p.rz };
    this.bomb.tell(kind === 'plant' ? 'plantstart' : 'defusestart', p);
    if (kind === 'defuse') this.noise(p.x, p.y, p.z, HEAR.reload, 'defuse', p);
    return true;
  }
  stopUse(p) {
    if (!p.use) return;
    const kind = p.use.kind; p.use = null;
    this.bomb.tell(kind === 'plant' ? 'plantstop' : 'defusestop', p);
  }
  updateUse(t) {
    for (const p of this.players) {
      const u = p.use; if (!u) continue;
      // Bewegung bricht ab. Gemessen wird relativ zum bewegten Teil, auf dem man steht.
      const moved = p.mover !== u.mover || Math.hypot(p.rx - u.x, p.rz - u.z) > 0.45 || Math.abs(p.ry - u.y) > 0.6;
      const ok = u.kind === 'plant' ? this.bomb.canPlant(p) : this.bomb.canDefuse(p);
      if (!ok || moved) { this.stopUse(p); continue; }
      if (t < u.until) continue;
      p.use = null;
      if (u.kind === 'plant') this.bomb.planted(p); else this.bomb.defused(p);
    }
  }

  // ================================================================ Nachrichten der Mitspieler

  onMessage(peer, msg) {
    if (isStates(msg)) { const p = this.byPeer.get(peer); if (p) this.onState(p, msg); return; }
    if (!msg || typeof msg !== 'object' || typeof msg.m !== 'string') return;
    if (msg.m === 'hello') { this.hello(peer, msg); return; }
    const p = this.byPeer.get(peer); if (!p) return;
    const fn = HANDLERS[msg.m];
    if (fn) fn(this, p, msg);
  }
  onState(p, buf) {
    let d; try { d = decodeStates(buf); } catch { return; }
    const s = d.states[0];
    if (!s || !p.alive || p.waiting || !(d.time > p.stateTime) || d.time > this.time + 0.5) return;
    if (![s.x, s.y, s.z, s.vx, s.vy, s.vz, s.yaw, s.pitch].every(isNum)) return;
    p.takeState(d.time, s, this.world);
  }

  // Einstellungen und Bots, nur für den Host
  admin(p, a) {
    if (p.peer !== this.hostPeer) return;
    if (a.t === 'restart') this.match.toWarmup();
    else if (a.t === 'kickbots') { this.options.bots = 0; this.bots.fill(true); }
    else if (a.t === 'addbot') { this.options.bots = Math.min(TEAM_SIZE, this.options.bots + 1); this.bots.fill(); }
    else if (a.t === 'option') {
      const old = this.options; this.options = readOptions({ [a.key]: a.value }, { ...old, bots: old.bots });
      if (a.key === 'mode' && this.options.mode !== old.mode) this.match.toWarmup();
      if (a.key === 'bots') this.bots.fill(true);
      this.broadcast({ m: 'phase', ...this.match.info() });
    }
    this.broadcast({ m: 'options', options: { ...this.options } });
  }

  dispose() {
    if (this.closed) return;
    this.broadcast({ m: 'bye', text: 'Der Gastgeber hat das Spiel beendet.' });
    this.closed = true;
  }
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Was passiert bei welcher Nachricht? (s = Server, p = Absender, m = Nachricht)
const HANDLERS = {
  team: (s, p, m) => s.setTeam(p, m.team),
  ready: (s, p, m) => { if (m.n === p.life && isNum(m.t)) { p.waiting = false; p.stateTime = Math.min(m.t, s.time); } },
  fire: (s, p, m) => { const f = readFire(m); if (f && s.combat.reported(p, f)) s.twins.shot(p, f); },
  slash: (s, p, m) => {
    s.combat.slash(p, { heavy: !!m.heavy, fast: !!m.fast, back: !!m.back, part: typeof m.part === 'string' ? m.part : 'chest', target: s.byId.get(m.id) });
    if (p.lastSlash === s.time) s.twins.slash(p);         // Hieb wurde angenommen
  },
  select: (s, p, m) => { if (p.alive && owns(p.inv, m.w)) { p.weapon = m.w; s.broadcast({ m: 'select', id: p.id, w: m.w }, p.peer); if (p.use && m.w !== 'bomb') s.stopUse(p); } },
  reload: (s, p, m) => reloadStep(s, p, m),
  throw: (s, p, m) => {
    const g = readThrow(m);
    if (!g || !p.alive || p.waiting || !s.match.fighting || Math.floor(g.gid / 100000) !== p.id || !p.inv[4].includes(g.weapon)) return;
    if (Math.hypot(g.o.x - p.x, g.o.y - p.eye, g.o.z - p.z) > 3.5) return;
    removeGrenade(p.inv, g.weapon); p.shieldUntil = 0;
    s.grenades.throw(p, g.weapon, g.gid, g.o, g.v, g.t ?? s.time);
  },
  use: (s, p, m) => { if (m.on) s.startUse(p); else s.stopUse(p); },
  pickup: (s, p, m) => s.drops.swap(p, m.id),
  drop: (s, p, m) => s.dropHeld(p, m.w),
  buy: (s, p, m) => { if (typeof m.item === 'string') s.buy(p, m.item); },
  crush: (s, p) => { if (!p.waiting) s.combat.accident(p, 'crush'); },
  fall: (s, p, m) => { if (!p.waiting) { s.combat.accident(p, 'fall', fallDamage(num(m.speed, 0, 100, 0))); s.noise(p.x, p.y, p.z, HEAR.land, 'land', p); } },
  blind: (s, p, m) => { p.blindUntil = s.time + num(m.time, 0, 6, 0); },
  chat: (s, p, m) => {
    const text = cleanChat(m.text), t = s.time;
    if (!text || t - (p.chatAt || -9) < 0.4) return;          // höchstens gut zwei Zeilen je Sekunde
    p.chatAt = t;
    const out = { m: 'chat', id: p.id, name: p.name, team: p.team, text, teamOnly: !!m.team };
    if (m.team) { for (const q of s.players) if (q.human && q.team === p.team) s.send(q, out); } else s.broadcast(out);
  },
  // Ping auf der Karte: geht nur an das eigene Team
  ping: (s, p, m) => {
    const v = vec(m.p), t = s.time, { min, max } = s.map.bounds;
    if (!v || !p.team || t - (p.pingAt ?? -9) < PING.gap * 0.7) return;
    p.pingAt = t;
    const out = { m: 'ping', id: p.id, p: packPos({ x: num(v.x, min[0], max[0]), y: num(v.y, min[1], max[1]), z: num(v.z, min[2], max[2]) }) };
    for (const q of s.players) if (q.human && q.team === p.team) s.send(q, out);
  },
  admin: (s, p, m) => s.admin(p, m),
};

// Nachladen: Der Client führt es vor, der Server zählt mit und achtet auf die Zeit.
function reloadStep(s, p, m) {
  if (!p.alive) return;
  const gun = [p.inv[1], p.inv[2]].find((g) => g && g.uid === m.uid); if (!gun) return;
  const w = WEAPONS[gun.id], r = w.reload, t = s.time;
  if (m.phase === 'start') {
    p.reloading = { uid: gun.uid, start: t, shells: 0 };
    s.broadcast({ m: 'reload', id: p.id, w: gun.id, phase: 'start', shells: num(m.shells, 0, 20, 0) }, p.peer);
    s.noise(p.x, p.y, p.z, HEAR.reload, 'reload', p);
  } else if (m.phase === 'cancel') { p.reloading = null; s.broadcast({ m: 'reload', id: p.id, w: gun.id, phase: 'cancel' }, p.peer); }
  else if (p.reloading?.uid === gun.uid && m.phase === 'magin' && !r.perShell) {
    if (t - p.reloading.start < r.time * r.magIn - 0.35) return;      // zu schnell
    const n = Math.min(w.mag - gun.mag, gun.reserve); gun.mag += n; gun.reserve -= n; p.reloading = null;
  } else if (p.reloading?.uid === gun.uid && m.phase === 'shell' && r.perShell) {
    const k = ++p.reloading.shells;
    if (t - p.reloading.start < r.begin + r.time * k - 0.35 || gun.reserve <= 0 || gun.mag >= w.mag) return;
    gun.mag++; gun.reserve--;
  }
}
