// Alle Wege, über die sich Host und Mitspieler finden. Sie laufen gleichzeitig, einer genügt.
// Jeder Weg muss sich beweisen: Wir schicken uns selbst eine Nachricht. Erst wenn sie zurückkommt, gilt er als „auf“.
// Manche Netze (Firma, VPN) lassen nämlich die Verbindung zu, halten die Nachrichten aber zurück. Das ist dann „stumm“.
import { PeerSignal, PUBLIC_SERVER } from './peerjs.js';
import { Mqtt } from './mqtt.js';
import { toB64, fromB64 } from './crypt.js';

// relay: darf notfalls auch das laufende Spiel weiterreichen
export const BROKERS = [
  { name: 'MQTT 1', url: 'wss://broker.emqx.io:8084/mqtt', relay: true },
  { name: 'MQTT 2', url: 'wss://broker.hivemq.com:8884/mqtt', relay: true },
  { name: 'MQTT 3', url: 'wss://mqtt.eclipseprojects.io:443/mqtt', relay: true },
  { name: 'MQTT 4', url: 'wss://test.mosquitto.org:8081/mqtt', relay: false },
];
export const NTFY = 'https://ntfy.sh';
const ECHO = 5000;                     // ms, so lange darf die Probenachricht unterwegs sein
const newId = () => Math.random().toString(36).slice(2, 12);
const TEXT = { auf: 'geht', stumm: 'verbunden, aber Nachrichten kommen nicht an', zu: 'nicht erreichbar', startet: 'wird geprüft', aus: 'aus' };

export class Paths {
  // self: 'host' oder die Kennung des Mitspielers. onMessage(inhalt, weg), onRelay(von, bytes, weg), onState(liste)
  constructor({ crypt, self, cfg, onMessage, onRelay = () => {}, onState = () => {} }) {
    Object.assign(this, { crypt, self, cfg, onMessage, onRelay, onState }); this.seen = new Set(); this.echo = new Map(); this.closed = false; this.all = [];
    if (cfg.peerjs !== false) this.all.push(this._peerjs(cfg.peerjs || PUBLIC_SERVER));
    for (const b of cfg.mqtt || BROKERS) this.all.push(this._mqtt(b));
    if (cfg.ntfy !== false) this.all.push(this._ntfy(cfg.ntfy || NTFY));
    // Tabs im selben Browser sprechen direkt miteinander, das geht auch ganz ohne Internet
    this.local = cfg.local !== false && typeof BroadcastChannel !== 'undefined' ? this._local() : null;
  }
  get openCount() { return this.all.filter((p) => p.state === 'auf').length; }
  list() { return this.all.map((p) => ({ name: p.name, state: p.state, ms: p.ms, text: TEXT[p.state] })); }
  relays() { return [...(this.local?.heard ? [this.local] : []), ...this.all.filter((p) => p.relay && p.state === 'auf')]; }
  // Kurzfassung für Meldungen, z. B. „Geht: PeerJS, MQTT 3. Geht nicht: MQTT 1 …“
  report() { const n = (f) => this.all.filter(f).map((p) => p.name).join(', '), a = n((p) => p.state === 'auf'), b = n((p) => p.state !== 'auf'); return `${a ? `Vermittler, die gehen: ${a}. ` : ''}${b ? `Gesperrt oder ausgefallen: ${b}.` : ''}`; }

