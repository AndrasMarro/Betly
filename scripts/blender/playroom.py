# Builds the play room around the tank diorama in Blender and exports it as a GLB for three.js.
#
#   pip install bpy                     (Blender as a Python module, no window needed)
#   python3 scripts/blender/playroom.py  (writes src/assets/tanks/playroom.glb and scripts/blender/playroom.blend)
#   or with a normal Blender: blender --background --python scripts/blender/playroom.py
#
# Units: 1 = one tile of the game (40 arena pixels). Blender is Z-up; the glTF export turns it into Y-up,
# so Blender +Y (away from the camera) becomes the far side of the arena in the game.
# The table top lies at Z = 0; the game puts that height under the diorama's base.
# The arena with its base is about 22.5 x 16.5 tiles: everything here stays outside |x| < 12.5, |y| < 9.
# Only the far side and the left and right sides are visible from the game camera; nothing goes in front.
import math
import os
import random

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_GLB = os.path.join(HERE, '..', '..', 'src', 'assets', 'tanks', 'playroom.glb')
OUT_BLEND = os.path.join(HERE, 'playroom.blend')
random.seed(7)

# ---------- palette: warm wood plus bright toy colours that sit well next to the teal rim ----------
COL = {
    'wood': ('#c98a50', 0.62), 'woodDark': ('#a86c3a', 0.7), 'woodEdge': ('#e0a768', 0.55),
    'red': ('#ef4b3f', 0.38), 'yellow': ('#ffc93c', 0.38), 'blue': ('#3d7bff', 0.38), 'green': ('#45c25a', 0.38),
    'orange': ('#ff8a2a', 0.38), 'purple': ('#9b5cff', 0.38), 'pink': ('#ff7fb0', 0.4), 'teal': ('#22b8b0', 0.38),
    'cream': ('#fff3dc', 0.5), 'paper': ('#fbf6ea', 0.8), 'white': ('#ffffff', 0.4), 'ink': ('#2a2733', 0.5),
    'rubber': ('#e8423a', 0.55), 'metal': ('#c9ccd4', 0.3),
}


def hex_rgba(h):
    h = h.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, 1.0)


MATS = {}


def mat(name):
    if name not in MATS:
        color, rough = COL[name]
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = hex_rgba(color)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = 0.8 if name == 'metal' else 0.0
        MATS[name] = m
    return MATS[name]


def finish(obj, material, bevel=0.0, segments=3, smooth=True):
    obj.data.materials.clear()
    obj.data.materials.append(mat(material))
    if bevel:
        mod = obj.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = 'ANGLE'
        mod.harden_normals = True
    if smooth:
        obj.data.shade_smooth()
    return obj


