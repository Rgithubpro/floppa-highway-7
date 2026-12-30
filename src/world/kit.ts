// Builds the static world out of merged pieces, 200 m at a time, in road coordinates. One stretch = one mesh per material.
import * as THREE from 'three/webgpu';
import { abs, attribute, float, floor, fract, fwidth, max, min, mix, positionWorld, select, sin, smoothstep, step, texture, uv, vec2, vec3, normalWorld } from 'three/tsl';
import { hash01 } from '../core/math.ts';
import { breathe } from '../core/slice.ts';
import { uDay, uTime, uDusk } from '../engine/uniforms.ts';
import type { Frame } from '../engine/frame.ts';
import type { Route } from './route.ts';

export const CHUNK = 200;
/** colour, roughness, metalness, glow (0 none, 1..n brightness; negative = blinks slowly) */
export type Mat = [hex: number, rough: number, metal: number, glow?: number];
export const M = {
  concrete: [0x77756f, 0.86, 0] as Mat, dark: [0x3a3a3c, 0.8, 0] as Mat, stone: [0x5b554b, 0.92, 0] as Mat, steel: [0x8b9095, 0.38, 0.9] as Mat, paintSteel: [0x59636a, 0.5, 0.4] as Mat, black: [0x0a0b0d, 0.6, 0] as Mat, tile: [0xb9b4a4, 0.24, 0] as Mat, tileDark: [0x2f3f46, 0.24, 0] as Mat, panel: [0xc9ced2, 0.3, 0.1] as Mat,
  leaf: [0x1c3313, 0.9, 0] as Mat, leaf2: [0x2a4218, 0.9, 0] as Mat, bark: [0x2a2018, 0.95, 0] as Mat, red: [0x8c1612, 0.5, 0.1] as Mat, orange: [0xff7a18, 0.4, 0, 1.6] as Mat, beacon: [0xff1a10, 0.4, 0, -14] as Mat, white: [0xd8d9d6, 0.5, 0] as Mat, green: [0x0a4a30, 0.5, 0] as Mat, glassy: [0x24343a, 0.08, 0.1] as Mat, rubber: [0x111113, 0.9, 0] as Mat,
};
export const lampMat = (c: THREE.Color): Mat => [c.getHex(), 0.4, 0, 22];

