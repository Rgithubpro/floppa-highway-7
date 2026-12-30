// The region west of the ring expressway as pure data: heights, roads, slip roads, the town grid, places, and the questions the game asks about them.
import { clamp, hash01, lerp, smoothstep } from '../../core/math.ts';
import type { RoadKind } from '../mapData.ts';
import { Route, getRoute } from '../route.ts';

export const X0 = -7600, X1 = -300, Z0 = -3600, Z1 = 3200, CELL = 5, NX = (X1 - X0) / CELL + 1, NZ = (Z1 - Z0) / CELL + 1, SEA = -11, STREET = -9;
/** Kitami: a grid of streets. Lines run every `px` metres in x and `pz` in z; `half` is half a street, `walk` the pavement. */
export const TOWN = { x0: -2900, z0: -420, px: 128, pz: 120, nx: 5, nz: 7, half: 4.6, walk: 3 }, TX1 = TOWN.x0 + TOWN.px * TOWN.nx, TZ1 = TOWN.z0 + TOWN.pz * TOWN.nz;
export interface RegionRoad { id: string; kind: RoadKind; name: string; route: Route; half: number; lamps: boolean; /** Barrier per 2 m of road: 1 left, 2 right. */ rails: Uint8Array; deck: number }

// ── shape of the land ────────────────────────────────────────────────────────
const noise = (x: number, z: number, seed: number) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * u * (u * (u * 6 - 15) + 10), b = v * v * v * (v * (v * 6 - 15) + 10); return lerp(lerp(hash01(i, j, seed), hash01(i + 1, j, seed), a), lerp(hash01(i, j + 1, seed), hash01(i + 1, j + 1, seed), a), b) * 2 - 1; };
const fbm = (x: number, z: number, oct: number, seed: number) => { let v = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { v += a * noise(x * f, z * f, seed + i); a *= 0.5; f *= 2.03; } return v; };
const PEAKS: [x: number, z: number, h: number, r: number][] = [[-5750, 380, 400, 1250], [-4750, -1150, 190, 820], [-6550, -1150, 240, 900], [-5250, 2500, 230, 850], [-7050, 1700, 380, 1100], [-7500, -200, 420, 900], [-3700, 2800, 150, 700], [-3650, -1350, 95, 620]];
const LAKE = { x: -4150, z: 1450, rx: 640, rz: 400 };
const loop = getRoute('region');
/** Distance from the centre of the ring to its road, by direction. */
const RING = 1440, ring = new Float32Array(RING), o = { x: 0, z: 0 };
for (let s = 0; s < loop.length; s += 2) { loop.place(s, 0, o); ring[Math.floor(((Math.atan2(o.x, -o.z) / (Math.PI * 2) + 1) % 1) * RING)] = Math.hypot(o.x, o.z); }
for (let i = 0; i < RING; i++) if (!ring[i]) ring[i] = ring[(i + RING - 1) % RING];
export const outside = (x: number, z: number) => Math.hypot(x, z) - ring[Math.floor(((Math.atan2(x, -z) / (Math.PI * 2) + 1) % 1) * RING) % RING];
export function natural(x: number, z: number) {
  const e = outside(x, z); let h = -8.6 + 10 * smoothstep(500, 2200, e) + fbm(x / 420, z / 420, 3, 3) * 9 * smoothstep(350, 1100, e), m = 0;
  for (const [px, pz, ph, pr] of PEAKS) { const d = Math.hypot(x - px, z - pz) / pr; m += ph * Math.exp(-d * d * 1.7); }
  const ridge = 1 - Math.abs(fbm(x / 620 + 7, z / 620, 4, 11)) * 2.1; h += m * (0.72 + 0.42 * ridge) + fbm(x / 130, z / 130, 3, 23) * Math.min(16, m * 0.12);
  const lake = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) + fbm(x / 260, z / 260, 2, 31) * 0.22; h = lerp(-24, h, smoothstep(0.72, 1.35, lake));
  const shore = -2700 + fbm(x / 520, 4.4, 3, 41) * 230; h = lerp(-32, h, smoothstep(shore - 130, shore + 46, z));
  return h;
}

