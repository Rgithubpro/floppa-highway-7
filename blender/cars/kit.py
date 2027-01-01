"""The car kernel. A body is a formula, not a pile of boxes: a side, a top, a front, a rear and a glasshouse, each a smooth drawn surface,
joined with rounded edges of a chosen radius. From that formula come the mesh, exact normals and the place of every detail.
x = right, y = forward, z = up, in metres; the road is z = 0 and y = 0 lies halfway between the axles. Only the right half is built."""
import os
os.environ.setdefault("OMP_NUM_THREADS", "2")
import math, struct, json, subprocess, tempfile
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
step01 = lambda x: (lambda t: t * t * t * (t * (6 * t - 15) + 10))(np.clip(x, 0, 1))


# ── drawn lines ──────────────────────────────────────────────────────────────
def pchip(xs, ys, x):
    """Smooth line through points without overshoot; runs on straight past both ends."""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    if len(xs) == 1: return np.full(np.shape(x), ys[0])
    h = np.diff(xs); d = np.diff(ys) / h; m = np.zeros(len(xs)); m[0], m[-1] = d[0], d[-1]
    if len(xs) > 2:
        w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]; ok = d[:-1] * d[1:] > 0
        with np.errstate(divide='ignore', invalid='ignore'): m[1:-1] = np.where(ok, (w1 + w2) / (w1 / d[:-1] + w2 / d[1:]), 0)
        for e, a, b, ha, hb in ((0, 0, 1, h[0], h[1]), (-1, -1, -2, h[-1], h[-2])):
            v = ((2 * ha + hb) * d[a] - ha * d[b]) / (ha + hb); m[e] = 0 if v * d[a] <= 0 else (3 * d[a] if d[a] * d[b] <= 0 and abs(v) > 3 * abs(d[a]) else v)
    i = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2); t = (x - xs[i]) / h[i]; u = np.clip(t, 0, 1)
    v = (1 + 2 * u) * (1 - u) ** 2 * ys[i] + u * (1 - u) ** 2 * h[i] * m[i] + u * u * (3 - 2 * u) * ys[i + 1] + u * u * (u - 1) * h[i] * m[i + 1]
    return v + np.where(t < 0, t * h[0] * m[0], 0) + np.where(t > 1, (t - 1) * h[-1] * m[-1], 0)


def blur1(v, s, h):
    """Gaussian blur of the last axis; the ends run on straight."""
    n = int(3.2 * s / h) + 1
    if s < h * .6: return v
    k = np.exp(-.5 * (np.arange(-n, n + 1) * h / s) ** 2); k /= k.sum(); a, b = v[..., :1], v[..., -1:]; da, db = v[..., 1:2] - a, b - v[..., -2:-1]; r = np.arange(1, n + 1)
    p = np.concatenate([a - da * r[::-1], v, b + db * r], -1); m = p.shape[-1]; f = np.fft.irfft(np.fft.rfft(p, m + 2 * n) * np.fft.rfft(k, m + 2 * n), m + 2 * n)
    return f[..., 2 * n:2 * n + v.shape[-1]]


class Line:
    """v(t) through points (t, v[, soft]); soft = how far a corner is rounded, in metres. A plain number is a constant."""
    H = .002
    def __init__(s, pts, soft=.05, straight=False, lo=-3.3, hi=3.3):
        s.lo, s.c = lo, None
        if not isinstance(pts, (list, tuple)): s.c = float(pts); return
        P = sorted([(p[0], p[1], p[2] if len(p) > 2 and p[2] is not None else soft) for p in pts]); t = np.arange(lo, hi, s.H); xs, ys, so = (np.array(c, float) for c in zip(*P))
        v = np.interp(t, xs, ys) if straight else pchip(xs, ys, t)
        if straight and len(xs) > 1: v = v + np.where(t < xs[0], (t - xs[0]) * (ys[1] - ys[0]) / (xs[1] - xs[0]), 0) + np.where(t > xs[-1], (t - xs[-1]) * (ys[-1] - ys[-2]) / (xs[-1] - xs[-2]), 0)
        L = np.array([.001, .008, .02, .045, .09, .18]); B = [v] + [blur1(v, q, s.H) for q in L[1:]]; g = np.interp(np.log(np.maximum(np.interp(t, xs, so), .001)), np.log(L), np.arange(len(L))); i = np.clip(g.astype(int), 0, len(L) - 2); f = g - i; B = np.array(B); j = np.arange(len(t)); s.v = B[i, j] * (1 - f) + B[i + 1, j] * f
    def __call__(s, t):
        if s.c is not None: return s.c + 0 * np.asarray(t, float)
        u = (np.asarray(t, float) - s.lo) / s.H; i = np.clip(u.astype(int), 0, len(s.v) - 2); return s.v[i] + (s.v[i + 1] - s.v[i]) * np.clip(u - i, 0, 1)
line = lambda p, **k: p if callable(p) else Line(p, **k)


