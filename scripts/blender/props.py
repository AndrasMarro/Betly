# Diorama-Requisiten für den Tisch rund um die Arena -> src/assets/tanks/props.glb
# Säulen aus Holz (prop_column_s / _m / _l, Höhe 1.2 / 1.8 / 2.4, Fussabdruck 0.9): Sockel, Fussringe, Schaft mit 8 Kanneluren, Halsring, Kapitell, Deckplatte.
# Säulen tragen UVs (Marmor): 1 UV = 1.0 Kachel, zylindrisch (Schaft, Ringe) bzw. Box-Projektion (Sockel, Platte), v = z, gleicher Massstab in S/M/L.
# Schreibtisch-/Werkstatt-Gegenstände (eigene Designs, ohne Marken): prop_pencil (1.8 lang), prop_tape_roll (0.8 Ø), prop_ruler (1.7),
# prop_mug (0.74 inkl. Henkel), prop_spool (0.52 Ø), prop_clamp (0.7 x 0.22, Höhe 1.04), prop_top (Holz-Kreisel), prop_screwdriver, prop_bolt (Schraube + Mutter).
# Masse in Kacheln (Blender Z-up, Ursprung = Mitte der Grundfläche auf z = 0, +X = lange Seite; glTF dreht auf +Y up).
# Hinweis: Attribut heisst bewusst COLOR_0 (Blender-glTF-Exporter-Bug: ab dem 2. Material wird sonst 1.0 geschrieben, weil vc_key statt gltf_name gemappt wird).
# Vertex-Farbe "Col" (COLOR_0, linear): Holzmaterial wood_column = nur Helligkeit (Fläche ~0.84, Kannelur dunkler, Fuss AO), Textur setzt der Code
# (wie wood_block in blocks.glb). Alle anderen Materialien tragen ihre Farbe in "Col" (Base Color = Col), Rauheit/Metall im Material.
# Lauf: blender -b -P scripts/blender/props.py  (Ausgabe per PROPS_OUT, sonst src/assets/tanks/props.glb). Eigene Szene "Props".
import math as m
import os
import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.environ.get('PROPS_OUT') or os.path.join(ROOT, 'src/assets/tanks/props.glb')
SHARP = m.radians(38)  # Kanten über diesem Winkel bleiben hart, der Rest wird weich schattiert

