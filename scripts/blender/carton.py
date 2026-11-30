# Zerstörbare Pappkartons für das Panzer-Diorama -> src/assets/tanks/carton.glb
# Vier Varianten in einer Datei: carton_a (1x1, Band über den Deckel), carton_b (1x1, Kreuzband + Stempel),
# carton_long (2x1, Längsband + Versandetikett), carton_big (2x2, H-Band, Etikett, Stempel, eingedrückte Kante),
# dazu Schadensvarianten: carton_dented (Deckelecke eingedrückt, Knautschfalte, Band löst sich), carton_stained (Wasser-/Ölfleck,
# Ausbleichung, schräges geflicktes Band), carton_torn (Ecke aufgerissen, dunkle Innenseite, Russ), carton_stack (zwei Kartons gestapelt).
# Dazu Mischstapel-Bausteine carton_small / carton_tall / carton_flat / carton_pair (Fussabdruck <= 0.94, Kollision bleibt die Zelle).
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
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.environ.get('CARTON_OUT') or os.path.join(ROOT, 'src/assets/tanks/carton.glb')
BEVEL, LIFT = 0.03, 0.002
TEX = 1024  # ponytail: wächst auf 2048, wenn die Texeldichte für 8 Varianten nicht reicht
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
    # Schadensvarianten (der Renderer wählt dented/torn nach dem Explosionsschaden der Zelle). cdent = (Ecke x, Ecke y, Tiefe), fold = Knautschfalte vorn, torn = Ecke (+X,-Y) aufgerissen,
    # peel = Band löst sich am 'lo'/'hi'-Ende, cut_lo/cut_hi = Band endet flach (zweites Stück beginnt)
    dict(name='carton_dented', sx=0.94, sy=0.94, h=1.15, seam='x', flap=-0.007, off=(5.3, 2.2, 0.7), cdent=(1, -1, 0.17), fold=True,
         strips=[dict(along='y', hw=0.105, c0=-0.02, slope=0.05, tails=(0.2, 0.2), peel='lo')], decals=[]),
    dict(name='carton_stained', sx=0.94, sy=0.94, h=1.2, seam='y', flap=-0.006, off=(8.4, 4.1, 2.3), bleach=True,
         stains=[('water', (0.16, -0.47, 0.62), 0.36), ('water', (-0.25, -0.12, 1.2), 0.22), ('oil', (-0.28, -0.47, 0.2), 0.17)],
         strips=[dict(along='y', hw=0.11, c0=0.08, slope=0.17, tails=(0.2, 0.2), cut_hi=0.05),
                 dict(along='y', hw=0.1, c0=0.03, slope=0.17, tails=(0.2, 0.2), cut_lo=-0.1, lift=0.0015)],
         decals=[]),
    dict(name='carton_torn', sx=0.94, sy=0.94, h=1.1, seam='x', flap=-0.006, off=(1.9, 9.3, 3.7), torn=True,
         strips=[dict(along='y', hw=0.1, c0=-0.2, slope=0.04, tails=(0.2, 0.2))], decals=[]),
    dict(name='carton_stack', sx=0.94, sy=0.94, h=1.14, off=(6.2, 1.1, 4.4), decals=[],
         parts=[dict(sx=0.94, sy=0.94, h=0.62, seam='x', flap=-0.006, z0=0.0, rot=0.0, dx=0.0, dy=0.0,
                     strips=[dict(along='y', hw=0.1, c0=0.0, slope=0.04, tails=(0.17, 0.17))]),
                dict(sx=0.78, sy=0.74, h=0.52, seam='y', flap=-0.006, z0=0.62, rot=m.radians(8), dx=0.02, dy=0.03,
                     strips=[dict(along='x', hw=0.09, c0=0.03, slope=-0.04, tails=(0.15, 0.15))])]),
    # Mischstapel-Bausteine (alle in einer Zelle, Fussabdruck <= 0.94): kleiner Aufsatz, hoher 1er, flacher Breiter, zwei Halbkartons
    dict(name='carton_small', sx=0.55, sy=0.55, h=0.4, seam='x', flap=-0.004, off=(2.7, 5.2, 0.3),
         strips=[dict(along='y', hw=0.06, c0=0.0, slope=0.03, tails=(0.1, 0.1))], decals=[]),
    dict(name='carton_tall', sx=0.86, sy=0.86, h=1.4, seam='y', flap=-0.008, off=(7.7, 0.6, 5.1),
         strips=[dict(along='x', hw=0.1, c0=0.0, slope=0.03, tails=(0.2, 0.2))],
         decals=[('stamp', ('y', -1), 0.0, 0.55, 0.3, 0.3)]),
    dict(name='carton_flat', sx=0.94, sy=0.94, h=0.3, seam='x', flap=-0.004, off=(4.4, 8.8, 2.9),
         strips=[dict(along='y', hw=0.1, c0=0.0, slope=0.04, tails=(0.08, 0.08))],
         decals=[('label', ('y', -1), -0.2, 0.5, 0.24, 0.18)]),
    dict(name='carton_pair', sx=0.94, sy=0.8, h=0.75, off=(9.1, 6.4, 1.1), decals=[], splitx=0.0,
         parts=[dict(sx=0.44, sy=0.8, h=0.75, seam='x', flap=-0.005, z0=0.0, rot=m.radians(3), dx=-0.25, dy=0.05,
                     strips=[dict(along='y', hw=0.07, c0=0.0, slope=0.04, tails=(0.15, 0.15))]),
                dict(sx=0.42, sy=0.7, h=0.6, seam='y', flap=-0.005, z0=0.0, rot=m.radians(-4), dx=0.25, dy=-0.08,
                     strips=[dict(along='x', hw=0.07, c0=0.0, slope=-0.03, tails=(0.12, 0.12))])]),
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