class Table:
    """A smooth function of two coordinates, kept on a fine grid, with its own slope."""
    def __init__(s, f, a, b, h=.004):
        s.a0, s.b0, s.h = a[0], b[0], h; s.A, s.B = np.meshgrid(np.arange(a[0], a[1], h), np.arange(b[0], b[1], h), indexing='ij'); s.v = f(s.A, s.B)
    def done(s, soft=0):
        if soft: s.v = blur1(np.swapaxes(blur1(s.v, soft, s.h), 0, 1), soft, s.h).swapaxes(0, 1)
        s.v = np.ascontiguousarray(s.v); ga, gb = np.gradient(s.v, s.h); s.n = np.sqrt(1 + ga * ga + gb * gb); return s
    def _at(s, v, a, b):
        u, w = (np.asarray(a, float) - s.a0) / s.h, (np.asarray(b, float) - s.b0) / s.h; u, w = np.broadcast_arrays(u, w); i, j = np.clip(u.astype(int), 1, v.shape[0] - 3), np.clip(w.astype(int), 1, v.shape[1] - 3); f, g = np.clip(u - i, -1, 2), np.clip(w - j, -1, 2)
        k = lambda t: (t * (-.5 + t * (1 - .5 * t)), 1 + t * t * (-2.5 + 1.5 * t), t * (.5 + t * (2 - 1.5 * t)), t * t * (-.5 + .5 * t)); F, G = k(f), k(g); n = v.shape[1]; V = v.ravel(); o = i * n + j; out = 0
        for p in range(4): q = o + (p - 1) * n; out = out + F[p] * (G[0] * V[q - 1] + G[1] * V[q] + G[2] * V[q + 1] + G[3] * V[q + 2])
        return out
    def __call__(s, a, b): return s._at(s.v, a, b)
    def slope(s, a, b):
        u, w = np.broadcast_arrays((np.asarray(a, float) - s.a0) / s.h + .5, (np.asarray(b, float) - s.b0) / s.h + .5); return s.n[np.clip(u.astype(int), 0, s.n.shape[0] - 1), np.clip(w.astype(int), 0, s.n.shape[1] - 1)]


def rails(K, t, s, mirror=False):
    """Section through rails (place(t), value(t), radius): straight between them, and rounded at each one over about that radius."""
    P, V, R = [line(k[0])(t) for k in K], [line(k[1])(t) for k in K], [np.maximum(line(k[2])(t), .002) for k in K]
    if mirror: P, V, R = [-p for p in P[:0:-1]] + P, V[:0:-1] + V, R[:0:-1] + R
    for i in range(1, len(P)): P[i] = np.maximum(P[i], P[i - 1] + .004)
    M = [(V[i + 1] - V[i]) / (P[i + 1] - P[i]) for i in range(len(P) - 1)]; out = V[0] + M[0] * (s - P[0])
    for i in range(1, len(M)): d = s - P[i]; out = out + (M[i] - M[i - 1]) * .5 * (d + np.sqrt(d * d + R[i] ** 2))
    return out


def smax(a, b, r):
    """The larger of two distances, with the edge between them rounded to radius r."""
    u, v = a + r, b + r; return np.where((u > 0) & (v > 0), np.sqrt(np.maximum(u, 0) ** 2 + np.maximum(v, 0) ** 2) - r, np.maximum(a, b))
smin = lambda a, b, r: -smax(-a, -b, r)


# ── flat shapes ──────────────────────────────────────────────────────────────
def outline(P, r=.012, closed=True, seg=5):
    """Corner points (a, b[, radius]) to a line with rounded corners. A big radius turns the whole side into a curve."""
    n, out = len(P), []
    for i in range(n):
        p = np.array(P[i][:2], float); rr = P[i][2] if len(P[i]) > 2 and P[i][2] is not None else r
        if not closed and i in (0, n - 1): out.append(p); continue
        a, b = np.array(P[i - 1][:2], float), np.array(P[(i + 1) % n][:2], float); la, lb = np.linalg.norm(a - p), np.linalg.norm(b - p); ra, rb = min(rr, la * .499), min(rr, lb * .499)
        if min(ra, rb) < 1e-4: out.append(p); continue
        q0, q1 = p + (a - p) * ra / la, p + (b - p) * rb / lb; out += [(1 - t) ** 2 * q0 + 2 * t * (1 - t) * p + t * t * q1 for t in np.linspace(0, 1, seg + 1)]
    return np.array(out)


def inside(Q, a, b):
    """Signed distance to a closed outline: negative inside."""
    a, b = np.asarray(a, float), np.asarray(b, float); d = np.full(np.shape(a), 1e9); w = np.zeros(np.shape(a), bool)
    for (x0, y0), (x1, y1) in zip(Q, np.roll(Q, -1, 0)):
        ex, ey = x1 - x0, y1 - y0; l = ex * ex + ey * ey
        if l < 1e-14: continue
        t = np.clip(((a - x0) * ex + (b - y0) * ey) / l, 0, 1); d = np.minimum(d, (a - x0 - t * ex) ** 2 + (b - y0 - t * ey) ** 2)
        c = (y0 > b) != (y1 > b); w ^= c & (a < x0 + ex * (b - y0) / (ey if abs(ey) > 1e-12 else 1e-12))
    return np.where(w, -1, 1) * np.sqrt(d)


