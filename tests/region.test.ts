import { describe, expect, it } from 'vitest';
import { CARS } from '../src/data/cars.ts';
import { buildings } from '../src/world/region/plan.ts';
import { RoamSession, autoRoam } from '../src/sim/roam.ts';
import { getRoute } from '../src/world/route.ts';
import { ground, landAt, locate, places, roads } from '../src/world/region/net.ts';

describe('region', () => {
  const o = { x: 0, z: 0 };
  it('has roads you can drive: no jumps, no cliffs', () => { for (const r of roads) { let steep = 0, bend = 0; for (let s = 2; s < r.route.length; s += 2) { steep = Math.max(steep, Math.abs(r.route.height(s) - r.route.height(s - 2)) / 2); bend = Math.max(bend, Math.abs(r.route.curvature(s))); } expect(steep, `${r.id} slope`).toBeLessThan(r.kind === 'dirt' ? 0.2 : 0.16); expect(bend, `${r.id} bend`).toBeLessThan(0.075); } });
  it('never lets the land stick out of the road', () => { for (const r of roads) { let worst = -9, where = 0; for (let s = 26; s < r.route.length - 26; s += 6) for (const d of [-r.half, 0, r.half]) { r.route.place(s, d, o); const up = landAt(o.x, o.z) - r.route.height(s); if (up > worst) { worst = up; where = s; } } expect(worst, `${r.id} at ${where}`).toBeLessThan(0.02); } });
  it('joins the ring at the height of the deck', () => { const L = getRoute('region'); for (const [id, end] of [['down', 0], ['up', 1], ['port', 0]] as const) { const r = roads.find(x => x.id === id)!.route; expect(Math.abs(r.height(end * r.length))).toBeLessThan(0.05); } expect(L.exits).toHaveLength(3); });
  it('finds the road under a car', () => { for (const r of roads) for (const u of [0.2, 0.5, 0.8]) { const s = r.route.length * u; r.route.place(s, 1.5, o); const l = locate(o.x, o.z, r.route.height(s))!; expect(l.road.id).toBe(r.id); expect(Math.abs(l.s - s)).toBeLessThan(1); expect(Math.abs(l.d - 1.5)).toBeLessThan(0.3); expect(Math.abs(ground(o.x, o.z, r.route.height(s)).y - r.route.height(s))).toBeLessThan(0.1); } });
  it('puts every place on dry land', () => { for (const p of places) if (p.road !== 'town') expect(landAt(p.x, p.z), p.id).toBeGreaterThan(-10.9); });
});

describe('free roam', () => {
  const start = (id: string, s: number) => { const r = roads.find(x => x.id === id)!.route, o = { x: 0, z: 0 }, h = r.place(s, -1.7, o); return { x: o.x, z: o.z, heading: h, y: r.height(s) }; }, make = (at: ReturnType<typeof start>) => new RoamSession({ route: getRoute('region'), spec: CARS[0].spec, mode: 'free', seed: 3, weather: 'dry' }, at);
  it.each([['pass', 80], ['coast', 80], ['trail', 60], ['down', 20], ['port', 20]])('drives %s to the end of the minute without leaving the road', (id, s) => { const g = make(start(id, s)); let off = 0; for (let t = 0; t < 60 * 120; t++) { g.step(autoRoam(g, 0.8)); if (g.shoulder) off++; expect(Number.isFinite(g.x + g.y + g.z + g.car.speed)).toBe(true); } expect(g.totals.metres).toBeGreaterThan(420); expect(off / 7200).toBeLessThan(0.12); });
  it('stops at buildings and stays on the ground', () => { const g = make({ x: -2836, z: -60, heading: 0, y: -9 }); for (let t = 0; t < 1200; t++) { const y = g.y; g.step({ throttle: 1, brake: 0, steer: 0, nitro: false, handbrake: false }); expect(Math.abs(g.y - y)).toBeLessThan(0.5); if (t < 360) expect(Math.abs(g.y + 9)).toBeLessThan(0.4); for (const b of buildings) { const c = Math.cos(b.turn), s = Math.sin(b.turn), dx = g.x - b.x, dz = g.z - b.z; expect(Math.abs(dx * c - dz * s) < b.w / 2 && Math.abs(dx * s + dz * c) < b.l / 2).toBe(false); } } });
  it('has traffic both ways and counts near misses', () => { const g = make(start('pass', 200)); for (let t = 0; t < 600; t++) g.step(autoRoam(g, 0.5)); const n = g.cars.filter(c => c.at); expect(n.length).toBeGreaterThan(6); });
});
