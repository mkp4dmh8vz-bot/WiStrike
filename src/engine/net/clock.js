// Host-Uhr beim Mitspieler schätzen: Pings messen Laufzeit und Abstand der Uhren. Die schnellsten Pings sind die
// genauesten, von ihnen zählt der Median. now() gleitet zum Schätzwert hin und springt nie.
import { localClock } from './hub.js';

export class HostClock {
  constructor() { this.samples = []; this.offset = 0; this.target = 0; this.ready = false; this.rtt = 0; this._last = localClock(); }
  // sent und got: eigene Uhr beim Senden und beim Empfang der Antwort, host: Uhr des Hosts dazwischen
  add(sent, host, got) {
    const rtt = got - sent;
    this.samples.push({ rtt, off: host - (sent + got) / 2 });
    if (this.samples.length > 30) this.samples.shift();
    const fast = [...this.samples].sort((a, b) => a.rtt - b.rtt).slice(0, Math.max(3, Math.ceil(this.samples.length / 3)));
    const off = fast.map((s) => s.off).sort((a, b) => a - b);
    this.target = off[off.length >> 1];
    this.rtt = this.rtt ? this.rtt + (rtt - this.rtt) * 0.2 : rtt;
    if (!this.ready) this.offset = this.target;              // vor dem Spielstart direkt übernehmen
  }
  now() {
    const t = localClock(), dt = Math.max(0, t - this._last), err = this.target - this.offset;
    const most = dt * (Math.abs(err) > 0.25 ? 0.25 : 0.03);  // höchstens 3 % schneller oder langsamer laufen
    this._last = t;
    this.offset += Math.max(-most, Math.min(most, err));
    return t + this.offset;
  }
}
