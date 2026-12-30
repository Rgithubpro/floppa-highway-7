// A player car: body, wheels, lights, parts and paint.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { abs, float, fract, max, mix, mx_noise_float, normalLocal, positionLocal, positionViewDirection, normalView, select, sin, smoothstep, step, uniform, uv,  vec3 } from 'three/tsl';
import type { Build, ViewId } from '../core/types.ts';
import { carById } from '../data/cars.ts';
import { partHex } from '../data/parts.ts';
import { noVelocity } from '../engine/engine.ts';
import { uTime } from '../engine/uniforms.ts';
import { K, LIGHT, loadModel, melt, meltedMaterial, toned } from './modelKit.ts';

export interface CarPose { steer: number; speed: number; pitch: number; roll: number; heave: number; brake: boolean; reverse: boolean; signal: -1 | 0 | 1 | 2; nitro: number; backfire: boolean; headlights: boolean; ghost: number; wheelspin: number }
export const REST_POSE: CarPose = { steer: 0, speed: 0, pitch: 0, roll: 0, heave: 0, brake: false, reverse: false, signal: 0, nitro: 0, backfire: false, headlights: true, ghost: 0, wheelspin: 0 };
const LIVERIES = ['none', 'twin', 'offset', 'side', 'split', 'hoops', 'checker', 'slash', 'camo', 'circuit', 'wave', 'phoenix', 'caracal', 'crew'];
const FINISH: Record<string, [metal: number, rough: number, coat: number, coatRough: number]> = { gloss: [0.12, 0.34, 1, 0.02], metallic: [0.7, 0.32, 1, 0.02], pearl: [0.35, 0.34, 1, 0.02], satin: [0.4, 0.42, 0.25, 0.4], matte: [0.05, 0.72, 0, 0.6], candy: [0.85, 0.22, 1, 0.02], chrome: [1, 0.05, 1, 0.01], flip: [0.7, 0.3, 1, 0.02] };

function livery(id: any, body: any, tint: any) {
  const p: any = positionLocal, n: any = normalLocal, top = smoothstep(0.35, 0.6, n.y), side = smoothstep(0.5, 0.75, abs(n.x)), edge = (d: any, w = 0.006) => smoothstep(w, -w, d);
  const wavy = sin(p.z.mul(3.2)).mul(0.09).add(sin(p.z.mul(7.7).add(1)).mul(0.03)), cell = (s: number) => mx_noise_float(p.mul(s));
  const marks: any[] = [float(0), edge(abs(abs(p.x).sub(0.19)).sub(0.1)).mul(max(top, step(0.75, abs(n.z)))), max(edge(abs(p.x.sub(0.34)).sub(0.09)), edge(abs(p.x.sub(0.19)).sub(0.02))).mul(max(top, step(0.75, abs(n.z)))),
    max(edge(abs(p.y.sub(0.34)).sub(0.045)), edge(abs(p.y.sub(0.265)).sub(0.012))).mul(side), edge(p.y.sub(0.56).add(p.z.mul(0.03))), max(edge(abs(p.z.sub(0.9)).sub(0.16)), edge(abs(p.z.sub(1.28)).sub(0.06))),
    step(0.5, fract(p.z.mul(4)).sub(0.5).mul(fract(p.y.mul(4)).sub(0.5)).sign().mul(0.5).add(0.5)).mul(side).mul(smoothstep(-0.2, 1.6, p.z.add(cell(5).mul(0.6)))), edge(abs(p.z.add(p.y.mul(1.4)).sub(1.1)).sub(0.28)),
    smoothstep(0.02, 0.05, cell(2.3)), max(edge(abs(fract(p.z.mul(3).add(cell(1.3))).sub(0.5)).sub(0.04), 0.02), edge(abs(fract(p.y.mul(5)).sub(0.5)).sub(0.05), 0.02).mul(step(0.1, cell(3)))),
    max(edge(p.y.sub(0.5).sub(wavy)), edge(abs(p.y.sub(0.6).sub(wavy.mul(1.3))).sub(0.018))), smoothstep(0.12, 0.2, cell(2).add(p.z.mul(0.35)).sub(p.y.mul(0.5)).add(sin(p.z.mul(9).add(p.y.mul(14))).mul(0.16))),
    smoothstep(0.32, 0.38, abs(mx_noise_float(p.mul(9)))).mul(smoothstep(-1.2, 1.2, p.z.add(cell(2)))), max(edge(p.z.sub(0.2).add(p.y.mul(0.9)).negate()), edge(abs(p.z.sub(0.05).add(p.y.mul(0.9))).sub(0.03)))];
  let m: any = float(0); marks.forEach((v, i) => { m = select(id.sub(i).abs().lessThan(0.5), v, m); }); return mix(body, tint, m.clamp());
}
const loft = (w: number, chord: number, t: number, bend = 0) => { const g = new THREE.BoxGeometry(w, t, chord, 24, 2, 8), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / (w / 2), z = p.getZ(i) / chord + 0.5; p.setY(i, p.getY(i) * (1.25 - z) * 1.2 + Math.sin(z * 1.5) * chord * 0.16 - bend * x * x); } g.computeVertexNormals(); return g; };
const boxAt = (w: number, h: number, l: number, x: number, y: number, z: number, rx = 0, ry = 0) => new THREE.BoxGeometry(w, h, l).rotateX(rx).rotateY(ry).translate(x, y, z);
const plain = (g: THREE.BufferGeometry) => { g.deleteAttribute('uv'); return g; };

