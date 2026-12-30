// Zwilling (Easteregg): bewegt sich wie die Spielfiguren, trägt aber keine Waffe. Er schläft auf einem Karton im Schlafsack,
// schlafwandelt mit ausgestreckten Armen und hält sich die Augen zu, sobald man ihn ansieht.
import * as THREE from 'three';
import { TWINS, FLAG } from '../../core/const.js';
import { clamp, damp, lerp, smooth } from '../../core/mathx.js';
import { loadGLB, asset, nodes } from './loader.js';
import { getShared } from './material.js';
import { MAT } from './palette.js';
import { Character, addFigure, UP, FO, THIGH, SHIN, BR, BL } from './character.js';

const V = (a) => new THREE.Vector3(...a), BACK = 0.150;          // BACK: so dick ist der Rücken, darauf liegt er
// Arme je Haltung, angegeben für rechts (links gespiegelt): Ort des Handgelenks, Richtung des Daumens, Richtung des Ellbogens
const arms = (hand, thumb, elbow) => ({ hand: V(hand), thumb: V(thumb), elbow: V(elbow) });
const HANG = arms([0.300, 0.945, -0.02], [0, 0, -1], [0.5, -0.2, 0.7]);
const SCRATCH = arms([0.075, 1.800, -0.060], [0.3, 0, -1], [1, -0.2, -0.3]);
const REACH = arms([0.170, 1.395, -0.470], [-1, 0, 0], [0.5, -1, 0]);
const HIDE = arms([0.054, 1.600, -0.176], [1, 0, 0], [0.7, -1, -0.2]);
const BELLY = arms([0.050, 1.175, -0.215], [0, 1, 0], [1, -0.2, 0.3]);
const LID = new THREE.Vector3(0, 0.089, -0.088), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

let bed = null;
export async function loadTwins() {
  const n = nodes((await loadGLB(asset('models/characters/twin.glb'))).scene), geo = n.koerper.geometry;
  bed = { lager: n.lager.geometry, sack: n.schlafsack.geometry };
  // Zwillinge eben: Nur die Mütze ist anders. Dafür werden die Werkstoffnummern kopiert, alles andere teilen sie sich.
  const other = new THREE.BufferGeometry(), m = geo.getAttribute('_mat'), copy = new THREE.BufferAttribute(new Uint8Array(m.count * 4), 4);
  for (let i = 0; i < m.count; i++) copy.setXYZW(i, m.getX(i) === MAT.hat_z1 ? MAT.hat_z2 : m.getX(i), m.getY(i), m.getZ(i), m.getW(i));
  for (const [name, a] of Object.entries(geo.attributes)) other.setAttribute(name, name === '_mat' ? copy : a);
  other.setIndex(geo.index);
  addFigure('zwilling0', n, geo); addFigure('zwilling1', n, other);
}