old = bpy.data.scenes.get('Props')
if old:
    for o in list(old.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.scenes.remove(old)
for coll in (bpy.data.meshes, bpy.data.materials):
    for d in list(coll):
        if d.name.startswith(('prop_', 'wood_column', 'pencil_', 'eraser_', 'tape_', 'ruler_', 'mug_', 'spool_', 'clamp_', 'top_', 'screwdriver_', 'bolt_', 'nut_', 'tmp')):
            coll.remove(d)
scene = bpy.data.scenes.new('Props')
bpy.context.window.scene = scene


def lin(h):  # sRGB-Hex -> linear
    c = [((h >> s & 255) / 255) for s in (16, 8, 0)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


# Material: (Rauheit, Metall). Farbe steckt in Col.
MATS = {'wood_column': (0.55, 0), 'pencil_paint': (0.35, 0), 'pencil_wood': (0.7, 0), 'pencil_graphite': (0.4, 0.3), 'pencil_ferrule': (0.3, 0.9),
        'eraser_pink': (0.85, 0), 'tape_core': (0.6, 0), 'tape_adhesive': (0.25, 0), 'ruler_wood': (0.5, 0),
        'ruler_steel': (0.3, 0.9), 'ruler_ink': (0.6, 0), 'mug_ceramic': (0.25, 0), 'mug_coffee': (0.15, 0), 'spool_wood': (0.55, 0), 'spool_thread': (0.8, 0), 'clamp_paint': (0.4, 0.1), 'clamp_steel': (0.35, 0.9),
        'top_wood': (0.55, 0), 'top_paint': (0.4, 0), 'screwdriver_handle': (0.4, 0), 'screwdriver_steel': (0.3, 0.9), 'bolt_steel': (0.35, 0.85), 'nut_brass': (0.35, 0.85)}
mats = {}
for name, (rough, metal) in MATS.items():
    mt = bpy.data.materials.new(name)
    mt.use_nodes = True
    b = mt.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = rough, metal
    at = mt.node_tree.nodes.new('ShaderNodeVertexColor')
    at.layer_name = 'COLOR_0'
    mt.node_tree.links.new(at.outputs['Color'], b.inputs['Base Color'])
    mats[name] = mt


def ao(z, k=0.18, lo=0.7):  # Boden dunkler
    t = max(0.0, min(1.0, z / k))
    return lo + (1 - lo) * t * t * (3 - 2 * t)


TILE = 1.0  # Marmor: 1 UV = 1 Kachel
CIRC = 2 * m.pi * 0.36  # feste Umfangslänge für u, damit der Massstab bei allen Radien ähnlich bleibt


def assign_uv(bm, mode):
    """mode 'cyl': u = Winkel * CIRC, v = z; 'box': Projektion nach Hauptachse der Normalen. Horizontale Flächen immer planar (x, y)."""
    lay = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        us = []
        for lp in f.loops:
            c = lp.vert.co
            if abs(n.z) > 0.7:
                uv = (c.x, c.y)
            elif mode == 'box':
                uv = (c.y, c.z) if abs(n.x) > abs(n.y) else (c.x, c.z)
            else:
                uv = (m.atan2(c.y, c.x) / (2 * m.pi) * CIRC, c.z)
            us.append(uv)
        if mode == 'cyl' and abs(n.z) <= 0.7:  # Naht bei +-pi schliessen
            mx = max(u for u, _ in us)
            us = [(u + CIRC if u < mx - CIRC / 2 else u, v) for u, v in us]
        for lp, (u, v) in zip(f.loops, us):
            lp[lay].uv = (u / TILE, v / TILE)


def part(bm, mat, col, smooth=True, uv=None):
    """Fertiges Teil: Material, Farbe pro Loop (col(co, normal) -> rgb, linear), weiche/harte Kanten."""
    bm.normal_update()
    if uv:
        assign_uv(bm, uv)
    lay = bm.loops.layers.float_color.get('COLOR_0') or bm.loops.layers.float_color.new('COLOR_0')
    idx = list(MATS).index(mat)
    for f in bm.faces:
        f.material_index = idx
        f.smooth = smooth
        for lp in f.loops:
            c = col(lp.vert.co, f.normal)
            lp[lay] = (c[0], c[1], c[2], 1.0)
    for e in bm.edges:
        e.smooth = not (e.is_boundary or (len(e.link_faces) == 2 and e.calc_face_angle(0.0) > SHARP)) if smooth else False
    return bm


def solid(c):
    return lambda co, n: c


def lathe(prof, n=16, loop=False, cx=0.0, cy=0.0):
    """Drehkörper um Z. prof = [(r, z)], geschlossen: Start und Ende auf der Achse (r=0) oder loop=True. Normalen nach aussen."""
    bm = bmesh.new()
    rings = []
    for r, z in prof:
        if r < 1e-6:
            rings.append([bm.verts.new((cx, cy, z))] * n)
        else:
            rings.append([bm.verts.new((cx + r * m.cos(2 * m.pi * j / n), cy + r * m.sin(2 * m.pi * j / n), z)) for j in range(n)])
    pairs = list(zip(range(len(prof)), range(1, len(prof)))) + ([(len(prof) - 1, 0)] if loop else [])
    for a, b in pairs:
        for j in range(n):
            q = [rings[a][j], rings[a][(j + 1) % n], rings[b][(j + 1) % n], rings[b][j]]
            q = [v for i, v in enumerate(q) if v is not q[i - 1]]
            if len(q) >= 3 and len(set(q)) >= 3:
                bm.faces.new(q)
    return bm


def prism(pts, z0, z1, caps=(True, True)):
    """Gerade Säule über Polygon pts (gegen den Uhrzeigersinn) von z0 bis z1."""
    bm = bmesh.new()
    lo = [bm.verts.new((x, y, z0)) for x, y in pts]
    hi = [bm.verts.new((x, y, z1)) for x, y in pts]
    k = len(pts)
    for i in range(k):
        j = (i + 1) % k
        bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    if caps[1]:
        bm.faces.new(hi)
    if caps[0]:
        bm.faces.new(lo[::-1])
    return bm


def box(sx, sy, h, bevel=0.02, seg=2, z0=0.0, dx=0.0, dy=0.0, nobottom=False):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for q in bm.verts:
        q.co = (q.co.x * sx + dx, q.co.y * sy + dy, (q.co.z + 0.5) * h + z0)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, affect='EDGES')
    if nobottom:
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.9 and f.calc_center_median().z < z0 + 1e-4], context='FACES_ONLY')
    return bm


