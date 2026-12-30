// Country roads: asphalt with worn edges that crumble into gravel, a dirt track, barriers, marker posts, bend signs, slip roads on pillars, poles and wires.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraViewMatrix, float, fract, fwidth, max, mix, positionWorld, sin, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { hash01 } from '../../core/math.ts';
import { uWet } from '../../engine/uniforms.ts';
import { M, type Mat } from '../kit.ts';
import { makeAsphalt } from '../road/index.ts';
import type { Route } from '../route.ts';
import { board } from '../structures/index.ts';
import { STREET, TOWN, TX1, TZ1, landAt, locate, onRing, outside, places, roads } from './net.ts';
import { poles } from './plan.ts';
import { noiseMap } from './terrain.ts';
import type { Tiles } from './tiles.ts';

const inTown = (x: number, z: number, m: number) => x > TOWN.x0 - m && x < TX1 + m && z > TOWN.z0 - m && z < TZ1 + m;
export function roadMesh(ring: Route) {
  const pos: number[] = [], rd: number[] = [], nor: number[] = [], look: number[] = [], idx: number[] = [], o = { x: 0, z: 0 };
  roads.forEach((r, q) => {
    const R = r.route, n = Math.round(R.length / 3), h = r.half, across = [-h - 2.2, -h - 0.35, -h * 0.5, 0, h * 0.5, h + 0.35, h + 2.2], drop = [-0.34, 0, 0.025, 0.035, 0.025, 0, -0.34], kind = r.kind === 'dirt' ? 1 : r.kind === 'ramp' ? 2 : 0; let base = pos.length / 3; const w = across.length;
    for (let i = 0; i <= n; i++) {
      const s = R.length * i / n, y = R.height(s), slope = (R.height(s + 2) - R.height(s - 2)) / 4, a = R.at(s), bend = Math.abs(R.curvature(s)) > 0.0045 ? 1 : 0, end = Math.min(s, R.length - s), up = r.deck && y > STREET + 1.2; const near = end < 60 && !up;
      across.forEach((d, j) => { R.place(s, d, o); let yy = y + (up ? Math.max(drop[j], -0.02) : drop[j]); if (r.deck && Math.abs(outside(o.x, o.z) + 20) < 60 && onRing(o.x, o.z, -1).d > -ring.wall - 0.28) yy -= 0.09; if (inTown(o.x, o.z, TOWN.half + 0.2)) yy -= 0.07; if (near) for (const m of roads) if (m !== r && (m.id === 'pass' || m.id === 'coast' && r.id === 'port')) { const l = locate(o.x, o.z); if (l && l.road === m && Math.abs(l.d) < m.half + 0.25) yy = Math.min(yy, l.y - 0.05); } pos.push(o.x, yy, o.z); rd.push(s, d, h, kind); nor.push(-Math.sin(a.heading) * slope, 1, Math.cos(a.heading) * slope); look.push(bend, up ? 1 : 0, q * 13.7 + 1); });
      if (i < n) for (let j = 0; j < w - 1; j++) { const v = base + i * w + j; idx.push(v, v + 1, v + w, v + 1, v + w + 1, v + w); }
    } base = pos.length / 3;
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('rd', new THREE.Float32BufferAttribute(rd, 4)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('look', new THREE.Float32BufferAttribute(look, 3)); g.setIndex(idx);
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -3 }), q: any = attribute('rd', 'vec4'), l: any = attribute('look', 'vec3'), p: any = (positionWorld as any).xz, T = noiseMap(), A = makeAsphalt(), s = q.x, d = q.y, h = q.z, dirt = step(0.5, q.w).mul(step(q.w, 1.5)), ramp = step(1.5, q.w), ad = abs(d), n1: any = texture(T, p.mul(0.047)), n2: any = texture(T, p.mul(0.21).add(0.3)), n3: any = texture(T, p.mul(1.1)), near: any = texture(A, p.mul(0.62)), wide: any = texture(A, vec2(p.y, p.x.negate()).mul(0.137).add(0.31));
  const lane = h.sub(0.5), track = smoothstep(0.46, 0.12, abs(abs(ad.sub(lane.mul(0.5))).sub(0.74))), aa = max(fwidth(d), 0.004), line = (at: any, w: number) => smoothstep(float(w).add(aa), max(float(w).sub(aa), 0), abs(d.sub(at))), wear = smoothstep(0.16, 0.46, near.z.mul(0.5).add(n2.r.mul(0.55))), bend = l.x, dash = smoothstep(0.02, 0, abs(fract(s.div(10)).sub(0.25)).sub(0.25)), side = max(line(h.sub(0.42), 0.075), line(h.negate().add(0.42), 0.075)), mid = line(float(0), 0.075).mul(ramp.oneMinus());
  const crumble = smoothstep(0.1, 0.42, ad.sub(h).add(n2.g.sub(0.5).mul(0.75)).add(n3.r.sub(0.5).mul(0.3))).mul(l.y.oneMinus()), solidRoad = dirt.oneMinus().mul(crumble.oneMinus());
  const patch = step(0.80, fract(sin(d.sign().mul(3.1).add(s.div(23).floor().mul(9.13)).add(l.z)).mul(4373.5))), tar = wide.w.mul(smoothstep(0.4, 0.75, n1.g)), asphalt = mix(vec3(0.088, 0.086, 0.083), vec3(0.05, 0.05, 0.052), patch).mul(near.z.mul(0.5).add(wide.z.mul(0.25)).add(0.62)).mul(n1.r.mul(0.4).add(0.78)).mul(track.mul(-0.2).add(1)).mul(tar.mul(-0.72).add(1)), white = vec3(0.62, 0.61, 0.57), yellow = vec3(0.62, 0.34, 0.03);
  const gravel = mix(vec3(0.165, 0.152, 0.13), vec3(0.31, 0.295, 0.265), n3.r.mul(0.65).add(near.z.mul(0.4))), rut = smoothstep(0.62, 0.2, abs(ad.sub(1.0))), soil = mix(mix(vec3(0.17, 0.125, 0.08), vec3(0.28, 0.225, 0.155), n3.r.mul(0.6).add(n2.r.mul(0.4))), vec3(0.15, 0.11, 0.075), rut.mul(0.7)), weeds = smoothstep(0.55, 0.8, n2.g.add(rut.mul(-0.5)).add(smoothstep(0.35, 0, ad).mul(0.22)).add(smoothstep(h.sub(0.7), h.add(0.4), ad).mul(0.35))), track2 = mix(soil, vec3(0.085, 0.125, 0.032), weeds), wet: any = uWet;
  let c: any = mix(asphalt, white, side.mul(wear)); c = mix(c, mix(white, yellow, bend), mid.mul(max(bend, dash)).mul(wear)); c = mix(c, gravel, crumble); c = mix(c, track2, dirt); c = c.mul(wet.mul(-0.38).add(1)); const puddle = smoothstep(0.62, 0.8, n1.r.mul(0.7).add(track.mul(0.12)).add(wet.mul(0.2))).mul(smoothstep(0.3, 0.9, wet)).mul(solidRoad);
  m.colorNode = c; m.roughnessNode = mix(mix(float(0.95), mix(float(0.86), float(0.4), wet).add(near.z.mul(0.1)), solidRoad), float(0.07), puddle).sub(tar.mul(solidRoad).mul(0.05)).clamp(0.05, 1); const bump = near.xy.sub(0.5).add(wide.xy.sub(0.5).mul(0.5)).mul(mix(float(1.5), float(0.75), solidRoad)).mul(puddle.oneMinus()), N: any = attribute('normal', 'vec3'); m.normalNode = vec3(N.x.add(bump.x), N.y, N.z.add(bump.y)).normalize().transformDirection(cameraViewMatrix) as any;
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.frustumCulled = false; return mesh;
}

/** Barriers, posts, signs, pillars and wires. */
export function roadside(t: Tiles, ring: Route) {
  const o = { x: 0, z: 0 }, POST: Mat = [0xd9dad6, 0.6, 0], POLE: Mat = [0x8c8a83, 0.85, 0], WIRE: Mat = [0x15161a, 0.7, 0], glow: Mat = [0xff7a18, 0.4, 0, 0.9];
  for (const r of roads) {
    const R = r.route, h = r.half, L = r.rails.length, set = (s: number) => { R.place(s, 0, o); return t.at(o.x, o.z, R); };
    for (let i = 0; i + 4 < L; i += 4) for (const [bit, side] of [[1, -1], [2, 1]] as const) {
      if (!(r.rails[i] & bit)) continue; const s = i * 2, e = Math.min(R.length, s + 8), d = side * (h + 0.5), b = set(s), high = r.deck && R.height(s) > STREET + 1.2;
      if (high) { b.solid.sweep([[d, 0], [d + side * 0.14, 0.28], [d + side * 0.26, 0.95], [d + side * 0.5, 0.95], [d + side * 0.5, -1.2]], s, e, M.concrete, 4); b.solid.sweep([[d + side * 0.3, 1.2], [d + side * 0.4, 1.27], [d + side * 0.3, 1.34]], s, e, M.steel, 4); b.small.box(s + 4, d + side * 0.36, 0.95, 1.3, 0.08, 0.08, M.steel); }
      else { b.solid.sweep([[d + side * 0.02, 0.42], [d - side * 0.06, 0.48], [d - side * 0.06, 0.54], [d + side * 0.02, 0.60], [d - side * 0.06, 0.66], [d - side * 0.06, 0.72], [d + side * 0.02, 0.78]], s, e, M.panel, 4); for (const k of [1, 5]) b.solid.box(s + k, d + side * 0.1, -0.3, 0.8, 0.11, 0.09, M.steel); b.small.box(s + 1, d - side * 0.08, 0.5, 0.62, 0.02, 0.08, glow); }
    }
    // White marker posts where there is no barrier, and arrows on the outside of sharp bends.
    for (let s = 20; s < R.length - 20; s += 24) for (const [bit, side] of [[1, -1], [2, 1]] as const) if (!(r.rails[Math.floor(s / 2)] & bit) && r.kind !== 'dirt' && !(r.deck && R.height(s) > STREET + 1.2)) { R.place(s, side * (h + 0.95), o); if (inTown(o.x, o.z, 20)) continue; const x = locate(o.x, o.z); if (x && Math.abs(x.d) < x.road.half + 0.3) continue; const b = set(s); b.small.box(s, side * (h + 0.95), -0.4, 0.92, 0.09, 0.05, POST); b.small.box(s - 0.03, side * (h + 0.95), 0.68, 0.82, 0.06, 0.02, glow); }
    for (let s = 30; s < R.length - 30; s += 15) { const k = R.curvature(s); if (Math.abs(k) < 0.0165 || r.kind === 'dirt') continue; const side = k > 0 ? -1 : 1, b = set(s); for (const turn of [0, Math.PI]) board(b.sign, 'chevron', s, side * (h + 1.15), 1.35, 0.72, 0.12, turn + side * 0.35 * (turn ? -1 : 1)); b.solid.box(s + 0.03, side * (h + 1.15), -0.4, 1.75, 0.07, 0.07, M.steel); }
    if (r.deck) for (let s = 0; s < R.length - 8; s += 8) { const y = R.height(s + 4); R.place(s + 4, 0, o); const g = landAt(o.x, o.z), e = outside(o.x, o.z); if (y < g + 1.6 || e < 3) continue; const b = set(s + 4); b.solid.sweep([[-h - 1, -0.1], [-h - 1, -0.75], [-h * 0.5, -1.35], [h * 0.5, -1.35], [h + 1, -0.75], [h + 1, -0.1]], s, s + 8, M.concrete, 4); if (s % 32 === 0 && e > 9) { b.solid.box(s + 4, 0, g - y - 2, -1.3, 2.2, 1.5, M.concrete); b.solid.box(s + 4, 0, -2.2, -1.3, h * 1.7, 1.6, M.concrete); } }
  }
  // The wedge between the expressway and a slip road: asphalt first, then a nose with yellow drums.
  for (const [id, back] of [['down', false], ['up', true], ['port', false]] as const) { const r = roads.find(x => x.id === id)!, R = r.route, at = (u: number) => back ? R.length - u : u, edge = (u: number) => { const s = at(u); R.place(s, r.half + 0.3, o); const q = onRing(o.x, o.z); return { s: q.s, d: Math.min(q.d, -ring.wall - 0.25) }; }; const b = t.at(...(() => { R.place(at(150), 0, o); return [o.x, o.z] as const; })(), ring); for (let u = 84; u < 206; u += 4) { const p = edge(u), q = edge(u + 4), f = (s: number, d: number) => b.solid.at(s, d, -0.015); b.solid.quad(f(p.s, p.d), f(q.s, q.d), f(q.s, -ring.wall + 0.1), f(p.s, -ring.wall + 0.1), [0x2c2c2e, 0.9, 0]); if (u % 8 === 4 && p.d < -ring.wall - 1) b.solid.quad(b.solid.at(p.s, p.d, 0.005), b.solid.at(p.s + 0.7, p.d, 0.005), b.solid.at(p.s + 2.6, -ring.wall, 0.005), b.solid.at(p.s + 1.9, -ring.wall, 0.005), M.white); } const e = edge(204); b.solid.quad(b.solid.at(e.s, e.d, 0), b.solid.at(e.s, -ring.wall, 0), b.solid.at(e.s, -ring.wall, 0.95), b.solid.at(e.s, e.d, 0.95), M.concrete); for (let k = 0; k < 5; k++) for (let v = 0; v < 3; v++) b.solid.box(e.s - (back ? -1 : 1) * (1.2 + v * 1.1), e.d + 0.9 + k * (-ring.wall - e.d - 1.2) / 4, 0, 0.95, 0.72, 0.72, k % 2 === v % 2 ? [0xf2b418, 0.5, 0] : M.black); }
  // Poles along the road and three sagging wires from one to the next.
  poles.forEach((p, i) => {
    const r = roads[p.road], R = r.route, d = p.side * (r.half + 2.4); R.place(p.s, d, o); const b = t.at(o.x, o.z, R), top = 8.6 + hash01(i, 3) * 0.5; b.solid.bar([p.s, d, -1], [p.s, d, top], 0.15, POLE, 7); for (const y of [7.6, 8.25]) b.solid.box(p.s, d, y, y + 0.09, 1.9, 0.09, M.steel); for (const y of [7.69, 8.34]) for (const k of [-0.8, 0, 0.8]) b.small.box(p.s, d + k, y, y + 0.16, 0.08, 0.08, M.panel); if (hash01(i, 8) > 0.72) b.solid.bar([p.s, d + 0.42, 5.9], [p.s, d + 0.42, 6.9], 0.27, M.paintSteel, 8);
    const q = poles[i + 1]; if (!q || q.road !== p.road || q.s - p.s > 40) return; for (const [k, y] of [[-0.8, 7.85], [0.8, 7.85], [-0.8, 8.5], [0.8, 8.5], [0.15, 6.4]]) for (let u = 0; u < 7; u++) { const f = (v: number): [number, number, number] => [p.s + (q.s - p.s) * v, d + k, y - Math.sin(v * Math.PI) * 0.75]; b.small.bar(f(u / 7), f((u + 1) / 7), 0.016, WIRE, 3); }
  });
  for (const p of places) if (p.kind === 'radar') { const r = roads.find(x => x.id === p.road)!, b = t.at(p.x, p.z, r.route), d = -(r.half + 1.2); b.solid.bar([p.s, d, -0.5], [p.s, d, 3.1], 0.07, M.steel, 6); b.solid.box(p.s, d, 3.0, 3.5, 0.5, 0.75, M.white); b.solid.box(p.s - 0.36, d, 3.12, 3.38, 0.26, 0.06, M.glassy); board(b.sign, 'speed', p.s - 0.1, d, 2.2, 0.9, 0.12); board(b.sign, 'speed', p.s + 0.1, d, 2.2, 0.9, 0.12, Math.PI); }
}
