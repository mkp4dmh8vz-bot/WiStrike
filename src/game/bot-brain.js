// Der Kopf eines Bots: sehen, hören, entscheiden, zielen, schießen.
// Er benutzt dieselben Bausteine wie ein Mensch: denselben Motor zum Laufen und dieselben Hände für die Waffe.
import { FLAG } from '../core/const.js';
import { WEAPONS } from '../core/weapons.js';
import { clamp, wrapAngle, yawTo, lerp } from '../core/mathx.js';
import { stepMotor } from '../engine/motor.js';
import { Walker } from './bot-walk.js';
import { fallDamage } from './rules.js';
import { siteAt } from './bomb.js';
import { DAMAGE, HEAR } from './tuning.js';

const RAD = Math.PI / 180, THINK = 0.1;
const rnd = (a, b) => a + Math.random() * (b - a);
const NO_KEYS = { fire: false, alt: false, firePress: false, altPress: false, reload: false, yaw: 0, pitch: 0, blocked: false };

export class Brain {
  constructor(server, p) {
    this.s = server; this.p = p; this.walk = new Walker(server, p); this.talent = rnd(0.85, 1.15);
    this.cmd = { forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false, maxSpeed: 6, frozen: false };
    this.inp = { ...NO_KEYS }; this.events = []; this.site = null; this.route = Math.random();
    this.eye = { x: 0, y: 0, z: 0 }; this.seenAt = {}; this.point = { x: 0, y: 0, z: 0 };
    this.reset();
  }
  reset() {
    this.known = new Map(); this.target = null; this.goal = null; this.atPost = false; this.nextThink = this.s.time + Math.random() * THINK;
    this.err = { yaw: 0, pitch: 0 }; this.errAt = -9; this.burst = 0; this.pauseUntil = 0; this.nextClick = 0; this.lookAt = null; this.lookUntil = 0; this.heard = null;
    this.strafe = 0; this.strafeUntil = 0; this.duck = false; this.cover = null; this.coverUntil = 0; this.shopAt = 0; this.shop = null; this.roamTo = null; this.sweepAt = 0; this.sweep = 0; this.lastFight = -99;
    this.walk.reset();
  }
  get level() { return this.s.bots.level; }

  // ================================================================ Wahrnehmen

  see(t) {
    const s = this.s, p = this.p, lv = this.level, blind = t < p.blindUntil;
    this.eye.x = p.x; this.eye.y = p.eye; this.eye.z = p.z;
    for (const q of s.players) {
      if (q.team === p.team || !q.team) continue;
      let k = this.known.get(q.id);
      if (!q.alive) { if (k) this.known.delete(q.id); continue; }
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      let spot = null;
      const half = lv.fov * RAD * (k?.visible ? 1.3 : 1);
      if (!blind && d < 95 && (d < 1.8 || s.vision.inView(p, { x: q.x, y: q.y + 1.1, z: q.z }, half))) spot = s.vision.spot(this.eye, q, this.seenAt);
      if (spot) {
        if (!k) this.known.set(q.id, k = { id: q.id, aware: 0, visible: false, x: 0, y: 0, z: 0, t: 0, part: 'chest' });
        // Aufmerksamkeit wächst mit der Zeit: nah und bewegt schneller, weit weg langsamer
        const moving = Math.hypot(q.vx, q.vz) > 2, rate = (d < 9 ? 1.4 : d > 32 ? 0.75 : 1) * (moving ? 1.1 : 0.9) * (t - this.lastFight < 5 ? 1.25 : 1);
        k.aware = Math.min(1.5, k.aware + (THINK / (lv.reaction * this.talent)) * rate);
        k.visible = true; k.part = spot.part; k.x = q.x; k.y = q.y; k.z = q.z; k.t = t;
        if (k.aware >= 1) { s.bots.teams[p.team].contact(q.x, q.y, q.z, t, q.id); q.spottedUntil = t + 0.7; }
      } else if (k) { k.visible = false; k.aware = Math.max(0, k.aware - THINK * 0.5); if (t - k.t > 12) this.known.delete(q.id); }
    }
    // Ziel wählen: der nächste sichtbare Gegner, beim alten Ziel bleiben, solange es geht
    let best = null, score = 1e9;
    for (const k of this.known.values()) {
      if (!k.visible || k.aware < 1) continue;
      const turn = Math.abs(wrapAngle(yawTo(p, k) - p.yaw)), v = Math.hypot(k.x - p.x, k.z - p.z) + turn * 9 - (this.target === k.id ? 8 : 0);
      if (v < score) { score = v; best = k; }
    }
    if (best && best.id !== this.target) this.newTarget(best, t);
    if (!best) this.target = null;
  }
  newTarget(k, t) {
    const lv = this.level, amount = lv.aimError * this.talent * rnd(0.7, 1.4), a = rnd(0, 6.28);
    this.target = k.id; this.err.yaw = Math.cos(a) * amount; this.err.pitch = Math.sin(a) * amount * 0.55; this.errAt = t;
    this.aimHead = Math.random() < lv.head; this.burst = 0; this.pauseUntil = Math.max(this.pauseUntil, t); this.duck = false;
  }

