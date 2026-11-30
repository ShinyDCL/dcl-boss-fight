"""Where some things stand in the lobby, in plain Python (no Blender): read by the models (lobby_props.py) and by the
scene (../scene.py), so the two always agree. In the lobby's frame: origin at the plaza's centre, its floor top at
y 0. Keep the piano's numbers in step with src/client/lobby/piano.ts.
"""

# the piano path: from the spawn to the foot of the launch pad's steps (lobby.py LAUNCH_Z 20 less the bottom step's radius
# 7.4 and 0.3), about 1 m a key, on a pink plate PLATE_TOP thick
PIANO_Z = (-6.0, 20.0 - 7.4 - 0.3)
PLATE_TOP = 0.05
# the keys (each its own entity: it sinks and lights up under the feet, src/client/lobby/piano.ts): width, height; their resting
# bottoms (white on the plate, black lying across the white ones' west part); how far a white key sinks when stood
# on, down to the path's one flat collider, its top at PRESSED_TOP (src/client/lobby/piano.ts sinks the black keys 0.16 m, their
# tops a few cm over it then)
WHITE_W, WHITE_H = 5.3, 0.08
BLACK_W, BLACK_H, BLACK_D, BLACK_X = 3.0, 0.14, 0.56, -1.15
WHITE_Y = PLATE_TOP
BLACK_Y = PLATE_TOP + WHITE_H
WHITE_SINK = 0.05
PRESSED_TOP = WHITE_Y + WHITE_H - WHITE_SINK


def piano_keys():
    """The keys: (kind "white" / "black", x, y of its bottom, z of its centre, depth), south to north."""
    z0, z1 = PIANO_Z
    n = round(z1 - z0)
    pitch = (z1 - z0) / n
    keys = [("white", 0.0, WHITE_Y, z0 + (k + 0.5) * pitch, pitch - 0.08) for k in range(n)]
    keys += [("black", BLACK_X, BLACK_Y, z0 + (k + 1) * pitch, BLACK_D)
             for k in range(n - 1) if k % 7 in (0, 1, 3, 4, 5)]
    return keys


def white_depth():
    z0, z1 = PIANO_Z
    return (z1 - z0) / round(z1 - z0) - 0.08