// ── roads ────────────────────────────────────────────────────────────────────
type P = [number, number];
/** A smooth line through all points (centripetal Catmull-Rom), then laid out in steps of 2 m. */
function through(points: P[]): P[] {
  const p = [[2 * points[0][0] - points[1][0], 2 * points[0][1] - points[1][1]] as P, ...points, [2 * points.at(-1)![0] - points.at(-2)![0], 2 * points.at(-1)![1] - points.at(-2)![1]] as P], fine: P[] = [];
  for (let i = 1; i + 2 < p.length; i++) { const [a, b, c, d] = [p[i - 1], p[i], p[i + 1], p[i + 2]], k = (u: P, v: P) => Math.max(1e-3, Math.sqrt(Math.hypot(u[0] - v[0], u[1] - v[1]))), t1 = k(a, b), t2 = t1 + k(b, c), t3 = t2 + k(c, d), n = Math.ceil(Math.hypot(b[0] - c[0], b[1] - c[1])); for (let j = 0; j < n; j++) { const t = t1 + (t2 - t1) * j / n, at = (q: 0 | 1) => { const A = (a[q] * (t1 - t) + b[q] * t) / t1, B = (b[q] * (t2 - t) + c[q] * (t - t1)) / (t2 - t1), C = (c[q] * (t3 - t) + d[q] * (t - t2)) / (t3 - t2), D = (A * (t2 - t) + B * t) / t2, E = (B * (t3 - t) + C * (t - t1)) / (t3 - t1); return (D * (t2 - t) + E * (t - t1)) / (t2 - t1); }; fine.push([at(0), at(1)]); } }
  fine.push(points.at(-1)!); let total = 0; for (let i = 1; i < fine.length; i++) total += Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]);
  const n = Math.round(total / 2), step = total / n, out: P[] = [fine[0]]; let left = step; for (let i = 1; i < fine.length; i++) { let [x, z] = fine[i - 1]; const [X, Z] = fine[i]; let l = Math.hypot(X - x, Z - z); while (l >= left && out.length < n) { x += (X - x) * left / l; z += (Z - z) * left / l; out.push([x, z]); l -= left; left = step; } left -= l; } out.push(fine.at(-1)!); return out;
}
/** Road heights: the land along the way, smoothed, never steeper than `max`, meeting `a` and `b` at the ends. */
function profile(line: P[], max: number, a?: number, b?: number, lift = 0, floor = SEA + 3.2) {
  const n = line.length; let y = line.map(([x, z]) => Math.max(floor, natural(x, z) + lift)); const blur = (r: number) => { const s = [0]; for (const v of y) s.push(s.at(-1)! + v); y = y.map((_, i) => { const p = Math.max(0, i - r), q = Math.min(n - 1, i + r); return (s[q + 1] - s[p]) / (q + 1 - p); }); }; blur(24); blur(24);
  const pin = () => { for (const [at, v] of [[0, a], [n - 1, b]] as const) if (v !== undefined) { const d = v - y[at], w = Math.min(n * 0.49, 45 + Math.abs(d) * 0.95 / max); y = y.map((h, i) => h + d * smoothstep(w, 0, Math.abs(i - at))); } }; pin();
  const m = max * 2, lo = [...y], hi = [...y]; for (let i = 1; i < n; i++) { lo[i] = Math.min(lo[i], lo[i - 1] + m); hi[i] = Math.max(hi[i], hi[i - 1] - m); } for (let i = n - 2; i >= 0; i--) { lo[i] = Math.min(lo[i], lo[i + 1] + m); hi[i] = Math.max(hi[i], hi[i + 1] - m); } y = lo.map((v, i) => (v + hi[i]) / 2); blur(12); pin(); return y;
}
export const roads: RegionRoad[] = [];
const byId = (id: string) => roads.find(r => r.id === id)!;
function lay(id: string, kind: RoadKind, name: string, lanes: number, laneWidth: number, points: P[], ys: (line: P[]) => number[], lamps = false, deck = 0) {
  const line = through(points), y = ys(line), route = new Route({ id: 'region', name, lanes, laneWidth, points: [], shoulder: 1.5, line: { xs: line.map(p => p[0]), zs: line.map(p => p[1]), ys: y }, sections: [{ until: 1, name, kind: 'surface', city: 'none', lamp: 'warm' }] }); roads.push({ id, kind, name, route, half: route.edge + 0.5, lamps, rails: new Uint8Array(line.length), deck }); return route;
}
const heightAt = (id: string, x: number, z: number) => { const r = byId(id).route; let best = 1e9, y = 0; for (let s = 0; s < r.length; s += 4) { r.place(s, 0, o); const d = Math.hypot(o.x - x, o.z - z); if (d < best) { best = d; y = r.height(s); } } return y; };
lay('pass', 'touge', 'KUROMINE PASS', 2, 3.4, [[-2900, -60], [-3200, -40], [-3600, -150], [-4000, -60], [-4300, 150], [-4540, 40], [-4760, 230], [-4610, 480], [-4850, 640], [-5060, 400], [-5000, 90], [-5240, -120], [-5460, 100], [-5350, 420], [-5600, 640], [-5860, 430], [-5900, 90], [-6050, -350], [-6450, -260], [-6660, 200], [-6500, 700], [-6650, 1150], [-6300, 1500], [-5850, 1340], [-5480, 1600], [-5080, 1480], [-4890, 1800], [-4600, 2060], [-4300, 2100], [-3820, 2040], [-3400, 1760], [-3300, 1250], [-3050, 900], [-2700, 690], [-2644, 420]], l => profile(l, 0.085, STREET, STREET));
/** Near another road, take over its exact height, so a side road leaves it without a step. */
const join = (y: number[], line: P[], id: string) => { const r = byId(id).route, out = y.map((h, i) => { if (i > 60 && i < line.length - 60) return h; const [x, z] = line[i]; let best = 1e9, at = 0; for (let s = 0; s < r.length; s += 2) { r.place(s, 0, o); const d = (o.x - x) ** 2 + (o.z - z) ** 2; if (d < best) { best = d; at = s; } } const p = r.at(at), t = at + (x - p.x) * Math.sin(p.heading) - (z - p.z) * Math.cos(p.heading); return lerp(h, r.height(t), smoothstep(75, 11, Math.sqrt(best))); }), n = out.length; const a = [...out], b = [...out], m = 0.3; for (let i = 8; i < n; i++) a[i] = clamp(out[i], a[i - 1] - m, a[i - 1] + m); for (let i = n - 9; i >= 0; i--) b[i] = clamp(out[i], b[i + 1] - m, b[i + 1] + m); return a.map((v, i) => lerp(v, b[i], smoothstep(n * 0.4, n * 0.6, i))); };
lay('coast', 'coast', 'SHIRASE COAST ROAD', 2, 3.5, [[-2644, -420], [-2640, -720], [-2560, -1200], [-2660, -1800], [-2500, -2300], [-2900, -2470], [-3500, -2400], [-4100, -2500], [-4700, -2360], [-5300, -2440], [-5900, -2230], [-6300, -1800], [-6150, -1260], [-6330, -800], [-6050, -350]], l => join(profile(l, 0.08, STREET, heightAt('pass', -6050, -350), 3), l, 'pass'));
lay('trail', 'dirt', 'LOGGERS TRAIL', 2, 2.9, [[-4890, 1800], [-5200, 2120], [-5700, 2260], [-6180, 1950], [-6300, 1500]], l => join(profile(l, 0.12, heightAt('pass', -4890, 1800), heightAt('pass', -6300, 1500)), l, 'pass'));
// Slip roads: they start or end in the left lane of the expressway and run alongside it before they turn away.
const W = loop.wall, beside = (s: number, d: number): P => { loop.place(s, d, o); return [o.x, o.z]; }, off = (s: number, dir: 1 | -1): P[] => { const l = loop.laneCenter(0), p = [[0, l], [60, l - 2.6], [120, -W - 5], [185, -W - 13], [260, -W - 27]].map(([a, d]) => beside(s + a * dir, d)); return dir > 0 ? p : p.reverse(); }, down = (flat: number, fromStart: boolean) => (l: P[]) => { const n = l.length, land = profile(l, 0.05, STREET, STREET); return l.map((_, i) => { const at = (fromStart ? i : n - 1 - i) * 2; return lerp(0, land[i], smoothstep(flat, flat + 330, at)); }); };
/** No houses of the city where the region is, or where a slip road passes. */
loop.keepOff = (x, z, r) => { if (x < -900 && outside(x, z) > 170) return true; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const l = cells.get(key(x + a * HASH, z + b * HASH)); if (l) for (let i = 0; i < l.length; i += 2) { const R = roads[l[i]].route; R.place(l[i + 1], 0, o); if (Math.hypot(o.x - x, o.z - z) < r + 9) return true; } } return false; };
export const EXIT_A = Math.round(loop.length * 0.688), ENTRY = Math.round(loop.length * 0.872), EXIT_B = Math.round(loop.length * 0.93);
loop.exits = [{ from: EXIT_A + 30, to: EXIT_A + 190 }, { from: ENTRY - 190, to: ENTRY - 30 }, { from: EXIT_B + 30, to: EXIT_B + 190 }];
lay('down', 'ramp', 'KITAMI EXIT', 1, 4.4, [...off(EXIT_A, 1), [-1985, 235], [-2120, 186], [-2260, 180]], down(200, true), true, 1);
lay('up', 'ramp', 'KITAMI ENTRY', 1, 4.4, [[-2260, -180], [-2080, -220], [-1880, -520], [-1700, -850], ...off(ENTRY, -1)], down(200, false), true, 1);
lay('port', 'coast', 'HARBOUR ROAD', 2, 3.5, [...off(EXIT_B, 1), [-420, -1960], [-560, -2330], [-1200, -2440], [-1900, -2370], [-2500, -2300]], l => { const n = l.length, end = heightAt('coast', -2500, -2300), land = profile(l, 0.05, undefined, end); return land.map((h, i) => lerp(0, h, smoothstep(200, 560, i * 2)) + (i === n ? 0 : 0)); }, true, 1);

