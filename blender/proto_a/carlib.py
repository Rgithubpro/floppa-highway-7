"""Car library: declarative spec -> finished car.  See README at the bottom of this docstring.

  spec --subd.Cage--> quad cage --Catmull-Clark--> smooth half body with exact normals
       --Body.stamp()--> every shut line, window, lamp and grille is an outline cut into the smooth surface (it never bends it)
       --Body.finish()--> each seam becomes a real gap (inset edge + flange); hard creases get a 3 mm rounded strip;
                          window / lamp / grille regions become flush glass, housings and recesses
       --details--> lamps, grilles, mirrors, cabin, floor, liners, exhausts, placed through the same charts
       --Geo--> mirrored, welded, exported with the node and material names of docs/ASSETS.md
CHARTS (2D spaces in which outlines are written)
  side (y, z)   front (x, z)   rear (x, z)   top (x, y)
  wrapF / wrapR (metres along the bumper from the centre line, z)      unrolled nose / tail: lamps that wrap round the corner
  dlo (y, column 0 belt .. 3 cant)      screen (column 3 cant .. 6 centre, station)      follow the rails of the glasshouse
"""
import bpy, bmesh, json, os, time
import numpy as np
from math import *
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from subd import Cage, surface, subd_shape, RAILS, COLS

MATS = {  # base colour, metallic, roughness, extras
    'paint': ((.35, .012, .016), .35, .28, dict(coat=1)), 'paint2': ((.012, .012, .014), .2, .22, dict(coat=1)), 'trim': ((.013, .013, .014), 0, .42, {}), 'carbon': ((.02, .02, .022), .2, .3, dict(coat=1)),
    'chrome': ((.75, .76, .78), 1, .1, {}), 'grille': ((.012, .012, .013), .1, .38, {}), 'glass': ((.006, .008, .01), 0, .03, dict(alpha=.62)), 'glass_light': ((.75, .78, .8), 0, .02, dict(alpha=.13)),
    'light_head': ((.95, .97, 1), 0, .15, dict(emit=2.5)), 'light_drl': ((.95, .97, 1), 0, .2, dict(emit=5)), 'light_tail': ((1, .012, .012), 0, .25, dict(emit=2.2)), 'light_brake': ((.6, .008, .01), 0, .2, dict(emit=.35)),
    'light_reverse': ((.7, .7, .72), 0, .2, {}), 'light_ind_L': ((.9, .3, .02), 0, .2, dict(emit=.2)), 'light_ind_R': ((.9, .3, .02), 0, .2, dict(emit=.2)), 'rubber': ((.012, .012, .012), 0, .7, {}),
    'interior': ((.022, .022, .024), 0, .7, {}), 'interior2': ((.16, .05, .03), 0, .55, {}), 'plate': ((.75, .76, .74), 0, .4, {}), 'metal': ((.55, .55, .57), 1, .22, {}), 'gap': ((.003, .003, .003), 0, .9, {})}
V3 = lambda *a: np.array(a, float)
unit = lambda v: v / max(np.linalg.norm(v), 1e-12)


# ---------------------------------------------------------------- 2D outlines
def outline(pts, seg=5):
    """[(a, b[, r])] -> polygon; r (0..1) rounds the corner, as a share of the shorter neighbouring edge."""
    n = len(pts); out = []
    for i in range(n):
        p = pts[i]; r = p[2] if len(p) > 2 else 0; c = np.array(p[:2], float)
        if r <= 0: out.append(c); continue
        a, b = np.array(pts[i - 1][:2], float) - c, np.array(pts[(i + 1) % n][:2], float) - c; la, lb = np.hypot(*a), np.hypot(*b); d = min(la, lb) * min(r, 1) * .5; p0, p1 = c + a / la * d, c + b / lb * d
        for k in range(seg + 1): t = k / seg; out.append(p0 * (1 - t) ** 2 + c * 2 * t * (1 - t) + p1 * t * t)
    q = [out[0]]
    for p in out[1:]:
        if np.hypot(*(p - q[-1])) > 1e-5: q.append(p)
    if np.hypot(*(q[0] - q[-1])) < 1e-5: q.pop()
    return np.array(q)


