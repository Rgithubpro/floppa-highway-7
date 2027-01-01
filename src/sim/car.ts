// The driving model: grip-limited steering, drivetrain with gears and boost, and a small suspension solver for weight transfer.
import { MPH, approach, clamp, damp } from '../core/math.ts';
import type { DriveInput, Upgrades } from '../core/types.ts';
import type { Route } from '../world/route.ts';
import { FEEL, type Surface, type Wheel, wheel } from './surface.ts';

export interface CarSpec {
  topMph: number; zeroTo100: number; brake: number; grip: number; nitroSeconds: number;
  halfWidth: number; halfLength: number; gears: number; mass: number;           // mass 1 = 1500 kg, only for body movement
  drive: 'RWD' | 'AWD' | 'FWD'; electric: boolean;
}
export const UPGRADE_LEVELS = 5;
/** What a fully or partly upgraded car can do. */
export function upgraded(base: CarSpec, up: Upgrades): CarSpec {
  return {
    ...base,
    topMph: base.topMph * (1 + 0.02 * up.engine),
    zeroTo100: base.zeroTo100 * (1 - 0.024 * up.turbo),
    grip: base.grip * (1 + 0.022 * up.tires),
    brake: base.brake * (1 + 0.012 * up.tires),
    nitroSeconds: base.nitroSeconds * (1 + 0.12 * up.nitro),
  };
}

export interface Assists { abs: boolean; tcs: boolean; steerAssist: number; /** 0 = the wheel follows at once, 1 = slow and smooth. */ turnIn?: number; /** Test car only. */ endlessNitro?: boolean }
export const fullAssists: Assists = { abs: true, tcs: true, steerAssist: 1, turnIn: 0.3 };
/** What nitro adds: a push of its own and a higher top speed. */
export const NITRO = { top: 1.2, push: 0.85, refill: 1 / 45 };

export class Car {
  s = 0; d = 0; speed = 0;            // m/s along the car
  yaw = 0;                            // angle to the road, + is right
  slide = 0;                          // extra body angle while drifting, looks only
  steer = 0; yawRate = 0; accel = 0; lateral = 0;
  nitro = 0.5; nitroOn = false;
  gear = 1; rpm = 0.12; boost = 0; load = 0;     // rpm, boost and load are 0..1
  shifting = 0;                       // seconds left of a gear change
  wheelspin = 0; locked = 0;          // 0..1, for sound, smoke and marks
  pitch = 0; roll = 0; heave = 0;     // radians and metres, from the suspension solver
  /** Front left, front right, rear left, rear right: the ground under each, blended over about a tenth of a second. */
  wheels: [Wheel, Wheel, Wheel, Wheel] = [wheel(), wheel(), wheel(), wheel()]; soil = { grip: 1, drag: 0, bump: 0.05, pull: 0 };
  private pitchV = 0; private rollV = 0; private heaveV = 0; private limiter = 0; private lifted = 0;
  backfired = false; shifted: 0 | 1 | -1 = 0; wallHit = 0; wallSide: -1 | 1 = 1;     // set for one step

  spec: CarSpec;
  constructor(spec: CarSpec) { this.spec = spec; }
  get mph() { return Math.abs(this.speed) * MPH; }

  /** Fastest turn. The faster, the more the air presses the car down, so lane cuts stay quick at 200 mph. */
  static maxYawRate(speed: number, grip: number) { const v = Math.abs(speed), air = 1 + 0.5 * clamp(v / 85) ** 2; return Math.min(v / 5.6, grip * air / Math.max(v, 1)); }
  /** Tell the car what is under its four wheels. */
  feel(dt: number, on: (i: number) => Surface) {
    const k = 1 - Math.exp(-dt / 0.045), S = this.soil; let g = 0, d = 0, b = 0; for (let i = 0; i < 4; i++) { const w = this.wheels[i], f = FEEL[w.on = on(i)]; w.grip += (f.grip - w.grip) * k; w.drag += (f.drag - w.drag) * k; w.bump += (f.bump - w.bump) * k; g += w.grip / 4; d += w.drag / 4; b += w.bump / 4; }
    S.grip = g; S.drag = d - FEEL.asphalt.drag; S.bump = b; S.pull = (this.wheels[1].drag + this.wheels[3].drag - this.wheels[0].drag - this.wheels[2].drag) / 2;
  }
  /** Soft ground holds the car back, more so at speed, and pulls it to the side that is deepest in it. */
  private sink(dt: number) { const v = Math.abs(this.speed); if (this.soil.drag > 1e-4) this.speed -= Math.sign(this.speed) * Math.min(v, this.soil.drag * 9.81 * (1 + v / 9) * dt); return this.soil.pull * clamp(v / 12) * 0.9; }
  gripNow(wet: number) { return this.spec.grip * (1 - 0.2 * wet); }
  /** Half the width the car takes up on the road at its current angle. */
  get reach() { const a = Math.abs(this.yaw + this.slide * 0.5); return this.spec.halfWidth * Math.cos(a) + this.spec.halfLength * Math.sin(a); }

