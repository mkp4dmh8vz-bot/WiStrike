// Ich-Sicht. action und p frieren eine Bewegung ein, grid=1 zeigt neun Zeitpunkte einer Bewegung nacheinander als Kacheln.
export default async function ({ gfx, S, N, say, THREE }) {
  const { loadModels } = await import('../../../src/gfx/models/index.js'); const { loadWeapon } = await import('../../../src/gfx/models/loader.js');
  const models = await loadModels({ gfx }), v = models.createViewModel(), id = S('id', 'kr762'), team = S('team', 'a'); await loadWeapon(id, 'view'); v.setWeapon(id, { team }); await new Promise((r) => setTimeout(r, 400));
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 24), new THREE.MeshStandardMaterial({ color: 0x8d959b, roughness: 0.9 })); wall.position.z = -12; gfx.scene.add(wall); const m = { speed: 0, onGround: true, crouch: 0, dyaw: 0, dpitch: 0, zoom: 0, visible: true }, act = S('action', 'idle'), R = gfx.renderer;
  const shot = (p) => { v.act = null; v.loading = 0; v.load = 0; v.frozen = null; v.freeze(act, p); if (act !== 'idle') v.play && 0; v.update(0.016, m); v.update(0.016, m); };
  if (S('grid')) { const n = N('grid', 9), c = Math.ceil(Math.sqrt(n)), W = innerWidth / c, H = innerHeight / c; R.setScissorTest(true); R.autoClear = false; for (let i = 0; i < n; i++) { shot(N('p0', 0) + ((N('p1', 1) - N('p0', 0)) * i) / (n - 1)); const x = (i % c) * W, y = innerHeight - H * (Math.floor(i / c) + 1); R.setViewport(x, y, W, H); R.setScissor(x, y, W, H); R.clear(); R.render(gfx.scene, gfx.camera); R.clearDepth(); R.render(gfx.viewScene, gfx.viewCamera); } }
  else { shot(N('p', 0)); if (S('flash')) { const fx = models.createEffects({}); fx.muzzle({ weapon: id, x: 0, y: 0, z: -1, dx: 0, dy: 0, dz: -1, local: true }); fx.update(0, 0.004); } gfx.render(0.016); }
  say(`${id} ${team} ${act} ${S('grid') ? '' : N('p', 0)}`);
}
