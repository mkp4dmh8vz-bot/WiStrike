// Die Map „WiStrike Logistikzentrum“ als reine Daten: Grundriss, Kollision, Fahrpläne, Startpunkte.
// Läuft im Browser und in Node. Die Optik baut visual.js aus derselben Stückliste (parts).
//
// Halle: x von -60 (Westen) bis 60 (Osten), z von -40 (Norden) bis 40 (Süden), Boden y = 0, Bühne y = 4,2.
// Aufbau: Bausteine stehen in kit.js, Fahrplan-Helfer in flow.js, Ladungen in loads.js.
import { makeTrack } from '../core/track.js';
import { rng } from '../core/mathx.js';
import { createKit, RH, STAGE, H, HR } from './kit.js';
import { timetable, journey, forkPhase, FORK_WAIT } from './flow.js';
import { FULL, HALF, LOADS } from './loads.js';

// Hochregallager: 15 Felder je 2,8 m, 10 Ebenen je 2,3 m, 3 Paletten pro Feld
export const RACK = { x0: -37, bay: 2.8, bays: 15, x1: 5, pitch: 2.3, base: 0.15, levels: 10, cross: 7 };
export const rackX = (bay, pos) => RACK.x0 + RACK.bay * bay + 0.5 + 0.9 * pos;
export const rackY = (level) => RACK.base + RACK.pitch * level;
export const AISLES = [{ n: 1, z: -36.7 }, { n: 2, z: -30.5 }, { n: 3, z: -24.3 }];

export function createMap() {
  const k = createKit();
  const rand = rng(20260);
  const pick = (list) => list[Math.floor(rand() * list.length)];

  shell(k);
  racks(k, rand);
  goodsIn(k, pick);
  middle(k, pick);
  siteA(k, pick);
  stage(k);
  control(k);
  depal(k, pick);
  trayStore(k);
  siteB(k, pick);
  goodsOut(k, pick);
  const machines = movers(k);

  const E = Math.PI / 2;
  const sp = (x, z, yaw, y = 0.02) => ({ x, y, z, yaw });
  return {
    name: 'WiStrike Logistikzentrum',
    bounds: { min: [-75, -2, -41], max: [75, 25, 41] },
    colliders: k.colliders,
    movers: k.movers,
    spawns: {
      a: [sp(-53.5, -5.5, -E), sp(-53.5, -3.5, -E), sp(-53.5, 1.5, -E), sp(-53.5, 3.5, -E), sp(-55.5, -4.5, -E),
        sp(-55.5, 2.5, -E), sp(-55.5, -0.8, -E), sp(-53.5, -1.2, -E), sp(-57.5, -4.5, -E), sp(-57.5, 2.5, -E)],
      d: [sp(52, -6.5, E), sp(52, -4.5, E), sp(52, -2.5, E), sp(52, -0.5, E), sp(52, 1.5, E),
        sp(54, -5.5, E), sp(54, -3.5, E), sp(54, -1.5, E), sp(54, 0.5, E), sp(56, -2.5, E)],
      dm: [sp(-53.5, -3.5, -E), sp(-66, 2.5, -E), sp(-49.5, -30, Math.PI), sp(-24, -36.6 + 1.1, -E), sp(-2, -29.4, E), sp(-16, -30.5 + 1.1, 0),
        sp(20, -34.5, 0), sp(27, -22.5, E), sp(45, -29, Math.PI), sp(36, -30.5, E), sp(52, -2.5, E), sp(44, 21, E), sp(36.5, 15, E),
        sp(22, 24.8, 0), sp(-11, 28, -E), sp(-24, 25.5, E), sp(-50.8, 30.5, Math.PI), sp(-36, 11.5, 0), sp(-22, 0.8, 0), sp(3, -8, E),
        sp(34, -12, E), sp(14.5, -2, E), sp(-38, 9.5, -E, STAGE + 0.02), sp(9, 10.5, E, STAGE + 0.02), sp(16, 1.8, E, STAGE + 0.02)],
    },
    buyZones: { a: [{ min: [-74, 0, -14], max: [-46.5, 4, 14] }], d: [{ min: [45.5, 0, -13], max: [60, 4, 7] }] },
    sites: [
      { id: 'A', name: 'Vorzone Hochregal', boxes: [{ min: [14, 0, -36], max: [26, 3, -22] }], center: [20, 0, -29] },
      { id: 'B', name: 'COM-Halle', boxes: [{ min: [19, 0, 12.5], max: [33, 3, 24.5] }], center: [26, 0, 18.5] },
    ],
    places: places(),
    emitters: k.emitters,
    acoustics: acoustics(),
    radar: { min: [-62, -62], max: [62, 62], image: new URL('../../assets/radar.webp', import.meta.url).href },
    botHints: botHints(),
    parts: k.parts,          // Stückliste für visual.js
    machines,                // Abläufe, die nur die Optik braucht (Gabeln, Greifer, Trays)
    occluders: k.occluders,  // zusätzliche Schattenkörper für die Lichtberechnung
  };
}

// -------------------------------------------------------------------------------------------- Gebäudehülle
function shell(k) {
  const { box, wall, fill, clip, part } = k;
  const D = 4.5;                                             // Höhe der großen Durchgänge
  box([-60.4, -0.5, -40.4], [60.4, 0, 40.4], 'concrete', { tag: 'boden' });
  part('floor', { x0: -60, z0: -40, x1: 60, z1: 40 });

  // Außenwände. Tore im Westen (Wareneingang) und Osten (Warenausgang)
  const door = (z, open) => ({ a: z - 1.25, b: z + 1.25, y1: 2.7, kind: open ? 'dock' : 'gate' });
  wall('x', -40.2, -60.4, 60.4, { y1: H, thick: 0.4, outer: true });
  wall('x', 40.2, -60.4, 60.4, { y1: H, thick: 0.4, outer: true });
  wall('z', -60.2, -40, 40, { thick: 0.4, outer: true, holes: [door(-10, 0), door(-4.5, 1), door(2.5, 1), door(8, 0)] });
  wall('z', 60.2, -40, 40, { thick: 0.4, outer: true, holes: [door(-9.5, 0), door(-4, 0), door(9.5, 0), door(14.5, 1), door(19.5, 0)] });
  for (const z of [-10, 8]) k.prop('gate', -60.2, 0, z, 1, [[[-0.05, 0, -1.25], [0.05, 2.7, 1.25], 'sheet']], { side: -1 });
  for (const z of [-9.5, -4, 9.5, 19.5]) k.prop('gate', 60.2, 0, z, 3, [[[-0.05, 0, -1.25], [0.05, 2.7, 1.25], 'sheet']], { side: 1 });
  k.trailer(-1, -60.4, -4.5, { load: 'teil' });
  k.trailer(-1, -60.4, 2.5, { load: 'leer' });
  k.trailer(1, 60.4, 14.5, { load: 'voll' });

  // Dach: 14 m, über dem Hochregallager 24 m
  box([-60.4, H, -21], [60.4, H + 0.3, 40.4], 'sheet');
  box([-60.4, H, -40.4], [-38.3, H + 0.3, -21], 'sheet');
  box([6.15, H, -40.4], [60.4, H + 0.3, -21], 'sheet');
  box([-38.3, HR, -40.4], [6.15, HR + 0.3, -20.85], 'sheet');
  wall('x', -40.2, -38.3, 6.15, { y0: H, y1: HR, thick: 0.4 });
  wall('x', -21, -38.3, 6.15, { y0: H, y1: HR });
  wall('z', 6, -40, -21.15, { y0: H, y1: HR });
  wall('z', -38.15, -40, -21.15, { y0: 5, y1: HR });

  // Nordgang
  wall('z', -52, -40, -14.15, { holes: [{ a: -17.8, b: -16.2, y1: 2.6, kind: 'lauf' }] });
  wall('x', -14, -60, -41.85, { holes: [{ a: -50, b: -43.5, y1: D, kind: 'tor' }] });
  wall('z', -42, -20.85, -14.15);
  wall('x', -21, -42.15, -38.3);
  fill([-60, 0, -40], [-52.15, H, -18]); fill([-60, 0, -18], [-55.4, H, -16]); fill([-60, 0, -16], [-52.15, H, -14.15]);
  clip([-52.15, 0, -17.8], [-51.85, 2.6, -16.2]);

  // Wareneingang
  wall('z', -42, -13.85, 19.85, { holes: [{ a: -9.5, b: -3.5, y1: D, kind: 'tor' }, { a: 4.15, b: 13.85, y0: STAGE, y1: 7.6, kind: 'frei' }] });
  wall('x', 20, -60, -41.85, { holes: [{ a: -52, b: -46.5, y1: D, kind: 'tor' }] });

  // Südgang
  wall('z', -54, 20.15, 34);
  wall('x', 34, -54.15, -42.15);
  wall('z', -42, 20.15, 40, { holes: [{ a: 23, b: 30, y1: D, kind: 'tor' }, { a: 36.8, b: 38.4, y1: 2.6, kind: 'lauf' }] });
  fill([-60, 0, 20.15], [-54.15, H, 40]); fill([-54.15, 0, 34.15], [-45.4, H, 40]);
  fill([-45.4, 0, 34.15], [-42.15, H, 36.7]); fill([-45.4, 0, 38.5], [-42.15, H, 40]);
  clip([-42.15, 0, 36.8], [-41.85, 2.6, 38.4]);

  // Wand zwischen Depalletierung und Tray-Lager
  wall('z', -16, 14, 40, { holes: [{ a: 17.2, b: 18.8, y1: 2.6, kind: 'lauf' }, { a: 26.5, b: 29.5, y1: 3, kind: 'tor' }, { a: 36.8, b: 38.4, y1: 2.6, kind: 'lauf' }] });
  clip([-16.15, 0, 17.2], [-15.85, 2.6, 18.8]); clip([-16.15, 0, 36.8], [-15.85, 2.6, 38.4]);
  wall('x', 14, -15.85, 14, { y0: STAGE - 0.15 });

  // Platz A
  wall('z', 6, -20.85, -18.15);
  wall('x', -18, 5.85, 40.15, { holes: [{ a: 9, b: 14.5, y1: D, kind: 'tor', mark: 'A' }, { a: 22.9, b: 24.7, y0: STAGE, y1: 7, kind: 'frei' }] });
  wall('z', 30, -40, -18.15, { holes: [{ a: -38.4, b: -36.8, y1: 2.6, kind: 'lauf' }, { a: -33, b: -27, y1: D, kind: 'tor', mark: 'A' }] });
  clip([29.85, 0, -38.4], [30.15, 2.6, -36.8]);

  // Gang Nordost
  wall('x', -36, 30.15, 54.15);
  wall('z', 54, -35.85, -14.15);
  wall('x', -25, 30.15, 42);
  wall('z', 42, -24.85, -14.15);
  fill([30.15, 0, -40], [33.4, H, -38.5]); fill([33.4, 0, -40], [60, H, -36.15]); fill([30.15, 0, -36.7], [33.4, H, -36.15]);
  fill([54.15, 0, -36.15], [60, H, -14.15]); fill([30.15, 0, -24.85], [41.85, H, -18.15]); fill([40.15, 0, -18.15], [41.85, H, -14.15]);

  // Warenausgang
  wall('x', -14, 40.15, 60, { holes: [{ a: 44.5, b: 51.5, y1: D, kind: 'tor' }] });
  wall('z', 40, -17.85, 40, { holes: [{ a: -9.5, b: -3.5, y1: D, kind: 'tor' }, { a: 12, b: 18, y1: D, kind: 'tor', mark: 'B' }, { a: 26.6, b: 28.2, y1: 2.6, kind: 'lauf' }] });
  wall('x', 24, 40.15, 60);
  fill([40.15, 0, 24.15], [60, H, 26.5]); fill([43.6, 0, 26.5], [60, H, 28.3]); fill([40.15, 0, 28.3], [60, H, 40]);
  clip([39.85, 0, 26.6], [40.15, 2.6, 28.2]);

  // Platz B
  wall('x', 8, 14, 39.85, { holes: [{ a: 23.5, b: 29, y1: D, kind: 'tor', mark: 'B' }] });
  wall('z', 14, 14, 40, { holes: [{ a: 26.5, b: 29.5, y1: 3, kind: 'tor', mark: 'B' }] });
}

