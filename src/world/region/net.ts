// The region west of the ring expressway as pure data: heights, roads, slip roads, the town grid, places, and the questions the game asks about them.
import { clamp, hash01, lerp, smoothstep } from '../../core/math.ts';
import type { RoadKind } from '../mapData.ts';
import type { Surface } from '../../sim/surface.ts';
import { Route, getRoute } from '../route.ts';

export const X0 = -9200, X1 = -300, Z0 = -3600, Z1 = 3200, CELL = 5, NX = (X1 - X0) / CELL + 1, NZ = (Z1 - Z0) / CELL + 1, SEA = -11, STREET = -9;
/** Kitami: a grid of streets. Lines run every `px` metres in x and `pz` in z; `half` is half a street, `walk` the pavement. */
export const TOWN = { x0: -2900, z0: -420, px: 128, pz: 120, nx: 5, nz: 7, half: 4.6, walk: 3 }, TX1 = TOWN.x0 + TOWN.px * TOWN.nx, TZ1 = TOWN.z0 + TOWN.pz * TOWN.nz;
export interface RegionRoad { id: string; kind: RoadKind; name: string; route: Route; half: number; lamps: boolean; /** Barrier per 2 m of road: 1 left, 2 right. */ rails: Uint8Array; deck: number; /** Per 2 m of road: 0 on the land, 1 on a bridge, 2 in a tunnel. */ on: Uint8Array }