def off_line(Q, a, b):
    """Distance to an open line, which side of it you are on, and how far along (0..1)."""
    d, side, along = np.full(np.shape(a), 1e9), np.zeros(np.shape(a)), np.zeros(np.shape(a)); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))])
    for i, ((x0, y0), (x1, y1)) in enumerate(zip(Q[:-1], Q[1:])):
        ex, ey = x1 - x0, y1 - y0; l = ex * ex + ey * ey; t = np.clip(((a - x0) * ex + (b - y0) * ey) / l, 0, 1); e = np.hypot(a - x0 - t * ex, b - y0 - t * ey); c = ex * (b - y0) - ey * (a - x0); m = e < d; d = np.where(m, e, d); side = np.where(m, np.sign(c), side); along = np.where(m, (L[i] + t * math.sqrt(l)) / L[-1], along)
    return d, side, along


# ── brushes: small changes to a drawn surface ────────────────────────────────
def crease(pts, h, up=.10, down=.10, ends=.12, r=.3, sharp=.004):
    """A pressed line: a ridge of height h (or a groove, if negative) that fades out over `up` on its left side and `down` on its right."""
    Q = outline(pts, r, False, 8)
    def f(a, b): d, s, t = off_line(Q, a, b); w = np.where(s > 0, up, down); e = np.sqrt(d * d + sharp * sharp) - sharp; L = np.linalg.norm(np.diff(Q, axis=0), axis=1).sum(); return h * np.exp(-e / w) * step01(t * L / ends) * step01((1 - t) * L / ends)
    return f


def raised(pts, h, soft=.02, r=.03):
    """A field that stands out (or lies deeper, if negative), with a slope of width `soft` round it."""
    Q = outline(pts, r); return lambda a, b: h * step01(.5 - inside(Q, a, b) / soft)


def dome(a0, b0, wa, wb, h, p=2): return lambda a, b: h * np.exp(-(np.abs((a - a0) / wa) ** p + np.abs((b - b0) / wb) ** p))


def step_line(pts, h, soft=.012, r=.3, keep=9., ends=.0):
    """Everything left of a line stands out by h; `keep` is how far that reaches before it fades away."""
    Q = outline(pts, r, False, 8)
    def f(a, b):
        d, s, t = off_line(Q, a, b); g = d * s; L = np.linalg.norm(np.diff(Q, axis=0), axis=1).sum(); v = h * step01(.5 + g / soft) * np.exp(-np.maximum(g, 0) / keep)
        return v * (step01(t * L / ends) * step01((1 - t) * L / ends) if ends else 1)
    return f


