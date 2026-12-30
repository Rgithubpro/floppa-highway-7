"""First-person cockpit. Builds public/models/cockpit.glb.  See docs/COCKPIT.md for nodes, axes and rest poses.

blender -b --factory-startup --python blender/cockpit.py -- build [--out x.glb] [--only name,name] [--draft]
blender -b --factory-startup --python blender/cockpit.py -- view in.glb out.png [--style sport] [--light studio|night] [--cam eye|...] [--w 1280]

World frame while modelling: Blender, metres, origin = the driver's eye, +X right, +Y forward, +Z up; car centre line x = -0.37.
Hands and wheels are modelled in their three.js local frame (X right, Y up, Z to the driver) and converted by T2B.
Soft shapes (hands, wheel hubs, pads, sleeves) are signed distance fields, meshed with OpenVDB, decimated, pulled back onto the
field and given exact normals from its gradient. Hard shapes are chamfered prisms and sweeps with area-weighted normals."""
import bpy, bmesh, sys, os, math, time
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(name, default=None): return ARGV[ARGV.index(name) + 1] if name in ARGV else default
DRAFT = '--draft' in ARGV
pi, tau = math.pi, math.tau
rad = math.radians
CX = -0.37                          # car centre line

# ------------------------------------------------------------------------------------------------ small maths
def V3(*a): return np.array(a, dtype=np.float64)
def unit(v): v = np.asarray(v, dtype=np.float64); return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
def eye4(): return np.eye(4)
def Tm(x, y=0, z=0):
    m = np.eye(4); m[:3, 3] = x if np.ndim(x) else (x, y, z); return m
def Rm(axis, deg):
    a = rad(deg); c, s = math.cos(a), math.sin(a); m = np.eye(4)
    if isinstance(axis, str):
        i, j = {'x': (1, 2), 'y': (2, 0), 'z': (0, 1)}[axis]
        m[i, i] = m[j, j] = c; m[i, j] = -s; m[j, i] = s
    else: m[:3, :3] = np.array(Matrix.Rotation(a, 3, Vector(axis)))
    return m
def Sm(x, y=None, z=None):
    m = np.eye(4); m[0, 0] = x; m[1, 1] = x if y is None else y; m[2, 2] = x if z is None else z; return m
def basis(x, y, z, o=(0, 0, 0)):
    m = np.eye(4); m[:3, 0] = x; m[:3, 1] = y; m[:3, 2] = z; m[:3, 3] = o; return m
T2B = basis((1, 0, 0), (0, 0, 1), (0, -1, 0))           # three.js local coordinates -> Blender local coordinates
MIRX = Sm(-1, 1, 1)
def ap(m, P): P = np.asarray(P, dtype=np.float64); return P @ m[:3, :3].T + m[:3, 3]
def look(pos, target, up=(0, 0, 1)):
    """Local +Z towards the target, local +Y up, local +X to the right as seen by somebody at the target looking back."""
    z = unit(np.subtract(target, pos)); x = unit(np.cross(up, z)); return basis(x, np.cross(z, x), z, pos)
def catmull(P, n, closed=False):
    """n points evenly spaced along a Catmull-Rom spline through P (any dimension)."""
    P = np.asarray(P, dtype=np.float64); k = len(P)
    Q = np.concatenate([P[-1:], P, P[:2]]) if closed else np.concatenate([2 * P[:1] - P[1:2], P, 2 * P[-1:] - P[-2:-1]])
    out = []
    for i in range(k if closed else k - 1):
        p0, p1, p2, p3 = Q[i:i + 4]; t = np.linspace(0, 1, 24, endpoint=False)[:, None]
        out.append(.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2 + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    out.append((P[:1] if closed else P[-1:])); C = np.concatenate(out)
    return resample(C, n, closed)
def resample(C, n, closed=False):
    C = np.asarray(C, dtype=np.float64); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))])
    s = np.linspace(0, d[-1], n + 1)[:-1] if closed else np.linspace(0, d[-1], n)
    return np.stack([np.interp(s, d, C[:, i]) for i in range(C.shape[1])], 1)
def smooth01(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)
def bump(x, c, w): return np.exp(-((np.asarray(x) - c) / w) ** 2)

# ------------------------------------------------------------------------------------------------ mesh parts
UVK = 10.0                          # box-projected UVs: 1 unit = 0.1 m
class Part:
    """V vertices, F faces (tuples), M one material name per face, N normals per corner, UV per corner."""
    def __init__(s, V, F, mat, ang=40, N=None, uv=None):
        s.V = np.asarray(V, dtype=np.float64).reshape(-1, 3); s.F = [tuple(int(i) for i in f) for f in F]
        s.M = [mat] * len(s.F) if isinstance(mat, str) else list(mat)
        s.uv = uv; s.ang = ang
        ci = np.array([i for f in s.F for i in f], dtype=np.int64)
        s.N = np.asarray(N, dtype=np.float64)[ci] if N is not None else corner_normals(s.V, s.F, ang)
    def xf(s, *ms):
        m = eye4()
        for k in ms: m = m @ k
        p = object.__new__(Part); p.V = ap(m, s.V); p.M = list(s.M); p.ang = s.ang
        n = unit(s.N @ np.linalg.inv(m[:3, :3])); p.F = list(s.F); p.uv = s.uv
        if np.linalg.det(m[:3, :3]) < 0:
            idx, k = [], 0
            for f in s.F: idx += range(k + len(f) - 1, k - 1, -1); k += len(f)
            p.F = [f[::-1] for f in s.F]; n = n[idx]; p.uv = None if s.uv is None else s.uv[idx]
        p.N = n; return p
    def paint(s, mat): s.M = [mat] * len(s.F); return s
    def tris(s): return sum(len(f) - 2 for f in s.F)
def corner_normals(V, F, ang):
    ln = np.array([len(f) for f in F]); m = ln.max(); A = np.array([f + (f[0],) * (m - len(f)) for f in F]) if m <= 4 else None
    fn = np.zeros((len(F), 3))
    if A is not None:
        for i in range(1, m - 1): fn += np.cross(V[A[:, i]] - V[A[:, 0]], V[A[:, i + 1]] - V[A[:, 0]])
    else:
        for k, f in enumerate(F):
            P = V[list(f)]; fn[k] = np.cross(P, np.roll(P, -1, 0)).sum(0)
    ar = np.linalg.norm(fn, axis=1); un = fn / (ar[:, None] + 1e-20)
    _, key = np.unique(np.round(V * 1e6).astype(np.int64), axis=0, return_inverse=True); key = key.ravel()
    cf = np.repeat(np.arange(len(F)), ln); cv = key[np.array([i for f in F for i in f])]
    order = np.argsort(cv, kind='stable'); sv = cv[order]; st = np.r_[0, np.flatnonzero(np.diff(sv)) + 1]; cnt = np.diff(np.r_[st, len(sv)])
    out = np.zeros((len(cv), 3)); cosl = math.cos(rad(ang))
    for c in np.unique(cnt):
        s0 = st[cnt == c]; idx = order[s0[:, None] + np.arange(c)]          # (verts, c) corner ids
        if c > 400: out[idx.ravel()] = un[cf[idx.ravel()]]; continue
        n = un[cf[idx]]; w = ar[cf[idx]]; ok = np.einsum('aik,ajk->aij', n, n) > cosl
        out[idx.ravel()] = np.einsum('aij,aj,ajk->aik', ok, w, n).reshape(-1, 3)
    bad = np.linalg.norm(out, axis=1) < 1e-14; out[bad] = un[cf[bad]]
    return unit(out)
def grid(P, mat, cu=False, cv=False, ang=40, uv=None, flip=False):
    """P[i, j] -> quads. cu / cv close the first / second index. mat: name, or one name per j strip."""
    P = np.asarray(P, dtype=np.float64); a, b = P.shape[:2]; F, M, U = [], [], []
    for i in range(a if cu else a - 1):
        for j in range(b if cv else b - 1):
            i1, j1 = (i + 1) % a, (j + 1) % b; f = (i * b + j, i1 * b + j, i1 * b + j1, i * b + j1)
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            V = P.reshape(-1, 3)
            if flip: f = f[::-1]; q = q[::-1]
            k = [t for t in range(4) if np.abs(V[f[t]] - V[f[t - 1]]).max() > 1e-7]
            if len(k) < 3: continue
            F.append(tuple(f[t] for t in k)); M.append(mat if isinstance(mat, str) else mat[j % len(mat)])
            if uv is not None: U += [(uv[0][q[t][0]], uv[1][q[t][1]]) for t in k]
    return Part(P.reshape(-1, 3), F, M, ang, uv=np.array(U) if uv is not None else None)
def frames(path, closed=False, up=None):
    """Tangent, side, up per point; parallel transport or a fixed up vector."""
    P = np.asarray(path, dtype=np.float64); n = len(P)
    T = unit(np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else unit(np.gradient(P, axis=0))
    if up is not None:
        U = np.broadcast_to(np.asarray(up, dtype=np.float64), P.shape); S = unit(np.cross(T, U)); return T, S, np.cross(S, T)
    a = V3(0, 0, 1) if abs(T[0][2]) < .9 else V3(1, 0, 0); s = unit(np.cross(T[0], a)); S = [s]
    for i in range(1, n):
        s = S[-1] - T[i] * (S[-1] @ T[i]); S.append(unit(s))
    S = np.array(S)
    if closed:
        s = S[-1] - T[0] * (S[-1] @ T[0]); a = math.atan2(np.cross(s, S[0]) @ T[0], s @ S[0]); Uu = np.cross(S, T)
        an = a * np.arange(n) / n; S = S * np.cos(an)[:, None] + np.cross(T, S) * np.sin(an)[:, None]
    return T, S, np.cross(S, T)
def sweep(path, sec, mat, closed=False, up=None, scale=None, csec=True, caps=True, ang=40, uvs=True):
    """Sweep a 2-D section (side, up) along a path. mat: name, list per section strip, or function(i, j)."""
    P = np.asarray(path, dtype=np.float64); T, S, U = frames(P, closed, up); sec = np.asarray(sec, dtype=np.float64)
    if sec.ndim == 2: sec = np.repeat(sec[None], len(P), 0)
    if scale is not None: sec = sec * np.asarray(scale, dtype=np.float64).reshape(len(P), -1)[:, None]
    G = P[:, None] + S[:, None] * sec[..., :1] + U[:, None] * sec[..., 1:]
    if csec and np.sum(sec[0][:, 0] * np.roll(sec[0][:, 1], -1) - sec[0][:, 1] * np.roll(sec[0][:, 0], -1)) < 0: G = G[:, ::-1]
    Q = np.concatenate([P, P[:1]]) if closed else P
    u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))] * UVK
    s0 = np.concatenate([sec[0], sec[0][:1]]) if csec else sec[0]; v = np.r_[0, np.cumsum(np.linalg.norm(np.diff(s0, axis=0), axis=1))] * UVK
    nm = mat if isinstance(mat, (str, list)) else 'leather'
    p = grid(G, nm, closed, csec, ang, uv=(u, v) if uvs else None)
    if callable(mat):
        b = G.shape[1]; p.M = [mat(f[0] // b, f[0] % b) for f in p.F]
    out = [p]
    if caps and csec and not closed:
        m0, m1 = p.M[0], p.M[-1]
        out += [Part(G[0], [tuple(range(len(G[0])))[::-1]], m0), Part(G[-1], [tuple(range(len(G[0])))], m1)]
    return out
def circle(r, n, ry=None, a0=0): a = a0 + np.arange(n) * tau / n; return np.stack([np.cos(a) * r, np.sin(a) * (r if ry is None else ry)], 1)
def tube(path, r, n, mat, closed=False, caps=True):
    r = np.asarray(r, dtype=np.float64); return sweep(path, circle(1, n), mat, closed, scale=np.broadcast_to(r, (len(path),)), caps=caps, ang=60)
_rb = {}
def rbox(size, r=.002, mat='trim', seg=1, m=None):
    k = (tuple(size), r, seg)
    if k not in _rb:
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts: v.co = Vector([v.co[i] * size[i] for i in range(3)])
        if r: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(r, min(size) * .49), segments=seg, profile=.5, affect='EDGES')
        bm.verts.index_update(); _rb[k] = (np.array([v.co[:] for v in bm.verts]), [tuple(v.index for v in f.verts) for f in bm.faces]); bm.free()
    p = Part(*_rb[k], mat, 60 if r else 30); return p.xf(m) if m is not None else p
def offset_poly(P, d):
    """Inset a counter-clockwise polygon by d."""
    P = np.asarray(P, dtype=np.float64); e0 = unit(P - np.roll(P, 1, 0)); e1 = unit(np.roll(P, -1, 0) - P)
    n0, n1 = np.stack([-e0[:, 1], e0[:, 0]], 1), np.stack([-e1[:, 1], e1[:, 0]], 1); b = unit(n0 + n1)
    return P + b * (d / np.clip((b * n0).sum(1), .35, 1))[:, None]
def round_poly(P, r, n=4):
    """Round the corners of a polygon. r: radius or one per corner."""
    P = np.asarray(P, dtype=np.float64); r = np.broadcast_to(r, (len(P),)); out = []
    for i in range(len(P)):
        a, b, c = P[i - 1], P[i], P[(i + 1) % len(P)]; u, v = unit(a - b), unit(c - b)
        h = math.acos(np.clip(u @ v, -1, 1)) / 2; t = min(r[i] / math.tan(h), .49 * np.linalg.norm(a - b), .49 * np.linalg.norm(c - b))
        for k in np.linspace(0, 1, n + 1): out.append((1 - k) ** 2 * (b + u * t) + 2 * k * (1 - k) * b + k * k * (b + v * t))
    return np.array(out)
def rrect(w, h, r, n=4): return round_poly([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], r, n)
def ccw(P): P = np.asarray(P, dtype=np.float64); x, y = P[:, 0], P[:, 1]; return P if np.sum(x * np.roll(y, -1) - y * np.roll(x, -1)) > 0 else P[::-1]
def prism(P, h, r=.001, mat='trim', back=False, seg=1, cap=None):
    """Extruded polygon in XY from z = 0 to h with a chamfered or rounded top edge; cap = material of the top face."""
    P = ccw(P); n = len(P); L = [np.c_[P, np.zeros(n)], np.c_[P, np.full(n, h - r)]]
    for k in range(1, seg + 1):
        a = k / seg * pi / 2; L.append(np.c_[offset_poly(P, r * (1 - math.cos(a))), np.full(n, h - r + r * math.sin(a))])
    V = np.concatenate(L); F = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(L) - 1) for j in range(n)]
    M = [mat] * len(F); F.append(tuple(range((len(L) - 1) * n, len(L) * n))); M.append(cap or mat)
    if back: F.append(tuple(range(n))[::-1]); M.append(mat)
    return Part(V, F, M, 50)
def ring_prism(P, Q, h, r=.001, mat='trim', back=False):
    """Frame between outline P and hole Q (same point count), top edges chamfered."""
    P, Q = ccw(P), ccw(Q); n = len(P)
    L = [np.c_[P, np.zeros(n)], np.c_[P, np.full(n, h - r)], np.c_[offset_poly(P, r), np.full(n, h)], np.c_[offset_poly(Q, -r), np.full(n, h)], np.c_[Q, np.full(n, h - r)], np.c_[Q, np.zeros(n)]]
    if back: L.append(L[0])
    return grid(np.stack(L), mat, cv=True, ang=50, flip=True)
def flat(P, mat, uv=None):
    p = Part(np.c_[np.asarray(P, dtype=np.float64), np.zeros(len(P))] if np.shape(P)[1] == 2 else P, [tuple(range(len(P)))], mat); p.uv = None if uv is None else np.asarray(uv, dtype=np.float64); return p
def lathe(prof, n, mat, ang=40):
    """prof: (radius, z) from the bottom outside to the top; axis Z."""
    prof = np.asarray(prof, dtype=np.float64); a = np.arange(n) * tau / n
    G = np.stack([prof[None, :, 0] * np.cos(a)[:, None], prof[None, :, 0] * np.sin(a)[:, None], np.broadcast_to(prof[:, 1], (n, len(prof)))], 2)
    return grid(G, mat, cu=True, ang=ang)
def stitches(path, nrm, pitch=.0062, ln=.0042, w=.00075, mat='stitch', closed=False, slant=0, lift=.0002):
    """A row of thread: one small stretched octahedron per stitch, half sunk into the surface."""
    path = np.asarray(path, dtype=np.float64); nrm = np.broadcast_to(np.asarray(nrm, dtype=np.float64), path.shape)
    Q = np.concatenate([path, path[:1]]) if closed else path; L = np.linalg.norm(np.diff(Q, axis=0), axis=1).sum(); n = max(2, int(L / pitch))
    c = resample(Q, n * 2 + 1); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]; s = np.linspace(0, L, n * 2 + 1)
    nn = unit(np.stack([np.interp(s, d, nrm[:, i]) for i in range(3)], 1)); C = c[1::2]; t = unit(c[2::2] - c[:-1:2]); u = nn[1::2]
    b = np.cross(t, u); t = unit(t + b * slant); b = np.cross(t, u); C = C + u * lift; V = []; F = []
    for i in range(len(C)):
        k = len(V); V += [C[i] - t[i] * ln / 2, C[i] + b[i] * w, C[i] + u[i] * w, C[i] - b[i] * w, C[i] + t[i] * ln / 2]
        F += [(k, k + 2, k + 1), (k, k + 3, k + 2), (k + 4, k + 1, k + 2), (k + 4, k + 2, k + 3)]
    return Part(V, F, mat, 100)

