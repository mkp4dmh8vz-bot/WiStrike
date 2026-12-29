// Punkteliste (Tab) und Spielende.
import { TEAM } from '../core/const.js';
import { h, euro } from './dom.js';

export function createScoreboard({ root }) {
  const body = h('div.sb-body'), foot = h('p.sb-foot');
  const el = h('div.score-board', { hidden: true }, body, foot);
  root.append(el);
  let last = 0;
  function table(view, t) {
    const own = view.me.team === t || view.phase === 'matchend';
    const list = view.players.filter((p) => p.team === t).sort((a, b) => b.k - a.k || a.d - b.d);
    return h(`section.sb.${t}`,
      h('header', h('h2', TEAM[t].name), h('b', String(view.score[t]))),
      h('table', h('thead', h('tr', h('th', 'Name'), h('th', own ? 'Geld' : ''), h('th', { title: 'Abschüsse' }, 'K'), h('th', { title: 'Vorlagen' }, 'A'), h('th', { title: 'Tode' }, 'D'), h('th', { title: 'Bester Spieler der Runde' }, 'MVP'), h('th', 'Ping'))),
        h('tbody', list.map((p) => h('tr' + (p.id === view.me.id ? '.me' : '') + (p.alive ? '' : '.dead'),
          h('td', p.name, p.hasBomb && own ? h('i.has-bomb', { title: 'trägt den Sprengsatz' }) : null, p.alive ? null : h('span.sr', ' (raus)')),
          h('td', own && p.money != null ? euro(p.money) : ''), h('td', String(p.k)), h('td', String(p.a)), h('td', String(p.d)), h('td', p.mvp ? String(p.mvp) : ''), h('td', p.bot ? 'Bot' : `${Math.round(p.ping || 0)} ms`))))));
  }
  return {
    el,
    show(view, note) { if (el.hidden) { el.hidden = false; last = -1e9; } this.update(view, note); },
    hide() { el.hidden = true; },
    update(view, note) {
      const now = performance.now(); if (el.hidden || now - last < 400) return; last = now;
      const first = view.me.team || 'a';
      body.replaceChildren(table(view, first), table(view, first === 'a' ? 'd' : 'a'));
      foot.textContent = note || '';
    },
  };
}