# ---------- Karton: Würfel mit Fase, Deckelfuge, minimal verschieden hohe Klappen, optional Schäden ----------
def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def box_bm(p):
    sx, sy, h = p['sx'], p['sy'], p['h']
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for q in bm.verts:
        q.co.x *= sx
        q.co.y *= sy
        q.co.z = (q.co.z + 0.5) * h
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=BEVEL, segments=2, affect='EDGES', profile=0.5)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.9 and f.calc_center_median().z < 1e-5], context='FACES_ONLY')
    cut = [(1, 0, 0), (0, 1, 0)][p['seam'] == 'y']
    cuts = [((0, 0, 0), cut)]
    if p.get('dent'):
        cuts.append(((sx / 2 - 0.17, 0, 0), (1, 0, 0)))  # Rampe zur eingedrückten +X-Kante
    if p.get('cdent'):  # Zusatzschnitte, damit die Ecke weich eingedrückt werden kann
        gx, gy, _ = p['cdent']
        cx, cy = gx * sx / 2, gy * sy / 2
        cuts += [((cx - gx * 0.16, 0, 0), (1, 0, 0)), ((cx - gx * 0.32, 0, 0), (1, 0, 0)),
                 ((0, cy - gy * 0.16, 0), (0, 1, 0)), ((0, cy - gy * 0.32, 0), (0, 1, 0)),
                 ((0, 0, h - 0.12), (0, 0, 1)), ((0, 0, h - 0.26), (0, 0, 1))]
    FK, FC = 0.3, 0.52  # Knautschfalte: schräge Linie z = FC + FK*x, drei Schnitte
    fn = m.hypot(FK, 1.0)
    if p.get('fold'):
        cuts += [((0, 0, FC + dc), (-FK / fn, 0, 1 / fn)) for dc in (-0.04, 0.0, 0.04)]
    tear = None
    if p.get('torn'):
        s0, k = 0.56, 0.8  # Riss: Ecke (+X,-Y) mit s = x - y > s0, darunter schräg abfallend z + k*s > z0 entfernt
        z0 = h - 0.2 + k * s0
        tear = (s0, k, z0)
        kn = m.hypot(k, 1.0)
        cuts += [((s0 / 2, -s0 / 2, 0), (1, -1, 0)), ((0, 0, z0), (k / kn, -k / kn, 1 / kn)),
                 ((0, 0, h - 0.3), (0, 0, 1))]
    for co, no in cuts:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, dist=1e-4)
    if tear:
        s0, k, z0 = tear
        bm.faces.ensure_lookup_table()
        gone = []
        for f in bm.faces:
            c = f.calc_center_median()
            sc = c.x - c.y
            if sc > s0 + 1e-3 and c.z + k * sc > z0 + 1e-3:
                gone.append(f)
        bmesh.ops.delete(bm, geom=gone, context='FACES')
        rng = np.random.default_rng(11)
        for q in bm.verts:  # ausgefranster Rand: Randpunkte oberhalb des unteren Rands leicht verschieben
            if q.is_boundary and q.co.z > h - 0.7:
                q.co += Vector(rng.uniform(-0.022, 0.022, 3))
                q.co.z = min(q.co.z, h)
                q.co.x, q.co.y = max(-sx / 2, min(sx / 2, q.co.x)), max(-sy / 2, min(sy / 2, q.co.y))
    ai = 0 if p['seam'] == 'x' else 1
    for q in bm.verts:
        t = (q.co.z - (h - BEVEL)) / BEVEL
        if t > -0.01 and q.co[ai] > 1e-4:
            q.co.z += p['flap'] * min(t, 1.0)  # eine Klappe etwas tiefer
        if p.get('dent') and q.co.x > sx / 2 - 0.1 and t > -0.01:
            q.co.z -= p['dent'] * min(t, 1.0)
    if p.get('cdent'):
        gx, gy, dep = p['cdent']
        cx, cy = gx * sx / 2, gy * sy / 2
        for q in bm.verts:
            w = smooth(1 - m.hypot(q.co.x - cx, q.co.y - cy) / 0.4) * smooth((q.co.z - (h - 0.3)) / 0.3)
            if w > 0:
                q.co.z -= dep * w
                q.co.x -= gx * 0.07 * w
                q.co.y -= gy * 0.07 * w
    if p.get('fold'):
        for q in bm.verts:
            if q.co.y < -sy / 2 + 0.05 and abs(-FK * q.co.x + q.co.z - FC) < 2e-3:
                q.co.y += 0.04 * max(0.0, 1 - abs(q.co.x + 0.15) / 0.3)  # Falte drückt nach innen
    bm.normal_update()
    return bm


