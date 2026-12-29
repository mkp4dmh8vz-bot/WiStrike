// Kleine Helfer zum Bauen der Oberfläche.

// h('div.klasse#id', { title: 'x', onclick: fn }, 'Text', kind, …)
export function h(sel, props, ...kids) {
  const m = /^([a-z0-9]*)/i.exec(sel)[0] || 'div';
  const e = document.createElement(m);
  for (const p of sel.slice(m.length).match(/[.#][^.#]+/g) || []) {
    if (p[0] === '.') e.classList.add(p.slice(1)); else e.id = p.slice(1);
  }
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else if (k in e && k !== 'list' && k !== 'form') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  add(e, kids);
  return e;
}
function add(e, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) add(e, k); else e.append(k);
  }
}

// Setzt Text nur, wenn er sich geändert hat. Das spart Arbeit in der Bildschleife.
export function text(el, v) { v = String(v); if (el.__t !== v) { el.__t = v; el.textContent = v; } }
export function cls(el, name, on) { on = !!on; const k = '__c_' + name; if (el[k] !== on) { el[k] = on; el.classList.toggle(name, on); } }
export function css(el, prop, v) { const k = '__s_' + prop; if (el[k] !== v) { el[k] = v; el.style.setProperty(prop, v); } }
export function show(el, on) { on = !!on; if (el.__v !== on) { el.__v = on; el.hidden = !on; } }

export const euro = (n) => `${Math.round(n).toLocaleString('de-DE')} €`;
export const clock = (s) => { s = Math.max(0, Math.ceil(s - 0.001)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

const base = new URL('../../assets/icons/', import.meta.url);
// Bild einer Waffe. Fehlt die Datei, bleibt der Name als Text stehen.
export function icon(id, kind = '', alt = '') {
  const img = new Image();
  img.className = kind ? 'ic ic-kill' : 'ic';
  img.alt = alt; img.decoding = 'async'; img.draggable = false;
  img.addEventListener('error', () => { const s = document.createElement('span'); s.className = 'ic-text'; s.textContent = alt || id; img.replaceWith(s); });
  img.src = new URL(`${kind ? kind + '/' : ''}${id}.webp`, base).href;
  return img;
}

// Lesbare Tastennamen
const KEYS = { ControlLeft: 'Strg', ControlRight: 'Strg rechts', ShiftLeft: 'Shift', ShiftRight: 'Shift rechts', Space: 'Leertaste', Tab: 'Tab', Escape: 'Esc',
  Enter: 'Enter', AltLeft: 'Alt', Mouse0: 'Linke Maustaste', Mouse1: 'Mausrad drücken', Mouse2: 'Rechte Maustaste', Mouse3: 'Maustaste 4', Mouse4: 'Maustaste 5',
  WheelUp: 'Mausrad hoch', WheelDown: 'Mausrad runter', CapsLock: 'Feststelltaste', Backspace: 'Rücktaste', ArrowUp: 'Pfeil hoch', ArrowDown: 'Pfeil runter', ArrowLeft: 'Pfeil links', ArrowRight: 'Pfeil rechts' };
let layout = null;
navigator.keyboard?.getLayoutMap?.().then((m) => { layout = m; }).catch(() => {});
export function keyName(code) {
  if (!code) return 'frei';
  if (KEYS[code]) return KEYS[code];
  const l = layout?.get(code);
  if (l) return l.toUpperCase();
  return code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
}
