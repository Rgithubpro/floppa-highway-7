// What you hear around you: how much wind, forest, water, city and music there is at a place. 0 = nothing, 1 = all around.
import { smoothstep } from '../../core/math.ts';
import { SEA, TOWN, TX1, TZ1, landAt, pads } from './net.ts';

export interface Around { ridge: number; forest: number; waves: number; lake: number; town: number; meet: number }
export const QUIET: Around = { ridge: 0, forest: 0, waves: 0, lake: 0, town: 0, meet: 0 };
const mix = pads.filter(p => p.id === 'meet' || p.id.startsWith('lot'));
export function around(x: number, y: number, z: number): Around {
  let wet = 0; for (let k = 0; k < 12; k++) { const a = k * 0.5236 * 2, r = k < 6 ? 45 : 110; if (landAt(x + Math.cos(a + (k > 5 ? 0.5 : 0)) * r, z + Math.sin(a + (k > 5 ? 0.5 : 0)) * r) < SEA - 0.2) wet += k < 6 ? 0.22 : 0.1; } wet = Math.min(1, wet);
  const out = Math.max(TOWN.x0 - x, x - TX1, TOWN.z0 - z, z - TZ1, 0), town = smoothstep(260, 0, out), inland = z > -2200 || x < -5200; let meet = 0; for (const p of mix) { const d = Math.hypot(p.x - x, p.z - z, (p.y - y) * 2); meet = Math.max(meet, smoothstep(95, 12, d) * (p.id === 'meet' ? 1 : 0.5)); }
  return { ridge: smoothstep(230, 400, y), forest: smoothstep(4, 30, y) * smoothstep(400, 300, y) * (1 - town), waves: inland ? 0 : wet, lake: inland ? wet : 0, town, meet };
}
