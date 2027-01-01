"""Passenger cars for the traffic, made from the player's cars: python blender/cars/traffic.py [name,name...] [out.glb]
Every kind is brought to the size the traffic rules use (src/sim/traffic.ts), gets simple wheels, and is thinned twice: once for close by, once for far away (_lod)."""
import sys, os, math
from concurrent.futures import ProcessPoolExecutor
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from kit import Model, simplify, unit

# name: (car it is made from, width, length, height, sign on the roof)
KINDS = dict(sedan=('calyx', 1.84, 4.70, 1.45, 0), sedan2=('regent', 1.84, 4.70, 1.47, 0), hatch=('piko', 1.80, 4.10, 1.50, 0), hatch2=('volta', 1.80, 4.10, 1.46, 0), suv=('boreal', 2.00, 4.90, 1.78, 0), suv2=('nordhaus', 1.96, 4.90, 1.60, 0), kei=('mochi', 1.48, 3.40, 1.75, 0), van=('hako', 2.06, 5.90, 2.45, 0), taxi=('ayame', 1.76, 4.40, 1.52, 1))
NEAR, FAR = (.0045, .07), (.05, .003)                     # largest error in metres, weight of the shading
LAMPS = ('light_head', 'light_tail', 'light_brake', 'light_ind_L', 'light_ind_R')


def lathe(rows, n):
    """Turned shape around the x axis: rows of (x, radius) -> points, normals, triangles."""
    a = np.arange(n + 1) / n * 2 * math.pi; R = np.asarray(rows, float); P = np.stack([np.repeat(R[:, :1], n + 1, 1), R[:, 1:] * np.cos(a), R[:, 1:] * np.sin(a)], 2); d = np.gradient(R, axis=0); N = unit(np.stack([np.repeat(d[:, 1:], n + 1, 1), -d[:, :1] * np.cos(a), -d[:, :1] * np.sin(a)], 2)); g = lambda i, j: i * (n + 1) + j
    T = [t for i in range(len(R) - 1) for j in range(n) for t in ((g(i, j), g(i + 1, j), g(i, j + 1)), (g(i + 1, j), g(i + 1, j + 1), g(i, j + 1)))]; P, N, T = P.reshape(-1, 3), N.reshape(-1, 3), np.array(T); c = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); bad = (c * N[T].mean(1)).sum(1) < 0; T[bad] = T[bad][:, ::-1]; return P, N, T


def wheel(far, r, w, spokes):
    """One wheel, its outside towards +x, centred on the axle: list of (material, points, normals, triangles)."""
    n, q, h = (10, r * .66, w / 2) if far else (22, r * .68, w / 2); flat = lambda P: np.tile([1., 0, 0], (len(P), 1))
    def disc(x, R): a = np.arange(n) / n * 2 * math.pi; P = np.concatenate([[[x, 0, 0]], np.stack([np.full(n, x), R * np.cos(a), R * np.sin(a)], 1)]); return P, flat(P), np.array([(0, 1 + j, 1 + (j + 1) % n) for j in range(n)])
    if far: return [('rubber', *lathe([(-h, q), (-h, r), (h, r), (h, q)], n)), ('metal', *disc(h - .012, q))]
    out = [('rubber', *lathe([(-h, q), (-h * .95, r * .93), (-h * .75, r), (h * .75, r), (h * .95, r * .93), (h, q)], n)), ('metal', *lathe([(h + .004, q + .012), (h + .004, q - .012), (h - .09, q - .03)], n)), ('gap', *disc(h - .085, q - .02)), ('metal', *disc(h - .03, r * .15))]
    for k in range(spokes):
        a = k / spokes * 2 * math.pi; c, s = math.cos(a), math.sin(a); i, o, wi, wo = r * .08, q - .008, r * .075, r * .05; rot = lambda y, z: (y * c - z * s, y * s + z * c); P = np.array([(x, *rot(y, z)) for x, y, z in ((h - .034, i, -wi), (h - .034, i, wi), (h - .010, o, wo), (h - .010, o, -wo), (h - .08, i, -wi * 1.25), (h - .08, i, wi * 1.25), (h - .08, o, wo * 1.25), (h - .08, o, -wo * 1.25))])
        for f in ((0, 3, 2, 1), (1, 2, 6, 5), (3, 0, 4, 7)): p = P[list(f)]; m = np.cross(p[1] - p[0], p[2] - p[0]); out.append(('metal', p, np.tile(unit(m), (4, 1)), np.array([(0, 1, 2), (0, 2, 3)])))
    return out