# ── the body ─────────────────────────────────────────────────────────────────
class Body:
    def __init__(s, S):
        s.S = S; g = S.get; s.yf, s.yr = S['wb'] / 2, -S['wb'] / 2; s.nose, s.tail = s.yf + S['fo'], s.yf + S['fo'] - S['L']; Y, Z, X = (-3.1, 3.1), (-.05, 2.2), (-.02, 1.25)
        # side: how far out the body is, at every place along it and every height
        s.side_rails = [(line(z), line(x), line(r)) for z, x, r in S['side']]; s.X = Table(lambda y, z: rails(s.side_rails, y, z), Y, Z)
        for a in S['arches']: s.flare(s.X, **a)
        for b in g('side_brush', ()): s.X.v += b(s.X.A, s.X.B)
        s.X.done(.006)
        # top: bonnet, wings, boot lid, and the shelf under the windows
        s.top_rails = [(line(x), line(z), line(r)) for x, z, r in S['top']]; s.Z = Table(lambda y, x: rails(s.top_rails, y, x, True), Y, X)
        for b in g('top_brush', ()): s.Z.v += b(s.Z.B, s.Z.A)
        s.Z.done(.006)
        f, r = S['front'], S['rear']; L = lambda p, k=.03: line(p, soft=k)
        s.F = Table(lambda x, z: s.nose + L(f['z'])(z) - L(f['x'])(np.abs(x)), X, Z); s.R = Table(lambda x, z: s.tail + L(r['z'])(z) + L(r['x'])(np.abs(x)), X, Z)
        for b in f.get('brush', ()): s.F.v += b(np.abs(s.F.A), s.F.B)
        for b in r.get('brush', ()): s.R.v -= b(np.abs(s.R.A), s.R.B)
        s.F.done(.005); s.R.done(.005); s.rf, s.rr = f.get('r', .10), r.get('r', .07); s.re = line(g('edge', .05)); s.under = line(S['floor'])
        # glasshouse
        G = S['cabin']; s.roof = line(G['roof'], soft=G.get('soft', .05)); s.gx = Table(lambda y, z: rails([(line(z0), line(x0), line(r0)) for z0, x0, r0 in G['side']], y, z), Y, Z)
        for b in G.get('brush', ()): s.gx.v += b(s.gx.A, s.gx.B)
        s.gx.done(.005); bow, crown, wide = line(G['bow'], soft=.12), line(G.get('crown', .035)), line(G.get('wide', .62)); s.gz = Table(lambda y, x: s.roof(y + bow(y) * x * x) - crown(y) * np.abs(x / wide(y)) ** 2.3, Y, X)
        for b in G.get('top_brush', ()): s.gz.v += b(s.gz.B, s.gz.A)
        s.gz.done(.006); s.rc = line(G.get('r', .06)); s.rb = line(G.get('belt_r', .012)); s.more = g('volumes', ())
        s.wheel = {}
        for a, e, rad, w in ((S['arches'][0], 'F', S['rf'], S['wf']), (S['arches'][1], 'R', S['rr'], S['wr'])): x = float(s.X(a['y'], a['z'] + a['R'] + .01)) - S.get('poke', .010) - w / 2; s.wheel[e] = (x, a['y'], rad, w)

    def arch_d(s, a, y, z): n = a.get('n', 2); dy, dz = np.abs(y - a['y']), np.maximum(z - a['z'], 0) * a.get('flat', 1); return (dy ** n + dz ** n) ** (1 / n) - a['R']
    def flare(s, T, y, z, R, h=0, w=.10, kind='soft', lip=0, n=2, flat=1, low=.10):
        a = dict(y=y, z=z, R=R, n=n, flat=flat); d = s.arch_d(a, T.A, T.B); q = np.maximum(d, 0) / w; fall = {'soft': np.exp(-2.2 * q * q), 'box': step01((1.12 - q) / .22), 'blister': step01((1.3 - q) / .9)}[kind]; down = step01((T.B - (z - R * .9)) / max(low, .01))
        T.v += h * fall * down + lip * step01((.030 - d) / .012) * down

    def parts(s, x, y, z):
        ax = np.abs(x); side = (ax - s.X(y, z)) / s.X.slope(y, z); top = (z - s.Z(y, ax)) / s.Z.slope(y, ax); front = (y - s.F(ax, z)) / s.F.slope(ax, z); rear = (s.R(ax, z) - y) / s.R.slope(ax, z)
        b = smax(side, top, s.re(y)); b = smax(b, front, s.rf); b = smax(b, rear, s.rr); b = smax(b, s.under(y) - z, .025)
        g = smax((ax - s.gx(y, z)) / s.gx.slope(y, z), (z - s.gz(y, ax)) / s.gz.slope(y, ax), s.rc(y)); g = smax(smax(g, s.S['cabin'].get('from', .55) - z, .02), np.maximum(front, rear) + .03, .02); return side, top, b, g
    def __call__(s, x, y, z):
        _, _, b, g = s.parts(x, y, z); u = smin(b, g, s.rb(y))
        for v in s.more: u = v(s, u, np.abs(x), y, z)
        return u
    def f(s, p): return s(p[:, 0], p[:, 1], p[:, 2])
    def normal(s, p, h=.003):
        K = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], float); return unit(sum(k * s.f(p + k * h)[:, None] for k in K))
    def settle(s, p, n=3):
        for _ in range(n): g = s.normal(p); p = p - g * np.clip(s.f(p), -.02, .02)[:, None]
        return p

    # places on the body: a chart is a direction you look from
    DIRS = dict(side=(1, 0, 0), top=(0, 0, 1), front=(0, 1, 0), rear=(0, -1, 0))
    def chart(s, c):
        """Look direction and the two axes of a drawing. 'f40' looks at the front corner from 40 degrees to the side, 'r40' at the rear corner, 'u35' from above and in front."""
        if c in s.DIRS: d = np.array(s.DIRS[c], float)
        else:
            k = math.radians(float(c[1:])); d = np.array({'f': (math.sin(k), math.cos(k), 0), 'r': (math.sin(k), -math.cos(k), 0), 'u': (0, math.cos(k), math.sin(k)), 'b': (0, -math.cos(k), math.sin(k))}[c[0]])
        if c == 'side': return d, np.array([0, 1., 0]), np.array([0, 0, 1.])
        if c == 'top': return d, np.array([1., 0, 0]), np.array([0, 1., 0])
        if c[0] in 'ub' and c not in s.DIRS: return d, np.array([1., 0, 0]), unit(np.cross(d, [1., 0, 0]) * (1 if c[0] == 'u' else 1)) * (1 if np.cross(d, [1., 0, 0])[2] > 0 else -1)
        a = np.array([d[1], -d[0], 0]) if c[0] == 'f' else np.array([-d[1], d[0], 0]); return d, a if c not in ('front', 'rear') else np.array([1., 0, 0]), np.array([0, 0, 1.])
    def flat(s, c, p): _, a, b = s.chart(c); return p @ a, p @ b
    def at(s, c, a, b, depth=0.):
        """Point on the body (and its normal) under the drawing point (a, b). depth goes inward along the look direction."""
        d, A, B = s.chart(c); a, b = np.broadcast_arrays(np.atleast_1d(np.asarray(a, float)), np.atleast_1d(np.asarray(b, float))); o = a[:, None] * A + b[:, None] * B; far = {'s': 1.25, 't': 2.1}.get(c[0], 3.0) if c in s.DIRS else 3.2; T = np.linspace(far, -far if c != 'side' else 0, 110)
        P = o[:, None] + T[None, :, None] * d; v = s.f(P.reshape(-1, 3)).reshape(len(o), -1); hit = v < 0; miss = ~hit.any(1); k = np.where(miss, v.argmin(1), hit.argmax(1)); k = np.maximum(k, 1); i = np.arange(len(o)); t0, t1 = T[k - 1], T[k]
        for _ in range(16): m = (t0 + t1) / 2; n = s.f(o + m[:, None] * d) < 0; t1, t0 = np.where(n, m, t1), np.where(n, t0, m)
        p = o + np.where(miss, T[k], (t0 + t1) / 2)[:, None] * d
        if miss.any(): p[miss] = s.settle(p[miss], 6)
        n = s.normal(p); return p - depth * d, n
    def draw(s, c, pts):
        """Drawing points that were given on another side ('front', x, z) are moved into drawing c."""
        out = []
        for p in pts:
            if isinstance(p[0], str): q = s.at(p[0], p[1], p[2])[0]; u, v = s.flat(c, q); out.append((float(u[0]), float(v[0]), *p[3:]))
            else: out.append(tuple(p))
        return out