const half = THREE.DataUtils.toHalfFloat, paints = new Map<Mat, Uint16Array>(), hue = new THREE.Color();
/** Four half floats a corner. The list already holds half floats, bit for bit: three.js' own Float16BufferAttribute would convert them a second time and turn 1 into 15360. */
const F16 = (globalThis as any).Float16Array, halves = (l: Uint16Array) => new THREE.BufferAttribute(F16 ? new F16(l.buffer, l.byteOffset, l.length) : Float32Array.from(l, THREE.DataUtils.fromHalfFloat), 4);
/** Colour and surface of a material as half floats, worked out once. */
const packed = (m: Mat) => { let p = paints.get(m); if (!p) { hue.set(m[0]); paints.set(m, p = new Uint16Array([half(hue.r), half(hue.g), half(hue.b), half(1), half(m[1]), half(m[2]), half(m[3] ?? 0), half(0)])); } return p; };
/** Collects faces straight into packed vertex data: 32 bytes a corner, plus 16 with texture coordinates. */
export class Builder {
  route: Route; faces = 0; private room = 0; private withUv: boolean; private o = { x: 0, z: 0 };
  private pos!: Float32Array; private nor!: Int8Array; private tone!: Uint16Array; private surf!: Uint16Array; private uvs!: Float32Array; private look!: Uint16Array;
  constructor(route: Route, withUv = false) { this.route = route; this.withUv = withUv; }
  get empty() { return !this.faces; }
  private grow() {
    const n = this.room ? this.room * 2 : 256, wider = <T extends Float32Array | Int8Array | Uint16Array>(old: T | undefined, fresh: T) => { if (old) fresh.set(old as never); return fresh; };
    this.pos = wider(this.pos, new Float32Array(n * 12)); this.nor = wider(this.nor, new Int8Array(n * 16)); this.tone = wider(this.tone, new Uint16Array(n * 16)); this.surf = wider(this.surf, new Uint16Array(n * 16)); if (this.withUv) { this.uvs = wider(this.uvs, new Float32Array(n * 8)); this.look = wider(this.look, new Uint16Array(n * 16)); } this.room = n;
  }
  at(s: number, d: number, y: number): [number, number, number] { this.route.place(s, d, this.o); return [this.o.x, y + this.route.height(s), this.o.z]; }
  /** Four corners in order around the face; the normal follows from them. */
  quad(a: number[], b: number[], c: number[], d: number[], m: Mat, uvRect: [number, number, number, number] = [0, 0, 1, 1], look: number[] = [0, 0, 0, 0]) {
    if (this.faces === this.room) this.grow(); const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = 127 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1), f = this.faces++, P = this.pos, N = this.nor, p = packed(m), X = Math.round(nx * l), Y = Math.round(ny * l), Z = Math.round(nz * l); let i = f * 12;
    P[i++] = a[0]; P[i++] = a[1]; P[i++] = a[2]; P[i++] = b[0]; P[i++] = b[1]; P[i++] = b[2]; P[i++] = c[0]; P[i++] = c[1]; P[i++] = c[2]; P[i++] = d[0]; P[i++] = d[1]; P[i] = d[2];
    for (let k = f * 16, e = k + 16; k < e; k += 4) { N[k] = X; N[k + 1] = Y; N[k + 2] = Z; this.tone[k] = p[0]; this.tone[k + 1] = p[1]; this.tone[k + 2] = p[2]; this.tone[k + 3] = p[3]; this.surf[k] = p[4]; this.surf[k + 1] = p[5]; this.surf[k + 2] = p[6]; }
    if (this.withUv) { const U = this.uvs, [u0, v0, u1, v1] = uvRect; i = f * 8; U[i] = u0; U[i + 1] = v0; U[i + 2] = u1; U[i + 3] = v0; U[i + 4] = u1; U[i + 5] = v1; U[i + 6] = u0; U[i + 7] = v1; const q0 = half(look[0]), q1 = half(look[1]), q2 = half(look[2]), q3 = half(look[3]); for (let k = f * 16, e = k + 16; k < e; k += 4) { this.look[k] = q0; this.look[k + 1] = q1; this.look[k + 2] = q2; this.look[k + 3] = q3; } }
  }
  /** Pull a cross-section [d, y] along the road. */
  sweep(profile: [number, number][], s0: number, s1: number, m: Mat, step = 10) {
    const n = Math.max(1, Math.round((s1 - s0) / step)); for (let i = 0; i < n; i++) { const a = s0 + (s1 - s0) * i / n, b = s0 + (s1 - s0) * (i + 1) / n; for (let j = 0; j + 1 < profile.length; j++) { const p = profile[j], q = profile[j + 1]; this.quad(this.at(a, p[0], p[1]), this.at(b, p[0], p[1]), this.at(b, q[0], q[1]), this.at(a, q[0], q[1]), m); } }
  }
  /** A block standing on the road grid: centre s, d; from y0 to y1; size across (w) and along (l). `sides` leaves out hidden faces. */
  box(s: number, d: number, y0: number, y1: number, w: number, l: number, m: Mat, top = true) {
    const p = (ds: number, dd: number, y: number) => this.at(s + ds * l / 2, d + dd * w / 2, y), a = [p(-1, -1, y0), p(1, -1, y0), p(1, 1, y0), p(-1, 1, y0)], b = [p(-1, -1, y1), p(1, -1, y1), p(1, 1, y1), p(-1, 1, y1)]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(a[i], a[j], b[j], b[i], m); } if (top) { this.quad(b[0], b[1], b[2], b[3], m); this.quad(a[3], a[2], a[1], a[0], m); }
  }
  /** A round bar between two points given as [s, d, y]. */
  bar(a: [number, number, number], b: [number, number, number], r: number, m: Mat, n = 5) { this.rod(new THREE.Vector3(...this.at(...a)), new THREE.Vector3(...this.at(...b)), r, m, n); }
  rod(A: THREE.Vector3, B: THREE.Vector3, r: number, m: Mat, n = 5) { const f = B.clone().sub(A).normalize(), x = new THREE.Vector3(Math.abs(f.y) > 0.9 ? 1 : 0, Math.abs(f.y) > 0.9 ? 0 : 1, 0).cross(f).normalize(), y = f.clone().cross(x), at = (P: THREE.Vector3, i: number) => { const t = i / n * Math.PI * 2; return P.clone().addScaledVector(x, Math.cos(t) * r).addScaledVector(y, Math.sin(t) * r).toArray(); }; for (let i = 0; i < n; i++) this.quad(at(A, i), at(A, i + 1), at(B, i + 1), at(B, i), m); }
  /** A leafy clump. */
  blob(s: number, d: number, y: number, r: number, m: Mat, seed: number, flat = 0.8) { const g = new THREE.IcosahedronGeometry(1, 1), P = g.attributes.position, [cx, cy, cz] = this.at(s, d, y), v = (i: number) => { const x = P.getX(i), yy = P.getY(i), z = P.getZ(i), k = r * (0.78 + 0.44 * hash01(Math.round(x * 50) + seed, Math.round(yy * 50), Math.round(z * 50))); return [cx + x * k, cy + yy * k * flat, cz + z * k]; }; for (let i = 0; i < P.count; i += 3) { const a = v(i), b = v(i + 1), c = v(i + 2); this.quad(a, b, c, c, m); } }
  /** The finished shape. The working memory is let go, and the copy on this side goes too once the graphics card has it. */
  geometry() {
    const g = new THREE.BufferGeometry(), v = this.faces * 4, set = (n: string, a: THREE.BufferAttribute) => { g.setAttribute(n, a); };
    set('position', new THREE.BufferAttribute(this.pos.slice(0, v * 3), 3)); set('normal', new THREE.BufferAttribute(this.nor.slice(0, v * 4), 4, true)); set('tone', halves(this.tone.slice(0, v * 4))); set('surf', halves(this.surf.slice(0, v * 4))); if (this.withUv) { set('uv', new THREE.BufferAttribute(this.uvs.slice(0, v * 2), 2)); set('look', halves(this.look.slice(0, v * 4))); }
    const x = v > 65535 ? new Uint32Array(this.faces * 6) : new Uint16Array(this.faces * 6); for (let f = 0, i = 0, k = 0; f < this.faces; f++, k += 4) { x[i++] = k; x[i++] = k + 1; x[i++] = k + 2; x[i++] = k; x[i++] = k + 2; x[i++] = k + 3; } g.setIndex(new THREE.BufferAttribute(x, 1)); g.computeBoundingSphere(); this.pos = this.nor = this.tone = this.surf = this.uvs = this.look = null!; this.room = 0; return g;
  }
}

