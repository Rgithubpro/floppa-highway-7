"""Builds public/models/wheels.glb (tyre, disc, caliper and ten rims). Also the geometry kit that traffic.py uses.
blender -b --factory-startup --python blender/wheels.py -- [out.glb]
Unit wheel: tyre radius 0.5 m, width 0.36 m, axle along X, outer face at +X. The caliper sits behind the axle (-Y).
Every surface is a function; triangles are only samples of it and the normals come from the function, so highlights stay smooth."""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

TAU = math.tau
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---------------------------------------------------------------- kit: mesh builder
MATS = {  # colour, metallic, roughness, emission
    'rubber': ((.016, .016, .017), 0, .72, 0), 'rim': ((.42, .43, .45), 1, .26, 0), 'rim_lip': ((.78, .79, .81), 1, .12, 0),
    'disc': ((.46, .45, .44), 1, .30, 0), 'caliper': ((.62, .02, .015), 0, .28, 0), 'metal': ((.60, .61, .63), 1, .24, 0),
    'paint': ((.42, .44, .47), .55, .28, 0), 'trim': ((.014, .014, .015), 0, .48, 0), 'glass': ((.010, .012, .014), 0, .04, 0),
    'light_head': ((1, .96, .88), 0, .2, 3.0), 'light_tail': ((.75, .010, .008), 0, .16, .5), 'light_brake': ((.95, .02, .012), 0, .16, 1.0),
    'light_ind_L': ((1, .30, .02), 0, .2, .25), 'light_ind_R': ((1, .30, .02), 0, .2, .25),
    'cargo': ((.72, .73, .74), .1, .42, 0), 'plate': ((.86, .87, .84), 0, .4, 0)}


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


class Builder:
    """Collects triangles with a normal per corner. Winding follows the normals, so no face can be inside out."""
    def __init__(self):
        self.P, self.N, self.M, self.xf = [], [], [], None

    def tris(self, p, n, f, mat):
        f = np.asarray(f, int).reshape(-1, 3)
        if not len(f): return
        P, N = np.asarray(p, float)[f], unit(np.asarray(n, float))[f]
        if self.xf is not None: P, N, mat = self.xf(P, N, mat)
        g = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
        ok = np.linalg.norm(g, axis=1) > 1e-11
        P, N, g = P[ok], N[ok], g[ok]
        bad = (g * N.sum(1)).sum(1) < 0
        P[bad], N[bad] = P[bad][:, ::-1], N[bad][:, ::-1]
        self.P.append(P); self.N.append(N); self.M += [mat] * len(P)

    def count(self):
        return len(self.M)

    def quads(self, A, B, mat, closed=False, angle=38, hint=None, na=None, nb=None):
        """Strip between two rows of points. hint: wanted direction per segment. na/nb: given normals of the rows."""
        A, B = np.asarray(A, float), np.asarray(B, float); n = len(A); m = n if closed else n - 1
        i = np.arange(m); j = (i + 1) % n
        fn = np.cross(A[j] - A[i], B[i] - A[i]) + np.cross(B[i] - B[j], A[j] - B[j]); ln = np.linalg.norm(fn, axis=1)
        fn = unit(fn)
        if hint is not None: fn = fn * np.where((fn * hint).sum(1) < 0, -1, 1)[:, None]
        c = math.cos(math.radians(angle)); wt = np.linalg.norm(A[j] - A[i], axis=1) + np.linalg.norm(B[j] - B[i], axis=1) + 1e-9   # wide faces stay flat, bevels carry the bend
        def corner(k, other):
            r = fn[k] * wt[k][:, None]
            valid = np.ones(m, bool)
            if not closed: valid = (other >= 0) & (other < m)
            o = other % m
            use = valid & ((fn[k] * fn[o]).sum(1) > c) & (ln[o] > 1e-10)
            r[use] += (fn[o] * wt[o][:, None])[use]; return unit(r)
        nl, nr = corner(i, i - 1), corner(i, i + 1)
        p = np.concatenate([A[i], A[j], B[j], B[i]])
        nn = np.concatenate([na[i] if na is not None else nl, na[j] if na is not None else nr, nb[j] if nb is not None else nr, nb[i] if nb is not None else nl])
        f = np.concatenate([np.stack([i, i + m, i + 2 * m], 1), np.stack([i, i + 2 * m, i + 3 * m], 1)])
        self.tris(p, nn, f, mat)

    def lathe(self, prof, seg, mat, origin=(0, 0, 0), a0=0, a1=TAU, angle=32, axis='x', inside=False, mats=None):
        """Profile of (x, r) points turned about an axis. Normal is to the left of the profile direction unless inside."""
        pr = np.asarray(prof, float); d = np.diff(pr, axis=0); nn = unit(np.stack([-d[:, 1], d[:, 0]], 1))
        if inside: nn = -nn
        c = math.cos(math.radians(angle)); closed = abs(a1 - a0 - TAU) < 1e-6
        a = np.linspace(a0, a1, seg + 1); ca, sa = np.cos(a), np.sin(a); o = np.asarray(origin, float)
        def ring(x, r, nx, nr):
            if axis == 'x': return np.stack([np.full_like(a, x), r * ca, r * sa], 1) + o, np.stack([np.full_like(a, nx), nr * ca, nr * sa], 1)
            if axis == 'z': return np.stack([r * ca, r * sa, np.full_like(a, x)], 1) + o, np.stack([nr * ca, nr * sa, np.full_like(a, nx)], 1)
            return np.stack([r * sa, np.full_like(a, x), r * ca], 1) + o, np.stack([nr * sa, np.full_like(a, nx), nr * ca], 1)
        wt = np.hypot(d[:, 0], d[:, 1])
        for k in range(len(d)):
            if np.hypot(*d[k]) < 1e-9: continue
            n0 = nn[k] * wt[k] + (nn[k - 1] * wt[k - 1] if k > 0 and nn[k] @ nn[k - 1] > c else 0); n1 = nn[k] * wt[k] + (nn[k + 1] * wt[k + 1] if k < len(d) - 1 and nn[k] @ nn[k + 1] > c else 0)
            p0, m0 = ring(*pr[k], *unit(n0)); p1, m1 = ring(*pr[k + 1], *unit(n1))
            i = np.arange(seg); m = seg + 1
            f = np.concatenate([np.stack([i, i + 1, i + 1 + m], 1), np.stack([i, i + 1 + m, i + m], 1)])
            self.tris(np.concatenate([p0, p1]), np.concatenate([m0, m1]), f, mats[k] if mats else mat)

    def box(self, c, size, mat, bevel=0., faces='xXyYzZ', rot=None, taper=None):
        """Box with chamfered, softly shaded edges. faces lists the drawn sides (small letter = minus side)."""
        c, h = np.asarray(c, float), np.asarray(size, float) / 2; b = min(bevel, h.min() * .9)
        R = np.eye(3) if rot is None else np.asarray(rot, float)
        def tp(p):
            if taper is not None: p = p * np.stack([1 + (taper - 1) * (p[:, 2] / h[2] * .5 + .5)] * 2 + [np.ones(len(p))], 1)
            return p @ R.T + c
        for ax in range(3):
            for s, nm in ((-1, 'xyz'[ax]), (1, 'XYZ'[ax])):
                if nm not in faces: continue
                u, v = [k for k in range(3) if k != ax]; p = np.zeros((4, 3)); p[:, ax] = s * h[ax]
                p[:, u] = np.array([-1, 1, 1, -1]) * (h[u] - b); p[:, v] = np.array([-1, -1, 1, 1]) * (h[v] - b)
                n = np.zeros((4, 3)); n[:, ax] = s; self.tris(tp(p), n @ R.T, [(0, 1, 2), (0, 2, 3)], mat)
        if b <= 0: return
        for ax in range(3):
            u, v = [k for k in range(3) if k != ax]
            for su in (-1, 1):
                for sv in (-1, 1):
                    nu, nv = ('xyz' if su < 0 else 'XYZ')[u], ('xyz' if sv < 0 else 'XYZ')[v]
                    if nu not in faces or nv not in faces: continue
                    p = np.zeros((4, 3)); n = np.zeros((4, 3)); p[:, ax] = np.array([-1, 1, 1, -1]) * (h[ax] - b)
                    p[:2, u], p[:2, v] = su * h[u], sv * (h[v] - b); p[2:, u], p[2:, v] = su * (h[u] - b), sv * h[v]
                    n[:2, u] = su; n[2:, v] = sv; self.tris(tp(p), n @ R.T, [(0, 1, 2), (0, 2, 3)], mat)
        if all(k in faces for k in 'xXyYzZ'):
            for sx in (-1, 1):
                for sy in (-1, 1):
                    for sz in (-1, 1):
                        s = np.array([sx, sy, sz]); p = np.tile(s * (h - b), (3, 1)); n = np.zeros((3, 3))
                        for k in range(3): p[k, k] = s[k] * h[k]; n[k, k] = s[k]
                        self.tris(tp(p), n @ R.T, [(0, 1, 2)], mat)

    def tube(self, path, r, mat, seg=8, caps=True, up=(0, 0, 1)):
        path = np.asarray(path, float); r = np.broadcast_to(np.asarray(r, float), (len(path),)); T = unit(np.gradient(path, axis=0))
        u = unit(np.cross(T, np.asarray(up, float) + np.array([1e-3, 2e-3, 0]))); w = np.cross(T, u); a = np.arange(seg) * TAU / seg
        rings = [path[i] + r[i] * (np.cos(a)[:, None] * u[i] + np.sin(a)[:, None] * w[i]) for i in range(len(path))]
        ns = [np.cos(a)[:, None] * u[i] + np.sin(a)[:, None] * w[i] for i in range(len(path))]
        for i in range(len(path) - 1): self.quads(rings[i], rings[i + 1], mat, closed=True, hint=ns[i], na=ns[i], nb=ns[i + 1])
        if caps:
            for i, s in ((0, -1), (-1, 1)): self.tris(rings[i], np.tile(s * T[i], (seg, 1)), [(0, k, k + 1) for k in range(1, seg - 1)], mat)

    def object(self, name, props=None):
        P = np.concatenate(self.P).reshape(-1, 3); N = np.concatenate(self.N).reshape(-1, 3)
        key = np.round(P * 2e5).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
        f = inv.reshape(-1, 3); ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
        _, uq = np.unique(np.sort(f, axis=1), axis=0, return_index=True); keep = np.zeros(len(f), bool); keep[uq] = True; ok &= keep
        names = sorted(set(self.M)); mi = np.array([names.index(m) for m in self.M])[ok]
        me = bpy.data.meshes.new(name); me.from_pydata(P[first].tolist(), [], f[ok].tolist())
        for m in names: me.materials.append(material(m))
        me.polygons.foreach_set('material_index', mi); me.polygons.foreach_set('use_smooth', np.ones(len(mi), bool)); me.update()
        me.normals_split_custom_set(N.reshape(-1, 3, 3)[ok].reshape(-1, 3).tolist())
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        for k, v in (props or {}).items(): o[k] = v
        return o, len(mi)


