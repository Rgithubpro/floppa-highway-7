// Loads models and melts many small materials into one: colour, roughness, metalness and "what kind of thing is this"
// become vertex data, so a complete car needs a handful of draw calls instead of thirty.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { attribute, color, max, select, vec3 } from 'three/tsl';

export const K = { plain: 0, head: 1, drl: 2, tail: 3, brake: 4, reverse: 5, indL: 6, indR: 7, sign: 8, plate: 9, paint: 10, interior: 11, accent: 12, caliper: 13, rim: 14, paint2: 15 } as const;
type Tone = [hex: number, rough: number, metal: number, kind: number];
const TONES: Record<string, Tone> = {
  paint: [0x888888, 0.3, 0.3, K.paint], paint2: [0x888888, 0.3, 0.3, K.paint2], white: [0xc9ccd0, 0.45, 0.05, K.plain], trim: [0x0c0d0f, 0.5, 0, K.plain], carbon: [0x0b0c0e, 0.28, 0.2, K.plain], gap: [0x020203, 0.9, 0, K.plain],
  chrome: [0xd4d8dc, 0.1, 1, K.plain], metal: [0x8d9196, 0.3, 1, K.plain], grille: [0x08090a, 0.42, 0.4, K.plain], glass_light: [0x1c1e22, 0.08, 0, K.plain], glass: [0x07090c, 0.05, 0.1, K.plain],
  light_head: [0x30343a, 0.15, 0, K.head], light_drl: [0x30343a, 0.15, 0, K.drl], light_tail: [0x30060a, 0.15, 0, K.tail], light_brake: [0x3a0508, 0.15, 0, K.brake], light_reverse: [0x33363a, 0.15, 0, K.reverse], light_ind_L: [0x3a1c06, 0.15, 0, K.indL], light_ind_R: [0x3a1c06, 0.15, 0, K.indR], light_sign: [0x222222, 0.3, 0, K.sign],
  rubber: [0x101012, 0.82, 0, K.plain], interior: [0x15161a, 0.72, 0, K.interior], interior2: [0x7a2a1a, 0.7, 0, K.accent], plate: [0xd5d6d0, 0.5, 0, K.plate], rim: [0x3b3f45, 0.26, 0.9, K.rim], rim_lip: [0x9ba0a6, 0.16, 1, K.rim], disc: [0x6d6c6a, 0.34, 1, K.plain], caliper: [0xc4080d, 0.35, 0, K.caliper], cargo: [0xb8bcc2, 0.5, 0, K.plain],
};
const loader = new GLTFLoader(), files = new Map<string, Promise<THREE.Group>>();
export const loadModel = (path: string) => { let p = files.get(path); if (!p) files.set(path, p = loader.loadAsync(`./models/${path}`).then(g => { g.scene.updateMatrixWorld(true); return g.scene; })); return p; };

/** Merge every mesh under the given nodes (keeping only materials that pass) into one geometry in model space. */
export function melt(nodes: (THREE.Object3D | undefined)[], keep: (material: string) => boolean = () => true, tones: Record<string, Tone> = TONES, local = false): THREE.BufferGeometry {
  const list: { g: THREE.BufferGeometry; m: THREE.Matrix4; t: Tone }[] = []; let verts = 0, count = 0;
  for (const n of nodes) { const inv = local && n ? new THREE.Matrix4().copy(n.matrixWorld).invert() : null; n?.traverse(o => { if (!(o instanceof THREE.Mesh)) return; const name = (o.material as THREE.Material).name; if (!keep(name)) return; const m = inv ? inv.clone().multiply(o.matrixWorld) : o.matrixWorld; list.push({ g: o.geometry, m, t: tones[name] ?? TONES[name] ?? TONES.trim }); verts += o.geometry.attributes.position.count; count += o.geometry.index!.count; }); }
  const pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3), tone = new Float32Array(verts * 3), surf = new Float32Array(verts * 3), idx = new Uint32Array(count), v = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color(); let a = 0, b = 0;
  for (const { g, m, t } of list) {
    const P = g.attributes.position, N = g.attributes.normal, I = g.index!; nm.getNormalMatrix(m); c.set(t[0]);
    for (let i = 0; i < I.count; i++) idx[b + i] = a + I.getX(i);
    for (let i = 0; i < P.count; i++, a++) { v.fromBufferAttribute(P, i).applyMatrix4(m).toArray(pos, a * 3); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, a * 3); c.toArray(tone, a * 3); surf[a * 3] = t[1]; surf[a * 3 + 1] = t[2]; surf[a * 3 + 2] = t[3]; }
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
