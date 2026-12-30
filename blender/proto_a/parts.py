"""Detail parts. Everything is placed through Body.at(chart, x, y), so it follows whatever surface the spec produced."""
from carlib import *


def dense(pts, step=.035, closed=False):
    P = [np.array(p[:2], float) for p in pts]; out = []
    for i in range(len(P) if closed else len(P) - 1):
        a, b = P[i], P[(i + 1) % len(P)]; n = max(1, int(np.hypot(*(b - a)) / step + .5)); out += [a + (b - a) * k / n for k in range(n)]
    return out if closed else out + [P[-1]]


def trace(B, chart, pts, depth=0., closed=False, step=.035, half=True):
    """2D polyline -> surface points and normals, cut at the centre line."""
    Q = dense(pts, step, closed); 
    if half and any(q[0] < 0 for q in Q) and chart not in ('side', 'dlo'):
        if closed:
            k = next((i for i in range(len(Q)) if Q[i - 1][0] < 0 <= Q[i][0]), 0); Q = Q[k:] + Q[:k]
        R = []
        for i, q in enumerate(Q):
            if q[0] >= 0:
                if i and Q[i - 1][0] < 0 and not R: p = Q[i - 1]; t = p[0] / (p[0] - q[0]); R.append(p + (q - p) * t)
                R.append(q)
            elif R: p = Q[i - 1]; t = p[0] / (p[0] - q[0]); R.append(p + (q - p) * t); break
        Q = R; closed = False
    X = [B.at(chart, *q, depth) for q in Q]; P, N = [x[0] for x in X], [x[1] for x in X]
    for p, n, q in zip(P, N, Q):
        if abs(q[0]) < 1e-9 and chart not in ('side', 'dlo'): p[0] = 0; n[0] = 0
    return P, N, closed


def strip(B, node, mat, chart, pts, w, h, depth=0., closed=False, step=.035, mirror=True, rnd=.3):
    P, N, cl = trace(B, chart, pts, depth, closed, step)
    if len(P) > 1: V, F = sweep(P, N, w, h, cl, rnd); B.geo.add(node, mat, V, F, mirror=mirror)


def patch_dir(B, region, d=None):
    p = B.pat[region]; ids = sorted({v for f in p['F'] for v in f}); X, N = B.NP[ids], B.NN[ids]
    if d is None: d = N.mean(0)
    d = np.array(d, float); c = X.mean(0)
    if (np.abs(X[:, 0]) < 1e-6).any(): d[0] = 0; c[0] = 0
    return unit(d), c


def recess(B, region, depth=.05, d=None, taper=.05, wall='trim', back='trim', node=None, floor=True):
    """Side walls and floor behind an open region."""
    d, c = patch_dir(B, region, d); p = B.pat[region]; node = node or B.props[region]['node']; base = c - d * depth
    ids = sorted({v for f in p['F'] for v in f}); far = min((B.NP[ids] - c) @ d)                 # stay behind the lowest border point
    sink = lambda q: (lambda e: base + (e - d * (e @ d)) * (1 - taper) + d * (e @ d) * .55)(q - c)
    m = {v: sink(B.NP[v]) for v in ids}
    for v in ids:
        if B.NP[v][0] == 0: m[v][0] = 0
    V, F = [], []
    for a, b in p['E']:
        if B.NP[a][0] == 0 and B.NP[b][0] == 0: continue
        o = len(V); V += [B.NP[a], B.NP[b], m[b], m[a]]; F.append([o, o + 1, o + 2, o + 3])
    V, F = weld(V, F); B.geo.add(node, wall, V, F)
    if floor:
        Q = np.zeros_like(B.NP)
        for v in ids: Q[v] = m[v]
        V, F = compact(Q, p['F']); B.geo.add(node, back, V, F)
    return d, c


