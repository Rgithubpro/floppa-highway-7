"""The second batch of cars. `recipes` gets everything family.py knows (HEADS, TAILS, MOUTHS, ROOFS, Q, T, circ, ring, box) and returns recipes in the same form."""


def louvres(w=.40, y0=-.98, y1=-1.62, pitch=.075):
    """Slats over the engine instead of a smooth rear window."""
    def add(S, d): S['stamps'].append(dict(region='louvre', chart='top', over=['backB', 'back', 'trunk'], pts=[(-w * d['sx'], d['C'](y0), .1), (w * d['sx'], d['C'](y0), .1), (w * 1.1 * d['sx'], d['Y'](y1), .1), (-w * 1.1 * d['sx'], d['Y'](y1), .1)], grille=dict(style='slats', pitch=pitch, depth=.05, inset=.012)))
    return add
def vents(x0=.20, x1=.44, y0=1.12, y1=1.40, skew=.05):
    """Air outlets in the bonnet; the left half of a car mirrors the right one."""
    def add(S, d):
        k = 1; S['stamps'].append(dict(region='vent', chart='top', node='body_front', over=['hood'], pts=[(k * x0 * d['sx'], d['Y'](y0), .2), (k * x1 * d['sx'], d['Y'](y0 - skew), .2), (k * x1 * d['sx'], d['Y'](y1 - skew), .2), (k * x0 * d['sx'], d['Y'](y1), .2)], grille=dict(style='slats', pitch=.045, depth=.05, inset=.010)))
    return add
def strakes(n=3, y0=-.50, z0=.44, step=.10, long=.46):
    """Long slots in the doors that feed the radiators."""
    def add(S, d):
        for i in range(n): z = z0 + i * step; S['stamps'].append(dict(region=f'slot{i}', chart='side', over=['side', 'door'], pts=[(d['C'](y0 + long), d['Z'](-.3, z), .2), (d['C'](y0), d['Z'](-.5, z - .012), .2), (d['C'](y0), d['Z'](-.5, z + .040), .2), (d['C'](y0 + long), d['Z'](-.3, z + .022), .2)], grille=dict(style='slats', pitch=.03, depth=.04, inset=.012)))
    return add
def gill(y0=.98, y1=.82, z0=.40, z1=.66):
    """Outlet behind the front wheel."""
    def add(S, d): S['stamps'].append(dict(region='gill', chart='side', node='body_front', over=['fender'], pts=[(d['Y'](y0), d['Z'](.9, z0), .3), (d['Y'](y1), d['Z'](.8, z0 + .02), .3), (d['Y'](y1), d['Z'](.8, z1), .3), (d['Y'](y0 - .05), d['Z'](.9, z1 + .02), .3)], grille=dict(style='slats', pitch=.05, depth=.05, inset=.012)))
    return add
def no_corner_ducts(S, d):
    """For a nose so short that the intakes would run into the wheel arches."""
    S['stamps'] = [st for st in S['stamps'] if st['region'] not in ('ductF', 'markF')]
def both(*f):
    def add(S, d):
        for g in f: g(S, d)
    return add


