// A player car: body, wheels, lights, parts and paint.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { abs, attribute, float, fract, max, mix, mx_noise_float, normalLocal, positionLocal, positionViewDirection, normalView, select, sin, smoothstep, step, uniform, uv, vec3, atan, floor, positionGeometry, vec2 } from 'three/tsl';
import type { Build, ViewId } from '../core/types.ts';
import { carById, fullName } from '../data/cars.ts';
import { partHex } from '../data/parts.ts';
import { noVelocity } from '../engine/engine.ts';
import { uBeams, uTime } from '../engine/uniforms.ts';
import { bodyParts } from './bodyParts.ts';
import { K, LIGHT, giveBack, loadModel, melt, meltedMaterial, take } from './modelKit.ts';

export interface CarPose { steer: number; speed: number; pitch: number; roll: number; heave: number; brake: boolean; reverse: boolean; signal: -1 | 0 | 1 | 2; nitro: number; backfire: boolean; headlights: boolean; ghost: number; wheelspin: number }
export const REST_POSE: CarPose = { steer: 0, speed: 0, pitch: 0, roll: 0, heave: 0, brake: false, reverse: false, signal: 0, nitro: 0, backfire: false, headlights: true, ghost: 0, wheelspin: 0 };
const LIVERIES = ['none', 'twin', 'offset', 'side', 'split', 'hoops', 'checker', 'slash', 'camo', 'circuit', 'wave', 'phoenix', 'caracal', 'crew', 'blade', 'cline'];
const FINISH: Record<string, [metal: number, rough: number, coat: number, coatRough: number]> = { gloss: [0.12, 0.34, 1, 0.02], metallic: [0.7, 0.32, 1, 0.02], pearl: [0.35, 0.34, 1, 0.02], satin: [0.4, 0.42, 0.25, 0.4], matte: [0.05, 0.72, 0, 0.6], candy: [0.85, 0.22, 1, 0.02], chrome: [1, 0.05, 1, 0.01], flip: [0.7, 0.3, 1, 0.02] };

