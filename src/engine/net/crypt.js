// Aus dem Raumcode werden ein Raumname und ein Schlüssel berechnet. So sehen die öffentlichen Vermittler
// weder den Code noch, was die Rechner sich schicken (z. B. IP-Adressen).
const te = new TextEncoder(), td = new TextDecoder();
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

async function through(stream, bytes) {
  const w = stream.writable.getWriter(); w.write(bytes); w.close();
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}
export async function createCrypt(code) {
  const raw = await crypto.subtle.importKey('raw', te.encode('wistrike2:' + code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode('WiStrike Raum'), iterations: 60000 }, raw, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const seal = async (u8) => {
    const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, u8));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
  };
  const open = async (u8) => { try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.slice(0, 12) }, key, u8.slice(12))); } catch { return null; } };
  return {
    room: hex(bits.slice(32, 48)), seal, open,
    // Objekte: als JSON packen, stauchen, verschlüsseln
    async sealObj(o) { return seal(await through(new CompressionStream('deflate-raw'), te.encode(JSON.stringify(o)))); },
    async openObj(u8) { const p = await open(u8); if (!p) return null; try { return JSON.parse(td.decode(await through(new DecompressionStream('deflate-raw'), p))); } catch { return null; } },
  };
}
export const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 4096) s += String.fromCharCode(...u8.subarray(i, i + 4096)); return btoa(s); };
export const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