// ── shape of the land ────────────────────────────────────────────────────────
const noise = (x: number, z: number, seed: number) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * u * (u * (u * 6 - 15) + 10), b = v * v * v * (v * (v * 6 - 15) + 10); return lerp(lerp(hash01(i, j, seed), hash01(i + 1, j, seed), a), lerp(hash01(i, j + 1, seed), hash01(i + 1, j + 1, seed), a), b) * 2 - 1; };
const fbm = (x: number, z: number, oct: number, seed: number) => { let v = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { v += a * noise(x * f, z * f, seed + i); a *= 0.5; f *= 2.03; } return v; };
const PEAKS: [x: number, z: number, h: number, r: number][] = [[-5750, 380, 520, 1250], [-4750, -1150, 250, 820], [-6550, -1150, 290, 900], [-5250, 2500, 300, 850], [-7050, 1700, 470, 1100], [-7500, -200, 520, 950], [-8350, 820, 540, 1000], [-8500, -1000, 430, 950], [-8700, 2300, 420, 900], [-3700, 2800, 190, 700], [-3650, -1350, 120, 620]];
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
/** Valleys and spurs across a road, so that it needs a bridge or a tunnel there. */
const CUTS: { x: number; z: number; heading: number; rise: number; long: number; wide: number }[] = [];
const shaped = (x: number, z: number) => { let h = natural(x, z); if (x > -1420 && x < -920 && z < -2420) { const dx = x - HARBOUR.x, dz = z - HARBOUR.z, u = Math.abs(dx * Math.sin(HARBOUR.h) - dz * Math.cos(HARBOUR.h)), v = dx * Math.cos(HARBOUR.h) + dz * Math.sin(HARBOUR.h); h = lerp(h, Math.min(h, -21), smoothstep(36, 50, v) * smoothstep(150, 105, u)); } for (const c of CUTS) { const dx = x - c.x, dz = z - c.z; if (Math.abs(dx) + Math.abs(dz) > 520) continue; const u = dx * Math.sin(c.heading) - dz * Math.cos(c.heading), v = dx * Math.cos(c.heading) + dz * Math.sin(c.heading), k = Math.exp(-((u / c.long) ** 4)) * Math.exp(-((v / c.wide) ** 2)); h += c.rise * k; } return h; };
export const roads: RegionRoad[] = [];
const byId = (id: string) => roads.find(r => r.id === id)!;
function lay(id: string, kind: RoadKind, name: string, lanes: number, laneWidth: number, points: P[], ys: (line: P[]) => number[], lamps = false, deck = 0) {
  const line = through(points), y = ys(line), route = new Route({ id: 'region', name, lanes, laneWidth, points: [], shoulder: 1.5, line: { xs: line.map(p => p[0]), zs: line.map(p => p[1]), ys: y, bank: kind === 'ramp' || deck ? 0 : kind === 'dirt' ? 0.5 : 1 }, sections: [{ until: 1, name, kind: 'surface', city: 'none', lamp: 'warm' }] }); roads.push({ id, kind, name, route, half: route.edge + 0.5, lamps, rails: new Uint8Array(line.length), deck, on: new Uint8Array(line.length) }); return route;
}
const heightAt = (id: string, x: number, z: number) => { const r = byId(id).route; let best = 1e9, y = 0; for (let s = 0; s < r.length; s += 4) { r.place(s, 0, o); const d = Math.hypot(o.x - x, o.z - z); if (d < best) { best = d; y = r.height(s); } } return y; };
/** Legs side by side on a slope, joined by hairpins. */
const stack = (x: number, near: number, far: number, legs: number, step: number): P[] => { const out: P[] = [], r = step / 2; for (let i = 0; i < legs; i++) { const X = x - i * step, [a, b] = i % 2 ? [near, far] : [far, near], e = i % 2 ? 1 : -1; out.push([X, a], [X, (a + b) / 2], [X, b]); if (i < legs - 1) out.push([X - r * 0.3, b + e * r * 0.72], [X - r, b + e * r], [X - r * 1.7, b + e * r * 0.72]); } return out; };
lay('pass', 'touge', 'KUROMINE PASS', 2, 4.6, [[-2900, -60], [-3200, -40], [-3600, -150], [-4000, -60], [-4300, 150], [-4540, 40], [-4760, 230], [-4610, 480], [-4850, 640], [-5050, 520], ...stack(-5090, 90, 330, 6, 92), [-5590, 520], [-5740, 640], [-5900, 480], [-5920, 90], [-6050, -350], [-6450, -260], [-6660, 200], [-6500, 700], [-6650, 1150], [-6300, 1500], [-5850, 1340], [-5480, 1600], [-5080, 1480], [-4890, 1800], [-4600, 2060], [-4300, 2100], [-3820, 2040], [-3400, 1760], [-3300, 1250], [-3050, 900], [-2700, 690], [-2644, 420]], l => profile(l, 0.095, STREET, STREET));
/** Near another road, take over its exact height, so a side road leaves it without a step. */
const join = (y: number[], line: P[], id: string, id2 = id) => { const out = y.map((h, i) => { if (i > 60 && i < line.length - 60) return h; const r = byId(i > 60 ? id2 : id).route; const [x, z] = line[i]; let best = 1e9, at = 0; for (let s = 0; s < r.length; s += 2) { r.place(s, 0, o); const d = (o.x - x) ** 2 + (o.z - z) ** 2; if (d < best) { best = d; at = s; } } const p = r.at(at), t = at + (x - p.x) * Math.sin(p.heading) - (z - p.z) * Math.cos(p.heading); return lerp(h, r.height(t, r.edge), smoothstep(75, 11, Math.sqrt(best))); }), n = out.length; const a = [...out], b = [...out], m = 0.3; for (let i = 8; i < n; i++) a[i] = clamp(out[i], a[i - 1] - m, a[i - 1] + m); for (let i = n - 9; i >= 0; i--) b[i] = clamp(out[i], b[i + 1] - m, b[i + 1] + m); return a.map((v, i) => lerp(v, b[i], smoothstep(n * 0.4, n * 0.6, i))); };
lay('coast', 'coast', 'SHIRASE COAST ROAD', 2, 4.4, [[-2644, -420], [-2640, -720], [-2560, -1200], [-2660, -1800], [-2500, -2300], [-2900, -2470], [-3500, -2400], [-4100, -2500], [-4700, -2360], [-5300, -2440], [-5900, -2230], [-6300, -1800], [-6150, -1260], [-6330, -800], [-6050, -350]], l => join(profile(l, 0.08, STREET, heightAt('pass', -6050, -350), 3), l, 'pass'));
lay('trail', 'dirt', 'LOGGERS TRAIL', 2, 2.9, [[-4890, 1800], [-5200, 2120], [-5700, 2260], [-6180, 1950], [-6300, 1500]], l => join(profile(l, 0.12, heightAt('pass', -4890, 1800), heightAt('pass', -6300, 1500)), l, 'pass'));
const meets = (main: string, x: number, z: number) => heightAt(main, x, z);
lay('skyline', 'ridge', 'TSUKINE SKYLINE', 2, 4.6, [[-6660, 200], [-6900, 290], [-7200, 420], [-7560, 360], [-7860, 520], [-8220, 460], [-8540, 230], [-8600, -130], [-8380, -430], [-8520, -800], [-8330, -1150], [-7960, -1230], [-7690, -1030], [-7400, -1140], [-7330, -1450], [-7600, -1680], [-7480, -1980], [-7100, -1900], [-6840, -2130], [-6500, -2040], [-6300, -1800]], l => join(profile(l, 0.085, meets('pass', -6660, 200), meets('coast', -6300, -1800)), l, 'pass', 'coast'));
lay('shrine', 'forest', 'HOTARU SHRINE ROAD', 2, 3.5, [[-3600, -150], [-3640, -420], [-3900, -640], [-4090, -880], [-4360, -900], [-4480, -1160], [-4320, -1420], [-4560, -1610], [-4810, -1480], [-4990, -1700], [-4810, -1960], [-4700, -2360]], l => join(profile(l, 0.095, meets('pass', -3600, -150), meets('coast', -4700, -2360)), l, 'pass', 'coast'));
/** Along the shore: a few metres above the water all the way, climbing only to meet the pass. */
const ashore = (l: P[], a: number, b: number) => l.map((_, i) => { const low = SEA + 4.3 + Math.sin(i / 47) * 0.9, n = l.length - 1, at = (v: number, d: number) => (v - low) * smoothstep(Math.abs(v - low) * 9 + 20, 0, d); return low + at(a, i) + at(b, n - i); });
lay('lake', 'coast', 'MIZUMI LAKE ROAD', 2, 4.2, [[-3300, 1250], [-3440, 1060], [-3740, 900], [-4150, 860], [-4560, 930], [-4850, 1150], [-4930, 1430], [-4770, 1700], [-4480, 1860], [-4120, 1920], [-3790, 1850], [-3560, 1660], [-3360, 1480]], l => join(ashore(l, meets('pass', -3300, 1250), meets('pass', -3340, 1480)), l, 'pass'));
// Bridges and tunnels: [road, metres along it, how much the land rises (tunnel) or drops (bridge) there, half the length, how far to the sides].
for (const [id, s, rise, long, wide] of [['pass', 2200, -36, 62, 170], ['pass', 2580, 34, 88, 120], ['pass', 6420, -40, 74, 190], ['pass', 7420, 36, 104, 130], ['pass', 8300, -38, 66, 180], ['pass', 9020, 34, 78, 120], ['pass', 10000, -34, 58, 170], ['coast', 940, -17, 44, 200], ['coast', 3300, 36, 96, 150], ['coast', 4600, -36, 70, 190], ['coast', 5480, 32, 74, 120], ['skyline', 760, -40, 72, 190], ['skyline', 1580, 38, 120, 140], ['skyline', 2200, -42, 78, 200], ['skyline', 3400, 34, 86, 130], ['skyline', 3860, -38, 64, 180], ['shrine', 560, -24, 34, 120], ['shrine', 3080, -26, 38, 130], ['lake', 900, -14, 17, 90], ['lake', 2950, -14, 15, 90]] as const) { const r = byId(id), R = r.route, h = R.place(s, 0, o); CUTS.push({ x: o.x, z: o.z, heading: h, rise, long, wide }); const at = long * Math.log(Math.abs(rise) / (rise > 0 ? 10.5 : 3.2)) ** 0.25; for (let i = Math.round((s - at) / 8) * 4; i <= Math.round((s + at) / 8) * 4; i++) r.on[i] = rise > 0 ? 2 : 1; }
for (const r of roads) { const S = r.route.sections, name = S[0].name; let list: typeof S = [], from = 0; for (let i = 1; i <= r.on.length; i++) { const was = r.on[i - 1] === 2, now = i < r.on.length && r.on[i] === 2; if (i < r.on.length && was === now) continue; list.push({ ...S[0], name, kind: was ? 'tunnel' : 'surface', from: from * 2, to: i === r.on.length ? r.route.length : i * 2 }); from = i; } S.splice(0, S.length, ...list); list = []; }
/** Is the road on a bridge or a deck here? */
export const lifted = (r: RegionRoad, s: number) => r.on[Math.min(r.on.length - 1, Math.round(Math.max(0, s) / 2))] === 1 || !!r.deck && r.route.height(s) > STREET + 1.2;
export const bored = (r: RegionRoad, s: number) => r.on[Math.min(r.on.length - 1, Math.round(Math.max(0, s) / 2))] === 2;
// Slip roads: they start or end in the left lane of the expressway and run alongside it before they turn away.
const W = loop.wall, beside = (s: number, d: number): P => { loop.place(s, d, o); return [o.x, o.z]; }, off = (s: number, dir: 1 | -1): P[] => { const l = loop.laneCenter(0), p = [[0, l], [60, l - 2.6], [120, -W - 5], [185, -W - 13], [260, -W - 27]].map(([a, d]) => beside(s + a * dir, d)); return dir > 0 ? p : p.reverse(); }, down = (flat: number, fromStart: boolean) => (l: P[]) => { const n = l.length, land = profile(l, 0.05, STREET, STREET); return l.map((_, i) => { const at = (fromStart ? i : n - 1 - i) * 2; return lerp(0, land[i], smoothstep(flat, flat + 330, at)); }); };
/** No houses of the city where the region is, or where a slip road passes. */
loop.keepOff = (x, z, r) => { if (x < -900 && outside(x, z) > 170) return true; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const l = cells.get(key(x + a * HASH, z + b * HASH)); if (l) for (let i = 0; i < l.length; i += 2) { const R = roads[l[i]].route; R.place(l[i + 1], 0, o); if (Math.hypot(o.x - x, o.z - z) < r + 9) return true; } } return false; };
export const EXIT_A = Math.round(loop.length * 0.688), ENTRY = Math.round(loop.length * 0.872), EXIT_B = Math.round(loop.length * 0.93);
loop.exits = [{ from: EXIT_A + 30, to: EXIT_A + 190 }, { from: ENTRY - 190, to: ENTRY - 30 }, { from: EXIT_B + 30, to: EXIT_B + 190 }];
lay('down', 'ramp', 'KITAMI EXIT', 1, 4.4, [...off(EXIT_A, 1), [-1985, 235], [-2120, 186], [-2260, 180]], down(200, true), true, 1);
lay('up', 'ramp', 'KITAMI ENTRY', 1, 4.4, [[-2260, -180], [-2080, -220], [-1880, -520], [-1700, -850], ...off(ENTRY, -1)], down(200, false), true, 1);
lay('port', 'coast', 'HARBOUR ROAD', 2, 4.4, [...off(EXIT_B, 1), [-420, -1960], [-560, -2330], [-1200, -2440], [-1900, -2370], [-2500, -2300]], l => { const n = l.length, end = heightAt('coast', -2500, -2300), land = profile(l, 0.05, undefined, end); const yard = land[890]; return land.map((h, i) => lerp(0, lerp(h, yard, smoothstep(110, 60, Math.abs(i * 2 - 1780))), smoothstep(200, 560, i * 2)) + (i === n ? 0 : 0)); }, true, 1);

