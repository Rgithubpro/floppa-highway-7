// The two roads. Each is a closed loop, flat, described in "road space":
//   s = metres along the centre line (keeps growing lap after lap), d = metres to the right of the centre line.
// World space is three.js: heading 0 looks along -Z and grows clockwise, so forward = (sin h, 0, -cos h), right = (cos h, 0, sin h),
// and an object that faces -Z needs rotation.y = -h.
import { clamp, lerp, mod, wrapAngle } from '../core/math.ts';
import type { MapId, Section } from '../core/types.ts';

export interface RoutePoint { x: number; z: number; heading: number; curvature: number }
const STEP = 2;

export class Route {
  readonly id: MapId; readonly name: string; readonly lanes: number; readonly laneWidth: number;
  readonly shoulder: number;
  /** Distance from the centre line to the solid edge line, and to the barrier. */
  readonly edge: number; readonly wall: number;
  /** Centre of the opposite carriageway: traffic keeps left, so it lies to the right, behind the median. */
  readonly oncoming: number; readonly median = 1.2;
  readonly length: number; readonly sections: Section[];
  /** One lamp post every `lampSpacing` metres, standing on the median and lighting both sides. */
  readonly lampSpacing = 40; readonly lampHeight = 9.5;
  private xs: Float64Array; private zs: Float64Array; private hs: Float64Array; private ks: Float64Array; private ys: Float64Array | null = null; private tilt: Float64Array | null = null; private n: number;
  readonly closed: boolean;
  /** Stretches where the left barrier is open, for slip roads. */
  exits: { from: number; to: number }[] = [];
  /** Set by the region: true where the city must leave room. */
  keepOff: ((x: number, z: number, radius: number) => boolean) | null = null;

