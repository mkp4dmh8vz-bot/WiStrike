// Kaufmenü. Bedienung wie gewohnt: B öffnet, Ziffer wählt die Spalte, zweite Ziffer kauft. Maus geht auch.
import { BUY_MENU, WEAPONS, GEAR } from '../core/weapons.js';
import { h, text, cls, euro, icon } from './dom.js';

const item = (id) => WEAPONS[id] || GEAR[id];
const RATE = {
  // Werte für die Balken, 0 bis 1
  dmg: (w) => Math.min(1, (w.dmg * (w.pellets || 1)) / 120),
  rate: (w) => Math.min(1, w.rpm / 860),
  acc: (w) => Math.max(0.05, 1 - Math.min(1, ((w.spread.zoom ?? w.spread.stand) * 0.7 + w.recoil.up * 0.35) / 2.6)),
  move: (w) => Math.max(0.05, (w.speed - 4.4) / 1.9),
  pen: (w) => w.pen,
};
const INFO = {
  vest: 'Fängt einen Teil des Schadens an Brust, Bauch und Armen ab.',
  vesthelm: 'Wie die Weste, dazu Schutz bei Kopftreffern.',
  kit: 'Entschärfen dauert 5 statt 10 Sekunden.',
  he: 'Explodiert nach kurzer Zeit. Am besten in Gruppen oder hinter Deckung.',
  flash: 'Blendet jeden, der hinsieht. Zwei Stück möglich.',
  smoke: 'Dichter Rauch für 18 Sekunden, nimmt jede Sicht.',
  fire: 'Setzt den Boden 7 Sekunden in Brand und sperrt Durchgänge.',
};

export function createBuyMenu({ root, bus, settings }) {
  const cells = {};
  let client = null, open = false, col = 0, hover = null;
  const cols = BUY_MENU.map((c) => {
    const list = h('ol');
    const box = h('section.bcol', { dataset: { key: c.key } }, h('h3', h('kbd', String(c.key)), c.name), list);
    c.items.forEach((id) => {
      const it = item(id);
      const b = h('button.bitem', { type: 'button', onclick: () => buy(id), onmouseenter: () => { focus(id); bus.emit('ui', { kind: 'hover' }); }, onfocus: () => focus(id) },
        h('kbd'), icon(id, '', it.name), h('span.bn', it.name), h('span.bp', euro(it.price)));
      cells[id] = { b, li: h('li', b), it };
      list.append(cells[id].li);
    });
    return { ...c, box, list };
  });
  const D = {};
  const bar = (k, name) => h('div.stat', h('span', name), h('u', D[k] = h('i')));
  const el = h('div.buy', { hidden: true },
    h('header', h('h2', 'Kaufmenü'), D.team = h('span.bteam'), h('div.bmoney', D.money = h('b')), D.time = h('span.btime')),
    h('div.bgrid', cols.map((c) => c.box)),
    h('aside.bdetail', D.pic = h('div.bpic'), D.name = h('h3'), D.info = h('p'),
      D.stats = h('div.stats', bar('dmg', 'Schaden'), bar('rate', 'Feuerrate'), bar('acc', 'Genauigkeit'), bar('pen', 'gegen Weste'), bar('move', 'Tempo')), D.msg = h('p.bmsg')),
    h('footer', h('span', h('kbd', '1'), '–', h('kbd', '6'), ' Spalte, dann Ziffer zum Kaufen'), h('span', h('kbd', 'B'), ' schließt')));
  root.append(el);

  const REASON = { money: 'Dafür reicht das Geld nicht.', owned: 'Hast du schon.', full: 'Mehr davon kannst du nicht tragen.', time: 'Die Kaufzeit ist vorbei.', zone: 'Kaufen geht nur am Startpunkt.', team: 'Gibt es nur für das andere Team.' };
  bus.on('buy', (e) => { if (!open) return; D.msg.textContent = e.ok ? `${item(e.item)?.name || ''} gekauft` : REASON[e.reason] || 'Geht gerade nicht.'; D.msg.className = 'bmsg ' + (e.ok ? 'ok' : 'no'); });

  function buy(id) { client?.cmd.buy(id); }
  function visible(id) { const t = client?.view.me.team; const it = item(id); return !it.team || it.team === t; }
  function owned(id) {
    const m = client.view.me, s = m.slots || {};
    if (id === 'vest') return m.armor >= 100; if (id === 'vesthelm') return m.armor >= 100 && m.helmet; if (id === 'kit') return m.kit;
    if (WEAPONS[id].cls === 'grenade') return (s[4] || []).filter((x) => x === id).length >= WEAPONS[id].max;
    return s[1] === id || s[2] === id;
  }
  function focus(id) {
    if (hover === id) return; hover = id;
    const it = item(id), w = WEAPONS[id];
    D.pic.replaceChildren(icon(id, '', it.name)); text(D.name, it.name);
    const gun = w && w.mag;
    text(D.info, INFO[id] || (w ? `${w.mag} Schuss, ${w.reserve} in Reserve. ${w.auto ? 'Dauerfeuer' : w.bolt ? 'Repetierer' : w.pump ? 'Vorderschaftrepetierer' : 'Einzelfeuer'}${w.silenced ? ', schallgedämpft' : ''}. Prämie je Abschuss ${euro(w.reward)}.` : ''));
    D.stats.hidden = !gun;
    if (gun) for (const k of Object.keys(RATE)) D[k].style.transform = `scaleX(${RATE[k](w).toFixed(2)})`;
  }
  function select(i) { col = i; cols.forEach((c, k) => cls(c.box, 'sel', k === i - 1)); }

  return {
    el, get open() { return open; },
    show(c) {
      client = c; if (!c.view.me.canBuy) { bus.emit('ui', { kind: 'deny' }); return false; }
      open = true; select(0); hover = null; D.msg.textContent = '';
      for (const c2 of cols) { let n = 0; for (const id of c2.items) { const v = visible(id); cells[id].li.hidden = !v; if (v) cells[id].b.firstChild.textContent = String(++n); } }
      const own = c.view.me.slots?.[1] || c.view.me.slots?.[2] || 'takt7'; focus(own);
      el.hidden = false; bus.emit('ui', { kind: 'open' }); this.update(); return true;
    },
    hide() { if (!open) return; open = false; el.hidden = true; bus.emit('ui', { kind: 'close' }); },
    // Ziffer gedrückt: erst Spalte, dann Eintrag
    digit(n) {
      if (!col) { if (n >= 1 && n <= cols.length) { select(n); const f = cols[n - 1].items.find(visible); if (f) focus(f); bus.emit('ui', { kind: 'click' }); } return; }
      const list = cols[col - 1].items.filter(visible);
      if (n === 0) { select(0); return; }
      if (list[n - 1]) buy(list[n - 1]);
      select(0);
    },
    update() {
      if (!open) return;
      const v = client.view, m = v.me;
      if (!m.canBuy) { this.hide(); return; }
      text(D.money, euro(m.money)); text(D.time, v.phase === 'freeze' ? 'Kaufphase' : `noch ${Math.ceil(m.buyLeft)} s`);
      text(D.team, m.team === 'a' ? 'Saboteure' : 'Werkschutz');
      for (const id in cells) { const c = cells[id]; const o = owned(id); cls(c.b, 'own', o); cls(c.b, 'poor', !o && c.it.price > m.money); }
    },
  };
}
