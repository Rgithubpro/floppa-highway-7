// Everyday traffic: follows the car in front, indicates before it changes lane, slows down a little in tunnels.
import { Rng, clamp } from '../core/math.ts';
import type { Route } from '../world/route.ts';

export interface VehicleType { name: string; halfWidth: number; halfLength: number; height: number; pace: number; share: number; colors: number; /** In units of 1500 kg. */ mass: number }
export const VEHICLES: readonly VehicleType[] = [
  { name: 'sedan', halfWidth: 0.92, halfLength: 2.35, height: 1.45, pace: 1.0, share: 0.27, colors: 8, mass: 1 },
  { name: 'hatch', halfWidth: 0.90, halfLength: 2.05, height: 1.50, pace: 1.0, share: 0.15, colors: 8, mass: 0.8 },
  { name: 'suv', halfWidth: 1.00, halfLength: 2.45, height: 1.80, pace: 0.98, share: 0.16, colors: 8, mass: 1.4 },
  { name: 'kei', halfWidth: 0.74, halfLength: 1.70, height: 1.75, pace: 0.93, share: 0.10, colors: 8, mass: 0.6 },
  { name: 'van', halfWidth: 1.03, halfLength: 2.95, height: 2.50, pace: 0.93, share: 0.09, colors: 4, mass: 1.5 },
  { name: 'taxi', halfWidth: 0.88, halfLength: 2.20, height: 1.75, pace: 1.02, share: 0.10, colors: 3, mass: 1.05 },
  { name: 'truck', halfWidth: 1.15, halfLength: 3.90, height: 3.10, pace: 0.87, share: 0.06, colors: 5, mass: 4 },
  { name: 'semi', halfWidth: 1.27, halfLength: 7.60, height: 3.90, pace: 0.84, share: 0.05, colors: 5, mass: 11 },
  { name: 'bus', halfWidth: 1.25, halfLength: 5.60, height: 3.20, pace: 0.86, share: 0.02, colors: 3, mass: 7.5 },
];
const HEAVY = 6;     // types from here on stay in the slower lanes

export interface TrafficCar {
  id: number; type: number; color: number; seed: number; lane: number; target: number;
  s: number; d: number; speed: number; desired: number; accel: number; yaw: number;
  signal: -1 | 0 | 1; signalTime: number; move: number; born: number;
  /** Knocked sideways by this much and this fast, and for how long the driver brakes with the hazard lights on. */
  shove?: number; shoveV?: number; hurt?: number;
  /** Set for cars away from the expressway: where they are in the world. */
  at?: { x: number; y: number; z: number; h: number; /** Slope of the road ahead, rise per metre. */ p: number };
}
/** Anyone the traffic must look out for. */
export interface Presence { s: number; d: number; speed: number; halfWidth: number; halfLength: number; ghost: boolean }

export class Traffic {
  static readonly AHEAD = 640; static readonly BEHIND = 130;
  readonly cars: TrafficCar[]; readonly route: Route; rng: Rng; time = 0; private ids = 0; /** 0..1: how many of the cars take part. */ share = 1;
  constructor(route: Route, seed: number, count: number, start = 0) {
    this.route = route; this.rng = new Rng(seed);
    this.cars = Array.from({ length: count }, () => this.blank());
    const p: Presence = { s: start, d: 0, speed: 38, halfWidth: 1, halfLength: 2.3, ghost: false };
    for (const c of this.cars) this.place(c, p, 60, Traffic.AHEAD);
  }
  private blank(): TrafficCar { return { id: -1, type: 0, color: 0, seed: 0, lane: 0, target: 0, s: -1e9, d: 0, speed: 0, desired: 0, accel: 0, yaw: 0, signal: 0, signalTime: 0, move: 0, born: 0, shove: 0, shoveV: 0, hurt: 0 }; }
  /** After a knock a car rolls back to its line by itself. */
  static recover(c: TrafficCar, dt: number) { if (c.hurt) c.hurt = Math.max(0, c.hurt - dt); if (!c.shove && !c.shoveV) return; c.shoveV = (c.shoveV ?? 0) * Math.exp(-2.2 * dt) - (c.shove ?? 0) * 2.4 * dt; c.shove = clamp((c.shove ?? 0) + c.shoveV * dt, -2.4, 2.4); if (Math.abs(c.shove) < 0.004 && Math.abs(c.shoveV) < 0.02) c.shove = c.shoveV = 0; }