// -------------------------------------------------------------------------------------------- Hochregallager
function racks(k, rand) {
  const { box, part, fence, prop } = k;
  const { x0, x1, bay, bays, cross } = RACK;
  // Regalreihen: z-Bereich, Seite der Gasse, freie Felder unten (Nischen), Übergabeplätze
  const rows = [
    { id: 'R1', z0: -39.8, z1: -38.4, aisle: 1, side: -1, open: [3, 10], station: [] },
    { id: 'R2N', z0: -35.0, z1: -33.6, aisle: 1, side: 1, open: [4, cross, 12], station: [0, 14] },
    { id: 'R2S', z0: -33.6, z1: -32.2, aisle: 2, side: -1, open: [2, cross, 10], station: [] },
    { id: 'R3N', z0: -28.8, z1: -27.4, aisle: 2, side: 1, open: [5, cross, 11], station: [0, 14] },
    { id: 'R3S', z0: -27.4, z1: -26.0, aisle: 3, side: -1, open: [cross], station: [] },
    { id: 'R4', z0: -22.6, z1: -21.2, aisle: 3, side: 1, open: [cross], station: [0, 14] },
  ];
  // Plätze, die die Regalbediengeräte benutzen, bleiben leer: Schlüssel "Reihe:Feld:Platz:Ebene"
  const reserved = new Set(CRANE_CELLS.flatMap((c) => [c.store, c.fetch].map(([row, b, p, l]) => `${row}:${b}:${p}:${l}`)));
  const loads = [...FULL, 'voll2', 'voll5', 'kiste1', 'halb2', 'halb4'];

  for (const r of rows) {
    // alles ab der zweiten Ebene: ein großer Block
    box([x0, 2.25, r.z0], [x1, 23, r.z1], 'cardboard', { tag: 'regal' });
    // unterste Ebene: zusammenhängende volle Felder zu einem Quader verbinden
    const gap = (b) => r.open.includes(b) || r.station.includes(b);
    for (let b = 0; b < bays; b++) {
      if (gap(b)) {
        for (const x of [x0 + b * bay, x0 + (b + 1) * bay]) {
          // am Übergabeplatz läuft die Fördertechnik durch, dort stehen nur die Eckstützen
          if (r.station.includes(b) && (x === x0 || Math.abs(x - x1) < 0.01)) for (const z of [r.z0 + 0.04, r.z1 - 0.04]) box([x - 0.05, 0, z - 0.04], [x + 0.05, 2.25, z + 0.04], 'metal', { tag: 'stuetze' });
          else box([x - 0.05, 0, r.z0], [x + 0.05, 2.25, r.z1], 'metal', { tag: 'stuetze' });
        }
        continue;
      }
      let e = b; while (e + 1 < bays && !gap(e + 1)) e++;
      box([x0 + b * bay + 0.05, 0, r.z0 + 0.05], [x0 + (e + 1) * bay - 0.05, 2.25, r.z1 - 0.05], 'cardboard', { tag: 'regal' });
      b = e;
    }
    // Paletten für die Optik: [x, y, z, Ladung, gedreht]
    const cells = [];
    for (let l = 0; l < RACK.levels; l++) for (let b = 0; b < bays; b++) {
      if (l === 0 && gap(b)) continue;
      for (let p = 0; p < 3; p++) {
        const r1 = rand(), r2 = rand(), r3 = rand();
        if (reserved.has(`${r.id}:${b}:${p}:${l}`)) continue;
        if (l > 1 && r1 < 0.1) continue;
        cells.push([rackX(b, p) + (r3 - 0.5) * 0.04, rackY(l), (r.z0 + r.z1) / 2 + (r1 - 0.5) * 0.05, loads[Math.floor(r2 * loads.length)], r3 > 0.5 ? 1 : 0]);
      }
    }
    part('rack', { ...r, x0, x1, bay, bays, levels: RACK.levels, pitch: RACK.pitch, base: RACK.base, cells });
  }

  // Stirnseiten: Gassenschaltschränke schließen die Reihen ab
  const end = (x, z, side) => prop('aisleCabinet', x, 0, z, side < 0 ? 3 : 1, [[[-0.45, 0, -0.68], [0.45, 2.3, 0.68], 'sheet', { bullet: 0.3 }]]);
  for (const z of [-39.1, -32.9, -26.7]) { end(-37.5, z, -1); end(5.5, z, 1); }
  fence('z', -37.9, -26.0, -22.6, { style: 'gasse' });
  fence('z', 5.9, -26.0, -22.6, { style: 'gasse' });
  // Zaun zur Mitte, offen an der Querung
  fence('x', -21.08, -38, 6, { gaps: [[RACK.x0 + cross * bay + 0.05, RACK.x0 + (cross + 1) * bay - 0.05]], h: 2.4 });
  // Schienen der Regalbediengeräte
  for (const a of AISLES) part('craneRail', { x0: -38.2, x1: 5.9, z: a.z, n: a.n });
}

// Reservierte Regalplätze: store = einlagern, fetch = auslagern. [Reihe, Feld, Platz, Ebene]
const CRANE_CELLS = [
  { aisle: 1, store: ['R1', 5, 1, 4], fetch: ['R2N', 10, 0, 6] },
  { aisle: 2, store: ['R2S', 11, 2, 5], fetch: ['R3N', 4, 1, 7] },
  { aisle: 3, store: ['R3S', 4, 0, 3], fetch: ['R4', 9, 2, 5] },
];