def grow(poly, d, sy=1.):
    """Offset a polygon outwards by d (mitred). sy: scale of the second axis relative to metres."""
    P = np.array(poly) * [1, sy]; n = len(P); area = sum(P[i - 1][0] * P[i][1] - P[i][0] * P[i - 1][1] for i in range(n)); s = 1 if area > 0 else -1; out = []
    for i in range(n):
        a, b = unit(P[i] - P[i - 1]), unit(P[(i + 1) % n] - P[i]); na, nb = V3(a[1], -a[0], 0)[:2] * s, V3(b[1], -b[0], 0)[:2] * s; m = na + nb; k = max(m @ m / 2, .35); out.append(P[i] + m / k * d)
    return np.array(out) / [1, sy]


def inside(poly, x, y):
    c = False; n = len(poly); j = n - 1
    for i in range(n):
        xi, yi = poly[i]; xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi: c = not c
        j = i
    return c


def clip_line(poly, p, d):
    """Parameter intervals of the line p + t d inside the polygon."""
    t = []; n = len(poly); nn = (-d[1], d[0])
    for i in range(n):
        a, b = poly[i - 1] - p, poly[i] - p; u, v = a @ nn, b @ nn
        if (u > 0) != (v > 0): q = a + (b - a) * u / (u - v); t.append(q @ d)
    t.sort(); return list(zip(t[::2], t[1::2]))


# ---------------------------------------------------------------- mesh collector
class Geo:
    def __init__(s): s.parts = []        # (node, mat, V, polys, corner normals or None, mirror)
    def add(s, node, mat, V, F, N=None, mirror=True, angle=38):
        if len(F): s.parts.append((node, mat, np.asarray(V, float), [list(f) for f in F], N, mirror, angle))

    @staticmethod
    def smooth(V, F, angle):
        fn = []; adj = {}
        for i, f in enumerate(F):
            n = np.zeros(3)
            for a, b in zip(f, f[1:] + f[:1]): n += np.cross(V[a], V[b])
            fn.append(n)
            for v in f: adj.setdefault(v, []).append(i)
        U = [unit(n) for n in fn]; c = cos(radians(angle)); return [[unit(sum((fn[j] for j in adj[v] if U[j] @ U[i] > c), np.zeros(3))) for v in f] for i, f in enumerate(F)]

    def build(s, root):
        nodes = {}
        for node, mat, V, F, N, mir, ang in s.parts:
            if N is None: N = s.smooth(V, F, ang)
            d = nodes.setdefault(node, dict(V=[], F=[], N=[], M=[], mats=[]))
            for side in ((1, -1) if mir else (1,)):
                m = mat if side == 1 else mat.replace('light_ind_R', 'light_ind_L')
                if m not in d['mats']: d['mats'].append(m)
                o = len(d['V']); d['V'] += (V * [side, 1, 1]).tolist(); mi = d['mats'].index(m)
                for f, n in zip(F, N):
                    n = [np.asarray(q) * [side, 1, 1] for q in n]
                    d['F'].append([o + i for i in (f if side == 1 else f[::-1])]); d['N'].append(n if side == 1 else n[::-1]); d['M'].append(mi)
        obs = {}
        for node, d in nodes.items():
            me = bpy.data.meshes.new(node); me.from_pydata(d['V'], [], d['F']); me.polygons.foreach_set('material_index', d['M']); me.polygons.foreach_set('use_smooth', [True] * len(d['F']))
            for m in d['mats']: me.materials.append(material(m))
            me.normals_split_custom_set([tuple(n) for f in d['N'] for n in f]); ob = bpy.data.objects.new(node, me); bpy.context.scene.collection.objects.link(ob); obs[node] = ob
        return obs


def material(name):
    m = bpy.data.materials.get(name)
    if m: return m
    c, metal, rough, x = MATS[name]; m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; I = b.inputs
    I['Base Color'].default_value = (*c, 1); I['Metallic'].default_value = metal; I['Roughness'].default_value = rough
    if 'coat' in x: I['Coat Weight'].default_value = 1; I['Coat Roughness'].default_value = .03
    if 'alpha' in x: I['Alpha'].default_value = x['alpha']; m.surface_render_method = 'BLENDED'
    if 'emit' in x: I['Emission Color'].default_value = (*c, 1); I['Emission Strength'].default_value = x['emit']
    return m


# ---------------------------------------------------------------- generic solids
def frame(d, up=(0, 0, 1)):
    d = unit(np.asarray(d, float)); r = np.cross(d, up)
    if np.linalg.norm(r) < 1e-3: r = np.cross(d, (0, 1, 0))
    r = unit(r); return r, np.cross(r, d), d