// ── places ───────────────────────────────────────────────────────────────────
export type PlaceKind = 'sale' | 'treasure' | 'photo' | 'radar' | 'garage' | 'dealer' | 'sprint';
export interface Place { id: string; kind: PlaceKind; name: string; x: number; y: number; z: number; heading: number; road: string; s: number }
export const places: Place[] = [];
/** Next to a road: metres along it, side (-1 left), distance from the edge. */
function beside2(id: string, kind: PlaceKind, name: string, road: string, share: number, side: number, away = 7.5) { const r = byId(road), s = r.route.length * share, d = side * (r.half + away), h = r.route.place(s, d, o); places.push({ id, kind, name, x: o.x, z: o.z, y: r.route.height(s), heading: h + (side < 0 ? 0.9 : -0.9), road, s }); }
beside2('lot1', 'sale', 'Rice field lot', 'pass', 0.055, -1); beside2('lot2', 'sale', 'Pass tea house', 'pass', 0.2, 1); beside2('lot3', 'sale', 'Summit lay-by', 'pass', 0.385, -1); beside2('lot4', 'sale', 'Lakeside pier', 'pass', 0.8, 1); beside2('lot5', 'sale', 'Fishing port', 'coast', 0.235, 1); beside2('lot6', 'sale', 'Cliff view', 'coast', 0.52, 1); beside2('lot7', 'sale', 'Harbour yard', 'port', 0.62, 1); beside2('lot8', 'sale', 'Cedar bend', 'coast', 0.88, -1);
beside2('hid1', 'treasure', 'Under the cedars', 'trail', 0.45, -1, 26); beside2('hid2', 'treasure', 'Behind the boat shed', 'coast', 0.33, 1, 24); beside2('hid3', 'treasure', 'Old quarry', 'pass', 0.6, -1, 30); beside2('hid4', 'treasure', 'Lake shore', 'pass', 0.86, -1, 30);
beside2('pic1', 'photo', 'Summit view', 'pass', 0.42, 1, 5); beside2('pic2', 'photo', 'Lake view', 'pass', 0.77, 1, 5); beside2('pic3', 'photo', 'Sea cliffs', 'coast', 0.44, 1, 5); beside2('pic4', 'photo', 'Port lights', 'coast', 0.26, 1, 5); beside2('pic5', 'photo', 'First switchback', 'pass', 0.15, -1, 5); beside2('pic6', 'photo', 'City view', 'port', 0.4, -1, 5);
for (const [id, name, road, at] of [['cam1', 'Valley straight', 'pass', 0.035], ['cam2', 'Ridge', 'pass', 0.47], ['cam3', 'Lake straight', 'pass', 0.89], ['cam4', 'Coast straight', 'coast', 0.1], ['cam5', 'Cliff run', 'coast', 0.4], ['cam6', 'Harbour mile', 'port', 0.75]] as const) beside2(id, 'radar', name, road, at, -1, 1.2);
beside2('climb', 'sprint', 'Kuromine hill climb', 'pass', 0.1, -1, 4);
for (const [id, kind, name, i, j] of [['home', 'garage', 'Your garage', 2, 3], ['shop', 'dealer', 'Dealership', 3, 4]] as const) places.push({ id, kind, name, x: TOWN.x0 + TOWN.px * i + TOWN.half + 1.5, z: TOWN.z0 + TOWN.pz * (j + 0.5), y: STREET, heading: 0, road: 'town', s: 0 });