// -------------------------------------------------------------------------------------------- Wareneingang, Nordgang, Südgang
function goodsIn(k, pick) {
  const { conv, corner, pallet, column, cabinets, part, prop, rollcage, emitters, stairs, railing } = k;

  // Zuführung ins Hochregallager: aus der Wand, nach Norden, drei Stiche zu den Gassen
  const v = 1.2, X = -45.2;
  conv('chain', 'x', -17, -55, X - 0.55, 1, v, { w: 1.4 });
  corner(X, -17, [0, -1], v, { wx: 1.1, wz: 1.4 });
  conv('roller', 'z', X, -21.2, -17.7, -1, v);
  corner(X, -21.9, [0, -1], v, { wx: 1.1, wz: 1.4 });
  conv('roller', 'z', X, -27.4, -22.6, -1, v);
  corner(X, -28.1, [0, -1], v, { wx: 1.1, wz: 1.4 });
  conv('roller', 'z', X, -33.6, -28.8, -1, v);
  corner(X, -34.3, [1, 0], v, { wx: 1.1, wz: 1.4 });
  for (const z of [-34.3, -28.1, -21.9]) conv('chain', 'x', z, X + 0.55, -34.3, 1, v, { w: 1.36 });

  // Nordgang: Deckung und Technik
  pallet(-49.6, -25.2, 'voll2', 1); pallet(-49.6, -23.9, 'voll4', 1); pallet(-49.6, -31.5, 'halb2', 0);
  pallet(-41.2, -38.6, 'stapel14', 0); pallet(-41.2, -37.7, 'stapel9', 0);
  pallet(-39.6, -25.0, 'voll1', 1);
  cabinets(-51.55, -36.4, 1, 4); cabinets(-46.4, -39.7, 0, 5);
  column(-50.6, -20.5);
  part('phone', { x: -51.8, y: 0, z: -28, r: 1 });

  // Wareneingang: Bodenblöcke, Aufgabeplatz, Stapler
  pallet(-49.2, -1.6, 'voll3', 1); pallet(-48.3, -1.6, 'voll5', 1); pallet(-49.2, -0.3, 'voll7', 1); pallet(-48.3, -0.3, 'halb3', 1);
  pallet(-46.0, 3.2, 'voll1', 0); pallet(-46.0, 4.1, 'voll8', 0); pallet(-47.3, 3.2, 'halb1', 0);
  pallet(-58.6, 6.6, 'stapel14', 0); pallet(-58.6, 5.7, 'stapel9', 0);
  pallet(-57.6, 11.2, 'kiste1', 1); pallet(-56.7, 11.2, 'kiste2', 1);
  pallet(-52.3, 7.2, 'halb4', 1); pallet(-51.4, 7.2, 'voll6', 1);
  conv('roller', 'x', -12.1, -57.5, -51.5, 1, 0, { w: 1.1 }); pallet(-54.6, -12.1, 'voll2', 0, RH);
  prop('forklift', -44.0, 0, -12.2, 0, [[[-0.55, 0, -1.0], [0.55, 2.15, 1.1], 'metal'], [[-0.35, 0, -2.0], [0.35, 0.12, -1.0], 'metal']]);
  prop('handtruck', -45.2, 0, 17.6, 1, [[[-0.95, 0, -0.35], [0.75, 0.25, 0.35], 'metal']]);
  pallet(-57.2, 16.4, 'voll4', 0); pallet(-57.2, 17.3, 'voll1', 0); pallet(-55.9, 17.3, 'halb2', 0);
  prop('desk', -43.0, 0, 1.4, 3, [[[-0.4, 0, -0.8], [0.4, 1.05, 0.8], 'sheet']], { kind: 'pult' });
  column(-51, 5.2); column(-51, -7.6);
  stairs('x', 1, -50.3, -44, 11.8, 2.4, 0, STAGE);

  // Südgang: Leergut
  pallet(-45.2, 21.4, 'stapel14', 0); pallet(-44, 21.4, 'stapel14', 0);
  pallet(-49.0, 27.0, 'kiste1', 0); pallet(-49.0, 27.9, 'kiste1', 0); pallet(-47.8, 27.9, 'kiste2', 0);
  pallet(-53.2, 24.5, 'stapel9', 1); pallet(-53.2, 25.8, 'stapel14', 1); pallet(-53.2, 27.1, 'stapel5', 1);
  pallet(-45.6, 32.9, 'voll3', 0); pallet(-44.4, 32.9, 'halb1', 0);
  rollcage(-52.9, 32.6, 'leer', 0); rollcage(-52.9, 31.7, 'leer', 0); rollcage(-52.0, 32.6, 'leer', 0);
  cabinets(-49, 33.6, 2, 4);

  emitters.push(
    { id: 'zufuhr', kind: 'conveyor', pos: [-45.2, 0.45, -26], size: [1.2, 0.5, 17], gain: 0.7 },
    { id: 'tor-west', kind: 'dock', pos: [-60, 1.5, -1], size: [1, 3, 18], gain: 0.5 },
    { id: 'schrank-nord', kind: 'cabinet', pos: [-48, 1.2, -39], size: [6, 2, 1], gain: 0.4 },
  );
}

// -------------------------------------------------------------------------------------------- Mitte: Palettenkreisel
export const RING = { x0: -29, x1: 7, z0: -13, z1: -3, speed: 1.3, count: 18 };

function middle(k, pick) {
  const { conv, corner, pallet, column, cabinets, prop, rollcage, stairs, deck, railing, box, emitters, part } = k;
  const { x0, x1, z0, z1, speed: v } = RING;
  // Ring: unten nach Osten, rechts nach Norden, oben nach Westen, links nach Süden
  conv('roller', 'x', z1, x0 + 0.75, x1 - 0.75, 1, v); corner(x1, z1, [0, -1], v);
  conv('chain', 'z', x1, z0 + 0.55, z1 - 0.55, -1, v, { w: 1.5 }); corner(x1, z0, [-1, 0], v);
  conv('roller', 'x', z0, x0 + 0.75, x1 - 0.75, -1, v); corner(x0, z0, [0, 1], v);
  conv('chain', 'z', x0, z0 + 0.55, z1 - 0.55, 1, v, { w: 1.5 }); corner(x0, z1, [1, 0], v);

  // Überstieg: Steg in 2,8 m Höhe quer über den Ring
  const bx = -12, by = 2.8;
  deck(bx - 0.8, -14.4, bx + 0.8, -1.6, by, { legs: false });
  railing('z', bx - 0.77, -14.4, -1.6, by); railing('z', bx + 0.77, -14.4, -1.6, by);
  stairs('z', 1, -18.6, -14.4, bx, 1.6, 0, by); stairs('z', -1, -1.6, 2.6, bx, 1.6, 0, by);
  for (const z of [-11.9, -4.1]) for (const s of [-1, 1]) {
    box([bx + s * 0.72 - 0.06, 0, z - 0.06], [bx + s * 0.72 + 0.06, by - 0.15, z + 0.06], 'metal');
    part('post', { x: bx + s * 0.72, z, y0: 0, y1: by - 0.15, w: 0.12 });
  }

  // Inseln im Ring: Leerpaletten-Magazin und Etikettierstation
  prop('magazine', -22.6, 0, -8.2, 0, [[[-1.5, 0, -1.2], [1.5, 2.9, 1.2], 'metal']]);
  prop('labeler', -1.4, 0, -8.0, 0, [[[-1.7, 0, -0.7], [1.7, 2.3, 0.7], 'sheet', { bullet: 0.3 }], [[-0.6, 0, 0.7], [0.6, 1.1, 1.5], 'metal']]);
  pallet(-17.2, -6.1, 'halb2', 0); pallet(-16.0, -6.1, 'voll5', 0);
  pallet(-7.4, -10.4, 'voll1', 1); pallet(-6.5, -10.4, 'halb4', 1);
  pallet(3.8, -5.6, 'halb1', 0); pallet(-26.4, -5.2, 'stapel5', 1);
  cabinets(-9.6, -5.3, 0, 2);

  // Westliche Zufahrt
  pallet(-36.2, -9.6, 'voll2', 0); pallet(-36.2, -10.5, 'voll7', 0); pallet(-35.0, -10.5, 'halb3', 0);
  pallet(-35.4, -1.2, 'voll4', 1); pallet(-34.5, -1.2, 'voll1', 1);
  prop('handtruck', -38.6, 0, 1.8, 0, [[[-0.35, 0, -0.95], [0.35, 0.25, 0.75], 'metal']]);
  prop('desk', -39.8, 0, -13.6, 0, [[[-0.8, 0, -0.4], [0.8, 1.05, 0.4], 'sheet']], { kind: 'pult' });

  // Nordseite vor dem Regalzaun
  pallet(-33.2, -20.0, 'voll3', 0); pallet(-32.0, -20.0, 'halb2', 0);
  pallet(-23.6, -16.4, 'voll6', 0); pallet(-22.4, -16.4, 'voll8', 0); pallet(-22.4, -17.3, 'halb1', 0);
  rollcage(-8.2, -20.2, 'voll', 0); rollcage(-7.4, -20.2, 'voll', 0); rollcage(-8.2, -19.2, 'leer', 0);
  pallet(-1.2, -16.6, 'voll2', 1); pallet(-0.3, -16.6, 'voll4', 1);
  pallet(3.4, -20.1, 'kiste1', 0);
  // Südseite: Schaltschrankreihe vor dem Technikraum unter der Bühne
  cabinets(-24.4, 4.32, 2, 9); cabinets(-2.0, 4.32, 2, 8);
  pallet(-20.2, 0.6, 'halb4', 0); pallet(-19.0, 0.6, 'voll3', 0);
  pallet(-3.2, 0.9, 'voll7', 0); pallet(-3.2, 0.0, 'halb2', 0);
  pallet(4.6, 2.9, 'stapel9', 0);
  for (const x of [-30, -18, -6]) column(x, -20.4);
  for (const x of [-30, -18, -6, 6]) column(x, 3.65);
  column(10.2, -14.2);

  // Osten: vor dem Leitstand
  pallet(10.4, -11.6, 'voll5', 1); pallet(10.4, 1.4, 'voll1', 1); pallet(9.5, 1.4, 'halb3', 1);
  pallet(18.0, -13.2, 'voll8', 0); pallet(18.0, -12.3, 'halb1', 0); pallet(19.2, -13.2, 'voll2', 0);

  emitters.push(
    { id: 'kreisel-sued', kind: 'conveyor', pos: [-11, 0.45, -3], size: [34, 0.5, 1.2], gain: 1 },
    { id: 'kreisel-nord', kind: 'conveyor', pos: [-11, 0.45, -13], size: [34, 0.5, 1.2], gain: 1 },
    { id: 'kreisel-ost', kind: 'chain', pos: [7, 0.45, -8], size: [1.5, 0.5, 9], gain: 0.9 },
    { id: 'kreisel-west', kind: 'chain', pos: [-29, 0.45, -8], size: [1.5, 0.5, 9], gain: 0.9 },
    { id: 'schrank-mitte', kind: 'cabinet', pos: [-13, 1.2, 4.3], size: [26, 2, 0.6], gain: 0.5 },
  );
}

