// What stands in the region and where: buildings, trees, poles and lamps. Worked out from the position alone, so the picture and the collisions always agree.
import { hash01 } from '../../core/math.ts';
import { Route } from '../route.ts';
import { SEA, STREET, TOWN, TX1, TZ1, clearAt, bored, landAt, lifted, onPad, padAt, pads, locate, onRing, outside, places, roads } from './net.ts';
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
  const x0 = TOWN.x0 + i * TOWN.px + TOWN.half + TOWN.walk, x1 = TOWN.x0 + (i + 1) * TOWN.px - TOWN.half - TOWN.walk, z0 = TOWN.z0 + j * TOWN.pz + TOWN.half + TOWN.walk, z1 = TOWN.z0 + (j + 1) * TOWN.pz - TOWN.half - TOWN.walk, tall = 1 - Math.hypot(i - 2, j - 3) / 5, open = i === 2 && j === 3, id = i * 50 + j; if (i === 3 && j === 4 || i === 4 && j === 4) continue;
  const row = (ax: number, az: number, bx: number, bz: number, inX: number, inZ: number, turn: number, k0: number) => { const long = Math.hypot(bx - ax, bz - az); let at = 0; for (let n = 0; at < long - 7 && n < 20; n++) { const r = (k: number) => hash01(id, k0 + n, k), w = Math.min(9 + r(1) * 11, long - at), deep = 12 + r(2) * 5, h = r(3) < 0.35 ? 5.5 + r(4) * 3 : 8 + r(4) * 9 + tall * r(5) * 26, u = (at + w / 2) / long; at += w + (r(6) > 0.8 ? 4 : 0.4); if (open && r(7) < 0.4) continue; buildings.push({ x: ax + (bx - ax) * u + inX * deep / 2, z: az + (bz - az) * u + inZ * deep / 2, y: STREET + 0.14, w, l: deep, h, turn, kind: h < 9 ? 'shop' : 'block', seed: id * 40 + k0 + n }); } };
  row(x0, z0, x1, z0, 0, 1, Math.PI, 0); row(x1, z1, x0, z1, 0, -1, 0, 100); row(x0, z1 - 18, x0, z0 + 18, 1, 0, -Math.PI / 2, 200); row(x1, z0 + 18, x1, z1 - 18, -1, 0, Math.PI / 2, 300);
}
// Farmhouses, tea houses and sheds along the country roads.
const o = { x: 0, z: 0 };
roads.forEach((r, q) => { if (r.kind === 'ramp') return; const R = r.route; for (let s = 60; s < R.length - 60; s += 38) for (const side of [-1, 1]) { const h = (k: number) => hash01(Math.round(s), side + 2, q * 10 + k), y = R.height(s), low = y < 28, near = r.id === 'coast' && s > 1700 && s < 2700 || r.id === 'port' && s > 1900, village = r.id === 'shrine' && s > 820 && s < 1420; if (r.deck && s < 700 || lifted(r, s) || bored(r, s) || h(1) > (village ? 0.95 : near ? 0.8 : low ? 0.3 : 0.07) || Math.abs(R.curvature(s)) > (village ? 0.02 : 0.012)) continue; const d = side * (r.half + (village ? 8 : 9) + h(2) * (village ? 2 : 7)), a = R.place(s, d, o), g = landAt(o.x, o.z); if (g < SEA + 1.5 || Math.abs(g - y) > (village ? 3.2 : 1.8) || places.some(p => Math.hypot(p.x - o.x, p.z - o.z) < 26) || pads.some(p => p.road === r && Math.abs(p.s - s) < p.A + 9 && p.side === side || !p.road && Math.hypot(p.x - o.x, p.z - o.z) < 70) || o.x > -2940 && o.x < -2220 && Math.abs(o.z) < 470 || outside(o.x, o.z) < 120) continue; const l = locate(o.x, o.z); if (l && Math.abs(l.d) < l.road.half + 7) continue; buildings.push({ x: o.x, z: o.z, y: (village ? g : Math.min(g, y)) - 0.25, w: 8 + h(3) * 6, l: 7 + h(4) * 3, h: 3.1 + (h(5) > 0.55 ? 2.7 : 0), turn: -a + (side < 0 ? -1 : 1) * Math.PI / 2 + Math.PI, kind: h(6) > 0.72 ? 'shed' : 'house', seed: Math.floor(h(7) * 1e5) }); } });

