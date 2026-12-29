# Vorgaben für die Baseballcap der Spielfiguren (Änderung vom Auftraggeber, ersetzt Schutzhelm, Kapuze und Sturmhaube).
# Beide Teams tragen dieselbe Form, nur die Farbe ist anders. Die Cap ist das wichtigste Merkmal zur Teamerkennung.
import math

TEAM_CAP = {
    'd': '#24345c',   # Werkschutz: dunkles Marineblau, dazu blaue Uniform, Warnweste mit Reflexstreifen, Headset über der Cap
    'a': '#a8161c',   # Saboteure: kräftiges Rot, dazu dunkle Arbeitskleidung und dunkles Schlauchtuch über Mund und Nase
}
THREAD = '#c9ccd0'    # hellgraues Stickgarn

PANELS = 6            # sechs Felder, sichtbare Nähte dazwischen, eine davon vorn in der Mitte
VISOR_ROWS = 7        # parallele Ziernähte im Schirm
EYELETS = True        # gestickte Luftlöcher, eines je Feld
BUTTON = True         # Stoffknopf oben

# FLAG.HELMET ändert an der Optik nichts: Die Cap bleibt immer auf. In Ich-Sicht ist sie nicht zu sehen.
# Kein Rahmen um den Schriftzug, keine fremden Logos, keine Aufkleber.


def _bar(x0, y0, x1, y1, w):
    """Gerader Strich der Breite w von Punkt zu Punkt, Enden rechtwinklig."""
    dx, dy = x1 - x0, y1 - y0; L = math.hypot(dx, dy); nx, ny = -dy / L * w / 2, dx / L * w / 2
    return [(x0 + nx, y0 + ny), (x1 + nx, y1 + ny), (x1 - nx, y1 - ny), (x0 - nx, y0 - ny)]


def lettering():
    """Eigener Schriftzug WISTRIKE: gerade Großbuchstaben aus Vielecken.
    Einheit: Buchstabenhöhe 1, Ursprung in der Mitte der Zeile, y nach oben.
    Liefert [(Vieleck, Fadenwinkel in Grad)], damit jeder Strich seine eigene Stichrichtung bekommt."""
    w = 0.21; out = []; x = 0.0; gap = 0.17
    H = lambda a, b, y: ([(a, y - w / 2), (b, y - w / 2), (b, y + w / 2), (a, y + w / 2)], 90)
    V = lambda a, y0, y1: ([(a, y0), (a + w, y0), (a + w, y1), (a, y1)], 0)
    def shift(polys, dx): return [([(px + dx, py) for px, py in p], a) for p, a in polys]
    def W():
        L = 1.06; s = 0.215
        def leg(xt, xb): return ([(xt, 1), (xt + s, 1), (xb + s, 0), (xb, 0)], 8 if xb > xt else -8)
        return [leg(0.0, 0.2), leg(0.425, 0.2), leg(0.425, 0.645), leg(L - s, 0.645)], L
    def I(): return [V(0, 0, 1)], w
    def S():
        b = 0.64
        return [H(0, b, 1 - w / 2), H(0, b, 0.5), H(0, b, w / 2), V(0, 0.5, 1 - w), V(b - w, w, 0.5)], b
    def T(): return [H(0, 0.70, 1 - w / 2), V(0.35 - w / 2, 0, 1 - w)], 0.70
    def R():
        b = 0.68
        return [V(0, 0, 1), H(w, b, 1 - w / 2), H(w, b, 0.47), V(b - w, 0.47, 1 - w), ([(0.27, 0.47 - w / 2), (0.52, 0.47 - w / 2), (0.72, 0), (0.46, 0)], 15)], 0.70
    def K():
        return [V(0, 0, 1), ([(w, 0.33), (w, 0.64), (0.43, 1), (0.71, 1), (0.40, 0.50)], -30), ([(0.29, 0.46), (0.43, 0.63), (0.75, 0), (0.48, 0)], 24)], 0.74
    def E(): b = 0.60; return [V(0, 0, 1), H(w, b, 1 - w / 2), H(w, b - 0.05, 0.5), H(w, b, w / 2)], b
    for f in (W, I, S, T, R, I, K, E):
        p, adv = f(); out += shift(p, x); x += adv + gap
    total = x - gap
    return [([(px - total / 2, py - 0.5) for px, py in p], a) for p, a in out], total


def crosshair():
    """Kleines Fadenkreuz über dem Schriftzug: vier Striche, Quadrat in der Mitte. Einheit: Breite 1."""
    t = 0.13; g = 0.20; q = 0.105
    return [([(-t / 2, g), (t / 2, g), (t / 2, 0.5), (-t / 2, 0.5)], 0), ([(-t / 2, -0.5), (t / 2, -0.5), (t / 2, -g), (-t / 2, -g)], 0),
            ([(g, -t / 2), (0.5, -t / 2), (0.5, t / 2), (g, t / 2)], 90), ([(-0.5, -t / 2), (-g, -t / 2), (-g, t / 2), (-0.5, t / 2)], 90),
            ([(-q, -q), (q, -q), (q, q), (-q, q)], 45)]


if __name__ == '__main__':
    # Vorschau des Schriftzugs
    import sys
    from PIL import Image, ImageDraw
    S = 90; im = Image.new('RGB', (900, 260), '#24345c'); d = ImageDraw.Draw(im); L, tot = lettering()
    for p, a in L: d.polygon([(450 + x * S * 1.15, 175 - y * S * 1.15) for x, y in p], fill='#c9ccd0')
    for p, a in crosshair(): d.polygon([(450 + x * S * 0.75, 62 - y * S * 0.75) for x, y in p], fill='#c9ccd0')
    im.save(sys.argv[1]); print('Breite je Höhe', round(tot, 2))
