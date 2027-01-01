"""Builds cars: python blender/cars/build.py id[,id...]|all [outdir]      (with the Python that comes with Blender, or any Python with numpy)"""
import sys, os, time
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
import parts as pt


def cant(B):
    """Where the side of the glasshouse meets the roof: place along the car -> (x, z)."""
    y = np.arange(B.tail - .2, B.nose, .01); x = np.full(len(y), .55)
    for _ in range(60): z = B.gz(y, x); x = x + .5 * (np.clip(B.gx(y, z), .05, 1.2) - x)
    return y, x, B.gz(y, x)


def build(S, path):
    t0 = time.time(); B = Body(S); s = Shell(B, float(os.environ.get('GRID', S.get('grid', .0125)))); M = Model(); t1 = time.time(); yc, xc, zc = cant(B); C = S['cabin']; xr = line(C['side'][-1][1])(yc) - .013; calm = yc < C['screen'][1] - .06; xc = np.where(calm, xr, xc); zc = np.where(calm, B.gz(yc, xr), zc); B.cant = (yc, xc, zc); hz = lambda y: np.interp(y, yc, zc); hx = lambda y: np.interp(y, yc, xc); C.setdefault('belt', lambda y: B.Z(y, B.gx(y, B.top_rails[-1][1](y))) + .012); belt = line(C['belt'])
    O, N = {}, {}                                        # outline of every region by name; node and material of every region
    def stamp(name, c, pts, node='body_rear', mat='paint', **k): O[name] = (c, s.stamp(name, c, pts, **k)); N[name] = (node, mat)
    N['body'] = ('body_rear', 'paint')
    # creases run along the mesh
    for z, x, r in B.side_rails[1:-1]: s.follow(lambda p, z=z: p[:, 2] - z(p[:, 1]), float(np.mean(r(np.array([1., 0, -1.])))) * .8, lambda m: (m[:, 0] > .45))
    edge = lambda p: (lambda q: q[0] - q[1])(B.parts(p[:, 0], p[:, 1], p[:, 2])); s.follow(edge, .02, lambda m: (m[:, 2] > .4) & (B(m[:, 0], m[:, 1], m[:, 2]) > -.02))
    if S.get('seam', True): s.follow(lambda p: (lambda q: q[2] - q[3])(B.parts(p[:, 0], p[:, 1], p[:, 2])), .008)
    # the front half of the body stays visible from the driver's seat
    f = S['split']; stamp('fender', 'side', [(4, -1, 0), (f, -1, 0), (f, 3, 0), (4, 3, 0)], 'body_front', face=-2, where=lambda m: B.parts(m[:, 0], m[:, 1], m[:, 2])[2] < .004)
    # windows
    house = lambda m: (lambda k: k[3] < k[2] + .0015)(B.parts(m[:, 0], m[:, 1], m[:, 2]))    # only the cabin, not the body under it
    m0 = C.get('head', .035); fr = C['dlo_front']; y0 = C['dlo_rear'][0][0]; dr = [(y0 + .22, 1, 0), *C['dlo_rear']]; rear = outline([(y, float(belt(y) + k * (hz(y) - m0 - belt(y))), *r) for y, k, *r in dr], .03, False); ys = np.linspace(fr, rear[-1][0], 30); top = np.linspace(rear[0][0], fr, 40); hi = np.maximum(hz(top) - m0, belt(top) + .004); Q = np.concatenate([np.stack([ys, belt(ys)], 1), rear[::-1], np.stack([top, hi], 1)])
    stamp('frame', 'side', Q, 'body_rear', C.get('frame', 'gloss'), over=['body', 'fender'], face=.05, where=house); O['dlo'] = O['frame']
    g = Q; s.stamp('pane', 'side', shrink(g, C.get('seal', .016)), over=['frame'], face=.05); N['pane'] = ('glass', 'glass')
    for k, (y0, y1, w) in enumerate(C.get('pillars', ())): z0, z1 = float(belt(y0)), float(hz(y1)); q = (y1 - y0) / max(z1 - z0, .05); a, b = y0 - q * z0, y0 + q * (2 - z0); s.stamp('frame', 'side', np.array([(a - w / 2, 0), (a + w / 2, 0), (b + w / 2, 2), (b - w / 2, 2)]), over=['pane'], face=.05)
    def screen(name, a, b, pil, bow):                     # windscreen and rear window, between two places along the roof line
        y = np.linspace(a, b, 24); e = np.maximum(hx(y) - pil, .05); t = np.linspace(-1, 1, 24); ok = t > -.45; e = e if name == 'back' else np.polyval(np.polyfit(t[ok], e[ok], 2), t); x = np.concatenate([e, np.linspace(e[-1], 0, 10)[1:]]); yy = np.concatenate([y, np.full(9, b)]); k = bow; yy = yy - k * x * x; R = np.stack([x, yy], 1); L = (R * [-1, 1])[::-1]; lo = np.linspace(-e[0], e[0], 21)[1:-1]; base = np.stack([lo, a - k * lo * lo], 1); return np.concatenate([R, L[1:], base])
    def steep(q, a, b, c):                                # an upright window is cut looking along the car, a sloping one from above
        if abs(float(B.gz(a, 0)) - float(B.gz(b, 0))) < 1.1 * abs(a - b): return 'top', q
        return c, np.stack([q[:, 0], B.gz(q[:, 1], np.abs(q[:, 0]))], 1)
    a, b = C['screen']; q = screen('screen', a, b, C.get('pillar', .035), float(line(C['bow'])(a))); d, q = steep(q, a, b, 'front'); O['screenB'] = (d, q); s.stamp('screenB', d, q, over=['body', 'fender'], face=.05, where=house); N['screenB'] = ('body_rear', 'gloss'); s.stamp('screen', d, shrink(q, .03), over=['screenB'], face=.05); N['screen'] = ('glass', 'glass')
    if 'back' in C:
        a, b = C['back']; ys = np.linspace(a, b, 80); low = ys[~np.all([house(np.stack([0 * ys + x, ys, B.gz(ys, 0 * ys + x)], 1)) for x in (0, .25)], 0)]; a = a if not len(low) else min(float(low.max()) + .035, b - .2)   # the window ends above the boot lid
        q = screen('back', a, b, C.get('pillar_r', .05), float(line(C['bow'])((a + b) / 2))); d, q = steep(q, a, b, 'rear'); s.stamp('backB', d, q, over=['body'], face=.05, where=house); O['backB'] = (d, q); N['backB'] = ('body_rear', 'gloss'); s.stamp('back', d, shrink(q, .03), over=['backB'], face=.05); N['back'] = ('glass', 'glass')
    t2 = time.time()
    for a in S['arches']: n = 'arch' + ('F' if a['y'] > 0 else 'R'); stamp(n, 'side', pt.arch_line(a), None, None, face=.05, where=lambda m: m[:, 0] > S['W'] / 2 - .27)
    solid = lambda: [n for n in s.names if N.get(n, ('', 'paint'))[1] not in (None, 'glass') and n not in ('frame', 'screenB', 'backB')]
    K = pt.Kit(S, B, M, s, None, O, N)
    for kind in ('panels', 'pockets', 'grilles', 'lamps'):                # coloured fields, recesses, openings with a grille, lamps
        for o in S.get(kind, ()):
            c, frm = o['c'], o.get('frm', 'front' if kind == 'lamps' else None); Q = outline(K.conv(c, o['pts'], frm), 0 if isinstance(o['pts'], np.ndarray) else o.get('round', .012)) if frm or not isinstance(o['pts'], np.ndarray) else o['pts']; d = B.chart(c)[0]; front = (B.at(c, *Q.mean(0))[0][0, 1] > S['split']); far = B.at(c, Q[:, 0], Q[:, 1])[0][:, 1]   # nothing behind the outline itself
            stamp(o['name'], c, Q, o.get('node', 'body_front' if front else 'body_rear'), o.get('mat', 'trim') if kind == 'panels' else None, over=o.get('over') or solid(), face=o.get('face', .08), where=(lambda m, lim=max(B.nose - 1.1, far.min() - .05): m[:, 1] > lim) if c[0] in 'fu' else (lambda m, lim=min(B.tail + 1.1, far.max() + .05): m[:, 1] < lim) if c[0] in 'rb' else None)
    # the underside is black: split off along a clean line, for every painted field on its own
    lift = lambda p: np.maximum((B.normal(p)[:, 2] + .6) * .03, p[:, 2] - B.under(p[:, 1]) - .05); low = lambda: s.P[s.T].mean(1)[:, 2] < .45
    field = lambda: s.has([n for n in s.names if N.get(n, ('', 'paint'))[1] not in (None, 'glass') and n not in ('frame', 'screenB', 'backB')]); g = s.cut(lift(s.P), low() & field()); s.lock |= np.abs(g) < 1e-9; down = low() & field() & (lift(s.P[s.T].mean(1)) < 0)
    for n in list(s.names):
        m = down & s.has([n])
        if m.any(): s.R[m] = s.region(n + '_u'); N[n + '_u'] = (N.get(n, ('body_rear', 'paint'))[0], 'under')
    sub = s.thin(S.get('error', .0005)); t3 = time.time()
    K.sub = sub; K.shell(); K.details(); E = M.e
    for e, sf in (('F', 'F'), ('R', 'R')): x, y, r, w = B.wheel[e]; E['wheel_%sR' % sf] = (x, y, r); E['wheel_%sL' % sf] = (-x, y, r)
    P = np.concatenate([v for n in M.m.values() for m, l in n.items() for v, _, _ in l]); M.extra.update(wheelRadiusF=S['rf'], wheelRadiusR=S['rr'], wheelWidthF=S['wf'], wheelWidthR=S['wr'], length=round(float(np.ptp(P[:, 1])), 3), width=round(2 * float(s.P[:, 0].max()), 3), height=round(float(s.P[:, 2].max()), 3), wheelbase=S['wb'], front=B.nose, rear=B.tail)
    if path is None: return M, B
    if os.environ.get('STAT'): print(sorted([(sum(len(t) for _, _, t in l), str(n), m) for n, q in M.m.items() for m, l in q.items()])[::-1][:14])
    M.write(path); print('BUILT %-10s %6d triangles  %.2f x %.2f x %.2f  %4d KB  %.1f s (shape %.1f, cuts %.1f, thin %.1f)' % (S['id'], M.tris(), M.extra['length'], M.extra['width'], M.extra['height'], os.path.getsize(path) // 1024, time.time() - t0, t1 - t0, t2 - t1, t3 - t2), flush=True)


def shrink(Q, d):
    """The same outline, moved inward by d."""
    Q = np.asarray(Q, float); A = .5 * np.sum(Q[:, 0] * np.roll(Q[:, 1], -1) - np.roll(Q[:, 0], -1) * Q[:, 1]); a, b = np.roll(Q, 1, 0), np.roll(Q, -1, 0); t = unit(unit(Q - a) + unit(b - Q)); n = np.stack([-t[:, 1], t[:, 0]], 1) * np.sign(A); c = np.clip((unit(b - Q) * t).sum(1), .35, 1); return Q + n * (d / c)[:, None]


if __name__ == '__main__':
    import specs; ids = list(specs.ALL) if sys.argv[1] == 'all' else sys.argv[1].split(','); out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, '../../public/models/cars')
    for i in ids: build(specs.ALL[i](), os.path.join(out, i + '.glb'))