/** Cars standing at the meets, the dealer and the harbour. `h` = heading, `look` picks car and colours. */
export interface Parked { site: string; x: number; z: number; y: number; h: number; look: number }
export const parked: Parked[] = [];
/** Solid things on the squares: [square, a, b, half along, half across]. Everything you see standing there is in this list. */
export const PROPS: [string, number, number, number, number][] = [['dealer', 0, 30, 25, 7.5], ['dealer', -28, -20, 0.9, 0.5], ['fuel', -2, 27, 12, 6], ['fuel', -9, -4, 2.2, 0.7], ['fuel', -9, 8, 2.2, 0.7], ['fuel', 7, -4, 2.2, 0.7], ['fuel', 7, 8, 2.2, 0.7], ['harbour', -30, 27, 5.5, 2.2], ['harbour', 26, 27, 5.5, 2.2], ['harbour', -38, -8, 3.2, 1.3], ['harbour', -38, 0, 3.2, 1.3], ['harbour', -31, -8, 3.2, 1.3], ['harbour', 40, -20, 3.2, 1.3], ['harbour', 40, 12, 3.2, 1.3], ['torii', 0, 35, 4.6, 3.6]];
{ const q = { x: 0, z: 0 }; let n = 0; const park = (site: string, a: number, b: number, turn: number) => { const p = pads.find(x => x.id === site)!, y = onPad(p, a, b, q), R = p.road?.route, h = R ? R.at(p.s + a).heading + (p.side < 0 ? 0 : Math.PI) : p.h; parked.push({ site, x: q.x, z: q.z, y, h: h + Math.PI / 2 + turn, look: ++n }); };
  for (const p of pads) if (p.id.startsWith('lot')) { const e = p.road!.half, r = (k: number) => hash01(p.s, k, 9); [-21.5, -15.5, -9.5, 9.5, 15.5].slice(0, 4 + Math.round(r(1))).forEach((a, i) => park(p.id, a, e + 20, (r(i + 2) - 0.5) * 0.24 + (r(i + 9) > 0.75 ? Math.PI : 0))); }
  for (const [a, b, t] of [[-25, -13, 0], [-15, -13, 0], [15, -13, 0], [25, -13, 0], [-26, 8, 0.5], [26, 8, -0.5]]) park('dealer', a, b, t + Math.PI); for (const a of [-16, 0, 16]) park('dealer', a, 29, Math.PI + 0.5);
  for (let i = 0; i < 6; i++) { park('meet', -24 + i * 6.5 + (i > 2 ? 9 : 0), 19, (hash01(i, 5) - 0.5) * 0.2 + Math.PI); if (i !== 2) park('meet', -24 + i * 6.5 + (i > 2 ? 9 : 0), -19, (hash01(i, 6) - 0.5) * 0.2); } park('meet', 2, 0, 0.9); for (const a of [14, 20, 26]) park('harbour', a, -24, 0); }

