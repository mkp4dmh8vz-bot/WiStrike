// Der Spielclient: eigene Bewegung und Waffe, Anzeige der anderen, Kamera, Daten für HUD, Sound und Effekte.
// Läuft im Browser jedes Mitspielers, auch beim Host. Schnittstelle: docs/ARCHITEKTUR.md, Abschnitt 8 und 9.
import { MOVE, NET, RULES, FLAG, PLAYER, PING } from '../core/const.js';
import { WEAPONS, weaponIndex } from '../core/weapons.js';
import { clamp, lerp, lerpAngle, wrapAngle, damp, dirFrom, yawTo, fovV } from '../core/mathx.js';
import { rayPlayer } from '../core/hitbox.js';
import { createMotor, stepMotor } from '../engine/motor.js';
import { encodeStates, decodeStates, isStates } from '../engine/net/codec.js';
import { Hands } from './hands.js';
import { Remotes } from './remotes.js';
import { TwinsView } from './twins-view.js';
import { Flight, throwVelocity, throwOrigin } from './flight.js';
import { startInventory, mergeInventory, idInSlot, owns } from './inventory.js';
import { traceBullet, isBackstab } from './damage.js';
import { flashStrength, flashNow } from './flash.js';
import { siteAt, inAnyBox, beepGap } from './bomb.js';
import { PROTOCOL, packPos, packDir } from './protocol.js';
import { DAMAGE, FLOW, ITEM } from './tuning.js';

const TICK = MOVE.tick, MAX_STEPS = 10;
const KNIFE_RAYS = [[0, 0], [0.1, 0], [-0.1, 0], [0, 0.12], [0, -0.14], [0.22, 0], [-0.22, 0], [0.12, -0.2], [-0.12, -0.2]];
const vec = (a) => ({ x: a[0], y: a[1], z: a[2] });
const inPlace = (p, b) => p.x >= b.min[0] && p.x <= b.max[0] && p.z >= b.min[2] && p.z <= b.max[2] && p.y >= b.min[1] - 0.3 && p.y <= b.max[1];

export class GameClient {
  constructor({ mapData, world, transport, bus, input, settings, profile = {} }) {
    Object.assign(this, { map: mapData, world, net: transport, bus, input, settings, profile });
    this.id = null; this.isHost = false; this.connected = false; this.closed = false; this.wishTeam = null;
    this.roster = new Map(); this.spotted = new Set();
    this.info = { phase: 'lobby', start: 0, until: null, mode: 'bomb', round: 0, roundsToWin: RULES.roundsToWin, score: { a: 0, d: 0 }, winner: null, reason: null };
    this.t = transport.now(); this.lastInput = null; this.pressed = new Set();
    this.remotes = new Remotes({ world, emit: (n, d) => bus.emit(n, d), isLocal: (id) => this.isLocal(id) });
    this.drops = new Map(); this.flights = new Map(); this.effects = new Map();
    this.pings = []; this.pingKey = 0; this.pingAt = -9; this.pingTeam = null;
    this.twins = new TwinsView();
    // Bühnen, Stege und Leitstand: Ein Ping dort liegt oben, sonst auf dem Hallenboden
    this.decks = mapData.colliders.filter((c) => !c.clip && !c.ramp && c.max[1] > 2.5 && c.max[1] < 4.6 && c.max[1] - c.min[1] < 0.6 && c.max[0] - c.min[0] > 1 && c.max[2] - c.min[2] > 1);
    this.bomb = { state: 'none', id: null, site: null, x: 0, y: 0, z: 0, mover: -1, rx: 0, ry: 0, rz: 0, until: 0, nextBeep: 0, beepAt: -9 };
    // Eigene Figur
    this.me = { team: null, alive: false, life: 0, hp: 0, money: 0, inv: startInventory('a'), motor: createMotor({ x: 0, y: 0, z: 0 }, 0),
      old: { x: 0, y: 0, z: 0, eye: PLAYER.eye, mover: -1 }, yaw: 0, pitch: 0, tick: 0, slowUntil: 0, using: null, usedKey: false, crushed: 0, firedAt: -9, gid: 0,
      died: null, watch: null, pickup: null };
    this.hands = new Hands({ inv: this.me.inv, emit: (k, d) => this.onHands(k, d), seed: (Math.random() * 1e9) | 0, autoReload: settings?.autoReload !== false });
    this.blind = { amount: 0, time: 0, at: -99 };
    this.nextState = 0; this.nextSlow = 0; this.events = [];
    this.eye = { x: 0, y: 0, z: 0 };
    this.camera = { x: 0, y: 3, z: 0, yaw: 0, pitch: 0, roll: 0, fov: settings?.fov || 90, firstPerson: false, bodyId: null };
    this.viewmodel = { speed: 0, onGround: true, crouch: 0, walk: false, dyaw: 0, dpitch: 0, zoom: 0, recoilUp: 0, recoilSide: 0, visible: false, weapon: 'cutter' };
    this.entities = { players: [], drops: [], grenades: [], bomb: { visible: false, x: 0, y: 0, z: 0, planted: false, blink: false }, twins: [] };
    this.view = this.emptyView();
    this.cmd = this.makeCommands();
    transport.onMessage((peer, msg) => { if (!this.closed) this.onMessage(msg); });
    transport.onLeave?.(() => this.onHostGone('Die Verbindung zum Gastgeber ist weg. Das Spiel ist beendet.'));
    this.send({ m: 'hello', name: profile.name || settings?.name || '', v: PROTOCOL });
  }

  emptyView() {
    return { connected: false, refused: null, mode: 'bomb', phase: 'lobby', timeLeft: 0, round: 0, roundsToWin: RULES.roundsToWin, score: { a: 0, d: 0 }, winner: null, reason: null, mvp: null,
      me: { id: null, name: '', team: null, alive: false, hp: 0, armor: 0, helmet: false, kit: false, money: 0, weapon: 'cutter', mag: 0, reserve: 0,
        slots: { 1: null, 2: null, 3: 'cutter', 4: [], 5: false }, reload: null, spread: 0, zoom: 0, flash: 0, place: '', canBuy: false, buyLeft: 0, site: null, hasBomb: false, hint: null, progress: null },
      spectate: null, players: [], pings: [], bomb: { state: 'none', x: 0, y: 0, z: 0, site: null, left: 0 }, options: {} };
  }
  makeCommands() {
    return {
      join: (team = 'auto') => { this.wishTeam = team; if (this.connected) this.send({ m: 'team', team }); },
      buy: (item) => this.send({ m: 'buy', item }),
      drop: () => this.dropHeld(),
      chat: (text, teamOnly = false) => this.send({ m: 'chat', text: String(text), team: !!teamOnly }),
      ping: (x, z) => this.ping(x, z),
      spectateNext: () => this.nextWatch(),
      admin: (a) => this.send({ m: 'admin', ...a }),
    };
  }
  send(msg) { if (!this.closed) this.net.send('host', msg, true); }

