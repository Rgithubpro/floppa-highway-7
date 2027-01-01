"""Everything that is fitted to a body: glass, arches, lamps, grilles, gaps, trim, cabin. All of it is placed on the body formula, so it always fits."""
from kit import *
V3 = lambda *a: np.array(a, float)


def arch_line(a, grow=0.):
    """Outline of a wheel arch: round above the axle, straight down below it."""
    n, R, f = a.get('n', 2), a['R'] + grow, a.get('flat', 1); t = np.linspace(0, math.pi, 49); c, d = np.cos(t), np.sin(t); q = np.stack([a['y'] + R * np.sign(c) * np.abs(c) ** (2 / n), a['z'] + R * np.abs(d) ** (2 / n) / f], 1); return np.concatenate([q, [[a['y'] - R, -1], [a['y'] + R, -1]]])


# ── shapes ───────────────────────────────────────────────────────────────────
def sheet(P, N, ring=False):
    """Skin over rows of points P[row][k]; every face is turned the way its normals point."""
    P, N = np.asarray(P, float), np.asarray(N, float); m, k = P.shape[:2]; i, j = np.meshgrid(np.arange(m - 1), np.arange(k if ring else k - 1), indexing='ij'); a = (i * k + j).ravel(); b = (i * k + (j + 1) % k).ravel(); V, W = P.reshape(-1, 3), unit(N.reshape(-1, 3)); T = np.concatenate([np.stack([a, b, b + k], 1), np.stack([a, b + k, a + k], 1)]); f = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); ok = np.linalg.norm(f, axis=1) > 1e-12; T, f = T[ok], f[ok]; bad = (f * (W[T].sum(1))).sum(1) < 0; T[bad] = T[bad][:, ::-1]; return V, T, W


def resample(Q, step, closed=False):
    Q = np.asarray(Q, float); R = np.concatenate([Q, Q[:1]]) if closed else Q; l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(R, axis=0), axis=1))]); n = max(2, int(l[-1] / step) + 1); t = np.linspace(0, l[-1], n + (1 if closed else 0)); q = np.stack([np.interp(t, l, R[:, k]) for k in range(R.shape[1])], 1); return q[:-1] if closed else q


def tangents(P, closed=False):
    if closed: return unit(np.roll(P, -1, 0) - np.roll(P, 1, 0))
    return unit(np.gradient(P, axis=0))


def sweep(P, U, sec, closed=False, caps=True, smoothed=False):
    """A flat section (sideways, outward) drawn along a line. U = outward direction at every point. sec = corner points, in order."""
    P, U = np.asarray(P, float), np.asarray(U, float); t = tangents(P, closed); side = unit(np.cross(t, U)); up = unit(np.cross(side, t)); Q = np.asarray(sec, float); k = len(Q); out = []
    row = lambda q: P + side * q[0] + up * q[1]; c = Q.mean(0)
    if smoothed: nr = lambda q: unit(side * (q - c)[0] + up * (q - c)[1]); R = [row(q) for q in Q]; return [sheet(np.stack(R + R[:1], 0), np.stack([nr(q) for q in Q] + [nr(Q[0])], 0), closed)]
    for i in range(k):
        a, b = Q[i], Q[(i + 1) % k]; e = b - a
        if np.hypot(*e) < 1e-6: continue
        n = np.array([e[1], -e[0]]) / np.hypot(*e); n = n if n @ ((a + b) / 2 - c) > 0 else -n; w = side * n[0] + up * n[1]; out.append(sheet(np.stack([row(a), row(b)]), np.stack([w, w]), closed))
    if caps and not closed:
        for j, s in ((0, -1), (-1, 1)): V = np.stack([row(q)[j] for q in Q]); T = np.array([[0, i, i + 1] for i in range(1, k - 1)]); nn = t[j] * s; f = np.cross(V[1] - V[0], V[2] - V[0]); T = T if f @ nn > 0 else T[:, ::-1]; out.append((V, T, np.tile(nn, (k, 1))))
    return out
box_sec = lambda w, h, b=0.: [(-w / 2, -b), (w / 2, -b), (w / 2, h), (-w / 2, h)]
def bar_sec(w, h, b=.25, back=0.): c = min(w, h) * b; return [(-w / 2, -back), (w / 2, -back), (w / 2, h - c), (w / 2 - c, h), (-w / 2 + c, h), (-w / 2, h - c)]
def round_sec(r, n=10, ry=None): return [(r * math.cos(t), (ry or r) * math.sin(t)) for t in np.linspace(0, 2 * math.pi, n, endpoint=False)]


def lathe(c, d, prof, n=24, up=(0, 0, 1)):
    """Turned shape: profile (radius, forward) round axis d at point c, smooth along the profile where it bends gently."""
    d = unit(V3(*d)); a = unit(np.cross(up, d)) if abs(np.dot(up, d)) < .99 else V3(1, 0, 0); b = np.cross(d, a); t = np.linspace(0, 2 * math.pi, n, endpoint=False); C, S = np.cos(t)[:, None], np.sin(t)[:, None]; out = []; prof = np.asarray(prof, float); e = np.diff(prof, axis=0); m = np.stack([e[:, 1], -e[:, 0]], 1); m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9); ring = lambda p: c + (a * C + b * S) * p[0] + d * p[1]; nor = lambda q: (a * C + b * S) * q[0] + d * q[1]
    for i in range(len(prof) - 1):
        n0 = m[i] + m[i - 1] if i and m[i] @ m[i - 1] > .8 else m[i]; n1 = m[i] + m[i + 1] if i < len(m) - 1 and m[i] @ m[i + 1] > .8 else m[i]; out.append(sheet(np.stack([ring(prof[i]), ring(prof[i + 1])]), np.stack([nor(n0), nor(n1)]), True))
    return out


def pill(sx, sy, sz, r, n=3, f=None):
    """Box with round edges. f(v) may bend it."""
    k = 2 * n + 2; u = np.linspace(-1, 1, k); g = np.concatenate([np.tan(np.linspace(-math.pi / 4, 0, n + 1)), np.tan(np.linspace(0, math.pi / 4, n + 1))]); hs = np.array([-1] * (n + 1) + [1] * (n + 1)); V, N, T, o = [], [], [], 0; H = np.maximum(V3(sx, sy, sz) / 2 - r, 0)
    for ax in range(3):
        for s in (-1, 1):
            i, j = np.meshgrid(np.arange(k), np.arange(k), indexing='ij'); d = np.zeros((k * k, 3)); h = np.zeros((k * k, 3)); b, c = (ax + 1) % 3, (ax + 2) % 3; d[:, ax] = s; d[:, b] = g[i.ravel()]; d[:, c] = g[j.ravel()]; h[:, ax] = s; h[:, b] = hs[i.ravel()]; h[:, c] = hs[j.ravel()]; d = unit(d); V.append(h * H + d * r); N.append(d); a = (np.arange(k - 1)[:, None] * k + np.arange(k - 1)).ravel(); q = np.concatenate([np.stack([a, a + k, a + k + 1], 1), np.stack([a, a + k + 1, a + 1], 1)]); T.append((q if s > 0 else q[:, ::-1]) + o); o += k * k
    V, N, T = np.concatenate(V), np.concatenate(N), np.concatenate(T)
    if f is not None: e = 1e-3; J = np.stack([(f(V + V3(*(e * (q == i) for q in range(3)))) - f(V)) / e for i in range(3)], 2); V = f(V); N = unit(np.einsum('nij,nj->ni', np.linalg.inv(J).swapaxes(1, 2), N)); c = np.linalg.det(J); T = T if c.mean() > 0 else T[:, ::-1]
    a = np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1); return V, T[a > 1e-10], N