  // Startet alle Wege. Fertig, sobald der erste nachweislich funktioniert. Fehler, wenn keiner durchkommt.
  open(ms = 16000) {
    this.local?.start();
    return new Promise((ok, no) => {
      const limit = setTimeout(() => no(Object.assign(new Error('kein Vermittler'), { code: 'net' })), ms); let left = this.all.length;
      const lost = () => { if (--left === 0) { clearTimeout(limit); no(Object.assign(new Error('kein Vermittler'), { code: 'net' })); } };
      if (!left) { clearTimeout(limit); no(Object.assign(new Error('kein Vermittler'), { code: 'net' })); }
      for (const p of this.all) {
        p.state = 'startet';
        p.start().then(() => { p.up = true; return this._prove(p); })
          .then((good) => { if (good) { clearTimeout(limit); ok(); } else lost(); }, (e) => { this._set(p, 'zu'); if (e?.code === 'taken') { clearTimeout(limit); no(e); } else lost(); });
      }
    });
  }
  // Probenachricht an uns selbst
  async _prove(p) {
    for (let n = 0; n < (p.retry ? 2 : 1) && !this.closed; n++) {
      const key = newId(), t0 = performance.now(), bytes = await this.crypt.sealObj({ t: 'echo', i: key, from: this.self });
      const good = await new Promise((r) => { this.echo.set(key, (via) => { if (via === p) r(true); }); setTimeout(() => r(false), ECHO); try { p.send(this.self, bytes); } catch { r(false); } });
      this.echo.delete(key);
      if (good) { p.ms = Math.round(performance.now() - t0); this._set(p, 'auf'); return true; }
      p.retry?.();
    }
    this._set(p, p.touched === false ? 'zu' : 'stumm'); return false;
  }
  _set(p, s) { if (p.state === s || this.closed) return; p.state = s; this.onState(this.list()); }

  // Schickt eine Nachricht über alle Wege, die verbunden sind. rare: auch über den Weg mit strengem Mengenlimit
  async send(to, obj, { rare = true } = {}) {
    const bytes = await this.crypt.sealObj({ ...obj, from: this.self, i: newId() });
    try { this.local?.send(to, bytes); } catch { /* Tab ist zu */ }
    for (const p of this.all) if (p.up && p.state !== 'zu' && (rare || !p.rare)) { try { p.send(to, bytes); } catch { /* anderer Weg klappt */ } }
  }
  async _got(bytes, path) {
    const o = await this.crypt.openObj(bytes);
    if (!o || this.closed) return;
    if (o.t === 'echo' && o.from === this.self) { this.echo.get(o.i)?.(path); return; }
    if (this.seen.has(o.i)) return;
    this.seen.add(o.i); if (this.seen.size > 600) this.seen.delete(this.seen.values().next().value);
    this.onMessage(o, path);
  }