def weld(V, F, tol=1e5):
    m, W, idx = {}, [], []
    for v in V:
        k = tuple(np.round(np.asarray(v) * tol).astype(int))
        if k not in m: m[k] = len(W); W.append(v)
        idx.append(m[k])
    return np.array(W), [[idx[i] for i in f] for f in F]


def bars(B, node, mat, chart, poly, angle, pitch, depth, w, h=.008, step=.05, phase=0.):
    """Parallel V-section bars clipped to the outline: the mesh of a grille."""
    P = np.array(poly, float); a = radians(angle); d = np.array([cos(a), sin(a)]); n = np.array([-d[1], d[0]]); s = P @ n; V, F = [], []; k = ceil((s.min() - phase) / pitch)
    while phase + k * pitch < s.max():
        o = n * (phase + k * pitch); k += 1
        for t0, t1 in clip_line(P, o, d):
            if abs(d[0]) > 1e-6:
                tc = -o[0] / d[0]
                if d[0] > 0: t0 = max(t0, tc)
                else: t1 = min(t1, tc)
            elif o[0] < 0: continue
            if t1 - t0 < .006: continue
            m = max(1, int((t1 - t0) / step + .5)); X = [B.at(chart, *(o + d * (t0 + (t1 - t0) * i / m)), depth) for i in range(m + 1)]; q = len(V)
            for i, (p, nn) in enumerate(X):
                t = unit(X[min(i + 1, m)][0] - X[max(i - 1, 0)][0]); sd = unit(np.cross(t, nn)) * w / 2; V += [p - sd - nn * h, p, p + sd - nn * h]
            for i in range(m):
                for j in (0, 1): x = q + i * 3 + j; F.append([x, x + 3, x + 4, x + 1])
    if F: B.geo.add(node, mat, V, F, angle=20)


def grille(B, name, g):
    node = B.props[name]['node']; chart, poly = g['chart'], g['poly']; recess(B, name, g.get('depth', .07), g.get('dir'), g.get('taper', .03), g.get('wall', 'trim'), 'gap'); st = g.get('style', 'mesh'); pit = g.get('pitch', .03); dp = g.get('inset', .022); m = g.get('mat', 'grille')
    if st == 'mesh': bars(B, node, m, chart, poly, 38, pit, dp, .006); bars(B, node, m, chart, poly, -38, pit, dp + .001, .006)
    elif st == 'slats': bars(B, node, m, chart, poly, 0, pit, dp, g.get('w', .012), .016)
    elif st == 'vert': bars(B, node, m, chart, poly, 90, pit, dp, g.get('w', .01), .02, phase=pit / 2)
    elif st == 'grid': bars(B, node, m, chart, poly, 0, pit, dp, .005); bars(B, node, m, chart, poly, 90, pit * 1.6, dp + .001, .005, phase=pit * .8)
    if g.get('frame'): f = g['frame']; strip(B, node, f[0], chart, grow(poly, f[1] * -.1), f[1], f[2] if len(f) > 2 else .006, .001, True)
    for b in g.get('beams', ()): strip(B, node, b.get('mat', 'trim'), chart, b['pts'], b.get('w', .02), b.get('h', .02), b.get('depth', .02))


def lens(B, node, p, d, r, mat='light_head', drl=None):
    """Projector: chrome bezel, dark bowl, domed lens."""
    B.geo.add(node, 'chrome', *revolve([(r * 1.0, -.03), (r, 0), (r * .96, .003), (r * .88, .002), (r * .84, -.004)], p, d, 28)); B.geo.add(node, 'trim', *revolve([(r * .84, -.004), (r * .74, -.018)], p, d, 28))
    B.geo.add(node, mat, *revolve([(r * .74, -.018), (r * .70, -.007), (r * .56, .001), (r * .34, .006), (0, .008)], p, d, 28))
    if drl: B.geo.add(node, 'light_drl', *revolve([(r * 1.24, -.004), (r * 1.22, .002), (r * 1.10, .002), (r * 1.08, -.004)], p, d, 32))


