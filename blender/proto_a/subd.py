"""Curves, the half-body control cage, and Catmull-Clark subdivision with semi-sharp creases (numpy only).

THE CAGE (same topology for every car; only the spec's numbers change)
  rails   0 floor, 1 sill, 2 low, 3 mid, 4 shoulder, 5 belt      a ring: nose centre -> front corner -> flank -> rear corner -> tail centre
          belt, c1, c2, cant, c4, c5, centre                     the upper patch: across bonnet / glasshouse / boot
  stations N0..N5 (nose), FC, f1, a0..a4 (front arch), s1..sk (doors), b0..b4 (rear arch), r0, r1, RC, T5..T0 (tail)
  Rows FC..RC of the upper patch continue the side stations, its first and last row ARE the belt rail across nose and tail, so the
  front and rear corners are clean 3-valent poles. The arches are holes in the grid with their own concentric loops.
"""
import numpy as np
from math import *

RAILS = ['floor', 'sill', 'low', 'mid', 'shoulder', 'belt']
COLS = ['belt', 'c1', 'c2', 'cant', 'c4', 'c5', 'centre']


def spline(x, y):
    """C2 natural cubic through (x, y); y may be a vector. Linear extension outside the range."""
    x = np.asarray(x, float); y = np.asarray(y, float)
    if x[0] > x[-1]: x, y = x[::-1], y[::-1]
    n = len(x); h = np.diff(x); assert (h > 0).all(), ('spline abscissae not monotone', x)
    if n == 2: M = np.zeros_like(y)
    else:
        A = np.zeros((n, n)); r = np.zeros_like(y); A[0, 0] = A[-1, -1] = 1
        for i in range(1, n - 1):
            A[i, i - 1], A[i, i], A[i, i + 1] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
            r[i] = 6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1])
        M = np.linalg.solve(A, r)
    def f(t):
        t = min(max(t, x[0]), x[-1]); i = min(max(np.searchsorted(x, t) - 1, 0), n - 2); a, b = x[i + 1] - t, t - x[i]
        return (M[i] * a ** 3 + M[i + 1] * b ** 3) / (6 * h[i]) + (y[i] / h[i] - M[i] * h[i] / 6) * a + (y[i + 1] / h[i] - M[i + 1] * h[i] / 6) * b
    return f


def pchip(x, y):
    """Monotone cubic (no overshoot) for the body section."""
    x = np.asarray(x, float); y = np.asarray(y, float); h = np.diff(x); d = np.diff(y) / h; n = len(x); m = np.zeros(n)
    for i in range(1, n - 1):
        if d[i - 1] * d[i] > 0:
            a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i])
    m[0], m[-1] = d[0], d[-1]
    def f(t):
        if t <= x[0]: return y[0] + m[0] * (t - x[0])
        if t >= x[-1]: return y[-1] + m[-1] * (t - x[-1])
        i = np.searchsorted(x, t) - 1; s = (t - x[i]) / h[i]
        return (1 + 2 * s) * (1 - s) ** 2 * y[i] + s * (1 - s) ** 2 * h[i] * m[i] + s * s * (3 - 2 * s) * y[i + 1] + s * s * (s - 1) * h[i] * m[i + 1]
    return f


def fill(anchors, n, breaks=()):
    """anchors {row: point} -> n fair points: C2 chord-length splines between the breaks, unanchored rows evenly spaced."""
    k = sorted(anchors); P = [np.asarray(anchors[i], float) for i in k]; out = np.zeros((n, len(P[0]))); cuts = [0] + [q for q in range(1, len(k) - 1) if k[q] in breaks] + [len(k) - 1]
    for a, b in zip(cuts, cuts[1:]):
        t = [0.0]
        for q in range(a, b): t.append(t[-1] + max(np.linalg.norm(P[q + 1] - P[q]), 1e-4))
        f = spline(t, np.array(P[a:b + 1]))
        for q in range(a, b):
            for r in range(k[q], k[q + 1] + 1): out[r] = f(t[q - a] + (t[q - a + 1] - t[q - a]) * (r - k[q]) / (k[q + 1] - k[q]))
    return out