// ── ground: the land, cut and filled to meet the roads ───────────────────────
export const land = new Float32Array(NX * NZ);
/** Height of the bare land, on the same triangles as the mesh. */
export function landAt(x: number, z: number) { const u = clamp((x - X0) / CELL, 0, NX - 1.001), v = clamp((z - Z0) / CELL, 0, NZ - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * NX + i, h00 = land[k], h10 = land[k + 1], h01 = land[k + NX], h11 = land[k + NX + 1]; return a + b < 1 ? h00 + (h10 - h00) * a + (h01 - h00) * b : h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b); }
const inTown = (x: number, z: number, m = 0) => x > TOWN.x0 - m && x < TX1 + m && z > TOWN.z0 - m && z < TZ1 + m;
/** 0 = untouched land, 1 = road. Trees and grass keep away from it. */
export const clear = new Uint8Array(NX * NZ);
(() => {
  for (let j = 0; j < NZ; j += 2) for (let i = 0; i < NX; i += 2) land[j * NX + i] = natural(X0 + i * CELL, Z0 + j * CELL);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (i & 1 || j & 1) { const a = i & ~1, b = Math.min(NX - 1, a + 2), c = j & ~1, d = Math.min(NZ - 1, c + 2), u = i & 1 ? 0.5 : 0, v = j & 1 ? 0.5 : 0; land[j * NX + i] = lerp(lerp(land[c * NX + a], land[c * NX + b], u), lerp(land[d * NX + a], land[d * NX + b], u), v); }
  // Close to the ring the land follows the city: low under the viaducts, high behind the walls of the old town cut.
  for (let j = 0; j < NZ; j++) for (let i = Math.floor((-2600 - X0) / CELL); i < NX; i++) { const x = X0 + i * CELL, z = Z0 + j * CELL, e = outside(x, z); if (e > 210) continue; const f = ((Math.atan2(x, -z) / (Math.PI * 2) + 1) % 1), old = smoothstep(0.722, 0.734, f) * smoothstep(0.838, 0.826, f); land[j * NX + i] = e < 14 ? -13 : lerp(lerp(-9.6, 6.8, old), land[j * NX + i], smoothstep(60, 210, e)); }
  const D = new Float32Array(NX * NZ).fill(1e9), Y = new Float32Array(NX * NZ), F = new Float32Array(NX * NZ), REACH = 105, stamp = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, flat: number, least = -99) => { const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - REACH - X0) / CELL)), i1 = Math.min(NX - 1, Math.ceil((Math.max(ax, bx) + REACH - X0) / CELL)), j0 = Math.max(0, Math.floor((Math.min(az, bz) - REACH - Z0) / CELL)), j1 = Math.min(NZ - 1, Math.ceil((Math.max(az, bz) + REACH - Z0) / CELL)), vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz || 1; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = X0 + i * CELL, z = Z0 + j * CELL, t = clamp(((x - ax) * vx + (z - az) * vz) / l2), d = Math.max(least, Math.hypot(x - ax - vx * t, z - az - vz * t) - flat), k = j * NX + i; if (d < D[k]) { D[k] = d; Y[k] = ay + (by - ay) * t; F[k] = flat; } } };
  for (const r of roads) { const R = r.route, a = { x: 0, z: 0 }, b = { x: 0, z: 0 }; for (let s = 0; s < R.length; s += 8) { const e = Math.min(R.length, s + 8); let high = -99; for (const d of [-r.half - 5, 0, r.half + 5]) { R.place(s, d, a); high = Math.max(high, landAt(a.x, a.z)); } R.place(s, 0, a); if (r.deck && R.height(s) > high + 1.6) continue; R.place(e, 0, b); stamp(a.x, R.height(s) - 0.16, a.z, b.x, R.height(e) - 0.16, b.z, r.half + 7.5); } }
  for (const p of places) if (p.kind !== 'radar' && p.road !== 'town') stamp(p.x, p.y - 0.1, p.z, p.x + 0.1, p.y - 0.1, p.z, p.kind === 'treasure' ? 9 : 14, -2);
  const edge: number[] = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i, x = X0 + i * CELL, z = Z0 + j * CELL, h = land[k]; if (D[k] < REACH) { const gap = Math.abs(h - Y[k]), w = clamp(gap * 1.5, 12, REACH - 5); land[k] = lerp(Y[k], h, smoothstep(0, w, D[k])); if (D[k] > 0 && D[k] < w) edge.push(k); clear[k] = D[k] < 1 ? F[k] === 14 || F[k] === 9 ? 255 : clamp(190 - 14 * (D[k] + 7.5), 140, 255) : D[k] < 6 ? 110 : 0; } if (x > -2600 && outside(x, z) < 62) clear[k] = 255; if (inTown(x, z, 14)) { land[k] = STREET - 0.12; clear[k] = 255; } else if (inTown(x, z, 90)) { const dx = Math.max(TOWN.x0 - x, x - TX1, 0), dz = Math.max(TOWN.z0 - z, z - TZ1, 0), t = smoothstep(14, 90, Math.hypot(dx, dz)); land[k] = lerp(STREET - 0.12, land[k], t); } }
  for (let pass = 0; pass < 3; pass++) for (const k of edge) if (D[k] > 1.5 && k > NX && k < land.length - NX) land[k] = (land[k] * 2 + land[k - 1] + land[k + 1] + land[k - NX] + land[k + NX]) / 6;      // round off the banks
})();
export const clearAt = (x: number, z: number) => clear[clamp(Math.round((z - Z0) / CELL), 0, NZ - 1) * NX + clamp(Math.round((x - X0) / CELL), 0, NX - 1)];

