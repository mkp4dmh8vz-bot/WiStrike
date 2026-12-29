// Einfacher Läufer für die Wegnetz-Tests
import { yawTo } from '../../src/core/mathx.js';
import { stepMotor, createMotor } from '../../src/engine/motor.js';
import { DT, cmd } from './helper.mjs';

// Läuft den Weg ab. Rückgabe: Sekunden oder -1
export function follow(world, nav, from, to, limit = 60) {
  const path = nav.path(from, to); if (!path) return -2;
  const m = createMotor(from); let k = 0;
  for (let i = 1; i < limit / DT; i++) {
    const p = path[k], d = Math.hypot(p.x - m.x, p.z - m.z);
    if (d < 0.35 && Math.abs(p.y - m.y) < 0.6 && m.onGround) { if (++k === path.length) return i * DT; continue; }
    world.setTime(i * DT);
    stepMotor(world, m, cmd({ forward: d > 0.1 ? 1 : 0, yaw: yawTo(m, p), jump: !!p.jump && d < 1.7 && i % 8 < 4, crouch: !!p.jump && !m.onGround }), DT, null);
  }
  return -1;
}