class Cage:
    def __init__(s, S):
        s.S = S; s.V = []; s.A = []; s.F = []; s.E = {}
        k = S['door_rows']; s.rows = ['FC', 'f1'] + [f'a{i}' for i in range(5)] + [f's{i+1}' for i in range(k)] + [f'b{i}' for i in range(5)] + ['r0', 'r1', 'RC']
        s.R = {n: i for i, n in enumerate(s.rows)}; s.nr = len(s.rows); s.build()

    def vert(s, p, a):
        s.V.append([float(q) for q in p]); s.A.append(a); return len(s.V) - 1

    def crease(s, ids, w, w1=None):
        n = len(ids) - 1
        for i in range(n):
            v = w if w1 is None else w + (w1 - w) * i / max(n - 1, 1); e = tuple(sorted((ids[i], ids[i + 1]))); s.E[e] = max(s.E.get(e, 0), v)

    def build(s):
        S, R, nr = s.S, s.R, s.nr; side = S['side']; ax = {'a': S['wb'] / 2, 'b': -S['wb'] / 2}
        fx = [spline([p[0] for p in side[r]], [p[1] for p in side[r]]) for r in RAILS]; fz = [spline([p[0] for p in side[r]], [p[2] for p in side[r]]) for r in RAILS]
        s.fx, s.fz = fx, fz
        def section(y): return pchip([f(y) for f in fz], [f(y) for f in fx])
        s.xside = lambda y, z: section(y)(z)
        s.arch = {}
        P = np.zeros((6, nr, 3)); up = 3 / (2 + cos(radians(22.5)))        # the limit curve lies inside the control polygon: compensate
        for e in 'ab':
            zh, ra = (S['rf'], S['arch_f']) if e == 'a' else (S['rr'], S['arch_r']); r2 = (ra + S.get('arch_loop', .045)) * up; y0 = ax[e]; ang = []
            for j in range(4):
                z = fz[j](y0); a = 45. if j == 3 else (15. if j == 2 else max(degrees(asin(max(-.95, (z - zh) / r2))), -52)); ang.append(a)
            s.arch[e] = dict(y=y0, zh=zh, ra=ra, up=up, ang=ang)
            for j in range(4):
                sg = 1
                for c, a in ((0, ang[j]), (4, 180 - ang[j])):
                    y, z = y0 + r2 * cos(radians(a)), zh + r2 * sin(radians(a)); P[j, R[f'{e}{c}']] = (section(y)(z), y, z)
            for c, a in ((1, 67.5), (2, 90), (3, 112.5)):
                y, z = y0 + r2 * cos(radians(a)), zh + r2 * sin(radians(a)); P[3, R[f'{e}{c}']] = (section(y)(z), y, z)
            for j in (4, 5):
                for c, q in enumerate((.92, .46, 0, -.46, -.92)):
                    y = y0 + r2 * q * (1 if j == 4 else 1.03); P[j, R[f'{e}{c}']] = (fx[j](y), y, fz[j](y))
        for j, r in enumerate(RAILS):
            P[j, 0] = (side[r][0][1], side[r][0][0], side[r][0][2]); P[j, -1] = (side[r][-1][1], side[r][-1][0], side[r][-1][2])
            for q, names in ((None, [n for n in s.rows if n[0] == 's']),):
                ya, yb = P[j, R['a4'], 1], P[j, R['b0'], 1]
                for i, n in enumerate(names): y = ya + (yb - ya) * (i + 1) / (len(names) + 1); P[j, R[n]] = (fx[j](y), y, fz[j](y))
            y = P[j, 0, 1] * .5 + P[j, R['a0'], 1] * .5; P[j, 1] = (fx[j](y), y, fz[j](y))
            for n, q in (('r0', 1 / 3), ('r1', 2 / 3)):
                y = P[j, R['b4'], 1] * (1 - q) + P[j, -1, 1] * q; P[j, R[n]] = (fx[j](y), y, fz[j](y))
        # ring: nose and tail faces
        plan = S.get('plan', {}); ring = np.zeros((6, nr + 12), int); arc = {}
        def face(j, end, q):                                                   # q: 0 centre .. 1 corner
            c = P[j, 0 if end == 'front' else -1]; a = S[end][RAILS[j]]; py = a[2] if len(a) > 2 else plan.get(end, 2.2)
            return (c[0] * q, c[1] + (a[0] - c[1]) * (1 - q ** py), c[2] + (a[1] - c[2]) * (1 - q ** plan.get(end + '_z', 2)))
        tq = S.get('nose_cols', [0, .18, .36, .54, .70, .85])
        pts = lambda j: [face(j, 'front', q) for q in tq] + [tuple(p) for p in P[j]] + [face(j, 'rear', q) for q in tq[::-1]]
        L = np.array(pts(4)); cum = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]); s.total = cum[-1]
        for j in range(6):
            for u, p in enumerate(pts(j)):
                r = min(max(u - 6, 0), nr - 1); c = max(6 - u, 0) if u < 6 else max(u - 6 - (nr - 1), 0)
                ring[j, u] = s.vert(p, (cum[u], r, c, j))
        s.ring = ring
        # upper patch
        def anch(d, x0=False): return {R[n]: ((0, *p) if x0 else p) for n, p in d.items()}
        g = lambda v: s.V[v]
        ca, ce = anch(S['cant']), anch(S['centre'], True); U = nr + 11
        ca[0], ca[nr - 1] = g(ring[5, 3]), g(ring[5, U - 3]); ce[0], ce[nr - 1] = g(ring[5, 0]), g(ring[5, U])
        br = [R[n] for n in S.get('breaks', ())]; s.C = fill(ca, nr, br); s.M = fill(ce, nr, br)
        def scal(d, dflt): return fill({**{0: (dflt,), nr - 1: (dflt,)}, **{R[n]: (np.atleast_1d(v)) for n, v in d.items()}}, nr) if d else np.full((nr, 1), dflt)
        bulge = scal(S.get('bulge'), .02); crown = S.get('crown', 2.2); dome = {R[n]: v for n, v in S.get('dome', {}).items()}
        upg = np.zeros((nr, 7), int); upg[0] = [ring[5, 6 - c] for c in range(7)]; upg[-1] = [ring[5, U - 6 + c] for c in range(7)]
        ov = {(R[a], b): v for (a, b), v in S.get('move', {}).items()}
        for r in range(1, nr - 1):
            B, C, M = np.array(g(ring[5, r + 6])), s.C[r], s.M[r]; row = [B]
            d = C - B; nrm = np.array([d[2], 0, -d[0]]); nrm /= max(np.linalg.norm(nrm), 1e-6); nrm *= 1 if nrm[2] >= 0 or nrm[0] >= 0 else -1
            for f in (1 / 3, 2 / 3): row.append(B + d * f + nrm * bulge[r, 0] * 4 * f * (1 - f))
            row.append(C)
            for c, q in ((4, 2 / 3), (5, 1 / 3)):
                z = M[2] - (M[2] - C[2]) * q ** crown; y = M[1] - (M[1] - C[1]) * q ** 2; row.append(np.array([C[0] * q, y, z + (dome[r][c - 4] if r in dome else 0)]))
            row.append(M); upg[r, 0] = ring[5, r + 6]
            for c in range(1, 7): upg[r, c] = s.vert(row[c] + np.array(ov.get((r, c), (0, 0, 0))), (cum[r + 6], r, c, 5 + c))
        s.upg = upg
        # faces (counter-clockwise seen from outside, +X half)
        hole = {(j, 6 + R[e + '0'] + i) for e in 'ab' for j in range(3) for i in range(4)}
        for j in range(5):
            for u in range(U):
                if (j, u) not in hole: s.F.append((ring[j, u + 1], ring[j, u], ring[j + 1, u], ring[j + 1, u + 1]))
        for r in range(nr - 1):
            for c in range(6): s.F.append((upg[r + 1, c], upg[r, c], upg[r, c + 1], upg[r + 1, c + 1]))
        # arch loops: fender -> flare -> lip -> hem
        s.lips = {}
        for e in 'ab':
            A = s.arch[e]; c0 = 6 + R[e + '0']; H = [ring[j, c0] for j in range(4)] + [ring[3, c0 + i] for i in (1, 2, 3)] + [ring[j, c0 + 4] for j in (3, 2, 1, 0)]
            an = A['ang'] + [67.5, 90, 112.5] + [180 - a for a in A['ang'][::-1]]; fl = S.get('flare', (.012, .014))['ab'.index(e)]; loops = [H]; sec = S.get('arch_sq', 0)
            for rr, dx in ((A['ra'] + .012, fl), (A['ra'], fl * 1.05), (A['ra'] + .002, fl * 1.05 - .035)):
                L = []
                for q, a in enumerate(an):
                    y, z = A['y'] + rr * up * cos(radians(a)), A['zh'] + rr * up * sin(radians(a)); w = min(1, max(0, (a if a < 90 else 180 - a) + 40) / 60)
                    L.append(s.vert((s.V[H[q]][0] + (s.xside(y, z) - s.V[H[q]][0]) * .6 + dx * (w if dx > 0 else 1), y, z), s.A[H[q]]))
                loops.append(L)
            for a, b in zip(loops, loops[1:]):
                for q in range(10): s.F.append((a[q], a[q + 1], b[q + 1], b[q]))
            s.crease(loops[2], 3); s.lips[e] = loops[2]; A['x'] = s.V[loops[2][5]][0]
        # creases
        for rail, a, b, *w in S.get('creases', []):
            if rail.startswith('row:'):
                r = R[rail[4:]]; i, j = COLS.index(a), COLS.index(b); s.crease([upg[r, c] for c in range(i, j + 1)], *w)
            else:
                st = ['N%d' % i for i in range(6)] + s.rows + ['T%d' % i for i in range(5, -1, -1)]
                if rail in RAILS: s.crease([ring[RAILS.index(rail), u] for u in range(st.index(a), st.index(b) + 1)], *w)
                else: s.crease([upg[r, COLS.index(rail)] for r in range(R[a], R[b] + 1)], *w)

    def full(s):
        """Mirror the half cage so that the centre line is an ordinary interior edge loop."""
        V = np.array(s.V); A = np.array(s.A, float); n = len(V); mid = np.abs(V[:, 0]) < 1e-6; V[mid, 0] = 0; m = np.arange(n); m[~mid] = n + np.arange((~mid).sum())
        W = V[~mid].copy(); W[:, 0] *= -1; F = np.array(s.F); G = m[F][:, ::-1]
        E = dict(s.E); E.update({tuple(sorted((int(m[a]), int(m[b])))): w for (a, b), w in s.E.items()})
        return np.vstack([V, W]), np.vstack([A, A[~mid]]), np.vstack([F, G]), E, len(F)