def circle(r, n, a0=0.0):
    return [(r * m.cos(a0 + 2 * m.pi * i / n), r * m.sin(a0 + 2 * m.pi * i / n)) for i in range(n)]


def xform(bm, mat):
    bmesh.ops.transform(bm, matrix=mat, verts=bm.verts[:])
    return bm


def merge(parts):
    out = parts[0]
    for b in parts[1:]:
        tmp = bpy.data.meshes.new('tmp')
        b.to_mesh(tmp)
        b.free()
        out.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    return out


objs = []


def build(name, parts):
    me = bpy.data.meshes.new(name)
    merge(parts).to_mesh(me)
    for mt in mats.values():
        me.materials.append(mt)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    me.color_attributes.active_color = me.color_attributes['COLOR_0']
    objs.append(ob)
    return ob


# ---------- Säulen ----------
def flutes(r, d, k=8):
    out = []
    for i in range(k):
        for da, rr in ((3, r), (11, r - d), (34, r - d), (42, r)):  # Grat - Wand - Grund - Wand, 45 Grad je Segment
            t = m.radians(i * 360 / k + da)
            out.append((rr * m.cos(t), rr * m.sin(t)))
    return out


def column(name, H):
    W = 0.84  # hell wie Blöcke: Fläche ~0.84
    wood = lambda b=W: (lambda co, n: (b * ao(co.z) * (1.07 if n.z > 0.9 else 1.0),) * 3)
    FLY, SH = 0.30, H - 0.30 - 0.40  # Schaft von z=0.30 bis H-0.40
    R, D = 0.33, 0.04
    shaft = lambda co, n: (W * ao(co.z) * (0.58 if m.hypot(co.x, co.y) < R - D + 0.012 else 1.0),) * 3
    z = H
    return build(name, [
        part(box(0.9, 0.9, 0.12, bevel=0.025, nobottom=True), 'wood_column', wood(), uv='box'),
        part(lathe([(0, 0.12), (0.43, 0.12), (0.43, 0.17), (0.39, 0.22), (0.39, 0.25), (0, 0.25)], 14), 'wood_column', wood(), uv='cyl'),
        part(lathe([(0, 0.25), (0.37, 0.25), (0.36, 0.30), (0, 0.30)], 14), 'wood_column', wood(0.8), uv='cyl'),
        part(prism(flutes(R, D), FLY, FLY + SH, (False, False)), 'wood_column', shaft, smooth=False, uv='cyl'),
        part(lathe([(0, z - 0.42), (0.35, z - 0.42), (0.35, z - 0.37), (0.33, z - 0.35), (0, z - 0.35)], 14), 'wood_column', wood(0.8), uv='cyl'),
        part(lathe([(0, z - 0.35), (0.33, z - 0.35), (0.34, z - 0.30), (0.40, z - 0.19), (0.44, z - 0.10), (0, z - 0.10)], 14), 'wood_column', wood(), uv='cyl'),
        part(box(0.92, 0.92, 0.10, bevel=0.02, z0=z - 0.10, nobottom=True), 'wood_column', wood(0.88), uv='box'),
    ])


