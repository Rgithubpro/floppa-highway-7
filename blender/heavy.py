"""Builds the heavy traffic (truck, semi, bus) into public/models/heavy.glb: blender -b --factory-startup --python blender/heavy.py. The passenger cars come from blender/cars/traffic.py."""
import bpy, bmesh, sys, math, os
import numpy as np
from mathutils import Matrix, Vector
P = os.path.abspath('public/models/heavy.glb'); bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(n):
    m = bpy.data.materials.get(n)
    if not m: m = bpy.data.materials.new(n); m.use_nodes = True
    return m
class Mk:
    def __init__(s, lod): s.bm = bmesh.new(); s.m = []; s.lod = lod
    def idx(s, n):
        if n not in s.m: s.m.append(n)
        return s.m.index(n)
    def box(s, m, x0, x1, y0, y1, z0, z1, bev=.0, taper=None):
        old = set(s.bm.faces); r = bmesh.ops.create_cube(s.bm, size=1); vs = r['verts']
        for v in vs: v.co = Vector((x0 + (v.co.x + .5) * (x1 - x0), y0 + (v.co.y + .5) * (y1 - y0), z0 + (v.co.z + .5) * (z1 - z0)))
        if taper:
            for v in vs:
                if v.co.z > (z0 + z1) / 2: v.co.x *= taper[0]; v.co.y += (taper[1] if v.co.y > (y0 + y1) / 2 else taper[2])
        fs = {f for v in vs for f in v.link_faces}
        if bev and not s.lod: bmesh.ops.bevel(s.bm, geom=list({e for v in vs for e in v.link_edges}), offset=bev, segments=2, profile=.6, affect='EDGES'); fs = {f for f in s.bm.faces if f not in old}
        for f in fs: f.material_index = s.idx(m); f.smooth = bool(bev)
    def pair(s, m, x0, x1, *a, **k): s.box(m, x0, x1, *a, **k); s.box(m, -x1, -x0, *a, **k)
    def wheel(s, x, y, r, w):
        for sx in (1, -1):
            for m, rr, ww in (('rubber', r, w), ('metal', r * .62, w + .02)):
                g = bmesh.ops.create_cone(s.bm, cap_ends=True, segments=10 if s.lod else 22, radius1=rr, radius2=rr, depth=ww, matrix=Matrix.Translation((sx * (x - w / 2), y, r)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
                for f in {f for v in g['verts'] for f in v.link_faces}: f.material_index = s.idx(m); f.smooth = len(f.verts) == 4
    def tail(s, x0, x1, y, z, h=.12):
        n = (x1 - x0) / 3
        for sd in (1, -1):
            for i, m in enumerate(('light_ind_R' if sd > 0 else 'light_ind_L', 'light_brake', 'light_tail')): a = sd * (x1 - i * n); b = sd * (x1 - (i + 1) * n + .015); s.box(m, min(a, b), max(a, b), y - .03, y + .02, z, z + h)
    def done(s, name):
        me = bpy.data.meshes.new(name); s.bm.normal_update(); s.bm.to_mesh(me); s.bm.free()
        for m in s.m: me.materials.append(mat(m))
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); mod = o.modifiers.new('n', 'WEIGHTED_NORMAL'); mod.keep_sharp = True; me.set_sharp_from_angle(angle=math.radians(40)); return o
def cab(k, W, y0, y1, z0, z1, slope=.12):      # flat-nosed lorry cab, y1 = front
    k.box('paint', -W, W, y0, y1, z0, z1, .09, (.95, -slope, .02)); m = (z0 + z1) / 2
    k.box('glass', -W * .88, W * .88, y1 - .16, y1 - .035, m + .12, z1 - .22, 0, (.96, -slope * .45, -.05)); k.pair('glass', W - .05, W + .006, y0 + .35, y1 - .25, m + .12, z1 - .24, 0, (.955, -.08, 0))
    k.box('trim', -W * .8, W * .8, y1 - .05, y1 + .012, z0 + .28, z0 + .62); k.box('trim', -W, W, y1 - .3, y1 + .05, z0 - .12, z0 + .20, .03); k.pair('light_head', W * .62, W * .92, y1 - .02, y1 + .058, z0 + .0, z0 + .14); k.pair('light_ind_R', W * .93, W * .985, y1 - .1, y1 + .05, z0 + .02, z0 + .13)
    k.pair('trim', W + .06, W + .24, y1 - .12, y1 - .04, m + .05, m + .55, .02); k.box('light_sign', -.5, .5, y1 - slope - .10, y1 - slope - .04, z1 - .02, z1 + .06)
def truck(k):
    k.box('trim', -.45, .45, -3.8, 3.2, .62, .86); cab(k, 1.08, 2.15, 3.86, .52, 2.52); k.box('white', -1.14, 1.14, -3.88, 1.95, .95, 3.06, .03); k.box('metal', -1.15, 1.15, -3.9, -3.84, .92, 3.08)
    for y in np.arange(-3.4, 1.8, .55 if not k.lod else 9): k.pair('metal', 1.135, 1.152, y, y + .03, 1.0, 3.02)
    k.pair('paint', 1.139, 1.15, -3.5, 1.5, 1.75, 2.25); k.box('trim', -1.05, 1.05, -3.86, -3.72, .52, .66); k.tail(.62, 1.06, -3.87, .70, .13); k.box('plate', -.17, .17, -3.93, -3.91, .72, .88); k.pair('trim', .92, 1.02, -1.6, 1.7, .45, .85); k.wheel(1.08, 3.0, .42, .26); k.wheel(1.10, -2.3, .42, .44)
def semi(k):
    k.box('trim', -.5, .5, 1.2, 7.0, .60, .92); cab(k, 1.22, 5.35, 7.55, .55, 3.05, .16); k.box('paint', -1.16, 1.16, 5.35, 6.7, 3.0, 3.72, .16, (.94, -.65, .05)); k.box('white', -1.25, 1.25, -7.55, 4.95, 1.18, 3.86, .03); k.box('trim', -1.1, 1.1, -7.5, 4.8, .98, 1.18); k.box('metal', -1.26, 1.26, -7.58, -7.52, 1.12, 3.88)
    for y in np.arange(-7.2, 4.9, .62 if not k.lod else 20): k.pair('metal', 1.246, 1.262, y, y + .03, 1.22, 3.82)
    k.pair('paint', 1.25, 1.261, -6.6, 3.9, 2.05, 2.85); k.pair('light_ind_R', 1.255, 1.275, -.1, .02, 1.05, 1.12); k.pair('light_ind_R', 1.255, 1.275, 3.6, 3.72, 1.05, 1.12); k.pair('light_ind_R', 1.255, 1.275, -4.0, -3.88, 1.05, 1.12)
    k.box('trim', -1.2, 1.2, -7.54, -7.4, .50, .66); k.tail(.60, 1.2, -7.56, .78, .16); k.box('plate', -.17, .17, -7.6, -7.585, .8, .96); k.pair('trim', 1.0, 1.1, -3.0, 2.2, .45, 1.0); k.pair('metal', .82, 1.12, 3.2, 4.4, .5, 1.05, .08)
    for y in (6.7, 3.0, 1.75, -4.5, -5.75): k.wheel(1.20, y, .50, .30 if y > 5 else .52)
def bus(k):
    k.box('white', -1.23, 1.23, -5.58, 5.56, .34, 3.10, .12, (.96, -.12, .06)); k.box('paint', -1.24, 1.24, -5.5, 5.5, .62, 1.10, .02); k.pair('glass', 1.18, 1.245, -5.0, 4.4, 1.42, 2.50, 0, (.975, 0, 0)); k.box('glass', -1.12, 1.12, 5.3, 5.565, 1.05, 2.62, .02, (.97, -.07, 0)); k.box('light_sign', -.8, .8, 5.42, 5.52, 2.68, 2.92); k.box('glass', -.95, .95, -5.6, -5.5, 1.7, 2.55)
    for y in np.arange(-4.0, 4.3, 1.4 if not k.lod else 20): k.pair('trim', 1.2, 1.25, y, y + .07, 1.40, 2.52, 0, (.975, 0, 0))
    k.pair('light_head', .78, 1.12, 5.5, 5.59, .56, .74, .02); k.pair('light_ind_R', 1.12, 1.2, 5.4, 5.58, .56, .74); k.box('trim', -1.2, 1.2, 5.4, 5.6, .32, .5, .03); k.tail(.72, 1.18, -5.58, .72, .34); k.box('plate', -.22, .22, -5.62, -5.6, .72, .92); k.box('light_sign', -.5, .5, -5.61, -5.59, 2.62, 2.82); k.wheel(1.2, 3.2, .48, .28); k.wheel(1.2, -2.8, .48, .5); k.box('trim', -.8, .8, -3, 1, 3.05, 3.22, .05)
for n, f in dict(truck=truck, semi=semi, bus=bus).items():
    for lod in (False, True): k = Mk(lod); f(k); k.done(n + ('_lod' if lod else ''))
for o in bpy.data.objects: print('TRIS', o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), [round(v, 2) for v in o.dimensions])
bpy.ops.export_scene.gltf(filepath=P, export_format='GLB', export_apply=True, export_yup=True, export_texcoords=False, export_animations=False)