/** All materials of one car. They are handed on from car to car, because compiling them takes a second. */
type Skin = ReturnType<typeof makeSkin>;
const idle: Skin[] = [], lamp = new THREE.SpotLight(0xffffff, 0, 90, 0.52, 0.85, 1.6);
function makeSkin() {
    const u = { paint: uniform(new THREE.Color()), paint2: uniform(new THREE.Color()), own2: uniform(0), livery: uniform(0), tint: uniform(new THREE.Color()), flip: uniform(0), flake: uniform(0), roof: uniform(1.2), size: uniform(new THREE.Vector2(1.9, 4.5)), interior: uniform(new THREE.Color()), accent: uniform(new THREE.Color()), caliper: uniform(new THREE.Color()), rim: uniform(new THREE.Color()), head: uniform(new THREE.Color(0xffffff)), tail: uniform(1), brake: uniform(0), rev: uniform(0), indL: uniform(0), indR: uniform(0), glow: uniform(new THREE.Color()), under: uniform(0), flame: uniform(0), alpha: uniform(1), tailTint: uniform(new THREE.Color(1, 1, 1)) };
    const solid = meltedMaterial([[K.paint2, u.paint2], [K.interior, u.interior], [K.accent, u.accent], [K.caliper, u.caliper], [K.rim, u.rim]], [[K.head, u.head.mul(26)], [K.drl, u.head.mul(max(u.tail.mul(9), 0.6))], [K.tail, LIGHT.tail.mul(u.tailTint).mul(u.tail.mul(3.2).add(u.brake.mul(9)).add(0.05))], [K.brake, LIGHT.brake.mul(u.tailTint).mul(u.brake.mul(16).add(0.12))], [K.reverse, LIGHT.white.mul(u.rev.mul(8))], [K.indL, LIGHT.ind.mul(u.indL.mul(11))], [K.indR, LIGHT.ind.mul(u.indR.mul(11))]]);
    // Paint: base colour, roof colour, livery, flakes and a colour that shifts with the angle, under a clear coat.
    const p = new THREE.MeshPhysicalNodeMaterial(), facing: any = (normalView as any).dot(positionViewDirection).clamp(), roofMask = smoothstep(u.roof.sub(0.004), u.roof.add(0.004), (positionLocal as any).y).mul(u.own2), base = mix(mix(u.paint, (u.paint as any).brg, u.flip.mul(facing.oneMinus().smoothstep(0.25, 0.8))), u.paint2, roofMask), flakes: any = mx_noise_float((positionLocal as any).mul(420)).mul(0.5).add(0.5);
    p.colorNode = livery(u.livery, base, u.tint).mul(flakes.mul(u.flake).add(u.flake.mul(0.5).oneMinus()));
    const q: any = (uv() as any).sub(0.5).mul(2);
    const shade = new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, depthWrite: false }); const box = (u.size as any).mul(0.5).add(0.5), rim = (abs(q).mul(box).sub((u.size as any).mul(0.5).sub(0.25)) as any), out = max(rim, 0).length().add(rim.x.max(rim.y).min(0)); shade.opacityNode = smoothstep(0.5, -0.45, out).mul(0.88);
    const under = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); under.colorNode = mix(u.glow, (u.glow as any).gbr, u.under.greaterThan(1.5).select(sin((uTime as any).mul(0.6)).mul(0.5).add(0.5), 0)).mul(u.under.min(1)).mul(smoothstep(1, 0.1, q.length())).mul(2.2);
    const cone = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), along: any = (uv() as any).y; cone.colorNode = u.head.mul(along.pow(3)).mul(facing.abs().pow(1.6)).mul(0.055);
    const fire = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), t: any = (uv() as any).y; fire.colorNode = mix(vec3(0.25, 0.45, 1.6), vec3(1.6, 0.5, 0.12), t.oneMinus()).mul(t.pow(1.4)).mul(mx_noise_float(vec3((uv() as any).x.mul(9), t.mul(3).add((uTime as any).mul(14)), uTime)).mul(0.6).add(1)).mul(u.flame).mul(5);
    for (const m of [shade, under, cone, fire]) m.mrtNode = noVelocity();
    const glass = new THREE.MeshPhysicalNodeMaterial({ color: 0x05070a, roughness: 0.03, metalness: 0, transparent: true, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false }), lens = new THREE.MeshPhysicalNodeMaterial({ color: 0x0a0c10, roughness: 0.03, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false });
    const plateCanvas = document.createElement('canvas'); plateCanvas.width = 512; plateCanvas.height = 192; const plateMap = new THREE.CanvasTexture(plateCanvas); plateMap.colorSpace = THREE.SRGBColorSpace; plateMap.anisotropy = 8; const plate = new THREE.MeshStandardNodeMaterial({ roughness: 0.5, map: plateMap, emissiveMap: plateMap, emissive: 0xffffff, emissiveIntensity: 0.12 });
    return { u, solid, paint: p, glass, lens, shade, under, cone, fire, plate, plateMap, plateCanvas, text: '' };
}

