// Hände: eine Waffe ziehen, schießen, nachladen, zoomen, zustechen, Granaten werfen.
// Derselbe Code läuft beim Spieler (im Client) und bei den Bots (im Server). So gelten für beide die gleichen Regeln.
//
// Die Klasse rechnet nur den Ablauf. Was dabei passiert, meldet sie über emit(art, daten):
//   'draw'     { weapon, slot }              Waffe gezogen
//   'fire'     { weapon, gun, dirs, t }      ein Schuss, dirs = Richtung jeder Kugel
//   'dryfire'  { weapon }                    Abzug bei leerem Magazin
//   'reload'   { weapon, phase, gun }        phase: start, magout, magin, bolt, shell, end, cancel
//   'bolt'     { weapon }                    Repetieren
//   'zoom'     { weapon, level }
//   'slash'    { weapon, heavy, fast }       Messerhieb
//   'pin'      { weapon, short }             Granate wurfbereit
//   'throw'    { weapon, power }             Granate geworfen, power 0..1
import { WEAPONS } from '../core/weapons.js';
import { rng } from '../core/mathx.js';
import { Recoil, pelletDirs } from './recoil.js';
import { idInSlot, bestSlot, removeGrenade } from './inventory.js';
import { GUN, THROW } from './tuning.js';

const FAST_SLASH = 0.75;        // so lange (s) nach einem Hieb gilt der nächste als schneller Folgehieb

export class Hands {
  constructor({ inv, emit, seed = 1, autoReload = true }) {
    this.inv = inv; this.emit = emit; this.autoReload = autoReload;
    this.rand = rng(seed);
    this.recoil = new Recoil();
    this.reset(0);
  }

  // Anfang eines Lebens: beste Waffe in die Hand, nichts läuft mehr
  reset(t) {
    this.slot = 0; this.id = null; this.uid = 0; this.prev = 0;
    this.reload = null; this.zoom = 0; this.rezoom = 0; this.pin = null; this.back = 0;
    this.readyAt = 0; this.nextShot = 0; this.wantShot = -9; this.wantAlt = -9; this.boltAt = 0; this.lastSlash = -9; this.wantReload = false; this.dry = false; this.holding = false;
    this.select(bestSlot(this.inv), t);
  }

  get gun() { return this.slot === 1 || this.slot === 2 ? this.inv[this.slot] : null; }
  get weapon() { return WEAPONS[this.id]; }

  // Laufgeschwindigkeit mit dieser Waffe
  maxSpeed() {
    const w = this.weapon;
    return (this.zoom > 0 && w.speedZoom) || w.speed;
  }

  // ---------------------------------------------------------------- Waffe wechseln

  // Wählt einen Platz (1 bis 5). nade = bestimmte Granate. Liefert false, wenn dort nichts ist.
  select(slot, t, nade = null) {
    let id = idInSlot(this.inv, slot);
    if (slot === 4) {
      const have = this.inv[4];
      if (nade && have.includes(nade)) id = nade;
      else if (this.slot === 4 && have.length) {
        // Taste 4 noch einmal gedrückt: nächste Granatenart
        const kinds = [...new Set(have)];
        id = kinds[(kinds.indexOf(this.id) + 1) % kinds.length];
      }
    }
    if (!id) return false;
    const uid = slot === 1 || slot === 2 ? this.inv[slot].uid : 0;
    if (slot === this.slot && id === this.id && uid === this.uid) return false;
    this.cancelReload(t);
    if (this.zoom) { this.zoom = 0; this.emit('zoom', { weapon: this.id, level: 0 }); }
    if (this.slot && this.slot !== slot) this.prev = this.slot;
    this.slot = slot; this.id = id; this.uid = uid;
    this.pin = null; this.back = 0; this.rezoom = 0; this.boltAt = 0; this.wantReload = false; this.wantShot = -9; this.dry = false;
    this.readyAt = t + WEAPONS[id].draw; this.nextShot = this.readyAt;
    this.recoil.setWeapon(id);
    this.emit('draw', { weapon: id, slot });
    return true;
  }

  // Taste "letzte Waffe"
  selectLast(t) {
    if (this.prev && this.prev !== this.slot && this.select(this.prev, t)) return true;
    return this.select([1, 2, 3].find((slot) => slot !== this.slot && idInSlot(this.inv, slot)), t);
  }

  // Mausrad: nächster oder voriger belegter Platz
  cycle(dir, t) {
    const all = [];
    for (const slot of [1, 2, 3, 4, 5]) {
      if (slot === 4) for (const id of new Set(this.inv[4])) all.push([4, id]);
      else if (idInSlot(this.inv, slot)) all.push([slot, null]);
    }
    let i = all.findIndex(([s, id]) => s === this.slot && (id === null || id === this.id));
    if (i < 0) i = 0;
    const [slot, id] = all[(i + dir + all.length) % all.length];
    return this.select(slot, t, id);
  }