def lamp(B, name, L):
    """Lamp unit: flush clear cover over a housing with its own inner parts."""
    node = B.props[name]['node']; chart, poly = L['chart'], L['poly']; front = L.get('front', True); p = B.pat[name]; dp = L.get('depth', .06); dr = L.get('dir')
    d, c = recess(B, name, dp, dr, L.get('taper', .05), L.get('wall', 'trim'), L.get('back', 'trim'))
    B.geo.add(node, 'glass_light', *compact(B.NP - B.NN * .0008, p['F'], B.NN)); aim = unit(np.array(L.get('aim', (d[0] * .5, 1 if front else -1, 0)), float))
    for x, y, r, *k in L.get('lenses', ()): q, n = B.at(chart, x, y, L.get('lens_depth', .028)); lens(B, node, q, aim, r, k[0] if k else ('light_head' if front else 'light_tail'), len(k) > 1)
    for e in L.get('tubes', ()): strip(B, node, e.get('mat', 'light_drl' if front else 'light_tail'), chart, e['pts'], e.get('w', .010), e.get('h', .006), e.get('depth', .012), e.get('closed', False), .025)
    for e in L.get('fins', ()): bars(B, node, e.get('mat', 'chrome'), chart, grow(poly, -e.get('margin', .006)), e.get('angle', 0), e.get('pitch', .012), e.get('depth', .03), e.get('w', .009), e.get('h', .01), .04)
    for e in L.get('fills', ()):                                              # a glowing or coloured surface parallel to the cover
        q = outline(e['pts']) if 'pts' in e else grow(poly, -e.get('margin', .01)); sheet(B, node, e['mat'], chart, q, e.get('depth', .02))
    return c


def sheet(B, node, mat, chart, poly, depth, n=10):
    """Thin surface patch inside an outline, following the body at a depth."""
    P = np.array(poly); xs = np.linspace(max(P[:, 0].min(), 0) if chart not in ('side', 'dlo') else P[:, 0].min(), P[:, 0].max(), max(4, int((np.ptp(P[:, 0])) / .025))); V, F = [], []; prev = None
    for x in xs:
        iv = clip_line(P, np.array([x + 1e-6, 0]), np.array([0, 1.])); 
        if not iv: iv = clip_line(P, np.array([x - 1e-4 if x > xs[0] else x + 1e-4, 0]), np.array([0, 1.]))
        if not iv: prev = None; continue
        a, b = iv[0]; o = len(V); V += [B.at(chart, x, a, depth)[0], B.at(chart, x, (a + b) / 2, depth)[0], B.at(chart, x, b, depth)[0]]
        if prev is not None: F += [[prev, prev + 1, o + 1, o], [prev + 1, prev + 2, o + 2, o + 1]]
        prev = o
    if not F: return
    n = np.cross(V[F[0][1]] - V[F[0][0]], V[F[0][2]] - V[F[0][1]]); d = B.at(chart, float(P[:, 0].mean()) if chart in ('side', 'dlo') else max(float(P[:, 0].mean()), 0.01), float(P[:, 1].mean()))[1]
    B.geo.add(node, mat, V, F if n @ d > 0 else [f[::-1] for f in F])


