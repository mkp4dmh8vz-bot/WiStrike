// Einfacher Ereignisbus. Spiel-Logik sendet, Grafik, Sound und HUD hören zu.
export function createBus() {
  const map = new Map();
  return {
    on(type, fn) {
      if (!map.has(type)) map.set(type, new Set());
      map.get(type).add(fn);
      return () => map.get(type)?.delete(fn);
    },
    off(type, fn) { map.get(type)?.delete(fn); },
    emit(type, data) {
      const set = map.get(type);
      if (set) for (const fn of [...set]) {
        try { fn(data); } catch (e) { console.error(`[bus] ${type}`, e); }
      }
      const any = map.get('*');
      if (any) for (const fn of [...any]) {
        try { fn(type, data); } catch (e) { console.error('[bus] *', e); }
      }
    },
    clear() { map.clear(); },
  };
}
