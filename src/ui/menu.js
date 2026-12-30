// Hauptmenü im Stil eines Leitstands: links das laufende Anlagenbild, rechts die Bedienung, unten die Meldezeile.
// Dazu Teamwahl und Pausenmenü.
import { TEAM, VERSION } from '../core/const.js';
import { saveSettings } from '../core/settings.js';
import { h } from './dom.js';
import { plantView } from './plan.js';
import { createSettingsPanel } from './settings-panel.js';

const LEVELS = ['Azubi', 'Geselle', 'Techniker', 'Meister'];

export function createMenu({ root, bus, settings, mapData, onHost, onJoin, onSolo, onSettings, onTest }) {
  const click = () => bus.emit('ui', { kind: 'click' });
  const panel = createSettingsPanel({ root, settings, bus, onChange: onSettings });

  // ---------------------------------------------------------------- Bedienfeld rechts
  const m = settings.match;
  const seg = (label, opts, get, set) => {
    const g = h('div.seg', { role: 'group', ariaLabel: label }, opts.map(([v, n]) => h('button', { type: 'button', ariaPressed: String(get() === v), onclick: (e) => { click(); set(v); saveSettings(settings); for (const b of g.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); sync(); } }, n)));
    return h('div.field', h('span', label), g);
  };
  const name = h('input#name', { maxLength: 16, autocomplete: 'off', spellcheck: false, placeholder: 'Wie sollen dich andere sehen?', value: settings.name, oninput: () => { settings.name = name.value.trim(); saveSettings(settings); name.removeAttribute('aria-invalid'); } });
  const code = h('input#code', { maxLength: 5, autocomplete: 'off', spellcheck: false, placeholder: 'ABCDE', oninput: () => { code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); joinBtn.disabled = code.value.length < 5; } });
  const joinBtn = h('button.act', { type: 'submit', disabled: true }, 'Beitreten');
  const hostBtn = h('button.act.main', { type: 'button', onclick: () => go(onHost) }, 'Raum öffnen');
  const soloBtn = h('button.act', { type: 'button', onclick: () => go(onSolo) }, 'Allein gegen Bots');
  const joinForm = h('form.join', { onsubmit: (e) => { e.preventDefault(); go(() => onJoin(code.value)); } }, h('label', { htmlFor: 'code' }, 'Raumcode'), h('div', code, joinBtn));
  // Verlauf beim Verbinden, damit man sieht, an welcher Stelle es hakt
  const steps = h('ol.steps', { hidden: true });
  const testBtn = h('button.ghost', { type: 'button', onclick: () => { click(); netTest(); } }, 'Verbindung testen');
  const roundsField = seg('Runden bis zum Sieg', [[5, '5'], [7, '7'], [13, '13']], () => m.roundsToWin, (v) => { m.roundsToWin = v; });
  const levelField = seg('Stärke der Bots', LEVELS.map((n, i) => [i, n]), () => m.botLevel, (v) => { m.botLevel = v; });
  const side = h('div.panel',
    h('div.field', h('label', { htmlFor: 'name' }, 'Dein Name'), name),
    h('div.play', hostBtn, h('p', 'Du hostest. Freunde kommen über deinen Link dazu, freie Plätze füllen Bots.'), joinForm, steps, soloBtn, testBtn),
    h('div.match', h('h2', 'Einstellungen für deinen Raum'),
      seg('Spielart', [['bomb', 'Sprengsatz'], ['dm', 'Warmspielen']], () => m.mode, (v) => { m.mode = v; }),
      roundsField,
      seg('Bots auffüllen', [[true, 'Ja'], [false, 'Nein']], () => m.bots, (v) => { m.bots = v; }),
      levelField));
  function sync() { roundsField.hidden = m.mode !== 'bomb'; levelField.hidden = !m.bots; }
  sync();
  function go(fn) {
    click();
    if (!settings.name) { name.setAttribute('aria-invalid', 'true'); name.focus(); message('Trag zuerst oben einen Namen ein.', 'warn'); return; }
    fn();
  }

  // ---------------------------------------------------------------- Rahmen
  const canvas = h('canvas.plant', { ariaLabel: 'Anlage von oben, Paletten und Kräne in Bewegung', role: 'img' });
  const lamp = h('i.lamp'), msg = h('span.msg', { role: 'status' }), barFill = h('i'), bar = h('u.load', barFill), stamp = h('time');
  const el = h('div.menu',
    h('header.head', h('h1', 'WiStrike'), h('nav', h('button.ghost', { type: 'button', onclick: () => { click(); help.hidden = false; } }, 'Steuerung'), h('button.ghost', { type: 'button', onclick: () => { click(); panel.show(); } }, 'Einstellungen'))),
    h('main', h('div.stage', canvas), side),
    h('footer.alarm', lamp, stamp, msg, bar, h('span.ver', 'Version ' + VERSION)));
  const plant = plantView(canvas, mapData);

  const K = (k, t) => h('li', h('kbd', k), h('span', t));
  const help = h('div.sheet', { hidden: true, role: 'dialog', ariaLabel: 'Steuerung' }, h('div.sheet-in', h('header', h('h2', 'Steuerung'), h('button.ghost', { type: 'button', onclick: () => { help.hidden = true; } }, 'Fertig')),
    h('div.help', h('ul', K('W A S D', 'Laufen'), K('Shift', 'Schleichen, macht keine Geräusche'), K('Strg', 'Ducken, zweite Taste C'), K('Leertaste', 'Springen'), K('Maus links', 'Schießen'), K('Maus rechts', 'Zielfernrohr, Granate kurz werfen'), K('R', 'Nachladen')),
      h('ul', K('B', 'Kaufmenü am Rundenanfang'), K('M', 'Karte. Klick setzt einen Ping fürs Team'), K('E', 'Sprengsatz legen oder entschärfen, Waffe aufheben'), K('1 bis 5', 'Waffe wählen'), K('Q', 'Letzte Waffe'), K('G', 'Waffe ablegen'), K('Tab', 'Punkteliste'), K('Y / U', 'Chat an alle / ans Team')),
      h('div.how', h('h3', 'Worum es geht'), h('p', 'Saboteure legen den Sprengsatz auf Platz A oder B. Der Werkschutz verhindert das oder entschärft ihn. Geld gibt es für Abschüsse, Sprengsatz und Rundensiege.'),
        h('p', 'Auf Rollenbahnen, Paletten und Hebern kannst du mitfahren. Am schnellsten geht es auf den beiden Gurten oben auf der Bühne, einer je Richtung. Regalbediengeräte in den Gassen überfahren dich.'),
        h('p', 'Spiel im Vollbild mit Chrome oder Edge. Sonst schließt Strg+W beim Ducken den Tab.')))));
  const testList = h('ul.net'), testSum = h('p.net-sum'), testCopy = h('button.act', { type: 'button', hidden: true }, 'Ergebnis kopieren');
  const test = h('div.sheet', { hidden: true, role: 'dialog', ariaLabel: 'Verbindungstest' }, h('div.sheet-in', h('header', h('h2', 'Verbindungstest'), h('button.ghost', { type: 'button', onclick: () => { test.hidden = true; } }, 'Fertig')),
    h('div.net-body', h('p', 'Prüft, ob dein Netz Mehrspieler zulässt. Am besten testen Host und Mitspieler beide.'), testList, testSum, testCopy)));
  let testing = false;
  async function netTest() {
    test.hidden = false; if (testing) return; testing = true;
    testList.replaceChildren(); testSum.textContent = 'Dauert etwa 15 Sekunden.'; testSum.className = 'net-sum'; testCopy.hidden = true;
    const rows = new Map();
    try {
      const r = await onTest((l) => { let li = rows.get(l.name); if (!li) { li = h('li', h('i.lamp'), h('b', l.name), h('span')); rows.set(l.name, li); testList.append(li); } li.firstChild.className = 'lamp ' + (l.ok === null ? '' : l.ok ? 'ok' : 'error'); li.lastChild.textContent = l.text; });
      testSum.textContent = r.text; testSum.className = 'net-sum ' + (r.ok ? 'ok' : 'no'); testCopy.hidden = false;
      testCopy.onclick = async () => { click(); const t = `WiStrike Verbindungstest (Version ${VERSION})\n${r.lines.map((l) => `${l.ok ? 'OK' : 'NEIN'}  ${l.name}: ${l.text}`).join('\n')}\n${r.text}`; try { await navigator.clipboard.writeText(t); testCopy.textContent = 'Kopiert'; } catch { testCopy.textContent = 'Kopieren gesperrt'; } setTimeout(() => { testCopy.textContent = 'Ergebnis kopieren'; }, 2500); };
    } catch (e) { console.error(e); testSum.textContent = 'Der Test ist abgebrochen: ' + e.message; testSum.className = 'net-sum no'; }
    testing = false;
  }
  root.append(el, help, test);

  function message(text, kind = 'info', progress = null) {
    msg.textContent = text; lamp.className = 'lamp ' + kind;
    const d = new Date(); stamp.textContent = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    bar.hidden = progress == null; if (progress != null) barFill.style.transform = `scaleX(${Math.max(0.01, Math.min(1, progress))})`;
  }

  // ---------------------------------------------------------------- Teamwahl
  const teamGrid = h('div.teams'), teamTitle = h('h2', 'Team wählen'), roomInfo = h('div.room');
  const teams = h('div.over', { hidden: true }, h('div.over-in', teamTitle, teamGrid, roomInfo));
  root.append(teams);
  function showTeams(client, cb, room) {
    const count = (t) => client.view.players.filter((p) => p.team === t && !p.bot).length;
    const names = (t) => client.view.players.filter((p) => p.team === t && !p.bot).map((p) => p.name).join(', ');
    const pick = (t) => { click(); teams.hidden = true; cb(t); };
    const card = (t) => h(`button.team.${t}`, { type: 'button', onclick: () => pick(t) }, h('b', TEAM[t].name), h('span', t === 'a' ? 'Sprengsatz auf Platz A oder B legen' : 'Anlage schützen, Sprengsatz entschärfen'), h('em', count(t) ? `${names(t)}` : 'noch niemand'));
    teamGrid.replaceChildren(card('a'), card('d'), h('button.team.auto', { type: 'button', onclick: () => pick('auto') }, h('b', 'Egal'), h('span', 'dahin, wo jemand fehlt')));
    roomBox(roomInfo, room); teams.hidden = false; teamGrid.firstChild.focus({ preventScroll: true });
  }
  // Zeile „wie gut ist der Raum erreichbar“ in Teamwahl und Pausenmenü
  let reach = null;
  function setReach(r = reach) { reach = r; for (const e of root.querySelectorAll('.reach')) { e.textContent = r?.text || ''; e.hidden = !r; e.classList.toggle('bad', !!r?.bad); } }
  function roomBox(box, room) {
    box.replaceChildren(); if (!room?.code) return;
    const b = h('button.act', { type: 'button', onclick: async () => { click(); try { await navigator.clipboard.writeText(room.link); b.textContent = 'Kopiert'; } catch { b.textContent = room.link; } setTimeout(() => { b.textContent = 'Link kopieren'; }, 2500); } }, 'Link kopieren');
    box.append(h('span', 'Raum'), h('b.code', room.code), b, h('p.reach')); setReach();
  }

  // ---------------------------------------------------------------- Pause
  const pauseList = h('div.pause-list'), pauseRoom = h('div.room'), pauseHost = h('div.pause-host');
  const pause = h('div.over', { hidden: true }, h('div.over-in.pause', h('h2', 'Pause'), pauseList, pauseRoom, pauseHost));
  root.append(pause);
  function showPause(o) {
    const b = (t, fn, c = '') => h('button.act' + c, { type: 'button', onclick: () => { click(); fn(); } }, t);
    pauseList.replaceChildren(b('Weiterspielen', o.resume, '.main'), b('Team wechseln', o.team), b('Einstellungen', () => panel.show()), b('Spiel verlassen', o.leave));
    roomBox(pauseRoom, o.room); pauseHost.replaceChildren();
    if (o.admin) {
      pauseHost.append(h('h3', 'Du bist Host'),
        seg('Bots auffüllen', [[true, 'Ja'], [false, 'Nein']], () => m.bots, (v) => { m.bots = v; o.admin({ t: 'option', key: 'bots', value: v }); }),
        seg('Stärke der Bots', LEVELS.map((n, i) => [i, n]), () => m.botLevel, (v) => { m.botLevel = v; o.admin({ t: 'option', key: 'botLevel', value: v }); }),
        b('Partie neu starten', () => { o.admin({ t: 'restart' }); o.resume(); }));
    }
    pause.hidden = false;
  }

  // Zeile im Verlauf ergänzen. Die vorige Zeile gilt damit als erledigt.
  function step(text, art = 'info') {
    if (text == null) { steps.replaceChildren(); steps.hidden = true; return; }
    const prev = steps.lastChild; if (prev && prev.textContent === text) return;
    if (prev && prev.className === 'run') prev.className = art === 'schlecht' ? 'bad' : 'ok';
    steps.hidden = false; steps.append(h('li.' + ({ gut: 'ok', schlecht: 'bad' }[art] || 'run'), text));
  }

  return {
    el, panel, message, showTeams, showPause, roomBox, step, setReach,
    hidePause() { pause.hidden = true; }, hideTeams() { teams.hidden = true; },
    get pauseOpen() { return !pause.hidden; }, get teamsOpen() { return !teams.hidden; },
    show(joinCode) { el.hidden = false; plant.start(); if (joinCode) { code.value = joinCode; joinBtn.disabled = joinCode.length < 5; joinForm.classList.add('ready'); } },
    hide() { el.hidden = true; help.hidden = true; test.hidden = true; plant.stop(); },
    busy(on) { for (const b of [hostBtn, soloBtn]) b.disabled = on; joinBtn.disabled = on || code.value.length < 5; },
  };
}