def kind(name):
    import build, specs
    src, W, L, H, sign = KINDS[name]; S = specs.ALL[src](); M, B = build.build(S, None); E = M.extra; arch = max(a['z'] + a['R'] for a in S['arches']) + .03
    k = W / E['width']; half = E['wheelbase'] / 2 - .46; more = (L - E['length'] * k) / (2 * half * k); top = (H - arch * k) / ((E['height'] - arch) * k); mid = (B.nose + B.tail) / 2
    def fit(V, N):                                          # the wheel arches stay round: only the doors and the cabin are stretched
        y = V[:, 1]; z = V[:, 2]; c = np.abs(y) < half; u = z > arch; Y = k * (y + np.clip(y, -half, half) * more - 0); Z = k * np.where(u, arch + (z - arch) * top, z); return np.stack([V[:, 0] * k, Y, Z], 1), unit(N / np.stack([np.full(len(V), k), k * np.where(c, 1 + more, 1), k * np.where(u, top, 1)], 1))
    parts = [(m, *fit(v, n), t) for node, q in M.m.items() if node != 'cabin' for m, l in q.items() if m not in ('interior', 'screen', 'plate_light') for v, n, t in l]; off = (max(p[1][:, 1].max() for p in parts) + min(p[1][:, 1].min() for p in parts)) / 2; names = sorted({p[0] for p in parts}); out = {}
    for tag, (err, w) in (('', NEAR), ('_lod', FAR)):
        o = np.cumsum([0] + [len(p[1]) for p in parts]); V, N, T, who = np.concatenate([p[1] for p in parts]), np.concatenate([p[2] for p in parts]), np.concatenate([p[3] + a for p, a in zip(parts, o)]), np.concatenate([np.full(len(p[1]), names.index(p[0])) for p in parts])
        if tag: keep = np.array([names[i] not in ('gap', 'chrome', 'grille', 'titan', 'carbon', 'metal', 'red', 'light_drl', 'light_reverse') for i in who[T[:, 0]]]) | (N[T].mean(1)[:, 2] < -.6); T = T[keep]
        key = np.unique(np.round(np.concatenate([V, N * .2, who[:, None]], 1), 4), axis=0, return_index=True, return_inverse=True); V, N, who, T = V[key[1]], N[key[1]], who[key[1]], key[2].ravel()[T]; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
        G = {}
        for i, m in enumerate(names):                       # every material on its own: where many meet in one point, nothing could be thinned
            t = T[who[T[:, 0]] == i]; lamp = m in LAMPS
            if m == 'glass_light' or not len(t): continue
            ids, inv = np.unique(t, return_inverse=True); p, q = V[ids], N[ids]; t = simplify(p, q, inv.reshape(-1, 3), (.025 if tag else .004) if lamp else err, 0. if lamp else w, 0, *([] if lamp else ['Prune']))
            if len(t): ids, inv = np.unique(t, return_inverse=True); G.setdefault(m, []).append((p[ids] - [0, off, 0], q[ids], inv.reshape(-1, 3)))
        for e in 'FR':
            x, y, r, ww = B.wheel[e]; y = k * (y + np.clip(y, -half, half) * more)
            for m, p, n, t in wheel(bool(tag), r * k, ww * k, 5 + len(name) % 3 * 2):
                for sx in (1, -1): G.setdefault(m, []).append((p * [sx, 1, 1] + [sx * x * k, y - off, r * k], n * [sx, 1, 1], t if sx > 0 else t[:, ::-1]))
        for e, d in (('plate_F', 1), ('plate_R', -1)):
            if e in M.e: q = fit(np.array([M.e[e]], float), np.array([[0., d, 0]]))[0][0]; G.setdefault('plate', []).append(box(.335 * max(k, 1), .014, .167 * max(k, 1), q[2] - .0835 * max(k, 1), q[1] - off + d * .008))
        if sign: z = float(k * (arch + (E['height'] - arch) * top)); G.setdefault('light_sign', []).append(box(.26, .10, .13, z + .055, -.15 - off)); G.setdefault('trim', []).append(box(.30, .13, .03, z, -.15 - off))
        out[name + tag] = G
    print('%-7s from %-9s %.2f x %.2f x %.2f  near %d, far %d triangles' % (name, src, *(np.ptp(np.concatenate([v for l in out[name].values() for v, _, _ in l]), 0)[[1, 0, 2]]), *(sum(len(t) for l in out[n].values() for _, _, t in l) for n in (name, name + '_lod'))), flush=True); return out


def box(x, y, z, z0, y0):
    P, N, T = [], [], []
    for ax in range(3):
        for s in (1, -1):
            n = np.eye(3)[ax] * s; a, b = np.eye(3)[(ax + 1) % 3], np.eye(3)[(ax + 2) % 3] * s; o = len(P); P += [n + a * i + b * j for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; N += [n] * 4; T += [(o, o + 1, o + 2), (o, o + 2, o + 3)]
    return np.array(P) * [x / 2, y / 2, z / 2] + [0, y0, z0 + z / 2], np.array(N), np.array(T)


if __name__ == '__main__':
    names = sys.argv[1].split(',') if len(sys.argv) > 1 and sys.argv[1] != 'all' else list(KINDS); M = Model()
    with ProcessPoolExecutor(min(9, len(names))) as pool:
        for d in pool.map(kind, names): M.m.update(d)
    M.write(sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, '../../public/models/traffic.glb'))
