// All street lamps and tunnel lights of the whole road as ONE light. Add `new StreetLights()` to a scene and every lit
// material in it is lit by the lamps next to it, for as far as you can see, and shows their reflection gliding over it.
// It works because the lamps stand in a fixed rhythm: the shader turns a world position into road coordinates (s, d)
// and knows where the nearest lamps are. No light pool, nothing pops in, the cost doesn't depend on the number of lamps.
//
// Where the lamps are (build the visible posts at exactly these places):
//   outer row   s = 40k       head at d = -(wall - 1.9)               post behind the left barrier, arm over the road
//   median row  s = 40k + 20  heads at d = lampD -+ 2.1               one post on the median, two arms
//   The other carriageway is the mirror image around the median (lampD = wall + median / 2).
//   heads hang at y = lampHeight. In a tunnel: two rows of fixtures at d = -+0.58 * edge, y = TUNNEL_LIGHT_Y, 5 m long, every 8 m.
import * as THREE from 'three/webgpu';
import { Fn, abs, exp, float, fract, max, mix, positionWorld, renderGroup, select, sign, smoothstep, uniform, vec2, vec3, vec4, cameraViewMatrix } from 'three/tsl';
import { mod } from '../core/math.ts';
import type { Section } from '../core/types.ts';
import type { Frame } from './frame.ts';

export const TUNNEL_LIGHT_Y = 5.7; export const TUNNEL_LIGHT_STEP = 8; export const TUNNEL_LIGHT_LENGTH = 5;
export const LAMP_COLORS: Record<Section['lamp'], THREE.Color> = { sodium: new THREE.Color(1, 0.56, 0.2), warm: new THREE.Color(1, 0.76, 0.48), led: new THREE.Color(0.82, 0.92, 1) };
export const TUNNEL_COLOR = new THREE.Color(1, 0.86, 0.66);
const u = <T>(v: T): any => uniform(v as any).setGroup(renderGroup);
/** Shared with every shader that wants to know where it is on the road. */
export const field = {
  origin: u(new THREE.Vector2()), forward: u(new THREE.Vector2(0, -1)), bend: u(new THREE.Vector2()),       // the road at the player: point, direction, curvature and how it changes
  phase: u(0),                                    // player s modulo 40 m
  wall: u(11.6), edge: u(9), lampD: u(12.2), height: u(9.5),
  cuts: u(new THREE.Vector2(-1e5, 1e5)),          // start and end of the current section, relative to the player
  lampPrev: u(new THREE.Vector4()), lampHere: u(new THREE.Vector4()), lampNext: u(new THREE.Vector4()),      // colour, and 1 in w for a tunnel
  base: u(0),                                     // height of the road
  power: u(1),                                    // brightness of all lamps
};
const point = { x: 0, z: 0, heading: 0, curvature: 0 }, box = { x: 0, z: 0 };
export function updateLightField(f: Frame) {
  const r = f.route, p = r.at(f.s, point); r.place(f.s, 0, box);
  field.origin.value.set(box.x, box.z); field.forward.value.set(Math.sin(p.heading), -Math.cos(p.heading));
  field.bend.value.set(p.curvature, (r.curvature(f.s + 90) - r.curvature(f.s - 30)) / 120); field.phase.value = mod(f.s, r.lampSpacing);
  field.wall.value = r.wall; field.edge.value = r.edge; field.lampD.value = r.wall + r.median / 2; field.height.value = r.lampHeight; field.base.value = f.y; field.power.value = f.lamps ? 1 : 0; if (!r.closed) { field.lampD.value = 0; field.height.value = 7; }
  const here = r.sectionAt(f.s), i = r.sections.indexOf(here), n = r.sections.length, at = mod(f.s, r.length), set = (v: any, s: Section) => { const c = s.kind === 'tunnel' ? TUNNEL_COLOR : LAMP_COLORS[s.lamp]; const k = s.kind === 'tunnel' ? 1 : (r.closed ? 1 : 0.42) * Math.max(0, 1 - f.day * 1.15); v.value.set(c.r * k, c.g * k, c.b * k, s.kind === 'tunnel' ? 1 : 0); };
  field.cuts.value.set(here.from - at, here.to - at); set(field.lampPrev, r.sections[(i + n - 1) % n]); set(field.lampHere, here); set(field.lampNext, r.sections[(i + 1) % n]);
}

/** World position to road coordinates: x = metres ahead of the player along the road, y = metres right of the centre line. Good to about 300 m. */
export const roadCoord: any = Fn(([p]: any) => {
  const to = p.xz.sub(field.origin), z = to.dot(field.forward), x = to.dot(vec2(field.forward.y.negate(), field.forward.x)), k = field.bend.x, k1 = field.bend.y, z2 = z.mul(z);
  const off = x.sub(z2.mul(k).mul(0.5)).sub(z2.mul(z).mul(k1).div(6)), turn = z.mul(k).add(z2.mul(k1).mul(0.5));
  return vec2(z.add(off.mul(turn)).add(z2.mul(z).mul(k).mul(k).div(6)), off.mul(turn.mul(turn).mul(0.5).oneMinus()));
});
/** Direction of the road at a road coordinate, as a flat world vector (x, z). */
const roadForward: any = Fn(([s]: any) => { const a = s.mul(field.bend.x).add(s.mul(s).mul(field.bend.y).mul(0.5)), f = field.forward; return vec2(f.x.sub(f.y.mul(a)), f.y.add(f.x.mul(a))).normalize(); });
/** Lamp colour (rgb) and tunnel (w, 0..1) at a road coordinate. */
export const lampAt: any = Fn(([s]: any) => mix(mix(field.lampPrev, field.lampHere, smoothstep(field.cuts.x.sub(3), field.cuts.x.add(3), s)), field.lampNext, smoothstep(field.cuts.y.sub(3), field.cuts.y.add(3), s)));

