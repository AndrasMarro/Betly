# Feste Holzklötze und Rahmen für das Panzer-Diorama -> src/assets/tanks/blocks.glb
# block_a (Klotz-Stapel mit Dübel), block_b (drei Lagen, Absplitterung), block_c (unten voll, oben zwei halbe Klötze),
# frame_1 (1.0 x 0.72), frame_2 (2.0 x 0.72), frame_corner (0.72 x 0.72, Ecke (+X,-Y) schräg abgeschnitten, wie arena.ts cornerBlock).
# Masse in Kacheln (Blender Z-up, Ursprung = Mitte der Grundfläche auf Z = 0), Rahmen: Länge entlang X, Tiefe Y, Höhe 1.05.
# Keine Texturen im GLB: ein Material je Gruppe (wood_block, wood_frame), Holz kommt im Spiel aus Poly Haven (oak / maple).
# UVs: Box-Projektion in Klotz-Koordinaten, 1 Blender-Einheit = 1 UV-Einheit, u läuft entlang der langen Seite (Maserung horizontal,
# wie die Poly-Haven-Texturen), je Klotz ein anderer Versatz. Vertex-Farbe "Col" (-> COLOR_0, linear 0..1): Flächen ~0.84,
# abgegriffene Kanten 1.0, Boden/Fugen dunkler (AO), Nut und Dübellöcher dunkel, einzelne Kerben.
# Lauf: blender -b -P scripts/blender/blocks.py  (oder per Blender-MCP). Baut alles in der eigenen Szene "Blocks".
import math as m
import os
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'src/assets/tanks/blocks.glb')
FLAT, EDGE = 0.84, 1.0  # Vertex-Farbe: Fläche / abgegriffene Kante

# ---------- eigene Szene ----------
old = bpy.data.scenes.get('Blocks')
if old:
    for o in list(old.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.scenes.remove(old)
for coll in (bpy.data.meshes, bpy.data.materials):
    for d in list(coll):
        if d.name.startswith(('block_', 'frame_', 'wood_', 'tmp_')):
            coll.remove(d)
scene = bpy.data.scenes.new('Blocks')
bpy.context.window.scene = scene
rng = np.random.default_rng(5)


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


# ---------- ein Klotz (lokal: Mitte der Grundfläche auf z = 0) ----------
def solid(p):
    """Quader (oder Fünfeck für die Eckschräge) mit Fase, optional Nut, Absplitterung."""
    sx, sy, h, b, segs = p['sx'], p['sy'], p['h'], p.get('bevel', 0.05), p.get('segs', 3)
    bm = bmesh.new()
    if p.get('cut'):  # Ecke (+X,-Y) diagonal abgeschnitten, Schenkel = cut
        c, hx, hy = p['cut'], sx / 2, sy / 2
        vs = [bm.verts.new(q) for q in ((-hx, -hy, 0), (hx - c, -hy, 0), (hx, -hy + c, 0), (hx, hy, 0), (-hx, hy, 0))]
        f = bm.faces.new(vs)
        r = bmesh.ops.extrude_face_region(bm, geom=[f])
        for q in [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]:
            q.co.z = h
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    else:
        bmesh.ops.create_cube(bm, size=1.0)
        for q in bm.verts:
            q.co.x *= sx
            q.co.y *= sy
            q.co.z = (q.co.z + 0.5) * h
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=segs, affect='EDGES', profile=0.5)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.9 and f.calc_center_median().z < 1e-5], context='FACES_ONLY')
    for z in p.get('rows', ()):  # Zusatzreihe für den Dunkelverlauf unten
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1), dist=1e-4)
    g = p.get('groove')  # (Abstand der Nutmitte unter der Oberkante, Breite, Tiefe): V-Nut rundum
    if g:
        zc = h - g[0]
        for dz in (-g[1] / 2, 0.0, g[1] / 2):
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, zc + dz), plane_no=(0, 0, 1), dist=1e-4)
        bm.normal_update()
        moves = []
        for q in bm.verts:
            if abs(q.co.z - zc) < 1e-4:
                n = Vector((q.normal.x, q.normal.y, 0))
                if n.length > 1e-6:
                    moves.append((q, -n.normalized() * g[2]))
        for q, d in moves:
            q.co += d
    ch = p.get('chip')  # Absplitterung an einer oberen Ecke: (x, y, Radius, Tiefe)
    if ch:
        cx, cy, rad, dep = ch
        for q in bm.verts:
            w = smooth(1 - m.hypot(q.co.x - cx, q.co.y - cy) / rad) * smooth((q.co.z - (h - 0.16)) / 0.16)
            if w > 0:
                q.co.z -= dep * w
                q.co.x -= m.copysign(0.7 * dep * w, cx)
                q.co.y -= m.copysign(0.7 * dep * w, cy)
    bm.normal_update()
    return bm


