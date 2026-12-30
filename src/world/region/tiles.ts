// Collects many small pieces into a few big meshes, one set per square of 480 m.
import * as THREE from 'three/webgpu';
import type { Frame } from '../../engine/frame.ts';
import { Builder } from '../kit.ts';
import type { Route } from '../route.ts';

const SIZE = 480;
export interface Set4 { solid: Builder; facade: Builder; sign: Builder; small: Builder }
export class Tiles {
  private map = new Map<string, Set4>(); private meshes: { m: THREE.Mesh; far: number }[] = []; private any: Route;
  constructor(route: Route) { this.any = route; }
  /** The builders for a place. Pass a road to build in its coordinates; without one use world positions. */
  at(x: number, z: number, route?: Route): Set4 { const key = `${Math.floor(x / SIZE)}/${Math.floor(z / SIZE)}`; let t = this.map.get(key); if (!t) this.map.set(key, t = { solid: new Builder(this.any), facade: new Builder(this.any, true), sign: new Builder(this.any, true), small: new Builder(this.any) }); if (route) t.solid.route = t.facade.route = t.sign.route = t.small.route = route; return t; }
  finish(parent: THREE.Object3D, mats: Record<keyof Set4, THREE.Material>) { for (const t of this.map.values()) for (const k of ['solid', 'facade', 'sign', 'small'] as const) { if (t[k].empty) continue; const m = new THREE.Mesh(t[k].geometry(), mats[k]); m.receiveShadow = true; m.castShadow = k !== 'sign'; m.matrixAutoUpdate = false; parent.add(m); this.meshes.push({ m, far: k === 'small' ? 420 : 2300 }); } this.map.clear(); }
  update(f: Frame) { for (const { m, far } of this.meshes) { const c = m.geometry.boundingSphere!; m.visible = Math.hypot(c.center.x - f.x, c.center.z - f.z) < far + c.radius; } }
  dispose() { for (const { m } of this.meshes) { m.geometry.dispose(); m.removeFromParent(); } this.meshes.length = 0; }
}
