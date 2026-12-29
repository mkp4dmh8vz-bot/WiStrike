// Blendung: Wie stark und wie lange blendet ein Blitz?
import { WEAPONS } from '../core/weapons.js';
import { dirFrom, clamp, lerp } from '../core/mathx.js';
import { FLASH } from './tuning.js';

const look = { x: 0, y: 0, z: 0 };

// at = Ort des Blitzes, eye = Auge, line(a, b) = freie Sicht?
// Ergebnis: { amount: 0..1, time: Sekunden bis man wieder normal sieht }
export function flashStrength(at, eye, yaw, pitch, line) {
  const x = at.x - eye.x, y = at.y + 0.1 - eye.y, z = at.z - eye.z, dist = Math.hypot(x, y, z);
  const range = WEAPONS.flash.radius;
  if (dist > range || !line(eye, { x: at.x, y: at.y + 0.1, z: at.z })) return { amount: 0, time: 0 };
  dirFrom(yaw, pitch, look);
  const angle = (Math.acos(clamp((look.x * x + look.y * y + look.z * z) / (dist || 1), -1, 1)) * 180) / Math.PI;
  // Direkt hineingesehen: volle Wirkung. Zur Seite und nach hinten wird es schnell weniger.
  let f = angle <= FLASH.fullAngle ? 1 : angle <= 90 ? lerp(1, FLASH.sideFactor, (angle - FLASH.fullAngle) / (90 - FLASH.fullAngle))
    : lerp(FLASH.sideFactor, FLASH.backFactor, clamp((angle - 90) / 40, 0, 1));
  if (dist < 1.2) f = Math.max(f, 0.8);                        // direkt an der Nase hilft auch Wegdrehen nicht
  const near = Math.pow(1 - dist / range, 0.6);
  return { amount: clamp(f * near * 1.35, 0, 1), time: FLASH.maxTime * f * near };
}

// Helligkeit zur Zeit "age" nach dem Blitz: erst volle Blende, dann klingt sie ab
export function flashNow(amount, time, age) {
  if (age < 0 || age >= time || time <= 0) return 0;
  const hold = time * FLASH.holdShare;
  return age < hold ? amount : amount * Math.pow(1 - (age - hold) / (time - hold), 1.3);
}