  // Stelle auf der Karte fürs eigene Team markieren. Rückgabe: false, wenn es gerade nicht geht (zu schnell, noch kein Team)
  ping(x, z) {
    const t = this.net.now();
    if (!this.connected || !this.me.team || t - this.pingAt < PING.gap) return false;
    this.pingAt = t;
    const d = this.decks.find((c) => x >= c.min[0] && x <= c.max[0] && z >= c.min[2] && z <= c.max[2]);
    this.send({ m: 'ping', p: packPos({ x, y: d ? d.max[1] : 0, z }) });
    return true;
  }

  // Zählt diese Figur gerade als die eigene? (selbst am Leben oder in Ich-Sicht beobachtet)
  isLocal(id) { return id != null && this.camera.firstPerson && this.camera.bodyId === id; }

  // ================================================================ Bild für Bild

  update(dt) {
    if (this.closed) return;
    const t = this.t = this.net.now(), me = this.me;
    this.world.setTime(t);
    const inp = this.lastInput = this.input?.poll?.() || IDLE;
    this.pressed = inp.pressed || new Set();
    this.remotes.update(t, dt);
    this.twins.update(t, dt); this.entities.twins = this.twins.list;
    this.updateBomb(t);
    if (me.alive) this.play(t, dt, inp); else this.watch(t, dt, inp);
    this.updateFlights(t);
    this.updateEntities(t, dt);
    this.updateView(t, inp);
    if (me.alive && t >= this.nextState) { this.nextState = Math.max(t, this.nextState + 1 / NET.inputRate); this.sendState(t); }
    this.world.setTime(t);
  }

  // ---------------------------------------------------------------- Eigene Figur

  play(t, dt, inp) {
    const me = this.me, m = me.motor, h = this.hands, w = WEAPONS[h.id];
    h.autoReload = this.settings?.autoReload !== false;
    // Blick sofort übernehmen, mit Zielfernrohr langsamer
    const fov = h.zoom ? w.zoom[h.zoom - 1] : this.settings?.fov || 90;
    const slow = h.zoom ? (Math.tan((fovV(fov) * Math.PI) / 360) / Math.tan((fovV(this.settings?.fov || 90) * Math.PI) / 360)) * (this.settings?.zoomSens ?? 1) : 1;
    const dyaw = -(inp.dx || 0) * slow, dpitch = -(inp.dy || 0) * slow;
    me.yaw = wrapAngle(me.yaw + dyaw); me.pitch = clamp(me.pitch + dpitch, -1.55, 1.55);

    const frozen = this.info.phase === 'freeze' || this.info.phase === 'matchend' || t - me.crushed < 0.6;
    this.updateUse(t, inp, frozen);
    const busy = !!me.using;
    const cmd = { forward: busy ? 0 : inp.forward || 0, right: busy ? 0 : inp.right || 0, yaw: me.yaw, pitch: me.pitch, jump: !busy && !!inp.jump, crouch: !!inp.crouch, walk: !!inp.walk,
      maxSpeed: h.maxSpeed() * (t < me.slowUntil ? DAMAGE.slowFactor : 1), frozen };
    // Bewegung in festen Schritten. Nach einer langen Pause nicht alles nachholen.
    if (t - me.tick > MAX_STEPS * TICK) me.tick = Math.floor(t / TICK) * TICK - TICK;
    while (me.tick + TICK <= t + 1e-6) {
      me.tick += TICK;
      this.world.setTime(me.tick);
      this.keepOld();
      this.events.length = 0;
      stepMotor(this.world, m, cmd, TICK, this.events);
      for (const e of this.events) this.onMotor(e, t);
    }
    this.world.setTime(t);
    this.eyePos((t - me.tick) / TICK);

    // Waffe
    const speed = Math.hypot(m.vx, m.vz), mot = { speed, maxSpeed: h.maxSpeed(), onGround: m.onGround, crouch: m.crouch };
    const P = this.pressed;
    for (let i = 1; i <= 5; i++) if (P.has('slot' + i)) h.select(i, t);
    if (P.has('lastweapon')) h.selectLast(t);
    if (P.has('nextweapon')) h.cycle(1, t);
    if (P.has('prevweapon')) h.cycle(-1, t);
    if (P.has('drop')) this.dropHeld();
    if (P.has('inspect')) this.bus.emit('inspect', { id: this.id, local: true, weapon: h.id });
    h.update(t, dt, { fire: !!inp.fire, alt: !!inp.altfire, firePress: P.has('fire'), altPress: P.has('altfire'), reload: P.has('reload'), yaw: me.yaw, pitch: me.pitch, blocked: frozen || busy }, mot);

    // Kamera sitzt im Auge, der Rückstoß hebt sie an
    const c = this.camera, R = Math.PI / 180;
    c.x = this.eye.x; c.y = this.eye.y; c.z = this.eye.z;
    c.yaw = me.yaw - h.recoil.camSide * R; c.pitch = clamp(me.pitch + h.recoil.camUp * R, -1.57, 1.57); c.roll = 0;
    c.fov = damp(c.fov, h.zoom ? w.zoom[h.zoom - 1] : this.settings?.fov || 90, 30, dt); c.firstPerson = true; c.bodyId = this.id;
    this.fillViewmodel(h.id, { speed, onGround: m.onGround, crouch: m.crouch, walk: cmd.walk, dyaw, dpitch, zoom: h.zoom, up: h.recoil.up, side: h.recoil.side, visible: !h.zoom || !w.zoom });
  }
  fillViewmodel(weapon, s) {
    const v = this.viewmodel;
    v.weapon = weapon; v.speed = s.speed; v.onGround = s.onGround; v.crouch = s.crouch; v.walk = s.walk; v.dyaw = s.dyaw; v.dpitch = s.dpitch; v.zoom = s.zoom; v.recoilUp = s.up; v.recoilSide = s.side; v.visible = s.visible;
  }

