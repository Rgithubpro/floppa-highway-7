// Sky, moon, fog, rain, and the reflections of the night. The sky picture is a CC0 photo from Poly Haven ("night" in @pmndrs/assets).
import * as THREE from 'three/webgpu';
import { skyPhoto } from '../photo.ts';
import { attribute, cameraPosition, equirectUV, exp, float, fog, fract, max, mix, mx_noise_float, normalize, positionLocal, positionWorld, positionWorldDirection, pow, sin, smoothstep, step, texture, uniform, vec3 } from 'three/tsl';
import { Rng, damp } from '../../core/math.ts';
import { noVelocity } from '../../engine/engine.ts';
import { StreetLights } from '../../engine/lightField.ts';
import { uDusk, uFogColor, uRain, uSpeed, uTime, uTunnel } from '../../engine/uniforms.ts';
import type { WorldContext, WorldPart } from '../part.ts';

const FOG = { harbour: 0x20160f, lowrise: 0x1d1512, neon: 0x1a1424, oldtown: 0x15130f, tower: 0x10161f, waterfront: 0x14161c, none: 0x1c1710 } as const;
let photo: ReturnType<typeof skyPhoto> | null = null;
const loadPhoto = () => (photo ??= skyPhoto(import('@pmndrs/assets/hdri/night.exr.js'), 3));

/** Mean light from the night sky and the glow of the city. */
const AMBIENT = 0.035;
export function createSky({ scene, engine }: WorldContext): WorldPart {
  const moon = new THREE.DirectionalLight(0x9fb4e8, 0.9), dir = new THREE.Vector3(-0.62, 0.62, 0.48).normalize(), goal = new THREE.Color(), size = engine.preset.shadows, forward = uniform(new THREE.Vector3(0, 0, -1));
  if (size) { moon.castShadow = true; moon.shadow.mapSize.set(size, size); const c = moon.shadow.camera; c.left = c.bottom = -34; c.right = c.top = 34; c.near = 1; c.far = 160; moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.05; moon.shadow.radius = 5; }
  scene.add(moon, moon.target, new StreetLights()); const fill = new THREE.HemisphereLight(0x31405f, 0x1d1712, 0.55); scene.add(fill);
  const dist: any = (positionWorld as any).sub(cameraPosition).length(), dense = mix(float(0.0016), float(0.0032), uRain).mul(engine.preset.drawDistance < 500 ? 1.5 : 1); scene.fogNode = fog(mix(uFogColor, vec3(0.16, 0.13, 0.17), uDusk), exp(dist.mul(dense).pow(1.35).negate()).oneMinus()) as any;
  const rng = new Rng(5), N = Math.round(1400 * engine.preset.details), base = new Float32Array(N * 3); for (let i = 0; i < base.length; i++) base[i] = rng.unit();
  // Rain: thin streaks in a box that travels with the camera, tilted by our own speed. The same specks drift as dust when it is dry.
  const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv); g.setAttribute('seed', new THREE.InstancedBufferAttribute(base, 3)); g.instanceCount = N;
  const rain = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), b: any = attribute('seed', 'vec3'), box = vec3(26, 13, 40), fall = vec3(0, -11, 0), rel = fall.sub(forward.mul(uSpeed)), centre = (cameraPosition as any).add(forward.mul(15)), drop = fract(b.add(vec3(0, (uTime as any).mul(-0.85), 0)).sub(centre.div(box))).sub(0.5).mul(box).add(centre), axis = normalize(rel), view = normalize(drop.sub(cameraPosition)), side = normalize(axis.cross(view)), pl: any = positionLocal;
  rain.positionNode = drop.add(side.mul(pl.x.mul(0.012))).add(axis.mul(pl.y.mul(float(0.5).add(uSpeed.mul(0.018))))); rain.colorNode = vec3(0.34, 0.38, 0.46).mul(float(0.5).sub(pl.y.abs()).mul(2)).mul(uRain).mul((uTunnel as any).oneMinus()).mul(0.7); rain.mrtNode = noVelocity(); const drops = new THREE.Mesh(g, rain); drops.frustumCulled = false; drops.renderOrder = 8; scene.add(drops);
  let strength = 0;
  return {
    async load() {
      const { tex: t, mean } = await loadPhoto(); scene.environment = t; strength = AMBIENT / mean; scene.environmentIntensity = strength; const d: any = positionWorldDirection, up = d.y.max(0), img: any = texture(t, equirectUV(d)).rgb, cloud = mx_noise_float(vec3(d.x.div(up.add(0.12)).mul(1.1), d.z.div(up.add(0.12)).mul(1.1), (uTime as any).mul(0.004))).mul(0.5).add(0.5).smoothstep(0.35, 0.85);
      const cell = d.mul(210), star = step(0.9965, fract(sin(cell.floor().dot(vec3(12.99, 78.23, 37.7))).mul(43758.5))).mul(smoothstep(0.4, 0.1, cell.fract().sub(0.5).length())).mul(up.smoothstep(0.1, 0.5)), haze = pow(up.oneMinus().clamp(), 7), glow = max(uFogColor as any, 0).mul(2.1), night = img.mul(0.05).add(vec3(0.004, 0.006, 0.014)).add(cloud.mul(0.55).add(0.1).mul(glow).mul(0.5)).add(star.mul(cloud.oneMinus()).mul(0.5)).add(glow.mul(haze).mul(1.15)), low = mix(vec3(0.5, 0.22, 0.16), vec3(0.06, 0.09, 0.22), up.pow(0.45)), dusk = low.mul(mix(float(0.75), float(1.2), cloud));
      scene.backgroundNode = mix(night, dusk, uDusk) as any;
    },
    update(f) {
      const sec = f.route.sectionAt(f.s + 40); goal.set(FOG[sec.city]); (uFogColor.value as THREE.Color).lerp(goal, f.dt ? 1 - Math.exp(-0.8 * f.dt) : 1); forward.value.set(Math.sin(f.heading), 0, -Math.cos(f.heading)); drops.visible = f.rain > 0.02 && f.tunnel < 0.98;
      const open = 1 - f.tunnel; moon.intensity = 0.9 * open * (1 + f.dusk); fill.intensity = (0.55 + f.dusk * 1.2) * (0.35 + 0.65 * open); scene.environmentIntensity = damp(scene.environmentIntensity, strength * (1 + f.dusk * 1.6) * (0.12 + 0.88 * open), 4, f.dt || 1);
      // The shadow map covers the road around the player and moves in whole texels, so edges don't crawl.
      const step = 68 / Math.max(size, 512) * 4, a = f.x + Math.sin(f.heading) * 16, c = f.z - Math.cos(f.heading) * 16; moon.target.position.set(Math.round(a / step) * step, 0, Math.round(c / step) * step); moon.position.copy(moon.target.position).addScaledVector(dir, 80);
    },
    dispose() { g.dispose(); moon.dispose(); },
  };
}