// ── places ───────────────────────────────────────────────────────────────────
export type PlaceKind = 'sale' | 'treasure' | 'photo' | 'radar' | 'garage' | 'dealer' | 'sprint';
export interface Place { id: string; kind: PlaceKind; name: string; x: number; y: number; z: number; heading: number; road: string; s: number }
export const places: Place[] = [];
/** Next to a road: metres along it, side (-1 left), distance from the edge. */
function beside2(id: string, kind: PlaceKind, name: string, road: string, share: number, side: number, away = 7.5) { const r = byId(road), s = r.route.length * share, d = side * (r.half + away), h = r.route.place(s, d, o); places.push({ id, kind, name, x: o.x, z: o.z, y: r.route.height(s), heading: h + (side < 0 ? 0.9 : -0.9), road, s }); }
/** The same, but by metres along the road. */
const beside3 = (id: string, kind: PlaceKind, name: string, road: string, s: number, side: number, away = 7.5) => beside2(id, kind, name, road, s / byId(road).route.length, side, away);
beside3('lot1', 'sale', 'Haruna Car Meet', 'pass', 13700, -1, 14); beside3('lot2', 'sale', 'Pass Tea House', 'pass', 5140, 1, 14); beside3('lot3', 'sale', 'Summit Lay-by', 'pass', 5960, 1, 14); beside3('lot4', 'sale', 'Lakeside Pier', 'lake', 1500, -1, 14); beside3('lot5', 'sale', 'Fishing Port', 'coast', 2620, 1, 14); beside3('lot6', 'sale', 'Sakura Ridge Overlook', 'skyline', 2720, 1, 14); beside3('lot7', 'sale', 'Harbour Yard', 'port', 1780, 1, 24); beside3('lot8', 'sale', 'Cedar Bend', 'coast', 5040, -1, 14);
beside3('hid1', 'treasure', 'Under the cedars', 'trail', 910, -1, 26); beside3('hid2', 'treasure', 'Behind the boat shed', 'coast', 2420, 1, 24); beside3('hid3', 'treasure', 'Old quarry', 'pass', 8760, -1, 30); beside3('hid4', 'treasure', 'Lake shore', 'lake', 2300, 1, 20);
beside3('pic1', 'photo', 'Summit view', 'pass', 5950, -1, 5); beside3('pic2', 'photo', 'Lake view', 'lake', 1750, -1, 5); beside3('pic3', 'photo', 'Sea cliffs', 'coast', 3620, 1, 5); beside3('pic4', 'photo', 'Port lights', 'coast', 2080, 1, 5); beside3('pic5', 'photo', 'First switchback', 'pass', 3080, 1, 5); beside3('pic6', 'photo', 'City view', 'port', 1150, -1, 5); beside3('pic7', 'photo', 'Skyline lookout', 'skyline', 1100, 1, 5); beside3('pic8', 'photo', 'Shrine gate', 'shrine', 1360, -1, 12);
for (const [id, name, road, at] of [['cam1', 'Valley straight', 'pass', 480], ['cam2', 'Ridge', 'pass', 7140], ['cam3', 'Valley return', 'pass', 13300], ['cam4', 'Coast straight', 'coast', 700], ['cam5', 'Cliff run', 'coast', 4200], ['cam6', 'Harbour mile', 'port', 2150], ['cam7', 'Skyline straight', 'skyline', 2950]] as const) beside3(id, 'radar', name, road, at, -1, 1.2);
beside3('climb', 'sprint', 'Kuromine hill climb', 'pass', 1400, -1, 4);
for (const [id, kind, name, i, j] of [['home', 'garage', 'Your garage', 2, 3], ['shop', 'dealer', 'Dealership', 3, 4]] as const) places.push({ id, kind, name, x: TOWN.x0 + TOWN.px * i + TOWN.half + 1.5, z: TOWN.z0 + TOWN.pz * (j + 0.5), y: STREET, heading: 0, road: 'town', s: 0 });

