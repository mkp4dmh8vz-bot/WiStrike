// Kleine Testhalle mit allen Bausteinen, damit Engine, Logik und Sound ohne die echte Map testen können.
import { makeTrack } from '../core/track.js';

const C = (min, max, mat, extra = {}) => ({ min, max, mat, ...extra });

export function createTestMap() {
  const colliders = [
    C([-24, -0.5, -18], [24, 0, 18], 'concrete'),              // Boden
    C([-24.5, 0, -18], [-24, 8, 18], 'concrete'), C([24, 0, -18], [24.5, 8, 18], 'concrete'),
    C([-24, 0, -18.5], [24, 8, -18], 'concrete'), C([-24, 0, 18], [24, 8, 18.5], 'concrete'),
    C([-24, 8, -18], [24, 8.3, 18], 'sheet'),                  // Decke
    C([-3, 0, -1], [-1.8, 1.2, 0.2], 'cardboard'),             // Deckung, durchschießbar
    C([4, 0, 3], [5.2, 2.2, 4.2], 'wood'),
    C([-8, 0, -6], [-7.9, 2.2, 2], 'mesh', { sight: false }),  // Schutzzaun
    C([8, 0, -12], [14, 3, -11.6], 'concrete'),
    // Bühne in 3 m Höhe, Treppe (Stufen 0,2 m), Rampe und Leiter
    C([10, 2.85, 6], [22, 3, 16], 'grating'),
    ...Array.from({ length: 15 }, (_, i) => C([4.5 + i * 0.3 + 1, 0, 8], [4.8 + i * 0.3 + 1, 0.2 * (i + 1), 10], 'grating')),
    C([-20, 0, 8], [-14, 1.5, 11], 'metal', { ramp: { axis: 'x', dir: 1 } }),
    C([-14, 1.35, 8], [-10, 1.5, 11], 'metal'),
    C([15, 0, 5.9], [16, 3.2, 6], 'metal', { ladder: { nx: 0, nz: -1 } }),
    // Rollenbahn: schiebt mit 1,4 m/s nach Osten
    C([-16, 0, -14], [4, 0.5, -12.6], 'roller', { conveyor: [1.4, 0, 0] }),
  ];

  // Palettenkreislauf
  const loop = makeTrack([
    { x: -12, y: 0.5, z: -10, stop: true, wait: 0.5 }, { x: 0, y: 0.5, z: -10, stop: true, wait: 0.5 },
    { x: 0, y: 0.5, z: -4, stop: true, wait: 0.5 }, { x: -12, y: 0.5, z: -4, stop: true, wait: 0.5 },
  ], { speed: 1.3, accel: 1.5 });
  const lift = makeTrack([{ x: 23, y: 0.1, z: 4, wait: 3 }, { x: 23, y: 3, z: 4, wait: 3 }], { speed: 1, accel: 1 });
  const crane = makeTrack([{ x: -18, y: 0, z: 15, wait: 2 }, { x: 0, y: 0, z: 15, wait: 2 }], { speed: 4, accel: 1.2 });

  const movers = [];
  const N = 4;
  for (let i = 0; i < N; i++) movers.push({
    id: movers.length, kind: 'pallet', pose: (t, o) => loop.at(t + (i * loop.duration) / N, o),
    boxes: i % 2 ? [C([-0.6, 0, -0.4], [0.6, 0.15, 0.4], 'wood')]
      : [C([-0.6, 0, -0.4], [0.6, 0.15, 0.4], 'wood'), C([-0.58, 0.15, -0.38], [0.58, 1.05, 0.38], 'cardboard')],
  });
  movers.push({ id: movers.length, kind: 'lift', pose: (t, o) => lift.at(t, o), boxes: [C([-0.9, -0.1, -0.9], [0.9, 0, 0.9], 'metal')] });
  movers.push({ id: movers.length, kind: 'crane', deadly: 1.5, pose: (t, o) => crane.at(t, o),
    boxes: [C([-1.5, 0, -0.5], [1.5, 0.5, 0.5], 'metal'), C([-0.2, 0.5, -0.2], [0.2, 7, 0.2], 'metal')] });

  const sp = (x, z, yaw) => ({ x, y: 0.05, z, yaw });
  return {
    name: 'Testhalle',
    bounds: { min: [-25, -2, -19], max: [25, 9, 19] },
    colliders, movers,
    spawns: {
      a: [sp(-21, -4, -Math.PI / 2), sp(-21, -2, -Math.PI / 2), sp(-21, 0, -Math.PI / 2), sp(-21, 2, -Math.PI / 2), sp(-21, 4, -Math.PI / 2)],
      d: [sp(21, -8, Math.PI / 2), sp(21, -6, Math.PI / 2), sp(21, -4, Math.PI / 2), sp(21, -2, Math.PI / 2), sp(21, 0, Math.PI / 2)],
      dm: [sp(-21, 0, -Math.PI / 2), sp(21, 0, Math.PI / 2), sp(0, 14, 0), sp(0, -16, Math.PI), sp(12, -8, 0), sp(-6, 6, 0)],
    },
    buyZones: { a: [{ min: [-24, 0, -8], max: [-17, 4, 8] }], d: [{ min: [17, 0, -12], max: [24, 4, 4] }] },
    sites: [
      { id: 'A', name: 'Testplatz A', boxes: [{ min: [6, 0, -10], max: [13, 3, -4] }], center: [9.5, 0, -7] },
      { id: 'B', name: 'Testplatz B', boxes: [{ min: [12, 3, 8], max: [20, 6, 14] }], center: [16, 3, 11] },
    ],
    places: [{ name: 'Rampe', min: [-20, 0, 6], max: [-10, 4, 12] }, { name: 'Bühne', min: [10, 2.8, 6], max: [22, 6, 16] }],
    emitters: [{ id: 'bahn', kind: 'conveyor', pos: [-6, 0.4, -13.3], size: [20, 1, 1.4], gain: 1 },
      { id: 'kran', kind: 'crane', mover: 5, gain: 1 }, { id: 'heber', kind: 'lift', mover: 4, gain: 1 }],
    acoustics: [{ name: 'halle', min: [-24, 0, -18], max: [24, 8, 18], reverb: 'hall' }],
    radar: { min: [-25, -19], max: [25, 19], image: null },
  };
}