  /** `manual`: +1 or -1 asks for a gear when automatic gears are off. */
  control(dt: number, input: DriveInput, route: Route, wet: number, assists: Assists = fullAssists, auto = true, manual = 0) {
    this.before = this.speed; const grip = this.gripNow(wet) * this.soil.grip; this.power(dt, input, wet, assists, auto, manual, grip); const pull = this.sink(dt);

    // Cornering, limited by grip. With the hands off the wheel the car settles along the road.
    const k = route.curvature(this.s), curve = k * this.speed;
    const slip = 1 - 0.75 * this.locked * (input.handbrake ? 0 : 1);
    const max = Car.maxYawRate(this.speed, grip * slip) * (input.handbrake ? 1.3 : 1);
    const hands = clamp(1 - Math.abs(this.steer) * 3) * clamp(assists.steerAssist);
    const align = clamp(-this.yaw * 5 + curve, -max * 1.3, max * 1.3);
    this.yawRate = this.steer * max * (this.speed < 0 ? -1 : 1) * (1 - hands) + align * hands;
    this.yaw += (this.yawRate - curve + pull) * dt;
    const v = Math.max(20, Math.abs(this.speed)), maxYaw = Math.min(0.78, Math.asin(Math.min(1, 19 / v)));
    this.yaw = clamp(this.yaw, -maxYaw, maxYaw); this.drift(dt, input, wet);
  }
  private before = 0;
  /** One piece of the way, with the barriers. Call as often as needed, then `settle`. */
  move(dt: number, route: Route) {
    const k = route.curvature(this.s);
    this.s += this.speed * Math.cos(this.yaw) * dt / (1 - this.d * k);
    this.d += this.speed * Math.sin(this.yaw) * dt;

    // Barriers.
    const room = route.wall - this.reach;
    if (Math.abs(this.d) > room) {
      const side = this.d > 0 ? 1 : -1, impact = Math.abs(this.speed * Math.sin(this.yaw));
      this.d = side * room;
      if (this.yaw * side * this.speed > 0) this.yaw *= -0.25;
      this.speed *= 1 - clamp(impact * 0.012, 0, 0.3); this.speed -= this.speed * 0.25 * dt;
      if (impact > 0.4) { this.wallHit = Math.max(this.wallHit, impact); this.wallSide = side; this.kick(impact * 0.02 * side, 0.01 * impact); }
    }
  }
  settle(dt: number) { this.accel = (this.speed - this.before) / dt; this.suspension(dt); }
  step(dt: number, input: DriveInput, route: Route, wet: number, assists: Assists = fullAssists, auto = true, manual = 0) { this.control(dt, input, route, wet, assists, auto, manual); this.move(dt, route); this.settle(dt); }
  /** Free driving: the caller owns the position. `slope` is the rise per metre ahead, `road` the angle to the road and its bend, if there is one to follow. Returns how far the heading turns. */
  stepFree(dt: number, input: DriveInput, env: { wet: number; slope: number; air: boolean; road: { yaw: number; curve: number } | null }, assists: Assists = fullAssists, auto = true, manual = 0): number {
    const before = this.speed, grip = this.gripNow(env.wet) * this.soil.grip; let pull = 0; this.power(dt, env.air ? { ...input, throttle: 0, brake: 0, handbrake: false } : input, env.wet, assists, auto, manual, grip);
    if (!env.air) { this.speed -= 9.81 * env.slope * dt * (Math.abs(this.speed) > 0.3 || Math.abs(env.slope) > 0.35 ? 1 : 0); pull = this.sink(dt); }
    const slip = 1 - 0.75 * this.locked * (input.handbrake ? 0 : 1), max = Car.maxYawRate(this.speed, grip * slip) * (input.handbrake ? 1.45 : 1) * (env.air ? 0.1 : 1); this.yaw = env.road?.yaw ?? 0;
    const near = env.road && Math.abs(env.road.yaw) < 0.5 && this.speed > 6 ? 1 : 0, hands = clamp(1 - Math.abs(this.steer) * 3) * clamp(assists.steerAssist) * near, align = near ? clamp(-env.road!.yaw * 2.6 + env.road!.curve * this.speed, -max, max) : 0;
    this.yawRate = this.steer * max * (this.speed < 0 ? -1 : 1) * (1 - hands) + align * hands + pull; this.drift(dt, input, env.wet); this.s += Math.abs(this.speed) * dt; this.accel = (this.speed - before) / dt; this.suspension(dt); return this.yawRate * dt;
  }
  private drift(dt: number, input: DriveInput, wet = 0) {
    this.lateral = this.yawRate * this.speed;
    const drift = input.handbrake ? this.steer * 0.42 * clamp(this.speed / 15) : this.steer * this.wheelspin * 0.25 + this.lateral * (0.0035 + 0.0035 * wet + 0.004 * (1 - this.soil.grip));
    this.slide = damp(this.slide, drift, input.handbrake ? 5 : 3.5, dt);
  }
  /** Steering wheel, engine, gearbox and brakes: everything that decides the speed. */
  private power(dt: number, input: DriveInput, wet: number, assists: Assists, auto: boolean, manual: number, grip: number) {
    const sp = this.spec, top = sp.topMph / MPH; this.backfired = false; this.shifted = 0; this.wallHit = 0;

    // Steering. The wheel follows the keys within about a tenth of a second at any speed, and springs back faster than it turns in.
    const want = clamp(input.steer, -1, 1), turnIn = 15 - 11 * clamp(assists.turnIn ?? 0.3);
    this.steer = approach(this.steer, want, (want * this.steer < 0 || Math.abs(want) < Math.abs(this.steer) ? Math.max(12, turnIn) : turnIn) * dt);

    // Engine and gearbox.
    // Nitro has one state. It needs a little in the bottle to start, then burns until the button is let go or the bottle is empty.
    this.nitroOn = input.nitro && this.nitro > (this.nitroOn ? 0 : 0.03) && this.speed > 3; if (this.nitroOn) { if (!assists.endlessNitro) this.nitro = Math.max(0, this.nitro - dt / sp.nitroSeconds); } else this.nitro = Math.min(1, this.nitro + NITRO.refill * dt);
    // The higher top speed fades away after the nitro, so that the car does not run into a wall of air.
    this.lifted = approach(this.lifted, this.nitroOn ? 1 : 0, (this.nitroOn ? 8 : 0.4) * dt);
    const topNow = top * (1 + (NITRO.top - 1) * this.lifted), ratio = this.speed / topNow;
    const base = Math.atanh(clamp(100 / sp.topMph, 0, 0.99)) * top / sp.zeroTo100;      // m/s^2 that gives this 0-100 time
    const throttle = this.shifting > 0 ? 0.35 * input.throttle : input.throttle;
    this.boost = damp(this.boost, input.throttle * clamp(this.rpm * 1.4), input.throttle > 0.5 ? 3.5 : 9, dt);
    let push = throttle * base * (1 - ratio * Math.abs(ratio)); const jet = this.nitroOn ? NITRO.push * Math.max(base, 5) * clamp((1 - ratio) * 9) : 0;

    // Tyres can only take so much.
    const launch = sp.drive === 'AWD' ? 1.5 : sp.drive === 'RWD' ? 1.12 : 1.0;
    const limit = grip * launch * 0.95;
    const over = push > limit ? (push - limit) / limit : 0;
    this.wheelspin = damp(this.wheelspin, assists.tcs ? Math.min(over, 0.15) : clamp(over * 2 + (this.speed < 14 && throttle > 0.8 ? 0.5 * (1 + wet) : 0)), 8, dt);
    if (push > 0) push *= 1 - (assists.tcs ? 0.06 : 0.25) * this.wheelspin;

    push += jet;      // pushes the car itself, not through the tyres, and in every gear
    let brake = input.brake * sp.brake * (1 - 0.18 * wet);
    this.locked = !assists.abs && input.brake > 0.8 && this.speed > 4 ? approach(this.locked, 1, 6 * dt) : approach(this.locked, input.handbrake && this.speed > 4 ? 0.7 : 0, 8 * dt);
    if (!assists.abs) brake *= 1 - 0.28 * this.locked;

    if (this.speed > 0.2 || input.throttle > 0.05) {
      const drag = (1 - Math.max(throttle, this.nitroOn ? 0.9 : 0)) * (sp.electric ? 1.8 : 0.7 + 0.0011 * this.speed * this.speed);
      const next = this.speed + (push - drag - brake - (input.handbrake ? 6 : 0)) * dt;
      this.speed = this.speed >= 0 && next < 0 ? 0 : next;
    } else if (input.brake > 0.05 && !input.handbrake) this.speed = Math.max(this.speed - 4 * input.brake * dt, -8);
    else this.speed = approach(this.speed, 0, 6 * dt);

    this.gearbox(dt, input, top, auto, manual);
  }