  // Lage vor dem Schritt merken, relativ zum bewegten Teil, auf dem man steht
  keepOld() {
    const m = this.me.motor, o = this.me.old;
    o.x = m.x; o.y = m.y; o.z = m.z; o.eye = m.eye; o.mover = m.moverId ?? -1;
    const p = o.mover >= 0 ? this.world.mover(o.mover) : null;
    // Die Welt steht schon auf der neuen Zeit, der Motor noch auf der alten: Fahrt eines Schritts abziehen
    if (p) { o.x -= p.x - p.vx * TICK; o.y -= p.y - p.vy * TICK; o.z -= p.z - p.vz * TICK; }
  }
  // Augenhöhe zwischen zwei Schritten, damit das Bild bei jeder Bildrate ruhig ist
  eyePos(f) {
    const m = this.me.motor, o = this.me.old, e = this.eye, id = m.moverId ?? -1;
    f = clamp(f, 0, 1);
    if (id >= 0 && id === o.mover) {
      // Beide Lagen relativ zum Teil, danach mit dessen Lage im Augenblick des Bildes umrechnen
      const mv = this.world.mover(id), now = { x: mv.x, y: mv.y, z: mv.z };
      this.world.setTime(this.me.tick);
      const at = this.world.mover(id), rx = m.x - at.x, ry = m.y - at.y, rz = m.z - at.z;
      this.world.setTime(this.t);
      e.x = now.x + lerp(o.x, rx, f); e.y = now.y + lerp(o.y, ry, f); e.z = now.z + lerp(o.z, rz, f);
    } else if (o.mover >= 0) { e.x = m.x; e.y = m.y; e.z = m.z; } else { e.x = lerp(o.x, m.x, f); e.y = lerp(o.y, m.y, f); e.z = lerp(o.z, m.z, f); }
    e.feet = e.y;
    e.y += lerp(o.eye, m.eye, f);
    return e;
  }

  onMotor(e, t) {
    const m = this.me.motor, at = { id: this.id, local: true, x: m.x, y: m.y, z: m.z };
    if (e.type === 'step') this.bus.emit('footstep', { ...at, mat: e.mat, loud: e.loud ?? 1 });
    else if (e.type === 'jump') this.bus.emit('jump', { ...at, mat: e.mat, speed: e.speed || 0 });
    else if (e.type === 'land') {
      this.bus.emit('land', { ...at, mat: e.mat, speed: e.speed || 0 });
      if (e.speed > MOVE.safeFall) this.send({ m: 'fall', speed: e.speed });
    } else if (e.type === 'crush' && t - this.me.crushed > 0.6) { this.me.crushed = t; this.send({ m: 'crush', mover: e.moverId }); }
  }

  sendState(t) {
    const m = this.me.motor, h = this.hands, id = m.moverId ?? -1;
    this.world.setTime(this.me.tick);
    const p = id >= 0 ? this.world.mover(id) : null;
    let f = FLAG.ALIVE;
    if (m.onGround) f |= FLAG.GROUND;
    if (m.crouch > 0.5) f |= FLAG.CROUCH;
    if (this.lastInput?.walk) f |= FLAG.WALK;
    if (t - this.me.firedAt < 0.12) f |= FLAG.FIRING;
    if (h.reload) f |= FLAG.RELOADING;
    if (h.zoom) f |= FLAG.SCOPED;
    if (h.pin) f |= FLAG.THROWING;
    if (this.flashNow(t) > 0.5) f |= FLAG.BLIND;
    this.net.send('host', encodeStates(this.me.tick, [{ id: this.id, x: m.x - (p ? p.x : 0), y: m.y - (p ? p.y : 0), z: m.z - (p ? p.z : 0), vx: m.vx, vy: m.vy, vz: m.vz,
      yaw: this.me.yaw, pitch: this.me.pitch, crouch: m.crouch, flags: f, weapon: Math.max(0, weaponIndex(h.id)), mover: id }]), false);
    this.world.setTime(t);
  }

  dropHeld() { if (this.me.alive && this.hands.slot !== 3) this.send({ m: 'drop', w: this.hands.id }); }

  // Taste E: legen, entschärfen oder Waffe aufheben. Mit der Bombe in der Hand legt auch die Feuertaste.
  updateUse(t, inp, frozen) {
    const me = this.me, m = me.motor, held = !!inp.use || (this.hands.id === 'bomb' && !!inp.fire);
    const moving = inp.forward || inp.right || inp.jump;
    const kind = frozen || !m.onGround ? null : this.canPlant() ? 'plant' : this.canDefuse() ? 'defuse' : null;
    if (me.using) {
      if (!held || moving || (me.using.sure && me.using.kind !== kind)) { me.using = null; this.send({ m: 'use', on: false }); }
    } else if (held && !me.usedKey && kind && !moving) {
      me.using = { kind, start: t, need: kind === 'plant' ? RULES.plantTime : me.inv.kit ? RULES.defuseTimeKit : RULES.defuseTime, sure: false };
      me.usedKey = true;
      this.send({ m: 'use', on: true });
    } else if (this.pressed.has('use') && !kind && me.pickup) this.send({ m: 'pickup', id: me.pickup.id });
    if (!held) me.usedKey = false; else if (moving) me.usedKey = false;
  }
  canPlant() { return this.info.phase === 'live' && this.me.inv[5] && !!siteAt(this.map, this.me.motor); }
  canDefuse() {
    const m = this.me.motor, b = this.bomb;
    return this.me.team === 'd' && this.info.phase === 'planted' && b.state === 'planted' && Math.hypot(m.x - b.x, m.z - b.z) < RULES.useRange - 0.1 && Math.abs(m.y - b.y) < 1.4;
  }

  // ---------------------------------------------------------------- Meldungen der Hände