// Barriers: on the valley side, on the outside of sharp bends, and on both sides of the slip roads once they have left the deck.
for (const r of roads) { const R = r.route, n = r.rails.length, want = [new Uint8Array(n), new Uint8Array(n)]; for (let i = 0; i < n; i++) { const s = i * 2, y = R.height(s), k = R.curvature(s); [-1, 1].forEach((side, q) => { R.place(s, side * (r.half + 15), o); const e = r.kind === 'dirt' ? 0 : 1, drop = y - landAt(o.x, o.z), end = Math.min(s, R.length - s); if (r.deck && y > STREET + 1.2) { const at = r.id === 'up' ? R.length - s : s; want[q][i] = at > (side < 0 ? 95 : 205) ? 1 : 0; } else if (e && end > 26 && (drop > 2.4 || Math.abs(k) > 0.011 && k * side < 0)) want[q][i] = 1; }); } [0, 1].forEach(q => { for (let i = 0; i < n; i++) { let on = 0; for (let j = Math.max(0, i - 6); j <= Math.min(n - 1, i + 6); j++) on |= want[q][j]; if (on && !(r.deck && !want[q][i])) r.rails[i] |= q + 1; } }); }
for (const p of places) if (p.road !== 'town') { const r = byId(p.road), i = Math.round(p.s / 2); for (let j = Math.max(0, i - 11); j < Math.min(r.rails.length, i + 11); j++) { r.route.place(p.s, 0, o); const h = r.route.at(p.s).heading, right = (p.x - o.x) * Math.cos(h) + (p.z - o.z) * Math.sin(h) > 0; r.rails[j] &= right ? 1 : 2; } }

