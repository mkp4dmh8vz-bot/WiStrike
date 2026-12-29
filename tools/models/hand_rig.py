# Maße der Hand (rechte Hand, Spielkoordinaten): Handgelenk im Ursprung, Finger nach -z, Daumen nach +y, Handfläche nach -x.
# Beugen heißt: Drehung um +y (rechts) bzw. -y (links).
import numpy as np

FINGERS = {
    'index':  dict(base=(0.002, 0.0290, -0.0920), seg=(0.0430, 0.0265, 0.0225), r=(0.0108, 0.0100, 0.0092, 0.0078), yaw=0.0),
    'middle': dict(base=(0.004, 0.0090, -0.0945), seg=(0.0470, 0.0295, 0.0235), r=(0.0110, 0.0102, 0.0094, 0.0080), yaw=0.0),
    'ring':   dict(base=(0.003, -0.0110, -0.0900), seg=(0.0435, 0.0275, 0.0230), r=(0.0106, 0.0098, 0.0091, 0.0078), yaw=0.0),
    'pinky':  dict(base=(0.000, -0.0300, -0.0810), seg=(0.0345, 0.0210, 0.0205), r=(0.0098, 0.0090, 0.0083, 0.0072), yaw=0.0),
}
THUMB = dict(pts=[(-0.0060, 0.0240, -0.0260), (-0.0190, 0.0500, -0.0560), (-0.0215, 0.0640, -0.0850), (-0.0215, 0.0730, -0.1110)], r=(0.0150, 0.0125, 0.0112, 0.0092))
NAMES = ['index', 'middle', 'ring', 'pinky']
FORE = 0.265       # Länge Unterarm
UPPER = 0.290      # Länge Oberarm


def joints():
    """Gelenke der rechten Hand als [(Name, Elternname, Ort)]."""
    J = [('upper', None, (0, 0, FORE + UPPER)), ('fore', 'upper', (0, 0, FORE)), ('hand', 'fore', (0, 0, 0))]
    for i in range(3): J.append((f'thumb{i + 1}', 'hand' if i == 0 else f'thumb{i}', THUMB['pts'][i]))
    for n in NAMES:
        f = FINGERS[n]; p = np.array(f['base'])
        for i in range(3):
            J.append((f'{n}{i + 1}', 'hand' if i == 0 else f'{n}{i}', tuple(p))); p = p + np.array((0, 0, -f['seg'][i]))
    return J


def rotY(a): c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rotAxis(ax, a):
    ax = np.asarray(ax, float); ax = ax / np.linalg.norm(ax); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
# Achse, um die der Daumen zur Handfläche schließt
THUMB_AXIS = np.array([-0.35, 0.93, 0.0]); THUMB_AXIS = THUMB_AXIS / np.linalg.norm(THUMB_AXIS)
THUMB_OPP = np.array([0.0, 0.0, 1.0])       # Gegenüberstellen: Daumen über die Handfläche schwenken
