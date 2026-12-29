// Eine Waffe von allen Seiten. parts=1 zieht bewegliche Teile auseinander, world=1 zeigt die einfache Fassung.
export default async function ({ gfx, S, N, say, orbit, countTris, THREE }) {
  const { loadWeapon, nodes } = await import('../../../src/gfx/models/loader.js');
  const id = S('id', 'kr762'), w = await loadWeapon(id, S('world') ? 'world' : 'view'), n = nodes(w);
  gfx.scene.add(w);
  for (const [k, v] of [['mag', [0, -0.06, 0]], ['bolt', [0, 0, 0.05]], ['slide', [0, 0, 0.03]], ['pump', [0, 0, 0.08]]]) if (n[k] && S('parts')) n[k].position.add(new THREE.Vector3(...v));
  const b = new THREE.Box3().setFromObject(w), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  c.x += N('tx', 0); c.y += N('ty', 0); c.z += N('tz', 0);
  if (S('dots')) for (const k of ['muzzle', 'eject', 'gripR', 'gripL', 'magGrip', 'boltGrip']) if (n[k]) { const a = new THREE.AxesHelper(0.04); n[k].add(a); }
  orbit(gfx.camera, c, N('yaw', -90), N('pitch', 8), N('dist', Math.max(s.z / (gfx.camera.aspect * 0.70), s.y / 0.62)));
  const [t, m] = countTris(w);
  say(`${id}  ${t} Dreiecke, ${m} Netze, ${(s.z * 100).toFixed(0)} x ${(s.y * 100).toFixed(0)} x ${(s.x * 100).toFixed(1)} cm\n${Object.keys(n).join(' ')}`);
  gfx.render(0);
}