# ------------------------------------------------------------------------------------------------ signed distance fields
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def cap(P, a, b, r1, r2=None):
    a, b = np.asarray(a, dtype=np.float32), np.asarray(b, dtype=np.float32); r2 = r1 if r2 is None else r2; ba = b - a; q = P - a
    t = np.clip(q @ ba / float(ba @ ba), 0, 1); return np.linalg.norm(q - t[:, None] * ba, axis=1) - (r1 + (r2 - r1) * t)
def ellipsoid(P, c, r, R=None):
    q = P - np.asarray(c, dtype=np.float32)
    if R is not None: q = q @ np.asarray(R, dtype=np.float32)
    r = np.asarray(r, dtype=np.float32); k = np.linalg.norm(q / r, axis=1); g = np.linalg.norm(q / (r * r), axis=1); return k * (k - 1) / np.maximum(g, 1e-9)
def box(P, c, h, r=0, R=None):
    q = P - np.asarray(c, dtype=np.float32)
    if R is not None: q = q @ np.asarray(R, dtype=np.float32)
    q = np.abs(q) - (np.asarray(h, dtype=np.float32) - r); return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r
def poly2(q, P):
    """Signed distance to a closed 2-D polygon."""
    P = np.asarray(P, dtype=np.float32); d = np.full(len(q), 1e9, dtype=np.float32); s = np.ones(len(q), dtype=np.float32)
    for i in range(len(P)):
        a, b = P[i], P[i - 1]; e = b - a; w = q - a; t = np.clip(w @ e / float(e @ e), 0, 1); v = w - t[:, None] * e; d = np.minimum(d, (v * v).sum(1))
        c1, c2, c3 = q[:, 1] >= a[1], q[:, 1] < b[1], e[0] * w[:, 1] > e[1] * w[:, 0]; s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
    return s * np.sqrt(d)
def grad(f, V, e): return unit(np.stack([f(V + np.eye(3, dtype=np.float32)[i] * e) - f(V - np.eye(3, dtype=np.float32)[i] * e) for i in range(3)], 1))
def sdf_part(f, lo, hi, vox, tris, mat, keep=None, unitk=1.0, e=None, proj=2, uvk=None):
    """Mesh the zero set of f. Coordinates of f are in units of unitk metres. keep(centroids) -> mask of the faces that stay."""
    import openvdb
    if DRAFT: vox *= 1.5
    lo, hi = np.asarray(lo, dtype=np.float32), np.asarray(hi, dtype=np.float32); B = 8; nb = np.ceil((hi - lo) / (vox * B)).astype(int)
    A = np.empty(nb * B, dtype=np.float32); bi = np.stack(np.meshgrid(*[np.arange(k) for k in nb], indexing='ij'), -1).reshape(-1, 3)
    c = lo + (bi + .5) * B * vox - vox / 2; d = f(c.astype(np.float32)); near = np.abs(d) < B * vox * 1.35
    A = A.reshape(nb[0], B, nb[1], B, nb[2], B).transpose(0, 2, 4, 1, 3, 5).copy(); A[...] = d.reshape(*nb, 1, 1, 1)
    o = np.stack(np.meshgrid(*[np.arange(B)] * 3, indexing='ij'), -1).reshape(-1, 3) * vox; id = np.flatnonzero(near)
    for k in range(0, len(id), 2000):
        s = id[k:k + 2000]; q = (lo + bi[s] * B * vox)[:, None] + o[None]; A[tuple(bi[s].T)] = f(q.reshape(-1, 3).astype(np.float32)).reshape(-1, B, B, B)
    A = A.transpose(0, 3, 1, 4, 2, 5).reshape(nb * B); g = openvdb.FloatGrid(float(vox * 4)); g.copyFromArray(np.clip(A, -vox * 4, vox * 4))
    P, Q = g.convertToQuads(0.0); P = (np.asarray(P, dtype=np.float32) * vox + lo); Q = np.asarray(Q, dtype=np.int64)
    if len(Q) == 0: raise RuntimeError('empty sdf')
    if keep is not None: Q = Q[keep(P[Q].mean(1))]
    me = bpy.data.meshes.new('t'); me.from_pydata(P.astype(float), [], Q.tolist()); me.validate()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); n = len(bm.faces); bm.free()
    ob = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(ob)
    if n > tris:
        md = ob.modifiers.new('d', 'DECIMATE'); md.ratio = tris / n; dg = bpy.context.evaluated_depsgraph_get(); m2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    else: m2 = me
    V = np.empty(len(m2.vertices) * 3, dtype=np.float32); m2.vertices.foreach_get('co', V); V = V.reshape(-1, 3); F = [tuple(p.vertices) for p in m2.polygons]
    bpy.data.objects.remove(ob)
    e = e or vox * .6
    for _ in range(proj): N = grad(f, V, e); dv = np.clip(f(V), -vox, vox); V = (V - N * dv[:, None]).astype(np.float32)
    N = grad(f, V, e); A3 = np.array(F); fn = np.cross(V[A3[:, 1]] - V[A3[:, 0]], V[A3[:, 2]] - V[A3[:, 0]])
    if (fn * N[A3].mean(1)).sum() < 0: F = [t[::-1] for t in F]
    return Part(V * unitk, F, mat, N=N)

# ------------------------------------------------------------------------------------------------ nodes
COL = dict(leather=((.022, .021, .022), 0, .5), leather2=((.05, .036, .027), 0, .5), stitch=((.62, .42, .2), 0, .7), trim=((.012, .012, .014), 0, .42),
    carbon=((.02, .021, .024), .3, .28), metal=((.55, .56, .58), 1, .28), screen=((.004, .005, .007), 0, .08), mirror=((.85, .87, .9), 1, .03),
    glove=((.02, .021, .025), 0, .72), glove2=((.36, .012, .016), 0, .62), skin=((.55, .29, .185), 0, .48), sleeve=((.03, .034, .045), 0, .85),
    accent=((.6, .015, .015), 0, .4), button=((.03, .031, .034), 0, .35), headliner=((.035, .034, .034), 0, .95), fabric=((.03, .03, .033), 0, .92), wood=((.16, .07, .03), 0, .3))
def material(n):
    m = bpy.data.materials.get(n)
    if m: return m
    c, me, ro = COL[n]; m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Metallic'].default_value = me; b.inputs['Roughness'].default_value = ro; m.use_backface_culling = True
    return m
STATS = {}
def flatten(ps):
    out = []
    for p in ps:
        if isinstance(p, (list, tuple)): out += flatten(p)
        elif p is not None: out.append(p)
    return out
def node(name, parts, m=None, inv=True, parent=None, extras=None):
    """Make the object. parts are in world space (inv: they are moved into the node's frame) or already local (inv=False). m = node matrix."""
    parts = flatten(parts); m = eye4() if m is None else m; im = np.linalg.inv(m) if inv else eye4()
    V, F, M, N, U, k = [], [], [], [], [], 0
    for p in parts:
        v = ap(im, p.V); V.append(v); F += [tuple(i + k for i in f) for f in p.F]; M += p.M; k += len(v); n = p.N @ im[:3, :3].T; N.append(n)
        if p.uv is not None: U.append(p.uv)
        else:
            ci = np.array([i for f in p.F for i in f]); ln = [len(f) for f in p.F]; st = np.r_[0, np.cumsum(ln)[:-1]]
            fn = np.abs(np.add.reduceat(n, st, axis=0)); ax = np.repeat(fn.argmax(1), ln); q = v[ci] * UVK
            U.append(np.where((ax == 0)[:, None], q[:, [1, 2]], np.where((ax == 1)[:, None], q[:, [0, 2]], q[:, [0, 1]])))
    V, N, U = np.concatenate(V), np.concatenate(N), np.concatenate(U); names = sorted(set(M)); me = bpy.data.meshes.new(name); me.from_pydata(V, [], F)
    for a in names: me.materials.append(material(a))
    ix = {a: i for i, a in enumerate(names)}; me.polygons.foreach_set('material_index', [ix[a] for a in M]); me.polygons.foreach_set('use_smooth', [True] * len(F))
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', U.astype(np.float32).ravel()); me.normals_split_custom_set(unit(N).tolist())
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); ob.matrix_world = Matrix(m)
    for a, b in (extras or {}).items(): ob[a] = b
    STATS[name] = sum(len(f) - 2 for f in F); print(f'  {name:16s} {STATS[name]:6d} tris  {time.time() - T0:5.1f}s', flush=True)
    return ob
T0 = time.time()

# ================================================================================================ HANDS
# Hand frame H (millimetres): u towards the thumb, d from the wrist to the fingers, b out of the back of the hand. Wrist joint = 0.
RIM_R, RIM_r = .176, .015          # steering wheel centre-line radius and tube radius, all styles
MCP = dict(i=(27, 92, 0), m=(7.5, 96, 3), r=(-12.5, 91, .5), l=(-31, 82, -5))
CAR = dict(i=(15, 22, 0), m=(5, 20, 2), r=(-6, 20, 1), l=(-16, 20, -3))
LEN = dict(i=(43, 26, 24), m=(48, 30, 25), r=(44, 29, 25), l=(35, 21, 22))
RAD = dict(i=(11.2, 10, 9, 7.8), m=(11.4, 10.2, 9.2, 8), r=(10.8, 9.8, 8.8, 7.7), l=(9.8, 8.7, 7.8, 6.9))
SPLAY = dict(i=2, m=0, r=-2, l=-5)
GRIP_ALPHA, GRIP_ROLL, GRIP_C = 27, 14, (-3, 91, -27.5)
def grip_matrix():
    """H (mm) -> hand_R local frame in three.js axes (metres): X rim tangent to the thumb, Y to the hub, Z to the driver."""
    a = rad(GRIP_ALPHA); B = basis((math.cos(a), 0, math.sin(a)), (math.sin(a), 0, -math.cos(a)), (0, -1, 0))
    return Rm('x', GRIP_ROLL) @ B @ Sm(.001) @ Tm(*(-np.array(GRIP_C)))
def seg_line(a, b, c, x):
    """Smallest distance between segment ab and the line through c along x."""
    t = np.linspace(0, 1, 15)[:, None]; p = a + (b - a) * t - c; p = p - (p @ x)[:, None] * x; return np.linalg.norm(p, axis=1).min()
def solve_finger(k, c, x, R, press=.8):
    s = rad(SPLAY[k]); e = V3(math.sin(s), math.cos(s), 0); J = V3(*MCP[k]); P = [J]; ph = rad(8); lim = (88, 108, 62); r = RAD[k]; an = []
    for n in range(3):
        L = LEN[k][n] - (r[3] if n == 2 else 0); best = ph; rr = (r[n] + r[n + 1]) / 2
        for q in np.arange(0, lim[n] + .1, 1.0):
            f = ph + rad(q); d = e * math.cos(f) - V3(0, 0, 1) * math.sin(f)
            if seg_line(P[-1] + d * 4, P[-1] + d * L, c, x) >= R + rr - press: best = f
            elif q > 4: break
        an.append(round(math.degrees(best - ph))); ph = best; P.append(P[-1] + (e * math.cos(ph) - V3(0, 0, 1) * math.sin(ph)) * L)
    return np.array(P), an
def pose_finger(k, bend, splay):
    s = rad(splay); e = V3(math.sin(s), math.cos(s), 0); P = [V3(*MCP[k])]; f = 0
    for n in range(3): f += rad(bend[n]); P.append(P[-1] + (e * math.cos(f) - V3(0, 0, 1) * math.sin(f)) * (LEN[k][n] - (RAD[k][3] if n == 2 else 0)))
    return np.array(P)
TH_R = (13.5, 11.5, 10, 8.6)
def econe(P, a0, b0, d0, a1, b1, d1, off=0):
    """Elliptic cone along d (lateral surface only)."""
    t = np.clip((P[:, 1] - d0) / (d1 - d0), 0, 1); a, b = a0 + (a1 - a0) * t + off, b0 + (b1 - b0) * t + off; return (np.hypot(P[:, 0] / a, P[:, 2] / b) - 1) * np.minimum(a, b)
