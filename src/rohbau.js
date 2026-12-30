// Rohbau-Grafik: zeigt die Map als einfache Quader, dazu schlichte Figuren, Waffe und Effekte.
// Dient als Notlösung, solange ein Grafikteil fehlt oder nicht geladen werden kann.
import * as THREE from 'three';
import { WEAPONS } from './core/weapons.js';
import { hitCapsules } from './core/hitbox.js';

const COLOR = { concrete: 0xb9bdba, metal: 0x8d989c, sheet: 0xdfe3e1, grating: 0x77858b, mesh: 0xf0c800, roller: 0x5b666b, rubber: 0x343b3f, cardboard: 0xb98f5e, wood: 0xa57c4d, plastic: 0x4f7ea8, glass: 0x9cc6d8, fir: 0x1f5a2c };
const mats = {};
const mat = (m) => (mats[m] ??= new THREE.MeshStandardMaterial({ color: COLOR[m] ?? 0x999999, roughness: m === 'metal' ? 0.45 : 0.85, metalness: m === 'metal' || m === 'grating' ? 0.4 : 0, transparent: m === 'mesh' || m === 'glass', opacity: m === 'mesh' ? 0.28 : m === 'glass' ? 0.3 : 1, depthWrite: m !== 'mesh' && m !== 'glass' }));

export function createGfx({ canvas, quality }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.autoClear = false;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xcfd6d4); scene.fog = new THREE.Fog(0xcfd6d4, 40, 130);
  const camera = new THREE.PerspectiveCamera(74, 1, 0.05, 300), viewCamera = new THREE.PerspectiveCamera(54, 1, 0.01, 10), viewScene = new THREE.Scene();
  for (const s of [scene, viewScene]) { s.add(new THREE.HemisphereLight(0xffffff, 0x8a8f8c, 2.1)); const d = new THREE.DirectionalLight(0xffffff, 1.5); d.position.set(20, 40, 12); s.add(d); }
  scene.add(camera);
  const g = { renderer, scene, camera, viewScene, viewCamera, quality,
    setQuality(q) { g.quality = q; g.resize(); }, setFov(f) { if (Math.abs(camera.fov - f) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); } },
    resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, g.quality === 'hoch' ? 2 : 1)); renderer.setSize(w, h, false); camera.aspect = viewCamera.aspect = w / h; camera.updateProjectionMatrix(); viewCamera.updateProjectionMatrix(); },
    render() { renderer.clear(); renderer.render(scene, camera); renderer.clearDepth(); renderer.render(viewScene, viewCamera); }, info: () => renderer.info.render };
  g.resize(); return g;
}

export async function createMapVisual({ gfx, mapData, onProgress }) {
  const root = new THREE.Group(); gfx.scene.add(root);
  const box = new THREE.BoxGeometry(1, 1, 1), by = {}, M = new THREE.Matrix4(), q = new THREE.Quaternion();
  const T = (c) => M.compose(new THREE.Vector3((c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, (c.min[2] + c.max[2]) / 2), q, new THREE.Vector3(c.max[0] - c.min[0], c.max[1] - c.min[1], c.max[2] - c.min[2]));
  for (const c of mapData.colliders) if (!c.clip) (by[c.mat] ??= []).push(c);
  for (const m in by) { const im = new THREE.InstancedMesh(box, mat(m), by[m].length); by[m].forEach((c, i) => im.setMatrixAt(i, T(c))); im.computeBoundingSphere(); root.add(im); }
  const mv = mapData.movers.map((m) => { const g = new THREE.Group(); for (const b of m.boxes) { if (b.clip) continue; const o = new THREE.Mesh(box, mat(b.mat)); T(b).decompose(o.position, o.quaternion, o.scale); g.add(o); } root.add(g); return { m, g }; });
  for (const s of mapData.sites) for (const b of s.boxes) { const w = b.max[0] - b.min[0], d = b.max[2] - b.min[2]; const o = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: 0xf0c800, transparent: true, opacity: 0.22, depthWrite: false })); o.rotation.x = -Math.PI / 2; o.position.set(b.min[0] + w / 2, b.min[1] + 0.02, b.min[2] + d / 2); root.add(o); }
  onProgress?.(1); const p = {};
  return { update(t) { for (const { m, g } of mv) { p.hidden = false; m.pose(t, p); g.visible = !p.hidden; g.position.set(p.x, p.y, p.z); } }, setQuality() {}, dispose() { root.removeFromParent(); } };
}

