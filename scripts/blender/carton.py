# Zerstörbare Pappkartons für das Panzer-Diorama -> src/assets/tanks/carton.glb
# Vier Varianten in einer Datei: carton_a (1x1, Band über den Deckel), carton_b (1x1, Kreuzband + Stempel),
# carton_long (2x1, Längsband + Versandetikett), carton_big (2x2, H-Band, Etikett, Stempel, eingedrückte Kante).
# Masse in Kacheln (Blender Z-up, Ursprung = Mitte der Grundfläche auf Z = 0, lange Seite = +X), Fase 0.03.
# Wellpappe wird prozedural gebacken (Poly Haven hat keine Karton-Texturen): Kraftpapier-Fasern, Flecken, senkrechte Wellen,
# Klappen-Knick, Deckelfuge, gedruckter Stempel und Etikett. Alle Kartons teilen EINEN 1024er-Atlas (Albedo + Tangenten-Normal).
# Aufbau im GLB: je Variante ein Mesh gleichen Namens mit 2 Primitives: Material "carton" (Atlas) und "tape" (Packband, nur Farbe).
# Der Boden fehlt (nie sichtbar, spart Atlasfläche). Lauf: blender -b -P scripts/blender/carton.py  (oder per Blender-MCP).
# Baut alles in einer eigenen Szene "Carton". Nach dem Export werden die Varianten nur für die Vorschau nebeneinander gelegt.
import math as m
import os
import bmesh
import bpy
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'src/assets/tanks/carton.glb')
BEVEL, LIFT = 0.03, 0.002
TEX = 1024
HW = 0.113  # halbe Bandbreite (0.24 * 0.94 / 2)

# lineare Werte (Blender): ergeben im sRGB-Bild ein sattes Kraftpapier-Braun um #b5844e
KRAFT_DARK, KRAFT_LIGHT, KRAFT_FOLD = (0.25, 0.12, 0.04, 1), (0.50, 0.27, 0.10, 1), (0.09, 0.045, 0.015, 1)
TAPE_COLOR, TAPE_ROUGH = (0.17, 0.06, 0.015, 1), 0.22  # dunkles Bernsteinbraun: hebt sich vom hellen Kraftpapier ab

# strips: along = Laufrichtung, c0/slope = seitlicher Versatz bzw. Schräge, tails = Länge der Lasche an Anfang/Ende (None = keine Wand),
# span = nur flaches Stück (t0, t1), lift = zusätzliche Höhe (oben liegendes Band). decals: (Bild, Seite (Achse, Vorzeichen), u, v, Breite, Höhe)
VARIANTS = [
    dict(name='carton_a', sx=0.94, sy=0.94, h=1.2, seam='x', flap=-0.008, off=(0, 0, 0),
         strips=[dict(along='y', hw=HW, c0=0.0, slope=0.05, tails=(0.204, 0.204))],
         decals=[]),
    dict(name='carton_b', sx=0.94, sy=0.94, h=1.1, seam='x', flap=-0.006, off=(3.1, 1.7, 0.4),
         strips=[dict(along='y', hw=0.1, c0=0.0, slope=0.04, tails=(0.09, 0.09)),
                 dict(along='x', hw=0.1, c0=0.0, slope=-0.05, tails=(0.09, 0.09), lift=0.0015)],
         decals=[('stamp', ('y', -1), 0.0, 0.5, 0.3, 0.3), ('stamp', ('x', 1), 0.05, 0.5, 0.3, 0.3)]),
    dict(name='carton_long', sx=1.94, sy=0.94, h=1.05, seam='y', flap=-0.007, off=(1.3, 3.3, 0.9),
         strips=[dict(along='x', hw=0.11, c0=0.0, slope=0.015, tails=(0.15, 0.15))],
         decals=[('label', ('y', -1), 0.35, 0.5, 0.36, 0.27)]),
    dict(name='carton_big', sx=1.94, sy=1.94, h=1.3, seam='y', flap=-0.01, dent=0.015, off=(2.2, 7.1, 1.6),
         strips=[dict(along='y', hw=0.14, c0=-0.5, slope=0.03, tails=(0.22, 0.22)),
                 dict(along='y', hw=0.14, c0=0.5, slope=-0.02, tails=(0.22, 0.22)),
                 dict(along='x', hw=0.14, c0=0.0, slope=0.0, tails=None, span=(-0.37, 0.37))],
         decals=[('label', ('y', -1), -0.5, 0.55, 0.36, 0.27), ('stamp', ('y', -1), 0.5, 0.55, 0.3, 0.3),
                 ('stamp', ('x', 1), -0.2, 0.55, 0.3, 0.3)]),
]

