"""All cars on one picture: blender -b --factory-startup --python blender/lineup.py -- out.png front|rear|side [ids]"""
import bpy, sys, os, glob, math
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]; out, view = a[0], a[1]; D = 'public/models/cars'; ids = a[2].split(',') if len(a) > 2 else 'miraz emberline brawler noirette kite boreal nordhaus rifter regent piko mochi strato aureon stellar zenith blanc obsidian raijin venomtail suzaku heide arroyo hibana volta'.split()
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; cols = min(6, len(ids)); dx, dy = (3.1, 7.2) if view != 'side' else (5.6, 3.2); ang = {'front': math.radians(-38), 'rear': math.radians(180 - 38), 'side': math.radians(90)}[view]
for i, id in enumerate(ids):
    f = os.path.join(D, id + '.glb')
    if not os.path.exists(f): continue
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f); new = [o for o in bpy.data.objects if o not in before]
    root = bpy.data.objects.new('r' + id, None); sc.collection.objects.link(root)
    for o in new:
        if o.parent is None: o.parent = root
        if o.name.startswith('wheel_') and o.type == 'EMPTY':
            bpy.ops.mesh.primitive_cylinder_add(radius=.34, depth=.25, rotation=(0, math.pi / 2, 0)); w = bpy.context.object; w.parent = o; w.data.materials.append(bpy.data.materials.get('tyre') or bpy.data.materials.new('tyre')); w.data.materials[0].diffuse_color = (.02, .02, .02, 1)
    root.location = ((i % cols) * 5.4, -(i // cols) * 6.5, 0) if view != 'side' else ((i % cols) * 5.6, -(i // cols) * 9, 0); root.rotation_euler.z = math.pi + ang if view == 'front' else math.pi + ang if view == 'rear' else -math.pi / 2
rows = (len(ids) + cols - 1) // cols; c = Vector(((cols - 1) * 2.7, -(rows - 1) * 3.25 if view != 'side' else -(rows - 1) * 4.5, .5))
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = cols * 5.6; tilt = math.radians(24); cam.location = c + Vector((0, -60 * math.cos(tilt), 60 * math.sin(tilt))); cam.rotation_euler = (math.radians(90) - tilt, 0, 0); cam.data.clip_end = 300
bpy.ops.mesh.primitive_plane_add(size=300, location=(0, 0, 0)); g = bpy.data.materials.new('g'); g.use_nodes = True; g.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.12, .13, .15, 1); bpy.context.object.data.materials.append(g)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .6, .8, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .7
s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.data.energy = 3; s.data.angle = .15; s.rotation_euler = (.7, .35, 0); sc.collection.objects.link(s)
sc.render.engine = 'CYCLES'; sc.cycles.samples = 40; sc.cycles.use_denoising = True; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices(); sc.cycles.device = 'GPU'
for d in pr.devices: d.use = d.type != 'CPU'
sc.render.resolution_x = 2400; sc.render.resolution_y = int(2400 * (rows * 6.5 * math.sin(tilt) + 2.6) / (cols * 5.6)); sc.render.filepath = os.path.abspath(out); bpy.ops.render.render(write_still=True)