# ---------- Bleistift (liegt entlang +X, Länge 1.8, Sechskant 0.18) ----------
def pencil():
    R, L0 = 0.09, -0.9
    yellow, dark = lin(0xe8b422), lin(0x2a2118)
    parts = [
        part(lathe([(0, 0.0), (0.072, 0.0), (0.078, 0.02), (0.078, 0.12), (0, 0.12)], 12), 'eraser_pink', lambda co, n: lin(0xe8809c)),
        part(lathe([(0, 0.12), (0.086, 0.12), (0.086, 0.26), (0, 0.26)], 12), 'pencil_ferrule', lambda co, n: lin(0xb8bcc2)),
        part(prism(circle(R, 6, m.radians(30)), 0.26, 1.46), 'pencil_paint', lambda co, n: tuple(c * (0.62 if abs(co.z - 0.26) < 0.02 else 1.0) for c in yellow), smooth=False),
        part(lathe([(0, 1.46), (0.082, 1.46), (0.03, 1.72), (0, 1.72)], 12), 'pencil_wood', lambda co, n: lin(0xd9a566)),
        part(lathe([(0, 1.72), (0.03, 1.72), (0.0, 1.80)], 12), 'pencil_graphite', lambda co, n: lin(0x3a3a3e)),
    ]
    for b in parts:
        xform(b, Matrix.Translation((0, 0, 0)) @ Matrix.Rotation(m.radians(90), 4, 'Y') @ Matrix.Translation((0, 0, -0.9)))
        xform(b, Matrix.Translation((0, 0, 0.086)))  # Ferrule (r 0.086) liegt auf
    # Col-Farbe nach dem Drehen: AO über z (Boden dunkler)
    return build('prop_pencil', parts)


def tape_roll():
    ro, rc, hc, ht = 0.40, 0.25, 0.30, 0.26
    return build('prop_tape_roll', [
        part(lathe([(0.20, 0.0), (0.25, 0.0), (0.25, hc), (0.20, hc)], 20, loop=True), 'tape_core', lambda co, n: tuple(c * ao(co.z, 0.12, 0.8) for c in lin(0xe9e1c8))),
        part(lathe([(0.25, 0.02), (0.38, 0.02), (0.40, 0.045), (0.40, ht - 0.045), (0.38, ht - 0.02), (0.25, ht - 0.02)], 20, loop=True), 'tape_adhesive',
             lambda co, n: tuple(c * ao(co.z, 0.12, 0.8) for c in lin(0xc89a3a))),
    ])


def ruler():
    L, Wd, T = 1.7, 0.34, 0.06
    wood = lambda co, n: tuple(c * ao(co.z, 0.06, 0.8) for c in lin(0xd2a560))
    parts = [part(box(L, Wd, T, bevel=0.012, seg=1), 'ruler_wood', wood),
             part(box(L - 0.02, 0.05, T + 0.01, bevel=0.004, seg=1, dy=-Wd / 2 + 0.035), 'ruler_steel', lambda co, n: lin(0xb4b8bc))]
    for i in range(0, 33):
        x = -L / 2 + 0.07 + i * 0.05
        ln = 0.16 if i % 4 == 0 else 0.09
        parts.append(part(box(0.012, ln, T + 0.004, bevel=0, dy=Wd / 2 - 0.02 - ln / 2, dx=x), 'ruler_ink', lambda co, n: lin(0x2a2118), smooth=False))
    return build('prop_ruler', parts)