function livery(id: any, body: any, tint: any) {
  const p: any = positionLocal, n: any = normalLocal, top = smoothstep(0.35, 0.6, n.y), side = smoothstep(0.5, 0.75, abs(n.x)), edge = (d: any, w = 0.006) => smoothstep(w, -w, d);
  const wavy = sin(p.z.mul(3.2)).mul(0.09).add(sin(p.z.mul(7.7).add(1)).mul(0.03)), cell = (s: number) => mx_noise_float(p.mul(s));
  const marks: any[] = [float(0), edge(abs(abs(p.x).sub(0.19)).sub(0.1)).mul(max(top, step(0.75, abs(n.z)))), max(edge(abs(p.x.sub(0.34)).sub(0.09)), edge(abs(p.x.sub(0.19)).sub(0.02))).mul(max(top, step(0.75, abs(n.z)))),
    max(edge(abs(p.y.sub(0.34)).sub(0.045)), edge(abs(p.y.sub(0.265)).sub(0.012))).mul(side), edge(p.y.sub(0.56).add(p.z.mul(0.03))), max(edge(abs(p.z.sub(0.9)).sub(0.16)), edge(abs(p.z.sub(1.28)).sub(0.06))),
    step(0.5, fract(p.z.mul(4)).sub(0.5).mul(fract(p.y.mul(4)).sub(0.5)).sign().mul(0.5).add(0.5)).mul(side).mul(smoothstep(-0.2, 1.6, p.z.add(cell(5).mul(0.6)))), edge(abs(p.z.add(p.y.mul(1.4)).sub(1.1)).sub(0.28)),
    smoothstep(0.02, 0.05, cell(2.3)), max(edge(abs(fract(p.z.mul(3).add(cell(1.3))).sub(0.5)).sub(0.04), 0.02), edge(abs(fract(p.y.mul(5)).sub(0.5)).sub(0.05), 0.02).mul(step(0.1, cell(3)))),
    max(edge(p.y.sub(0.5).sub(wavy)), edge(abs(p.y.sub(0.6).sub(wavy.mul(1.3))).sub(0.018))), smoothstep(0.12, 0.2, cell(2).add(p.z.mul(0.35)).sub(p.y.mul(0.5)).add(sin(p.z.mul(9).add(p.y.mul(14))).mul(0.16))),
    smoothstep(0.32, 0.38, abs(mx_noise_float(p.mul(9)))).mul(smoothstep(-1.2, 1.2, p.z.add(cell(2)))), max(edge(p.z.sub(0.2).add(p.y.mul(0.9)).negate()), edge(abs(p.z.sub(0.05).add(p.y.mul(0.9))).sub(0.03))),
    // Blade behind the door; the long C that divides the flank.
    edge(abs(p.z.sub(0.78).add(p.y.sub(0.5).mul(0.7))).sub(0.2)).mul(smoothstep(0.2, 0.45, abs(n.x))).mul(step(0.24, p.y)), edge(vec3(p.z.sub(0.32).mul(0.9), p.y.sub(0.66), 0).length().sub(0.6).negate()).mul(step(0.1, p.z.add(0.2)))];
  let m: any = float(0); marks.forEach((v, i) => { m = select(id.sub(i).abs().lessThan(0.5), v, m); }); return mix(body, tint, m.clamp());
}
/** All materials of one car. They are handed on from car to car, because compiling them takes a second. */
type Skin = ReturnType<typeof makeSkin>;
const idle: Skin[] = [], lamp = new THREE.SpotLight(0xffffff, 0, 90, 0.5, 1, 1.05);
function makeSkin() {
    const u = { paint: uniform(new THREE.Color()), paint2: uniform(new THREE.Color()), own2: uniform(0), livery: uniform(0), tint: uniform(new THREE.Color()), flip: uniform(0), flake: uniform(0), roof: uniform(1.2), size: uniform(new THREE.Vector2(1.9, 4.5)), interior: uniform(new THREE.Color()), accent: uniform(new THREE.Color()), caliper: uniform(new THREE.Color()), rim: uniform(new THREE.Color()), head: uniform(new THREE.Color(0xffffff)), tail: uniform(1), brake: uniform(0), rev: uniform(0), heat: uniform(0), indL: uniform(0), indR: uniform(0), glow: uniform(new THREE.Color()), under: uniform(0), flame: uniform(0), alpha: uniform(1), tailTint: uniform(new THREE.Color(1, 1, 1)), two: uniform(0), fire: uniform(new THREE.Color(0.25, 0.45, 1.6)) };
    // Brake discs: turned metal with rows of drilled holes and a few slots. Hard braking from speed makes them glow.
    const w: any = positionGeometry, far = w.yz.length(), turn: any = (atan as any)(w.y, w.z).div(6.2832).add(0.5), row: any = far.div(0.021), n: any = floor(row), hole: any = (vec2 as any)(fract(turn.mul(22).add(n.mul(0.31))).sub(0.5).mul(far.mul(6.2832 / 22)), fract(row).sub(0.5).mul(0.021)).length(), slot = abs(fract(turn.mul(8).add(far.mul(1.6))).sub(0.5)).mul(far.mul(6.2832 / 8)), face = step(0.6, abs((attribute('normal', 'vec3') as any).x)), disc = mix(vec3(0.3, 0.295, 0.285).mul(sin(far.mul(1400)).mul(0.1).add(0.9)), vec3(0.008), face.mul(max(smoothstep(0.0046, 0.0036, hole), smoothstep(0.0018, 0.001, slot))));
    const solid = meltedMaterial([[K.disc, disc], [K.paint2, u.paint2], [K.interior, u.interior], [K.accent, u.accent], [K.caliper, u.caliper], [K.rim, mix(u.rim, mix(vec3(0.008), u.rim, smoothstep(0.72, 0.9, abs((attribute('normal', 'vec3') as any).x))), u.two)]], [[K.disc, vec3(1, 0.16, 0.015).mul(u.heat.mul(u.heat).mul(3.2)).mul(smoothstep(0.1, 0.16, far))], [K.head, u.head.mul(26)], [K.drl, u.head.mul(max(u.tail.mul(9), 0.6))], [K.tail, LIGHT.tail.mul(u.tailTint).mul(u.tail.mul(3.2).add(u.brake.mul(9)).add(0.05))], [K.brake, LIGHT.brake.mul(u.tailTint).mul(u.brake.mul(16).add(0.12))], [K.reverse, LIGHT.white.mul(u.rev.mul(8))], [K.indL, LIGHT.ind.mul(u.indL.mul(11))], [K.indR, LIGHT.ind.mul(u.indR.mul(11))]]);
    // Paint: base colour, roof colour, livery, flakes and a colour that shifts with the angle, under a clear coat.
    const p = new THREE.MeshPhysicalNodeMaterial(), facing: any = (normalView as any).dot(positionViewDirection).clamp(), roofMask = smoothstep(u.roof.sub(0.004), u.roof.add(0.004), (positionLocal as any).y).mul(smoothstep(0.5, 0.56, (normalLocal as any).y)).mul(u.own2), base = mix(mix(u.paint, (u.paint as any).brg, u.flip.mul(facing.oneMinus().smoothstep(0.25, 0.8))), u.paint2, roofMask), flakes: any = mx_noise_float((positionLocal as any).mul(420)).mul(0.5).add(0.5);
    p.colorNode = livery(u.livery, base, u.tint).mul(flakes.mul(u.flake).add(u.flake.mul(0.5).oneMinus()));
    const q: any = (uv() as any).sub(0.5).mul(2);
    const shade = new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, depthWrite: false }); const box = (u.size as any).mul(0.5).add(0.5), rim = (abs(q).mul(box).sub((u.size as any).mul(0.5).sub(0.25)) as any), out = max(rim, 0).length().add(rim.x.max(rim.y).min(0)); shade.opacityNode = smoothstep(0.5, -0.45, out).mul(0.88);
    const under = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); under.colorNode = mix(u.glow, (u.glow as any).gbr, u.under.greaterThan(1.5).select(sin((uTime as any).mul(0.6)).mul(0.5).add(0.5), 0)).mul(u.under.min(1)).mul(smoothstep(1, 0.1, q.length())).mul(2.2);
    const cone = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), along: any = (uv() as any).y; cone.colorNode = u.head.mul(along.pow(3)).mul(facing.abs().pow(1.6)).mul(0.055).mul(uBeams);
    const fire = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), t: any = (uv() as any).y; fire.colorNode = mix((u.fire as any).mul(1.6), (u.fire as any).mul(0.7).add(vec3(0.35, 0.2, 0.1)), t.oneMinus()).mul(t.pow(1.4)).mul(mx_noise_float(vec3((uv() as any).x.mul(9), t.mul(3).add((uTime as any).mul(14)), uTime)).mul(0.6).add(1)).mul(u.flame).mul(5);
    for (const m of [shade, under, cone, fire]) m.mrtNode = noVelocity();
    const glass = new THREE.MeshPhysicalNodeMaterial({ color: 0x05070a, roughness: 0.03, metalness: 0, transparent: true, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false }), lens = new THREE.MeshPhysicalNodeMaterial({ color: 0x0a0c10, roughness: 0.03, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false });
    const plateCanvas = document.createElement('canvas'); plateCanvas.width = 512; plateCanvas.height = 192; const plateMap = new THREE.CanvasTexture(plateCanvas); plateMap.colorSpace = THREE.SRGBColorSpace; plateMap.anisotropy = 8; const plate = new THREE.MeshStandardNodeMaterial({ roughness: 0.5, map: plateMap, emissiveMap: plateMap, emissive: 0xffffff, emissiveIntensity: 0.12 });
    return { u, solid, paint: p, glass, lens, shade, under, cone, fire, plate, plateMap, plateCanvas, text: '' };
}