// -------------------------------------------------------------------------------------------- Platz A: Vorzone Hochregal
export const CAR = { x: 10.5, zN: -37.6, stations: [-34.3, -28.1, -21.9] };

function siteA(k, pick) {
  const { conv, pallet, column, cabinets, prop, part, rollcage, emitters, box, clip } = k;
  const v = 1.2;
  // Auslagerstiche der drei Gassen, Schiene des Verschiebewagens, Abförderung nach Osten
  for (const z of CAR.stations) conv('chain', 'x', z, 2.3, 9.6, 1, v, { w: 1.36 });
  part('carRail', { x: CAR.x, z0: -38.9, z1: -20.6 });
  conv('chain', 'x', CAR.zN, 11.4, 33.2, 1, v, { w: 1.4 });
  // Konturenkontrolle: Rahmen mit Lichtgittern über der Abförderung
  const post = (x, z) => [[x - 0.1, 0, z - 0.1], [x + 0.1, 2.9, z + 0.1], 'metal'];
  prop('contour', 16.5, 0, CAR.zN, 0, [post(-0.6, -0.95), post(0.6, -0.95), post(-0.6, 0.95), post(0.6, 0.95), [[-0.7, 2.7, -1.05], [0.7, 2.95, 1.05], 'metal']]);
  prop('cycloneCabinet', 18.4, 0, -36.1, 0, [[[-0.4, 0, -0.25], [0.4, 1.9, 0.25], 'sheet', { bullet: 0.3 }]]);

  // Deckung auf dem Platz
  pallet(15.6, -31.2, 'voll2', 0); pallet(15.6, -30.3, 'voll8', 0); pallet(16.8, -31.2, 'voll5', 0); pallet(16.8, -30.3, 'halb2', 0);
  pallet(21.6, -28.0, 'halb4', 1); pallet(20.7, -28.0, 'voll3', 1);
  pallet(26.2, -33.4, 'voll4', 0); pallet(26.2, -32.5, 'voll1', 0); pallet(25.0, -33.4, 'halb1', 0);
  pallet(15.2, -24.4, 'stapel9', 0); pallet(16.4, -24.4, 'voll6', 0);
  pallet(27.4, -25.8, 'kiste1', 1); pallet(28.3, -25.8, 'kiste1', 1);
  pallet(21.2, -33.9, 'halb3', 0);
  prop('hoist', 19.6, 0, -21.0, 0, [[[-0.9, 0, -0.7], [0.9, 2.4, 0.7], 'metal']]);
  cabinets(29.55, -22.2, 3, 7); cabinets(8.0, -39.7, 0, 3);
  column(18, -18.6); column(29.3, -34.6);
  rollcage(12.9, -20.0, 'voll', 0); rollcage(13.7, -20.0, 'voll', 0);

  emitters.push(
    { id: 'stich-a', kind: 'chain', pos: [6, 0.45, -28.1], size: [7, 0.5, 14], gain: 0.7 },
    { id: 'abzug-a', kind: 'chain', pos: [21, 0.45, -37.6], size: [19, 0.5, 1.4], gain: 0.8 },
    { id: 'schrank-a', kind: 'cabinet', pos: [29.5, 1.2, -22.2], size: [0.6, 2, 5.6], gain: 0.5 },
  );
}

// -------------------------------------------------------------------------------------------- Bühne mit Tray-Bahnen
const LIFTS = [{ x: -34, z: 9.6, y1: STAGE }, { x: 25.65, z: -19.2, y1: STAGE }];
// Zwei Gurte zum Mitfahren, einer je Richtung. Rechtsverkehr: Der südliche läuft nach Osten, der nördliche nach Westen.
// Mehr als 4 m/s kann das Gurtbild nicht zeigen (shade.js).
export const RIDE = { speed: 4, lanes: [{ z: 7.45, from: -40, to: 12, dir: 1 }, { z: 5.95, from: -40, to: 10.9, dir: -1 }] };

function stage(k) {
  const { deck, railing, conv, clip, fill, column, cabinets, prop, stairs, box, pallet, emitters, part, wall } = k;
  const S = STAGE, L = LIFTS[0];
  // Boden mit Öffnung für den Palettenheber
  deck(-44, 4, L.x - 1, 14, S); deck(L.x - 1, 4, L.x + 1, L.z - 1, S); deck(L.x - 1, L.z + 1, L.x + 1, 14, S);
  deck(L.x + 1, 4, -30, 14, S); deck(-30, 4, 14, 14, S, { solidBelow: true });
  // Technikraum unter der Bühne: geschlossen, mit einem Schacht für die Paletten der Depalletierung
  const top = S - 0.35;
  fill([-30, 0, 4.6], [-26, top, 14]); fill([-26, 0, 4.6], [-24, top, 10.6]); fill([-24, 0, 4.6], [13.85, top, 14]);
  fill([-26, 2.6, 10.6], [-24, top, 14]);
  clip([-25.8, 0, 13.85], [-24.2, 2.6, 14.15]);
  part('techroom', { x0: -30, x1: 13.85, z0: 4.6, z1: 14, y1: top, hole: [-25.8, -24.2] });

  railing('x', 4.03, -44, 13.97, S);
  railing('x', 13.97, -44, -16.15, S);
  railing('z', -43.97, 4, 14, S, [[10.6, 13.0]]);
  railing('z', 13.97, 4, 14, S, [[4.25, 6.55], [8.6, 10.4], [11, 13]]);
  railing('x', L.z - 1.03, L.x - 1, L.x + 1, S); railing('x', L.z + 1.03, L.x - 1, L.x + 1, S);

  // Tray-Bahnen in Arbeitshöhe (nicht betretbar)
  const tray = (z, a, b) => { conv('tray', 'x', z, a, b, 1, 2.2, { y0: S, y1: S + 0.85 }); clip([a, S + 0.85, z - 0.4], [b, S + 3, z + 0.4]); };
  tray(4.7, -40, 11); tray(13.3, -40, 12.2);
  // Schnellstrecke: flache Gurte in beide Richtungen
  for (const l of RIDE.lanes) conv('belt', 'x', l.z, l.from, l.to, l.dir, RIDE.speed, { y0: S, y1: S + 0.3 });
  // Scannerportal über beiden Gurten. Die nördliche Stütze steht hinter der Tray-Bahn, damit die Fahrspur frei bleibt
  const half = 2.19, post = 0.2;
  prop('scanner', -14, S, 6.26, 0, [[[-0.7, 0, -half], [0.7, 2.6, -half + post], 'sheet'], [[-0.7, 0, half - post], [0.7, 2.6, half], 'sheet'], [[-0.7, 2.4, -half], [0.7, 2.75, half], 'sheet']], { half, post });
  // Tray-Heber und Technik als Deckung
  prop('trayLift', 11.6, S, 4.6, 0, [[[-0.6, 0, -0.55], [0.6, 4.6, 0.5], 'metal']], { h: 4.6 });   // schließt mit der Tray-Bahn ab, damit man vom Steg gerade auf den Gurt kommt
  prop('trayLift', -7, S, 10.1, 0, [[[-0.6, 0, -0.75], [0.6, 3.4, 0.75], 'metal']], { h: 3.4 });
  prop('trayLift', -21, S, 12.0, 0, [[[-0.6, 0, -0.5], [0.6, 3.4, 0.5], 'metal']], { h: 3.4 });
  cabinets(-26, 9.6, 2, 3, { y: S }); cabinets(4.6, 9.3, 0, 2, { y: S });
  pallet(-0.6, 9.4, 'trays1', 0, S); pallet(-17.0, 9.2, 'trays1', 1, S); pallet(-37.8, 10.9, 'halb1', 0, S);
  for (const x of [-41.2, -36, -30.4]) for (const z of [4.35, 13.65]) if (x > -41 || z > 5) column(x, z, S - 0.15, { w: 0.24, guard: false });

  // Osten: Treppe zu Platz B, Steg zum Leitstand
  stairs('x', -1, 14, 20.3, 12, 2, 0, S);
  deck(14, 4.15, 17.4, 6.6, S);
  railing('x', 6.57, 14, 17.4, S); railing('z', 17.37, 4.15, 6.6, S);
  railing('x', 4.18, 14.03, 14.75, S); railing('x', 4.18, 16.65, 17.4, S);

  emitters.push(
    { id: 'tray-nord', kind: 'traylane', pos: [-14, S + 0.9, 4.7], size: [50, 0.5, 0.8], gain: 0.8 },
    { id: 'tray-sued', kind: 'traylane', pos: [-14, S + 0.9, 13.3], size: [50, 0.5, 0.8], gain: 0.8 },
    { id: 'gurt', kind: 'belt', pos: [-14, S + 0.3, 6.7], size: [52, 0.4, 2.9], gain: 0.8 },
  );
}