def mirror(B, m):
    y, z = m['at']; p, n = B.at('side', y, z); sz = np.array(m.get('size', (.205, .13, .135))); c = p + V3(m.get('out', .15), m.get('dy', -.02), m.get('dz', .055)); ang = m.get('sharp', 0)
    def shp(i, j, k):
        f = 1 - .30 * (j > 0) - .06 * (j < 0); t = 1 - .16 * (i > 0); return (i * (1 - .12 * (j > 0)), j * (1.0 if j > 0 else .72) + (.22 * (i < 0) if j > 0 else 0) - (.10 * i if j < 0 else 0), k * f * t + (.10 * (i > 0) if k > 0 else .16 * (i > 0)) * k)
    V, F = box(c, sz * 1.22, shp, 3 if m.get('hi') else 2, .55 if ang else .2); cap = [f for f in F if V[f][:, 2].mean() > c[2] - sz[2] * .16]; low = [f for f in F if V[f][:, 2].mean() <= c[2] - sz[2] * .16]
    B.geo.add('body_rear', m.get('mat', 'paint2'), *compact(V, cap)); B.geo.add('body_rear', 'trim', *compact(V, low))
    yb = V[:, 1].min(); X = []; k = 24
    for i in range(k): a = tau * i / k; e = .55; X.append((c[0] + .005 + sz[0] * .43 * copysign(abs(cos(a)) ** e, cos(a)), yb - .0015 + .012 * cos(a) ** 1 * 0, c[2] + sz[2] * .36 * copysign(abs(sin(a)) ** e, sin(a))))
    B.geo.add('body_rear', 'trim', *(lambda W: (W, [list(range(k)) + []]))(np.array(X) + [0, .004, 0])); X = np.array(X); X = (X - X.mean(0)) * .93 + X.mean(0) - [0, .001, 0]; B.geo.add('body_rear', 'chrome', X, [list(range(k))])
    a, b = p - n * .02 + V3(0, m.get('foot', 0), 0), c - V3(sz[0] * .30, .0, sz[2] * .42); mid = (a + b) / 2 - V3(0, 0, .012); V, F = sweep([a, a * .6 + mid * .4 + V3(0, 0, 0), mid, b], [V3(0, 0, 1)] * 4, m.get('arm', .055), .018, rnd=.4); B.geo.add('body_rear', 'trim', V, F)


def handle(B, h):
    """Pull handle in front of a recessed pocket (the pocket is a stamped region)."""
    recess(B, h['region'], .022, taper=.25, wall='paint', back='paint'); (y0, z0), (y1, z1) = h['a'], h['b']; P, N = [], []
    for t, d in ((0, -.004), (.06, .010), (.18, .017), (.5, .020), (.82, .017), (.94, .010), (1, -.004)): p, n = B.at('side', y0 + (y1 - y0) * t, z0 + (z1 - z0) * t, -d); P.append(p); N.append(n)
    V, F = sweep(P, N, .020, .008, rnd=.35); B.geo.add('body_rear', h.get('mat', 'paint'), V, F)


def tailpipe(B, e):
    x, z = e['at']; y = e['y']; rx, rz = e['r']; d = V3(0, -1, e.get('tilt', .0)); c = V3(x, y, z); ds = e.get('len', .16)
    if e.get('square'):
        pass
    B.geo.add('body_rear', e.get('mat', 'metal'), *revolve([(1, -ds), (1, -.004), (.975, .001), (.93, .001), (.90, -.004), (.88, -.07)], c, d, 32, rx, rz)); B.geo.add('body_rear', 'gap', *revolve([(.88, -.07), (.0, -.075)], c, d, 32, rx, rz))


def liners(B):
    for e in 'ab':
        A = B.cage.arch[e]; r = A['ra'] + .004; x0 = A['x'] - .022; x1 = B.S.get('liner_x', .50); V, F = [], []; n = 28; a0, a1 = radians(-38), radians(218)
        for i in range(n + 1): a = a0 + (a1 - a0) * i / n; V += [(x, A['y'] + r * cos(a), A['zh'] + r * sin(a)) for x in (x0, x0 - .05, x1)] + [(x1, A['y'] + .02 * cos(a), A['zh'] + .02 * sin(a))]
        for i in range(n): q = i * 4; F += [[q, q + 4, q + 5, q + 1], [q + 1, q + 5, q + 6, q + 2], [q + 2, q + 6, q + 7, q + 3]]
        B.geo.add('body_front' if e == 'a' else 'body_rear', 'trim', V, F)


