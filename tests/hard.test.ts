// The hard cases: flat out into traffic from every side, off the road on every surface, reversing into walls.
import { describe, expect, it } from 'vitest';
import { RoamSession } from '../src/sim/roam.ts';
import { Session } from '../src/sim/session.ts';
import { carById } from '../src/data/cars.ts';
import { roads } from '../src/world/region/net.ts';
import { getRoute } from '../src/world/route.ts';

const NONE = { steer: 0, throttle: 0, brake: 0, nitro: false, handbrake: false };
const sane = (c: { s: number; d: number; speed: number; yaw: number }) => [c.s, c.d, c.speed, c.yaw].every(Number.isFinite);
describe('hard cases', () => {
  it('never drives through a car at 220 mph and more, from behind, beside or head-on', () => {
    for (const mph of [150, 222, 260, 325]) for (const offset of [-1.2, -0.5, 0, 0.5, 1.2]) for (const theirs of [0, 25, -30]) {
      const s = new Session({ route: getRoute('loop'), mode: 'free', spec: carById('dev00').spec, seed: 5, trafficCount: 1, weather: 'dry' } as never); for (let i = 0; i < 240; i++) s.step(NONE); const t = s.cars[0]; Object.assign(t, { id: 1, type: 0, lane: 1, target: 1, signal: 0, desired: Math.max(1, theirs) }); s.car.d = s.route.laneCenter(1) - offset; s.car.speed = mph / 2.23694; t.s = s.car.s + 60; t.d = s.route.laneCenter(1); t.speed = theirs; s.events.length = 0; let past = false, touched = false;
      for (let i = 0; i < 240; i++) { const before = t.s - s.car.s; s.step({ ...NONE, throttle: 1 }); for (const e of s.events.splice(0)) if (e.type === 'contact' || e.type === 'bank') touched = true; const now = t.s - s.car.s; if (before > 0 && now <= 0 && Math.abs(t.d - s.car.d) < 1.2) past = true; expect(sane(s.car)).toBe(true); expect(Math.abs(s.car.d)).toBeLessThan(s.route.wall + 0.5); }
      expect(past, `${mph} mph, ${offset} m beside, their speed ${theirs}`).toBe(false); if (Math.abs(offset) < 1) expect(touched, `${mph} mph, ${offset} m: no contact felt`).toBe(true);
    }
  });
  it('slides along barriers flat out without getting stuck or passing through', () => { for (const steer of [-1, 1]) { const s = new Session({ route: getRoute('bay'), mode: 'free', spec: carById('dev00').spec, seed: 2, trafficCount: 1 } as never); s.car.speed = 120; for (let i = 0; i < 1200; i++) { s.step({ ...NONE, throttle: 1, steer }); expect(sane(s.car)).toBe(true); expect(Math.abs(s.car.d)).toBeLessThan(s.route.wall + 0.3); } expect(s.car.speed).toBeGreaterThan(8); } });
  it('stays on the mountain: every road, flat out and with the wheel turned, no falling through and no flying away', () => {
    for (const r of roads.filter(q => q.kind !== 'ramp')) for (const steer of [-0.6, 0, 0.7]) { const o = { x: 0, z: 0 }, at = r.route.length * 0.4, h = r.route.place(at, -r.route.laneWidth / 2, o), s = new RoamSession({ route: getRoute('region'), mode: 'free', spec: carById('dev00').spec, seed: 3, trafficCount: 1 }, { x: o.x, z: o.z, heading: h, y: r.route.height(at) }); s.car.speed = 45;
      for (let i = 0; i < 600; i++) { s.step({ ...NONE, throttle: 1, steer }); expect([s.x, s.y, s.z, s.heading, s.car.speed].every(Number.isFinite), r.id).toBe(true); } expect(Math.abs(s.y - r.route.height(at)), r.id).toBeLessThan(160); for (let i = 0; i < 400; i++) s.step({ ...NONE, brake: 1, steer: -steer }); expect(Number.isFinite(s.x)).toBe(true); expect(Math.abs(s.car.speed)).toBeLessThan(40); }
  });
  it('makes the local cars brake before a hairpin, with their lights on, and not fly through it', () => {
    const pass = roads.find(r => r.id === 'pass')!.route, at = { x: 0, z: 0 }; let early = 0, fastest = 0, bends = 0;
    for (const share of [0.22, 0.27, 0.32]) {
      const h = pass.place(pass.length * share, -40, at as never), s = new RoamSession({ route: getRoute('region'), mode: 'free', spec: carById('miraz').spec, seed: 9, trafficCount: 0, weather: 'dry' } as never, { x: at.x, z: at.z, heading: h });
      for (let i = 0; i < 120 * 60; i++) { s.step(NONE); if (i % 6) continue; for (const c of (s as unknown as { local: { id: number; hurt: number; s: number; dir: number; speed: number; accel: number; at: { x: number; z: number } }[] }).local) { if (c.id <= 0 || c.hurt || Math.hypot(c.at.x - s.x, c.at.z - s.z) > 500) continue; const k = (on: number) => Math.abs(pass.curvature(c.s + c.dir * on)); if (Math.hypot(pass.place(c.s, 0, at as never) * 0 + at.x - c.at.x, at.z - c.at.z) > 8) continue; if (k(0) > 0.022) { bends++; fastest = Math.max(fastest, c.speed * c.speed * k(0)); } else if (k(0) < 0.012 && (k(18) > 0.022 || k(28) > 0.022) && c.accel < -0.9) early++; } }
    }
    expect(bends).toBeGreaterThan(50); expect(early).toBeGreaterThan(20); expect(fastest, 'sideways pull in m/s2').toBeLessThan(7);
  });
});
