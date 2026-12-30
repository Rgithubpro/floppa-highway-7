// Sky photos as light. The lamps and the sun in a photo are thousands of times brighter than the rest; the game has its own, so they are held back here.
import * as THREE from 'three/webgpu';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';

/** Loads a photo, limits every value to `cap` and measures its mean brightness, so that all photos can be set to the same strength. */
export async function skyPhoto(file: Promise<unknown>, cap = 5): Promise<{ tex: THREE.DataTexture; mean: number }> {
  const tex = await new EXRLoader().loadAsync((await file as { default: string }).default), d = tex.image.data as unknown as Uint16Array | Float32Array, half = d instanceof Uint16Array, top = half ? THREE.DataUtils.toHalfFloat(cap) : cap; tex.mapping = THREE.EquirectangularReflectionMapping;
  for (let i = 0; i < d.length; i++) if ((i & 3) !== 3 && (d[i] > top || d[i] !== d[i])) d[i] = top;
  let sum = 0, n = 0; for (let i = 0; i < d.length - 3; i += 148, n++) { const v = (k: number) => half ? THREE.DataUtils.fromHalfFloat(d[i + k]) : d[i + k]; sum += v(0) * 0.3 + v(1) * 0.6 + v(2) * 0.1; } return { tex, mean: Math.max(1e-3, sum / n) };
}
