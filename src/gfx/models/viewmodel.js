// Ich-Sicht: Waffe, Hände und alle Bewegungen dazu.
// Aufbau: root (sitzt an der Kamera) -> hold (Lage der Waffe im Bild) -> Waffe mit beweglichen Teilen, dazu zwei Arme mit Skelett.
// Jede Bewegung ist eine Funktion von p = 0..1 und schreibt Zahlen in eine Pose. Beim Wechsel wird weich übergeblendet.
import * as THREE from 'three';
import { WEAPONS } from '../../core/weapons.js';
import { clamp, damp, smooth } from '../../core/mathx.js';
import { loadWeapon, nodes, asset } from './loader.js';
import { getShared } from './material.js';
import { MAT } from './palette.js';

const FORE = 0.265, UPPER = 0.29, D = Math.PI / 180;
// Lage der Waffe im Bild: Ort des Griffs in Metern vor der Kamera, Drehung in Grad (Neigen, Drehen, Rollen)
const HOLD = {
  rifle: [0.105, -0.128, -0.265, 0.6, 2.4, 0], sniper: [0.108, -0.128, -0.255, 0.4, 2.0, 0], shotgun: [0.105, -0.122, -0.255, 0.8, 2.6, 0], smg: [0.100, -0.122, -0.285, 0.6, 2.6, 0],
  pistol: [0.072, -0.112, -0.385, 0.8, 2.6, 0], knife: [0.128, -0.122, -0.300, 24, 24, 12], grenade: [0.120, -0.118, -0.330, 6, 10, -4], bomb: [0.02, -0.235, -0.440, 26, 0, 0],
};
const KICK = { rifle: [0.020, 1.5], sniper: [0.060, 5.0], shotgun: [0.050, 5.0], smg: [0.012, 1.0], pistol: [0.022, 5.5] };   // Rückstoß im Bild: Meter nach hinten, Grad nach oben
const TRAVEL = { rifle: 0.062, smg: 0.046, pistol: 0.034, shotgun: 0.056, sniper: 0.075 };                                     // Weg des Verschlusses
const REST = { p: [0.025, 0.004, 0.100], q: [-0.148, 0, 0, 0.989], f: [18, 45, 20, 45, 80, 40, 45, 82, 42, 45, 80, 42, 10, 15, 20, 20] };
const RESTL = { p: [-0.045, -0.03, 0.02], q: [0, -0.35, 0.35, 0.87], f: [50, 50, 30, 50, 50, 30, 50, 50, 30, 50, 50, 30, 5, 5, 10, 10] };
const OPEN = [14, 18, 10, 14, 18, 10, 16, 20, 12, 18, 22, 14, 0, 0, 5, 5], HOOK = [62, 78, 40, 66, 80, 42, 70, 82, 44, 70, 82, 44, 10, 18, 20, 12];

// Wert aus Stützpunkten [Zeit, Wert], dazwischen weich
function key(p, ...k) {
  if (p <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (p < k[i][0]) { const a = k[i - 1], b = k[i], t = (p - a[0]) / (b[0] - a[0] || 1); return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t); }
  return k[k.length - 1][1];
}
const frameOf = (g) => ({ p: new THREE.Vector3(...g.p), q: new THREE.Quaternion(...g.q).normalize(), f: Float32Array.from(g.f) });
const newPose = () => ({ w: new Float32Array(6), m: new Float32Array(6), bolt: 0, slide: 0, pump: 0, lift: 0, trig: 0, sh: new Float32Array(3), magOn: 1, shOn: 0, on: 1, pin: 1, L: frameOf(RESTL), R: frameOf(REST) });
const NUM = ['bolt', 'slide', 'pump', 'lift', 'trig'];

