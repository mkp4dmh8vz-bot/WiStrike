// Vermittlung über den öffentlichen PeerJS-Dienst. Er reicht nur die Verbindungsdaten weiter, das Spiel läuft danach
// direkt zwischen den Rechnern. Gesprochen wird das einfache WebSocket-Protokoll von PeerJS (vendor/peerjs).
import { createTicker } from '../ticker.js';
export const PUBLIC_SERVER = 'wss://0.peerjs.com:443/peerjs';
const BEAT = 5;                    // alle 5 s ein Lebenszeichen, auch im Hintergrund-Tab

export class PeerSignal {
  // onMessage(von, art, inhalt) mit art 'OFFER' | 'ANSWER' | 'CANDIDATE' | 'EXPIRE' (Empfänger gibt es nicht)
  constructor({ url = PUBLIC_SERVER, id, token, keep = false, onMessage, onState = () => {} }) {
    Object.assign(this, { url, id, token: token || Math.random().toString(36).slice(2), keep, onMessage, onState });
    this.ws = null; this.closed = false; this._wait = 1000; this._timer = 0; this._queue = [];
    this._beat = createTicker(1 / BEAT, () => this._raw({ type: 'HEARTBEAT' }));
  }
  open() {
    return new Promise((resolve, reject) => {
      let ws, done = false;
      const fail = (code) => { if (done) return; done = true; clearTimeout(limit); reject(Object.assign(new Error(code), { code })); };
      const limit = setTimeout(() => { fail('net'); ws?.close(); }, 10000);
      try { ws = new WebSocket(`${this.url}?key=peerjs&id=${encodeURIComponent(this.id)}&token=${this.token}&version=1.5.5`); } catch { fail('net'); return; }
      this.ws = ws;
      ws.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.type === 'OPEN') {
          done = true; clearTimeout(limit); this._wait = 1000;
          this._beat.stop(); this._beat.start();
          for (const q of this._queue.splice(0)) this._raw(q);
          resolve();
        } else if (m.type === 'ID-TAKEN') { this.closed = true; fail('taken'); ws.close(); }
        else if (m.type === 'ERROR' || m.type === 'INVALID-KEY') fail('net');
        else if (m.src) this.onMessage(m.src, m.type, m.payload);
      };
      ws.onerror = () => fail('net');
      ws.onclose = () => {
        this._beat.stop(); fail('net');
        if (this.closed || !this.keep || this.ws !== ws) return;
        this.onState('weg');                                  // Host meldet sich von selbst wieder an
        clearTimeout(this._timer);
        this._timer = setTimeout(() => { if (!this.closed) this.open().then(() => this.onState('da'), () => {}); }, this._wait);
        this._wait = Math.min(30000, this._wait * 2);
      };
    });
  }
  _raw(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  send(dst, type, payload) { const m = { type, dst, payload }; if (this.ws?.readyState === 1) this._raw(m); else if (this._queue.length < 50) this._queue.push(m); }
  close() { this.closed = true; clearTimeout(this._timer); this._beat.stop(); this.ws?.close(); }
}