def place(bm, p):
    c, s = m.cos(p.get('rot', 0.0)), m.sin(p.get('rot', 0.0))
    for q in bm.verts:
        x, y = q.co.x, q.co.y
        q.co.x = c * x - s * y + p.get('dx', 0.0)
        q.co.y = s * x + c * y + p.get('dy', 0.0)
        q.co.z += p.get('z0', 0.0)


def merge(bms):
    out = bms[0]
    for b in bms[1:]:
        tmp = bpy.data.meshes.new('tmp')
        b.to_mesh(tmp)
        b.free()
        out.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    return out


def parts_of(v):
    return v.get('parts') or [v]


def make_box(v):
    bms = []
    for p in parts_of(v):
        b = box_bm(p)
        place(b, p)
        bms.append(b)
    ob = link(v['name'], merge(bms))  # flach schattiert: kantiger Karton, Fasen fangen das Licht
    if v.get('torn'):  # Wandstärke: Innenseite (Material 2) und Rissrand mit sichtbarer Wellenlage (Material 1)
        mats = [bpy.data.materials.new(f'tmp_{i}') for i in range(3)]
        for mt in mats:
            ob.data.materials.append(mt)
        md = ob.modifiers.new('solid', 'SOLIDIFY')
        md.thickness, md.offset, md.use_rim, md.use_even_offset = 0.03, -1.0, True, True
        md.material_offset, md.material_offset_rim = 2, 1
        for o in scene.objects:
            o.select_set(o is ob)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier='solid')
        idx = np.array([pl.material_index for pl in ob.data.polygons])
        att = ob.data.color_attributes.new('mask', 'FLOAT_COLOR', 'CORNER')
        buf = np.zeros((len(ob.data.loops), 4), np.float32)
        for pl in ob.data.polygons:
            for li in pl.loop_indices:
                buf[li] = (float(pl.material_index == 1), float(pl.material_index == 2), 0, 1)
        att.data.foreach_set('color', buf.ravel())
        ob.data.materials.clear()
        for mt in mats:
            bpy.data.materials.remove(mt)
    return ob