def mug():
    r, h, w = 0.28, 0.55, 0.045
    bands = lambda co, n: tuple(c * ao(co.z, 0.1, 0.8) for c in (lin(0xf2efe6) if 0.26 < co.z < 0.34 else lin(0x2d7f8c)))
    body = lathe([(0, 0), (r - 0.03, 0), (r, 0.03), (r, h), (r - w, h), (r - w, 0.07), (0, 0.07)], 18)
    coffee = lathe([(0, 0.47), (r - w - 0.005, 0.47), (r - w - 0.005, 0.475), (0, 0.475)], 18)
    # Henkel: Halbring in der XZ-Ebene an +X, Röhre r=0.045 mit 8 Seiten
    hb = bmesh.new()
    cz, rr, tr, steps = 0.30, 0.14, 0.045, 9
    ringv = []
    for i in range(steps + 1):
        a = m.radians(-90 + 180 * i / steps)  # Halbkreis von unten nach oben, nach aussen offen
        c = Vector((r - 0.01 + 0.0 + rr * m.cos(a) * 0.9, 0, cz + rr * m.sin(a) * 1.15))
        t = Vector((-m.sin(a) * 0.9, 0, m.cos(a) * 1.15)).normalized()
        nrm = Vector((m.cos(a) * 1.15, 0, m.sin(a) * 0.9)).normalized()
        ringv.append([hb.verts.new(c + (nrm * m.cos(2 * m.pi * k / 8) + Vector((0, 1, 0)) * m.sin(2 * m.pi * k / 8)) * tr) for k in range(8)])
    for i in range(steps):
        for k in range(8):
            hb.faces.new((ringv[i][k], ringv[i][(k + 1) % 8], ringv[i + 1][(k + 1) % 8], ringv[i + 1][k]))
    bmesh.ops.recalc_face_normals(hb, faces=hb.faces[:])
    for cap in (ringv[0], ringv[-1]):  # Kappen (liegen im Körper), Normalen nach aussen
        hb.faces.new(cap)
    bmesh.ops.recalc_face_normals(hb, faces=hb.faces[:])
    return build('prop_mug', [part(body, 'mug_ceramic', bands), part(coffee, 'mug_coffee', lambda co, n: lin(0x3b2314)),
                              part(hb, 'mug_ceramic', lambda co, n: lin(0x2d7f8c))])


def spool():
    wood = lambda co, n: tuple(c * ao(co.z, 0.08, 0.8) for c in lin(0xc9985a))
    thread = lambda co, n: tuple(c * (0.85 + 0.15 * m.sin(co.z * 120)) for c in lin(0xc2332f))
    return build('prop_spool', [
        part(lathe([(0, 0), (0.24, 0), (0.26, 0.02), (0.26, 0.06), (0.21, 0.07), (0, 0.07)], 18), 'spool_wood', wood),
        part(lathe([(0, 0.07), (0.12, 0.07), (0.12, 0.45), (0, 0.45)], 12), 'spool_wood', wood),
        part(lathe([(0, 0.07), (0.21, 0.07), (0.21, 0.45), (0, 0.45)], 18), 'spool_thread', thread),
        part(lathe([(0, 0.45), (0.21, 0.45), (0.26, 0.46), (0.26, 0.50), (0.24, 0.52), (0, 0.52)], 18), 'spool_wood', lambda co, n: lin(0xd8a96a)),
    ])


