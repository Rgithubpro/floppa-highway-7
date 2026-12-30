"""Builds public/models/traffic.glb: nine everyday vehicles, each one object, with a _lod version.
blender -b --factory-startup --python blender/traffic.py -- [out.glb] [name,name]
Front is +Y, right is +X, metres. The bounding box is centred on the origin (mirrors stick out).
A body is a Shell: a wall that runs round the car (plan outline, pushed in by side/front/rear profiles) with a lid on top.
Lamps, windows, grilles and panel gaps are cut into that wall, so they always follow the body."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wheels as K
from wheels import *

LOD = False


def ss(x):
    x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


class Shell(Surf):
    """u = length along the outline from the front centre, over the right side, to the rear centre. v = height below the top edge (<= 0)."""
    def __init__(s, W, yf, yr, plan, side, front, rear, cap, rho=(.05, .05, .05), start=(.5, -.5), pw=1.7, extra=None, blur=.016):
        s.W, s.yf, s.yr, s.cap, s.rh, s.y0, s.pw, s.extra, s.sgn, s.h = W, yf, yr, cap, rho, start, pw, extra, -1, 2.5e-4
        P = np.array(plan, float); m = np.array([-1, 1]); P = np.concatenate([[P[1] * m], P, [P[-2] * m]])
        t = np.linspace(0, len(P) - 3 - 1e-9, 6000); i = t.astype(int); f = (t - i)[:, None]
        q = ((1 - f) ** 3 * P[i] + (3 * f**3 - 6 * f**2 + 4) * P[i + 1] + (-3 * f**3 + 3 * f**2 + 3 * f + 1) * P[i + 2] + f**3 * P[i + 3]) / 6
        q[:, 0] *= W / q[:, 0].max(); a, b = q[:, 1].max(), q[:, 1].min(); q[:, 1] = yr + (q[:, 1] - b) * (yf - yr) / (a - b)
        n = 1500; q = resample(q, n); s.S = np.linalg.norm(np.diff(q, axis=0), axis=1).sum(); s.ds = s.S / (n - 1); s.t = np.arange(n) * s.ds
        g = unit(np.gradient(q, axis=0)); s.px, s.py, s.nx, s.ny = q[:, 0], q[:, 1], -g[:, 1], g[:, 0]; s.nx[0] = s.nx[-1] = 0
        c = lambda k: k if callable(k) else Curve(k, blur)
        s.side_, s.front_, s.rear_ = c(side), c(front), c(rear)
        z = cap(s.px, s.py)
        for _ in range(40): p = s.at(s.px, s.py, s.nx, s.ny, z, 0. * z); z = z + .8 * (cap(p[:, 0], p[:, 1]) - z)
        s.zt = z

    def at(s, px, py, nx, ny, z, v):
        rho = s.rh[0] * nx**2 + np.where(ny > 0, s.rh[1], s.rh[2]) * ny**2 + 1e-9; q = np.clip(-v / rho, 0, 1); r = rho * (1 - np.sqrt(np.maximum(1 - (1 - q) ** 2, 0)))
        f = np.clip((py - s.y0[0]) / (s.yf - s.y0[0]), 0, 1.2) ** s.pw; b = np.clip((py - s.y0[1]) / (s.yr - s.y0[1]), 0, 1.2) ** s.pw
        y = py - s.front_(z) * f + s.rear_(z) * b; k = 1 - s.side_(z) / s.W
        if s.extra is not None: k = k + s.extra(y, z) * nx**2 / s.W
        return np.stack([px * k - r * nx, y - r * ny, z], -1)

    def fn(s, u, v):
        T = lambda a: cubic(0, s.ds, a, u); return s.at(T(s.px), T(s.py), T(s.nx), T(s.ny), v + T(s.zt), v)

    def nor(s, uv):
        n = super().nor(uv); e = (uv[:, 0] < 1e-6) | (uv[:, 0] > s.S - 1e-6); n[e, 0] = 0; return unit(n)

    def ztop(s, u):
        return cubic(0, s.ds, s.zt, np.asarray(u, float))

    def find(s, a, z, i0, i1, axis):
        a, z = np.atleast_1d(a).astype(float), np.atleast_1d(z).astype(float); t = s.t[i0:i1]; r = np.zeros((len(a), 2))
        for k in range(len(a)):
            w = s.at(s.px[i0:i1], s.py[i0:i1], s.nx[i0:i1], s.ny[i0:i1], np.full(i1 - i0, z[k]), z[k] - s.zt[i0:i1])[:, axis]
            if axis == 0:
                m = int(w.argmax()) if i0 == 0 else int(w.argmax()); u = np.interp(abs(a[k]), w[:m + 1], t[:m + 1]) if i0 == 0 else np.interp(abs(a[k]), w[m:][::-1], t[m:][::-1])
                if a[k] < 0: u = -u if i0 == 0 else 2 * s.S - u
            else: u = np.interp(a[k], w[::-1], t[::-1])
            r[k] = u, z[k] - s.ztop(np.clip(u, 0, s.S) if u >= 0 and u <= s.S else (-u if u < 0 else 2 * s.S - u))
        return r

    def side(s, p):   # (y, z) seen from the side
        p = np.asarray(p, float); i = np.where(s.nx > .2)[0]; return s.find(p[:, 0], p[:, 1], i[0], i[-1] + 1, 1)

    def front(s, p):  # (x, z) seen from the front
        p = np.asarray(p, float); return s.find(p[:, 0], p[:, 1], 0, int(np.where(s.ny > .12)[0][-1]) + 1, 0)

    def rear(s, p):
        p = np.asarray(p, float); return s.find(p[:, 0], p[:, 1], int(np.where(s.ny > -.12)[0][-1]), len(s.t), 0)

    def arc(s, p):    # (length along the outline from the front centre, z); negative length counts from the rear centre
        p = np.asarray(p, float); u = np.where(p[:, 0] < 0, s.S + p[:, 0], p[:, 0]); return np.stack([u, p[:, 1] - s.ztop(u)], 1)

    def samples(s, turn=11., step=.46):
        if LOD: turn, step = 30., 1.6
        a = np.unwrap(np.arctan2(s.ny, s.nx)); w = np.abs(np.gradient(a)) / math.radians(turn) + s.ds / step; c = np.concatenate([[0], np.cumsum(w)[:-1]])
        n = max(4, int(math.ceil(c[-1]))); return np.interp(np.linspace(0, c[-1], n + 1), c, s.t)


def shape(sh, view, pts, r=0., n=2, step=.24):
    """Rounded outline given in a real view of the body, turned into (u, v)."""
    pts = np.asarray(pts, float)
    p = pts if LOD else densify(fillet(pts, r, n) if np.any(np.asarray(r) > 0) else pts, step)
    q = getattr(sh, view)(p); q[:, 1] = np.minimum(q[:, 1], -.004); return q


def cut(poly, y, keep):
    """Part of a polygon with first coordinate above (keep=1) or below (keep=-1) y."""
    out = []
    for a, b in zip(poly, np.roll(poly, -1, 0)):
        da, db = keep * (a[0] - y), keep * (b[0] - y)
        if da >= 0: out.append(a)
        if da * db < 0: out.append(a + (b - a) * da / (da - db))
    return np.array(out)


def panes(dlo, cuts, m=.020, post=.022):
    """Window panes inside a frame outline (y, z), separated by posts at the given y values."""
    p = offset(ccw(dlo), -m); c = [99.] + sorted(cuts, reverse=True) + [-99.]; r = [cut(cut(p, a - post, -1), b + post, 1) for a, b in zip(c[:-1], c[1:])]; return [q for q in r if len(q) > 2]


class Lamp:
    """Lamp outline from a lower and an upper edge; parts are placed by t (along) and k (up), so they stay inside."""
    def __init__(s, sh, view, low, high, r=.012):
        s.sh, s.view, s.lo, s.hi, s.r = sh, view, np.array(low, float), np.array(high, float), r

    def at(s, t, k):
        f = lambda p: np.array([np.interp(t, np.linspace(0, 1, len(p)), p[:, i]) for i in (0, 1)]); return f(s.lo) * (1 - k) + f(s.hi) * k

    def loop(s):
        return shape(s.sh, s.view, list(s.lo) + list(s.hi[::-1]), s.r, 2, .2)

    def box(s, t0, t1, k0, k1, depth, mat, wall='trim', shrink=.0015):
        n = max(2, int(abs(t1 - t0) * 5) + 1); T = np.linspace(t0, t1, n); return F(shape(s.sh, s.view, [s.at(t, k0) for t in T] + [s.at(t, k1) for t in T[::-1]], 0, 0, 9), depth, mat, wall, shrink)

    def pod(s, t, k, r, n=10):
        q = getattr(s.sh, s.view)([s.at(t, k)])[0]; return F(circle(q, r * 1.2, n), -.006, 'metal', 'metal', r * .12, [F(circle(q, r * .94, n), .005, 'light_head', 'metal', r * .05)])


def cutline(sh, view, pts, r=.05, step=.14, **k):
    pts = np.asarray(pts, float); p = [pts[0]]
    for i in range(1, len(pts) - 1): p += list(fillet([pts[i - 1], pts[i], pts[i + 1]], [0, r, 0], 3)[1:-1])
    q = getattr(sh, view)(densify(np.array(p + [pts[-1]]), step, False)); q[:, 1] = np.minimum(q[:, 1], -.006); return Gap(q, **k)


def part(loop, depth=.005, mat='trim', wall='trim', shrink=0., feats=(), **k):
    return F(loop, 0, mat, None) if LOD else F(loop, depth, mat, wall, shrink, feats, **k)


def halves(B, fn):
    """Runs fn for the right side and, mirrored, for the left side."""
    def flip(P, N, m): return P * [-1, 1, 1], N * [-1, 1, 1], {'light_ind_R': 'light_ind_L', 'light_ind_L': 'light_ind_R'}.get(m, m)
    fn(1); B.xf = flip; fn(-1); B.xf = None


def rows_z(lo, hi, step):
    return list(np.linspace(lo, hi, max(2, int(round((hi - lo) / step)) + 1)))


class Body:
    """One mirrored half of a shell with everything cut into it."""
    def __init__(s, sh, bottom, rows, feats=(), gaps=(), arches=(), mat='paint', matfn=None, well=.36, floor=None, liner='trim', lip='trim', seal=0):
        s.__dict__.update(sh=sh, bottom=bottom, rows=rows, feats=list(feats), gaps=list(gaps), arches=arches, mat=mat, matfn=matfn, well=well, floor=floor, liner=liner, lip=lip, seal=0 if LOD else seal)

    def build(s, B, side=1):
        sh = s.sh; us = sh.samples(); us[0], us[-1] = 0, sh.S; zb = s.bottom if callable(s.bottom) else (lambda y: np.full(np.shape(y), s.bottom))
        def base(u):
            z = zb(cubic(0, sh.ds, sh.py, u))
            for _ in range(6): z = zb(sh.fn(u, z - sh.ztop(u))[:, 1])
            return np.stack([u, z - sh.ztop(u)], 1)
        bot, keep, arcs = base(us), np.ones(len(us), bool), []
        for y, z, R in s.arches:
            zz = float(zb(np.array([y]))[0]); a0 = math.asin(np.clip((zz - z) / R, -1, 1)); n = 5 if LOD else 14
            a = np.linspace(a0, math.pi - a0, n + 1); uv = sh.side(np.stack([y + R * np.cos(a), z + R * np.sin(a)], 1)); arcs.append(uv); keep &= (us < uv[0, 0] - .05) | (us > uv[-1, 0] + .05)
        pts = [(u[0], k * 1e-9, u, -1) for k, u in enumerate(bot[keep])] + [(uv[:, 0].mean(), k * 1e-9, q, i) for i, uv in enumerate(arcs) for k, q in enumerate(uv)]; pts = [t[1:] for t in sorted(pts, key=lambda t: t[:2])]; low = np.array([p[1] for p in pts]); tag = np.array([p[2] for p in pts])
        rho = lambda u: sh.rh[0] * cubic(0, sh.ds, sh.nx, u) ** 2 + np.where(cubic(0, sh.ds, sh.ny, u) > 0, sh.rh[1], sh.rh[2]) * cubic(0, sh.ds, sh.ny, u) ** 2
        rnd = [-.35, -1.] if LOD else [-.076, -.293, -.62, -1.04]
        lines = [np.stack([us, k * rho(us)], 1) for k in rnd]
        for z in s.rows[:1] if LOD and len(s.rows) < 5 else s.rows[1::3] if LOD else s.rows:
            v = (z(sh.py[np.clip((us / sh.ds).astype(int), 0, len(sh.py) - 1)]) if callable(z) else np.full(len(us), z)) - sh.ztop(us); lines.append(np.stack([us, v], 1))
        if s.seal: lines.append(base(us) + [0, s.seal])
        lines = [l[(l[:, 1] < -1.02 * rho(l[:, 0])) | (i < len(rnd))] for i, l in enumerate(lines)]
        def ends(u, b):
            v = sorted({round(float(np.interp(u, l[:, 0], l[:, 1])), 5) for l in lines if len(l) and l[0, 0] <= u <= l[-1, 0]}); v = [q for q in v if b + .012 < q < -.001]; return np.stack([np.full(len(v), u), v], 1) if v else np.zeros((0, 2))
        top = np.stack([us, 0 * us], 1); bound = np.concatenate([low, ends(sh.S, low[-1, 1]), top[::-1], ends(0., low[0, 1])[::-1]])
        # drop points that nearly coincide
        d = np.linalg.norm(bound - np.roll(bound, 1, 0), axis=1); bound = bound[d > 1e-5]
        ok = lambda f: getattr(f, 'only', 0) in (0, side)
        inner = [l[(l[:, 0] > 1e-6) & (l[:, 0] < sh.S - 1e-6)] for l in lines]
        surf(B, sh, bound, s.mat, [f for f in s.feats if ok(f)], [] if LOD else [g for g in s.gaps if ok(g)], rows=[l for l in inner if len(l) > 1], matfn=s.matfn, near=.011, near_b=.0012, clip=(0., sh.S))
        s.top = sh.pos(top); s.top[[0, -1], 0] = 0; P = sh.pos(low); P[[0, -1], 0] = 0
        # wheel wells
        for i, uv in enumerate(arcs):
            p = sh.pos(uv); y, z, R = s.arches[i]; c = np.array([0, y, z]); xi = p[:, 0].min() - s.well
            q = p - [.028, 0, 0]; e = p * [0, 1, 1] + [xi, 0, 0]; hint = -(p[:-1] + p[1:]) / 2 * [0, 1, 1] + c * [0, 1, 1]
            if not LOD: B.quads(p, q, s.lip, hint=hint)
            B.quads(q if not LOD else p, e, s.liner, hint=hint); m = np.array([xi, y, e[0, 2]]); B.tris(np.concatenate([[m], e]), np.tile([1., 0, 0], (len(e) + 1, 1)), [(0, k, k + 1) for k in range(1, len(e))], s.liner)
        if s.floor is not None:
            f = []; a = -1
            for p, t in zip(P, tag):
                if t < 0: f.append(p[:2] * [.965, .985]); a = -1; continue
                y, z, R = s.arches[t]
                if a != t: xi = sh.pos(arcs[t])[:, 0].min() - s.well; q = sh.pos(arcs[t])[[0, -1]]; f += [[q[0, 0] * .965, q[0, 1]], [xi, q[0, 1]], [xi, q[1, 1]], [q[1, 0] * .965, q[1, 1]]]; a = t
            f = np.array(f); f[[0, -1], 0] = 0; surf(B, Surf(lambda u, v: np.stack([u, v, np.full_like(u, s.floor)], -1), -1), f, 'trim')
            sel = tag < 0; idx = np.where(sel)[0]
            for a, b in zip(idx[:-1], idx[1:]):
                if b != a + 1: continue
                p = P[[a, b]]; q = np.array([[r[0] * .965, r[1] * .985, s.floor] for r in p]); h = p.mean(0) * [-1, -1, 0] + [0, 0, -.2]; B.quads(p, q, 'trim', hint=np.array([h]))
        return s

    def lid(s, B, mat='paint', hole=None, matfn=None, feats=(), gaps=(), nx=5, step=.22, side=1, xs=()):
        sh = s.sh; t = s.top[:, :2]; S = Surf(lambda u, v: np.stack([u, v, sh.cap(u, v)], -1)); y = t[:, 1]
        if LOD: nx, step = 2, .9
        ys = np.arange(y.min() + step * .5, y.max(), step); W = t[:, 0].max(); grid = np.array([(x, q) for q in ys for x in sorted(set(list(np.linspace(0, W, nx + 1)[1:-1]) + list(xs)))])
        cen = np.stack([np.zeros(len(ys)), ys], 1); bound = np.concatenate([t[::1], cen]) if False else np.concatenate([t, cen[(ys > y.min() + .02) & (ys < y.max() - .02)]])
        if not LOD:   # rows that follow the edge, where the lid bends most
            m = unit(np.gradient(t, axis=0)); m = np.stack([m[:, 1], -m[:, 0]], 1); m *= np.sign((m * (np.array([0, y.mean()]) - t)).sum(1))[:, None]
            e = [t[1:-1] + m[1:-1] * d for d in (.05, .13)]; far = lambda p, d: np.array([np.hypot(*(t - q).T).min() > d * .85 for q in p]); e = [k[far(k, d)] for k, d in zip(e, (.05, .13))]; grid = np.concatenate([grid[far(grid, .19)]] + e)
        surf(B, S, bound, mat, list(feats), [] if LOD else list(gaps), grid=grid, matfn=matfn, near=.02, clip=(0., 9.))


def wheel(B, x, y, r, w, rim=.66, n=5, kind='alloy', dual=False, seg=22, a0=90):
    """Road wheel on the right side with its outer face at x."""
    o = (0, y, r); rr = r * rim
    if LOD:
        B.lathe([(x, 0), (x, r * .95), (x - .012, r)][::-1], 10, 'rubber', o, inside=False); B.lathe([(x - .01, r), (x - w, r)][::-1], 10, 'rubber', o, inside=False) if False else B.lathe([(x - .01, r), (x - w, r)], 10, 'rubber', o, inside=True)
        B.lathe([(x + .004, rr), (x + .004, 0)], 8, 'metal', o); return
    ty = [(x - .012, rr), (x - .002, rr + .012), (x, (rr + r) / 2 + .01), (x - .010, r - .018), (x - .034, r - .002)]
    B.lathe(ty + [(x - w + .034, r - .002), (x - w, r - .02), (x - w + .01, rr)], seg, 'rubber', o, angle=50, inside=True)
    if dual: B.lathe([(x - w - .03, r - .03), (x - w - .06, r - .002), (x - 2 * w, r - .002)], seg, 'rubber', o, inside=True)
    xf = x - .020
    if kind == 'steel':     # dished steel wheel with hand holes and a hub
        B.lathe([(x - .010, rr + .004), (x - .012, rr - .010), (x - .10, rr - .022), (x - .115, rr * .80), (x - .095, rr * .60), (x - .092, rr * .42)], seg, 'metal', o, angle=40)
        B.lathe([(x - .092, rr * .42), (x - .030, rr * .36), (x - .022, rr * .30), (x - .022, 0)], 16, 'metal', o, angle=30)
        for i in range(8):
            t = i * TAU / 8; c, q = math.cos(t), math.sin(t); d = rr * .70; e = x - .1035; B.tris(np.array([[e + .002 + (.004 if k == 0 else 0), y + (d + a) * c - b * q, r + (d + a) * q + b * c] for k, (a, b) in enumerate([(0, 0)] + [(rr * .085 * math.cos(m * TAU / 7), rr * .085 * math.sin(m * TAU / 7)) for m in range(7)])]) - [0, 0, 0], np.tile([1., 0, 0], (8, 1)), [(0, m + 1, (m + 1) % 7 + 1) for m in range(7)], 'trim')
            t += .39; B.lathe([(x - .092, .017), (x - .060, .015), (x - .060, 0)], 6, 'metal', (0, y + rr * .50 * math.cos(t), r + rr * .50 * math.sin(t)), angle=30)
        return
    f = Curve([(0, xf - .030), (rr * .25, xf - .030), (rr * .6, xf - .014), (rr * .93, xf - .004), (rr, xf - .004)], .012)
    S = Surf(lambda u, v: np.stack([f(np.hypot(u, v)), u + y, v + r], -1)); h = 180 / n; ri, ro = rr * .34, rr * .90
    g = 11 if n <= 5 else (8 if n <= 7 else 5.5); gi = math.degrees(math.asin(min(.9, rr * .10 / ri))) if n <= 7 else 7
    if kind == 'cap': loops = [turn(circle((rr * .74, 0), rr * .085, 7), i * 360 / n) for i in range(n)]
    else: loops = [turn(fillet(polar([(ri, -h + gi), (ri, h - gi), (ro, h - g), (ro, -h + g)], rr * .5), rr * .05, 1), a0 + h + i * 360 / n) for i in range(n)]
    surf(B, S, circle((0, 0), rr - .010, seg), 'metal', [F(l, .045, 'trim', 'metal', .002) for l in loops], grid=circle((0, 0), rr * .22, 8), near=.004)
    B.lathe([(x - .010, rr + .004), (x - .008, rr - .004), (xf - .004, rr - .010)], seg, 'metal', o, angle=20)
    B.lathe([(xf - .030, rr * .17), (xf - .020, rr * .15), (xf - .018, 0)], 10, 'trim', o)


SEGS = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg'}


def numberplate(B, c, s, text='26-81', w=.33, h=.165, tilt=0.):
    """Plate with raised digits, facing +Y (s=1) or -Y (s=-1)."""
    c = np.array(c, float); q = math.radians(tilt)
    def pt(u, v, d): return c + [-u * s, s * (d * math.cos(q) + v * math.sin(q)) * 1., v * math.cos(q) - d * math.sin(q)]
    def quad(u0, u1, v0, v1, d, m): B.tris([pt(u0, v0, d), pt(u1, v0, d), pt(u1, v1, d), pt(u0, v1, d)], np.tile([0, s, 0.], (4, 1)), [(0, 1, 2), (0, 2, 3)], m)
    if LOD: quad(-w / 2, w / 2, -h / 2, h / 2, .006, 'plate'); return
    B.box(c, (w, .012, h), 'plate', .004, faces='xXzZ' + ('Y' if s > 0 else 'y')); d = .0085; b = .0085; hh = h * .50; cw = w * .135; x = -w * .40; y0 = -h * .40
    for ch in text:
        if ch == '-': quad(x, x + w * .07, y0 + hh / 2 - b / 2, y0 + hh / 2 + b / 2, d, 'trim'); x += w * .12; continue
        for k in SEGS[ch]:
            m = hh / 2; r = {'a': (0, cw, hh - b, hh), 'b': (cw - b, cw, m, hh), 'c': (cw - b, cw, 0, m), 'd': (0, cw, 0, b), 'e': (0, b, 0, m), 'f': (0, b, m, hh), 'g': (0, cw, m - b / 2, m + b / 2)}[k]; quad(x + r[0], x + r[1], y0 + r[2], y0 + r[3], d, 'trim')
        x += w * .175
    quad(-w * .16, w * .16, h * .24, h * .36, d, 'trim')


def mirror(B, c, size, mat='paint', arm=None):
    """Door mirror: rounded housing, glass at the back."""
    c, h = np.array(c, float), np.array(size, float) / 2
    if LOD: B.box(c, size, mat, 0); return
    n = 12; a = np.arange(n) * TAU / n; e = .62; cx, cz = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** e, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** e
    pr = [(1, .30), (.80, .66), (.35, .93), (-.25, 1.), (-1, .97)]; R = [np.stack([c[0] + h[0] * k * cx, np.full(n, c[1] + h[1] * t), c[2] + h[2] * k * cz], 1) for t, k in pr]
    N = []
    for i, r in enumerate(R):
        g = R[min(i + 1, 4)] - R[max(i - 1, 0)]; q = np.cross(np.roll(r, -1, 0) - np.roll(r, 1, 0), g); q = unit(q); q *= np.sign((q * (r - c)).sum(1, keepdims=True)); N.append(q)
    for i in range(4): B.quads(R[i], R[i + 1], mat, True, na=N[i], nb=N[i + 1])
    B.tris(R[0], np.tile([0, 1., 0], (n, 1)), [(0, k, k + 1) for k in range(1, n - 1)], mat); q = c + (R[4] - c) * [.90, 1, .88]; B.quads(R[4], q, 'trim', True, hint=np.tile([0, -1., 0], (n, 1)))
    B.tris(q, np.tile([0, -1., 0], (n, 1)), [(0, k, k + 1) for k in range(1, n - 1)], 'glass')
    if arm is not None: p = np.array(arm, float); d = p - c; B.box((p + c) / 2 - [0, 0, h[2] * .35], (abs(d[0]) + .04, .055, .035), 'trim', .006)


def handles(sh, pts, L=.17, H=.026):
    out = []
    for y, z in pts: out.append(F(shape(sh, 'side', [(y + L / 2, z - H / 2), (y + L / 2, z + H / 2), (y - L / 2, z + H / 2), (y - L / 2, z - H / 2)], .011, 2), -.020, 'paint', 'paint', .004))
    return [] if LOD else out


def seats(B, rows, z, W, wheel_at=None):
    """Dark shapes behind the glass."""
    if LOD: return
    for y, xs in rows:
        for x in xs:
            B.box((x, y, z + .10), (W, .12, .44), 'trim', faces='xXyYZ'); B.box((x, y - .01, z + .41), (.24, .09, .17), 'trim', faces='xXyYZ')
    if wheel_at: x, y, zz = wheel_at; B.tube([(x + .17 * math.cos(a), y - .07 * math.sin(a), zz + .16 * math.sin(a)) for a in np.linspace(0, TAU, 11)], .014, 'trim', 4, caps=False)


def strip(sh, view, a, b, h, depth=-.008, mat='trim', wall=None, shrink=.003, r=0., feats=(), step=.2):
    """Straight bar between two points of a view, h high."""
    a, b = np.array(a, float), np.array(b, float); d = [0, h / 2]
    return part(shape(sh, view, [a - d, b - d, b + d, a + d], r, 2, step), depth, mat, wall or mat, shrink, feats)


# ---------------------------------------------------------------- passenger cars
def car(B, c):
    """c: dict with the measures of a car made of a lower shell and a greenhouse."""
    W, L = c['W'], c['L']; yF, yR = c['axles']; R = c['R']; AR = R + c.get('gap', .040); sill = c['sill']; za = R
    def flare(y, z):
        k = 0.
        for ya in (yF, yR): d = np.hypot(y - ya, z - za) - AR; k = k + c.get('flare', .016) * np.exp(-np.maximum(d, -.05) ** 2 / (2 * .055 ** 2)) * ss((z - sill + .10) / .25)
        return k
    hood = Curve(c['hood'], c.get('hblur', .09)); crown = c.get('crown', .05)
    lines = c.get('ridge')
    def cap(x, y):
        z = hood(y) - crown * (x / W) ** 2 * ss((y + 5) / 1)
        if lines: rx, rh, ry = lines; z = z + rh * np.exp(-((np.abs(x) - rx(y)) / .05) ** 2) * ss((y - ry) / .25) * ss((L - .25 - y) / .3)
        return z
    lo = Shell(W, L, -L, [(x * W, y * L) for x, y in c['plan']], c['side'], c['front'], c['rear'], cap, c.get('rho', (.05, .06, .05)), (yF + AR * .9, yR - AR * .9), extra=flare)
    u = c['up']; roof = Curve(u['roof'], .10); rc = u.get('crown', .04)
    rcap = lambda x, y: roof(y) - rc * (x / u['W']) ** 2
    up = Shell(u['W'], u['yf'], u['yr'], [(x * u['W'], y) for x, y in u['plan']], u['side'], u['front'], u['rear'], rcap, u.get('rho', (.07, .05, .05)), u['start'], pw=1.12, blur=.03)
    c['fit'](c, lo, up)
    z0 = min(k[0] for k in u['side']); low = lambda y: cap(np.full(np.shape(y), u['W'] * .9), y) - .02
    seal = lambda ce: ['trim' if (v + zt < cp) else 'paint' for v, zt, cp in zip(ce[:, 1], up.ztop(ce[:, 0]), low(cubic(0, up.ds, up.py, ce[:, 0])) + .034)]
    floor = sill + .03
    gin = lambda x, y: (y < u['yf'] - .10) & (y > u['yr'] + .10) & (x < u['W'] - .06)
    def half(sd):
        b = Body(lo, c.get('bottom', sill), c['rows'], c['lof'], c['log'], [(yF, za, AR), (yR, za, AR)], matfn=c.get('matfn'), floor=floor, well=c['tw'] + .10).build(B, sd)
        tally(B, 'band'); base = up.pos(np.stack([np.linspace(0, up.S, 30 if not LOD else 9), np.interp(np.linspace(0, up.S, 30 if not LOD else 9), up.t, low(up.py) - up.zt)], 1))[:, :2]
        base = base * [.96, .985]; base[[0, -1], 0] = 0
        b.lid(B, 'paint', matfn=None, feats=[F(base, 0, 'trim', None)] + c.get('capf', []), gaps=c.get('capg', []), side=sd)
        g = Body(up, low, u['rows'], u['f'], u.get('g', []), matfn=seal if not LOD else None, seal=.034).build(B, sd); g.lid(B, u.get('roofmat', 'paint'), side=sd, nx=4, step=.26, gaps=u.get('cg', []))
        tally(B, 'upper')
        for y in (yF, yR): wheel(B, W - c.get('inset', .018), y, R, c['tw'], c.get('rim', .66), c.get('spokes', 5), c.get('wheel', 'alloy'))
        tally(B, 'wheels'); m = c.get('mirror')
        if m: mirror(B, (W + m[0], m[1], m[2]), m[3], c.get('mirrormat', 'paint'), (W - .10, m[1] - .02, m[2] - .02))
        if 'half' in c: c['half'](B, lo, up, sd)
    halves(B, half)
    tally(B, 'car'); 
    if 'extra' in c: c['extra'](B, lo, up)
    tally(B, 'extra')
    return lo, up


def window(sh, view, pts, r, shrink=.013, depth=.007, only=0, step=.24):
    f = part(shape(sh, view, pts, r, 3, step), depth, 'glass', 'trim', shrink); f.only = only; return f


def side_glass(sh, dlo, cuts, r=.03, only=0, m=.020, post=.022):
    """Dark frame with separate panes, flush in the body."""
    if LOD: f = [F(shape(sh, 'side', dlo), 0, 'glass', None)]
    else: f = [F(shape(sh, 'side', dlo, r, 3), .004, 'trim', 'trim', .004, [F(shape(sh, 'side', p, r * .8, 2), .004, 'glass', 'trim', .003) for p in panes(dlo, cuts, m, post)])]
    f[0].only = only; return f


def wipers(B, sh, spec):
    if LOD: return
    for (x0, z0), (x1, z1) in spec:
        p = sh.pos(sh.front(np.array([(x0, z0), ((x0 + x1) / 2, (z0 + z1) / 2), (x1, z1)])), -.016); B.tube(p, [.010, .008, .005], 'trim', 5)


def lamp_pod(sh, c, r, depth=-.012, mat='light_head', n=12):
    """Round projector: a metal ring with a glowing lens."""
    q = sh.arc(np.array([c]))[0]; return F(circle(q, r * 1.22, n), -.004, 'metal', 'metal', r * .10, [F(circle(q, r, n), .004, mat, 'metal', r * .06)])


def sedan(B):
    c = dict(W=.92, L=2.35, axles=(1.42, -1.38), R=.330, tw=.215, sill=.215, spokes=5, rim=.69,
             plan=[(0, 1), (.40, .995), (.74, .955), (.97, .83), (1.0, .60), (1.0, .30), (1, 0), (1, -.35), (1.0, -.62), (.965, -.86), (.76, -.965), (.42, -.995), (0, -1)],
             side=[(.15, .055), (.23, .030), (.34, .012), (.50, .004), (.64, .012), (.755, .0), (.80, .006), (.88, .026), (1.0, .060)],
             front=[(.15, .13), (.22, .07), (.30, .015), (.42, 0), (.54, .015), (.62, .05), (.72, .12), (.8, .19)],
             rear=[(.15, .15), (.25, .06), (.36, .005), (.52, 0), (.60, .022), (.72, .034), (.86, .040), (.96, .030), (1.04, .03)],
             hood=[(-2.35, 1.050), (-2.1, 1.058), (-1.6, 1.035), (-1.0, .985), (0, .965), (.8, .965), (1.05, .955), (1.5, .890), (1.95, .795), (2.2, .705), (2.35, .63)],
             crown=.052, rho=(.045, .06, .035), ridge=(lambda y: .50 + .10 * (1.0 - y), .010, .9),
             rows=[.30, .42, .54, .64, .735, .775, .83, .90],
             up=dict(W=.79, yf=1.12, yr=-1.86, start=(-.15, -.55),
                     plan=[(0, 1.12), (.42, 1.10), (.76, 1.01), (.955, .74), (1.0, .35), (1, -.1), (1, -.6), (.985, -1.05), (.90, -1.50), (.66, -1.80), (.36, -1.86), (0, -1.86)],
                     side=[(.90, 0), (1.05, .030), (1.20, .085), (1.33, .150), (1.42, .205)], front=[(.93, 0), (1.10, .24), (1.25, .48), (1.38, .74), (1.45, .90)], rear=[(.96, 0), (1.12, .22), (1.27, .48), (1.38, .72), (1.45, .86)],
                     roof=[(-1.3, 1.36), (-.9, 1.415), (-.3, 1.45), (.1, 1.442), (.4, 1.40)], rows=[1.06, 1.16, 1.26, 1.34], rho=(.075, .05, .05)),
             mirror=(.085, .62, 1.055, (.215, .13, .135)))
    def fit(c, lo, up):
        S = lo.S
        lamp = Lamp(lo, 'arc', [(.545, .592), (.74, .594), (.92, .622), (1.10, .672), (1.25, .728)], [(.58, .668), (.76, .690), (.93, .710), (1.10, .726), (1.26, .738)])
        lamp = part(lamp.loop(), .030, 'light_head' if LOD else 'trim', 'trim', .005, [lamp.pod(.20, .56, .031), lamp.pod(.42, .56, .030), lamp.box(.06, .60, .08, .20, -.012, 'light_head', 'metal'), lamp.box(.60, .86, .22, .72, -.008, 'light_ind_R')])
        gr = [strip(lo, 'front', (-.40 - .02 * i, z), (.40 + .02 * i, z), .010, -.012, 'metal', 'metal', .002, step=.4) for i, z in enumerate((.530, .555, .580))]
        grille = part(shape(lo, 'front', [(-.50, .500), (.50, .500), (.52, .610), (-.52, .610)], .03), .030, 'trim', 'metal', .010, gr)
        intake = part(shape(lo, 'front', [(-.56, .275), (.56, .275), (.48, .395), (-.48, .395)], .03), .045, 'trim', 'trim', .010, [strip(lo, 'front', (-.44, z), (.44, z), .012, -.02, 'trim', step=.4) for z in (.315, .355)])
        fog = part(shape(lo, 'arc', [(.66, .300), (.90, .310), (.93, .385), (.70, .400)], .02), .035, 'trim', 'trim', .008, [lamp_pod(lo, (.80, .350), .026)])
        tl = Lamp(lo, 'arc', [(-.515, .835), (-.70, .822), (-.88, .818), (-1.08, .845), (-1.27, .900)], [(-.515, .922), (-.70, .932), (-.88, .940), (-1.08, .934), (-1.27, .914)])
        tail = part(tl.loop(), -.010, 'light_tail', 'trim', .006, [tl.box(.08, .80, .58, .86, .006, 'light_brake'), tl.box(.30, .56, .14, .42, .006, 'light_ind_R'), tl.box(.08, .26, .14, .42, .006, 'metal')])
        bar = strip(lo, 'rear', (-.46, .905), (.46, .905), .018, -.010, 'metal', 'trim', .004)
        recess = part(shape(lo, 'rear', [(-.30, .625), (.30, .625), (.34, .845), (-.34, .845)], .03, 3), .022, 'paint', 'paint', .020)
        diff = part(shape(lo, 'rear', [(-.60, .245), (.60, .245), (.54, .385), (-.54, .385)], .03, 3), .025, 'trim', 'trim', .010)
        refl = part(shape(lo, 'arc', [(-.62, .43), (-.62, .455), (-.86, .455), (-.86, .43)]), -.004, 'light_tail', 'trim', .003)
        c['lof'] = [lamp, grille, intake, fog, tail, bar, recess, diff, refl] + handles(lo, [(.02, .845), (-.98, .855)]) + [strip(lo, 'side', (.93, .240), (-.90, .240), .020, -.006, 'trim')]
        c['log'] = [cutline(lo, 'side', [(.80, .925), (.84, .70), (.80, .265), (-.84, .265), (-.93, .42), (-1.01, .74), (-1.22, .955)], .07), cutline(lo, 'side', [(-.14, .930), (-.17, .60), (-.155, .275)], .05),
                    cutline(lo, 'rear', [(.490, .99), (.485, .83), (.43, .60), (-.43, .60), (-.485, .83), (-.490, .99)], .04), cutline(lo, 'arc', [(1.30, .748), (1.23, .56), (1.26, .42)], .03), cutline(lo, 'arc', [(-1.32, .905), (-1.26, .60), (-1.30, .45)], .03)]
        hood_edge = [(.735, 1.12), (.725, 1.5), (.69, 1.9), (.60, 2.10), (.30, 2.185), (0, 2.195)]
        c['capg'] = [Gap(np.array(densify(np.array(hood_edge), .16, False)))] ; tl = [(.655, -2.27), (.66, -2.05), (.70, -1.75)]; c['capg'].append(Gap(densify(np.array(tl), .14, False)))
        c['capf'] = []
        c['up']['f'] = [window(up, 'front', [(-.71, .985), (.71, .985), (.572, 1.378), (-.572, 1.378)], .045), window(up, 'rear', [(-.60, 1.085), (.60, 1.085), (.50, 1.360), (-.50, 1.360)], .05)] + side_glass(up,
            [(.735, .992), (.185, 1.330), (-.35, 1.368), (-.80, 1.340), (-1.20, 1.190), (-1.44, 1.035), (-1.30, 1.022)], [-.19, -1.02], .02)
        def half(B, lo, up, sd):
            pass
        def extra(B, lo, up):
            numberplate(B, (0, 2.345, .455), 1); numberplate(B, (0, -2.312, .735), -1); wipers(B, up, [((.55, .995), (-.06, 1.035)), ((-.12, .995), (-.62, 1.05))])
            seats(B, [(.05, (.36, -.36)), (-.95, (.36, -.36))], .80, .46, (.36, .55, .93))
            if not LOD:
                for x in (.56, -.56): B.lathe([(-2.20, .034), (-2.285, .036), (-2.285, .029), (-2.22, .027)], 12, 'metal', (x, 0, .300), axis='y')
                B.box((0, -.92, float(up.cap(0, -.92)) + .018), (.045, .13, .05), 'trim', .012)
        c['half'], c['extra'] = half, extra
    c['fit'] = fit; car(B, c)


TYPES = {'sedan': sedan}


def tally(B, what, mark=[0]):
    if os.environ.get('CHECK'): print('   ', what, B.count() - mark[0])
    mark[0] = B.count()


def main():
    global LOD
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = os.path.abspath(a[0]) if a else os.path.join(ROOT, 'public', 'models', 'traffic.glb'); only = a[1].split(',') if len(a) > 1 else list(TYPES)
    bpy.ops.wm.read_factory_settings(use_empty=True); objs = []
    for name in only:
        for LOD in (False, True):
            B = Builder(); TYPES[name](B); o, n = B.object(name + ('_lod' if LOD else '')); objs.append(o); bb = np.array(o.bound_box); print(f'TRIS {o.name} {n}  x {bb[:,0].min():.3f} {bb[:,0].max():.3f}  y {bb[:,1].min():.3f} {bb[:,1].max():.3f}  z {bb[:,2].min():.3f} {bb[:,2].max():.3f}')
    export(out, objs)


if __name__ == '__main__':
    main()