def material(name):
    m = bpy.data.materials.get(name)
    if m: return m
    c, me, ro, em = MATS[name]; m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Metallic'].default_value = me; b.inputs['Roughness'].default_value = ro
    if name == 'paint': b.inputs['Coat Weight'].default_value = 1; b.inputs['Coat Roughness'].default_value = .04
    if em: b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = em
    m.use_backface_culling = True
    return m


# ---------------------------------------------------------------- kit: 2D helpers
def inside(p, poly):
    x, y = p[:, 0], p[:, 1]; r = np.zeros(len(p), bool); a, b = poly, np.roll(poly, -1, 0)
    for (x0, y0), (x1, y1) in zip(a, b):
        if y0 == y1: continue
        c = (y0 > y) != (y1 > y); r ^= c & (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0)
    return r


def dist(p, a, b):
    """Smallest distance from points p to segments a-b."""
    d = b - a; l = np.maximum((d * d).sum(1), 1e-18); r = np.full(len(p), 1e9)
    for k in range(len(a)):
        t = np.clip(((p - a[k]) @ d[k]) / l[k], 0, 1); q = p - a[k] - t[:, None] * d[k]; r = np.minimum(r, np.hypot(q[:, 0], q[:, 1]))
    return r


def area2(l):
    n = np.roll(l, -1, 0); return (l[:, 0] * n[:, 1] - n[:, 0] * l[:, 1]).sum()


def ccw(l):
    l = np.asarray(l, float); return l if area2(l) > 0 else l[::-1]


def offset(loop, d):
    """Moves a counter-clockwise loop outwards by d (mitred)."""
    e = unit(np.roll(loop, -1, 0) - loop); n = np.stack([e[:, 1], -e[:, 0]], 1); p = np.roll(n, 1, 0); m = n + p
    return loop + d * m / np.maximum((m * n).sum(1, keepdims=True), .35)


def fillet(pts, r, n=4):
    """Polygon with rounded corners; r is one radius or one per corner."""
    p = np.asarray(pts, float); k = len(p); r = np.broadcast_to(np.asarray(r, float), (k,)); out = []
    for i in range(k):
        a, b, c = p[i - 1], p[i], p[(i + 1) % k]; u, w = a - b, c - b; lu, lw = np.hypot(*u), np.hypot(*w); u, w = u / lu, w / lw
        an = math.acos(np.clip(u @ w, -1, 1)); t = r[i] / max(math.tan(an / 2), 1e-6); t = min(t, .48 * lu, .48 * lw)
        if r[i] <= 0 or n < 1 or an > 3.1: out.append(b); continue
        q0, q2 = b + u * t, b + w * t; rr = t * math.tan(an / 2); cen = b + unit(u + w) * rr / math.sin(an / 2)
        a0 = math.atan2(*(q0 - cen)[::-1]); a1 = math.atan2(*(q2 - cen)[::-1]); da = (a1 - a0 + math.pi) % TAU - math.pi
        out += [cen + rr * np.array([math.cos(a0 + da * j / n), math.sin(a0 + da * j / n)]) for j in range(n + 1)]
    return np.array(out)