def box(name, size, loc, material, bevel=0.08, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    return finish(o, material, bevel)


def cyl(name, r, depth, loc, material, verts=32, rot=(0, 0, 0), bevel=0.04, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    finish(o, material, bevel, 2)
    if verts <= 8:  # crayons and pencils keep crisp facets
        o.data.shade_flat()
        o.modifiers.clear()
        finish(o, material, bevel, 1, smooth=False)
    return o


def sphere(name, r, loc, material, seg=40):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=r, location=loc)
    o = bpy.context.object
    o.name = name
    return finish(o, material)


def letter(name, ch, loc, rot, size, material, depth=0.06):
    bpy.ops.object.text_add(location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.data.body = ch
    o.data.size = size
    o.data.extrude = depth
    o.data.bevel_depth = 0.012
    o.data.align_x = 'CENTER'
    o.data.align_y = 'CENTER'
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.object
    return finish(o, material, smooth=False)


def group(name, objs, loc=(0, 0, 0), rot_z=0.0):
    """Parent objects under an empty so the game can treat every prop as one piece."""
    e = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(e)
    for o in objs:
        o.parent = e
    e.location = loc
    e.rotation_euler = (0, 0, rot_z)
    return e


# ---------- clean scene ----------
bpy.ops.wm.read_factory_settings(use_empty=True)

# ---------- the table: a big wooden top with planks and a rounded edge ----------
TW, TD, TH = 64.0, 46.0, 1.2
top = box('TableTop', (TW, TD, TH), (0, 0, -TH / 2), 'wood', bevel=0.35)
planks = []
n = 11
for i in range(n - 1):  # thin darker grooves between the planks, running left to right
    y = -TD / 2 + (i + 1) * TD / n
    planks.append(box(f'Groove{i}', (TW - 1.2, 0.09, 0.02), (0, y, 0.002), 'woodDark', bevel=0))
for i in range(n):  # a few lighter planks for life
    if i % 3 == 1:
        y = -TD / 2 + (i + 0.5) * TD / n
        planks.append(box(f'Plank{i}', (TW - 1.4, TD / n - 0.25, 0.012), (0, y, 0.001), 'woodEdge', bevel=0))
group('Table', [top, *planks])

props = []

# ---------- letter blocks (far left): a stack and two loose ones ----------
def block(name, ch, color, letter_color, loc, rz=0.0, s=2.2):
    b = box(name + 'Cube', (s, s, s), (0, 0, s / 2), color, bevel=0.18)
    parts = [b]
    # raised letters on the four sides and the top
    for k, (dx, dy, rx, rzz) in enumerate([(0, -1, math.pi / 2, 0), (1, 0, math.pi / 2, math.pi / 2), (0, 1, math.pi / 2, math.pi), (-1, 0, math.pi / 2, -math.pi / 2)]):
        parts.append(letter(f'{name}L{k}', ch, (dx * (s / 2 + 0.005), dy * (s / 2 + 0.005), s / 2), (rx, 0, rzz), s * 0.62, letter_color))
    parts.append(letter(f'{name}Lt', ch, (0, 0, s + 0.005), (0, 0, 0), s * 0.62, letter_color))
    return group(name, parts, loc, rz)


props += [
    block('BlockB', 'B', 'red', 'cream', (-17.5, 10.4, 0), 0.25),
    block('BlockE', 'E', 'yellow', 'blue', (-15.0, 10.9, 0), -0.15),
    block('BlockT', 'T', 'blue', 'yellow', (-16.3, 10.7, 2.2), 0.55),
    block('BlockL', 'L', 'green', 'cream', (-20.5, 7.5, 0), 0.6),
    block('BlockY', 'Y', 'purple', 'yellow', (16.8, -5.5, 0), -0.4),
]

# ---------- crayons (right side), lying loose ----------
CRAYONS = ['red', 'blue', 'yellow', 'green', 'orange', 'purple', 'pink']


def crayon(name, color, loc, rz):
    L, r = 5.2, 0.32
    body = cyl(name + 'Body', r, L, (0, 0, 0), color, verts=8, rot=(0, math.pi / 2, 0), bevel=0.02)
    tip = cyl(name + 'Tip', r * 0.98, 0.9, (L / 2 + 0.45, 0, 0), color, verts=8, rot=(0, math.pi / 2, 0), r2=0.06, bevel=0)
    band1 = cyl(name + 'Band1', r * 1.03, 0.35, (-L * 0.28, 0, 0), 'ink', verts=8, rot=(0, math.pi / 2, 0), bevel=0)
    band2 = cyl(name + 'Band2', r * 1.03, 0.35, (L * 0.28, 0, 0), 'ink', verts=8, rot=(0, math.pi / 2, 0), bevel=0)
    wrap = cyl(name + 'Wrap', r * 1.02, L * 0.46, (0, 0, 0), 'paper', verts=8, rot=(0, math.pi / 2, 0), bevel=0)
    g = group(name, [body, tip, band1, band2, wrap], (loc[0], loc[1], r * 0.93), rz)
    return g


props += [
    crayon('CrayonA', 'red', (16.5, 4.0), 1.35),
    crayon('CrayonB', 'blue', (18.2, 3.2), 1.5),
    crayon('CrayonC', 'yellow', (15.4, -1.5), 1.9),
    crayon('CrayonD', 'green', (19.3, -1.0), 1.2),
    crayon('CrayonE', 'purple', (-16.0, -3.5), 1.75),
]

# ---------- a stack of picture books (far right) ----------
books = []
z = 0.0
for i, (c, w, d, h, rz) in enumerate([('teal', 8.0, 6.0, 1.0, 0.1), ('orange', 7.4, 5.6, 0.9, -0.12), ('pink', 6.8, 5.2, 0.8, 0.22)]):
    cover = box(f'Book{i}', (w, d, h), (0, 0, z + h / 2), c, bevel=0.12)
    cover.rotation_euler.z = rz
    pages = box(f'Pages{i}', (w - 0.3, d - 0.5, h - 0.24), (0.18, 0, z + h / 2), 'paper', bevel=0.03)
    pages.rotation_euler.z = rz
    books += [cover, pages]
    z += h
props.append(group('Books', books, (17.5, 11.2, 0), -0.2))

# ---------- a rubber ball with a stripe (far side, middle-left) ----------
ball = sphere('BallBody', 1.9, (0, 0, 1.9), 'rubber')
stripe = bpy.ops.mesh.primitive_torus_add(major_radius=1.9, minor_radius=0.2, location=(0, 0, 1.9), rotation=(math.pi / 2, 0, 0.5))
stripe = finish(bpy.context.object, 'white')
stripe2 = bpy.ops.mesh.primitive_torus_add(major_radius=1.9, minor_radius=0.2, location=(0, 0, 1.9), rotation=(0, math.pi / 2, 0.5))
stripe2 = finish(bpy.context.object, 'yellow')
props.append(group('Ball', [ball, stripe, stripe2], (-6.5, 10.8, 0)))

# ---------- a spinning top (far side, right of the middle) ----------
prof = [(0.0, 0.0), (0.25, 0.25), (1.6, 1.3), (1.75, 1.6), (1.4, 1.95), (0.35, 2.15), (0.35, 2.9), (0.2, 3.0), (0.0, 3.0)]
mesh = bpy.data.meshes.new('TopMesh')
verts, faces, seg = [], [], 32
for i in range(seg):
    a = i / seg * math.tau
    for (r, h) in prof:
        verts.append((r * math.cos(a), r * math.sin(a), h))
m = len(prof)
for i in range(seg):
    j = (i + 1) % seg
    for k in range(m - 1):
        faces.append((i * m + k, j * m + k, j * m + k + 1, i * m + k + 1))
mesh.from_pydata(verts, [], faces)
mesh.update()
topobj = bpy.data.objects.new('TopBody', mesh)
bpy.context.collection.objects.link(topobj)
finish(topobj, 'yellow')
bpy.context.view_layer.objects.active = topobj
band = cyl('TopBand', 1.77, 0.3, (0, 0, 1.6), 'red', verts=32, bevel=0.05)
props.append(group('SpinTop', [topobj, band], (6.0, 10.9, 0), 0, ))
props[-1].rotation_euler = (0.18, 0.1, 0)  # leaning a little, as if it just fell over

# ---------- building bricks with studs (left side) ----------
def brick(name, color, nx, ny, loc, rz):
    u = 1.0
    body = box(name + 'Body', (nx * u, ny * u, 1.2 * u), (0, 0, 0.6 * u), color, bevel=0.06)
    parts = [body]
    for i in range(nx):
        for j in range(ny):
            parts.append(cyl(f'{name}S{i}{j}', 0.3, 0.22, ((i - (nx - 1) / 2) * u, (j - (ny - 1) / 2) * u, 1.31 * u), color, verts=20, bevel=0.04))
    return group(name, parts, loc, rz)


props += [
    brick('BrickA', 'blue', 4, 2, (-15.8, 2.5, 0), 0.3),
    brick('BrickB', 'yellow', 2, 2, (-17.6, 0.4, 0), -0.5),
    brick('BrickC', 'red', 2, 4, (-14.6, -6.8, 0), 0.9),
    brick('BrickD', 'green', 2, 2, (17.8, 8.2, 0), 0.2),
]
# one brick sitting on another
b2 = brick('BrickE', 'orange', 2, 2, (-15.5, 2.7, 1.2), 0.0)
props.append(b2)

# ---------- a pencil cup with pencils (far left corner) ----------
cup = cyl('CupBody', 1.6, 3.6, (0, 0, 1.8), 'teal', verts=40, bevel=0.1)
rim = bpy.ops.mesh.primitive_torus_add(major_radius=1.6, minor_radius=0.14, location=(0, 0, 3.6))
rim = finish(bpy.context.object, 'cream')
pencils = [cup, rim]
for k, (c, a, tilt) in enumerate([('red', 0.4, 0.18), ('yellow', 2.2, 0.22), ('blue', 4.1, 0.16), ('green', 5.4, 0.25)]):
    p = cyl(f'Pencil{k}', 0.17, 5.5, (0, 0, 0), c, verts=6, bevel=0)
    tip = cyl(f'PencilTip{k}', 0.17, 0.6, (0, 0, 3.05), 'woodEdge', verts=6, r2=0.03, bevel=0)
    tip.parent = p
    p.location = (math.cos(a) * 0.7, math.sin(a) * 0.7, 3.6)
    p.rotation_euler = (math.sin(a) * -tilt, math.cos(a) * tilt, 0)
    pencils += [p]
props.append(group('PencilCup', pencils, (-11.0, 11.4, 0)))

# ---------- a paper plane (right side) ----------
pm = bpy.data.meshes.new('PlaneMesh')
pm.from_pydata([(2.2, 0, 0.6), (-1.6, 1.3, 0.75), (-1.6, 0, 0), (-1.6, -1.3, 0.75), (-1.6, 0.15, 0.62), (-1.6, -0.15, 0.62)], [], [(0, 1, 4), (0, 4, 2), (0, 2, 5), (0, 5, 3)])
pm.update()
paper = bpy.data.objects.new('PaperPlane', pm)
bpy.context.collection.objects.link(paper)
finish(paper, 'cream', smooth=False)
props.append(group('Plane', [paper], (14.5, -9.5, 0.05), 2.4))

# ---------- dice (far side) ----------
def die(name, color, loc, rz):
    s = 1.3
    d = box(name + 'Cube', (s, s, s), (0, 0, s / 2), color, bevel=0.22)
    dots = []
    for k, (x, y) in enumerate([(-0.3, -0.3), (0.3, 0.3), (0, 0)]):
        dots.append(sphere(f'{name}D{k}', 0.11, (x, y, s - 0.03), 'white', seg=12))
    return group(name, [d, *dots], loc, rz)


props += [die('DieA', 'red', (1.5, 9.9, 0), 0.4), die('DieB', 'blue', (3.2, 10.4, 0), -0.3)]

# ---------- export ----------
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB, export_format='GLB', export_apply=True, export_yup=True,
    export_materials='EXPORT', export_lights=False, export_cameras=False,
)
print('wrote', os.path.abspath(OUT_GLB), os.path.getsize(OUT_GLB), 'bytes')