// -------------------------------------------------------------------------------------------- Leitstand
function control(k) {
  const { box, wall, column, deck, railing, stairs, prop, part, cabinets, emitters } = k;
  const S = STAGE, top = 7.4;
  box([12, S - 0.3, -8], [26, S, 4], 'concrete');
  part('controlFloor', { x0: 12, z0: -8, x1: 26, z1: 4, y: S });
  // Fensterwände: Brüstung, Glas, Sturz. Türen nach Süden, Norden und Osten
  const win = (axis, at, from, to, doors) => {
    const holes = [];
    let a = from;
    for (const [d0, d1] of [...doors, [to, to]]) {
      if (d0 - a > 0.3) holes.push({ a: a + 0.15, b: d0 - 0.15, y0: S + 0.95, y1: S + 2.6, kind: 'glas' });
      if (d1 > d0) holes.push({ a: d0, b: d1, y0: S, y1: S + 2.3, kind: 'tuer' });
      a = d1;
    }
    wall(axis, at, from, to, { y0: S, y1: top, thick: 0.16, mat: 'sheet', style: 'office', holes });
    for (const h of holes) if (h.kind === 'glas') {
      box(...k.run(axis, h.a, h.b, at, 0.04, h.y0, h.y1), 'glass', { sight: false });
      part('glass', { axis, at, from: h.a, to: h.b, y0: h.y0, y1: h.y1 });
    }
  };
  win('z', 12.08, -8, 4, []);
  win('z', 25.92, -7.84, 3.84, [[0.1, 1.9]]);
  win('x', -7.92, 12, 26, [[23.05, 24.55]]);
  win('x', 3.92, 12, 26, [[14.8, 16.6]]);
  box([12, top, -8], [26, top + 0.2, 4], 'sheet');
  part('controlRoof', { x0: 12, z0: -8, x1: 26, z1: 4, y: top });

  // Einrichtung: Pultreihe mit Bildschirmen, Medienwand, Schränke
  prop('console', 13.6, S, -2.2, 1, [[[-0.45, 0, -3.4], [0.45, 0.78, 3.4], 'wood'], [[-0.3, 0.78, -3.2], [-0.1, 1.3, 3.2], 'plastic', { bullet: 0.6 }]]);
  prop('console', 18.4, S, -2.6, 1, [[[-0.45, 0, -2.4], [0.45, 0.78, 2.4], 'wood'], [[-0.3, 0.78, -2.2], [-0.1, 1.3, 2.2], 'plastic', { bullet: 0.6 }]], { short: true });
  prop('mediaWall', 21.6, S, -2.4, 3, [[[-0.15, 0, -2.6], [0.15, 2.6, 2.6], 'sheet']]);
  cabinets(20.8, -7.55, 0, 3, { y: S }); cabinets(20.2, 3.5, 2, 3, { y: S });

  // Unten frei: Stützen und der Serverraum als Kern
  for (const x of [12.4, 25.6]) for (const z of [-7.6, 3.6]) column(x, z, S - 0.3, { w: 0.35 });
  column(19, -7.6, S - 0.3, { w: 0.35 }); column(19, 3.6, S - 0.3, { w: 0.35 });
  box([16.8, 0, -4], [21.2, S - 0.3, 0], 'concrete');
  part('serverRoom', { x0: 16.8, z0: -4, x1: 21.2, z1: 0, y1: S - 0.3 });

  // Steg zu Platz A mit Treppe und Palettenheber, Treppe zum Versandgang
  deck(23, -20, 24.6, -8, S);
  railing('z', 23.03, -20, -8, S); railing('z', 24.57, -20, -8, S, [[-20, -18.35]]);
  stairs('z', 1, -26.3, -20, 23.8, 1.6, 0, S);
  for (const z of [-12.6, -17.2]) { box([22.9, 0, z - 0.1], [23.1, S - 0.15, z + 0.1], 'metal'); box([24.5, 0, z - 0.1], [24.7, S - 0.15, z + 0.1], 'metal');
    part('post', { x: 23, z, y0: 0, y1: S - 0.15, w: 0.2 }); part('post', { x: 24.6, z, y0: 0, y1: S - 0.15, w: 0.2 }); }
  stairs('x', -1, 26, 32.3, 1, 1.9, 0, S);
  emitters.push({ id: 'leitstand', kind: 'server', pos: [19, S + 1.2, -2], size: [12, 2, 10], gain: 0.6 });
}

// -------------------------------------------------------------------------------------------- Depalletierung
export const DEPAL = { line: 37.6, cells: [{ n: 1, x: -36.5, z: 37.6 }, { n: 2, x: -26.5, z: 37.6 }, { n: 3, x: -25, z: 18 }], layers: 5, layerH: 0.33 };

function depal(k, pick) {
  const { conv, corner, fence, prop, pallet, column, cabinets, box, clip, rollcage, emitters, part } = k;
  const v = 1.2, Z = DEPAL.line;
  // Hauptlinie an der Südwand: volle Paletten kommen aus dem Westen, leere gehen nach Osten
  conv('roller', 'x', Z, -45.2, -13.2, 1, v);
  // Portale: vier Stützen, Querträger, Greifer. Dahinter der Ablagetisch und die Tray-Bahn
  const portal = (n, x, z, dir) => prop('portal', x, 0, z, dir > 0 ? 0 : 2, [
    ...[[-2, -1.3], [2, -1.3], [-2, 5.0 - 1.3], [2, 5.0 - 1.3]].map(([a, b]) => [[a - 0.13, 0, dir * b - 0.13], [a + 0.13, 5.4, dir * b + 0.13], 'metal']),
    [[-2.2, 5.2, dir > 0 ? -1.5 : -3.9], [2.2, 5.6, dir > 0 ? 3.9 : 1.5], 'metal'],
  ], { n, dir });
  portal(1, -36.5, Z - 2.5, 1); portal(2, -26.5, Z - 2.5, 1);
  conv('tray', 'x', 33.4, -39.2, -22.4, 1, 1.4, { w: 0.9 }); clip([-39.2, 0.85, 32.95], [-22.4, 2.4, 33.85]);
  prop('trayLift', -21.6, 0, 33.4, 0, [[[-0.7, 0, -0.75], [0.7, 6.4, 0.75], 'metal']], { h: 6.4 });
  fence('x', 31.4, -41.85, -16.15, { gaps: [[-41.85, -39.6], [-20.4, -17.6]] });
  cabinets(-31.5, 31.05, 2, 4);

  // Portal 3 im Norden: Zulauf aus dem Technikraum, Leerpaletten nach Osten
  conv('chain', 'z', -25, 10.8, 17.45, 1, v, { w: 1.5 });
  corner(-25, 18, [1, 0], v);
  conv('roller', 'x', 18, -24.25, -13.2, 1, v);
  prop('portal', -25, 0, 18, 1, [[-1.7, -1.3], [-1.7, 1.3], [1.9, -1.3], [1.9, 1.3]].map(([a, b]) => [[a - 0.13, 0, b - 0.13], [a + 0.13, 5.4, b + 0.13], 'metal'])
    .concat([[[-3.6, 5.2, -1.45], [2.05, 5.6, 1.45], 'metal']]), { n: 3, dir: 2 });
  conv('tray', 'z', -27.9, 15.0, 20.6, -1, 1.4, { w: 0.9 }); clip([-28.35, 0.85, 15.0], [-27.45, 2.4, 20.6]);
  prop('trayLift', -27.9, 0, 14.4, 0, [[[-0.6, 0, -0.38], [0.6, 5.6, 0.6], 'metal']], { h: 5.6 });
  fence('x', 21.6, -29, -16.15, { gaps: [[-23.4, -21.2]] });
  fence('z', -29, 14.2, 21.6, { gaps: [] });

  // Weg nach Osten mit Deckung
  pallet(-37.4, 26.4, 'voll1', 1); pallet(-36.5, 26.4, 'voll4', 1); pallet(-36.5, 27.7, 'halb2', 1);
  pallet(-32.6, 22.4, 'voll5', 0); pallet(-32.6, 23.3, 'halb4', 0);
  pallet(-27.2, 25.0, 'voll8', 0); pallet(-26.0, 25.0, 'voll2', 0); pallet(-26.0, 25.9, 'halb1', 0);
  pallet(-22.8, 29.7, 'stapel14', 0); pallet(-21.6, 29.7, 'stapel9', 0);
  pallet(-40.9, 17.2, 'kiste1', 1); pallet(-40.9, 18.5, 'kiste2', 1);
  pallet(-33.4, 17.0, 'voll6', 0); pallet(-34.6, 17.0, 'halb3', 0);
  rollcage(-17.0, 23.2, 'voll', 0); rollcage(-17.0, 24.1, 'leer', 0);
  column(-30, 28.6); column(-18.6, 22.9);
  cabinets(-39.2, 14.55, 0, 1);
  prop('desk', -18.9, 0, 30.6, 2, [[[-0.8, 0, -0.4], [0.8, 1.05, 0.4], 'sheet']], { kind: 'pult' });

  // Unter der Bühne
  pallet(-38.6, 9.0, 'voll7', 1); pallet(-37.7, 9.0, 'halb1', 1);
  pallet(-31.0, 6.4, 'stapel9', 1);
  // Lichtschacht des Palettenhebers: Zaun auf zwei Seiten
  fence('x', LIFTS[0].z + 1.15, LIFTS[0].x - 1.05, LIFTS[0].x + 1.05, { h: 2.2 });

  emitters.push(
    { id: 'depal-1', kind: 'depal', pos: [-36.5, 3, 36], size: [4, 4, 5], gain: 1 },
    { id: 'depal-2', kind: 'depal', pos: [-26.5, 3, 36], size: [4, 4, 5], gain: 1 },
    { id: 'depal-3', kind: 'depal', pos: [-25, 3, 18], size: [5, 4, 4], gain: 1 },
    { id: 'depal-bahn', kind: 'conveyor', pos: [-29, 0.45, 37.6], size: [26, 0.5, 1.2], gain: 0.8 },
    { id: 'depal-tray', kind: 'traylane', pos: [-31, 0.9, 33.4], size: [17, 0.5, 0.9], gain: 0.7 },
  );
}