  // Ist die Waffe in der Hand noch da? Sonst eine andere ziehen (nach Ablegen, Kauf, Wurf, Legen der Bombe)
  check(t) {
    const here = this.slot === 4 ? this.inv[4].includes(this.id) : this.slot === 3 ? true : this.slot === 5 ? this.inv[5]
      : this.inv[this.slot]?.uid === this.uid;
    if (here || this.back) return;
    const slot = this.slot;
    this.reload = null; this.slot = 0;
    if (slot < 3 && this.inv[slot]) this.select(slot, t);      // neue Waffe im selben Platz
    else if (!this.prev || this.prev === slot || !this.select(this.prev, t)) this.select(bestSlot(this.inv), t);
  }

  // ---------------------------------------------------------------- Nachladen

  canReload() {
    const g = this.gun;
    return !!g && !this.reload && g.reserve > 0 && g.mag < WEAPONS[g.id].mag;
  }
  startReload(t) {
    if (!this.canReload()) return false;
    const w = this.weapon, r = w.reload;
    if (this.zoom) { this.zoom = 0; this.emit('zoom', { weapon: this.id, level: 0 }); }
    this.rezoom = 0;
    this.reload = r.perShell
      ? { start: t, next: t + r.begin + r.time, shells: Math.min(w.mag - this.gun.mag, this.gun.reserve), done: 0, end: 0 }
      : { start: t, step: 0, end: t + r.time, marks: [[r.magOut, 'magout'], [r.magIn, 'magin'], [r.bolt, 'bolt']] };
    this.emit('reload', { weapon: this.id, phase: 'start', gun: this.gun, shells: this.reload.shells || 0 });
    return true;
  }
  cancelReload(t) {
    if (!this.reload) return;
    this.reload = null;
    this.emit('reload', { weapon: this.id, phase: 'cancel', gun: this.gun });
    this.readyAt = Math.max(this.readyAt, t + 0.15);
  }
  // Fortschritt 0..1 oder null
  reloadShare(t) {
    const r = this.reload; if (!r) return null;
    if (r.marks) return Math.min(1, (t - r.start) / (r.end - r.start));
    const w = this.weapon.reload, all = w.begin + r.shells * w.time + w.end;
    return Math.min(1, (t - r.start) / all);
  }
  updateReload(t) {
    const r = this.reload, g = this.gun; if (!r || !g) return;
    const w = this.weapon;
    if (r.marks) {
      const total = r.end - r.start;
      while (r.step < 3 && t >= r.start + r.marks[r.step][0] * total) {
        const phase = r.marks[r.step++][1];
        if (phase === 'magin') { const n = Math.min(w.mag - g.mag, g.reserve); g.mag += n; g.reserve -= n; }
        this.emit('reload', { weapon: this.id, phase, gun: g });
      }
      if (t >= r.end) this.endReload(t);
      return;
    }
    // Einzelladen: Patrone für Patrone
    while (!r.end && t >= r.next) {
      g.mag++; g.reserve--; r.done++;
      this.emit('reload', { weapon: this.id, phase: 'shell', gun: g });
      if (g.mag >= w.mag || g.reserve <= 0) r.end = r.next + w.reload.end; else r.next += w.reload.time;
    }
    if (r.end && t >= r.end) this.endReload(t);
  }
  endReload() {
    this.reload = null;
    this.emit('reload', { weapon: this.id, phase: 'end', gun: this.gun });
  }

  // ---------------------------------------------------------------- Ein Schritt

  // inp = { fire, alt (gehalten), firePress, altPress, reload (gedrückt), yaw, pitch, blocked }
  //   blocked: Kaufphase, Legen oder Entschärfen. Wechseln und Nachladen geht, Schießen nicht.
  // mot = { speed, maxSpeed, onGround, crouch }
  update(t, dt, inp, mot) {
    this.recoil.update(t, dt, mot.onGround);
    this.check(t);
    if (inp.firePress) this.wantShot = t;
    if (inp.altPress) this.wantAlt = t;
    if (inp.reload) this.wantReload = true;
    if (this.back && t >= this.back) { this.back = 0; this.afterThrow(t); }
    this.updateReload(t);
    const w = this.weapon;
    if (w.cls === 'knife') this.knife(t, inp);
    else if (w.cls === 'grenade') this.grenade(t, inp);
    else if (w.cls !== 'bomb') this.shoot(t, inp, mot);
    if (this.boltAt && t >= this.boltAt) { this.boltAt = 0; this.emit('bolt', { weapon: this.id }); }
  }

