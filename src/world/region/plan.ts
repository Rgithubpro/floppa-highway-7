// What stands in the region and where: buildings, trees, poles and lamps. Worked out from the position alone, so the picture and the collisions always agree.
import { hash01 } from '../../core/math.ts';
import { Route } from '../route.ts';
import { SEA, STREET, TOWN, TX1, TZ1, clearAt, landAt, locate, onRing, outside, places, roads } from './net.ts';
import { getRoute } from '../route.ts';

export interface Building { x: number; z: number; y: number; w: number; l: number; h: number; turn: number; kind: 'block' | 'shop' | 'house' | 'shed'; seed: number }
export const buildings: Building[] = [];
/** The town's streets as straight roads, for traffic, lamps and the map. Even ones run north-south. */
export const streets: Route[] = [];
const straight = (name: string, x0: number, z0: number, x1: number, z1: number) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 2), at = (a: number, b: number) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); return new Route({ id: 'region', name, lanes: 2, laneWidth: 3.4, points: [], shoulder: 1.4, line: { xs: at(x0, x1), ys: at(STREET, STREET), zs: at(z0, z1) }, sections: [{ until: 1, name, kind: 'surface', city: 'none', lamp: 'warm' }] }); };
for (let i = 0; i <= TOWN.nx; i++) streets.push(straight('KITAMI TOWN', TOWN.x0 + i * TOWN.px, TZ1, TOWN.x0 + i * TOWN.px, TOWN.z0));
export const NS = TOWN.nx + 1; for (let j = 0; j <= TOWN.nz; j++) streets.push(straight('KITAMI TOWN', TOWN.x0, TOWN.z0 + j * TOWN.pz, TX1, TOWN.z0 + j * TOWN.pz));
/** Traffic lights: seconds into the 18 s cycle. North-south has green first, then east-west. */
export const green = (ns: boolean, time: number) => { const t = time % 18; return ns ? t < 7.5 : t > 9 && t < 16.5; };

for (let i = 0; i < TOWN.nx; i++) for (let j = 0; j < TOWN.nz; j++) {      // blocks: houses shoulder to shoulder along all four streets, a yard in the middle
  const x0 = TOWN.x0 + i * TOWN.px + TOWN.half + TOWN.walk, x1 = TOWN.x0 + (i + 1) * TOWN.px - TOWN.half - TOWN.walk, z0 = TOWN.z0 + j * TOWN.pz + TOWN.half + TOWN.walk, z1 = TOWN.z0 + (j + 1) * TOWN.pz - TOWN.half - TOWN.walk, tall = 1 - Math.hypot(i - 2, j - 3) / 5, open = i === 2 && j === 3 || i === 3 && j === 4, id = i * 50 + j;
  const row = (ax: number, az: number, bx: number, bz: number, inX: number, inZ: number, turn: number, k0: number) => { const long = Math.hypot(bx - ax, bz - az); let at = 0; for (let n = 0; at < long - 7 && n < 20; n++) { const r = (k: number) => hash01(id, k0 + n, k), w = Math.min(9 + r(1) * 11, long - at), deep = 12 + r(2) * 5, h = r(3) < 0.35 ? 5.5 + r(4) * 3 : 8 + r(4) * 9 + tall * r(5) * 26, u = (at + w / 2) / long; at += w + (r(6) > 0.8 ? 4 : 0.4); if (open && r(7) < 0.4) continue; buildings.push({ x: ax + (bx - ax) * u + inX * deep / 2, z: az + (bz - az) * u + inZ * deep / 2, y: STREET + 0.14, w, l: deep, h, turn, kind: h < 9 ? 'shop' : 'block', seed: id * 40 + k0 + n }); } };
  row(x0, z0, x1, z0, 0, 1, Math.PI, 0); row(x1, z1, x0, z1, 0, -1, 0, 100); row(x0, z1 - 18, x0, z0 + 18, 1, 0, -Math.PI / 2, 200); row(x1, z0 + 18, x1, z1 - 18, -1, 0, Math.PI / 2, 300);
}
// Farmhouses, tea houses and sheds along the country roads.
const o = { x: 0, z: 0 };
roads.forEach((r, q) => { if (r.kind === 'ramp') return; const R = r.route; for (let s = 60; s < R.length - 60; s += 38) for (const side of [-1, 1]) { const h = (k: number) => hash01(Math.round(s), side + 2, q * 10 + k), y = R.height(s), low = y < 28, near = r.id === 'coast' && s > 1700 && s < 2700 || r.id === 'port' && s > 1700; if (r.deck && s < 700 || h(1) > (near ? 0.8 : low ? 0.3 : 0.07) || Math.abs(R.curvature(s)) > 0.012) continue; const d = side * (r.half + 9 + h(2) * 7), a = R.place(s, d, o), g = landAt(o.x, o.z); if (g < SEA + 1.5 || Math.abs(g - y) > 1.8 || places.some(p => Math.hypot(p.x - o.x, p.z - o.z) < 26) || o.x > -2940 && o.x < -2220 && Math.abs(o.z) < 470 || outside(o.x, o.z) < 120) continue; const l = locate(o.x, o.z); if (l && Math.abs(l.d) < l.road.half + 7) continue; buildings.push({ x: o.x, z: o.z, y: Math.min(g, y) - 0.25, w: 8 + h(3) * 6, l: 7 + h(4) * 3, h: 3.1 + (h(5) > 0.55 ? 2.7 : 0), turn: -a + (side < 0 ? -1 : 1) * Math.PI / 2 + Math.PI, kind: h(6) > 0.72 ? 'shed' : 'house', seed: Math.floor(h(7) * 1e5) }); } });