  onHands(kind, d) {
    if (this.id == null) return;
    const at = { id: this.id, local: true, x: this.eye.x, y: this.eye.y, z: this.eye.z };
    switch (kind) {
      case 'draw': this.bus.emit('draw', { ...at, weapon: d.weapon }); this.send({ m: 'select', w: d.weapon }); break;
      case 'fire': this.fire(d, at); break;
      case 'dryfire': this.bus.emit('dryfire', { ...at, weapon: d.weapon }); break;
      case 'bolt': this.bus.emit('bolt', { ...at, weapon: d.weapon }); break;
      case 'zoom': this.bus.emit('zoom', { level: d.level, weapon: d.weapon }); break;
      case 'reload':
        this.bus.emit('reload', { ...at, weapon: d.weapon, phase: d.phase });
        if (d.gun && d.phase !== 'magout' && d.phase !== 'bolt') this.send({ m: 'reload', uid: d.gun.uid, phase: d.phase, shells: d.shells || 0 });
        break;
      case 'pin': this.bus.emit('pin', { ...at, weapon: d.weapon, short: d.short }); break;
      case 'slash': this.slash(d, at); break;
      case 'throw': this.throwNade(d); break;
    }
  }
  // Wen darf ich treffen?
  targets() {
    const out = [];
    for (const r of this.remotes.map.values()) if (r.e.alive && r.e.id !== this.id && (r.e.team !== this.me.team || this.view.options.friendlyFire)) out.push(r.e);
    return out;
  }
  fire(d, at) {
    const o = { x: this.eye.x, y: this.eye.y, z: this.eye.z }, targets = this.targets(), impacts = [], hits = [];
    d.dirs.forEach((dir, pellet) => {
      const r = traceBullet(this.world, o, dir, d.weapon, targets);
      impacts.push(...r.impacts);
      for (const h of r.hits) hits.push([h.id, h.part, Math.round(h.dist * 1000) / 1000, pellet]);
    });
    this.me.firedAt = this.t;
    this.send({ m: 'fire', uid: d.gun.uid, w: d.weapon, t: this.t, o: packPos(o), d: d.dirs.map(packDir), h: hits });
    this.bus.emit('shot', { ...at, weapon: d.weapon, dirs: d.dirs, impacts });
  }
  slash(d, at) {
    const o = { x: this.eye.x, y: this.eye.y, z: this.eye.z }, range = WEAPONS.cutter.range, dir = {};
    let best = null;
    for (const [a, b] of KNIFE_RAYS) {
      dirFrom(this.me.yaw + a, this.me.pitch + b, dir);
      const wall = this.world.raycast(o, dir, range, 'bullet'), reach = wall ? wall.dist : range;
      for (const s of this.targets()) { const r = rayPlayer(o, dir, s, reach); if (r && (!best || r.dist < best.dist)) best = { ...r, s }; }
      if (best) break;
    }
    const back = !!best && isBackstab(yawTo(o, best.s), best.s.yaw);
    this.send({ m: 'slash', heavy: d.heavy, fast: d.fast, id: best ? best.s.id : null, part: best?.part, back });
    dirFrom(this.me.yaw, this.me.pitch, dir);
    const wall = best ? null : this.world.raycast(o, dir, range, 'bullet'), k = best ? best.dist : wall ? wall.dist : range;
    this.bus.emit('melee', { ...at, heavy: d.heavy, hit: best ? 'player' : wall ? 'world' : null, mat: best ? 'flesh' : wall?.mat || null, x: o.x + dir.x * k, y: o.y + dir.y * k, z: o.z + dir.z * k });
  }
  throwNade(d) {
    const me = this.me, o = throwOrigin(this.world, this.eye, me.yaw, me.pitch), v = throwVelocity(me.yaw, me.pitch, d.power, me.motor);
    const gid = this.id * 100000 + (++me.gid % 100000), f = new Flight(d.weapon, o, v, me.tick);
    this.flights.set(gid, { gid, type: d.weapon, f });
    this.send({ m: 'throw', gid, w: d.weapon, t: f.start, o: [o.x, o.y, o.z], v: [v.x, v.y, v.z] });
    this.bus.emit('throw', { id: this.id, local: true, gid, type: d.weapon, ...o });
  }

  // ---------------------------------------------------------------- Tot oder Zuschauer

  watch(t, dt, inp) {
    const me = this.me, c = this.camera;
    if (this.pressed.has('fire') || this.pressed.has('jump')) this.nextWatch();
    if (this.pressed.has('altfire')) this.nextWatch(-1);
    me.using = null;
    const died = me.died;
    if (died && t - died.t < FLOW.deathCam && !died.skip) {
      // Kurz auf den Schützen schauen
      const k = died.by != null ? this.remotes.get(died.by)?.e : this.twins.list[died.twin];
      c.firstPerson = false; c.bodyId = this.id; c.roll = 0; c.fov = damp(c.fov, this.settings?.fov || 90, 12, dt);
      c.x = died.x; c.z = died.z; c.y = damp(c.y, died.y + 0.5, 4, dt);
      if (k) { const from = { x: c.x, y: c.y, z: c.z }, q = 1 - Math.exp(-7 * dt); c.yaw = lerpAngle(c.yaw, yawTo(from, k), q); c.pitch = lerp(c.pitch, Math.atan2(k.y + 1.3 - c.y, Math.hypot(k.x - c.x, k.z - c.z)), q); }
      this.viewmodel.visible = false;
      return;
    }
    const e = this.watched();
    if (e) {
      const old = c.bodyId === e.id && c.firstPerson, y = lerp(PLAYER.eye, PLAYER.crouchEye, e.crouch);
      c.firstPerson = true; c.bodyId = e.id; c.x = e.x; c.y = e.y + y; c.z = e.z; c.roll = 0;
      const dyaw = old ? wrapAngle(e.yaw - c.yaw) : 0, dpitch = old ? e.pitch - c.pitch : 0;
      c.yaw = e.yaw; c.pitch = e.pitch;
      const w = WEAPONS[e.weapon], z = e.flags & FLAG.SCOPED && w?.zoom ? 1 : 0;
      c.fov = damp(c.fov, z ? w.zoom[0] : this.settings?.fov || 90, 30, dt);
      const v = this.viewmodel, up = damp(v.recoilUp, 0, 9, dt), side = damp(v.recoilSide, 0, 9, dt);
      this.fillViewmodel(e.weapon, { speed: Math.hypot(e.vx, e.vz), onGround: !!(e.flags & FLAG.GROUND), crouch: e.crouch, walk: !!(e.flags & FLAG.WALK), dyaw, dpitch, zoom: z, up, side, visible: !z });
      return;
    }
    // Niemand zum Zuschauen: langsam drehender Blick vom letzten Ort oder vom Startplatz
    c.firstPerson = false; c.bodyId = null; c.roll = 0; c.fov = this.settings?.fov || 90; this.viewmodel.visible = false;
    const p = died || this.map.spawns.dm[0];
    c.x = p.x; c.y = p.y + (died ? 0.5 : PLAYER.eye + 0.4); c.z = p.z; c.yaw = wrapAngle(c.yaw + dt * 0.12); c.pitch = damp(c.pitch, 0, 2, dt);
  }
  // Wen kann man beobachten? Erst das eigene Team, sonst alle.
  watchable() {
    const all = [...this.remotes.map.values()].map((r) => r.e).filter((e) => e.alive && e.id !== this.id && this.roster.has(e.id));
    const mates = all.filter((e) => e.team === this.me.team);
    return (mates.length ? mates : all).sort((a, b) => a.id - b.id);
  }
  watched() {
    const list = this.watchable(); if (!list.length) return null;
    let e = list.find((x) => x.id === this.me.watch);
    if (!e) { e = list[0]; this.me.watch = e.id; }
    return e;
  }
  nextWatch(dir = 1) {
    if (this.me.alive) return;
    if (this.me.died) this.me.died.skip = true;
    const list = this.watchable(); if (!list.length) return;
    const i = list.findIndex((e) => e.id === this.me.watch);
    this.me.watch = list[(i + dir + list.length) % list.length].id;
  }