  shoot(t, inp, mot) {
    const w = this.weapon, g = this.gun, gap = 60 / w.rpm;
    // Zielfernrohr
    if (w.zoom) {
      if (this.rezoom && t >= this.nextShot && !this.reload) { this.setZoom(this.rezoom, t); this.rezoom = 0; }
      if (t - this.wantAlt < GUN.pressBuffer && t >= this.readyAt && !this.reload && !inp.blocked) {
        this.wantAlt = -9;
        if (this.rezoom) this.rezoom = 0; else this.setZoom((this.zoom + 1) % (w.zoom.length + 1), t);
      }
    }
    if (this.wantReload && t >= this.readyAt) {
      this.wantReload = false;
      if (t >= this.nextShot || !w.bolt) this.startReload(t); else this.wantReload = true;
    }
    // Bleibt der Abzug gedrückt, läuft der Takt genau weiter, auch wenn die Bildrate schwankt.
    const chain = this.holding; this.holding = !!w.auto && inp.fire && !inp.blocked;
    if (inp.blocked) return;
    const click = t - this.wantShot < GUN.pressBuffer, wants = w.auto ? inp.fire || click : click;
    // Einzelladen lässt sich durch Schießen unterbrechen
    if (wants && this.reload && !this.reload.marks && g.mag > 0) this.cancelReload(t);
    if (!wants) this.dry = false;
    if (g.mag <= 0) {
      if (wants && !this.reload && t >= this.readyAt) {
        this.wantShot = -9;
        if (!this.dry) { this.dry = true; this.emit('dryfire', { weapon: this.id }); }
      }
      if (this.autoReload && !this.reload && g.reserve > 0 && t >= this.nextShot && t - this.recoil.last > 0.18 && t >= this.readyAt) this.startReload(t);
      return;
    }
    if (!wants || this.reload || t < this.readyAt || t < this.nextShot) return;
    if (!chain || this.nextShot < t - 2 * gap) this.nextShot = t;
    do {
      const spread = this.recoil.spread(this.zoom, mot, t);
      const dirs = pelletDirs(this.id, inp.yaw, inp.pitch, this.recoil, spread, this.rand);
      g.mag--; this.wantShot = -9;
      this.recoil.shot(t);
      this.nextShot += gap;
      this.emit('fire', { weapon: this.id, gun: g, dirs, t, spread });
    } while (chain && g.mag > 0 && t >= this.nextShot);
    if (w.bolt || w.pump) {
      if (g.mag > 0) this.boltAt = t + Math.min(0.42, gap * 0.4);
      if (this.zoom) { const z = this.zoom; this.setZoom(0, t); this.rezoom = z; }
    }
  }

  setZoom(level, t) {
    if (level === this.zoom) return;
    this.zoom = level; this.recoil.zoomAt = t;
    this.emit('zoom', { weapon: this.id, level });
  }

  knife(t, inp) {
    if (inp.blocked || t < this.readyAt || t < this.nextShot) return;
    const light = inp.fire || t - this.wantShot < GUN.pressBuffer, heavy = !light && (inp.alt || t - this.wantAlt < GUN.pressBuffer);
    if (!light && !heavy) return;
    this.wantShot = this.wantAlt = -9;
    const w = this.weapon, fast = light && t - this.lastSlash < FAST_SLASH;
    this.nextShot = t + 60 / (heavy ? w.rpmHeavy : w.rpm);
    this.lastSlash = t;
    this.emit('slash', { weapon: this.id, heavy, fast });
  }

  // Granate: drücken = Sicherung raus, loslassen = werfen. Rechts wirft kurz, beide Tasten mittelweit.
  grenade(t, inp) {
    if (this.back) return;
    if (!this.pin) {
      const l = t - this.wantShot < 0.3 || inp.fire, r = t - this.wantAlt < 0.3 || inp.alt;
      if ((l || r) && t >= this.readyAt && !inp.blocked) {
        this.pin = { at: t, left: l, right: r };
        this.wantShot = this.wantAlt = -9;
        this.emit('pin', { weapon: this.id, short: !l });
      }
      return;
    }
    if (inp.blocked) { this.pin = null; return; }
    this.pin.left ||= inp.fire; this.pin.right ||= inp.alt;
    if (inp.fire || inp.alt || t - this.pin.at < 0.12) return;
    const power = this.pin.left ? (this.pin.right ? 0.5 : 1) : 0;
    this.pin = null;
    removeGrenade(this.inv, this.id);
    this.back = t + THROW.switchBack;
    this.emit('throw', { weapon: this.id, power });
  }
  afterThrow(t) {
    const prev = this.prev && this.prev !== 4 ? this.prev : 0;
    this.slot = 0;
    if (!prev || !this.select(prev, t)) this.select(bestSlot(this.inv), t);
  }
}