def clamp():
    frame = [(-0.35, 0), (0.30, 0), (0.30, 0.14), (-0.21, 0.14), (-0.21, 0.66), (0.30, 0.66), (0.30, 0.80), (-0.35, 0.80)]
    fb = xform(prism([(x, -0.11 + 0 * y) for x, y in []] or frame, 0, 0.2), Matrix.Identity(4))
    # Rahmenpolygon liegt in XY (Dicke entlang z): auf XZ drehen, Dicke 0.2 entlang Y
    xform(fb, Matrix.Rotation(m.radians(90), 4, 'X'))
    xform(fb, Matrix.Translation((0, 0.1, 0)))
    bmesh.ops.bevel(fb, geom=fb.edges[:], offset=0.015, segments=1, affect='EDGES')
    sx_ = 0.14
    screw = lathe([(0, 0.26), (0.04, 0.26), (0.04, 1.0), (0, 1.0)], 8, cx=sx_)
    pad = lathe([(0, 0.2), (0.085, 0.2), (0.085, 0.26), (0, 0.26)], 10, cx=sx_)
    bar = xform(lathe([(0, -0.14), (0.03, -0.14), (0.03, 0.14), (0, 0.14)], 8), Matrix.Translation((sx_, 0, 1.0)) @ Matrix.Rotation(m.radians(90), 4, 'X'))
    cap = lambda sg: xform(lathe([(0, 0), (0.05, 0), (0.05, 0.05), (0, 0.05)], 8), Matrix.Translation((sx_, sg * 0.14, 1.0 - 0.025)) @ Matrix.Identity(4))
    steel = lambda co, n: tuple(c * ao(co.z, 0.1, 0.8) for c in lin(0xa6abb2))
    return build('prop_clamp', [
        part(fb, 'clamp_paint', lambda co, n: tuple(c * ao(co.z, 0.12, 0.78) for c in lin(0xc8372d)), smooth=True),
        part(screw, 'clamp_steel', steel), part(pad, 'clamp_steel', lambda co, n: lin(0x3a3a3e)), part(bar, 'clamp_steel', steel),
    ])


def settle(parts):
    """Teile so heben, dass der tiefste Punkt auf z = 0 liegt."""
    z0 = min(v.co.z for b in parts for v in b.verts)
    for b in parts:
        xform(b, Matrix.Translation((0, 0, -z0)))
    return parts


def top():
    """Holz-Kreisel: Spitze, bunt gebänderter Kegel, Rand, Stiel mit Knauf. Ø 0.54, Höhe 0.58."""
    wood = lambda co, n: tuple(c * ao(co.z, 0.06, 0.8) for c in lin(0xd9a566))
    flat = lambda h: (lambda co, n: lin(h))
    cone = lambda z: 0.07 + (z - 0.04) * 1.125  # Kegelradius bei Höhe z (0.04..0.20)
    band = lambda z0, z1: [(cone(z0), z0), (cone(z1), z1)]
    return build('prop_top', [
        part(lathe([(0, 0), (0.03, 0.005), (0.07, 0.04), (cone(0.09), 0.09)], 16), 'top_wood', wood),
        part(lathe(band(0.09, 0.14), 16), 'top_paint', flat(0xd23a2f)),
        part(lathe(band(0.14, 0.20), 16), 'top_paint', flat(0xf0e6c8)),
        part(lathe([(cone(0.20), 0.20), (0.27, 0.23), (0.265, 0.27), (0.24, 0.29), (0, 0.29)], 16), 'top_paint', flat(0x2f5fb8)),
        part(lathe([(0, 0.29), (0.05, 0.29), (0.05, 0.50), (0.075, 0.52), (0.075, 0.55), (0.05, 0.58), (0, 0.58)], 12), 'top_wood', wood),
    ])


def screwdriver():
    """Schraubendreher, liegt entlang +X (Länge 1.55, Griff Ø 0.23), Spitze leicht abgesenkt."""
    grip = lambda co, n: tuple(c * ao(co.z, 0.05, 0.8) for c in lin(0xe0702a))
    ridge = [(0, 0), (0.07, 0), (0.1, 0.03), (0.115, 0.08)]
    for i in range(6):  # Griffrillen
        z = 0.14 + i * 0.07
        ridge += [(0.12, z), (0.105, z + 0.035)]
    ridge += [(0.115, 0.58), (0.09, 0.62)]
    steel = lambda co, n: lin(0xb0b4ba)
    parts = [
        part(lathe(ridge + [(0, 0.62)], 14), 'screwdriver_handle', grip),
        part(lathe([(0, 0.62), (0.07, 0.62), (0.07, 0.70), (0.03, 0.70), (0.03, 1.44), (0.035, 1.50), (0.018, 1.55), (0, 1.55)], 10), 'screwdriver_steel', steel),
    ]
    for b in parts:
        xform(b, Matrix.Rotation(m.radians(90 - 3.8), 4, 'Y') @ Matrix.Translation((0, 0, -0.775)))
    settle(parts)
    return build('prop_screwdriver', parts)


