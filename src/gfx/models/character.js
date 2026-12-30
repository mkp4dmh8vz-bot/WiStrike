// Spielfigur aus der Sicht der anderen. Die Bewegung wird gerechnet, nicht abgespielt:
// Füße laufen im Takt der zurückgelegten Strecke (kein Rutschen), Arme und Beine löst ein Zwei-Knochen-Gelenk,
// alle Maße folgen den Trefferzonen aus core/hitbox.js.
import * as THREE from 'three';
import { WEAPONS } from '../../core/weapons.js';
import { FLAG } from '../../core/const.js';
import { clamp, lerp, damp, smooth, wrapAngle } from '../../core/mathx.js';
import { loadGLB, asset, nodes } from './loader.js';
import { getShared } from './material.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), QN = () => new THREE.Quaternion(), D = Math.PI / 180;
export const UP = 0.275, FO = 0.245;                                          // Länge von Ober- und Unterarm
const DIR = V(0.62, -0.785, 0).normalize(); export const THIGH = 0.4215, SHIN = 0.4215;
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
// Haltung je Waffenklasse: Ort des Griffs (rechts, hoch, vorn), Drehung des Oberkörpers
const HOLD = { rifle: [0.075, 1.305, 0.300, -24], sniper: [0.075, 1.310, 0.300, -26], shotgun: [0.075, 1.295, 0.300, -24], smg: [0.075, 1.300, 0.330, -18], pistol: [0.035, 1.385, 0.470, -8], knife: [0.200, 1.200, 0.330, 8], grenade: [0.200, 1.260, 0.280, 4], bomb: [0.0, 1.050, 0.330, 0] };
const DUR = { fire: 0.12, reload: 2.6, draw: 0.55, throw: 0.55, slash: 0.45, hit: 0.28, plant: 3.2, defuse: 5 };

const tpl = {};
export async function loadCharacters() {
  await Promise.all(['a', 'd'].map(async (t) => addFigure(t, nodes((await loadGLB(asset(`models/characters/char_${t}.glb`))).scene))));
}
// Geladene Teile unter einem Kürzel bereitlegen: Körper mit Skelett, bei den Teams dazu der Rucksack
export function addFigure(key, n, body = n.koerper.geometry) {
  const bones = n.koerper.skeleton.bones.map((b) => ({ name: b.name, p: b.position.clone() }));
  tpl[key] = { body, pack: n.rucksack?.geometry, bones, inv: n.koerper.skeleton.boneInverses };
}

