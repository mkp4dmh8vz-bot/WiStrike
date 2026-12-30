// Einstellungen des Spielers, gespeichert im Browser.
export const DEFAULT_BINDS = {
  forward: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
  jump: ['Space'], crouch: ['ControlLeft', 'KeyC'], walk: ['ShiftLeft'],
  fire: ['Mouse0'], altfire: ['Mouse2'], reload: ['KeyR'], use: ['KeyE'], drop: ['KeyG'], inspect: ['KeyF'],
  slot1: ['Digit1'], slot2: ['Digit2'], slot3: ['Digit3'], slot4: ['Digit4'], slot5: ['Digit5'],
  lastweapon: ['KeyQ'], nextweapon: ['WheelDown'], prevweapon: ['WheelUp'],
  buy: ['KeyB'], map: ['KeyM'], score: ['Tab'], chat: ['KeyY', 'Enter'], teamchat: ['KeyU'], menu: ['Escape'],
};
export const DEFAULTS = {
  name: '', sens: 2.0, zoomSens: 1.0, invertY: false, rawMouse: true,
  fov: 90, quality: 'auto',            // 'niedrig' | 'mittel' | 'hoch' | 'auto'
  vol: { master: 0.8, effects: 1.0, ambience: 0.7, ui: 0.8, voice: 0.9 },
  crosshair: { size: 5, gap: 3, thickness: 2, color: '#5dff7b', dot: false, dynamic: true, outline: true, alpha: 1 },
  radarRotate: true, showFps: false, autoReload: true, crouchToggle: false, fullscreen: true, dynRes: true,
  // zuletzt gewählte Partie-Einstellungen
  match: { mode: 'bomb', roundsToWin: 7, bots: true, botLevel: 1 },
  binds: DEFAULT_BINDS,
};
const KEY = 'wistrike.settings.v1';
const merge = (d, s) => {
  if (Array.isArray(d)) return Array.isArray(s) ? s : d;
  if (d && typeof d === 'object') {
    const o = {};
    for (const k of Object.keys(d)) o[k] = merge(d[k], s?.[k]);
    return o;
  }
  return typeof s === typeof d ? s : d;
};
export function loadSettings() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* privates Fenster */ }
  return merge(DEFAULTS, s);
}
export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* nicht speicherbar, egal */ }
}
