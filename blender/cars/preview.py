"""Pictures of finished cars in a studio:  blender -b --factory-startup --python blender/cars/preview.py -- out.jpg [--views f34,r34,side] [--w 800] [--color r,g,b] a.glb b.glb ..."""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from kit import LOOK
A = sys.argv[sys.argv.index('--') + 1:]; out = A.pop(0); opt = dict(views='f34,r34,side', w='800', color='', wheels='split5', dark='', spp='40', rows='')
while A and A[0].startswith('--'): k = A.pop(0)[2:]; opt[k] = A.pop(0)
W = int(opt['w']); H = W * 9 // 16; VIEWS = dict(f34=((4.2, 6.6, 1.35), 55), r34=((4.4, -6.4, 1.55), 55), side=((9.5, 0, .55), 64), front=((0, 9.2, .5), 72), rear=((0, -9.2, .6), 72), top=((3.2, 3.4, 6.5), 55), low=((3.1, 5.0, .25), 50), nose=((1.9, 4.2, .55), 62), tail=((1.9, -4.2, .7), 62), cab=((3.0, 1.0, 1.2), 62), in_=((1.4, .9, 1.35), 30), hood=((1.6, 3.4, 2.2), 62))
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
def mat(n):
    b = n.split('.')[0]; m = bpy.data.materials.get('M_' + b)
    if m: return m
    c, r, me = LOOK.get(b, LOOK['trim']); m = bpy.data.materials.new('M_' + b); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']
    if b == 'paint' and opt['color']: c = tuple(float(v) for v in opt['color'].split(','))
    p.inputs['Base Color'].default_value = (*c, 1); p.inputs['Roughness'].default_value = r; p.inputs['Metallic'].default_value = me
    if b == 'paint': p.inputs['Coat Weight'].default_value = 1; p.inputs['Coat Roughness'].default_value = .02
    if b.startswith('light'): p.inputs['Emission Color'].default_value = (*c, 1); p.inputs['Emission Strength'].default_value = dict(light_head=5, light_drl=3, light_tail=1.6).get(b, .25)
    if b in ('glass', 'glass_light'):
        t = m.node_tree; mix = t.nodes.new('ShaderNodeMixShader'); tr = t.nodes.new('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value = (.22, .24, .25, 1) if b == 'glass' else (.9, .9, .9, 1); mix.inputs[0].default_value = .30 if b == 'glass' else .10; p.inputs['Base Color'].default_value = (0, 0, 0, 1); p.inputs['Specular IOR Level'].default_value = .9; o = t.nodes['Material Output']; t.links.new(tr.outputs[0], mix.inputs[1]); t.links.new(p.outputs[0], mix.inputs[2]); t.links.new(mix.outputs[0], o.inputs[0])
    return m
def load(path):
    a = set(sc.objects); bpy.ops.import_scene.gltf(filepath=os.path.abspath(path)); return [o for o in sc.objects if o not in a]
def dress(obs):
    for o in obs:
        if o.type == 'MESH':
            for s in o.material_slots: s.material = mat(s.material.name)
rims = load(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/models/wheels.glb')); dress(rims); src = {o.name: o for o in rims}
for o in rims: o.hide_render = True
bpy.ops.mesh.primitive_plane_add(size=80); fl = bpy.context.object; m = bpy.data.materials.new('floor'); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (.035, .036, .04, 1); p.inputs['Roughness'].default_value = .22; fl.data.materials.append(m)
def area(loc, sx, sy, power, col):
    l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y, l.energy, l.color = sx, sy, power, col; o = bpy.data.objects.new('a', l); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector((0, 0, .6)) - o.location).to_track_quat('-Z', 'Y').to_euler()
k = .25 if opt['dark'] else 1
area((0, 0, 4.4), 1.3, 7, 420 * k, (1, .98, .95)); area((4.8, .5, 2.4), .7, 7, 260 * k, (.85, .92, 1)); area((-4.8, 0, 2.4), .7, 7, 200 * k, (1, .9, .8)); area((1, 7.5, 2.4), 6, .7, 240 * k, (1, 1, 1)); area((-1, -7.5, 2.4), 6, .7, 240 * k, (1, .95, .9))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.10, .11, .13, 1); w.node_tree.nodes['Background'].inputs[1].default_value = k
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
sc.render.engine = 'CYCLES'; sc.cycles.samples = int(opt['spp']); sc.cycles.use_denoising = True
try:
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for d in pr.devices: d.use = d.type != 'CPU'
    sc.cycles.device = 'GPU'
except Exception as e: print('CPU', e)
sc.view_settings.view_transform = 'AgX'; sc.render.resolution_x, sc.render.resolution_y = W, H; sc.render.image_settings.file_format = 'PNG'; sc.render.use_persistent_data = True
views = opt['views'].split(','); rows = []
for path in A:
    obs = load(path); dress(obs); by = {o.name.split('.')[0]: o for o in obs}; ex = by['body_rear']; new = []
    for k in ('FR', 'FL', 'RR', 'RL'):
        e = by.get('wheel_' + k); f = k[0] == 'F'; r, wd = ex['wheelRadius' + k[0]], ex['wheelWidth' + k[0]]; L = k[1] == 'L'
        for n in ('tire', 'rim_' + opt['wheels'], 'disc', 'caliper'):
            s = src.get(n)
            if s is None: continue
            for c in [s, *s.children_recursive]:
                if c.type != 'MESH': continue
                o = c.copy(); sc.collection.objects.link(o); o.parent = None; o.hide_render = False; from mathutils import Matrix; o.matrix_world = Matrix.Translation(e.matrix_world.translation) @ Matrix.Rotation(math.pi if L else 0, 4, 'Z') @ Matrix.Diagonal((wd / .36, r * 2, r * 2, 1)) @ c.matrix_world; new.append(o)
    row = []
    for v in views:
        p, lens = VIEWS[v]; mid = Vector((0, (ex['front'] + ex['rear']) / 2 if 'front' in ex else 0, .55)); cam.location = mid + Vector(p); cam.location.z = max(.12, cam.location.z); cam.data.lens = lens; cam.rotation_euler = (mid - cam.location).to_track_quat('-Z', 'Y').to_euler()
        if v == 'in_': cam.location = mid + Vector((.95, .35, .62)); cam.rotation_euler = (mid + Vector((-.2, -.1, .1)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        f = os.path.abspath(out) + '.t.png'; sc.render.filepath = f; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(f); row.append(np.array(im.pixels[:], np.float32).reshape(H, W, 4)); bpy.data.images.remove(im); os.remove(f)
    rows.append(np.concatenate(row, 1))
    for o in obs + new: bpy.data.objects.remove(o)
n = int(opt['rows'] or 1)
if n > 1: rows = [np.concatenate(rows[i:i + n] + [np.zeros_like(rows[0])] * (n - len(rows[i:i + n])), 1) for i in range(0, len(rows), n)]
S = np.concatenate(rows[::-1], 0); im = bpy.data.images.new('s', S.shape[1], S.shape[0]); im.pixels = S.ravel(); sc.render.image_settings.file_format = 'JPEG'; im.filepath_raw = os.path.abspath(out); im.file_format = 'JPEG'; im.save(); print('PICTURE', out)