// ── paved and gravel squares beside the roads ────────────────────────────────
/** a = metres along, b = metres away from the road (or across a free square). Squares beside a road follow its bends and slope. */
export interface Pad { id: string; road: RegionRoad | null; side: number; s: number; x: number; z: number; h: number; y: number; A: number; b0: number; b1: number; gravel: boolean }
export const pads: Pad[] = [];
const padBy = (id: string, road: string, s: number, side: number, A: number, deep: number, gravel = false) => { const r = byId(road), h = r.route.place(s, side * (r.half + deep / 2), o); pads.push({ id, road: r, side, s, x: o.x, z: o.z, h, y: r.route.height(s), A, b0: r.half - 0.3, b1: r.half + deep, gravel }); };
for (const p of places) if (p.kind === 'sale' && p.id !== 'lot7') { const r = byId(p.road), h = r.route.place(p.s, 0, o); padBy(p.id, p.road, p.s, (p.x - o.x) * Math.cos(h) + (p.z - o.z) * Math.sin(h) > 0 ? 1 : -1, 31, 27); }
padBy('look1', 'pass', 5950, -1, 17, 10); padBy('look2', 'skyline', 1100, 1, 20, 11); padBy('look3', 'coast', 3620, 1, 18, 11); padBy('look4', 'lake', 1750, -1, 15, 9, true); padBy('torii', 'shrine', 1360, -1, 21, 34, true); padBy('village', 'shrine', 1180, 1, 15, 14, true); padBy('bay1', 'shrine', 700, 1, 11, 4, true); padBy('bay2', 'shrine', 2480, -1, 11, 4, true); padBy('bay3', 'shrine', 1500, 1, 11, 4, true);
/** Squares that stand on their own: the harbour yard, the meet by the junction with its way in, the dealer, the petrol station. */
const free = (id: string, x: number, z: number, h: number, A: number, B: number, y: number) => pads.push({ id, road: null, side: 1, s: 0, x, z, h, y, A, b0: -B, b1: B, gravel: false });
export const HARBOUR = (() => { const r = byId('port'), s = 1780, h = r.route.place(s, r.half + 33, o); return { x: o.x, z: o.z, h, y: r.route.height(s) }; })();
free('harbour', HARBOUR.x, HARBOUR.z, HARBOUR.h, 46, 33.5, HARBOUR.y); free('meet', -2172, 46, 0, 33, 25, STREET); free('meetway', -2228, 60, Math.PI / 2, 33, 5, STREET);
free('dealer', -2484, 120, 0, 31, 23.5, STREET + 0.15); free('fuel', -2338, 92, 0, 24, 34, STREET + 0.15);
/** World position of a point on a square. */
export function onPad(p: Pad, a: number, b: number, out: { x: number; z: number }) { if (p.road) { p.road.route.place(p.s + a, p.side * b, out); return p.road.route.height(p.s + a, p.side * Math.min(b, p.road.half)); } out.x = p.x + Math.sin(p.h) * a + Math.cos(p.h) * b; out.z = p.z - Math.cos(p.h) * a + Math.sin(p.h) * b; return p.y; }
/** The square under a point, or null. `spot` = the road position, if already known. */
export function padAt(x: number, z: number, y: number, spot: Spot | null): { pad: Pad; a: number; b: number; y: number } | null {
  for (const p of pads) { if (Math.abs(x - p.x) + Math.abs(z - p.z) > 92) continue; let a: number, b: number; if (p.road) { if (!spot || spot.road !== p.road) continue; a = spot.s - p.s; b = spot.d * p.side; } else { const dx = x - p.x, dz = z - p.z; a = dx * Math.sin(p.h) - dz * Math.cos(p.h); b = dx * Math.cos(p.h) + dz * Math.sin(p.h); } if (Math.abs(a) > p.A || b < p.b0 || b > p.b1) continue; const h = p.road ? p.road.route.height(p.s + a, p.side * Math.min(b, p.road.half)) : p.y; if (Math.abs(h - y) < 4) return { pad: p, a, b, y: h }; } return null;
}