def floor(B):
    """Flat undertray bounded by the lower body edge, cut out round the wheels."""
    ids = [(B.A[i][0], i) for i in range(len(B.V)) if B.A[i][3] < 1e-6]; ids.sort(); path = []; x1 = B.S.get('liner_x', .50); prev = None
    for _, i in ids:
        p = B.V[i]
        if prev is not None and np.hypot(*(p - prev)[:2]) > .3: path += [(x1, prev[1], prev[2]), (x1, p[1], p[2])]
        path.append(tuple(p)); prev = p
    ym = B.S['wb'] / 2 - .55
    for part, sel in (('body_front', lambda y: y > ym), ('body_rear', lambda y: y <= ym)):
        V, F = [], []
        for a, b in zip(path, path[1:]):
            if not sel((a[1] + b[1]) / 2): continue
            o = len(V); V += [a, (0, a[1], a[2] + .004), (0, b[1], b[2] + .004), b]; f = [o, o + 1, o + 2, o + 3]
            if np.cross(np.subtract(V[o + 1], V[o]), np.subtract(V[o + 2], V[o + 1]))[2] > 0: f = f[::-1]
            F.append(f)
        V, F = weld(V, F); B.geo.add(part, 'trim', V, [g for g in ([v for k, v in enumerate(f) if v != f[k - 1]] for f in F) if len(g) > 2])


def fins(B, D):
    """Diffuser blades under the tail."""
    y0, y1, z0, z1 = D['y0'], D['y1'], D['z0'], D['z1']; t = .008
    for x in D['x']:
        for s in ((x,) if x else (0,)):
            V = [(s - t, y0, z0), (s + t, y0, z0), (s + t, y1, z1), (s - t, y1, z1), (s - t, y0, z0 + D.get('h', .16)), (s + t, y0, z0 + D.get('h', .16)), (s + t, y1, z1 + D.get('h2', .10)), (s - t, y1, z1 + D.get('h2', .10))]
            B.geo.add('body_rear', D.get('mat', 'trim'), V, [[0, 3, 2, 1], [0, 4, 7, 3], [1, 2, 6, 5], [3, 7, 6, 2], [0, 1, 5, 4]], mirror=x > 0)


def plate(B, chart, z, w=.36, h=.12, node='body_rear', out=.004):
    """Blank number plate on the surface (never sinking into it)."""
    P = [(B.at(chart, x, z + dz)) for x in (0, w * .45) for dz in (-h * .45, 0, h * .45)]; n = P[1][1].copy(); n[0] = 0; n = unit(n); c = P[1][0].copy(); c[0] = 0; c += n * (max((p[0] - c) @ n for p in P) + out); u = V3(0, 0, 1); u = unit(u - n * (u @ n)); r = np.cross(u, n)
    for mat, s, o in (('trim', 1.0, 0), ('plate', .955, .003)):
        a, b = r * w / 2 * s, u * (h / 2 - (w / 2 * (1 - s))); q = [c - a - b, c + a - b, c + a + b, c - a + b]; V = [p + n * (o + .002) for p in q] + [p - n * .02 for p in q]; B.geo.add(node, mat, V, [[0, 1, 2, 3], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], mirror=False)
    return c


def wipers(B, w):
    base = B.R['s1']                                                              # the lower edge of the windscreen; r0 and r1 count from there
    for x0, x1, r0, r1 in w['arms']:                                          # pivot -> tip in the screen chart, both sides of the car
        P, N = [], []
        for t in np.linspace(0, 1, 9): p, n = B.at('screen', 6 - abs(x0 + (x1 - x0) * t), base + r0 + (r1 - r0) * t, -.006); s = 1 if x0 + (x1 - x0) * t > 0 else -1; P.append(p * [s, 1, 1]); N.append(n * [s, 1, 1])
        V, F = sweep(P, N, .010, .012); B.geo.add('body_front', 'trim', V, F, mirror=False)