# ── from formula to mesh ─────────────────────────────────────────────────────
class Shell:
    """Triangles with a region name each. Regions are cut along drawn outlines, exactly."""
    def __init__(s, B, h=.0125):
        s.B = B; zmax = B.S['H'] + .06; xs = np.arange(-.5, int(1.12 / h)) * h; ys = np.arange(B.tail - .06, B.nose + .06, h); zs = np.arange(.03, zmax, h)
        V = B(xs[:, None, None], ys[None, :, None], zs[None, None, :]).astype(np.float32); nx, ny, nz = V.shape; N = V < 0
        c = lambda i, j, k: N[i:nx - 1 + i, j:ny - 1 + j, k:nz - 1 + k]; n = sum(c(i, j, k).astype(np.int8) for i in (0, 1) for j in (0, 1) for k in (0, 1)); I, J, K = np.nonzero((n > 0) & (n < 8)); no = np.full(n.shape, -1, np.int32); no[I, J, K] = np.arange(len(I))
        P, W = np.zeros((len(I), 3)), np.zeros(len(I)); O = np.stack([I, J, K], 1)
        for ax in range(3):
            for u in (0, 1):
                for w in (0, 1):
                    o = np.zeros(3, int); o[[k for k in range(3) if k != ax]] = (u, w); e = o.copy(); e[ax] = 1; a, b = V[tuple((O + o).T)], V[tuple((O + e).T)]; m = (a < 0) != (b < 0); t = np.where(m, a / np.where(m, a - b, 1), 0); q = (O + o).astype(float); q[:, ax] += t; P += q * m[:, None]; W += m
        P = P / W[:, None]; P = np.stack([xs[0] + P[:, 0] * h, ys[0] + P[:, 1] * h, zs[0] + P[:, 2] * h], 1); Q = []
        for ax in range(3):
            u, w = [k for k in range(3) if k != ax]; a = np.moveaxis(N, ax, 0); m = a[:-1] != a[1:]; m = np.moveaxis(m, 0, ax); ix = np.stack(np.nonzero(m), 1); ok = (ix[:, u] > 0) & (ix[:, w] > 0) & (ix[:, u] < no.shape[u]) & (ix[:, w] < no.shape[w]); ix = ix[ok]; f = N[tuple(ix.T)]; L = []
            for du, dw in ((1, 1), (0, 1), (0, 0), (1, 0)): j = ix.copy(); j[:, u] -= du; j[:, w] -= dw; L.append(no[tuple(j.T)])
            L = np.stack(L, 1); flip = f == (ax == 1); L[flip] = L[flip][:, ::-1]; Q.append(L)
        Q = np.concatenate(Q); Q = Q[(Q >= 0).all(1)]; mid = O[:, 0] == 0; P[mid, 0] = 0; E = np.concatenate([Q[:, [0, 1]], Q[:, [1, 2]], Q[:, [2, 3]], Q[:, [3, 0]]]); E = np.concatenate([E, E[:, ::-1]])
        for _ in range(4):
            cnt = np.bincount(E[:, 0], minlength=len(P)).clip(1); av = np.stack([np.bincount(E[:, 0], P[E[:, 1], k], len(P)) for k in range(3)], 1) / cnt[:, None]; g = B.normal(P); d = av - P; d -= g * (d * g).sum(1, keepdims=True); d[mid] *= [0, .5, .5]; P = P + .5 * d; g = B.normal(P); P = P - g * np.clip(B.f(P), -.02, .02)[:, None]; P[mid, 0] = 0
        P = B.settle(P, 2); P[mid, 0] = 0
        sh = np.linalg.norm(P[Q[:, 0]] - P[Q[:, 2]], axis=1) < np.linalg.norm(P[Q[:, 1]] - P[Q[:, 3]], axis=1); T = np.concatenate([np.where(sh[:, None], Q[:, [0, 1, 2]], Q[:, [0, 1, 3]]), np.where(sh[:, None], Q[:, [0, 2, 3]], Q[:, [1, 2, 3]])])
        cr = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); T = T[np.linalg.norm(cr, axis=1) > 1e-9]; s.P, s.T, s.h = P, T, h; s.N = B.normal(P); s.R = np.zeros(len(T), int); s.names = ['body']; s.lock = np.zeros(len(P), bool)

    def cut(s, g, cand):
        """Split the triangles along g = 0. g per point; only edges of the candidate triangles are split."""
        P, T = s.P, s.T; g = np.where(np.abs(g) < 1e-7, 0., g); tri = T[cand]; E = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); E = np.sort(E, 1); E = E[g[E[:, 0]] * g[E[:, 1]] < 0]
        if not len(E): return g
        E = np.unique(E, axis=0); t = g[E[:, 0]] / (g[E[:, 0]] - g[E[:, 1]]); X = P[E[:, 0]] + (P[E[:, 1]] - P[E[:, 0]]) * t[:, None]
        for e, m in ((0, t < .22), (1, t > .78)):
            v = E[m, e]; ok = ~s.lock[v] & ((P[v, 0] != 0) | (np.abs(X[m, 0]) < 1e-9)); P[v[ok]] = X[m][ok]; g[v[ok]] = 0
        E = E[g[E[:, 0]] * g[E[:, 1]] < 0]; t = g[E[:, 0]] / (g[E[:, 0]] - g[E[:, 1]]); X = P[E[:, 0]] + (P[E[:, 1]] - P[E[:, 0]]) * t[:, None]; n0 = len(P); key = E[:, 0].astype(np.int64) * (n0 + 1) + E[:, 1]; o = np.argsort(key); key = key[o]; new = n0 + o
        def mid(a, b): k = np.minimum(a, b).astype(np.int64) * (n0 + 1) + np.maximum(a, b); i = np.clip(np.searchsorted(key, k), 0, max(0, len(key) - 1)); return np.where(key[i] == k, new[i], -1) if len(key) else np.full(len(a), -1)
        M = np.stack([mid(T[:, 0], T[:, 1]), mid(T[:, 1], T[:, 2]), mid(T[:, 2], T[:, 0])], 1); c = (M >= 0).sum(1); out, reg = [T[c == 0]], [s.R[c == 0]]
        for k in range(3):
            a, b, d = k, (k + 1) % 3, (k + 2) % 3
            m = (c == 1) & (M[:, k] >= 0); q, w, r = T[m], M[m, k], s.R[m]; out += [np.stack([q[:, a], w, q[:, d]], 1), np.stack([w, q[:, b], q[:, d]], 1)]; reg += [r, r]
            m = (c == 2) & (M[:, b] < 0); q, r = T[m], s.R[m]; u, w = M[m, a], M[m, d]                # split edges a-b and d-a: corner a alone
            out += [np.stack([q[:, a], u, w], 1), np.stack([u, q[:, b], q[:, d]], 1), np.stack([u, q[:, d], w], 1)]; reg += [r, r, r]
        s.P = np.concatenate([P, X]); s.N = np.concatenate([s.N, np.zeros_like(X)]); s.T, s.R = np.concatenate(out), np.concatenate(reg); a0 = np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]]); ok = np.linalg.norm(a0, axis=1) > 1e-11; s.T, s.R = s.T[ok], s.R[ok]
        g = np.concatenate([g, np.zeros(len(X))]); s.lock = np.concatenate([s.lock, np.zeros(len(X), bool)]); return g

    def refresh(s): s.P[:] = np.where(s.lock[:, None] & False, s.P, s.P); z = s.P[:, 0] == 0; s.P = s.B.settle(s.P, 1); s.P[z, 0] = 0; s.N = s.B.normal(s.P); s.N[z, 0] = 0; s.N = unit(s.N)
    def region(s, name):
        if name not in s.names: s.names.append(name)
        return s.names.index(name)
    def has(s, names): return np.isin(s.R, [s.names.index(n) for n in names if n in s.names])
    def stamp(s, name, c, pts, over=None, face=.12, r=.012, where=None):
        """Everything inside the outline becomes region `name`."""
        Q = pts if isinstance(pts, np.ndarray) else outline(s.B.draw(c, pts), r); d = s.B.chart(c)[0]; a, b = s.B.flat(c, s.P); lo, hi = Q.min(0) - .03, Q.max(0) + .03; near = (a > lo[0]) & (a < hi[0]) & (b > lo[1]) & (b < hi[1]); g = np.full(len(s.P), 1.); g[near] = inside(Q, a[near], b[near])
        fn = unit(np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]])); cand = (near[s.T].any(1)) & (fn @ d > face)
        if over is not None: cand &= s.has(over)
        if where is not None: cand &= where(s.P[s.T].mean(1))
        g = s.cut(g, cand); s.lock |= np.abs(g) < 1e-9; m = s.P[s.T].mean(1); fn = unit(np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]])); gm = g[s.T].mean(1); ok = (gm < 0) & (fn @ d > face)
        if over is not None: ok &= s.has(over)
        if where is not None: ok &= where(m)
        s.R[ok] = s.region(name); return Q
    def follow(s, g, w, where=None, reach=.08):
        """Lines the mesh up with a crease: cuts along g = -w, 0 and w without changing regions."""
        for k in (0, -w, w):
            v = g(s.P) - k; near = np.abs(v) < reach; c = near[s.T].all(1)
            if where is not None: c &= where(s.P[s.T].mean(1))
            v = s.cut(v, c); s.lock |= (np.abs(v) < 1e-9) & (k == 0)

    def thin(s, error=.0005, weight=.35, keep=()):
        """Fewer triangles where the body is calm. Borders between regions stay on their line."""
        s.refresh(); P, N, I, off = [], [], [], 0; s.sub = {}
        for r, n in enumerate(s.names):
            t = s.T[s.R == r]
            if not len(t): continue
            ids, inv = np.unique(t, return_inverse=True); P.append(s.P[ids]); N.append(s.N[ids]); I.append(inv.reshape(-1, 3) + off); off += len(ids)
        P, N, I = np.concatenate(P).astype(np.float32), np.concatenate(N).astype(np.float32), np.concatenate(I).astype(np.uint32); who = np.concatenate([np.full((s.R == r).sum(), r) for r in range(len(s.names))]); first = {}
        glass = [r for r, n in enumerate(s.names) if n in ('pane', 'screen', 'back')]; g = I[np.isin(who, glass)].astype(int)
        for _ in range(14 if len(g) else 0): A = np.zeros((len(P), 3)); [np.add.at(A, g[:, i], N[g[:, (i + 1) % 3]] + N[g[:, (i + 2) % 3]]) for i in range(3)]; u = np.unique(g); N[u] = unit(A[u]).astype(np.float32)   # glass shows calm reflections
        calm = np.isin(who, [r for r, n in enumerate(s.names) if n in ('pane', 'screen', 'back')]); vk = np.zeros(len(P), bool); vk[I[calm].ravel()] = True; I = simplify(P, N * np.where(vk, 5, 1)[:, None], I, error, weight); reg = np.zeros(len(P), int); off = 0
        for r, n in enumerate(s.names):
            t = s.T[s.R == r]
            if len(t): k = len(np.unique(t)); reg[off:off + k] = r; off += k
        for r, n in enumerate(s.names):
            t = I[reg[I[:, 0]] == r]
            if not len(t): continue
            ids, inv = np.unique(t, return_inverse=True); p, q = P[ids].astype(float), N[ids].astype(float); s.sub[n] = (p, q, inv.reshape(-1, 3))
        return s.sub


