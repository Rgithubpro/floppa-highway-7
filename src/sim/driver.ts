// A computer driver: test runs, the car behind the title screen, and opponents in multiplayer.
import { clamp } from '../core/math.ts';
import type { DriveInput } from '../core/types.ts';
import type { Route } from '../world/route.ts';
import { Car } from './car.ts';
import { type TrafficCar, VEHICLES } from './traffic.ts';

/** `nerve` 0..1: how close it dares to pass and how late it brakes. */
export function autoDrive(car: Car, traffic: readonly TrafficCar[], route: Route, wet = 0, nerve = 0.5): DriveInput {
  const here = route.nearestLane(car.d), margin = 0.55 - 0.35 * nerve; let best = here, bestValue = -1e9;
  for (let l = Math.max(0, here - 1); l <= Math.min(route.lanes - 1, here + 1); l++) {
    let room = 260, blocked = false; const center = route.laneCenter(l);
    for (const c of traffic) {
      const T = VEHICLES[c.type]; if (Math.abs(c.d - center) > T.halfWidth + car.spec.halfWidth + margin && c.target !== l) continue;
      const gap = c.s - car.s, bodies = T.halfLength + car.spec.halfLength;
      if (l !== here && Math.abs(gap) < bodies + 6 - 3 * nerve) blocked = true;
      if (gap > 0) room = Math.min(room, gap - bodies);
    }
    const value = blocked ? -1e8 : room - (l === here ? 0 : 25);
    if (value > bestValue) { bestValue = value; best = l; }
  }
  const v = Math.max(Math.abs(car.speed), 5), side = clamp((route.laneCenter(best) - car.d) * 1.3, -7, 7), wantYaw = Math.asin(clamp(side / v, -0.5, 0.5));
  const input: DriveInput = { steer: clamp(((wantYaw - car.yaw) * 4 + route.curvature(car.s) * v) / Math.max(Car.maxYawRate(car.speed, car.gripNow(wet)), 0.01), -1, 1), throttle: 1, brake: 0, nitro: false, handbrake: false };
  let clear = true;
  for (const c of traffic) {
    const T = VEHICLES[c.type]; if (Math.abs(c.d - car.d) > T.halfWidth + car.reach + 0.3 - 0.15 * nerve) continue;
    const gap = c.s - car.s - T.halfLength - car.spec.halfLength, closing = car.speed - c.speed;
    if (gap > -1 && gap < 90) clear = false;
    if (gap > -1 && closing > 0 && gap < 6 + closing * 0.35 + closing * closing / (2 * car.spec.brake * (1 - 0.18 * wet) * (0.7 + 0.1 * nerve))) { input.throttle = 0; input.brake = 1; }
  }
  input.nitro = nerve > 0.6 && clear && car.nitro > 0.6;
  return input;
}