def subdivide(V, A, F, E, half):
    """One Catmull-Clark step. V positions, A linearly interpolated attributes, F quads, E {edge: sharpness}. Returns the same tuple."""
    n, nf = len(V), len(F); a = F.ravel(); b = np.roll(F, -1, 1).ravel(); key = np.minimum(a, b).astype(np.int64) * n + np.maximum(a, b)
    uq, inv = np.unique(key, return_inverse=True); ne = len(uq); e0, e1 = uq // n, uq % n; fi = np.repeat(np.arange(nf), 4)
    sh = np.zeros(ne)
    if E:
        ek = np.array([i * n + j for i, j in E], np.int64); p = np.searchsorted(uq, ek); ok = (p < ne) & (uq[np.minimum(p, ne - 1)] == ek); sh[p[ok]] = np.array(list(E.values()))[ok]
    cnt = np.bincount(inv, minlength=ne); hard = np.where(cnt < 2, 99., sh)
    def step(X, smooth):
        fp = X[F].mean(1); mid = (X[e0] + X[e1]) / 2
        if not smooth: return np.vstack([X, mid, fp])
        fs = np.zeros((ne, X.shape[1])); np.add.at(fs, inv, fp[fi]); w = np.clip(hard, 0, 1)[:, None]
        ep = (1 - w) * (X[e0] + X[e1] + fs) / 4 + w * mid; ep = np.where((cnt < 2)[:, None], mid, ep)
        val = np.zeros(n); np.add.at(val, e0, 1); np.add.at(val, e1, 1); nfv = np.bincount(a, minlength=n)
        Q = np.zeros_like(X); np.add.at(Q, a, fp[fi]); Q /= np.maximum(nfv, 1)[:, None]
        M = np.zeros_like(X); np.add.at(M, e0, mid); np.add.at(M, e1, mid); M /= np.maximum(val, 1)[:, None]
        sm = (Q + 2 * M + (val - 3)[:, None] * X) / np.maximum(val, 1)[:, None]
        cr = hard > 0; k = np.zeros(n); c = np.zeros_like(X); sw = np.zeros(n)
        for i, j in ((e0, e1), (e1, e0)): np.add.at(k, i[cr], 1); np.add.at(c, i[cr], X[j[cr]]); np.add.at(sw, i[cr], hard[cr])
        crv = X * .75 + c / 8; w = np.clip(sw / np.maximum(k, 1), 0, 1)[:, None]
        vp = np.where((k == 2)[:, None], (1 - w) * sm + w * crv, np.where((k > 2)[:, None], (1 - w) * sm + w * X, sm))
        return np.vstack([vp, ep, fp])
    em = inv.reshape(nf, 4) + n; fc = np.arange(nf) + n + ne
    G = np.stack([np.stack([F[:, i], em[:, i], fc, em[:, (i + 3) % 4]], 1) for i in range(4)], 1).reshape(-1, 4)
    E2 = {}
    for i in np.nonzero(sh > 0)[0]:
        w = max(sh[i] - 1, 1e-9); E2[(int(e0[i]), n + int(i))] = w; E2[(int(e1[i]), n + int(i))] = w       # 1e-9 keeps the edge identified
    return step(V, True), step(A, False), G, E2, half * 4


