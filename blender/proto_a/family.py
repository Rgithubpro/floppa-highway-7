"""The whole roster, derived from the first hand-made car. Each recipe bends its shape and picks lamps, mouths and details.
blender -b --factory-startup --python blender/proto_a/family.py -- id[,id...]|all      writes public/models/cars/<id>.glb"""
import sys, os, copy, math
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
from specs.miraz import SPEC as BASE
circ = lambda x, y, r, n=12, k=1.: [(x + r * math.cos(a), y + r * k * math.sin(a)) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]
ring = lambda x, y, r: circ(x, y, r, 14) + [(x + r, y)]
T = lambda pts, w=.010, h=.006, d=.010: dict(pts=pts, w=w, h=h, depth=d)
HEADS = dict(
    slim=None,
    round=dict(pts=circ(.80, .628, .098, 14), lenses=[(.80, .628, .050)], tubes=[T(ring(.80, .628, .076))]),
    twin=dict(pts=[(.40, .545, .2), (.96, .555, .2), (.96, .665, .2), (.40, .650, .2)], lenses=[(.53, .598, .044), (.80, .606, .044)], tubes=[T(ring(.53, .598, .050), .006), T(ring(.80, .606, .050), .006)]),
    blade=dict(pts=[(.44, .600, .3), (.80, .592, .3), (1.02, .622, .4), (1.15, .700, .5), (1.00, .668, .3), (.80, .640, .3), (.44, .628, .3)], lenses=[(.72, .612, .013), (.80, .616, .013), (.88, .622, .013)], tubes=[T([(.46, .620), (.80, .632), (1.00, .660), (1.11, .690)], .008)]),
    box=dict(pts=[(.50, .535, .3), (.96, .555, .3), (1.10, .640, .4), (1.05, .690, .4), (.52, .640, .3)], lenses=[(.66, .588, .026), (.82, .598, .026)], tubes=[T([(.53, .628), (1.02, .676), (1.07, .645), (.95, .570)], .010)]),
    drop=dict(pts=[(.74, .545, .5), (.90, .560, .4), (1.06, .640, .5), (1.17, .745, .5), (1.02, .715, .4), (.82, .650, .4)], lenses=[(.86, .600, .022), (.95, .645, .022)], tubes=[T([(.77, .560), (.84, .640), (1.02, .702), (1.13, .732)], .009)]),
    wedge=dict(pts=[(.48, .612, .1), (.82, .548, .1), (1.06, .585, .1), (1.15, .672, .1), (.94, .650, .1), (.80, .608, .1)], lenses=[(.86, .585, .018), (.95, .600, .018)], tubes=[T([(.53, .608), (.80, .565), (.84, .590)], .009), T([(.84, .590), (1.02, .600), (1.11, .655)], .009)]),
    bar=dict(pts=[(.06, .600, .2), (.90, .612, .3), (1.10, .668, .4), (1.02, .682, .3), (.88, .636, .3), (.06, .622, .2)], lenses=[(.82, .622, .010), (.90, .632, .010)], tubes=[T([(.08, .611), (.86, .624), (1.05, .668)], .009)]),
)
box = lambda m, a, b, c, d: dict(mat=m, pts=[(a, c), (b, c), (b, d), (a, d)], depth=.018)
TAILS = dict(
    claw=None,
    bar=dict(pts=[(.02, .800, .2), (.98, .806, .3), (1.12, .840, .5), (1.06, .868, .4), (.02, .852, .2)], tubes=[T([(.03, .838), (.95, .846), (1.07, .846)], .011)], fills=[box('light_brake', .30, .74, .806, .826), box('light_ind_R', .78, .94, .810, .830)]),
    rounds=dict(pts=[(.36, .745, .5), (1.02, .752, .5), (1.06, .884, .5), (.38, .880, .5)], tubes=[T(ring(.50, .813, .052), .013), T(ring(.86, .818, .052), .013)], fills=[dict(mat='light_brake', pts=circ(.50, .813, .026, 10), depth=.018), dict(mat='light_ind_R', pts=circ(.86, .818, .026, 10), depth=.018)]),
    bars=dict(pts=[(.36, .752, .15), (1.02, .760, .15), (1.06, .884, .2), (.38, .878, .15)], tubes=[T([(x, .775), (x + .01, .862)], .030) for x in (.44, .60, .76)], fills=[box('light_brake', .82, .88, .775, .862), box('light_ind_R', .91, .99, .780, .862)]),
    ell=dict(pts=[(.44, .752, .2), (1.02, .770, .3), (1.14, .892, .4), (.96, .900, .3), (.44, .872, .2)], tubes=[T([(.47, .856), (.95, .884), (1.08, .880), (1.00, .790)], .012)], fills=[box('light_brake', .48, .76, .775, .832), box('light_ind_R', .79, .93, .785, .842)]),
    tall=dict(pts=[(.52, .765, .3), (1.00, .785, .3), (1.13, .905, .4), (1.00, .925, .3), (.54, .880, .3)], tubes=[T([(.56, .865), (.98, .906), (1.08, .890)], .011), T([(.56, .785), (.96, .803), (1.03, .845)], .011)], fills=[box('light_brake', .58, .80, .808, .846), box('light_ind_R', .83, .95, .822, .862)]),
    blade=dict(pts=[(.30, .826, .3), (.90, .820, .3), (1.14, .868, .5), (.92, .858, .3), (.30, .852, .3)], tubes=[T([(.33, .840), (.90, .840), (1.08, .860)], .010)], fills=[box('light_brake', .40, .62, .829, .834), box('light_ind_R', .66, .80, .829, .834)]),
)
MOUTHS = dict(
    hexa=[('mouth', [(-.50, .215, .3), (.50, .215, .3), (.60, .30, .4), (.50, .415, .4), (0, .435), (-.50, .415, .4), (-.60, .30, .4)], dict(style='mesh', pitch=.026, depth=.08, inset=.028, frame=('trim', .012, .006)))],
    wide=[('mouth', [(-.60, .205, .3), (.60, .205, .3), (.70, .31, .3), (.52, .470, .3), (-.52, .470, .3), (-.70, .31, .3)], dict(style='mesh', pitch=.030, depth=.08, inset=.030, frame=('trim', .014, .008)))],
    low=[('mouth', [(-.62, .205, .3), (.62, .205, .3), (.66, .29, .3), (-.66, .29, .3)], dict(style='slats', pitch=.03, depth=.07, inset=.02))],
    tall=[('mouth', [(-.30, .370, .3), (.30, .370, .3), (.36, .560, .3), (-.36, .560, .3)], dict(style='slats', pitch=.024, depth=.05, inset=.020, frame=('chrome', .010, .006))), ('mouth2', [(-.52, .205, .3), (.52, .205, .3), (.46, .300, .3), (-.46, .300, .3)], dict(style='mesh', pitch=.03, depth=.07, inset=.02))],
    band=[('mouth', [(-.40, .480, .2), (.40, .480, .2), (.42, .590, .2), (-.42, .590, .2)], dict(style='slats', pitch=.022, depth=.06, inset=.022)), ('mouth2', [(-.56, .215, .3), (.56, .215, .3), (.52, .340, .3), (-.52, .340, .3)], dict(style='mesh', pitch=.03, depth=.07, inset=.02))],
    oval=[('mouth', circ(0, .345, .40, 18, .30), dict(style='mesh', pitch=.024, depth=.08, inset=.028, frame=('chrome', .010, .006)))],
    twin=[('mouth', [(.16, .225, .4), (.62, .225, .4), (.66, .400, .5), (.12, .390, .4)], dict(style='mesh', pitch=.028, depth=.08, inset=.026))],
)
Q = lambda x, z, r=(.048, .044): dict(at=(x, z), r=r)
FAST, SEDAN, WAGON, SUV, HATCH, MID, CLASSIC = 'fast sedan wagon suv hatch mid classic'.split()
# centre line of the roof in final metres above the road, as shares: (y in base space, share of the height above the belt)
ROOFS = {
    FAST: {}, MID: dict(s3=(.10, .90), s5=(-.25, 1.), b0=(-.72, .88), b2=(-1.30, .50), b4=(-1.80, .13)),
    SEDAN: dict(s5=(-.45, 1.), b0=(-1.02, .93), b2=(-1.42, .56), b4=(-1.78, .16)), CLASSIC: dict(s3=(-.02, .93), s5=(-.42, 1.), b0=(-.95, .93), b2=(-1.28, .54), b4=(-1.60, .10)),
    WAGON: dict(s5=(-.50, 1.), b0=(-1.20, .985), b2=(-1.90, .86), b4=(-2.13, .12)), SUV: dict(s5=(-.45, 1.), b0=(-1.10, .95), b2=(-1.75, .66), b4=(-2.10, .12)), HATCH: dict(s5=(-.45, 1.), b0=(-1.20, .97), b2=(-1.85, .74), b4=(-2.12, .12)),
}
# id: length, width, height, wheelbase, roof, then options
R = dict(
    emberline=(4.65, 1.90, 1.33, 2.72, FAST, dict(head='drop', tail='bar', mouth='oval', chrome=1, ex=[Q(.56, .30), Q(.44, .30)])),
    brawler=(4.80, 1.95, 1.38, 2.74, CLASSIC, dict(z=(1.20, 1.14, 1.10, 1.12, 1.10), head='blade', tail='bars', mouth='band', cab=-.12, ex=[Q(.60, .30, (.05, .05)), Q(.48, .30, (.05, .05))], rf=.35, rr=.36, hips=1.03)),
    noirette=(4.60, 1.93, 1.34, 2.72, FAST, dict(z=(1.08, 1.05, 1.04, 1.04, 1.03), head='blade', tail='ell', mouth='tall', ex=[Q(.55, .30)])),
    kite=(4.52, 1.88, 1.29, 2.45, FAST, dict(z=(1.0, 1.02, 1.0, 1.02, 1.0), head='round', tail='bar', mouth='low', fo=.52, hips=1.035, ex=[Q(.10, .30, (.05, .045))], roof=dict(b0=(-.85, .86), b2=(-1.45, .50), b4=(-1.92, .10)), wr=.30)),
    boreal=(4.95, 2.03, 1.62, 2.98, SUV, dict(z=(1.24, 1.18, 1.14, 1.16, 1.16), lift=.10, head='box', tail='bar', mouth='wide', rf=.385, rr=.385, ex=[Q(.58, .30, (.05, .04)), Q(.44, .30, (.05, .04))], clad=1, wf=.27, wr=.30)),
    nordhaus=(4.99, 1.99, 1.46, 2.93, WAGON, dict(z=(1.12, 1.09, 1.06, 1.06, 1.06), lift=.015, head='box', tail='tall', mouth='wide', rf=.365, rr=.365, wf=.275, wr=.285, hips=1.03, fend=1.025, ex=[Q(.58, .30, (.066, .044)), Q(.40, .30, (.066, .044))])),
    rifter=(4.70, 1.90, 1.37, 2.78, CLASSIC, dict(z=(1.12, 1.08, 1.06, 1.08, 1.08), head='box', tail='rounds', mouth='wide', ex=[Q(.58, .30, (.05, .05)), Q(.45, .30, (.05, .05))], hips=1.02, fend=1.02, rf=.35, rr=.35)),
    regent=(4.80, 1.90, 1.43, 2.86, SEDAN, dict(z=(1.12, 1.08, 1.06, 1.07, 1.10), head='box', tail='ell', mouth='tall', ex=[Q(.56, .30), Q(.44, .30)], cab=.04)),
    piko=(4.26, 1.83, 1.43, 2.63, HATCH, dict(z=(1.16, 1.10, 1.06, 1.08, 1.12), head='box', tail='tall', mouth='hexa', cab=.10, ex=[Q(.09, .31, (.045, .045))])),
    mochi=(3.40, 1.48, 1.60, 2.46, HATCH, dict(z=(1.36, 1.30, 1.20, 1.18, 1.22), lift=.03, head='round', tail='tall', mouth='hexa', cab=.16, rf=.285, rr=.285, wf=.185, wr=.185, roof=dict(s3=(.05, .95), b2=(-1.95, .90), b4=(-2.16, .10)), tumble=1.08, ex=[Q(.44, .27, (.04, .04))])),
    strato=(4.43, 1.94, 1.17, 2.62, MID, dict(z=(.90, .90, .92, .98, 1.0), head='wedge', tail='blade', mouth='wide', cab=.34, fo=.50, duct=1, ex=[Q(.52, .34, (.055, .04))], rr=.345, wr=.305)),
    aureon=(4.57, 1.95, 1.21, 2.65, MID, dict(z=(.94, .96, .92, 1.0, 1.0), head='drop', tail='rounds', mouth='twin', cab=.32, duct=1, ex=[Q(.09, .36, (.05, .05))], rr=.345, wr=.305, hips=1.02)),
    stellar=(4.55, 1.94, 1.21, 2.67, MID, dict(z=(.92, .95, .90, 1.0, 1.02), head='drop', tail='blade', mouth='low', cab=.36, duct=1, ex=[Q(.10, .52, (.055, .055))], rr=.35, wr=.305, roof=dict(b0=(-.80, .84), b2=(-1.42, .44), b4=(-1.90, .10)))),
    zenith=(4.80, 2.04, 1.14, 2.70, MID, dict(z=(.82, .86, .92, 1.0, 1.02), head='wedge', tail='blade', mouth='wide', cab=.42, duct=1, fo=.51, ex=[Q(.12, .42, (.06, .045)), Q(.26, .42, (.06, .045))], rf=.34, rr=.36, wf=.255, wr=.34, hips=1.02)),
    blanc=(4.57, 1.95, 1.32, 2.46, FAST, dict(z=(1.0, 1.02, 1.0, 1.03, 1.0), head='round', tail='bar', mouth='wide', fo=.53, hips=1.04, fend=1.03, ex=[Q(.10, .30, (.052, .052))], roof=dict(b0=(-.85, .86), b2=(-1.45, .50), b4=(-1.92, .10)), wf=.265, wr=.325, rf=.335, rr=.35)),
    obsidian=(4.60, 2.05, 1.20, 2.71, MID, dict(z=(.94, .95, .92, 1.0, .98), head='box', tail='bar', mouth='hexa', cab=.36, duct=1, ex=[Q(.08, .38, (.075, .045))], rf=.345, rr=.36, wf=.275, wr=.345, hips=1.02)),
    raijin=(4.52, 1.86, 1.27, 2.55, FAST, dict(z=(1.02, 1.0, 1.0, 1.02, 1.04), head='drop', tail='rounds', mouth='oval', ex=[Q(.52, .30, (.058, .058))], cab=-.03, tumble=.97)),
    venomtail=(4.46, 1.98, 1.24, 2.51, FAST, dict(z=(1.08, 1.05, 1.0, 1.02, 1.0), head='blade', tail='claw', mouth='hexa', cab=-.24, ex=[], sidepipe=1, rf=.335, rr=.35, wf=.275, wr=.335, hips=1.03)),
    suzaku=(4.80, 2.00, 1.10, 2.72, MID, dict(z=(.86, .98, .88, 1.02, .98), head='bar', tail='rounds', mouth='low', cab=.40, duct=1, fo=.44, ex=[Q(.50, .30, (.055, .055))], tumble=.86, rr=.355, wr=.335, wf=.275)),
    heide=(4.35, 1.70, 1.37, 2.56, CLASSIC, dict(z=(1.18, 1.10, 1.05, 1.07, 1.10), head='twin', tail='ell', mouth='band', ex=[Q(.46, .29, (.036, .036))], rf=.31, rr=.31, wf=.215, wr=.235, hips=1.03, fend=1.03, tumble=1.02)),
    arroyo=(4.90, 1.95, 1.32, 2.80, CLASSIC, dict(z=(1.14, 1.07, 1.03, 1.10, 1.06), head='bar', tail='bars', mouth='band', cab=-.20, ex=[Q(.58, .28, (.045, .045))], rf=.345, rr=.36, hips=1.03, chrome=1)),
    hibana=(4.60, 1.98, 1.12, 2.68, MID, dict(z=(.86, .95, .90, 1.0, .98), head='wedge', tail='rounds', mouth='wide', cab=.40, duct=1, ex=[Q(.08, .40, (.04, .04)), Q(.19, .40, (.04, .04)), Q(.30, .40, (.04, .04))], tumble=.92, rr=.355, wr=.335, wf=.275)),
    volta=(4.97, 1.97, 1.38, 2.90, SEDAN, dict(z=(1.02, 1.03, 1.03, 1.05, 1.08), head='bar', tail='bar', mouth='low', cab=.16, ex=[], roof=dict(s5=(-.35, 1.), b0=(-1.0, .90), b2=(-1.62, .52), b4=(-2.0, .14)), rf=.355, rr=.355)),
)
import more; R.update(more.recipes(globals()))                      # the second batch of cars, in more.py
lin = lambda v, P: float(np.interp(v, *zip(*sorted(P))))


