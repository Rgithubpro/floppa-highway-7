"""Standard review studio. Renders six views of a GLB on one sheet.
blender -b --factory-startup --python blender/review.py -- in.glb out.png [--wheels] [--nodes a,b] [--hide a,b] [--color R,G,B] [--w 960]
--wheels fits simple stand-in wheels at the wheel_* empties. Hidden by default: kit_*, spoiler_*, hood_vent, roof_box, *_lod. --nodes shows extra nodes, --hide hides nodes."""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
src, dst = os.path.abspath(argv[0]), os.path.abspath(argv[1])
def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
show = set((opt('--nodes', '') or '').split(',')) - {''}
hide = set((opt('--hide', '') or '').split(',')) - {''}
W = int(opt('--w', 960)); H = W * 9 // 16

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
AUTO = ('kit_', 'spoiler_', 'hood_vent', 'roof_box')
for o in list(sc.objects):
    n = o.name
    if (n in hide) or ((n.startswith(AUTO) or n.endswith('_lod')) and n not in show):
        o.hide_render = True

def mat(name, color, metal, rough, emit=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    if emit: b.inputs['Emission Color'].default_value = (*color, 1); b.inputs['Emission Strength'].default_value = emit
    return m
if opt('--color'):
    c = tuple(float(v) for v in opt('--color').split(','))
    for m in bpy.data.materials:
        if m.name.split('.')[0] == 'paint' and m.use_nodes: m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*c, 1)

if '--wheels' in argv:
    rub, rim = mat('st_r', (.012, .012, .012), 0, .75), mat('st_m', (.5, .5, .52), 1, .25)
    ex = {}
    for o in sc.objects:
        for k in o.keys():
            if k.startswith('wheel'): ex[k] = o[k]
    for o in list(sc.objects):
        if o.name.startswith('wheel_'):
            f = o.name[6] == 'F'; r = ex.get('wheelRadiusF' if f else 'wheelRadiusR', .34); w = ex.get('wheelWidthF' if f else 'wheelWidthR', .25)
            p = o.matrix_world.translation; s = 1 if p.x > 0 else -1
            bpy.ops.mesh.primitive_torus_add(major_radius=r - .055, minor_radius=.055, major_segments=64, minor_segments=16, location=p, rotation=(0, math.pi / 2, 0))
            t = bpy.context.object; t.scale.z = w / .11; t.data.materials.append(rub); bpy.ops.object.shade_smooth()
            bpy.ops.mesh.primitive_cylinder_add(radius=r - .07, depth=w * .8, vertices=48, location=p, rotation=(0, math.pi / 2, 0)); bpy.context.object.data.materials.append(mat('d', (.02, .02, .02), .5, .5))
            for i in range(5):
                a = i * math.tau / 5
                bpy.ops.mesh.primitive_cube_add(size=1, location=p + Vector((s * w * .42, math.sin(a) * r * .4, math.cos(a) * r * .4)), rotation=(-a, 0, 0))
                bpy.context.object.scale = (.03, .06, r * .75); bpy.context.object.data.materials.append(rim)

pts = [o.matrix_world @ Vector(c) for o in sc.objects if o.type == 'MESH' and not o.hide_render for c in o.bound_box]
lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
mid = (lo + hi) / 2; size = max((hi - lo).length, .01); k = size / 5.3

bpy.ops.mesh.primitive_plane_add(size=60 * k, location=(mid.x, mid.y, min(lo.z, 0) - .001)); bpy.context.object.data.materials.append(mat('floor', (.02, .021, .025), 0, .18))
def area(loc, sx, sy, power, col):
    l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx * k; l.size_y = sy * k; l.energy = power * k * k; l.color = col
    o = bpy.data.objects.new('a', l); sc.collection.objects.link(o); o.location = mid + Vector(loc) * k
    o.rotation_euler = (mid - o.location).to_track_quat('-Z', 'Y').to_euler()
area((0, 0, 4.2), 1.2, 7, 380, (1, .97, .92)); area((4.5, 1.5, 2.2), .5, 6, 220, (.75, .85, 1)); area((-4.5, 0, 2.4), .5, 6, 220, (1, .8, .6)); area((1.5, 7, 2.5), 5, .5, 160, (1, 1, 1)); area((-1.5, -7, 2.5), 5, .5, 160, (1, .75, .6))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.035, .04, .06, 1)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 60
sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = True
try:
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for d in pr.devices: d.use = d.type != 'CPU'
    sc.cycles.device = 'GPU'
except Exception as e: print('CPU render', e)
sc.view_settings.view_transform = 'AgX'; sc.render.resolution_x = W; sc.render.resolution_y = H; sc.render.image_settings.file_format = 'PNG'
views = [((4.3, 6.2, 1.5), 60), ((-4.3, -6.2, 1.7), 60), ((9.5, 0, .75), 62), ((0, 9.2, .9), 70), ((0, -9.2, .9), 70), ((3.2, 3.4, 6.5), 55)]
os.makedirs(os.path.dirname(dst), exist_ok=True); tiles = []
for i, (v, lens) in enumerate(views):
    cam.location = mid + Vector(v) * k; cam.data.lens = lens
    cam.rotation_euler = (mid - Vector((0, 0, .05 * k)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    f = dst + f'.{i}.png'; sc.render.filepath = f; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(f); tiles.append(np.array(im.pixels[:], dtype=np.float32).reshape(H, W, 4)); bpy.data.images.remove(im); os.remove(f)
sheet = np.concatenate([np.concatenate(tiles[r * 2:r * 2 + 2], axis=1) for r in (2, 1, 0)], axis=0)
out = bpy.data.images.new('sheet', W * 2, H * 3); out.pixels = sheet.ravel(); out.filepath_raw = dst; out.file_format = 'PNG'; out.save()
tri = sum(len(p.vertices) - 2 for o in sc.objects if o.type == 'MESH' and not o.hide_render and o.name != 'Plane' for p in o.data.polygons)
print('REVIEW', dst, 'size', [round(x, 2) for x in hi - lo], 'visible_tris', tri)
