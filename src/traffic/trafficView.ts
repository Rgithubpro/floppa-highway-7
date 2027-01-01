// Draws all other vehicles: one instanced mesh per type and distance, lights driven per car, light pools and soft shadows below.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, instancedBufferAttribute, max, positionWorld, smoothstep, uv, vec2, vec3 } from 'three/tsl';
import { hash01, mod } from '../core/math.ts';
import { type Engine, noVelocity } from '../engine/engine.ts';
import { uDay } from '../engine/uniforms.ts';
import { getRoute } from '../world/route.ts';
import type { Frame } from '../engine/frame.ts';
import { type TrafficCar, VEHICLES } from '../sim/traffic.ts';
import { K, LIGHT, loadModel, melt, meltedMaterial } from '../vehicles/modelKit.ts';

const PAINTS = [0xb9bdc2, 0x0b0c0f, 0xd8d8d4, 0x2b3038, 0x14264a, 0x5a0f12, 0x4a4438, 0x17332a], TAXI = [0x0c0d10, 0x10204a, 0x7a5a0c], WORK = [0xd8d8d4, 0x20406a, 0x7a1a14, 0x1f4a34, 0x8a8f96], NEAR = 40;
const paintOf = (type: number, color: number) => { const n = VEHICLES[type].name; return n === 'taxi' ? TAXI[color % 3] : ['van', 'truck', 'semi', 'bus'].includes(n) ? WORK[color % 5] : PAINTS[color % 8]; };
interface Batch { mesh: THREE.InstancedMesh; tint: THREE.InstancedBufferAttribute; lamps: THREE.InstancedBufferAttribute; n: number }