const TEAM = { z0: { cap: 0x46b364, body: 0x66643f, leg: 0x42526a }, z1: { cap: 0xa268d4, body: 0x66643f, leg: 0x42526a }, a: { cap: 0xa8161c, body: 0x3a3630, leg: 0x2b2a27 }, d: { cap: 0x24345c, body: 0x2f5f8f, leg: 0x27303f } };
export function simpleCharacter(team) {
  const root = new THREE.Group(), C = TEAM[team] || TEAM.a, sm = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
  const M = { head: sm(0xd8a98a), chest: sm(C.body), stomach: sm(C.body), arms: sm(C.body), legs: sm(C.leg) }, unit = new THREE.CapsuleGeometry(1, 1, 4, 10), parts = [];
  const cap = new THREE.Group(), capM = sm(C.cap); cap.add(new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), capM)); const brim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.015, 0.14), capM); brim.position.set(0, 0.01, -0.2); cap.add(brim); root.add(cap);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.62), sm(0x22272a)); root.add(gun);
  const up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(); let dead = 0, phase = 0, fall = { x: 0, z: 1 };
  return { root, update(dt, s) {
    const cs = hitCapsules({ ...s, x: 0, y: 0, z: 0 }); phase += Math.hypot(s.vx, s.vz) * dt * 2.4;
    root.position.set(s.x, s.y, s.z); if (dead) dead = Math.min(1, dead + dt * 2.4);
    root.quaternion.setFromAxisAngle(new THREE.Vector3(fall.z, 0, -fall.x).normalize(), dead * 1.5);
    let leg = 0;
    cs.forEach((c, i) => {
      let o = parts[i]; if (!o) { o = parts[i] = new THREE.Mesh(unit, M[c.part]); root.add(o); }
      a.set(c.a.x, c.a.y, c.a.z); b.set(c.b.x, c.b.y, c.b.z);
      if (c.part === 'legs') { const sw = Math.sin(phase * 1.6 + (leg % 2) * Math.PI) * Math.min(1, Math.hypot(s.vx, s.vz) / 4) * 0.28, l = Math.hypot(s.vx, s.vz) || 1; b.x += (s.vx / l) * sw * (leg > 1 ? 1.6 : 0.7); b.z += (s.vz / l) * sw * (leg > 1 ? 1.6 : 0.7); if (leg > 1) { a.x += (s.vx / l) * sw * 0.7; a.z += (s.vz / l) * sw * 0.7; } leg++; }
      const L = a.distanceTo(b); o.position.copy(a).lerp(b, 0.5); o.scale.set(c.r, Math.max(c.r, L / 1 * 0.5 + c.r * 0.5), c.r); if (L > 0.01) o.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
      if (c.part === 'head') { cap.position.copy(a).y += 0.045; cap.rotation.set(0, s.yaw, 0); }
      if (i === 5) { gun.position.copy(b); gun.rotation.set(s.pitch || 0, s.yaw, 0, 'YXZ'); }
    });
  }, play() {}, die(d) { dead = 0.01; fall = { x: d?.dx || 0, z: d?.dz || 1 }; }, revive() { dead = 0; }, dispose() { root.removeFromParent(); } };
}

// Zwilling als einfache Figur: kippt beim Einschlafen um, ohne Waffe und ohne Nachtlager
export function simpleTwin(i) {
  const c = simpleCharacter('z' + i), root = new THREE.Group(); root.add(c.root); c.root.children[1].visible = false;
  return { root, update(dt, w) {
    c.update(dt, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: 0, vx: 0, vz: 0 });
    c.root.rotation.set((w.tilt * Math.PI) / 2, 0, 0); root.position.set(w.x, w.y + 0.2 * w.tilt, w.z); root.rotation.y = w.yaw;
  }, dispose() { root.removeFromParent(); } };
}

