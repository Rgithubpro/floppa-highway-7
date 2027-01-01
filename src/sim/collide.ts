// Cars as turned boxes seen from above, and what happens when two of them touch. x is to the right, y is ahead, an angle grows clockwise from y.
import { clamp } from '../core/math.ts';

export interface Hull { x: number; y: number; a: number; w: number; l: number }      // w and l are half sizes
/** The solid box is a little smaller than the car you see: no mirrors, no wing tips, no splitter. */
export const TIGHT = { width: 0.94, length: 0.94 };
export const hull = (x: number, y: number, a: number, halfWidth: number, halfLength: number): Hull => ({ x, y, a, w: halfWidth * TIGHT.width, l: halfLength * TIGHT.length });

/** How many pieces one step is cut into: never more than 30 cm of road at once above 100 mph. */
export const MAX_STEP = 0.3;
export const substeps = (speed: number, dt: number) => Math.abs(speed) < 45 ? 1 : Math.min(8, Math.max(1, Math.ceil(Math.abs(speed) * dt / MAX_STEP)));

const axes = [0, 0, 0, 0, 0, 0, 0, 0];
function sides(a: Hull, b: Hull) { const s = Math.sin(a.a), c = Math.cos(a.a), S = Math.sin(b.a), C = Math.cos(b.a); axes[0] = s; axes[1] = c; axes[2] = c; axes[3] = -s; axes[4] = S; axes[5] = C; axes[6] = C; axes[7] = -S; return axes; }
const radius = (h: Hull, x: number, y: number) => { const s = Math.sin(h.a), c = Math.cos(h.a); return h.l * Math.abs(s * x + c * y) + h.w * Math.abs(c * x - s * y); };
/** Free space between two boxes in metres, below zero when they overlap. */
export function separation(a: Hull, b: Hull): number { const A = sides(a, b); let best = -Infinity; for (let i = 0; i < 8; i += 2) best = Math.max(best, Math.abs((a.x - b.x) * A[i] + (a.y - b.y) * A[i + 1]) - radius(a, A[i], A[i + 1]) - radius(b, A[i], A[i + 1])); return best; }

/** `t`: share of the way until they touch. The normal points from `b` to `a`. `deep`: how far they are already inside each other. */
export interface Touch { t: number; nx: number; ny: number; deep: number }
/** Box `a` travels (vx, vy) past box `b`, which stands still. */
export function sweep(a: Hull, b: Hull, vx: number, vy: number): Touch | null {
  const A = sides(a, b); let enter = -Infinity, exit = 1, nx = 0, ny = 0, inside = true, deep = Infinity, mx = 0, my = 0;
  for (let i = 0; i < 8; i += 2) {
    let x = A[i], y = A[i + 1], gap = (a.x - b.x) * x + (a.y - b.y) * y; if (gap < 0) { gap = -gap; x = -x; y = -y; }
    const reach = radius(a, x, y) + radius(b, x, y), free = gap - reach, v = vx * x + vy * y;      // v < 0: coming closer
    if (free > 0) { inside = false; if (v >= 0) return null; const t = free / -v; if (t > enter) { enter = t; nx = x; ny = y; } } else if (-free < deep) { deep = -free; mx = x; my = y; }
    if (v < 0) exit = Math.min(exit, (gap + reach) / -v); else if (v > 0) exit = Math.min(exit, Math.max(0, (reach - gap) / v));
  }
  if (inside) return { t: 0, nx: mx, ny: my, deep };
  return enter <= 1 && enter <= exit ? { t: enter, nx, ny, deep: 0 } : null;
}

export interface Deflection { kind: 'side' | 'push' | 'front'; glance: number; /** Speed the two came together with. */ closing: number; /** Our new speed along the car. */ speed: number; turn: number; /** Change of the other car's speed in the direction of the blow (away from us). */ shove: number }
/** Our car (direction f, speed along it, mass m) meets another one (velocity o, mass M). It never throws us backwards. `first`: the blow itself; after that the two only lean on each other. */
export function deflect(fx: number, fy: number, speed: number, m: number, ox: number, oy: number, M: number, nx: number, ny: number, first = true): Deflection {
  const qx = -nx, qy = -ny, into = fx * qx + fy * qy, glance = 1 - Math.abs(into), closing = Math.max(0, (fx * speed - ox) * qx + (fy * speed - oy) * qy), right = fy * nx - fx * ny, side = Math.sign(right) || 1, share = m / (m + M);
  if (glance > 0.55) return { kind: 'side', glance, closing, speed: speed * (first ? 0.96 - 0.14 * clamp(closing / 12) : 0.9985), turn: side * clamp(closing * 0.006, 0.004, 0.045), shove: closing * share * 0.7 + 0.6 };
  const u1 = (fx * speed) * qx + (fy * speed) * qy, u2 = ox * qx + oy * qy, e = glance > 0.2 ? 0.1 : 0.14, v1 = (m * u1 + M * u2 + M * e * (u2 - u1)) / (m + M), v2 = v1 + e * (u1 - u2); let after = speed + into * (v1 - u1);
  if (first && into * speed > 0 && glance > 0.2) after = speed * clamp(after / speed, 0.55, 0.8); if (speed >= 0) after = Math.max(0, after); else after = Math.min(0, after);
  return { kind: glance > 0.2 ? 'push' : 'front', glance, closing, speed: after, turn: side * clamp(closing * 0.003, 0, 0.06) * (glance > 0.2 ? 1 : 0.3), shove: Math.max(0, v2 - u2) };
}