def revolve(profile, c, d, seg=24, sx=1., sy=1., up=(0, 0, 1)):
    """profile [(radius, height along d)]; first point outside, last point towards the axis = surface facing +d."""
    r, u, d = frame(d, up); V = []; F = []; c = np.asarray(c, float)
    for rad, h in profile:
        for k in range(seg): a = tau * k / seg; V.append(c + d * h + r * rad * cos(a) * sx + u * rad * sin(a) * sy)
    n = len(profile)
    for i in range(n - 1):
        for k in range(seg): a, b = i * seg + k, i * seg + (k + 1) % seg; F.append([a, b, b + seg, a + seg])
    if profile[-1][0] < 1e-5: F = F[:-seg] + [[(n - 2) * seg + k, (n - 2) * seg + (k + 1) % seg, (n - 1) * seg] for k in range(seg)]
    return V, F


def sweep(path, N, w, h, closed=False, rnd=.3):
    """Beam along path: width w across (in the surface), height h along the normals N; chamfered top edges; end caps."""
    P = [np.asarray(p, float) for p in path]; n = len(P); V = []; F = []; prof = [(-.5, 0), (.5, 0), (.5, 1 - rnd), (.5 - rnd * h / max(w, 1e-6) if h < w else .2, 1), (-.5 + rnd * h / max(w, 1e-6) if h < w else -.2, 1), (-.5, 1 - rnd)]
    for i in range(n):
        a = P[i - 1] if (i or closed) else P[i]; b = P[(i + 1) % n] if (i < n - 1 or closed) else P[i]; t = unit(b - a); m = unit(np.asarray(N[i], float)); s = unit(np.cross(t, m)); k = 1.
        if (0 < i < n - 1) or closed: q = unit(P[i] - P[i - 1]); k = 1 / max(abs(q @ t), .5)
        V += [P[i] + s * x * w * k + m * y * h for x, y in prof]
    q = 6; m = n if closed else n - 1
    for i in range(m):
        j = (i + 1) % n
        for k in range(q): l = (k + 1) % q; F.append([i * q + k, j * q + k, j * q + l, i * q + l])
    if not closed: F += [list(range(q)), [(n - 1) * q + k for k in range(q)][::-1]]
    return V, F


def box(c, s, shape=None, level=2, crease=0):
    """Rounded solid: a 2x2x2 box cage, optionally re-shaped by shape(x, y, z in -1..1), subdivided."""
    idx = {}; V = []; F = []
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            for k in (-1, 0, 1):
                if max(abs(i), abs(j), abs(k)) == 1: idx[i, j, k] = len(V); p = shape(i, j, k) if shape else (i, j, k); V.append(np.asarray(c) + np.asarray(p) * np.asarray(s) / 2)
    for ax in range(3):
        for sg in (-1, 1):
            for a in (-1, 0):
                for b in (-1, 0):
                    q = [];
                    for da, db in ((0, 0), (1, 0), (1, 1), (0, 1)): t = [0, 0, 0]; t[ax] = sg; t[(ax + 1) % 3] = a + da; t[(ax + 2) % 3] = b + db; q.append(idx[tuple(t)])
                    F.append(q if sg > 0 else q[::-1])
    E = {}
    if crease:
        for f in F:
            for a, b in zip(f, f[1:] + f[:1]):
                va, vb = [k for k, v in idx.items() if v in (a, b)]
                if sum(1 for q in range(3) if va[q] == vb[q] and abs(va[q]) == 1) >= 2: E[tuple(sorted((a, b)))] = crease
    V, F = subd_shape(V, F, E, level); return V, [list(map(int, f)) for f in F]