  hear(x, y, z, kind, t) {
    if (this.target) return;
    const d = Math.hypot(x - this.p.x, z - this.p.z), blur = kind === 'shot' ? d * 0.1 : d * 0.18;
    this.heard = { x: x + rnd(-blur, blur), y, z: z + rnd(-blur, blur), t, kind };
    if (t > this.lookUntil - 0.5) { this.lookAt = { x: this.heard.x, y: y + 1.4, z: this.heard.z }; this.lookUntil = t + rnd(1.2, 2.4); }
    if (kind === 'shot' || kind === 'step') this.s.bots.teams[this.p.team].contact(this.heard.x, y, this.heard.z, t);
  }
  hurtBy(by, dir, t) {
    this.lastFight = t;
    if (this.target || !by) return;
    // Getroffen, ohne den Schützen zu sehen: in die Richtung drehen, aus der es kam
    this.lookAt = { x: this.p.x - dir.x * 12, y: this.p.eye - dir.y * 12, z: this.p.z - dir.z * 12 }; this.lookUntil = t + 1.6;
  }

  // ================================================================ Entscheiden

  think(t) {
    const s = this.s, p = this.p, m = s.match, h = p.hands, plan = s.bots.teams[p.team];
    this.see(t);
    if (m.phase === 'freeze' || m.relaxed) this.goShopping(t);
    this.chooseWeapon(t);
    this.goal = plan.goal(this, t);
    if (this.goal) this.walk.go(this.goal, t);
    this.atPost = !!this.goal && this.walk.arrived;
    const fresh = [...this.known.values()].some((k) => t - k.t < 2.5);
    // Nachladen, wenn gerade niemand in Sicht ist
    const g = h.gun, w = h.weapon;
    this.wantReload = !!g && !this.target && !fresh && g.reserve > 0 && g.mag < w.mag * (t - this.lastFight > 6 ? 0.75 : 0.45);
    // Magazin leer im Gefecht: kurz in Deckung gehen
    if (g && h.reload && fresh && t > this.coverUntil) this.findCover(t);
    if (!h.reload && !this.target) this.cover = t < this.coverUntil ? this.cover : null;
    this.useBomb(t);
    // Vorausschauen: der entfernteste sichtbare Punkt auf dem eigenen Weg
    this.ahead = null;
    const path = this.walk.path;
    if (path) for (let i = this.walk.i; i < Math.min(path.length, this.walk.i + 8); i++) {
      const q = path[i]; this.point.x = q.x; this.point.y = q.y + 1.45; this.point.z = q.z;
      if (Math.hypot(q.x - p.x, q.z - p.z) > 22 || !s.vision.line(this.eye, this.point)) break;
      if (Math.hypot(q.x - p.x, q.z - p.z) > 1.5) this.ahead = { x: q.x, y: q.y + 1.45, z: q.z };
    }
  }

