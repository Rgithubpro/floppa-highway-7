// The land: a height map drawn in squares with four levels of detail, painted by slope, height and distance to a road. Plus sea, lake and the far mountains.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, cameraViewMatrix, float, floor, fract, ivec2, max, mix, positionWorld, sin, smoothstep, step, texture, textureLoad, vec2, vec3 } from 'three/tsl';
import { clamp, hash01, lerp, smoothstep as soft } from '../../core/math.ts';
import { uTime, uWet } from '../../engine/uniforms.ts';
import type { Frame } from '../../engine/frame.ts';
import { CELL, NX, NZ, SEA, X0, X1, Z0, Z1, clear, land, natural } from './net.ts';

let noiseTex: THREE.DataTexture | null = null;
/** Four soft noises that repeat without a seam: r and g for colour, b and a as slopes for small bumps. */
export function noiseMap(size = 256) {
  if (noiseTex) return noiseTex; const field = (seed: number) => { const f = new Float32Array(size * size); let amp = 0.5; for (let n = 8; n <= 128; n *= 2, amp *= 0.55) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = x / size * n, v = y / size * n, i = Math.floor(u), j = Math.floor(v), a = soft(0, 1, u - i), b = soft(0, 1, v - j), h = (p: number, q: number) => hash01(p % n, q % n, seed + n); f[y * size + x] += amp * lerp(lerp(h(i, j), h(i + 1, j), a), lerp(h(i, j + 1), h(i + 1, j + 1), a), b); } return f; };
  const A = field(1), B = field(7), data = new Uint8Array(size * size * 4), at = (x: number, y: number) => A[((y + size) % size) * size + (x + size) % size]; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = y * size + x; data[i * 4] = clamp(A[i] * 1.25 - 0.12) * 255; data[i * 4 + 1] = clamp(B[i] * 1.25 - 0.12) * 255; data[i * 4 + 2] = 128 + clamp((at(x - 1, y) - at(x + 1, y)) * 5, -1, 1) * 127; data[i * 4 + 3] = 128 + clamp((at(x, y - 1) - at(x, y + 1)) * 5, -1, 1) * 127; }
  const t = noiseTex = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true; return t;
}
let maps: { height: THREE.DataTexture; shape: THREE.DataTexture; low: THREE.DataTexture } | null = null;
/** height: metres, for grass. shape: slope x, slope z, closeness to a road, small-scale shade. low: height just above and below the water. */
export function landMaps() {
  if (maps) return maps; const shape = new Uint8Array(NX * NZ * 4), low = new Uint8Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i, a = land[j * NX + Math.max(0, i - 1)], b = land[j * NX + Math.min(NX - 1, i + 1)], c = land[Math.max(0, j - 1) * NX + i], d = land[Math.min(NZ - 1, j + 1) * NX + i], nx = (a - b) / (2 * CELL), nz = (c - d) / (2 * CELL), l = Math.sqrt(nx * nx + nz * nz + 1); shape[k * 4] = 128 + nx / l * 127; shape[k * 4 + 1] = 128 + nz / l * 127; shape[k * 4 + 2] = clear[k]; shape[k * 4 + 3] = clamp(0.5 + (land[k] - (a + b + c + d) / 4) * 0.35) * 255; low[k] = clamp((land[k] + 24) / 26) * 255; }
  const make = (d: Uint8Array | Float32Array, f: THREE.PixelFormat, type: THREE.TextureDataType, linear: boolean) => { const t = new THREE.DataTexture(d as any, NX, NZ, f, type); t.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter; t.minFilter = linear ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter; t.generateMipmaps = linear; t.anisotropy = linear ? 8 : 1; t.needsUpdate = true; return t; };
  return maps = { height: make(land, THREE.RedFormat, THREE.FloatType, false), shape: make(shape, THREE.RGBAFormat, THREE.UnsignedByteType, true), low: make(low, THREE.RedFormat, THREE.UnsignedByteType, true) };
}
const cellUv = (p: any) => vec2(p.x.sub(X0).div(CELL).add(0.5).div(NX), p.y.sub(Z0).div(CELL).add(0.5).div(NZ));
/** Height of the land in a vertex shader, on the same triangles as the mesh. p = world x and z. */
export const heightAt: any = Fn(([p]: any) => { const t = landMaps().height, u = p.x.sub(X0).div(CELL).clamp(0, NX - 1.01), v = p.y.sub(Z0).div(CELL).clamp(0, NZ - 1.01), i = floor(u), j = floor(v), a = u.sub(i), b = v.sub(j), h = (x: number, y: number) => (textureLoad(t, ivec2(i.add(x).toInt(), j.add(y).toInt())) as any).r, low = h(0, 0).add(h(1, 0).sub(h(0, 0)).mul(a)).add(h(0, 1).sub(h(0, 0)).mul(b)), high = h(1, 1).add(h(0, 1).sub(h(1, 1)).mul(a.oneMinus())).add(h(1, 0).sub(h(1, 1)).mul(b.oneMinus())); return mix(low, high, step(1, a.add(b))); });
export const shapeAt = (p: any): any => (texture(landMaps().shape, cellUv(p)) as any);