def densify(loop, step, closed=True):
    loop = np.asarray(loop, float); out = []; m = len(loop)
    for i in range(m if closed else m - 1):
        a, b = loop[i], loop[(i + 1) % m]; k = max(1, int(math.ceil(np.hypot(*(b - a)) / step - 1e-6)))
        out += [a + (b - a) * j / k for j in range(k)]
    if not closed: out.append(loop[-1])
    return np.array(out)


def resample(p, n, closed=False):
    if closed: p = np.concatenate([p, p[:1]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]); t = np.linspace(0, s[-1], n + 1 if closed else n)
    if closed: t = t[:-1]
    return np.stack([np.interp(t, s, p[:, k]) for k in range(p.shape[1])], 1)


def soft_loop(pts, sigma, m, bias=1.6):
    """Closed loop with its corners rounded by a blur of width sigma, resampled to m points, denser where it bends."""
    n = 720; p = ccw(resample(np.asarray(pts, float), n, True)); L = np.linalg.norm(np.roll(p, -1, 0) - p, axis=1).sum()
    k = np.minimum(np.arange(n), n - np.arange(n)) * L / n; g = np.exp(-.5 * (k / sigma) ** 2); g /= g.sum()
    q = np.stack([np.fft.irfft(np.fft.rfft(p[:, i]) * np.fft.rfft(g), n) for i in range(2)], 1)
    e = np.roll(q, -1, 0) - q; a = np.arctan2(e[:, 1], e[:, 0]); tu = np.abs((np.roll(a, -1) - a + math.pi) % TAU - math.pi)
    w = np.linalg.norm(e, axis=1) / L + bias * tu / TAU; c = np.concatenate([[0], np.cumsum(w)]); t = np.arange(m) * c[-1] / m
    qq = np.concatenate([q, q[:1]]); return np.stack([np.interp(t, c, qq[:, i]) for i in range(2)], 1)


def polar(pts, step=.02):
    """(r, degrees) corners, joined by lines that are straight in polar space (so equal r gives an arc)."""
    p = np.asarray(pts, float); out = []
    for i in range(len(p)):
        a, b = p[i], p[(i + 1) % len(p)]; l = math.hypot(b[0] - a[0], math.radians(b[1] - a[1]) * (a[0] + b[0]) / 2); k = max(2, int(l / step))
        out += [a + (b - a) * j / k for j in range(k)]
    out = np.array(out); t = np.radians(out[:, 1]); return np.stack([out[:, 0] * np.cos(t), out[:, 0] * np.sin(t)], 1)


def circle(c, r, n, a0=0.):
    a = a0 + np.arange(n) * TAU / n; return np.stack([c[0] + r * np.cos(a), c[1] + r * np.sin(a)], 1)


def turn(l, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a); return l @ np.array([[c, s], [-s, c]])


class Curve:
    """Smooth function through knots: monotone interpolation, then a blur."""
    def __init__(s, knots, blur=.03, n=900):
        k = np.asarray(knots, float); k = k[np.argsort(k[:, 0])]; x, y = k[:, 0], k[:, 1]; pad = 4 * blur + .05
        h = np.diff(x); d = np.diff(y) / h; m = np.zeros(len(x)); m[0], m[-1] = d[0], d[-1]
        for i in range(1, len(x) - 1):
            if d[i - 1] * d[i] > 0: w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
        g = np.linspace(x[0] - pad, x[-1] + pad, n); i = np.clip(np.searchsorted(x, g) - 1, 0, len(x) - 2); t = (g - x[i]) / h[i]
        v = (2 * t**3 - 3 * t**2 + 1) * y[i] + (t**3 - 2 * t**2 + t) * h[i] * m[i] + (3 * t**2 - 2 * t**3) * y[i + 1] + (t**3 - t**2) * h[i] * m[i + 1]
        lo, hi = g < x[0], g > x[-1]; v[lo] = y[0] + m[0] * (g[lo] - x[0]); v[hi] = y[-1] + m[-1] * (g[hi] - x[-1]); s.dx = g[1] - g[0]
        r = int(3.5 * blur / s.dx)
        if r > 0:
            kk = np.exp(-.5 * (np.arange(-r, r + 1) * s.dx / blur) ** 2); kk /= kk.sum(); e = np.arange(1, r + 1)
            v = np.convolve(np.concatenate([(v[0] - (v[1] - v[0]) * e)[::-1], v, v[-1] + (v[-1] - v[-2]) * e]), kk, 'valid')
        s.g, s.v = g, v

    def __call__(s, x):
        return cubic(s.g[0], s.dx, s.v, np.asarray(x, float))


def cubic(x0, dx, v, x):
    """Catmull-Rom lookup in a uniform table, straight outside it."""
    n = len(v); f = (x - x0) / dx; i = np.clip(np.floor(f).astype(int), 0, n - 2); t = f - i
    a, b, c, d = v[np.maximum(i - 1, 0)], v[i], v[i + 1], v[np.minimum(i + 2, n - 1)]; tc = np.clip(t, 0, 1)
    r = b + .5 * tc * (c - a + tc * (2 * a - 5 * b + 4 * c - d + tc * (3 * (b - c) + d - a)))
    return r + (t - tc) * (c - b)


# ---------------------------------------------------------------- kit: surfaces
class Surf:
    """A surface given by a function (u, v) -> xyz with numeric normals. sgn is chosen so that the normal points outwards."""
    def __init__(s, fn, sgn=1, h=2e-4):
        s.fn, s.sgn, s.h = fn, sgn, h

    def nor(s, uv):
        u, v = uv[:, 0], uv[:, 1]; h = s.h
        n = unit(np.cross(s.fn(u + h, v) - s.fn(u - h, v), s.fn(u, v + h) - s.fn(u, v - h)) * s.sgn); return n

    def pos(s, uv, off=0.):
        p = s.fn(uv[:, 0], uv[:, 1]); return p - off * s.nor(uv) if off else p


