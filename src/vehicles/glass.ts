// The windscreen from the driver's seat: drops that gather, run up the glass with speed and bend the lights behind them, and two wipers that leave a clear trail.
import * as THREE from 'three/webgpu';
import { abs, acos, atan, attribute, float, floor, fract, length, max, min, mix, mod, screenUV, sin, smoothstep, step, uniform, vec2, vec3, viewportSharedTexture } from 'three/tsl';
import { clamp } from '../core/math.ts';
import { noVelocity } from '../engine/engine.ts';
import { uDay } from '../engine/uniforms.ts';

const CX = -0.37, HALF = 0.70, TALL = 0.74, FROM = 172 * Math.PI / 180, TURN = 94 * Math.PI / 180, LONG = 0.63, PIVOTS = [0.58, -0.10], SWEEP = 1.05;
/** From the flat pattern of the glass (metres from its bottom centre) to the place in the car, with the eye at the origin. */
const place = (X: number, Y: number, out = new THREE.Vector3()) => { const v = Y / TALL, k = X / 0.735, z0 = 1.235 - 0.17 * k * k, z1 = 0.60 - 0.10 * k * k, y0 = -0.214 - 0.02 * k * k; return out.set(CX + X * (1 - v * 0.10), y0 + (0.37 - y0) * v, -(z0 + (z1 - z0) * v) * 0.985); };
export class Windscreen {
  readonly group = new THREE.Group(); private glass: THREE.Mesh; private blades: THREE.Mesh[] = []; private clock = uniform(0); private every = uniform(SWEEP); private rain = uniform(0); private flow = uniform(0); private t = 0; private amount = 0; private period = SWEEP;
  constructor() {
    const nx = 28, ny = 12, pos: number[] = [], xy: number[] = [], idx: number[] = [], v = new THREE.Vector3(); for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const X = (i / nx * 2 - 1) * HALF, Y = j / ny * TALL; place(X, Y, v); pos.push(v.x, v.y, v.z); xy.push(X, Y); if (i && j) { const a = j * (nx + 1) + i; idx.push(a - 1, a, a - nx - 2, a, a - nx - 1, a - nx - 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('xy', new THREE.Float32BufferAttribute(xy, 2)); g.setIndex(idx); const P: any = attribute('xy', 'vec2'), t: any = this.clock, T: any = this.every, rand = (c: any, k: number): any => fract(sin(c.dot(vec2(127.1 + k, 311.7))).mul(43758.5453));
    // How long ago did a blade wipe this spot? Worked out from the angle, so no picture has to be stored.
    let since: any = float(9); for (const X of PIVOTS) { const q = P.sub(vec2(X, -0.035)), r = length(q), u = float(FROM).sub(atan(q.y, q.x)).div(TURN), pass = acos(float(1).sub(u.clamp().mul(2))).div(Math.PI * 2).mul(SWEEP), ago = min(mod(t.sub(pass), T), mod(t.sub(float(SWEEP).sub(pass)), T)), inside = step(0, u).mul(step(u, 1)).mul(step(0.09, r)).mul(step(r, LONG)); since = min(since, mix(float(9), ago, inside)); }
    const fill = smoothstep(0.02, 2.4, since).mul(this.rain).toVar(), layer = (scale: number, k: number, share: number) => { const q = P.mul(scale), c = floor(q), id = rand(c, k), at = vec2(rand(c, k + 7).mul(0.5).add(0.25), rand(c, k + 13).mul(0.5).add(0.25)), d = fract(q).sub(at), r = rand(c, k + 21).mul(0.16).add(0.10), on = step(id, fill.mul(share)), l = length(d.mul(vec2(1, 0.85))).div(r); return d.div(r).mul(smoothstep(1, 0.75, l)).mul(on); };
    const run = (() => { const q = vec2(P.x.mul(26).add(sin(P.y.mul(19)).mul(0.25)), P.y.mul(3.2).sub(t.mul(float(0.25).add((this.flow as any).mul(2.2))))), c = floor(q), d = fract(q).sub(vec2(0.5, 0.8)), on = step(rand(c, 3), fill.mul(0.34)), tail = smoothstep(0.16, 0.04, abs(d.x)).mul(smoothstep(-0.75, -0.05, d.y)).mul(step(d.y, 0.06)); return vec2(d.x.mul(5), d.y.add(0.3)).mul(tail).mul(on); })();
    const bend: any = layer(58, 1, 0.62).add(layer(31, 2, 0.4)).add(layer(112, 3, 0.55).mul(0.6)).add(run).toVar(), here: any = smoothstep(0.02, 0.2, length(bend)), film = smoothstep(0.35, 0, since).mul(0.05).mul(this.rain), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const behind: any = viewportSharedTexture((screenUV as any).sub(bend.mul(vec2(0.022, -0.032)))).rgb, edge = smoothstep(0.55, 1, length(bend)); m.colorNode = behind.mul(edge.mul(-0.45).add(1.05)).add(vec3(0.010, 0.011, 0.013).mul(here)).add(vec3(0.5, 0.52, 0.55).mul(film).mul((uDay as any).add(0.05))) as any; m.opacityNode = max(here.mul(0.96), film); m.mrtNode = noVelocity();
    this.glass = new THREE.Mesh(g, m); this.glass.frustumCulled = false; this.glass.renderOrder = 9; this.group.add(this.glass); const dark = new THREE.MeshStandardNodeMaterial({ color: 0x08090a, roughness: 0.6 }); for (const _ of PIVOTS) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 1).translate(0, 0, 0.5), dark); b.frustumCulled = false; this.blades.push(b); this.group.add(b); }
  }
  /** `rain` 0..1. In drizzle the wipers pause between two strokes, in heavy rain they never stop. */
  update(dt: number, rain: number, speed: number, tunnel: number) {
    const falling = rain * (1 - tunnel); this.amount = clamp(this.amount + (falling > 0.03 ? falling * 0.55 : -0.16) * dt, 0, Math.max(falling, this.amount > 0.02 ? 0.02 : 0, this.amount - dt * 0.05)); if (falling > 0.03 && this.amount < 0.05) this.amount = 0.05; const on = this.amount > 0.012;
    this.t += dt; const want = falling > 0.55 ? SWEEP * 1.02 : falling > 0.03 ? 3.4 : on ? 4.5 : 1e6; if (this.t % this.period < dt || this.period === 1e6) { this.period = want; this.t = 0; } this.every.value = this.period; this.clock.value = this.t; this.rain.value = this.amount; this.flow.value = clamp(speed / 70); this.glass.visible = on;
    const s = Math.min(this.t % this.period, SWEEP) / SWEEP, a = FROM - TURN * (0.5 - 0.5 * Math.cos(s * Math.PI * 2)), p = new THREE.Vector3(), q = new THREE.Vector3(); PIVOTS.forEach((X, i) => { place(X, -0.03, p); place(X + Math.cos(a) * LONG, -0.03 + Math.sin(a) * LONG, q); const b = this.blades[i]; b.position.copy(p); b.lookAt(q.applyMatrix4(this.group.matrixWorld)); b.scale.z = p.distanceTo(place(X + Math.cos(a) * LONG, -0.03 + Math.sin(a) * LONG, q)); });
  }
}