  private gearbox(dt: number, input: DriveInput, top: number, auto: boolean, manual: number) {
    const n = this.spec.gears, share = Math.abs(this.speed) / top;
    if (this.spec.electric) { this.gear = 1; this.rpm = damp(this.rpm, clamp(share, 0.02, 1.1), 14, dt); this.load = input.throttle; return; }
    // Top speed of each gear as a share of the car's top speed: closely stepped, the last one a little beyond it.
    const gearTop = (g: number) => 0.16 + (1.09 - 0.16) * Math.pow((g - 1) / (n - 1), 0.92);
    const shift = (dir: 1 | -1) => { this.gear += dir; this.shifted = dir; this.shifting = dir > 0 ? 0.11 : 0.07; };
    if (this.shifting > 0) this.shifting -= dt;
    else if (auto) {
      if (this.gear < n && share > gearTop(this.gear) * (0.8 + 0.17 * input.throttle)) shift(1);
      else if (this.gear > 1 && share < gearTop(this.gear - 1) * (input.brake > 0.3 ? 0.86 : 0.66 + 0.1 * input.throttle)) shift(-1);
    } else if (manual > 0 && this.gear < n) shift(1);
    else if (manual < 0 && this.gear > 1 && share < gearTop(this.gear - 1) * 1.02) shift(-1);
    const target = clamp(share / gearTop(this.gear), 0.12, 1.04);
    if (target > 1.01 && !auto && !this.nitroOn) { this.speed -= this.speed * 0.4 * dt; this.limiter = 0.05; }       // held on the limiter
    this.limiter = Math.max(0, this.limiter - dt);
    this.rpm = damp(this.rpm, target + (this.speed < 3 ? 0.25 * input.throttle : 0) - (this.limiter > 0 ? 0.04 : 0), 22, dt);
    const load = this.shifting > 0 ? 0 : input.throttle;
    if (load < 0.1 && this.load > 0.6 && this.rpm > 0.62) this.backfired = true;
    this.load = load;
  }