// -------------------------------------------------------------------------------------------- Tray-Lager
export const TRAY = { x0: -13.8, x1: 13.8, zN: 24.65, zS: 31.35, aisleN: 25.8, aisleS: 30.2 };

function trayStore(k) {
  const { box, fill, fence, cabinets, prop, part, emitters } = k;
  fill([-15.85, 0, 14.15], [-13, H, 17]); fill([-15.85, 0, 19], [-13.8, H, 26.5]); fill([-13, 0, 14.15], [13.85, H, 24.2]);
  fill([-13.8, 0, 19], [-13, H, 24.2]); fill([-15.85, 2.7, 17], [-13, H, 19]);
  fill([-15.85, 0, 29.5], [-13.8, H, 36.6]); fill([-13.8, 0, 31.8], [-13, H, 36.6]);
  fill([-15.85, 2.7, 36.6], [-13, H, 38.6]); fill([-15.85, 0, 38.6], [-13, H, 40]); fill([-13, 0, 31.8], [13.85, H, 40]);
  fill([-15.85, 3.05, 26.5], [-13.8, H, 29.5]);
  box([-13.8, 0, 24.2], [13.85, H, 25.1], 'plastic', { tag: 'regal' });
  box([-13.8, 0, 30.9], [13.85, H, 31.8], 'plastic', { tag: 'regal' });
  part('trayRack', { x0: -13.8, x1: 13.85, z: 25.1, dir: 1, h: H }); part('trayRack', { x0: -13.8, x1: 13.85, z: 30.9, dir: -1, h: H });
  fence('x', 26.5, -13.8, 13.85, { h: 2.6, style: 'gasse' });
  fence('x', 29.5, -13.8, 13.85, { h: 2.6, style: 'gasse' });
  // Deckung in der Gasse, abwechselnd links und rechts
  cabinets(-5.4, 26.9, 0, 3, { h: 2.1 });
  cabinets(5.2, 29.1, 2, 3, { h: 2.1 });
  prop('toolcart', -0.6, 0, 28.95, 0, [[[-0.5, 0, -0.35], [0.5, 1.0, 0.35], 'metal']]);
  emitters.push(
    { id: 'tray-kran-n', kind: 'traycrane', pos: [0, 5, 25.8], size: [26, 10, 1.2], gain: 1 },
    { id: 'tray-kran-s', kind: 'traycrane', pos: [0, 5, 30.2], size: [26, 10, 1.2], gain: 1 },
  );
}

// -------------------------------------------------------------------------------------------- Platz B: COM-Halle
export const COM = { xs: [17.5, 23.5, 29.5, 35.5], z: 31.7, line: 27.4, wrap: 38.1, front: 30.2 };

function siteB(k, pick) {
  const { conv, prop, pallet, column, cabinets, rollcage, clip, fill, box, part, emitters } = k;
  const v = 1.3;
  COM.xs.forEach((x, i) => {
    prop('com', x, 0, COM.front, 0, [
      [[-2.6, 0, 0], [-1.05, 4.4, 2.9], 'sheet', { bullet: 0.3 }], [[1.05, 0, 0], [2.6, 4.4, 2.9], 'sheet', { bullet: 0.3 }],
      [[-2.6, 2.9, 0], [2.6, 6.2, 2.9], 'metal'], [[-2.6, 0, 2.9], [2.6, 6.2, 9.6], 'metal'],
    ], { n: i + 1 });
    clip([x - 1.05, 0, COM.front], [x + 1.05, 2.9, COM.front + 0.2]);
    conv('chain', 'z', x, COM.line + 0.55, 33.0, -1, 1.0, { w: 1.5 });
    if (i < 3) fill([x + 2.6, 0, 30.9], [x + 3.4, 6, 39.8]);
  });
  fill([14.15, 0, 30.9], [14.9, 6, 39.8]); fill([38.1, 0, 31.4], [39.85, 6, 40]); fill([14.15, 0, 39.8], [38.1, 6, 40]);
  part('comFill', {});
  // Sammelstrecke nach Osten durch den Folienwickler in den Versand
  conv('roller', 'x', COM.line, 16.2, 43.4, 1, v);
  const post = (x, z) => [[x - 0.1, 0, z - 0.1], [x + 0.1, 3.4, z + 0.1], 'metal'];
  prop('wrapper', COM.wrap, 0, COM.line, 0, [post(-1.2, -1.2), post(1.2, -1.2), post(-1.2, 1.2), post(1.2, 1.2), [[-1.3, 3.2, -1.3], [1.3, 3.5, 1.3], 'metal']]);

  // Deckung auf dem Platz
  pallet(22.6, 16.4, 'misch1', 0); pallet(23.8, 16.4, 'misch2', 0); pallet(22.6, 17.3, 'halb2', 0);
  pallet(29.6, 14.2, 'voll4', 1); pallet(30.5, 14.2, 'halb1', 1);
  pallet(31.4, 20.6, 'misch1', 0); pallet(31.4, 21.5, 'misch2', 0); pallet(30.2, 21.5, 'halb4', 0);
  pallet(25.6, 22.2, 'halb3', 0); pallet(24.4, 22.2, 'misch2', 0);
  rollcage(19.6, 20.6, 'voll', 0); rollcage(20.4, 20.6, 'voll', 0); rollcage(19.6, 21.6, 'voll', 0);
  pallet(36.8, 22.6, 'stapel14', 0); pallet(36.8, 21.7, 'stapel9', 0);
  pallet(37.6, 10.2, 'misch1', 1); pallet(36.7, 10.2, 'misch2', 1);
  pallet(15.6, 22.8, 'voll7', 1); pallet(15.6, 24.1, 'halb2', 1);
  pallet(17.2, 9.1, 'halb1', 0);
  cabinets(33.4, 8.45, 0, 4); cabinets(14.45, 18.4, 1, 5);
  column(18, 24.8); column(33.6, 24.8);
  prop('desk', 27.4, 0, 25.4, 0, [[[-0.8, 0, -0.4], [0.8, 1.05, 0.4], 'sheet']], { kind: 'pult' });
  emitters.push(
    ...COM.xs.map((x, i) => ({ id: `com-${i + 1}`, kind: 'com', pos: [x, 2.5, 32], size: [5, 4, 4], gain: 0.9 })),
    { id: 'wickler', kind: 'wrapper', pos: [COM.wrap, 1.6, COM.line], size: [2, 3, 2], gain: 0.9 },
    { id: 'sammler', kind: 'conveyor', pos: [28, 0.45, COM.line], size: [24, 0.5, 1.2], gain: 0.8 },
  );
}

