// Tabellen für den Ton: Welche Klangart ist wie weit zu hören, welcher Klang gehört zu Waffe, Untergrund und Maschine.
import { WEAPONS } from '../core/weapons.js';

// Klangarten.
//   ref    bis zu dieser Entfernung (m) volle Lautstärke
//   roll   wie schnell es danach leiser wird (größer = schneller)
//   range  Hörgrenze in m
//   prio   Vorrang, wenn zu viele Klänge gleichzeitig laufen
//   hrtf   genaue Ortung (kostet mehr Rechenzeit)
//   send   Hallanteil
//   wall   wie stark Wände dämpfen (0..1)
//   up     Quelle liegt so viele Meter über dem gemeldeten Punkt (nur für die Sichtprüfung)
export const KIND = {
  shot:    { ref: 5,   roll: 0.5,  range: 320, prio: 80, hrtf: true,  send: 0.30, wall: 0.9, up: 0 },
  far:     { ref: 5,   roll: 0.42, range: 420, prio: 74, hrtf: true,  send: 0.38, wall: 0.5, up: 0 },
  step:    { ref: 2.5, roll: 0.35, range: 25,  prio: 72, hrtf: true,  send: 0.16, wall: 0.8, up: 0.5 },
  land:    { ref: 3,   roll: 0.35, range: 30,  prio: 73, hrtf: true,  send: 0.20, wall: 0.8, up: 0.5 },
  mech:    { ref: 1.6, roll: 0.6,  range: 20,  prio: 48, hrtf: true,  send: 0.14, wall: 0.9, up: 0 },
  melee:   { ref: 1.6, roll: 0.6,  range: 18,  prio: 50, hrtf: true,  send: 0.14, wall: 0.9, up: 0 },
  shell:   { ref: 1.2, roll: 1.0,  range: 11,  prio: 12, hrtf: false, send: 0.12, wall: 1,   up: 0.2 },
  impact:  { ref: 2.5, roll: 0.7,  range: 55,  prio: 34, hrtf: false, send: 0.22, wall: 0.9, up: 0 },
  body:    { ref: 3,   roll: 0.55, range: 45,  prio: 58, hrtf: true,  send: 0.16, wall: 0.9, up: 0 },
  whiz:    { ref: 1.5, roll: 0.6,  range: 14,  prio: 62, hrtf: true,  send: 0.10, wall: 0,   up: 0 },
  nade:    { ref: 2.5, roll: 0.5,  range: 38,  prio: 66, hrtf: true,  send: 0.22, wall: 0.8, up: 0.1 },
  blast:   { ref: 9,   roll: 0.45, range: 400, prio: 95, hrtf: true,  send: 0.50, wall: 0.6, up: 0.5 },
  bomb:    { ref: 4,   roll: 0.38, range: 75,  prio: 92, hrtf: true,  send: 0.24, wall: 0.7, up: 0.3 },
  machine: { ref: 2.5, roll: 0.75, range: 34,  prio: 18, hrtf: false, send: 0.22, wall: 0.7, up: 0 },
  own:     { ref: 1,   roll: 0,    range: 1e6, prio: 100, hrtf: false, send: 0.16, wall: 0,  up: 0 },
  ui:      { ref: 1,   roll: 0,    range: 1e6, prio: 98, hrtf: false, send: 0,    wall: 0,   up: 0 },
};

