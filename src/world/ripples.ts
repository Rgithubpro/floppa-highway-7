// Rings that raindrops make on wet ground: every little square gets its own drop at its own moment.
import { Fn, cameraPosition, float, floor, fract, positionWorld, sin, smoothstep, vec2 } from 'three/tsl';
import { uRain, uTime } from '../engine/uniforms.ts';

const ring: any = (Fn as any)(([p, seed]: any) => { const id: any = floor(p), f: any = fract(p).sub(0.5), h = fract(sin(id.dot(vec2(127.1, 311.7)).add(seed)).mul(43758.5453)), k = fract(sin(id.dot(vec2(269.5, 183.3)).add(seed)).mul(28001.83)), clock: any = (uTime as any).mul(k.mul(0.5).add(1.1)).add(h.mul(7)), t = fract(clock), c = vec2(h.sub(0.5), k.sub(0.5)).mul(0.36), to = f.sub(c), r = to.length(), wave = sin(r.sub(t.mul(0.34)).mul(70)).mul(smoothstep(0.07, 0.0, r.sub(t.mul(0.34)).abs())).mul(float(1).sub(t).pow(1.5)); return to.div(r.max(0.01)).mul(wave).mul(h.lessThan((uRain as any).mul(0.9)).select(1, 0)); });
/** Slope of the water film at a world position (x, z); nothing beyond about 30 m. */
export const rainRings = (): any => { const p: any = (positionWorld as any).xz; return ring(p.mul(3.1), 0).add(ring(p.mul(4.7).add(3.7), 5.3)).mul(0.34).mul(smoothstep(30, 6, (positionWorld as any).sub(cameraPosition).length())); };