const nearest = (s: any, offset: any, step: any) => fract(s.add(field.phase).add(offset).div(step)).mul(step);      // metres past the previous one
/** What a mirror at this place would see of the lamps, in linear radiance. For paint, glass and anything glossy. */
export const lampReflection: any = Fn(([p, dir, rough]: any) => {
  const up = max(dir.y, 0.03), seen = smoothstep(0.03, 0.12, dir.y), here = roadCoord(p), inside = lampAt(here.x).w, ceiling = mix(field.height, float(TUNNEL_LIGHT_Y), inside), t = max(ceiling.add(field.base).sub(p.y), 0).div(up), q = roadCoord(p.add(dir.mul(t))), lamp = lampAt(q.x);
  const spread = t.mul(rough.mul(rough).mul(1.1).add(0.006)), side = abs(q.y.sub(field.lampD)), long = spread.div(up.sqrt());
  const spot = (ds: any, dd: any, a0: any, b0: any) => { const a = a0.mul(a0).add(long.mul(long)).sqrt(), b = b0.mul(b0).add(spread.mul(spread)).sqrt(); return exp(ds.mul(ds).div(a.mul(a)).add(dd.mul(dd).div(b.mul(b))).negate()).mul(a0.mul(b0).div(a.mul(b))); };
  const outer = nearest(q.x, 20, 40).sub(20), inner = nearest(q.x, 0, 40).sub(20), headOuter = field.lampD.add(field.wall).sub(1.9), lamps = spot(outer, side.sub(headOuter), float(0.55), float(0.2)).add(spot(inner, side.sub(2.1), float(0.55), float(0.2))).mul(60);
  const along = abs(nearest(q.x, 0, float(TUNNEL_LIGHT_STEP)).sub(TUNNEL_LIGHT_STEP / 2)), half = float(TUNNEL_LIGHT_LENGTH / 2), soft = long.add(0.1), bar = smoothstep(half.add(soft), max(half.sub(soft), 0), along), mid = abs(abs(q.y).sub(field.edge.mul(0.58))), w = float(0.16).mul(0.16).add(spread.mul(spread)).sqrt();
  const tubes = bar.mul(exp(mid.mul(mid).div(w.mul(w)).negate())).mul(float(0.16).div(w)).mul(16);
  return lamp.rgb.mul(mix(lamps, tubes, lamp.w)).mul(seen).mul(field.power);
});

export class StreetLights extends THREE.Light { constructor() { super(0xffffff, 1); } }
class StreetLightsNode extends THREE.AnalyticLightNode<StreetLights> {
  static get type() { return 'StreetLightsNode'; }
  setup(builder: any): any {
    const p = builder.context.positionWorld ?? positionWorld, road = roadCoord(p).toVar(), lamp = lampAt(road.x).toVar(), inside = lamp.w, along = roadForward(road.x).toVar(), right = vec2(along.y.negate(), along.x), power = field.power;
    const mirror = sign(field.lampD.sub(road.y)), side = abs(road.y.sub(field.lampD));                     // both carriageways, folded onto one
    const slots: [any, any, any][] = [];                                                                   // metres ahead, metres to the outside (folded), is it the median row
    const o = nearest(road.x, 0, 40), i = nearest(road.x, 20, 40), headOuter = field.lampD.add(field.wall).sub(1.9);
    slots.push([o.negate(), headOuter.sub(side), 0], [o.negate().add(40), headOuter.sub(side), 0], [i.negate(), float(2.1).sub(side), 1], [i.negate().add(40), float(2.1).sub(side), 1]);
    slots.forEach(([ds, dd], n) => {
      // Outside: a lamp head. Inside a tunnel the first two slots become the two rows of ceiling lights, the others go dark.
      const row = n < 2 ? select(inside.greaterThan(0.5), float(n ? 1 : -1).mul(field.edge.mul(0.58)).sub(road.y), dd.mul(mirror).negate()) : dd.mul(mirror).negate();
      const s = n < 2 ? select(inside.greaterThan(0.5), float(0), ds) : ds, h = mix(field.height, float(TUNNEL_LIGHT_Y), inside).add(field.base).sub(p.y);
      const v = vec3(along.x.mul(s).add(right.x.mul(row)), h, along.y.mul(s).add(right.y.mul(row))).toVar(), d2 = v.dot(v).add(0.05).toVar(), dist = d2.sqrt(), l = v.div(dist).toVar(), down = l.y.clamp();
      const far = smoothstep(42, 18, dist), bulb = far.mul(down.mul(down.oneMinus().mul(0.9).add(0.35))).mul(620).div(d2);
      const pulse = abs(nearest(road.x, 0, float(TUNNEL_LIGHT_STEP)).sub(TUNNEL_LIGHT_STEP / 2)).div(TUNNEL_LIGHT_STEP / 2), tube = n < 2 ? pulse.mul(-0.35).add(1.1).mul(down.mul(0.8).add(0.2)).mul(17).div(max(dist, 0.5)) : float(0);
      builder.lightsNode.setupDirectLight(builder, this, { lightColor: lamp.rgb.mul(mix(bulb, tube, inside)).mul(power), lightDirection: cameraViewMatrix.mul(vec4(l, 0)).xyz.normalize() });
    });
    if (!builder.material?.userData?.planarMirror) builder.context.lightingModel.indirectRadiance((dir: any, rough: any) => lampReflection(p, dir, rough), builder);
  }
}
StreetLights.registerNode(StreetLightsNode as any);