/** Colour (rgb) and roughness (a) of the land. */
const paint = (p: any, N: any, sh: any, far: boolean) => {
  const xz = p.xz, T = noiseMap(), n0: any = texture(T, xz.mul(0.0031)), n1: any = texture(T, xz.mul(0.019)), n2: any = texture(T, xz.mul(0.11).add(0.37)), n3: any = texture(T, xz.mul(0.83)), near = sh.b, mottle = n1.r.mul(0.5).add(n2.g.mul(0.5));
  const lush = mix(vec3(0.055, 0.105, 0.02), vec3(0.13, 0.165, 0.038), mottle), dry = vec3(0.2, 0.175, 0.075), grass = mix(lush, dry, smoothstep(0.55, 0.85, n0.g.mul(0.6).add(n1.g.mul(0.45))).mul(0.6)).mul(n3.r.mul(0.55).add(0.68));
  const wood = mix(vec3(0.02, 0.04, 0.012), vec3(0.055, 0.085, 0.022), n2.r).mul(far ? n1.g.mul(0.7).add(0.6) : n3.g.mul(0.5).add(0.72)), high = smoothstep(2, 26, p.y), floorOf = mix(grass, wood, high.mul(smoothstep(0.62, 0.3, near)).mul(0.85));
  const rock = mix(vec3(0.115, 0.108, 0.096), vec3(0.27, 0.255, 0.23), n2.r.mul(0.6).add(n3.g.mul(0.4))).mul(smoothstep(-0.1, 0.5, sin(p.y.mul(0.9).add(n1.r.mul(9)))).mul(0.25).add(0.8)), steep = smoothstep(0.80, 0.66, N.y.add(n2.g.sub(0.5).mul(0.14)));
  const gravel = mix(vec3(0.17, 0.158, 0.135), vec3(0.3, 0.285, 0.255), n3.r.mul(0.7).add(n2.r.mul(0.3))), stony = smoothstep(0.82, 0.96, near.add(n2.r.sub(0.5).mul(0.2)));
  // Rice fields on the flat valley floor: every field its own green, a dry path between them, some under water.
  const q = vec2(xz.x.mul(0.94).add(xz.y.mul(0.34)), xz.y.mul(0.94).sub(xz.x.mul(0.34))).div(vec2(58, 34)), id = floor(q), f = fract(q).sub(0.5).abs(), h = fract(sin(id.dot(vec2(12.9898, 78.233))).mul(43758.5453)), rows = smoothstep(0.2, 0.8, sin(q.y.mul(34 * 6.2832 / 0.9)).mul(0.5).add(0.5)), dam = max(smoothstep(0.482, 0.49, f.x), smoothstep(0.468, 0.482, f.y)), field = smoothstep(-2.2, -4.2, p.y).mul(smoothstep(-10.2, -9.7, p.y)).mul(smoothstep(0.9965, 0.9985, N.y)).mul(smoothstep(0.3, 0.02, near)).mul(step(0.12, h));
  const rice = mix(mix(vec3(0.07, 0.17, 0.018), vec3(0.17, 0.22, 0.03), h), vec3(0.27, 0.22, 0.06), step(0.8, h)).mul(rows.mul(0.35).add(0.75)).mul(n1.r.mul(0.4).add(0.8)), pond = step(h, 0.24).mul(dam.oneMinus()).mul(field), fields = mix(rice, grass.mul(1.15), dam);
  const sand = vec3(0.42, 0.36, 0.26).mul(n3.r.mul(0.3).add(0.8)), beach = smoothstep(SEA + 1.5, SEA + 0.7, p.y.add(n1.r.mul(0.6))), snow = smoothstep(430, 520, p.y.add(n1.r.mul(90)).add(n2.r.mul(20))).mul(smoothstep(0.58, 0.8, N.y));
  let c: any = mix(floorOf, fields, field); c = mix(c, vec3(0.03, 0.042, 0.03), pond); c = mix(c, rock, steep); c = mix(c, gravel, stony); c = mix(c, sand, beach.mul(stony.oneMinus())); c = mix(c, vec3(0.8, 0.83, 0.88), snow); c = c.mul(sh.a.mul(0.7).add(0.65)).mul((uWet as any).mul(-0.3).mul(snow.oneMinus()).add(1));
  return { c, rough: mix(mix(float(0.95), float(0.07), pond.mul(0.9)), float(0.6), snow), bump: n3.ba.sub(0.5).mul(0.9).add(n2.ba.sub(0.5).mul(0.8)).mul(pond.oneMinus()) };
};
function landMaterial(far: boolean) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 }), p: any = positionWorld, sh: any = far ? vec3(0, 0, 0) : shapeAt(p.xz), xz = far ? (attribute('normal', 'vec3') as any).xz : sh.rg.sub(128 / 255).mul(255 / 127), N = vec3(xz.x, max(float(1).sub(xz.dot(xz)), 0.02).sqrt(), xz.y).normalize().toVar(), k = paint(p, N, far ? { b: float(0), a: float(0.5) } : sh, far), close = smoothstep(220, 20, p.sub(cameraPosition).length());
  m.colorNode = k.c; m.roughnessNode = k.rough; m.normalNode = (far ? N : vec3(N.x.add(k.bump.x.mul(close)), N.y, N.z.add(k.bump.y.mul(close))).normalize()).transformDirection(cameraViewMatrix) as any; return m;
}