  // ---------------------------------------------------------------- Bombe, Granaten, Gegenstände

  updateBomb(t) {
    const b = this.bomb;
    if (b.state === 'carried' && b.id != null) {
      const e = b.id === this.id ? this.me.motor : this.remotes.get(b.id)?.e;
      if (e) { b.x = e.x; b.y = e.y; b.z = e.z; }
    } else if (b.mover >= 0) { const m = this.world.mover(b.mover); if (m) { b.x = m.x + b.rx; b.y = m.y + b.ry; b.z = m.z + b.rz; } }
    if (b.state === 'dropped') for (const d of this.drops.values()) if (d.w === 'bomb') { b.x = d.x; b.y = d.y; b.z = d.z; }
    if (b.state !== 'planted') return;
    if (b.nextBeep < t - 1) b.nextBeep = t;             // erst jetzt dazugekommen
    while (t >= b.nextBeep && t < b.until) {
      b.beepAt = t; b.nextBeep += beepGap(b.until - b.nextBeep);
      this.bus.emit('bomb', { state: 'beep', id: null, site: b.site, x: b.x, y: b.y, z: b.z });
    }
  }
  updateFlights(t) {
    for (const g of this.flights.values()) {
      if (g.done) continue;
      g.f.advance(this.world, t, (f, events) => {
        for (const e of events) if (e.type === 'bounce') this.bus.emit('bounce', { gid: g.gid, type: g.type, mat: e.mat, speed: e.speed, x: f.p.x, y: f.p.y, z: f.p.z });
        return false;
      });
      if (t - g.f.start > 12) this.flights.delete(g.gid);
    }
    this.world.setTime(t);
  }

  updateEntities(t, dt) {
    const E = this.entities, first = this.camera.firstPerson ? this.camera.bodyId : null;
    E.players.length = 0;
    for (const r of this.remotes.map.values()) if (r.e.id !== first && (r.e.alive || r.e.y > -40) && r.e.team) E.players.push(r.e);
    E.drops.length = 0;
    for (const d of this.drops.values()) {
      const m = d.mover >= 0 ? this.world.mover(d.mover) : null, tx = d.tx + (m ? m.x : 0), ty = d.ty + (m ? m.y : 0), tz = d.tz + (m ? m.z : 0);
      const k = m || Math.hypot(tx - d.x, ty - d.y, tz - d.z) > 3 ? 1 : 1 - Math.exp(-18 * dt);
      d.x += (tx - d.x) * k; d.y += (ty - d.y) * k; d.z += (tz - d.z) * k;
      if (d.w !== 'bomb') E.drops.push(d);
    }
    E.grenades.length = 0;
    for (const g of this.flights.values()) {
      const f = g.f, k = clamp((t - f.time) / TICK, 0, 1);
      g.x = lerp(f.old.x, f.p.x, k); g.y = lerp(f.old.y, f.p.y, k); g.z = lerp(f.old.z, f.p.z, k); g.spin = f.spin;
      E.grenades.push(g);
    }
    const b = this.bomb, o = E.bomb;
    o.visible = b.state === 'dropped' || b.state === 'planted' || b.state === 'defused'; o.x = b.x; o.y = b.y; o.z = b.z; o.planted = b.state === 'planted' || b.state === 'defused'; o.blink = b.state === 'planted' && t - b.beepAt < 0.09;
  }

  flashNow(t) { return flashNow(this.blind.amount, this.blind.time, t - this.blind.at); }

  // ---------------------------------------------------------------- Daten für das HUD

