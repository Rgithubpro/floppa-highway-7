// Values every shader may use. The game writes them once a frame (see updateUniforms).
import { Color, Vector3 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { Frame } from './frame.ts';
import { updateLightField } from './lightField.ts';

export const uTime = uniform(0);
export const uWet = uniform(0.85);          // 0 dry .. 1 soaked
export const uRain = uniform(0);
export const uTunnel = uniform(0);          // 0 outside .. 1 inside a tunnel, at the player
export const uDusk = uniform(0);            // 0 night .. 1 dusk
export const uDay = uniform(0);             // 0 night .. 1 daylight: lamps, windows and signs fade with it
export const uFestive = uniform(1);
export const uBeams = uniform(1);          // 0: no visible light in the air (setting)
export const uSpeed = uniform(0);           // m/s
export const uPlayer = uniform(new Vector3());
export const uFogColor = uniform(new Color(0x171326));

export function updateUniforms(f: Frame) {
  uTime.value = f.time; uWet.value = f.wet; uRain.value = f.rain; uTunnel.value = f.tunnel; uDusk.value = f.dusk;
  uFestive.value = f.festive ? 1 : 0; uSpeed.value = Math.abs(f.speed); uPlayer.value.set(f.x, f.y, f.z); uDay.value = f.day;
  updateLightField(f);
}