def move(at=(0, 0, 0), rx=0., ry=0., rz=0.):
    c, s = math.cos, math.sin; X = np.array([[1, 0, 0], [0, c(rx), -s(rx)], [0, s(rx), c(rx)]]); Y = np.array([[c(ry), 0, s(ry)], [0, 1, 0], [-s(ry), 0, c(ry)]]); Z = np.array([[c(rz), -s(rz), 0], [s(rz), c(rz), 0], [0, 0, 1]]); M = Z @ Y @ X; return lambda v: v @ M.T + V3(*at)


def clip(Q, p, q, step=.03):
    """The parts of the line p-q that lie inside an outline."""
    n = max(40, int(np.hypot(*(np.subtract(q, p))) / .004)); t = np.linspace(0, 1, n); L = np.outer(1 - t, p) + np.outer(t, q); m = inside(Q, L[:, 0], L[:, 1]) < 0; e = np.diff(np.concatenate([[0], m.astype(int), [0]])); return [resample(L[a:b], step) for a, b in zip(np.nonzero(e == 1)[0], np.nonzero(e == -1)[0]) if b - a > 2]


class Kit:
    def __init__(s, S, B, M, shell, sub, O, N): s.S, s.B, s.M, s.sh, s.sub, s.O, s.N = S, B, M, shell, sub, O, N; s.open = set()
    def put(s, node, mat, parts, mirror=True):
        for V, T, N in (parts if isinstance(parts, list) else [parts]): s.M.add(node, mat, V, T, N, mirror)
    def half(s, P, N=None):
        """Lines that cross the middle are cut there."""
        return P
    def conv(s, c, pts, frm=None):
        """Drawing points given in another view are moved into drawing c."""
        return s.B.draw(c, [(frm, *p) if frm and not isinstance(p[0], str) else p for p in pts])
    def lay(s, c, Q, depth=0., step=.03, closed=False):
        """A flat line laid on the body: points and normals. Everything left of the middle is dropped."""
        Q = resample(Q, step, closed)
        if c not in ('side',) and closed and (Q[:, 0] < -1e-6).any() and c in ('front', 'rear', 'top') or (c[0] in 'ub' and closed and (Q[:, 0] < -1e-6).any()):
            k = next(i for i in range(len(Q)) if Q[i - 1][0] < 0 <= Q[i][0]); Q = np.roll(Q, -k, 0); m = np.nonzero(Q[:, 0] < 0)[0][0]; Q = np.concatenate([[[0, Q[0][1]]], Q[:m], [[0, Q[m - 1][1]]]]); closed = False
        elif c in ('front', 'rear', 'top') or c[0] in 'ub':
            m = Q[:, 0] >= -1e-6
            if not m.all(): i = np.nonzero(m)[0]; a, b = i[0], i[-1]; Q = np.concatenate([[[0, Q[a][1]]] if a > 0 else np.zeros((0, 2)), Q[a:b + 1], [[0, Q[b][1]]] if b < len(Q) - 1 else np.zeros((0, 2))])
        P, N = s.B.at(c, Q[:, 0], Q[:, 1], depth)
        if c in ('front', 'rear', 'top') or c[0] in 'ub': z = np.abs(Q[:, 0]) < 1e-6; P[z, 0] = 0; N[z, 0] = 0; N = unit(N)
        return P, N, closed

    # ── body ──
    def shell(s):
        for n, (P, Q, T) in s.sub.items():
            node, mat = s.N.get(n, ('body_rear', 'paint'))
            if mat is None: continue
            if mat == 'glass': P = P - Q * .0035
            elif mat == 'under':                                # black, and open above the wheels
                m = P[T].mean(1); hole = np.zeros(len(T), bool); mat = 'gap'
                for a, e in zip(s.S['arches'], 'FR'): hole |= (np.abs(m[:, 1] - a['y']) < a['R']) & (m[:, 0] > s.B.wheel[e][0] - s.B.wheel[e][3] / 2 - .06)
                T = T[~hole]
            s.M.add(node, mat, P, T, Q)
        s.inner()
    def inner(s):
        """The inside of roof, pillars and doors, seen through the windows."""
        for n, (P, Q, T) in s.sub.items():
            if n not in ('body', 'frame', 'screenB', 'backB'): continue
            m = P[T].mean(1); C = s.S['cabin']; k = (m[:, 2] > float(s.S['cabin'].get('lining', .0)) + s.B.under(0) + .18) & (m[:, 1] < s.S['split'] + .5) & (m[:, 1] > C.get('end', -1.4)) & (Q[T].mean(1)[:, 2] > -.5)
            if k.any(): s.M.add('cabin', 'interior', P - Q * (.014 if n != 'body' else .022), T[k][:, ::-1], -Q)
    def rim(s, name, depth, r=.004, d=None, edge='paint', wall='trim', back='gap', node=None, taper=0., flatten=0.):
        """Turns a region into an opening: rounded edge, walls, and a back."""
        if name not in s.sub: return
        P, Q, T = s.sub[name]; node = node or s.N[name][0]; D = None if d is None else unit(V3(*d))
        for ids, closed in border(s.sub[name]):
            p, n = P[ids], Q[ids]; t = tangents(p, closed); dd = -n if D is None else np.tile(D, (len(p), 1)); e = unit(np.cross(n, t)); e0 = unit(e - dd * (e * dd).sum(1, keepdims=True)); mid = np.abs(p[:, 0]) < 1e-6; e0[mid, 0] = 0; rows, nor = [], []
            for a in (0, .4, .8, 1.2, math.pi / 2): rows.append(p + e0 * r * math.sin(a) + dd * r * (1 - math.cos(a))); nor.append(unit(n * math.cos(a) + e0 * math.sin(a)))
            s.put(node, edge, sheet(rows, nor, closed)); w = p + e0 * (r + taper * depth) + dd * depth; s.put(node, wall, sheet([rows[-1], w], [e0, e0], closed))
        if back: v = P + (D if D is not None else -Q) * depth; s.M.add(node, back, v, T, Q if not flatten else None)
    def gap(s, c, pts, closed=False, node=None, w=.0042, b=.0042, r=.02, dark=True, frm=None, skip=()):
        """A panel gap: a dark line between two edges that are rounded to the light."""
        Q = pts if isinstance(pts, np.ndarray) else outline(s.conv(c, pts, frm), r, closed); P, N, closed = s.lay(c, Q, 0, .022, closed); ok = ~s.holes(P, N, skip)
        if closed and ok.all(): runs = [(P, N, True)]
        else:
            if closed and not ok[0]: pass
            elif closed: k = int(np.nonzero(~ok)[0][0]); P, N, ok = np.roll(P, -k, 0), np.roll(N, -k, 0), np.roll(ok, -k)
            e = np.diff(np.concatenate([[0], ok.astype(int), [0]])); runs = [(P[a:z], N[a:z], False) for a, z in zip(np.nonzero(e == 1)[0], np.nonzero(e == -1)[0]) if z - a > 1]
            long = [float(np.linalg.norm(np.diff(p, axis=0), axis=1).sum()) for p, _, _ in runs]; runs = [q for q, l in zip(runs, long) if l > .17 or l == max(long)]      # no loose ends behind a lamp
        for P, N, cl in runs:
            t = tangents(P, cl); side = unit(np.cross(t, N)); o = N * .0006; nd = node or ('body_front' if P[:, 1].mean() > s.S['split'] - .01 else 'body_rear')
            for k in (1, -1): s.put(nd, 'paint', sheet([P + o * .6 + side * k * (w / 2 + b), P + o + side * k * w / 2], [N, unit(N - side * k * 1.1)], cl))
            if dark: s.put(nd, 'gap', sheet([P + o - side * w / 2, P + o + side * w / 2], [N, N], cl))
    def holes(s, P, N, skip=()):
        """Which of these points lie in an opening, a window or a lamp?"""
        m = np.zeros(len(P), bool)
        for n, (c, Q) in s.O.items():
            if n in skip or n not in s.open or c is None: continue
            a, b = s.B.flat(c, P); m |= (inside(Q, a, b) < .002) & (N @ s.B.chart(c)[0] > .05)
        return m
    def strip(s, c, pts, w, h, mat='trim', node=None, depth=0., closed=False, r=.02, frm=None, bevel=.25, back=.0, step=.03, mirror=True):
        """A strip with bevelled edges that follows the body."""
        Q = pts if isinstance(pts, np.ndarray) else outline(s.conv(c, pts, frm), r, closed); P, N, closed = s.lay(c, Q, depth, step, closed)
        if len(P) > 1: s.put(node or ('body_front' if P[:, 1].mean() > s.S['split'] else 'body_rear'), mat, sweep(P, N, bar_sec(w, h, bevel, back), closed), mirror)

    # ── openings with something in them ──
    def grille(s, name, style='mesh', pitch=.03, depth=.06, inset=.018, w=.005, h=.012, frame=None, mat='grille', r=.006, edge='paint', back='gap', tilt=0., wall='trim', **_):
        c, Q = s.O[name]; d = s.B.chart(c)[0]; node = s.N[name][0]; s.rim(name, depth, r, -d, edge, wall, back)
        if frame: s.strip(c, Q, frame[1], frame[2], frame[0], node, closed=True, step=.02)
        lo, hi = Q.min(0), Q.max(0); mid = c in ('front', 'rear', 'top') and lo[0] < 0; lines = []
        if style in ('h', 'hv'): lines += [((lo[0] - .01, v), (hi[0] + .01, v + tilt * (hi[0] - lo[0]))) for v in np.arange(lo[1] + pitch * .6, hi[1], pitch)]
        if style in ('v', 'hv'): lines += [((u, lo[1] - .01), (u + tilt * (hi[1] - lo[1]), hi[1] + .01)) for u in (np.arange(pitch / 2, hi[0], pitch) if mid else np.arange(lo[0] + pitch * .6, hi[0], pitch))]
        if style == 'mesh':
            H = hi[1] - lo[1]; k = .62
            for u in np.arange(lo[0] - H / k - pitch, hi[0] + H / k + pitch, pitch): lines += [((u, lo[1]), (u + H / k, hi[1])), ((u, hi[1]), (u + H / k, lo[1]))]
        if style == 'honey':
            a = pitch / math.sqrt(3); I, J = np.meshgrid(np.arange(-2, int((hi[0] - lo[0]) / (1.5 * a)) + 3), np.arange(-2, int((hi[1] - lo[1]) / pitch) + 3)); cx = (0 if mid else lo[0]) + 1.5 * a * I.ravel() * (1 if not mid else 1); cy = lo[1] + pitch * (J.ravel() + .5 * (I.ravel() % 2)); E = []
            for k in (0, 1, 2): t0, t1 = math.pi / 3 * k, math.pi / 3 * (k + 1); E.append(np.stack([cx + a * math.cos(t0), cy + a * math.sin(t0), cx + a * math.cos(t1), cy + a * math.sin(t1)], 1))
            E = np.concatenate(E); m = (inside(Q, E[:, 0], E[:, 1]) < .002) & (inside(Q, E[:, 2], E[:, 3]) < .002) & ((E[:, [0, 2]].min(1) > -1e-4) | (not mid)); E = E[m]
            if len(E):
                A, _ = s.B.at(c, E[:, 0], E[:, 1], inset); Z, _ = s.B.at(c, E[:, 2], E[:, 3], inset); t = unit(Z - A); q = unit(np.cross(t, d)); L = [(A + q * w / 2, Z + q * w / 2, d), (A - q * w / 2, Z - q * w / 2, d)]; V = np.stack([A + q * w / 2, Z + q * w / 2, Z - q * w / 2, A - q * w / 2, A + q * w / 2 - d * h, Z + q * w / 2 - d * h, Z - q * w / 2 - d * h, A - q * w / 2 - d * h], 1); n = len(E); o = np.arange(n)[:, None] * 12; X = np.concatenate([V[:, [0, 1, 2, 3]], V[:, [0, 1, 5, 4]], V[:, [3, 2, 6, 7]]], 1).reshape(-1, 3); nn = np.concatenate([np.tile(d, (n, 4, 1)), np.repeat(q[:, None], 4, 1), np.repeat(-q[:, None], 4, 1)], 1).reshape(-1, 3); T = []
                for b, fl in ((0, 0), (4, 1), (8, 0)): a1 = np.concatenate([o + [b, b + 1, b + 2], o + [b, b + 2, b + 3]]); T.append(a1)
                T = np.concatenate(T); f = np.cross(X[T[:, 1]] - X[T[:, 0]], X[T[:, 2]] - X[T[:, 0]]); bad = (f * nn[T[:, 0]]).sum(1) < 0; T[bad] = T[bad][:, ::-1]; s.M.add(node, mat, X, T, nn)
        for p, q in lines:
            for L in clip(Q, p, q, .05):
                if mid and (L[:, 0] < 0).all(): continue
                P, N, _ = s.lay(c, L, inset, .05)
                if len(P) > 1: s.put(node, mat, sweep(P, np.tile(d, (len(P), 1)), [(-w / 2, -h), (-w / 2, 0), (w / 2, 0), (w / 2, -h)], caps=False))
    def lamp(s, name, items=(), depth=.06, cover='glass_light', back='gloss', wall='gloss', edge='paint', r=.0035, frm='front', rim=None, sink=.0025, **_):
        """A lamp: a deep housing behind clear glass, with what gives the light in it. Items are placed in the drawing `frm`, at a depth behind the glass."""
        c, Q = s.O[name]; d = s.B.chart(c)[0]; node = s.N[name][0]; s.rim(name, depth, r, -d, edge, wall, back); P, N, T = s.sub[name]
        if cover: s.M.add(node, cover, P - d * sink, T, N)
        if rim: s.strip(c, Q, rim[1], rim[2], rim[0], node, closed=True, step=.02)
        s.fill(node, c, items, frm)
    def fill(s, node, c, items, frm=None):
        d = s.B.chart(c)[0]; spot = lambda a, b, dp: s.B.at(c, *s.conv(c, [(a, b)], frm)[0][:2], dp)[0][0]; side = name_side = None
        for it in items:
            k, a = it[0], it[1:]; o = a[-1] if isinstance(a[-1], dict) else {}
            if k == 'lens':                                # projector: dark bowl, bright ring, glass ball
                x, z, R = a[:3]; p = spot(x, z, o.get('depth', .030)); ax = o.get('axis', d * V3(.35, 1, 1)); m = o.get('mat', 'light_head'); s.put(node, o.get('ring', 'chrome'), lathe(p, ax, [(R * 1.28, -.02), (R * 1.28, .004), (R * 1.20, .009), (R * 1.08, .006), (R * 1.04, -.004)])); s.put(node, m, lathe(p, ax, [(R * 1.05, -.004), (R * .96, .004), (R * .75, R * .30), (R * .45, R * .46), (R * .15, R * .53), (0, R * .54)], 20))
            elif k == 'bowl':                              # old round lamp: mirror bowl with a bulb
                x, z, R = a[:3]; p = spot(x, z, o.get('depth', .012)); ax = o.get('axis', V3(0, d[1] if abs(d[1]) > .2 else 1, 0)); s.put(node, 'chrome', lathe(p, ax, [(R, 0), (R * .86, -R * .30), (R * .62, -R * .55), (R * .3, -R * .70), (0, -R * .74)], 28)); s.put(node, o.get('mat', 'light_head'), lathe(p, ax, [(R * .34, -R * .62), (R * .32, -R * .38), (R * .2, -R * .28), (0, -R * .25)], 16)); s.put(node, o.get('ring', 'chrome'), lathe(p, ax, [(R * 1.10, -.02), (R * 1.10, .006), (R * 1.05, .010), (R, .004), (R, -.01)], 28))
                if o.get('glass', 1): s.put(node, 'glass_light', lathe(p, ax, [(R, .002), (R * .8, R * .10), (R * .45, R * .18), (0, R * .21)], 24))
            elif k == 'ring': x, z, R = a[:3]; w = o.get('w', .008); p = spot(x, z, o.get('depth', .012)); ax = o.get('axis', d); s.put(node, o.get('mat', 'light_drl'), lathe(p, ax, [(R + w / 2, -.006), (R + w / 2, 0), (R + w * .3, w * .35), (R - w * .3, w * .35), (R - w / 2, 0), (R - w / 2, -.006)], 28))
            elif k == 'disc': x, z, R = a[:3]; p = spot(x, z, o.get('depth', .012)); s.put(node, o.get('mat', 'light_brake'), lathe(p, o.get('axis', d), [(R, -.01), (R, 0), (R * .9, .003), (0, .004)], 24))
            elif k == 'tube':                              # light strip
                w = o.get('w', .010); Q = outline(s.conv(c, a[0], frm), o.get('r', .02), o.get('closed', False)); P, N, cl = s.lay(c, Q, o.get('depth', .012), .02, o.get('closed', False)); hh = o.get('h', .006)
                if len(P) > 1: s.put(node, o.get('mat', 'light_drl'), sweep(P, np.tile(d, (len(P), 1)), bar_sec(w, hh, .3, .012), cl)); o.get('bed') and s.put(node, o['bed'], sweep(P, np.tile(d, (len(P), 1)), box_sec(w + .012, -.004, .02), cl))
            elif k == 'patch':                             # a lit or dark field
                Q = outline(s.conv(c, a[0], frm), o.get('r', .006)); q = Q.copy(); P, N = s.B.at(c, q[:, 0], q[:, 1], o.get('depth', .018)); m = P.mean(0); n = len(P); V = np.concatenate([P, [m]]); T = np.array([[i, (i + 1) % n, n] for i in range(n)]); f = np.cross(V[T[0][1]] - V[T[0][0]], V[T[0][2]] - V[T[0][0]]) @ d; T = T if f > 0 else T[:, ::-1]; s.M.add(node, o.get('mat', 'light_brake'), V, T, np.tile(d, (n + 1, 1))); s.put(node, o.get('side', 'gloss'), sheet([P, P - d * .03], [unit(P - m), unit(P - m)], True))
            elif k == 'louvre':                            # thin dark blades, for depth
                Q = outline(s.conv(c, a[0], frm), .004); lo, hi = Q.min(0), Q.max(0)
                for v in np.arange(lo[1] + .004, hi[1], o.get('pitch', .009)):
                    for L in clip(Q, (lo[0] - .01, v), (hi[0] + .01, v)): P, N, _ = s.lay(c, L, o.get('depth', .03), .04); len(P) > 1 and s.put(node, o.get('mat', 'trim'), sweep(P, np.tile(d, (len(P), 1)), [(-.0012, -.02), (-.0012, 0), (.0012, 0), (.0012, -.02)], caps=False))

    # ── what every car has ──
    def details(s):
        S, B, g = s.S, s.B, s.S.get; E = s.M.e; s.open = {n for n in s.O if n in s.N and (s.N[n][1] is None or n in ('dlo', 'screenB', 'backB'))} | {'dlo'}
        for a, e in zip(S['arches'], 'FR'): s.arch(a, e)
        for o in g('grilles', ()): s.grille(**o)
        for o in g('lamps', ()): s.lamp(**o)
        for o in g('pockets', ()): s.rim(o['name'], o.get('depth', .03), o.get('r', .005), o.get('d', -B.chart(s.O[o['name']][0])[0]), o.get('edge', 'paint'), o.get('wall', 'paint'), o.get('back', 'paint'))
        for o in g('gaps', ()): s.gap(**o)
        for o in g('panels', ()):
            if o.get('gap'): s.gap(o['c'], s.O[o['name']][1], True)
        for o in g('strips', ()): s.strip(**o)
        for o in g('fills', ()): s.fill(**o)
        for k, l in (('head', g('head_at')), ('tail', g('tail_at'))): p = B.at(k == 'head' and 'front' or 'rear', *l)[0][0]; E[k + '_R'], E[k + '_L'] = p, p * [-1, 1, 1]
        for f in ('handles', 'mirrors', 'exhausts', 'wipers', 'diffuser', 'splitter', 'skirt', 'wing', 'rails', 'fuel', 'cabin_', 'plates', 'extra'):
            if f == 'extra':
                for h in g('extra', ()): h(s)
            elif f == 'cabin_': s.cabin(g('inside', {}))
            elif g(f) is not None: getattr(s, f)(g(f))
        yb = S['cabin']['screen'][0]; E['cam_hood'] = V3(0, yb + .25, float(B.at('top', 0, yb + .25)[0][0, 2]) + .10)
    def arch(s, a, e):
        """Rolled edge and a dark liner round the wheel."""
        n = 'arch' + e; x, y, r, w = s.B.wheel[e]; s.rim(n, .035, .007, (-1, 0, 0), 'paint' if not s.S.get('cladding') else 'trim', 'gap', None); Q = arch_line(a, .004)[:-2]; lo = lambda k: float(s.B.under(k)) + .012; Q = np.concatenate([[[Q[0, 0], lo(Q[0, 0])]], Q, [[Q[-1, 0], lo(Q[-1, 0])]]]); c = np.array([a['y'], a['z']]); inw = unit(np.stack([c[0] - Q[:, 0], np.minimum(c[1] - Q[:, 1], 0)], 1)); N = np.stack([0 * inw[:, 0], inw[:, 0], inw[:, 1]], 1); out = np.minimum(s.B.X(Q[:, 0], np.clip(Q[:, 1], .12, 3)) - .02, 1.2); xi = x - w / 2 - .07; s.put('body_rear' if e == 'R' else 'body_front', 'gap', sheet([np.stack([out, Q[:, 0], Q[:, 1]], 1), np.stack([0 * out + xi, Q[:, 0], Q[:, 1]], 1)], [N, N])); m = len(Q); V = np.concatenate([np.stack([0 * out + xi, Q[:, 0], Q[:, 1]], 1), [[xi, a['y'], lo(a['y'])]]]); T = np.array([[i, i + 1, m] for i in range(m - 1)]); f = np.cross(V[T[10, 1]] - V[T[10, 0]], V[T[10, 2]] - V[T[10, 0]])[0]; s.M.add('body_rear' if e == 'R' else 'body_front', 'gap', V, T if f > 0 else T[:, ::-1], np.tile([1., 0, 0], (m + 1, 1)))
    def handles(s, L):
        for o in L:
            k = o.get('kind', 'bar'); y, z, l = o['at'][0], o['at'][1], o.get('l', .19); t = o.get('tilt', .03); c = lambda u, v: (y + u, z + v + u * t); pts = [c(-l / 2, 0), c(l / 2, 0)]; mat = o.get('mat', 'paint')
            if k == 'flush': h = o.get('h', .026); s.gap('side', outline([c(-l / 2, -h / 2), c(l / 2, -h / 2), c(l / 2, h / 2), c(-l / 2, h / 2)], h * .48), True, w=.003, b=.003)
            elif k == 'slot': s.strip('side', outline(pts, 0, False), .016, .0015, 'gap')
            else:
                s.strip('side', outline([c(-l / 2, -.006), c(l / 2, -.006)], 0, False), .034, .0012, 'gap'); P, N, _ = s.lay('side', np.array([c(u * l / 2, 0) for u in np.linspace(-1, 1, 9)]), 0, .02); u = np.linspace(-1, 1, len(P)); lift = .030 * (1 - u ** 6) + .002; s.put('body_rear', mat, sweep(P + V3(1, 0, 0) * lift[:, None], N, round_sec(.0115, 8, .008), smoothed=True))
    def mirrors(s, o):
        """Door mirrors. kinds: modern (on an arm), blade (thin racing arm), classic (small chrome dish)."""
        k = o.get('kind', 'modern'); y, z = o['at']; p, n = s.B.at('side', y, z); p = p[0]; sx, sy, sz = o.get('size', dict(modern=(.20, .15, .125), blade=(.20, .13, .085), classic=(.15, .07, .105))[k]); out = o.get('out', dict(modern=.13, blade=.20, classic=.13)[k]); h = p + V3(out, o.get('dy', .03), o.get('dz', .055)); mat = o.get('mat', 'paint')
        def bend(v): u = v[:, 0] / (sx / 2); f = np.clip(v[:, 1] / (sy / 2), 0, 1) ** 2; q = v.copy(); q[:, 2] = v[:, 2] * (1 - .30 * f) * (1 - .12 * np.clip(u, 0, 1) ** 2) + .006 * u; q[:, 0] = v[:, 0] * (1 - .14 * f); q[:, 1] = v[:, 1] * (1 - .30 * np.clip(u, 0, 1) ** 2) - .020 * u; return q + h
        s.put('body_rear', mat, pill(sx, sy, sz, min(sy, sz) * .44, 4, bend)); s.put('body_rear', 'chrome', pill(sx * .76, .008, sz * .70, .003, 2, lambda v: v * [1, 1, 1] + h + np.stack([0 * v[:, 0], -sy / 2 * (1 - .30 * np.clip(v[:, 0] / (sx / 2), 0, 1) ** 2) - .020 * v[:, 0] / (sx / 2) - .001, .006 * v[:, 0] / (sx / 2)], 1))); a, b = p + V3(-.02, o.get('foot', .0), 0), h + V3(-sx * .30, 0, -sz * (.36 if k != 'classic' else .45)); t = np.linspace(0, 1, 7)[:, None]; arm = a * (1 - t) + b * t; arm[:, 2] += (np.sin(t[:, 0] * math.pi) * -.008); s.put('body_rear', 'chrome' if k == 'classic' else 'gloss', sweep(arm, np.tile([0, 0, 1.], (7, 1)), round_sec(.032 if k == 'modern' else .018 if k == 'blade' else .010, 10, .011 if k != 'classic' else .010), smoothed=True))
        if k == 'modern': v = np.stack([np.linspace(-.10, .62, 9) * sx / 2, np.full(9, sy / 2 * .93), np.full(9, -sz * .05)], 1); s.put('body_rear', 'light_ind_R', sweep(bend(v), np.tile([0, 1., 0], (9, 1)), bar_sec(.006, .007, .25, .01)))
    def exhausts(s, L):
        i = 0
        for o in L:
            x, z = o['at']; R = o.get('r', .045); ry = o.get('ry', R); y = o.get('y', float(s.B.at('rear', [x] * 3, [z - ry, z, z + ry])[0][:, 1].min()) - o.get('out', .012)); n = o.get('n', 2); m = o.get('mat', 'chrome'); t = np.linspace(0, 2 * math.pi, 29)[:-1]; c, q = np.cos(t), np.sin(t); shape = lambda k: np.stack([x + (R + k) * np.sign(c) * np.abs(c) ** (2 / n), 0 * t, z + (ry + k) * np.sign(q) * np.abs(q) ** (2 / n)], 1); out = unit(np.stack([c * ry, 0 * t, q * R], 1)); at = lambda k, yy: shape(k) + V3(0, yy, 0); B_ = V3(0, -1, 0); rows = [(at(0, y + .16), out), (at(0, y + .004), out), (at(-.002, y), unit(out + B_)), (at(-.005, y), unit(-out + B_)), (at(-.007, y + .004), -out), (at(-.008, y + .13), -out)]; mir = x > .02
            s.put('body_rear', m, sheet([r[0] for r in rows[:5]], [r[1] for r in rows[:5]], True), mir); s.put('body_rear', 'metal', sheet([rows[4][0], rows[5][0]], [-out, -out], True), mir); V = np.concatenate([at(-.006, y + .12), [[x, y + .12, z]]]); T = np.array([[j, (j + 1) % 28, 28] for j in range(28)]); s.M.add('body_rear', 'gap', V, T if np.cross(V[1] - V[0], V[28] - V[0])[1] < 0 else T[:, ::-1], np.tile([0, -1., 0], (29, 1)), mir)
            for k in ((1, -1) if mir else (1,)):
                i += 1
                if i <= 4: s.M.e['exhaust_%d' % i] = (x * k, y, z)
    def wipers(s, L):
        for (x0, x1), (u0, u1) in L:                       # two places on the glass: (x, share of its height)
            a, b = s.S['cabin']['screen']; bow = float(line(s.S['cabin']['bow'])(a)); pt = lambda x, u: (x, a + (b - a) * u - bow * x * x); q = np.array([pt(x0 + (x1 - x0) * t, u0 + (u1 - u0) * t) for t in np.linspace(0, 1, 12)]); P, N = s.B.at('top', q[:, 0], q[:, 1]); P2 = P + N * .010; s.put('body_rear', 'trim', sweep(P2, N, bar_sec(.010, .014)), False); k = 7; h, _ = s.B.at('top', *pt(x0 + (x1 - x0) * .02, u0 - .05)); A = np.stack([h[0] * (1 - t) + P[k] * t for t in np.linspace(0, 1, 8)]) + N[:8] * .024; A[0] -= N[0] * .012; s.put('body_rear', 'trim', sweep(A, N[:8], bar_sec(.014, .007)), False)
    def diffuser(s, o):
        """Upright fins under the tail."""
        y0, y1 = o.get('y', (s.B.tail + .42, s.B.tail + .03)); z0, z1 = o['z']
        for x in o['x']: P = np.array([[x, y0, z0 - .02], [x, y1, z1 - .075 * o.get('deep', 1)], [x, y1 + .015, z1 + .03], [x, y0, z0 + .05]]); w = o.get('w', .010); m = x > .01; V = np.concatenate([P + [w / 2, 0, 0], P - [w / 2, 0, 0]]); N = np.repeat([[1., 0, 0], [-1., 0, 0]], 4, 0); s.M.add('body_rear', o.get('mat', 'trim'), V, [[0, 1, 2], [0, 2, 3], [6, 5, 4], [7, 6, 4]], N, m); e = sheet([P[[0, 1, 2]] + [w / 2, 0, 0], P[[0, 1, 2]] - [w / 2, 0, 0]], [np.array([[0, .2, -1.], [0, -1, -.5], [0, -1, .3]])] * 2); s.put('body_rear', o.get('mat', 'trim'), e, m)
    def under_line(s, z, y0, y1, n=40):
        """The outer edge of the body at height z, from the middle of the nose (or tail) round the corner to y1."""
        front = y0 > 0; z = max(z, float(s.B.under(s.B.nose if front else s.B.tail)) + .035); x = np.concatenate([np.linspace(0, .86, 26)]); c = 'front' if front else 'rear'; P, N = s.B.at(c, x * s.S.get('wide_', 1), np.full(len(x), z)); ok = np.abs(N[:, 1]) > .25; P, N = P[ok], N[ok]; P[0, 0] = 0; ys = np.linspace(P[-1, 1], y1, 14)[1:]; Q, K = s.B.at('side', ys, np.full(len(ys), z)); P, N = np.concatenate([P, Q]), np.concatenate([N, K]); N[:, 2] = 0; N[0, 0] = 0; return P, unit(N)
    def splitter(s, o):
        """A flat blade round the lower edge of the nose."""
        z = o['z']; P, N = s.under_line(z + .02, 1, o.get('to', s.B.yf + .42)); out, t = o.get('out', .03), o.get('t', .012); P = P.copy(); P[:, 2] = z; u = np.linspace(0, 1, len(P)); k = np.where(u > .75, 1 - (u - .75) * o.get('fade', 2.4), 1.)[:, None]; e = P + N * out * k; i = P - N * .10; up, dn = np.tile([0, 0, 1.], (len(P), 1)), np.tile([0, 0, -1.], (len(P), 1)); q = V3(0, 0, t / 2); m = o.get('mat', 'carbon'); s.put('body_front', m, [sheet([i + q, e + q - N * .003], [up, up]), sheet([e + q - N * .003, e, e - q - N * .003], [unit(up + N), N, unit(dn + N)]), sheet([e - q - N * .003, i - q], [dn, dn])])
        for x in o.get('fins', ()): j = int(np.argmin(np.abs(P[:, 0] - x))); a = e[j]; s.put('body_front', m, pill(.006, .16, .06, .002, 1, lambda v: v + a + V3(0, -.05, .03)))
    def skirt(s, o):
        z = o['z']; ya, yb = o.get('y', (s.B.yf - .42, s.B.yr + .44)); y = np.linspace(ya, yb, 26); P, N = s.B.at('side', y, np.full(26, z + .02)); u = np.linspace(-1, 1, 26); k = (1 - np.abs(u) ** 10)[:, None]; N[:, 2] = 0; N = unit(N); P[:, 2] = z; out, t = o.get('out', .025), o.get('t', .014); e = P + N * out * k; i = P - N * .08; up, dn = np.tile([0, 0, 1.], (26, 1)), np.tile([0, 0, -1.], (26, 1)); q = V3(0, 0, t / 2); m = o.get('mat', 'carbon'); rise = V3(0, 0, o.get('rise', 0)) * k; s.put('body_rear', m, [sheet([i + q, e + q - N * .003 + rise], [up, up]), sheet([e + q - N * .003 + rise, e + rise, e - q - N * .003], [unit(up + N), N, unit(dn + N)]), sheet([e - q - N * .003, i - q], [dn, dn])])
    def wing(s, o):
        """A wing with a real section. at = (y, z) of its middle, w = width, c = chord; feet: 'swan', 'plate' or 'foot'."""
        y, z = o['at']; w, c, a = o['w'], o.get('c', .28), o.get('a', .14); m = o.get('mat', 'carbon'); t = np.array([0, .03, .1, .25, .45, .7, 1, 1, .7, .45, .25, .1, .03]); th = np.array([0, .028, .050, .068, .066, .042, .004, -.004, -.010, -.016, -.016, -.014, -.010]) * o.get('thick', 1); camber = -.05 * np.sin(np.pi * t); q = np.stack([-(t - .35) * c, (th + camber) * c], 1); ca, sa = math.cos(a), math.sin(a); q = np.stack([q[:, 0] * ca + q[:, 1] * sa * 0 - q[:, 1] * 0, q[:, 1] * ca - q[:, 0] * sa], 1); xs = np.linspace(0, w / 2, 9); u = xs / (w / 2); R, K = [], []; e = np.roll(q, -1, 0) - np.roll(q, 1, 0); nn = np.stack([-e[:, 1], e[:, 0]], 1); nn = nn / np.linalg.norm(nn, axis=1, keepdims=True); nn *= np.sign((nn * (q - q.mean(0))).sum(1, keepdims=True))
        for x, k in zip(xs, u): R.append(np.stack([0 * q[:, 0] + x, y + q[:, 0] * (1 - o.get('taper', .1) * k ** 3) - o.get('sweep', 0) * k * k, z + q[:, 1] - o.get('bend', 0) * k * k], 1)); K.append(np.stack([0 * nn[:, 0], nn[:, 0], nn[:, 1]], 1))
        s.put('body_rear', m, sheet(R, K, True)); ew = o.get('end', (.34, .14))
        if ew: s.put('body_rear', o.get('end_mat', m), pill(.010, ew[0], ew[1], .003, 1, lambda v: v + V3(w / 2, y - .02, z - ew[1] * .22 - o.get('bend', 0))))
        fx = o.get('foot', w * .27); base = float(s.B.at('top', fx, o.get('fy', y + .05))[0][0, 2]); fm = o.get('foot_mat', m); kind = o.get('kind', 'foot')
        if kind == 'swan': P = np.array([[fx, o.get('fy', y + .05) + .20, base - .01], [fx, y + .20, base + (z - base) * .55], [fx, y + .16, z + .075], [fx, y + .05, z + .085], [fx, y - .01, z + .02]]); P = np.stack([np.interp(np.linspace(0, 4, 17), range(5), P[:, k]) for k in range(3)], 1); s.put('body_rear', fm, sweep(P, np.tile([1., 0, 0], (17, 1)), bar_sec(.07, .007, .25, .007)))
        elif kind == 'side': P = np.array([[w / 2 - .03, y + .02, base - .02], [w / 2 - .005, y - .01, z]]); s.put('body_rear', fm, sweep(resample(P, .05), np.tile([1., 0, 0], (len(resample(P, .05)), 1)), bar_sec(.20, .012, .25, .012)))
        else: P = np.array([[fx, o.get('fy', y + .05) + .03, base - .015], [fx, y, z - .01]]); P = resample(P, .05); s.put('body_rear', fm, sweep(P, np.tile([1., 0, 0], (len(P), 1)), bar_sec(.11, .009, .25, .009)))
    def rails(s, o):
        y = np.linspace(o['y'][0], o['y'][1], 24); yc, xc, zc = s.B.cant; x = np.interp(y, yc, xc) - o.get('in_', .07); P, N = s.B.at('top', x, y); u = np.linspace(-1, 1, 24); P = P + N * (o.get('h', .035) * (1 - u ** 12))[:, None]; s.put('body_rear', o.get('mat', 'gloss'), sweep(P, N, round_sec(.014, 8, .010), smoothed=True))
    def fuel(s, o): y, z = o['at']; r = o.get('r', .072); t = np.linspace(0, 2 * math.pi, 28, endpoint=False); n = o.get('n', 2.6); c, q = np.cos(t), np.sin(t); s.gap('side', np.stack([y + r * np.sign(c) * np.abs(c) ** (2 / n), z + r * np.sign(q) * np.abs(q) ** (2 / n)], 1), True, w=.003, b=.003)
    def plates(s, o):
        for k, c, z in (('F', 'front', o.get('F')), ('R', 'rear', o.get('R'))):
            if z is None: continue
            sg = 1 if k == 'F' else -1; u, v = [q.ravel() for q in np.meshgrid([0, .05, .11, .17], [-.07, -.035, 0, .035, .07])]; p = s.B.at(c, u, z + v)[0]; p = V3(0, (p[:, 1] * sg).max() * sg + sg * .010 - sg * o.get('sink' + k, 0), z); s.M.e['plate_' + k] = p + V3(0, sg * .004, 0); s.put('body_front' if k == 'F' else 'body_rear', 'trim', pill(.35, .016, .145, .004, 1, lambda v: v + p + V3(0, -sg * .008, 0)), False)

    # ── inside ──
    def cabin(s, o):
        """Floor, dashboard, seats, wheel, and what stands behind the seats."""
        pill = lambda a, b, c, r, n=2, f=None: globals()['pill'](a, b, c, r, n - (n > 2), f)            # seen through glass: fewer corners do
        B, C, put = s.B, s.S['cabin'], lambda m, v, mir=True: s.put('cabin', m, v, mir); x, y, z = o.get('sx', .36), o.get('sy', -.38), o.get('sz', .26); yb = C['screen'][0]; zd = float(line(C['belt'])(yb - .25)) - .02; end = C.get('end', -1.4); W = float(B.gx(y, zd)) - .03; fl = o.get('floor', B.S['floor'] if not isinstance(B.S['floor'], list) else .16) ; fl = float(line(fl)(0)) + .03; z = max(z, fl + .125); race = o.get('race'); seat = o.get('seat', 'bucket')
        put('interior', pill(W * 2, yb - end + .1, .03, .01, 1, move((0, (yb + end) / 2 - .05, fl))), False); put('interior', pill(.22, yb - end - .5, z - fl + .16, .03, 1, move((0, (yb + end) / 2 - .05, (fl + z + .12) / 2))), False)
        put('interior', pill(W * 2 - .06, .34, .20, .06, 3, lambda v: np.stack([v[:, 0], v[:, 1] - .16 * (v[:, 0] / W) ** 2 + yb - .28, v[:, 2] + zd - .08 + .02 * (np.abs(v[:, 0]) < .18)], 1)), False); put('interior2', pill(W * 2 - .10, .02, .035, .008, 1, lambda v: np.stack([v[:, 0], v[:, 1] - .16 * (v[:, 0] / W) ** 2 + yb - .46, v[:, 2] + zd - .11], 1)), False)
        put('interior', pill(.30, .16, .09, .035, 2, move((x, yb - .42, min(zd + .035, float(B.gz(yb - .36, x + .15)) - .085)))), False); wc, ax = V3(x, yb - .62, zd - .02), V3(0, -1, .38); ax = unit(ax); put('interior', [q for q in torus(wc, ax, .178, .0145)], False); put('interior', lathe(wc - ax * .03, ax, [(.055, -.02), (.055, .012), (.045, .022), (0, .024)], 18), False)
        for a in (0, math.pi, -math.pi / 2): r = V3(1, 0, 0) * math.cos(a) + np.cross(ax, [1, 0, 0]) * -math.sin(a) * -1; P = np.stack([wc - ax * .018 + r * t for t in (.04, .11, .17)]); put('metal', sweep(P, np.tile(ax, (3, 1)), bar_sec(.028, .005)), False)
        put('interior', lathe(wc - ax * .03, -ax, [(.03, 0), (.03, .22)], 12), False)
        def chair(x, y, z, big=1.):
            h = .60 * big if seat != 'low' else .52; t = -.30; put('interior', pill(.50, .50, .17, .07, 3, move((x, y + .10, z - .02), .12)), False); put('interior2', pill(.30, .44, .06, .028, 2, move((x, y + .12, z + .065), .12)), False)
            for k in (-1, 1): put('interior', pill(.11, .44, .15, .05, 2, move((x + k * .215, y + .10, z + .055), .12)), False)
            M = move((x, y - .16, z + .02), t * -1 * -1 + .0); back = lambda v: (lambda q: M(q))(np.stack([v[:, 0] * (1 - .32 * np.clip((v[:, 2] - .25) / .45, 0, 1) ** 1.5), v[:, 1] + .05 * (v[:, 0] / .25) ** 2, v[:, 2] + h / 2], 1)); put('interior', pill(.50, .12, h, .055, 3, back), False); put('interior2', pill(.28, .05, h * .78, .024, 2, lambda v: back(v + V3(0, .062, .0))), False)
            put('interior', pill(.25, .09, .18, .042, 3, lambda v: M(v + V3(0, .015, h + (.07 if seat != 'bucket' else .01)))), False)
            if seat == 'bucket': [put('interior', pill(.07, .15, h * .55, .03, 2, lambda v, k=k: M(v + V3(k * .225, .05, h * .36))), False) for k in (-1, 1)]
        for k in ((1, -1) if not o.get('single') else (1,)): chair(x * k, y, z)
        if o.get('bench'):
            by = o['bench']; put('interior', pill(W * 1.72, .50, .16, .06, 3, move((0, by + .10, z + .03), .10)), False); put('interior', pill(W * 1.70, .13, .56, .055, 3, move((0, by - .20, z + .32), .28)), False)
            for k in (-1, 1): put('interior2', pill(.42, .05, .40, .022, 2, move((k * .33, by - .135, z + .34), .28)), False); put('interior', pill(.24, .08, .15, .035, 2, move((k * .33, by - .31, z + .67), .28)), False)
        if o.get('cage'):
            yc, xc, zc = B.cant; ys = o['cage']; yf = yb - .17 - float(line(C['bow'])(yb)) * .30; top = lambda q: V3(float(np.interp(q, yc, xc)) - .05, q, float(np.interp(q, yc, zc)) - .055); a, b = top(ys), top(yf - .28); base = V3(W - .05, ys, fl); m = o.get('cage_mat', 'metal'); hoop = np.stack([base, V3(W - .05, ys, zd + .05), a]); tube = lambda P, mir=True: put(m, sweep(resample(P, .08), np.tile([0, 1., .3], (len(resample(P, .08)), 1)), round_sec(.019, 8), smoothed=True), mir); tube(hoop); tube(np.stack([a, b])); tube(np.stack([b, V3(b[0] + .03, yf, zd - .06)])); tube(np.stack([a, a * [-1, 1, 1]]), False); tube(np.stack([a, V3(-(W - .1), ys, fl + .1)]), False); tube(np.stack([V3(0, ys, a[2]), V3(W - .2, ys - .55, zd - .08)]))
        if o.get('engine'): s.engine(o['engine'], W)
        elif not o.get('bench'): put('interior', pill(W * 2 - .04, .04, .55, .015, 1, move((0, o.get('wall', y - .55), zd - .22), .12)), False)
        if o.get('shelf'): (a, b, h) = o['shelf']; put('interior', pill(W * 1.9, a - b, .03, .01, 1, move((0, (a + b) / 2, h))), False)
        yc, xc, zc = B.cant; s.M.e['cam_cockpit'] = V3(o.get('ex', x), y + .02, min(z + .80 * o.get('tall', 1), float(np.interp(y, yc, zc)) - .10)); put('interior', pill(.20, .03, .055, .014, 2, move((0, yb - .62, float(B.gz(yb - .62, 0)) - .10))), False)
    def engine(s, o, W):
        """Engine under glass: a cover, two intake boxes and a brace."""
        y, z = o['at']; l = o.get('l', .62); put = lambda m, v, mir=True: s.put('cabin', m, v, mir); put('interior', pill(W * 1.7, l + .5, .04, .01, 1, move((0, y, z - .22))), False); put(o.get('mat', 'interior2'), pill(.30, l, .16, .04, 3, move((0, y, z - .06))), False)
        for k in range(o.get('n', 5)): put('metal', pill(.34, .035, .025, .01, 2, move((0, y + l * (.40 - .8 * k / max(1, o.get('n', 5) - 1)), z + .03))), False)
        put('carbon', pill(.20, l * .9, .14, .05, 3, move((.31, y, z - .08)))); put('metal', lathe(V3(.17, y + l / 2, z - .02), (0, 1, 0), [(.055, -.02), (.055, .10), (.04, .12), (0, .12)], 16)); P = resample(np.array([[.58, y + l / 2 - .02, z + .02], [0, y - l / 2 + .05, z + .05]]), .1); put('metal', sweep(P, np.tile([0, 0, 1.], (len(P), 1)), round_sec(.014, 8), smoothed=True))


def torus(c, ax, R, r, n=36, k=10):
    ax = unit(ax); a = unit(np.cross([0, 0, 1.], ax)); b = np.cross(ax, a); t = np.linspace(0, 2 * math.pi, n, endpoint=False); q = a * np.cos(t)[:, None] + b * np.sin(t)[:, None]; rows, nor = [], []
    for u in np.linspace(0, 2 * math.pi, k + 1): m = q * math.cos(u) + ax * math.sin(u); rows.append(c + q * R + m * r); nor.append(m)
    return [sheet(rows, nor, True)]