// -------------------------------------------------------------------------------------------- Warenausgang, Versandgang, Gang Nordost
function goodsOut(k, pick) {
  const { conv, prop, pallet, column, cabinets, rollcage, box, part, emitters } = k;
  // Gefälle-Rollenbahnen vor den Toren im Osten
  for (const z of [8.8, 10.1, 13.8, 15.2, 18.8, 20.2]) {
    box([48.5, 0, z - 0.55], [59.2, 0.3, z + 0.55], 'roller');
    box([48.5, 0.3, z - 0.55], [59.2, 0.45, z + 0.55], 'roller', { ramp: { axis: 'x', dir: -1 } });
    part('gravity', { x0: 48.5, x1: 59.2, z, y0: 0.45, y1: 0.3, w: 1.1 });
  }
  const onLane = (x, z, load) => pallet(x, z, load, 0, 0.45 - (0.15 * (x - 48.5)) / 10.7);
  onLane(58.2, 8.8, 'misch1'); onLane(56.9, 8.8, 'misch2'); onLane(58.2, 10.1, 'misch2'); onLane(55.6, 8.8, 'voll4');
  onLane(58.2, 18.8, 'misch2'); onLane(56.9, 18.8, 'misch1'); onLane(58.2, 20.2, 'misch1'); onLane(56.9, 20.2, 'voll2'); onLane(55.6, 20.2, 'misch2');
  onLane(50.4, 13.8, 'misch1'); onLane(51.7, 13.8, 'misch2'); onLane(50.4, 18.8, 'halb2');

  // Bereitstellung und Deckung
  pallet(46.0, 6.6, 'voll1', 0); pallet(46.0, 7.5, 'misch1', 0); pallet(47.2, 6.6, 'halb3', 0);
  pallet(44.4, -11.8, 'voll3', 1); pallet(43.5, -11.8, 'stapel9', 1);
  pallet(44.6, -0.6, 'misch2', 0); pallet(44.6, 0.3, 'voll5', 0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) rollcage(41.2 + j * 0.85, 20.2 + i * 0.95, (i + j) % 3 ? 'voll' : 'leer', 0);
  pallet(58.4, -12.6, 'stapel14', 0); pallet(57.1, -12.6, 'stapel14', 0); pallet(58.4, 3.2, 'stapel9', 1); pallet(58.4, 4.5, 'voll6', 1);
  prop('forklift', 56.4, 0, 5.4, 1, [[[-1.1, 0, -0.55], [1.0, 2.15, 0.55], 'metal'], [[-2.0, 0, -0.35], [-1.1, 0.12, 0.35], 'metal']]);
  prop('handtruck', 47.8, 0, -8.2, 0, [[[-0.35, 0, -0.95], [0.35, 0.25, 0.75], 'metal']]);
  prop('desk', 41.0, 0, 4.2, 1, [[[-0.4, 0, -0.8], [0.4, 1.05, 0.8], 'sheet']], { kind: 'pult' });
  cabinets(42.4, 23.6, 2, 3); cabinets(49.6, 23.6, 2, 4);
  column(50.6, 5.2); column(50.6, -10.6);

  // Versandgang zwischen Leitstand und Warenausgang. Die Trennwand nimmt die Sicht quer durch die ganze Halle.
  k.wall('z', 31.2, -10.4, -2.6, { y1: 3.2, style: 'trennwand' });
  pallet(35.2, -5.0, 'voll2', 1); pallet(36.1, -5.0, 'misch1', 1); pallet(35.2, -3.7, 'halb4', 1);
  pallet(29.4, -9.2, 'misch2', 0); pallet(29.4, -8.3, 'voll4', 0);
  pallet(38.8, 6.4, 'stapel14', 0); pallet(37.6, 6.4, 'stapel9', 0);
  pallet(38.6, -16.6, 'voll1', 0); pallet(37.4, -16.6, 'voll8', 0); pallet(28.2, -16.9, 'voll3', 0);
  rollcage(39.3, 1.6, 'voll', 0); rollcage(39.3, 2.5, 'voll', 0);
  column(33.4, -17.2); column(33.4, 7.2); column(28.6, 6.9);
  cabinets(33, -17.55, 0, 4);

  // Gang Nordost: Leergut und Ladeplatz
  pallet(46.4, -26.6, 'stapel14', 0); pallet(47.6, -26.6, 'stapel14', 0); pallet(46.4, -25.7, 'kiste1', 0); pallet(47.6, -25.7, 'kiste2', 0);
  pallet(38.2, -34.6, 'voll2', 0); pallet(37.0, -34.6, 'voll7', 0); pallet(38.2, -33.7, 'halb1', 0);
  pallet(36.4, -26.2, 'stapel9', 0); pallet(35.2, -26.2, 'voll6', 0);
  pallet(43.0, -18.4, 'voll5', 1); pallet(43.0, -17.1, 'voll1', 1);
  prop('forklift', 52.6, 0, -33.2, 1, [[[-1.1, 0, -0.55], [1.0, 2.15, 0.55], 'metal'], [[-2.0, 0, -0.35], [-1.1, 0.12, 0.35], 'metal']]);
  cabinets(53.55, -22.4, 3, 5);
  for (let i = 0; i < 3; i++) rollcage(44.4 + i * 0.85, -35.2, 'leer', 0);
  column(48, -30.6); column(48.6, -20.4);

  emitters.push(
    { id: 'tor-ost', kind: 'dock', pos: [60, 1.5, 6], size: [1, 3, 30], gain: 0.5 },
    { id: 'gefaelle', kind: 'gravity', pos: [54, 0.5, 14.5], size: [11, 0.5, 12], gain: 0.3 },
    { id: 'lueftung-ost', kind: 'vent', pos: [50, 12, 5], size: [10, 1, 20], gain: 0.5 },
    { id: 'lueftung-mitte', kind: 'vent', pos: [-12, 12, -8], size: [40, 1, 14], gain: 0.5 },
    { id: 'ladeplatz', kind: 'cabinet', pos: [53.5, 1.2, -22.4], size: [0.6, 2, 4], gain: 0.5 },
  );
}

// -------------------------------------------------------------------------------------------- Bewegte Teile
function movers(k) {
  const { movers: list, palletBoxes, emitters } = k;
  const add = (kind, boxes, pose, extra = {}) => { const m = { id: list.length, kind, boxes, pose, ...extra }; list.push(m); return m; };
  const mb = (min, max, mat, extra) => ({ min, max, mat, ...extra });
  const machines = { cranes: [], lifts: [], depal: [], com: [], ring: null };

  // 1. Palettenkreisel
  const R = RING;
  const loop = makeTrack([
    { x: R.x0, y: RH, z: R.z1, wait: 0.8 }, { x: R.x1, y: RH, z: R.z1, wait: 0.8 },
    { x: R.x1, y: RH, z: R.z0, wait: 0.8 }, { x: R.x0, y: RH, z: R.z0, wait: 0.8 },
  ], { speed: R.speed, accel: 1.5 });
  const mix = ['voll1', 'leer', 'halb2', 'voll4', 'halb1', 'leer', 'voll7', 'halb4', 'stapel5', 'voll2', 'leer', 'baum', 'voll5', 'halb1', 'leer', 'voll8', 'halb2', 'leer'];
  machines.ring = { period: loop.duration, track: loop };
  for (let i = 0; i < R.count; i++) {
    const load = mix[i % mix.length], shift = (i * loop.duration) / R.count;
    add('pallet', palletBoxes(load, 0), (t, o) => { loop.at(t + shift, o); o.hidden = false; return o; }, { load, r: 0 });
  }

  // 2. Verschiebewagen vor den Gassen: holt an drei Gassen je eine Palette und bringt sie zur Abförderung
  const T = 64;
  const st = CAR.stations, N = CAR.zN, w = 2.7;
  const car = timetable([
    { x: CAR.x, y: RH, z: st[0], wait: w + 2 }, { x: CAR.x, y: RH, z: N, wait: w }, { x: CAR.x, y: RH, z: st[1], wait: w + 2 }, { x: CAR.x, y: RH, z: N, wait: w },
    { x: CAR.x, y: RH, z: st[2], wait: w + 2 }, { x: CAR.x, y: RH, z: N, wait: w },
  ], { speed: 2.5, accel: 1.6 }, T);
  const carPose = (t, o) => { car.at(t, o); o.hidden = false; return o; };
  const carMover = add('transfer', [mb([-0.75, -0.39, -0.85], [0.75, 0, 0.85], 'metal', {})], carPose);

  // 3. Regalbediengeräte mit Hubwagen und je zwei Paletten
  const rowZ = { R1: -39.1, R2N: -34.3, R2S: -32.9, R3N: -28.1, R3S: -26.7, R4: -21.9 };
  const FY = 0.06;                                          // Gabel über der Plattform
  const low = RH + 0.15;                                    // Übergabehöhe am Stich
  CRANE_CELLS.forEach((c, i) => {
    const zA = AISLES[i].z, zS = st[i], xW = -35.6, xE = 3.6;
    const cell = ([row, b, p, l]) => ({ x: rackX(b, p), y: rackY(l), z: rowZ[row] });
    const S = cell(c.store), F = cell(c.fetch);
    // Der Kran muss an Halt 3 (Ablage im Osten) fertig sein, bevor der Verschiebewagen kommt
    const carArrive = car.stops[i * 2].arrive;
    const stops = [
      { x: xW, y: low - FY, wait: FORK_WAIT }, { x: S.x, y: S.y - FY, wait: FORK_WAIT },
      { x: F.x, y: F.y - FY, wait: FORK_WAIT }, { x: xE, y: low - FY, wait: FORK_WAIT },
    ];
    const opts = { speed: 4, accel: 1.2 };
    const raw = timetable(stops, opts, T);
    // Vor der Ablage kein langes Warten: Die Restzeit liegt am letzten Halt, deshalb zählt nur die Ankunft
    const need = FORK_WAIT + 1 + 6.6;                       // ablegen, absenken, vorfahren
    const phase = carArrive - need - raw.stops[3].arrive;
    const tt = timetable(stops, opts, T, phase);
    const forkSide = [zS, S.z, F.z, zS].map((z) => Math.sign(z - zA));
    const cranePose = (t, o) => { tt.at(t, o); o.y = 0; o.z = zA; o.hidden = false; return o; };
    const cartPose = (t, o) => { tt.at(t, o); o.z = zA; o.hidden = false; return o; };
    const crane = add('crane', [
      mb([-2.1, 0.06, -0.4], [2.1, 0.42, 0.4], 'metal'), mb([-1.72, 0.42, -0.2], [-1.38, 22.6, 0.2], 'metal'), mb([1.38, 0.42, -0.2], [1.72, 22.6, 0.2], 'metal'),
      mb([1.75, 0.42, -0.42], [2.2, 2.2, 0.42], 'sheet'), mb([-1.8, 22.6, -0.25], [1.8, 23, 0.25], 'metal'),
    ], cranePose, { deadly: 1.5, aisle: i + 1 });
    const cart = add('carriage', [mb([-1.25, -0.1, -0.6], [1.25, 0, 0.6], 'metal'), mb([-1.36, -0.1, -0.5], [-1.26, 1.5, 0.5], 'metal'), mb([1.26, -0.1, -0.5], [1.36, 1.5, 0.5], 'metal')],
      cartPose, { deadly: 3.2, aisle: i + 1, crane: crane.id });
    // Gabelstellung -1..1 (negativ = nach Norden) für die Optik
    const fork = (t) => {
      const u = ((t % T) + T) % T;
      for (let s = 0; s < 4; s++) { const d = (((u - tt.stops[s].arrive) % T) + T) % T; if (d < FORK_WAIT) return forkSide[s] * forkPhase(d); }
      return 0;
    };
    const onCart = (t, o) => cartPose(t, o);
    const x = -45.2, out = 1.2, ac = { speed: out, accel: 1.2 };
    // Einlagern: Palette kommt aus der Wand, fährt zum Stich, wird ins Regal gestellt
    const arriveW = tt.stops[0].arrive;
    const len = makeTrack([{ x: -53.7, z: -17, stop: true }, { x, z: -17, wait: 0.8 }, { x, z: zS, wait: 0.8 }, { x: xW, z: zS, stop: true }], { ...ac, loop: false }).duration;
    const lead = len + 1.6 + (i === 2 ? 3 : 0);
    const inP = journey(T).begin(arriveW - lead, [-53.7, RH, -17]).go([[x, RH, -17, 0.8], [x, RH, zS, 0.8], [xW, RH, zS]], ac).slide(1, [xW, low, zS])
      .waitUntil(arriveW + 2.3).slide(1.5, [xW, low, zA]).ride(onCart, tt.stops[1].arrive + 0.2, [0, FY, 0]).slide(1.5, [S.x, S.y, S.z]);
    inP.waitUntil(inP.now + Math.max(0, T - (inP.now - (arriveW - lead)) - 0.5)).hide().place([-53.7, RH, -17]);
    add('pallet', palletBoxes(FULL[i], 1), inP.build(), { load: FULL[i], r: 1 });
    // Auslagern: aus dem Regal zum Stich, über den Verschiebewagen zur Abförderung
    const outP = journey(T).begin(tt.stops[2].arrive + 2.3, [F.x, F.y, F.z]).slide(1.5, [F.x, F.y, zA]).ride(onCart, tt.stops[3].arrive + 0.2, [0, FY, 0]).slide(1.5, [xE, low, zS])
      .waitUntil(tt.stops[3].arrive + 3.9).slide(0.9, [xE, RH, zS]).go([[8.9, RH, zS]], ac).waitUntil(car.stops[i * 2].arrive + 0.3).go([[CAR.x, RH, zS]], ac)
      .ride(carPose, car.stops[i * 2 + 1].arrive + 0.2, [0, 0, 0]).go([[16.5, RH, N, 1.5], [31.9, RH, N]], ac).hide().place([F.x, F.y, F.z]).wait(1).show();
    add('pallet', palletBoxes(FULL[i + 3], 1), outP.build(), { load: FULL[i + 3], r: 1 });
    machines.cranes.push({ aisle: i + 1, z: zA, crane: crane.id, cart: cart.id, fork, period: T });
    emitters.push({ id: `rbg-${i + 1}`, kind: 'crane', mover: crane.id, gain: 1 });
    emitters.push({ id: `hub-${i + 1}`, kind: 'hoist', mover: cart.id, gain: 0.7 });
  });
  machines.car = { mover: carMover.id, period: T };
  emitters.push({ id: 'verschiebewagen', kind: 'transfer', mover: carMover.id, gain: 1 });

  // 4. Palettenheber
  LIFTS.forEach((l, i) => {
    const tr = makeTrack([{ x: l.x, y: 0.12, z: l.z, wait: 3 }, { x: l.x, y: l.y1, z: l.z, wait: 3 }], { speed: 1.5, accel: 1.4 });
    const m = add('lift', [mb([-0.94, -0.12, -0.94], [0.94, 0, 0.94], 'metal')], (t, o) => { tr.at(t + i * 4, o); o.hidden = false; return o; });
    machines.lifts.push({ mover: m.id, ...l });
    k.part('lift', { x: l.x, z: l.z, y0: 0, y1: l.y1, mover: m.id, n: i + 1 });
    emitters.push({ id: `heber-${i + 1}`, kind: 'lift', mover: m.id, gain: 1 });
  });

  // 5. COM-Halle: fertige Paletten fahren aus den Maschinen durch den Folienwickler
  const TB = 56, lane = { speed: 1.3, accel: 1.3 };
  COM.xs.forEach((x, i) => {
    const toWrap = (COM.wrap - x) / 1.3 + 1 + 1.6;             // Fahrzeit bis zum Wickler
    const begin = i * 14 - toWrap;
    const load = i % 2 ? 'misch2' : 'misch1';
    const p = journey(TB).begin(begin - 5.4, [x, RH, COM.z]).go([[x, RH, COM.line, 0.5]], { speed: 1, accel: 1 });
    const leave = p.now;
    p.go([[COM.wrap, RH, COM.line, 8]], lane);
    const wrap = [p.now - 8, p.now];
    p.go([[41.9, RH, COM.line]], lane).hide().place([x, RH, COM.z]);
    const m = add('pallet', palletBoxes(load, 0), p.build(), { load, r: 0 });
    machines.com.push({ n: i + 1, x, z: COM.z, period: TB, start: begin - 5.4, leave, wrap, mover: m.id, load });
  });

  // 6. Depalletierung: Grundpalette und fünf Lagen, der Greifer nimmt eine Lage nach der anderen
  const TD = 60, LH = DEPAL.layerH, NL = DEPAL.layers, take = 5;
  DEPAL.cells.forEach((c, i) => {
    const from = i < 2 ? [-43.9, RH, c.z] : [c.x, RH, 12.2];
    const way = { speed: 1.2, accel: 1.2 };
    const begin = i === 0 ? 3.4 : i === 1 ? 0 : 20;
    const base = journey(TD).begin(begin, from).go([[c.x, RH, c.z]], way);
    const at = base.now;                                   // Ankunft im Portal
    const work = NL * take + 1;
    base.wait(work);
    base.go([[-14.4, RH, c.z]], way).hide().place(from);
    add('pallet', palletBoxes('leer', 0), base.build(), { load: 'leer', r: 0 });
    for (let l = 0; l < NL; l++) {
      const y = 0.15 + l * LH;
      const grab = at + 1.2 + (NL - 1 - l) * take;          // oberste Lage zuerst
      const lay = journey(TD).begin(begin, [from[0], RH + y, from[2]]).go([[c.x, RH + y, c.z]], way).wait(grab - at).hide().place([from[0], RH + y, from[2]]);
      add('layer', [mb([-0.58, 0, -0.38], [0.58, LH, 0.38], 'cardboard')], lay.build(), { cell: i, layer: l });
    }
    machines.depal.push({ ...c, period: TD, arrive: at, take, layers: NL, layerH: LH, start: at + 1.2 });
  });
  return machines;
}