export type TreeKind = 0 | 1 | 2;      // cedar, broadleaf, cherry
export interface Tree { x: number; z: number; y: number; h: number; turn: number; kind: TreeKind; tone: number }
export const PLOT = 80; const plots = new Map<number, Tree[]>();
/** The trees in one 80 m square. */
export function treesIn(i: number, j: number): Tree[] {
  const key = i * 4096 + j; let list = plots.get(key); if (list) return list; list = []; plots.set(key, list); const N = 15, step = PLOT / N;
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const u = i * N + a, v = j * N + b, r = (k: number) => hash01(u, v, k + 50), x = (u + r(1)) * step, z = (v + r(2)) * step, y = landAt(x, z); if (y < SEA + 1.2 || clearAt(x, z) > 60) continue;
    const slope = Math.hypot(landAt(x + 5, z) - y, landAt(x, z + 5) - y) / 5, e = outside(x, z); if (e < 90 || slope > 1.5) continue; const patch = (Math.sin(x * 0.011 + 3) * Math.sin(z * 0.013) + Math.sin(x * 0.004) * Math.sin(z * 0.0047 + 1)) * 0.5 + 0.5, wood = y > 300 ? 0.05 : y > 24 ? 0.62 + patch * 0.35 : y > 6 ? 0.2 + patch * 0.55 : patch > 0.82 ? 0.4 : 0.012; if (r(3) > wood) continue;
    const near = clearAt(x + 9, z) + clearAt(x - 9, z) + clearAt(x, z + 9) + clearAt(x, z - 9) > 0, kind: TreeKind = near && r(4) < 0.42 ? 2 : r(4) < (y > 90 ? 0.88 : 0.55) ? 0 : 1; list.push({ x, z, y: y - 0.15, h: (kind === 0 ? 10 + r(5) * 9 : kind === 1 ? 7 + r(5) * 6 : 5 + r(5) * 3) * (y > 240 ? 0.7 : 1), turn: r(6) * 6.28, kind, tone: r(7) }); }
  return list;
}

export interface Rock { x: number; z: number; y: number; r: number; turn: number }
const stones = new Map<number, Rock[]>();
/** Boulders in one square: more on steep land and near the sea. */
export function rocksIn(i: number, j: number): Rock[] { const key = i * 4096 + j; let l = stones.get(key); if (l) return l; l = []; stones.set(key, l); for (let k = 0; k < 9; k++) { const r = (q: number) => hash01(i * 16 + k, j, q + 70), x = (i + r(1)) * PLOT, z = (j + r(2)) * PLOT, y = landAt(x, z); if (y < SEA - 1.5 || y > 330 || clearAt(x, z) > 20 || outside(x, z) < 90) continue; const slope = Math.hypot(landAt(x + 5, z) - y, landAt(x, z + 5) - y) / 5, wild = y < SEA + 4 && z < -2200 ? 0.8 : slope > 0.4 ? 0.5 : y > 40 ? 0.22 : 0.04; if (r(3) > wild) continue; const size = 0.45 + r(4) ** 3 * 2.4; l.push({ x, z, y: y + size * 0.12, r: size, turn: r(5) * 6.28 }); } return l; }