def simplify(P, N, I, error, weight, *more):
    f = tempfile.mktemp('.bin'); open(f, 'wb').write(struct.pack('<IIff', len(P), len(I) * 3, error, weight) + P.astype('<f4').tobytes() + N.astype('<f4').tobytes() + I.astype('<u4').tobytes()); subprocess.run(['node', os.path.join(HERE, 'simplify.mjs'), f, *map(str, more)], check=True); d = open(f, 'rb').read(); os.remove(f); return np.frombuffer(d, '<u4').reshape(-1, 3).astype(np.int64)


def border(sub, skip_mid=True):
    """Border edges of a region in order, as loops or open lines of point numbers."""
    P, _, T = sub; key = np.round(P / 2e-6).astype(np.int64); _, w = np.unique(key, axis=0, return_inverse=True); w = w.ravel(); E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); S = {}
    for a, b in E: S[(w[a], w[b])] = (a, b)
    nx = {}
    for (a, b), e in S.items():
        if (b, a) in S: continue
        if skip_mid and abs(P[e[0], 0]) < 1e-6 and abs(P[e[1], 0]) < 1e-6: continue
        nx.setdefault(a, []).append((b, e))
    start = [a for a in nx if a not in {b for l in nx.values() for b, _ in l}] + list(nx); out = []
    for a in start:
        while nx.get(a):
            L, c = [], a; closed = False
            while nx.get(c):
                b, e = nx[c].pop(); L.append(e[0]); last = e[1]; c = b
                if c == a: closed = True; break
            if not closed: L.append(last)
            if len(L) > 2: out.append((np.array(L), closed))
    return out