export class CarModel {
  /** Put this in the scene. Origin on the ground between the axles, nose along -Z. */
  readonly group = new THREE.Group(); readonly id: string; readonly anchors = { hood: new THREE.Vector3(), eye: new THREE.Vector3(), size: new THREE.Vector3() };
  private body = new THREE.Group(); private inside: THREE.Object3D[] = []; private skin: Skin; private u: Skin['u'];
  private get paint() { return this.skin.paint; } private get glass() { return this.skin.glass; } private get solid() { return this.skin.solid; }
  private extraPaint = new THREE.Mesh(); private extraSolid!: THREE.Mesh; private spin!: THREE.InstancedMesh; private calipers!: THREE.InstancedMesh; private wheels: { at: THREE.Vector3; r: number; w: number; left: boolean; front: boolean }[] = []; private angle = [0, 0, 0, 0]; private rims = ''; private wheelSet!: THREE.Group; private made = '';
  /** How much the headlights have to do: 1 below street lamps, more on dark country roads, little by day. */
  beam = 1;
  private flames: THREE.Mesh[] = []; private spot: THREE.SpotLight | null = null; private plates: THREE.Mesh[] = []; private trunk = new THREE.Vector3(); private drop = 0; private blink = 0; private pop = 0; private cones!: THREE.Mesh; private paintMeshes: THREE.Mesh[] = [];
  private constructor(id: string) { this.id = id; this.skin = idle.pop() ?? makeSkin(); this.u = this.skin.u; this.extraPaint.material = this.paint; }