/** From the driver's seat you could look between the dashboard and the windscreen into the nose of a low car. This dark curtain hangs behind the dashboard, and seen from the seat it ends exactly at the rear edge of the bonnet. */
function closeGap(front: THREE.BufferGeometry, eye: THREE.Vector3, width: number) {
  const p = front.attributes.position, e = eye, n = 13, half = width * 0.44, edge = Array.from({ length: n }, () => ({ z: -1e9, y: 0 })), v = new THREE.Vector3(), at: number[] = [], index: number[] = [];
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = Math.round((v.x / half + 1) / 2 * (n - 1)); if (k < 0 || k >= n || v.y < e.y - 0.4 || e.z - v.z < 0.45) continue; if (v.z > edge[k].z) { edge[k].z = v.z; edge[k].y = v.y; } }
  for (let k = 0; k < n; k++) { const x = (k / (n - 1) * 2 - 1) * half, g = edge[k].z > -1e8 ? edge[k] : { z: e.z - 0.8, y: e.y - 0.25 }; const ahead = e.z - g.z, far = Math.max(1.12, ahead + 0.02), r = far / ahead, u = e.x + (x - e.x) * r, top = e.y + (g.y - e.y) * r + 0.006; at.push(u, top - 0.4, e.z - far, u, top, e.z - far); if (k) { const a = k * 2; index.push(a - 2, a, a - 1, a, a + 1, a - 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(index); g.computeVertexNormals(); return melt([new THREE.Mesh(g, new THREE.MeshBasicMaterial({ name: 'interior' }))]);
}
const isPaint = (m: string) => m === 'paint', notPaint = (m: string) => m !== 'paint' && m !== 'plate' && m !== 'glass_light';
const wheelPiece = (W: THREE.Group, rim: string) => melt([W.getObjectByName('tire'), W.getObjectByName('disc'), W.getObjectByName('rim_' + rim) ?? W.getObjectByName('rim_split5')]);
/** The big parts of a body, each with a name to share it under: front, rear, everything unpainted, cabin, windows, lamp glass, the shelf that closes the bonnet seen from inside, and the wheels. */
function pieces(src: THREE.Group, file: string, width: number, wheels?: THREE.Group, rim = ''): [string, () => THREE.BufferGeometry][] {
  const node = (n: string) => src.getObjectByName(n), front = (): [string, () => THREE.BufferGeometry] => [file + '|front', () => melt([node('body_front')], isPaint)];
  const list: [string, () => THREE.BufferGeometry][] = [front(), [file + '|rear', () => melt([node('body_rear')], isPaint)], [file + '|rest', () => melt([node('body_front'), node('body_rear')], notPaint)], [file + '|cabin', () => melt([node('cabin')])], [file + '|glass', () => melt([node('glass')])], [file + '|lens', () => melt([node('body_front'), node('body_rear')], n => n === 'glass_light')], [`${file}|shelf|${width}`, () => { const [key, make] = front(), g = take(key, make), e = new THREE.Vector3(); node('cam_cockpit')?.getWorldPosition(e); const s = closeGap(g, e, width); giveBack(g); return s; }]];
  if (wheels) list.push(['wheels|' + rim, () => wheelPiece(wheels, rim)]); return list;
}
export class CarModel {
  /** Put this in the scene. Origin on the ground between the axles, nose along -Z. */
  readonly group = new THREE.Group(); readonly id: string; readonly anchors = { hood: new THREE.Vector3(), eye: new THREE.Vector3(), size: new THREE.Vector3() };
  private body = new THREE.Group(); private inside: THREE.Object3D[] = []; private skin: Skin; private u: Skin['u'];
  private get paint() { return this.skin.paint; } private get glass() { return this.skin.glass; } private get solid() { return this.skin.solid; }
  private extraPaint = new THREE.Mesh(); private extraSolid!: THREE.Mesh; private spin!: THREE.InstancedMesh; private calipers!: THREE.InstancedMesh; private wheels: { at: THREE.Vector3; r: number; w: number; left: boolean; front: boolean }[] = []; private angle = [0, 0, 0, 0]; private rims = ''; private wheelSet!: THREE.Group; private made = '';
  /** How much the headlights have to do: 1 below street lamps, more on dark country roads, little by day. */
  beam = 1;
  private flames: THREE.Mesh[] = []; private pipesAt: THREE.Vector3[] = []; private wide = 0.2; private hot = { nitro: new THREE.Color(), pop: new THREE.Color() }; private spot: THREE.SpotLight | null = null; private plates: THREE.Mesh[] = []; /** Nose and tail along the car. */
  private ends: [number, number] = [-2.2, 2.2]; private drop = 0; private blink = 0; private pop = 0; private cones!: THREE.Mesh; private paintMeshes: THREE.Mesh[] = [];
  private constructor(id: string) { this.id = id; this.skin = idle.pop() ?? makeSkin(); this.u = this.skin.u; this.extraPaint.material = this.paint; }

  /** `own`: the player's car. Only that one carries the real headlight: a new light in the scene would make every shader compile again. */
  /** `rest`: put the car together in slices, with this many milliseconds between them, so that no frame has to wait for it. 0 = all at once. */
  static async load(id: string, build: Build, own = false, rest = 0) {
    const [body, wheels] = await Promise.all([loadModel(`cars/${carById(id).body ?? id}.glb`), loadModel('wheels.glb')]); const held: THREE.BufferGeometry[] = []; if (rest) for (const [key, make] of pieces(body, carById(id).body ?? id, carById(id).spec.halfWidth * 2, wheels, build.wheels)) { held.push(take(key, make)); await new Promise(r => setTimeout(r, rest)); }
    const m = new CarModel(id); for (const g of held) m.borrowed.push(g); if (own) m.spot = lamp; m.assemble(body, wheels); m.apply(build); for (const g of m.borrowed.splice(0)) giveBack(g); return m; }
  private borrowed: THREE.BufferGeometry[] = [];
  private assemble(src: THREE.Group, wheels: THREE.Group) {
    const u = this.u, node = (n: string) => src.getObjectByName(n), at = (n: string, v = new THREE.Vector3()) => { const o = node(n); return o ? o.getWorldPosition(v) : v; }, data = node('body_rear')!.userData, spec = carById(this.id).spec, L = data.length ?? spec.halfLength * 2, W = spec.halfWidth * 2, H = data.height ?? 1.3; this.wheelSet = wheels;
    this.ends = [-(data.front ?? L / 2), -(data.rear ?? -L / 2)]; const [nose, rump] = this.ends, mid = (nose + rump) / 2; this.anchors.size.set(W, H, L); at('cam_hood', this.anchors.hood); at('cam_cockpit', this.anchors.eye); this.anchors.hood.y += 0.06; u.roof.value = H * 0.885; u.size.value.set(W, L);
    const [front, rear, rest, cabin, pane, lensG, shelfG] = pieces(src, carById(this.id).body ?? this.id, W).map(([key, make]) => take(key, make)), add = (g: THREE.BufferGeometry, m: THREE.Material, inside = false) => { const x = new THREE.Mesh(g, m); x.castShadow = true; x.receiveShadow = true; this.body.add(x); if (inside) this.inside.push(x); return x; };
    this.paintMeshes = [add(front, this.paint), add(rear, this.paint, true)]; add(rest, this.solid, true); add(cabin, this.solid, true); const gl = add(pane, this.glass, true); gl.castShadow = false; gl.renderOrder = 3; const lens = add(lensG, this.skin.lens, true); lens.castShadow = false; lens.renderOrder = 4;
    this.shelf = add(shelfG, this.solid); this.shelf.visible = this.shelf.castShadow = false;
    this.extraSolid = new THREE.Mesh(new THREE.BufferGeometry(), this.solid); for (const x of [this.extraPaint, this.extraSolid]) { x.castShadow = true; this.body.add(x); this.inside.push(x); }
    for (const [n, left, front] of [['FL', true, true], ['FR', false, true], ['RL', true, false], ['RR', false, false]] as const) this.wheels.push({ at: at('wheel_' + n), r: front ? data.wheelRadiusF : data.wheelRadiusR, w: front ? data.wheelWidthF : data.wheelWidthR, left, front });
    this.calipers = new THREE.InstancedMesh(melt([wheels.getObjectByName('caliper')]), this.solid, 4); this.calipers.frustumCulled = false; this.group.add(this.calipers);
    // Light on the road, light in the air, underglow, contact shadow, flames.
    if (this.spot) { /* High and a little forward: the road gets its light from above, and a white truck ahead does not turn into a lamp. */ this.spot.position.set(0, 3.9, nose - 0.2); this.spot.target.position.set(0, -0.6, nose - 19); this.group.add(this.spot, this.spot.target); }
    const flat = (w: number, l: number, y: number, m: THREE.NodeMaterial, order: number) => { const x = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), m); x.position.set(0, y, mid); x.renderOrder = order; this.group.add(x); return x; };
 flat(W + 1, L + 1, 0.012, this.skin.shade, 1);
 flat(W + 1.5, L + 1.3, 0.016, this.skin.under, 2);
    const c0 = new THREE.CylinderGeometry(0.09, 1.25, 9, 20, 1, true).translate(0, -4.5, 0).rotateX(Math.PI / 2 + 0.03), hl = at('head_L', new THREE.Vector3()), hr = at('head_R', new THREE.Vector3());
    this.cones = new THREE.Mesh(mergeGeometries([c0.clone().rotateY(Math.PI * 0).translate(hl.x, hl.y, hl.z), c0.clone().translate(hr.x, hr.y, hr.z)])!, this.skin.cone); this.cones.scale.z = 1; this.cones.renderOrder = 5; this.group.add(this.cones);
    for (let i = 1; i <= 4; i++) { const e = node('exhaust_' + i); if (!e) continue; const f = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.012, 0.75, 12, 6, true).rotateX(-Math.PI / 2).translate(0, 0, 0.37), this.skin.fire); e.getWorldPosition(f.position); this.pipesAt.push(f.position.clone()); f.renderOrder = 6; f.visible = false; this.flames.push(f); this.body.add(f); }
    for (const n of ['plate_F', 'plate_R']) { const e = node(n); if (!e) continue; const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.125), this.skin.plate); e.getWorldPosition(pl.position); pl.position.z += n === 'plate_F' ? -0.012 : 0.012; if (n === 'plate_F') pl.rotation.y = Math.PI; this.plates.push(pl); this.body.add(pl); this.inside.push(pl); }
    this.group.add(this.body);
  }
  apply(b: Build) {
    const u = this.u, set = (c: { value: THREE.Color }, hex: string) => c.value.set(hex), F = FINISH[b.finish] ?? FINISH.gloss, own = b.paint2 !== 'body'; const tone = (id: string) => id === 'custom' ? b.hex : partHex('paint', id); set(u.paint, tone(b.paint)); set(u.paint2, tone(own ? b.paint2 : b.paint)); u.own2.value = own ? 1 : 0; set(u.tint, tone(b.liveryColor)); u.two.value = b.rimColor === 'twotone' ? 1 : 0; this.wide = b.stance; this.hot.nitro.set(partHex('flame', b.flame)); this.hot.pop.set(partHex('backfire', b.backfire)); u.livery.value = Math.max(0, LIVERIES.indexOf(b.livery)); u.flip.value = b.finish === 'flip' ? 1 : b.finish === 'pearl' ? 0.25 : 0; u.flake.value = ['metallic', 'candy', 'flip'].includes(b.finish) ? 0.5 : 0;
    Object.assign(this.paint, { metalness: F[0], roughness: F[1], clearcoat: F[2], clearcoatRoughness: F[3] }); this.glass.opacity = 0.5 + b.tint * 0.48;
    const hexes = { black: ['#141518', '#8c2a16'], tan: ['#6b3f22', '#c9a273'], red: ['#4c0c10', '#1a1a1c'], cream: ['#a89c84', '#3a2c20'], blue: ['#101c38', '#c9c9c9'], green: ['#102a1c', '#b08c4a'] }[b.trim] ?? ['#141518', '#8c2a16']; set(u.interior, hexes[0]); set(u.accent, hexes[1]); set(u.caliper, partHex('caliper', b.caliper)); set(u.rim, partHex('rimColor', b.rimColor)); set(u.head, partHex('headlight', b.headlight)); u.tailTint.value.set(b.tail === 'smoked' ? 0x8a8a8a : 0xffffff); this.spot?.color.set(partHex('headlight', b.headlight));
    const g = b.underglow; u.under.value = g === 'none' ? 0 : g === 'spectrum' ? 2 : 1; if (g !== 'none') set(u.glow, partHex('underglow', g)); this.drop = b.ride * 0.055;
    if (this.rims !== b.wheels) { this.rims = b.wheels; this.spin?.removeFromParent(); if (this.spin) giveBack(this.spin.geometry); this.spin = new THREE.InstancedMesh(take('wheels|' + b.wheels, () => wheelPiece(this.wheelSet, b.wheels)), this.solid, 4); this.spin.frustumCulled = false; this.spin.castShadow = true; this.group.add(this.spin); }
    const key = [b.kit, b.spoiler, b.hood, b.roofBox, b.pipes].join(); if (this.made !== key) { this.made = key; this.addParts(b); } this.drawPlate(b.plate); this.update(0, REST_POSE);
  }
  private addParts(b: Build) {
    const { paint, solid } = bodyParts(b, { W: this.anchors.size.x, H: this.anchors.size.y, front: this.ends[0], rear: this.ends[1], wheels: this.wheels, pipes: this.pipesAt, paint: this.paintMeshes.map(m => m.geometry) });
// The parts carry the same vertex data as the body, so they share its shader and show at once.
    const join = (m: THREE.Mesh, list: THREE.BufferGeometry[]) => { m.geometry.dispose(); m.geometry = list.length ? mergeGeometries(list)! : new THREE.BufferGeometry(); m.visible = list.length > 0; m.userData.on = m.visible; }; join(this.extraPaint, paint); join(this.extraSolid, solid);
  }
  private drawPlate(text: string) {
    const mark = text + this.id; if (this.skin.text === mark) return; this.skin.text = mark; const c = this.skin.plateCanvas, x = c.getContext('2d')!; const lit = x.createLinearGradient(0, 0, 0, 192); lit.addColorStop(0, '#fffdf4'); lit.addColorStop(1, '#b9b7ad'); x.fillStyle = lit; x.fillRect(0, 0, 512, 192); x.strokeStyle = '#1d4a35'; x.lineWidth = 10; x.strokeRect(8, 8, 496, 176); x.fillStyle = '#1d4a35'; x.textAlign = 'center'; x.font = "600 44px 'Barlow Condensed', sans-serif"; x.fillText('FH·7   ' + fullName(carById(this.id)).replace(/ /g, '').slice(0, 3), 256, 58); x.font = "700 118px 'Barlow Condensed', sans-serif"; x.fillText(text.slice(0, 10).toUpperCase(), 256, 160, 470);
    this.skin.plateMap.needsUpdate = true;
  }
  /** 'cockpit' keeps only the bonnet, which the driver sees through the windscreen. */
  private shelf!: THREE.Mesh;
  setView(v: ViewId) { const inCar = v === 'cockpit'; this.shelf.visible = inCar; for (const m of this.inside) m.visible = !inCar && m.userData.on !== false; this.spin.visible = this.calipers.visible = !inCar; for (const f of this.flames) f.userData.off = v !== 'chase'; this.cones.visible = !inCar; }

  update(dt: number, p: CarPose) {
    const u = this.u; this.blink = (this.blink + dt) % 0.8; const lit = this.blink < 0.4 ? 1 : 0; u.brake.value += ((p.brake ? 1 : 0) - u.brake.value) * Math.min(1, dt * 30 + (dt === 0 ? 1 : 0)); u.rev.value = p.reverse ? 1 : 0; u.heat.value = Math.max(0, Math.min(1, u.heat.value + dt * (p.brake ? Math.max(0, Math.abs(p.speed) - 22) * 0.011 : 0) - dt * (0.1 + Math.abs(p.speed) * 0.0022))); this.skin.plate.emissiveIntensity = p.headlights ? 0.34 : 0.06; u.indL.value = lit && (p.signal === -1 || p.signal === 2) ? 1 : 0; u.indR.value = lit && (p.signal === 1 || p.signal === 2) ? 1 : 0; u.tail.value = p.headlights ? 1 : 0.1; if (this.spot) { this.spot.intensity = p.headlights ? 34 * this.beam : 0; this.spot.distance = 90 + this.beam * 14; }
    if (p.backfire) this.pop = 1; this.pop = Math.max(0, this.pop - dt * 9); const fire = Math.max(p.nitro, this.pop * 0.8); u.flame.value = fire; u.fire.value.copy(p.nitro > this.pop * 0.5 ? this.hot.nitro : this.hot.pop); for (const f of this.flames) { f.visible = fire > 0.02 && !f.userData.off; f.scale.set(1, 1, 0.35 + fire * 0.75 + Math.sin(this.blink * 90) * 0.08); }
    this.body.rotation.set(p.pitch, 0, -p.roll); this.body.position.y = p.heave - this.drop; const fade = p.ghost > 0 ? Math.sin(p.ghost * 9) * 0.5 + 0.5 : 1; this.body.visible = p.ghost <= 0 || fade > 0.35;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), s = new THREE.Vector3(), at = new THREE.Vector3(); this.wheels.forEach((w, i) => { const v = p.speed * (w.front ? 1 : 1 + p.wheelspin); this.angle[i] = (this.angle[i] + v / w.r * dt) % (Math.PI * 2); const turn = w.front ? -p.steer : 0, flip = w.left ? Math.PI : 0; at.copy(w.at); at.x += (w.left ? -1 : 1) * (this.wide - 0.2) * 0.05; s.set(w.w / 0.36 * (0.96 + this.wide * 0.2), w.r * 2, w.r * 2); e.set(w.left ? this.angle[i] : -this.angle[i], turn + flip, 0); this.spin.setMatrixAt(i, m.compose(at, q.setFromEuler(e), s)); e.set(0, turn + flip, 0); this.calipers.setMatrixAt(i, m.compose(at, q.setFromEuler(e), s)); }); this.spin.instanceMatrix.needsUpdate = this.calipers.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.group.removeFromParent(); this.group.traverse(o => { if (o instanceof THREE.Mesh) giveBack(o.geometry); }); if (idle.length < 4) idle.push(this.skin); }
}