CUFF = (30.5, 22, 6, 33.5, 26, -34)
class Hand:
    def __init__(s, grip):
        s.grip = grip
        if grip:
            m = grip_matrix(); im = np.linalg.inv(m); s.c = V3(*GRIP_C); s.x = unit(im[:3, :3] @ V3(1, 0, 0)); s.fin = {}
            for k in 'imrl': s.fin[k], an = solve_finger(k, s.c, s.x, RIM_r * 1000); print('   finger', k, an)
            T = [V3(20, 17, -11)]                                              # thumb: aimed at points given in the grip frame
            for tgt, L in ((V3(.012, -.012, .030), 46), (V3(.044, .000, .0262), 33), (V3(.070, .0075, .0215), 19)):
                T.append(T[-1] + unit(ap(im, tgt) - T[-1]) * L)
            s.th = np.array(T); print('   thumb clearance', [round(float(np.linalg.norm(np.cross(p - s.c, s.x)) - 15 - r), 1) for p, r in zip(T, TH_R)], 'grip frame', np.round(ap(m, s.th) * 1000).tolist())
        else:
            b = dict(i=((9, 12, 7), 7), m=((6, 11, 7), 1), r=((9, 13, 8), -5), l=((11, 15, 9), -13)); s.fin = {k: pose_finger(k, *b[k]) for k in 'imrl'}
            s.th = np.array([(20, 17, -11), (45, 53, -20), (61, 79, -20), (69, 96, -17)], dtype=float)
        s.nrm = {}
        for k in 'imrl':
            P = s.fin[k]; sp = rad(SPLAY[k]); lat = V3(math.cos(sp), -math.sin(sp), 0) if grip else unit(np.cross(P[1] - P[0], V3(0, 0, 1)))
            s.nrm[k] = lat
    def fingers(s, P, k, grow=0):
        J, r = s.fin[k], RAD[k]; d = cap(P, J[0], J[1], r[0], r[1])
        d = smin(d, cap(P, J[1], J[2], r[1], r[2]), 1.5); d = smin(d, cap(P, J[2], J[3], r[2], r[3]), 1.5)
        t0, t1 = unit(J[1] - J[0]), unit(J[2] - J[1]); n = unit(np.cross(s.nrm[k], unit(t0 + t1))); n = n if n @ (t0 - t1 + V3(0, 0, .05)) > 0 else -n
        d = smin(d, ellipsoid(P, J[1] + n * 1.4, (r[1] * .95,) * 3), 2)          # knuckle
        q = (P - J[1]) @ t1.astype(np.float32); d = d - .35 * np.sin(q * tau / 6.5) * np.exp(-(q / 9) ** 2) * ((P - J[1]) @ n.astype(np.float32) > 0)
        return d
    def body(s, P):
        d = None
        for k in 'imrl':
            c = cap(P, CAR[k], MCP[k], 15.5 if k != 'l' else 14, RAD[k][0] + 1.2); d = c if d is None else smin(d, c, 9)
        d = smin(d, ellipsoid(P, (-22, 40, -13), (12, 27, 11)), 9)               # heel of the hand
        T = s.th; d = smin(d, cap(P, T[0], T[1], 15, 12.5), 12); d = smin(d, ellipsoid(P, (T[0] + T[1]) / 2 + V3(-6, 0, -3), (13, 24, 12)), 10)
        a, b = T[0] * .35 + T[1] * .65, V3(*CAR['i']) * .4 + V3(*MCP['i']) * .6; d = smin(d, cap(P, a, b, 8, 8.5), 11)     # web of the thumb
        w = np.maximum(econe(P, 27, 19, 24, 29, 20.5, -4), np.maximum(P[:, 1] - 24, -4 - P[:, 1])); return smin(d, w, 9)
    def thumb(s, P):
        T, r = s.th, TH_R; d = smin(cap(P, T[1], T[2], r[1], r[2]), cap(P, T[2], T[3], r[2], r[3]), 2)
        return smin(d, ellipsoid(P, T[2], (r[2] * 1.04,) * 3), 2)
    def skin(s, P, cuff=True):
        """The glove's surface."""
        d = s.body(P); f = None
        d = smin(d, s.thumb(P), 6)
        for k in 'imrl':
            g = s.fingers(P, k); f = g if f is None else smin(f, g, 1.0)
        d = smin(d, f, 6)
        u, y, b = P[:, 0], P[:, 1], P[:, 2]
        d = d + .55 * np.sin(y * .62 + u * .16 + 1.2 * np.sin(u * .09)) * np.exp(-((y - 16) / 11) ** 2) * (1 + .5 * np.sin(u * .11))     # gathers at the wrist
        if cuff:
            c = np.maximum(econe(P, *CUFF), np.maximum(y - 8, -34 - y)); d = smin(d, c, 3); d = smax(d, -np.maximum(econe(P, *CUFF, off=-3), y + 6), .8)
        if s.grip:
            q = P - s.c.astype(np.float32); x = s.x.astype(np.float32); q = q - (q @ x)[:, None] * x; d = smax(d, -(np.linalg.norm(q, axis=1) - 15.05), 1.2)
        return d
    def project(s, L, off=0, f=None):
        f = f or s.skin; L = np.asarray(L, dtype=np.float32)
        for _ in range(6): N = grad(f, L, .4); L = (L - N * (f(L) - off)[:, None]).astype(np.float32)
        return L.astype(float), grad(f, L, .6).astype(float)
    def patch(s, region, th, box_, mat, tris, base=None, vox=.7, k=1.0, under=.6):
        base = base or s.skin; g = lambda P: smax(smax(base(P) - th, region(P), k), -(base(P) + under), .3); lo, hi = box_
        return sdf_part(g, lo, hi, vox, tris, mat, keep=lambda C: base(C.astype(np.float32)) > .12, unitk=1, proj=1)
    def phal(s, P0, P1, lat):
        t = unit(P1 - P0); n = unit(np.cross(lat, t)); return t, n, unit(np.cross(t, n))
    def build(s):
        out = []; allp = np.concatenate([s.th] + list(s.fin.values()) + [np.array([(-40, -36, -30), (40, 0, 28)])]); lo, hi = allp.min(0) - 16, allp.max(0) + 16; lo[1] = -37
        out.append(sdf_part(s.skin, lo, hi, .9, 5000, 'glove', unitk=1))
        st = []
        def outline(pts, off=.15):
            L, N = s.project(pts, off); st.append(stitches(L, N, 3.3, 2.2, .42, 'stitch', lift=.05))
        for k in 'imrl':                                                       # leather pads on the back of every finger
            J, r = s.fin[k], RAD[k]
            for a, mt, m0, m1, wd in ((0, 'glove2', .42, .92, .60), (1, 'glove', .20, .80, .58)):
                t, n, l = s.phal(J[a], J[a + 1], s.nrm[k]); n = n if (n @ V3(0, 0, 1) if not s.grip else n @ ((J[a] + J[a + 1]) / 2 - s.c)) > 0 else -n
                L = np.linalg.norm(J[a + 1] - J[a]); c = J[a] + t * L * (m0 + m1) / 2; h = L * (m1 - m0) / 2; w = r[a] * wd; tf, lf, nf, cf = [np.asarray(v, dtype=np.float32) for v in (t, l, n, c)]
                def reg(P, h=h, w=w, tf=tf, lf=lf, nf=nf, cf=cf):
                    q = P - cf; x, y = q @ tf, q @ lf; ww = w * (1 - .22 * x / h); e = np.stack([np.abs(x) - h + 2.5, np.abs(y) - ww + 2.5], 1)
                    return np.maximum(np.linalg.norm(np.maximum(e, 0), axis=1) + np.minimum(e.max(1), 0) - 2.5, -(q @ nf))
                e = 22 if a == 0 else 17; out.append(s.patch(reg, 1.5 if a == 0 else 1.1, (c - e, c + e), mt, 150 if a == 0 else 90, base=lambda P, k=k: s.fingers(P, k)))
                if a == 0:
                    q = rrect(2 * h + 3.4, 2 * w + 3.0, 3.4, 3); q = resample(np.r_[q, q[:1]], 26); outline(c + n * (r[a] + 1) + q[:, :1] * t + q[:, 1:] * l)
        T = s.th; mid = (T[1] + T[2]) / 2; t = unit(T[2] - T[1])                    # thumb pad on the visible side
        n = (mid - s.c) - s.x * ((mid - s.c) @ s.x) if s.grip else V3(.45, -.2, 1); n = unit(n - t * (n @ t)); l = np.cross(t, n); c = mid + t * 5
        tf, lf, nf, cf = [np.asarray(v, dtype=np.float32) for v in (t, l, n, c)]
        def reg(P):
            q = P - cf; x, y = q @ tf, q @ lf; e = np.stack([np.abs(x) - 11, np.abs(y) - 3.6 + .08 * x], 1); return np.maximum(np.linalg.norm(np.maximum(e, 0), axis=1) + np.minimum(e.max(1), 0) - 3, -(q @ nf))
        out.append(s.patch(reg, 1.5, (c - 24, c + 24), 'glove2', 170, base=s.thumb)); q = rrect(31, 16.5, 4, 3); q = resample(np.r_[q, q[:1]], 26); outline(c + n * 11 + q[:, :1] * t + q[:, 1:] * l)
        # knuckle guard: a hard shell with four domes
        def guard(P):
            d = None
            for k in 'imrl':
                J = s.fin[k]; t = unit(unit(J[1] - J[0]) + V3(0, 1.25, 0)); n = unit(np.cross(s.nrm[k], t)); n = n if n[2] > 0 else -n
                e = ellipsoid(P, J[0] + n * (RAD[k][0] - 3.2) - t * 1, (8.8 if k != 'l' else 7.6, 13.5, 7.6), np.stack([np.cross(t, n), t, n], 1)); d = e if d is None else smin(d, e, 2.2)
            return d
        c = np.array([MCP[k] for k in 'imrl']); g = lambda P: smax(guard(P), -(s.skin(P) + .5), .5)
        out.append(sdf_part(g, c.min(0) - (16, 24, 14), c.max(0) + (16, 24, 20), .75, 900, 'carbon', keep=lambda C: s.skin(C.astype(np.float32)) > .1, unitk=1))
        for q in (((-25, 66), (-7, 71.5), (-7, 67.5), (-24, 60)), ((-24, 53), (5, 63.5), (5, 58.5), (-22, 46)), ((-20, 38), (17, 53.5), (17, 47), (-18, 31))):   # claw marks
            q = round_poly(np.array(q, dtype=float)[::-1], 1.4, 2); reg = lambda P, q=q: np.maximum(poly2(P[:, :2], q), -P[:, 2] - 2)
            c = q.mean(0); e = np.abs(q - c).max(0) + 5; out.append(s.patch(reg, 1.3, (V3(c[0] - e[0], c[1] - e[1], 4), V3(c[0] + e[0], c[1] + e[1], 24)), 'glove2', 170, vox=.65, k=.8))
        # strap, tab and bound edge of the cuff
        band = lambda P: np.maximum(np.abs(P[:, 1] + 11 - .10 * P[:, 0]) - 8.5, -1e3); cone = lambda P: econe(P, *CUFF)
        out.append(s.patch(band, 2.0, ((-40, -28, -32), (40, 8, 32)), 'glove2', 620, base=cone, vox=.8))
        tab = lambda P: np.maximum(poly2(P[:, :2], round_poly([(-15, -20.5), (11, -18), (15, -10), (11, -2), (-15, -4.5)], 2.5, 3)), -P[:, 2]); out.append(s.patch(tab, 3.8, ((-22, -26, 8), (22, 4, 36)), 'trim', 220, base=cone, under=-1, vox=.7))
        a = np.arange(40) * tau / 40; E = np.c_[np.cos(a) * 32.3, np.full(40, -34.0), np.sin(a) * 24.7]; out.append(tube(E, 1.9, 6, 'glove2', closed=True))
        for dd in (-3.8, -18.2):
            t = np.arange(48) * tau / 48; q = (dd + .1 * np.cos(t) * 31 - 6) / -40; E = np.c_[np.cos(t) * (30.5 + 3 * q + 2.1), dd + .1 * np.cos(t) * 31, np.sin(t) * (22 + 4 * q + 2.1)]; NN = unit(E * (1, 0, 1.4)); m = (np.abs(E[:, 0]) > 15) | (E[:, 2] < 0)
            st.append(stitches(E, NN, 4, 2.6, .45, closed=True, lift=.05))
        return flatten(out + st)
WRIST_H = V3(0, -14, 0)                                                       # where the forearm's end joint sits, inside the cuff
def build_hands():
    h = Hand(True); parts = h.build(); m = grip_matrix(); objs = {}
    w = ap(m, WRIST_H); dr = unit(m[:3, :3] @ V3(0, -1, 0)); print('   wrist in hand_R (three axes)', np.round(w, 4), 'forearm direction', np.round(dr, 3))
    objs['hand_R'] = [p.xf(T2B @ m) for p in parts]; objs['hand_L'] = [p.xf(T2B @ MIRX @ m) for p in parts]
    o = Hand(False).build(); mo = Sm(.001) @ Tm(*(-WRIST_H)); mo = basis((1, 0, 0), (0, 1, 0), (0, 0, 1)) @ mo          # left hand: u = +X, d = +Y, b = +Z
    objs['hand_open_L'] = [p.xf(T2B @ mo) for p in o]
    return objs, w, dr

# ================================================================================================ ARMS
FORE_L, UPPER_L = .262, .285      # joint to joint
def folds(P, z, amp, seed=0.):
    """Cloth folds: warped rings, sharper on the crest."""
    a = np.arctan2(P[:, 1], P[:, 0]); w = 9 * np.sin(a + seed) + 6 * np.sin(2 * a + 1.3 + seed) + 3 * np.sin(3 * a + z * .02)
    s = np.sin((z + w) * tau / 34 + .6 * np.sin(a * 2 + seed)); return -amp * (np.abs(s) ** 1.5 * np.sign(s)) - amp * .45 * np.sin((z * .7 - w * 1.6) * tau / 21 + a)
def limb(P, prof):
    """prof: rows of z, half width, half height."""
    pr = np.asarray(prof, dtype=np.float32); z = -P[:, 2]; a, b = np.interp(z, pr[:, 0], pr[:, 1]), np.interp(z, pr[:, 0], pr[:, 2])
    zz = np.maximum(np.maximum(pr[0, 0] - z, z - pr[-1, 0]), 0); m = np.minimum(a, b); r = np.hypot(P[:, 0] / a, P[:, 1] / b); return np.sqrt((np.maximum(r, 0) * m) ** 2 + zz ** 2) - m
SMO = lambda rows: np.array([[z, *[np.interp(z, [r[0] for r in rows], [r[i] for r in rows]) for i in (1, 2)]] for z in np.linspace(rows[0][0], rows[-1][0], 40)])
def build_arms():
    """Local three.js axes: origin at the upper joint, along -Z, +Y = the side of the back of the hand (forearm) / the outside (upper arm). Modelled in mm for the right side."""
    fp = SMO([(0, 45, 45), (40, 50, 49), (90, 47, 44), (150, 39, 36), (196, 34, 31)])
    slv = lambda P: limb(P, fp) + folds(P, -P[:, 2], .9, .4) * (.45 + 1.5 * np.exp(-(P[:, 2] / 55) ** 2) + 1.2 * np.exp(-((P[:, 2] + 185) / 28) ** 2)) * np.clip((198 + P[:, 2]) / 12, 0, 1) * (.75 + .6 * np.sin(np.arctan2(P[:, 1], P[:, 0]) + P[:, 2] * .035))
    f = lambda P: np.maximum(slv(P), -P[:, 2] - 200)
    F = [sdf_part(f, (-66, -66, -204), (66, 66, 60), 1.8, 2300, 'sleeve', unitk=.001)]
    n, k = 96, 7; a = np.arange(n) * tau / n; rib = 1 + .022 * np.where(np.arange(n) % 2, 1, -1); G = []                                   # knitted cuff
    for z, w, h, rr in ((197, 33.5, 30.5, 0), (199, 35.2, 32.2, .6), (205, 35.6, 32.6, 1), (222, 34.6, 31.4, 1), (229, 33.6, 30.2, 1), (231.5, 32, 28.6, .4), (230, 27, 22, 0)):
        q = 1 + (rib - 1) * rr; G.append(np.stack([np.cos(a) * w * q, np.sin(a) * h * q, np.full(n, -float(z))], 1))
    F.append(grid(np.array(G) * .001, 'sleeve', cv=True, ang=75, flip=True))
    sk = SMO([(190, 31, 27), (215, 29, 23.5), (240, 26.5, 20), (262, 25, 18)])
    fs = lambda P: smin(limb(P, sk), cap(P, (17, 13, -200), (13, 10, -262), 7), 8) + .25 * np.sin(P[:, 2] * .5 + P[:, 0] * .1)
    F.append(sdf_part(fs, (-44, -44, -292), (44, 44, -205), 1.6, 560, 'skin', unitk=.001))
    base = slv
    for y0 in (-6.5, 4.5):                                                       # two stripes along the outside
        z = np.linspace(-197, 18, 44); G = []
        for x, off in ((-3.4, -.3), (-3.1, .45), (0, .7), (3.1, .45), (3.4, -.3)):
            L = np.stack([np.full(44, y0 + x), np.full(44, 48.), z], 1).astype(np.float32)
            for _ in range(8): L[:, 1] -= base(L) - off
            G.append(L)
        F.append(grid(np.array(G) * .001, 'accent', ang=80))
    up = SMO([(-10, 62, 60), (60, 58, 58), (180, 51, 52), (285, 46, 46)])
    g = lambda P: limb(P, up) + folds(P, -P[:, 2], 1.7, 2.) * (.6 + np.exp(-((P[:, 2] + 285) / 60) ** 2))
    U = [sdf_part(g, (-74, -74, -345), (74, 74, 84), 2.6, 1000, 'sleeve', unitk=.001)]
    return {'forearm_R': [p.xf(T2B) for p in flatten(F)], 'forearm_L': [p.xf(T2B @ MIRX) for p in flatten(F)], 'upperarm_R': [p.xf(T2B) for p in U], 'upperarm_L': [p.xf(T2B @ MIRX) for p in U]}

# ================================================================================================ STEERING WHEELS
HUB, TILT = V3(0, .68, -.345), 22
WHEEL_M = Tm(*HUB) @ Rm('x', -TILT)                                           # node matrix in Blender
W2B = WHEEL_M @ T2B                                                           # wheel frame (x right, y up, z to the driver) -> world
def rim_path(n=112, flat=None, corner=.6):
    a = np.linspace(0, tau, 2000, endpoint=False) + pi / 2; P = np.stack([np.cos(a), np.sin(a)], 1) * RIM_R
    if flat:
        P[:, 1] = -smin(-P[:, 1], np.full(len(P), flat), .022 * corner * 2)       # soft clamp of the bottom
    return resample(np.r_[P, P[:1]], n, True)
def rim(style, flat, mats, bulge=.0018, seg=14, n=100, stitch=True, sm='stitch', snap=()):
    P = rim_path(n, flat)
    for q in snap:                                                                 # a path point exactly on every change of material
        a = np.degrees(np.arctan2(P[:, 1], P[:, 0])); k = np.abs(a - q).argmin(); P[k] = V3(math.cos(rad(q)), math.sin(rad(q))) * np.linalg.norm(P[k])
    C = np.c_[P, np.zeros(n)]; a = np.degrees(np.arctan2(P[:, 1], P[:, 0]))
    r = RIM_r + bulge * (bump(a, 52, 13) + bump(a, 128, 13)); T, S, U = frames(C, True, (0, 0, 1))
    sec = np.stack([circle(q, seg, q * 1.04) for q in r]); out = [sweep(C, sec, lambda i, j: mats(np.degrees(np.arctan2(*(P[i] + P[(i + 1) % n])[::-1])), j), True, up=(0, 0, 1), ang=70)]
    if stitch:
        rn = unit(-C); N = rn * .94 + V3(0, 0, .34); L = C + N * (r - .0001)[:, None]; m = np.array([mats(q, 0) in ('leather', 'leather2', 'fabric') for q in a])
        k = np.flatnonzero(m & ~np.roll(m, 1)); R = [(L, N, True)] if len(k) == 0 else []
        for s in k:
            e = s
            while m[e % n] and e < s + n: e += 1
            id = np.arange(s, e) % n; R.append((L[id], N[id], False))
        for q, nn, cl in R: out.append(stitches(q, nn, .0056, .0058, .0007, sm, cl, slant=.75))
    return flatten(out), P, a, r
def band(P, a, r, a0, a1, mat, grow=.0005, seg=14):
    """A slightly proud sleeve over the rim between two angles (degrees)."""
    ex = np.linspace(a0, a1, max(4, int(abs(a1 - a0) / 3) + 2)); R = np.linalg.norm(P, axis=1); o = np.argsort(a); rr = np.interp(ex, a[o], R[o], period=360); tr = np.interp(ex, a[o], r[o], period=360) + grow
    C = np.c_[np.cos(np.radians(ex)) * rr, np.sin(np.radians(ex)) * rr, np.zeros(len(ex))]
    C = np.concatenate([C[:1], C, C[-1:]]); tr = np.r_[tr[0] - .0014, tr, tr[-1] - .0014]; t = unit(C[2] - C[1]); C[0] -= t * .0002; t = unit(C[-2] - C[-3]); C[-1] += t * .0002
    return sweep(C, np.stack([circle(q, seg, q * 1.04) for q in tr]), mat, up=(0, 0, 1), caps=False, ang=50)
def poly_field(P, poly, z0, z1, r, dome=0, dc=(0, 0), dr=60):
    """Rounded slab: polygon in xy between z0 and z1 with edge radius r and a domed top."""
    d = poly2(P[:, :2], poly) + r; top = z1 - dome * ((P[:, 0] - dc[0]) ** 2 + (P[:, 1] - dc[1]) ** 2) / dr ** 2
    h = np.maximum(P[:, 2] - top, z0 - P[:, 2]) + r; return np.minimum(np.maximum(d, h), 0) + np.hypot(np.maximum(d, 0), np.maximum(h, 0)) - r
