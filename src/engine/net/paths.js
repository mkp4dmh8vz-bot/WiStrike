// Alle Wege, über die sich Host und Mitspieler finden. Sie laufen gleichzeitig, einer genügt.
// Fällt ein öffentlicher Dienst aus oder sperrt ein Netz ihn, übernehmen die anderen.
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
const newId = () => Math.random().toString(36).slice(2, 12);

export class Paths {
  // self: 'host' oder die Kennung des Mitspielers. onMessage(inhalt, weg), onRelay(von, bytes, weg), onState(liste)
  constructor({ crypt, self, cfg, onMessage, onRelay = () => {}, onState = () => {} }) {
    Object.assign(this, { crypt, self, cfg, onMessage, onRelay, onState }); this.seen = new Set(); this.closed = false; this.all = [];
    if (cfg.peerjs !== false) this.all.push(this._peerjs(cfg.peerjs || PUBLIC_SERVER));
    for (const b of cfg.mqtt || BROKERS) this.all.push(this._mqtt(b));
    if (cfg.ntfy !== false) this.all.push(this._ntfy(cfg.ntfy || NTFY));
  }
  get openCount() { return this.all.filter((p) => p.state === 'auf').length; }
  list() { return this.all.map((p) => ({ name: p.name, state: p.state, ms: p.ms })); }
  relays() { return this.all.filter((p) => p.relay && p.state === 'auf'); }

  // Startet alle Wege. Fertig, sobald der erste steht.
  open(ms = 12000) {
    return new Promise((ok, no) => {
      const limit = setTimeout(() => no(Object.assign(new Error('kein Vermittler'), { code: 'net' })), ms); let left = this.all.length;
      for (const p of this.all) {
        const t0 = performance.now(); p.state = 'startet';
        p.start().then(() => { p.ms = Math.round(performance.now() - t0); this._set(p, 'auf'); clearTimeout(limit); ok(); }, (e) => { this._set(p, 'zu'); if (e?.code === 'taken') { clearTimeout(limit); no(e); } else if (--left === 0) { clearTimeout(limit); no(Object.assign(new Error('kein Vermittler'), { code: 'net' })); } });
      }
    });
  }
  _set(p, s) { if (p.state === s || this.closed) return; p.state = s; if (s === 'auf') p.onUp?.(); this.onState(this.list()); }

  // Schickt eine Nachricht über alle offenen Wege. rare: auch über den Weg mit strengem Mengenlimit
  async send(to, obj, { rare = true } = {}) {
    const bytes = await this.crypt.sealObj({ ...obj, from: this.self, i: newId() });
    for (const p of this.all) if (p.state === 'auf' && (rare || !p.rare)) { try { p.send(to, bytes); } catch { /* anderer Weg klappt */ } }
  }
  async _got(bytes, path) {
    const o = await this.crypt.openObj(bytes);
    if (!o || this.closed || this.seen.has(o.i)) return;
    this.seen.add(o.i); if (this.seen.size > 600) this.seen.delete(this.seen.values().next().value);
    this.onMessage(o, path);
  }

  _peerjs(url) {
    const id = (who) => `wistrike2-${this.crypt.room.slice(0, 16)}-${who}`;
    const p = { name: 'PeerJS', state: 'aus' };
    let token = newId(); try { const k = 'wistrike.raum.' + this.crypt.room; token = sessionStorage.getItem(k) || token; sessionStorage.setItem(k, token); } catch { /* privates Fenster */ }
    const s = new PeerSignal({ url, id: id(this.self), token, keep: true, onState: (z) => this._set(p, z === 'weg' ? 'zu' : 'auf'),
      onMessage: (_, type, pay) => { if (type !== 'EXPIRE' && pay?.d) this._got(fromB64(pay.d), p); } });
    p.start = () => s.open(); p.send = (to, b) => s.send(id(to), 'OFFER', { d: toB64(b) }); p.stop = () => s.close();
    return p;
  }
  _mqtt({ name, url, relay }) {
    const base = `wistrike2/${this.crypt.room}/`, p = { name, relay, state: 'aus' };
    const m = new Mqtt(url, { onState: (z) => this._set(p, z), onMessage: (_, b) => { if (b[0] === 1) this._got(b.slice(1), p); else if (b[0] === 2) this.onRelay(String.fromCharCode(...b.subarray(1, 9)), b.slice(9), p); } });
    p.start = () => { m.subscribe(base + this.self); return m.open(); };
    p.send = (to, b) => { const o = new Uint8Array(b.length + 1); o[0] = 1; o.set(b, 1); m.publish(base + to, o); };
    // Spieldaten für den Umweg: [2][8 Zeichen Kennung des Mitspielers][verschlüsselt]
    p.raw = (to, guest, b) => { const o = new Uint8Array(b.length + 9); o[0] = 2; for (let i = 0; i < 8; i++) o[i + 1] = guest.charCodeAt(i); o.set(b, 9); return m.publish(base + to, o); };
    Object.defineProperty(p, 'jam', { get: () => m.jam }); p.stop = () => m.close();
    return p;
  }
  _ntfy(url) {
    const topic = (who) => `ws2${this.crypt.room.slice(0, 20)}${who}`, p = { name: 'ntfy', state: 'aus', rare: true }; let es = null;
    p.start = () => new Promise((ok, no) => {
      const limit = setTimeout(() => no(new Error('zeit')), 9000);
      es = new EventSource(`${url}/${topic(this.self)}/sse`);
      es.addEventListener('open', () => { clearTimeout(limit); this._set(p, 'auf'); ok(); });
      es.onmessage = (e) => { try { const m = JSON.parse(e.data); if (m.event === 'message' && m.message) this._got(fromB64(m.message), p); } catch { /* fremde Nachricht */ } };
      es.onerror = () => { if (es.readyState === 2) { clearTimeout(limit); this._set(p, 'zu'); no(new Error('zu')); } };
    });
    p.send = (to, b) => { fetch(`${url}/${topic(to)}?cache=no&firebase=no`, { method: 'POST', body: toB64(b) }).catch(() => {}); }; p.stop = () => es?.close();
    return p;
  }
  close() { this.closed = true; for (const p of this.all) { try { p.stop(); } catch { /* schon zu */ } p.state = 'aus'; } }
}
