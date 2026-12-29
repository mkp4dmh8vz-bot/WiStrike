// Renderer mit drei Qualitätsstufen. Erste Fassung ohne Nachbearbeitung: Licht, Schatten, Tonwertkurve, Handebene.
//   niedrig: kein Schatten, einfache Auflösung    mittel: Schatten 1024    hoch: Schatten 2048, volle Auflösung
import * as THREE from 'three';
import { shared, zoneAt, zoneCount, setZones } from './shade.js';

const LEVEL = {
  niedrig: { ratio: 1, shadow: 0, range: 0 },
  mittel: { ratio: 1.25, shadow: 1024, range: 24 },
  hoch: { ratio: 1.5, shadow: 2048, range: 30 },
};
const SUN = new THREE.Vector3(0.32, 1, 0.22).normalize();   // Richtung zum Licht, fast senkrecht wie Hallenleuchten

export function createGfx({ canvas, quality = 'mittel' }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.info.autoReset = false;
  renderer.autoClear = false;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  // Hauptszene
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fb0bc);
  scene.fog = new THREE.Fog(0xaebcc6, 35, 210);             // leichter Dunst in der Tiefe
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.08, 240);
  camera.rotation.order = 'YXZ';
  const env = hallEnvironment(renderer);
  scene.environment = env; scene.environmentIntensity = 0.58;
  const sky = new THREE.HemisphereLight(0xeaf3fb, 0x857c70, 0.95);
  const sun = new THREE.DirectionalLight(0xfff6e8, 2.1);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sky, sun, sun.target);

  // Hände und Waffe: eigene Szene mit eigener Kamera, wird mit frischer Tiefe darüber gezeichnet
  const viewScene = new THREE.Scene();
  viewScene.environment = env;
  const viewCamera = new THREE.PerspectiveCamera(54, 16 / 9, 0.01, 12);
  const viewSky = new THREE.HemisphereLight(0xeaf3fb, 0x857c70, 0.95);
  const viewSun = new THREE.DirectionalLight(0xfff6e8, 2.1);
  viewScene.add(viewSky, viewSun, viewSun.target);

  const tint = new THREE.Color(), inv = new THREE.Quaternion(), v = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  const gfx = {
    renderer, scene, camera, viewScene, viewCamera, quality: null, sun, sky,
    scale: 1,                                                // Anteil der Auflösung, sinkt automatisch bei Rucklern
    setScale(f) { if (Math.abs(f - gfx.scale) > 0.01) { gfx.scale = f; gfx.resize(); } },
    setZones,
    setQuality(q) {
      if (!LEVEL[q]) q = 'mittel';
      gfx.quality = q;
      const l = LEVEL[q];
      renderer.shadowMap.enabled = l.shadow > 0;
      sun.castShadow = l.shadow > 0;
      if (l.shadow) {
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
        sun.shadow.mapSize.set(l.shadow, l.shadow);
        const c = sun.shadow.camera; c.left = c.bottom = -l.range; c.right = c.top = l.range; c.near = 1; c.far = 90; c.updateProjectionMatrix();
      }
      sky.intensity = viewSky.intensity = l.shadow ? 0.95 : 1.15;
      sun.intensity = viewSun.intensity = l.shadow ? 2.1 : 1.5;
      scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
      gfx.resize();
    },
    setFov(deg) { if (Math.abs(camera.fov - deg) > 1e-4) { camera.fov = deg; camera.updateProjectionMatrix(); } },
    resize() {
      const w = canvas.clientWidth || canvas.width || 1, h = canvas.clientHeight || canvas.height || 1;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LEVEL[gfx.quality].ratio) * gfx.scale);
      renderer.setSize(w, h, false);
      camera.aspect = viewCamera.aspect = w / h;
      camera.updateProjectionMatrix(); viewCamera.updateProjectionMatrix();
    },
    render() {
      renderer.info.reset();
      camera.updateMatrixWorld();
      if (sun.castShadow) followSun();
      renderer.clear();
      renderer.render(scene, camera);
      if (viewScene.children.length > 3) {
        lightView();
        const n = shared.uZoneN.value; shared.uZoneN.value = 0;
        const bg = viewScene.background; viewScene.background = null;
        renderer.clearDepth(); renderer.render(viewScene, viewCamera);
        viewScene.background = bg; shared.uZoneN.value = n;
      }
    },
    info() { const r = renderer.info.render, m = renderer.info.memory; return { calls: r.calls, triangles: r.triangles, geometries: m.geometries, textures: m.textures, programs: renderer.info.programs?.length ?? 0 }; },
  };

  // Schattenausschnitt wandert mit der Kamera, in ganzen Bildpunkten, damit nichts flimmert
  function followSun() {
    const l = LEVEL[gfx.quality], step = (2 * l.range) / l.shadow;
    v.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0); if (v.lengthSq() > 1e-6) v.normalize();
    v.multiplyScalar(l.range * 0.62).add(camera.position); v.y = 0;
    right.set(1, 0, 0).cross(SUN).normalize(); up.crossVectors(SUN, right);
    const a = Math.round(v.dot(right) / step) * step, b = Math.round(v.dot(up) / step) * step, c = v.dot(SUN);
    v.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(SUN, c);
    sun.target.position.copy(v); sun.position.copy(v).addScaledVector(SUN, 45); sun.target.updateMatrixWorld();
  }
  // Licht der Handebene: gleiche Richtung und Helligkeit wie an der Kameraposition
  function lightView() {
    inv.copy(camera.quaternion).invert();
    v.copy(SUN).applyQuaternion(inv); viewSun.position.copy(v).multiplyScalar(5);
    v.set(0, 1, 0).applyQuaternion(inv); viewSky.position.copy(v);
    if (zoneCount()) zoneAt(camera.position.x, camera.position.y, camera.position.z, tint); else tint.setRGB(1, 1, 1);
    viewSky.color.set(0xeaf3fb).multiply(tint); viewSun.color.set(0xfff6e8).multiply(tint);
    viewScene.environmentIntensity = 0.58 * (tint.r + tint.g + tint.b) / 3;
    viewScene.environmentRotation.setFromQuaternion(inv);
  }

  gfx.setQuality(quality);
  return gfx;
}