def cut_holes(bm, p):
    """Dübellöcher: kleine Zylinder von oben abziehen (Boolean, danach in ein neues bmesh zurück)."""
    me = bpy.data.meshes.new('tmp_h')
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('tmp_h', me)
    scene.collection.objects.link(ob)
    h, (r, dep) = p['h'], p['hole_size']
    cutters = []
    for cx, cy in p['holes']:
        cb = bmesh.new()
        bmesh.ops.create_cone(cb, cap_ends=True, cap_tris=False, segments=5, radius1=r, radius2=r, depth=dep + 0.1,
                              matrix=Matrix.Translation((cx, cy, h + 0.05 - dep / 2)))
        cm = bpy.data.meshes.new('tmp_c')
        cb.to_mesh(cm)
        cb.free()
        co = bpy.data.objects.new('tmp_c', cm)
        scene.collection.objects.link(co)
        md = ob.modifiers.new('b', 'BOOLEAN')
        md.operation, md.object, md.solver = 'DIFFERENCE', co, 'EXACT'
        cutters.append(co)
    bpy.context.view_layer.update()
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me2 = bpy.data.meshes.new_from_object(ev)
    out = bmesh.new()
    out.from_mesh(me2)
    for o in [ob] + cutters:
        bpy.data.objects.remove(o, do_unlink=True)
    for mm in [x for x in bpy.data.meshes if x.users == 0 and (x.name.startswith('tmp_') or x is me2)]:
        bpy.data.meshes.remove(mm)
    return out


def dowel(p):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=10, radius1=p['r'], radius2=p['r'], depth=p['h'],
                          matrix=Matrix.Translation((0, 0, p['h'] / 2)))
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.9], context='FACES_ONLY')
    return bm


def circle(r, n):
    return [(r * m.cos(2 * m.pi * i / n), r * m.sin(2 * m.pi * i / n)) for i in range(n)]


def arc(cx, cz, r, a0, a1, n):
    return [(cx + r * m.cos(a0 + (a1 - a0) * i / n), cz + r * m.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]


def extr(p):
    """Profil-Körper. mode 'z': pts=(x,y) in der Grundfläche, Höhe h. mode 'y': pts=(x,z), Tiefe d entlang y (zentriert).
    Kanten über ~34 Grad bekommen eine Fase (bevel, 1 Segment); Fasenflächen tragen material_index 1 (nur für paint)."""
    bm = bmesh.new()
    if p['mode'] == 'z':
        vs = [bm.verts.new((x, y, 0)) for x, y in p['pts']]
        ax = (0, 0, p['h'])
    else:
        vs = [bm.verts.new((x, -p['d'] / 2, z)) for x, z in p['pts']]
        ax = (0, p['d'], 0)
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, verts=[e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)], vec=ax)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    b = p.get('bevel', 0.03)
    if b > 0:
        bm.edges.ensure_lookup_table()
        res = bmesh.ops.bevel(bm, geom=[e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.6],
                              offset=b, segments=1, affect='EDGES')
        for fc in res['faces']:
            fc.material_index = 1
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.9 and f.calc_center_median().z < 1e-5], context='FACES_ONLY')
    bm.normal_update()
    return bm