MIR = lambda pts: list(pts) + [(-x, y) for x, y in reversed(pts) if abs(x) > 1e-9]
def emblem(s, mat='metal'):
    """Our own mark: a caracal's head with tufted ears."""
    h = [(0, -.5), (.22, -.42), (.40, -.12), (.42, .12), (.62, .78), (.30, .42), (.12, .36)]; return prism(np.array(MIR(h)) * s, .0012, .0004, mat)
def button(w, h, mat='button', t=.0025, r=.0016, icon=None, m=None, imat='metal'):
    out = [prism(rrect(w, h, r, 2), t, .0007, mat)]; k = min(w, h) * .26
    if icon:
        g = {'up': [[(-1, -.6), (1, -.6), (0, 1)]], 'down': [[(1, .6), (-1, .6), (0, -1)]], 'right': [[(-.6, 1), (-.6, -1), (1, 0)]], 'left': [[(.6, -1), (.6, 1), (-1, 0)]],
             'plus': [[(-1, -.22), (1, -.22), (1, .22), (-1, .22)], [(-.22, -1), (.22, -1), (.22, 1), (-.22, 1)]], 'minus': [[(-1, -.22), (1, -.22), (1, .22), (-1, .22)]], 'dot': [circle(.6, 8)],
             'bars': [[(-1, y), (1, y), (1, y + .32), (-1, y + .32)] for y in (-.9, -.16, .58)], 'ring': None, 'haz': None}[icon]
        if icon == 'ring': out.append(ring_prism(circle(.95, 14) * k, circle(.6, 14) * k, .0003, .0001, imat).xf(Tm(0, 0, t)))
        elif icon == 'haz': tr = np.array([(-1, -.75), (1, -.75), (0, 1)]) * k; out.append(ring_prism(tr, tr * .55 + (0, -.08 * k), .0003, .0001, 'accent').xf(Tm(0, 0, t)))
        else: out += [flat(ccw(np.array(q) * k), imat).xf(Tm(0, 0, t + .00012)) for q in g]
    out = flatten(out); return [p.xf(m) for p in out] if m is not None else out
def knob(r, h, mat='metal', cap_='trim', n=28, m=None, knurl=True):
    a = np.arange(n) * tau / n; rr = r * (1 + (.03 if knurl else 0) * np.where(np.arange(n) % 2, 1, -1)); c, s = np.cos(a), np.sin(a)
    L = [(rr, 0), (rr, h * .82), (np.full(n, r * .90), h)]; G = np.array([np.stack([c * q, s * q, np.full(n, z)], 1) for q, z in L])
    out = [grid(G, mat, cv=True, ang=30), Part(G[-1], [tuple(range(n))], cap_), rbox((r * .1, r * .55, .0008), .0002, 'accent', m=Tm(0, r * .55, h))]; return [p.xf(m) for p in out] if m is not None else out
