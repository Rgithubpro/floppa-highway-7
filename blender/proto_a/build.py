"""blender -b --factory-startup --python blender/proto_a/build.py -- <id> [out.glb]      builds specs/<id>.py"""
import sys, os, time, importlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
from carlib import *
import parts as pt


def build(S, path):
    t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); geo = Geo(); B = Body(S, geo); R = B.R
    row = lambda v: R[v] if isinstance(v, str) else v
    pts = lambda L, ch: [(p[0], row(p[1]) if isinstance(p[1], str) else (R[p[1][0]] + p[1][1] if isinstance(p[1], tuple) else p[1]), *p[2:]) for p in L] if ch == 'screen' else L
    lamps, grilles = [], []
    for st in S['stamps']:
        st = dict(st); reg, ch = st.pop('region'), st.pop('chart'); poly = outline(pts(st.pop('pts'), ch), st.pop('seg', 5)); g = st.pop('grille', None); l = st.pop('lamp', None); rows = st.pop('rows', None); rows = [R[r] for r in rows] if rows else None
        gr = st.pop('grow', 0)
        if gr: poly = grow(poly, gr, .13 if ch == 'dlo' else 1.) if ch != 'screen' else grow(poly, gr / .13, 1.6)
        if g is not None: grilles.append((reg, dict(g, chart=ch, poly=poly))); st['open'] = True
        if l is not None: lamps.append((reg, dict(l, chart=ch, poly=poly))); st['open'] = True
        B.stamp(reg, ch, poly, st.pop('over', None), st.pop('any', False), rows, **st)
    t1 = time.time(); B.finish()
    E = {}
    for n, g in grilles: pt.grille(B, n, g)
    for n, l in lamps: E.setdefault('head' if l.get('front', True) else 'tail', pt.lamp(B, n, l))
    for h in S.get('handles', ()): pt.handle(B, h)
    for h in S.get('recesses', ()): pt.recess(B, **h)
    for h in S.get('strips', ()): pt.strip(B, **h)
    for h in S.get('sheets', ()): pt.sheet(B, **h)
    for m in S.get('mirrors', ()): pt.mirror(B, m)
    ex = S.get('exhausts', ())
    for e in ex: pt.tailpipe(B, e)
    if 'fins' in S: pt.fins(B, S['fins'])
    if 'wipers' in S: pt.wipers(B, S['wipers'])
    for f in S.get('extra', ()): f(B, pt)
    pt.liners(B); pt.floor(B); pt.cabin(B, S['cabin']); E['pF'] = pt.plate(B, 'front', S['plates'][0], node='body_front'); E['pR'] = pt.plate(B, 'rear', S['plates'][1])
    obs = geo.build(None); lo, hi = np.min([np.array(o.bound_box).min(0) for o in obs.values()], 0), np.max([np.array(o.bound_box).max(0) for o in obs.values()], 0)
    def empty(n, p): o = bpy.data.objects.new(n, None); o.location = [float(q) for q in p]; bpy.context.scene.collection.objects.link(o)
    for e, k, r, w in (('a', 'F', S['rf'], S['wf']), ('b', 'R', S['rr'], S['wr'])):
        A = B.cage.arch[e]; x = A['x'] - S.get('poke', .012) - w / 2; empty('wheel_%sR' % k, (x, A['y'], r)); empty('wheel_%sL' % k, (-x, A['y'], r))
    for k in ('head', 'tail'): empty(k + '_R', E[k]); empty(k + '_L', E[k] * [-1, 1, 1])
    n = 0
    for e in ex:
        for s in ((1, -1) if e['at'][0] > .02 else (1,)): n += 1; empty('exhaust_%d' % n, (e['at'][0] * s, e['y'], e['at'][1]))
    c = S['cabin']; sy, sz = c['seat']; cy, cz = c['base']; empty('cam_hood', (0, cy + .25, B.at('top', 0, cy + .25)[0][2] + .16)); empty('cam_cockpit', (c.get('sx', .36), sy + .0, c['eye'])); empty('plate_F', E['pF']); empty('plate_R', E['pR'])
    br = obs['body_rear']
    for k, v in dict(wheelRadiusF=S['rf'], wheelRadiusR=S['rr'], wheelWidthF=S['wf'], wheelWidthR=S['wr'], length=hi[1] - lo[1], width=2 * max(v[0] for v in B.V), height=hi[2], wheelbase=S['wb']).items(): br[k] = round(float(v), 4)
    tri = {k: sum(len(p.vertices) - 2 for p in o.data.polygons) for k, o in obs.items()}
    for o in obs.values(): m = o.modifiers.new('t', 'TRIANGULATE'); m.keep_custom_normals = True
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True, export_yup=True, export_extras=True, export_texcoords=False, export_animations=False, export_cameras=False, export_lights=False)
    print('BUILT', S['id'], 'tris', sum(tri.values()), tri, 'LWH', np.round(hi - lo, 3), 'KB', os.path.getsize(path) // 1024, 'surface+stamps %.1fs total %.1fs' % (t1 - t0, time.time() - t0)); return B


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]; S = importlib.import_module('specs.' + a[0]).SPEC
    build(S, os.path.abspath(a[1]) if len(a) > 1 else os.path.abspath(os.path.join(HERE, '../../shots/proto_a', a[0] + '.glb')))