export type TreeKind = 0 | 1 | 2 | 3 | 4;      // cedar, broadleaf, cherry, ginkgo, pine
export interface Tree { x: number; z: number; y: number; h: number; turn: number; kind: TreeKind; tone: number }
export const PLOT = 80; const plots = new Map<number, Tree[]>();
/** Ginkgo trees stand around the village and the shrine. */
const AVENUE = (() => { const p = pads.find(q => q.id === 'village')!; return { x: p.x, z: p.z }; })();
/** The trees in one 80 m square. */
export function treesIn(i: number, j: number): Tree[] {
  const key = i * 4096 + j; let list = plots.get(key); if (list) return list; list = []; plots.set(key, list); const N = 15, step = PLOT / N;
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const u = i * N + a, v = j * N + b, r = (k: number) => hash01(u, v, k + 50), x = (u + r(1)) * step, z = (v + r(2)) * step, y = landAt(x, z); if (y < SEA + 1.2 || clearAt(x, z) > 60) continue;
    const slope = Math.hypot(landAt(x + 5, z) - y, landAt(x, z + 5) - y) / 5, e = outside(x, z); if (e < 90 || slope > 1.5) continue; const patch = (Math.sin(x * 0.011 + 3) * Math.sin(z * 0.013) + Math.sin(x * 0.004) * Math.sin(z * 0.0047 + 1)) * 0.5 + 0.5, wood = y > 430 ? 0.05 : y > 300 ? 0.16 : y > 24 ? 0.62 + patch * 0.35 : y > 6 ? 0.2 + patch * 0.55 : patch > 0.82 ? 0.4 : 0.012; if (r(3) > wood) continue;
    const near = clearAt(x + 9, z) + clearAt(x - 9, z) + clearAt(x, z + 9) + clearAt(x, z - 9) > 0, clump = Math.sin(x * 0.0087 + 1.7) * Math.sin(z * 0.0079 + 0.4) + Math.sin(x * 0.021) * Math.sin(z * 0.019 + 2) * 0.45, gold = Math.hypot(x - AVENUE.x, z - AVENUE.z) < 620 || Math.sin(x * 0.0021 + 2) * Math.sin(z * 0.0019) > 0.55, shore = y < 14 && y < SEA + 14,
      kind: TreeKind = y > 300 ? (r(4) < 0.45 ? 4 : 0) : near && r(4) < 0.46 ? (gold ? 3 : 2) : shore && clump > -0.1 || y > 190 && clump > 0.35 ? 4 : gold && clump > 0.55 ? 3 : r(4) < (clump > 0.1 ? 0.93 : clump < -0.35 ? 0.12 : y > 90 ? 0.8 : 0.5) ? 0 : 1; list.push({ x, z, y: y - 0.15, h: (kind === 0 ? 10 + r(5) * 9 : kind === 1 ? 7 + r(5) * 6 : kind === 3 ? 8 + r(5) * 6 : kind === 4 ? 6 + r(5) * 6 : 5 + r(5) * 3) * (y > 240 ? 0.7 : 1), turn: r(6) * 6.28, kind, tone: r(7) }); }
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
  const block = (x: number, z: number, y: number, h: number, L: number, W: number) => { const fx = Math.sin(h), fz = -Math.cos(h), at = (u: number, v: number) => [x + fx * u * L - fz * v * W, z + fz * u * L + fx * v * W], k = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]; for (let i = 0; i < 4; i++) { const m = k[i], n = k[(i + 1) % 4]; add({ ax: m[0], az: m[1], bx: n[0], bz: n[1], y, r: 0.04 }); } };
  for (const c of parked) if (!(c.site === 'dealer' && padAt(c.x, c.z, c.y, null) === null)) block(c.x, c.z, c.y, c.h, 2.15, 0.9); for (const [id, a, b, L, W] of PROPS) { const d = pads.find(x => x.id === id)!, y = onPad(d, a, d.road ? d.road.half + b : b, p); block(p.x, p.z, y, d.road ? d.road.route.at(d.s + a).heading : d.h, L, W); }
  // The low wall or rail at the far side of a square.
  for (const d of pads) if (d.road && !d.gravel || d.id === 'harbour') for (let a = -d.A; a < d.A - 1; a += 8) { const e = Math.min(d.A, a + 8), y = onPad(d, a, d.b1 - 0.4, p); onPad(d, e, d.b1 - 0.4, q); add({ ax: p.x, az: p.z, bx: q.x, bz: q.z, y, r: 0.12 }); }
  // Stone fronts beside the tunnel mouths.
  for (const r of roads) for (const x of r.route.sections) if (x.kind === 'tunnel') for (const s of [x.from, x.to]) for (const k of [-1, 1]) { r.route.place(s, k * (r.half + 1), p); r.route.place(s, k * 19, q); add({ ax: p.x, az: p.z, bx: q.x, bz: q.z, y: r.route.height(s), r: 0.3 }); }
  for (const b of buildings) { const c = Math.cos(b.turn), s = Math.sin(b.turn), at = (u: number, v: number) => [b.x + c * u * b.w / 2 + s * v * b.l / 2, b.z - s * u * b.w / 2 + c * v * b.l / 2], k = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]; for (let i = 0; i < 4; i++) { const m = k[i], n = k[(i + 1) % 4]; add({ ax: m[0], az: m[1], bx: n[0], bz: n[1], y: b.y, r: 0.05 }); } }
})();
/** Poles with wires along the country roads: one every 38 m on one side. */
export const poles: { road: number; s: number; side: number }[] = []; roads.forEach((r, q) => { if (r.kind === 'ramp' || r.kind === 'dirt') return; for (let s = 24; s < r.route.length - 20; s += 38) { if (r.deck && s < 720 || r.route.height(s) > 190 || r.kind === 'ridge' || r.on[s / 2] || r.on[Math.min(r.on.length - 1, s / 2 + 19)] || pads.some(d => d.road === r && d.side === (q % 2 ? 1 : -1) && Math.abs(d.s - s) < d.A + 4) || r.id === 'port' && Math.abs(s - 1780) < 52) continue; poles.push({ road: q, s, side: q % 2 ? 1 : -1 }); r.route.place(s, (q % 2 ? 1 : -1) * (r.half + 2.4), o); add({ ax: o.x, az: o.z, bx: o.x, bz: o.z, y: r.route.height(s), r: 0.2 }); } });
export { onRing };

const some: Wall[] = [];
/** How much of a straight way is free for a ball of radius `r`: 1 = all of it. Trees do not count, only walls, barriers and houses. */
export function clearWay(ax: number, az: number, bx: number, bz: number, y: number, r: number): number {
  let free = 1; const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1; for (const w of wallsNear((ax + bx) / 2, (az + bz) / 2, some)) { const ex = w.bx - w.ax, ez = w.bz - w.az; if (Math.abs(ex) + Math.abs(ez) < 0.5 || Math.abs(w.y - y) > 4) continue; const D = dx * ez - dz * ex; if (Math.abs(D) < 1e-6) continue; const t = ((w.ax - ax) * ez - (w.az - az) * ex) / D, u = ((w.ax - ax) * dz - (w.az - az) * dx) / D; if (t > 0 && u > -0.05 && u < 1.05) free = Math.min(free, Math.max(0.25, t - r / L)); }
  return free;
}