const surf: any = attribute('surf', 'vec4').xyz, tone: any = attribute('tone', 'vec4').xyz, worldNoise = (p: any) => sin(p.x.mul(0.7)).mul(sin(p.z.mul(0.9).add(p.y))).mul(0.5).add(0.5);
/** Plain solids: concrete, steel, plants, lamps. Dirt and streaks keep large faces from looking flat. */
export function solidMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), p: any = positionWorld, streak = worldNoise(p.mul(1.7)).mul(worldNoise(p.mul(0.31))).mul(0.35).add(0.75), glow = surf.z, slow = sin((uTime as any).mul(1.6)).mul(0.5).add(0.5).smoothstep(0.2, 0.8);
  m.colorNode = tone.mul(streak); m.roughnessNode = surf.x; m.metalnessNode = surf.y; m.emissiveNode = tone.mul(max(glow, 0).add(max(glow.negate(), 0).mul(slow))).mul((uDay as any).mul(-0.96).add(1)); return m;
}
/** Signs and billboards from the baked atlas. look.x = brightness. */
export function signMaterial(atlas: THREE.Texture) { const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.45 }), t: any = texture(atlas), l: any = attribute('look', 'vec4'); m.colorNode = t.rgb.mul(0.7); m.emissiveNode = t.rgb.mul(l.x).mul((uDusk as any).mul(-0.3).add(1)).mul((uDay as any).mul(-0.86).add(1)); return m; }
/** Buildings: window grids with rooms that are lit or dark. uv in metres; look = seed, style, share of lit rooms, wall tone. */
export function facadeMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), l: any = attribute('look', 'vec4'), q: any = uv(), seed: any = floor(l.x.mul(256).add(0.5)).div(256), style = l.y, h = (v: any) => fract(sin(v.dot(vec2(127.1, 311.7)).add(seed.mul(74.7))).mul(43758.5453));
  const cell: any = select(style.lessThan(0.5), vec2(2.3, 2.9), select(style.lessThan(1.5), vec2(1.5, 3.5), vec2(3.6, 3.1))), g = q.div(cell), id: any = floor(g), f: any = fract(g), w = max(fwidth(g.x), fwidth(g.y)), blur = smoothstep(0.35, 1.1, w);
  const frame: any = select(style.lessThan(0.5), vec2(0.24, 0.26), select(style.lessThan(1.5), vec2(0.05, 0.10), vec2(0.10, 0.30))), soft = max(w, 0.015), inX = smoothstep(frame.x.sub(soft), frame.x.add(soft), f.x).mul(smoothstep(frame.x.sub(soft), frame.x.add(soft), f.x.oneMinus())), inY = smoothstep(frame.y.sub(soft), frame.y.add(soft), f.y).mul(smoothstep(0.1, float(0.1).add(soft), f.y.oneMinus()));
  const win = inX.mul(inY).toVar(), room = h(id), floorLit = step(0.82, h(vec2(id.y, 3.3))).mul(style.greaterThan(0.5).select(1, 0)), lit = max(step(room, l.z.mul(0.62)), floorLit).mul(h(id.add(41)).mul(0.75).add(0.25)).toVar(), tint = h(id.add(17.3)), area = frame.x.mul(2).oneMinus().mul(frame.y.add(0.1).oneMinus());
  const warm = mix(vec3(1, 0.62, 0.28), vec3(1, 0.86, 0.62), tint), cool = mix(vec3(0.75, 0.88, 1), vec3(1, 0.95, 0.85), tint), light = select(style.greaterThan(0.5).and(style.lessThan(1.5)), cool, warm), shape = smoothstep(0.0, 0.6, f.y).mul(0.6).add(0.4).mul(h(vec2(id.x.mul(3).add(floor(f.x.mul(3))), id.y)).mul(0.5).add(0.5));
  const ground = smoothstep(4.4, 4.2, q.y).mul(l.w.greaterThan(-0.5).select(1, 0)), shop = ground.mul(step(0.35, h(vec2(floor(q.x.div(6)), 9)))), glowNear = win.mul(lit).mul(shape), glowFar = l.z.mul(area).mul(0.24), glow = mix(glowNear, glowFar, blur);
  const day: any = uDay, wall0 = tone.mul(worldNoise((positionWorld as any).mul(0.4)).mul(0.25).add(0.8)), wall = wall0.mul(smoothstep(0.02, 0.05, fract(q.y.div(cell.y)).sub(0.01).abs()).mul(0.22).add(0.78));
  // By day a window shows the sky, a curtain or a dark room; a shop shows its window display between thin posts.
  const curtain = step(0.62, h(id.add(5.1))), pane = mix(mix(vec3(0.02, 0.025, 0.03), mix(vec3(0.075, 0.105, 0.135), vec3(0.16, 0.21, 0.26), f.y), day), mix(vec3(0.05), vec3(0.4, 0.38, 0.34), day), curtain.mul(day).mul(smoothstep(0.35, 0.4, abs(f.x.sub(0.5)).mul(1.6).add(h(id.add(8)).mul(0.5))))), bay = fract(q.x.div(1.5)), posts = max(smoothstep(0.035, 0.02, min(bay, bay.oneMinus())), max(smoothstep(0.42, 0.36, q.y), smoothstep(3.05, 3.12, q.y))), goods = h(vec2(floor(q.x.div(0.5)), floor(q.y.div(0.55)))), front: any = mix(mix(vec3(0.03, 0.036, 0.042), mix(vec3(0.24, 0.17, 0.12), vec3(0.17, 0.24, 0.27), h(vec2(floor(q.x.div(0.5)), 4))).mul(goods), smoothstep(1.9, 1.5, q.y).mul(0.75)), vec3(0.13, 0.125, 0.12), posts), store = smoothstep(4.4, 4.2, q.y).mul(l.w.greaterThan(-0.5).select(1, 0)).mul(step(0.12, fract(q.x.div(6)))).mul(step(q.y, 3.3));
  m.colorNode = mix(mix(wall, pane, win.mul(blur.oneMinus())), front, store.mul(blur.oneMinus())); m.roughnessNode = mix(surf.x, float(0.08), max(win, store.mul(posts.oneMinus())).mul(blur.oneMinus())); m.metalnessNode = float(0);
  m.emissiveNode = light.mul(glow).mul(1.05).mul((uDusk as any).mul(-0.35).add(1)).mul((uDay as any).mul(-0.97).add(1)).add(mix(vec3(1, 0.7, 0.4), vec3(0.9, 0.95, 1), h(vec2(floor(q.x.div(6)), 2))).mul(shop).mul(posts.oneMinus()).mul(goods.mul(0.75).add(0.4)).mul(1.15).mul(step(0.12, fract(q.x.div(6)))).mul((uDay as any).mul(-0.85).add(1))).mul(abs((normalWorld as any).y).lessThan(0.5).select(1, 0)); return m;
}