# ---------------------------------------------------------------- the body
class Body:
    def __init__(s, S, geo):
        s.S, s.geo = S, geo; s.cage = C = Cage(S); V, A, F, N, hard, cls = surface(C, S.get('levels', 2)); s.R = C.R; s.half = C.total / 2
        # one bmesh vertex per (vertex, smooth side of a crease)
        bm = s.bm = bmesh.new(); L = bm.verts.layers.float_vector; s.lp, s.ln, s.la, s.lb = L.new('pos'), L.new('nrm'), L.new('a'), L.new('b'); s.lr, s.lt = bm.faces.layers.int.new('reg'), bm.faces.layers.int.new('tag')
        vs = {}; s.names = ['side']; s.props = {'side': dict(mat='paint', node='body_rear')}; s.clean = []
        for f in range(len(F)):
            q = []
            for k in range(4):
                key = (int(cls[f, k])); v = vs.get(key)
                if v is None: i = F[f, k]; v = bm.verts.new(V[i]); v[s.lp] = V[i]; v[s.ln] = N[f, k]; v[s.la] = A[i, :3]; v[s.lb] = (A[i, 3], 0, 0); vs[key] = v
                q.append(v)
            bm.faces.new(q)
        bm.normal_update(); bm.faces.ensure_lookup_table()
        s.V, s.A, s.F, s.N = V, A, F, N; s.fc = V[F].mean(1); s.fn = unit_rows(N.mean(1)); s.fa = A[F].mean(1); s.bvh = {}

    # charts -------------------------------------------------------------
    def chart(s, name):
        T = s.cage.total; nr = s.cage.nr
        fmap = {'side': lambda p, a, v: (p[1], p[2]), 'front': lambda p, a, v: (p[0], p[2]), 'rear': lambda p, a, v: (p[0], p[2]), 'top': lambda p, a, v: (p[0], p[1]), 'wrapF': lambda p, a, v: (a[0], p[2]), 'wrapR': lambda p, a, v: (T - a[0], p[2]),
                'dlo': lambda p, a, v: (p[1], v - 5 if v > 5 else (v - 5) * 1.0), 'screen': lambda p, a, v: (a[2], a[1])}[name]
        ok = {'side': lambda c, n, a: n[0] > .12, 'front': lambda c, n, a: n[1] > .08 and c[1] > 0, 'rear': lambda c, n, a: n[1] < -.08 and c[1] < 0, 'top': lambda c, n, a: n[2] > .15 and a[3] > 4, 'wrapF': lambda c, n, a: c[1] > 0 and a[3] < 5.02, 'wrapR': lambda c, n, a: c[1] < 0 and a[3] < 5.02,
              'dlo': lambda c, n, a: a[3] > 4 and n[0] > .05, 'screen': lambda c, n, a: a[3] > 7.5}[name]
        return fmap, ok

    def at(s, name, x, y, depth=0.):
        """Point and normal on the clean surface under chart coordinates."""
        if name not in s.bvh:
            fmap, ok = s.chart(name); W = [(*fmap(p, a, a[3]), 0) for p, a in zip(s.V, s.A)]; ids = [i for i in range(len(s.F)) if ok(s.fc[i], s.fn[i], s.fa[i])]
            tri = [(i, t) for i in ids for t in ((0, 1, 2), (0, 2, 3))]; s.bvh[name] = (BVHTree.FromPolygons(W, [[int(s.F[i][k]) for k in t] for i, t in tri]), tri, W)
        tree, tri, W = s.bvh[name]; o = Vector((abs(x), y, 0)) if name not in ('side', 'dlo') else Vector((x, y, 0)); hits = []
        z = Vector((0, 0, 1)); h = tree.ray_cast(o - z, z)
        near = tree.find_nearest(o); q = h[2] if h[2] is not None else near[2]; w = o if h[2] is not None else near[0]
        i, t = tri[q]; a, b, c = [np.array(W[int(s.F[i][k])][:2]) for k in t]; M = np.array([b - a, c - a]).T
        try: u, v = np.linalg.solve(M, np.array([w.x, w.y]) - a)
        except np.linalg.LinAlgError: u = v = 1 / 3
        u, v = min(max(u, 0), 1), min(max(v, 0), 1); k = (1 - u - v, u, v); P = sum(k[j] * s.V[int(s.F[i][t[j]])] for j in range(3)); N = unit(sum(k[j] * s.N[i, t[j]] for j in range(3)))
        if x < 0 and name not in ('side', 'dlo'): P, N = P * [-1, 1, 1], N * [-1, 1, 1]
        return P - N * depth, N

    # stamps -------------------------------------------------------------
    def stamp(s, region, chart, poly, over=None, any_facing=False, rows=None, **props):
        """Cut the outline into the surface and give the faces inside it to `region`."""
        bm = s.bm; fmap, ok = s.chart(chart); lp, ln, la, lb, lt, lr = s.lp, s.ln, s.la, s.lb, s.lt, s.lr
        if region not in s.names: s.names.append(region); s.props[region] = dict(mat='paint', node='body_rear')
        s.props[region].update(props); rid = s.names.index(region); P = np.asarray(poly, float); lo, hi = P.min(0) - 1e-3, P.max(0) + 1e-3
        for v in bm.verts: v.co = (*fmap(v[lp], v[la], v[lb].x), 0)
        cand = 0; ov = {s.names.index(o) for o in over if o in s.names} if over else None
        for f in bm.faces:
            f[lt] = 0; xs = [v.co.x for v in f.verts]; ys = [v.co.y for v in f.verts]
            if max(xs) < lo[0] or min(xs) > hi[0] or max(ys) < lo[1] or min(ys) > hi[1]: continue
            if ov is not None and f[lr] not in ov: continue
            n = len(f.verts); c = sum((v[lp] for v in f.verts), Vector()) / n; a = sum((v[la] for v in f.verts), Vector()) / n; pv = sum(v[lb].x for v in f.verts) / n; m = sum((v[ln] for v in f.verts), Vector()) / n
            if rows and not (rows[0] <= a[1] <= rows[1]): continue
            if any_facing or ok(c, m, (a[0], a[1], a[2], pv)): f[lt] = 1; cand += 1
        n = len(P); tagged = [f for f in bm.faces if f[lt] == 1]
        for i in range(n):
            a, b = P[i], P[(i + 1) % n]; d = b - a; L = np.hypot(*d)
            if L < 1e-7: continue
            d = d / L; m = (-d[1], d[0]); geom = []
            for f in tagged:
                sd = [(v.co.x - a[0]) * m[0] + (v.co.y - a[1]) * m[1] for v in f.verts]
                if max(sd) < 1e-6 or min(sd) > -1e-6: continue
                td = [(v.co.x - a[0]) * d[0] + (v.co.y - a[1]) * d[1] for v in f.verts]
                if max(td) < -1e-4 or min(td) > L + 1e-4: continue
                geom.append(f)
            if not geom: continue
            es = {e for f in geom for e in f.edges}; vs = {v for f in geom for v in f.verts}; before = len(bm.faces)
            r = bmesh.ops.bisect_plane(bm, geom=geom + list(es) + list(vs), dist=S_EPS, plane_co=(a[0], a[1], 0), plane_no=(m[0], m[1], 0))
            seen = set(geom)
            for g in r['geom']:
                if isinstance(g, bmesh.types.BMFace) and g not in seen: g[lt] = 1; tagged.append(g); seen.add(g)
        got = 0
        for f in bm.faces:
            if f[lt] != 1: continue
            c = f.calc_center_median()
            if inside(P, c.x, c.y): f[lr] = rid; got += 1
        if not got: print('  ! stamp', region, 'is empty; candidates', cand)
        return got

    # seams --------------------------------------------------------------
    def finish(s):
        """Resolve all region borders and creases into geometry; returns {region: Patch}."""
        bm = s.bm; lp, ln, lr = s.lp, s.ln, s.lr; bm.verts.index_update(); nv = len(bm.verts); P = np.array([v[lp] for v in bm.verts]); N = np.array([v[ln] for v in bm.verts]); P[np.abs(P[:, 0]) < 2e-6, 0] = 0
        kd = KDTree(nv)
        for i, p in enumerate(P): kd.insert(p, i)
        kd.balance(); pid = [-1] * nv
        for i in range(nv):
            if pid[i] < 0:
                for _, j, _ in kd.find_range(P[i], 3e-5):
                    if pid[j] < 0: pid[j] = i
        F = [[v.index for v in f.verts] for f in bm.faces]; reg = [f[lr] for f in bm.faces]; uses = {}
        # drop vertices that collapse on their neighbour
        G = []
        for f in F: g = [v for k, v in enumerate(f) if pid[v] != pid[f[k - 1]]]; G.append(g)
        keep = [i for i, g in enumerate(G) if len(g) > 2]; F = [G[i] for i in keep]; reg = [reg[i] for i in keep]; off = np.cumsum([0] + [len(f) for f in F]).tolist(); par = list(range(off[-1]))
        def find(i):
            while par[i] != i: par[i] = par[par[i]]; i = par[i]
            return i
        for i, f in enumerate(F):
            for k in range(len(f)): a, b = pid[f[k]], pid[f[(k + 1) % len(f)]]; uses.setdefault((a, b) if a < b else (b, a), []).append((i, k))
        seams = []; free = []
        for e, u in uses.items():
            if len(u) == 2:
                (i, k), (j, l) = u; fi, fj = F[i], F[j]; k1, l1 = (k + 1) % len(fi), (l + 1) % len(fj)
                same = fi[k] == fj[l1] and fi[k1] == fj[l]
                if reg[i] == reg[j] and same: par[find(off[i] + k)] = find(off[j] + l1); par[find(off[i] + k1)] = find(off[j] + l); continue
                seams.append((u[0], u[1]))
            else: free += [(q, None) for q in u]
        cid = {}; NP, NN, corner = [], [], []
        for i, f in enumerate(F):
            c = []
            for k, v in enumerate(f):
                r = find(off[i] + k)
                if r not in cid: cid[r] = len(NP); NP.append(P[v]); NN.append(N[v])
                c.append(cid[r])
            corner.append(c)
        NP, NN = np.array(NP), np.array(NN); NN[NP[:, 0] == 0, 0] = 0; NN /= np.maximum(np.linalg.norm(NN, axis=1), 1e-9)[:, None]
        cons = {}
        def seam_type(i, j):
            a, b = s.names[reg[i]], s.names[reg[j]]
            if a == b: return ('crease', .0016)
            pa, pb = s.props[a], s.props[b]; w = min(pa.get('gap', .0019), pb.get('gap', .0019)); return ('gap', w)
        def side(i, k, w):
            c = corner[i]; a, b = c[k], c[(k + 1) % len(c)]; t = NP[b] - NP[a]; m = np.cross(NN[a] + NN[b], t); m = unit(m)
            for v in (a, b): cons.setdefault(v, []).append((m, w, np.linalg.norm(t)))
            return a, b, m
        rec = []
        for (i, k), (j, l) in seams: ty = seam_type(i, j); rec.append((ty, i, j, side(i, k, ty[1]), side(j, l, ty[1])))
        for (i, k), _ in free:
            c = corner[i]; a, b = c[k], c[(k + 1) % len(c)]; side(i, k, 0.); rec.append((('free', 0), i, None, (a, b, None), None))
        D = np.zeros_like(NP)
        for v, L in cons.items():
            A = np.array([m for m, w, l in L]); b = np.array([w for m, w, l in L]); n = NN[v]; A = A - np.outer(A @ n, n); d = np.linalg.lstsq(A, b, rcond=.15)[0]; q = np.linalg.norm(d); mx = max(b) * 2.6
            D[v] = d * (mx / q if q > mx else 1)
        s.P0 = NP.copy(); NP = NP + D; NP[s.P0[:, 0] == 0, 0] = 0; s.NP, s.NN = NP, NN; geo = s.geo; pat = {}
        for i, c in enumerate(corner): pat.setdefault(s.names[reg[i]], dict(F=[], E=[]))['F'].append(c)
        # crease strips and gap flanges
        acc = {}
        def quad(node, mat, pts, nrm): d = acc.setdefault((node, mat), ([], [], [])); o = len(d[0]); d[0].extend(pts); d[1].append([o, o + 1, o + 2, o + 3]); d[2].append(nrm)
        for ty, i, j, A, B in rec:
            ra = s.names[reg[i]]
            if ty[0] == 'crease':
                p = s.props[ra]; a, b, _ = A; c, d, _ = B; quad(p['node'], p['mat'], [NP[a], NP[d], NP[c], NP[b]], [NN[a], NN[d], NN[c], NN[b]]); continue
            for q, (r, X, o) in enumerate(((i, A, j), (j, B, i))):
                if X is None: continue
                nm = s.names[reg[r]]; pat[nm]['E'].append((X[0], X[1]))
                if ty[0] != 'gap' or s.props[nm].get('open'): continue
                a, b, m = X; p = s.props[nm]; dp = p.get('flange', .012); other = s.props[s.names[reg[o]]]
                if other.get('open'): dp = other.get('lip', .010); mat = p['mat']
                else: mat = 'gap'
                a1, b1 = NP[a] - NN[a] * dp, NP[b] - NN[b] * dp; quad(p['node'], mat, [NP[b], NP[a], a1, b1], [-m] * 4)
                if q == 0 and not other.get('open'): e = m * ty[1] * 3; quad(p['node'], 'gap', [b1, a1, a1 - e, b1 - e], [NN[b], NN[a], NN[a], NN[b]])
        for (node, mat), (V, Q, NQ) in acc.items(): geo.add(node, mat, V, Q, NQ)
        for nm, d in pat.items():
            p = s.props[nm]
            if p.get('open'): continue
            geo.add(p['node'], p['mat'], *compact(NP - NN * p.get('sink', 0.), d['F'], NN))
        s.pat = pat; return pat


S_EPS = 4e-4
def unit_rows(a): return a / np.maximum(np.linalg.norm(a, axis=1), 1e-12)[:, None]
def compact(V, F, N=None):
    m = {}; F2 = [[m.setdefault(v, len(m)) for v in f] for f in F]; idx = list(m); W = V[idx]
    return (W, F2, [[N[v] for v in f] for f in F]) if N is not None else (W, F2)