def paint(bm, p):
    """UV (Box-Projektion), scharfe/weiche Kanten und Vertex-Farbe 'Col' aus den Positionen."""
    bm.normal_update()
    uvl = bm.loops.layers.uv.new('UVMap')
    col = bm.loops.layers.float_color.new('Col')
    sx, sy, h, b = p['sx'], p['sy'], p['h'], p.get('bevel', 0.05)
    hx, hy = sx / 2, sy / 2
    off = p.get('uvoff', (0.0, 0.0))
    diag = None
    if p.get('cut'):
        diag = (hx + hy - p['cut']) / m.sqrt(2) - b  # Beginn der Schrägen-Fase (Abstand von der Mitte entlang (1,-1))
    flat_n = [Vector(v) for v in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]
    if diag:
        flat_n.append(Vector((1, -1, 0)).normalized())
    # Kerben: einzelne dunkle Kantenpunkte oben
    kerb = set()
    cand = [q.index for q in bm.verts if q.co.z > h * 0.6 and q.co.z < h - 1e-4 + 1e-3 and (abs(q.co.x) > hx - b - 1e-4 or abs(q.co.y) > hy - b - 1e-4)]
    bm.verts.ensure_lookup_table()
    if p.get('wear', True) and cand:
        for i in rng.choice(cand, size=min(len(cand), p.get('nicks', 0)), replace=False):
            kerb.add(int(i))
    tone = p.get('tone', 1.0)
    vcol = {}
    for q in bm.verts:
        x, y, z = q.co
        hits = int(abs(x) > hx - b - 1e-4) + int(abs(y) > hy - b - 1e-4) + int(z > h - b - 1e-4 or z < b + 1e-4)
        if diag:
            hits += int((x - y) / m.sqrt(2) > diag - 1e-4)
        edge = any(f.material_index == 1 for f in q.link_faces) if p.get('crease') else hits >= 2
        wear = 0.93 + 0.07 * rng.random()
        # sanfte, grossflächige Variation (multiplikativ, +-5 %), keine Punkte
        mott = 1.0 + 0.05 * m.sin(2.1 * x + 3.7 * y + 1.3 * z + off[0] * 7) * m.cos(1.7 * y - 2.3 * z + off[1] * 5)
        c = (EDGE * wear if edge else FLAT) * tone * mott
        lz = z
        ao = p.get('ao', 0.5) + (1 - p.get('ao', 0.5)) * smooth(lz / 0.3)
        c *= ao
        g = p.get('groove')
        if g:
            dz = abs(z - (h - g[0]))
            if dz < g[1] / 2 + 1e-4 and not edge:
                c *= 0.7 if dz < 1e-4 else 0.88
        for hx0, hy0 in p.get('holes', ()):  # Dübelloch: Wand und Grund dunkel
            r = p['hole_size'][0]
            if m.hypot(x - hx0, y - hy0) < r + 1e-3 and z < h - 1e-4:
                c *= 0.28
        if q.index in kerb:
            c *= 0.4
        if p.get('chipcol'):
            cx, cy, rad = p['chipcol']
            c *= 1 - 0.3 * smooth(1 - m.hypot(x - cx, y - cy) / rad) * smooth((z - (h - 0.16)) / 0.16)
        vcol[q.index] = c
    for f in bm.faces:
        n = f.normal
        a = max(range(3), key=lambda i: abs(n[i]))
        flat = any(n.dot(v) > 0.985 for v in flat_n)
        f.smooth = True
        for e in f.edges:  # scharf nur zwischen ebener Fläche und Fase
            nb = [o for o in e.link_faces if o is not f]
            if not nb:
                continue
            if p.get('crease'):  # Profilkörper: scharf ab ~30 Grad Knick
                if n.dot(nb[0].normal) < 0.87:
                    e.smooth = False
                continue
            nflat = any(nb[0].normal.dot(v) > 0.985 for v in flat_n)
            if flat != nflat or (flat and nflat and n.dot(nb[0].normal) < 0.99):
                e.smooth = False
        for lp in f.loops:
            x, y, z = lp.vert.co
            if p.get('cyl') and abs(n.z) < 0.95:  # Zylindermantel: u = Bogenlänge, am Winkel der Flächenmitte abgewickelt
                fc = f.calc_center_median()
                th0 = m.atan2(fc.y, fc.x)
                u, v = (th0 + (m.atan2(y, x) - th0 + m.pi) % (2 * m.pi) - m.pi) * p['cyl'], z
            elif p.get('dowel') or a == 2:
                u, v = x, y  # oben: Maserung entlang X
            elif a == 1:
                u, v = x, z
            else:
                u, v = y, z
            lp[uvl].uv = (u + off[0], v + off[1])
            c = vcol[lp.vert.index]
            lp[col] = (c, c, c, 1.0)
    for f in bm.faces:
        f.material_index = 0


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
        tmp = bpy.data.meshes.new('tmp_m')
        b.to_mesh(tmp)
        b.free()
        out.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    return out