# ---------- eigene Szene, die Szene des Nutzers bleibt unberührt ----------
old = bpy.data.scenes.get('Carton')
if old:
    for o in list(old.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.scenes.remove(old)
for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images):  # alte Daten weg, damit die Namen im GLB stimmen
    for d in list(coll):
        if d.name.startswith(('carton', 'tape', 'bake_', 'decal_')):
            coll.remove(d)
scene = bpy.data.scenes.new('Carton')
bpy.context.window.scene = scene


def link(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


# ---------- Karton: Würfel mit Fase, Deckelfuge, minimal verschieden hohe Klappen, optional eingedrückte Kante ----------
def make_box(v):
    sx, sy, h = v['sx'], v['sy'], v['h']
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for p in bm.verts:
        p.co.x *= sx
        p.co.y *= sy
        p.co.z = (p.co.z + 0.5) * h
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=BEVEL, segments=2, affect='EDGES', profile=0.5)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.9 and f.calc_center_median().z < 1e-5], context='FACES_ONLY')
    cut = [(1, 0, 0), (0, 1, 0)][v['seam'] == 'y']
    cuts = [((0, 0, 0), cut)]
    if v.get('dent'):
        cuts.append(((sx / 2 - 0.17, 0, 0), (1, 0, 0)))  # Rampe zur eingedrückten +X-Kante
    for co, no in cuts:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, dist=1e-4)
    ai = 0 if v['seam'] == 'x' else 1
    for p in bm.verts:
        t = (p.co.z - (h - BEVEL)) / BEVEL
        if t > -0.01 and p.co[ai] > 1e-4:
            p.co.z += v['flap'] * min(t, 1.0)  # eine Klappe etwas tiefer
        if v.get('dent') and p.co.x > sx / 2 - 0.1 and t > -0.01:
            p.co.z -= v['dent'] * min(t, 1.0)
    bm.normal_update()
    return link(v['name'], bm)  # flach schattiert: kantiger Karton, Fasen fangen das Licht


