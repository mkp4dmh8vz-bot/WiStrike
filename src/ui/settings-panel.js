// Einstellungen: Maus und Tasten, Bild, Ton, Fadenkreuz.
import { DEFAULTS, DEFAULT_BINDS, saveSettings } from '../core/settings.js';
import { h, keyName } from './dom.js';

const ACTIONS = [
  ['forward', 'Vorwärts'], ['back', 'Rückwärts'], ['left', 'Links'], ['right', 'Rechts'], ['jump', 'Springen'], ['crouch', 'Ducken'], ['walk', 'Schleichen'],
  ['fire', 'Schießen'], ['altfire', 'Zielfernrohr, zweiter Angriff'], ['reload', 'Nachladen'], ['use', 'Benutzen, legen, entschärfen'], ['drop', 'Waffe ablegen'], ['inspect', 'Waffe betrachten'],
  ['slot1', 'Hauptwaffe'], ['slot2', 'Pistole'], ['slot3', 'Messer'], ['slot4', 'Granaten'], ['slot5', 'Sprengsatz'], ['lastweapon', 'Letzte Waffe'], ['nextweapon', 'Nächste Waffe'], ['prevweapon', 'Vorige Waffe'],
  ['buy', 'Kaufmenü'], ['map', 'Karte und Pings'], ['score', 'Punkteliste'], ['chat', 'Chat an alle'], ['teamchat', 'Chat ans Team'],
];