def core(w, d, z0, z1):  # dunkle Füllung in der Fuge (keine Sicht auf den Hintergrund)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for q in bm.verts:
        q.co = (q.co.x * w, q.co.y * d, z0 + (q.co.z + 0.5) * (z1 - z0))
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if abs(f.normal.z) > 0.9], context='FACES_ONLY')
    uvl = bm.loops.layers.uv.new('UVMap')
    col = bm.loops.layers.float_color.new('Col')
    for f in bm.faces:
        f.smooth = False
        for lp in f.loops:
            lp[uvl].uv = (lp.vert.co.x, lp.vert.co.z)
            lp[col] = (0.2, 0.2, 0.2, 1.0)
    return bm


def build(name, pieces, mat):
    bms = []
    for p in pieces:
        if p.get('core'):
            bm = core(*p['core'])
        elif p.get('dowel'):
            bm = dowel(p)
            paint(bm, dict(p, sx=2 * p['r'], sy=2 * p['r'], bevel=0.0, ao=1.0, wear=False))
        elif p.get('mode'):
            bm = extr(p)
            paint(bm, p)
        else:
            bm = solid(p)
            if p.get('holes'):
                bm = cut_holes(bm, p)
            paint(bm, p)
        place(bm, p)
        bms.append(bm)
    bm = merge(bms)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    me.materials.append(mat)
    return ob


# ---------- Material (Farbe nur als Platzhalter, Textur setzt der Code) ----------
def wood(name, color, rough):
    mt = bpy.data.materials.new(name)
    mt.use_nodes = True
    bsdf = mt.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = color
    bsdf.inputs['Roughness'].default_value = rough
    at = mt.node_tree.nodes.new('ShaderNodeAttribute')  # Base Color = Vertex-Farbe "Col" -> glTF COLOR_0 (Farbfaktor weiss)
    at.attribute_name = 'Col'
    mt.node_tree.links.new(at.outputs['Color'], bsdf.inputs['Base Color'])
    return mt


M_BLOCK = wood('wood_block', (0.55, 0.30, 0.17, 1), 0.55)  # Eiche mit Kirsch-Stich
M_FRAME = wood('wood_frame', (0.80, 0.58, 0.34, 1), 0.5)  # helles Ahorn
GAP = 0.03
R = dict(bevel=0.035, segs=2, rows=())


def layers(specs, rots, uv0):
    """Gestapelte Lagen: (Kante, Höhe) je Lage, Fuge GAP dazwischen, dunkle Füllung in der Fuge."""
    out, z = [], 0.0
    for i, ((w, hh), rot) in enumerate(zip(specs, rots)):
        if i:
            out.append(dict(core=(specs[i][0] - 0.07, specs[i][0] - 0.07, z - GAP - 0.002, z + 0.002)))
        out.append(dict(R, sx=w, sy=w, h=hh, z0=z, rot=rot, uvoff=(uv0 + 0.37 * i, 0.21 * i), tone=1.0 - 0.03 * (i % 2), ao=0.45))
        z += hh + GAP
    return out


# ---------- Klötze ----------
a = layers([(0.98, 0.68), (0.94, 0.59)], [0.0, 0.03], 0.0)
b = layers([(0.98, 0.42), (0.95, 0.42), (0.97, 0.40)], [0.0, 0.03, -0.014], 0.31)
b[-1].update(chip=(0.485, -0.485, 0.13, 0.065), chipcol=(0.485, -0.485, 0.13), segs=3, bevel=0.045)
for pcs in (b,):
    for q in pcs:
        if not q.get('core'):
            q['rows'] = ()  # nur die dünnen Lagen: Budget
