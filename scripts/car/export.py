"""Terzo Millennio .blend -> plain triangles sorted into the parts the game draws.
Usage: python -I scripts/car/export.py "TERZO MILLENIO.blend" out.json   (then: node scripts/car/pack.mjs out.json public/race/terzo.glb)"""
import json
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from blend import Blend

b = Blend(sys.argv[1])
SCALE, GROUND = 4.62 / 1.96, 0.012
SKIP = ('Wheel.', 'wheelFR_motion', 'wheelFR_glass', 'front_piston_details_LOD4')
WHITE = (1, 1, 1)
# linear base colours, close to the ones stored in the file
TRIM = {
    'CARBONE': (.018, .019, .021), 'Carbone': (.018, .019, .021), 'Jantes': (.03, .03, .032), 'Fer': (.06, .06, .064), 'Fer.001': (.06, .06, .064),
    'Orange': (.8, .09, 0), 'Rouge': (.5, .004, .004), 'Material.041': (.5, .004, .004), 'Material.025': (.2, 0, 0), 'Blanc': (.6, .6, .6),
    'Material': (.25, .25, .25), 'Material.003': (.2, .2, .2), 'Material.040': (.2, .2, .2), 'Material.001': (.09, .09, .09), 'Jantes I': (.45, .45, .46), 'Tire': (.012, .012, .013), 'Tire.001': (.012, .012, .013),
}
mats = {m.ptr: m.id.name[2:] for m in b.all('MA')}
meshes = {m.ptr: m for m in b.all('ME')}
parts, hubs = {}, {}


def part(name, mat):
    if name.startswith('chassis_emissive_ID_rear') or mat == 'Lumière rouge':
        return 'tail', (1.5, .05, .03)
    if mat == 'Lumière blanche':
        return 'lamp', (2.1, 2, 1.7)
    if mat == 'Material.002':
        return 'neon', WHITE
    if mat in ('Vitres', 'Material.026'):
        return 'glass', (.01, .014, .018)
    if mat == 'Carosserie' and not name.startswith(('emissive_mesh', 'chassis_grid')):
        return 'paint', WHITE
    if name == 'Circle.003':
        return 'wheel_in', TRIM.get(mat, (.02, .02, .02))
    return 'trim', TRIM.get(mat, (.015, .015, .017))


for o in b.all('OB'):
    if struct.unpack_from('<h', b.d, o.o + b.structs[o.s][2]['type'][3])[0] != 1:
        continue
    name = o.id.name[2:]
    if name.startswith(SKIP):
        continue
    me, M = meshes[o.data], o.obmat
    # Blender is z-up with this car's nose towards -y; the game is y-up with the nose towards +z
    pts = []
    for v in b.at(me.mvert):
        x, y, z = v.co
        w = [M[i] * x + M[4 + i] * y + M[8 + i] * z + M[12 + i] for i in range(3)]
        pts.append((round(w[0] * SCALE, 5), round((w[2] - GROUND) * SCALE, 5), round(-w[1] * SCALE, 5)))
    det = M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5])
    wheel = name.startswith(('wheelFR', 'Roues'))
    if wheel:
        cx = sum(p[0] for p in pts) / len(pts)
        if cx < 0:
            continue  # the game turns the right-hand wheels round for the left side
        end = 'F' if sum(p[2] for p in pts) > 0 else 'R'
        if name.startswith('Roues'):
            lo, hi = [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]
            hubs[end] = {'x': (lo[0] + hi[0]) / 2, 'y': (lo[1] + hi[1]) / 2, 'z': (lo[2] + hi[2]) / 2, 'r': (hi[1] - lo[1]) / 2}
    raw = b.raw(me.mat)
    slots = [mats.get(int.from_bytes(raw[i * 8:i * 8 + 8], 'little'), '') for i in range(me.totcol)]
    loops = [l.v for l in b.at(me.mloop)]
    for p in b.at(me.mpoly):
        mat = slots[p.mat_nr] if p.mat_nr < len(slots) else ''
        if wheel:
            key, color = ('glow' + end, WHITE) if mat == 'Lumière Orange' else ('wheel' + end, TRIM.get(mat, (.03, .03, .03)))
        else:
            key, color = part(name, mat)
        idx = loops[p.loopstart:p.loopstart + p.totloop]
        if det < 0:
            idx.reverse()
        out = parts.setdefault(key, {}).setdefault(','.join(map(str, color)), [])
        for i in range(1, len(idx) - 1):
            for k in (idx[0], idx[i], idx[i + 1]):
                out.extend(pts[k])

json.dump({'parts': parts, 'hubs': hubs}, open(sys.argv[2], 'w'))
print({k: sum(len(t) // 9 for t in v.values()) for k, v in parts.items()}, hubs)
