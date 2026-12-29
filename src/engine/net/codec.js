// Spielerzustände kompakt als Bytes: 12 Byte Kopf, dann 29 Byte je Spieler.
// Lage auf 1 mm genau, Winkel auf 0,006 Grad, Geschwindigkeit auf 4 mm/s.
// Spieler-Ids sind ganze Zahlen von 0 bis 65535, Waffe ist der Index aus WEAPON_LIST (255 = keine).
const MAGIC = 0x5753, HEAD = 12, SIZE = 29;
const TAU = Math.PI * 2, POS = 1024, VEL = 256;
const limit = (v, m) => (v > m ? m : v < -m ? -m : v !== v ? 0 : v);

export function encodeStates(time, states) {
  const n = states.length, buf = new ArrayBuffer(HEAD + n * SIZE), d = new DataView(buf);
  d.setUint16(0, MAGIC); d.setUint16(2, n); d.setFloat64(4, time);
  const pos = (at, v) => { const q = Math.round(limit(v, 8000) * POS); d.setInt16(at, q >> 8); d.setUint8(at + 2, q & 255); };
  const vel = (at, v) => d.setInt16(at, Math.round(limit(v || 0, 127) * VEL));
  let o = HEAD;
  for (const s of states) {
    d.setUint16(o, s.id);
    pos(o + 2, s.x); pos(o + 5, s.y); pos(o + 8, s.z);
    vel(o + 11, s.vx); vel(o + 13, s.vy); vel(o + 15, s.vz);
    d.setUint16(o + 17, Math.round((((s.yaw / TAU) % 1) + 1) % 1 * 65536) & 65535);
    d.setInt16(o + 19, Math.round(limit(s.pitch || 0, 1.6) * 20000));
    d.setUint8(o + 21, Math.round(Math.min(1, Math.max(0, s.crouch || 0)) * 255));
    d.setUint32(o + 22, s.flags >>> 0);
    d.setUint8(o + 26, s.weapon >= 0 ? s.weapon : 255);
    d.setInt16(o + 27, s.mover ?? -1);
    o += SIZE;
  }
  return buf;
}

export function isStates(buf) {
  return buf instanceof ArrayBuffer && buf.byteLength >= HEAD && new DataView(buf).getUint16(0) === MAGIC
    && buf.byteLength === HEAD + new DataView(buf).getUint16(2) * SIZE;
}

export function decodeStates(buf) {
  const d = new DataView(buf), n = d.getUint16(2), states = new Array(n);
  const pos = (at) => ((d.getInt16(at) << 8) | d.getUint8(at + 2)) / POS, vel = (at) => d.getInt16(at) / VEL;
  for (let i = 0, o = HEAD; i < n; i++, o += SIZE) {
    const yaw = (d.getUint16(o + 17) / 65536) * TAU, w = d.getUint8(o + 26);
    states[i] = {
      id: d.getUint16(o), x: pos(o + 2), y: pos(o + 5), z: pos(o + 8), vx: vel(o + 11), vy: vel(o + 13), vz: vel(o + 15),
      yaw: yaw > Math.PI ? yaw - TAU : yaw, pitch: d.getInt16(o + 19) / 20000, crouch: d.getUint8(o + 21) / 255,
      flags: d.getUint32(o + 22), weapon: w === 255 ? -1 : w, mover: d.getInt16(o + 27),
    };
  }
  return { time: d.getFloat64(4), states };
}
