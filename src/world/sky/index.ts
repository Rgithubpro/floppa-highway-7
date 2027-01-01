// Sky, moon, fog, rain, and the reflections of the night. The sky picture is a CC0 photo from Poly Haven ("night" in @pmndrs/assets).
import * as THREE from 'three/webgpu';
import { skyPhoto } from '../photo.ts';
import { cameraPosition, equirectUV, exp, float, fog, fract, max, mix, mx_noise_float, positionWorld, positionWorldDirection, pow, sin, smoothstep, step, texture, vec3 } from 'three/tsl';
import { damp } from '../../core/math.ts';
import { StreetLights } from '../../engine/lightField.ts';
import { uDusk, uFogColor, uRain, uTime } from '../../engine/uniforms.ts';
import type { WorldContext, WorldPart } from '../part.ts';
import { Rain } from '../rain.ts';

const FOG = { harbour: 0x20160f, lowrise: 0x1d1512, neon: 0x1a1424, oldtown: 0x15130f, tower: 0x10161f, waterfront: 0x14161c, none: 0x1c1710 } as const;
let photo: ReturnType<typeof skyPhoto> | null = null;
const loadPhoto = () => (photo ??= skyPhoto(import('@pmndrs/assets/hdri/night.exr.js'), 3));

/** Mean light from the night sky and the glow of the city. */
const AMBIENT = 0.035;
export function createSky({ scene, engine }: WorldContext): WorldPart {
  const moon = new THREE.DirectionalLight(0x9fb4e8, 0.9), dir = new THREE.Vector3(-0.62, 0.62, 0.48).normalize(), goal = new THREE.Color(), size = engine.preset.shadows;
  if (size) { moon.castShadow = true; moon.shadow.mapSize.set(size, size); const c = moon.shadow.camera; c.left = c.bottom = -34; c.right = c.top = 34; c.near = 1; c.far = 160; moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.05; moon.shadow.radius = 5; }
  const lamps = new StreetLights(); scene.add(moon, moon.target, lamps); const fill = new THREE.HemisphereLight(0x31405f, 0x1d1712, 0.55); scene.add(fill);
  const dist: any = (positionWorld as any).sub(cameraPosition).length(), dense = mix(float(0.0016), float(0.0032), uRain).mul(engine.preset.drawDistance < 500 ? 1.5 : 1); scene.fogNode = fog(mix(uFogColor, vec3(0.16, 0.13, 0.17), uDusk), exp(dist.mul(dense).pow(1.35).negate()).oneMinus()) as any;
  const rain = new Rain(scene, engine.preset.details);
  let strength = 0;
  return {
    async load() {
      const { tex: t, mean } = await loadPhoto(); scene.environment = t; strength = AMBIENT / mean; scene.environmentIntensity = strength; const d: any = positionWorldDirection, up = d.y.max(0), img: any = (texture(t, equirectUV(d)) as any).rgb.min(0.07) /* without the moon of the photo: ours is drawn, and stands where the shadows say */, cloud = mx_noise_float(vec3(d.x.div(up.add(0.12)).mul(1.1), d.z.div(up.add(0.12)).mul(1.1), (uTime as any).mul(0.004))).mul(0.5).add(0.5).smoothstep(0.35, 0.85);
      const cell = d.mul(210), star = step(0.9965, fract(sin(cell.floor().dot(vec3(12.99, 78.23, 37.7))).mul(43758.5))).mul(smoothstep(0.4, 0.1, cell.fract().sub(0.5).length())).mul(up.smoothstep(0.1, 0.5)), haze = pow(up.oneMinus().clamp(), mix(float(7), float(3.2), uRain)), glow = max(uFogColor as any, 0).mul(2.1), night = img.mul(0.05).add(vec3(0.004, 0.006, 0.014)).add(cloud.mul(0.55).add(0.1).mul(glow).mul(0.5)).add(star.mul(cloud.oneMinus()).mul(0.5)).add(glow.mul(haze).mul(1.15)), low = mix(vec3(0.5, 0.22, 0.16), vec3(0.06, 0.09, 0.22), up.pow(0.45)), dusk = low.mul(mix(float(0.75), float(1.2), cloud)), M: any = vec3(dir.x, dir.y, dir.z), face = d.dot(M), spots = mx_noise_float(d.mul(150)).mul(0.5).add(0.5), moonlight = smoothstep(0.999845, 0.999875, face).mul(spots.smoothstep(0.25, 0.75).mul(0.45).add(0.6)).mul(2.1).add(pow(face.max(0), 900).mul(0.10)).add(pow(face.max(0), 90).mul(0.02)).mul(cloud.mul(-0.85).add(1)).mul((uRain as any).mul(-0.9).add(1));
      scene.backgroundNode = mix(night, dusk, uDusk).add(vec3(0.92, 0.95, 1).mul(moonlight)).add(glow.mul(haze).mul(uRain).mul(0.5)) as any;
    },
    update(f) {
      const sec = f.route.sectionAt(f.s + 40); goal.set(FOG[sec.city]); (uFogColor.value as THREE.Color).lerp(goal, f.dt ? 1 - Math.exp(-0.8 * f.dt) : 1); rain.update(f);
      const open = 1 - f.tunnel; moon.intensity = 0.9 * open * (1 + f.dusk); fill.intensity = (0.55 + f.dusk * 1.2) * (0.35 + 0.65 * open); scene.environmentIntensity = damp(scene.environmentIntensity, strength * (1 + f.dusk * 1.6) * (0.12 + 0.88 * open), 4, f.dt || 1);
      // The shadow map covers the road around the player and moves in whole texels, so edges don't crawl.
      const step = 68 / Math.max(size, 512) * 4, a = f.x + Math.sin(f.heading) * 16, c = f.z - Math.cos(f.heading) * 16; moon.target.position.set(Math.round(a / step) * step, 0, Math.round(c / step) * step); moon.position.copy(moon.target.position).addScaledVector(dir, 80);
    },
    dispose() { rain.dispose(); moon.dispose(); for (const x of [moon, moon.target, fill, lamps]) x.removeFromParent(); },
  };
}
