// Rendert alle Symbole mit durchsichtigem Hintergrund und legt sie als PNG-Text in window.__icons ab (tools/models/icons.mjs holt sie ab).
export default async function ({ gfx, S, N, THREE }) {
  const { loadWeapon, nodes } = await import('../../../src/gfx/models/loader.js'), { WEAPON_LIST } = await import('../../../src/core/weapons.js'), r = gfx.renderer, W = 1152, H = 480, sc = gfx.scene, out = {};
  r.setSize(W, H, false); r.setClearColor(0, 0); sc.background = null; sc.environmentIntensity = 1.15; r.toneMappingExposure = 1.0; const rim = new THREE.DirectionalLight(0xffffff, 2.2); rim.position.set(-2, 1.2, -0.5); sc.add(rim);
  const VIEW = { vest: [180, 0.0], vesthelm: [180, 0.0], kit: [62, 0.16], bomb: [60, 0.42] };
  for (const id of S('ids') ? S('ids').split(',') : [...WEAPON_LIST, 'vest', 'vesthelm', 'kit']) {
    const w = await loadWeapon(id, 'view'), n = nodes(w), g = new THREE.Group(), h = new THREE.Group(), [yaw, tilt] = VIEW[id] || [90, 0.05]; h.add(w); g.add(h); if (n.shell) n.shell.visible = false; h.rotation.y = (yaw * Math.PI) / 180; g.rotation.x = tilt; g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), k = Math.max(s.x / (W * 0.95), s.y / (H * 0.94)), cam = new THREE.OrthographicCamera((-W / 2) * k, (W / 2) * k, (H / 2) * k, (-H / 2) * k, 0.01, 10); cam.position.set(c.x, c.y, 5); sc.add(g); w.traverse((o) => { o.frustumCulled = false; }); r.render(sc, cam); out[id] = r.domElement.toDataURL('image/png'); g.removeFromParent();
  }
  window.__icons = out;
}