  // Einkauf: nach kurzer Bedenkzeit, ein Stück nach dem anderen
  goShopping(t) {
    const s = this.s, p = this.p;
    if (!this.shop) return;
    if (t < this.shopAt || !s.canBuy(p)) return;
    this.shopAt = t + rnd(0.2, 0.5);
    const item = this.shop.shift();
    if (item) s.buy(p, item);
  }

  chooseWeapon(t) {
    const h = this.p.hands, inv = this.p.inv;
    if (this.p.use || h.back) return;
    let slot = inv[1] ? 1 : inv[2] ? 2 : 3;
    const empty = (g) => !g || (g.mag <= 0 && g.reserve <= 0);
    if (slot === 1 && empty(inv[1])) slot = empty(inv[2]) ? 3 : 2;
    if (slot === 2 && empty(inv[2])) slot = 3;
    // Magazin leer, Gegner nah: zur Pistole greifen statt nachzuladen
    const k = this.target != null && this.known.get(this.target);
    if (slot === 1 && k && inv[1].mag === 0 && inv[2]?.mag > 0 && Math.hypot(k.x - this.p.x, k.z - this.p.z) < 14) slot = 2;
    if (h.slot !== slot) h.select(slot, t);
  }

  // Punkt in der Nähe, den der Gegner nicht sieht
  findCover(t) {
    const s = this.s, p = this.p; this.coverUntil = t + 2.6; this.cover = null;
    let foe = null; for (const k of this.known.values()) if (!foe || k.t > foe.t) foe = k;
    if (!foe || !s.nav) return;
    const eye = { x: foe.x, y: foe.y + 1.6, z: foe.z };
    for (let n = 0; n < 7; n++) {
      const a = rnd(0, 6.28), r = rnd(2.5, 6.5), q = s.nav.nearest({ x: p.x + Math.cos(a) * r, y: p.y, z: p.z + Math.sin(a) * r });
      if (q && Math.abs(q.y - p.y) < 1 && !s.vision.line(eye, { x: q.x, y: q.y + 1.3, z: q.z }) && s.vision.line(this.eye, { x: q.x, y: q.y + 1, z: q.z })) { this.cover = q; return; }
    }
  }

  // Legen und Entschärfen
  useBomb(t) {
    const s = this.s, p = this.p, b = s.bomb, danger = this.target != null, art = this.goal?.art;
    if (p.use) {
      const left = p.use.until - t;
      if (danger && left > 1.2) s.stopUse(p);
      return;
    }
    if (danger || !p.motor.onGround || p.motor.speed > 0.5) return;
    if (art === 'legen' && p.inv[5] && s.match.phase === 'live' && siteAt(s.map, p) && (this.walk.arrived || this.walk.left < 1)) s.startUse(p);
    else if (art === 'entschärfen' && b.canDefuse(p)) s.startUse(p);
  }

  // ================================================================ Handeln, jeden Takt