def surface(cage, levels=2, hard=2.0):
    """Subdivide `levels` times. Positions and normals come from one level deeper. Returns the right half:
    V, A, F, corner normals (nf, 4, 3), hard edges (set)."""
    X = cage.full(); tag = {k for k, v in X[3].items() if v >= hard}
    def kids(prev, tag, n):
        a, b = prev[2].ravel(), np.roll(prev[2], -1, 1).ravel(); uq = np.unique(np.minimum(a, b).astype(np.int64) * n + np.maximum(a, b)); out = set()
        for i, j in tag: q = int(np.searchsorted(uq, i * n + j)); out |= {(i, n + q), (j, n + q)}
        return out
    for _ in range(levels): n = len(X[0]); t2 = kids(X, tag, n); X = subdivide(*X); tag = t2
    D = subdivide(*X); nf = X[4]; F = X[2][:nf]; V = D[0][:len(X[0])].copy(); A = X[1]
    Q = D[0][D[2][:nf * 4]]; nq = np.cross(Q[:, 2] - Q[:, 0], Q[:, 3] - Q[:, 1]); nq /= np.maximum(np.linalg.norm(nq, axis=1), 1e-12)[:, None]; nq = nq.reshape(nf, 4, 3)
    # corner classes: corners of a vertex joined over non-hard edges
    par = list(range(nf * 4))
    def find(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    ed = {}
    for f, q in enumerate(F.tolist()):
        for k in range(4):
            i, j = q[k], q[(k + 1) % 4]; e = (i, j) if i < j else (j, i)
            if e in tag: continue
            o = ed.get(e)
            if o is None: ed[e] = (f, k)
            else:
                g, l = o; par[find(f * 4 + k)] = find(g * 4 + (l + 1) % 4); par[find(f * 4 + (k + 1) % 4)] = find(g * 4 + l)
    root = np.array([find(i) for i in range(nf * 4)]); acc = np.zeros((nf * 4, 3)); np.add.at(acc, root, nq.reshape(-1, 3)); N = acc[root].reshape(nf, 4, 3)
    N[np.abs(V[F][:, :, 0]) < 1e-6, 0] = 0; N /= np.maximum(np.linalg.norm(N, axis=2), 1e-12)[:, :, None]
    return V, A, F, N, tag, root.reshape(nf, 4)


def subd_shape(V, F, E=None, levels=2):
    """Generic Catmull-Clark for closed detail parts (mirrors, seats)."""
    X = (np.array(V, float), np.zeros((len(V), 1)), np.array(F), dict(E or {}), len(F))
    for _ in range(levels): X = subdivide(*X)
    return X[0], X[2]
