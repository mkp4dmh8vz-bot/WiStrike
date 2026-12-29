// Mehrspieler über WebRTC, sternförmig: Jeder Mitspieler hat genau eine Verbindung, und zwar zum Host.
// Zum Testen: ?vermittler=ws://localhost:9000/peerjs&ice=aus in der Adresse, oder Option { server, ice }.
import { Hub } from './hub.js';
import { HostClock } from './clock.js';
import { Link } from './link.js';
import { PeerSignal, PUBLIC_SERVER } from './peerjs.js';
import { makeRoomCode } from './index.js';

const PREFIX = 'wistrike-';
const ICE = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }, // Voreinstellung von PeerJS
];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const newId = () => Math.random().toString(36).slice(2, 10);

function config(opts) {
  const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
  const off = opts.ice === false || q.get('ice') === 'aus';
  return { url: opts.server || q.get('vermittler') || PUBLIC_SERVER, rtc: { iceServers: off ? [] : opts.ice || ICE } };
}
// Nach Neuladen der Seite darf derselbe Host seinen Raumcode wieder benutzen
function tokenFor(code) {
  const k = 'wistrike.raum.' + code;
  try { const t = sessionStorage.getItem(k) || newId() + newId(); sessionStorage.setItem(k, t); return t; } catch { return newId() + newId(); }
}
const farewell = (fn) => { if (typeof window !== 'undefined') window.addEventListener('pagehide', fn, { once: true }); };

export async function hostRtc(opts = {}) {
  const say = opts.onStatus || (() => {}), cfg = config(opts), hub = new Hub('host'), links = new Map(), byCall = new Map();
  let signal, code = opts.code;

  const answer = async (from, { call, sdp }) => {
    if (byCall.has(call)) { const p = byCall.get(call).pc.localDescription; if (p) signal.send(from, 'ANSWER', { call, sdp: p }); return; }
    const id = 'p' + newId(), pc = new RTCPeerConnection(cfg.rtc);
    const link = new Link(pc, {
      onOpen: () => { links.set(id, link); hub._join(id); },
      onMessage: (m, reliable) => hub._deliver(id, m, reliable),
      onPing: (p) => { link.rtt = p.r || 0; link.ping({ c: p.c, h: hub.now() }); },
      onClose: () => { links.delete(id); byCall.delete(call); hub._leave(id); },
    });
    byCall.set(call, link);
    setTimeout(() => { if (!link.open) link.close('zu langsam'); }, 25000);
    pc.onicecandidate = (e) => { if (e.candidate) signal.send(from, 'CANDIDATE', { call, candidate: e.candidate }); };
    try {
      await pc.setRemoteDescription(sdp);
      await pc.setLocalDescription();
      signal.send(from, 'ANSWER', { call, sdp: pc.localDescription });
      for (const c of link.early || []) await pc.addIceCandidate(c).catch(() => {});
      link.early = null;
    } catch (e) { console.warn('[netz] Angebot nicht lesbar', e); link.close('fehler'); }
  };
  const onMessage = (from, type, p) => {
    if (type === 'OFFER' && p?.call) answer(from, p);
    else if (type === 'CANDIDATE' && byCall.has(p?.call)) {
      const l = byCall.get(p.call);
      if (l.pc.remoteDescription && !l.early) l.pc.addIceCandidate(p.candidate).catch(() => {}); else (l.early ||= []).push(p.candidate);
    }
  };

  say('Raum wird eröffnet …', 'info');
  for (let n = 0; ; n++) {
    code = opts.code || makeRoomCode();
    signal = new PeerSignal({ url: cfg.url, id: PREFIX + code, token: tokenFor(code), keep: true, onMessage,
      onState: (s) => say(s === 'weg' ? 'Vermittlung unterbrochen. Das Spiel läuft weiter, neue Mitspieler müssen kurz warten.' : 'Vermittlung wieder da. Mitspieler können beitreten.', s === 'weg' ? 'schlecht' : 'gut') });
    try { await signal.open(); break; } catch (e) {
      signal.close();
      if (e.code === 'taken' && !opts.code && n < 5) continue;
      if (n < 2 && e.code !== 'taken') { await wait(1000); continue; }
      const text = e.code === 'taken' ? `Der Raumcode ${code} ist gerade vergeben. Bitte einen neuen Raum eröffnen.` : 'Der Vermittlungsdienst ist nicht erreichbar. Bitte Internetverbindung prüfen und nochmal versuchen.';
      say(text, 'schlecht'); throw new Error(text);
    }
  }
  hub.code = code;
  hub.rtt = (id) => links.get(id)?.rtt || 0;
  hub.send = (id, msg, reliable = true) => links.get(id)?.send(msg, reliable);
  hub.kick = (id) => links.get(id)?.close('entfernt');
  hub.close = () => { signal.close(); for (const l of [...links.values()]) l.close(); };
  farewell(hub.close);
  say(`Raum ${code} ist offen.`, 'gut');
  return hub;
}