def pod(cx, cy, w, h, side, z=.004, tilt=6):
    """Button pod on a spoke."""
    m = Tm(cx, cy, z) @ Rm('y', -side * tilt); P = [(-w / 2, -h / 2), (w / 2 - .006 * (side < 0), -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]; o = [prism(round_poly(P, .007, 4), .007, .0016, 'trim', seg=2)]
    g = (w - .010) / 2, (h - .010) / 2; ic = ('left', 'right', 'plus', 'minus') if side < 0 else ('up', 'down', 'ring', 'bars')
    for k, (i, j) in enumerate(((0, 1), (1, 1), (0, 0), (1, 0))): o += button(g[0] - .0015, g[1] - .0015, 'button', .0018, .003, ic[k], Tm((i - .5) * g[0], (j - .5) * g[1], .0068))
    o.append(prism(rrect(.0062, h * .52, .003, 3), .0052, .0016, 'metal', seg=2).xf(Tm(0, 0, .0066)))
    for k in range(5): o.append(rbox((.0066, .0009, .0008), .0002, 'trim', m=Tm(0, (k - 2) * h * .085, .0119)))
    return [p.xf(m) for p in flatten(o)]
def wheel_parts(style):
    o = []; mm = .001
    if style == 'sport':
        fl = .139; R, P, a, r = rim(style, fl, lambda q, j: 'carbon' if -122 < q < -58 else 'leather', snap=(-122, -58)); o += R
        o += band(P, a, r, 86.6, 93.4, 'accent', .0007); [o.extend(band(P, a, r, q - .7, q + .7, 'metal', .0009)) for q in (-122, -58)]
        pad = ccw(round_poly(np.array(MIR([(0, 40), (38, 38), (52, 14), (47, -14), (27, -47), (0, -52)]), dtype=float), 9, 5))
        ip = offset_poly(pad, 11); g0 = offset_poly(pad, 10); pf = lambda Q: smax(poly_field(Q, pad, -28, 16, 9, 7), -poly_field(Q, g0, 8, 40, .5), 1.2)
        o.append(sdf_part(pf, (-60, -60, -14), (60, 48, 24), 1.0, 900, 'leather', keep=lambda C: (C[:, 2] > -10) & ((C[:, 2] > 8.5) | (poly2(C[:, :2], g0) > -.8)), unitk=mm))
        o.append(sdf_part(lambda Q: poly_field(Q, ip, 2, 17.4, 3.5, 5), (-50, -50, 6), (50, 40, 22), 1.0, 480, 'leather2', keep=lambda C: C[:, 2] > 8, unitk=mm))
        tp = resample(np.r_[ip, ip[:1]], 120)[:-1] * .93; tz = 17.5 - 5 * (tp ** 2).sum(1) / 3600; o.append(stitches(np.c_[tp, tz] * mm, (0, 0, 1), .0042, .003, .0005, closed=True, lift=0))
        arm = round_poly([(-174, -14), (-174, 10), (-120, 18), (-40, 26), (40, 26), (120, 18), (174, 10), (174, -14), (120, -20), (44, -30), (-44, -30), (-120, -20)], 6, 3)
        def sp(Q):
            dz = 14 * smooth01((np.abs(Q[:, 0]) - 40) / 120); q = Q.copy(); q[:, 2] -= dz; return poly_field(q, arm, -30, -9, 5)
        o.append(sdf_part(sp, (-172, -36, -34), (172, 32, 12), 1.4, 1100, 'trim', unitk=mm))
        for s in (-1, 1):
            leg = round_poly([(s * 12, -36), (s * 26, -36), (s * 44, -140), (s * 27, -140)], 3, 3)
            def lf(Q):
                q = Q.copy(); q[:, 2] -= 12 * smooth01((-Q[:, 1] - 45) / 90); return poly_field(q, ccw(leg), -22, -8, 4)
            o.append(sdf_part(lf, (min(leg[:, 0]) - 4, -142, -26), (max(leg[:, 0]) + 4, -32, 12), 1.2, 260, 'metal', unitk=mm)); o += pod(s * .096, -.002, .058, .044, s)
            o.append(prism(ccw(round_poly([(-15, -11), (15, -9), (15, 5), (-15, 10)], 3, 3)) * mm, .004, .0012, 'carbon', seg=2).xf(Tm(s * .1465, 0, .0005) @ Rm('y', -s * 6) @ Sm(s, 1, 1)))
        o += knob(.0115, .013, 'metal', 'trim', m=Tm(.060, -.046, -.004)); o += knob(.0105, .008, 'metal', 'accent', knurl=False, m=Tm(-.060, -.046, -.004)); o.append(rbox((.05, .024, .01), .004, 'trim', 2, Tm(.052, -.04, -.012) @ Rm('z', -35))); o.append(rbox((.05, .024, .01), .004, 'trim', 2, Tm(-.052, -.04, -.012) @ Rm('z', 35)))
        o.append(emblem(.016).xf(Tm(0, -.004, .0171)))
    elif style == 'lux':
        R, P, a, r = rim(style, None, lambda q, j: 'wood' if 62 < q < 118 or -118 < q < -62 else 'leather', bulge=.001, snap=(-118, -62, 62, 118)); o += R
        for q in (-118, -62, 62, 118): o += band(P, a, r, q - .8, q + .8, 'metal', .0009)
        pad = circle(1, 72); pad = np.sign(pad) * np.abs(pad) ** .8 * (52, 45) + (0, -4)
        for s in (-1, 1):
            pf = lambda Q: smax(poly_field(Q, pad, -28, 18, 11, 8, (0, -4)), .55 - s * (Q[:, 1] + 6 - .0022 * Q[:, 0] ** 2), 2.0)
            o.append(sdf_part(pf, (-60, -56, -14), (60, 48, 24), 1.0, 650, 'leather2', keep=lambda C: C[:, 2] > -8, unitk=mm))
        rg = np.c_[circle(1, 64)]; rg = np.sign(rg) * np.abs(rg) ** .8 * (.0536, .0466) + (0, -.004); o.append(tube(np.c_[rg, np.full(64, .001)], .0016, 6, 'metal', True))
        for s in (-1, 1):
            arm = ccw(round_poly([(s * 36, -20), (s * 110, -17), (s * 172, -10), (s * 172, 8), (s * 110, 14), (s * 36, 20)], 5, 3))
            def sp(Q): q = Q.copy(); q[:, 2] -= 13 * smooth01((np.abs(Q[:, 0]) - 40) / 120); return poly_field(q, arm, -26, -7, 6)
            o.append(sdf_part(sp, (min(s * 34, s * 172), -26, -32), (max(s * 34, s * 172), 26, 12), 1.3, 520, 'trim', unitk=mm))
            q = np.array([(s * 60, -.5), (s * 110, 0), (s * 158, 1.5)]) * mm; zz = [.0, .0035, .0085]
            o += pod(s * .097, -.001, .050, .026, s, .0008)
            for y in ((-16.8, -14.2, -8.6), (17, 11.2, 6.2)):
                L = np.array([(x, np.interp(x, (54, 110, 163), y), -7.4 + 13 * float(smooth01((x - 40) / 120))) for x in np.linspace(54, 163, 14)]) * (s * mm, mm, mm); o.append(tube(L, .0014, 6, 'metal'))
        leg = round_poly([(-24, -40), (24, -40), (30, -166), (-30, -166)], 4, 3); hole = round_poly([(-12, -62), (12, -62), (17, -146), (-17, -146)], 6, 4)
        def lf(Q): q = Q.copy(); q[:, 2] -= 13 * smooth01((-Q[:, 1] - 45) / 110); return smax(poly_field(q, ccw(leg), -22, -8, 5), -poly2(Q[:, :2], ccw(hole)), 3)
        o.append(sdf_part(lf, (-36, -168, -26), (36, -34, 14), 1.3, 700, 'metal', unitk=mm)); o.append(emblem(.017).xf(Tm(0, .010, .0172)))
    elif style == 'classic':
        R, P, a, r = rim(style, None, lambda q, j: 'wood', bulge=0, seg=16, stitch=False); o += R
        for q in np.arange(12) * 30 + 15: o.append(lathe([(.0021, 0), (.0021, .0007), (.0012, .0012), (0, .0013)], 8, 'metal').xf(Tm(math.cos(rad(q)) * RIM_R, math.sin(rad(q)) * RIM_R, RIM_r * 1.035)))
        for ang in (0, 180, -90):
            c, s = math.cos(rad(ang)), math.sin(rad(ang)); arm = np.array([(24, -15), (90, -12.5), (172, -15), (172, 15), (90, 12.5), (24, 15)], dtype=float); pr = ccw(round_poly(arm, 2, 2)) * mm
            hw = lambda x: np.interp(x, (24, 96, 172), (14, 11.5, 14)); xs = (28, 50, 76, 100, 123, 146, 172); ho = {1: 7.6, 2: 6.7, 3: 5.9, 4: 5.2}
            for i in range(6):                                                     # a pressed plate: cells with a drilled hole, chamfered edges
                x0, x1 = xs[i], xs[i + 1]; cx = (x0 + x1) / 2; n = 32; t = np.arange(n) * tau / n + tau / n / 2; k = np.minimum((x1 - x0) / 2 / np.maximum(np.abs(np.cos(t)), 1e-6), 11 / np.maximum(np.abs(np.sin(t)), 1e-6))
                ox = cx + np.cos(t) * k; ed = np.abs(np.sin(t) * k) > 10.99; oy = np.where(ed, np.sign(np.sin(t)) * hw(ox), np.sin(t) * k * hw(ox) / 11); w = ho.get(i, 0)
                Ls = [(ox, oy, 0), (ox, np.where(ed, oy, oy), 1.2), (ox, np.where(ed, oy - np.sign(oy) * 1.3, oy * (1 - 1.3 / hw(ox))), 2.2)]
                Ls += [(cx + np.cos(t) * (w + 1.2), np.sin(t) * (w + 1.2), 2.2), (cx + np.cos(t) * w, np.sin(t) * w, 1.2), (cx + np.cos(t) * w, np.sin(t) * w, -1)] if w else [(cx + np.cos(t) * .01, np.sin(t) * .01, 2.2)]
                G = np.array([np.stack([x, y, np.full(n, z) + 11 * smooth01((x - 30) / 130) - 9], 1) for x, y, z in Ls]) * mm; o.append(grid(G, 'metal', cv=True, ang=25, flip=True).xf(Rm('z', ang)))
        o.append(lathe([(.047, -.03), (.047, -.006), (.045, -.002), (.040, .000)], 48, 'metal')); o.append(lathe([(.0402, -.002), (.0400, .004), (.0365, .0085), (.028, .0118), (.014, .0134), (0, .0138)], 48, 'leather', 60)); o.append(tube(np.c_[circle(.0405, 48), np.full(48, .0012)], .0013, 6, 'metal', True))
        for q in range(6): t = rad(q * 60 + 30); o.append(lathe([(.0028, 0), (.0028, .0014), (.002, .002), (.0011, .0008), (0, .0008)], 6, 'trim').xf(Tm(math.cos(t) * .0437, math.sin(t) * .0437, -.0015)))
        o.append(emblem(.018).xf(Tm(0, 0, .0131)))
    else:
        fl = .128; R, P, a, r = rim(style, fl, lambda q, j: 'fabric', bulge=.0022, sm='accent'); o += R; o += band(P, a, r, 86, 94, 'accent', .0007)
        pl = round_poly([(-100, -34), (-46, -56), (46, -56), (100, -34), (106, 20), (74, 46), (-74, 46), (-106, 20)], 10, 4)
        o.append(prism(pl * mm, .009, .0016, 'carbon', back=True).xf(Tm(0, 0, -.012)))
        for s in (-1, 1):
            ar = ccw(np.array([(s * 98, -26), (s * 172, -13), (s * 172, 13), (s * 98, 24)]) * mm); o.append(prism(ar, .007, .001, 'metal', back=True).xf(Tm(0, 0, -.0125)))
            for y in (-14, 12): o.append(lathe([(.0045, 0), (.0045, .003), (.0035, .0038), (.002, .0018), (0, .0018)], 10, 'trim').xf(Tm(s * .112, y * mm, -.0056)))
        o.append(prism(rrect(.074, .030, .004, 3), .006, .0012, 'trim').xf(Tm(0, .024, -.003))); o.append(flat(rrect(.066, .022, .002, 2), 'screen').xf(Tm(0, .024, .0032)))
        for i in range(9): o.append(lathe([(.0021, 0), (.0021, .0012), (.001, .002), (0, .0021)], 8, 'accent' if i > 5 else 'metal').xf(Tm((i - 4) * .0085, .0425, -.003)))
        for i, (x, y, c) in enumerate(((-84, 20, 'accent'), (-62, 24, 'button'), (-86, -2, 'metal'), (-64, 0, 'stitch'), (84, 20, 'button'), (62, 24, 'accent'), (86, -2, 'stitch'), (64, 0, 'metal'))):
            o.append(lathe([(.0082, 0), (.0082, .002), (.0066, .0026), (.0066, .0046), (.0056, .0054), (0, .0056)], 18, 'trim').xf(Tm(x * mm, y * mm, -.003))); o.append(lathe([(.0056, 0), (.0052, .0012), (0, .0014)], 14, c).xf(Tm(x * mm, y * mm, .0024)))
        for x in (-46, 0, 46): o += knob(.0105, .012, 'metal' if x else 'accent', 'trim', m=Tm(x * mm, -.030, -.003))
        for x, y in ((-24, -8), (24, -8), (-24, -42), (24, -42)): o.append(lathe([(.0035, 0), (.0035, .0022), (.0024, .003), (0, .003)], 8, 'metal').xf(Tm(x * mm, y * mm, -.003)))
        o.append(emblem(.016, 'accent').xf(Tm(0, -.006, -.003)))
    if style != 'race': o.append(lathe([(.036, -.075), (.036, -.028), (.03, -.02)], 28, 'trim'))
    else: o.append(lathe([(.030, -.075), (.030, -.036), (.040, -.030), (.040, -.012)], 28, 'metal'))
    return [p.xf(W2B) for p in flatten(o)]
def paddle_parts():
    o = []
    for s in (-1, 1):
        P = round_poly([(.050, -.012), (.104, -.020), (.132, -.004), (.139, .074), (.116, .088), (.100, .036), (.072, .024), (.050, .020)], [.002, .006, .012, .007, .008, .016, .01, .002], 5)
        pr = prism(P, .0042, .0012, 'metal', True, 2); m = Tm(0, 0, -.040) @ Rm('x', -3); q = [pr] + [flat(ccw(np.array(k) * .0055), 'trim').xf(Tm(.1205, .046, .0043)) for k in ([[(-1, -.2), (1, -.2), (1, .2), (-1, .2)]] + ([[(-.2, -1), (.2, -1), (.2, 1), (-.2, 1)]] if s > 0 else []))]
        o += [p.xf(m if s > 0 else m @ MIRX) for p in q]
    return [p.xf(W2B) for p in o]
def stalk_parts():
    o = []
    for s in (-1, 1):
        L = catmull([(s * .030, -.012, -.088), (s * .075, -.006, -.088), (s * .120, .006, -.084), (s * .158, .018, -.078)], 14); r = np.interp(np.linspace(0, 1, 14), [0, .55, .7, .92, 1], [.0052, .0056, .0078, .0082, .0055])
        o.append(tube(L, r, 12, 'trim')); t = unit(L[-3] - L[-5]); [o.append(tube(np.array([L[k] - t * .0012, L[k] + t * .0012]), .0088, 14, 'metal')) for k in (8,)]
    return [p.xf(W2B) for p in flatten(o)]

# ================================================================================================ DASHBOARDS
CLUSTER_M = look(V3(0, .865, -.287), V3(0, 0, 0)); CLUSTER_S = (.250, .125)
NAV_M = look(V3(-.37, .795, -.303), V3(-.10, 0, -.02)); NAV_S = (.224, .140)
XR, XL = CX + .735, CX - .735                                                  # inner faces of the doors
def zone(x, fn, mat, n, tuck=(1, 1), rows=(), ang=35, tk=.004):
    """One upholstered or hard panel of the dash: fn(x) -> control points (y, z); swept along x with both edges tucked in, so that panel gaps are real."""
    G = []
    for q in x:
        C = catmull(np.asarray(fn(q), dtype=np.float64), n) if len(fn(q)) > 2 else resample(np.asarray(fn(q), dtype=np.float64), n)
        t = unit(np.gradient(C, axis=0)); nn = np.stack([t[:, 1], -t[:, 0]], 1); a = []                                         # nn: to the cabin when the profile runs from the screen down
        if tuck[0]: a += [C[0] - nn[0] * tk + t[0] * tk * .25, C[0] - nn[0] * tk * .25 + t[0] * tk * .06]
        b = [C[-1] - nn[-1] * tk * .25 - t[-1] * tk * .06, C[-1] - nn[-1] * tk - t[-1] * tk * .25] if tuck[1] else []
        c = C.copy(); c[0] += t[0] * tk * .4 * bool(tuck[0]); c[-1] -= t[-1] * tk * .4 * bool(tuck[1]); G.append(np.array(a + list(c) + b))
    G = np.array(G); m, k = G.shape[:2]; P = np.concatenate([np.repeat(np.asarray(x)[:, None, None], k, 1), G], 2)
    u = np.asarray(x) * UVK; v = np.r_[0, np.cumsum(np.linalg.norm(np.diff(G[m // 2], axis=0), axis=1))] * UVK; out = [grid(P, mat, ang=ang, uv=(u, v), flip=True)]
    N = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)); N = -unit(N)
    if N[m // 2, k // 2] @ V3(0, -1, .6) < 0: N = -N
    s = np.linspace(0, 1, k)
    for r in rows:                                                                # stitch rows: distance from the start (+) or the end (-) of the panel
        r, sm = (r, 'stitch') if np.isscalar(r) else r; L, Q = [], []
        for i in range(m):
            d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(G[i], axis=0), axis=1))]; h = r if r > 0 else d[-1] + r
            L.append([x[i]] + [np.interp(h, d, G[i][:, c]) for c in (0, 1)]); Q.append([np.interp(h, d, N[i][:, c]) for c in range(3)])
        out.append(stitches(L, Q, mat=sm, pitch=.0068, ln=.0046, w=.0008))
    return out
def ws(x): k = (x - CX) / .735; return 1.235 - .17 * k * k, -.214 - .020 * k * k                                                    # base of the windscreen
def wrap(x): k = np.abs(np.asarray(x) - CX) / .735; return -.075 * smooth01((k - .62) / .38)                                        # the ends come towards the driver
def hexa(w, h, c=.30): return np.array([(-w / 2, 0), (-w / 2 + w * c * .55, -h / 2), (w / 2 - w * c * .55, -h / 2), (w / 2, 0), (w / 2 - w * c * .55, h / 2), (-w / 2 + w * c * .55, h / 2)])
def vent(P, depth=.03, frame='metal', slats=4, fw=.004, m=None, fins=3, body='trim', lean=18, tab='metal'):
    """Air vent: chamfered bezel, dark box behind it, tilting slats and a centre tab. P: outline (counter-clockwise)."""
    P = ccw(P); Q = offset_poly(P, fw); n = len(P); lo, hi = Q.min(0), Q.max(0); o = [ring_prism(P, Q, .005, .0012, frame).xf(Tm(0, 0, -.001)), ring_prism(offset_poly(Q, -.0004), offset_poly(Q, .0022), .0028, .0006, 'trim').xf(Tm(0, 0, -.001))]
    G = np.stack([np.c_[offset_poly(P, .0004), np.full(n, z)] for z in (0, -depth)]); o.append(grid(G, body, cv=True, ang=30, flip=True)); G2 = np.stack([np.c_[Q, np.full(n, z)] for z in (.0, -depth)])
    o += [grid(G2, 'trim', cv=True, ang=30), Part(G2[1], [tuple(range(n))], 'trim')]
    def width(y):
        xs = []
        for i in range(n):
            a, b = Q[i - 1], Q[i]
            if (a[1] - y) * (b[1] - y) <= 0 and abs(a[1] - b[1]) > 1e-9: xs.append(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]))
        return min(xs), max(xs)
    for i in range(slats):
        y = lo[1] + (hi[1] - lo[1]) * (i + .5) / slats; a, b = width(y); o.append(rbox((b - a - .001, .0016, .011), .0005, 'trim', m=Tm((a + b) / 2, y, -.006) @ Rm('x', lean)))
    for i in range(fins): x = lo[0] + (hi[0] - lo[0]) * (i + 1) / (fins + 1); o.append(rbox((.0012, (hi[1] - lo[1]) * .8, .008), 0, 'trim', m=Tm(x, (lo[1] + hi[1]) / 2, -.018)))
    if tab: y = lo[1] + (hi[1] - lo[1]) * (slats // 2 + .5) / slats; o.append(rbox((.012, .0042, .009), .001, tab, m=Tm((lo[0] + hi[0]) / 2, y, -.0005) @ Rm('x', lean)))
    o = flatten(o); return [p.xf(m) for p in o] if m is not None else o
def round_vent(r, m, frame='metal', blades=8):
    o = [lathe([(r, -.012), (r, .003), (r - .0015, .0055), (r - .005, .0055), (r - .0075, .002), (r - .0085, -.012), (r - .0085, -.03), (0, -.03)], 36, frame)]
    b = o[0].F; o[0].M = ['trim' if o[0].V[list(f)][:, 2].min() < -.013 else frame for f in b]; q = r - .0088
    for i in range(5): y = q * (i - 2) * .37; w = math.sqrt(max(q * q - y * y, 1e-6)); o.append(rbox((2 * w - .001, .0016, .010), .0005, 'trim', m=Tm(0, y, -.006) @ Rm('x', 16)))
    o.append(lathe([(.0075, -.006), (.0075, .0005), (.006, .002), (0, .0022)], 16, 'metal')); return [p.xf(m) for p in o]
def cluster_housing(style):
    """Everything around the instrument screen: bezel, box, hood. Built in the screen's own frame."""
    w, h = CLUSTER_S; o = []
    out = {'sport': round_poly([(-w / 2 - .012, -h / 2 - .010), (w / 2 + .012, -h / 2 - .010), (w / 2 + .024, .02), (w / 2 + .004, h / 2 + .012), (-w / 2 - .004, h / 2 + .012), (-w / 2 - .024, .02)], .012, 4),
           'lux': rrect(w + .022, h + .022, .012, 5), 'classic': rrect(w + .040, h + .030, .055, 7), 'race': rrect(w + .026, h + .026, .006, 2)}[style]
    n = len(out); inn = np.array(out); inn[:, 0] = np.clip(inn[:, 0], -w / 2 + .0012, w / 2 - .0012); inn[:, 1] = np.clip(inn[:, 1], -h / 2 + .0012, h / 2 - .0012)
    L = [(out, -.055), (out, .0035), (offset_poly(out, .0015), .005), (offset_poly(out, .004), .005), (inn, .0012)]
    g = grid(np.stack([np.c_[p, np.full(n, z)] for p, z in L]), 'trim', cv=True, ang=30, flip=True); o.append(g)
    if style in ('sport', 'lux', 'classic'): o.append(tube(np.c_[offset_poly(out, .003), np.full(n, .0052)], .0011, 5, 'metal', True))
    o.append(Part(np.c_[out, np.full(n, -.055)], [tuple(range(n))[::-1]], 'trim')); o = [p.xf(CLUSTER_M) for p in flatten(o)]
    # hood: a padded brow from the dash top over the screen
    if style != 'race':
        W = {'sport': .176, 'lux': .165, 'classic': .180}[style]; H = {'sport': -.2005, 'lux': -.205, 'classic': -.1985}[style]; x = np.linspace(-W, W, 33); k = np.abs(x / W); flatp = {'sport': 5, 'lux': 6, 'classic': 2.6}[style]
        rise = (1 - k ** flatp) ** (1 / 1.6); G = []; F0 = {'sport': .795, 'lux': .812, 'classic': .800}[style]; fr = F0 + .045 * k ** 3
        zt = -.262 + (H + .262) * rise; base = -.262 + (H - .004 + .262) * rise
        for y, z in ((np.full(33, 1.02), -.232 + 0 * x), (np.full(33, .955), np.maximum(base - .012, -.2115 - .03 * k ** 8)), (np.full(33, .90), zt - .0025), (fr + .018, zt), (fr + .007, zt - .0012), (fr + .0012, zt - .0055), (fr, zt - .0115), (fr + .003, zt - .0165), (fr + .010, zt - .0185), (np.full(33, .865), zt - .0185 + .002)):
            G.append(np.stack([x, y, z], 1))
        P = np.array(G); m1 = 'leather' if style != 'classic' else 'leather'; p = grid(P, m1, ang=50); o.append(p)
        i = 3; nn = V3(0, -.25, 1); L = P[i] + (0, .004, .0002); o.append(stitches(L[1:-1], nn, mat='stitch', pitch=.0068, ln=.0046, w=.0008))
        # cheeks closing the sides below the brow
        for s in (0, 32):
            c = P[:, s]; q = np.array([[c[2][0], .94, -.262], [c[2][0], .845, -.262], [c[2][0], .845, -.40], [c[2][0], .94, -.40]]); o.append(Part(q, [(0, 1, 2, 3) if s == 0 else (3, 2, 1, 0)], 'trim'))
    else:
        o.append(rbox((w + .034, .10, .0025), .001, 'carbon', m=Tm(0, .855, -.2115) @ Rm('x', -4))); [o.append(rbox((.0025, .10, .05), .001, 'carbon', m=Tm(s * (w / 2 + .016), .858, -.237) @ Rm('x', -4))) for s in (-1, 1)]
    return o
def shroud(mat='trim', lo=0):
    """Steering column cover."""
    m = np.linalg.inv(W2B); ax = (1, 0, 0), (0, 1, 0), (0, 0, 1)
    f = lambda Q: smax(smin(box(Q, (0, -14, -150), (46, 40, 78), 18), box(Q, (0, 10, -118), (60, 16, 40), 12), 10), -(Q[:, 2] * 0 + np.hypot(Q[:, 0], Q[:, 1]) - 38 + np.maximum(0, -72 - Q[:, 2])), 1.5)
    p = [sdf_part(f, (-70, -64, -236), (70, 40, -66), 2.2, 700, mat, unitk=.001)]; p.append(lathe([(.038, 0), (.030, .002), (.012, .002)], 28, 'trim').xf(Tm(0, 0, -.0745))); return [q.xf(W2B) for q in flatten(p)]
def nav_housing(style):
    w, h = NAV_S; o = []; fr = {'sport': .010, 'lux': .006, 'classic': .012, 'race': .009}[style]; rr = {'sport': .012, 'lux': .008, 'classic': .016, 'race': .005}[style]
    out = rrect(w + 2 * fr, h + 2 * fr, rr, 4); n = len(out); inn = np.clip(out, (-w / 2 + .0012, -h / 2 + .0012), (w / 2 - .0012, h / 2 - .0012))
    L = [(offset_poly(out, .006), -.022), (offset_poly(out, .0015), -.0205), (out, -.018), (out, .0008), (offset_poly(out, .0012), .0022), (offset_poly(out, .0032), .0022), (inn, .0010)]
    g = grid(np.stack([np.c_[p, np.full(n, z)] for p, z in L]), 'trim', cv=True, ang=35, flip=True); o += [g, Part(np.c_[L[0][0], np.full(n, L[0][1])], [tuple(range(n))[::-1]], 'trim')]
    if style in ('sport', 'classic'): o.append(tube(np.c_[offset_poly(out, -.0002), np.full(n, -.008)], .0014, 5, 'metal', True))
    if style == 'lux': o.append(tube(np.c_[offset_poly(out, .0006), np.full(n, .0018)], .0009, 5, 'metal', True))
    if style == 'race':
        o += [lathe([(.0035, 0), (.0035, .002), (.0018, .0012), (0, .0012)], 8, 'metal').xf(Tm(x * (w / 2 + .003), y * (h / 2 + .003), .0018)) for x in (-1, 1) for y in (-1, 1)]

    st = [rbox((.070, .046, .05), .010, 'trim', 2, Tm(0, -.012, -.044)), rbox((.110, .020, .010), .004, 'metal', 2, Tm(0, -.030, -.026))]                     # the stand
    if style == 'race': st = [rbox((.012, .012, .09), .002, 'metal', 1, Tm(x, -.01, -.062)) for x in (-.05, .05)] + [rbox((.13, .07, .004), .001, 'carbon', m=Tm(0, -.01, -.024))]
    return [p.xf(NAV_M) for p in flatten(o + st)]
def lbasis(y, z, x, back=20, yaw=0): return Tm(x, y, z) @ basis((1, 0, 0), (0, 0, 1), (0, -1, 0)) @ Rm('y', yaw) @ Rm('x', -back)     # local z to the driver, leaning back
def climate(style, y=.822, z=-.412):
    """Row of controls below the centre screen."""
    o = []; m = lbasis(y, z, CX, 24, 6); W = .236
    if style == 'race': return race_panel()
    o.append(prism(rrect(W, .058, .008, 4), .012, .002, 'trim', back=True, seg=2)); t = .012
    if style == 'classic':
        for i, x in enumerate((-.082, 0, .082)): o += knob(.019, .017, 'metal', 'trim', 32, Tm(x, .001, t)); 
        for x in (-.041, .041): o += button(.026, .012, 'button', .0024, .002, 'bars' if x < 0 else 'haz', Tm(x, .010, t)); o += button(.026, .012, 'button', .0024, .002, 'dot', Tm(x, -.009, t))
    else:
        o += knob(.0165, .013, 'metal', 'trim', 30, Tm(-.094, -.004, t)); o += knob(.0165, .013, 'metal', 'trim', 30, Tm(.094, -.004, t))
        for i in range(6): o += button(.0205, .014, 'button', .0026, .0016, ('left', 'up', 'bars', 'ring', 'down', 'right')[i], Tm((i - 2.5) * .0232, -.0125, t))
        o += button(.044, .013, 'button', .0028, .002, 'haz', Tm(0, .0125, t))
        for x in (-.046, .046): o.append(flat(rrect(.036, .012, .002, 2), 'screen').xf(Tm(x, .0125, t + .0004))); o.append(tube(np.c_[rrect(.037, .013, .002, 2), np.full(12, t + .0002)], .0005, 4, 'metal', True))
    return [p.xf(m) for p in flatten(o)]
def console(style, top='leather', side='leather2', trim='carbon'):
    """Sloping centre stack and tunnel between the seats."""
    o = []; prof = catmull([(.90, -.445), (.80, -.470), (.70, -.520), (.60, -.548), (.40, -.556), (.10, -.556)], 26); w = np.interp(prof[:, 0], (.1, .55, .9), (.098, .100, .128))
    G = []
    for (y, z), h in zip(prof, w):
        G.append([(CX + s * u, y, z + dz) for s, u, dz in ((-1, h + .012, -.23), (-1, h + .004, -.03), (-1, h, -.012), (-1, h - .005, -.0035), (-1, h - .014, 0), (1, h - .014, 0), (1, h - .005, -.0035), (1, h, -.012), (1, h + .004, -.03), (1, h + .012, -.23))])
    o.append(grid(G, [side, top, top, top, trim, top, top, top, side], ang=45)); e = np.array(G)
    for i in (4, 5): L = e[:, i] + (.006 * (1 if i == 5 else -1), 0, 0); o.append(stitches(L[2:], (.0, 0, 1), lift=-.0004))
    end = e[-1]; o.append(Part(end, [tuple(range(10))], side))
    top_z = -.556
    o.append(ring_prism(rrect(.076, .118, .014, 5), rrect(.058, .100, .010, 5), .004, .0012, 'metal').xf(Tm(CX, .50, top_z + .003)))                                   # shifter gate
    o.append(flat(rrect(.060, .102, .010, 3), 'trim').xf(Tm(CX, .50, top_z + .0032)))
    for i in range(4): o += button(.028, .013, 'button', .003, .002, ('up', 'down', 'ring', 'bars')[i], Tm(CX - .062, .54 - i * .0165, top_z)); 
    o += knob(.021, .015, 'metal', 'trim', 32, Tm(CX + .062, .525, top_z)); o += button(.030, .020, 'accent', .004, .003, None, Tm(CX + .062, .485, top_z))
    for y in (.385,): 
        for x in (-.041, .041): o.append(lathe([(.040, 0), (.040, .0035), (.0385, .005), (.0365, .005), (.035, .003), (.034, -.045), (0, -.045)], 36, 'metal').xf(Tm(CX + x, y, top_z))); o[-1].M = ['trim' if o[-1].V[list(f)][:, 2].min() < top_z - .002 else 'metal' for f in o[-1].F]
    pad = lambda Q: box(Q, (CX * 1000, 130, -535), (92, 165, 32), 16) + .0 * Q[:, 0]                                                                                      # arm rest
    o.append(sdf_part(pad, (CX * 1000 - 100, -45, -575), (CX * 1000 + 100, 305, -495), 3.2, 420, top, keep=lambda C: C[:, 2] > -558, unitk=.001))
    q = rrect(.158, .306, .012, 4); o.append(stitches(np.c_[q[:, 0] + CX, q[:, 1] + .130, np.full(len(q), -.5031)], (0, 0, 1), closed=True, lift=0))
    return flatten(o)
def door_card(style, side, up='leather', strip='carbon', arm='leather2', low='trim'):
    """side +1: the driver's door. Built for x inwards from the door skin, then placed."""
    X = lambda i, z, y: (XR - i if side > 0 else XL + i, y, z); Y = np.r_[np.linspace(1.02, .80, 6), np.linspace(.74, -.42, 17)]; o = []
    def zn(fn, mat, n, rows=(), tk=.003):
        G = []
        for y in Y:
            C = catmull(np.asarray(fn(y), dtype=np.float64), n); t = unit(np.gradient(C, axis=0)); nn = np.stack([-t[:, 1], t[:, 0]], 1); a = [C[0] - nn[0] * tk, C[0] + t[0] * tk * .1 - nn[0] * tk * .2]; b = [C[-1] - t[-1] * tk * .1 - nn[-1] * tk * .2, C[-1] - nn[-1] * tk]
            c = C.copy(); c[0] += t[0] * tk * .4; c[-1] -= t[-1] * tk * .4; G.append(np.array(a + list(c) + b))
        P = np.array([[X(i, z, y) for i, z in g] for g, y in zip(G, Y)]); r = [grid(P, mat, flip=side < 0, ang=35)]
        for h in rows:
            L = []
            for g, y in zip(G, Y): d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(g, axis=0), axis=1))]; hh = h if h > 0 else d[-1] + h; L.append(X(np.interp(hh, d, g[:, 0]), np.interp(hh, d, g[:, 1]), y))
            r.append(stitches(L, (-side, 0, .35), pitch=.0075, ln=.005, w=.0009))
        return r
    f = lambda y: smooth01((1.0 - y) / .25)                                       # the card is thinner where it meets the dash
    if style == 'race':
        o += zn(lambda y: [(.004, -.250), (.010, -.30), (.010, -.52), (.006, -.74)], 'carbon', 6)
        S = [X(.028, -.40, .52), X(.036, -.395, .47), X(.036, -.395, .36), X(.028, -.40, .31)]; o.append(sweep(catmull(S, 12), rrect(.004, .026, .0015, 1), 'accent', up=(0, 0, 1)))
        for y in (.55, .28): o.append(lathe([(.006, 0), (.006, .002), (.003, .004), (0, .004)], 10, 'metal').xf(basis((0, side, 0), (0, 0, 1), (-side, 0, 0), X(.012, -.40, y))))
        o += tube(catmull([X(.05, -.72, .95), X(.055, -.52, .55), X(.055, -.36, .10), X(.055, -.30, -.30)], 22), .019, 12, 'metal'); o += tube(np.array([X(.055, -.36, .95), X(.058, -.52, .5), X(.055, -.70, -.05)]), .019, 12, 'metal'); return flatten(o)
    o += zn(lambda y: [(.002, -.243), (.018 * f(y) + .004, -.252), (.034 * f(y) + .004, -.285), (.030 * f(y) + .004, -.330)], up, 8, rows=(.040,))
    o += zn(lambda y: [(.016 * f(y) + .003, -.334), (.013 * f(y) + .003, -.360), (.018 * f(y) + .003, -.386)], strip, 4)
    b = lambda y: .058 * f(y) * smooth01((y + .30) / .2) + .012
    o += zn(lambda y: [(.024 * f(y) + .004, -.390), (b(y) * .8 + .006, -.402), (b(y) + .010, -.418), (b(y) + .008, -.440), (b(y) * .55 + .006, -.480), (.016, -.53)], arm, 12, rows=(.052,))
    o += zn(lambda y: [(.012, -.534), (.016, -.62), (.010, -.76)], low, 4)
    hm = basis((0, side, 0), (0, 0, 1), (-side, 0, 0), X(.021, -.360, .60)); hd = [prism(rrect(.150, .036, .014, 5), .0035, .001, 'trim')]; L = catmull([(-.055, .002, .002), (-.045, .003, .015), (0, .004, .021), (.052, .004, .019)], 14)
    hd.append(sweep(L, rrect(.0046, .017, .002, 2), 'metal', up=(0, 1, 0))); o += [p.xf(hm) for p in flatten(hd)]                                                              # handle
    sw = lambda y: X(.046, -.4035, y)                                             # window switches on the arm rest
    if side > 0:
        o.append(rbox((.046, .150, .008), .003, 'trim', 1, Tm(XR - .044, .50, -.4045) @ Rm('y', 8)))
        for k in range(4): o.append(rbox((.015, .026, .007), .002, 'button', 1, Tm(XR - .044 + (k % 2 - .5) * .019, .53 - (k // 2) * .034, -.3985) @ Rm('y', 8)))
        o += knob(.008, .008, 'metal', 'trim', 16, Tm(XR - .044, .455, -.400))
    sp = basis((0, side, 0), (0, 0, 1), (-side, 0, 0), X(.020, -.625, .66)); o.append(ring_prism(circle(.082, 28), circle(.074, 28), .005, .0015, 'metal').xf(sp)); o.append(lathe([(.075, 0), (.05, .003), (0, .005)], 28, 'fabric').xf(sp))
    return flatten(o)
def seat(style, cx, c1='leather', c2='leather2', bolster=1.):
    """Cushion and back; only the edges are ever in view."""
    x0 = cx * 1000; b = 34 * bolster
    f = lambda Q: smin(smin(box(Q, (x0, 120, -640), (175, 235, 55), 30) - 6 * np.cos((Q[:, 0] - x0) / 60) * .3, box(Q, (x0 - 205, 100, -630), (38, 215, 62 + b * .5), 30), 14), box(Q, (x0 + 205, 100, -630), (38, 215, 62 + b * .5), 30), 14)
    o = [sdf_part(f, (x0 - 260, -140, -710), (x0 + 260, 365, -540), 7, 420, c1, unitk=.001)]
    if cx < CX:                                                                     # the passenger's back rest
        R = np.array(Matrix.Rotation(rad(-20), 3, 'X')); q = lambda Q: (Q - np.array((x0, -150, -600), dtype=np.float32)) @ R.astype(np.float32)
        g = lambda Q: smin(smin(box(q(Q), (0, -40, 270), (170, 45, 300), 36), smin(box(q(Q), (-200, -12, 230), (36, 58, 230), 32), box(q(Q), (200, -12, 230), (36, 58, 230), 32), 1), 16), box(q(Q), (0, -30, 640), (120, 40, 80), 36), 20)
        o.append(sdf_part(g, (x0 - 260, -480, -680), (x0 + 260, 10, 150), 9, 560, c2 if style != 'race' else c1, unitk=.001))
    return o
def tub(mat='fabric'):
    """Floor, fire wall and foot wells: nothing looks hollow."""
    a, b = XL - .01, XR + .01; o = [Part([(a, 1.22, -.98), (b, 1.22, -.98), (b, -.75, -.98), (a, -.75, -.98)], [(3, 2, 1, 0)], mat), Part([(a, 1.22, -.98), (b, 1.22, -.98), (b, 1.26, -.24), (a, 1.26, -.24)], [(0, 1, 2, 3)], mat)]
    for i, x in enumerate((.06, -.04)): o.append(rbox((.055 + .02 * i, .008, .08 - .02 * i), .003, 'metal', m=Tm(x, .96, -.80) @ Rm('x', 30))); o.append(rbox((.012, .10, .012), .003, 'trim', m=Tm(x, 1.0, -.76)))
    return o
def race_panel():
    """Switch panel with guarded toggles."""
    m = lbasis(.800, -.425, CX, 22, 8); o = [prism(rrect(.230, .085, .006, 3), .003, .001, 'carbon', back=True)]; t = .003
    for i in range(6):
        x = (i - 2.5) * .035; o.append(lathe([(.0075, 0), (.0075, .002), (.005, .0035), (.0045, .005), (0, .005)], 12, 'metal').xf(Tm(x, .014, t))); o.append(tube(np.array([(x, .014, .006), (x, .014 + (.006 if i % 3 else -.006), .022)]), [.0022, .0034], 8, 'metal'))
        if i in (0, 3): o.append(sweep(np.array([(x, .026, .004), (x, .031, .016), (x, .028, .028), (x, .012, .031)]), [(-.0095, -.001), (.0095, -.001), (.0095, .001), (-.0095, .001)], 'accent', up=(1, 0, 0)))
        o.append(rbox((.022, .0065, .0006), .0002, 'stitch', m=Tm(x, -.004, t)))
    for i, c in enumerate(('accent', 'button', 'stitch', 'button')): o.append(lathe([(.0105, 0), (.0105, .003), (.0085, .004), (.0085, .006), (.007, .0075), (0, .0078)], 18, c).xf(Tm((i - 1.5) * .046, -.024, t)))
    for x in (-1, 1): o += [lathe([(.0035, 0), (.0035, .002), (.0018, .0012), (0, .0012)], 8, 'metal').xf(Tm(x * .108, y * .036, t)) for y in (-1, 1)]
    return [p.xf(m) for p in flatten(o)]
def dash_parts(style):
    x = np.r_[np.linspace(XL, XL + .22, 9)[:-1], np.linspace(XL + .22, XR - .22, 17), np.linspace(XR - .22, XR, 9)[1:]]; o = []
    dw = lambda q: float(wrap(q)); E = .860                                          # front edge of the pad
    def top(edge, zt=-.2145, roll=.017):
        def f(q):
            y0, z0 = ws(q); e = edge + dw(q); return [(y0, z0), (1.06 + dw(q) * .3, -.203 - .012 * abs(q - CX) ** 2), (e + .07, zt + .0065), (e + .018, zt + .0012), (e + .003, zt - roll * .42), (e + .0015, zt - roll * 1.25), (e + .007, zt - roll * 1.9)]
        return f
    cl = dict(sport=('leather', 'leather2'), lux=('leather', 'leather2'), classic=('leather', 'leather'), race=('fabric', 'fabric'))[style]
    if style == 'sport':
        o += zone(x, top(E), 'leather', 16, (0, 1), rows=(-.050, -.060))
        o += zone(x, lambda q: [(E + .010 + dw(q), -.2505), (E + .020 + dw(q), -.272), (E + .024 + dw(q), -.300)], 'leather2', 5, rows=())
        o += zone(x, lambda q: [(E + .019 + dw(q), -.3035), (E + .021 + dw(q), -.320), (E + .017 + dw(q), -.340)], 'carbon', 4)
        for z, d in ((-.3018, .0175), (-.3418, .0145)): o.append(tube(np.array([(q, E + d + dw(q), z) for q in x]), .0017, 6, 'metal', caps=False))
        o += zone(x, lambda q: [(E + .010 + dw(q), -.3440), (E - .012 + dw(q), -.362), (E - .014 + dw(q), -.392), (E + .010 + dw(q), -.44), (E + .075, -.53), (E + .16, -.63)], 'leather', 14, rows=(.016,))
        P = round_poly(hexa(.112, .050), .003, 2)
        for x0 in (CX - .062, CX + .062):                                           # twin hexagonal vents in their own pods
            m = lbasis(.848, -.2085, x0, 12, (CX - x0) * -40); o += vent(P, .075, 'metal', 4, m=m, body='leather'); o.append(tube(np.c_[offset_poly(P, .0052), np.full(len(P), .0032)], .0006, 4, 'accent', True)[0].xf(m))
        for x0 in (.268, XL + .098): o += vent(round_poly(hexa(.092, .046), .003, 2), .05, 'metal', 4, m=lbasis(E + .008 + dw(x0), -.273, x0, 10, -10 if x0 > 0 else 10))
    elif style == 'lux':
        o += zone(x, top(E - .004), 'leather', 16, (0, 1), rows=(-.046,))
        o += zone(x, lambda q: [(E + .022 + dw(q), -.2505), (E + .030 + dw(q), -.262), (E + .022 + dw(q), -.2745)], 'trim', 3)                                           # full-width air slot
        for k in range(2): o.append(sweep(np.array([(q, E + .012 + dw(q), -.2570 - k * .0085) for q in x]), [(-.010, -.0008), (.006, -.0008), (.006, .0008), (-.010, .0008)], 'metal' if k else 'trim', up=(0, .15, 1), caps=False))
        for i in range(44): q = XL + .03 + i * (XR - XL - .06) / 43; o.append(rbox((.0012, .010, .022), 0, 'trim', m=Tm(q, E + .022 + dw(q), -.262)))
        o += zone(x, lambda q: [(E + .004 + dw(q), -.2775), (E + .012 + dw(q), -.305), (E + .010 + dw(q), -.345)], 'wood', 5)
        o.append(tube(np.array([(q, E + .005 + dw(q), -.3480) for q in x]), .0020, 6, 'metal', caps=False))
        o += zone(x, lambda q: [(E + .002 + dw(q), -.351), (E - .022 + dw(q), -.368), (E - .026 + dw(q), -.398), (E + .002 + dw(q), -.45), (E + .075, -.54), (E + .16, -.64)], 'leather2', 14, rows=(.018, .026))
    elif style == 'classic':
        o += zone(x, top(E - .012, roll=.021), 'leather', 16, (0, 1), rows=(-.058,))
        o.append(tube(np.array([(q, E - .002 + dw(q), -.2585) for q in x]), .0024, 6, 'metal', caps=False))
        o += zone(x, lambda q: [(E + .000 + dw(q), -.262), (E + .006 + dw(q), -.300), (E + .012 + dw(q), -.348)], 'wood', 5)
        o.append(tube(np.array([(q, E + .008 + dw(q), -.3515) for q in x]), .0024, 6, 'metal', caps=False))
        o += zone(x, lambda q: [(E + .006 + dw(q), -.355), (E - .024 + dw(q), -.374), (E - .028 + dw(q), -.402), (E + .000 + dw(q), -.45), (E + .075, -.54), (E + .16, -.64)], 'leather2', 14, rows=(.018,))
        for x0 in (.272, XL + .10, XL + .27): o += round_vent(.036, lbasis(E + .002 + dw(x0), -.304, x0, 8, 0))
        for i, x0 in enumerate((CX - .075, CX, CX + .075)):                              # three small round gauges on the pad
            m = lbasis(.862, -.2045, x0, 10, 18 + (CX - x0) * -30); r = .031
            o += [p.xf(m) for p in (lathe([(r - .004, -.05), (r, -.02), (r, .004), (r - .0012, .006), (r - .0045, .006), (r - .0055, .0015)], 32, 'metal'), lathe([(r - .005, .0015), (0, .0016)], 32, 'screen'))]
            for k in range(9): t = rad(225 - k * 33.75); o.append(rbox((.0052, .0009, .0004), 0, 'stitch', m=m @ Tm(math.cos(t) * .0215, math.sin(t) * .0215, .0019) @ Rm('z', math.degrees(t))))
            t = rad((150, 95, 60)[i]); o.append(prism([(-.004, -.0009), (.0185, -.0003), (.0185, .0003), (-.004, .0009)], .0006, .0002, 'accent').xf(m @ Tm(0, 0, .003) @ Rm('z', math.degrees(t)))); o.append(lathe([(.0032, .0017), (.0032, .0042), (0, .0046)], 10, 'trim').xf(m))
    else:
        o += zone(x, top(E, roll=.012), 'fabric', 14, (0, 1))
        o += zone(x, lambda q: [(E + .012 + dw(q), -.243), (E + .020 + dw(q), -.30), (E + .030 + dw(q), -.365)], 'carbon', 5, tk=.002)
        o += zone(x, lambda q: [(E + .030 + dw(q), -.369), (E + .05 + dw(q), -.44), (E + .13, -.56), (E + .18, -.66)], 'trim', 6)
        for i in range(12): q = XL + .05 + i * .125; o.append(lathe([(.0045, 0), (.0045, .0016), (.0024, .0026), (0, .0026)], 8, 'metal').xf(lbasis(E + .0125 + dw(q), -.2515, q, 8)))
        for x0 in (.272, XL + .10): o += round_vent(.031, lbasis(E + .014 + dw(x0), -.303, x0, 10, 0), 'trim')
        r = .019; bar = [(XL + .03, .845, -.405), (XR - .03, .845, -.405)]; o += tube(np.linspace(*[np.array(b) for b in bar], 12), r, 14, 'metal')                                    # roll cage
        for s, X0 in ((-1, XL), (1, XR)):
            L = catmull([(X0 - s * .040, .93, -.95), (X0 - s * .040, .90, -.40), (X0 - s * .042, .88, -.23), (X0 - s * .085, .60, .045), (X0 - s * .130, .41, .150), (X0 - s * .155, .10, .172), (X0 - s * .155, -.42, .170)], 34); o += tube(L, r, 14, 'metal')
            for a, b in ((.44, .60),): k = slice(int(34 * a), int(34 * b)); o += tube(L[k], r + .009, 14, 'fabric')                                                                  # padding
        o += tube(np.array([(XL + .125, .425, .148), (XR - .125, .425, .148)]) + (0, 0, .004), r, 14, 'metal')
        for i, x0 in enumerate((-.80, -.68)): o.append(lathe([(.020, 0), (.020, .008), (.017, .011), (.010, .011), (.010, .004), (0, .004)], 20, 'accent' if i == 0 else 'metal').xf(lbasis(E + .015, -.305, x0, 10)))
    o += cluster_housing(style) + shroud('trim' if style != 'race' else 'carbon') + nav_housing(style) + climate(style) + tub('fabric' if style != 'race' else 'trim')
    if style == 'race': o += race_tunnel()
    else: o += console(style, 'leather', 'leather2', dict(sport='carbon', lux='wood', classic='wood')[style])
    st = dict(sport='carbon', lux='wood', classic='wood', race='carbon')[style]
    for s in (1, -1): o += door_card(style, s, 'leather', st, 'leather2', 'trim')
    o += seat(style, 0, cl[0], cl[1]) + seat(style, 2 * CX, cl[0], cl[1])
    return flatten(o)
def race_tunnel():
    o = []; w = .10; G = [[(CX - s * h, y, z) for s, h, z in ((1, w + .03, -.80), (1, w, -.60), (1, w - .02, -.575), (-1, w - .02, -.575), (-1, w, -.60), (-1, w + .03, -.80))] for y in (1.1, .6, .1, -.4)]; o.append(grid(G, 'trim', ang=30, flip=False))
    o.append(prism(rrect(.12, .22, .01, 3), .004, .001, 'carbon').xf(Tm(CX, .47, -.575))); o += tube(np.array([(CX + .07, .36, -.57), (CX + .07, .33, -.42)]), .008, 10, 'metal'); o += tube(np.array([(CX + .07, .33, -.42), (CX + .07, .315, -.33)]), .014, 12, 'accent')     # hydraulic hand brake
    return flatten(o)

# ================================================================================================ SHELL, MIRRORS, SHIFTER, CHARMS
def pillar_parts():
    o = []
    def sec(w, h): return round_poly([(-w * .5, -h * .5), (w * .42, -h * .5), (w * .5, h * .1), (w * .18, h * .5), (-w * .5, h * .42)], [.012, .010, .012, .010, .010], 3)
    for s in (1, -1):
        k = lambda x: CX + s * x; A = catmull([(k(.752), 1.10, -.262), (k(.738), .985, -.180), (k(.712), .80, -.040), (k(.682), .64, .075), (k(.652), .505, .158), (k(.630), .36, .205), (k(.616), .12, .226), (k(.612), -.50, .222)], 34)
        t = np.linspace(0, 1, 34); w = np.interp(t, (0, .25, .5, .62, 1), (.088, .076, .074, .070, .066)); h = np.interp(t, (0, .5, 1), (.060, .055, .050)); up = unit(np.array([(-s * .72, -.35, -.25)] * 34)); S = np.array([sec(a, b) for a, b in zip(w, h)])
        S = S if s > 0 else S * (-1, 1); o.append(sweep(A, S, 'headliner', up=up, ang=50))
        T, Sd, U = frames(A, False, up)
        for sg, off in ((-1, .47), (1, .44)):                                         # rubber seals against the glass
            L = A + Sd * (sg * s * w * off)[:, None] - U * (h * .42)[:, None]; o.append(sweep(L, circle(.011, 8, .009), 'trim', up=up, caps=False))
        sill = np.array([(k(.758), y, -.262 + .010 * smooth01((.4 - y) / .8)) for y in np.linspace(1.10, -.55, 18)])                                                # door top
        o.append(sweep(sill, [(-.034 * s, -.02), (-.034 * s, .004), (-.030 * s, .012), (-.020 * s, .0165), (.004 * s, .018), (.004 * s, .013), (.010 * s, .013), (.012 * s, .021), (.018 * s, .022), (.021 * s, .013), (.06 * s, .008), (.07 * s, -.03)], 'trim', up=(0, 0, 1), ang=40))
        q = np.array([(k(.744), 1.02, -.245), (k(.738), .800, -.245), (k(.7365), .795, -.236), (k(.722), .905, -.110)]); n = V3(-s, 0, 0) * .005; q2 = q + n; F = [(0, 1, 2, 3)] if s < 0 else [(3, 2, 1, 0)]; o.append(Part(q2, F, 'trim'))      # sail panel
        e = [q2, q - n]; V = np.concatenate(e); F = [(i, i + 4, (i + 1) % 4 + 4, (i + 1) % 4) for i in range(4)]; o.append(Part(V, F if s < 0 else [f[::-1] for f in F], 'trim', 20)); o.append(Part(q - n, [(3, 2, 1, 0)] if s < 0 else [(0, 1, 2, 3)], 'trim'))
        o.append(sweep(np.array([(k(.745), -.36, -.26), (k(.715), -.40, 0), (k(.64), -.44, .215)]), rrect(.11, .05, .015, 2), 'headliner', up=(0, 1, 0)))                       # B-pillar
    X = np.linspace(-.66, .66, 21); hd = np.array([(CX + a, .600 - .10 * (a / .66) ** 2, .204 - .040 * (a / .66) ** 2) for a in X])                                    # header rail and roof lining
    o.append(sweep(hd, round_poly([(-.030, -.016), (.028, -.012), (.032, .014), (-.032, .016)], .008, 3), 'headliner', up=(0, 0, 1))); L = hd + (0, .032, -.004); o.append(sweep(L, circle(.010, 8, .008), 'trim', up=(0, 0, 1), caps=False))
    G = np.array([[(CX + a, (.600 - .10 * (a / .66) ** 2) * (1 - t) - .55 * t, .206 - .040 * (a / .66) ** 2 + .045 * math.sin(pi * min(t * 1.4, 1) * .5) * (1 - .8 * (a / .66) ** 4)) for t in np.linspace(0, 1, 7)] for a in X]); o.append(grid(G, 'headliner', flip=False))
    for c in (0, 2 * CX):                                                              # sun visors
        m = Tm(c, .490, .190) @ Rm('x', -7); o.append(rbox((.36, .15, .018), .008, 'headliner', 2, m)); o += tube(np.array([(c - .19, .553, .187), (c + .19, .553, .187)]), .0045, 8, 'trim')
    c = np.array([(q, *ws(q)) for q in np.linspace(XL - .02, XR + .02, 25)]); o.append(sweep(c + (0, .004, -.004), [(-.030, -.010), (.03, -.008), (.03, .004), (-.012, .006), (-.030, .000)], 'trim', up=(0, 0, 1), caps=False))   # cowl strip
    return flatten(o)
MR = dict(R=V3(.572, .865, -.160), L=V3(2 * CX - .572, .865, -.160), C=V3(-.355, .645, .105))
def mirror_frame(k):
    t = {'R': V3(-.05, 0, .01), 'L': V3(.35, 0, .01), 'C': V3(-.02, 0, 0)}[k]; return look(MR[k], t)
def mirror_outline(k, n=48):
    a = np.arange(n) * tau / n; c, s = np.cos(a), np.sin(a)
    if k == 'C': return np.stack([np.sign(c) * np.abs(c) ** .42 * .121, np.sign(s) * np.abs(s) ** .55 * .0315 + .0035 * (1 - np.abs(c) ** 2)], 1)
    x = np.sign(c) * np.abs(c) ** .82 * .094; y = np.sign(s) * np.abs(s) ** .80 * (.0565 + .006 * c * (1 if k == 'R' else -1)); return np.stack([x, y], 1)
def mirror_parts(k):
    P = mirror_outline(k); n = len(P); m = mirror_frame(k); o = []; s = -1 if k == 'L' else 1
    prof = [(.0045, .0040, 0), (.0015, .0045, 0), (-.0025, .0030, 0), (-.0055, -.002, 0), (-.0070, -.012, 0), (-.0060, -.030, .003), (.002, -.048, .008), (.018, -.062, .012), (.036, -.070, .014)] if k != 'C' else [(.003, .0022, 0), (.0008, .0030, 0), (-.0020, .0016, 0), (-.0032, -.004, 0), (-.002, -.012, 0), (.005, -.021, 0), (.015, -.025, 0)]
    G = [np.c_[offset_poly(P, d) + (sh * s, 0), np.full(n, z)] for d, z, sh in prof]; G = [np.c_[offset_poly(P, prof[0][0] + .0005), np.full(n, -.0045)]] + G; o.append(grid(np.array(G), 'trim', cv=True, ang=45)); o.append(Part(G[-1], [tuple(range(n))[::-1]], 'trim'))
    o = [p.xf(m) for p in o]
    if k == 'C':
        a = ap(m, (0, .012, -.022)); b = V3(CX + .004, .655, .176); o += tube(catmull([a, a * .5 + b * .5 + (0, .006, 0), b], 8), .0075, 10, 'trim'); o.append(rbox((.05, .06, .022), .008, 'trim', 2, Tm(*b)))
        o.append(prism([(-.010, -.004), (.010, -.004), (.007, .004), (-.007, .004)], .004, .001, 'trim').xf(m @ Tm(0, -.0325, -.006)))
    else:
        sx = 1 if k == 'R' else -1; dx = CX + sx * .748; L = catmull([(dx, .875, -.222), (dx + sx * .06, .885, -.215), (MR[k][0] - sx * .045, .905, -.196)], 9)
        o.append(sweep(L, circle(.030, 16, .014), 'trim', up=(0, 0, 1), scale=np.linspace(1.15, .85, 9)))
    return flatten(o)
def glass_face(name, P, m, mat, w=None, h=None):
    P = np.asarray(P, dtype=np.float64); lo, hi = P.min(0), P.max(0); return node(name, [flat(P, mat, (P - lo) / (hi - lo)).xf(m)], m @ np.linalg.inv(T2B))
SHIFT_O = V3(CX, .50, -.548)
def shifter_parts():
    o = [tube(np.array([(0, 0, -.01), (0, 0, .075)]), .0055, 12, 'metal')]; f = lambda Q: smin(ellipsoid(Q, (0, 0, 92), (21, 25, 24)), cap(Q, (0, 0, 66), (0, 0, 84), 11, 15), 10)
    o.append(sdf_part(f, (-30, -32, 50), (30, 32, 122), 1.6, 520, 'leather', unitk=.001)); o.append(lathe([(.0125, 0), (.0125, .0015), (.010, .002), (0, .0024)], 20, 'metal').xf(Tm(0, -.004, .1145) @ Rm('x', 5))); o.append(emblem(.0085, 'accent').xf(Tm(0, -.004, .1168) @ Rm('x', 5)))
    G = []; n = 32; t = np.arange(n) * tau / n
    for k in range(9): z = k / 8; r = .030 * (1 - z) ** .8 + .0085 + .0028 * (k % 2) * (1 - z); G.append(np.stack([np.cos(t) * r * (1 + .05 * (1 - z) * np.sin(4 * t)), np.sin(t) * r * 1.45 ** (1 - z), np.full(n, z * .055 - .002)], 1))
    o.append(grid(G, 'leather2', cv=True, ang=60, flip=True)); return [p.xf(Tm(*SHIFT_O)) for p in flatten(o)]
CHARM = V3(-.355, .640, .070)
def charm(kind):
    """Local three.js axes: hangs along -Y from the origin, +Z to the driver. Millimetres in the fields."""
    cord = lambda L, r=.0007, mat='stitch': tube(np.array(L, dtype=float), r, 5, mat); o = []
    if kind == 'dice':
        o += cord([(0, 0, 0), (-.004, -.02, 0), (-.013, -.045, .002)]) + cord([(0, 0, 0), (.006, -.03, 0), (.016, -.065, -.004)])
        for c, r in (((-.014, -.0595, .002), (12, 24, 8)), ((.018, -.0795, -.004), (-10, -32, -7))):
            m = Tm(*c) @ Rm('z', r[2]) @ Rm('y', r[1]) @ Rm('x', r[0]); s = .0285; o.append(rbox((s,) * 3, .0045, 'accent', 3, m)); h = s / 2 + .0001; d = .0072
            fc = {0: (eye4(), [(0, 0)]), 1: (Rm('y', 90), [(-1, -1), (1, 1)]), 2: (Rm('x', -90), [(-1, -1), (0, 0), (1, 1)]), 3: (Rm('x', 90), [(-1, -1), (1, 1), (-1, 1), (1, -1)]), 4: (Rm('y', -90), [(-1, -1), (1, 1), (-1, 1), (1, -1), (0, 0)]), 5: (Rm('y', 180), [(a, b) for a in (-1, 1) for b in (-1, 0, 1)])}
            for q, pts in fc.values(): o += [lathe([(.0027, 0), (.0021, .0006), (0, .0008)], 10, 'stitch').xf(m @ q @ Tm(a * d, b * d, h)) for a, b in pts]
    elif kind == 'omamori':
        o += cord([(0, 0, 0), (-.0015, -.02, 0), (0, -.040, 0)], .0009) + cord([(0, 0, 0), (.0015, -.02, 0), (0, -.040, 0)], .0009); P = ccw(round_poly([(-15, -88), (15, -88), (15, -52), (9, -44), (-9, -44), (-15, -52)], 2.5, 3))
        f = lambda Q: poly_field(Q, P, -4.2, 4.2, 3.4); o.append(sdf_part(f, (-19, -92, -7), (19, -40, 7), 1.0, 420, 'accent', unitk=.001)); q = offset_poly(P, 2.6) * .001
        for s in (1, -1):
            m = eye4() if s > 0 else Rm('y', 180); o.append(prism(rrect(.0125, .029, .0012, 2), .0006, .0002, 'stitch').xf(m @ Tm(0, -.068, .0041))); 
            for i, w in enumerate((.007, .008, .006, .008)): o.append(rbox((w, .0011, .0004), 0, 'trim', m=m @ Tm(0, -.0585 - i * .0062, .0049))); o.append(rbox((.0011, .0042, .0004), 0, 'trim', m=m @ Tm((-1) ** i * .0012, -.0592 - i * .0062, .0049)))
            for x in (-1, 1): L = catmull([(0, -.0465, .0045), (x * .006, -.0415, .0050), (x * .0088, -.0468, .0050), (x * .0045, -.0500, .0050), (0, -.0465, .0052)], 14); o.append(tube(L, .0010, 6, 'stitch')[0].xf(m)) if s > 0 else None
        for x in (-1, 1): o += cord([(0, -.0465, .0050), (x * .003, -.055, .0056), (x * .0045, -.0635, .0050)], .0009)
        o.append(lathe([(0, -.006), (.004, -.0045), (.0058, 0), (.004, .0045), (0, .006)], 16, 'metal').xf(Tm(0, -.0965, 0) @ Rm('x', 90))); o.append(rbox((.0085, .0009, .0125), 0, 'trim', m=Tm(0, -.100, 0))); o += cord([(0, -.087, 0), (0, -.092, 0)])
    else:
        # a sitting caracal: our own mascot
        o += cord([(0, 0, 0), (.0008, -.016, 0), (0, -.031, 0)]); E = ellipsoid; o += tube(np.c_[circle(.0032, 14), np.zeros(14)] @ np.eye(3) + (0, -.0315, 0), .0006, 5, 'metal', True)
        def body(Q):
            ax = np.abs(Q[:, 0]); q = Q.copy(); q[:, 0] = ax; d = E(Q, (0, -78, -1), (11.5, 16, 10.5)); d = smin(d, E(Q, (0, -50, 1.5), (13.2, 11.6, 11.2)), 3.0); d = smin(d, E(q, (9.5, -86, 1), (6.2, 8.5, 9)), 3)
            d = smin(d, cap(q, (4.6, -76, 7), (4.8, -91, 9.5), 3.3, 3.0), 2); d = smin(d, E(q, (4.9, -92.5, 11.5), (3.5, 2.5, 4.6)), 1.5); d = smin(d, E(q, (3.2, -55, 11), (4.4, 3.5, 3.6)), 2)
            t = np.clip((-34 - Q[:, 1]) / -10, 0, 1); ear = cap(q, (8.2, -42, 0), (12.2, -29.5, -1), 4.4, .9); d = smin(d, np.maximum(ear, np.abs(Q[:, 2] + .5) - 2.4), 2.0); return smin(d, cap(Q, (10, -90, -7), (17, -84, 2), 2.4, 2.0), 3)
        o.append(sdf_part(body, (-24, -98, -18), (24, -22, 20), .8, 1500, 'skin', unitk=.001)); sh = lambda reg, th, lo, hi, mt, n: o.append(sdf_part(lambda Q: smax(smax(body(Q) - th, reg(Q), .3), -(body(Q) + .5), .2), lo, hi, .45, n, mt, keep=lambda C: body(C.astype(np.float32)) > .06, unitk=.001))
        for s in (-1, 1):
            o.append(sdf_part(lambda Q: np.minimum(cap(Q, (s * 12.0, -30.5, -1), (s * 13.6, -22.5, -.5), 1.0, .35), cap(Q, (s * 12.0, -30.5, -1), (s * 15.4, -23.8, -1), .9, .3)), (min(s * 9, s * 18), -34, -4), (max(s * 9, s * 18), -20, 3), .35, 130, 'trim', unitk=.001))
            sh(lambda Q: E(Q, (s * 10, -37.5, 3), (2.4, 6, 3.4), None), .25, (min(s * 5, s * 15), -46, -2), (max(s * 5, s * 15), -29, 6), 'trim', 70)
            o.append(lathe([(.0024, 0), (.0021, .0009), (.0012, .0014), (0, .0016)], 14, 'metal').xf(Tm(s * .0052, -.0483, .0113) @ Rm('y', s * 24) @ Rm('x', 8))); o.append(lathe([(.0014, .0013), (.001, .0021), (0, .0023)], 10, 'trim').xf(Tm(s * .0052, -.0483, .0113) @ Rm('y', s * 24) @ Rm('x', 8)))
            o.append(rbox((.0058, .0011, .0010), .0003, 'trim', m=Tm(s * .0054, -.0453, .0120) @ Rm('y', s * 24) @ Rm('z', s * -10)))
        sh(lambda Q: E(np.c_[np.abs(Q[:, 0]), Q[:, 1:]], (3.0, -56, 13), (4.2, 3.2, 5)), .25, (-10, -62, 4), (10, -50, 18), 'stitch', 160); o.append(prism([(0, -.0013), (.0021, .0009), (-.0021, .0009)], .0012, .0004, 'accent').xf(Tm(0, -.0535, .0137) @ Rm('x', -12)))
        ring = lambda Q: np.maximum(np.abs(Q[:, 1] + 62.5 + .12 * Q[:, 2]) - 1.7, -1e3); o.append(sdf_part(lambda Q: smax(smax(body(Q) - 1.0, ring(Q), .5), -(body(Q) + .6), .2), (-18, -70, -16), (18, -56, 16), .6, 320, 'accent', keep=lambda C: body(C.astype(np.float32)) > .1, unitk=.001)); o.append(lathe([(0, -.0026), (.0018, -.0018), (.0026, 0), (.0018, .0018), (0, .0026)], 12, 'metal').xf(Tm(0, -.0665, .0135) @ Rm('x', 90)))
    return [p.xf(Tm(*CHARM) @ T2B) for p in flatten(o)]

# ================================================================================================ ASSEMBLY
STYLES = ('sport', 'lux', 'classic', 'race')
IT = np.linalg.inv(T2B)
HAND_ANGLE = 14                                                                    # degrees above 3 and 9 o'clock in the rest pose
SHOULDER = {1: V3(.205, .10, -.300), -1: V3(-.205, .10, -.300)}
def grip_node(theta): return W2B @ Tm(RIM_R * math.cos(rad(theta)), RIM_R * math.sin(rad(theta)), 0) @ Rm('z', theta + 90) @ IT
def bone(a, b, hint):
    """three.js style bone: origin a, -Z to b, +Y near the hint."""
    z = -unit(b - a); y = unit(hint - z * (hint @ z)); return basis(np.cross(y, z), y, z, a) @ IT
def arm_pose(s, M, wrist, dorsal):
    W = ap(M @ T2B, wrist * (s, 1, 1)); S = SHOULDER[s]; v = W - S; L = np.linalg.norm(v); L2 = min(L, FORE_L + UPPER_L - .002); d = v / L; h = V3(s * .75, -.25, -1); h = unit(h - d * (h @ d))
    a = (UPPER_L ** 2 - FORE_L ** 2 + L2 ** 2) / (2 * L2); E = S + d * a + h * math.sqrt(max(UPPER_L ** 2 - a * a, 0)); D = (M @ T2B)[:3, :3] @ (dorsal * (s, 1, 1))
    return bone(S, E, V3(s, 0, .2)), bone(E, W, D), E, W
def build():
    only = set((opt('--only') or '').split(',')) - {''}; want = lambda *n: not only or any(q in only for q in n)
    bpy.ops.wm.read_factory_settings(use_empty=True); out = os.path.abspath(opt('--out', os.path.join(ROOT, 'public', 'models', 'cockpit.glb')))
    for s in STYLES:
        if want('dash_' + s, s): node('dash_' + s, dash_parts(s))
        if want('wheel_' + s, s): node('wheel_' + s, wheel_parts(s), WHEEL_M, extras=dict(rimRadius=RIM_R, tubeRadius=RIM_r))
    if want('shell'):
        node('pillars', pillar_parts())
        for k in 'RLC':
            m = mirror_frame(k); nm = 'center' if k == 'C' else k; node('mirror_' + nm, mirror_parts(k), Tm(*MR[k])); glass_face('mirror_glass_' + k, offset_poly(mirror_outline(k), .0040 if k != 'C' else .0028), m, 'mirror')
        glass_face('screen_cluster', rrect(*CLUSTER_S, .0001, 1)[::1], CLUSTER_M, 'screen'); glass_face('screen_nav', rrect(*NAV_S, .0001, 1), NAV_M, 'screen')
        node('paddles', paddle_parts(), WHEEL_M); node('stalks', stalk_parts(), WHEEL_M); node('shifter', shifter_parts(), Tm(*SHIFT_O))
        for c in ('dice', 'omamori', 'caracal'): node('charm_' + c, charm(c), Tm(*CHARM))
    if want('driver'):
        H, w, d = build_hands(); A = build_arms(); m = grip_matrix(); dors = unit(m[:3, :3] @ V3(0, 0, 1)); ex = dict(wrist=[float(v) for v in w], forearmDir=[float(v) for v in d], dorsal=[float(v) for v in dors])
        for s, k in ((1, 'R'), (-1, 'L')):
            M = grip_node(HAND_ANGLE if s > 0 else 180 - HAND_ANGLE); node('hand_' + k, H['hand_' + k], M, inv=False, extras={a: [b[0] * s, b[1], b[2]] for a, b in ex.items()}); U, F, E, W = arm_pose(s, M, w, dors)
            node('upperarm_' + k, A['upperarm_' + k], U, inv=False, extras=dict(length=UPPER_L)); node('forearm_' + k, A['forearm_' + k], F, inv=False, extras=dict(length=FORE_L))
            f = (M @ T2B)[:3, :3] @ (d * (s, 1, 1)); print('   arm', k, 'elbow', np.round(E, 3), 'wrist', np.round(W, 3), 'bend at the wrist', round(math.degrees(math.acos(np.clip(unit(E - W) @ f, -1, 1)))), 'deg')
        node('hand_open_L', H['hand_open_L'], Tm(-.20, .46, -.17) @ Rm('z', 8), inv=False)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True, export_normals=True, export_texcoords=True, export_tangents=False, export_animations=False, export_cameras=False, export_lights=False, export_extras=True, export_materials='EXPORT', export_image_format='NONE')
    print('TOTAL', sum(STATS.values()), 'tris', round(os.path.getsize(out) / 1e6, 2), 'MB', f'{time.time() - T0:.0f}s'); print({k: v for k, v in STATS.items()})

# ================================================================================================ PREVIEW FROM THE EYE POINT
def view():
    """Renders a GLB from the driver's eye (camera at the origin, 75 degrees wide, 6 degrees down) with a stand-in road."""
    src, dst = os.path.abspath(ARGV[1]), os.path.abspath(ARGV[2]); W = int(opt('--w', 1280)); H = W * 9 // 16; styles = opt('--style', 'sport').split(','); light = opt('--light', 'night'); cams = opt('--cam', 'eye').split(';'); show = opt('--show', '').split(','); steer = float(opt('--steer', 0))
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src); sc = bpy.context.scene; O = {o.name: o for o in sc.objects}
    def pm(n, c, e=0, r=.5): m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = e; return m
    for m in bpy.data.materials:
        n = m.name.split('.')[0]; m.use_nodes = True; T = m.node_tree; b = T.nodes.get('Principled BSDF')
        if not b: continue
        g = {'leather': (900, .10), 'leather2': (900, .10), 'glove': (1500, .12), 'glove2': (1500, .08), 'sleeve': (1700, .2), 'headliner': (2500, .15), 'fabric': (1800, .15), 'trim': (3000, .04), 'skin': (900, .05)}.get(n)
        if g:                                                                      # grain, as the game's own materials will have
            t = T.nodes.new('ShaderNodeTexVoronoi' if 'leather' in n else 'ShaderNodeTexNoise'); t.inputs['Scale'].default_value = g[0]; c = T.nodes.new('ShaderNodeTexCoord'); u = T.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value = g[1]; u.inputs['Distance'].default_value = .0005
            T.links.new(c.outputs['Object'], t.inputs['Vector']); T.links.new(t.outputs[0], u.inputs['Height']); T.links.new(u.outputs['Normal'], b.inputs['Normal'])
    for nm, f, c in (('screen_cluster', 'cluster.png', (.05, .12, .2)), ('screen_nav', 'nav.png', (.05, .1, .16))):
        if nm in O:
            m = pm(nm, c, .5, .1); p = os.path.join(ROOT, 'shots', 'cp', f)
            if os.path.exists(p): t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(p); b = m.node_tree.nodes['Principled BSDF']; m.node_tree.links.new(t.outputs[0], b.inputs['Emission Color']); m.node_tree.links.new(t.outputs[0], b.inputs['Base Color']); b.inputs['Emission Strength'].default_value = 1.0
            O[nm].data.materials[0] = m
    col = bpy.data.collections.new('road'); sc.collection.children.link(col)
    def quad(x0, x1, y0, y1, z, m, vert=None):
        me = bpy.data.meshes.new('q'); me.from_pydata([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)] if vert is None else [(x0, y0, z), (x1, y1, z), (x1, y1, vert), (x0, y0, vert)], [], [(0, 1, 2, 3)]); me.materials.append(m); o = bpy.data.objects.new('q', me); col.objects.link(o); return o
    G = -1.12; day = light == 'studio'; quad(-40, 40, -60, 300, G, pm('road', (.03, .03, .034) if not day else (.18, .18, .19), 0, .25))
    for x in (-5.6, -2.0, 1.6, 5.2): [quad(x - .07, x + .07, y, y + 3, G + .01, pm('ln', (.8, .8, .75), .25, .5)) for y in range(-20, 120, 9)]
    lm = pm('lamp', (1, .72, .42), 28 if not day else 5); lw = pm('lamp2', (.7, .85, 1), 22 if not day else 5)
    for y in range(-30, 200, 16): quad(6.6, 7.4, y, y + 1.6, 7.5, lm); quad(-9.6, -8.8, y + 8, y + 9.6, 7.5, lw)
    wm = [pm('w%d' % i, c, e) for i, (c, e) in enumerate((((.5, .35, .2), .35), ((.15, .2, .3), .2), ((.06, .05, .07), .1), ((.9, .2, .35), 1.2)))]
    rng = np.random.default_rng(3)
    for s in (-1, 1):
        for y in range(-20, 200, 7): quad(s * 14, s * 14, y, y + 6.2, G, wm[2], 14)
        for _ in range(150): y, z = rng.uniform(-20, 190), rng.uniform(0, 12); quad(s * 13.9, s * 13.9, y, y + rng.uniform(.6, 2), z, wm[rng.choice([0, 1, 3], p=[.6, .35, .05])], z + 1.1)
    hood = pm('hood', (.35, .01, .012), 0, .2); me = bpy.data.meshes.new('hd'); X = np.linspace(-.8, .8, 21); Y = np.linspace(1.3, 2.9, 12); V = [(CX + x, y, -.235 - .05 * (abs(x) / .8) ** 3 - .09 * ((y - 1.3) / 1.6) ** 2) for y in Y for x in X]; me.from_pydata(V, [], [(j * 21 + i, j * 21 + i + 1, (j + 1) * 21 + i + 1, (j + 1) * 21 + i) for j in range(11) for i in range(20)]); me.materials.append(hood); me.shade_smooth(); col.objects.link(bpy.data.objects.new('hd', me))
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.05, .035, .07, 1) if not day else (.75, .82, .95, 1); bg.inputs[1].default_value = .35 if not day else 1.0
    def lamp(p, e, r, c): l = bpy.data.lights.new('l', 'POINT'); l.energy = e; l.shadow_soft_size = r; l.color = c; o = bpy.data.objects.new('l', l); o.location = p; col.objects.link(o); return o
    lamp((CX, -.05, .10), .55 if not day else 3, .12, (1, .85, .7)); lamp((.8, 1.5, .9), 5 if not day else 0, .1, (1, .75, .5)); lamp((-1.8, 1.8, 1.2), 5 if not day else 0, .1, (.6, .8, 1))
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.clip_start = .02; cam.data.sensor_width = 36
    sc.render.engine = 'CYCLES'; sc.cycles.samples = int(opt('--spp', 64)); sc.cycles.use_denoising = True
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
        for d in pr.devices: d.use = d.type != 'CPU'
        sc.cycles.device = 'GPU'
    except Exception as e: print('CPU render', e)
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = float(opt('--exp', 1.0 if day else 1.8)); sc.render.resolution_x = W; sc.render.resolution_y = H; tiles = []
    if steer:                                                                      # turn the wheel with both hands on it
        R = Matrix(W2B @ Rm('z', steer) @ np.linalg.inv(W2B)); A = [O.get('hand_' + k) for k in 'RL']
        for n, o in O.items():
            if n.startswith('wheel_') or n in ('paddles', 'hand_R', 'hand_L'): o.matrix_world = R @ o.matrix_world
        for s, h in zip((1, -1), A):
            e = [np.array(h[k][:]) * (s, 1, 1) for k in ('wrist', 'dorsal')]; U, F, _, _ = arm_pose(s, np.array(h.matrix_world), e[0], e[1]); k = 'R' if s > 0 else 'L'; O['upperarm_' + k].matrix_world = Matrix(U); O['forearm_' + k].matrix_world = Matrix(F)
    for st in styles:
        for n, o in O.items():
            hid = (n.startswith(('dash_', 'wheel_')) and not n.endswith('_' + st)) or (n.startswith('charm_') and n not in show) or (n == 'hand_open_L' and n not in show) or (n in ('paddles', 'stalks') and st == 'classic' and n == 'paddles')
            if 'hand_open_L' in show and n in ('hand_L', 'forearm_L', 'upperarm_L'): hid = True
            if 'nohands' in show and n.startswith(('hand_', 'forearm_', 'upperarm_')): hid = True
            o.hide_render = hid
        for c in cams:                                                             # eye | eye:yaw,pitch[,fov] | x,y,z>x,y,z@fov
            if c.startswith('eye'):
                a = [float(v) for v in c[4:].split(',')] if ':' in c else [0, -6]; cam.location = (0, 0, 0); cam.rotation_euler = (rad(90 + a[1]), 0, rad(-a[0])); cam.data.angle = rad(a[2] if len(a) > 2 else 75)
            else:
                q, f = c.split('@'); p, t = [Vector([float(v) for v in k.split(',')]) for k in q.split('>')]; cam.location = p; cam.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler(); cam.data.angle = rad(float(f))
            f = dst + f'.{len(tiles)}.png'; sc.render.filepath = f; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(f); tiles.append(np.array(im.pixels[:], dtype=np.float32).reshape(H, W, 4)); bpy.data.images.remove(im); os.remove(f)
    n = int(opt('--cols', min(2, len(tiles))))
    while len(tiles) % n: tiles.append(np.zeros_like(tiles[0]))
    Z = np.concatenate([np.concatenate(tiles[r:r + n], 1) for r in range(0, len(tiles), n)][::-1]); im = bpy.data.images.new('s', Z.shape[1], Z.shape[0]); im.pixels = Z.ravel(); im.filepath_raw = dst; im.file_format = 'PNG'; im.save(); print('VIEW', dst)
if ARGV and ARGV[0] == 'build': build()
elif ARGV and ARGV[0] == 'view': view()
