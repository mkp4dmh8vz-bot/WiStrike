"""Verzeichnis aller Klänge. Jede Klangdatei meldet hier ihre Rezepte an."""
from dataclasses import dataclass
from typing import Callable

SOUNDS = {}


@dataclass
class Spec:
    name: str
    group: str          # Ordner in assets/audio
    count: int          # Anzahl Varianten
    loud: float         # Ziel-Lautheit in LUFS beim Abspielen aus einem Meter Entfernung
    fn: Callable        # fn(zufall, nummer) -> Signal (n,) oder (n, 2)
    loop: bool = False  # nahtlose Schleife
    sharp: bool = False # muss innerhalb von 3 ms einsetzen
    kbps: int = 64      # Datenrate
    ir: bool = False    # Raumantwort
    note: str = ''


def sound(name, group, count, loud, loop=False, sharp=False, kbps=64, ir=False, note=''):
    """Klang anmelden, Verwendung als Zeile über der Funktion: @sound('name', 'gruppe', 4, -20)"""
    def add(fn):
        SOUNDS[name] = Spec(name, group, count, loud, fn, loop, sharp, kbps, ir, note)
        return fn
    return add