export class ViewModel {
  constructor({ gfx, arms, models }) {
    this.gfx = gfx; this.models = models; this.root = new THREE.Group(); this.root.name = 'ichsicht'; this.hold = new THREE.Group(); this.root.add(this.hold);
    this.id = null; this.team = 'a'; this.t = 0; this.act = null; this.queue = []; this.time = 0; this.blend = 1; this.phase = 0; this.loading = 0; this.load = 0; this.hidden = 0; this.away = 0;
    this.pose = newPose(); this.last = newPose(); this.from = newPose();
    this.sp = { z: 0, vz: 0, rx: 0, vrx: 0, ry: 0, vry: 0, y: 0, vy: 0 }; this.cyc = 9; this.sway = [0, 0]; this.bob = 0; this.duck = 0; this.air = 0; this.wasGround = true; this.fallV = 0;
    this.grips = null; fetch(asset('models/weapons/grips.json')).then((r) => (r.ok ? r.json() : null)).then((g) => { this.grips = g; if (this.id) this.useGrips(); }).catch(() => {});
    this.lookup(arms); if (gfx?.viewScene) gfx.viewScene.add(this.root);
    this.v = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3()); this.qq = [0, 1, 2].map(() => new THREE.Quaternion()); this.mt = new THREE.Matrix4(); this.eu = new THREE.Euler();
  }

  // Arme vorbereiten: Knochen merken, je Team eigene Stofffarben
  lookup(arms) {
    this.arm = {}; if (!arms) return;
    const g = arms.scene; g.updateMatrixWorld(true); this.root.add(g);
    const n = nodes(g), S = getShared(); if (!S.arms) { S.arms = S.world; }
    for (const s of ['R', 'L']) {
      const mesh = n['arm' + s], bones = {}; mesh.frustumCulled = false;
      for (const b of ['upper', 'fore', 'hand']) bones[b] = n[b + s];
      bones.f = ['index', 'middle', 'ring', 'pinky'].map((f) => [1, 2, 3].map((i) => n[f + i + s])); bones.t = [1, 2, 3].map((i) => n['thumb' + i + s]);
      const at = mesh.geometry.attributes._mat, a = Uint8Array.from(at.array), stride = at.isInterleavedBufferAttribute ? at.data.stride : at.itemSize, off = at.offset || 0, map = {};
      for (const k of ['glove', 'coat', 'sleeve']) map[MAT[k + '_a']] = MAT[k + '_d']; map[MAT.fabric_orange] = MAT.stripe;
      const src = new Uint8Array(at.count * 4), dst = new Uint8Array(at.count * 4);
      for (let i = 0; i < at.count; i++) for (let c = 0; c < 4; c++) { const v = a[i * stride + off + c]; src[i * 4 + c] = v; dst[i * 4 + c] = c === 0 ? map[v] ?? v : v; }
      const ga = mesh.geometry, gd = ga.clone(); ga.setAttribute('_mat', new THREE.BufferAttribute(src, 4)); gd.setAttribute('_mat', new THREE.BufferAttribute(dst, 4));
      this.arm[s] = { mesh, bones, geo: { a: ga, d: gd }, side: s === 'R' ? 1 : -1 };
    }
  }

  setArmMaterial(m) { for (const s in this.arm) this.arm[s].mesh.material = m; }

  setWeapon(id, { team } = {}) {
    if (team) { this.team = team; for (const s in this.arm) this.arm[s].mesh.geometry = this.arm[s].geo[team] || this.arm[s].geo.a; }
    if (id === this.id) return; this.id = id; this.loading = 0; this.load = 0; this.act = null; this.cyc = 9; this.away = 0;
    const w = WEAPONS[id]; this.w = w; this.cls = w?.cls || 'pistol'; this.useGrips();
    if (this.model) { this.model.removeFromParent(); this.model = null; }
    loadWeapon(id, 'view').then((g) => {
      if (this.id !== id) return; if (this.model) this.model.removeFromParent();
      this.model = g; this.n = nodes(g); this.hold.add(g);
      for (const k of ['mag', 'bolt', 'slide', 'pump', 'trigger', 'shell', 'pin', 'lever']) if (this.n[k] && !this.n[k].userData.rest) this.n[k].userData.rest = this.n[k].position.clone();
      for (const k of ['mag', 'bolt', 'slide', 'pump', 'trigger', 'shell', 'pin']) if (this.n[k]) { this.n[k].position.copy(this.n[k].userData.rest); this.n[k].rotation.set(0, 0, 0); this.n[k].visible = k !== 'shell'; }
    }).catch((e) => console.warn('Waffe fehlt', id, e.message));
  }

  useGrips() {
    const g = this.grips?.[this.id] || {}; this.gR = frameOf(g.R || REST); this.gL = frameOf(g.L || RESTL); this.gM = frameOf(g.M || g.L || RESTL); this.gB = frameOf(g.B || g.L || RESTL); this.gP = g.P ? frameOf(g.P) : this.gL;
  }

  get rel() { return this.w?.reload; }
  has(k) { return !!this.n?.[k] && !!this.model; }

  // Bewegung starten. Liefert ihre Dauer in Sekunden.
  play(action, opts = {}) {
    const w = this.w; if (!w) return 0; let dur = 0;
    if (action === 'inspect') return 0;                                                                     // folgt in der zweiten Runde
    if (action === 'cancel') { this.loading = 0; this.start(null, 0); return 0; }
    if (action === 'fire') {
      const k = KICK[this.cls]; if (!k) return 0; const s = this.sp, r = Math.random() - 0.5;
      s.vz += k[0] * 26; s.vrx += k[1] * D * 30; s.vry += r * k[1] * D * 14; this.cyc = 0; this.loading = 0;
      if (this.act && this.act.name !== 'draw') this.start(null, 0); return 60 / w.rpm;
    }
    if (action === 'bolt' && w.pump) action = 'pump';
    if (action === 'draw') dur = w.draw || 0.8;
    else if (action === 'reload') { if (!w.reload) return 0; if (w.reload.perShell) return this.play('shellStart'); dur = w.reload.time; }
    else if (action === 'shellStart') { this.loading = 1; dur = w.reload?.begin || 0.45; }
    else if (action === 'shell') { this.loading = 1; dur = w.reload?.time || 0.5; }
    else if (action === 'shellEnd') { this.loading = 0; dur = w.reload?.end || 0.5; }
    else if (action === 'bolt') dur = Math.min(1.15, (60 / w.rpm) * 0.86); else if (action === 'pump') dur = Math.min(0.62, (60 / w.rpm) * 0.75);
    else if (action === 'slash') { this.alt = !this.alt; dur = 0.42; } else if (action === 'stab') dur = 0.75;
    else if (action === 'throwReady') dur = 0.55; else if (action === 'throw') dur = 0.55;
    else if (action === 'plant') dur = 3.2; else if (action === 'defuse') { this.away = 1; return 0; }
    else if (action === 'plantStop' || action === 'defuseStop') { this.away = 0; this.start(null, 0); return 0; }
    this.start(action, opts.duration || dur, opts); return dur;
  }

  start(name, dur, opts) {
    this.copy(this.from, this.last); this.blend = 0; this.blendTime = name === 'draw' ? 0.001 : name === 'slash' || name === 'stab' ? 0.05 : 0.11;
    this.act = name ? { name, dur: Math.max(0.05, dur), t: 0, opts } : null; if (name === 'draw') { this.sp.vz = this.sp.z = this.sp.rx = this.sp.vrx = 0; }
  }

  // Testseite: Bewegung bei Anteil p einfrieren
  freeze(action, p) { if (action && action !== 'idle') { if (action === 'fire') { this.play('fire'); this.frozen = { fire: p }; return; } this.play(action); this.frozen = { p }; } else this.frozen = { idle: 1 }; }

  copy(a, b) {
    a.w.set(b.w); a.m.set(b.m); a.sh.set(b.sh); for (const k of NUM) a[k] = b[k]; a.magOn = b.magOn; a.shOn = b.shOn; a.on = b.on; a.pin = b.pin;
    for (const s of ['L', 'R']) { a[s].p.copy(b[s].p); a[s].q.copy(b[s].q); a[s].f.set(b[s].f); } return a;
  }

  // Hand zwischen zwei Haltungen bewegen
  mix(o, a, b, t) { t = smooth(t); o.p.lerpVectors(a.p, b.p, t); o.q.slerpQuaternions(a.q, b.q, t); for (let i = 0; i < 16; i++) o.f[i] = a.f[i] + (b.f[i] - a.f[i]) * t; return o; }
  // Haltung, die an einem bewegten Teil hängt
  attach(o, g, dx, dy, dz) { o.p.set(g.p.x + dx, g.p.y + dy, g.p.z + dz); o.q.copy(g.q); o.f.set(g.f); return o; }

  // ------------------------------------------------------------ Bewegungen
  evaluate(P) {
    const a = this.act, p = a ? clamp(a.t / a.dur, 0, 1) : 0, w = this.w, W = P.w, cls = this.cls;
    W.fill(0); P.m.fill(0); P.sh.fill(0); for (const k of NUM) P[k] = 0; P.magOn = 1; P.shOn = 0; P.on = 1; P.pin = 1; this.attach(P.R, this.gR, 0, 0, 0); this.attach(P.L, this.gL, 0, 0, 0);
    const T = this.tmpF || (this.tmpF = [frameOf(REST), frameOf(REST), frameOf(REST), frameOf(REST)]), off = T[3], one = cls === 'knife' || cls === 'grenade';
    off.p.set(-0.26, -0.40, 0.10); off.q.set(0.25, -0.25, 0.1, 0.93).normalize(); off.f.set(OPEN);
    if (one) this.attach(P.L, off, 0, 0, 0);
    if (this.loading || this.load > 0.001) {                                                                // Einzelpatronen: Waffe gekippt halten
      const k = smooth(this.load); W[0] -= 0.030 * k; W[1] += 0.030 * k; W[3] += 13 * k; W[4] += 10 * k; W[5] += 26 * k;
    }
    if (!a) { if (this.load > 0.01) this.shellHand(P, 0, this.load, off); return P; }
    const n = a.name;
    if (n === 'draw') {
      const k = 1 - Math.pow(1 - Math.min(1, p / 0.62), 3), o = Math.sin(Math.min(1, p / 0.62) * Math.PI) * 0.12; W[1] = -0.24 * (1 - k) + 0.010 * o; W[2] = 0.06 * (1 - k); W[3] = -46 * (1 - k) + 7 * o; W[4] = -16 * (1 - k); W[5] = 14 * (1 - k);
      if (!one) { const L = this.attach(T[0], this.gL, -0.06, -0.16, 0.10); this.mix(P.L, L, this.gL, (p - 0.28) / 0.36); }
      if (cls === 'knife') P.slide = 1 - Math.min(1, Math.floor(clamp((p - 0.35) / 0.4, 0, 1) * 5) / 5 + 0.0);
      else if (cls === 'pistol' || cls === 'smg' || cls === 'rifle') { const z = key(p, [0.55, 0], [0.68, 1], [0.74, 0]); if (cls === 'pistol') { P.slide = z; this.mix(P.L, T[1].f && this.mix(T[1], this.gL, this.attach(T[2], this.gB, 0, 0, z * TRAVEL.pistol), key(p, [0.30, 0], [0.54, 1], [0.76, 1], [0.94, 0])), this.gL, key(p, [0.76, 0], [0.95, 1])); if (p < 0.3) this.mix(P.L, this.attach(T[0], this.gL, -0.06, -0.16, 0.10), T[1], p / 0.3); W[3] += 4 * z; } }
    } else if (n === 'reload') this.reload(P, p, off, T);
    else if (n === 'shellStart') this.shellHand(P, 0, this.load, off);
    else if (n === 'shell') this.shellHand(P, p, 1, off);
    else if (n === 'shellEnd') this.shellHand(P, 0, this.load, off);
    else if (n === 'bolt') {
      const go = key(p, [0, 0], [0.16, 1], [0.78, 1], [1, 0]); P.lift = key(p, [0.15, 0], [0.28, 1], [0.64, 1], [0.76, 0]); P.bolt = key(p, [0.27, 0], [0.45, 1], [0.49, 1], [0.65, 0]);
      const an = P.lift * 58 * D, b = this.n?.boltGrip, B = this.gB, r = this.boltPos || (this.boltPos = new THREE.Vector3()); if (b) { r.copy(this.n.bolt.userData.rest); const x = B.p.x - r.x, y = B.p.y - r.y, bx = b.position.x, by = b.position.y, dx = bx * Math.cos(an) - by * Math.sin(an) - bx, dy = bx * Math.sin(an) + by * Math.cos(an) - by; this.attach(T[0], B, dx, dy, P.bolt * TRAVEL.sniper); this.mix(P.R, this.gR, T[0], go); }
      W[3] = key(p, [0, 0], [0.25, 3.5], [0.45, 6], [0.65, 2], [1, 0]); W[5] = key(p, [0, 0], [0.3, -9], [0.7, -7], [1, 0]); W[0] = key(p, [0, 0], [0.3, -0.012], [0.7, -0.012], [1, 0]); W[2] = key(p, [0.3, 0], [0.45, 0.014], [0.65, -0.006], [0.85, 0]);
    } else if (n === 'pump') {
      P.pump = key(p, [0.10, 0], [0.42, 1], [0.50, 1], [0.80, 0]); P.bolt = P.pump; this.attach(P.L, this.gL, 0, 0, P.pump * 0.082); W[3] = key(p, [0, 0], [0.42, 5], [0.80, -1.5], [1, 0]); W[5] = key(p, [0, 0], [0.4, -5], [1, 0]); W[2] = key(p, [0.1, 0], [0.42, 0.012], [0.8, -0.008], [1, 0]);
    } else if (n === 'slash') {
      const s = this.alt ? 1 : -1, k = key(p, [0, 0], [0.16, -0.55], [0.48, 1], [1, 0]); W[0] = -0.17 * k * (s > 0 ? 1 : 0.75) + (s < 0 ? -0.10 * Math.sin(p * Math.PI) : 0); W[1] = 0.055 * Math.sin(p * Math.PI) + (s < 0 ? 0.03 * k : -0.02 * k); W[2] = -0.10 * Math.sin(Math.min(1, p * 1.4) * Math.PI); W[4] = 52 * k; W[5] = (s > 0 ? -35 : 40) * Math.sin(p * Math.PI); W[3] = -14 * Math.sin(p * Math.PI);
    } else if (n === 'stab') {
      const k = key(p, [0, 0], [0.26, -0.5], [0.42, 1], [0.58, 0.9], [1, 0]); W[2] = -0.20 * k; W[0] = -0.075 * Math.max(0, k); W[1] = 0.045 * Math.max(0, k); W[3] = -20 * Math.max(0, k); W[4] = 14 * k; W[5] = -30 * Math.max(0, k);
    } else if (n === 'throwReady') {
      const t = key(p, [0, 0], [0.35, 1], [0.55, 1], [1, 0]); W[0] = -0.045 * t + 0.03 * key(p, [0.6, 0], [1, 1]); W[4] = 16 * t; W[1] = 0.02 * t + 0.045 * key(p, [0.6, 0], [1, 1]); W[2] = 0.05 * key(p, [0.6, 0], [1, 1]); W[3] = 14 * key(p, [0.6, 0], [1, 1]);
      const pin = this.n?.pin, g = T[0]; g.p.set(-0.075, (pin?.userData.rest?.y ?? 0.04) + 0.012, 0.055); g.q.set(0.05, -0.36, 0.12, 0.92).normalize(); g.f.set(HOOK); this.mix(P.L, off, g, key(p, [0.05, 0], [0.36, 1])); if (p > 0.44) { g.p.x -= key(p, [0.44, 0], [0.62, 0.16]); g.p.y -= key(p, [0.5, 0], [0.8, 0.12]); this.mix(P.L, g, off, key(p, [0.55, 0], [0.95, 1])); P.pin = 0; }
    } else if (n === 'throw') {
      const k = key(p, [0, 0], [0.30, 1], [1, 1]); W[0] = 0.03 * (1 - k) - 0.10 * k; W[1] = 0.045 * (1 - k) + 0.09 * Math.sin(Math.min(1, p / 0.4) * Math.PI) - 0.34 * key(p, [0.34, 0], [0.85, 1]); W[2] = 0.05 * (1 - k) - 0.20 * Math.sin(Math.min(1, p / 0.62) * Math.PI); W[3] = 14 - 62 * k; P.pin = 0; P.on = p < 0.30 ? 1 : 0; if (p > 0.3) for (let i = 0; i < 16; i++) P.R.f[i] += (OPEN[i] - P.R.f[i]) * smooth((p - 0.3) / 0.15);
    } else if (n === 'plant') {
      const k = key(p, [0, 0], [0.12, 1]), tap = Math.max(0, Math.sin(a.t * 13)) * (Math.sin(a.t * 2.1) > -0.6 ? 1 : 0); W[1] = -0.012 * k; W[3] = 14 * k; const g = T[0]; g.p.set(0.088, 0.105 - 0.013 * tap, 0.075 + 0.012 * Math.sin(a.t * 5.3)); g.q.set(-0.42, 0.12, 0.42, 0.79).normalize(); g.f.set(HOOK); g.f[0] = 22; g.f[1] = 26; g.f[2] = 12; this.mix(P.R, this.gR, g, k);
    }
    return P;
  }

  // Magazinwechsel in den Zeitmarken der Waffentabelle
  reload(P, p, off, T) {
    const r = this.rel, o = r.magOut, i = r.magIn, b = r.bolt, W = P.w, pist = this.cls === 'pistol', topMag = this.id === 'durchlauf50', sn = this.cls === 'sniper';
    const tilt = key(p, [0, 0], [o * 0.75, 1], [i + 0.02, 1], [b - 0.05, 0.45], [b + 0.03, 0.4], [0.985, 0]);
    W[0] = (pist ? -0.012 : -0.020) * tilt; W[1] = (pist ? 0.036 : 0.040) * tilt; W[2] = (pist ? 0.045 : 0.012) * tilt; W[3] = (pist ? 16 : topMag ? -6 : 13) * tilt; W[4] = (pist ? 13 : topMag ? 10 : 9) * tilt; W[5] = (pist ? -16 : topMag ? 14 : -24) * tilt;
    const jolt = Math.exp(-Math.pow((p - i) * 60, 2)) + 0.6 * Math.exp(-Math.pow((p - o) * 60, 2)); W[1] += 0.008 * jolt; W[3] += 1.6 * jolt;
    // Weg des Magazins: heraus, nach unten links aus dem Bild, neues von dort hinein
    const ax = topMag ? [-0.02, 0.055, 0.045] : pist || this.id === 'rolli10' ? [0, -0.115, this.id === 'rolli10' ? 0 : 0.035] : [0, -0.085, -0.030], fa = topMag ? [-0.24, -0.18, 0.10] : [-0.13, -0.42, 0.06], M = P.m;
    const x1 = p < o + 0.17 ? key(p, [o - 0.02, 0], [o + 0.05, 1]) : key(p, [i - 0.065, 1], [i, 0]), x2 = p < o + 0.17 ? key(p, [o + 0.03, 0], [o + 0.15, 1]) : key(p, [i - 0.19, 1], [i - 0.055, 0]);
    for (let k = 0; k < 3; k++) M[k] = ax[k] * x1 * (1 - x2) + (ax[k] + fa[k]) * x2; M[3] = (topMag ? -10 : pist ? 6 : -16) * x1 * (1 - x2 * 0.3); M[5] = 12 * x2; P.magOn = p > o + 0.155 && p < i - 0.195 ? 0 : 1;
    const m = this.attach(T[0], this.gM, M[0], M[1], M[2]), bz = key(p, [b - 0.05, 0], [b - 0.004, 1], [b + 0.004, 1], [b + 0.022, 0]), g = this.gL;
    P[pist ? 'slide' : 'bolt'] = bz; const B = this.attach(T[1], this.gB, 0, 0, bz * TRAVEL[this.cls]);
    if (sn) { P.lift = key(p, [b - 0.09, 0], [b - 0.055, 1], [b + 0.03, 1], [b + 0.065, 0]); P.bolt = bz; }
    if (p < o * 0.78) this.mix(P.L, g, m, p / (o * 0.78)); else if (p < i + 0.035) this.attach(P.L, m, 0, 0, 0);
    else if (sn) { this.mix(P.L, m, g, (p - i - 0.035) / 0.16); const an = P.lift * 58 * D, n = this.n?.boltGrip; if (n) { const x = n.position.x, y = n.position.y; this.attach(T[2], this.gB, x * Math.cos(an) - y * Math.sin(an) - x, x * Math.sin(an) + y * Math.cos(an) - y, P.bolt * TRAVEL.sniper); this.mix(P.R, this.gR, T[2], key(p, [b - 0.16, 0], [b - 0.095, 1], [b + 0.07, 1], [0.985, 0])); } }
    else if (p < b + 0.012) this.mix(P.L, m, B, (p - i - 0.035) / Math.max(0.02, b - 0.055 - i - 0.035)); else this.mix(P.L, B, g, (p - b - 0.012) / (0.985 - b - 0.012));
    if (sn) W[5] = -14 * tilt - 6 * key(p, [b - 0.15, 0], [b - 0.06, 1], [b + 0.06, 1], [0.98, 0]);
  }

  // Linke Hand schiebt eine Patrone von unten ins Röhrenmagazin
  shellHand(P, p, k, off) {
    const T = this.tmpF, l = this.n?.load, g = T[0], s = this.n?.shell; g.p.copy(this.gL.p); if (l) g.p.set(l.position.x - 0.030, l.position.y - 0.052, l.position.z + 0.070); g.q.set(0.30, -0.30, 0.30, 0.86).normalize(); g.f.set(HOOK);
    const far = key(p, [0, 0.35], [0.34, 1], [0.62, 0.12], [0.80, 0], [1, 0.35]), push = key(p, [0.62, 0], [0.80, 1], [0.92, 1], [1, 0]); g.p.x -= 0.05 * far; g.p.y -= 0.13 * far; g.p.z += 0.05 * far - 0.022 * push;
    this.mix(P.L, this.gL, g, k); P.sh[0] = -0.05 * far; P.sh[1] = -0.13 * far + 0.010 * push; P.sh[2] = 0.05 * far - 0.022 * push; P.shOn = p > 0.30 && p < 0.80 && k > 0.6 ? 1 : 0; P.w[1] += 0.006 * push; P.w[3] += 1.2 * push;
  }

  // ------------------------------------------------------------ Bild für Bild
  update(dt, m = {}) {
    if (!this.w) { this.root.visible = false; return; }
    dt = Math.min(dt, 0.05); this.time += dt; const cam = this.gfx?.viewCamera, s = this.sp, fr = this.frozen;
    this.root.visible = m.visible !== false && !(m.zoom > 0) && !!this.model; if (cam) { cam.updateMatrixWorld(); this.root.position.setFromMatrixPosition(cam.matrixWorld); this.root.quaternion.setFromRotationMatrix(cam.matrixWorld); }
    this.load = damp(this.load, this.loading, 11, dt); if (Math.abs(this.load - this.loading) < 0.002) this.load = this.loading; if (fr && this.loading) this.load = 1;
    const a = this.act; if (a) { a.t = fr ? fr.p * a.dur : a.t + dt; if (a.t >= a.dur && !fr) { if (a.name === 'plant') a.t = a.dur * 0.13 + ((a.t - a.dur * 0.13) % (a.dur * 0.87)); else if (a.name === 'throwReady' || a.name === 'throw') a.t = a.dur; else { this.start(null, 0); this.blendTime = 0.08; } } }
    this.blend = fr ? 1 : Math.min(1, this.blend + dt / (this.blendTime || 0.1)); const P = this.evaluate(this.pose);
    if (this.blend < 1) {                                                                                  // weich aus der vorigen Haltung kommen
      const k = smooth(this.blend), F = this.from; for (let i = 0; i < 6; i++) P.w[i] = F.w[i] + (P.w[i] - F.w[i]) * k; for (const n of NUM) P[n] = F[n] + (P[n] - F[n]) * k;
      if (F.magOn && P.magOn) for (let i = 0; i < 6; i++) P.m[i] = F.m[i] + (P.m[i] - F.m[i]) * k; for (const h of ['L', 'R']) this.mix(P[h], F[h], P[h], this.blend);
    }
    this.copy(this.last, P);
    // Rückstoß als gedämpfte Federn
    const sub = Math.max(1, Math.ceil(dt / 0.006)), h = dt / sub, heavy = this.cls === 'sniper' || this.cls === 'shotgun';
    if (!fr) for (let i = 0; i < sub; i++) { const K = heavy ? 170 : 420, C = heavy ? 21 : 32; s.vz += (-K * s.z - C * s.vz) * h; s.z += s.vz * h; s.vrx += (-K * 0.8 * s.rx - C * s.vrx) * h; s.rx += s.vrx * h; s.vry += (-K * s.ry - C * s.vry) * h; s.ry += s.vry * h; s.vy += (-150 * s.y - 17 * s.vy) * h; s.y += s.vy * h; }
    else if (fr.fire !== undefined) { const k = KICK[this.cls] || [0, 0], e = Math.sin(Math.min(1, fr.fire * 1.2) * Math.PI); s.z = k[0] * e; s.rx = k[1] * D * e; }
    // Verschluss läuft beim Schuss einmal vor und zurück
    const cycT = Math.min(0.085, (60 / (this.w.rpm || 600)) * 0.8); this.cyc = fr?.fire !== undefined ? fr.fire * cycT : this.cyc + dt; const cy = this.cyc < cycT && !this.w.bolt && !this.w.pump ? Math.sin((this.cyc / cycT) * Math.PI) : 0; P.trig = Math.max(P.trig, this.cyc < 0.11 ? 1 : 0);
    // Laufen, Ducken, Springen, Landen
    const sp = m.speed || 0, g = m.onGround !== false; this.bob = damp(this.bob, g ? clamp(sp / 6, 0, 1.1) * (m.crouch > 0.5 ? 0.5 : m.walk ? 0.55 : 1) : 0, 8, dt); this.phase += dt * (3.2 + sp * 1.05) * (this.bob > 0.02 ? 1 : 0.0); this.duck = damp(this.duck, m.crouch || 0, 12, dt); this.air = damp(this.air, g ? 0 : 1, 9, dt);
    if (g && !this.wasGround) { s.vy -= 0.34 * clamp(0.35 + this.fallV * 0.12, 0.2, 1.4); s.vrx -= 0.5 * clamp(this.fallV * 0.12, 0, 1); } if (!g && this.wasGround) s.vy -= 0.10; this.fallV = g ? 0 : this.fallV + 20 * dt; this.wasGround = g;
    const lim = 0.055, kx = dt > 0 ? clamp(((m.dyaw || 0) / dt) * 0.0042, -lim, lim) : 0, ky = dt > 0 ? clamp(((m.dpitch || 0) / dt) * 0.0036, -lim, lim) : 0; this.sway[0] = damp(this.sway[0], kx, 13, dt); this.sway[1] = damp(this.sway[1], ky, 13, dt); this.hidden = damp(this.hidden, this.away, 10, dt);
    const H = HOLD[this.cls] || HOLD.pistol, b = this.bob, ph = this.phase, br = Math.sin(this.time * 1.7) * 0.0012, W = P.w, sw = this.sway;
    this.hold.position.set(H[0] + W[0] + Math.sin(ph) * 0.0085 * b + sw[0] * 0.55, H[1] + W[1] + br - Math.abs(Math.cos(ph)) * 0.0085 * b + 0.004 * b + s.y + 0.012 * this.duck - 0.014 * this.air - sw[1] * 0.45 - 0.34 * this.hidden, H[2] + W[2] + s.z + 0.010 * b + 0.012 * this.duck);
    this.eu.set((H[3] + W[3]) * D + s.rx + (m.recoilUp || 0) * D * 0.25 - sw[1] * 0.9 + 0.035 * this.air - 0.012 * Math.cos(ph * 2) * b, (H[4] + W[4]) * D + s.ry + (m.recoilSide || 0) * D * 0.2 + sw[0] * 1.2 + Math.sin(ph) * 0.012 * b, (H[5] + W[5]) * D + sw[0] * 1.1 - 0.06 * this.duck + Math.sin(ph) * 0.014 * b, 'YXZ'); this.hold.quaternion.setFromEuler(this.eu);
    this.hold.visible = true; this.parts(P, cy); this.hold.updateMatrix(); this.arms(P);
  }

  // Bewegliche Teile der Waffe stellen
  parts(P, cy) {
    const n = this.n; if (!this.model) return; const at = (k, x, y, z) => { const o = n[k], r = o.userData.rest; o.position.set(r.x + x, r.y + y, r.z + z); return o; }, tr = TRAVEL[this.cls] || 0.03;
    this.model.visible = P.on > 0.5;
    if (n.mag) { const o = at('mag', P.m[0], P.m[1], P.m[2]); o.rotation.set(P.m[3] * D, 0, P.m[5] * D); o.visible = P.magOn > 0.5; }
    if (n.bolt) { const o = at('bolt', 0, 0, Math.max(P.bolt, cy) * tr); o.rotation.z = P.lift * 58 * D; }
    if (n.slide) at('slide', 0, 0, this.cls === 'knife' ? P.slide * 0.078 : Math.max(P.slide, cy) * tr);
    if (n.pump) at('pump', 0, 0, P.pump * 0.082); if (n.trigger) n.trigger.rotation.x = -P.trig * 0.28; if (n.pin) n.pin.visible = P.pin > 0.5;
    if (n.shell) { at('shell', P.sh[0], P.sh[1], P.sh[2]); n.shell.visible = P.shOn > 0.5; }
  }

  // Arme: Schulter fest unter der Kamera, Hand am Ziel, Ellbogen dazwischen
  arms(P) {
    const v = this.v, q = this.qq, HP = this.hold.position, HQ = this.hold.quaternion;
    for (const s of ['R', 'L']) {
      const A = this.arm[s]; if (!A) continue; const B = A.bones, F = P[s], sg = A.side, W = v[0].copy(F.p).applyQuaternion(HQ).add(HP), hq = q[0].multiplyQuaternions(HQ, F.q);
      const S = v[1].set(sg > 0 ? 0.215 : -0.205, -0.330 + 0.2 * Math.min(0, W.y + 0.2), 0.115); let d = v[2].subVectors(W, S), L = d.length(); const mx = (FORE + UPPER) * 0.996; if (L > mx) { S.copy(W).addScaledVector(d, -mx / L); d.subVectors(W, S); L = mx; } if (L < 0.12) { d.set(0, 0, -0.12); L = 0.12; } d.multiplyScalar(1 / L);
      const x = (UPPER * UPPER - FORE * FORE + L * L) / (2 * L), h = Math.sqrt(Math.max(0, UPPER * UPPER - x * x)), pole = v[3].set(sg * 0.55, -1, 0.25); pole.addScaledVector(d, -pole.dot(d)).normalize(); const E = v[4].copy(S).addScaledVector(d, x).addScaledVector(pole, h);
      const up = v[5].set(0, 1, 0).applyQuaternion(hq), aim = (o, from, to) => { this.mt.lookAt(from, to, up); return o.setFromRotationMatrix(this.mt); };          // Knochen zeigen mit -z zum nächsten Gelenk
      const uq = aim(q[1], S, E), fq = aim(q[2], E, W); B.upper.position.copy(S); B.upper.quaternion.copy(uq); B.fore.quaternion.copy(uq.invert().multiply(fq)); B.hand.quaternion.copy(fq.invert().multiply(hq)); B.hand.position.set(0, 0, -FORE); B.fore.position.set(0, 0, -UPPER);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) B.f[i][j].quaternion.setFromAxisAngle(this.eu.isEuler && Y, sg * F.f[i * 3 + j] * D);
      TA.set(-0.352, sg * 0.936, 0); q[1].setFromAxisAngle(Z, -sg * F.f[12] * D); q[2].setFromAxisAngle(TA, F.f[13] * D); B.t[0].quaternion.multiplyQuaternions(q[1], q[2]); B.t[1].quaternion.setFromAxisAngle(TA, F.f[14] * D); B.t[2].quaternion.setFromAxisAngle(TA, F.f[15] * D);
    }
  }

  // Punkt der Ich-Sicht in die Welt umrechnen, sodass er im Bild an derselben Stelle liegt
  toWorld(node, out) {
    const c = this.gfx.camera, vc = this.gfx.viewCamera, p = this.v[0]; if (!node || !this.model) { p.set(0, -0.05, -0.6).applyMatrix4(c.matrixWorld); }
    else { this.root.updateWorldMatrix(true, true); p.setFromMatrixPosition(node.matrixWorld).applyMatrix4(vc.matrixWorldInverse); const k = Math.tan((c.fov * D) / 2) / Math.tan((vc.fov * D) / 2); p.x *= k; p.y *= k; p.applyMatrix4(c.matrixWorld); }
    out.x = p.x; out.y = p.y; out.z = p.z; return out;
  }
  muzzleWorld(out = {}) { return this.toWorld(this.n?.muzzle, out); }
  ejectWorld(out = {}) { return this.toWorld(this.n?.eject, out); }
  get muzzleNode() { return this.model && this.root.visible ? this.n.muzzle : null; }
  dispose() { this.root.removeFromParent(); }
}
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), TA = new THREE.Vector3();