// ── ground: the land, cut and filled to meet the roads ───────────────────────
export const land = new Float32Array(NX * NZ);
/** The land as you see it from above: the same, but closed over the tunnels. */
export const top = new Float32Array(NX * NZ);
/** Per point: 1 = open road below a tunnel roof, 2 = hillside beside a tunnel. */
export const roofed = new Uint8Array(NX * NZ);
/** Height of the ground in the open, on the same triangles as the mesh. */
export function landAt(x: number, z: number) { const u = clamp((x - X0) / CELL, 0, NX - 1.001), v = clamp((z - Z0) / CELL, 0, NZ - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * NX + i, h00 = top[k], h10 = top[k + 1], h01 = top[k + NX], h11 = top[k + NX + 1]; return a + b < 1 ? h00 + (h10 - h00) * a + (h01 - h00) * b : h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b); }
const inTown = (x: number, z: number, m = 0) => x > TOWN.x0 - m && x < TX1 + m && z > TOWN.z0 - m && z < TZ1 + m;
/** 0 = untouched land, 1 = road. Trees and grass keep away from it. */
export const clear = new Uint8Array(NX * NZ);
/** The mountain leans towards its roads: how much the land is lifted or lowered around them, on a grid of 20 m. */
const settle = (() => {
  const G = 20, gx = Math.ceil((X1 - X0) / G) + 2, gz = Math.ceil((Z1 - Z0) / G) + 2, far = 440, sum = new Float32Array(gx * gz), weight = new Float32Array(gx * gz), near = new Float32Array(gx * gz).fill(1e9), n = Math.ceil(far / G);
  for (const r of roads) for (let s = 0; s < r.route.length; s += 16) { if (r.deck && lifted(r, s)) continue; r.route.place(s, 0, o); const d = r.route.height(s) - natural(o.x, o.z), ci = Math.round((o.x - X0) / G), cj = Math.round((o.z - Z0) / G); for (let j = Math.max(0, cj - n); j <= Math.min(gz - 1, cj + n); j++) for (let i = Math.max(0, ci - n); i <= Math.min(gx - 1, ci + n); i++) { const q = (X0 + i * G - o.x) ** 2 + (Z0 + j * G - o.z) ** 2; if (q > far * far) continue; const k = j * gx + i, w = (1 - q / far / far) ** 2 / (500 + q) ** 1.6; sum[k] += w * d; weight[k] += w; if (q < near[k]) near[k] = q; } }
  for (let k = 0; k < sum.length; k++) { const d = Math.sqrt(near[k]); sum[k] = weight[k] ? sum[k] / weight[k] * smoothstep(far, 130, d) : 0; near[k] = d; }
  return (x: number, z: number, h: number) => { const u = clamp((x - X0) / G, 0, gx - 1.01), v = clamp((z - Z0) / G, 0, gz - 1.01), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * gx + i, at = (f: Float32Array) => lerp(lerp(f[k], f[k + 1], a), lerp(f[k + gx], f[k + gx + 1], a), b), d = at(sum); return h < SEA && d > 0 ? d * smoothstep(80, 22, at(near)) : d; };
})();
(() => {
  for (let j = 0; j < NZ; j += 2) for (let i = 0; i < NX; i += 2) { const x = X0 + i * CELL, z = Z0 + j * CELL, h = shaped(x, z); land[j * NX + i] = h + settle(x, z, h); }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (i & 1 || j & 1) { const a = i & ~1, b = Math.min(NX - 1, a + 2), c = j & ~1, d = Math.min(NZ - 1, c + 2), u = i & 1 ? 0.5 : 0, v = j & 1 ? 0.5 : 0; land[j * NX + i] = lerp(lerp(land[c * NX + a], land[c * NX + b], u), lerp(land[d * NX + a], land[d * NX + b], u), v); }
  // Close to the ring the land follows the city: low under the viaducts, high behind the walls of the old town cut.
  for (let j = 0; j < NZ; j++) for (let i = Math.floor((-2600 - X0) / CELL); i < NX; i++) { const x = X0 + i * CELL, z = Z0 + j * CELL, e = outside(x, z); if (e > 210) continue; const f = ((Math.atan2(x, -z) / (Math.PI * 2) + 1) % 1), old = smoothstep(0.722, 0.734, f) * smoothstep(0.838, 0.826, f); land[j * NX + i] = e < 14 ? -13 : lerp(lerp(-9.6, 6.8, old), land[j * NX + i], smoothstep(60, 210, e)); }
  top.set(land); const D = new Float32Array(NX * NZ).fill(1e9), Y = new Float32Array(NX * NZ), F = new Float32Array(NX * NZ), T = new Uint8Array(NX * NZ), REACH = 105, stamp = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, flat: number, least = -99, bore = 0) => { const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - REACH - X0) / CELL)), i1 = Math.min(NX - 1, Math.ceil((Math.max(ax, bx) + REACH - X0) / CELL)), j0 = Math.max(0, Math.floor((Math.min(az, bz) - REACH - Z0) / CELL)), j1 = Math.min(NZ - 1, Math.ceil((Math.max(az, bz) + REACH - Z0) / CELL)), vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz || 1; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = X0 + i * CELL, z = Z0 + j * CELL, t = clamp(((x - ax) * vx + (z - az) * vz) / l2), d = Math.max(least, Math.hypot(x - ax - vx * t, z - az - vz * t) - flat), k = j * NX + i; if (d < D[k]) { D[k] = d; Y[k] = ay + (by - ay) * t; F[k] = flat; T[k] = bore; } } };
  for (const r of roads) { const R = r.route, a = { x: 0, z: 0 }, b = { x: 0, z: 0 }; for (let s = 0; s < R.length; s += 8) { const e = Math.min(R.length, s + 8), bore = bored(r, s + 4) ? 1 : r.on[Math.min(r.on.length - 1, s / 2 + 2)] === 1 ? 3 : 0; let high = -99; for (const d of [-r.half - 5, 0, r.half + 5]) { R.place(s, d, a); high = Math.max(high, landAt(a.x, a.z)); } R.place(s, 0, a); if (r.deck && R.height(s) > high + 1.6) continue; R.place(e, 0, b); const lean = (v: number) => 0.24 + Math.abs(R.lean(v)) * r.half; stamp(a.x, R.height(s) - lean(s), a.z, b.x, R.height(e) - lean(e), b.z, r.half + 7.5, -99, bore); } }
  for (const p of places) if (p.kind === 'treasure') stamp(p.x, p.y - 0.1, p.z, p.x + 0.1, p.y - 0.1, p.z, 9, -2);
  for (const p of pads) { if (!p.road && p.id !== 'harbour' && !p.id.startsWith('meet')) continue; const a = { x: 0, z: 0 }, b = { x: 0, z: 0 }; for (let v = p.b0 + (p.road ? 6 : 3); v < p.b1 + 1; v += 7) for (let u = -p.A + 2; u < p.A - 3; u += 8) { const e = Math.min(p.A - 2, u + 8), h0 = onPad(p, u, Math.min(v, p.b1 - 2), a), h1 = onPad(p, e, Math.min(v, p.b1 - 2), b); stamp(a.x, h0 - 0.14, a.z, b.x, h1 - 0.14, b.z, 9); } }
  const edge: number[] = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i, x = X0 + i * CELL, z = Z0 + j * CELL, h = land[k];
    if (T[k] === 3) { if (D[k] < 1) { land[k] = Math.min(h, Y[k] - 1.3); clear[k] = 110; } continue; }
    if (T[k]) { roofed[k] = D[k] < 0.8 ? 1 : 2; if (roofed[k] === 1) { land[k] = Y[k]; top[k] = Math.max(h, Y[k] + 7.6); } if (D[k] < 2) clear[k] = 0; continue; }
    if (D[k] < REACH) { const gap = Math.abs(h - Y[k]), w = clamp(gap * 1.5, 12, REACH - 5), pad = F[k] === 14 || F[k] === 9 || F[k] === 17; land[k] = lerp(Y[k], h, smoothstep(0, w, D[k])); if (D[k] > 0 && D[k] < w) edge.push(k); clear[k] = D[k] < 1 ? pad ? 255 : clamp(190 - 14 * (D[k] + 7.5), 140, 255) : D[k] < 6 ? 110 : 0; } if (x > -2600 && outside(x, z) < 62) clear[k] = 255; if (inTown(x, z, 14)) { land[k] = STREET - 0.12; clear[k] = 255; } else if (inTown(x, z, 90)) { const dx = Math.max(TOWN.x0 - x, x - TX1, 0), dz = Math.max(TOWN.z0 - z, z - TZ1, 0), t = smoothstep(14, 90, Math.hypot(dx, dz)); land[k] = lerp(STREET - 0.12, land[k], t); } }
  for (let pass = 0; pass < 3; pass++) for (const k of edge) if (D[k] > 1.5 && k > NX && k < land.length - NX && !roofed[k - 1] && !roofed[k + 1] && !roofed[k - NX] && !roofed[k + NX]) land[k] = (land[k] * 2 + land[k - 1] + land[k + 1] + land[k - NX] + land[k + NX]) / 6;      // round off the banks
  for (let k = 0; k < land.length; k++) if (roofed[k] !== 1) top[k] = land[k];
})();
export const clearAt = (x: number, z: number) => clear[clamp(Math.round((z - Z0) / CELL), 0, NZ - 1) * NX + clamp(Math.round((x - X0) / CELL), 0, NX - 1)];

