// Gemeinsame Helfer für die Engine-Tests
import { World } from '../../src/engine/world.js';
import { createMotor, stepMotor } from '../../src/engine/motor.js';
import { MOVE } from '../../src/core/const.js';

export const DT = MOVE.tick;
export const box = (min, max, mat = 'concrete', extra = {}) => ({ min, max, mat, ...extra });
export const floor = () => box([-60, -1, -60], [60, 0, 60]);
export const worldOf = (colliders, movers = []) =>
  new World({ colliders, movers: movers.map((m, id) => ({ id, ...m })) });
export const cmd = (o = {}) => ({ forward: 0, right: 0, yaw: 0, pitch: 0, jump: false, crouch: false, walk: false, maxSpeed: 6.35, frozen: false, ...o });

// Spielt sec Sekunden ab. c = Befehl oder Funktion(t, m) -> Befehl. each(t, m, events) nach jedem Schritt.
export function play(world, m, c, sec, each, t0 = m.t === m.t ? m.t : 0) {
  const all = [];
  const n = Math.round(sec / DT);
  for (let i = 1; i <= n; i++) {
    const t = t0 + i * DT, ev = [];
    world.setTime(t);
    stepMotor(world, m, typeof c === 'function' ? c(t, m) : c, DT, ev);
    each?.(t, m, ev);
    for (const e of ev) all.push({ ...e, t });
  }
  return all;
}
export const motorAt = (x, y, z, yaw = 0) => createMotor({ x, y, z }, yaw);
export const count = (ev, type) => ev.filter((e) => e.type === type).length;