# ── collecting and writing ───────────────────────────────────────────────────
class Model:
    def __init__(s): s.m, s.e, s.extra = {}, {}, {}
    def add(s, node, mat, V, T, N=None, mirror=True):
        V, T = np.asarray(V, float), np.asarray(T, int).reshape(-1, 3)
        if not len(T): return
        if N is None: N = smooth(V, T)
        for k in ((1, -1) if mirror else (1,)):
            m = mat if k == 1 else mat.replace('_R', '_#').replace('_L', '_R').replace('_#', '_L'); s.m.setdefault(node, {}).setdefault(m, []).append((V * [k, 1, 1], N * [k, 1, 1], T if k == 1 else T[:, ::-1]))
    def tris(s): return sum(len(t) for n in s.m.values() for l in n.values() for _, _, t in l)
    def write(s, path):
        B, views, acc, meshes, nodes, mats = bytearray(), [], [], [], [], []
        def push(a, comp, typ, target, mm=False):
            while len(B) % 4: B.append(0)
            views.append(dict(buffer=0, byteOffset=len(B), byteLength=a.nbytes, target=target)); d = dict(bufferView=len(views) - 1, componentType=comp, count=len(a) if typ != 'SCALAR' else a.size, type=typ)
            if mm: d.update(min=[float(v) for v in a.min(0)], max=[float(v) for v in a.max(0)])
            B.extend(a.tobytes()); acc.append(d); return len(acc) - 1
        up = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1).astype('<f4')
        for n, ms in s.m.items():
            pr = []
            for m, L in ms.items():
                if m not in mats: mats.append(m)
                o = np.cumsum([0] + [len(v) for v, _, _ in L]); v, q, t = np.concatenate([a for a, _, _ in L]), np.concatenate([b for _, b, _ in L]), np.concatenate([c + k for (_, _, c), k in zip(L, o)]); pr.append(dict(attributes=dict(POSITION=push(up(v), 5126, 'VEC3', 34962, True), NORMAL=push(up(unit(q)), 5126, 'VEC3', 34962)), indices=push(t.astype('<u4').ravel(), 5125, 'SCALAR', 34963), material=mats.index(m)))
            meshes.append(dict(name=n, primitives=pr)); nodes.append(dict(name=n, mesh=len(meshes) - 1, **({'extras': s.extra} if n == 'body_rear' else {})))
        for n, p in s.e.items(): nodes.append(dict(name=n, translation=[float(p[0]), float(p[2]), float(-p[1])]))
        col = lambda m: dict(name=m, pbrMetallicRoughness=dict(baseColorFactor=[*LOOK.get(m, LOOK['trim'])[0], 1], roughnessFactor=LOOK.get(m, LOOK['trim'])[1], metallicFactor=LOOK.get(m, LOOK['trim'])[2])); J = dict(asset=dict(version='2.0', generator='Floppa Highway 7 car kit'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, materials=[col(m) for m in mats], accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(B))])
        j = json.dumps(J, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); B.extend(b'\0' * (-len(B) % 4)); os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True); open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(B), 0x004E4942) + bytes(B))