// Barriers: on the valley side, on the outside of sharp bends, and on both sides of the slip roads once they have left the deck.
for (const r of roads) { const R = r.route, n = r.rails.length, want = [new Uint8Array(n), new Uint8Array(n)]; for (let i = 0; i < n; i++) { const s = i * 2, y = R.height(s), k = R.curvature(s); [-1, 1].forEach((side, q) => { R.place(s, side * (r.half + 15), o); const e = r.kind === 'dirt' ? 0 : 1, drop = y - landAt(o.x, o.z), end = Math.min(s, R.length - s); if (r.on[i]) want[q][i] = 1; else if (r.deck && y > STREET + 1.2) { const at = r.id === 'up' ? R.length - s : s; want[q][i] = at > (side < 0 ? 95 : 205) ? 1 : 0; } else if (e && end > 26 && (drop > 2.4 || Math.abs(k) > 0.011 && k * side < 0)) want[q][i] = 1; }); } [0, 1].forEach(q => { for (let i = 0; i < n; i++) { let on = 0; for (let j = Math.max(0, i - 6); j <= Math.min(n - 1, i + 6); j++) on |= want[q][j]; if (on && !(r.deck && !want[q][i])) r.rails[i] |= q + 1; } }); }
for (const p of places) if (p.road !== 'town') { const r = byId(p.road), i = Math.round(p.s / 2); const q = p.kind === 'sale' ? 15 : 11; for (let j = Math.max(0, i - q); j < Math.min(r.rails.length, i + q); j++) { r.route.place(p.s, 0, o); const h = r.route.at(p.s).heading, right = (p.x - o.x) * Math.cos(h) + (p.z - o.z) * Math.sin(h) > 0; if (!r.on[j]) r.rails[j] &= right ? 1 : 2; } }