# ---------- Klebeband: Streifen mit leichter Schräge, Laschen an den Wänden ----------
def make_tape(v):
    sx, sy, h = v['sx'], v['sy'], v['h']
    seam_ai = 0 if v['seam'] == 'x' else 1
    half_seam = (sx, sy)[seam_ai] / 2 - BEVEL
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')

    def flap_dz(x, y):  # Höhe der Deckelfläche an dieser Stelle (Klappe sinkt linear von der Fuge zum Rand)
        s = (x, y)[seam_ai]
        return v['flap'] * min(s, half_seam) / half_seam if s > 0 else 0.0

    for st in v['strips']:
        ax = st['along']
        half = (sx if ax == 'x' else sy) / 2
        e, tz = half + LIFT, h + LIFT + st.get('lift', 0.0)
        pts = []  # (t, z, ist_oben)
        if st.get('span'):
            pts = [(st['span'][0], tz, 1), (st['span'][1], tz, 1)]
        else:
            lo, hi = st['tails']
            pts = [(-e, h - lo, 0), (-e, tz - BEVEL, 0), (-half + BEVEL, tz, 1), (half - BEVEL, tz, 1), (e, tz - BEVEL, 0), (e, h - hi, 0)]
        rows, run = [], 0.0
        for i, (t, z, top) in enumerate(pts):
            if i:
                run += m.hypot(t - pts[i - 1][0], z - pts[i - 1][1])
            row = []
            for sd in (-st['hw'], st['hw']):
                lat = st['c0'] + st['slope'] * t + sd
                x, y = (t, lat) if ax == 'x' else (lat, t)
                row.append((bm.verts.new((x, y, z + (flap_dz(x, y) if top else 0.0))), (0.0 if sd < 0 else 1.0, run)))
            rows.append(row)
        faces = []
        for i in range(len(pts) - 1):
            f = bm.faces.new((rows[i][0][0], rows[i + 1][0][0], rows[i + 1][1][0], rows[i][1][0]))
            for lp in f.loops:
                lp[uvl].uv = next(uv for r in (rows[i], rows[i + 1]) for vt, uv in r if vt is lp.vert)
            faces.append(f)
        bmesh.ops.recalc_face_normals(bm, faces=faces)
        if faces[len(faces) // 2].normal.z < 0:  # Deckelstück muss nach oben zeigen
            bmesh.ops.reverse_faces(bm, faces=faces)
    return link(v['name'] + '_tape', bm)


# ---------- Stempel und Etikett als kleine Bilder (nur fürs Backen) ----------
def decal_image(kind):
    rng = np.random.default_rng(7)
    if kind == 'stamp':  # Rahmen und zwei Pfeile nach oben, dunkle Tinte, leicht verblasst
        W, Ht = 128, 128
        y, x = np.mgrid[0:Ht, 0:W]
        a = np.zeros((Ht, W))
        a[((x >= 6) & (x < 122) & (y >= 6) & (y < 122)) & ~((x >= 12) & (x < 116) & (y >= 12) & (y < 116))] = 1
        for cx in (40, 88):
            a[(abs(x - cx) <= 6) & (y >= 22) & (y < 72)] = 1
            a[(y >= 72) & (y < 104) & (abs(x - cx) <= (104 - y) * 0.6)] = 1
        alpha = a * np.where(rng.random((Ht, W)) < 0.2, 0.3, 0.85)
        buf = np.dstack([np.full((Ht, W), 0.11), np.full((Ht, W), 0.08), np.full((Ht, W), 0.06), alpha])
    else:  # weisses Versandetikett: schwarzes Feld, graue Zeilen, Strichcode
        W, Ht = 128, 96
        y, x = np.mgrid[0:Ht, 0:W]
        c = np.full((Ht, W, 3), 0.9)
        c[(x < 3) | (x >= W - 3) | (y < 3) | (y >= Ht - 3)] = 0.62
        c[(x >= 10) & (x < 30) & (y >= 68) & (y < 86)] = 0.12
        for yy, ln in ((80, 70), (72, 58), (64, 66)):
            c[(y >= yy) & (y < yy + 4) & (x >= 38) & (x < 38 + ln)] = 0.4
        for i, on in enumerate(rng.random(34) > 0.42):
            if on:
                c[(y >= 12) & (y < 50) & (x >= 12 + 3 * i) & (x < 15 + 3 * i)] = 0.14
        buf = np.dstack([c, np.ones((Ht, W))])
    img = bpy.data.images.new('decal_' + kind, W, Ht, alpha=True)
    img.alpha_mode = 'STRAIGHT'
    img.pixels.foreach_set(buf.astype(np.float32).ravel())
    return img


# ---------- Materialien ----------
def principled(name):
    mt = bpy.data.materials.new(name)
    mt.use_nodes = True
    return mt, mt.node_tree.nodes, mt.node_tree.links, mt.node_tree.nodes['Principled BSDF']


tape_mat, _, _, tb = principled('tape')
tb.inputs['Base Color'].default_value = TAPE_COLOR  # Packband, glänzend
tb.inputs['Roughness'].default_value = TAPE_ROUGH


def bake_material(v, decal_imgs):
    """Prozedurales Kraftpapier fürs Backen. Etikett/Stempel über Objekt-Koordinaten dieses Kartons."""
    mt, N, L, cb = principled('bake_' + v['name'])
    h = v['h']

    def math(op, a, b=None):
        n = N.new('ShaderNodeMath')
        n.operation = op
        for i, x in enumerate((a, b)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                n.inputs[i].default_value = x
            else:
                L.new(x, n.inputs[i])
        return n.outputs[0]

    tc = N.new('ShaderNodeTexCoord')
    raw = N.new('ShaderNodeSeparateXYZ')
    L.new(tc.outputs['Object'], raw.inputs[0])
    X, Y, Z = (raw.outputs[i] for i in range(3))
    shift = N.new('ShaderNodeVectorMath')  # pro Karton anderer Ausschnitt, damit nicht alle gleich aussehen
    shift.operation = 'ADD'
    shift.inputs[1].default_value = v['off']
    L.new(tc.outputs['Object'], shift.inputs[0])
    sep = N.new('ShaderNodeSeparateXYZ')
    L.new(shift.outputs[0], sep.inputs[0])

    noise = N.new('ShaderNodeTexNoise')  # Fasern
    noise.inputs['Scale'].default_value = 28
    noise.inputs['Detail'].default_value = 10
    noise.inputs['Roughness'].default_value = 0.65
    blot = N.new('ShaderNodeTexNoise')  # grosse, weiche Flecken
    blot.inputs['Scale'].default_value = 2.5
    L.new(shift.outputs[0], noise.inputs['Vector'])
    L.new(shift.outputs[0], blot.inputs['Vector'])
    wave = N.new('ShaderNodeTexWave')  # senkrechte Rippen (x + y deckt beide Seitenpaare ab)
    wave.wave_profile = 'SIN'
    wave.inputs['Scale'].default_value = 1.0
    wave.inputs['Distortion'].default_value = 0.0
    comb = N.new('ShaderNodeCombineXYZ')
    L.new(math('MULTIPLY', math('ADD', sep.outputs['X'], sep.outputs['Y']), 14.0), comb.inputs['X'])
    L.new(comb.outputs[0], wave.inputs['Vector'])

    # Linien: Klappen-Knick an den Seiten und Deckelfuge
    crease_z = h - 0.075 * h
    crease = math('MULTIPLY', math('LESS_THAN', math('ABSOLUTE', math('SUBTRACT', Z, crease_z)), 0.004), math('LESS_THAN', Z, h - 0.01))
    seam = math('MULTIPLY', math('LESS_THAN', math('ABSOLUTE', X if v['seam'] == 'x' else Y), 0.005), math('GREATER_THAN', Z, h - 0.02))
    lines = math('MAXIMUM', crease, seam)

    ramp = N.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = KRAFT_DARK
    ramp.color_ramp.elements[1].color = KRAFT_LIGHT
    fib = math('ADD', math('ADD', math('MULTIPLY', noise.outputs['Fac'], 0.9), math('MULTIPLY', wave.outputs['Fac'], 0.18)), math('MULTIPLY', blot.outputs['Fac'], 0.5))
    L.new(math('SUBTRACT', fib, 0.3), ramp.inputs['Fac'])

    def mix(fac, a, b):
        mx = N.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        L.new(fac, mx.inputs['Factor'])
        if isinstance(a, tuple):
            mx.inputs['A'].default_value = a
        else:
            L.new(a, mx.inputs['A'])
        if isinstance(b, tuple):
            mx.inputs['B'].default_value = b
        else:
            L.new(b, mx.inputs['B'])
        return mx.outputs['Result']

    col = mix(lines, ramp.outputs['Color'], KRAFT_FOLD)
    for kind, (ax, sg), cu, cv, w, hh in v['decals']:
        raw_u = {('x', 1): Y, ('x', -1): Y, ('y', 1): X, ('y', -1): X}[(ax, sg)]
        u = raw_u if (ax, sg) in (('x', 1), ('y', -1)) else math('MULTIPLY', raw_u, -1.0)  # von aussen gelesen, rechts = +u
        n = X if ax == 'x' else Y
        half_n = (v['sx'] if ax == 'x' else v['sy']) / 2
        slab = math('LESS_THAN', math('ABSOLUTE', math('SUBTRACT', math('MULTIPLY', n, float(sg)), half_n)), 0.04)
        c2 = N.new('ShaderNodeCombineXYZ')
        L.new(math('ADD', math('MULTIPLY', math('SUBTRACT', u, cu), 1.0 / w), 0.5), c2.inputs['X'])
        L.new(math('ADD', math('MULTIPLY', math('SUBTRACT', Z, cv * h), 1.0 / hh), 0.5), c2.inputs['Y'])
        ti = N.new('ShaderNodeTexImage')
        ti.image = decal_imgs[kind]
        ti.extension = 'CLIP'
        L.new(c2.outputs[0], ti.inputs['Vector'])
        col = mix(math('MULTIPLY', ti.outputs['Alpha'], slab), col, ti.outputs['Color'])
    L.new(col, cb.inputs['Base Color'])
    cb.inputs['Roughness'].default_value = 0.9

    bump = N.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.25
    bump.inputs['Distance'].default_value = 0.01
    L.new(math('SUBTRACT', math('ADD', math('MULTIPLY', wave.outputs['Fac'], 0.6), math('MULTIPLY', noise.outputs['Fac'], 0.3)), math('MULTIPLY', lines, 1.5)), bump.inputs['Height'])
    L.new(bump.outputs['Normal'], cb.inputs['Normal'])
    bake_tex = N.new('ShaderNodeTexImage')
    N.active = bake_tex
    return mt, bake_tex


# ---------- bauen ----------
boxes = {v['name']: make_box(v) for v in VARIANTS}
tapes = {v['name']: make_tape(v) for v in VARIANTS}
for t in tapes.values():
    t.data.materials.append(tape_mat)

# Atlas: alle Kartonkörper gemeinsam entfalten und in ein Bild packen (gleiche Texeldichte)
for o in scene.objects:
    o.select_set(False)
for b in boxes.values():
    b.select_set(True)
bpy.context.view_layer.objects.active = boxes['carton_a']
ts = scene.tool_settings
ts.use_uv_select_sync = True
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.01)
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(margin=0.008)
bpy.ops.object.mode_set(mode='OBJECT')

# ---------- backen: Farbe und Tangenten-Normale je Karton in dasselbe 1024er-Bild ----------
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 4
imgs = {}
for kind in ('diff', 'nor'):
    img = bpy.data.images.new(f'carton_{kind}', TEX, TEX)
    img.colorspace_settings.name = 'sRGB' if kind == 'diff' else 'Non-Color'
    img.generated_color = (0.5, 0.27, 0.1, 1) if kind == 'diff' else (0.5, 0.5, 1.0, 1)
    imgs[kind] = img
decal_imgs = {k: decal_image(k) for k in ('stamp', 'label')}
for v in VARIANTS:
    ob = boxes[v['name']]
    mt, bake_tex = bake_material(v, decal_imgs)
    ob.data.materials.clear()
    ob.data.materials.append(mt)
    for o in scene.objects:
        o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    bake_tex.image = imgs['diff']
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, margin=4, use_clear=False)
    bake_tex.image = imgs['nor']
    bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', margin=4, use_clear=False)
    ob.data.materials.clear()
    bpy.data.materials.remove(mt)