export async function joinRtc(opts = {}) {
  const say = opts.onStatus || (() => {}), cfg = config(opts), code = opts.code, hub = new Hub('client', code), clock = new HostClock();
  const fail = (text) => { say(text, 'schlecht'); return new Error(text); };
  if (!/^[A-Z0-9]{5}$/.test(code)) throw fail('Der Raumcode hat fünf Zeichen.');
  const room = PREFIX + code, call = newId() + newId();
  let link = null, timer = 0, signal = null;

  const attempt = () => new Promise((resolve, reject) => {
    const pc = new RTCPeerConnection(cfg.rtc), early = [];
    let answered = false;
    link = new Link(pc, {
      onOpen: () => resolve(),
      onMessage: (m, reliable) => hub._deliver('host', m, reliable),
      onPing: (p) => { clock.add(p.c, p.h, performance.now() / 1000); if (clock.samples.length === 6) link.synced?.(); },
      onClose: (reason, wasOpen) => {
        clearInterval(timer);
        if (!wasOpen) reject(Object.assign(new Error(reason), { code: reason }));
        else { say(reason === 'verlassen' ? 'Der Host hat das Spiel beendet.' : 'Verbindung zum Host verloren.', 'schlecht'); hub._leave('host'); }
      },
    });
    const limit = setTimeout(() => link.close(answered ? 'blockiert' : 'keinraum'), opts.timeout || 20000);
    const stop = () => clearTimeout(limit);
    signal.onMessage = async (from, type, p) => {
      if (type === 'EXPIRE') { if (!answered) { stop(); link.close('keinraum'); } return; }
      if (p?.call !== call) return;
      if (type === 'ANSWER' && !answered) {
        answered = true; say('Host gefunden, Verbindung wird aufgebaut …', 'info');
        try { await pc.setRemoteDescription(p.sdp); for (const c of early.splice(0)) await pc.addIceCandidate(c).catch(() => {}); } catch { stop(); link.close('fehler'); }
      } else if (type === 'CANDIDATE') { if (pc.remoteDescription) pc.addIceCandidate(p.candidate).catch(() => {}); else early.push(p.candidate); }
    };
    pc.onicecandidate = (e) => { if (e.candidate) signal.send(room, 'CANDIDATE', { call, candidate: e.candidate }); };
    pc.setLocalDescription().then(() => signal.send(room, 'OFFER', { call, sdp: pc.localDescription }));
    link.done = stop;
  });

  say('Vermittlung wird gesucht …', 'info');
  signal = new PeerSignal({ url: cfg.url, id: PREFIX + 'gast-' + newId(), onMessage: () => {} });
  try { await signal.open(); } catch { signal.close(); throw fail('Der Vermittlungsdienst ist nicht erreichbar. Bitte Internetverbindung prüfen und nochmal versuchen.'); }
  say(`Raum ${code} wird gesucht …`, 'info');
  try { await attempt(); link.done(); } catch (e) {
    signal.close();
    throw fail(e.code === 'keinraum' ? `Raum ${code} wurde nicht gefunden. Stimmt der Code, und ist der Raum noch offen?`
      : 'Die direkte Verbindung zum Host klappt nicht. Oft hilft ein anderes Netz oder ein Handy-Hotspot.');
  }
  setTimeout(() => signal.close(), 5000);                     // späte Verbindungsdaten noch annehmen

  // Uhr stellen: erst ein paar schnelle Pings, danach jede halbe Sekunde einer
  const ping = () => link.ping({ c: performance.now() / 1000, r: clock.rtt });
  await new Promise((done) => {
    link.synced = done;
    const quick = setInterval(() => { if (link.closed || clock.samples.length >= 6) { clearInterval(quick); done(); } else ping(); }, 50);
    setTimeout(() => { clearInterval(quick); done(); }, 4000);
  });
  if (link.closed) throw fail('Verbindung zum Host verloren.');
  clock.ready = true;
  timer = setInterval(ping, 500);

  hub.now = () => clock.now();
  hub.rtt = () => clock.rtt;
  hub.send = (id, msg, reliable = true) => link.send(msg, reliable);
  hub.close = () => { signal.close(); link.close(); };
  farewell(hub.close);
  hub._join('host');
  say('Verbunden.', 'gut');
  return hub;
}
