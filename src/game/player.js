// Ein Spieler aus Sicht des Servers, egal ob Mensch oder Bot.
import { FLAG, PLAYER } from '../core/const.js';
import { weaponIndex } from '../core/weapons.js';
import { lerp, clamp } from '../core/mathx.js';
import { startInventory } from './inventory.js';
import { RateGuard } from './protocol.js';

const HISTORY = 24;            // so viele alte Positionen merkt sich der Server je Spieler
const HISTORY_STEP = 0.04;     // Abstand dazwischen in s, zusammen also rund eine Sekunde
// Diese Angaben über die Haltung darf der Client selbst machen, alles andere weiß der Server besser.
const CLIENT_FLAGS = FLAG.GROUND | FLAG.CROUCH | FLAG.WALK | FLAG.FIRING | FLAG.RELOADING | FLAG.SCOPED | FLAG.THROWING | FLAG.BLIND;

const GROUND = {};             // wird bei jeder Bodenabfrage wiederverwendet

export class Player {
  constructor(id, { name, bot = false, peer = null }) {
    this.id = id; this.name = name; this.bot = bot; this.peer = peer;
    this.team = null; this.alive = false; this.hp = 0; this.money = 0;
    this.inv = startInventory('a');
    this.survived = false;                 // hat die letzte Runde überlebt und behält seine Waffen
    this.k = 0; this.d = 0; this.a = 0; this.mvp = 0; this.ping = 0;
    // Lage in der Welt. mover >= 0: steht auf einem bewegten Teil, rx/ry/rz ist dann die Lage relativ dazu.
    this.x = 0; this.y = 0; this.z = 0; this.vx = 0; this.vy = 0; this.vz = 0;
    this.yaw = 0; this.pitch = 0; this.crouch = 0; this.flags = 0; this.weapon = 'cutter';
    this.mover = -1; this.rx = 0; this.ry = 0; this.rz = 0;
    this.beltX = 0; this.beltZ = 0;        // Tempo des Gurts unter den Füßen
    this.stateTime = 0;                    // Zeit der letzten Bewegungsdaten
    this.life = 0; this.waiting = false;   // Nummer des Einstiegs; waiting: Client hat ihn noch nicht übernommen
    this.history = []; this.historyAt = 0;
    this.damageBy = new Map();             // Schaden je Angreifer in diesem Leben
    this.lastFlashBy = null; this.blindUntil = 0;
    this.roundKills = 0; this.roundDamage = 0;
    this.respawnAt = 0; this.shieldUntil = 0; this.slowUntil = 0;
    this.use = null;                       // { kind: 'plant'|'defuse', start, x, y, z }
    this.rate = new RateGuard(); this.reloading = null; this.lastSlash = -9;
    this.stepWay = 0; this.spotted = false; this.spottedUntil = 0;
    this.motor = null; this.hands = null; this.brain = null;   // nur bei Bots
  }

  get eye() { return this.y + lerp(PLAYER.eye, PLAYER.crouchEye, this.crouch); }
  get human() { return !this.bot; }

  resetStats() { this.k = 0; this.d = 0; this.a = 0; this.mvp = 0; }

  // Bewegungsdaten eines Menschen übernehmen
  takeState(time, s, world) {
    this.stateTime = time;
    this.mover = s.mover >= 0 && world.mover(s.mover) ? s.mover : -1;
    this.rx = s.x; this.ry = s.y; this.rz = s.z;
    this.vx = s.vx; this.vy = s.vy; this.vz = s.vz;
    this.yaw = s.yaw; this.pitch = clamp(s.pitch, -1.57, 1.57); this.crouch = clamp(s.crouch, 0, 1);
    this.flags = s.flags & CLIENT_FLAGS;
    this.place(world);
    const v = this.mover < 0 && this.flags & FLAG.GROUND ? world.ground(this.x, this.y + 0.05, this.z, 0.3, 'solid', GROUND)?.conveyor : null;
    this.beltX = v ? v[0] : 0; this.beltZ = v ? v[2] : 0;
  }
  // Lage in der Welt aus der gemeldeten Lage berechnen
  place(world) {
    const m = this.mover >= 0 ? world.mover(this.mover) : null;
    this.x = this.rx + (m ? m.x : 0); this.y = this.ry + (m ? m.y : 0); this.z = this.rz + (m ? m.z : 0);
  }
  // Lage eines Bots aus seinem Motor übernehmen
  takeMotor(world) {
    const m = this.motor;
    this.x = m.x; this.y = m.y; this.z = m.z; this.vx = m.vx; this.vy = m.vy; this.vz = m.vz;
    this.yaw = m.yaw; this.pitch = m.pitch; this.crouch = m.crouch;
    this.mover = m.moverId ?? -1;
    const p = this.mover >= 0 ? world.mover(this.mover) : null;
    this.rx = m.x - (p ? p.x : 0); this.ry = m.y - (p ? p.y : 0); this.rz = m.z - (p ? p.z : 0);
  }

  allFlags(t) {
    let f = this.flags & CLIENT_FLAGS;
    if (this.alive) f |= FLAG.ALIVE;
    if (this.inv[5]) f |= FLAG.HAS_BOMB;
    if (this.inv.armor > 0) f |= FLAG.VEST;
    if (this.inv.helmet) f |= FLAG.HELMET;
    if (this.inv.kit) f |= FLAG.KIT;
    if (this.use) f |= this.use.kind === 'plant' ? FLAG.PLANTING : FLAG.DEFUSING;
    if (this.bot && t < this.blindUntil) f |= FLAG.BLIND;
    return f;
  }

  // Zustand für den Schnappschuss. Bewegungsdaten von Menschen sind schon etwas alt,
  // deshalb wird die Lage mit der Geschwindigkeit bis zum Zeitpunkt t weitergerechnet.
  toState(t, frozen) {
    const dt = this.bot ? 0 : clamp(t - this.stateTime, 0, 0.12);
    const air = !(this.flags & FLAG.GROUND);
    return {
      id: this.id, x: this.rx + (this.vx + this.beltX) * dt, y: this.ry + (air ? this.vy * dt : 0), z: this.rz + (this.vz + this.beltZ) * dt,
      vx: this.vx, vy: this.vy, vz: this.vz, yaw: this.yaw, pitch: this.pitch, crouch: this.crouch,
      flags: this.allFlags(t) | (frozen ? FLAG.FROZEN : 0), weapon: Math.max(0, weaponIndex(this.weapon)), mover: this.mover,
    };
  }

  // Alte Positionen merken, um gemeldete Treffer zu prüfen
  remember(t) {
    if (t < this.historyAt) return;
    this.historyAt = t + HISTORY_STEP;
    const h = this.history.length < HISTORY ? {} : this.history.shift();
    h.t = t; h.x = this.x; h.y = this.y; h.z = this.z;
    this.history.push(h);
  }
  // Kleinster Abstand eines Punktes zur Figur in der letzten Zeit
  nearestPast(p, since) {
    let best = this.gap(p, this);
    for (const h of this.history) if (h.t >= since) best = Math.min(best, this.gap(p, h));
    return best;
  }
  gap(p, at) {
    const y = clamp(p.y, at.y, at.y + PLAYER.height);
    return Math.hypot(p.x - at.x, p.y - y, p.z - at.z);
  }
}