/** Keeps the right stretches visible and builds them shortly before they are needed. */
export class Chunks {
  private made = new Map<number, THREE.Mesh[]>(); private count: number; private build: (i: number, s0: number, s1: number) => [Builder, THREE.Material, number?][]; private parent: THREE.Object3D; private route: Route; private range: number;
  constructor(parent: THREE.Object3D, route: Route, range: number, build: (i: number, s0: number, s1: number) => [Builder, THREE.Material, number?][]) { this.parent = parent; this.route = route; this.range = range; this.build = build; this.count = Math.ceil(route.length / CHUNK); }
  private make(i: number) { const L = this.route.length, list = this.build(i, i * CHUNK, Math.min(L, (i + 1) * CHUNK)).filter(([b]) => !b.empty).map(([b, m, layer]) => { const x = new THREE.Mesh(b.geometry(), m); x.receiveShadow = true; x.matrixAutoUpdate = false; if (layer) x.layers.set(layer); this.parent.add(x); return x; }); this.made.set(i, list); return list; }
  async all(progress: (p: number) => void) { for (let i = 0; i < this.count; i++) { this.make(i); const w = breathe(); if (w) { progress(i / this.count); await w; } } }
  update(f: Frame) { if (f.roam) { for (const [, list] of this.made) for (const m of list) { const c = m.geometry.boundingSphere!; m.visible = Math.hypot(c.center.x - f.x, c.center.z - f.z) < this.range * 1.35 + c.radius; } return; } const L = this.route.length, at = ((f.s % L) + L) % L; for (const [i, list] of this.made) { let d = i * CHUNK - at; if (d < -L / 2) d += L; if (d > L / 2) d -= L; const on = d > -CHUNK - 90 && d < this.range; for (const m of list) m.visible = on; } }
  dispose() { for (const l of this.made.values()) for (const m of l) { m.removeFromParent(); m.geometry.dispose(); } this.made.clear(); }
}