export class Twin extends Character {
  constructor(i, models) {
    super('zwilling' + i, models);
    this.cls = 'bomb'; this.gun.visible = false;                 // ohne Waffe: Oberkörper gerade
    this.hold = [1, -1].map(() => ({ hand: BELLY.hand.clone(), thumb: BELLY.thumb.clone(), elbow: BELLY.elbow.clone() }));
    this.lid = 0; this.flat = 0; this.goal = BELLY; this.body = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: 0, vx: 0, vz: 0, flags: FLAG.GROUND }; this.lidQ = new THREE.Quaternion();
    this.bed = new THREE.Group(); this.bed.visible = false;
    const mk = (g) => { const o = new THREE.Mesh(g, getShared().world); o.castShadow = o.receiveShadow = true; this.bed.add(o); return o; };
    this.lager = mk(bed.lager); this.sack = mk(bed.sack);
  }

  // w = Zwilling aus game/twins-view.js. tilt: 0 = steht, 1 = liegt
  update(dt, w) {
    const S = TWINS, lying = w.tilt > 0.5; this.flat = smooth(w.tilt * 2);
    this.goal = w.state === S.sleep ? BELLY : w.state === S.still ? HIDE : w.state === S.hunt ? REACH : null;          // null: steht verschlafen da
    const b = this.body; b.x = w.x; b.y = w.y; b.z = w.z; b.yaw = w.yaw; b.vx = lying ? 0 : w.vx; b.vz = lying ? 0 : w.vz;
    b.pitch = this.goal ? 0 : -0.18 - 0.14 * Math.sin(this.t * 1.5);                      // im Stehen nickt er immer wieder ein
    super.update(dt, b);
    if (!this.mesh) return;
    // Augenlider: im Schlaf zu, sonst halb offen
    const B = this.b, blink = Math.sin(this.t * 0.9) > 0.985 ? 0 : 1;
    this.lid = damp(this.lid, w.state === S.sleep || w.state === S.still ? 0 : (w.state === S.hunt ? 1.75 : 1.95) * blink, 14, dt);
    B.lid.position.copy(LID).applyQuaternion(B.head.quaternion).add(B.head.position); B.lid.quaternion.copy(B.head.quaternion).multiply(this.lidQ.setFromAxisAngle(X, this.lid));
    // Umkippen wie ein Brett, die Fersen bleiben stehen
    const a = (w.tilt * Math.PI) / 2; this.rig.rotation.x = a; this.rig.position.y = 0.06 * Math.sin(a) + (BACK - 0.06) * smooth((a - 0.9) / 0.6);
    // Karton und Schlafsack bleiben liegen, wenn er unterwegs ist. Der leere Sack fällt zusammen.
    const lager = w.bed; this.bed.visible = !!lager; if (!lager) return;
    const pop = smooth(lager.age / 0.35), full = w.state === S.sleep ? smooth((w.tilt - 0.7) / 0.3) : smooth((w.tilt - 0.85) / 0.15);
    this.bed.position.set(lager.x, lager.y, lager.z); this.bed.rotation.y = lager.yaw; this.bed.scale.set(lerp(0.2, 1, pop), 1, lerp(0.2, 1, pop));
    this.sack.scale.y = lerp(0.16, 1 + 0.035 * Math.sin(this.t * 1.7), full);
  }

  // Im Liegen beide Beine gerade nebeneinander, die Füße kippen etwas nach außen
  legs(...a) {
    super.legs(...a); if (this.flat <= 0) return;
    const S = this.s, B = this.b, hip = a[6], turn = this.lidQ;
    for (const side of [1, -1]) {
      const k = side > 0 ? 'R' : 'L', f = B['foot' + k], F = S[2].copy(f.position).lerp(S[3].set(side * 0.100, 0.070, 0), this.flat);
      const hp = S[4].set(side * 0.095, -0.035, 0).applyQuaternion(B.hips.quaternion).add(hip), pole = S[5].set(side * 0.2, 0.1, -1), kn = this.ik(hp, F, THIGH, SHIN, pole, S[6]), ref = S[13].copy(pole);
      this.limbLeg('thigh' + k, hp, kn, ref); this.limbLeg('shin' + k, kn, F, ref);
      f.position.copy(F); f.quaternion.slerp(turn.setFromAxisAngle(Y, -side * 0.60), this.flat);
    }
  }

  aim(dt, s, c, pitch, cq, cp, H, bounce, breath) {
    const S = this.s, B = this.b, k = 1 - Math.exp(-9 * dt), sway = Math.sin(this.t * 2.1) * 0.018;
    this.gun.visible = false;
    for (const side of [1, -1]) {
      const n = side > 0 ? 'R' : 'L', h = this.hold[side > 0 ? 0 : 1], g = this.goal || (side > 0 ? SCRATCH : HANG), T = side > 0 ? this.RH : this.LH;
      h.hand.lerp(g.hand, k); h.thumb.lerp(g.thumb, k); h.elbow.lerp(g.elbow, k);
      T.set(h.hand.x * side, h.hand.y + breath * 2 + bounce, h.hand.z);
      if (g === REACH) T.y += sway * side; if (g === SCRATCH) T.x += Math.sin(this.t * 11) * 0.018;
      const sh = S[4].set(side * 0.178, 0.185, 0).applyQuaternion(cq).add(cp), pole = S[5].set(h.elbow.x * side, h.elbow.y, h.elbow.z), el = this.ik(sh, T, UP, FO, pole, S[6]);
      const thumb = S[13].set(h.thumb.x * side, h.thumb.y, h.thumb.z).normalize(), bq = side > 0 ? BR : BL;
      this.limb('arm' + n, sh, el, bq, S[3].set(0, 0, -1).lerp(thumb, 0.4)); this.limb('fore' + n, el, T, bq, thumb);
      B['hand' + n].position.copy(T); B['hand' + n].quaternion.copy(B['fore' + n].quaternion);
    }
  }

  dispose() { this.bed.removeFromParent(); super.dispose(); }
}