class F:
    """Part cut into a surface: loop (u, v), depth (below 0 = raised), material of floor and wall, own parts in the floor."""
    def __init__(s, loop, depth=.005, mat='trim', wall='trim', shrink=0., feats=(), grid=None, floor=True, gaps=()):
        s.loop = ccw(loop); s.depth, s.mat, s.wall, s.shrink, s.feats, s.grid, s.floor, s.gaps = depth, mat, wall, shrink, feats, grid, floor, gaps

    def clipped(s, clip):
        """The part between two values of u: used for parts that cross the centre line of a mirrored body."""
        l = s.loop
        if clip is None or (l[:, 0].min() >= clip[0] and l[:, 0].max() <= clip[1]): return s
        for c, sg in ((clip[0], 1), (clip[1], -1)):
            out = []
            for i in range(len(l)):
                a, b = l[i], l[(i + 1) % len(l)]; da, db = sg * (a[0] - c), sg * (b[0] - c)
                if da >= 0: out.append(a)
                if da * db < 0: q = a + (b - a) * da / (da - db); q[0] = c; out.append(q)
            l = np.array(out)
            if len(l) < 3: break
        r = F.__new__(F); r.__dict__.update(s.__dict__); r.loop = l; return r


class Gap:
    """Panel gap along an open line in (u, v)."""
    def __init__(s, line, w=.007, depth=.006, mat='trim'):
        l = np.asarray(line, float); t = unit(np.gradient(l, axis=0)); n = np.stack([-t[:, 1], t[:, 0]], 1) * w / 2
        s.c, s.l, s.r, s.depth, s.mat = l, l + n, l - n, depth, mat
        s.loop = ccw(np.concatenate([l[:1], s.l[1:-1], l[-1:], s.r[1:-1][::-1]]))


def surf(B, S, bound, mat, feats=(), gaps=(), grid=None, rows=(), off=0., matfn=None, near=.012, near_b=None, clip=None):
    feats = [f for f in (f.clipped(clip) for f in feats) if len(f.loop) > 2]; bound = ccw(bound); holes = [f.loop for f in feats] + [g.loop for g in gaps]; pts, edges, n = [], [], 0
    for l in [bound] + holes:
        k = len(l); pts.append(l); edges += [(n + i, n + (i + 1) % k) for i in range(k)]; n += k
    if os.environ.get('CHECK'):
        for i, a in enumerate(holes):
            for j, b in enumerate(holes):
                if i != j and inside(a, b).any(): print('OVERLAP', i, j, S.pos(a[inside(a, b)][:1]).round(2).tolist())
            if clip is None and not inside(a, bound).all() or clip is not None and not inside(a[(a[:, 0] > clip[0] + 1e-6) & (a[:, 0] < clip[1] - 1e-6)], bound).all(): q = a[~inside(a, bound)]; print('OUTSIDE', i, S.pos(q[:1]).round(3).tolist(), 'of', S.pos(a.mean(0)[None]).round(2).tolist())
    A = np.concatenate(pts); E = np.array(edges); sa, sb = A[E[:, 0]], A[E[:, 1]]; nb = len(bound)
    def free(p, m=1.):
        ok = inside(p, bound)
        for l in holes: ok &= ~inside(p, l)
        ok &= dist(p, sa[:nb], sb[:nb]) > (near_b if near_b is not None else near) * m
        if len(holes): ok &= dist(p, sa[nb:], sb[nb:]) > near * m
        return ok
    if grid is not None and len(grid): g = np.asarray(grid, float); g = g[free(g)]; pts.append(g); n += len(g)
    for r in rows:
        r = np.asarray(r, float); ok = free(r); ids = np.full(len(r), -1); ids[ok] = n + np.arange(ok.sum()); pts.append(r[ok]); n += ok.sum()
        t = np.linspace(.1, .9, 7)[:, None, None]; mid = (r[:-1] * (1 - t) + r[1:] * t); good = free(mid.reshape(-1, 2), .4).reshape(7, -1).all(0)
        edges += [(ids[i], ids[i + 1]) for i in range(len(r) - 1) if ids[i] >= 0 and ids[i + 1] >= 0 and good[i]]
    A = np.concatenate(pts); c = A.mean(0)
    v, _, f, *_ = delaunay_2d_cdt([Vector(p - c) for p in A], [tuple(int(i) for i in e) for e in edges], [], 0, 1e-7, True)
    uv = np.array([tuple(p) for p in v]) + c; f = np.array([t for t in f if len(t) == 3])
    j = ((uv[:len(A)] - A) ** 2).sum(1) < 1e-10 if len(uv) >= len(A) else np.zeros(0, bool)
    if len(j): uv[:len(A)][j] = A[j]
    ce = uv[f].mean(1); ok = inside(ce, bound)
    for l in holes: ok &= ~inside(ce, l)
    f, ce = f[ok], ce[ok]; P, N = S.pos(uv, off), S.nor(uv)
    if matfn is None: B.tris(P, N, f, mat)
    else:
        ms = np.array(matfn(ce))
        for m in sorted(set(ms)): B.tris(P, N, f[ms == m], str(m))
    for g in gaps:
        a, b, m = S.pos(g.l, off), S.pos(g.r, off), S.pos(g.c, off + g.depth); e = S.pos(g.c, off); nn = S.nor(g.c)
        for q in (a, b, m): q[0], q[-1] = e[0], e[-1]
        B.quads(a, m, g.mat, na=nn, nb=nn); B.quads(m, b, g.mat, na=nn, nb=nn)
    for ft in feats:
        l0 = ft.loop; l1 = offset(l0, -ft.shrink) if ft.shrink else l0.copy()
        if clip is not None:
            for c in clip: l1[np.isclose(l0[:, 0], c), 0] = c
        if ft.wall and (ft.depth or ft.shrink):
            p0, p1 = S.pos(l0, off), S.pos(l1, off + ft.depth); nn = S.nor(l0); T = np.roll(p0, -1, 0) - p0
            hint = np.cross(nn, T) * (1 if ft.depth >= 0 else -1) * S.sgn
            if ft.shrink > abs(ft.depth) * .8: hint = nn + 0
            if clip is None: B.quads(p0, p1, ft.wall, closed=True, hint=hint)
            else:   # no wall along the centre line
                cut = [np.isclose(l0[:, 0], c) & np.isclose(np.roll(l0, -1, 0)[:, 0], c) for c in clip]; cut = cut[0] | cut[1]
                if not cut.any(): B.quads(p0, p1, ft.wall, closed=True, hint=hint)
                else:
                    k = (np.where(cut)[0][-1] + 1) % len(l0); i = (np.arange(len(l0) - cut.sum() + 1) + k) % len(l0); B.quads(p0[i], p1[i], ft.wall, hint=hint[i][:-1])
        if ft.floor: surf(B, S, l1, ft.mat, ft.feats, ft.gaps, ft.grid, (), off + ft.depth, near=near, clip=clip)


