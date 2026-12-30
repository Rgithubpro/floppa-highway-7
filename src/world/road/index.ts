// The road surface: asphalt with stones, cracks, repairs and tyre tracks, painted lines, water, and a blurred mirror image of the city.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraViewMatrix, float, fract, fwidth, max, mix, mx_noise_float, positionViewDirection, positionWorld, reflector, select, sin, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { hash01 } from '../../core/math.ts';
import { uRain, uTime, uWet } from '../../engine/uniforms.ts';
import { DETAIL_LAYER } from '../../engine/frame.ts';
import type { WorldContext, WorldPart } from '../part.ts';

/** Normal (xy), height (z) and cracks (w) of a square of asphalt, worked out from a height map. */
let asphalt: THREE.DataTexture | null = null;
export function makeAsphalt(size = 512) {
  if (asphalt) return asphalt; const H = new Float32Array(size * size), crack = new Float32Array(size * size), cells = 74, w = (v: number, n: number) => ((v % n) + n) % n;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { // stones: distance to the nearest random point, so every pebble is a rounded bump
    const u = x / size * cells, v = y / size * cells; let a = 9, b = 9, id = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const cx = Math.floor(u) + i, cy = Math.floor(v) + j, k = w(cx, cells), l = w(cy, cells), d = Math.hypot(cx + hash01(k, l, 1) - u, cy + hash01(k, l, 2) - v); if (d < a) { b = a; a = d; id = hash01(k, l, 3); } else if (d < b) b = d; } H[y * size + x] = Math.min(1, (b - a) * 1.6) * (0.35 + 0.65 * id);
    const U = x / size * 5, V = y / size * 5; let e = 9, g = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const cx = Math.floor(U) + i, cy = Math.floor(V) + j, k = w(cx, 5), l = w(cy, 5), d = Math.hypot(cx + hash01(k, l, 7) - U + Math.sin(V * 9.42 + k) * 0.05, cy + hash01(k, l, 8) - V + Math.sin(U * 12.56 + l) * 0.05); if (d < e) { g = e; e = d; } else if (d < g) g = d; } crack[y * size + x] = Math.max(0, 1 - (g - e) * 26);
  }
  const data = new Uint8Array(size * size * 4), h = (x: number, y: number) => { const i = w(y, size) * size + w(x, size); return H[i] - crack[i] * 0.45; }; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 4; data[i] = 128 + Math.max(-127, Math.min(127, (h(x - 1, y) - h(x + 1, y)) * 95)); data[i + 1] = 128 + Math.max(-127, Math.min(127, (h(x, y - 1) - h(x, y + 1)) * 95)); data[i + 2] = H[i / 4] * 255; data[i + 3] = crack[i / 4] * 255; }
  const t = asphalt = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true; return t;
}