# ---------- Klebeband: Streifen mit leichter Schräge, Laschen an den Wänden ----------
def tape_bm(p, bm, uvl):
    sx, sy, h = p['sx'], p['sy'], p['h']
    seam_ai = 0 if p['seam'] == 'x' else 1
    half_seam = (sx, sy)[seam_ai] / 2 - BEVEL

    def flap_dz(x, y):  # Höhe der Deckelfläche an dieser Stelle (Klappe sinkt linear von der Fuge zum Rand)
        s = (x, y)[seam_ai]
        return p['flap'] * min(s, half_seam) / half_seam if s > 0 else 0.0

    for st in p['strips']:
        ax = st['along']
        half = (sx if ax == 'x' else sy) / 2
        e, tz = half + LIFT, h + LIFT + st.get('lift', 0.0)
        if st.get('span'):
            pts = [(st['span'][0], tz, 1), (st['span'][1], tz, 1)]
        else:
            lo, hi = st['tails']
            hi_peel = [(half - 0.24, tz, 1), (half - 0.12, tz + 0.03, 1), (half - 0.02, tz + 0.065, 1)]  # Lasche steht hoch, bleibt in der Kachel
            if st.get('peel') == 'lo':
                pts = [(-t, z, f) for t, z, f in reversed(hi_peel)] + [(half - BEVEL, tz, 1), (e, tz - BEVEL, 0), (e, h - hi, 0)]
            else:
                pts = []
                if st.get('cut_lo') is None:
                    pts += [(-e, h - lo, 0), (-e, tz - BEVEL, 0), (-half + BEVEL, tz, 1)]
                else:
                    pts += [(st['cut_lo'], tz, 1)]
                if st.get('cut_hi') is None:
                    pts += [(half - BEVEL, tz, 1), (e, tz - BEVEL, 0), (e, h - hi, 0)]
                else:
                    pts += [(st['cut_hi'], tz, 1)]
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


