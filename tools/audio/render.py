#!/usr/bin/env python3
"""Rendert alle Klänge, schreibt Ogg-Dateien (Opus) und das Manifest nach assets/audio.

Aufruf:  tools/heavy.sh python3 tools/audio/render.py [Namensanfang ...]
Ohne Namen wird alles neu gerechnet, sonst nur die passenden Klänge.
"""
import json
import subprocess
import sys
import time

sys.dont_write_bytecode = True
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from synth import *                                        # noqa: E402
import registry                                            # noqa: E402
import weapons, handling, steps, impacts, blasts, plant, ui, rooms   # noqa: E402,F401  (melden ihre Klänge an)

OUT = HERE.parent.parent / 'assets' / 'audio'
TMP = Path(os.environ.get('WISTRIKE_TMP', '/tmp/claude-0/s/203821187260/scratchpad/audio')) / 'render'
LEAD, GAP, PAD = .010, .030, .120                          # Stille am Anfang, zwischen Varianten, Überhang der Schleifen
PEAK = float(db(-2.0))                                     # Spitzenwert vor dem Kodieren
FFMPEG = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y']


def encode(x, path, kbps):
    ch = 1 if x.ndim == 1 else 2
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(FFMPEG + ['-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', 'pipe:0', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
                             '-c:a', 'libopus', '-b:a', f'{kbps}k', '-vbr', 'on', '-application', 'audio', str(path)], input=x.astype('<f4').tobytes(), check=True)


def decode(path, ch):
    raw = subprocess.run(FFMPEG[:-1] + ['-i', str(path), '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), 'pipe:1'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, '<f4').astype(float)
    return x if ch == 1 else x.reshape(-1, 2)


def clean(x, spec):
    """Gleichanteil weg, vorn und hinten auf das Hörbare kürzen."""
    if spec.loop:
        X = rfft(x, axis=0)
        X[rfftfreq(len(x), 1 / SR) < 18] = 0
        return irfft(X, len(x), axis=0)
    if spec.ir:
        return x
    x = np.stack([hp(x[:, c], 20, 1) for c in (0, 1)], axis=1) if x.ndim == 2 else hp(x, 20, 1)
    y = np.abs(x).max(axis=1) if x.ndim == 2 else np.abs(x)
    start = int(np.argmax(y > y.max() * .03))
    start = max(0, start - (12 if spec.sharp else n_(.002)))
    x = x[start:]
    if x.ndim == 2:
        return fade2(x)
    return trim(x)


def fade2(x):
    return np.stack([fade(x[:, c], 0, .05) for c in (0, 1)], axis=1)


def loop_loudness(x):
    """Mittlere Lautheit einer Schleife (gefiltert über zwei Durchläufe)."""
    y = kweight(np.concatenate([x, x]))[len(x):]
    p = np.mean(y ** 2, axis=0)
    return float(-.691 + 10 * np.log10(np.sum(p) + 1e-14))


def build(spec):
    parts = [clean(np.asarray(spec.fn(rnd(spec.name, i), i), dtype=float), spec) for i in range(spec.count)]
    entry = {'file': f'{spec.group}/{spec.name}.ogg', 'group': spec.group}
    if spec.loop:
        x = parts[0]
        p = n_(PAD)
        level = loop_loudness(x)
        full = np.concatenate([x[-p:], x, x[:p]])
        entry['loop'] = [PAD, round(PAD + len(x) / SR, 6)]
        entry['variants'] = [[0, round(len(full) / SR, 5)]]
    elif spec.ir:
        full, level = parts[0], 0.0
        entry['variants'] = [[0, round(len(full) / SR, 5)]]
    else:
        loud = [loudness(p) for p in parts]                # Varianten gleich laut machen
        parts = [p * float(db(np.mean(loud) - l)) for p, l in zip(parts, loud)]
        level = float(np.mean(loud))
        shape = (n_(LEAD),) + parts[0].shape[1:]
        seq, pos, var = [np.zeros(shape)], n_(LEAD), []
        for p in parts:
            var.append([round(pos / SR, 5), round(len(p) / SR, 5)])
            seq += [p, np.zeros((n_(GAP),) + p.shape[1:])]
            pos += len(p) + n_(GAP)
        full = np.concatenate(seq)
        entry['variants'] = var
    scale = PEAK / np.abs(full).max()
    ch = 1 if full.ndim == 1 else 2
    path = OUT / entry['file']
    for _ in range(4):                                     # Kodieren kann Spitzen anheben: notfalls leiser wiederholen
        encode(full * scale, path, spec.kbps)
        back = decode(path, ch)
        top = np.abs(back).max()
        if top <= float(db(-1.05)):
            break
        scale *= float(db(-1.2)) / top
    entry['gain'] = round(1 / scale if spec.ir else float(db(spec.loud - level)) / scale, 5)
    if spec.sharp:
        mono = back if ch == 1 else back.max(axis=1)
        entry['onset'] = round(int(np.argmax(np.abs(mono) > .1)) / SR, 5)
    if spec.note:
        entry['note'] = spec.note
    elif spec.fn.__doc__:
        entry['note'] = spec.fn.__doc__.strip().split('\n')[0]
    return entry, path.stat().st_size


def main():
    want = sys.argv[1:]
    mf = OUT / 'manifest.json'
    old = json.loads(mf.read_text()) if mf.exists() else {'sounds': {}}
    sounds, total, t0 = {}, 0, time.time()
    for name, spec in registry.SOUNDS.items():
        if want and name in old['sounds'] and not any(name.startswith(w) for w in want):
            sounds[name] = old['sounds'][name]
            continue
        sounds[name], size = build(spec)
        total += size
    data = {'version': 1, 'rate': SR, 'about': 'Erzeugt von tools/audio/render.py. gain = Abspielpegel, variants = [Start, Länge] in s, loop = [Anfang, Ende] in s, onset = erster Einsatz in s.', 'sounds': sounds}
    mf.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('"},"', '"},\n"').replace('},"', '},\n"') + '\n')
    if not want:                                           # verwaiste Dateien entfernen
        keep = {OUT / s['file'] for s in sounds.values()}
        for f in OUT.rglob('*.ogg'):
            if f not in keep:
                f.unlink()
    print(f'{len(sounds)} Klänge, {sum(len(s["variants"]) for s in sounds.values())} Varianten, neu geschrieben {total / 1e6:.2f} MB in {time.time() - t0:.0f} s')


if __name__ == '__main__':
    main()
