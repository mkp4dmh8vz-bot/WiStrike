// Effekte: Mündungsfeuer, Leuchtspuren, Einschläge, Hülsen, Explosionen, Rauch und Feuer.
// Fast alles sind Bildchen (Partikel) in zwei wiederverwendeten Puffern: einer deckend, einer leuchtend. Rauch ist ein eigenes Volumen.
import * as THREE from 'three';
import { WEAPONS } from '../../core/weapons.js';
import { clamp, lerp, smooth } from '../../core/mathx.js';

const R = Math.random, rr = (a, b) => a + (b - a) * R(), TILES = 4, MAXP = 700, MAXD = 260, MAXS = 48, MAXSMOKE = 6;
const T = { puff: 0, puff2: 1, dot: 2, star: 3, ring: 4, chip: 5, splinter: 6, shard: 7, flame: 8, side: 9, scorch: 10, holeStone: 11, holeMetal: 12, holeCard: 13, holeWood: 14, holeGlass: 15 };
// Einschlag je Oberfläche: Loch, Staubfarbe, Staubmenge, Splitterart, Splitterfarbe, Splitterzahl, Funken
const IMPACT = {
  concrete: [T.holeStone, [0.62, 0.60, 0.57], 5, T.chip, [0.45, 0.44, 0.42], 5, 0], metal: [T.holeMetal, [0.42, 0.42, 0.43], 1, 0, null, 0, 9], sheet: [T.holeMetal, [0.45, 0.45, 0.46], 1, 0, null, 0, 7], grating: [-1, [0.4, 0.4, 0.4], 1, 0, null, 0, 8], mesh: [-1, [0.4, 0.4, 0.4], 0, 0, null, 0, 5],
  roller: [T.holeMetal, [0.4, 0.4, 0.4], 1, 0, null, 0, 8], rubber: [T.holeStone, [0.12, 0.12, 0.12], 2, T.chip, [0.05, 0.05, 0.05], 4, 0], cardboard: [T.holeCard, [0.62, 0.50, 0.34], 3, T.chip, [0.60, 0.44, 0.26], 8, 0], wood: [T.holeWood, [0.55, 0.42, 0.26], 2, T.splinter, [0.62, 0.45, 0.24], 8, 0],
  plastic: [T.holeCard, [0.4, 0.42, 0.45], 2, T.shard, [0.30, 0.38, 0.50], 5, 0], glass: [T.holeGlass, [0.8, 0.85, 0.88], 1, T.shard, [0.80, 0.90, 0.95], 9, 0], flesh: [-1, [0.3, 0.03, 0.02], 0, 0, null, 0, 0],
  fir: [-1, [0.16, 0.26, 0.15], 2, T.splinter, [0.05, 0.17, 0.07], 11, 0],
};