  updateView(t) {
    const v = this.view, i = this.info, me = this.me, h = this.hands, m = me.motor, V = v.me;
    v.connected = this.connected; v.mode = i.mode; v.phase = this.connected ? i.phase : 'lobby'; v.round = i.round; v.roundsToWin = i.roundsToWin; v.score = i.score; v.winner = i.winner; v.reason = i.reason; v.mvp = i.mvp;
    v.timeLeft = i.until != null ? Math.max(0, i.until - t) : 0;
    V.id = this.id; V.team = me.team; V.alive = me.alive; V.hp = me.hp; V.money = me.money; V.name = this.roster.get(this.id)?.name || '';
    V.armor = me.inv.armor; V.helmet = me.inv.helmet; V.kit = me.inv.kit; V.hasBomb = !!me.inv[5];
    V.weapon = h.id; V.mag = h.gun?.mag ?? 0; V.reserve = h.gun?.reserve ?? 0; V.reload = me.alive ? h.reloadShare(t) : null; V.zoom = me.alive ? h.zoom : 0;
    V.slots[1] = idInSlot(me.inv, 1); V.slots[2] = idInSlot(me.inv, 2); V.slots[5] = !!me.inv[5];
    if (V.slots[4].length !== me.inv[4].length || V.slots[4].some((x, k) => x !== me.inv[4][k])) V.slots[4] = [...me.inv[4]];
    V.spread = me.alive ? h.recoil.spread(h.zoom, { speed: Math.hypot(m.vx, m.vz), maxSpeed: h.maxSpeed(), crouch: m.crouch }, t) : 0;
    V.flash = this.flashNow(t);
    const relaxed = i.mode === 'dm' || i.phase === 'warmup';
    V.buyLeft = i.phase === 'live' && !relaxed ? Math.max(0, i.start + RULES.buyTime - t) : v.timeLeft;
    V.canBuy = me.alive && (relaxed ? i.phase !== 'matchend' : (i.phase === 'freeze' || (i.phase === 'live' && V.buyLeft > 0)) && inAnyBox(m, this.map.buyZones[me.team] || []));
    V.progress = me.alive && me.using ? { kind: me.using.kind, value: clamp((t - me.using.start) / me.using.need, 0, 1) } : null;
    // Langsame Angaben nur zehnmal je Sekunde
    if (t >= this.nextSlow || t < this.nextSlow - 1) {
      this.nextSlow = t + 0.1;
      const p = me.alive ? m : this.camera;
      V.site = me.alive ? siteAt(this.map, m) : null;
      V.place = (this.map.places || []).find((b) => inPlace(p, b))?.name || (V.site ? `Platz ${V.site}` : '');
      V.hint = me.alive ? this.findHint() : null;
    }
    const e = !me.alive && this.camera.firstPerson ? this.remotes.get(this.camera.bodyId)?.e : null;
    if (e) { v.spectate ||= {}; const r = this.roster.get(e.id); Object.assign(v.spectate, { id: e.id, name: r?.name || '', team: e.team, hp: r?.hp ?? 0, weapon: e.weapon }); } else v.spectate = null;
    for (const p of v.players) {
      const q = p.id === this.id ? m : this.remotes.get(p.id)?.e;
      if (q) { p.x = q.x; p.z = q.z; p.yaw = p.id === this.id ? me.yaw : q.yaw; }
      p.spotted = this.spotted.has(p.id);
    }
    if (this.pingTeam !== me.team) { this.pingTeam = me.team; this.pings.length = 0; }        // Seite gewechselt
    for (const p of this.pings) p.age = t - p.at;
    while (this.pings.length && this.pings[0].age > PING.time) this.pings.shift();
    v.pings = this.pings;
    const b = this.bomb;
    v.bomb.state = b.state; v.bomb.x = b.x; v.bomb.y = b.y; v.bomb.z = b.z; v.bomb.site = b.site; v.bomb.left = b.state === 'planted' ? Math.max(0, b.until - t) : 0;
  }
  findHint() {
    const me = this.me, m = me.motor;
    me.pickup = null;
    if (this.canPlant()) return 'E halten: Sprengsatz legen';
    if (this.canDefuse()) return me.inv.kit ? 'E halten: Entschärfen (mit Set)' : 'E halten: Entschärfen';
    // Waffe am Boden, auf die man schaut oder die ganz nah ist
    let best = null, near = 2.2;
    for (const d of this.drops.values()) {
      const slot = WEAPONS[d.w]?.slot; if (slot !== 1 && slot !== 2) continue;
      const dist = Math.hypot(d.x - m.x, d.z - m.z); if (dist > near || Math.abs(d.y - m.y) > 1.8 || owns(me.inv, d.w)) continue;
      if (dist > ITEM.pickupRange && Math.abs(wrapAngle(yawTo(m, d) - me.yaw)) > 0.6) continue;
      near = dist; best = d;
    }
    if (best) { me.pickup = best; return `E: ${WEAPONS[best.w].name} aufheben`; }
    if (me.inv[5] && this.info.phase === 'live' && this.view.timeLeft < 40) return 'Bring den Sprengsatz auf Platz A oder B';
    return null;
  }
  // Punkteliste aus der letzten Übersicht des Servers
  applyRoster(rows) {
    const seen = new Set();
    this.view.players = rows.map((r) => {
      seen.add(r.id); this.roster.set(r.id, r);
      const old = this.view.players.find((p) => p.id === r.id);
      if (r.id !== this.id && r.team) this.remotes.add(r.id, r.team);
      if (r.id === this.id) { this.me.team = r.team; }
      return Object.assign(old || { x: 0, z: 0, yaw: 0, spotted: false }, { id: r.id, name: r.name, team: r.team, alive: r.alive, bot: r.bot, k: r.k, d: r.d, a: r.a, mvp: r.mvp,
        money: r.team === this.me.team || this.info.phase === 'matchend' ? r.money : null, ping: r.ping, hasBomb: r.bomb });
    });
    for (const id of [...this.roster.keys()]) if (!seen.has(id)) { this.roster.delete(id); this.remotes.remove(id); }
  }
  setAlive(id, alive, hp) { const r = this.roster.get(id); if (r) { r.alive = alive; r.hp = hp; } const p = this.view.players.find((q) => q.id === id); if (p) p.alive = alive; }

  // ================================================================ Nachrichten vom Server

  onMessage(msg) {
    if (isStates(msg)) {
      if (!this.connected) return;
      const d = decodeStates(msg);
      for (const s of d.states) if (s.id !== this.id) this.remotes.push(d.time, s);
      return;
    }
    if (!msg || typeof msg.m !== 'string') return;
    if (!this.connected && msg.m !== 'welcome' && msg.m !== 'full' && msg.m !== 'bye') return;
    MESSAGES[msg.m]?.(this, msg);
  }
  onHostGone(text) {
    if (this.closed) return;
    this.connected = false; this.view.connected = false; this.view.refused ||= text;
    this.me.alive = false;
    this.bus.emit('notice', { text, kind: 'schlecht', time: 10 });
    this.bus.emit('closed', { text });
  }
  setBomb(b) {
    const o = this.bomb;
    o.state = b.state; o.id = b.id; o.site = b.site; o.mover = b.mover; o.until = b.until || 0;
    if (b.mover >= 0) { o.rx = b.p[0]; o.ry = b.p[1]; o.rz = b.p[2]; } else { o.x = b.p[0]; o.y = b.p[1]; o.z = b.p[2]; }
  }
  addDrop(d) { this.drops.set(d.id, { id: d.id, w: d.w, weapon: d.w, yaw: d.yaw, mover: d.mover, tx: d.p[0], ty: d.p[1], tz: d.p[2], x: 0, y: -99, z: 0 }); }
  dispose() { this.closed = true; this.connected = false; }
}