// Umgebungslicht: eine einfache Halle mit Leuchtbändern, daraus wird eine gefilterte Umgebungskarte
function hallEnvironment(renderer) {
  const s = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1), made = [];
  const add = (color, power, x, y, z, a, b, c) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }); made.push(m);
    const o = new THREE.Mesh(box, m); o.position.set(x, y, z); o.scale.set(a, b, c); s.add(o);
  };
  add(0x8f959a, 0.75, 0, -1.6, 0, 60, 0.1, 44);              // Boden
  add(0xb8c2c9, 0.62, 0, 12.4, 0, 60, 0.1, 44);              // Decke
  add(0xc9ced1, 0.8, 0, 5, -22, 60, 14, 0.1); add(0xcfd0cc, 0.85, 0, 5, 22, 60, 14, 0.1);
  add(0xc9d3da, 0.9, 30, 5, 0, 0.1, 14, 44); add(0xd6cfc4, 0.9, -30, 5, 0, 0.1, 14, 44);
  for (let z = -18; z <= 18; z += 6) add(0xf4f8ff, 9, 0, 11.9, z, 54, 0.05, 0.5);   // Leuchtbänder
  for (const x of [-29.8, 29.8]) for (const z of [-9, 3, 12]) add(0xdcebff, 5, x, 0.6, z, 0.1, 3, 2.6);   // Tore mit Tageslicht
  add(0x6c7278, 0.7, -12, 1.5, -15, 26, 6, 3); add(0x8a6a48, 0.8, 14, 0.5, 14, 14, 4, 3);
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(s, 0.02, 0.1, 100);
  pm.dispose(); box.dispose(); made.forEach((m) => m.dispose());
  return rt.texture;
}