// Bildtafel mit allen Formen, einmal beim Start gezeichnet
function atlas() {
  const N = 512, S = N / TILES, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const at = (i, f) => { g.save(); g.beginPath(); g.rect((i % TILES) * S, Math.floor(i / TILES) * S, S, S); g.clip(); g.translate(((i % TILES) + 0.5) * S, (Math.floor(i / TILES) + 0.5) * S); f(S / 2 - 3); g.restore(); };
  const blob = (x, y, r, a, col = '255,255,255') => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  for (const t of [T.puff, T.puff2]) at(t, (r) => { for (let i = 0; i < 46; i++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * r * 0.58, k = r * (0.20 + rnd() * 0.24), l = Math.floor(205 + rnd() * 50); blob(Math.cos(a) * d, Math.sin(a) * d, k, 0.30, `${l},${l},${l}`); } });
  at(T.dot, (r) => { blob(0, 0, r, 0.55); blob(0, 0, r * 0.42, 1); });
  at(T.star, (r) => { blob(0, 0, r * 0.62, 0.9); g.fillStyle = 'rgba(255,255,255,.85)'; for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28 + rnd() * 0.5, l = r * (0.62 + rnd() * 0.36), w = 0.16; g.beginPath(); g.moveTo(Math.cos(a - w) * r * 0.3, Math.sin(a - w) * r * 0.3); g.lineTo(Math.cos(a) * l, Math.sin(a) * l); g.lineTo(Math.cos(a + w) * r * 0.3, Math.sin(a + w) * r * 0.3); g.fill(); } });
  at(T.ring, (r) => { const q = g.createRadialGradient(0, 0, r * 0.62, 0, 0, r); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(0.7, 'rgba(255,255,255,.8)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(-r, -r, 2 * r, 2 * r); });
  const pol = (r, p, col = '#fff') => { g.fillStyle = col; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x * r, y * r) : g.moveTo(x * r, y * r))); g.fill(); };
  at(T.chip, (r) => pol(r, [[-0.7, -0.4], [0.1, -0.75], [0.8, -0.2], [0.55, 0.55], [-0.3, 0.7]])); at(T.splinter, (r) => pol(r, [[-0.95, -0.05], [-0.2, -0.16], [0.95, 0.02], [0.1, 0.15]])); at(T.shard, (r) => pol(r, [[-0.6, 0.7], [0.15, -0.9], [0.6, 0.3]]));
  at(T.flame, (r) => { for (let i = 0; i < 20; i++) { const t = i / 19; blob((rnd() - 0.5) * r * 0.5 * (1 - t), r * (0.55 - 1.2 * t), r * (0.42 - 0.30 * t), 0.34); } });
  at(T.side, (r) => { for (let i = 0; i < 16; i++) { const t = i / 15; blob((t * 1.7 - 0.85) * r, (rnd() - 0.5) * r * 0.10, r * (0.10 + 0.24 * Math.sin(t * 3.0 + 0.25)), 0.5); } });
  at(T.scorch, (r) => { for (let i = 0; i < 60; i++) { const a = rnd() * 6.28, d = rnd() * rnd() * r * 0.8; blob(Math.cos(a) * d, Math.sin(a) * d, r * (0.10 + rnd() * 0.20), 0.30, '14,12,10'); } });
  at(T.holeStone, (r) => { blob(0, 0, r * 0.85, 0.35, '205,200,190'); for (let i = 0; i < 12; i++) { const a = rnd() * 6.28; blob(Math.cos(a) * r * 0.25, Math.sin(a) * r * 0.25, r * 0.24, 0.5, '120,115,108'); } blob(0, 0, r * 0.34, 1, '18,17,16'); blob(0, 0, r * 0.26, 1, '10,10,10'); });
  at(T.holeMetal, (r) => { blob(0, 0, r * 0.62, 0.8, '175,175,172'); blob(0, 0, r * 0.44, 0.9, '215,212,205'); blob(0, 0, r * 0.32, 1, '8,8,9'); blob(0, 0, r * 0.28, 1, '4,4,5'); });
  at(T.holeCard, (r) => { for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28 + rnd(); pol(r, [[Math.cos(a - 0.2) * 0.24, Math.sin(a - 0.2) * 0.24], [Math.cos(a) * (0.42 + rnd() * 0.2), Math.sin(a) * (0.42 + rnd() * 0.2)], [Math.cos(a + 0.2) * 0.24, Math.sin(a + 0.2) * 0.24]], 'rgba(214,184,140,.95)'); } g.fillStyle = '#0c0a08'; g.beginPath(); g.arc(0, 0, r * 0.25, 0, 7); g.fill(); });
  at(T.holeWood, (r) => { for (let i = 0; i < 12; i++) { const a = (i % 2 ? 0 : Math.PI) + (rnd() - 0.5) * 1.1, l = 0.5 + rnd() * 0.4; pol(r, [[Math.cos(a - 0.3) * 0.2, Math.sin(a - 0.3) * 0.2], [Math.cos(a) * l, Math.sin(a) * l * 0.6], [Math.cos(a + 0.3) * 0.2, Math.sin(a + 0.3) * 0.2]], 'rgba(226,190,132,.9)'); } g.fillStyle = '#120b06'; g.beginPath(); g.arc(0, 0, r * 0.24, 0, 7); g.fill(); });
  at(T.holeGlass, (r) => { g.strokeStyle = 'rgba(240,248,252,.85)'; g.lineWidth = 1.2; for (let i = 0; i < 13; i++) { const a = rnd() * 6.28; let x = 0, y = 0; g.beginPath(); g.moveTo(0, 0); for (let k = 1; k < 4; k++) { x = Math.cos(a + (rnd() - 0.5) * 0.4) * r * k * 0.3; y = Math.sin(a + (rnd() - 0.5) * 0.4) * r * k * 0.3; g.lineTo(x, y); } g.stroke(); } blob(0, 0, r * 0.36, 0.8, '225,238,244'); g.fillStyle = 'rgba(10,14,16,.9)'; g.beginPath(); g.arc(0, 0, r * 0.12, 0, 7); g.fill(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; return t;
}

const PV = `attribute vec3 iPos; attribute vec4 iDir; attribute vec4 iCol; attribute vec3 iTsr; varying vec2 vU; varying vec4 vC;
void main() { vec4 mv = viewMatrix * vec4(iPos, 1.0); vec2 q = position.xy; float t = iTsr.x;
  if (iDir.w > 0.0) { vec3 d = (viewMatrix * vec4(iDir.xyz, 0.0)).xyz; vec3 s = cross(d, normalize(mv.xyz)); float l = length(s); s = l > 1e-4 ? s / l : vec3(1.0, 0.0, 0.0); mv.xyz += d * q.x * iDir.w + s * q.y * iTsr.y; }
  else { float c = cos(iTsr.z), n = sin(iTsr.z); mv.xy += mat2(c, n, -n, c) * q * iTsr.y; }
  vU = (vec2(mod(t, 4.0), floor(t / 4.0)) + clamp(vec2(uv.x, 1.0 - uv.y), 0.03, 0.97)) / 4.0; vC = iCol; gl_Position = projectionMatrix * mv; }`;
const DV = `attribute vec3 iPos; attribute vec3 iNor; attribute vec4 iTsra; varying vec2 vU; varying float vA;
void main() { vec3 n = normalize(iNor), u = normalize(abs(n.y) > 0.9 ? cross(n, vec3(0.0, 0.0, 1.0)) : cross(vec3(0.0, 1.0, 0.0), n)), v = cross(n, u); float c = cos(iTsra.z), s = sin(iTsra.z); vec2 q = mat2(c, s, -s, c) * position.xy * iTsra.y;
  vec4 p = viewMatrix * vec4(iPos + u * q.x + v * q.y + n * 0.004, 1.0); p.xyz *= 0.9985; vU = (vec2(mod(iTsra.x, 4.0), floor(iTsra.x / 4.0)) + clamp(vec2(uv.x, 1.0 - uv.y), 0.03, 0.97)) / 4.0; vA = iTsra.w; gl_Position = projectionMatrix * p; }`;
const TAIL = `\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n`;
const PF = `uniform sampler2D map; varying vec2 vU; varying vec4 vC; void main() { vec4 t = texture2D(map, vU); gl_FragColor = vec4(t.rgb * vC.rgb, t.a * vC.a); if (gl_FragColor.a < 0.004) discard; ${TAIL} }`;
const DF = `uniform sampler2D map; varying vec2 vU; varying float vA; void main() { vec4 t = texture2D(map, vU); gl_FragColor = vec4(t.rgb * 0.75, t.a * vA); if (gl_FragColor.a < 0.02) discard; ${TAIL} }`;
// Rauch: Strahl durch eine Kugel verfolgen und Dichte aufsummieren. Alles hinter oder in der Wolke ist verdeckt.
const SV = `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SF = `precision highp sampler3D; uniform sampler3D uN; uniform vec3 uC, uLo, uHi; uniform float uR, uD, uT; varying vec3 vW;
void main() { vec3 o = cameraPosition, d = normalize(vW - o), oc = o - uC; float b = dot(oc, d), h = b * b - dot(oc, oc) + uR * uR; if (h < 0.0) discard; h = sqrt(h); vec2 t = vec2(max(-b - h, 0.0), -b + h);
  vec3 iv = 1.0 / (d + vec3(1e-6)), a0 = (uLo - o) * iv, a1 = (uHi - o) * iv, mn = min(a0, a1), mx = max(a0, a1); t.x = max(t.x, max(mn.x, max(mn.y, mn.z))); t.y = min(t.y, min(mx.x, min(mx.y, mx.z))); if (t.y <= t.x) discard;
  float st = (t.y - t.x) / float(STEPS), T = 1.0, L = 0.0, j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); vec3 dr = vec3(uT * 0.045, -uT * 0.03, uT * 0.02);
  for (int i = 0; i < STEPS; i++) { vec3 p = o + d * (t.x + (float(i) + j) * st), q = (p - uC) / uR; float r = length(q), n = texture(uN, p * 0.21 + dr).r * 0.65 + texture(uN, p * 0.55 - dr * 1.6).r * 0.35, e = clamp((1.0 - r) * 3.4 + (n - 0.55) * 2.3, 0.0, 1.0) * smoothstep(1.0, 0.84, r);
    float k = 1.0 - exp(-e * uD * st); L += T * k * (0.50 + 0.26 * q.y + 0.62 * (n - 0.45) + 0.10 * r); T *= 1.0 - k; if (T < 0.012) { T = 0.0; break; } }
  float A = 1.0 - T; if (A < 0.004) discard; gl_FragColor = vec4(vec3(0.93, 0.94, 0.95) * (L / A), A); ${TAIL} }`;

class Pool {
  constructor(scene, tex, add, max = MAXP) {
    this.max = max; this.n = 0; const q = new THREE.PlaneGeometry(1, 1), g = (this.geo = new THREE.InstancedBufferGeometry()); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    const mk = (k, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }; this.P = mk('iPos', 3); this.D = mk('iDir', 4); this.C = mk('iCol', 4); this.S = mk('iTsr', 3);
    this.list = [...Array(max)].map(() => ({ life: 0 })); this.next = 0; const m = new THREE.ShaderMaterial({ uniforms: { map: { value: tex } }, vertexShader: PV, fragmentShader: PF, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = add ? 12 : 11; g.instanceCount = 0; scene.add(this.mesh);
  }
  // o: x,y,z, vx,vy,vz, life, size, grow, r,g,b,a, tile, drag, grav, rot, spin, stretch (Sekunden Weg), delay, floor
  add(o) { const p = this.list[this.next]; this.next = (this.next + 1) % this.max; p.x = o.x; p.y = o.y; p.z = o.z; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0; p.life = p.max = o.life; p.size = o.size; p.grow = o.grow || 0; p.r = o.r ?? 1; p.g = o.g ?? 1; p.b = o.b ?? 1; p.a = o.a ?? 1; p.tile = o.tile || 0; p.drag = o.drag || 0; p.grav = o.grav || 0; p.rot = o.rot ?? R() * 6.28; p.spin = o.spin || 0; p.stretch = o.stretch || 0; p.delay = o.delay || 0; p.floor = o.floor ?? -1e9; p.fadeIn = o.fadeIn || 0; return p; }
  update(dt) {
    let n = 0; const P = this.P.array, D = this.D.array, C = this.C.array, S = this.S.array;
    for (const p of this.list) {
      if (p.life <= 0) continue; if (p.delay > 0) { p.delay -= dt; continue; } p.life -= dt; if (p.life <= 0) continue; const f = Math.exp(-p.drag * dt); p.vx *= f; p.vz *= f; p.vy = p.vy * f - p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt; p.grow *= Math.exp(-1.6 * dt); p.rot += p.spin * dt;
      if (p.y < p.floor) { p.y = p.floor; p.vy *= -0.3; p.vx *= 0.5; p.vz *= 0.5; p.spin *= 0.4; } const u = p.life / p.max, al = p.a * Math.min(1, u * 2.2) * (p.fadeIn ? Math.min(1, (p.max - p.life) / p.fadeIn) : 1);
      P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z; const v = p.stretch ? Math.hypot(p.vx, p.vy, p.vz) : 0; if (v > 0.01) { D[n * 4] = p.vx / v; D[n * 4 + 1] = p.vy / v; D[n * 4 + 2] = p.vz / v; D[n * 4 + 3] = Math.max(p.size, v * p.stretch); } else D[n * 4 + 3] = 0;
      C[n * 4] = p.r; C[n * 4 + 1] = p.g; C[n * 4 + 2] = p.b; C[n * 4 + 3] = al; S[n * 3] = p.tile; S[n * 3 + 1] = p.size; S[n * 3 + 2] = p.rot; n++;
    }
    this.geo.instanceCount = n; this.mesh.visible = n > 0; if (n) for (const a of [this.P, this.D, this.C, this.S]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
  clear() { for (const p of this.list) p.life = 0; this.geo.instanceCount = 0; this.mesh.visible = false; }
}

function noise3d(n = 32) {
  const d = new Uint8Array(n * n * n), oct = [4, 8, 16].map((f, k) => ({ f, v: Float32Array.from({ length: f * f * f }, () => R()), w: [0.56, 0.29, 0.15][k] })); let i = 0;
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (const { f, v, w } of oct) { const X = (x / n) * f, Y = (y / n) * f, Z = (z / n) * f, a = X | 0, b = Y | 0, c = Z | 0, u = smooth(X - a), q = smooth(Y - b), t = smooth(Z - c), g = (i, j, k) => v[(i % f) + (j % f) * f + (k % f) * f * f]; s += w * lerp(lerp(lerp(g(a, b, c), g(a + 1, b, c), u), lerp(g(a, b + 1, c), g(a + 1, b + 1, c), u), q), lerp(lerp(g(a, b, c + 1), g(a + 1, b, c + 1), u), lerp(g(a, b + 1, c + 1), g(a + 1, b + 1, c + 1), u), q), t); } d[i++] = clamp((s - 0.5) * 1.7 + 0.5, 0, 1) * 255; }
  const t = new THREE.Data3DTexture(d, n, n, n); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

export class Effects {
  constructor({ gfx, world, shared, models }) {
    this.gfx = gfx; this.world = world; this.shared = shared; this.models = models; const sc = gfx.scene, tex = (this.tex = atlas()); this.mat = new Pool(sc, tex, false); this.glow = new Pool(sc, tex, true); this.smokes = []; this.fires = []; this.t = 0; this.low = gfx.quality === 'niedrig';
    // Einschusslöcher: Ringpuffer, Löcher auf bewegten Teilen fahren mit
    const q = new THREE.PlaneGeometry(1, 1), g = (this.dg = new THREE.InstancedBufferGeometry()); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); const mk = (k, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAXD * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }; this.dP = mk('iPos', 3); this.dN = mk('iNor', 3); this.dT = mk('iTsra', 4); g.instanceCount = 0; this.dec = [...Array(MAXD)].map(() => ({ mover: -1, x: 0, y: 0, z: 0, life: 0 })); this.dn = 0; this.dc = 0;
    this.dm = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { map: { value: tex } }, vertexShader: DV, fragmentShader: DF, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); this.dm.frustumCulled = false; this.dm.renderOrder = 2; sc.add(this.dm);
    // Hülsen
    const cg = new THREE.CylinderGeometry(0.0046, 0.0050, 0.032, 8); this.sh = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ metalness: 0.9, roughness: 0.3 }), MAXS); this.sh.frustumCulled = false; this.sh.count = 0; this.sh.setColorAt(0, new THREE.Color(1, 1, 1)); sc.add(this.sh); this.shells = [...Array(MAXS)].map(() => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), c: new THREE.Color(), k: 1 })); this.sn = 0; this.o = new THREE.Object3D();
    this.light = new THREE.PointLight(0xffc080, 0, 14, 2); this.light.position.set(0, -50, 0); sc.add(this.light); this.lt = 0; this.lm = 1; this.li = 0;
    // Mündungsfeuer der Ich-Sicht, eigene Bilder in der Vordergrundszene
    this.vp = gfx.viewScene ? new Pool(gfx.viewScene, tex, true, 24) : null; if (this.vp) { this.vp.mesh.material.depthTest = true; this.vl = new THREE.PointLight(0xffb870, 0, 2.2, 2); gfx.viewScene.add(this.vl); } this.v = new THREE.Vector3(); this.c = new THREE.Vector3();
    const n3 = noise3d(), geo = new THREE.SphereGeometry(1.03, 20, 14); this.smokeMesh = [...Array(MAXSMOKE)].map(() => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { uN: { value: n3 }, uC: { value: new THREE.Vector3() }, uLo: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() }, uR: { value: 1 }, uD: { value: 5 }, uT: { value: 0 } }, vertexShader: SV, fragmentShader: `#define STEPS ${this.low ? 12 : 20}\n` + SF, transparent: true, depthWrite: false })); m.visible = false; m.frustumCulled = true; m.renderOrder = 10; sc.add(m); return m; });
  }

  flashLight(x, y, z, i, life, col = 0xffc080, dist = 14) { if (i < this.light.intensity * 0.8) return; this.light.position.set(x, y, z); this.light.color.setHex(col); this.light.distance = dist; this.li = i; this.lt = this.lm = life; }

  muzzle({ weapon, x, y, z, dx, dy, dz, local }) {
    const w = WEAPONS[weapon] || {}, sil = w.silenced, big = w.cls === 'sniper' || w.cls === 'shotgun' ? 1.5 : w.cls === 'pistol' ? 0.72 : w.cls === 'smg' ? 0.8 : 1;
    if (local && this.vp) {
      const n = this.shared.view?.muzzleNode; if (n) { n.getWorldPosition(this.v); const c = this.gfx.viewCamera, d = this.c.set(0, 0, -1).transformDirection(n.matrixWorld); if (!sil) { this.vp.add({ x: this.v.x, y: this.v.y, z: this.v.z, life: 0.045, size: 0.13 * big * rr(0.8, 1.2), r: 1.0, g: 0.72, b: 0.34, a: 1, tile: T.star }); this.vp.add({ x: this.v.x + d.x * 0.05 * big, y: this.v.y + d.y * 0.05 * big, z: this.v.z + d.z * 0.05 * big, vx: d.x, vy: d.y, vz: d.z, life: 0.040, size: 0.075 * big, stretch: 0.20 * big, r: 1.0, g: 0.62, b: 0.25, a: 0.9, tile: T.side }); this.vl.position.copy(this.v).addScaledVector(d, 0.05); this.vl.intensity = 0.55 * big; } this.vp.add({ x: this.v.x, y: this.v.y, z: this.v.z, vx: d.x * 0.4, vy: 0.1, vz: d.z * 0.4, life: 0.16, size: 0.05, grow: 0.5, r: 0.10, g: 0.10, b: 0.11, a: sil ? 0.5 : 0.35, tile: T.puff }); void c; }
      if (!sil) this.flashLight(x + dx * 0.3, y + dy * 0.3, z + dz * 0.3, 7 * big, 0.05); return;
    }
    if (sil) { this.mat.add({ x, y, z, vx: dx, vy: dy + 0.2, vz: dz, life: 0.2, size: 0.05, grow: 0.6, r: 0.6, g: 0.6, b: 0.62, a: 0.22 }); return; }
    this.glow.add({ x: x + dx * 0.05, y: y + dy * 0.05, z: z + dz * 0.05, life: 0.05, size: 0.30 * big * rr(0.8, 1.2), r: 3, g: 1.9, b: 0.8, tile: T.star }); this.glow.add({ x: x + dx * 0.16 * big, y: y + dy * 0.16 * big, z: z + dz * 0.16 * big, vx: dx, vy: dy, vz: dz, life: 0.045, size: 0.16 * big, stretch: 0.42 * big, r: 3, g: 1.7, b: 0.6, tile: T.side }); this.mat.add({ x: x + dx * 0.2, y, z: z + dz * 0.2, vx: dx * 1.2, vy: 0.3, vz: dz * 1.2, drag: 3, life: 0.35, size: 0.10, grow: 0.9, r: 0.6, g: 0.6, b: 0.62, a: 0.20 }); this.flashLight(x + dx * 0.3, y + dy * 0.3, z + dz * 0.3, 6 * big, 0.05);
  }

  tracer({ x, y, z, tx, ty, tz, weapon }) {
    const dx = tx - x, dy = ty - y, dz = tz - z, L = Math.hypot(dx, dy, dz); if (L < 2.5) return; const sp = 210, s = Math.min(2.5, L * 0.2), k = 1 / L, q = WEAPONS[weapon]?.silenced ? 0.35 : 1; this.glow.add({ x: x + dx * k * s, y: y + dy * k * s, z: z + dz * k * s, vx: dx * k * sp, vy: dy * k * sp, vz: dz * k * sp, life: Math.max(0.012, (L - s * 1.8) / sp), size: 0.022, stretch: Math.min(3.2, L * 0.35) / sp, r: 2.6 * q, g: 1.9 * q, b: 1.0 * q, a: 0.85, tile: T.side }).max = 0.001;
  }

  decal(x, y, z, nx, ny, nz, tile, size, moverId = -1, life = 45) {
    const i = this.dn, d = this.dec[i]; this.dn = (this.dn + 1) % MAXD; this.dc = Math.max(this.dc, i + 1); d.mover = moverId ?? -1; d.life = life; d.x = x; d.y = y; d.z = z; if (d.mover >= 0 && this.world) { const m = this.world.mover(d.mover); d.x -= m.x; d.y -= m.y; d.z -= m.z; } this.dP.setXYZ(i, x, y, z); this.dN.setXYZ(i, nx, ny, nz); this.dT.setXYZW(i, tile, size, R() * 6.28, 1); this.dirty = true;
  }

  impact({ x, y, z, nx, ny, nz, mat, moverId = -1 }) {
    const [hole, dc, dn, ct, cc, cn, sp] = IMPACT[mat] || IMPACT.concrete; if (mat === 'flesh') return this.blood({ x, y, z, dx: -nx, dy: -ny, dz: -nz }); if (hole >= 0) this.decal(x, y, z, nx, ny, nz, hole, hole === T.holeGlass ? 0.20 : rr(0.055, 0.075), moverId);
    for (let i = 0; i < dn; i++) this.mat.add({ x: x + nx * 0.03, y: y + ny * 0.03, z: z + nz * 0.03, vx: nx * rr(0.5, 2.6) + rr(-0.5, 0.5), vy: ny * rr(0.5, 2.6) + rr(-0.2, 0.7), vz: nz * rr(0.5, 2.6) + rr(-0.5, 0.5), drag: 4, life: rr(0.35, 0.85), size: rr(0.05, 0.12), grow: rr(0.3, 0.8), r: dc[0], g: dc[1], b: dc[2], a: 0.42, tile: i & 1, grav: 0.4 });
    for (let i = 0; i < cn; i++) this.mat.add({ x, y, z, vx: nx * rr(1, 3.4) + rr(-1.3, 1.3), vy: ny * rr(1, 3.4) + rr(-0.2, 2.0), vz: nz * rr(1, 3.4) + rr(-1.3, 1.3), grav: 9.8, life: rr(0.4, 0.9), size: rr(0.010, 0.026), r: cc[0], g: cc[1], b: cc[2], a: 1, tile: ct, spin: rr(-14, 14) }); if (sp) this.sparkBurst(x, y, z, nx, ny, nz, sp);
  }
  sparkBurst(x, y, z, nx, ny, nz, n, v = 1) { for (let i = 0; i < n; i++) this.glow.add({ x, y, z, vx: (nx * rr(1, 5) + rr(-2.4, 2.4)) * v, vy: (ny * rr(1, 5) + rr(-1.4, 3.0)) * v, vz: (nz * rr(1, 5) + rr(-2.4, 2.4)) * v, grav: 9.8, drag: 1, life: rr(0.12, 0.42), size: 0.009, stretch: 0.022, r: 3.2, g: 2.0, b: 0.8, tile: T.side }); this.glow.add({ x: x + nx * 0.02, y: y + ny * 0.02, z: z + nz * 0.02, life: 0.05, size: 0.12, r: 2.4, g: 1.7, b: 0.9, tile: T.dot }); }
  sparks({ x, y, z }) { this.sparkBurst(x, y, z, 0, 0.6, 0, 16, 1.1); }
  blood({ x, y, z, dx = 0, dy = 0, dz = 0 }) { for (let i = 0; i < 6; i++) this.mat.add({ x, y, z, vx: dx * rr(0.2, 1.4) + rr(-0.4, 0.4), vy: dy * rr(0.2, 1.4) + rr(-0.2, 0.5), vz: dz * rr(0.2, 1.4) + rr(-0.4, 0.4), drag: 5, grav: 1.6, life: rr(0.18, 0.40), size: rr(0.04, 0.09), grow: 0.35, r: 0.26, g: 0.020, b: 0.016, a: 0.55, tile: i & 1 }); }

  // Daunen: segeln langsam zu Boden (ein Zwilling wurde getroffen)
  down({ x, y, z }) { for (let i = 0; i < 14; i++) this.mat.add({ x, y, z, vx: rr(-1.3, 1.3), vy: rr(0.4, 2.0), vz: rr(-1.3, 1.3), drag: 2.6, grav: 0.8, life: rr(1.1, 2.4), size: rr(0.016, 0.034), r: 0.92, g: 0.91, b: 0.86, a: 1, tile: T.splinter, spin: rr(-3, 3) }); }

  shell({ x, y, z, dx = 1, dy = 0.5, dz = 0, weapon }) {
    const w = WEAPONS[weapon] || {}, s = this.shells[this.sn]; this.sn = (this.sn + 1) % MAXS; s.life = 5; s.p.set(x, y, z); s.v.set(dx * rr(1.6, 2.6) + rr(-0.3, 0.3), dy * rr(1.4, 2.4) + rr(0.4, 1.1), dz * rr(1.6, 2.6) + rr(-0.3, 0.3)); s.r.set(R() * 6, R() * 6, R() * 6); s.w.set(rr(-20, 20), rr(-20, 20), rr(-20, 20)); s.k = w.cls === 'shotgun' ? 1.9 : w.cls === 'pistol' || w.cls === 'smg' ? 0.72 : w.cls === 'sniper' ? 1.7 : 1.15; s.c.setHex(w.cls === 'shotgun' ? 0xb8291d : 0xd9ab5e); const g = this.world?.ground?.(x, y, z, 12); s.floor = g ? g.y + 0.006 : y - 1.5;
  }

  explode({ x, y, z }) {
    const f = this.world?.ground?.(x, y + 0.2, z, 1.2)?.y ?? y - 0.1; this.glow.add({ x, y: y + 0.2, z, life: 0.09, size: 5.5, r: 3, g: 2.2, b: 1.2, tile: T.dot }); for (let i = 0; i < 14; i++) this.mat.add({ x, y: y + 0.2, z, vx: rr(-5, 5), vy: rr(0, 5), vz: rr(-5, 5), drag: 6, life: rr(0.16, 0.36), size: rr(0.5, 1.0), grow: 4, r: 2.6, g: rr(0.8, 1.3), b: 0.22, a: 0.9, tile: i & 1 });
    for (let i = 0; i < 20; i++) this.mat.add({ x: x + rr(-0.4, 0.4), y: y + rr(0, 0.6), z: z + rr(-0.4, 0.4), vx: rr(-6, 6), vy: rr(0.4, 4.2), vz: rr(-6, 6), drag: 3.6, life: rr(0.9, 2.1), size: rr(0.5, 1.0), grow: rr(1.2, 2.2), r: 0.24, g: 0.23, b: 0.22, a: 0.55, tile: i & 1, spin: rr(-0.6, 0.6), fadeIn: 0.08 });
    for (let i = 0; i < 34; i++) this.glow.add({ x, y: y + 0.1, z, vx: rr(-13, 13), vy: rr(1, 12), vz: rr(-13, 13), grav: 9.8, drag: 1.4, life: rr(0.25, 0.7), size: 0.022, stretch: 0.020, r: 3.2, g: 1.7, b: 0.6, tile: T.side, floor: f }); for (let i = 0; i < 12; i++) this.mat.add({ x, y: y + 0.1, z, vx: rr(-6, 6), vy: rr(2, 8), vz: rr(-6, 6), grav: 9.8, life: rr(0.7, 1.5), size: rr(0.03, 0.07), r: 0.16, g: 0.15, b: 0.14, tile: T.chip, spin: rr(-12, 12), floor: f + 0.02 }); this.decal(x, f, z, 0, 1, 0, T.scorch, 2.4); this.flashLight(x, y + 0.6, z, 60, 0.28, 0xffb060, 18);
  }

  bombExplode({ x, y, z }) {
    this.glow.add({ x, y: y + 1, z, life: 0.22, size: 34, r: 3, g: 2.5, b: 1.7, tile: T.dot }); this.glow.add({ x, y: y + 0.6, z, life: 0.55, size: 3, grow: 70, r: 1.0, g: 0.8, b: 0.55, a: 0.8, tile: T.ring }); for (let i = 0; i < 60; i++) { const a = R() * 6.28, d = rr(0, 1); this.mat.add({ x: x + Math.cos(a) * d * 2, y: y + rr(0.2, 2.4), z: z + Math.sin(a) * d * 2, vx: Math.cos(a) * rr(3, 20), vy: rr(1, 15), vz: Math.sin(a) * rr(3, 20), drag: 2.4, life: rr(0.5, 1.4), size: rr(1.6, 3.4), grow: rr(3, 7), r: 2.6, g: rr(0.75, 1.25), b: 0.20, a: 0.9, tile: i & 1, delay: rr(0, 0.18) }); }
    for (let i = 0; i < 90; i++) { const a = R() * 6.28; this.mat.add({ x: x + rr(-2, 2), y: y + rr(0, 2), z: z + rr(-2, 2), vx: Math.cos(a) * rr(2, 22), vy: rr(0.2, 11), vz: Math.sin(a) * rr(2, 22), drag: 1.9, life: rr(2.4, 6), size: rr(1.6, 3.6), grow: rr(2.2, 5), r: 0.20, g: 0.185, b: 0.17, a: 0.62, tile: i & 1, spin: rr(-0.4, 0.4), delay: rr(0.05, 0.4), fadeIn: 0.25 }); } for (let i = 0; i < 120; i++) this.glow.add({ x, y: y + 0.6, z, vx: rr(-32, 32), vy: rr(2, 28), vz: rr(-32, 32), grav: 9.8, drag: 0.8, life: rr(0.6, 1.9), size: 0.05, stretch: 0.022, r: 3.2, g: 1.6, b: 0.5, tile: T.side });
    this.decal(x, y, z, 0, 1, 0, T.scorch, 9); this.flashLight(x, y + 3, z, 900, 1.3, 0xffa050, 60);
  }

  smoke({ gid, x, y, z, radius = 3.6, duration = 18 }) {
    if (this.smokes.some((s) => s.gid === gid)) return; const m = this.smokeMesh.find((k) => !k.visible) || this.smokeMesh[0]; this.smokes = this.smokes.filter((s) => s.m !== m); const W = this.world, floor = W?.ground?.(x, y + 0.3, z, 3)?.y ?? y - 0.05, c = new THREE.Vector3(x, floor + radius * 0.52, z), lo = m.material.uniforms.uLo.value, hi = m.material.uniforms.uHi.value;
    // An festen Wänden endet die Wolke, damit sie nicht in Nachbarräume quillt
    const reach = (dx, dy, dz) => { if (!W?.raycast) return radius * 1.1; let best = 0; for (const h of [0.5, 1.6]) { const r = W.raycast({ x, y: floor + h, z }, { x: dx, y: dy, z: dz }, radius * 1.15, 'sight'); best = Math.max(best, r && r.moverId < 0 ? r.dist : radius * 1.15); } return best; }; lo.set(x - reach(-1, 0, 0), floor - 0.02, z - reach(0, 0, -1)); hi.set(x + reach(1, 0, 0), floor + Math.min(reach(0, 1, 0) + 0.5, radius * 1.6), z + reach(0, 0, 1)); m.visible = true; m.material.uniforms.uC.value.copy(c); this.smokes.push({ gid, m, c, r: radius, t: 0, dur: duration, end: 0 });
  }
  smokeEnd(gid) { const s = this.smokes.find((k) => k.gid === gid); if (s && !s.end) { s.dur = Math.min(s.dur, s.t + 1.6); s.end = 1; } }
  fire({ gid, x, y, z, radius = 3, duration = 7 }) { if (this.fires.some((f) => f.gid === gid)) return; const spots = []; for (let i = 0; i < 26; i++) { const a = i * 2.4, d = Math.sqrt((i + 0.5) / 26) * radius * 0.94, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, g = this.world?.ground?.(px, y + 0.8, pz, 2.5); if (this.world && !g) continue; spots.push([px, g ? g.y : y, pz, d]); } this.fires.push({ gid, x, y, z, r: radius, t: 0, dur: duration, spots, acc: 0 }); this.decal(x, spots[0]?.[1] ?? y, z, 0, 1, 0, T.scorch, radius * 2.2); }
  fireEnd(gid) { const f = this.fires.find((k) => k.gid === gid); if (f) f.dur = Math.min(f.dur, f.t); }

  update(t, dt) {
    dt = Math.min(dt, 0.1); this.t += dt; const cam = this.gfx.camera.getWorldPosition(this.v), fl = this.fires;
    for (const f of fl) {
      f.t += dt; const on = f.t < f.dur, spread = clamp(f.t / 0.5, 0, 1) * f.r; f.acc += on ? dt * (this.low ? 60 : 105) : 0; while (f.acc > 1) { f.acc--; const s = f.spots[(R() * f.spots.length) | 0]; if (!s || s[3] > spread + 0.3) continue; const k = rr(0.6, 1.15); this.mat.add({ x: s[0] + rr(-0.28, 0.28), y: s[1] + 0.20 * k, z: s[2] + rr(-0.28, 0.28), vy: rr(0.7, 1.7), vx: rr(-0.2, 0.2), vz: rr(-0.2, 0.2), life: rr(0.30, 0.62), size: 0.62 * k, grow: 0.1, r: 2.2, g: rr(0.62, 1.05), b: 0.12, a: 0.80, tile: T.flame, rot: rr(-0.25, 0.25), fadeIn: 0.07 }); if (R() < 0.10) this.mat.add({ x: s[0], y: s[1] + 0.9, z: s[2], vy: rr(0.8, 1.5), life: rr(0.8, 1.5), size: 0.4, grow: 0.7, r: 0.10, g: 0.09, b: 0.09, a: 0.20, fadeIn: 0.2 }); if (R() < 0.12) this.glow.add({ x: s[0], y: s[1] + 0.3, z: s[2], vx: rr(-0.6, 0.6), vy: rr(1.4, 3.2), vz: rr(-0.6, 0.6), life: rr(0.4, 1.1), size: 0.022, r: 3, g: 1.4, b: 0.4, tile: T.dot }); } if (on) this.flashLight(f.x, f.y + 0.9, f.z, 11 + Math.sin(this.t * 23) * 2 + Math.sin(this.t * 37) * 1.6, 0.12, 0xff8a35, 11);
    }
    if (fl.length && fl.some((f) => f.t > f.dur + 0.1)) this.fires = fl.filter((f) => f.t <= f.dur + 0.1);
    for (const s of this.smokes) { s.t += dt; const u = s.m.material.uniforms, g = 1 - Math.pow(1 - clamp(s.t / 1.3, 0, 1), 3), out = clamp((s.dur - s.t) / 2.2, 0, 1), rad = s.r * (0.22 + 0.86 * g) * (1.10 - 0.10 * out), inside = cam.distanceTo(s.c) < rad * 1.12; u.uR.value = rad; u.uD.value = 5.2 * smooth(out) * (0.5 + 0.5 * g); u.uT.value = this.t; s.m.position.copy(s.c); s.m.scale.setScalar(rad); s.m.material.side = inside ? THREE.BackSide : THREE.FrontSide; s.m.material.depthTest = !inside; if (s.t >= s.dur) s.m.visible = false; }
    if (this.smokes.some((s) => s.t >= s.dur)) this.smokes = this.smokes.filter((s) => s.t < s.dur); if (this.smokes.length > 1) { this.smokes.sort((a, b) => cam.distanceToSquared(b.c) - cam.distanceToSquared(a.c)); this.smokes.forEach((s, i) => (s.m.renderOrder = 10 + i * 0.05)); }
    // Löcher auf fahrenden Teilen nachführen
    for (let i = 0; i < this.dc; i++) { const d = this.dec[i]; if (d.life <= 0) continue; d.life -= dt; if (d.life <= 2) { this.dT.setW(i, Math.max(0, d.life / 2)); this.dirty = true; } if (d.mover >= 0 && this.world) { const m = this.world.mover(d.mover); this.dP.setXYZ(i, d.x + m.x, m.hidden ? -999 : d.y + m.y, d.z + m.z); this.dirty = true; } } if (this.dirty) { this.dg.instanceCount = this.dc; this.dP.needsUpdate = this.dN.needsUpdate = this.dT.needsUpdate = true; this.dirty = false; }
    let n = 0; const o = this.o; for (const s of this.shells) { if (s.life <= 0) continue; s.life -= dt; if (!s.rest) { s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); s.r.addScaledVector(s.w, dt); if (s.p.y < s.floor) { s.p.y = s.floor; if (Math.abs(s.v.y) < 0.6) { s.v.set(0, 0, 0); s.w.set(0, 0, 0); s.r.x = 0; s.r.z = Math.PI / 2; } else { s.v.y *= -0.38; s.v.x *= 0.55; s.v.z *= 0.55; s.w.multiplyScalar(0.5); } } } o.position.copy(s.p); o.rotation.set(s.r.x, s.r.y, s.r.z); o.scale.setScalar(s.k * Math.min(1, s.life * 3)); o.updateMatrix(); this.sh.setMatrixAt(n, o.matrix); this.sh.setColorAt(n, s.c); n++; } this.sh.count = n; this.sh.visible = n > 0; if (n) { this.sh.instanceMatrix.needsUpdate = true; this.sh.instanceColor.needsUpdate = true; }
    this.mat.update(dt); this.glow.update(dt); if (this.vp) { this.vp.update(dt); this.vl.intensity *= Math.exp(-dt * 45); if (this.vl.intensity < 0.01) this.vl.intensity = 0; } this.lt -= dt; this.light.intensity = this.lt > 0 ? this.li * Math.pow(this.lt / this.lm, 1.4) : 0;
  }

  clear() { this.mat.clear(); this.glow.clear(); this.vp?.clear(); for (const s of this.smokes) s.m.visible = false; this.smokes = []; this.fires = []; for (const d of this.dec) d.life = 0; this.dc = this.dn = 0; this.dg.instanceCount = 0; for (const s of this.shells) s.life = 0; this.lt = 0; this.light.intensity = 0; }
}