def smooth(V, T, angle=None):
    f = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); N = np.zeros_like(V)
    for k in range(3): np.add.at(N, T[:, k], f)
    return unit(N)


# colour, roughness, metalness: only for the preview pictures; the game has its own table
LOOK = dict(paint=((.35, .02, .02), .25, .3), trim=((.012, .013, .015), .5, 0), gloss=((.006, .006, .008), .08, 0), gap=((.002, .002, .002), .95, 0), glass=((.01, .012, .015), .03, 0), glass_light=((.05, .05, .06), .03, 0), chrome=((.8, .82, .84), .08, 1), metal=((.4, .41, .43), .3, 1), carbon=((.01, .011, .013), .25, .1), grille=((.006, .007, .008), .4, .3),
    light_head=((.9, .95, 1), .2, 0), light_drl=((.9, .95, 1), .2, 0), light_tail=((.8, .02, .01), .2, 0), light_brake=((.5, .01, .01), .2, 0), light_reverse=((.6, .6, .62), .2, 0), light_ind_R=((.8, .3, .02), .2, 0), light_ind_L=((.8, .3, .02), .2, 0), red=((.09, .003, .004), .06, 0), interior=((.02, .021, .025), .7, 0), interior2=((.15, .04, .03), .7, 0), rubber=((.012, .012, .013), .85, 0), plate=((.7, .7, .68), .5, 0), titan=((.1, .16, .4), .22, 1), disc=((.3, .3, .3), .3, 1), caliper=((.5, .01, .02), .3, 0), rim=((.05, .055, .06), .26, .9), rim_lip=((.5, .52, .54), .16, 1), tire=((.012, .012, .013), .85, 0), paint2=((.01, .01, .011), .25, .2))


def scoop(y0, y1, z0, z1, depth, soft=.02, lean=0., back=.03):
    """A flank that runs inward from y0 (front) to y1 (rear) and ends in a step: the mouth of a side intake."""
    def f(y, z): t = np.clip((y0 + lean * (z - z0) - y) / (y0 - y1), 0, 1.2); m = (z - (z0 + z1) / 2) / ((z1 - z0) / 2); return -depth * step01(t) * step01((1 - np.abs(m)) * (z1 - z0) / 2 / soft + .5) * step01((y - (y1 + lean * (z - z0))) / back + .5)
    return f


def pod(y0, z0, x0, ly, lz, lx, r=.03, k=3):
    """A rounded lump joined to the body: buttresses, roof scoops, lamp pods."""
    def f(B, u, x, y, z): d = ((np.abs((x - x0) / lx) ** k + np.abs((y - y0) / ly) ** k + np.abs((z - z0) / lz) ** k) ** (1 / k) - 1) * min(lx, ly, lz); return smin(u, d, r)
    return f
