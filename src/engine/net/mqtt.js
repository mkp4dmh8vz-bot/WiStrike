// Sehr kleiner MQTT-Client (Version 3.1.1, nur QoS 0) über WebSocket. MQTT ist das Protokoll, mit dem auch viele
// Steuerungen und Sensoren Daten austauschen: Man abonniert ein Thema und bekommt alles, was dort veröffentlicht wird.
import { createTicker } from '../ticker.js';
const te = new TextEncoder(), td = new TextDecoder();
const str = (s) => { const b = te.encode(s); return [b.length >> 8, b.length & 255, ...b]; };

export class Mqtt {
  // onMessage(thema, bytes), onState('auf' | 'zu')
  constructor(url, { onMessage, onState = () => {} }) {
    Object.assign(this, { url, onMessage, onState }); this.ready = false; this.closed = false; this.topics = new Set();
    this._wait = 1500; this._buf = new Uint8Array(0); this._beat = createTicker(1 / 20, () => this._raw(new Uint8Array([0xc0, 0])));
  }
  open() {
    return new Promise((ok, no) => {
      let ws; const limit = setTimeout(() => { no(new Error('zeit')); ws?.close(); }, 9000);
      try { ws = this.ws = new WebSocket(this.url, ['mqtt']); } catch (e) { clearTimeout(limit); no(e); return; }
      ws.binaryType = 'arraybuffer'; this._buf = new Uint8Array(0);
      ws.onopen = () => { const id = 'ws' + Math.random().toString(36).slice(2, 14); this._packet(0x10, [...str('MQTT'), 4, 2, 0, 60, ...str(id)]); };
      ws.onmessage = (e) => { this._feed(new Uint8Array(e.data), () => { clearTimeout(limit); this._wait = 1500; this.ready = true; for (const t of this.topics) this._sub(t); this._beat.start(); this.onState('auf'); ok(); }); };
      ws.onerror = () => {};
      ws.onclose = () => {
        clearTimeout(limit); no(new Error('zu')); this._beat.stop(); if (this.ws !== ws) return;
        if (this.ready) { this.ready = false; this.onState('zu'); }
        if (!this.closed) { setTimeout(() => { if (!this.closed && this.ws === ws) this.open().catch(() => {}); }, this._wait); this._wait = Math.min(30000, this._wait * 2); }
      };
    });
  }
  subscribe(topic) { this.topics.add(topic); if (this.ready) this._sub(topic); }
  _sub(topic) { this._packet(0x82, [0, 1, ...str(topic), 0]); }
  publish(topic, bytes) {
    if (!this.ready) return false;
    const head = str(topic), body = new Uint8Array(head.length + bytes.length); body.set(head); body.set(bytes, head.length);
    this._packet(0x30, body); return true;
  }
  get jam() { return this.ws?.bufferedAmount || 0; }
  _packet(type, body) {
    const len = []; let n = body.length; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; len.push(b); } while (n);
    const out = new Uint8Array(1 + len.length + body.length); out[0] = type; out.set(len, 1); out.set(body, 1 + len.length); this._raw(out);
  }
  _raw(b) { if (this.ws?.readyState === 1) this.ws.send(b); }
  _feed(chunk, ready) {
    let b = chunk;
    if (this._buf.length) { b = new Uint8Array(this._buf.length + chunk.length); b.set(this._buf); b.set(chunk, this._buf.length); }
    let at = 0;
    while (at + 2 <= b.length) {
      let len = 0, mul = 1, p = at + 1, done = false;
      while (p < b.length) { const x = b[p++]; len += (x & 127) * mul; mul *= 128; if (!(x & 128)) { done = true; break; } }
      if (!done || p + len > b.length) break;
      const type = b[at] >> 4;
      if (type === 2) { if (b[p + 1] === 0) ready(); else this.ws.close(); }
      else if (type === 3) { const tl = (b[p] << 8) | b[p + 1]; const qos = (b[at] >> 1) & 3; this.onMessage(td.decode(b.subarray(p + 2, p + 2 + tl)), b.slice(p + 2 + tl + (qos ? 2 : 0), p + len)); }
      at = p + len;
    }
    this._buf = b.slice(at);
  }
  close() { this.closed = true; this.ready = false; this._beat.stop(); this._raw(new Uint8Array([0xe0, 0])); this.ws?.close(); }
}