export function simpleView(gfx, models) {
  const root = new THREE.Group(); gfx.viewScene.add(root); let held = null, kick = 0, drop = 1, phase = 0, busy = 0;
  return { root, setWeapon(id) { held?.removeFromParent(); held = models.worldWeapon(id); held.scale.setScalar(0.7); root.add(held); drop = 1; }, play(a) { if (a === 'fire') kick = 1; if (a === 'slash' || a === 'stab' || a === 'throw') kick = 1.6; if (a === 'reload' || a === 'shell') busy = 1; if (a === 'cancel') busy = 0; },
    update(dt, m) { kick = Math.max(0, kick - dt * 9); drop = Math.max(0, drop - dt * 3); busy = Math.max(0, busy - dt * 0.45); phase += (m.speed || 0) * dt * 1.7; const w = m.onGround ? Math.min(1, (m.speed || 0) / 6) : 0;
      root.visible = root.visible && m.visible !== false; root.position.set(0.16 + Math.sin(phase) * 0.006 * w, -0.17 - Math.abs(Math.cos(phase)) * 0.008 * w - drop * 0.18 - Math.sin(busy * Math.PI) * 0.1, -0.46 + kick * 0.035); root.rotation.set(kick * 0.05 - drop * 0.6 + Math.sin(busy * Math.PI) * 0.4, 0, 0); },
    muzzleWorld(o) { return o.set(0.14, -0.1, -0.85).applyMatrix4(gfx.camera.matrixWorld); }, ejectWorld(o) { return o.set(0.2, -0.1, -0.4).applyMatrix4(gfx.camera.matrixWorld); } };
}

export function simpleWeapon(id) {
  const w = WEAPONS[id], g = new THREE.Group(), d = new THREE.MeshStandardMaterial({ color: 0x23282b, roughness: 0.5, metalness: 0.5 }), add = (x, y, z, sx, sy, sz, m = d) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); o.position.set(x, y, z); g.add(o); };
  if (w?.cls === 'grenade' || w?.cls === 'bomb') add(0, 0.04, 0, w.cls === 'bomb' ? 0.26 : 0.07, w.cls === 'bomb' ? 0.09 : 0.1, w.cls === 'bomb' ? 0.18 : 0.07);
  else if (w?.cls === 'knife') { add(0, 0, 0, 0.03, 0.03, 0.14, new THREE.MeshStandardMaterial({ color: 0xf0c800 })); add(0, 0.005, -0.12, 0.004, 0.02, 0.12); }
  else { const L = { pistol: 0.2, smg: 0.45, shotgun: 0.8, rifle: 0.75, sniper: 1 }[w?.cls] || 0.6; add(0, 0.05, -L / 2 + 0.05, 0.04, 0.06, L); add(0, -0.03, 0.02, 0.035, 0.12, 0.05); if (L > 0.3) { add(0, -0.05, -0.14, 0.03, 0.16, 0.06); add(0, 0.03, 0.2, 0.035, 0.08, 0.26); } if (w?.cls === 'sniper') add(0, 0.13, -0.1, 0.05, 0.05, 0.28); }
  return g;
}