  act(t, dt) {
    const s = this.s, p = this.p, m = p.motor, h = p.hands, c = this.cmd, inp = this.inp, lv = this.level;
    if (t >= this.nextThink) { this.nextThink = t + THINK; this.think(t); }
    Object.assign(inp, NO_KEYS);
    const frozen = s.match.phase === 'freeze' || s.match.phase === 'matchend';
    const k = this.target != null ? this.known.get(this.target) : null, q = k ? s.byId.get(k.id) : null;
    let move = null;
    c.jump = false; c.crouch = false; c.walk = false;

    if (q && q.alive) { this.lastFight = t; move = this.fight(k, q, t, dt); }
    else { this.lookAround(t, dt); if (!p.use) move = this.travel(t, dt); }
    if (this.wantReload && !h.reload) inp.reload = true;

    // Tödlichen Teilen ausweichen geht vor
    const D = s.bots.dangers;
    if (D.list.length && !frozen) {
      const now = D.at(m.x, m.y, m.z, 1.5);
      if (now) { move = D.escape(m.x, m.y, m.z, now); c.crouch = false; if (p.use) s.stopUse(p); }
      else if (move && D.at(m.x + move.x * 0.7, m.y, m.z + move.z * 0.7, 1.3)) { move = null; this.walk.wanted = 0; }     // warten, bis die Spur frei ist
    }
    if (p.use) move = null;
    // Nicht ineinander stehen
    if (move || !p.use) move = this.keepApart(move);

    c.forward = 0; c.right = 0;
    if (move) {
      const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
      c.forward = -sy * move.x - cy * move.z; c.right = cy * move.x - sy * move.z;
      if (move.jump) c.jump = true;
    }
    c.yaw = p.yaw; c.pitch = p.pitch; c.frozen = frozen;
    c.maxSpeed = h.maxSpeed() * (t < p.slowUntil ? DAMAGE.slowFactor : 1);
    this.events.length = 0;
    stepMotor(s.world, m, c, dt, this.events);
    for (const e of this.events) {
      if (e.type === 'step' && e.loud > 0.5) s.noise(m.x, m.y, m.z, HEAR.step * e.loud, 'step', p);
      else if (e.type === 'land') { s.noise(m.x, m.y, m.z, HEAR.land, 'land', p); const dmg = fallDamage(e.speed); if (dmg) s.combat.accident(p, 'fall', dmg); }
      else if (e.type === 'crush') s.combat.accident(p, 'crush');
      if (!p.alive) return;
    }
    p.takeMotor(s.world);
    inp.yaw = p.yaw; inp.pitch = p.pitch; inp.blocked = frozen || !!p.use;
    h.update(t, dt, inp, { speed: m.speed, maxSpeed: h.maxSpeed(), onGround: m.onGround, crouch: m.crouch });
    p.flags = (m.onGround ? FLAG.GROUND : 0) | (m.crouch > 0.5 ? FLAG.CROUCH : 0) | (c.walk ? FLAG.WALK : 0) | (h.reload ? FLAG.RELOADING : 0) | (h.zoom ? FLAG.SCOPED : 0) | (t - h.recoil.last < 0.12 ? FLAG.FIRING : 0);
  }

  // Blick drehen. rate = höchste Drehgeschwindigkeit in Grad je Sekunde, gain = wie zackig
  turn(yaw, pitch, rate, gain, dt) {
    const p = this.p, dy = wrapAngle(yaw - p.yaw), dp = clamp(pitch, -1.5, 1.5) - p.pitch, max = rate * RAD * dt, f = 1 - Math.exp(-gain * dt);
    p.yaw = wrapAngle(p.yaw + clamp(dy * f, -max, max)); p.pitch += clamp(dp * f, -max, max);
    p.motor.yaw = p.yaw; p.motor.pitch = p.pitch;
  }