  /** `own`: the player's car. Only that one carries the real headlight: a new light in the scene would make every shader compile again. */
  static async load(id: string, build: Build, own = false) { const [body, wheels] = await Promise.all([loadModel(`cars/${carById(id).body ?? id}.glb`), loadModel('wheels.glb')]), m = new CarModel(id); if (own) m.spot = lamp; m.assemble(body, wheels); m.apply(build); return m; }
  private assemble(src: THREE.Group, wheels: THREE.Group) {
    const u = this.u, node = (n: string) => src.getObjectByName(n), at = (n: string, v = new THREE.Vector3()) => { const o = node(n); return o ? o.getWorldPosition(v) : v; }, data = node('body_rear')!.userData, spec = carById(this.id).spec, L = data.length ?? spec.halfLength * 2, W = spec.halfWidth * 2, H = data.height ?? 1.3; this.wheelSet = wheels;
    this.anchors.size.set(W, H, L); at('cam_hood', this.anchors.hood); at('cam_cockpit', this.anchors.eye); this.anchors.hood.y += 0.06; u.roof.value = H * 0.885; u.size.value.set(W, L);
    const isPaint = (m: string) => m === 'paint', notPaint = (m: string) => m !== 'paint' && m !== 'plate' && m !== 'glass_light', add = (g: THREE.BufferGeometry, m: THREE.Material, inside = false) => { const x = new THREE.Mesh(g, m); x.castShadow = true; x.receiveShadow = true; this.body.add(x); if (inside) this.inside.push(x); return x; };
    this.paintMeshes = [add(melt([node('body_front')], isPaint), this.paint), add(melt([node('body_rear')], isPaint), this.paint, true)]; add(melt([node('body_front'), node('body_rear')], notPaint), this.solid, true); add(melt([node('cabin')]), this.solid, true); const gl = add(melt([node('glass')]), this.glass, true); gl.castShadow = false; gl.renderOrder = 3; const lens = add(melt([node('body_front'), node('body_rear')], n => n === 'glass_light'), this.skin.lens, true); lens.castShadow = false; lens.renderOrder = 4;
    this.shelf = add(this.closeGap(this.paintMeshes[0].geometry), this.solid); this.shelf.visible = this.shelf.castShadow = false;
    this.extraSolid = new THREE.Mesh(new THREE.BufferGeometry(), this.solid); for (const x of [this.extraPaint, this.extraSolid]) { x.castShadow = true; this.body.add(x); this.inside.push(x); }
    for (const [n, left, front] of [['FL', true, true], ['FR', false, true], ['RL', true, false], ['RR', false, false]] as const) this.wheels.push({ at: at('wheel_' + n), r: front ? data.wheelRadiusF : data.wheelRadiusR, w: front ? data.wheelWidthF : data.wheelWidthR, left, front });
    this.calipers = new THREE.InstancedMesh(melt([wheels.getObjectByName('caliper')]), this.solid, 4); this.calipers.frustumCulled = false; this.group.add(this.calipers);
    at('tail_R', this.trunk); this.trunk.set(0, this.surface(L / 2 - 0.22), L / 2 - 0.12);
    // Light on the road, light in the air, underglow, contact shadow, flames.
    if (this.spot) { this.spot.position.set(0, 0.72, -L / 2 + 0.1); this.spot.target.position.set(0, -0.35, -L / 2 - 16); this.group.add(this.spot, this.spot.target); }
    const flat = (w: number, l: number, y: number, m: THREE.NodeMaterial, order: number) => { const x = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), m); x.position.y = y; x.renderOrder = order; this.group.add(x); return x; };
 flat(W + 1, L + 1, 0.012, this.skin.shade, 1);
 flat(W + 1.5, L + 1.3, 0.016, this.skin.under, 2);
    const c0 = new THREE.CylinderGeometry(0.09, 1.25, 9, 20, 1, true).translate(0, -4.5, 0).rotateX(Math.PI / 2 + 0.03), hl = at('head_L', new THREE.Vector3()), hr = at('head_R', new THREE.Vector3());
    this.cones = new THREE.Mesh(mergeGeometries([c0.clone().rotateY(Math.PI * 0).translate(hl.x, hl.y, hl.z), c0.clone().translate(hr.x, hr.y, hr.z)])!, this.skin.cone); this.cones.scale.z = 1; this.cones.renderOrder = 5; this.group.add(this.cones);
    for (let i = 1; i <= 4; i++) { const e = node('exhaust_' + i); if (!e) continue; const f = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.012, 0.75, 12, 6, true).rotateX(-Math.PI / 2).translate(0, 0, 0.37), this.skin.fire); e.getWorldPosition(f.position); f.renderOrder = 6; f.visible = false; this.flames.push(f); this.body.add(f); }
    for (const n of ['plate_F', 'plate_R']) { const e = node(n); if (!e) continue; const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.125), this.skin.plate); e.getWorldPosition(pl.position); pl.position.z += n === 'plate_F' ? -0.012 : 0.012; if (n === 'plate_F') pl.rotation.y = Math.PI; this.plates.push(pl); this.body.add(pl); this.inside.push(pl); }
    this.group.add(this.body);
  }
  /** Height of the painted top surface at a distance behind the middle of the car. */
  private surface(z: number) { let y = 0.8, best = -1; for (const m of this.paintMeshes) { const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i++) if (Math.abs(P.getZ(i) - z) < 0.06 && Math.abs(P.getX(i)) < 0.35 && P.getY(i) > best) best = P.getY(i); } if (best > 0) y = best; return y; }

  apply(b: Build) {
    const u = this.u, set = (c: { value: THREE.Color }, hex: string) => c.value.set(hex), F = FINISH[b.finish] ?? FINISH.gloss, own = b.paint2 !== 'body'; set(u.paint, partHex('paint', b.paint)); set(u.paint2, partHex('paint', own ? b.paint2 : b.paint)); u.own2.value = own ? 1 : 0; set(u.tint, partHex('paint', b.liveryColor)); u.livery.value = Math.max(0, LIVERIES.indexOf(b.livery)); u.flip.value = b.finish === 'flip' ? 1 : b.finish === 'pearl' ? 0.25 : 0; u.flake.value = ['metallic', 'candy', 'flip'].includes(b.finish) ? 0.5 : 0;
    Object.assign(this.paint, { metalness: F[0], roughness: F[1], clearcoat: F[2], clearcoatRoughness: F[3] }); this.glass.opacity = 0.5 + b.tint * 0.48;
    const hexes = { black: ['#141518', '#8c2a16'], tan: ['#6b3f22', '#c9a273'], red: ['#4c0c10', '#1a1a1c'], cream: ['#a89c84', '#3a2c20'], blue: ['#101c38', '#c9c9c9'], green: ['#102a1c', '#b08c4a'] }[b.trim] ?? ['#141518', '#8c2a16']; set(u.interior, hexes[0]); set(u.accent, hexes[1]); set(u.caliper, partHex('caliper', b.caliper)); set(u.rim, partHex('rimColor', b.rimColor)); set(u.head, partHex('headlight', b.headlight)); u.tailTint.value.set(b.tail === 'smoked' ? 0x8a8a8a : 0xffffff); this.spot?.color.set(partHex('headlight', b.headlight));
    const g = b.underglow; u.under.value = g === 'none' ? 0 : g === 'spectrum' ? 2 : 1; if (g !== 'none') set(u.glow, partHex('underglow', g)); this.drop = b.ride * 0.055;
    if (this.rims !== b.wheels) { this.rims = b.wheels; this.spin?.removeFromParent(); this.spin?.geometry.dispose(); const W = this.wheelSet; this.spin = new THREE.InstancedMesh(melt([W.getObjectByName('tire'), W.getObjectByName('disc'), W.getObjectByName('rim_' + b.wheels) ?? W.getObjectByName('rim_split5')]), this.solid, 4); this.spin.frustumCulled = false; this.spin.castShadow = true; this.group.add(this.spin); }
    const key = [b.kit, b.spoiler, b.hood, b.roofBox].join(); if (this.made !== key) { this.made = key; this.addParts(b); } this.drawPlate(b.plate); this.update(0, REST_POSE);
  }
  private addParts(b: Build) {
    const paint: THREE.BufferGeometry[] = [], solid: THREE.BufferGeometry[] = [], S = this.anchors.size, W = S.x, L = S.z, T = this.trunk, dark = (g: THREE.BufferGeometry, m = 'carbon') => solid.push(toned(g, m)), low = 0.13;
    if (b.kit !== 'stock') {
      const deep = b.kit === 'street' ? 0 : 1; dark(loft(W * 0.86, 0.34 + deep * 0.16, 0.022, -0.0).rotateX(0.02).translate(0, low, -L / 2 + 0.24 - deep * 0.04)); for (const x of [-1, 1]) { dark(boxAt(0.05, 0.05, L * 0.42, x * (W / 2 - 0.045), low + 0.035, 0)); if (deep) { dark(boxAt(0.012, 0.1, 0.26, x * (W * 0.43), low + 0.07, -L / 2 + 0.3)); dark(boxAt(0.17, 0.012, 0.16, x * (W / 2 - 0.05), 0.4, -L / 2 + 0.42, -0.25, x * 0.35)); } }
      dark(boxAt(W * 0.66, 0.02, 0.4, 0, low + 0.035, L / 2 - 0.2, -0.12)); for (let i = -2 - deep; i <= 2 + deep; i++) dark(boxAt(0.012, 0.11, 0.38 + deep * 0.08, i * 0.17, low + 0.06, L / 2 - 0.18));
    }
    if (b.kit === 'wide') for (const w of this.wheels) { const r = w.r + 0.055, x = w.left ? -1 : 1; paint.push(plain(new THREE.TorusGeometry(r, 0.052, 10, 30, Math.PI * 1.06).rotateZ(-Math.PI * 0.03).rotateY(Math.PI / 2).scale(1.35, 1, 1).translate(w.at.x + x * (w.w / 2 - 0.005), w.at.y, w.at.z))); }
    if (b.spoiler === 'lip') paint.push(plain(loft(W * 0.68, 0.13, 0.03, 0.05).rotateX(0.22).translate(0, T.y + 0.02, T.z - 0.03)));
    if (b.spoiler === 'duck') paint.push(plain(loft(W * 0.72, 0.27, 0.075, 0.07).rotateX(0.38).translate(0, T.y + 0.045, T.z - 0.07)));
    if (b.spoiler === 'gt' || b.spoiler === 'swan') { const swan = b.spoiler === 'swan', h = swan ? 0.36 : 0.27, w = W * (swan ? 0.94 : 0.84); dark(loft(w, 0.29, 0.032, 0.02).rotateX(0.12).translate(0, T.y + h, T.z - 0.02)); for (const x of [-1, 1]) { dark(boxAt(0.012, 0.17, 0.33, x * w / 2, T.y + h - 0.01, T.z - 0.02)); if (swan) dark(new THREE.TorusGeometry(0.17, 0.014, 8, 14, Math.PI * 0.8).rotateY(Math.PI / 2).scale(1, 1.25, 1).translate(x * W * 0.24, T.y + h - 0.16, T.z - 0.14)); else dark(boxAt(0.016, h, 0.13, x * W * 0.25, T.y + h / 2 - 0.02, T.z - 0.05, 0.12)); } }
    if (b.hood === 'vent') for (const x of [-1, 1]) for (let i = 0; i < 4; i++) { const z = -L * 0.27 + i * 0.075; dark(boxAt(0.24, 0.014, 0.035, x * 0.3, this.surface(z) - 0.004, z, 0.35)); }
    if (b.roofBox) { const g = new THREE.CapsuleGeometry(0.33, 1.15, 8, 20).rotateX(Math.PI / 2).scale(1, 0.5, 1).translate(0, S.y + 0.22, 0.35); dark(g, 'trim'); for (const z of [-0.2, 0.85]) dark(boxAt(W * 0.62, 0.03, 0.05, 0, S.y + 0.05, z), 'metal'); }
    const join = (m: THREE.Mesh, list: THREE.BufferGeometry[]) => { m.geometry.dispose(); m.geometry = list.length ? mergeGeometries(list.map(g => { const x = g.index ? g.toNonIndexed() : g; return x; }))! : new THREE.BufferGeometry(); m.visible = list.length > 0; m.userData.on = m.visible; }; join(this.extraPaint, paint); join(this.extraSolid, solid);
  }
  private drawPlate(text: string) {
    const mark = text + this.id; if (this.skin.text === mark) return; this.skin.text = mark; const c = this.skin.plateCanvas, x = c.getContext('2d')!; x.fillStyle = '#e9e8e0'; x.fillRect(0, 0, 512, 192); x.strokeStyle = '#1d4a35'; x.lineWidth = 10; x.strokeRect(8, 8, 496, 176); x.fillStyle = '#1d4a35'; x.textAlign = 'center'; x.font = "600 44px 'Barlow Condensed', sans-serif"; x.fillText('FH·7   ' + this.id.toUpperCase().slice(0, 3), 256, 58); x.font = "700 118px 'Barlow Condensed', sans-serif"; x.fillText(text.slice(0, 10).toUpperCase(), 256, 160, 470);
    this.skin.plateMap.needsUpdate = true;
  }
  /** 'cockpit' keeps only the bonnet, which the driver sees through the windscreen. */
  private shelf!: THREE.Mesh;
  /** From the driver's seat you could look between the dashboard and the windscreen into the nose of a low car. This dark curtain hangs behind the dashboard, and seen from the seat it ends exactly at the rear edge of the bonnet. */
  private closeGap(front: THREE.BufferGeometry) {
    const p = front.attributes.position, e = this.anchors.eye, n = 13, half = this.anchors.size.x * 0.44, edge = Array.from({ length: n }, () => ({ z: -1e9, y: 0 })), v = new THREE.Vector3(), at: number[] = [], index: number[] = [];
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = Math.round((v.x / half + 1) / 2 * (n - 1)); if (k < 0 || k >= n || v.y < e.y - 0.4 || e.z - v.z < 0.45) continue; if (v.z > edge[k].z) { edge[k].z = v.z; edge[k].y = v.y; } }
    for (let k = 0; k < n; k++) { const x = (k / (n - 1) * 2 - 1) * half, g = edge[k].z > -1e8 ? edge[k] : { z: e.z - 0.8, y: e.y - 0.25 }; const ahead = e.z - g.z, far = Math.max(1.12, ahead + 0.02), r = far / ahead, u = e.x + (x - e.x) * r, top = e.y + (g.y - e.y) * r + 0.006; at.push(u, top - 0.4, e.z - far, u, top, e.z - far); if (k) { const a = k * 2; index.push(a - 2, a, a - 1, a, a + 1, a - 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(index); g.computeVertexNormals(); return melt([new THREE.Mesh(g, new THREE.MeshBasicMaterial({ name: 'interior' }))]);
  }
  setView(v: ViewId) { const inCar = v === 'cockpit'; this.shelf.visible = inCar; for (const m of this.inside) m.visible = !inCar && m.userData.on !== false; this.spin.visible = this.calipers.visible = !inCar; for (const f of this.flames) f.userData.off = v !== 'chase'; this.cones.visible = !inCar; }

  update(dt: number, p: CarPose) {
    const u = this.u; this.blink = (this.blink + dt) % 0.8; const lit = this.blink < 0.4 ? 1 : 0; u.brake.value += ((p.brake ? 1 : 0) - u.brake.value) * Math.min(1, dt * 30 + (dt === 0 ? 1 : 0)); u.rev.value = p.reverse ? 1 : 0; u.indL.value = lit && (p.signal === -1 || p.signal === 2) ? 1 : 0; u.indR.value = lit && (p.signal === 1 || p.signal === 2) ? 1 : 0; u.tail.value = p.headlights ? 1 : 0.1; if (this.spot) { this.spot.intensity = p.headlights ? 260 * this.beam : 0; this.spot.distance = 90 + this.beam * 14; }
    if (p.backfire) this.pop = 1; this.pop = Math.max(0, this.pop - dt * 9); const fire = Math.max(p.nitro, this.pop * 0.8); u.flame.value = fire; for (const f of this.flames) { f.visible = fire > 0.02 && !f.userData.off; f.scale.set(1, 1, 0.35 + fire * 0.75 + Math.sin(this.blink * 90) * 0.08); }
    this.body.rotation.set(p.pitch, 0, -p.roll); this.body.position.y = p.heave - this.drop; const fade = p.ghost > 0 ? Math.sin(p.ghost * 9) * 0.5 + 0.5 : 1; this.body.visible = p.ghost <= 0 || fade > 0.35;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), s = new THREE.Vector3(); this.wheels.forEach((w, i) => { const v = p.speed * (w.front ? 1 : 1 + p.wheelspin); this.angle[i] = (this.angle[i] + v / w.r * dt) % (Math.PI * 2); const turn = w.front ? -p.steer : 0, flip = w.left ? Math.PI : 0; s.set(w.w / 0.36, w.r * 2, w.r * 2); e.set(w.left ? this.angle[i] : -this.angle[i], turn + flip, 0); this.spin.setMatrixAt(i, m.compose(w.at, q.setFromEuler(e), s)); e.set(0, turn + flip, 0); this.calipers.setMatrixAt(i, m.compose(w.at, q.setFromEuler(e), s)); }); this.spin.instanceMatrix.needsUpdate = this.calipers.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.group.removeFromParent(); this.group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); if (idle.length < 4) idle.push(this.skin); }
}