  constructor(def: { id: MapId; name: string; lanes: number; laneWidth: number; points: [number, number][]; sections: (Omit<Section, 'from' | 'to'> & { until: number })[]; line?: { xs: number[]; ys: number[]; zs: number[]; /** How much bends lean inwards: 0 = flat. */ bank?: number }; shoulder?: number }) {
    this.id = def.id; this.name = def.name; this.lanes = def.lanes; this.laneWidth = def.laneWidth;
    this.closed = !def.line; this.shoulder = def.shoulder ?? 2.6; this.edge = def.lanes * def.laneWidth / 2; this.wall = this.edge + this.shoulder;
    this.oncoming = this.wall * 2 + this.median;
    if (def.line) { // An open road, already laid out in steps of 2 m and with a height.
      const { xs, ys, zs } = def.line, n = this.n = xs.length; this.xs = Float64Array.from(xs); this.zs = Float64Array.from(zs); this.ys = Float64Array.from(ys); this.hs = new Float64Array(n); this.ks = new Float64Array(n); this.length = (n - 1) * STEP;
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); this.hs[i] = Math.atan2(xs[b] - xs[a], -(zs[b] - zs[a])); }
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3); this.ks[i] = wrapAngle(this.hs[b] - this.hs[a]) / ((b - a) * STEP); }
      if (def.line.bank) { const k = def.line.bank, t = new Float64Array(n); for (let i = 0; i < n; i++) { let v = 0, c = 0; for (let j = Math.max(0, i - 12); j <= Math.min(n - 1, i + 12); j++) { v += clamp(-this.ks[j] * 3.4 * k, -0.06 * k, 0.06 * k); c++; } t[i] = v / c * clamp((Math.min(i, n - 1 - i) - 20) / 40); } this.tilt = t; }
      this.sections = [{ name: def.sections[0].name, kind: def.sections[0].kind, city: def.sections[0].city, lamp: def.sections[0].lamp, from: 0, to: this.length }]; return;
    }
    // A closed uniform cubic B-spline has continuous curvature, so the steering never jumps.
    const P = def.points, m = P.length, dense: [number, number][] = [], per = 400;
    for (let i = 0; i < m; i++) {
      const [a, b, c, d] = [P[(i + m - 1) % m], P[i], P[(i + 1) % m], P[(i + 2) % m]];
      for (let j = 0; j < per; j++) {
        const t = j / per, t2 = t * t, t3 = t2 * t, w = [(1 - t) ** 3 / 6, (3 * t3 - 6 * t2 + 4) / 6, (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6];
        dense.push([w[0] * a[0] + w[1] * b[0] + w[2] * c[0] + w[3] * d[0], w[0] * a[1] + w[1] * b[1] + w[2] * c[1] + w[3] * d[1]]);
      }
    }
    const acc = [0];
    for (let i = 1; i <= dense.length; i++) { const p = dense[i - 1], q = dense[i % dense.length]; acc.push(acc[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
    const total = acc[dense.length], n = this.n = Math.round(total / STEP), real = total / n;
    this.xs = new Float64Array(n); this.zs = new Float64Array(n); this.hs = new Float64Array(n); this.ks = new Float64Array(n);
    for (let i = 0, j = 0; i < n; i++) {
      const s = i * real; while (acc[j + 1] < s) j++;
      const t = (s - acc[j]) / (acc[j + 1] - acc[j]), p = dense[j], q = dense[(j + 1) % dense.length];
      this.xs[i] = lerp(p[0], q[0], t); this.zs[i] = lerp(p[1], q[1], t);
    }
    // Real sample spacing differs from STEP by less than a millimetre per metre; scale the loop so it is exactly STEP.
    const k = STEP / real; for (let i = 0; i < n; i++) { this.xs[i] *= k; this.zs[i] *= k; }
    this.length = n * STEP;
    for (let i = 0; i < n; i++) { const a = (i + n - 1) % n, b = (i + 1) % n; this.hs[i] = Math.atan2(this.xs[b] - this.xs[a], -(this.zs[b] - this.zs[a])); }
    for (let i = 0; i < n; i++) { const a = (i + n - 3) % n, b = (i + 3) % n; this.ks[i] = wrapAngle(this.hs[b] - this.hs[a]) / (6 * STEP); }
    let from = 0;
    this.sections = def.sections.map(({ until, ...rest }) => { const s = { ...rest, from, to: until >= 1 ? this.length : Math.round(until * this.length / 100) * 100 }; from = s.to; return s; });
  }

  at(s: number, out: RoutePoint = { x: 0, z: 0, heading: 0, curvature: 0 }): RoutePoint {
    const u = this.along(s) / STEP, i = Math.floor(u) % this.n, j = this.closed ? (i + 1) % this.n : Math.min(i + 1, this.n - 1), t = u - Math.floor(u);
    out.x = lerp(this.xs[i], this.xs[j], t); out.z = lerp(this.zs[i], this.zs[j], t);
    out.heading = this.hs[i] + wrapAngle(this.hs[j] - this.hs[i]) * t; out.curvature = lerp(this.ks[i], this.ks[j], t);
    return out;
  }
  /** Any s to one that exists: round again on a loop, held at the ends of an open road. */
  along(s: number) { return this.closed ? mod(s, this.length) : clamp(s, 0, this.length - 0.001); }
  curvature(s: number) { const u = this.along(s) / STEP, i = Math.floor(u) % this.n; return lerp(this.ks[i], this.ks[this.closed ? (i + 1) % this.n : Math.min(i + 1, this.n - 1)], u - Math.floor(u)); }
  /** Height of the road surface, `d` metres beside the centre line: bends lean inwards, the verge is level again. The big loops are flat. */
  height(s: number, d = 0) { const y = this.ys; if (!y) return 0; const u = this.along(s) / STEP, i = Math.floor(u), j = Math.min(i + 1, this.n - 1), h = lerp(y[i], y[j], u - i); return d && this.tilt ? h + this.lean(s) * this.reach(d) : h; }
  /** Sideways slope: metres up per metre to the right. */
  lean(s: number) { const t = this.tilt; if (!t) return 0; const u = this.along(s) / STEP, i = Math.floor(u); return lerp(t[i], t[Math.min(i + 1, this.n - 1)], u - i); }
  private reach(d: number) { const a = Math.abs(d), h = this.edge + 0.5; return a < h ? d : Math.sign(d) * h * Math.max(0, 1 - (a - h) / 3); }
  open(s: number) { const u = this.along(s); return this.exits.some(e => u > e.from && u < e.to); }
  /** Road space to world space. Returns the road heading there. */
  place(s: number, d: number, out: { x: number; z: number }): number {
    const p = this.at(s, scratch); out.x = p.x + Math.cos(p.heading) * d; out.z = p.z + Math.sin(p.heading) * d; return p.heading;
  }
  laneCenter(lane: number) { return (lane - (this.lanes - 1) / 2) * this.laneWidth; }
  nearestLane(d: number) { return clamp(Math.floor(d / this.laneWidth + this.lanes / 2), 0, this.lanes - 1); }
  sectionAt(s: number): Section { const u = this.along(s); for (const x of this.sections) if (u < x.to) return x; return this.sections[0]; }
  /** 0 outside, 1 deep inside a tunnel, with a soft change of `soft` metres at the portals. */
  tunnel(s: number, soft = 25): number {
    const u = this.along(s); let v = 0;
    for (const x of this.sections) if (x.kind === 'tunnel') v = Math.max(v, Math.min(clamp((u - x.from) / soft + 0.5), clamp((x.to - u) / soft + 0.5)));
    return v;
  }
}
const scratch: RoutePoint = { x: 0, z: 0, heading: 0, curvature: 0 };

/** Points around a big circle, pushed in and out to make bends. */
const ring = (radius: number, offsets: number[]): [number, number][] =>
  offsets.map((o, i) => { const a = i / offsets.length * Math.PI * 2; return [Math.sin(a) * (radius + o), -Math.cos(a) * (radius + o)]; });

const loop = (id: MapId, name: string) => new Route({
    id, name, lanes: 5, laneWidth: 3.6,
    points: ring(1850, [0, 130, -90, 60, 190, -40, -160, 40, 170, 20, -130, 70, 150, -70, -120, 90, 180, -30, -140, 60]),
    sections: [
      { until: 0.20, name: 'HARBOUR EXPRESSWAY', kind: 'viaduct', city: 'harbour', lamp: 'sodium' },
      { until: 0.40, name: 'LANTERN HEIGHTS', kind: 'viaduct', city: 'lowrise', lamp: 'warm' },
      { until: 0.52, name: 'KUROGANE TUNNEL', kind: 'tunnel', city: 'none', lamp: 'led' },
      { until: 0.72, name: 'NEON DISTRICT', kind: 'viaduct', city: 'neon', lamp: 'led' },
      { until: 0.84, name: 'OLD TOWN CUT', kind: 'trench', city: 'oldtown', lamp: 'warm' },
      { until: 1, name: 'SKYLINE BEND', kind: 'viaduct', city: 'tower', lamp: 'led' },
    ],
  });
const build: Record<MapId, () => Route> = {
  loop: () => loop('loop', 'NIGHT LOOP'), region: () => loop('region', 'RING EXPRESSWAY'),
  bay: () => new Route({
    id: 'bay', name: 'BAYSIDE LINE', lanes: 3, laneWidth: 3.5,
    points: ring(1500, [0, 60, 210, 80, -120, -60, 120, 60, -100, -40, 160, 240, 60, -110, -90, 40]),
    sections: [
      { until: 0.22, name: 'BATTERY QUAY', kind: 'surface', city: 'waterfront', lamp: 'warm' },
      { until: 0.42, name: 'SUSPENSION BRIDGE', kind: 'bridge', city: 'none', lamp: 'led' },
      { until: 0.64, name: 'CONTAINER ISLAND', kind: 'viaduct', city: 'harbour', lamp: 'sodium' },
      { until: 0.74, name: 'SEABED TUNNEL', kind: 'tunnel', city: 'none', lamp: 'led' },
      { until: 1, name: 'FERRIS MILE', kind: 'surface', city: 'waterfront', lamp: 'warm' },
    ],
  }),
};
const cache = new Map<MapId, Route>();
export const getRoute = (id: MapId): Route => { let r = cache.get(id); if (!r) cache.set(id, r = build[id]()); return r; };
