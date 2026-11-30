# Zerstörbarer Pappkarton für das Panzer-Diorama -> src/assets/tanks/carton.glb
# Masse aus theme.ts (CARTON): Grundfläche 0.94, Höhe 1.2, Fase 0.03. Ursprung = Mitte der Grundfläche, Z = 0. 1 Einheit = 1 Kachel.
# Wellpappe wird prozedural gebacken (Poly Haven hat keine Karton-Texturen): Kraftpapier-Fasern, Flecken, senkrechte Wellen,
# Knicklinie der Klappen an jeder Seite. Klebeband als eigenes Teil (Material "tape") über die Fuge und zwei Seiten hinab.
# Lauf: blender -b -P scripts/blender/carton.py  (oder per Blender-MCP). Baut alles in einer eigenen Szene "Carton".
import os
import bmesh
import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'src/assets/tanks/carton.glb')
W, H, BEVEL = 0.94, 1.2, 0.03
TAPE_W, TAPE_TAIL, LIFT = 0.24 * W, 0.17 * H, 0.002
CREASE = 0.075 * H  # Knicklinie unter der Oberkante
TEX = 512

# ---------- eigene Szene, die Szene des Nutzers bleibt unberührt ----------
old = bpy.data.scenes.get('Carton')
if old:
    for o in list(old.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.scenes.remove(old)
for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images):  # alte Daten weg, damit die Namen im GLB stimmen
    for name in ('carton', 'tape', 'carton_diff', 'carton_nor'):
        if name in coll:
            coll.remove(coll[name])
scene = bpy.data.scenes.new('Carton')
bpy.context.window.scene = scene


def link(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


# ---------- Karton: Würfel mit Fase ----------
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
for v in bm.verts:
    v.co.x *= W
    v.co.y *= W
    v.co.z = (v.co.z + 0.5) * H
bmesh.ops.bevel(bm, geom=bm.edges[:], offset=BEVEL, segments=2, affect='EDGES', profile=0.5)
carton = link('carton', bm)  # flach schattiert: kantiger Karton, Fasen fangen das Licht

# UVs ohne Überlappung (fürs Backen)
bpy.context.view_layer.objects.active = carton
carton.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.02)
bpy.ops.object.mode_set(mode='OBJECT')

