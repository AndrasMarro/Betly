# Betly: three weapon crates (field / arsenal / prototype), each rendered closed and open with a transparent background.
# Run inside Blender: exec(open('<repo>/scripts/blender/crates.py').read()); set REPO first or run from the repo root.
# Output: src/assets/crates/<id>-closed.webp, <id>-open.webp (1200x800). Own design, no labels baked in (the page adds them).
import bpy, bmesh, math, os

REPO = globals().get('REPO') or os.getcwd()
OUT = os.path.join(REPO, 'src/assets/crates')
ART = os.path.join(REPO, 'src/assets/cases')
os.makedirs(OUT, exist_ok=True)

# ---------- scene ----------
sc = bpy.data.scenes.get('Crates') or bpy.data.scenes.new('Crates')
bpy.context.window.scene = sc
for o in list(sc.collection.all_objects): bpy.data.objects.remove(o, do_unlink=True)
sc.render.engine = 'CYCLES'
sc.cycles.samples = int(globals().get('SAMPLES', 96))
sc.cycles.use_denoising = True
sc.render.film_transparent = True
sc.render.resolution_x, sc.render.resolution_y = 1200, 800
sc.render.image_settings.file_format = 'WEBP'
sc.render.image_settings.color_mode = 'RGBA'
sc.render.image_settings.quality = 86
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = -0.5
w = bpy.data.worlds.get('CratesWorld') or bpy.data.worlds.new('CratesWorld')
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.03, 0.035, 0.05, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.35
sc.world = w

def link(o, coll=None): (coll or sc.collection).objects.link(o); return o

def cube(name, sx, sy, sz, loc, mat, bevel=0.02, segs=3, parent=None):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co.x *= sx; v.co.y *= sy; v.co.z *= sz
    bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    o = link(bpy.data.objects.new(name, me))
    o.location = loc
    if bevel:
        m = o.modifiers.new('bev', 'BEVEL'); m.width = bevel; m.segments = segs; m.limit_method = 'ANGLE'; m.harden_normals = False
    if parent: o.parent = parent
    return o

def cyl(name, r, depth, loc, mat, rot=(0, 0, 0), parent=None, verts=24):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r, depth=depth)
    bm.to_mesh(me); bm.free(); me.materials.append(mat)
    for p in me.polygons: p.use_smooth = True
    o = link(bpy.data.objects.new(name, me)); o.location = loc; o.rotation_euler = rot
    if parent: o.parent = parent
    return o

