// Testseite der Modelle. Beispiele:
//   ?show=weapon&id=kr762&yaw=60&pitch=10&dist=0.9      Waffe von allen Seiten (yaw/pitch in Grad)
//   ?show=sheet                                          alle Waffen auf einen Blick
//   ?show=view&id=kr762&action=reload&p=0.4&team=a       Ich-Sicht, Bewegung bei Anteil p eingefroren
//   ?show=char&team=d&weapon=wr556&pose=run&pitch=0.4&caps=1
//   ?show=fx&name=explode&p=0.2
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const q = new URLSearchParams(location.search);
export const S = (k, d) => q.get(k) ?? d;
export const N = (k, d) => (q.has(k) ? +q.get(k) : d);
const canvas = document.getElementById('c'), info = document.getElementById('i');
export const say = (t) => { if (S('info', '1') === '1') info.textContent = t; };
const W = innerWidth, H = innerHeight;

// Einfacher eigener Renderer, solange src/gfx/renderer.js nicht gebraucht wird
async function makeGfx() {
  if (S('gfx', '0') === '1') {
    const m = await import('../../../src/gfx/renderer.js');
    return m.createGfx({ canvas, quality: S('q', 'hoch') });
  }
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: S('alpha', '0') === '1' });
  renderer.setSize(W, H, false); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = N('exp', 1.0);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(new RoomEnvironment(), 0.03).texture;
  const mk = () => { const s = new THREE.Scene(); s.environment = env; s.environmentIntensity = N('env', 0.7); return s; };
  const scene = mk(), viewScene = mk(); if (S('alpha', '0') !== '1') scene.background = new THREE.Color(S('bg') ? '#' + S('bg') : 0x6b737b);
  const camera = new THREE.PerspectiveCamera(N('fov', 40), W / H, 0.01, 400), viewCamera = new THREE.PerspectiveCamera(54, W / H, 0.01, 10);
  for (const s of [scene, viewScene]) {
    const k = new THREE.DirectionalLight(0xfff4e6, 2.0); k.position.set(-1.5, 3, 1.6); s.add(k); s.userData.key = k;
    const f = new THREE.DirectionalLight(0xbfd4ff, 0.5); f.position.set(2, 1, -1.5); s.add(f);
  }
  return { renderer, scene, camera, viewScene, viewCamera, quality: S('q', 'hoch'), render() {
    renderer.autoClear = true; renderer.render(scene, camera);
    if (viewScene.children.length > 2) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(viewScene, viewCamera); renderer.autoClear = true; }
  }, info: () => renderer.info };
}

export function orbit(cam, target, yaw, pitch, dist) {
  const y = (yaw * Math.PI) / 180, p = (pitch * Math.PI) / 180;
  cam.position.set(target.x + Math.sin(y) * Math.cos(p) * dist, target.y + Math.sin(p) * dist, target.z + Math.cos(y) * Math.cos(p) * dist);
  cam.lookAt(target); cam.updateMatrixWorld();
}

export function countTris(root) { let t = 0, m = 0; root.traverse((o) => { if (o.isMesh) { m++; t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); return [t, m]; }

const gfx = await makeGfx();
try {
  const mode = S('show', 'sheet');
  const mod = await import(`./${mode}.js`);
  await mod.default({ gfx, S, N, say, orbit, countTris, THREE });
} catch (e) { console.error(e.stack || e); say(String(e)); }
window.__ready = true;