for (const p of pads) if (p.road) { const r = p.road; for (let j = Math.max(0, Math.round((p.s - p.A) / 2)); j <= Math.min(r.rails.length - 1, Math.round((p.s + p.A) / 2)); j++) if (!r.on[j]) r.rails[j] &= p.side > 0 ? 1 : 2; }
{ const r = byId('port'); for (let j = Math.round((1780 - 46) / 2); j < (1780 + 46) / 2; j++) r.rails[j] &= 1; }
// No barrier across the mouth of a side road.
for (const [id, end, main] of [['coast', 1, 'pass'], ['trail', 0, 'pass'], ['trail', 1, 'pass'], ['port', 1, 'coast'], ['skyline', 0, 'pass'], ['skyline', 1, 'coast'], ['shrine', 0, 'pass'], ['shrine', 1, 'coast'], ['lake', 0, 'pass'], ['lake', 1, 'pass']] as const) { const r = byId(id).route, m = byId(main), at = end ? r.length - 30 : 30, near = r.at(end * r.length); let best = 1e9, s = 0; for (let t = 0; t < m.route.length; t += 2) { m.route.place(t, 0, o); const d = Math.hypot(o.x - near.x, o.z - near.z); if (d < best) { best = d; s = t; } } m.route.place(s, 0, o); const h = m.route.at(s).heading, a = r.at(at), right = (a.x - o.x) * Math.cos(h) + (a.z - o.z) * Math.sin(h) > 0; for (let j = Math.max(0, Math.round(s / 2) - 9); j < Math.min(m.rails.length, Math.round(s / 2) + 9); j++) m.rails[j] &= right ? 1 : 2; }