for img in imgs.values():
    img.pack()
for img in decal_imgs.values():
    bpy.data.images.remove(img)

# gemeinsames Material fürs Spiel: nur noch die gebackenen Bilder
cm, N, L, cb = principled('carton')
cb.inputs['Roughness'].default_value = 0.9
d = N.new('ShaderNodeTexImage')
d.image = imgs['diff']
L.new(d.outputs['Color'], cb.inputs['Base Color'])
n_img = N.new('ShaderNodeTexImage')
n_img.image = imgs['nor']
nm = N.new('ShaderNodeNormalMap')
L.new(n_img.outputs['Color'], nm.inputs['Color'])
L.new(nm.outputs['Normal'], cb.inputs['Normal'])

# Karton und Band je Variante zu einem Mesh mit zwei Primitives verbinden (Slot 0 = carton, Slot 1 = tape)
final = []
for v in VARIANTS:
    b, t = boxes[v['name']], tapes[v['name']]
    b.data.materials.append(cm)
    for o in scene.objects:
        o.select_set(o in (b, t))
    bpy.context.view_layer.objects.active = b
    bpy.ops.object.join()
    b.data.name = v['name']
    final.append(b)

# ---------- Export ----------
for o in scene.objects:
    o.select_set(o in final)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_cameras=False, export_lights=False, export_image_format='JPEG', export_jpeg_quality=75,
                          export_tangents=False)
for v, o in zip(VARIANTS, final):
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    zs = [p.co.z for p in o.data.vertices]
    print(v['name'], tris, 'tris', 'x', round(max(p.co.x for p in o.data.vertices) - min(p.co.x for p in o.data.vertices), 3),
          'y', round(max(p.co.y for p in o.data.vertices) - min(p.co.y for p in o.data.vertices), 3), 'z', round(max(zs), 3),
          [s.material.name for s in o.material_slots])
print('carton', OUT, os.path.getsize(OUT), 'bytes')

# nur Vorschau: Varianten nebeneinander (der Export ist schon geschrieben)
for o, x in zip(final, (0, 1.8, 4.0, 7.0)):
    o.location.x = x - 2.0 + (0.97 if o.name in ('carton_long', 'carton_big') else 0)