# ---------- Klebeband: Streifen über die Deckelfuge (entlang Y) und an zwei Seiten hinab ----------
bm = bmesh.new()
hw, e, top = TAPE_W / 2, W / 2 + LIFT, H + LIFT
prof = [(-e, H - TAPE_TAIL), (-e, top - BEVEL), (-W / 2 + BEVEL, top), (W / 2 - BEVEL, top), (e, top - BEVEL), (e, H - TAPE_TAIL)]
rows = [[bm.verts.new((x, y, z)) for (y, z) in prof] for x in (-hw, hw)]
for i in range(len(prof) - 1):
    bm.faces.new((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
tape = link('tape', bm)


# ---------- Materialien ----------
def principled(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes['Principled BSDF']


tm, _, _, tb = principled('tape')
tb.inputs['Base Color'].default_value = (0.42, 0.25, 0.08, 1)  # bernsteinfarbenes Packband, glänzend
tb.inputs['Roughness'].default_value = 0.22
tape.data.materials.append(tm)

cm, N, L, cb = principled('carton')
carton.data.materials.append(cm)
tc = N.new('ShaderNodeTexCoord')
xyz = N.new('ShaderNodeSeparateXYZ')
L.new(tc.outputs['Object'], xyz.inputs[0])


def math(op, a, b=None):
    n = N.new('ShaderNodeMath')
    n.operation = op
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            L.new(v, n.inputs[i])
    return n.outputs[0]


# Fasern: feines, gestrecktes Rauschen
noise = N.new('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value = 28
noise.inputs['Detail'].default_value = 10
noise.inputs['Roughness'].default_value = 0.65
# Flecken: grosse, weiche Helligkeitsunterschiede
blot = N.new('ShaderNodeTexNoise')
blot.inputs['Scale'].default_value = 2.5
L.new(tc.outputs['Object'], blot.inputs['Vector'])
L.new(tc.outputs['Object'], noise.inputs['Vector'])
# Wellen der Wellpappe: senkrechte Rippen (x + y deckt beide Seitenpaare ab)
wave = N.new('ShaderNodeTexWave')
wave.wave_profile = 'SIN'
wave.inputs['Scale'].default_value = 1.0
wave.inputs['Distortion'].default_value = 0.0
xy = math('ADD', xyz.outputs['X'], xyz.outputs['Y'])
comb = N.new('ShaderNodeCombineXYZ')
L.new(math('MULTIPLY', xy, 14.0), comb.inputs['X'])
L.new(comb.outputs[0], wave.inputs['Vector'])
# Linie: Klappen-Knick (Seiten, knapp unter der Oberkante)
crease = math('MULTIPLY', math('LESS_THAN', math('ABSOLUTE', math('SUBTRACT', xyz.outputs['Z'], H - CREASE)), 0.004), math('LESS_THAN', xyz.outputs['Z'], H - 0.01))
lines = crease  # die Deckelfuge liegt unter dem Klebeband

ramp = N.new('ShaderNodeValToRGB')  # Kraftpapier hell/dunkel
# lineare Werte (Blender): ergeben im sRGB-Bild ein sattes Kraftpapier-Braun um #b5844e
ramp.color_ramp.elements[0].color = (0.25, 0.12, 0.04, 1)
ramp.color_ramp.elements[1].color = (0.50, 0.27, 0.10, 1)
fib = math('ADD', math('ADD', math('MULTIPLY', noise.outputs['Fac'], 0.9), math('MULTIPLY', wave.outputs['Fac'], 0.18)), math('MULTIPLY', blot.outputs['Fac'], 0.5))
fib = math('SUBTRACT', fib, 0.3)
L.new(fib, ramp.inputs['Fac'])
mix = N.new('ShaderNodeMix')
mix.data_type = 'RGBA'
L.new(lines, mix.inputs['Factor'])
L.new(ramp.outputs['Color'], mix.inputs['A'])
mix.inputs['B'].default_value = (0.09, 0.045, 0.015, 1)
L.new(mix.outputs['Result'], cb.inputs['Base Color'])
cb.inputs['Roughness'].default_value = 0.9

bump = N.new('ShaderNodeBump')
bump.inputs['Strength'].default_value = 0.25
bump.inputs['Distance'].default_value = 0.01
L.new(math('SUBTRACT', math('ADD', math('MULTIPLY', wave.outputs['Fac'], 0.6), math('MULTIPLY', noise.outputs['Fac'], 0.3)), math('MULTIPLY', lines, 1.5)), bump.inputs['Height'])
L.new(bump.outputs['Normal'], cb.inputs['Normal'])

# ---------- backen: Farbe und Tangenten-Normale in je ein 512er-Bild ----------
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 4
imgs = {}
for kind in ('diff', 'nor'):
    img = bpy.data.images.new(f'carton_{kind}', TEX, TEX)
    img.colorspace_settings.name = 'sRGB' if kind == 'diff' else 'Non-Color'
    imgs[kind] = img
tex = N.new('ShaderNodeTexImage')
N.active = tex
for o in scene.objects:
    o.select_set(o is carton)
bpy.context.view_layer.objects.active = carton
tex.image = imgs['diff']
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, margin=4)
tex.image = imgs['nor']
bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', margin=4)
for img in imgs.values():
    img.pack()

# Material für den Export: nur noch die gebackenen Bilder
for n in list(N):
    if n not in (cb, N['Material Output']):
        N.remove(n)
d = N.new('ShaderNodeTexImage')
d.image = imgs['diff']
L.new(d.outputs['Color'], cb.inputs['Base Color'])
n_img = N.new('ShaderNodeTexImage')
n_img.image = imgs['nor']
nm = N.new('ShaderNodeNormalMap')
L.new(n_img.outputs['Color'], nm.inputs['Color'])
L.new(nm.outputs['Normal'], cb.inputs['Normal'])

# ---------- Export ----------
for o in scene.objects:
    o.select_set(o in (carton, tape))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_cameras=False, export_lights=False, export_image_format='JPEG', export_jpeg_quality=82,
                          export_tangents=False)
tris = sum(len(p.vertices) - 2 for o in (carton, tape) for p in o.data.polygons)
print('carton', OUT, os.path.getsize(OUT), 'bytes', tris, 'tris')