export class TrafficView {
  readonly group = new THREE.Group(); private batches: [Batch, Batch][][] = []; private all: Batch[] = []; private shadow!: THREE.InstancedMesh; private pool!: THREE.InstancedMesh; private poolTint!: THREE.InstancedBufferAttribute; private oncoming: { s: number; lane: number; v: number; type: number; color: number; seed: number }[] = []; private blink = 0; private ready = false; private route = '';
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3(1, 1, 1); private c = new THREE.Color(); private o = { x: 0, z: 0 }; private e = new THREE.Euler(); private on!: Frame['route'];
  constructor(_engine: Engine) {}
  async load() {
    if (this.ready) return; const [cars, heavy] = await Promise.all([loadModel('traffic.glb'), loadModel('heavy.glb')]), cap = 90, find = (n: string) => cars.getObjectByName(n) ?? heavy.getObjectByName(n);
    const make = (name: string): Batch => {
      const g = melt([find(name)]), tint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3), lamps = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); tint.setUsage(THREE.DynamicDrawUsage); lamps.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aTint', tint); g.setAttribute('aLamps', lamps);
      const a: any = attribute('aLamps', 'vec4'), mat = meltedMaterial([[K.paint, attribute('aTint', 'vec3')]], [[K.head, LIGHT.head.mul(24)], [K.tail, LIGHT.tail.mul(a.x.mul(5).add(2.6))], [K.brake, LIGHT.brake.mul(a.x.mul(14).add(0.3))], [K.indL, LIGHT.ind.mul(a.y.mul(12))], [K.indR, LIGHT.ind.mul(a.z.mul(12))], [K.sign, vec3(1, 0.72, 0.35).mul(2.2)]]);
      const mesh = new THREE.InstancedMesh(g, mat, cap); mesh.frustumCulled = false; mesh.count = 0; mesh.castShadow = !name.endsWith('_lod'); mesh.receiveShadow = true; this.group.add(mesh); const b = { mesh, tint, lamps, n: 0 }; this.all.push(b); return b;
    };
    // Some kinds come in two looks; which one a car gets follows from its own number, so it never changes on the road.
    this.batches = VEHICLES.map(v => [v.name, v.name + '2'].filter(find).map(n => [make(n), make(n + '_lod')]));
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), q: any = (uv() as any).sub(0.5).mul(2), shade = new THREE.MeshBasicNodeMaterial({ color: 0, transparent: true, depthWrite: false }); shade.opacityNode = smoothstep(1, 0.55, max(abs(q.x), abs(q.y))).mul(smoothstep(1.25, 0.7, q.length())).mul(0.85); shade.mrtNode = noVelocity(); this.shadow = new THREE.InstancedMesh(quad, shade, 200); this.shadow.renderOrder = 1;
    this.poolTint = new THREE.InstancedBufferAttribute(new Float32Array(400 * 3), 3); const lit = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), far = smoothstep(260, 60, (positionWorld as any).sub(cameraPosition).length()); lit.colorNode = (instancedBufferAttribute(this.poolTint, 'vec3') as any).mul(smoothstep(1, 0, vec2(q.x, q.y).length()).pow(2)).mul(far).mul((uDay as any).oneMinus()); lit.mrtNode = noVelocity(); this.pool = new THREE.InstancedMesh(quad, lit, 400); this.pool.renderOrder = 2;
    for (const m of [this.shadow, this.pool]) { m.frustumCulled = false; m.count = 0; this.group.add(m); } this.ready = true;
  }
  private put(f: Frame, s: number, d: number, yaw: number, type: number, color: number, brake: number, signal: number, back: boolean, seed: number, at?: TrafficCar['at']) {
    const T = VEHICLES[type], h = at ? at.h : this.on.place(s, d, this.o); if (at) { this.o.x = at.x; this.o.z = at.z; } const y = at ? at.y : 0, gap = f.roam ? Math.hypot(this.o.x - f.x, this.o.z - f.z) : Math.abs(s - f.s), looks = this.batches[type], b = looks[Math.floor(seed * 7.99) % looks.length][gap < NEAR ? 0 : 1]; if (b.n >= 90) return; const a = h + yaw + (back ? Math.PI : 0); this.q.setFromEuler(this.e.set(at ? Math.atan(at.p) : 0, -a, 0, 'YXZ')); this.p.set(this.o.x, y, this.o.z); this.s.set(1, 1, 1); this.m.compose(this.p, this.q, this.s); b.mesh.setMatrixAt(b.n, this.m); this.c.set(paintOf(type, color)); b.tint.setXYZ(b.n, this.c.r, this.c.g, this.c.b); const on = this.blink < 0.4 ? 1 : 0; b.lamps.setXYZW(b.n, brake, signal < 0 || signal === 2 ? on : 0, signal > 0 ? on : 0, 0); b.n++;
    if (gap > 260) return; if (this.shadow.count < 200) { this.p.y = y + 0.02; this.s.set(T.halfWidth * 2 + 0.5, 1, T.halfLength * 2 + 0.5); this.shadow.setMatrixAt(this.shadow.count++, this.m.compose(this.p, this.q, this.s)); }
    const fx = Math.sin(a), fz = -Math.cos(a), spill = (ahead: number, w: number, l: number, r: number, g: number, bl: number) => { if (this.pool.count >= 400) return; const n = this.pool.count++; this.p.set(this.o.x + fx * ahead, y + 0.024 + (at ? at.p * ahead : 0), this.o.z + fz * ahead); this.s.set(w, 1, l); this.pool.setMatrixAt(n, this.m.compose(this.p, this.q, this.s)); this.poolTint.setXYZ(n, r, g, bl); };
    spill(T.halfLength + 6.5, 5.5, 13, 0.30, 0.33, 0.38); const k = 0.10 + brake * 0.35; spill(-T.halfLength - 0.9, 3.2, 3.4, k, k * 0.05, k * 0.03);
    // Indicators light up the road beside the car, and the barrier when it drives right next to it.
    if (on && signal && gap < 140) for (const side of [-1, 1]) {
      if (signal !== 2 && Math.sign(signal) !== side) continue; const cx = Math.cos(a), cz = Math.sin(a), out = side * (T.halfWidth + 0.7); this.o.x += cx * out; this.o.z += cz * out; spill(0, 2.6, T.halfLength * 2 + 3, 0.42, 0.17, 0.01); this.o.x -= cx * out; this.o.z -= cz * out;
      const room = at || back ? 99 : this.on.wall - 0.1 - side * d; if (room > T.halfWidth + 4.6 || room < T.halfWidth || this.pool.count >= 400) continue;
      const n = this.pool.count++, near = 1 - (room - T.halfWidth) / 6; this.p.set(this.o.x + Math.cos(h) * side * room, 0.5, this.o.z + Math.sin(h) * side * room); this.s.set(1.5, 1, T.halfLength * 2 + 3.5); this.q.setFromEuler(this.e.set(0, -h, side * Math.PI / 2, 'YXZ')); this.pool.setMatrixAt(n, this.m.compose(this.p, this.q, this.s)); this.poolTint.setXYZ(n, 0.9 * near, 0.36 * near, 0.02 * near);
    }
  }
  /** `late`: how far the picture is behind the physics, in seconds. */
  update(cars: readonly TrafficCar[], f: Frame, late = 0) {
    if (!this.ready) return; this.blink = (this.blink + f.dt) % 0.8; for (const b of this.all) b.n = 0; this.shadow.count = this.pool.count = 0; const r = this.on = f.roam ? getRoute('region') : f.route, here = f.roam ? f.roam.s : f.s;
    if (this.route !== r.id) { this.route = r.id; this.oncoming = Array.from({ length: r.lanes * 9 }, (_, i) => { const x = hash01(i, 77), type = x < 0.3 ? 0 : x < 0.45 ? 1 : x < 0.62 ? 2 : x < 0.72 ? 3 : x < 0.8 ? 4 : x < 0.9 ? 5 : x < 0.95 ? 6 : x < 0.98 ? 7 : 8, lane = i % r.lanes; return { s: here + i * 820 / (r.lanes * 9) - 120, lane, v: (24 + lane * 1.5) * VEHICLES[type].pace, type, color: Math.floor(hash01(i, 5) * 8), seed: hash01(i, 9) }; }); }
    for (const c of cars) if (c.id >= 0) { const at = c.at ? { ...c.at, x: c.at.x - Math.sin(c.at.h) * c.speed * late, z: c.at.z + Math.cos(c.at.h) * c.speed * late } : undefined; this.put(f, c.s - c.speed * late, c.d, c.yaw, c.type, c.color, c.accel < -0.9 || c.hurt ? 1 : 0, c.hurt ? 2 : c.signal, false, c.seed, at); }
    // Oncoming traffic only has to look right: every lane moves at one speed, so nobody can run into anybody.
    if (!f.roam || f.roam.off < 500) for (const c of this.oncoming) { c.s -= (24 + c.lane * 1.5) * f.dt; const rel = mod(c.s - here + 140, 820) - 140; c.s = here + rel; this.put(f, c.s, r.oncoming - r.laneCenter(c.lane), 0, c.type, c.color, 0, 0, true, c.seed); }
    for (const b of this.all) { b.mesh.count = b.n; b.mesh.visible = b.n > 0; if (b.n) { b.mesh.instanceMatrix.needsUpdate = true; b.tint.needsUpdate = true; b.lamps.needsUpdate = true; } } this.shadow.instanceMatrix.needsUpdate = this.pool.instanceMatrix.needsUpdate = this.poolTint.needsUpdate = true;
  }
}