def hollow(name, w, d, h, t, mat, loc, up=True, bevel=0.025, parent=None):
    """One-piece box with an open top (up) or open bottom (lid), walls t thick, no seams at the corners."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co.x *= w; v.co.y *= d; v.co.z = (v.co.z + 0.5) * h
    bm.normal_update()
    f = next(f for f in bm.faces if f.normal.z * (1 if up else -1) > 0.9)
    bmesh.ops.inset_individual(bm, faces=[f], thickness=t)
    bmesh.ops.translate(bm, verts=list(f.verts), vec=(0, 0, -(h - t) if up else (h - t)))
    bm.normal_update(); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    o = link(bpy.data.objects.new(name, me)); o.location = loc
    m = o.modifiers.new('bev', 'BEVEL'); m.width = bevel; m.segments = 3; m.limit_method = 'ANGLE'
    if parent: o.parent = parent
    return o

def empty(name, loc):
    e = link(bpy.data.objects.new(name, None)); e.location = loc; return e

# ---------- materials ----------
def mat(name):
    m = bpy.data.materials.get(name)
    if m: bpy.data.materials.remove(m)
    m = bpy.data.materials.new(name); m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes['Principled BSDF']

def m_paint(name, c1, c2, wear, rough=0.6, scale=6.0):
    m, n, l, p = mat(name)
    tc = n.new('ShaderNodeTexCoord'); nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = scale; nz.inputs['Detail'].default_value = 8
    l.new(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = n.new('ShaderNodeValToRGB'); l.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    e = ramp.color_ramp.elements; e[0].color = (*c2, 1); e[0].position = 0.35; e[1].color = (*c1, 1); e[1].position = 0.6
    # scratches: fine stretched noise, thresholded to bare metal
    sc_ = n.new('ShaderNodeTexNoise'); sc_.inputs['Scale'].default_value = 40; sc_.inputs['Detail'].default_value = 2
    mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 12, 1); l.new(tc.outputs['Object'], mp.inputs['Vector']); l.new(mp.outputs['Vector'], sc_.inputs['Vector'])
    th = n.new('ShaderNodeValToRGB'); l.new(sc_.outputs['Fac'], th.inputs['Fac']); th.color_ramp.elements[0].position = 0.74; th.color_ramp.elements[1].position = 0.76
    mix = n.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    l.new(th.outputs['Color'], mix.inputs['Factor']); l.new(ramp.outputs['Color'], mix.inputs[6]); mix.inputs[7].default_value = (*wear, 1)
    l.new(mix.outputs[2], p.inputs['Base Color'])
    rm = n.new('ShaderNodeMapRange'); l.new(th.outputs['Color'], rm.inputs['Value']); rm.inputs['To Min'].default_value = rough; rm.inputs['To Max'].default_value = 0.3
    l.new(rm.outputs['Result'], p.inputs['Roughness'])
    mt = n.new('ShaderNodeMapRange'); l.new(th.outputs['Color'], mt.inputs['Value']); mt.inputs['To Min'].default_value = 0; mt.inputs['To Max'].default_value = 1
    l.new(mt.outputs['Result'], p.inputs['Metallic'])
    bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.15; l.new(nz.outputs['Fac'], bp.inputs['Height']); l.new(bp.outputs['Normal'], p.inputs['Normal'])
    return m

def m_metal(name, c, rough=0.35):
    m, n, l, p = mat(name)
    p.inputs['Base Color'].default_value = (*c, 1); p.inputs['Metallic'].default_value = 1; p.inputs['Roughness'].default_value = rough
    return m

def m_gold(name, ornate=True):
    m, n, l, p = mat(name)
    p.inputs['Base Color'].default_value = (1.0, 0.66, 0.24, 1); p.inputs['Metallic'].default_value = 1; p.inputs['Roughness'].default_value = 0.26
    if ornate:
        tc = n.new('ShaderNodeTexCoord'); mg = n.new('ShaderNodeTexMagic'); mg.turbulence_depth = 5; mg.inputs['Scale'].default_value = 2.2; mg.inputs['Distortion'].default_value = 2.2
        nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 2.5; nz.inputs['Distortion'].default_value = 0.8
        l.new(tc.outputs['Object'], nz.inputs['Vector'])
        mx = n.new('ShaderNodeMix'); mx.data_type = 'VECTOR'; mx.inputs['Factor'].default_value = 0.35
        l.new(tc.outputs['Object'], mx.inputs[4]); l.new(nz.outputs['Color'], mx.inputs[5]); l.new(mx.outputs[1], mg.inputs['Vector'])
        bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.32; bp.inputs['Distance'].default_value = 0.02
        l.new(mg.outputs['Fac'], bp.inputs['Height']); l.new(bp.outputs['Normal'], p.inputs['Normal'])
        # recesses darker
        ramp = n.new('ShaderNodeValToRGB'); l.new(mg.outputs['Fac'], ramp.inputs['Fac'])
        ramp.color_ramp.elements[0].color = (0.45, 0.25, 0.06, 1); ramp.color_ramp.elements[1].color = (1.0, 0.72, 0.3, 1); ramp.color_ramp.elements[0].position = 0.25
        l.new(ramp.outputs['Color'], p.inputs['Base Color'])
    return m

def m_cloth(name, c, sheen=1.0, rough=0.85):
    m, n, l, p = mat(name)
    p.inputs['Base Color'].default_value = (*c, 1); p.inputs['Roughness'].default_value = rough
    p.inputs['Sheen Weight'].default_value = sheen; p.inputs['Sheen Tint'].default_value = (1, 0.75, 0.75, 1)
    tc = n.new('ShaderNodeTexCoord'); wv = n.new('ShaderNodeTexWave'); wv.inputs['Scale'].default_value = 3; wv.inputs['Distortion'].default_value = 6
    l.new(tc.outputs['Object'], wv.inputs['Vector'])
    bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.25; l.new(wv.outputs['Fac'], bp.inputs['Height']); l.new(bp.outputs['Normal'], p.inputs['Normal'])
    return m

def m_glass(name):
    m, n, l, p = mat(name)
    p.inputs['Base Color'].default_value = (0.8, 0.92, 1, 1); p.inputs['Transmission Weight'].default_value = 1; p.inputs['Roughness'].default_value = 0.03; p.inputs['IOR'].default_value = 1.45
    return m

def m_glow(name, c, strength=12):
    m, n, l, p = mat(name)
    p.inputs['Base Color'].default_value = (0, 0, 0, 1); p.inputs['Emission Color'].default_value = (*c, 1); p.inputs['Emission Strength'].default_value = strength
    return m

def m_screen(name):
    m, n, l, p = mat(name)
    tc = n.new('ShaderNodeTexCoord'); br = n.new('ShaderNodeTexBrick'); br.inputs['Scale'].default_value = 22; br.inputs['Mortar Size'].default_value = 0.04
    br.inputs['Color1'].default_value = (0.05, 0.6, 1, 1); br.inputs['Color2'].default_value = (0.02, 0.25, 0.6, 1); br.inputs['Mortar'].default_value = (0, 0, 0, 1)
    l.new(tc.outputs['UV'], br.inputs['Vector'])
    p.inputs['Base Color'].default_value = (0, 0, 0, 1); l.new(br.outputs['Color'], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = 3
    return m

def m_art(wid):
    m, n, l, p = mat('art-' + wid)
    t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(ART, wid + '.webp'), check_existing=True)
    l.new(t.outputs['Color'], p.inputs['Base Color']); l.new(t.outputs['Alpha'], p.inputs['Alpha']); p.inputs['Roughness'].default_value = 0.4
    return m

def art_plane(wid, w, h, loc, rot, parent):
    me = bpy.data.meshes.new('art')
    me.from_pydata([(-w/2, -h/2, 0), (w/2, -h/2, 0), (w/2, h/2, 0), (-w/2, h/2, 0)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(); [setattr(d, 'uv', c) for d, c in zip(uv.data, [(0, 0), (1, 0), (1, 1), (0, 1)])]
    me.materials.append(m_art(wid))
    o = link(bpy.data.objects.new('art-' + wid, me)); o.location = loc; o.rotation_euler = rot; o.parent = parent
    return o

# ---------- one crate ----------
W, D, H, LID, T = 2.1, 1.15, 0.78, 0.26, 0.09  # width, depth, body height, lid height, wall
def shell(root, body_mat, inner_mat, lid_mat, prefix):
    """Hollow body with lining and a hinged lid (empty `prefix-hinge` at the back top edge)."""
    hollow(prefix + '-body', W, D, H, T, body_mat, (0, 0, 0), parent=root)
    # lining: soft cushion filling most of the inside
    cube(prefix + '-cushion', W - 2 * T - 0.01, D - 2 * T - 0.01, H * 0.74, (0, 0, T + H * 0.37), inner_mat, bevel=0.08, segs=5, parent=root)
    hinge = empty(prefix + '-hinge', (0, D / 2, H)); hinge.parent = root
    lid = hollow(prefix + '-lid', W + 0.02, D + 0.02, LID, T, lid_mat, (0, -D / 2, 0), up=False, parent=hinge)
    # lid lining underside
    cube(prefix + '-lidin', W - 2 * T, D - 2 * T, 0.02, (0, -D / 2, LID * 0.58), inner_mat, bevel=0.005, parent=hinge)
    return hinge, lid

PH = os.path.expanduser('~/Documents/BlenderProjects/Assets/Poly Haven/green_metal_rust/textures/green_metal_rust_')
def m_olive(name, tint=(0.62, 0.7, 0.42), bright=1.9):
    """Poly Haven green_metal_rust (CC0) painted olive steel, box-mapped, tinted to olive drab."""
    m, n, l, p = mat(name)
    tc = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.9, 0.9, 0.9)
    l.new(tc.outputs['Object'], mp.inputs['Vector'])
    def img(suffix, cs):
        t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(PH + suffix, check_existing=True)
        t.image.colorspace_settings.name = cs; t.projection = 'BOX'; t.projection_blend = 0.25
        l.new(mp.outputs['Vector'], t.inputs['Vector']); return t
    d = img('diff_1k.jpg', 'sRGB'); r = img('rough_1k.jpg', 'Non-Color'); nr = img('nor_gl_1k.exr', 'Non-Color')
    mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
    l.new(d.outputs['Color'], mx.inputs[6]); mx.inputs[7].default_value = (*[min(1, c * bright) for c in tint], 1)
    l.new(mx.outputs[2], p.inputs['Base Color'])
    l.new(r.outputs['Color'], p.inputs['Roughness'])
    nm = n.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 0.8; l.new(nr.outputs['Color'], nm.inputs['Color']); l.new(nm.outputs['Normal'], p.inputs['Normal'])
    p.inputs['Metallic'].default_value = 0.15; p.inputs['Coat Weight'].default_value = 0.25; p.inputs['Coat Roughness'].default_value = 0.2
    return m

def m_flat(name, c, rough=0.55, metal=0.0):
    m, n, l, p = mat(name); p.inputs['Base Color'].default_value = (*c, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    return m

def text(name, s, size, loc, rot, mat_, parent):
    cu = bpy.data.curves.new(name, 'FONT'); cu.body = s; cu.size = size; cu.extrude = 0.004; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.space_character = 1.15
    o = link(bpy.data.objects.new(name, cu)); o.location = loc; o.rotation_euler = rot; cu.materials.append(mat_); o.parent = parent
    return o

def field(root):
    olive = m_olive('field-olive')
    dark = m_olive('field-olive-dark', tint=(0.42, 0.48, 0.28), bright=1.9)
    steel = m_flat('field-steel', (0.2, 0.21, 0.19), 0.4, 0.15)
    stencil = m_flat('field-stencil', (0.78, 0.74, 0.58), 0.8)
    felt = m_cloth('field-felt', (0.07, 0.012, 0.016), sheen=0.4)
    hinge, lid = shell(root, olive, felt, olive, 'field')
    # lid: raised pressed ribs
    for x in (-0.65, 0, 0.65): cube(f'field-rib{x}', 0.09, D - 0.12, 0.035, (x, -D / 2, LID * 0.99), dark, bevel=0.012, parent=hinge)
    # body: stamped front panel frame (four beads) around the stencil
    zc = H * 0.45
    for i, (sx, sz, x, z) in enumerate([(1.5, 0.025, 0, zc + 0.19), (1.5, 0.025, 0, zc - 0.19), (0.025, 0.4, -0.7625, zc), (0.025, 0.4, 0.7625, zc)]):
        cube(f'field-bead{i}', sx, 0.02, sz, (x, -D / 2 - 0.008, z), dark, bevel=0.006, segs=2, parent=root)
    text('field-btl', 'BTL', 0.2, (0, -D / 2 - 0.012, zc), (math.pi / 2, 0, 0), stencil, root)
    # corner straps (steel) on the vertical edges, with rivets
    for x in (-W / 2 + 0.07, W / 2 - 0.07):
        for y in (-D / 2 + 0.07, D / 2 - 0.07):
            cube(f'field-corner{x}{y}', 0.16, 0.16, H + 0.01, (x, y, H / 2), steel, bevel=0.012, parent=root)
            for z in (0.12, H - 0.12):
                cyl(f'field-rv{x}{y}{z}', 0.016, 0.02, (x, y, z), steel, rot=(0, math.pi / 2, 0), parent=root, verts=10)
        cube(f'field-lcap{x}', 0.14, D + 0.04, 0.045, (x, -D / 2, LID * 0.99), steel, bevel=0.012, parent=hinge)
    for x in (-0.6, 0.6):  # latches
        cube(f'field-latch{x}', 0.14, 0.05, 0.26, (x, -D / 2 - 0.03, H - 0.08), steel, bevel=0.01, parent=root)
        cube(f'field-catch{x}', 0.12, 0.05, 0.08, (x, -D - 0.03, LID * 0.1), steel, bevel=0.008, parent=hinge)
    for x in (-W / 2 - 0.04, W / 2 + 0.04):  # side handles
        cube(f'field-handle{x}', 0.04, 0.5, 0.06, (x, 0, H * 0.72), steel, bevel=0.012, parent=root)
        for y in (-0.22, 0.22): cube(f'field-hb{x}{y}', 0.07, 0.04, 0.1, (x - math.copysign(0.02, x), y, H * 0.72), steel, bevel=0.008, parent=root)
    return hinge

def arsenal(root):
    gold = m_gold('arsenal-gold'); plain = m_gold('arsenal-gold-plain', ornate=False)
    satin = m_cloth('arsenal-satin', (0.28, 0.008, 0.015), sheen=0.5, rough=0.35)
    hinge, lid = shell(root, gold, satin, gold, 'arsenal')
    # raised bands, corner caps, a crown ridge on the lid
    for x in (-W / 2 + 0.18, W / 2 - 0.18):
        cube(f'arsenal-band{x}', 0.12, D + 0.04, 0.1, (x, 0, 0.05), plain, bevel=0.02, parent=root)
        cube(f'arsenal-bandf{x}', 0.12, 0.04, H, (x, -D / 2 - 0.015, H / 2), plain, bevel=0.015, parent=root)
        cube(f'arsenal-bandl{x}', 0.12, D + 0.05, 0.05, (x, -D / 2, LID * 0.98), plain, bevel=0.015, parent=hinge)
    for i, (sx, sz, x, z) in enumerate([(W - 0.6, 0.05, 0, 0.16), (W - 0.6, 0.05, 0, H - 0.1), (0.05, H - 0.26, -W / 2 + 0.3, H / 2 + 0.03), (0.05, H - 0.26, W / 2 - 0.3, H / 2 + 0.03)]):
        cube(f'arsenal-frame{i}', sx, 0.035, sz, (x, -D / 2 - 0.012, z), plain, bevel=0.012, parent=root)
    cube('arsenal-base', W + 0.08, D + 0.08, 0.08, (0, 0, 0.04), plain, bevel=0.03, parent=root)
    cube('arsenal-ridge', W - 0.5, 0.36, 0.07, (0, -D / 2, LID * 1.0), plain, bevel=0.03, segs=4, parent=hinge)
    cube('arsenal-plate', 0.8, 0.025, 0.24, (0, -D / 2 - 0.02, H * 0.46), m_metal('arsenal-silver', (0.82, 0.82, 0.86), 0.25), bevel=0.01, parent=root)
    cube('arsenal-hasp', 0.14, 0.04, 0.2, (0, -D - 0.025, LID * 0.1), plain, bevel=0.015, parent=hinge)
    return hinge

def m_smoke(name):
    """Smoked, slightly frosted glass for the proto lid."""
    m, n, l, p = mat(name)
    p.inputs['Base Color'].default_value = (0.5, 0.72, 0.95, 1); p.inputs['Transmission Weight'].default_value = 1; p.inputs['Roughness'].default_value = 0.22; p.inputs['IOR'].default_value = 1.45
    return m

def prototype(root):
    frame = m_flat('proto-frame', (0.14, 0.15, 0.19), 0.35, 0.4)
    dark = m_flat('proto-dark', (0.08, 0.09, 0.12), 0.4, 0.4)
    foam = m_flat('proto-foam', (0.045, 0.05, 0.065), 0.95)
    pale = m_glow('proto-pale', (0.8, 0.9, 1.0), 2.5)
    glass = m_smoke('proto-glass'); cyan = m_glow('proto-cyan', (0.1, 0.75, 1.0), 10); pink = m_glow('proto-pink', (0.85, 0.2, 1.0), 10)
    hollow('proto-body', W, D, H, T, frame, (0, 0, 0), parent=root)
    # foam insert with two empty cut-outs (long one for the weapon, short one for a magazine), glowing outline on the floor
    z0, z1 = T + 0.12, 0.58
    cube('proto-slab', W - 2 * T - 0.01, D - 2 * T - 0.01, 0.12, (0, 0, T + 0.06), foam, bevel=0.01, parent=root)
    iw, id_ = W - 2 * T - 0.01, D - 2 * T - 0.01
    hy = 0.17
    for nm, sx, sy, x, y in [('f', iw, id_ / 2 - hy, 0, -(hy + (id_ / 2 - hy) / 2)), ('b', iw, id_ / 2 - hy, 0, hy + (id_ / 2 - hy) / 2),
                             ('l', 0.2, 2 * hy, -iw / 2 + 0.1, 0), ('m', 0.12, 2 * hy, 0.56, 0), ('r', 0.16, 2 * hy, iw / 2 - 0.08, 0)]:
        cube('proto-foam-' + nm, sx, sy, z1 - z0, (x, y, (z0 + z1) / 2), foam, bevel=0.03, parent=root)
    for nm, x0, x1 in (('a', -iw / 2 + 0.2, 0.5), ('c', 0.62, iw / 2 - 0.16)):
        cube('proto-hole-' + nm, x1 - x0 - 0.06, 2 * hy - 0.06, 0.012, ((x0 + x1) / 2, 0, z0 + 0.008), cyan, bevel=0.004, parent=root)
    # front: display with PROTO and a lock symbol, serial embossing, glowing edge lines
    yf = -D / 2
    cube('proto-display', 1.3, 0.02, 0.3, (0, yf - 0.008, H * 0.4), dark, bevel=0.01, parent=root)
    text('proto-title', 'PROTO', 0.13, (-0.2, yf - 0.02, H * 0.4 + 0.03), (math.pi / 2, 0, 0), cyan, root)
    text('proto-serial', 'PX-07 / 0042', 0.05, (-0.2, yf - 0.02, H * 0.4 - 0.08), (math.pi / 2, 0, 0), pale, root)
    cyl('proto-lock', 0.075, 0.02, (0.48, yf - 0.02, H * 0.4 + 0.02), cyan, rot=(math.pi / 2, 0, 0), parent=root)
    cyl('proto-lock-in', 0.045, 0.024, (0.48, yf - 0.024, H * 0.4 + 0.02), dark, rot=(math.pi / 2, 0, 0), parent=root)
    cube('proto-lock-key', 0.02, 0.026, 0.07, (0.48, yf - 0.026, H * 0.4 + 0.0), cyan, bevel=0.004, parent=root)
    cube('proto-strip-f', W - 0.5, 0.03, 0.03, (0, yf - 0.005, H - 0.1), cyan, bevel=0.008, parent=root)
    cube('proto-strip-f2', W - 0.5, 0.03, 0.02, (0, yf - 0.005, 0.1), cyan, bevel=0.006, parent=root)
    for x in (-W / 2 + 0.07, W / 2 - 0.07):
        cube(f'proto-corner{x}', 0.12, 0.05, H - 0.02, (x, yf - 0.01, H / 2), dark, bevel=0.015, parent=root)
        cube(f'proto-strip-v{x}', 0.03, 0.03, H - 0.3, (x, yf - 0.04, H / 2), pink, bevel=0.008, parent=root)
        for z in (0.1, H - 0.1): cyl(f'proto-rv{x}{z}', 0.018, 0.02, (x, yf - 0.04, z), pale, rot=(math.pi / 2, 0, 0), parent=root, verts=10)
    for x in (-W / 2 - 0.02, W / 2 + 0.02): cube(f'proto-side{x}', 0.04, 0.8, 0.05, (x, 0, H * 0.7), dark, bevel=0.012, parent=root)
    # lid: dark frame with smoked frosted glass top and a cross bar
    hinge = empty('prototype-hinge', (0, D / 2, H)); hinge.parent = root
    cube('proto-lid-glass', W - 0.2, D - 0.2, 0.03, (0, -D / 2, 0.14), glass, bevel=0, parent=hinge)
    for i, (sx, sy, x, y) in enumerate([(W, 0.12, 0, -D + 0.06), (W, 0.12, 0, -0.06), (0.12, D, -W / 2 + 0.06, -D / 2), (0.12, D, W / 2 - 0.06, -D / 2)]):
        cube(f'proto-lid{i}', sx, sy, 0.2, (x, y, 0.1), frame, bevel=0.03, parent=hinge)
    cube('proto-lid-bar', 0.1, D - 0.1, 0.1, (0.0, -D / 2, 0.15), dark, bevel=0.02, parent=hinge)
    cube('proto-lidstrip', W - 0.4, 0.03, 0.03, (0, -D - 0.005, 0.12), cyan, bevel=0.01, parent=hinge)
    cube('proto-top-strip', 0.03, D - 0.3, 0.03, (-W / 2 + 0.06, -D / 2, 0.205), pink, bevel=0.01, parent=hinge)
    cube('proto-top-strip2', 0.03, D - 0.3, 0.03, (W / 2 - 0.06, -D / 2, 0.205), pink, bevel=0.01, parent=hinge)
    l = bpy.data.lights.new('proto-inner', 'POINT'); l.energy = 40; l.color = (0.5, 0.6, 1.0); l.shadow_soft_size = 0.4
    lo = link(bpy.data.objects.new('proto-inner', l)); lo.location = (0, 0.25, 0.72); lo.parent = root; lo.visible_camera = lo.visible_glossy = lo.visible_transmission = False
    return hinge

# ---------- lights and camera ----------
def area(name, loc, power, color, size):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = power; l.color = color; l.size = size
    o = link(bpy.data.objects.new(name, l)); o.location = loc
    d = o.constraints.new('TRACK_TO'); d.target = target; return o
target = empty('target', (0, 0.1, 0.72))
area('key', (-3.2, -3.6, 4.2), 420, (1.0, 0.95, 0.88), 3)
area('rim', (3.0, 3.2, 3.0), 450, (0.75, 0.85, 1.0), 2.5)
area('fill', (3.6, -3.0, 1.2), 70, (1.0, 0.9, 0.8), 4)
cd = bpy.data.cameras.new('cam'); cd.lens = 55
cam = link(bpy.data.objects.new('cam', cd)); cam.location = (-1.9, -5.3, 3.6)
# no floor: transparent background, no shadow
c = cam.constraints.new('TRACK_TO'); c.target = target
sc.camera = cam

BUILD = {'field': field, 'arsenal': arsenal, 'prototype': prototype}
roots = {}
for cid, fn in BUILD.items():
    r = empty('root-' + cid, (0, 0, 0)); roots[cid] = (r, fn(r))

def show(cid):
    for k, (r, _) in roots.items():
        hide = k != cid
        for o in [r] + list(r.children_recursive): o.hide_render = hide; o.hide_viewport = hide
    for n in ('key', 'rim', 'fill'): sc.objects[n].visible_glossy = cid != 'prototype'  # no light panels mirrored in the glass
    # gold arsenal: big soft key, strong frontal fill, gentler tone curve so the relief does not burn out
    cfg = {'key': ((-3.2, -3.6, 4.2), 420, 3), 'rim': ((3.0, 3.2, 3.0), 450, 2.5), 'fill': ((3.6, -3.0, 1.2), 70, 4), 'exp': -0.5, 'look': 'AgX - Medium High Contrast'}
    if cid == 'arsenal': cfg.update(key=((-3.0, -3.2, 4.0), 230, 7), fill=((1.2, -5.6, 1.6), 430, 6), exp=-0.3, look='AgX - Base Contrast')
    if cid == 'prototype': cfg.update(key=((-3.0, -3.2, 4.0), 520, 4), fill=((1.2, -5.6, 1.6), 260, 6))
    for n in ('key', 'rim', 'fill'):
        o = sc.objects[n]; o.location, o.data.energy, o.data.size = cfg[n]
    sc.view_settings.exposure, sc.view_settings.look = cfg['exp'], cfg['look']

ONLY = globals().get('ONLY') or (os.environ.get('ONLY', '').split(',') if os.environ.get('ONLY') else None)
FRAMES = int(os.environ.get('FRAMES') or globals().get('FRAMES', 0)); FRAME_DIR = os.environ.get('FRAME_DIR') or globals().get('FRAME_DIR', '/tmp/crate-frames')
if FRAMES: os.makedirs(FRAME_DIR, exist_ok=True)
for cid, (r, hinge) in roots.items():
    if ONLY and cid not in ONLY: continue
    show(cid)
    if FRAMES:  # lid flipbook: FRAMES evenly spaced angles 0..-108 at half size into FRAME_DIR (glued to a strip by crate_strip.py)
        sc.render.resolution_percentage = 50
        for i in range(FRAMES):
            hinge.rotation_euler = (math.radians(-108 * i / (FRAMES - 1)), 0, 0)
            sc.render.filepath = os.path.join(FRAME_DIR, f'{cid}-{i:02d}.webp')
            bpy.ops.render.render(write_still=True, scene=sc.name)
        sc.render.resolution_percentage = 100
        continue
    for state, ang in (('closed', 0), ('open', -108)):
        hinge.rotation_euler = (math.radians(ang), 0, 0)
        sc.render.filepath = os.path.join(OUT, f'{cid}-{state}.webp')
        bpy.ops.render.render(write_still=True, scene=sc.name)
result = {'out': OUT, 'files': sorted(os.listdir(OUT))}
