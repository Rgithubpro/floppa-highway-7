// Loads models and melts many small materials into one: colour, roughness, metalness and "what kind of thing is this"
// become vertex data, so a complete car needs a handful of draw calls instead of thirty.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { attribute, color, max, select, vec3 } from 'three/tsl';

export const K = { plain: 0, head: 1, drl: 2, tail: 3, brake: 4, reverse: 5, indL: 6, indR: 7, sign: 8, plate: 9, paint: 10, interior: 11, accent: 12, caliper: 13, rim: 14, paint2: 15, stitch: 16, grip: 17, strip: 18, disc: 19 } as const;
type Tone = [hex: number, rough: number, metal: number, kind: number];
const TONES: Record<string, Tone> = {
  paint: [0x888888, 0.3, 0.3, K.paint], paint2: [0x888888, 0.3, 0.3, K.paint2], white: [0xc9ccd0, 0.45, 0.05, K.plain], trim: [0x0c0d0f, 0.5, 0, K.plain], carbon: [0x121317, 0.24, 0.25, K.plain], gap: [0x020203, 0.9, 0, K.plain],
  gloss: [0x060608, 0.08, 0, K.plain], red: [0x1c0205, 0.07, 0, K.plain], chrome: [0xd4d8dc, 0.1, 1, K.plain], metal: [0x8d9196, 0.3, 1, K.plain], grille: [0x08090a, 0.42, 0.4, K.plain], glass_light: [0x1c1e22, 0.08, 0, K.plain], glass: [0x07090c, 0.05, 0.1, K.plain],
  light_head: [0x30343a, 0.15, 0, K.head], light_drl: [0x30343a, 0.15, 0, K.drl], light_tail: [0x30060a, 0.15, 0, K.tail], light_brake: [0x3a0508, 0.15, 0, K.brake], light_reverse: [0x33363a, 0.15, 0, K.reverse], light_ind_L: [0x3a1c06, 0.15, 0, K.indL], light_ind_R: [0x3a1c06, 0.15, 0, K.indR], light_sign: [0x222222, 0.3, 0, K.sign],
  rubber: [0x101012, 0.82, 0, K.plain], interior: [0x15161a, 0.72, 0, K.interior], interior2: [0x7a2a1a, 0.7, 0, K.accent], plate: [0xd5d6d0, 0.5, 0, K.plate], rim: [0x3b3f45, 0.26, 0.9, K.rim], rim_lip: [0x9ba0a6, 0.16, 1, K.rim], disc: [0x6d6c6a, 0.34, 1, K.disc], caliper: [0xc4080d, 0.35, 0, K.caliper], cargo: [0xb8bcc2, 0.5, 0, K.plain], titan: [0x59607a, 0.24, 1, K.plain], titan2: [0xb98a3e, 0.2, 1, K.plain], strip: [0x202020, 0.5, 0, K.strip],
};
const loader = new GLTFLoader(), files = new Map<string, Promise<THREE.Group>>();
export const loadModel = (path: string) => { let p = files.get(path); if (!p) files.set(path, p = loader.loadAsync(`./models/${path}`).then(g => { g.scene.updateMatrixWorld(true); return g.scene; })); return p; };