# block_c: unten voll, oben zwei halbe Klötze
c = [dict(R, sx=0.98, sy=0.98, h=0.68, z0=0.0, uvoff=(0.7, 0.0), ao=0.45)]
for i, (dx, hh, rot) in enumerate(((-0.255, 0.59, 0.006), (0.255, 0.55, -0.008))):
    c.append(dict(core=(0.40, 0.90, 0.68 - 0.002, 0.68 + GAP + 0.002), dx=dx))
    c.append(dict(R, sx=0.47, sy=0.96, h=hh, z0=0.68 + GAP, dx=dx, rot=rot, uvoff=(0.15 + 0.43 * i, 0.5 + 0.2 * i), ao=0.45, rows=()))
objs = [build('block_a', a, M_BLOCK), build('block_b', b, M_BLOCK), build('block_c', c, M_BLOCK)]

# ---------- neue Bausteine (Kinder-Holzbaukasten) ----------
S = dict(R, sx=0.96, sy=0.96, bevel=0.03, ao=0.45)  # quadratischer Sockel
P = dict(crease=True, ao=0.9, bevel=0.03)


def disc(r, h, z0, off, n=16, **k):
    return dict(P, mode='z', pts=circle(r, n), sx=2 * r, sy=2 * r, h=h, z0=z0, cyl=r, uvoff=off, **k)


# Säule: Sockel, Fuss-Ring, Schaft (Ø0.86), Kapitell; Gesamthöhe 1.2
rnd = [dict(S, h=0.25, uvoff=(0.2, 0.1)), disc(0.46, 0.07, 0.25, (0.5, 0.0)), disc(0.43, 0.83, 0.25, (0.1, 0.3), tone=1.02),
       disc(0.47, 0.12, 1.08, (0.6, 0.4))]
# Bogenstein: Körper mit halbrunder Oberseite (r 0.48) und je einem erhabenen Bogenrahmen vorn/hinten; Höhe 1.1
ring = [(0.35, 0.12)] + arc(0, 0.62, 0.35, 0, m.pi, 7) + [(-0.35, 0.12), (-0.2, 0.12)] + arc(0, 0.62, 0.2, m.pi, 0, 6) + [(0.2, 0.12)]
arch = [dict(P, mode='y', pts=[(-0.48, 0), (0.48, 0)] + arc(0, 0.62, 0.48, 0, m.pi, 12), sx=0.96, sy=0.92, d=0.92, h=1.1,
             uvoff=(0.3, 0.2), ao=0.45)]
for sgn in (1, -1):
    arch.append(dict(P, mode='y', pts=ring, sx=0.7, sy=0.05, d=0.05, h=0.97, dy=sgn * 0.465, bevel=0, uvoff=(0.8 + sgn, 0.1), tone=0.93))
# Dachstein: Sockel, Gesims, Giebelprisma (Firstrichtung y); Höhe 1.15
tri = [dict(S, h=0.2, uvoff=(0.4, 0.3)), dict(R, sx=0.9, sy=0.9, bevel=0.025, h=0.07, z0=0.2, uvoff=(0.9, 0.2), ao=0.8),
       dict(P, mode='y', pts=[(-0.44, 0), (0.44, 0), (0, 0.88)], sx=0.88, sy=0.86, d=0.86, h=0.88, z0=0.27, uvoff=(0.05, 0.6))]
# Niedriger Stein: zwei Hälften mit Fuge
low = [dict(core=(0.06, 0.9, 0.0, 0.5)),
       dict(R, sx=0.465, sy=0.96, bevel=0.03, h=0.55, dx=-0.2475, rot=0.006, uvoff=(0.1, 0.5), ao=0.45),
       dict(R, sx=0.465, sy=0.96, bevel=0.03, h=0.53, dx=0.2475, rot=-0.008, uvoff=(0.57, 0.1), ao=0.45, tone=0.97)]