const SPAN = 64, CX = Math.ceil((NX - 1) / SPAN), CZ = Math.ceil((NZ - 1) / SPAN), STEPS = [1, 2, 4, 8];
export class Terrain {
  readonly group = new THREE.Group(); private mat = landMaterial(false); private squares: { x: number; z: number; r: number; levels: (THREE.Mesh | null)[]; used: number; i: number; j: number }[] = []; private index = new Map<string, THREE.BufferAttribute>(); private made = 0; private frame = 0; private limit: number[];
  constructor(scene: THREE.Scene, detail: number) {
    this.limit = [230 + 170 * detail, 650 + 450 * detail, 1900 + 700 * detail]; for (let j = 0; j < CZ; j++) for (let i = 0; i < CX; i++) this.squares.push({ x: X0 + (i + 0.5) * SPAN * CELL, z: Z0 + (j + 0.5) * SPAN * CELL, r: SPAN * CELL * 0.71, levels: [null, null, null, null], used: 0, i, j });
    this.water(); this.farLand(); scene.add(this.group);
  }
  async load(progress: (p: number) => void) { for (let n = 0; n < this.squares.length; n++) { this.make(n, 3); this.make(n, 2); if (n % 60 === 59) { progress(n / this.squares.length); await new Promise(r => setTimeout(r)); } } }
  private make(n: number, level: number) {
    const q = this.squares[n], k = STEPS[level], i0 = q.i * SPAN, j0 = q.j * SPAN, nx = Math.ceil(Math.min(SPAN, NX - 1 - i0) / k), nz = Math.ceil(Math.min(SPAN, NZ - 1 - j0) / k), pos = new Float32Array((nx + 3) * (nz + 3) * 3); let v = 0;
    const height = (i: number, j: number) => { let h = land[j * NX + i]; if (k > 2) { let road = 0, least = h; for (let b = -k; b <= k; b += k >> 1) for (let a = -k; a <= k; a += k >> 1) { const c = clamp(j + b, 0, NZ - 1) * NX + clamp(i + a, 0, NX - 1); road |= clear[c]; least = Math.min(least, land[c]); } if (road) h = least; } return h; };
    for (let b = -1; b <= nz + 1; b++) for (let a = -1; a <= nx + 1; a++) { const i = Math.min(NX - 1, i0 + clamp(a, 0, nx) * k), j = Math.min(NZ - 1, j0 + clamp(b, 0, nz) * k), edge = a < 0 || b < 0 || a > nx || b > nz; pos[v++] = X0 + i * CELL; pos[v++] = height(i, j) - (edge ? 3 * k + 2 : 0); pos[v++] = Z0 + j * CELL; }
    const key = `${nx}/${nz}`; let ix = this.index.get(key); if (!ix) { const w = nx + 3, list: number[] = []; for (let b = 0; b < nz + 2; b++) for (let a = 0; a < nx + 2; a++) { const c = b * w + a; list.push(c, c + w, c + 1, c + 1, c + w, c + w + 1); } this.index.set(key, ix = new THREE.BufferAttribute(new Uint16Array(list), 1)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(ix); g.computeBoundingSphere(); const m = new THREE.Mesh(g, this.mat); m.receiveShadow = true; m.castShadow = level < 2; m.matrixAutoUpdate = false; m.visible = false; this.group.add(m); q.levels[level] = m; if (level === 0) this.made++;
  }
  update(f: Frame) {
    this.frame++; let budget = f.dt ? 2 : 99; for (let n = 0; n < this.squares.length; n++) { const q = this.squares[n], d = Math.max(0, Math.hypot(q.x - f.x, q.z - f.z) - q.r), want = d < this.limit[0] ? 0 : d < this.limit[1] ? 1 : d < this.limit[2] ? 2 : 3; if (!q.levels[want] && budget > 0) { budget--; this.make(n, want); } let show = want; while (show < 3 && !q.levels[show]) show++; for (let l = 0; l < 4; l++) { const m = q.levels[l]; if (m) m.visible = l === show; } if (want === 0) q.used = this.frame; }
    if (this.made > 40) { let old = -1; this.squares.forEach((q, n) => { if (q.levels[0] && q.used < this.frame - 200 && (old < 0 || q.used < this.squares[old].used)) old = n; }); if (old >= 0) { const m = this.squares[old].levels[0]!; m.removeFromParent(); m.geometry.dispose(); this.squares[old].levels[0] = null; this.made--; } }
  }
  private water() {
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 }), p: any = positionWorld, T = noiseMap(), t: any = uTime, a: any = texture(T, p.xz.mul(0.021).add(vec2(t.mul(0.008), t.mul(0.005)))), b: any = texture(T, p.xz.mul(0.067).add(vec2(t.mul(-0.013), t.mul(0.011)))), c: any = texture(T, p.xz.mul(0.0043).add(t.mul(0.0012))), away = p.sub(cameraPosition).length(), calm = smoothstep(2600, 60, away).mul(0.85).add(0.1);
    const uv = cellUv(p.xz), inside = step(0, uv.x).mul(step(uv.x, 1)).mul(step(0, uv.y)).mul(step(uv.y, 1)), deep = mix(float(13), float(SEA).sub((texture(landMaps().low, uv) as any).r.mul(26).sub(24)), inside), shallow = smoothstep(5, 0.1, deep), wave = a.r.add(b.r).mul(0.5), foam = smoothstep(0.75, 0.1, deep.add(sin(t.mul(0.7).add(a.r.mul(8)).add(p.x.mul(0.03))).mul(0.35))).mul(smoothstep(0.42, 0.62, b.g.mul(0.6).add(a.g.mul(0.5))));
    m.colorNode = mix(mix(vec3(0.008, 0.045, 0.07), vec3(0.05, 0.17, 0.16), shallow), vec3(0.75, 0.8, 0.8), foam).mul(c.r.mul(0.3).add(0.85)); m.roughnessNode = mix(float(0.09).add(smoothstep(300, 3000, away).mul(0.16)), float(0.8), foam); m.normalNode = vec3(a.b.sub(0.5).add(b.b.sub(0.5)).mul(0.36).mul(calm), 1, a.a.sub(0.5).add(b.a.sub(0.5)).mul(0.36).mul(calm)).normalize().transformDirection(cameraViewMatrix) as any; void wave;
    const g = new THREE.PlaneGeometry(22000, 24000).rotateX(-Math.PI / 2), mesh = new THREE.Mesh(g, m); mesh.position.set(X1 - 11000, SEA, -2000); mesh.receiveShadow = true; this.group.add(mesh); const q = new THREE.MeshStandardNodeMaterial({ color: 0x5a5a56, roughness: 0.9, side: THREE.DoubleSide }), wall = new THREE.Mesh(new THREE.PlaneGeometry(9000, 3).rotateY(Math.PI / 2), q); wall.position.set(X1 + 0.5, SEA + 0.4, -6300); this.group.add(wall);
  }
  /** Mountains beyond the edge of the map, up to a snow-covered volcano. */
  private farLand() {
    const step = 150, x0 = -15000, z1 = 11000, nx = Math.round((X1 - x0) / step), nz = Math.round((z1 - Z0) / step), pos: number[] = [], idx: number[] = [], h = (x: number, z: number) => { const out = Math.max(X0 - x, z - Z1, 0), up = soft(0, 1500, out), d = Math.hypot(x + 11600, z - 4300) / 3300, cone = d < 1.6 ? 1500 * Math.pow(Math.max(0, 1 - d / 1.6), 1.75) : 0, hills = 210 * up * (0.55 + 0.75 * hash(x / 1100, z / 1100)); return natural(x, z) + (z < -2200 ? 0 : 1) * (hills + cone) - (out <= 0 ? 40 : 6 * (1 - soft(0, 300, out))); };
    const hash = (u: number, v: number) => { const i = Math.floor(u), j = Math.floor(v), a = soft(0, 1, u - i), b = soft(0, 1, v - j); return lerp(lerp(hash01(i, j, 91), hash01(i + 1, j, 91), a), lerp(hash01(i, j + 1, 91), hash01(i + 1, j + 1, 91), a), b); };
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + i * step, z = Z0 + j * step; pos.push(x, h(x, z), z); } for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * step, z = Z0 + j * step; if (x > X0 + 150 && z < Z1 - 300) continue; const c = j * (nx + 1) + i; idx.push(c, c + nx + 1, c + 1, c + 1, c + nx + 1, c + nx + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, landMaterial(true)); m.frustumCulled = false; this.group.add(m);
  }
  dispose() { this.group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.group.removeFromParent(); }
}