  /** A knock on the body, for example from a bump or a barrier. */
  kick(roll: number, heave: number) { this.rollV += roll * 14; this.heaveV -= heave * 6; }

  private suspension(dt: number) {
    const soft = 1 / this.spec.mass, long = clamp(this.accel, -16, 14), side = clamp(this.lateral, -16, 16);
    const spring = (x: number, v: number, target: number, f: number, z: number) => v + ((target - x) * f * f - 2 * z * f * v) * dt;
    this.pitchV = spring(this.pitch, this.pitchV, long * 0.0031, 10.5 * soft, 0.42); this.pitch += this.pitchV * dt;
    this.rollV = spring(this.roll, this.rollV, side * 0.0036, 11 * soft, 0.45); this.roll += this.rollV * dt;
    this.heaveV = spring(this.heave, this.heaveV, -0.012 * clamp(this.speed / 80), 13, 0.4); this.heave += this.heaveV * dt;
    // Expansion joints every 20 m and a rough surface keep the car alive.
    const v = Math.abs(this.speed); if (v > 4) {
      const joint = Math.floor(this.s / 20) !== Math.floor((this.s - this.speed * dt) / 20);
      if (joint) this.heaveV -= 0.05 + 0.0012 * v;
      const rough = 0.7 + this.soil.bump * 6, slow = Math.min(v, 30);      // soft ground shakes the car at any speed, but never throws it about
      this.heaveV += Math.sin(this.s * 1.7) * Math.sin(this.s * 0.61 + 2) * (v * 0.0016 + slow * 0.0011 * (rough - 1)) * dt * 60;
      this.rollV += Math.sin(this.s * 0.9 + 1) * Math.sin(this.s * 0.37) * (v * 0.00006 + slow * 0.00022 * (rough - 1)) * dt * 60;
    }
  }
}