def export(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_normals=True,
                              export_texcoords=False, export_extras=True, export_animations=False, export_cameras=False, export_lights=False)
    print('WROTE', path, os.path.getsize(path) // 1024, 'kB')


# ================================================================ wheels
SEG = 96
R_FACE = .3665        # where the spokes meet the barrel


def rim_shell(B, xf, lip='rim_lip', step=.0, seg=SEG, bolts=0):
    """Barrel with flanges. xf: x of the spoke face at R_FACE; the outer lip steps down to it."""
    lipx = .171
    out = [(.146, .3965), (.160, .3985), (.1675, .3975), (lipx, .3935), (lipx, .3895), (.1685, .3862), (.1625, .3848), (.1585, .3842)]
    d = .1585 - xf
    if d > .03: out += [(.1575, .3785), (.1545, .3765), (xf + .016, .3735), (xf + .011, .3725), (xf + .010, .3690), (xf + .004, .3672)]
    else: out += [(.1575, .3775), (.1550, .3745), (max(xf + .006, .1500), .3735), (xf + .004, .3690)]
    # the walls are traversed from outside to inside; the visible side faces the axis
    B.lathe(out + [(xf - .002, R_FACE)], seg, lip, angle=50)
    B.lathe([(xf - .002, R_FACE), (xf - .03, .3600), (.055, .3560), (-.095, .3560), (-.128, .3630), (-.150, .3760), (-.166, .3800), (-.171, .3850), (-.171, .3935), (-.164, .3985), (-.146, .3965)], seg, 'rim', angle=40)
    B.lathe([(-.146, .3965), (-.120, .3860), (-.02, .3700), (.120, .3860), (.146, .3965)], 48, 'rim', angle=40)
    # valve: stem with a cap, on the barrel wall
    a = math.radians(9); c, s = math.cos(a), math.sin(a)
    B.tube([(xf - .040, .3585 * c, .3585 * s), (xf - .022, .346 * c, .346 * s), (xf + .006, .3400 * c, .3400 * s)], .0040, 'rubber', 8)
    B.tube([(xf + .004, .3405 * c, .3405 * s), (xf + .019, .3375 * c, .3375 * s)], .0050, 'metal', 8)
    if bolts:
        for i in range(bolts):
            t = (i + .5) * TAU / bolts; x = xf + .0100; r = .3575
            nut(B, x - .0065, r * math.cos(t), r * math.sin(t), .0046, .006, t, 'metal')


def nut(B, x, y, z, r, h, a0, mat, dome=True):
    a = a0 + np.arange(6) * TAU / 6; ring = lambda rr, xx: np.stack([np.full(6, xx), y + rr * np.cos(a), z + rr * np.sin(a)], 1)
    hint = np.stack([np.zeros(6), np.cos(a + TAU / 12), np.sin(a + TAU / 12)], 1)
    B.quads(ring(r, x), ring(r, x + h * .82), mat, closed=True, angle=5, hint=hint)
    B.quads(ring(r, x + h * .82), ring(r * .80, x + h), mat, closed=True, angle=5, hint=hint + [1, 0, 0])
    top = ring(r * .8, x + h); B.tris(top, np.tile([1., 0, 0], (6, 1)), [(0, i, i + 1) for i in range(1, 5)], mat)


def hub(B, f, lugs=5, pcd=.082, cap=.043, capx=None, mat='rim', a0=90):
    """Centre cap and lug nuts in their pockets."""
    x = capx if capx is not None else float(f(np.array([cap]))[0]) + .003
    B.lathe([(x + .0065, 0), (x + .0062, cap * .50), (x + .0045, cap * .66), (x + .0045, cap * .70), (x + .0062, cap * .76), (x + .0050, cap * .90), (x + .0015, cap * .97), (x - .012, cap)][::-1], 40, mat, angle=30, inside=False)
    for i in range(lugs):
        t = math.radians(a0) + i * TAU / lugs; r = pcd; nut(B, float(f(np.array([r]))[0]) - .024, r * math.cos(t), r * math.sin(t), .0135, .026, t, 'metal')


def plate(B, f, g, windows, bevel=.006, draft=.004, pockets=(), rout=R_FACE, cap=.043, lugs=5, pcd=.082, lugr=.0195, a0=90, mat='rim', face=None, nr=7, nout=SEG, back=True, wallmat=None, extra=()):
    """The wheel face: front surface x=f(r), back x=g(r), through windows with rounded edges, sunk pockets."""
    face = face or mat; wallmat = wallmat or mat
    Sf = Surf(lambda u, v: np.stack([f(np.hypot(u, v)), u, v], -1)); Sg = Surf(lambda u, v: np.stack([g(np.hypot(u, v)), u, v], -1), -1)
    W = [ccw(w) for w in windows]; top = [offset(w, bevel) for w in W]
    feats = [F(t, floor=False, wall=None) for t in top] + list(extra)
    for p, dp, sh in pockets: feats.append(F(p, dp, mat, mat, sh))
    for i in range(lugs):
        t = math.radians(a0) + i * TAU / lugs; feats.append(F(circle((pcd * math.cos(t), pcd * math.sin(t)), lugr, 14), .020, mat, mat, .002))
    feats.append(F(circle((0, 0), cap, 40), floor=False, wall=None))
    outer = circle((0, 0), rout, nout); grid = [circle((0, 0), r, max(24, int(nout * r / rout * .75)), .02 * k) for k, r in enumerate(np.linspace(cap + .012, rout - .018, nr))]
    surf(B, Sf, outer, face, feats, grid=np.concatenate(grid), near=.0075)
    for w, t in zip(W, top):
        nf = Sf.nor(t); e = unit(np.roll(w, -1, 0) - np.roll(w, 1, 0)); nw = np.stack([np.zeros(len(w)), -e[:, 1], e[:, 0]], 1)
        p0 = Sf.pos(t); mid = offset(w, bevel * .29); pm = Sf.pos(mid); pm[:, 0] -= bevel * .29; p1 = Sf.pos(w); p1[:, 0] -= bevel
        nm = unit(nf + nw); w2 = offset(w, -draft); p2 = Sg.pos(w2)
        hint = nw
        B.quads(p0, pm, mat, True, hint=nm, na=nf, nb=nm); B.quads(pm, p1, mat, True, hint=nm, na=nm, nb=nw)
        B.quads(p1, p2, wallmat, True, hint=hint, na=nw, nb=unit(nw + [.06, 0, 0]))
    if back:
        surf(B, Sg, circle((0, 0), rout, 48), mat, [F(offset(w, -draft), floor=False, wall=None) for w in W] + [F(circle((0, 0), cap, 20), floor=False, wall=None)],
             grid=np.concatenate([circle((0, 0), r, 24) for r in (.13, .18, .27)]), near=.012)


def rep(loop, n, a0=0.):
    return [turn(loop, a0 + i * 360 / n) for i in range(n)]


def dish(x_hub, x_mid, x_out, r_hub=.10):
    c = Curve([(0, x_hub), (r_hub, x_hub), (.20, x_mid), (.29, (x_mid + x_out) / 2 + (x_out - x_mid) * .12), (.3665, x_out), (.40, x_out + .002)], .018)
    return c


def back(f, t_out=.030, t_mid=.034):
    """Back of the spokes: mounting pad at the hub, clear of the caliper further out."""
    c = Curve([(0, .012), (.118, .012), (.150, .040), (.182, .0615), (.24, .064), (.30, .066), (.345, .072), (.40, .080)], .008)
    return lambda r: np.minimum(c(r), f(r) - .018)


def r_split5(B):
    f = dish(.064, .100, .146); g = back(f); rim_shell(B, .146)
    big = soft_loop(polar([(.128, 25.0), (.128, 47.0), (.215, 54.5), (.3565, 58.6), (.3565, 13.4), (.215, 17.5)]), .0095, 44)
    slim = soft_loop(polar([(.150, -1.6), (.150, 1.6), (.3565, 8.6), (.3565, -8.6)]), .0060, 32)
    A = 90
    w = rep(turn(big, -36), 5, A + 36) + rep(slim, 5, A)
    plate(B, f, g, w, bevel=.0065, a0=A + 36); hub(B, f, a0=A + 36)


def r_mesh(B):
    f = dish(.082, .108, .134); g = back(f); rim_shell(B, .134, bolts=30)
    n = 10; A = 90; w = []
    # cells of two crossing families of bars; each cell is shrunk by half a bar
    cells = [[(.136, 0), (.172, 18), (.222, 0), (.172, -18)], [(.172, 18), (.222, 36), (.283, 18), (.222, 0)], [(.222, 0), (.283, 18), (.352, 7.5), (.352, -7.5), (.283, -18)], [(.283, 18), (.362, 28.5), (.362, 7.5)]]
    for d, s, m in zip(cells, (.0040, .0045, .0050, .0045), (18, 20, 24, 18)):
        w += rep(soft_loop(offset(ccw(np.array([[r * math.cos(math.radians(a)), r * math.sin(math.radians(a))] for r, a in d])), -.0085), s, m), n, A)
    plate(B, f, g, w, bevel=.0040, draft=.002, a0=A + 18, nr=5); hub(B, f, a0=A + 18, cap=.046)


def r_turbine(B):
    f = dish(.086, .118, .149); g = back(f); rim_shell(B, .149); n = 18
    def bend(r): return 30 * ((r - .13) / .23) ** 1.25
    rs = np.linspace(.132, .3565, 9); wd = 360 / n; h = lambda r: wd / 2 - math.degrees(.0088 + .003 * (r - .13) / .23) / r
    L = [(r, bend(r) + h(r)) for r in rs]; R = [(r, bend(r) - h(r)) for r in rs[::-1]]
    w = rep(soft_loop(polar(R + L, .01), .0058, 30), n, 90)
    plate(B, f, g, w, bevel=.0055, draft=.002, a0=90); hub(B, f, a0=90, cap=.046)


def r_deep6(B):
    f = Curve([(0, .070), (.10, .070), (.145, .088), (.24, .092), (.33, .090), (.40, .090)], .012); g = back(f); rim_shell(B, .090); n = 6
    # wide flat spokes that flare into the barrel
    w = rep(soft_loop(polar([(.136, 17.5), (.136, 42.5), (.24, 47.5), (.325, 47.5), (.3565, 43.5), (.3565, 16.5), (.325, 12.5), (.24, 12.5)]), .010, 40), n, 90)
    pk = rep(soft_loop([(.168, -.0125), (.168, .0125), (.312, .0205), (.312, -.0205)], .006, 24), n, 90)
    plate(B, f, g, w, bevel=.0075, pockets=[(p, .0100, .0045) for p in pk], lugs=6, a0=90 + 30, pcd=.084); hub(B, f, 6, .084, a0=120)


def r_star(B):
    f = dish(.072, .106, .150); g = back(f); rim_shell(B, .150); n = 5
    w = rep(soft_loop(polar([(.134, 20), (.134, 52), (.170, 57.5), (.240, 60.0), (.3565, 62.5), (.3565, 9.5), (.240, 12.0), (.170, 14.5)]), .0105, 44), n, 90)
    pk = rep(soft_loop([(.176, -.0135), (.176, .0135), (.246, .0200), (.336, .0225), (.336, -.0225), (.246, -.0200)], .0065, 28), n, 90)
    plate(B, f, g, w, bevel=.0085, pockets=[(p, .010, .007) for p in pk], a0=126); hub(B, f, a0=126)


def r_monoblock(B):
    f = Curve([(0, .108), (.09, .108), (.15, .122), (.25, .142), (.33, .148), (.40, .146)], .022); g = back(f); rim_shell(B, .147); n = 5
    w = rep(soft_loop(polar([(.170, 27), (.170, 45), (.255, 55), (.335, 53), (.335, 19), (.255, 17)]), .017, 40), n, 90)
    plate(B, f, g, w, bevel=.013, draft=.006, a0=90, pcd=.080); hub(B, f, a0=90, cap=.045)


def r_wire(B):
    rim_shell(B, .128, seg=SEG); f = lambda r: np.full_like(r, .1)
    B.lathe([(.022, .125), (.030, .120), (.034, .074), (.046, .060), (.096, .050), (.104, .0535), (.112, .0535), (.116, .049), (.121, .040), (.128, .036), (.146, .031), (.152, .024), (.155, 0)], 48, 'rim', angle=34)
    B.lathe([(.022, .125), (.012, .125), (.012, .02)][::-1], 48, 'rim')
    def spoke(p, q):
        p, q = np.array(p), np.array(q); d = q - p
        B.tube([p, p + d * .5, q - d * .055, q], [.0036, .0033, .0033, .0036], 'metal', 6, caps=False); B.tube([q - d * .07, q - d * .005], [.0052, .0058], 'metal', 6)
    n = 18
    for i in range(n):
        for s in (-1, 1):
            a = i * TAU / n; b = a + s * math.radians(38); e = a + s * math.radians(27)
            r0, r1 = .052, .3585
            spoke((.103, r0 * math.cos(a), r0 * math.sin(a)), (.060 if s > 0 else .078, r1 * math.cos(e + .06), r1 * math.sin(e + .06)))   # outer cone
            a2 = a + math.pi / n; e2 = a2 + s * math.radians(24)
            spoke((.036, .072 * math.cos(a2), .072 * math.sin(a2)), (.104 if s > 0 else .118, .3605 * math.cos(e2), .3605 * math.sin(e2)))   # inner cone
    for i in range(3):    # wing nut
        t = math.radians(90) + i * TAU / 3; c, s = math.cos(t), math.sin(t); R = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
        B.box((.137, .044 * c, .044 * s), (.014, .050, .019), 'metal', .005, rot=R)


def r_aero(B):
    f = Curve([(0, .150), (.08, .150), (.16, .158), (.26, .160), (.33, .1555), (.40, .149)], .022); g0 = back(f); g = lambda r: np.maximum(g0(r), f(r) - .030); rim_shell(B, .153); n = 10
    w = rep(soft_loop(polar([(.236, -5.0), (.226, 7.0), (.318, 15.5), (.338, 13.5), (.338, -3.0)]), .0075, 26), n, 90)
    pk = rep(soft_loop(polar([(.112, -10), (.112, 8), (.206, 13.5), (.214, -8.0)]), .0065, 22), n, 90)
    plate(B, f, g, w, bevel=.0055, pockets=[(p, .0080, .007) for p in pk], lugs=0, cap=.052); hub(B, f, 0, cap=.052)
    B.lathe([(.012, .13), (.050, .13), (.100, .14), (.126, .2)], 48, 'rim')


def r_retro8(B):
    f = Curve([(0, .094), (.10, .094), (.16, .104), (.27, .100), (.34, .110), (.40, .114)], .014); g = back(f); rim_shell(B, .112); n = 8
    w = rep(soft_loop(polar([(.142, 13.0), (.142, 32.0), (.25, 35.2), (.330, 35.8), (.330, 9.2), (.25, 9.8)]), .0105, 34), n, 90)
    pk = rep(soft_loop([(.150, -.0105), (.150, .0105), (.318, .0135), (.318, -.0135)], .0055, 22), n, 90)
    plate(B, f, g, w, bevel=.0075, pockets=[(p, .013, .0045) for p in pk], lugs=4, pcd=.080, a0=90 + 22.5); hub(B, f, 4, .080, a0=112.5, cap=.046)


def r_forged10(B):
    f = dish(.058, .092, .148, .095); g = back(f); rim_shell(B, .148); n = 10
    w = rep(soft_loop(polar([(.130, 9.2), (.130, 26.8), (.21, 29.6), (.3565, 31.6), (.3565, 4.4), (.21, 6.4)]), .0080, 36), n, 90)
    pk = rep(soft_loop([(.180, -.0050), (.180, .0050), (.338, .0080), (.338, -.0080)], .0030, 16), n, 90)
    plate(B, f, g, w, bevel=.0060, pockets=[(p, .0070, .0026) for p in pk], a0=90); hub(B, f, a0=90)


RIMS = {'split5': r_split5, 'mesh': r_mesh, 'turbine': r_turbine, 'deep6': r_deep6, 'star': r_star, 'monoblock': r_monoblock, 'wire': r_wire, 'aero': r_aero, 'retro8': r_retro8, 'forged10': r_forged10}


def tire(B):
    seg = 60; gx = .0062
    side = [(.146, .394), (.158, .3985), (.1655, .4035), (.1700, .4115), (.1725, .4125), (.1775, .4300), (.1800, .4470), (.1790, .4590), (.1755, .4610), (.1690, .4800)]
    sh0, sh1 = (.1690, .4800), (.1200, .4970)
    mid = []
    for c in (.098, .036):
        mid += [(c + gx, .5 - .06 * (c + gx) ** 2 * 2.6), (c, .4860), (c - gx, .5 - .06 * (c - gx) ** 2 * 2.6)]
    mid = [sh1] + mid
    right = mid; full = right + [(-x, r) for x, r in right[::-1]]
    B.lathe(side, seg, 'rubber', angle=25, inside=True); B.lathe([(-.146, .394), (-.1655, .4035), (-.1772, .4290), (-.1800, .4500), (-.1690, .4800)][::-1], seg, 'rubber', angle=25, inside=True)
    B.lathe(full, seg, 'rubber', angle=30, inside=True)
    # shoulder with cross grooves in every second segment
    rows = [sh0, (.1630, .4872), (.1460, .4938), sh1]; da = TAU / seg
    for sx in (1, -1):
        for k in range(seg):
            a0, a1 = k * da, (k + 1) * da
            q = lambda a, x, r: np.array([sx * x, r * math.cos(a), r * math.sin(a)])
            t = [0, 1] if k % 2 else [0, .33, .5, .67, 1]
            P, Nn = [], []
            for j, (x, r) in enumerate(rows):
                d0, d1 = q(a0, x, r), q(a1, x, r); am = (a0 + a1) / 2; nrm = unit(np.array([sx * (.85 - .27 * j), math.cos(am) * (.5 + .2 * j), math.sin(am) * (.5 + .2 * j)]))
                for u in t:
                    p = d0 + (d1 - d0) * u; a = a0 + (a1 - a0) * u; m = unit(np.array([sx * (.80 - .24 * j), math.cos(a) * (.55 + .15 * j), math.sin(a) * (.55 + .15 * j)]))
                    if u == .5: p = p - m * (.013 if 0 < j < 3 else .0)
                    P.append(p); Nn.append(m)
            w = len(t); fs = [f for j in range(3) for i in range(w - 1) for f in ((j * w + i, j * w + i + 1, (j + 1) * w + i + 1), (j * w + i, (j + 1) * w + i + 1, (j + 1) * w + i))]
            P, Nn = np.array(P), np.array(Nn)
            if w == 2: B.tris(P, Nn, fs, 'rubber')
            else:
                fs = np.array(fs); g = unit(np.cross(P[fs[:, 1]] - P[fs[:, 0]], P[fs[:, 2]] - P[fs[:, 0]])); g *= np.sign((g * Nn[fs[:, 0]]).sum(1))[:, None]
                groove = np.array([len({i % w for i in t3} & {2}) > 0 for t3 in fs])
                B.tris(P, Nn, fs[~groove], 'rubber')
                for t3, gn in zip(fs[groove], g[groove]): B.tris(P[t3], np.tile(gn, (3, 1)), [(0, 1, 2)], 'rubber')


def disc(B):
    R = .282; r0 = .150; xo, xi = .0045, -.0095; yo, yi = -.0285, -.0425
    S = Surf(lambda u, v: np.stack([np.full_like(u, xo), u, v], -1)); holes = []
    for i in range(12):
        for j, r in enumerate((.166, .189, .212, .235, .258)): t = i * TAU / 12 + j * .105 + (.02 if j % 2 else 0); holes.append(F(circle((r * math.cos(t), r * math.sin(t)), .0058, 8), abs(xi - xo), 'disc', 'disc', floor=False))
    surf(B, S, circle((0, 0), R - .002, 72), 'disc', holes + [F(circle((0, 0), r0, 48), floor=False, wall=None)], near=.006, grid=np.concatenate([circle((0, 0), r, 60) for r in (.178, .246)]))
    B.lathe([(xo, R - .002), (xo - .002, R), (xi, R)], 72, 'disc', inside=True); B.lathe([(yo, R), (yi + .002, R), (yi, R - .002)], 72, 'disc', inside=True)
    B.lathe([(xi, R), (xi, r0)], 48, 'disc', inside=True); B.lathe([(yo, r0), (yo, R)], 48, 'disc', inside=True); B.lathe([(yi, R - .002), (yi, r0 - .02)], 48, 'disc', inside=True)
    for i in range(36):   # vanes
        t = i * TAU / 36; u = t + .16; a = np.array([[x, r * math.cos(q), r * math.sin(q)] for r, q in ((R - .004, t), (r0, u)) for x in (xi, yo)])
        n = np.array([0, -math.sin(t), math.cos(t)]); w = n * .0022
        for s in (1, -1): B.tris(a + s * w, np.tile(s * n, (4, 1)), [(0, 1, 3), (0, 3, 2)], 'disc')
        e = np.array([a[0] - w, a[0] + w, a[1] + w, a[1] - w]); B.tris(e, np.tile([0, math.cos(t), math.sin(t)], (4, 1)), [(0, 1, 2), (0, 2, 3)], 'disc')
    # hat with a stepped edge, fixing bolts
    B.lathe([(.0115, 0), (.0115, .070), (.0115, .118), (.0100, .1235), (.0060, .1265), (-.0060, .1290), (-.0095, .1330), (-.0095, r0 + .001), (xo, r0 + .001)][::-1], 56, 'metal', angle=28)
    for i in range(10): t = (i + .5) * TAU / 10; nut(B, -.0095, .1405 * math.cos(t), .1405 * math.sin(t), .0062, .0085, t, 'metal')


def caliper(B):
    """Six-pot monobloc: a C section swept round the disc, behind the axle (-Y)."""
    c0 = math.radians(180 - 14); half = math.radians(37)
    def section(k):   # k: 0 middle .. 1 end
        e = k ** 3; xo = .0520 - .010 * e; xi = -.0920 + .012 * e; ri = .186 + .040 * e; ro = .3360 - .016 * e; sh = .012
        p = [(.0125, ri + .004), (xo - .012, ri), (xo, ri + .016), (xo, ro - .036), (xo - .016, ro - .006), (xo - .036, ro), (xi + .036, ro), (xi + .016, ro - .006), (xi, ro - .036), (xi, ri + .016), (xi + .012, ri), (-.0505, ri + .004), (-.0505, .2900), (.0125, .2900)]
        return fillet(p, [.003, .006, .008, .010, .010, .014, .014, .010, .010, .008, .006, .003, .004, .004], 3)
    st = [(-1.0, .86)] + [(s, 1.) for s in (-.985, -.93, -.80, -.6, -.35, 0, .35, .6, .80, .93, .985)] + [(1.0, .86)]; rings = []
    for s, sc in st:
        q = section(abs(s)); c = np.array([-.019, .262])
        if sc < 1: q = q + np.sign(c - q) * .004 * np.array([1, 1])
        a = c0 + s * half; rings.append(np.stack([q[:, 0], q[:, 1] * math.cos(a), q[:, 1] * math.sin(a)], 1))
    R = np.array(rings); m, n = R.shape[:2]
    def nrm(i):
        s2 = section(abs(st[i][0])); e = np.roll(s2, -1, 0) - s2; o = np.stack([e[:, 1], -e[:, 0]], 1) * (1 if area2(s2) > 0 else -1); o = unit(o + np.roll(o, 1, 0)); a = c0 + st[i][0] * half
        return np.stack([o[:, 0], o[:, 1] * math.cos(a), o[:, 1] * math.sin(a)], 1)
    for i in range(m - 1):
        ex = np.array([1., 0, 0]); er = np.array([0, math.cos(c0 + st[i][0] * half), math.sin(c0 + st[i][0] * half)])
        s2 = section(abs(st[i][0])); e2 = np.roll(s2, -1, 0) - s2; o2 = np.stack([e2[:, 1], -e2[:, 0]], 1) * (1 if area2(s2) > 0 else -1); hint = o2[:, :1] * ex + o2[:, 1:] * er
        B.quads(R[i], R[i + 1], 'caliper', closed=True, hint=hint, na=nrm(i), nb=nrm(i + 1))
    for i, s in ((0, -1), (-1, 1)):
        a = c0 + s * half; t = np.array([0, -math.sin(a), math.cos(a)]) * s; q = section(1); fl = delaunay_2d_cdt([Vector(p) for p in q], [(k, (k + 1) % n) for k in range(n)], [], 1, 1e-7, True)
        B.tris(R[i], np.tile(t, (n, 1)), [f for f in fl[2] if len(f) == 3 and max(f) < n], 'caliper')
    at = lambda s, r: (r * math.cos(c0 + s * half), r * math.sin(c0 + s * half))
    for s, rr in ((-.62, .0225), (0, .0250), (.62, .0275)):    # piston bosses, staggered sizes
        y, z = at(s, .2475); B.lathe([(.050, rr + .004), (.0565, rr), (.0595, rr - .003), (.0595, rr * .62), (.0570, rr * .52), (.0570, 0)], 28, 'caliper', (0, y, z), angle=30)
    for s in (-.31, .31):    # ribs between the bosses
        a = c0 + s * half; y, z = at(s, .250); c, q = math.cos(a), math.sin(a); B.box((.0525, y, z), (.008, .092, .007), 'caliper', .003, rot=[[1, 0, 0], [0, c, -q], [0, q, c]])
    for s in (-.88, .88):    # bolts and bleed nipples
        y, z = at(s, .222 + .03); nut(B, .040, y, z, .0085, .013, 0, 'metal')
    for s in (-.80, .80):
        a = c0 + s * half; y, z = at(s, .326); y2, z2 = at(s, .3465); B.tube([(.018, y, z), (.018, y2, z2)], [.0050, .0036], 'metal', 8)
    for s in (-.45, 0, .45):   # bridge bolts across the top
        y, z = at(s, .3335); B.tube([(-.050, y, z), (.012, y, z)], .0068, 'metal', 8)
    for s in (-1, 1):   # pads against the disc
        x0 = .0052 if s > 0 else -.0432; pts = [at(q, r) for r, qs in ((.196, (-.74, -.4, 0, .4, .74)), (.276, (.74, .4, 0, -.4, -.74))) for q in qs]; p = ccw(pts)
        S = Surf(lambda u, v, x=x0 + s * .0085: np.stack([np.full_like(u, x), u, v], -1), s); surf(B, S, p, 'metal'); q0 = S.pos(p); q1 = q0 - [s * .0085, 0, 0]; e = np.roll(q0, -1, 0) - q0
        B.quads(q0, q1, 'metal', closed=True, hint=np.stack([np.zeros(len(e)), e[:, 2], -e[:, 1]], 1))


def main():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = os.path.abspath(a[0]) if a else os.path.join(ROOT, 'public', 'models', 'wheels.glb')
    bpy.ops.wm.read_factory_settings(use_empty=True); objs = []
    for name, fn in [('tire', tire), ('disc', disc), ('caliper', caliper)] + [('rim_' + k, v) for k, v in RIMS.items()]:
        B = Builder(); fn(B); o, n = B.object(name); objs.append(o); print(f'TRIS {name} {n}')
    export(out, objs)


if __name__ == '__main__':
    main()