def make_tape(v):
    out = []
    for p in parts_of(v):
        bm = bmesh.new()
        tape_bm(p, bm, bm.loops.layers.uv.new('UVMap'))
        place(bm, p)
        out.append(bm)
    return link(v['name'] + '_tape', merge(out))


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

    # Linien: Klappen-Knick an den Seiten und Deckelfuge, je Teil in dessen lokalen Koordinaten (Stapel: gedrehter oberer Karton)
    def local(p):
        if not (p.get('rot') or p.get('dx') or p.get('dy') or p.get('z0')):
            return X, Y, Z
        c, sn = m.cos(p['rot']), m.sin(p['rot'])
        ax, ay = math('SUBTRACT', X, p['dx']), math('SUBTRACT', Y, p['dy'])
        return (math('ADD', math('MULTIPLY', ax, c), math('MULTIPLY', ay, sn)),
                math('SUBTRACT', math('MULTIPLY', ay, c), math('MULTIPLY', ax, sn)), math('SUBTRACT', Z, p['z0']))

    def part_lines(p):
        lx, ly, lz = local(p)
        ph = p['h']
        crease = math('MULTIPLY', math('LESS_THAN', math('ABSOLUTE', math('SUBTRACT', lz, ph - 0.075 * ph)), 0.004), math('LESS_THAN', lz, ph - 0.01))
        seam = math('MULTIPLY', math('LESS_THAN', math('ABSOLUTE', lx if p['seam'] == 'x' else ly), 0.005), math('GREATER_THAN', lz, ph - 0.02))
        return math('MAXIMUM', crease, seam)

    pl = parts_of(v)
    lines = part_lines(pl[0])
    if len(pl) > 1:  # Stapel: unten gilt unterhalb der Trennhöhe, oben darüber
        ax_, zs = (X, v['splitx']) if 'splitx' in v else (Z, pl[1]['z0'])  # nebeneinander: Trennung in X
        lines = math('MAXIMUM', math('MULTIPLY', lines, math('LESS_THAN', ax_, zs)), math('MULTIPLY', part_lines(pl[1]), math('GREATER_THAN', ax_, zs)))

    ramp = N.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = KRAFT_DARK
    ramp.color_ramp.elements[1].color = KRAFT_LIGHT
    fib = math('ADD', math('ADD', math('MULTIPLY', noise.outputs['Fac'], 0.9), math('MULTIPLY', wave.outputs['Fac'], 0.18)), math('MULTIPLY', blot.outputs['Fac'], 0.5))
    L.new(math('SUBTRACT', fib, 0.3), ramp.inputs['Fac'])

    def mix(fac, a, b, blend='MIX'):
        mx = N.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        mx.blend_type = blend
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

    def mr(val, a, b, c=0.0, d=1.0):  # weiche Abbildung a..b -> c..d (auch umgekehrt)
        n = N.new('ShaderNodeMapRange')
        n.interpolation_type, n.clamp = 'SMOOTHSTEP', True
        L.new(val, n.inputs['Value'])
        for key, x in zip(('From Min', 'From Max', 'To Min', 'To Max'), (a, b, c, d)):
            n.inputs[key].default_value = x
        return n.outputs['Result']

    def dist(c):
        n = N.new('ShaderNodeVectorMath')
        n.operation = 'DISTANCE'
        L.new(tc.outputs['Object'], n.inputs[0])
        n.inputs[1].default_value = c
        # unregelmässiger Rand: Abstand mit den grossen Flecken verzerrt
        return math('ADD', n.outputs['Value'], math('MULTIPLY', math('SUBTRACT', blot.outputs['Fac'], 0.5), 0.3))

    if v.get('bleach'):  # sonnengebleicht: oben und auf einer Seite blasser und gelblicher
        amount = mr(math('ADD', math('ADD', math('MULTIPLY', X, 0.6), math('MULTIPLY', Z, 0.5)), math('MULTIPLY', blot.outputs['Fac'], 0.5)), 0.5, 1.15, 0.0, 0.8)
        col = mix(amount, col, (0.62, 0.46, 0.27, 1))
    for kind, c, r in v.get('stains', []):
        d = dist(c)
        if kind == 'water':  # Wasserfleck: leicht dunkle Fläche mit dunklem Rand
            col = mix(math('MULTIPLY', mr(d, r, r * 0.75), 0.55), col, (0.62, 0.5, 0.4, 1), 'MULTIPLY')
            col = mix(math('MULTIPLY', mr(math('ABSOLUTE', math('SUBTRACT', d, r * 0.93)), 0.05, 0.0), 0.9), col, (0.34, 0.25, 0.18, 1), 'MULTIPLY')
        else:  # Ölfleck: fast schwarzbraun, weicher Rand
            col = mix(math('MULTIPLY', mr(d, r, r * 0.45), 0.92), col, (0.016, 0.011, 0.007, 1))
    if v.get('torn'):  # Russ um den Riss, Innenseite dunkel, Rissrand = freigelegte Wellenlage (Streifen)
        att = N.new('ShaderNodeAttribute')
        att.attribute_name = 'mask'
        sp = N.new('ShaderNodeSeparateColor')
        L.new(att.outputs['Color'], sp.inputs[0])
        stripes = math('ADD', math('MULTIPLY', math('SINE', math('MULTIPLY', math('ADD', X, Y), 150.0)), 0.5), 0.5)
        col = mix(sp.outputs['Red'], col, mix(stripes, (0.06, 0.03, 0.01, 1), (0.34, 0.19, 0.07, 1)))
        col = mix(math('MULTIPLY', sp.outputs['Green'], 0.9), col, (0.045, 0.024, 0.012, 1))
        near = dist((0.47, -0.47, v['h'] - 0.1))
        col = mix(math('MULTIPLY', mr(near, 1.0, 0.2), math('ADD', 0.6, math('MULTIPLY', noise.outputs['Fac'], 0.7))), col, (0.012, 0.01, 0.009, 1))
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
    if 'mask' in b.data.color_attributes:  # nur fürs Backen
        b.data.color_attributes.remove(b.data.color_attributes['mask'])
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
print('export scene', bpy.context.scene.name)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_cameras=False, export_lights=False, export_image_format='JPEG', export_jpeg_quality=75,
                          export_tangents=False, use_active_scene=True)
for v, o in zip(VARIANTS, final):
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    zs = [p.co.z for p in o.data.vertices]
    print(v['name'], tris, 'tris', 'x', round(max(p.co.x for p in o.data.vertices) - min(p.co.x for p in o.data.vertices), 3),
          'y', round(max(p.co.y for p in o.data.vertices) - min(p.co.y for p in o.data.vertices), 3), 'z', round(max(zs), 3),
          [s.material.name for s in o.material_slots])
print('carton', OUT, os.path.getsize(OUT), 'bytes')

# nur Vorschau: Varianten nebeneinander (der Export ist schon geschrieben)
for o, (x, y) in zip(final, ((0, 0), (1.8, 0), (4.0, 0), (7.0, 0), (-1.0, -3.5), (1.0, -3.5), (3.0, -3.5), (5.0, -3.5),
                              (7.0, -3.5), (9.0, -3.5), (11.0, -3.5), (13.0, -3.5), (15.0, -3.5))):
    o.location.x = x - 2.0 + (0.97 if o.name in ('carton_long', 'carton_big') else 0)
    o.location.y = y