export function simpleEffects(gfx, world) {
  const root = new THREE.Group(); gfx.scene.add(root); const live = [], P = {}, dot = new THREE.SphereGeometry(1, 10, 8), quad = new THREE.CircleGeometry(0.035, 10), line = new THREE.CylinderGeometry(0.008, 0.008, 1, 4).rotateX(Math.PI / 2);
  const put = (geo, color, life, o = {}) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o.op ?? 1, depthWrite: false })); root.add(m); live.push({ m, t: life, life, ...o }); if (live.length > 260) live.shift().m.removeFromParent(); return m; };
  const flash = new THREE.PointLight(0xffc070, 0, 9); root.add(flash);
  return { muzzle(e) { put(dot, 0xffdf9a, 0.05, { grow: 2 }).position.set(e.x, e.y, e.z); live.at(-1).m.scale.setScalar(e.big ? 0.8 : 0.06); flash.position.set(e.x, e.y, e.z); flash.intensity = e.big ? 80 : 14; },
    tracer(e) { const m = put(line, 0xffe9b0, 0.06, { op: 0.6 }); const a = new THREE.Vector3(e.x, e.y, e.z), b = new THREE.Vector3(e.tx, e.ty, e.tz); m.position.copy(a).lerp(b, 0.5); m.lookAt(b); m.scale.z = a.distanceTo(b); },
    impact(e) { const m = put(quad, 0x1c1f20, 12, { op: 0.85, mover: e.moverId }); m.position.set(e.x + e.nx * 0.01, e.y + e.ny * 0.01, e.z + e.nz * 0.01); m.lookAt(e.x + e.nx, e.y + e.ny, e.z + e.nz); if (e.moverId >= 0 && world) { const v = world.mover(e.moverId, P); if (v) live.at(-1).off = [m.position.x - v.x, m.position.y - v.y, m.position.z - v.z]; } const s = put(dot, 0xcfc9bd, 0.22, { grow: 3, op: 0.5 }); s.position.set(e.x, e.y, e.z); s.scale.setScalar(0.05); },
    blood(e) { const m = put(dot, 0x7a0f14, 0.25, { grow: 2, op: 0.6 }); m.position.set(e.x, e.y, e.z); m.scale.setScalar(0.06); }, shell() {}, sparks() {},
    explode(e) { const m = put(dot, 0xffb347, 0.35, { grow: 4, op: 0.9 }); m.position.set(e.x, e.y, e.z); m.scale.setScalar(0.8); flash.position.set(e.x, e.y + 0.5, e.z); flash.intensity = 200; }, bombExplode(e) { const m = put(dot, 0xff9a3c, 1.4, { grow: 6, op: 0.95 }); m.position.set(e.x, e.y, e.z); m.scale.setScalar(2.5); flash.position.set(e.x, e.y + 2, e.z); flash.intensity = 900; },
    smoke(e) { const g = new THREE.Group(); for (let i = 0; i < 16; i++) { const o = new THREE.Mesh(dot, new THREE.MeshLambertMaterial({ color: 0xc9cdcc, emissive: 0x555a5a, side: THREE.DoubleSide })); const a = i * 2.4, r = e.radius * 0.6 * Math.sqrt(i / 16); o.position.set(Math.cos(a) * r, 0.5 + (i % 4) * 0.75, Math.sin(a) * r); o.scale.setScalar(e.radius * 0.5); g.add(o); } g.position.set(e.x, e.y, e.z); root.add(g); live.push({ m: g, t: e.duration, life: e.duration, gid: e.gid, keep: true }); },
    fire(e) { const g = new THREE.Group(); for (let i = 0; i < 14; i++) { const o = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 6), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xff7a1a : 0xffc04d, transparent: true, opacity: 0.8 })); const a = i * 2.4, r = e.radius * Math.sqrt(i / 14); o.position.set(Math.cos(a) * r, 0.4, Math.sin(a) * r); g.add(o); } g.position.set(e.x, e.y, e.z); root.add(g); live.push({ m: g, t: e.duration, life: e.duration, gid: e.gid, keep: true, fire: true }); },
    smokeEnd(gid) { for (const l of live) if (l.gid === gid) l.t = Math.min(l.t, 0.1); }, fireEnd(gid) { this.smokeEnd(gid); },
    update(t, dt) { flash.intensity *= Math.exp(-dt * 16); for (let i = live.length - 1; i >= 0; i--) { const l = live[i]; l.t -= dt; if (l.t <= 0) { l.m.removeFromParent(); live.splice(i, 1); continue; } if (l.grow) l.m.scale.multiplyScalar(1 + l.grow * dt * 3); if (!l.keep) l.m.material.opacity = (l.op ?? 1) * Math.min(1, (l.t / l.life) * 2); if (l.off) { const v = world.mover(l.mover, P); if (v) l.m.position.set(v.x + l.off[0], v.y + l.off[1], v.z + l.off[2]); } if (l.fire) l.m.children.forEach((c, k) => { c.scale.y = 1 + Math.sin(t * 13 + k * 2) * 0.35; }); } },
    clear() { for (const l of live) l.m.removeFromParent(); live.length = 0; } };
}
