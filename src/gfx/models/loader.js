// Lädt GLB-Dateien und hängt die gemeinsamen Materialien ein.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadShared, loadTexture, surfaceMaterial, getShared } from './material.js';

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
export const asset = (f) => new URL('../../../assets/' + f, import.meta.url).href;
export const loadGLB = (url) => gltf.loadAsync(url);

const cache = new Map();
// Waffe laden. kind 'view' = volle Fassung für die Ich-Sicht, 'world' = einfache Fassung
export function loadWeapon(id, kind = 'view') {
  const key = kind + id;
  if (!cache.has(key)) cache.set(key, (async () => {
    await loadShared();
    const world = kind === 'world', dir = asset('models/weapons/');
    const [g, mask] = await Promise.all([loadGLB(dir + id + (world ? '_w' : '') + '.glb'), world ? null : loadTexture(dir + id + '.webp')]);
    const mat = world ? getShared().world : surfaceMaterial({ mask }), s = getShared(), root = g.scene.children.length === 1 ? g.scene.children[0] : g.scene;
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.name === 'decal' ? s.decal : o.material.name === 'glow' ? s.glow : mat;
      if (o.material !== mat) o.renderOrder = 1;
      o.frustumCulled = world; o.castShadow = world && o.material === mat;
    });
    root.removeFromParent(); root.name = id; return root;
  })());
  return cache.get(key);
}

// Knoten eines geladenen Modells nach Namen
export function nodes(root) { const m = {}; root.traverse((o) => { if (o.name && !m[o.name]) m[o.name] = o; }); return m; }
export { THREE };
