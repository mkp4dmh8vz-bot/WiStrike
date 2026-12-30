// Anzeige im Spiel: Leben, Munition, Geld, Uhr, Spieler-Lampen, Radar, Abschüsse, Fadenkreuz, Hinweise, Chat.
// Liest nur client.view und hört auf Ereignisse, ändert nichts am Spiel.
import { TEAM } from '../core/const.js';
import { WEAPONS } from '../core/weapons.js';
import { fovV, wrapAngle } from '../core/mathx.js';
import { h, text, cls, css, show, euro, clock, icon, keyName } from './dom.js';
import { createRadar } from './radar.js';
import { pingFade } from './marks.js';

export function createHud({ root, bus, settings, mapData }) {
  const $ = {};
  const lamps = (side) => h(`div.lamps.${side}`, Array.from({ length: 5 }, () => h('i')));

  const el = h('div.hud', { hidden: true },
    $.flash = h('div.fx-flash'), $.hurt = h('div.fx-hurt'), $.low = h('div.fx-low'),
    $.pins = h('div.pins'),
    $.scope = h('div.scope', { hidden: true }, h('i.sx'), h('i.sy'), h('i.sd')),
    $.cross = h('div.cross', h('i.l'), h('i.r'), h('i.t'), h('i.b'), h('i.d'), h('i.l.o'), h('i.r.o')),
    $.hit = h('div.hit', h('i'), h('i'), h('i'), h('i')),
    $.dirs = h('div.dirs'),
    h('div.tl',
      h('div.radar', $.radar = h('canvas')),
      h('div.where', $.place = h('div.place'), $.mapKey = h('span')),
      h('div.money', $.money = h('b'), $.moneyDelta = h('span')),
      $.buyhint = h('div.buyhint')),
    h('div.top',
      $.lampA = lamps('a'), $.scoreA = h('b.score.a'),
      h('div.clock', $.time = h('b'), $.round = h('span')),
      $.scoreD = h('b.score.d'), $.lampD = lamps('d')),
    $.banner = h('div.banner', { hidden: true }, $.bTitle = h('b'), $.bText = h('span')),
    $.feed = h('div.feed'),
    h('div.bl',
      $.chat = h('div.chat'),
      $.chatIn = h('form.chat-in', { hidden: true }, $.chatLabel = h('label', { htmlFor: 'chat-text' }), $.chatText = h('input#chat-text', { maxLength: 120, autocomplete: 'off' })),
      $.vital = h('div.vital',
        h('div.hp', $.hp = h('b'), h('u', $.hpBar = h('i'))),
        $.arm = h('div.arm', $.armIcon = h('span.arm-ic'), $.armor = h('b')))),
    h('div.bc', $.spec = h('div.spec', { hidden: true }), $.notice = h('div.notice'), $.hint = h('div.hint', { hidden: true }),
      $.prog = h('div.prog', { hidden: true }, $.progLabel = h('span'), h('u', $.progBar = h('i')))),
    h('div.br', $.slots = h('div.slots'),
      $.ammo = h('div.ammo', $.reload = h('em', 'Lädt nach'), $.mag = h('b'), $.res = h('span')), $.wname = h('div.wname')),
    $.fps = h('div.fps', { hidden: true }));
  root.append(el);

  const radar = createRadar($.radar, mapData, settings);
  const st = { hurt: 0, hit: 0, hitKill: false, dirs: [], money: null, bannerT: 0, noticeT: 0, slotKey: '', armKey: '', chatOpen: false, chatTeam: false, fps: 60 };

  // ------------------------------------------------------------ Ereignisse
  const offs = [];
  const on = (n, f) => offs.push(bus.on(n, f));
  const nameEl = (id, n, t) => h(`span.n.${t || 'x'}`, n || 'Unbekannt');

  on('hurt', (e) => {
    if (!e.local) return;
    st.hurt = Math.min(1, st.hurt + e.dmg / 60);
    if (e.attacker != null && e.attacker !== e.id && (e.dx || e.dz)) st.dirs.push({ a: Math.atan2(e.dx, e.dz), t: 1, el: $.dirs.appendChild(h('i')) });
  });
  on('hitmarker', (e) => { st.hit = 1; st.hitKill = e.kill; cls($.hit, 'kill', e.kill); cls($.hit, 'head', e.part === 'head'); });
  on('flash', (e) => { $.flash.animate([{ opacity: e.amount }, { opacity: e.amount, offset: 0.35 }, { opacity: 0 }], { duration: Math.max(200, e.duration * 1000), easing: 'ease-in' }); });
  on('kill', (k) => {
    const names = k.names || {}, teams = k.teams || {};
    const row = h('div.k',
      k.attacker != null && k.attacker !== k.victim ? nameEl(k.attacker, names[k.attacker], teams[k.attacker]) : null,
      k.assist != null ? h('span.plus', '+ ', nameEl(k.assist, names[k.assist], teams[k.assist])) : null,
      k.blind ? icon('blind', 'kill', 'geblendet') : null,
      icon(k.weapon || 'crush', 'kill', WEAPONS[k.weapon]?.name || 'Unfall'),
      k.smoke ? icon('smoke', 'kill', 'durch Rauch') : null, k.wall ? icon('wall', 'kill', 'durch Wand') : null, k.head ? icon('head', 'kill', 'Kopftreffer') : null,
      nameEl(k.victim, names[k.victim], teams[k.victim]));
    if (st.meId != null && (k.attacker === st.meId || k.assist === st.meId)) row.classList.add('mine');
    if (k.victim === st.meId) row.classList.add('died');
    $.feed.append(row);
    while ($.feed.children.length > 6) $.feed.firstChild.remove();
    setTimeout(() => { row.classList.add('out'); setTimeout(() => row.remove(), 400); }, 6500);
  });
  on('notice', (n) => {
    $.notice.textContent = n.text; $.notice.className = 'notice on ' + (n.kind || 'info');
    st.noticeT = n.time || 3;
  });
  const REASON = { elimination: 'Alle Gegner ausgeschaltet', time: 'Zeit abgelaufen', bomb: 'Sprengsatz detoniert', exploded: 'Sprengsatz detoniert', defuse: 'Sprengsatz entschärft', defused: 'Sprengsatz entschärft' };
  on('round', (r) => {
    if (r.phase === 'end' && r.winner) {
      text($.bTitle, `${TEAM[r.winner].name} gewinnen`.replace('Werkschutz gewinnen', 'Werkschutz gewinnt'));
      text($.bText, REASON[r.reason] || r.reason || '');
      $.banner.className = 'banner ' + r.winner; $.banner.hidden = false; st.bannerT = 5.5;
    } else if (r.phase === 'freeze' || r.phase === 'live') { $.banner.hidden = true; st.bannerT = 0; }
  });
  on('chat', (c) => addChat(h('p', c.teamOnly ? h('em', 'Team ') : null, h(`span.n.${c.team || 'x'}`, c.name), ': ', c.text)));
  on('join', (e) => { if (!e.bot) addChat(h('p.sys', `${e.name} ist dabei`)); });
  on('leave', (e) => { if (!e.bot) addChat(h('p.sys', `${e.name} hat das Spiel verlassen`)); });
  function addChat(p) {
    $.chat.append(p); while ($.chat.children.length > 8) $.chat.firstChild.remove();
    p.__until = performance.now() + 9000;
  }

  // ------------------------------------------------------------ Chat-Eingabe
  let onChat = null;
  function openChat(teamOnly, cb) {
    st.chatOpen = true; st.chatTeam = teamOnly; onChat = cb;
    $.chatLabel.textContent = teamOnly ? 'An Team:' : 'An alle:'; $.chatText.value = '';
    $.chatIn.hidden = false; cls($.chat, 'open', true); $.chatText.focus();
  }
  function closeChat() { if (!st.chatOpen) return; st.chatOpen = false; $.chatIn.hidden = true; cls($.chat, 'open', false); $.chatText.blur(); const cb = onChat; onChat = null; cb?.(null); }
  $.chatIn.addEventListener('submit', (e) => { e.preventDefault(); const v = $.chatText.value.trim(); const cb = onChat; onChat = null; st.chatOpen = false; $.chatIn.hidden = true; cls($.chat, 'open', false); $.chatText.blur(); cb?.(v, st.chatTeam); });
  $.chatText.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.code === 'Escape') { e.preventDefault(); closeChat(); } });

  // ------------------------------------------------------------ Bild für Bild
  function slots(me) {
    const key = JSON.stringify([me.slots, me.weapon, me.kit]);
    if (key === st.slotKey) return; st.slotKey = key;
    const row = (nr, ids) => h('div.slot' + (ids.includes(me.weapon) ? '.on' : ''), ...ids.map((id) => icon(id, 'kill', WEAPONS[id].name)), h('kbd', String(nr)));
    const s = me.slots || {}, rows = [];
    if (s[1]) rows.push(row(1, [s[1]]));
    if (s[2]) rows.push(row(2, [s[2]]));
    rows.push(row(3, ['cutter']));
    if (s[4]?.length) rows.push(row(4, s[4]));
    if (s[5]) rows.push(row(5, ['bomb']));
    $.slots.replaceChildren(...rows);
  }

  function lampRow(box, list) {
    const n = Math.max(5, list.length);
    while (box.children.length < n) box.append(h('i'));
    for (let i = 0; i < box.children.length; i++) {
      const p = list[i], e = box.children[i];
      cls(e, 'on', p?.alive); cls(e, 'none', !p); cls(e, 'bomb', p?.hasBomb && p.alive);
      const t = p ? p.name + (p.alive ? '' : ' (raus)') : ''; if (e.title !== t) e.title = t;
    }
  }

  function crosshair(view, cam) {
    const c = settings.crosshair, me = view.me, w = WEAPONS[me.weapon];
    const alive = me.alive || view.spectate;
    const sniper = w?.cls === 'sniper';
    show($.scope, alive && me.zoom > 0 && sniper);
    show($.cross, alive && !(sniper && !c.sniper) && me.zoom === 0 && view.phase !== 'matchend');
    if (!alive) return;
    const H = window.innerHeight;
    const px = Math.tan(((me.spread || 0) * Math.PI) / 180) / Math.tan((fovV(cam.fov || 90) * Math.PI) / 360) * (H / 2);
    const gap = Math.round(c.gap + (c.dynamic ? Math.min(px, H * 0.12) : 0));
    css($.cross, '--gap', gap + 'px'); css($.cross, '--len', c.size * 2 + 'px'); css($.cross, '--th', c.thickness + 'px');
    css($.cross, '--col', c.color); css($.cross, 'opacity', String(c.alpha)); cls($.cross, 'dot', c.dot); cls($.cross, 'line', c.outline);
  }

  // Pings in der Halle: Marke an der Stelle, außerhalb des Bildes am Rand. So sieht man, wohin man sich drehen muss.
  const pins = new Map();
  function pingPins(view, cam) {
    if (!pins.size && !view.pings.length) return;
    const W = window.innerWidth, H = window.innerHeight, k = H / 2 / Math.tan((fovV(cam.fov || 90) * Math.PI) / 360), sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
    const line = H * 0.075, atEdge = { left: [], right: [] };           // Marken am selben Rand untereinander setzen
    for (const p of view.pings) {
      let e = pins.get(p.key);
      if (!e) { const far = h('span'); e = { el: $.pins.appendChild(h('div.pin', h('i'), h('div', h('b', p.name), far))), far }; pins.set(p.key, e); }
      e.seen = st.frame;
      const dx = p.x - cam.x, dy = p.y + 1.2 - cam.y, dz = p.z - cam.z, ahead = -dx * sy - dz * cy, right = dx * cy - dz * sy, deep = ahead * cp + dy * sp;
      let x = deep > 0.1 ? (right / deep) * k : right < 0 ? -1e5 : 1e5, y = deep > 0.1 ? ((dy * cp - ahead * sp) / deep) * k : 0;
      const s = Math.min(1, (W * 0.43) / Math.max(1, Math.abs(x)), (H * 0.36) / Math.max(1, Math.abs(y))); x *= s; y *= s;
      const side = x < -W * 0.429 ? 'left' : x > W * 0.429 ? 'right' : null;
      if (side) { while (atEdge[side].some((q) => Math.abs(q - y) < line)) y -= line / 2; atEdge[side].push(y); }
      e.el.style.transform = `translate(${(W / 2 + x).toFixed(1)}px, ${(H / 2 - y).toFixed(1)}px)`; e.el.style.opacity = pingFade(p).toFixed(2);
      cls(e.el, 'left', side === 'left'); cls(e.el, 'right', side === 'right'); text(e.far, `${p.place ? p.place + ', ' : ''}${Math.round(Math.hypot(dx, dz))} m`);
    }
    for (const [key, e] of pins) if (e.seen !== st.frame) { e.el.remove(); pins.delete(key); }
  }

  function update(client, t, dt) {
    const view = client.view, me = view.me, cam = client.camera, now = performance.now();
    st.meId = me.id; st.frame = (st.frame || 0) + 1;
    show(el, true);
    const body = me.alive || view.spectate;
    // Kopfzeile
    const own = view.players.filter((p) => p.team === 'a'), opp = view.players.filter((p) => p.team === 'd');
    lampRow($.lampA, own); lampRow($.lampD, opp);
    text($.scoreA, view.score.a); text($.scoreD, view.score.d);
    const planted = view.phase === 'planted';
    cls(el, 'planted', planted);
    text($.time, planted ? 'Sprengsatz liegt' : clock(view.timeLeft));
    text($.round, { warmup: 'Aufwärmen', freeze: 'Kaufphase', end: 'Rundenende', matchend: 'Spielende', planted: view.bomb?.site ? 'Platz ' + view.bomb.site : '' }[view.phase] ?? (view.mode === 'dm' ? 'Warmspielen' : `Runde ${view.round}`));
    cls($.time, 'hurry', !planted && view.phase === 'live' && view.timeLeft <= 10);
    // Leben und Weste
    const hp = view.spectate ? view.spectate.hp : me.hp;
    show($.vital, body); text($.hp, Math.max(0, Math.ceil(hp || 0))); css($.hpBar, 'width', Math.max(0, hp || 0) + '%'); cls($.vital, 'low', hp <= 25);
    show($.arm, me.alive && me.armor > 0); text($.armor, Math.ceil(me.armor || 0));
    const ak = `${me.helmet}`; if (ak !== st.armKey) { st.armKey = ak; $.armIcon.replaceChildren(icon(me.helmet ? 'vesthelm' : 'vest', '', me.helmet ? 'Weste und Helm' : 'Weste')); }
    // Geld und Ort
    text($.money, euro(me.money || 0));
    if (st.money != null && me.money !== st.money && Math.abs(me.money - st.money) < 9000) {
      const d = me.money - st.money;
      $.moneyDelta.textContent = (d > 0 ? '+' : '−') + euro(Math.abs(d)); $.moneyDelta.className = d > 0 ? 'plus' : 'minus';
      $.moneyDelta.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 2600, fill: 'forwards' });
    }
    st.money = me.money;
    text($.place, me.place || ''); text($.mapKey, `${keyName(settings.binds.map?.[0])} Karte`);
    pingPins(view, cam);
    show($.buyhint, me.canBuy); if (me.canBuy) text($.buyhint, `${keyName(settings.binds.buy[0])} Kaufmenü${view.phase === 'live' ? ' noch ' + Math.ceil(me.buyLeft) + ' s' : ''}`);
    // Waffe
    const w = WEAPONS[me.weapon], gun = w && w.mag;
    show($.ammo, me.alive && !!gun); show($.slots, me.alive); show($.wname, me.alive);
    if (gun) { text($.mag, me.mag ?? 0); text($.res, me.reserve ?? 0); cls($.ammo, 'low', me.mag <= w.mag * 0.25); cls($.ammo, 'busy', me.reload != null); }
    text($.wname, w?.name || ''); if (me.alive) slots(me);
    // Hinweis, Fortschritt, Zuschauen
    show($.hint, !!me.hint && !me.progress); if (me.hint) text($.hint, me.hint);
    show($.prog, !!me.progress);
    if (me.progress) { text($.progLabel, me.progress.kind === 'plant' ? 'Sprengsatz wird gelegt' : me.kit ? 'Entschärfen mit Set' : 'Entschärfen'); css($.progBar, 'transform', `scaleX(${me.progress.value.toFixed(3)})`); }
    show($.spec, !!view.spectate); if (view.spectate) text($.spec, `Du beobachtest ${view.spectate.name}`);
    // Fadenkreuz und Bildschirmeffekte
    crosshair(view, cam);
    st.hit = Math.max(0, st.hit - dt * (st.hitKill ? 2.2 : 4)); css($.hit, 'opacity', st.hit.toFixed(2));
    st.hurt = Math.max(0, st.hurt - dt * 1.4); css($.hurt, 'opacity', (st.hurt * 0.75).toFixed(2));
    css($.low, 'opacity', me.alive && hp <= 25 ? '0.55' : '0');
    for (let i = st.dirs.length - 1; i >= 0; i--) {
      const d = st.dirs[i]; d.t -= dt * 0.8;
      if (d.t <= 0) { d.el.remove(); st.dirs.splice(i, 1); continue; }
      // Winkel zum Angreifer relativ zur Blickrichtung
      d.el.style.transform = `rotate(${-wrapAngle(d.a - cam.yaw)}rad)`; d.el.style.opacity = Math.min(1, d.t * 1.5);
    }
    if (st.bannerT > 0 && (st.bannerT -= dt) <= 0 && view.phase !== 'end' && view.phase !== 'matchend') $.banner.hidden = true;
    if (st.noticeT > 0 && (st.noticeT -= dt) <= 0) $.notice.className = 'notice';
    if (!st.chatOpen) for (const p of $.chat.children) cls(p, 'out', now > p.__until);
    // Radar und Bildrate
    radar.draw(view, cam, t, now);
    st.fps += (1 / Math.max(dt, 0.001) - st.fps) * 0.05;
    show($.fps, settings.showFps); if (settings.showFps && (st.f = (st.f || 0) + 1) % 15 === 0) text($.fps, `${Math.round(st.fps)} Bilder/s`);
  }

  return {
    el, update, openChat, closeChat, get chatOpen() { return st.chatOpen; },
    hide() { show(el, false); },
    dispose() { offs.forEach((f) => f()); el.remove(); },
  };
}