# ---------------------------------------------------------------- cabin
def cabin(B, c):
    """Right-hand-drive interior sized from the glasshouse: tub, door cards, seats, dash, wheel, console, headliner."""
    g = B.geo; S = B.S; R = B.R; cy, cz = S['centre'][c.get('cowl', 'cowl_')] if c.get('cowl') else c['base']; sy, sz = c['seat']; fz = c.get('floor', .19); sx = c.get('sx', .36); yr = c['rear']
    ys = np.linspace(cy - .10, yr, 12); V, F = [], []
    top = lambda y: B.cage.fz[5](y) - .012
    for y in ys:
        for t in np.linspace(0, 1, 6): z = fz + (top(y) - fz) * t; V.append((min(B.cage.xside(y, z), B.cage.fx[5](y) + .02) - .055 - .03 * (1 - t), y, z))
    for i in range(11):
        for j in range(5): a = i * 6 + j; F.append([a, a + 1, a + 7, a + 6])
    g.add('cabin', 'interior', V, F)
    for i, y in ((0, ys[0]), (11, ys[-1])): x = V[i * 6 + 5][0]; W = [(0, y, fz), (V[i * 6][0], y, fz), (x, y, top(y)), (0, y, top(y))]; g.add('cabin', 'interior', W, [[0, 1, 2, 3]] if i else [[3, 2, 1, 0]])
    g.add('cabin', 'interior', [(0, ys[0], fz), (V[0][0], ys[0], fz), (V[66][0], yr, fz), (0, yr, fz)], [[3, 2, 1, 0]])
    # armrest
    P = [(B.cage.fx[5](y) - .075, y, top(y) - .20) for y in np.linspace(cy - .55, sy - .05, 5)]; g.add('cabin', 'interior2', *sweep(P, [V3(0, 0, 1)] * 5, .07, .05))
    rake = radians(c.get('rake', 24)); h = c.get('back', .62)
    def seat(x, y, z, mir=True, w=.50):
        def cush(i, j, k): return (i * (1 - .06 * (j > 0)), j, k * (1 if k < 0 else .72) + (.42 if (abs(i) == 1 and k > 0) else 0) + (.18 if j > 0 and k > 0 else 0))
        V, F = box((x, y + .12, z), (w * 1.1, .60, .20), cush, 2, .25); g.add('cabin', 'interior', V, F, mirror=mir)
        up = V3(0, -sin(rake), cos(rake)); fw = V3(0, cos(rake), sin(rake)); o = V3(x, y - .16, z + .02)
        def bk(i, j, k): return (i * (1 - .26 * (k > 0) + .04 * (k == 0)), j * .9 + (.75 if abs(i) == 1 and j > 0 and k <= 0 else 0) - (.1 if k > 0 else 0), k)
        for size, off, m in (((w * 1.12, .17, h * 1.12), (0, 0, h / 2), 'interior'), ((w * .55, .19, h * .80), (0, .012, h * .44), 'interior2'), ((.25, .12, .17), (0, .012, h + .055), 'interior')):
            V, F = box((0, 0, 0), size, bk if m == 'interior' and size[0] > .3 else None, 2, .3); W = V + np.array(off); g.add('cabin', m, [o + V3(p[0], 0, 0) + fw * p[1] + up * p[2] for p in W], F, mirror=mir)
    seat(sx, sy, sz)
    for ry, rz in c.get('bench', ()): seat(sx, ry, rz, True, .56); seat(0, ry - .01, rz, False, .34)
    # dash: a cross-section swept over the width
    xw = B.cage.fx[5](cy - .2) - .07; dz = top(cy - .2); prof = [(.02, .010), (-.12, .030), (-.24, .026), (-.33, .004), (-.36, -.035), (-.34, -.07), (-.31, -.085), (-.33, -.13), (-.29, -.24), (-.16, -.36)]; V, F = [], []; xs = np.linspace(0, xw, 7)
    for x in xs:
        for a, b in prof: V.append((x, cy - .06 + a - .06 * (1 - (x / xw) ** 2) * (a < -.1) * 0 + c.get('dash', 0) * (a < -.02), dz + b))
    n = len(prof)
    for i in range(6):
        for j in range(n - 1): a = i * n + j; F.append([a, a + 1, a + n + 1, a + n])
    g.add('cabin', 'interior', V, [f for f in F if f[0] % n != 5]); g.add('cabin', 'interior2', *compact(np.array(V), [f for f in F if f[0] % n == 5]))
    wy, wz = cy - .06 + c.get('dash', 0) - .50, dz - .115; ax = unit(V3(0, -1, .36)); wc = V3(sx, wy, wz)
    ring = [(.172 + .0155 * cos(a), .0155 * sin(a)) for a in np.linspace(0, -tau, 9)]; g.add('cabin', 'interior', *revolve(ring, wc, ax, 32), mirror=False); r, u, d = frame(ax)
    for a in (0, pi, -pi / 2): q = r * cos(a) + u * sin(a); g.add('cabin', 'trim', *sweep([wc + q * .03 - d * .02, wc + q * .10 - d * .012, wc + q * .168], [d] * 3, .034, .010), mirror=False)
    g.add('cabin', 'trim', *box(wc - d * .015, (.13, .06, .11), None, 2, .3), mirror=False); g.add('cabin', 'trim', *revolve([(.03, -.02), (.03, -.30), (0, -.30)][::-1], wc, d, 12), mirror=False)
    g.add('cabin', 'interior', *box((sx, wy + .19, dz + .035), (.36, .20, .075), None, 2, .3), mirror=False)
    def screen(x, y, z, w, hh, mat, m2, tilt=.25): n = unit(V3(0, -1, tilt)); u = unit(V3(0, 0, 1) - n * n[2]); r = V3(1, 0, 0); o = V3(x, y, z); q = [o - r * w / 2 - u * hh / 2, o + r * w / 2 - u * hh / 2, o + r * w / 2 + u * hh / 2, o - r * w / 2 + u * hh / 2]; X = q + [p - n * .012 for p in q]; g.add('cabin', mat, X, [[0, 1, 2, 3], [1, 0, 4, 5], [2, 1, 5, 6], [3, 2, 6, 7], [0, 3, 7, 4]], mirror=False)
    dy = cy - .06 + c.get('dash', 0) - .365; screen(sx, wy + .10, dz + .020, .27, .095, 'paint2', None); screen(0, dy, dz + .015, .30, .14, 'paint2', None)
    g.add('cabin', 'interior', *box((0, (dy + sy) / 2 - .10, fz + .14), (.24, abs(dy - sy) + .55, .34), lambda i, j, k: (i, j, k + (.55 * (j > 0) if k > 0 else 0)), 2, .5), mirror=False); g.add('cabin', 'chrome', *revolve([(.018, -.02), (.02, 0), (.014, .012), (0, .014)], (0, sy + .28, fz + .335), (0, 0, 1), 16), mirror=False)
    if c.get('shelf'): y0, y1, z = c['shelf']; x0, x1 = B.cage.fx[5](y0) - .06, B.cage.fx[5](y1) - .06; g.add('cabin', 'interior', [(0, y0, z), (x0, y0, z), (x1, y1, z), (0, y1, z), (0, y0, fz), (x0, y0, fz)], [[3, 2, 1, 0], [0, 1, 5, 4]])
    # headliner: the painted panels of the glasshouse seen from inside
    for nm, d in B.pat.items():
        if B.props[nm].get('open') or B.props[nm]['mat'] in ('glass',): continue
        fs = [f for f in d['F'] if min(B.NP[v][2] - B.cage.fz[5](B.NP[v][1]) for v in f) > .012 and yr - .9 < B.NP[f[0]][1] < cy]
        if fs: V, F = compact(B.NP - B.NN * .016, fs); g.add('cabin', 'interior', V, [f[::-1] for f in F])