# Treppenstein: Stufen 0.6 / 1.1, Stufenkante entlang y
step = [dict(P, mode='y', pts=[(-0.48, 0), (0.48, 0), (0.48, 1.1), (0, 1.1), (0, 0.6), (-0.48, 0.6)], sx=0.96, sy=0.96, d=0.96, h=1.1,
             uvoff=(0.7, 0.45), ao=0.5)]
# Kreuzpfeiler: Sockelplatte, Pfeiler mit Kreuzprofil, Deckplatte; Höhe 1.25
w_, L_ = 0.18, 0.46
cross = [dict(S, h=0.18, uvoff=(0.3, 0.7)),
         dict(P, mode='z', pts=[(-w_, -L_), (w_, -L_), (w_, -w_), (L_, -w_), (L_, w_), (w_, w_), (w_, L_), (-w_, L_), (-w_, w_), (-L_, w_),
                               (-L_, -w_), (-w_, -w_)], sx=0.92, sy=0.92, h=0.94, z0=0.18, uvoff=(0.5, 0.2), bevel=0.025),
         dict(S, h=0.13, z0=1.12, uvoff=(0.8, 0.9), ao=0.9)]
objs += [build('block_round', rnd, M_BLOCK), build('block_arch', arch, M_BLOCK), build('block_tri', tri, M_BLOCK),
         build('block_low', low, M_BLOCK), build('block_step', step, M_BLOCK), build('block_cross', cross, M_BLOCK)]

# ---------- Rahmen ----------
FR = dict(bevel=0.04, segs=2, groove=(0.08, 0.03, 0.02), rows=(), hole_size=(0.05, 0.035), ao=0.5)
objs += [
    build('frame_1', [dict(FR, sx=1.0, sy=0.72, h=1.05, uvoff=(0.12, 0.0))], M_FRAME),
    build('frame_2', [dict(FR, sx=2.0, sy=0.72, h=1.05, uvoff=(0.41, 0.2))], M_FRAME),
    build('frame_corner', [dict(FR, sx=0.72, sy=0.72, h=1.05, cut=0.245, uvoff=(0.66, 0.4))], M_FRAME),
]

# ---------- Export ----------
for o in scene.objects:
    o.select_set(o in objs)
bpy.context.view_layer.objects.active = objs[0]
for o in objs:
    o.data.color_attributes.active_color = o.data.color_attributes['Col']
print('export scene', bpy.context.scene.name)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_cameras=False, export_lights=False, export_image_format='JPEG',
                          export_vertex_color='MATERIAL', export_all_vertex_colors=False, use_active_scene=True)
for o in objs:
    vs = [q.co for q in o.data.vertices]
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    print(o.name, tris, 'tris', 'x', round(max(q.x for q in vs) - min(q.x for q in vs), 3), 'y', round(max(q.y for q in vs) - min(q.y for q in vs), 3),
          'z', round(max(q.z for q in vs), 3), [s.material.name for s in o.material_slots])
print('blocks', OUT, os.path.getsize(OUT), 'bytes')

# nur Vorschau: Holzfarbe mal Vertex-Farbe, Objekte nebeneinander (der Export ist schon geschrieben)
for mt, base in ((M_BLOCK, (0.55, 0.30, 0.17, 1)), (M_FRAME, (0.80, 0.58, 0.34, 1))):
    nt = mt.node_tree
    mx = nt.nodes.new('ShaderNodeMix')
    mx.data_type, mx.blend_type = 'RGBA', 'MULTIPLY'
    mx.inputs['Factor'].default_value = 1.0
    mx.inputs['B'].default_value = base
    at = next(n for n in nt.nodes if n.type == 'ATTRIBUTE')
    nt.links.new(at.outputs['Color'], mx.inputs['A'])
    nt.links.new(mx.outputs['Result'], nt.nodes['Principled BSDF'].inputs['Base Color'])
for i, o in enumerate(objs):  # Vorschau-Raster: 5 pro Reihe
    o.location = ((i % 5) * 2.0, -(i // 5) * 2.2, 0)