export function createRoad({ scene, engine, route }: WorldContext): WorldPart {
  const pos: number[] = [], sd: number[] = [], idx: number[] = [], o = { x: 0, z: 0 }, n = Math.round(route.length / 5), sides: [number, number][] = [[-route.wall - 0.3, route.wall + 0.3], [route.oncoming - route.wall - 0.3, route.oncoming + route.wall + 0.3]];
  for (const [a, b] of sides) { const k = pos.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j < 3; j++) { const d = a + (b - a) * j / 2; route.place(i * 5, d, o); pos.push(o.x, 0, o.z); sd.push(i * 5, d); } for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const v = k + i * 3 + j; idx.push(v, v + 1, v + 3, v + 1, v + 4, v + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('sd', new THREE.Float32BufferAttribute(sd, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(idx); g.computeBoundingSphere();
  const surface = (reflects: boolean) => {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), map = makeAsphalt(), q: any = attribute('sd', 'vec2'), s = q.x, d = select(q.y.greaterThan(route.wall + 1), q.y.sub(route.oncoming), q.y), p: any = (positionWorld as any).xz, noise = (f: number, k = 0) => mx_noise_float(p.mul(f).add(k)).mul(0.5).add(0.5);
  const near: any = texture(map, p.mul(0.62)), wide: any = texture(map, vec2(p.y, p.x.negate()).mul(0.137).add(0.31)), fine = near.xy.sub(0.5).add(wide.xy.sub(0.5).mul(0.6)), broad = noise(0.045), mid = noise(0.35, 9);
  // Lanes: tyre tracks, repaired patches, joints, paint.
  const lane = d.add(route.edge).div(route.laneWidth), inLane = fract(lane).sub(0.5).mul(route.laneWidth), track = smoothstep(0.42, 0.1, abs(abs(inLane).sub(0.78))), patch = step(0.72, fract(sin(lane.floor().mul(17.3).add(s.div(37).floor().mul(9.1))).mul(4373.5))), joint = smoothstep(0.10, 0.06, abs(fract(s.div(20).add(0.5)).sub(0.5).mul(20))), aa = max(fwidth(d), 0.004), line = (at: any, w: number) => smoothstep(float(w).add(aa), float(w).sub(aa).max(0), abs(d.sub(at)));
  const nearestLine = lane.round().clamp(1, route.lanes - 1).mul(route.laneWidth).sub(route.edge), dash = smoothstep(0.02, 0.0, abs(fract(s.div(20)).sub(0.2)).sub(0.2)), worn = smoothstep(0.18, 0.5, near.z.mul(0.55).add(mid.mul(0.6))), paint = max(line(nearestLine, 0.075).mul(dash), max(line(route.edge, 0.1), line(-route.edge, 0.1))).mul(worn).clamp().toVar();
  const cover = route.sections.reduce((acc: any, x) => x.kind === 'tunnel' ? max(acc, smoothstep(x.from - 4, x.from + 45, s).mul(smoothstep(x.to + 4, x.to - 45, s))) : acc, float(0)), wet = (uWet as any).mul(cover.mul(0.82).oneMinus()).toVar(), puddle = smoothstep(0.52, 0.78, broad.mul(0.62).add(mid.mul(0.3)).add(track.mul(0.10)).add(wet.mul(0.18)).sub(near.z.mul(0.10))).mul(smoothstep(0.25, 0.9, wet)).toVar();
  const stone = near.z.mul(0.5).add(wide.z.mul(0.3)).add(0.55), base = mix(vec3(0.050, 0.050, 0.053), vec3(0.030, 0.030, 0.033), patch).mul(stone).mul(broad.mul(0.35).add(0.8)).mul(track.mul(-0.22).add(1)).mul(wide.w.mul(mid.smoothstep(0.45, 0.8)).mul(0.45).oneMinus()); m.colorNode = mix(mix(base, vec3(0.015), joint.mul(0.8)), vec3(0.62, 0.61, 0.57), paint).mul(wet.mul(-0.42).add(1));
  const rough: any = mix(mix(float(0.92), float(0.42), wet).sub(track.mul(wet).mul(0.12)).add(near.z.mul(0.10)), float(0.055), puddle).sub(paint.mul(0.12)).clamp(0.05, 1).toVar() as any; m.roughnessNode = rough;
  const ripple = vec2(sin(p.x.mul(31).add((uTime as any).mul(9))).mul(sin(p.y.mul(27).sub((uTime as any).mul(8)))), sin(p.y.mul(33).add((uTime as any).mul(10))).mul(sin(p.x.mul(29)))).mul(uRain).mul(0.05), bump = fine.mul(mix(float(0.95), float(0.10), puddle)).mul(wet.mul(-0.35).add(1)).add(ripple.mul(puddle));
  const N: any = vec3(bump.x.mul(0.8), 1, bump.y.mul(0.8)).normalize(); m.normalNode = N.transformDirection(cameraViewMatrix) as any;
  if (!reflects) return { m, mirror: null };
  // The mirror: the scene seen from below the road, blurred by roughness and pulled into long vertical streaks, strongest at a low angle.
  const mirror = reflector({ resolutionScale: engine.preset.mirrorScale, generateMipmaps: true, bounces: false }); mirror.target.rotateX(-Math.PI / 2); scene.add(mirror.target); const uv0: any = mirror.uvNode, wob = bump.mul(vec2(0.020, 0.05)), tall = rough.mul(0.11).add(0.004), level = rough.mul(6.2), tap = (k: number) => (mirror as any).sample(uv0.add(wob).add(vec2(0, tall.mul(k)))).bias(level).rgb;
  const image: any = tap(0).mul(0.3).add(tap(-0.6).mul(0.22)).add(tap(0.6).mul(0.22)).add(tap(1.4).mul(0.13)).add(tap(-1.4).mul(0.13)), face = (positionViewDirection as any).dot(N.transformDirection(cameraViewMatrix)).clamp(), fresnel = face.oneMinus().pow(5).mul(0.97).add(0.03); m.emissiveNode = image.min(9).mul(fresnel).mul(mix(wet.mul(0.62).add(0.03), float(1), puddle)).mul(rough.mul(0.45).oneMinus());
  m.userData.planarMirror = true; return { m, mirror }; };
  // In the region the ring is often far away; then a plain surface saves drawing everything twice.
  const { m, mirror } = surface(true), mesh = new THREE.Mesh(g, m), plain = route.keepOff ? new THREE.Mesh(g, surface(false).m) : null; if (plain) { plain.receiveShadow = true; plain.visible = false; scene.add(plain); } mesh.receiveShadow = true; mesh.frustumCulled = false; scene.add(mesh);
  return { update(f) { if (plain && f.roam) { const near = f.roam.off < 90 && f.y > -5; mesh.visible = near; plain.visible = !near && f.roam.off < 2500; mirror!.target.visible = near; } const c = (mirror as any)._reflectorBaseNode?.getVirtualCamera?.(engine.camera); c?.layers.disable(DETAIL_LAYER); }, dispose() { g.dispose(); (mirror as any).dispose?.(); } };
}