export class Character {
  constructor(team, models) {
    this.team = team; this.models = models; this.root = new THREE.Group(); this.root.name = 'figur_' + team; const T = tpl[team] || tpl.a; this.b = {}; this.list = [];
    this.rig = new THREE.Group(); this.root.add(this.rig);
    if (T) {
      const bones = T.bones.map((b) => { const o = new THREE.Bone(); o.name = b.name; o.position.copy(b.p); this.rig.add(o); this.b[b.name] = o; o.userData.rest = b.p; return o; }), sk = new THREE.Skeleton(bones, T.inv), mat = getShared().world;
      const mk = (geo) => { const m = new THREE.SkinnedMesh(geo, mat); m.bind(sk, new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(V(0, 0.9, 0), 2.1); this.rig.add(m); return m; };
      this.mesh = mk(T.body); if (T.pack) { this.pack = mk(T.pack); this.pack.visible = false; } this.skeleton = sk;
    }
    this.gun = new THREE.Group(); this.rig.add(this.gun); this.weapon = null; this.acts = {}; this.t = Math.random() * 9; this.phase = Math.random(); this.vel = V(); this.move = 0; this.kick = 0; this.kv = 0; this.jolt = 0; this.dead = null; this.c = 0; this.air = 0; this.hipYaw = 0; this.down = 0; this.pitch = 0;
    this.s = [...Array(14)].map(() => V()); this.q = [...Array(6)].map(QN); this.m4 = new THREE.Matrix4(); this.LH = V(); this.RH = V(); this.lastYaw = null; this.turn = 0;
  }

  setWeapon(id) {
    if (id === this.weapon) return; this.weapon = id; this.gun.clear(); this.cls = WEAPONS[id]?.cls || 'pistol'; if (id) { this.gun.add(this.models.worldWeapon(id)); this.info = this.models.info(id); this.play('draw'); }
  }

  play(action) { if (this.dead && action !== 'hit') return; if (action === 'fire') { this.kv += this.cls === 'sniper' || this.cls === 'shotgun' ? 1.5 : 0.7; } if (action === 'hit') this.jolt = 1; this.acts[action] = { t: 0, dur: action === 'reload' ? WEAPONS[this.weapon]?.reload?.time || DUR.reload : DUR[action] || 0.5 }; }
  // Anteil 0..1 einer laufenden Bewegung, sonst -1
  at(n) { const a = this.acts[n]; return a ? a.t / a.dur : -1; }

  die({ dx = 0, dz = 1, part = 'chest' } = {}) { const l = Math.hypot(dx, dz) || 1; this.dead = { t: 0, dx: dx / l, dz: dz / l, part, seed: Math.random() }; this.gun.visible = false; }
  revive() { this.dead = null; this.gun.visible = true; this.acts = {}; this.jolt = 0; this.kick = this.kv = 0; this.rig.position.set(0, 0, 0); this.rig.quaternion.identity(); this.down = 0; }
  dispose() { this.root.removeFromParent(); this.skeleton?.dispose(); }

  // Drehung, die eine Ausgangsrichtung samt Seitenachse auf eine Zielrichtung legt
  frame(q, dir, ref) { const s = this.s, z = s[10].copy(dir).negate().normalize(), x = s[11].crossVectors(ref, z); if (x.lengthSq() < 1e-6) x.set(1, 0, 0); x.normalize(); const y = s[12].crossVectors(z, x); this.m4.makeBasis(x, y, z); return q.setFromRotationMatrix(this.m4); }
  // Zwei Knochen von a nach b, Knie oder Ellbogen in Richtung pole. Liefert das Mittelgelenk.
  ik(a, b, l1, l2, pole, out) { const d = this.s[8].subVectors(b, a); let L = d.length(); const mx = (l1 + l2) * 0.999; d.multiplyScalar(1 / (L || 1)); if (L > mx) { b.copy(a).addScaledVector(d, mx); L = mx; } const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), p = this.s[9].copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); return out.copy(a).addScaledVector(d, x).addScaledVector(p, h); }
  limb(bone, from, to, bindQ, ref) { const b = this.b[bone]; b.position.copy(from); this.frame(b.quaternion, this.s[7].subVectors(to, from), ref).multiply(bindQ); }

  update(dt, s) {
    if (!this.mesh) return; dt = Math.min(dt, 0.1); this.t += dt; const S = this.s, Q = this.q, B = this.b, fl = s.flags | 0;
    this.root.position.set(s.x, s.y, s.z); this.root.rotation.set(0, s.yaw || 0, 0); if (s.weapon && s.weapon !== this.weapon && !this.dead) this.setWeapon(s.weapon);
    for (const k in this.acts) { const a = this.acts[k]; a.t += dt; if (a.t >= a.dur) delete this.acts[k]; }
    if (this.pack) this.pack.visible = !!(fl & FLAG.HAS_BOMB) && this.team === 'a'; if (this.dead) { this.fall(dt, s); return; }
    // Geschwindigkeit in Blickrichtung zerlegen
    const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw), vf = -(s.vx * sy + s.vz * cy) || 0, vr = s.vx * cy - s.vz * sy || 0; this.vel.x = damp(this.vel.x, vr, 14, dt); this.vel.z = damp(this.vel.z, -vf, 14, dt); const v = Math.hypot(this.vel.x, this.vel.z), ground = fl === 0 || !!(fl & FLAG.GROUND);
    const work = !!(fl & (FLAG.PLANTING | FLAG.DEFUSING)) || this.at('plant') >= 0 || this.at('defuse') >= 0; this.down = damp(this.down, work ? 1 : 0, 9, dt); this.c = damp(this.c, Math.max(s.crouch || 0, work ? 1 : 0), 20, dt); if (this.freeze) { this.c = s.crouch || (work ? 1 : 0); this.down = work ? 1 : 0; } const c = this.c, pitch = (this.pitch = this.freeze ? s.pitch : damp(this.pitch, s.pitch || 0, 25, dt));
    this.move = damp(this.move, ground ? smooth(v / 0.9) : 0, 12, dt); this.air = damp(this.air, ground ? 0 : 1, ground ? 16 : 9, dt); if (this.freeze) this.move = ground ? smooth(v / 0.9) : 0; const mv = this.move, duty = clamp(0.62 - 0.063 * v, 0.24, 0.62) + 0.06 * c, cyc = (0.70 + 0.36 * v) * (1 - 0.25 * c); if (ground) this.phase = (this.phase + (v * dt) / cyc) % 1;
    // Becken dreht ein Stück in Laufrichtung, beim Rückwärtslaufen gegengleich
    let th = v > 0.4 ? Math.atan2(-this.vel.x, -this.vel.z) : 0; if (Math.abs(th) > 1.85) th = wrapAngle(th + Math.PI); this.hipYaw = damp(this.hipYaw, th * 0.55 * mv, 10, dt); if (this.freeze) this.hipYaw = th * 0.55 * mv; const hy = this.hipYaw, H = HOLD[this.cls] || HOLD.rifle, run = clamp(v / 6, 0, 1) * mv;
    const breath = Math.sin(this.t * 1.6) * 0.003, bounce = Math.cos(this.phase * 4 * Math.PI + 0.6) * (0.012 + 0.020 * run) * mv; this.jolt = Math.max(0, this.jolt - dt * 4.2); const jl = Math.sin(this.jolt * Math.PI) * 0.16;
    // Rückgrat
    const lean = lerp(0.0, 0.26, c) + run * 0.10 * (vf >= -0.3 ? 1 : -0.5) - pitch * 0.14 + this.down * 0.35 - jl, hip = S[0].set(0, lerp(0.945, 0.565, c) - 0.035 * run + bounce - 0.02 * this.air, lerp(0.004, 0.055, c)); B.hips.position.copy(hip); B.hips.quaternion.setFromEuler(E.set(-lean * 0.45, hy, -this.vel.x * 0.012 * mv, 'YXZ'));
    const tw = H[3] * D * (1 - this.down * 0.8), sway = Math.sin(this.phase * 2 * Math.PI) * 0.05 * run, a1 = Q[0].setFromEuler(E.set(-lean * 0.8, hy * 0.4 + tw * 0.4, 0, 'YXZ')); B.spine.position.set(0, 0.125, 0).applyQuaternion(B.hips.quaternion).add(hip); B.spine.quaternion.copy(a1); B.chest.position.set(0, 0.16, 0).applyQuaternion(a1).add(B.spine.position); const cq = B.chest.quaternion.setFromEuler(E.set(-lean, tw + sway, 0, 'YXZ')), cp = B.chest.position;
    // Kopf genau in die Kopfkugel der Trefferzone legen
    const pv = lerp(1.35, 0.95, c), a = pitch * 0.35, hyy = lerp(1.67, 1.21, c) - pv, hf = lerp(0.05, 0.14, c), ny = pv + hyy * Math.cos(a) + hf * Math.sin(a), nf = hf * Math.cos(a) - hyy * Math.sin(a); B.head.quaternion.setFromEuler(E.set(pitch * 0.72 - 0.05 * c - this.down * 0.35 + jl * 0.6, 0, this.cls === 'rifle' || this.cls === 'sniper' ? -0.05 : 0, 'YXZ')); B.head.position.set(0, 0.105, -0.020).applyQuaternion(B.head.quaternion).negate().add(S[1].set(0, ny + bounce * 0.5 - this.down * 0.05, -nf - this.down * 0.06));
    const nk = B.neck.position.set(0, 0.245, 0.005).applyQuaternion(cq).add(cp); this.frame(Q[1], S[1].subVectors(B.head.position, nk), Z); B.neck.quaternion.setFromUnitVectors(Y, S[1].normalize());
    this.legs(c, hy, v, mv, duty, cyc, hip); this.aim(dt, s, c, pitch, cq, cp, H, bounce, breath);
  }

  legs(c, hy, v, mv, duty, cyc, hip) {
    const S = this.s, B = this.b, stride = duty * cyc, dx = v > 0.05 ? this.vel.x / v : 0, dz = v > 0.05 ? this.vel.z / v : -1, lift = (0.10 + 0.032 * v) * (1 - 0.45 * c), sh = Math.sin(hy), ch = Math.cos(hy);
    for (const side of [1, -1]) {
      const k = side > 0 ? 'R' : 'L', ph = (this.phase + (side > 0 ? 0 : 0.5)) % 1, st = ph < duty, u = st ? ph / duty : (ph - duty) / (1 - duty), along = st ? 0.5 - u : -0.5 + u * u * (3 - 2 * u), wy = st ? 0.055 * Math.pow(clamp((u - 0.55) / 0.45, 0, 1), 2) * (1 + v * 0.12) : lift * Math.sin(Math.PI * Math.min(1, u * 1.06)) + 0.055 * (1 - u) * (1 + v * 0.12), fp = st ? -clamp((u - 0.6) / 0.4, 0, 1) * 0.55 * Math.min(1, v / 2) : lerp(-0.75, 0.22, smooth(u)) * Math.min(1, v / 3);
      const w = lerp(0.115, 0.135, c), idf = lerp(side > 0 ? 0.075 : -0.085, side > 0 ? 0.11 : -0.05, c), bx = side * w, bz = lerp(0.0, 0.0, c), x0 = bx * ch, z0 = -bx * sh + bz, F = S[2].set(lerp(bx * 1.12, x0 * 0.82 + dx * along * stride, mv), 0.082 + wy * mv + c * 0.022 * (1 - mv), lerp(idf, z0 + dz * along * stride, mv));
      if (this.air > 0.01) F.lerp(S[3].set(bx, 0.17 + (side > 0 ? 0.13 : 0.02), side > 0 ? -0.10 : 0.14), this.air); if (this.down > 0.01 && side > 0) F.lerp(S[3].set(bx, 0.10, 0.30), this.down);
      const hp = S[4].set(side * 0.095, -0.035, 0).applyQuaternion(B.hips.quaternion).add(hip), toe = hy + (1 - mv) * -side * 0.16, pole = S[5].set(-Math.sin(toe) + side * 0.10 * (1 + c), 0.15, -Math.cos(toe)), kn = this.ik(hp, F, THIGH, SHIN, pole, S[6]), ref = S[13].copy(pole);
      this.limbLeg('thigh' + k, hp, kn, ref); this.limbLeg('shin' + k, kn, F, ref); const f = B['foot' + k]; f.position.copy(F); f.quaternion.setFromEuler(E.set(fp * mv - 0.5 * this.air - (side > 0 ? this.down * 0.9 : 0) - c * 0.10 * (1 - mv), toe, 0, 'YXZ'));
    }
  }
  // Beinknochen: Ruhelage zeigt nach unten, vorn ist -z
  limbLeg(bone, from, to, fwd) { const b = this.b[bone], y = this.s[7].subVectors(from, to).normalize(), z = this.s[10].copy(fwd).addScaledVector(y, -fwd.dot(y)).negate().normalize(), x = this.s[11].crossVectors(y, z); this.m4.makeBasis(x, y, z); b.position.copy(from); b.quaternion.setFromRotationMatrix(this.m4); }

  aim(dt, s, c, pitch, cq, cp, H, bounce, breath) {
    const S = this.s, Q = this.q, B = this.b, one = this.cls === 'knife' || this.cls === 'grenade' || this.cls === 'bomb', sub = Math.max(1, Math.ceil(dt / 0.008)); for (let i = 0; i < sub; i++) { const h = dt / sub; this.kv += (-380 * this.kick - 30 * this.kv) * h; this.kick += this.kv * h; }
    const pv = lerp(1.35, 0.95, c), ap = pitch * 0.7, drop = this.down, rl = this.at('reload'), dr = this.at('draw'), thr = this.at('throw'), sl = this.at('slash'); let rx = H[0], ry = H[1] - 1.35 + breath + bounce * 0.6, rf = H[2] - c * -0.06; let gp = pitch, gy = 0, gr = 0;
    if (rl >= 0) { const k = smooth(Math.min(rl * 6, (1 - rl) * 6, 1)); gp += 0.30 * k; gr = 0.35 * k; ry -= 0.05 * k; rf -= 0.03 * k; } if (dr >= 0) { const k = 1 - smooth(dr / 0.8); ry -= 0.20 * k; gp -= 0.9 * k; }
    if (thr >= 0) { const k = thr < 0.35 ? -smooth(thr / 0.35) : lerp(-1, 1, smooth((thr - 0.35) / 0.25)) * (1 - smooth((thr - 0.7) / 0.3)); rf += 0.30 * k; ry += 0.32 * (1 - Math.abs(k) * 0.3) * Math.min(1, thr * 5) * (1 - smooth((thr - 0.7) / 0.3)); } if (sl >= 0) { const k = Math.sin(Math.min(1, sl * 1.3) * Math.PI); rf += 0.26 * k; rx -= 0.30 * smooth(sl) * k; ry += 0.10 * k; gy = 0.8 * k; }
    // Drehpunkt der Arme aus der Trefferzone: (0, 1,35 | 0,95), Arme folgen der Neigung zu 70 Prozent
    const ca = Math.cos(ap), sa = Math.sin(ap), y = pv + ry * ca + rf * sa, f = rf * ca - ry * sa, g = this.gun; g.position.set(rx, y - 0.30 * drop, -f + this.kick * 0.05 + 0.05 * drop); g.quaternion.setFromEuler(E.set(gp + this.kick * 0.10 - 0.5 * drop, gy, gr, 'YXZ')); g.visible = !(thr > 0.42) && !(drop > 0.5 && this.cls !== 'bomb');
    // Rechte Hand am Griff, linke am Vorderschaft oder bei der Arbeit
    const GQ = g.quaternion, R = this.RH.set(0.030, -0.005, 0.062).applyQuaternion(GQ).add(g.position), L = this.LH, gl = this.info?.gripL; if (gl && !one) L.set(gl.x - (this.cls === 'pistol' ? 0.045 : 0.030), gl.y - (this.cls === 'pistol' ? 0.02 : 0.045), gl.z + (this.cls === 'pistol' ? 0.075 : 0.045)).applyQuaternion(GQ).add(g.position); else L.set(-0.20, lerp(1.10, 0.78, c) + breath, lerp(-0.26, -0.34, c));
    if (this.cls === 'bomb') { L.set(-0.125, 0.01, 0.06).applyQuaternion(GQ).add(g.position); R.set(0.125, 0.01, 0.06).applyQuaternion(GQ).add(g.position); }
    if (rl >= 0) { const w = WEAPONS[this.weapon]?.reload || {}, o = w.magOut || 0.3, i = w.magIn || 0.6, k = rl < i ? smooth((rl - o * 0.8) / 0.16) * (1 - smooth((rl - i + 0.16) / 0.15)) : 0, near = smooth(rl / (o * 0.8)) * (1 - smooth((rl - i - 0.06) / 0.2)); L.lerp(S[2].set(-0.02, -0.12, -0.02).applyQuaternion(GQ).add(g.position), near * 0.8).lerp(S[3].set(-0.17, lerp(0.99, 0.66, c), -0.13), k); }
    if (drop > 0.01) { const tp = Math.sin(this.t * 9) * 0.03, a = S[2].set(0.09, 0.22 + Math.max(0, tp), -0.44 + tp * 0.5), b = S[3].set(-0.09, 0.20 + Math.max(0, -tp), -0.45); R.lerp(a, drop); L.lerp(b, drop); }
    for (const side of [1, -1]) {
      const k = side > 0 ? 'R' : 'L', T = side > 0 ? R : L, sh = S[4].set(side * 0.178, 0.185, 0).applyQuaternion(cq).add(cp), pole = S[5].set(side * (one && side < 0 ? 0.9 : 0.75), -1, side > 0 ? 0.25 : 0.10), el = this.ik(sh, T, UP, FO, pole, S[6]), ref = S[13].set(0, 0, -1), bq = side > 0 ? BR : BL;
      this.limb('arm' + k, sh, el, bq, ref); this.limb('fore' + k, el, T, bq, ref); const h = B['hand' + k]; h.position.copy(T); Q[2].copy(B['fore' + k].quaternion); if (!(side < 0 && one) || this.cls === 'bomb') { this.frame(Q[3], S[7].set(side > 0 ? -0.30 : 0.55, -0.12, -1).applyQuaternion(GQ), S[8].set(side > 0 ? -0.1 : -0.7, 1, 0).applyQuaternion(GQ)); Q[3].multiply(side > 0 ? HR : HL); h.quaternion.slerpQuaternions(Q[3], Q[2], drop > 0.5 ? 1 : 0.25); } else h.quaternion.copy(Q[2]);
    }
  }

  // Umfallen in Schussrichtung: Knie geben nach, der Körper kippt wie ein Stab, Arme und Beine laufen nach
  fall(dt, s) {
    const d = this.dead, S = this.s, B = this.b, Q = this.q; d.t += dt; const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw), lx = d.dx * cy - d.dz * sy, lz = d.dx * sy + d.dz * cy, t = d.t, k = clamp(t / 0.72, 0, 1), an = (Math.PI / 2) * (k * k * (1.35 - 0.35 * k)) * (1 - 0.045 * Math.exp(-Math.max(0, t - 0.72) * 9) * Math.sin(Math.max(0, t - 0.72) * 22)), ax = S[0].set(lz, 0, -lx), q = Q[0].setFromAxisAngle(ax, an), kn = Math.sin(Math.min(1, t / 0.5) * Math.PI) * 0.6, sd = d.seed - 0.5, st = 0.945 * (1 - 0.38 * kn);
    const up = S[1].set(0, 1, 0).applyQuaternion(q), H = S[2].set(up.x * st * 0.92, Math.max(0.135, up.y * st + 0.02), up.z * st * 0.92), lie = smooth((an - 0.9) / 0.6); B.hips.position.copy(H); B.hips.quaternion.copy(q);
    const seg = (n, from, l, ex) => { const o = B[n]; Q[1].setFromAxisAngle(ax, an + ex * (1 - lie)); o.quaternion.copy(Q[1]); o.position.set(0, l, 0).applyQuaternion(from.quaternion).add(from.position); o.position.y = Math.max(0.115, o.position.y); return o; }; const sp = seg('spine', B.hips, 0.125, 0.12), ch = seg('chest', sp, 0.16, 0.20), nk = seg('neck', ch, 0.245, 0.32), hd = B.head; hd.position.set(0, 0.085, -0.01).applyQuaternion(nk.quaternion).add(nk.position); hd.position.y = Math.max(0.10, hd.position.y); hd.quaternion.copy(nk.quaternion).multiply(Q[2].setFromEuler(E.set(0.1 * lie, sd * 1.6 * lie, 0)));
    const cq = ch.quaternion, back = S[3].set(0, 0, 1).applyQuaternion(cq).y;
    for (const side of [1, -1]) {
      const K = side > 0 ? 'R' : 'L', v = side * sd, sh = S[4].set(side * 0.178, 0.185, 0).applyQuaternion(cq).add(ch.position), T = side > 0 ? this.RH : this.LH, g = S[5].set(side * (0.44 + 0.16 * v), 0.10 + 0.30 * (v + 0.2), back < 0 ? 0.06 : -0.06).applyQuaternion(cq).add(ch.position); g.y = Math.max(0.055, lerp(g.y, 0.055, lie)); T.lerp(g, 1 - Math.exp(-dt * 7)); T.y = Math.max(0.05, T.y); sh.y = Math.max(0.11, sh.y);
      const el = this.ik(sh, T, UP, FO, S[5].set(side * 0.5, back < 0 ? -0.4 : 0.4, 0.2).applyQuaternion(cq), S[6]); el.y = Math.max(0.055, el.y); const ref = S[13].set(0, 0, -1).applyQuaternion(cq), bq = side > 0 ? BR : BL; this.limb('arm' + K, sh, el, bq, ref); this.limb('fore' + K, el, T, bq, ref); B['hand' + K].position.copy(T); B['hand' + K].quaternion.copy(B['fore' + K].quaternion);
      const hp = S[4].set(side * 0.095, -0.035, 0).applyQuaternion(B.hips.quaternion).add(H), sp2 = side * (0.13 + 0.10 * (v + 0.3) * lie), F = S[5].set(sp2, 0, 0.05 * side * (1 - lie)); F.x += -up.x * 0.10 * lie; F.z += -up.z * 0.10 * lie; F.y = 0.085; hp.y = Math.max(0.10, hp.y); const fw = S[13].set(0, lie * (v > 0 ? 0.8 : 0.25), 0).add(S[3].set(side * 0.35 * lie, 0, -1).applyQuaternion(q)), kn2 = this.ik(hp, F, THIGH, SHIN, fw, S[6]); kn2.y = Math.max(0.085, kn2.y); this.limbLeg('thigh' + K, hp, kn2, fw); this.limbLeg('shin' + K, kn2, F, fw); const f = B['foot' + K]; f.position.copy(F); f.quaternion.copy(B['shin' + K].quaternion).multiply(Q[3].setFromEuler(E.set(-0.75 * lie, -side * 0.35 * lie, 0)));
    }
    this.gun.visible = false;
  }
}
const E = new THREE.Euler();
// Ruhelage der Arme: Richtung DIR (rechts) bzw. gespiegelt, vorn ist -z. Umkehrung davon wird an die Zielausrichtung gehängt.
function bindInv(sx) { const d = V(DIR.x * sx, DIR.y, 0), z = d.clone().negate(), x = V().crossVectors(V(0, 0, -1), z).normalize(), y = V().crossVectors(z, x); return QN().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)).invert(); }
export const BR = bindInv(1), BL = bindInv(-1);
// Hände: in Ruhe zeigt der Daumen nach vorn (-z), am Griff soll er nach oben zeigen
const HR = BR.clone(), HL = BL.clone();