/** Merge every mesh under the given nodes (keeping only materials that pass) into one geometry in model space. */
export function melt(nodes: (THREE.Object3D | undefined)[], keep: (material: string) => boolean = () => true, tones: Record<string, Tone> = TONES, local = false): THREE.BufferGeometry {
  const list: { g: THREE.BufferGeometry; m: THREE.Matrix4; t: Tone }[] = []; let verts = 0, count = 0;
  for (const n of nodes) { const inv = local && n ? new THREE.Matrix4().copy(n.matrixWorld).invert() : null; n?.traverse(o => { if (!(o instanceof THREE.Mesh)) return; const name = (o.material as THREE.Material).name; if (!keep(name)) return; const m = inv ? inv.clone().multiply(o.matrixWorld) : o.matrixWorld; list.push({ g: o.geometry, m, t: tones[name] ?? TONES[name] ?? TONES.trim }); verts += o.geometry.attributes.position.count; count += o.geometry.index!.count; }); }
  const pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3), tone = new Float32Array(verts * 3), surf = new Float32Array(verts * 3), idx = new Uint32Array(count), nm = new THREE.Matrix3(), c = new THREE.Color(); let a = 0, b = 0;
  for (const { g, m, t } of list) {
    const P = g.attributes.position, N = g.attributes.normal, I = g.index!; nm.getNormalMatrix(m); c.set(t[0]);
    for (let i = 0; i < I.count; i++) idx[b + i] = a + I.getX(i);
    const e = m.elements, f = nm.elements, flat = (x: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => { if (!(x as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !x.normalized && x.array instanceof Float32Array) return x.array; const o = new Float32Array(x.count * 3); for (let i = 0; i < x.count; i++) { o[i * 3] = x.getX(i); o[i * 3 + 1] = x.getY(i); o[i * 3 + 2] = x.getZ(i); } return o; }, p = flat(P), q = flat(N);
    for (let i = 0, j = 0; i < P.count; i++, a++, j += 3) { const w = a * 3, x = p[j], y = p[j + 1], z = p[j + 2], u = q[j], r = q[j + 1], s = q[j + 2]; pos[w] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[w + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[w + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; const nx = f[0] * u + f[3] * r + f[6] * s, ny = f[1] * u + f[4] * r + f[7] * s, nz = f[2] * u + f[5] * r + f[8] * s, l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nor[w] = nx * l; nor[w + 1] = ny * l; nor[w + 2] = nz * l; tone[w] = c.r; tone[w + 1] = c.g; tone[w + 2] = c.b; surf[w] = t[1]; surf[w + 1] = t[2]; surf[w + 2] = t[3]; }
    b += I.count;
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('tone', new THREE.BufferAttribute(tone, 3)); out.setAttribute('surf', new THREE.BufferAttribute(surf, 3)); out.setIndex(new THREE.BufferAttribute(idx, 1)); out.computeBoundingSphere(); out.computeBoundingBox(); return out;
}
/** A simple shape with the same vertex data, to add home-made parts. */
export function toned(g: THREE.BufferGeometry, name: string): THREE.BufferGeometry {
  const t = TONES[name], n = g.attributes.position.count, c = new THREE.Color(t[0]), tone = new Float32Array(n * 3), surf = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c.toArray(tone, i * 3); surf.set([t[1], t[2], t[3]], i * 3); }
  g.deleteAttribute('uv'); g.setAttribute('tone', new THREE.BufferAttribute(tone, 3)); g.setAttribute('surf', new THREE.BufferAttribute(surf, 3)); if (!g.index) g.setIndex([...Array(n).keys()]); return g;
}
const surf: any = attribute('surf', 'vec3'), tone: any = attribute('tone', 'vec3');
export const isKind = (k: number): any => surf.z.sub(k).abs().lessThan(0.5);
/** One material for everything that `melt` made. `colors` replaces the colour of a kind, `glow` makes a kind shine. */
export function meltedMaterial(colors: [number, any][], glow: [number, any][], finish?: { rough: any; metal: any }) {
  const m = new THREE.MeshStandardNodeMaterial(); let c = tone, e: any = vec3(0); for (const [k, v] of colors) c = select(isKind(k), k === K.rim ? v.mul(max(tone.r.mul(2.2), 0.5)) : v, c); for (const [k, v] of glow) e = select(isKind(k), v, e);
  m.colorNode = c; m.emissiveNode = e; m.roughnessNode = finish ? select(isKind(K.paint), finish.rough, surf.x) : surf.x; m.metalnessNode = finish ? select(isKind(K.paint), finish.metal, surf.y) : surf.y; return m;
}
export const LIGHT = { head: color(0xdfeaff), tail: vec3(1, 0.035, 0.015), brake: vec3(1, 0.05, 0.02), ind: vec3(1, 0.36, 0.03), white: vec3(1, 0.96, 0.9) };
/** Melted parts that several cars of the same model share; the last one to leave throws them away. */
const stock = new Map<string, { g: THREE.BufferGeometry; n: number }>();
export function take(key: string, make: () => THREE.BufferGeometry) { let e = stock.get(key); if (!e) { e = { g: make(), n: 0 }; e.g.userData.key = key; stock.set(key, e); } e.n++; return e.g; }
export function giveBack(g: THREE.BufferGeometry) { const key = g.userData.key as string | undefined, e = key ? stock.get(key) : null; if (!e) { g.dispose(); return; } if (--e.n <= 0) { stock.delete(key!); g.dispose(); } }
