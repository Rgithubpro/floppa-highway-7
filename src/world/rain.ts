// Rain in the air for both skies: thin streaks in a box that travels with the camera, tilted by our own speed and thicker at the edges of the view. Also fine mist near the ground.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, float, fract, mix, normalize, positionLocal, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { Rng } from '../core/math.ts';
import { noVelocity } from '../engine/engine.ts';
import type { Frame } from '../engine/frame.ts';
import { uDay, uRain, uSpeed, uTime, uTunnel } from '../engine/uniforms.ts';

export class Rain {
  readonly mesh: THREE.Mesh; private g = new THREE.InstancedBufferGeometry(); private forward = uniform(new THREE.Vector3(0, 0, -1));
  constructor(scene: THREE.Scene, details: number) {
    const rng = new Rng(5), N = Math.round(2000 * details), base = new Float32Array(N * 3), g = this.g, quad = new THREE.PlaneGeometry(1, 1), forward = this.forward; for (let i = 0; i < base.length; i++) base[i] = rng.unit();
    g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv); g.setAttribute('seed', new THREE.InstancedBufferAttribute(base, 3)); g.instanceCount = N;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }), b: any = attribute('seed', 'vec3'), box = vec3(26, 13, 40), fall = vec3(0.9, -11, 0.4), rel = fall.sub((forward as any).mul(uSpeed)), centre = (cameraPosition as any).add((forward as any).mul(15)), drop = fract(b.add(vec3((uTime as any).mul(0.035), (uTime as any).mul(-0.85), 0)).sub(centre.div(box))).sub(0.5).mul(box).add(centre), axis = normalize(rel), to = drop.sub(cameraPosition), view = normalize(to), side = normalize(axis.cross(view)), pl: any = positionLocal;
    // Looking straight ahead a drop is a dot; to the sides it is a long streak. So the middle of the screen stays readable by itself, and is thinned a little more.
    const v4: any = (cameraViewMatrix as any).mul(vec3(view) as any), edge = smoothstep(0.08, 0.5, v4.xy ? v4.xy.length() : float(0.4)).mul(0.75).add(0.25), share = smoothstep(b.z.mul(0.9), b.z.mul(0.9).add(0.1), uRain);
    m.positionNode = drop.add(side.mul(pl.x.mul(0.011))).add(axis.mul(pl.y.mul(float(0.45).add(uSpeed.mul(0.02))))); m.colorNode = mix(vec3(0.34, 0.38, 0.46), vec3(0.62, 0.66, 0.7), uDay).mul(float(0.5).sub(pl.y.abs()).mul(2)).mul(share).mul(edge).mul((uTunnel as any).oneMinus()).mul(0.75); m.mrtNode = noVelocity(); void uv; this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; scene.add(this.mesh);
  }
  update(f: Frame) { this.forward.value.set(Math.sin(f.heading), 0, -Math.cos(f.heading)); this.mesh.visible = f.rain > 0.02 && f.tunnel < 0.98; }
  dispose() { this.mesh.removeFromParent(); this.g.dispose(); }
}