// ── things you can hit ───────────────────────────────────────────────────────
/** A wall piece from (ax, az) to (bx, bz) at height y; posts are walls of no length with a radius. */
export interface Wall { ax: number; az: number; bx: number; bz: number; y: number; r: number }
const B = 24, grid = new Map<number, Wall[]>(), cell = (x: number, z: number) => (Math.floor(x / B) + 4096) * 8192 + Math.floor(z / B) + 4096;
const add = (w: Wall) => { const n = Math.max(1, Math.ceil(Math.hypot(w.bx - w.ax, w.bz - w.az) / (B * 0.5))), done = new Set<number>(); for (let i = 0; i <= n; i++) { const k = cell(w.ax + (w.bx - w.ax) * i / n, w.az + (w.bz - w.az) * i / n); if (done.has(k)) continue; done.add(k); const l = grid.get(k); if (l) l.push(w); else grid.set(k, [w]); } };
const planted = new Set<number>();
export function wallsNear(x: number, z: number, out: Wall[] = []): Wall[] {
  const i = Math.floor(x / PLOT), j = Math.floor(z / PLOT); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const k = (i + a) * 4096 + j + b; if (planted.has(k)) continue; planted.add(k); for (const t of treesIn(i + a, j + b)) add({ ax: t.x, az: t.z, bx: t.x, bz: t.z, y: t.y, r: t.kind === 0 ? 0.32 : 0.25 }); for (const q of rocksIn(i + a, j + b)) if (q.r > 0.6) add({ ax: q.x, az: q.z, bx: q.x, bz: q.z, y: q.y, r: q.r * 0.85 }); }
  out.length = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const l = grid.get(cell(x + a * B * 0.5, z + b * B * 0.5)); if (l) for (const w of l) if (!out.includes(w)) out.push(w); } return out;
}
(() => {
  const L = getRoute('region'), W = L.wall, p = { x: 0, z: 0 }, q = { x: 0, z: 0 }, line = (R: Route, s: number, e: number, d: number) => { R.place(s, d, p); R.place(e, d, q); add({ ax: p.x, az: p.z, bx: q.x, bz: q.z, y: R.height(s), r: 0.05 }); };
  for (let s = 0; s < L.length; s += 10) { if (!L.open(s + 5)) line(L, s, s + 10, -W); line(L, s, s + 10, W); }
  for (const r of roads) for (let i = 0; i + 4 < r.rails.length; i += 4) for (const [bit, side] of [[1, -1], [2, 1]] as const) if (r.rails[i] & bit) line(r.route, i * 2, i * 2 + 8, side * (r.half + 0.45));
  for (const b of buildings) { const c = Math.cos(b.turn), s = Math.sin(b.turn), at = (u: number, v: number) => [b.x + c * u * b.w / 2 + s * v * b.l / 2, b.z - s * u * b.w / 2 + c * v * b.l / 2], k = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]; for (let i = 0; i < 4; i++) { const m = k[i], n = k[(i + 1) % 4]; add({ ax: m[0], az: m[1], bx: n[0], bz: n[1], y: b.y, r: 0.05 }); } }
})();
/** Poles with wires along the country roads: one every 38 m on one side. */
export const poles: { road: number; s: number; side: number }[] = []; roads.forEach((r, q) => { if (r.kind === 'ramp' || r.kind === 'dirt') return; for (let s = 24; s < r.route.length - 20; s += 38) { if (r.deck && s < 720 || r.route.height(s) > 150) continue; poles.push({ road: q, s, side: q % 2 ? 1 : -1 }); r.route.place(s, (q % 2 ? 1 : -1) * (r.half + 2.4), o); add({ ax: o.x, az: o.z, bx: o.x, bz: o.z, y: r.route.height(s), r: 0.2 }); } });
export { onRing };
