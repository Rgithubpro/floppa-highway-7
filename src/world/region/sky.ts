// Sky, sun and air of the region at four times of day. Reflections come from CC0 photos by Poly Haven (in @pmndrs/assets), set to the same brightness as the drawn sky.
import * as THREE from 'three/webgpu';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { cameraPosition, exp, float, fog, fract, max, mix, mx_noise_float, positionWorld, positionWorldDirection, pow, sin, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { damp } from '../../core/math.ts';
import type { Frame } from '../../engine/frame.ts';
import { StreetLights } from '../../engine/lightField.ts';
import { uFogColor, uRain, uTime } from '../../engine/uniforms.ts';
import { settings } from '../../meta/store.ts';
import type { WorldContext, WorldPart } from '../part.ts';
import { uLeafLight, uLeafSun } from './flora.ts';
import { noiseMap } from './terrain.ts';

type Tod = Frame['tod'];
interface Air { sun: [azimuth: number, height: number]; light: [number, number, number]; power: number; top: [number, number, number]; edge: [number, number, number]; haze: [number, number, number]; range: number; fill: number; env: () => Promise<unknown>; envPower: number; cloud: number; day: number }
export const AIR: Record<Tod, Air> = {
  morning: { sun: [78, 15], light: [1, 0.76, 0.52], power: 3.4, top: [0.17, 0.31, 0.56], edge: [0.86, 0.74, 0.64], haze: [0.66, 0.64, 0.64], range: 1900, fill: 1.3, env: () => import('@pmndrs/assets/hdri/dawn.exr.js'), envPower: 1.15, cloud: 0.5, day: 0.86 },
  day: { sun: [222, 47], light: [1, 0.95, 0.86], power: 3.9, top: [0.10, 0.25, 0.60], edge: [0.58, 0.72, 0.90], haze: [0.52, 0.65, 0.82], range: 5200, fill: 1.5, env: () => import('@pmndrs/assets/hdri/park.exr.js'), envPower: 1.5, cloud: 0.58, day: 1 },
  sunset: { sun: [282, 8], light: [1, 0.49, 0.2], power: 3.6, top: [0.11, 0.15, 0.34], edge: [1.05, 0.5, 0.22], haze: [0.6, 0.36, 0.27], range: 3000, fill: 1.0, env: () => import('@pmndrs/assets/hdri/sunset.exr.js'), envPower: 0.85, cloud: 0.62, day: 0.5 },
  night: { sun: [308, 38], light: [0.55, 0.68, 1], power: 0.95, top: [0.006, 0.011, 0.03], edge: [0.034, 0.038, 0.062], haze: [0.018, 0.021, 0.035], range: 1500, fill: 1.0, env: () => import('@pmndrs/assets/hdri/night.exr.js'), envPower: 0.05, cloud: 0.5, day: 0 },
};
const photos = new Map<Tod, Promise<{ tex: THREE.DataTexture; mean: number }>>();
/** A sky photo and how bright it is on average. */
const photo = (t: Tod) => { let p = photos.get(t); if (!p) photos.set(t, p = AIR[t].env().then(m => new EXRLoader().loadAsync((m as { default: string }).default)).then(tex => { tex.mapping = THREE.EquirectangularReflectionMapping; const d = tex.image.data as unknown as Uint16Array | Float32Array, half = d instanceof Uint16Array; let sum = 0, n = 0; const cap = half ? THREE.DataUtils.toHalfFloat(5) : 5; for (let i = 0; i < d.length; i++) if ((i & 3) !== 3 && (d[i] > cap || d[i] !== d[i])) d[i] = cap; /* the game has its own sun */ for (let i = 0; i < d.length - 3; i += 4 * 37) { const v = (k: number) => half ? THREE.DataUtils.fromHalfFloat(d[i + k]) : d[i + k]; sum += Math.min(8, v(0) * 0.3 + v(1) * 0.6 + v(2) * 0.1); n++; } return { tex, mean: Math.max(1e-3, sum / n) }; })); return p; };

export function createRegionSky({ scene, engine }: WorldContext): WorldPart {
  const size = engine.preset.shadows, sun = new THREE.DirectionalLight(0xffffff, 3), hemi = new THREE.HemisphereLight(0xffffff, 0x4a4636, 0.5), dir = new THREE.Vector3(0, 1, 0), uDir = uniform(dir), uSun = uniform(new THREE.Color()), uTop = uniform(new THREE.Color()), uEdge = uniform(new THREE.Color()), uRange = uniform(5000), uCloud = uniform(0.5), uNight = uniform(0); let csm: CSMShadowNode | null = null, tod: Tod | null = null, strength = 0.5, fov = 0, aspect = 0;
  if (size) { sun.castShadow = true; sun.shadow.mapSize.set(size, size); const c = sun.shadow.camera; c.near = 1; c.far = 700; sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.06; sun.shadow.radius = 3; csm = new CSMShadowNode(sun, { cascades: size >= 2048 ? 3 : 2, maxFar: size >= 2048 ? 260 : 130, mode: 'custom', lightMargin: 220, customSplitsCallback: ((n: number, _near: number, _far: number, out: number[]) => { out.length = 0; for (const v of n === 3 ? [0.075, 0.28, 1] : [0.16, 1]) out.push(v); }) as never }); csm.fade = true; (sun.shadow as unknown as { shadowNode: unknown }).shadowNode = csm; }
  scene.add(sun, sun.target, hemi, new StreetLights());
  // Air: far things take on the colour of the sky behind them, warmer towards the sun, thicker down low.
  const to: any = (positionWorld as any).sub(cameraPosition), away = to.length(), view = to.div(away.max(0.01)), glow = pow(max(view.dot(uDir), 0), 6).mul(0.45), low = smoothstep(260, -20, (positionWorld as any).y).mul(0.55).add(0.6); scene.fogNode = fog(mix(uFogColor as any, (uSun as any).mul(0.42), glow), exp(away.div(uRange).mul(low).mul((uRain as any).mul(1.6).add(1)).pow(1.15).negate()).oneMinus()) as any;
  const d: any = positionWorldDirection, up = d.y.max(0), flat = d.xz.div(up.add(0.09)), T = noiseMap(), c1: any = texture(T, flat.mul(0.028).add(vec2((uTime as any).mul(0.00042), 0))), c2: any = texture(T, flat.mul(0.085).add(vec2((uTime as any).mul(0.0009), 0.4))), c3: any = texture(T, flat.mul(0.31)), body = c1.r.mul(0.62).add(c2.g.mul(0.27)).add(c3.r.mul(0.11)), cover = smoothstep(float(1).sub(uCloud), float(1.18).sub(uCloud), body).mul(up.smoothstep(0.015, 0.16));
  const s = max(d.dot(uDir), 0), disc = smoothstep(0.99955, 0.99985, s), halo = pow(s, 420).mul(0.9).add(pow(s, 24).mul(0.22)).add(pow(s, 5).mul(0.08)), base = mix(uEdge as any, uTop, up.pow(0.42).clamp()), lit = mix((uEdge as any).mul(0.62).add((uTop as any).mul(0.35)), (uSun as any).mul(0.30).add((uEdge as any).mul(0.55)), smoothstep(0.75, 0.38, body.sub(c2.r.mul(0.25)).add(0.1)).mul(0.75).add(pow(s, 8).mul(0.6)));
  const cell = d.mul(210), star = step(0.9962, fract(sin(cell.floor().dot(vec3(12.99, 78.23, 37.7))).mul(43758.5))).mul(smoothstep(0.4, 0.1, cell.fract().sub(0.5).length())).mul(up.smoothstep(0.04, 0.3)).mul(uNight).mul(cover.oneMinus()), sky = mix(base, uFogColor as any, up.smoothstep(0.10, 0.0).mul(0.8)).add((uSun as any).mul(halo).mul(uNight.mul(-0.8).add(1) as any)); scene.backgroundNode = mix(sky, lit, cover.mul(0.92)).add((uSun as any).mul(disc).mul(mix(float(9), float(6), uNight)).mul(cover.oneMinus())).add(star.mul(0.7)).mul((uRain as any).mul(-0.45).add(1)) as any; void mx_noise_float;
  const set = (t: Tod) => { tod = t; const A = AIR[t], a = A.sun[0] * Math.PI / 180, e = A.sun[1] * Math.PI / 180; dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); uDir.value.copy(dir); sun.color.setRGB(...A.light); (uSun.value as THREE.Color).setRGB(...A.light).multiplyScalar(A.power); uLeafSun.value.copy(dir); (uLeafLight.value as THREE.Color).copy(uSun.value as THREE.Color); (uTop.value as THREE.Color).setRGB(...A.top); (uEdge.value as THREE.Color).setRGB(...A.edge); (uFogColor.value as THREE.Color).setRGB(...A.haze); uRange.value = A.range; uCloud.value = A.cloud; uNight.value = t === 'night' ? 1 : 0; hemi.color.setRGB(...A.top).lerp(new THREE.Color().setRGB(...A.edge), 0.72)  .multiplyScalar(t === 'night' ? 4 : 1.15); hemi.groundColor.setRGB(0.19, 0.17, 0.11).multiplyScalar(t === 'night' ? 0.12 : 1); void photo(t).then(p => { if (tod === t) { scene.environment = p.tex; strength = A.envPower / p.mean * 0.55; } }); };
  return {
    async load() { const t = settings.value.regionTime, p = await photo(t); scene.environment = p.tex; strength = AIR[t].envPower / p.mean * 0.55; scene.environmentIntensity = strength; },
    update(f) {
      if (tod !== f.tod) set(f.tod); const A = AIR[f.tod], open = 1 - f.tunnel, dull = 1 - f.rain * 0.75, k = f.dt || 1; sun.intensity = A.power * open * dull; hemi.intensity = A.fill * (0.25 + 0.75 * open) * (1 + f.rain * 0.4); scene.environmentIntensity = damp(scene.environmentIntensity, strength * (0.15 + 0.85 * open) * (1 - f.rain * 0.3) * 0.17, 5, k);
      sun.target.position.set(f.x, f.y, f.z); sun.position.copy(sun.target.position).addScaledVector(dir, 200); const c = f.camera; if (csm && (csm as unknown as { mainFrustum: unknown }).mainFrustum && (Math.abs(c.fov - fov) > 1.5 || c.aspect !== aspect)) { fov = c.fov; aspect = c.aspect; csm.updateFrustums(); }
    },
    dispose() { csm?.dispose(); sun.dispose(); },
  };
}