// Waffenklasse -> Klangsatz für die Mechanik
const SET = { pistol: 'pistol', smg: 'smg', shotgun: 'shotgun', rifle: 'rifle', sniper: 'sniper', knife: 'knife', grenade: 'grenade', bomb: 'bomb' };
export function weaponSound(id) {
  const w = WEAPONS[id] || WEAPONS.kp9;
  const set = SET[w.cls] || 'pistol';
  const gun = ['pistol', 'smg', 'shotgun', 'rifle', 'sniper'].includes(set);
  return {
    set, gun, auto: !!w.auto, pump: !!w.pump, handBolt: !!w.bolt, silenced: !!w.silenced,
    draw: `draw_${set}`,
    dry: set === 'pistol' || set === 'smg' ? 'dry_pistol' : 'dry_rifle',
    magout: `magout_${set === 'shotgun' ? 'rifle' : set}`,
    magin: `magin_${set === 'shotgun' ? 'rifle' : set}`,
    bolt: set === 'sniper' ? 'bolt_rifle' : `bolt_${set}`,
    cycle: w.pump ? 'pump' : id === 'hochregal338' ? 'cycle_heavy' : 'cycle_sniper',
    shell: set === 'shotgun' ? 'shot' : set === 'rifle' || set === 'sniper' ? 'rifle' : 'pistol',
    shellRate: { stapler50: 0.82, hochregal338: 0.72, komm308: 0.88, kr762: 0.93, durchlauf50: 1.12, takt7: 1.1 }[id] || 1,
    // Gleicher Klangsatz, je Waffe leicht andere Tonhöhe
    rate: { komp357: 1.05, stapler50: 0.86, wp45: 0.96, durchlauf50: 0.92, takt7: 1.07, kr762: 0.95, wr556: 1.05, wr223: 1.1, hochregal338: 0.9, schuett12: 1.04 }[id] || 1,
    // Knall im Überschall: Kugeln knallen am Ohr statt nur zu zischen
    fast: set === 'rifle' || set === 'sniper' || id === 'durchlauf50' || id === 'komp357',
  };
}

// Oberfläche -> vorhandener Klang. Fehlende Oberflächen nutzen einen verwandten Klang.
const STEP = { sheet: ['metal', 1.12], mesh: ['grating', 1.1], glass: ['plastic', 1.2], flesh: ['rubber', 1.1], ladder: ['ladder', 1], fir: ['cardboard', 1.2] };
const STEPS = ['concrete', 'metal', 'grating', 'roller', 'rubber', 'wood', 'cardboard', 'plastic'];
export function stepSound(mat) {
  if (STEPS.includes(mat)) return [mat, 1];
  return STEP[mat] || ['concrete', 1];
}
const HITS = ['concrete', 'metal', 'sheet', 'grating', 'mesh', 'roller', 'rubber', 'cardboard', 'wood', 'plastic', 'glass'];
export const hitSound = (mat) => (mat === 'flesh' ? 'hit_body' : mat === 'fir' ? 'hit_cardboard' : `hit_${HITS.includes(mat) ? mat : 'concrete'}`);
// Granate springt auf: harte, metallische, hölzerne oder weiche Fläche
export const bounceSound = (mat) => `bounce_${{ metal: 'metal', sheet: 'metal', grating: 'metal', mesh: 'metal', roller: 'metal', wood: 'wood', plastic: 'wood', cardboard: 'soft', rubber: 'soft', flesh: 'soft', fir: 'soft' }[mat] || 'hard'}`;
export const knifeSound = (mat) => (['metal', 'sheet', 'grating', 'mesh', 'roller', 'concrete', 'glass'].includes(mat) ? 'knife_metal' : 'knife_cardboard');
export const RICOCHET = { concrete: 0.3, metal: 0.5, roller: 0.5, grating: 0.25, sheet: 0.12 };