// ── questions ────────────────────────────────────────────────────────────────
const HASH = 32, cells = new Map<number, number[]>(), key = (x: number, z: number) => (Math.floor(x / HASH) + 4096) * 8192 + Math.floor(z / HASH) + 4096;
roads.forEach((r, q) => { for (let s = 0; s <= r.route.length; s += 8) { r.route.place(s, 0, o); const k = key(o.x, o.z), l = cells.get(k); if (l) l.push(q, s); else cells.set(k, [q, s]); } });
export interface Spot { road: RegionRoad; s: number; d: number; y: number }
/** The nearest region road within about 40 m at roughly this height, with the position on it. */
export function locate(x: number, z: number, y = 1e9): Spot | null {
  let best: Spot | null = null, score = 1e9; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const l = cells.get(key(x + a * HASH, z + b * HASH)); if (!l) continue; for (let i = 0; i < l.length; i += 2) { const r = roads[l[i]], R = r.route; let s = l[i + 1], d = 0; for (let q = 0; q < 2; q++) { const p = R.at(s), dx = x - p.x, dz = z - p.z, c = Math.cos(p.heading), n = Math.sin(p.heading); s = clamp(s + dx * n - dz * c, 0, R.length); d = dx * c + dz * n; } const p = R.at(s), miss = Math.abs((x - p.x) * Math.sin(p.heading) - (z - p.z) * Math.cos(p.heading)), h = R.height(s, d), v = Math.max(0, Math.abs(d) - r.half) + miss * 2 + (y < 1e8 && Math.abs(h - y) > 3.5 ? 60 : 0) + Math.abs(d) * 0.01; if (v < score) { score = v; best = { road: r, s, d, y: h }; } } } return best;
}
/** Position on the ring expressway: metres along it, metres from its centre line. */
export function onRing(x: number, z: number, hint = -1) { let s = hint, d = 0; if (s < 0) { let best = 1e9; for (let t = 0; t < loop.length; t += 24) { loop.place(t, 0, o); const q = (o.x - x) ** 2 + (o.z - z) ** 2; if (q < best) { best = q; s = t; } } } for (let i = 0; i < 3; i++) { const p = loop.at(s), dx = x - p.x, dz = z - p.z, c = Math.cos(p.heading), n = Math.sin(p.heading); d = dx * c + dz * n; s += (dx * n - dz * c) / (1 - d * p.curvature); } return { s, d }; }

export interface Ground { y: number; surface: Surface; spot: Spot | null }
/** What is under a point, for something at height `y` (bridges and the streets below them are different places). */
export function ground(x: number, z: number, y: number, ringD = 1e9): Ground {
  const top = y + 1.4; if (Math.abs(ringD) < W + 0.4 || ringD > 0 && ringD < loop.oncoming + W) if (0 <= top) return { y: 0, surface: 'asphalt', spot: null };
  const spot = locate(x, z, y);
  if (!spot || Math.abs(spot.d) > spot.road.half) { const q = padAt(x, z, y, spot); if (q && q.y <= top) return { y: q.y, surface: q.pad.gravel ? 'gravel' : 'asphalt', spot }; }
  if (spot && spot.y <= top) { const over = Math.abs(spot.d) - spot.road.half; if (bored(spot.road, spot.s)) { if (y < spot.y + 7 && over < 5) return { y: spot.y, surface: over > -0.75 ? 'gutter' : 'asphalt', spot }; if (over < 9) return { y: landAt(x, z), surface: 'grass', spot }; } if (over < 0 || lifted(spot.road, spot.s) && over < (spot.road.deck ? spot.d > 0 && spot.y > -0.6 ? 14 : 3 : 1.2)) return { y: spot.y, surface: spot.road.kind === 'dirt' ? 'dirt' : over > -0.75 ? 'gutter' : 'asphalt', spot }; if (over < 3 && !lifted(spot.road, spot.s)) { const h = lerp(spot.y - 0.02, Math.max(landAt(x, z), spot.y - 0.4), over / 3); return { y: h, surface: 'gravel', spot }; } }
  if (inTown(x, z, TOWN.half)) { const u = (((x - TOWN.x0) % TOWN.px) + TOWN.px) % TOWN.px, v = (((z - TOWN.z0) % TOWN.pz) + TOWN.pz) % TOWN.pz, street = u < TOWN.half || u > TOWN.px - TOWN.half || v < TOWN.half || v > TOWN.pz - TOWN.half; return { y: street ? STREET : STREET + 0.14, surface: street ? 'asphalt' : 'walk', spot }; }
  const h = landAt(x, z); return h < SEA - 0.5 ? { y: h, surface: 'water', spot } : { y: h, surface: 'grass', spot };
}

/** Places the test mode jumps to: every kind of road once. */
export function testSpots() {
  const list: { name: string; x: number; y: number; z: number; heading: number }[] = [], at = (name: string, id: string, share: number) => { const r = roads.find(q => q.id === id); if (!r) return; const s = r.route.length * share, h = r.route.place(s, -r.route.laneWidth / 2, o); list.push({ name, x: o.x, z: o.z, y: r.route.height(s), heading: h }); };
  const p = loop.place(loop.length * 0.1, loop.laneCenter(1), o); list.push({ name: 'Expressway', x: o.x, z: o.z, y: 0, heading: p }); const d = places.find(q => q.id === 'shop')!; list.push({ name: 'Dealership', x: d.x - 5, z: d.z + 20, y: d.y, heading: 0 });
  at('Touge pass', 'pass', 0.22); at('Summit', 'pass', 0.41); at('Tunnel', 'pass', 0.172); at('Skyline', 'skyline', 0.4); at('Shrine road', 'shrine', 0.4); at('Lake shore', 'lake', 0.4); at('Coast', 'coast', 0.45); at('Harbour', 'port', 0.7); return list;
}