def bolt():
    """Sechskantschraube mit halb aufgedrehter Messingmutter, steht auf dem Kopf: Fussabdruck 0.40, Höhe 0.72."""
    steel = lambda co, n: tuple(c * ao(co.z, 0.06, 0.8) for c in lin(0x9aa0a8))
    brass = lambda co, n: tuple(c * (0.85 + 0.15 * min(1.0, max(0.0, (co.z - 0.30) / 0.12))) for c in lin(0xc9a13a))
    hexr = lambda af: af / m.sqrt(3)
    h = prism(circle(hexr(0.34), 6), 0, 0.14)
    bmesh.ops.bevel(h, geom=h.edges[:], offset=0.014, segments=1, affect='EDGES')
    nut = prism(circle(hexr(0.30), 6), 0.30, 0.43)
    bmesh.ops.bevel(nut, geom=nut.edges[:], offset=0.014, segments=1, affect='EDGES')
    prof = [(0, 0.14), (0.058, 0.14)]
    z = 0.14
    for _ in range(6):  # Gewinde: 6 Zähne
        prof += [(0.058, z), (0.072, z + 0.02), (0.072, z + 0.034), (0.058, z + 0.054)]
        z += 0.08
    prof += [(0.058, 0.64), (0.04, 0.70), (0, 0.72)]
    return build('prop_bolt', [
        part(h, 'bolt_steel', steel, smooth=False),
        part(lathe(prof, 10), 'bolt_steel', steel),
        part(nut, 'nut_brass', brass, smooth=False),
    ])


for nm, H in (('prop_column_s', 1.2), ('prop_column_m', 1.8), ('prop_column_l', 2.4)):
    column(nm, H)
for fn in (pencil, tape_roll, ruler, mug, spool, clamp, top, screwdriver, bolt):
    fn()

# ---------- Export ----------
for o in scene.objects:
    o.select_set(o in objs)
bpy.context.view_layer.objects.active = objs[0]
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_cameras=False, export_lights=False, export_image_format='JPEG',
                          export_vertex_color='MATERIAL', export_all_vertex_colors=False, use_active_scene=True)
for o in objs:
    vs = [q.co for q in o.data.vertices]
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    used = sorted({o.data.materials[p.material_index].name for p in o.data.polygons})
    print(o.name, tris, 'tris', 'x', round(max(q.x for q in vs) - min(q.x for q in vs), 3), 'y', round(max(q.y for q in vs) - min(q.y for q in vs), 3),
          'z', round(min(q.z for q in vs), 3), '..', round(max(q.z for q in vs), 3), used)
print('props', OUT, os.path.getsize(OUT), 'bytes')

# nur Vorschau: Objekte nebeneinander (der Export ist schon geschrieben)
POS = {'prop_column_s': (0, 0), 'prop_column_m': (1.5, 0), 'prop_column_l': (3.0, 0), 'prop_pencil': (1.5, -2.2), 'prop_tape_roll': (6.5, 0), 'prop_ruler': (1.5, -3.4), 'prop_mug': (5.0, -1.5), 'prop_spool': (7.5, -1.5),
       'prop_clamp': (8.6, 0), 'prop_top': (6.5, -1.5), 'prop_screwdriver': (5.0, -3.0), 'prop_bolt': (8.6, -1.5)}
for o in objs:
    o.location.x, o.location.y = POS[o.name]
