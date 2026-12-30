// Verbindet Spielzustand und Grafik: stellt Figuren, Waffen, Granaten und Bombe an ihren Platz
// und löst zu jedem Ereignis die passenden Effekte aus. Enthält keine Spielregeln.
import * as THREE from 'three';
import { fovV } from './core/mathx.js';
import { WEAPONS } from './core/weapons.js';

export function createScene({ gfx, models, bus, world, mapData }) {
  const { scene, camera } = gfx;
  const effects = models.createEffects({ world });
  const view = models.createViewModel();
  const chars = new Map();      // id -> { c, team, alive, seen }
  const drops = new Map();      // id -> { o, weapon, seen }
  const nades = new Map();
  const twins = [];             // Easteregg: die beiden Schlafmützen
  const group = new THREE.Group(); group.name = 'spiel'; scene.add(group);
  let bombMesh = null, bombLamp = null, client = null, viewWeapon = '', viewTeam = '';
  const tmp = new THREE.Vector3(), dir = new THREE.Vector3(), eject = new THREE.Vector3();

  function charOf(id, team) {
    let e = chars.get(id);
    if (e && e.team !== team) { e.c.root.removeFromParent(); e.c.dispose?.(); chars.delete(id); e = null; }
    if (!e) { const c = models.createCharacter(team); group.add(c.root); e = { c, team, alive: true, seen: 0 }; chars.set(id, e); }
    return e;
  }

  // ------------------------------------------------------------ Ereignisse
  const offs = [];
  const on = (n, f) => offs.push(bus.on(n, f));

  on('shot', (e) => {
    const w = WEAPONS[e.weapon]; if (!w) return;
    let from;
    if (e.local) {
      view.play('fire'); view.muzzleWorld(tmp); from = tmp;
      view.ejectWorld?.(eject);
      if (!w.bolt && !w.pump) effects.shell({ x: eject.x, y: eject.y, z: eject.z, ...right(), weapon: e.weapon });
    } else {
      chars.get(e.id)?.c.play('fire');
      const d = e.dirs[0]; from = tmp.set(e.x + d.x * 0.75, e.y + d.y * 0.75 - 0.08, e.z + d.z * 0.75);
    }
    const d0 = e.dirs[0];
    if (!w.silenced || !e.local) effects.muzzle({ weapon: e.weapon, x: from.x, y: from.y, z: from.z, dx: d0.x, dy: d0.y, dz: d0.z, local: !!e.local });
    for (const i of e.impacts || []) effects.impact(i);
    // Leuchtspur je Kugel bis zum ersten festen Einschlag
    for (const d of e.dirs) {
      let far = 60;
      for (const i of e.impacts || []) {
        const vx = i.x - e.x, vy = i.y - e.y, vz = i.z - e.z, s = vx * d.x + vy * d.y + vz * d.z;
        if (s > 0 && Math.hypot(vx - d.x * s, vy - d.y * s, vz - d.z * s) < 0.15) far = Math.min(far, s);
      }
      if (far > 3) effects.tracer({ x: from.x, y: from.y, z: from.z, tx: e.x + d.x * far, ty: e.y + d.y * far, tz: e.z + d.z * far, weapon: e.weapon });
    }
  });
  const right = () => { dir.set(1, 0.35, 0).applyQuaternion(camera.quaternion); return { dx: dir.x, dy: dir.y, dz: dir.z }; };
  const both = (name, map) => on(name, (e) => { const a = typeof map === 'function' ? map(e) : map; if (!a) return; if (e.local) view.play(a); else chars.get(e.id)?.c.play(a); });
  both('bolt', (e) => (WEAPONS[e.weapon]?.pump ? 'pump' : 'bolt'));
  both('melee', (e) => (e.local ? (e.heavy ? 'stab' : 'slash') : 'slash'));
  both('throw', 'throw');
  on('reload', (e) => {
    if (e.local) {
      const per = WEAPONS[e.weapon]?.reload?.perShell;
      if (e.phase === 'start') view.play(per ? 'shellStart' : 'reload');
      else if (e.phase === 'shell') view.play('shell');
      else if (e.phase === 'end' && per) view.play('shellEnd');
      else if (e.phase === 'cancel') view.play('cancel');
    } else if (e.phase === 'start') chars.get(e.id)?.c.play('reload');
  });
  on('draw', (e) => { if (!e.local) chars.get(e.id)?.c.play('draw'); });
  on('hurt', (e) => {
    if (!e.local) { effects.blood({ x: e.x, y: e.y, z: e.z, dx: e.dx || 0, dy: e.dy || 0, dz: e.dz || 0 }); chars.get(e.id)?.c.play('hit'); }
  });
  on('kill', (e) => { const c = chars.get(e.victim); if (c && c.alive) { c.alive = false; c.c.die({ dx: e.dx || 0, dz: e.dz || 0, part: e.part }); } });
  on('spawn', (e) => { const c = chars.get(e.id); if (c) { c.alive = true; c.c.revive(); } });
  on('explode', (e) => {
    if (e.type === 'smoke') effects.smoke(e);
    else if (e.type === 'fire') effects.fire(e);
    else if (e.type === 'flash') effects.muzzle({ weapon: 'flash', x: e.x, y: e.y, z: e.z, dx: 0, dy: 1, dz: 0, local: false, big: true });
    else effects.explode(e);
  });
  on('puff', (e) => effects.down?.(e));
  on('effectend', (e) => { effects.smokeEnd(e.gid); effects.fireEnd(e.gid); });
  on('bomb', (e) => {
    if (e.state === 'explode') effects.bombExplode(e);
    const a = { plantstart: 'plant', plantstop: 'plantStop', planted: 'plantStop', defusestart: 'defuse', defusestop: 'defuseStop', defused: 'defuseStop' }[e.state];
    if (a && client && e.id === (client.camera.bodyId ?? client.view.me.id)) view.play(a);
    else if (e.state === 'plantstart' || e.state === 'defusestart') chars.get(e.id)?.c.play(a);
  });
  on('round', (e) => { if (e.phase === 'freeze' || e.phase === 'warmup') effects.clear(); });

  // ------------------------------------------------------------ Bild für Bild
  let frame = 0;
  function update(cl, t, dt) {
    client = cl; frame++;
    const cam = cl.camera, ent = cl.entities;
    camera.position.set(cam.x, cam.y, cam.z);
    camera.rotation.set(cam.pitch, cam.yaw, cam.roll || 0, 'YXZ');
    gfx.setFov(fovV(cam.fov));
    camera.updateMatrixWorld();

    // Figuren
    for (const p of ent.players) {
      const e = charOf(p.id, p.team); e.seen = frame;
      const own = cam.firstPerson && p.id === cam.bodyId;
      e.c.root.visible = !own;
      if (p.alive && !e.alive) { e.alive = true; e.c.revive(); }
      e.c.update(dt, p);
    }
    for (const [id, e] of chars) if (e.seen !== frame) { e.c.root.removeFromParent(); e.c.dispose?.(); chars.delete(id); }

    // Zwillinge: ab 60 m Abstand zu klein, um sie zu zeichnen
    for (const w of ent.twins) {
      const c = twins[w.id] || (twins[w.id] = models.createTwin?.(w.id) || null); if (!c) continue;      // lädt noch
      if (!c.root.parent) { group.add(c.root); if (c.bed) group.add(c.bed); }
      const near = Math.hypot(w.x - cam.x, w.z - cam.z) < 60; c.root.visible = near;
      c.update(dt, w);
      if (c.bed && !near) c.bed.visible = false;
    }
    if (!ent.twins.length) for (const c of twins) if (c) { c.root.removeFromParent(); c.bed?.removeFromParent(); }

    // Eigene Hände und Waffe
    const who = cl.view.spectate || cl.view.me, w = who.weapon, team = who.team || 'a';
    const showHands = cam.firstPerson && (cl.view.me.alive || cl.view.spectate);
    if (w && (w !== viewWeapon || team !== viewTeam)) { viewWeapon = w; viewTeam = team; view.setWeapon(w, { team }); view.play('draw'); }
    view.root.visible = !!showHands;
    view.update(dt, { ...cl.viewmodel, visible: showHands && !(cl.view.me.zoom > 0 && WEAPONS[w]?.cls === 'sniper') });

    // Liegende Waffen
    for (const d of ent.drops) {
      let e = drops.get(d.id);
      if (!e || e.weapon !== d.weapon) { e?.o.removeFromParent(); const o = models.worldWeapon(d.weapon); o.rotation.order = 'YXZ'; group.add(o); e = { o, weapon: d.weapon, seen: 0 }; drops.set(d.id, e); }
      e.seen = frame; e.o.position.set(d.x, d.y + 0.04, d.z); e.o.rotation.set(0, d.yaw || 0, WEAPONS[d.weapon]?.cls === 'bomb' ? 0 : Math.PI / 2);
    }
    for (const [id, e] of drops) if (e.seen !== frame) { e.o.removeFromParent(); drops.delete(id); }

    // Fliegende Granaten
    for (const g of ent.grenades) {
      let e = nades.get(g.gid);
      if (!e) { const o = models.worldWeapon(g.type); group.add(o); e = { o, seen: 0 }; nades.set(g.gid, e); }
      e.seen = frame; e.o.position.set(g.x, g.y, g.z); e.o.rotation.set(g.spin || 0, (g.spin || 0) * 0.7, 0);
    }
    for (const [id, e] of nades) if (e.seen !== frame) { e.o.removeFromParent(); nades.delete(id); }

    // Gelegte Bombe mit Blinklicht
    const b = ent.bomb;
    if (b?.visible) {
      if (!bombMesh) { bombMesh = models.worldWeapon('bomb'); bombLamp = new THREE.PointLight(0xff2a1a, 0, 5, 1.6); bombLamp.position.set(0, 0.25, 0); bombMesh.add(bombLamp); group.add(bombMesh); }
      bombMesh.visible = true; bombMesh.position.set(b.x, b.y, b.z); bombLamp.intensity = b.blink ? 5 : 0;
    } else if (bombMesh) { bombMesh.visible = false; bombLamp.intensity = 0; }

    effects.update(t, dt);
  }

  return {
    update, effects, view, chars,
    dispose() { offs.forEach((f) => f()); effects.clear(); for (const e of chars.values()) { e.c.root.removeFromParent(); e.c.dispose?.(); } chars.clear(); for (const c of twins) c?.dispose?.(); group.removeFromParent(); view.root.removeFromParent(); },
  };
}
