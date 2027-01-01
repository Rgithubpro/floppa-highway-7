import { describe, expect, it } from 'vitest';
import type { DriveInput } from '../src/core/types.ts';
import { type CarSpec, upgraded } from '../src/sim/car.ts';
import { autoDrive } from '../src/sim/driver.ts';
import { RULES, Scoring, creditsFor, speedBonus, tierFor } from '../src/sim/scoring.ts';
import { hull, separation } from '../src/sim/collide.ts';
import { STEP, Session } from '../src/sim/session.ts';
import { VEHICLES } from '../src/sim/traffic.ts';
import { getRoute } from '../src/world/route.ts';

const spec: CarSpec = { topMph: 160, zeroTo100: 5.62, brake: 13, grip: 11.5, nitroSeconds: 2.5, halfWidth: 0.93, halfLength: 2.19, gears: 6, mass: 1, drive: 'RWD', electric: false };
const go = (o: Partial<DriveInput> = {}): DriveInput => ({ throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false, ...o });
const loop = getRoute('loop');
const empty = (o = {}) => new Session({ route: loop, spec, mode: 'free', seed: 1, trafficCount: 0, weather: 'dry', ...o });

describe('routes', () => {
  it.each(['loop', 'bay'] as const)('%s closes smoothly and has gentle bends', id => {
    const r = getRoute(id); let sharpest = 0, jump = 0, step = 0;
    for (let s = 0; s < r.length; s++) { const a = r.at(s), b = r.at(s + 1); sharpest = Math.max(sharpest, Math.abs(a.curvature)); jump = Math.max(jump, Math.abs(a.curvature - b.curvature)); step = Math.max(step, Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - 1)); }
    expect(1 / sharpest).toBeGreaterThan(330); expect(jump).toBeLessThan(5e-5); expect(step).toBeLessThan(0.01);
    expect(r.length).toBeGreaterThan(8000); expect(r.sections.at(-1)!.to).toBe(r.length);
  });
});
describe('scoring', () => {
  it('pays what the reference recording shows', () => { expect(creditsFor(7271, 8)).toBe(1574); expect(creditsFor(1045, 2)).toBe(239); });
  it('scales with speed', () => { expect([100, 125, 150, 200, 260].map(speedBonus)).toEqual([1, 1.25, 1.5, 2, 2]); });
  it('sorts passes by gap', () => { expect([1.3, 1.29, 0.8, 0.79, 0.38, 0.37].map(tierFor)).toEqual([null, 'near', 'near', 'close', 'close', 'insane']); });
  it('builds and caps the combo', () => { const s = new Scoring(); expect([s.addPass('close', 90, false), s.addPass('close', 90, false), s.addPass('near', 90, false)]).toEqual([300, 600, 450]); for (let i = 0; i < 20; i++) s.addPass('near', 90, false); expect(s.combo).toBe(12); });
});
describe('driving', () => {
  const run = (sp: CarSpec, seconds: number, input: DriveInput, o = {}) => { const x = empty({ spec: sp, ...o }); x.car.speed = 0; x.car.gear = 1; let t100 = 0; for (let t = 0; t < seconds; t += STEP) { x.step(input); if (!t100 && x.car.mph >= 100) t100 = t; } return { x, t100 }; };
  it('matches its 0-100 time and top speed', () => { const { x, t100 } = run(spec, 60, go({ throttle: 1 })); expect(t100).toBeGreaterThan(5.4); expect(t100).toBeLessThan(6.6); expect(x.car.mph).toBeGreaterThan(156); expect(x.car.mph).toBeLessThan(162); expect(Math.abs(x.car.d)).toBeLessThan(1.5); });
  it('gets faster with upgrades', () => { const a = run(spec, 20, go({ throttle: 1 })), b = run(upgraded(spec, { engine: 5, turbo: 5, tires: 5, nitro: 5 }), 20, go({ throttle: 1 })); expect(b.t100).toBeLessThan(a.t100); expect(b.x.car.mph).toBeGreaterThan(a.x.car.mph + 8); });
  it('uses every gear', () => { const x = empty(); x.car.speed = 0; x.car.gear = 1; const seen = new Set<number>(); for (let i = 0; i < 120 * 40; i++) { x.step(go({ throttle: 1 })); seen.add(x.car.gear); } expect(seen.size).toBe(6); });
  it('needs longer to stop in the wet and without ABS', () => { const stop = (o: object) => { const x = empty(o); x.car.speed = 45; const s = x.car.s; while (x.car.speed > 0.3) x.step(go({ brake: 1 })); return x.car.s - s; }; const dry = stop({}), wet = stop({ weather: 'rain' }), locked = stop({ assists: { abs: false, tcs: true, steerAssist: 1 } }); expect(wet).toBeGreaterThan(dry * 1.1); expect(locked).toBeGreaterThan(dry * 1.1); });
  it('changes one lane in a sensible time and stays inside the barriers', () => { const x = empty(); x.car.speed = 55; const d = x.car.d; let t = 0; while (x.car.d < d + 3.6 && t < 4) { x.step(go({ throttle: 0.6, steer: 1 })); t += STEP; } expect(t).toBeGreaterThan(0.4); expect(t).toBeLessThan(1); for (let i = 0; i < 600; i++) x.step(go({ steer: 1, throttle: 1 })); expect(Math.abs(x.car.d)).toBeLessThan(loop.wall); });
  it('keeps the body calm', () => { const x = empty(); let worst = 0; for (let i = 0; i < 120 * 30; i++) { x.step(go({ throttle: 1, steer: Math.sin(i / 60) * 0.6 })); worst = Math.max(worst, Math.abs(x.car.pitch), Math.abs(x.car.roll), Math.abs(x.car.heave)); } expect(worst).toBeLessThan(0.14); });
});
describe('a drive', () => {
  const beside = (gap: number, mode: 'free' | 'ranked' = 'free') => { const x = new Session({ route: loop, spec, mode, seed: 1, trafficCount: 1, weather: 'dry' }), c = x.cars[0]; Object.assign(c, { id: 1, type: 0, s: x.car.s + 60, lane: 2, target: 2, d: 0, speed: 25, desired: 25, signal: 0 }); x.car.speed = 45; x.car.d = gap + VEHICLES[0].halfWidth + spec.halfWidth; return x; };
  it('scores a near miss once and then loses the combo', () => { const x = beside(1); for (let i = 0; i < 600; i++) { x.car.d = 1 + 0.92 + 0.93; x.car.yaw = 0; x.step(go({ throttle: 0.4 })); if (x.events.some(e => e.type === 'pass')) break; } expect(x.events.filter(e => e.type === 'pass')).toHaveLength(1); expect(x.score.combo).toBe(2); for (let i = 0; i < 120 * 4; i++) x.step(go({ throttle: 0.4 })); expect(x.score.combo).toBe(1); });
  it('banks on a crash in free drive, ends the run in ranked', () => { for (const mode of ['free', 'ranked'] as const) { const x = beside(-1.5, mode); x.score.time = 5; for (let i = 0; i < 900 && !x.totals.crashes; i++) x.step(go({ throttle: 0.4 })); expect(x.totals.crashes).toBe(1); expect(x.totals.credits).toBeGreaterThan(0); expect(x.over).toBe(mode === 'ranked'); } });
  it('scrapes along a car without a crash and never goes backwards', () => { for (const mph of [120, 160, 220]) for (const off of [1.5, 0.9, 0]) { const x = beside(0), c = x.cars[0]; x.car.speed = mph / 2.2369; x.car.spec = { ...spec, topMph: 240 }; x.car.d = off; c.s = x.car.s + 40; const before = x.car.speed; let least = 1e9, pieces = 0, prev = x.car.s, hit = false; for (let i = 0; i < 240; i++) { pieces = Math.max(pieces, x.pieces); x.step(go({ throttle: 0.3 })); least = Math.min(least, x.car.speed); expect(x.car.s).toBeGreaterThanOrEqual(prev - 0.25); prev = x.car.s; hit ||= x.events.some(e => e.type === 'contact'); const inside = Math.abs(c.s - x.car.s) < (VEHICLES[0].halfLength + spec.halfLength) * 0.9 && Math.abs(c.d - x.car.d) < (VEHICLES[0].halfWidth + spec.halfWidth) * 0.9 - 0.15; expect(inside, `${mph} ${off} step ${i}`).toBe(false); } expect(hit).toBe(true); expect(least).toBeGreaterThan(0); if (off === 0) expect(least).toBeLessThan(before * 0.8); if (mph === 220) expect(pieces).toBeGreaterThanOrEqual(3); } });
  it('keeps most of its speed in a side-swipe', () => { const x = beside(0.3), c = x.cars[0]; c.s = x.car.s; x.car.speed = 60; x.car.yaw = 0.06; c.d = x.car.d + VEHICLES[0].halfWidth + spec.halfWidth + 0.1; c.lane = c.target = 4; c.d = 7.2; x.car.d = 7.2 - 1.9; c.speed = 58; let first = 0; for (let i = 0; i < 60 && !first; i++) { const v = x.car.speed; x.step(go({ throttle: 0, steer: 0.4 })); if (x.events.some(e => e.type === 'contact')) first = x.car.speed / v; } expect(first).toBeGreaterThan(0.81); expect(first).toBeLessThan(0.97); expect(x.totals.crashes).toBe(0); });
  it('goes clearly faster with nitro, in the top gear too, and burns it', () => { const x = empty(); x.car.speed = 158 / 2.2369; x.car.gear = 6; x.car.nitro = 1; for (let i = 0; i < 120; i++) x.step(go({ throttle: 1 })); const before = x.car.mph; for (let i = 0; i < 240; i++) x.step(go({ throttle: 1, nitro: true })); expect(x.car.mph).toBeGreaterThan(before * 1.1); expect(x.car.mph).toBeLessThan(160 * 1.25); expect(x.car.nitro).toBeLessThan(0.3); });
  it('has a tight box and a wider zone for near misses', () => { const a = hull(0, 0, 0, 1, 2.3), b = hull(2.0, 0, 0, 1, 2.3); expect(separation(a, b)).toBeCloseTo(0.12, 2); expect(separation(a, hull(1.4, 4.4, 0.3, 1, 2.3))).toBeGreaterThan(-0.2); });
  it('pays nothing on the shoulder', () => { const x = empty(); x.car.d = -loop.wall + 1.1; const before = x.score.score; x.step(go()); expect(x.score.score).toBe(before); expect(x.score.paused).toBe('shoulder'); });
  it('ends a ranked run after three minutes', () => { const x = empty({ mode: 'ranked' }); for (let i = 0; i < 120 * 181 && !x.over; i++) x.step(go({ throttle: 1 })); expect(x.over).toBe(true); expect(x.totals.seconds).toBeCloseTo(RULES.timedSeconds, 0); });
});
describe('traffic', () => {
  it.each(['loop', 'bay'] as const)('on %s never drives through itself, changes lanes, and the test driver copes', id => {
    const route = getRoute(id); let overlaps = 0, moves = 0, crashes = 0, passes = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const x = new Session({ route, spec, mode: 'free', seed, weather: 'wet' });
      for (let i = 0; i < 120 * 120; i++) {
        x.step(autoDrive(x.car, x.cars, route, x.wet)); expect(Number.isFinite(x.car.s + x.car.d + x.score.score)).toBe(true);
        if (i % 60) continue;
        x.cars.forEach((a, n) => { if (a.lane !== a.target) moves++; for (let m = n + 1; m < x.cars.length; m++) { const b = x.cars[m]; if (Math.abs(a.s - b.s) < VEHICLES[a.type].halfLength + VEHICLES[b.type].halfLength && Math.abs(a.d - b.d) < VEHICLES[a.type].halfWidth + VEHICLES[b.type].halfWidth) overlaps++; } });
      }
      crashes += x.totals.crashes; passes += x.events.filter(e => e.type === 'pass').length;
    }
    expect(overlaps).toBe(0); expect(moves).toBeGreaterThan(0); expect(passes).toBeGreaterThan(20); expect(crashes).toBeLessThan(12);
  });
});
