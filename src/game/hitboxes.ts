// Test mode: draws the exact solid box around the player and every car nearby, and the wider zone that counts near misses.
import * as THREE from 'three/webgpu';
import { TIGHT, separation, hull } from '../sim/collide.ts';
import { RoamSession } from '../sim/roam.ts';
import { RULES } from '../sim/scoring.ts';
import type { Session } from '../sim/session.ts';
import { VEHICLES } from '../sim/traffic.ts';

const LOW = 0.18;      // the solid box starts above the ground, so that kerbs and slopes never count as a hit
export class HitBoxes {
  private line: THREE.LineSegments | null = null; private at = new Float32Array(64 * 24 * 2 * 3); private tint = new Float32Array(64 * 24 * 2 * 3); private n = 0;
  private box(x: number, y: number, z: number, h: number, w: number, l: number, top: number, color: [number, number, number]) {
    const c = Math.cos(h), s = Math.sin(h), p = [[-w, -l], [w, -l], [w, l], [-w, l]].map(([a, b]) => [x + c * a + s * b, z + s * a - c * b]), put = (i: number, yy: number) => { if (this.n * 3 + 3 > this.at.length) return; this.at.set([p[i][0], yy, p[i][1]], this.n * 3); this.tint.set(color, this.n * 3); this.n++; };
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; for (const yy of [y + LOW, y + top]) { put(i, yy); put(j, yy); } put(i, y + LOW); put(i, y + top); }
  }
  update(on: boolean, scene: THREE.Scene, s: Session, me: THREE.Vector3) {
    if (!on) { if (this.line) this.line.visible = false; return; }
    if (!this.line) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage)); this.line = new THREE.LineSegments(g, new THREE.LineBasicNodeMaterial({ vertexColors: true, depthTest: false, transparent: true, fog: false })); this.line.frustumCulled = false; this.line.renderOrder = 20; }
    if (this.line.parent !== scene) scene.add(this.line); this.line.visible = true; this.n = 0; const c = s.car, sp = c.spec, o = { x: 0, z: 0 }, roam = s instanceof RoamSession ? s : null, h = roam ? roam.heading + c.slide * 0.5 : s.route.place(c.s, c.d, o) + c.yaw + c.slide * 0.5, mine = hull(me.x, -me.z, h, sp.halfWidth, sp.halfLength); this.box(me.x, me.y, me.z, h, sp.halfWidth * TIGHT.width, sp.halfLength * TIGHT.length, 1.1, [0.2, 1, 1]); this.box(me.x, me.y, me.z, h, sp.halfWidth * TIGHT.width + RULES.nearGap, sp.halfLength * TIGHT.length, 0.3, [0.1, 0.4, 0.5]);
    for (const t of s.cars) { if (t.id < 0) continue; const T = VEHICLES[t.type]; let x: number, y = 0, z: number, a: number; if (t.at) ({ x, y, z, h: a } = t.at); else { a = s.route.place(t.s, t.d, o) + t.yaw; x = o.x; z = o.z; } if (Math.hypot(x - me.x, z - me.z) > 70) continue; const gap = separation(mine, hull(x, -z, a, T.halfWidth, T.halfLength)); this.box(x, y, z, a, T.halfWidth * TIGHT.width, T.halfLength * TIGHT.length, T.height * 0.9, gap < 0.02 ? [1, 0.1, 0.1] : gap < RULES.nearGap ? [1, 0.7, 0.1] : [0.3, 1, 0.4]); }
    const g = this.line.geometry; g.setDrawRange(0, this.n); g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
  }
}