  private laneFree(lane: number, s: number, half: number, front: number, rear: number, self: TrafficCar | null) {
    for (const c of this.cars) {
      if (c === self || (c.lane !== lane && c.target !== lane)) continue;
      const gap = c.s - s, bodies = VEHICLES[c.type].halfLength + half;
      if (gap < bodies + front && gap > -bodies - rear) return false;
    }
    return true;
  }
  private place(c: TrafficCar, p: Presence, from: number, to: number) {
    const r = this.rng, R = this.route;
    for (let i = 0; i < 12; i++) {
      let roll = r.unit(), type = 0; while (type < VEHICLES.length - 1 && (roll -= VEHICLES[type].share) > 0) type++;
      const lane = type >= HEAVY ? r.int(Math.max(1, R.lanes - 2)) : r.int(R.lanes), s = p.s + r.range(from, to), T = VEHICLES[type];
      if (!this.laneFree(lane, s, T.halfLength, 14, 14, c)) continue;
      Object.assign(c, this.blank(), {
        id: ++this.ids, type, color: r.int(T.colors), seed: r.unit(), lane, target: lane, s, d: R.laneCenter(lane), born: this.time,
        desired: (24 + lane * 1.9 + r.range(-1.5, 2.5)) * T.pace,
      });
      c.speed = c.desired; return true;
    }
    return false;
  }
  private canMove(c: TrafficCar, lane: number, players: readonly Presence[]) {
    const half = VEHICLES[c.type].halfLength;
    if (!this.laneFree(lane, c.s, half, 10, 12, c)) return false;
    const center = this.route.laneCenter(lane);
    for (const p of players) {
      const gap = c.s - p.s, reach = half + p.halfLength + 6 + Math.max(0, p.speed - c.speed) * 1.2;      // room for someone coming up fast
      if (Math.abs(p.d - center) < 2.6 && gap < reach && gap > -half - p.halfLength - 6) return false;
    }
    return true;
  }

  step(dt: number, players: readonly Presence[]) {
    this.time += dt; const R = this.route; let index = 0;
    for (const c of this.cars) {
      if (index++ >= this.cars.length * this.share) { c.id = -1; c.s = -1e9; continue; }
      let near = false; for (const p of players) if (c.s > p.s - Traffic.BEHIND && c.s < p.s + Traffic.AHEAD + 60) { near = true; break; }
      if (!near) {
        const p = players[this.rng.int(players.length)]; if (!p) continue;
        if (p.speed > 24 || !this.place(c, p, -Traffic.BEHIND + 5, -70)) this.place(c, p, Traffic.AHEAD - 160, Traffic.AHEAD);
        continue;
      }
      const T = VEHICLES[c.type];
      let gap = Infinity, lead = c.desired;
      for (const o of this.cars) {
        if (o === c || o.s <= c.s || o.s - c.s > 140) continue;
        const O = VEHICLES[o.type], g = o.s - c.s - O.halfLength - T.halfLength;
        if (g < gap && (o.target === c.target || Math.abs(o.d - c.d) < O.halfWidth + T.halfWidth + 0.2)) { gap = g; lead = o.speed; }
      }
      for (const p of players) {
        if (p.ghost || p.s <= c.s || Math.abs(p.d - c.d) > p.halfWidth + T.halfWidth + 0.1) continue;
        const g = p.s - c.s - p.halfLength - T.halfLength; if (g < gap) { gap = g; lead = p.speed; }
      }
      const desired = c.desired * (1 - 0.08 * R.tunnel(c.s, 120));
      let a = 1.5 * (1 - (c.speed / desired) ** 4);
      if (gap < 1e6) { const want = 4 + Math.max(0, c.speed * 1.2 + c.speed * (c.speed - lead) / 4.2); a -= 1.5 * (want / Math.max(gap, 0.5)) ** 2; }
      if (c.hurt) a = Math.min(a, c.speed > 12 ? -3.2 : 0);
      c.accel = clamp(a, -8, 1.5); c.speed = Math.max(0, c.speed + c.accel * dt);
      c.s += c.speed * dt / (1 - c.d * R.curvature(c.s));

      Traffic.recover(c, dt); if (c.lane === c.target) {
        c.d = R.laneCenter(c.lane) + (c.shove ?? 0); c.yaw = Math.atan2(c.shoveV ?? 0, Math.max(c.speed, 8)) * 0.7;
        if (c.signal === 0) {
          const stuck = gap < 35 && c.speed < desired - 1.5;
          if (this.rng.unit() < (stuck ? 0.35 : 0.018) * dt) {
            const dir = this.rng.int(2) ? 1 : -1, next = c.lane + dir, last = c.type >= HEAVY ? Math.max(0, R.lanes - 3) : R.lanes - 1;
            if (next >= 0 && next <= last && this.canMove(c, next, players)) { c.signal = dir; c.signalTime = 1.6; }
          }
        } else if ((c.signalTime -= dt) <= 0) {
          if (this.canMove(c, c.lane + c.signal, players)) { c.target = c.lane + c.signal; c.move = 0; } else c.signal = 0;
        }
      } else {
        c.move += dt / 2.6; const u = clamp(c.move), ease = u * u * (3 - 2 * u), from = R.laneCenter(c.lane), to = R.laneCenter(c.target);
        c.d = from + (to - from) * ease + (c.shove ?? 0); c.yaw = Math.atan2((c.shoveV ?? 0) + (to - from) * 6 * u * (1 - u) / 2.6, Math.max(c.speed, 5));
        if (u >= 1) { c.lane = c.target; c.signal = 0; }
      }
    }
  }
}
