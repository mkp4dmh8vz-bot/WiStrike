// Alle Waffen auf einen Blick. ids=a,b,c wählt aus, side=R zeigt die rechte Seite, world=1 die einfache Fassung.
export default async function ({ gfx, S, N, say, countTris, THREE }) {
  const { loadWeapon } = await import('../../../src/gfx/models/loader.js');
  const { WEAPON_LIST } = await import('../../../src/core/weapons.js');
  const ids = S('ids') ? S('ids').split(',') : WEAPON_LIST, cols = N('cols', Math.ceil(Math.sqrt(ids.length * 1.25))), rows = Math.ceil(ids.length / cols);
  const a = innerWidth / innerHeight, cw = (2 * a) / cols, ch = 2 / rows, cam = new THREE.OrthographicCamera(-a, a, 1, -1, 0.1, 20); cam.position.z = 5;
  let sum = 0; const out = [];
  await Promise.all(ids.map(async (id, i) => {
    let w; try { w = (await loadWeapon(id, S('world') ? 'world' : 'view')).clone(); } catch (e) { out.push('fehlt ' + id); return; }
    const g = new THREE.Group(), h = new THREE.Group(); h.add(w); g.add(h);
    h.rotation.y = (S('side') === 'R' ? -90 : 90) * Math.PI / 180 + N('turn', 0); g.rotation.x = N('tilt', 0.12); g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), k = Math.min((cw * 0.9) / s.x, (ch * 0.86) / s.y);
    g.scale.setScalar(k); g.position.set(-a + cw * ((i % cols) + 0.5) - c.x * k, 1 - ch * (Math.floor(i / cols) + 0.5) - c.y * k, -c.z * k); gfx.scene.add(g); sum += countTris(w)[0];
  }));
  gfx.scene.traverse((o) => { o.frustumCulled = false; });
  gfx.renderer.render(gfx.scene, cam); say(`${ids.length} Modelle, ${sum} Dreiecke ${out.join(' ')}`);
}