  fight(k, q, t, dt) {
    const s = this.s, p = this.p, lv = this.level, h = p.hands, w = h.weapon, inp = this.inp, m = p.motor;
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 0.1;
    // Zielpunkt: Kopf, Brust oder was gerade zu sehen ist
    const part = k.part === 'legs' ? 'legs' : k.part === 'head' && !k.visible ? 'head' : this.aimHead || k.part === 'head' && d < 6 ? 'head' : 'chest';
    const spot = part === 'head' ? [1.64, 1.19] : part === 'chest' ? [1.28, 0.92] : [0.6, 0.5];
    const ty = q.y + lerp(spot[0], spot[1], q.crouch), lag = lv.reaction * 0.25;         // bewegte Ziele werden leicht nachgezogen
    const tx = q.x - q.vx * lag, tz = q.z - q.vz * lag;
    const wantYaw = Math.atan2(-(tx - p.x), -(tz - p.z)), wantPitch = Math.atan2(ty - p.eye, Math.hypot(tx - p.x, tz - p.z));
    // Zielfehler wird kleiner, je länger man dasselbe Ziel verfolgt
    const e = 0.22 + 0.78 * Math.exp((-1.1 * (t - this.errAt)) / (lv.settle * this.talent)), near = clamp(d / 9, 0.45, 1.3);
    const wob = Math.sin(t * 2.3 + p.id) * 0.18 + Math.sin(t * 5.1 + p.id * 2) * 0.1, rec = h.recoil;
    const errYaw = (this.err.yaw * e + wob * lv.aimError * 0.35) / near, errPitch = (this.err.pitch * e + wob * lv.aimError * 0.2) / near;
    this.turn(wantYaw + (errYaw + rec.side * lv.recoil) * RAD, wantPitch + (errPitch - rec.up * lv.recoil) * RAD, lv.turn, 9 + lv.recoil * 9, dt);

    // Trifft die Waffe jetzt ungefähr?
    const offYaw = Math.abs(wrapAngle(wantYaw - (p.yaw - rec.side * RAD))) * Math.cos(p.pitch), offPitch = Math.abs(wantPitch - (p.pitch + rec.up * RAD));
    const size = Math.atan2(0.26, d) + (0.5 + lv.aimError * 0.35) * RAD, ready = offYaw < size && offPitch < size * 1.6 && k.visible;
    const knife = w.cls === 'knife', close = w.cls === 'smg' || w.cls === 'shotgun', calm = m.speed < w.speed * 0.36;
    let stand = false;
    if (knife) {
      if (d < 1.5 && ready) { if (Math.random() < 0.3) inp.altPress = inp.alt = true; else inp.firePress = inp.fire = true; }
    } else if (w.cls === 'sniper') {
      stand = true;
      if (!h.zoom && !h.rezoom && d > 5 && t > this.nextClick) { inp.altPress = true; this.nextClick = t + 0.3; }
      if (ready && calm && (h.zoom || d <= 5) && t > this.nextClick && offYaw < Math.atan2(0.2, d) + 0.25 * RAD) { inp.firePress = true; this.nextClick = t + 0.3; }
    } else {
      stand = !close || d > 9;
      if (this.burst <= 0 && t >= this.pauseUntil) this.burst = Math.max(1, Math.round((d < 8 ? rnd(9, 20) : d < 18 ? rnd(4, 8) : d < 32 ? rnd(2, 5) : rnd(1, 3)) * lv.burst));
      const go = ready && this.burst > 0 && t >= this.pauseUntil && (calm || d < 5 || (close && d < 12));
      if (go && w.auto) inp.fire = inp.firePress = true;
      else if (go && t >= this.nextClick) { inp.firePress = true; this.nextClick = t + (60 / w.rpm) * rnd(1.02, 1.5) + (d > 18 ? 0.12 : 0); }
      if (this.burst > 0 && t < this.pauseUntil) stand = false;
    }
    // Bewegung im Gefecht
    if (h.reload || (h.gun && h.gun.mag === 0)) {
      if (this.cover) { const gx = this.cover.x - p.x, gz = this.cover.z - p.z, l = Math.hypot(gx, gz); if (l > 0.5) return { x: gx / l, z: gz / l }; }
      if (t > this.strafeUntil) { this.strafeUntil = t + rnd(0.3, 0.7); this.strafe = Math.random() < 0.5 ? -1 : 1; }
      return { x: (-dz / d) * this.strafe, z: (dx / d) * this.strafe };
    }
    if (knife) return this.travel(t, dt, { x: q.x, y: q.y, z: q.z }) || { x: dx / d, z: dz / d };
    if (t < this.pauseUntil && this.strafe) return { x: (-dz / d) * this.strafe, z: (dx / d) * this.strafe };
    if (w.cls === 'shotgun' && d > 9) return { x: dx / d, z: dz / d };
    this.cmd.crouch = this.duck && stand;
    if (stand) return this.brake(m);
    return close && d > 4 ? { x: dx / d, z: dz / d } : null;
  }
  // Kurz gegensteuern, um schnell zu stehen
  brake(m) { return m.speed > 1.6 ? { x: -m.vx / m.speed, z: -m.vz / m.speed } : null; }

