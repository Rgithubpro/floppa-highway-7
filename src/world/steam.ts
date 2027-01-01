// Steam that rises from manholes and vents: soft puffs that grow, drift with the wind and fade. All of them are one draw call and move on the graphics card.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, float, fract, mix, positionGeometry, positionWorld, smoothstep, texture, varying, vec2, vec3 } from 'three/tsl';
import { hash01 } from '../core/math.ts';
import { noVelocity } from '../engine/engine.ts';
import { DETAIL_LAYER } from '../engine/frame.ts';
import { uDay, uFogColor, uTime } from '../engine/uniforms.ts';
import { noiseMap } from './region/terrain.ts';

/** spots: x, y, z, size of the cloud in metres, and the light on it (0 warm .. 1 cool). */
export function steam(spots: [number, number, number, number, number][]): THREE.Mesh {
  const PUFFS = 7, g = new THREE.InstancedBufferGeometry(), a = new Float32Array(spots.length * PUFFS * 4), b = new Float32Array(spots.length * PUFFS * 4); spots.forEach((s, i) => { for (let k = 0; k < PUFFS; k++) { const n = (i * PUFFS + k) * 4; a.set([s[0], s[1], s[2], s[3]], n); b.set([k / PUFFS + hash01(i, 3), hash01(i, k, 5), s[4], hash01(i, k, 9)], n); } });
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('at', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('how', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = spots.length * PUFFS;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), A: any = attribute('at', 'vec4'), B: any = attribute('how', 'vec4'), t: any = fract((uTime as any).mul(B.w.mul(0.05).add(0.11)).add(B.x)), pl: any = positionGeometry, right = vec3((cameraViewMatrix as any)[0].x, (cameraViewMatrix as any)[1].x, (cameraViewMatrix as any)[2].x), size = A.w.mul(t.mul(0.75).add(0.2)), off = vec3(t.mul(t).mul(0.9).add(B.y.sub(0.5).mul(0.3)), t.mul(1.5), t.mul(t).mul(0.5).add(B.w.sub(0.5).mul(0.3))).mul(A.w);
  m.positionNode = A.xyz.add(off).add(right.mul(pl.x).mul(size)).add(vec3(0, pl.y, 0).mul(size)); const e: any = varying(pl.xy) as any, life: any = varying(smoothstep(0, 0.15, t).mul(smoothstep(1, 0.45, t)).mul(smoothstep(3, 9, A.xyz.sub(cameraPosition).length()))), n: any = texture(noiseMap(), vec2(e.x, e.y).mul(0.09).add(varying(vec2(B.y.mul(7), B.w.mul(5).sub(t.mul(0.12)))) as any)), near = (positionWorld as any).sub(cameraPosition).length();
  m.colorNode = mix(mix(vec3(0.34, 0.25, 0.17), vec3(0.25, 0.29, 0.34), varying(B.z) as any), (uFogColor as any).mul(1.15), uDay) as any; m.opacityNode = smoothstep(1, 0.1, e.length()).mul(smoothstep(0.28, 0.72, n.r.mul(0.65).add(n.g.mul(0.35)))).mul(life).mul(float(0.5).sub((uDay as any).mul(0.2))).mul(smoothstep(320, 160, near)); m.mrtNode = noVelocity(); const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.layers.set(DETAIL_LAYER); return mesh;
}
