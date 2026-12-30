export const MPH = 2.2369362920544;           // mph per m/s
export const KMH = 3.6;
export const TAU = Math.PI * 2;
export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number) => clamp((v - a) / (b - a));
export const smoothstep = (a: number, b: number, v: number) => { const t = invLerp(a, b, v); return t * t * (3 - 2 * t); };
export const approach = (from: number, to: number, step: number) => from + clamp(to - from, -step, step);
/** Frame-rate independent smoothing. `rate` is per second. */
export const damp = (from: number, to: number, rate: number, dt: number) => lerp(from, to, 1 - Math.exp(-rate * dt));
export const mod = (a: number, n: number) => ((a % n) + n) % n;
export const wrapAngle = (a: number) => mod(a + Math.PI, TAU) - Math.PI;

/** Small seeded random generator (mulberry32). Same seed, same numbers, on every machine. */
export class Rng {
  private s: number;
  constructor(seed = 1) { this.s = (seed >>> 0) || 1; for (let i = 0; i < 4; i++) this.unit(); }
  unit() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(lo: number, hi: number) { return lo + (hi - lo) * this.unit(); }
  int(n: number) { return Math.floor(this.unit() * n); }
  chance(p: number) { return this.unit() < p; }
  pick<T>(list: readonly T[]): T { return list[this.int(list.length)]; }
}
/** Stable hash of whole numbers to 0..1: for things that must look the same every time you pass. */
export const hash01 = (a: number, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296;
};
export const hashString = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
export const fmt = (n: number) => Math.floor(n).toLocaleString('en-US');
export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
