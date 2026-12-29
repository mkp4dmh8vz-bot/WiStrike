#!/usr/bin/env python3
"""Prüft alle Klangdateien: Spitzenwert, Lautheit, Gleichanteil, führende Stille, Schleifennaht, Gesamtgröße.

Aufruf:  python3 tools/audio/check.py [-v]      Rückgabewert 1, wenn etwas nicht stimmt. -v zeigt jede Zeile.
"""
import json
import sys

sys.dont_write_bytecode = True
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from synth import *                                        # noqa: E402
from render import OUT, decode                             # noqa: E402

NEED = {'peak': -1.0, 'dc': -50.0, 'onset_ms': 3.0, 'seam': 1.0, 'mb': 8.0}


def seam(x, a, b):
    """Naht der Schleife: Sprung am Übergang gegen übliche Sprünge im Klang (unter 1 = unauffällig), dazu Abweichung in dB."""
    y = x if x.ndim == 1 else x[:, 0]
    a, b = int(round(a * SR)), int(round(b * SR))
    usual = np.quantile(np.abs(np.diff(y[a:b])), .999) + 1e-9
    k = 480
    diff = y[b - k:b + k] - y[a - k:a + k]
    return abs(y[a] - y[b - 1]) / usual, float(todb(rms(diff) / (rms(y[a:b]) + 1e-12)))


def main():
    verbose = '-v' in sys.argv
    sounds = json.loads((OUT / 'manifest.json').read_text())['sounds']
    bad, groups, size, seconds = [], defaultdict(list), 0, 0
    print(f'{"Klang":24s} {"Var":>3s} {"Länge s":>8s} {"Spitze":>7s} {"Laut":>7s} {"im Spiel":>8s} {"Gleich":>7s} {"Schwer Hz":>9s} {"Einsatz ms":>10s}')
    for name, d in sounds.items():
        path = OUT / d['file']
        if not path.exists():
            bad.append(f'{name}: Datei fehlt')
            continue
        size += path.stat().st_size
        ch = 2 if name.startswith(('bed_', 'ir_')) or name == 'bomb_rumble' else 1
        x = decode(path, ch)
        seconds += len(x) / SR * ch
        mono = x if ch == 1 else x.mean(axis=1)
        top = float(todb(np.abs(x).max()))
        dc = float(todb(abs(mono.mean()) + 1e-9))
        level = float(np.mean([loudness(x[int(t * SR):int((t + l) * SR)]) for t, l in d['variants']]))
        on = 0.0
        if 'onset' in d:                                   # erster Einsatz je Variante, gemessen ab Variantenstart
            on = max(float(np.argmax(np.abs(v) > .05 * np.abs(v).max())) / SR * 1000 for v in (mono[int(t * SR):int((t + l) * SR)] for t, l in d['variants']))
            if on > NEED['onset_ms']:
                bad.append(f'{name}: setzt erst nach {on:.1f} ms ein')
        if top > NEED['peak']:
            bad.append(f'{name}: Spitze {top:.2f} dBFS')
        if dc > NEED['dc']:
            bad.append(f'{name}: Gleichanteil {dc:.0f} dB')
        if not np.isfinite(level) or level < -60:
            bad.append(f'{name}: praktisch stumm')
        if len(x) / SR + .002 < max(t + l for t, l in d['variants']):
            bad.append(f'{name}: Datei kürzer als im Manifest')
        extra = ''
        if d.get('loop'):
            jump, err = seam(x, *d['loop'])
            extra = f'  Naht {jump:.2f} / {err:.0f} dB'
            if jump > NEED['seam'] or err > -5:      # Rauschen kodiert Opus nicht wellengenau, deshalb großzügig
                bad.append(f'{name}: Naht {jump:.2f}, Abweichung {err:.0f} dB')
        game = level + float(todb(d['gain']))
        if not name.startswith('ir_'):
            groups[d['group']].append(game)
        if verbose or name.startswith('shot_'):
            s0, l0 = d['variants'][0]
            print(f'{name:24s} {len(d["variants"]):3d} {l0:8.2f} {top:7.2f} {level:7.1f} {game:8.1f} {dc:7.0f} {centroid(mono[int(s0 * SR):int((s0 + l0) * SR)]):9.0f} {on:10.2f}{extra}')
    print('\nLautheit im Spiel je Gruppe (LUFS, kleinster bis größter Wert)')
    for g, v in groups.items():
        print(f'  {g:16s} {len(v):3d} Klänge  {min(v):6.1f} bis {max(v):6.1f}')
    total = size / 1e6
    print(f'\n{len(sounds)} Dateien, {sum(len(d["variants"]) for d in sounds.values())} Varianten, {total:.2f} MB, entpackt rund {seconds * SR * 4 / 1e6:.0f} MB Speicher')
    if total > NEED['mb']:
        bad.append(f'zu groß: {total:.1f} MB')
    print('\n'.join(['FEHLER:'] + bad) if bad else 'Alles in Ordnung')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