// Maschinen der Anlage.
//   loop          Dauergeräusch
//   drive, rail   Geräusch der Fahrt, Tonhöhe und Pegel nach Geschwindigkeit; top = Höchstgeschwindigkeit in m/s
//   hoist         Geräusch der Hubbewegung; hoistTop = Höchstgeschwindigkeit
//   start, stop, brake, idle   Einzelklänge beim Anfahren, Halten, Bremsen und kurz nach dem Halt
//   extra         zufällige Einzelklänge: every = Abstand in s von, bis
//   beep          Warnton während der Fahrt
//   run           ohne Mover: fährt entlang der Größe selbst hin und her
export const MACHINE = {
  conveyor:  { loop: 'roller_loop', range: 24, extra: [{ name: 'roller_clack', every: [1.5, 5] }] },
  gravity:   { loop: 'roller_loop', gain: 0.45, rate: 0.86, range: 18, extra: [{ name: 'roller_clack', every: [2.5, 7] }] },
  chain:     { loop: 'chain_loop', range: 24, extra: [{ name: 'corner', every: [6, 13], gain: 0.8 }] },
  belt:      { loop: 'belt_loop', range: 22 },
  traylane:  { loop: 'belt_loop', rate: 1.22, gain: 0.8, range: 22, extra: [{ name: 'tray_shift', every: [1.6, 4.5], gain: 0.6 }] },
  corner:    { extra: [{ name: 'corner', every: [4, 7] }], range: 26 },
  crane:     { drive: 'crane_drive_loop', rail: 'crane_rail_loop', hoist: 'crane_hoist_loop', top: 4, hoistTop: 1.5, start: 'crane_start', brake: 'crane_brake', idle: 'crane_fork', range: 48, ref: 4 },
  hoist:     { hoist: 'crane_hoist_loop', hoistTop: 1.5, idle: 'crane_fork', range: 34 },
  traycrane: { drive: 'tray_loop', hoist: 'tray_loop', top: 6, hoistTop: 3, stop: 'tray_shift', range: 34, run: { speed: 6, accel: 4.2, wait: 1.1 } },
  transfer:  { drive: 'transfer_loop', rail: 'crane_rail_loop', top: 2.5, start: 'crane_start', brake: 'crane_brake', beep: 'beeper', range: 34 },
  lift:      { hoist: 'lift_loop', hoistTop: 1, start: 'lift_clunk', stop: 'lift_clunk', range: 28 },
  pallet:    { drive: 'roller_loop', top: 1.4, gain: 0.3, range: 14 },
  depal:     { loop: 'vacuum_loop', gain: 0.7, range: 26, extra: [{ name: 'depal', every: [3.5, 6.5] }] },
  com:       { loop: 'belt_loop', gain: 0.7, range: 28, extra: [{ name: 'tray_shift', every: [1.0, 2.6], gain: 0.8 }, { name: 'corner', every: [3, 7], gain: 0.8 }] },
  wrapper:   { loop: 'wrapper_loop', range: 26 },
  vent:      { loop: 'vent_loop', range: 30, ref: 4 },
  cabinet:   { loop: 'hum_loop', range: 9, ref: 1.2, gain: 0.8 },
  server:    { loop: 'hum_loop', rate: 1.25, range: 14 },
  dock:      { loop: 'vent_loop', rate: 0.8, gain: 0.35, range: 20, extra: [{ name: 'gate_far', every: [28, 70], gain: 0.9 }] },
  beeper:    { extra: [{ name: 'beeper', every: [2, 2] }], range: 26 },
};
// Andere Bezeichnungen aus den Map-Daten. Reihenfolge zählt, erster Treffer gilt.
const ALIAS = [[/tray.*(crane|kran|rbg|shuttle)/, 'traycrane'], [/hoist|hub/, 'hoist'], [/crane|kran|rbg|asrs/, 'crane'], [/transfer|shuttle|carriage|wagen|car$/, 'transfer'],
  [/lift|heber|elevator/, 'lift'], [/corner|turn|ecke|umsetz/, 'corner'], [/chain|kette/, 'chain'], [/tray/, 'traylane'], [/belt|gurt/, 'belt'],
  [/grav|gefaelle/, 'gravity'], [/convey|roll|bahn/, 'conveyor'], [/depal|grip|vac|sauger/, 'depal'], [/wrap|folie|wickel/, 'wrapper'], [/com|stack|pack/, 'com'],
  [/vent|fan|luft|hvac|air/, 'vent'], [/server|rack|pc|desk/, 'server'], [/cabinet|schrank|hum|trafo/, 'cabinet'], [/dock|gate|tor|door/, 'dock'], [/beep|warn/, 'beeper'], [/pallet/, 'pallet']];
export function machineFor(kind) {
  const k = String(kind || '').toLowerCase();
  if (MACHINE[k]) return MACHINE[k];
  for (const [re, name] of ALIAS) if (re.test(k)) return MACHINE[name];
  return null;
}

// Hallräume: wie stark der Hall ist und welches Grundrauschen dort läuft
export const ROOM = {
  hall:    { wet: 1.0,  bed: 'bed_hall',    bedGain: 1 },
  rack:    { wet: 0.8,  bed: 'bed_rack',    bedGain: 1 },
  room:    { wet: 0.65, bed: 'bed_room',    bedGain: 1 },
  trailer: { wet: 0.75, bed: 'bed_trailer', bedGain: 1 },
  outdoor: { wet: 0.5,  bed: 'bed_outdoor', bedGain: 1 },
};
