"""Close-ups. blender -b --factory-startup --python blender/proto_a/shot.py -- in.glb out.png "x,y,z>tx,ty,tz,lens" ... [--w 900] [--clay] [--strip]"""
import bpy, sys, math, os
import numpy as np
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]; src, dst = a[0], os.path.abspath(a[1]); W = int(a[a.index('--w') + 1]) if '--w' in a else 900; cams = [c for c in a[2:] if '>' in c]; H = W * 9 // 16
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.abspath(src)); sc = bpy.context.scene
for o in sc.objects:
    if o.name.startswith(('kit_', 'spoiler_', 'hood_vent', 'roof_box')) and '--all' not in a: o.hide_render = True
def mat(n, c, m, r, e=0):
    x = bpy.data.materials.new(n); x.use_nodes = True; b = x.node_tree.nodes['Principled BSDF'].inputs; b['Base Color'].default_value = (*c, 1); b['Metallic'].default_value = m; b['Roughness'].default_value = r
    if e: b['Emission Color'].default_value = (*c, 1); b['Emission Strength'].default_value = e
    return x
if '--clay' in a:
    for m in bpy.data.materials:
        if m.name in ('paint', 'paint2'): b = m.node_tree.nodes['Principled BSDF'].inputs; b['Base Color'].default_value = (.5, .5, .5, 1); b['Roughness'].default_value = .5; b['Coat Weight'].default_value = 0; b['Metallic'].default_value = 0
rub, rim, dk = mat('st_r', (.012,) * 3, 0, .7), mat('st_m', (.55, .55, .57), 1, .25), mat('st_d', (.02,) * 3, .5, .5); br = sc.objects['body_rear']
for o in list(sc.objects):
    if o.name.startswith('wheel_'):
        k = o.name[6]; r, w = br['wheelRadius' + k], br['wheelWidth' + k]; p = o.matrix_world.translation; s = 1 if p.x > 0 else -1; q = (0, math.pi / 2, 0)
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=w, vertices=96, location=p, rotation=q); t = bpy.context.object; t.data.materials.append(rub); m = t.modifiers.new('b', 'BEVEL'); m.width = .03; m.segments = 5; bpy.ops.object.shade_smooth()
        bpy.ops.mesh.primitive_cylinder_add(radius=r * .76, depth=w + .004, vertices=64, location=p, rotation=q); bpy.context.object.data.materials.append(dk)
        for i in range(10):
            an = i * math.tau / 10; bpy.ops.mesh.primitive_cube_add(size=1, location=p + Vector((s * w * .5, math.sin(an) * r * .38, math.cos(an) * r * .38)), rotation=(-an, 0, 0)); bpy.context.object.scale = (.03, .035, r * .74); bpy.context.object.data.materials.append(rim)
bpy.ops.mesh.primitive_plane_add(size=60); bpy.context.object.data.materials.append(mat('fl', (.02, .021, .025), 0, .22))
def area(loc, sx, sy, pw, col):
    l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sy; l.energy = pw; l.color = col; o = bpy.data.objects.new('a', l); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector((0, 0, .6)) - o.location).to_track_quat('-Z', 'Y').to_euler()
if '--strip' in a:
    for y in range(-9, 10, 3): area((0, y, 4.5), 7, .25, 130, (1, .85, .7) if y % 2 else (.8, .9, 1))
else: area((0, 0, 4.2), 1.2, 7, 380, (1, .97, .92)); area((4.5, 1.5, 2.2), .5, 6, 220, (.75, .85, 1)); area((-4.5, 0, 2.4), .5, 6, 220, (1, .8, .6)); area((1.5, 7, 2.5), 5, .5, 160, (1, 1, 1)); area((-1.5, -7, 2.5), 5, .5, 160, (1, .75, .6))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.05, .06, .08, 1)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.clip_start = .02
sc.render.engine = 'CYCLES'; sc.cycles.samples = 40; sc.cycles.use_denoising = True
pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
for d in pr.devices: d.use = d.type != 'CPU'
sc.cycles.device = 'GPU'; sc.view_settings.view_transform = 'AgX'; sc.render.resolution_x, sc.render.resolution_y = W, H; T = []
for i, c in enumerate(cams):
    p, t = c.split('>'); p = Vector([float(v) for v in p.split(',')]); t = [float(v) for v in t.split(',')]; cam.location = p; cam.data.lens = t[3] if len(t) > 3 else 50; cam.rotation_euler = (Vector(t[:3]) - p).to_track_quat('-Z', 'Y').to_euler()
    f = dst + f'.{i}.png'; sc.render.filepath = f; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(f); T.append(np.array(im.pixels[:], dtype=np.float32).reshape(H, W, 4)); os.remove(f)
if len(T) % 2: T.append(np.zeros_like(T[0]))
n = len(T) // 2; S = np.concatenate([np.concatenate(T[i * 2:i * 2 + 2], 1) for i in range(n - 1, -1, -1)], 0); o = bpy.data.images.new('s', W * 2, H * n); o.pixels = S.ravel(); o.filepath_raw = dst; o.file_format = 'PNG'; o.save()