  // Wird nach jedem eigenen Schuss gerufen
  fired(t) {
    const lv = this.level;
    if (--this.burst > 0) return;
    this.pauseUntil = t + rnd(0.22, 0.5); this.strafe = Math.random() < lv.strafe ? (Math.random() < 0.5 ? -1 : 1) : 0; this.duck = Math.random() < 0.25;
    this.err.yaw = this.err.yaw * 0.7 + rnd(-1, 1) * lv.aimError * 0.3;
  }

  // Dem Weg folgen
  travel(t, dt, special = null) {
    if (this.cover && t < this.coverUntil) { const x = this.cover.x - this.p.x, z = this.cover.z - this.p.z, l = Math.hypot(x, z); return l > 0.5 ? { x: x / l, z: z / l } : null; }
    if (special) this.walk.go(special, t);
    const s = this.s;
    if (s.match.phase === 'freeze') return null;
    const move = this.walk.steer(t, dt);
    if (move && s.grenades.fires.length && s.grenades.burning(this.p.x + move.x * 1.2, this.p.y, this.p.z + move.z * 1.2, 0.5) && !s.grenades.burning(this.p.x, this.p.y, this.p.z, 0.2)) { this.walk.wanted = 0; return null; }
    // Kurz vor dem Haltepunkt leise werden, damit man Gegner hört
    if (move && this.goal?.art === 'halten' && this.p.team === 'd' && s.match.phase === 'live' && t - s.match.start > 14 && this.walk.left < 7) this.cmd.walk = true;
    return move;
  }

  lookAround(t, dt) {
    const p = this.p, lv = this.level;
    // Gerade verschwundener Gegner: Stelle im Auge behalten
    let last = null; for (const k of this.known.values()) if (t - k.t < 3 && k.aware > 0.3 && (!last || k.t > last.t)) last = k;
    let at = last ? { x: last.x, y: last.y + 1.4, z: last.z } : t < this.lookUntil ? this.lookAt : null;
    if (!at && this.walk.arrived && this.goal?.watch?.length) {
      const list = this.goal.watch;
      if (t > this.sweepAt) { this.sweepAt = t + rnd(1.6, 4); this.sweep = Math.floor(Math.random() * list.length); this.jitter = rnd(-0.12, 0.12); }
      const w = list[this.sweep % list.length]; this.look(yawTo(p, w) + (this.jitter || 0), Math.atan2(w.y - p.eye, Math.hypot(w.x - p.x, w.z - p.z)), lv, dt);
      return;
    }
    at ||= this.ahead;
    if (at && Math.hypot(at.x - p.x, at.z - p.z) > 0.6) { this.look(yawTo(p, at), Math.atan2(at.y - p.eye, Math.hypot(at.x - p.x, at.z - p.z)), lv, dt); return; }
    const v = p.motor; if (v.speed > 1) this.look(Math.atan2(-v.vx, -v.vz), 0, lv, dt); else this.look(p.yaw, 0, lv, dt);
  }
  look(yaw, pitch, lv, dt) { this.turn(yaw, clamp(pitch, -0.9, 0.9), 120 + lv.turn * 0.5, 7, dt); }

  keepApart(move) {
    const p = this.p; let x = 0, z = 0;
    for (const q of this.s.players) {
      if (q === p || !q.alive || Math.abs(q.y - p.y) > 1.5) continue;
      const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
      if (d < 0.75) { const k = (0.75 - d) / 0.75; x += d > 0.01 ? (dx / d) * k : Math.cos(p.id) * k; z += d > 0.01 ? (dz / d) * k : Math.sin(p.id) * k; }
    }
    if (!x && !z) return move;
    const mx = (move?.x || 0) + x * 0.8, mz = (move?.z || 0) + z * 0.8, l = Math.hypot(mx, mz);
    if (l < 0.15) return move;
    return { x: mx / Math.max(1, l), z: mz / Math.max(1, l), jump: move?.jump };
  }
}