def recipes(F):
    Q, FAST, CLASSIC, MID, HATCH = (F[k] for k in ('Q', 'FAST', 'CLASSIC', 'MID', 'HATCH'))
    return dict(
        # small and light, engine behind the seats
        wren=(3.79, 1.72, 1.12, 2.30, MID, dict(extra=louvres(.30, -.90, -1.40), z=(.90, .97, .86, 1.0, 1.0), head='round', tail='rounds', mouth='oval', cab=.16, duct=1, rf=.30, rr=.31, wf=.205, wr=.235, ex=[Q(.08, .34, (.045, .045))], hips=1.04, fend=1.04, roof=dict(b0=(-.70, .84), b2=(-1.20, .44), b4=(-1.70, .10)))),
        # soft nineties coupe with a round rear window
        tsubame=(4.28, 1.76, 1.23, 2.42, FAST, dict(z=(.92, .97, .97, 1.02, 1.04), head='slim', tail='bar', mouth='oval', cab=-.04, hips=1.04, fend=1.02, rf=.32, rr=.325, wf=.235, wr=.265, ex=[Q(.50, .30, (.062, .062))], roof=dict(b0=(-.86, .90), b2=(-1.46, .60), b4=(-1.92, .14)))),
        # square shoulders, upright cabin
        kazan=(4.60, 1.79, 1.36, 2.66, CLASSIC, dict(z=(1.13, 1.08, 1.06, 1.10, 1.16), head='box', tail='rounds', mouth='band', cab=.02, hips=1.02, fend=1.02, tumble=1.04, rf=.33, rr=.33, wf=.25, wr=.255, ex=[Q(.50, .30, (.066, .066))], roof=dict(s3=(.02, .95), s5=(-.42, 1.), b0=(-1.00, .94), b2=(-1.36, .54), b4=(-1.66, .10)))),
        # eighties turbo wedge with a flat tail
        fornace=(4.36, 1.97, 1.12, 2.45, MID, dict(extra=both(louvres(.42, -.92, -1.60), strakes(3)), z=(.78, .88, .92, 1.06, 1.12), head='bar', tail='rounds', mouth='low', cab=.30, duct=1, rf=.325, rr=.35, wf=.265, wr=.335, ex=[Q(.06, .33, (.036, .036)), Q(.17, .33, (.05, .05))], tumble=.92, roof=dict(b0=(-.66, .82), b2=(-1.20, .46), b4=(-1.72, .16)))),
        # one straight line from the nose to the roof
        cuneo=(4.14, 2.00, 1.07, 2.45, MID, dict(extra=louvres(.46, -.90, -1.66, .10), z=(.76, .88, 1.0, 1.10, 1.06), head='bar', tail='bars', mouth='low', cab=.62, duct=1, fo=.50, rf=.305, rr=.355, wf=.255, wr=.345, tumble=.84, ex=[Q(.12, .32, (.04, .04)), Q(.24, .32, (.04, .04))], roof=dict(s3=(-.02, .95), s5=(-.34, 1.), b0=(-.78, .86), b2=(-1.26, .48), b4=(-1.74, .14)))),
        # endless bonnet, cabin on the rear axle
        soprano=(4.66, 1.97, 1.28, 2.72, FAST, dict(extra=both(vents(.24, .40, .98, 1.42), gill()), z=(.96, 1.04, .98, 1.06, 1.04), head='drop', tail='rounds', mouth='wide', cab=-.24, hips=1.055, fend=1.03, rf=.345, rr=.355, wf=.27, wr=.32, ex=[Q(.58, .30, (.046, .046)), Q(.46, .30, (.046, .046))], roof=dict(b0=(-.80, .88), b2=(-1.36, .54), b4=(-1.82, .12)))),
        kohle=(4.70, 2.01, 1.29, 2.63, FAST, dict(extra=both(vents(.10, .46, 1.10, 1.36), gill()), z=(1.12, 1.10, 1.02, 1.04, 1.02), head='box', tail='blade', mouth='tall', cab=-.28, hips=1.045, fend=1.05, rf=.345, rr=.355, wf=.295, wr=.33, ex=[Q(.09, .30, (.065, .045))], roof=dict(b0=(-.86, .90), b2=(-1.44, .58), b4=(-1.90, .12)))),
        # glass bubble far forward, four pipes in the middle of the tail
        zefiro=(4.60, 2.04, 1.17, 2.79, MID, dict(extra=louvres(.26, -1.00, -1.72, .06), z=(.86, .98, .86, 1.04, 1.02), head='twin', tail='rounds', mouth='twin', cab=.50, duct=1, tumble=.80, hips=1.04, fend=1.03, rf=.34, rr=.36, wf=.26, wr=.345, ex=[Q(.055, .56, (.045, .045)), Q(.055, .68, (.045, .045))], roof=dict(s3=(.06, .93), b0=(-.80, .88), b2=(-1.50, .50), b4=(-1.98, .12)))),
        fjellrav=(4.61, 2.03, 1.21, 2.70, MID, dict(extra=strakes(2, -.46, .50, .12, .60), z=(.96, .98, .98, 1.02, .98), head='blade', tail='blade', mouth='wide', cab=.48, duct=1, fo=.42, tumble=.96, hips=1.02, rf=.345, rr=.36, wf=.27, wr=.35, ex=[Q(.08, .46, (.075, .05))], roof=dict(s3=(.14, .95), s5=(-.20, 1.), b0=(-.84, .92), b2=(-1.52, .60), b4=(-2.0, .18)))),
        # teardrop between open wheels
        peregrin=(4.50, 1.92, 1.06, 2.50, MID, dict(extra=vents(.16, .50, 1.20, 1.62, .10), z=(.66, .88, .76, 1.06, .90), head='wedge', tail='ell', mouth='low', cab=.44, duct=1, fo=.56, tumble=.74, hips=1.06, fend=1.06, rf=.335, rr=.35, wf=.26, wr=.335, ex=[Q(.10, .50, (.05, .05))], roof=dict(s3=(.04, .94), s5=(-.28, 1.), b0=(-.94, .90), b2=(-1.62, .56), b4=(-2.04, .18)))),
        # a box on tiny wheels
        hako=(3.40, 1.48, 1.89, 2.45, HATCH, dict(extra=no_corner_ducts, z=(1.86, 1.66, 1.30, 1.28, 1.34), lift=.05, head='round', tail='tall', mouth='band', cab=.46, tumble=1.17, rf=.27, rr=.27, wf=.165, wr=.165, ex=[Q(.44, .27, (.034, .034))], roof=dict(s3=(.16, .97), s5=(-.40, 1.), b0=(-1.18, .995), b2=(-1.93, .93), b4=(-2.16, .12)))),
    )