  _local() {
    const p = { name: 'Dieser PC', state: 'aus', local: true }; let ch = null;
    p.start = () => { if (ch) return; ch = new BroadcastChannel(`wistrike2-${this.crypt.room}`); ch.onmessage = (e) => { const d = e.data; if (d?.to !== this.self) return; p.heard = true; if (d.r) this.onRelay(d.g, new Uint8Array(d.r), p); else this._got(new Uint8Array(d.b), p); }; p.state = 'auf'; };
    p.raw = (to, guest, b) => { ch?.postMessage({ to, g: guest, r: b }); return true; }; p.jam = 0; p.ms = 0;
    p.send = (to, b) => ch?.postMessage({ to, b }); p.stop = () => ch?.close();
    return p;
  }
  _peerjs(url) {
    const id = (who) => `wistrike2-${this.crypt.room.slice(0, 16)}-${who}`;
    const p = { name: 'PeerJS', state: 'aus' };
    let token = newId(); try { const k = `wistrike.raum.${this.crypt.room}.${this.self}`; token = sessionStorage.getItem(k) || token; sessionStorage.setItem(k, token); } catch { /* privates Fenster */ }
    const s = new PeerSignal({ url, id: id(this.self), token, keep: true, onState: (z) => { if (z === 'weg') { p.up = false; this._set(p, 'zu'); } else { p.up = true; this._prove(p); } },
      onMessage: (_, type, pay) => { const d = pay?.metadata?.d; if (type === 'OFFER' && d) this._got(fromB64(d), p); } });
    p.start = () => s.open();
    // Gleicher Aufbau wie bei der PeerJS-Bibliothek, unser verschlüsselter Inhalt steckt in "metadata"
    p.send = (to, b) => { const c = 'dc_' + newId(); s.send(id(to), 'OFFER', { type: 'data', connectionId: c, label: c, serialization: 'raw', reliable: true, sdp: { type: 'offer', sdp: '' }, metadata: { d: toB64(b) } }); };
    p.stop = () => s.close();
    return p;
  }
  _mqtt({ name, url, relay }) {
    const base = `wistrike2/${this.crypt.room}/`, p = { name, relay, state: 'aus' }; let first = true;
    const m = new Mqtt(url, { onState: (z) => { p.up = z === 'auf'; if (z === 'zu') this._set(p, 'zu'); else if (!first) this._prove(p); first = false; },
      onMessage: (_, b) => { if (b[0] === 1) this._got(b.slice(1), p); else if (b[0] === 2) this.onRelay(String.fromCharCode(...b.subarray(1, 9)), b.slice(9), p); } });
    p.start = () => { m.subscribe(base + this.self); return m.open(); };
    p.send = (to, b) => { const o = new Uint8Array(b.length + 1); o[0] = 1; o.set(b, 1); m.publish(base + to, o); };
    // Spieldaten für den Umweg: [2][8 Zeichen Kennung des Mitspielers][verschlüsselt]
    p.raw = (to, guest, b) => { const o = new Uint8Array(b.length + 9); o[0] = 2; for (let i = 0; i < 8; i++) o[i + 1] = guest.charCodeAt(i); o.set(b, 9); return m.publish(base + to, o); };
    Object.defineProperty(p, 'jam', { get: () => m.jam }); p.stop = () => m.close();
    return p;
  }
  // ntfy arbeitet mit gewöhnlichen Webseiten-Anfragen. Normal hält der Browser eine Leitung offen und bekommt Nachrichten sofort.
  // Hält ein Netz diese Leitung zurück, wird stattdessen alle paar Sekunden nachgefragt.
  _ntfy(url) {
    const topic = (who) => `ws2${this.crypt.room.slice(0, 20)}${who}`, p = { name: 'ntfy', base: 'ntfy', state: 'aus', rare: true, touched: false }; let es = null, timer = 0, since = 0, polling = false;
    const take = (m) => { if (m.id) since = m.id; if (m.event === 'message' && m.message) { try { this._got(fromB64(m.message), p); } catch { /* fremde Nachricht */ } } };
    const poll = async () => {
      if (this.closed || !polling) return;
      try { const r = await fetch(`${url}/${topic(this.self)}/json?poll=1&since=${since}`, { cache: 'no-store' }); if (r.ok) { p.up = p.touched = true; for (const l of (await r.text()).split('\n')) if (l.trim()) take(JSON.parse(l)); } } catch { /* nächster Versuch */ }
      timer = setTimeout(poll, this.self === 'host' && p.state === 'auf' ? 6000 : 1800);
    };
    p.start = () => new Promise((ok) => {
      since = '30s'; let done = false; const go = () => { if (!done) { done = true; ok(); } };
      const opened = () => { p.touched = true; go(); };
      es = new EventSource(`${url}/${topic(this.self)}/sse`); es.addEventListener('open', opened);
      es.onmessage = (e) => { try { take(JSON.parse(e.data)); } catch { /* fremde Nachricht */ } };
      setTimeout(go, 3500);            // auch ohne offene Leitung weiter, dann entscheidet die Probenachricht
    });
    p.retry = () => { if (polling) return; polling = true; es?.close(); p.name = 'ntfy (Abruf)'; poll(); };
    p.send = (to, b) => { fetch(`${url}/${topic(to)}?firebase=no`, { method: 'POST', body: toB64(b) }).catch(() => {}); };
    p.stop = () => { polling = false; clearTimeout(timer); es?.close(); };
    return p;
  }
  close() { this.closed = true; this.local?.stop(); for (const p of this.all) { try { p.stop(); } catch { /* schon zu */ } p.state = 'aus'; } }
}