// No barrier across the mouth of a side road.
for (const [id, end, main] of [['coast', 1, 'pass'], ['trail', 0, 'pass'], ['trail', 1, 'pass'], ['port', 1, 'coast']] as const) { const r = byId(id).route, m = byId(main), at = end ? r.length - 30 : 30, near = r.at(end * r.length); let best = 1e9, s = 0; for (let t = 0; t < m.route.length; t += 2) { m.route.place(t, 0, o); const d = Math.hypot(o.x - near.x, o.z - near.z); if (d < best) { best = d; s = t; } } m.route.place(s, 0, o); const h = m.route.at(s).heading, a = r.at(at), right = (a.x - o.x) * Math.cos(h) + (a.z - o.z) * Math.sin(h) > 0; for (let j = Math.max(0, Math.round(s / 2) - 9); j < Math.min(m.rails.length, Math.round(s / 2) + 9); j++) m.rails[j] &= right ? 1 : 2; }

// ── questions ────────────────────────────────────────────────────────────────
const HASH = 32, cells = new Map<number, number[]>(), key = (x: number, z: number) => (Math.floor(x / HASH) + 4096) * 8192 + Math.floor(z / HASH) + 4096;
roads.forEach((r, q) => { for (let s = 0; s <= r.route.length; s += 8) { r.route.place(s, 0, o); const k = key(o.x, o.z), l = cells.get(k); if (l) l.push(q, s); else cells.set(k, [q, s]); } });
export interface Spot { road: RegionRoad; s: number; d: number; y: number }
/** The nearest region road within about 40 m at roughly this height, with the position on it. */
export function locate(x: number, z: number, y = 1e9): Spot | null {
  let best: Spot | null = null, score = 1e9; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const l = cells.get(key(x + a * HASH, z + b * HASH)); if (!l) continue; for (let i = 0; i < l.length; i += 2) { const r = roads[l[i]], R = r.route; let s = l[i + 1], d = 0; for (let q = 0; q < 2; q++) { const p = R.at(s), dx = x - p.x, dz = z - p.z, c = Math.cos(p.heading), n = Math.sin(p.heading); s = clamp(s + dx * n - dz * c, 0, R.length); d = dx * c + dz * n; } const p = R.at(s), miss = Math.abs((x - p.x) * Math.sin(p.heading) - (z - p.z) * Math.cos(p.heading)), h = R.height(s), v = Math.max(0, Math.abs(d) - r.half) + miss * 2 + (y < 1e8 && Math.abs(h - y) > 3.5 ? 60 : 0) + Math.abs(d) * 0.01; if (v < score) { score = v; best = { road: r, s, d, y: h }; } } } return best;
}
/** Position on the ring expressway: metres along it, metres from its centre line. */
export function onRing(x: number, z: number, hint = -1) { let s = hint, d = 0; if (s < 0) { let best = 1e9; for (let t = 0; t < loop.length; t += 24) { loop.place(t, 0, o); const q = (o.x - x) ** 2 + (o.z - z) ** 2; if (q < best) { best = q; s = t; } } } for (let i = 0; i < 3; i++) { const p = loop.at(s), dx = x - p.x, dz = z - p.z, c = Math.cos(p.heading), n = Math.sin(p.heading); d = dx * c + dz * n; s += (dx * n - dz * c) / (1 - d * p.curvature); } return { s, d }; }
export type Surface = 'asphalt' | 'gravel' | 'grass' | 'walk' | 'water';
export interface Ground { y: number; surface: Surface; spot: Spot | null }
/** What is under a point, for something at height `y` (bridges and the streets below them are different places). */
export function ground(x: number, z: number, y: number, ringD = 1e9): Ground {
  const top = y + 1.4; if (Math.abs(ringD) < W + 0.4 || ringD > 0 && ringD < loop.oncoming + W) if (0 <= top) return { y: 0, surface: 'asphalt', spot: null };
  const spot = locate(x, z, y); if (spot && spot.y <= top) { const over = Math.abs(spot.d) - spot.road.half; if (over < 0 || spot.road.deck && spot.y > STREET + 1.2 && over < (spot.d > 0 && spot.y > -0.6 ? 14 : 3)) return { y: spot.y, surface: spot.road.kind === 'dirt' ? 'gravel' : 'asphalt', spot }; if (over < 3) { const h = lerp(spot.y - 0.02, Math.max(landAt(x, z), spot.y - 0.4), over / 3); return { y: h, surface: 'gravel', spot }; } }
  if (inTown(x, z, TOWN.half)) { const u = (((x - TOWN.x0) % TOWN.px) + TOWN.px) % TOWN.px, v = (((z - TOWN.z0) % TOWN.pz) + TOWN.pz) % TOWN.pz, street = u < TOWN.half || u > TOWN.px - TOWN.half || v < TOWN.half || v > TOWN.pz - TOWN.half; return { y: street ? STREET : STREET + 0.14, surface: street ? 'asphalt' : 'walk', spot }; }
  const h = landAt(x, z); return h < SEA - 0.5 ? { y: h, surface: 'water', spot } : { y: h, surface: 'grass', spot };
}