def finer(S, Y=lambda y: y, Z=lambda y, z: z):
    """Small things that every car has: a fuel flap, turn signals in the front flanks and red reflectors in the rear ones."""
    r = .058; S['stamps'] += [dict(region='fuel', chart='side', over=['side'], seg=1, pts=[(Y(-1.56) + r * math.cos(a), Z(-1.56, .815) + r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 14, endpoint=False)]),
        dict(region='markF', chart='side', any=True, node='body_front', mat='light_ind_R', over=['bumperF', 'fender'], pts=[(Y(1.80), Z(1.8, .515), .3), (Y(1.90), Z(1.8, .515), .3), (Y(1.89), Z(1.8, .537), .3), (Y(1.80), Z(1.8, .537), .3)]),
        dict(region='markR', chart='side', any=True, mat='light_tail', over=['bumperR', 'side'], pts=[(Y(-1.98), Z(-1.9, .515), .3), (Y(-1.86), Z(-1.9, .515), .3), (Y(-1.86), Z(-1.9, .537), .3), (Y(-1.98), Z(-1.9, .537), .3)])]
    return S


def derive(id):
    if id == 'miraz': return finer(copy.deepcopy(BASE))
    L, W, H, WB, roof, o = R[id]; S = copy.deepcopy(BASE); S['id'] = id; over = L - WB; fo = over * o.get('fo', .475); ro = over - fo; h = WB / 2; lift = o.get('lift', 0); zs = o.get('z', (1,) * 5); cab = o.get('cab', 0)
    k = min(.40, fo * .6); kr = min(.40, ro * .6); YP = [(-2.24, -h - ro), (-1.675, -h - kr), (-1.275, -h), (0, 0), (1.275, h), (1.675, h + k), (2.145, h + fo)]
    Y = lambda y: lin(y, YP) if -2.24 <= y <= 2.145 else (y if abs(y) > 2.4 else (Y(2.145) + y - 2.145 if y > 0 else Y(-2.24) + y + 2.24))
    C = lambda y: Y(y) + cab * lin(y, [(-2.2, 0), (-1.75, .45), (-.9, 1), (.75, 1), (1.27, .0)])                 # the cabin slides between the axles
    BZ = [(p[0], p[2]) for p in S['side']['belt']]; belt = lambda y: lin(y, BZ); m = lambda y: lin(y, list(zip((-2.15, -1.275, 0, 1.275, 2.1), zs[::-1]))); G = [None]
    def low(y, z): return z + lift * min(1, max(0, (z - .05) / .1)) if z <= .2 else .2 + (z - .2) * m(y) + lift
    top0 = 1.307; peak = low(-.38, belt(-.38)); gain = (H - .003 - peak) / (top0 - belt(-.38))
    Z = lambda y, z: low(y, z) if z <= belt(y) else low(y, belt(y)) + (z - belt(y)) * lin(y, [(-1.9, 1), (-1.4, gain), (.5, gain), (.75, 1)])
    sx = W / 1.85; hips = lambda y: 1 + (o.get('hips', 1) - 1) * math.exp(-((y + 1.275) / .45) ** 2) + (o.get('fend', 1) - 1) * math.exp(-((y - 1.275) / .45) ** 2)
    grow = W / 2 / max(p[1] * hips(p[0]) for r in S['side'].values() for p in r)
    S['side'] = {n: [(Y(y), x * grow * hips(y), Z(y, z)) for y, x, z in r] for n, r in S['side'].items()}
    for end, y0 in (('front', 2.1), ('rear', -2.2)): S[end] = {n: (Y(y), Z(y0, z)) for n, (y, z) in S[end].items()}
    tum = o.get('tumble', 1) * sx; mid = {}
    for n, (y, z) in S['centre'].items():
        r = {**ROOFS[roof], **o.get('roof', {})}.get(n); mid[n] = (C(r[0]) if r else C(y), (lambda b: b + (H - .003 - b) * r[1])(low(r[0], belt(max(r[0], -2.0)))) if r else Z(y, z))
    cant = {}
    for n, (x, y, z) in S['cant'].items():
        cy, cz = BASE['centre'][n]; dy = C(y) - C(cy) if n in ('a2', 's1') else (y - cy) * (.7 if roof in (WAGON, HATCH, SUV) and n in ('b2', 'b4') else 1); cant[n] = (x * tum * (1.05 if roof in (WAGON, HATCH, SUV) and n in ('b2', 'b4') else 1), mid[n][0] + dy, mid[n][1] - (cz - z) * (1 if n in ('a2', 's1') else min(1.15, max(.8, gain))))
    S['centre'], S['cant'] = mid, cant
    S.update(wb=WB, rf=o.get('rf', .335), rr=o.get('rr', .34), wf=o.get('wf', .245), wr=o.get('wr', .275)); S['arch_f'] = S['rf'] + .036; S['arch_r'] = S['rr'] + .037
    est = roof in (WAGON, HATCH, SUV); out = []
    for st in S['stamps']:
        n, ch = st['region'], st['chart']; P = st['pts']; keep = [p[2:] for p in P]
        if n == 'headR' and o.get('head', 'slim') != 'slim':
            q = HEADS[o['head']]; P = q['pts']; keep = [p[2:] for p in P]; st['lamp'] = dict(depth=.07, lens_depth=.03, lenses=q['lenses'], tubes=copy.deepcopy(q['tubes']), fins=[dict(pitch=.012, depth=.040, w=.008)])
        if n == 'tailR' and o.get('tail', 'claw') != 'claw':
            q = TAILS[o['tail']]; P = q['pts']; keep = [p[2:] for p in P]; st['lamp'] = dict(front=False, depth=.05, tubes=copy.deepcopy(q['tubes']), fills=copy.deepcopy(q['fills']))
        if n == 'mouth':
            for name, pts, g in MOUTHS[o.get('mouth', 'hexa')]: out.append(dict(region=name, chart='front', node='body_front', pts=[(p[0] * sx, Z(2.1, p[1]), *p[2:]) for p in pts], grille=dict(g)))
            continue
        if est and n == 'dlo': P = [(.525, 0), (.42, 2.78, .1), (-1.45, 2.78), (-1.86, 2.60, .5), (-1.99, .75, .5), (-1.90, 0, .3)]; keep = [p[2:] for p in P]
        if est and n == 'glassQ': P = [(-.66, .17), (-.66, 2.58), (-1.42, 2.56), (-1.78, 2.42, .4), (-1.91, .80, .4), (-1.82, .17, .3)]; keep = [p[2:] for p in P]
        arc = {'wrapF': 2.0, 'wrapR': -2.1}.get(ch); f = dict(side=lambda p: ((C if n in ('door', 'hpocket', 'fender') and p[0] < 1.5 else Y)(p[0]), Z(max(-2.1, min(2.1, p[0])), p[1])), top=lambda p: (p[0] * sx, Y(p[1])), front=lambda p: (p[0] * sx, Z(2.1, p[1])), rear=lambda p: (p[0] * sx, Z(-2.2, p[1])), dlo=lambda p: (C(p[0]), p[1]), screen=lambda p: p[:2]).get(ch, lambda p: (p[0] * sx, Z(arc, p[1])))
        st['pts'] = [(*f(p), *q) for p, q in zip(P, keep)]
        for l in ([st['lamp']] if 'lamp' in st else []):
            l['lenses'] = [(*f(p), p[2]) for p in l.get('lenses', [])]
            if not l['lenses']: l.pop('lenses')
            for t in l.get('tubes', []) + l.get('fills', []): t['pts'] = [f(p) for p in t['pts']]
        if n == 'lipF' and o.get('clad'): st['pts'] = [(3, 0), (Y(.9), 0), (Y(.9), .30), (3, .30)]
        if n == 'sill' and o.get('clad'): st['pts'] = [(Y(.95), 0), (Y(-.95), 0), (Y(-.95), .36), (Y(.95), .36)]
        out.append(st)
    if o.get('duct'): out.append(dict(region='duct', chart='side', over=['side', 'door'], pts=[(C(-.56), Z(-.5, .40), .5), (C(-.60), Z(-.6, .74), .6), (Y(-.86), Z(-.8, .77), .3), (Y(-.84), Z(-.8, .45), .4)], grille=dict(style='slats', pitch=.05, depth=.09, inset=.03)))
    S['stamps'] = out; S['handles'] = [dict(hd, a=(C(hd['a'][0]), Z(-.4, hd['a'][1])), b=(C(hd['b'][0]), Z(-.4, hd['b'][1]))) for hd in S['handles']]
    mr = S['mirrors'][0]; S['mirrors'] = [dict(mr, at=(C(mr['at'][0]), Z(.4, mr['at'][1])))]
    S['exhausts'] = [dict(e, at=(e['at'][0] * sx, Z(-2.2, e['at'][1])), y=Y(-2.235)) for e in o.get('ex', [])]
    if o.get('sidepipe'): pass
    f = S['fins']; f.update(y0=Y(f['y0']), y1=Y(f['y1']), z0=Z(-2, f['z0']), z1=Z(-2, f['z1'])); S['plates'] = (Z(2.1, .33 if o.get('mouth') not in ('band', 'tall') else .42), Z(-2.2, .59))
    c = S['cabin']; gz = Z(-.38, 1.307) / 1.307; c.update(base=(C(c['base'][0]), Z(.5, c['base'][1])), seat=(C(c['seat'][0]), c['seat'][1] * (gz if gz > 1 else .85) + lift * .7), rear=C(c['rear']), eye=c['eye'] * gz, shelf=(C(-.95), Y(-1.9) if est else C(-1.7), Z(-1.2, .87)), floor=.17 + lift)
    finer(S, Y, Z)
    if o.get('extra'): o['extra'](S, dict(Y=Y, C=C, Z=Z, sx=sx, L=L, W=W, H=H, WB=WB, o=o))   # last word for a recipe: change or add anything
    return S


if __name__ == '__main__':
    from build import build
    a = sys.argv[sys.argv.index('--') + 1:][0]; bad = []
    for id in (['miraz', *R] if a == 'all' else a.split(',')):
        try: build(derive(id), os.path.abspath(os.path.join(HERE, '../../public/models/cars', id + '.glb')))
        except Exception as e:
            import traceback; bad.append(id); print('FAILED', id, repr(e)[:200]); print('WHERE', traceback.format_exc().splitlines()[-3][:200])
    print('DONE', 'bad:', bad)