export function createSettingsPanel({ root, settings, onChange, bus }) {
  const save = (what) => { saveSettings(settings); onChange?.(what); };
  let capture = null;

  const range = (label, get, set, min, max, step, fmt = (v) => v) => {
    const out = h('output', fmt(get()));
    const id = 'r' + Math.random().toString(36).slice(2, 8);
    const inp = h('input', { type: 'range', id, min, max, step, value: get(), oninput: () => { set(+inp.value); out.textContent = fmt(get()); save(label); } });
    return h('div.row', h('label', { htmlFor: id }, label), inp, out);
  };
  const check = (label, get, set, note) => {
    const inp = h('input', { type: 'checkbox', checked: get(), onchange: () => { set(inp.checked); save(label); } });
    return h('label.row.chk', h('span', label, note ? h('small', note) : null), inp);
  };
  const choice = (label, opts, get, set, note) => {
    const group = h('div.seg', opts.map(([v, n]) => h('button', { type: 'button', ariaPressed: String(get() === v), onclick: (e) => { set(v); for (const b of group.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); save(label); } }, n)));
    return h('div.row', h('span', label, note ? h('small', note) : null), group);
  };
  const num = (d) => (v) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (v) => Math.round(v * 100) + ' %';

  function binds() {
    const list = h('div.binds');
    const draw = () => list.replaceChildren(...ACTIONS.map(([a, n]) => h('div.row', h('span', n), h('div.keys',
      [0, 1].map((i) => h('button.key', { type: 'button', onclick: (e) => listen(a, i, e.currentTarget) }, keyName(settings.binds[a]?.[i])))))));
    function listen(a, i, btn) {
      capture?.(); btn.textContent = 'Taste drücken'; btn.classList.add('wait');
      const done = (code) => {
        stop();
        if (code && code !== 'Escape') {
          for (const k of Object.keys(settings.binds)) if (k !== 'menu') settings.binds[k] = settings.binds[k].filter((c) => c !== code);
          const l = [...(settings.binds[a] || [])]; l[i] = code; settings.binds[a] = l.filter(Boolean); save('binds');
        } else if (code === 'Escape') { /* unverändert */ }
        draw();
      };
      const kd = (e) => { e.preventDefault(); e.stopPropagation(); done(e.code); };
      const md = (e) => { e.preventDefault(); e.stopPropagation(); done('Mouse' + e.button); };
      const wh = (e) => { e.preventDefault(); done(e.deltaY > 0 ? 'WheelDown' : 'WheelUp'); };
      const stop = () => { capture = null; removeEventListener('keydown', kd, true); removeEventListener('mousedown', md, true); removeEventListener('wheel', wh, { capture: true }); btn.classList.remove('wait'); };
      capture = () => { stop(); draw(); };
      setTimeout(() => { if (!capture) return; addEventListener('keydown', kd, true); addEventListener('mousedown', md, true); addEventListener('wheel', wh, { capture: true, passive: false }); }, 0);
    }
    draw();
    return h('div', list, h('button.ghost', { type: 'button', onclick: () => { settings.binds = structuredClone(DEFAULT_BINDS); save('binds'); draw(); } }, 'Tasten zurücksetzen'));
  }

  function cross() {
    const c = settings.crosshair;
    const pv = h('div.cross-pv', h('div.cross', h('i.l'), h('i.r'), h('i.t'), h('i.b'), h('i.d')));
    const x = pv.firstChild;
    const paint = () => { for (const [k, v] of [['--gap', c.gap + 'px'], ['--len', c.size * 2 + 'px'], ['--th', c.thickness + 'px'], ['--col', c.color]]) x.style.setProperty(k, v); x.style.opacity = c.alpha; x.classList.toggle('dot', c.dot); x.classList.toggle('line', c.outline); };
    paint(); const S = (k) => (v) => { c[k] = v; paint(); };
    const colors = [['#5dff7b', 'Grün'], ['#ffffff', 'Weiß'], ['#ffe14d', 'Gelb'], ['#4de1ff', 'Cyan'], ['#ff6ad5', 'Pink']];
    const sw = h('div.sw', colors.map(([v, n]) => h('button', { type: 'button', title: n, ariaLabel: n, ariaPressed: String(c.color === v), style: { background: v }, onclick: (e) => { c.color = v; paint(); for (const b of sw.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); save('crosshair'); } })));
    return h('div', pv, h('div.row', h('span', 'Farbe'), sw),
      range('Länge', () => c.size, S('size'), 1, 14, 0.5, num(1)), range('Abstand', () => c.gap, S('gap'), 0, 14, 1), range('Dicke', () => c.thickness, S('thickness'), 1, 6, 1), range('Deckkraft', () => c.alpha, S('alpha'), 0.2, 1, 0.05, pct),
      check('Bewegt sich mit der Streuung', () => c.dynamic, S('dynamic')), check('Punkt in der Mitte', () => c.dot, S('dot')), check('Dunkler Rand', () => c.outline, S('outline')));
  }

  const TABS = {
    'Maus und Tasten': () => h('div',
      range('Empfindlichkeit', () => settings.sens, (v) => { settings.sens = v; }, 0.2, 8, 0.05, num(2)),
      range('Empfindlichkeit im Zielfernrohr', () => settings.zoomSens, (v) => { settings.zoomSens = v; }, 0.3, 2, 0.05, num(2)),
      check('Maus umkehren', () => settings.invertY, (v) => { settings.invertY = v; }),
      check('Rohe Mausdaten', () => settings.rawMouse, (v) => { settings.rawMouse = v; }, 'ohne Mausbeschleunigung von Windows'),
      check('Ducken als Umschalter', () => settings.crouchToggle, (v) => { settings.crouchToggle = v; }),
      check('Automatisch nachladen', () => settings.autoReload, (v) => { settings.autoReload = v; }, 'sobald das Magazin leer ist'),
      h('h3', 'Tastenbelegung'), binds()),
    Bild: () => h('div',
      choice('Qualität', [['auto', 'Automatisch'], ['niedrig', 'Niedrig'], ['mittel', 'Mittel'], ['hoch', 'Hoch']], () => settings.quality, (v) => { settings.quality = v; }, 'Ruckelt es, eine Stufe runter'),
      check('Auflösung anpassen', () => settings.dynRes, (v) => { settings.dynRes = v; }, 'wird etwas unschärfer, statt zu ruckeln. Gut für Laptops'),
      range('Sichtfeld', () => settings.fov, (v) => { settings.fov = v; }, 75, 100, 1, (v) => v + ' °'),
      check('Vollbild beim Spielen', () => settings.fullscreen, (v) => { settings.fullscreen = v; }, 'nötig, damit Strg+W beim Ducken nicht den Tab schließt'),
      check('Radar dreht sich mit', () => settings.radarRotate, (v) => { settings.radarRotate = v; }),
      check('Bildrate anzeigen', () => settings.showFps, (v) => { settings.showFps = v; })),
    Ton: () => h('div',
      range('Gesamt', () => settings.vol.master, (v) => { settings.vol.master = v; }, 0, 1, 0.01, pct), range('Waffen und Schritte', () => settings.vol.effects, (v) => { settings.vol.effects = v; }, 0, 1, 0.01, pct),
      range('Anlage', () => settings.vol.ambience, (v) => { settings.vol.ambience = v; }, 0, 1, 0.01, pct), range('Signale', () => settings.vol.voice, (v) => { settings.vol.voice = v; }, 0, 1, 0.01, pct), range('Menü', () => settings.vol.ui, (v) => { settings.vol.ui = v; }, 0, 1, 0.01, pct)),
    Fadenkreuz: cross,
  };
  const body = h('div.set-body'), nav = h('nav.tabs');
  const el = h('div.sheet', { hidden: true, role: 'dialog', ariaLabel: 'Einstellungen' }, h('div.sheet-in', h('header', h('h2', 'Einstellungen'), h('button.ghost', { type: 'button', onclick: () => api.hide() }, 'Fertig')), nav, body));
  let onClose = null;
  function tab(name) {
    capture?.();
    nav.replaceChildren(...Object.keys(TABS).map((n) => h('button', { type: 'button', ariaSelected: String(n === name), role: 'tab', onclick: () => { bus.emit('ui', { kind: 'click' }); tab(n); } }, n)));
    body.replaceChildren(TABS[name]()); body.scrollTop = 0;
  }
  root.append(el);
  const api = {
    show(cb) { onClose = cb; tab('Maus und Tasten'); el.hidden = false; bus.emit('ui', { kind: 'open' }); },
    hide() { if (el.hidden) return; capture?.(); el.hidden = true; bus.emit('ui', { kind: 'close' }); const c = onClose; onClose = null; c?.(); },
    get open() { return !el.hidden; },
    get capturing() { return !!capture; },
    reset() { Object.assign(settings, structuredClone(DEFAULTS)); save('alles'); },
  };
  return api;
}