// -------------------------------------------------------------------------------------------- Ortsnamen, Akustik, Haltepunkte
function places() {
  const P = (name, x0, z0, x1, z1, y0 = -1, y1 = 25) => ({ name, min: [x0, y0, z0], max: [x1, y1, z1] });
  return [
    P('Auflieger West', -75, -6, -60.2, 4), P('Auflieger Ost', 60.2, 12, 75, 17),
    P('Querung', -17.5, -35, -14.5, -21),
    P('Gasse 1', -38, -40, 6, -34.3), P('Gasse 2', -38, -34.3, 6, -27.4), P('Gasse 3', -38, -27.4, 6, -21),
    P('Leitstand', 12, -8, 26, 4, 3.8), P('Steg zu A', 22.5, -26.4, 27, -8, 1.8),
    P('Platz A', 6, -40, 30, -18),
    P('Gang Nordost', 30, -40, 60, -14), P('Nordgang', -60, -40, -38, -14),
    P('Bühne', -44, 4, 14, 14, 3.8), P('Bühne Ost', 14, 4, 20.5, 14, 1.5),
    P('Unter dem Leitstand', 12, -8, 26, 8), P('Unter der Bühne', -42, 4, 14, 14),
    P('Überstieg', -13, -18.7, -11, 2.7, 1.2), P('Kreisel', -30, -14, 8, -2),
    P('Versandgang', 26, -18, 40, 8), P('Mitte', -42, -21, 40, 8),
    P('Südgang', -60, 20, -42, 40), P('Wareneingang', -60, -14, -42, 20),
    P('Depalletierung', -42, 14, -16, 40), P('Gasse 5', -16, 24, 14, 32), P('Tray-Lager', -16, 14, 14, 40),
    P('Platz B', 14, 8, 40, 40), P('Warenausgang', 40, -14, 60, 40),
  ];
}

function acoustics() {
  const A = (name, reverb, x0, z0, x1, z1, y0 = -1, y1 = 25) => ({ name, reverb, min: [x0, y0, z0], max: [x1, y1, z1] });
  return [
    A('auflieger-west', 'trailer', -75, -6, -60.2, 4), A('auflieger-ost', 'trailer', 60.2, 12, 75, 17),
    A('leitstand', 'room', 12, -8, 26, 4, 3.8, 7.5), A('unter-leitstand', 'room', 12, -8, 26, 4, -1, 3.8),
    A('unter-buehne', 'room', -42, 4, -30, 14, -1, 3.8),
    A('hochregal', 'rack', -38, -40, 6, -21), A('traylager', 'rack', -16, 24, 14, 32),
    A('halle', 'hall', -60, -40, 60, 40),
  ];
}

function botHints() {
  const W = Math.PI / 2;   // yaw W = Blick nach Westen, -W = Osten, 0 = Norden, PI = Süden
  const S = STAGE;
  const p = (x, z, yaw, site, y = 0) => ({ x, y, z, yaw, site });
  return { hold: {
    a: [ // nach dem Legen: Zugänge der Verteidiger halten
      p(16.8, -28.8, -W, 'A'), p(8.2, -38.9, -W, 'A'), p(24.2, -34.6, -W, 'A'), p(12.9, -26.6, Math.PI, 'A'),
      p(16.4, 22.4, -W, 'B'), p(29.8, 22.9, -W, 'B'), p(12.6, 9.6, -W, 'B', S), p(20.8, 14.6, Math.PI, 'B'),
    ],
    d: [
      p(27.8, -30, W, 'A'), p(22.2, -34.9, W, 'A'), p(26.6, -23.6, W, 'A'), p(23.8, -18.9, 0, 'A', S), p(17.9, -29.9, W, 'A'),
      p(36.2, 20.2, W, 'B'), p(25.4, 23.6, W, 'B'), p(33.2, 10.4, W, 'B'), p(31.4, 23.2, W, 'B'), p(37.6, 14.8, W, 'B'),
      p(14.2, -2.2, W, 'A', S), p(27.6, -6.2, W, 'B'),
    ],
  } };
}

export { LOADS };