const IDLE = { forward: 0, right: 0, jump: false, crouch: false, walk: false, fire: false, altfire: false, use: false, dx: 0, dy: 0, pressed: new Set(), released: new Set() };

// Was passiert bei welcher Nachricht? (c = Client, m = Nachricht)
const MESSAGES = {
  welcome(c, m) {
    c.id = m.id; c.isHost = !!m.host; c.connected = true; c.view.refused = null; c.view.options = m.options;
    c.info = m.phase; c.applyRoster(m.roster);
    for (const r of m.roster) if (r.id !== c.id && r.team && r.alive) c.remotes.add(r.id, r.team).e.alive = true;
    c.setBomb(m.bomb);
    if (m.bomb.state === 'planted') c.bomb.nextBeep = c.net.now();
    m.drops.forEach((d) => c.addDrop(d));
    for (const e of m.effects) { c.effects.set(e.gid, e); c.bus.emit('explode', { gid: e.gid, type: e.w, ...vec(e.p), radius: e.radius, duration: e.duration, late: true }); }
    c.twins.take(m.twins, c.net.now());
    c.bus.emit('round', { ...c.info });
    if (c.wishTeam) c.send({ m: 'team', team: c.wishTeam });
  },
  full(c, m) { c.connected = false; c.view.refused = m.text; c.bus.emit('notice', { text: m.text, kind: 'schlecht', time: 10 }); c.bus.emit('closed', { text: m.text }); },
  bye: (c, m) => c.onHostGone(m.text),
  options(c, m) { c.view.options = m.options; c.info.roundsToWin = m.options.roundsToWin; },
  roster: (c, m) => c.applyRoster(m.l),
  joined: (c, m) => c.bus.emit('join', { id: m.id, name: m.name, bot: m.bot }),
  left(c, m) { c.remotes.remove(m.id); c.roster.delete(m.id); c.view.players = c.view.players.filter((p) => p.id !== m.id); c.bus.emit('leave', { id: m.id, name: m.name, bot: m.bot }); },
  gone(c, m) { c.setAlive(m.id, false, 0); if (m.id === c.id) c.me.alive = false; else c.remotes.remove(m.id); },
  phase(c, m) {
    const changed = m.phase !== c.info.phase || m.round !== c.info.round || m.start !== c.info.start;
    c.info = m;
    if (changed && m.phase === 'freeze') c.pings.length = 0;
    if (changed) c.bus.emit('round', { phase: m.phase, round: m.round, winner: m.winner, reason: m.reason, score: m.score, mvp: m.mvp });
  },
  spawn(c, m) {
    const p = vec(m.p), me = c.me;
    c.setAlive(m.id, true, PLAYER.maxHp);
    if (m.id === c.id) {
      const t = c.net.now();
      Object.assign(me, { team: m.team, alive: true, life: m.n, hp: PLAYER.maxHp, yaw: m.yaw, pitch: 0, using: null, crushed: 0, died: null, slowUntil: 0, tick: Math.floor(t / TICK) * TICK });
      c.remotes.remove(c.id);
      me.motor = createMotor(p, m.yaw);
      Object.assign(me.old, { x: p.x, y: p.y, z: p.z, eye: PLAYER.eye, mover: -1 });
      Object.assign(c.eye, { x: p.x, y: p.y + PLAYER.eye, z: p.z });
      Object.assign(c.camera, { firstPerson: true, bodyId: c.id });
      c.blind.time = 0;
      c.hands.inv = me.inv; c.hands.reset(t);
      c.send({ m: 'ready', n: m.n, t });
    } else c.remotes.spawn(m.id, m.team, p, m.yaw, m.w);
    c.bus.emit('spawn', { id: m.id, local: m.id === c.id, team: m.team, ...p });
  },
  inv(c, m) {
    const me = c.me;
    mergeInventory(me.inv, m.inv); me.money = m.money; if (me.alive) me.hp = m.hp;
    if (m.select && me.alive) c.hands.select(m.select, c.net.now());
  },
  money(c, m) { c.me.money = m.money; },
  shot(c, m) {
    const r = c.remotes.get(m.id), o = vec(m.o), dirs = m.d.map(vec), impacts = [];
    for (const d of dirs) impacts.push(...traceBullet(c.world, o, d, m.w, NOBODY).impacts);
    const local = c.isLocal(m.id), w = WEAPONS[m.w];
    if (r) { r.e.weapon = m.w; if (w.bolt || w.pump) r.boltAt = c.t + Math.min(0.42, (60 / w.rpm) * 0.4); }
    if (local) { c.viewmodel.recoilUp += w.recoil.up; c.viewmodel.recoilSide += w.recoil.side * (Math.random() - 0.5); }
    c.bus.emit('shot', { id: m.id, local, weapon: m.w, ...o, dirs, impacts });
  },
  slash(c, m) {
    const e = c.remotes.get(m.id)?.e; if (!e) return;
    c.bus.emit('melee', { id: m.id, local: c.isLocal(m.id), heavy: m.heavy, hit: m.hit ? 'player' : null, mat: m.hit ? 'flesh' : null, x: e.x, y: e.y + 1.2, z: e.z });
  },
  select(c, m) { const r = c.remotes.get(m.id); if (!r) return; c.remotes.cancelReload(m.id); r.e.weapon = m.w; c.remotes.say('draw', r.e, { weapon: m.w }); },
  reload(c, m) { if (m.phase === 'start') c.remotes.startReload(m.id, m.w, m.shells, c.net.now()); else c.remotes.cancelReload(m.id); },
  throw(c, m) {
    if (m.id === c.id && c.flights.has(m.gid)) return;             // eigener Wurf fliegt schon
    c.flights.set(m.gid, { gid: m.gid, type: m.w, f: new Flight(m.w, vec(m.o), vec(m.v), m.t) });
    c.bus.emit('throw', { id: m.id, local: c.isLocal(m.id), gid: m.gid, type: m.w, ...vec(m.o) });
  },
  explode(c, m) {
    const p = vec(m.p), t = c.net.now();
    c.flights.delete(m.gid);
    if (m.duration) c.effects.set(m.gid, m);
    c.bus.emit('explode', { gid: m.gid, type: m.w, ...p, radius: m.radius, duration: m.duration });
    if (m.w !== 'flash') return;
    c.world.setTime(t);
    const cam = c.camera, f = flashStrength(p, cam, cam.yaw, cam.pitch, (a, b) => c.world.sees(a, b, 'sight'));
    if (f.time < 0.2 || !(c.me.alive || cam.firstPerson)) return;
    if (f.amount * f.time > c.flashNow(t) * Math.max(0, c.blind.at + c.blind.time - t)) c.blind = { amount: f.amount, time: f.time, at: t };
    c.bus.emit('flash', { amount: f.amount, duration: f.time });
    if (c.me.alive) c.send({ m: 'blind', amount: f.amount, time: f.time * 0.6 });
  },
  effectend(c, m) { c.effects.delete(m.gid); c.flights.delete(m.gid); c.bus.emit('effectend', { gid: m.gid, type: m.type }); },
  hurt(c, m) {
    const p = vec(m.p), d = vec(m.d), mine = m.id === c.id;
    c.setAlive(m.id, m.hp > 0, m.hp);
    if (mine) { c.me.hp = m.hp; c.me.inv.armor = m.armor; c.me.inv.helmet = m.helmet; c.me.slowUntil = c.net.now() + DAMAGE.slowTime; }
    c.bus.emit('hurt', { id: m.id, local: mine || c.isLocal(m.id), attacker: m.by, weapon: m.w, dmg: m.dmg, hp: m.hp, part: m.part, armor: m.armor, ...p, dx: d.x, dy: d.y, dz: d.z });
    if (m.by === c.id && !mine) c.bus.emit('hitmarker', { dmg: m.dmg, part: m.part, kill: m.hp <= 0 });
  },
  kill(c, m) {
    const p = vec(m.p), me = c.me;
    c.setAlive(m.victim, false, 0);
    if (m.victim === c.id) {
      const g = me.motor;
      me.alive = false; me.hp = 0; me.using = null;
      me.died = { t: c.net.now(), by: m.attacker === c.id ? null : m.attacker, twin: m.twin, x: g.x, y: g.y, z: g.z, skip: false };
      // Die eigene Figur liegt jetzt sichtbar in der Welt
      c.remotes.spawn(c.id, me.team, g, me.yaw, c.hands.id);
      const r = c.remotes.get(c.id); r.mover = g.moverId ?? -1;
      if (r.mover >= 0) { const v = c.world.mover(r.mover); r.ox = g.x - v.x; r.oy = g.y - v.y; r.oz = g.z - v.z; }
    }
    c.remotes.die(m.victim);
    c.bus.emit('kill', { victim: m.victim, attacker: m.attacker, assist: m.assist, weapon: m.weapon, head: m.head, wall: m.wall, smoke: m.smoke, blind: m.blind, part: m.part, ...p, dx: m.d[0], dz: m.d[1], names: m.names, teams: m.teams, twin: m.twin });
  },
  crush: (c, m) => c.bus.emit('crush', { id: m.id, local: m.id === c.id, ...vec(m.p) }),
  bomb(c, m) {
    c.setBomb(m);
    const mine = m.by === c.id;
    if (m.what === 'planted') { c.bomb.nextBeep = c.net.now() + 1; }
    if (mine && c.me.using) { if (m.what === 'plantstart' || m.what === 'defusestart') c.me.using.sure = true; else c.me.using = null; }
    if (m.what === 'reset' || m.what === 'sync') return;
    c.bus.emit('bomb', { state: m.what, id: m.by, local: c.isLocal(m.by), site: m.site, x: c.bomb.x, y: c.bomb.y, z: c.bomb.z });
  },
  drop: (c, m) => { c.addDrop(m); const d = c.drops.get(m.id), v = d.mover >= 0 ? c.world.mover(d.mover) : null; d.x = d.tx + (v ? v.x : 0); d.y = d.ty + (v ? v.y : 0); d.z = d.tz + (v ? v.z : 0); },
  dropmove(c, m) { for (const [id, x, y, z, mover] of m.l) { const d = c.drops.get(id); if (d) { d.tx = x; d.ty = y; d.tz = z; d.mover = mover; } } },
  dropgone(c, m) { if (m.id) c.drops.delete(m.id); else c.drops.clear(); },
  pickup: (c, m) => c.bus.emit('pickup', { id: m.id, local: c.isLocal(m.id), weapon: m.w, ...vec(m.p) }),
  buy: (c, m) => c.bus.emit('buy', { ok: m.ok, item: m.item, reason: m.reason || null }),
  chat: (c, m) => c.bus.emit('chat', { id: m.id, name: m.name, team: m.team, text: m.text, teamOnly: m.teamOnly }),
  ping(c, m) {
    const p = vec(m.p), old = c.pings.filter((q) => q.id === m.id);
    if (old.length >= PING.max) c.pings.splice(c.pings.indexOf(old[0]), 1);
    const q = { key: ++c.pingKey, id: m.id, name: c.roster.get(m.id)?.name || '', place: (c.map.places || []).find((b) => inPlace({ x: p.x, y: p.y + 0.1, z: p.z }, b))?.name || '', ...p, at: c.net.now(), age: 0 };
    c.pings.push(q); c.bus.emit('ping', { id: m.id, local: m.id === c.id, name: q.name, place: q.place, ...p });
  },
  twins: (c, m) => c.twins.take(m.l, c.net.now()),
  puff: (c, m) => c.bus.emit('puff', vec(m.p)),
  notice: (c, m) => c.bus.emit('notice', { text: m.text, kind: m.kind, time: m.time }),
  spotted(c, m) { c.spotted = new Set(m.ids); },
};
const NOBODY = [];
