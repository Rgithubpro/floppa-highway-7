// One drive: the player's car, the traffic, the score and the rules of the chosen mode.
import { clamp } from '../core/math.ts';
import type { DriveInput, GameEvent, ModeId, Weather } from '../core/types.ts';
import type { Route } from '../world/route.ts';
import { deflect, hull, separation, substeps, sweep } from './collide.ts';
import { type Assists, Car, type CarSpec, fullAssists } from './car.ts';
import { RULES, Scoring, creditsFor, tierFor } from './scoring.ts';
import { type Presence, Traffic, type TrafficCar, VEHICLES } from './traffic.ts';

export const STEP = 1 / 120;

/** How wet the road is and how hard it rains, 0..1 each. */
export const WEATHER: Record<Exclude<Weather, 'cycle' | 'clearing'>, [wet: number, rain: number]> = { dry: [0, 0], damp: [0.45, 0], wet: [0.85, 0], drizzle: [0.7, 0.35], rain: [1, 1] };
/** Changing weather: wet road, drying up, drizzle, heavy rain, clearing. The session crossfades between them. */
const DAY: [seconds: number, wet: number, rain: number][] = [[60, 0.85, 0], [110, 0.05, 0], [70, 0.7, 0.35], [90, 1, 1], [70, 0.9, 0]], ROUND = DAY.reduce((a, d) => a + d[0], 0);
const weatherAt = (time: number): [number, number] => { let t = time % ROUND; for (const [sec, wet, rain] of DAY) if ((t -= sec) < 0) return [wet, rain]; return [0.85, 0]; };

export interface SessionOptions {
  route: Route; spec: CarSpec; mode: ModeId; seed: number; best?: number; start?: number; trafficCount?: number;
  weather?: Weather; assists?: Assists; autoGears?: boolean; duel?: boolean;
  /** Multiplayer: traffic comes from the server, so this session must not move it. */
  remoteTraffic?: TrafficCar[];
}
export interface Totals { credits: number; points: number; passes: number; metres: number; seconds: number; bestScore: number; bestCombo: number; topMph: number; tiers: { near: number; close: number; insane: number }; crashes: number; newBest: boolean; tunnelPasses: number; nitroPasses: number }

export class Session {
  readonly opt: SessionOptions; readonly route: Route; readonly car: Car; readonly score = new Scoring();
  readonly traffic: Traffic | null; readonly timed: boolean;
  events: GameEvent[] = [];           // the caller reads and clears these
  others: Presence[] = [];            // other players
  ghost = 0; wet = 0; rain = 0; time = 0; over = false; left = RULES.timedSeconds; laps = 0;
  totals: Totals = { credits: 0, points: 0, passes: 0, metres: 0, seconds: 0, bestScore: 0, bestCombo: 1, topMph: 0, tiers: { near: 0, close: 0, insane: 0 }, crashes: 0, newBest: false, tunnelPasses: 0, nitroPasses: 0 };
  private crew: Presence[] = [];
  protected beside = new Map<number, number>();    // traffic id -> smallest gap while alongside; -1 = does not count
  private touched = new Map<number, number>();     // traffic id -> when we last touched it
  /** Into how many pieces the last step was cut, for the test readout. */
  pieces = 1;
  /** Where the car was one step ago, to draw it in between. */
  was = { s: 0, d: 0, yaw: 0, x: 0, y: 0, z: 0, heading: 0 };
  private carry = 0; protected section = ''; private startS: number; protected honks = new Map<number, number>(); protected scrape = 0;
  manual = 0;                          // one-shot gear request

  constructor(opt: SessionOptions) {
    this.opt = opt; this.route = opt.route; this.car = new Car(opt.spec);
    this.startS = opt.start ?? 60; this.car.s = this.startS; this.car.d = this.route.laneCenter(Math.floor(this.route.lanes / 2)); this.car.speed = 38; this.car.gear = 3;
    this.traffic = opt.remoteTraffic ? null : new Traffic(this.route, opt.seed, opt.trafficCount ?? this.route.lanes * 8, this.startS);
    this.timed = opt.mode === 'ranked' || opt.mode === 'daily' || !!opt.duel;
    this.score.best = opt.best ?? 0; this.score.restart(this.startS); this.weather(0); this.crew.push(this.presence());
  }
  get cars(): readonly TrafficCar[] { return this.traffic?.cars ?? this.opt.remoteTraffic!; }
  /** Share of the wheels that are beside the road, and what the first of them rolls on. */
  wheelsOff() { const w = this.car.wheels; let n = 0; for (const x of w) if (x.on !== 'asphalt' && x.on !== 'gutter') n++; return this.route.id !== 'region' && !n && this.shoulder ? 0.5 : n / 4; }
  looseSoil() { return this.car.wheels.find(x => x.on !== 'asphalt' && x.on !== 'gutter')?.on ?? 'asphalt'; }
  get shoulder() { return Math.abs(this.car.d) + this.car.spec.halfWidth > this.route.edge + 0.5; }
  presence(): Presence { const c = this.car; return { s: c.s, d: c.d, speed: c.speed, halfWidth: c.spec.halfWidth, halfLength: c.spec.halfLength, ghost: this.ghost > 0 }; }

  /** Advance by any amount of time in fixed steps. Returns how far we are into the next step (0..1). */
  advance(dt: number, input: DriveInput) {
    this.carry = Math.min(this.carry + Math.min(dt, 0.05), 0.1);
    while (this.carry >= STEP && !this.over) { this.step(input); this.carry -= STEP; }
    return this.carry / STEP;
  }

  step(input: DriveInput) {
    const { car, score, route } = this, dt = STEP, before = car.s;
    this.time += dt; this.weather(dt);
    const W = this.was; W.s = car.s; W.d = car.d; W.yaw = car.yaw + car.slide;
    if (this.traffic) { const all = this.crew; all.length = 1; const c = this.car, me = all[0]; me.s = c.s; me.d = c.d; me.speed = c.speed; me.ghost = this.ghost > 0; for (const x of this.others) all.push(x); this.traffic.step(dt, all); }
    car.feel(dt, i => (Math.abs(car.d + (i & 1 ? 0.85 : -0.85) * car.spec.halfWidth) > route.edge + 1.1 ? 'gutter' : 'asphalt'));
    car.control(dt, input, route, this.wet, this.opt.assists ?? fullAssists, this.opt.autoGears ?? true, this.manual); this.manual = 0;
    const n = this.pieces = substeps(car.speed, dt); for (let i = 0; i < n && !this.over; i++) { const x = car.d, y = car.s; car.move(dt / n, route); this.meet(x, y); } car.settle(dt); if (this.over) return;
    if (car.shifted) this.events.push({ type: 'gear', gear: car.gear, up: car.shifted > 0 });
    if (car.backfired) this.events.push({ type: 'backfire' });
    this.scrape -= dt;
    if (car.wallHit > 0 && this.scrape <= 0) { this.scrape = 0.35; const c = score.breakCombo(); if (c > 1) this.events.push({ type: 'comboLost', combo: c }); this.events.push({ type: 'contact', hard: car.wallHit > 5, side: car.wallSide, speed: car.wallHit, how: 'wall' }); }
    this.contacts();
    if (this.over) return;
    const lost = score.step(dt, car.s, car.speed, this.shoulder, car.nitroOn); if (lost > 1) this.events.push({ type: 'comboLost', combo: lost });
    if (this.ghost > 0) this.ghost -= dt;
    this.totals.metres += Math.max(0, car.s - before); this.totals.seconds += dt;
    const sec = route.sectionAt(car.s); if (sec.name !== this.section) { this.section = sec.name; this.events.push({ type: 'district', name: sec.name, kind: sec.kind }); }
    const laps = Math.floor((car.s - this.startS) / route.length); if (laps > this.laps) { this.laps = laps; this.events.push({ type: 'lap', count: laps }); }
    if (this.timed && (this.left -= dt) <= 0) { this.left = 0; this.finish('time'); }
  }

  /** Dry, damp, wet and raining. 'cycle' slowly moves through all of them. */
  protected weather(dt: number) {
    const w = this.opt.weather ?? 'wet', [wet, rain] = w === 'cycle' ? weatherAt(this.time) : w === 'clearing' ? [1 - 0.45 * clamp(this.time / 90), clamp(1 - this.time / 45)] : WEATHER[w];
    if (dt === 0) { this.wet = wet; this.rain = rain; } else { this.wet += clamp(wet - this.wet, -dt / 40, dt / 25); this.rain += clamp(rain - this.rain, -dt / 12, dt / 12); }
  }

  /** From (x, y) to where the car is now: does it touch anyone on the way? Then it stops there, and only slides on along the other car. */
  private meet(x: number, y: number) {
    if (this.ghost > 0) return; const { car } = this, sp = car.spec; for (const c of this.cars) {
      if (c.id < 0 || Math.abs(c.s - car.s) > 15) continue; const T = VEHICLES[c.type], vx = car.d - x, vy = car.s - y, h = sweep(hull(x, y, car.yaw + car.slide * 0.5, sp.halfWidth, sp.halfLength), hull(c.d, c.s, c.yaw, T.halfWidth, T.halfLength), vx, vy); if (!h) continue;
      const way = Math.hypot(vx, vy), t = Math.max(0, h.t - 0.002 / Math.max(way, 0.002)), out = Math.min(h.deep, 0.2) + 0.002; let rx = vx * (1 - t), ry = vy * (1 - t); const into = rx * h.nx + ry * h.ny; if (into < 0) { rx -= h.nx * into; ry -= h.ny * into; }
      car.d = x + vx * t + h.nx * out + rx; car.s = y + vy * t + h.ny * out + ry; const room = this.route.wall - car.reach; car.d = clamp(car.d, -room, room);
      car.yaw += this.blow(c, Math.sin(car.yaw), Math.cos(car.yaw), Math.sin(c.yaw) * c.speed, Math.cos(c.yaw) * c.speed, h.nx, h.ny, 1); if (this.over) return; x = car.d; y = car.s;
    }
  }
  /** Two cars have touched. Changes the speed of both and says how far we turn. `f` is our direction, `o` the other car's velocity, `n` points from it to us, `ahead` is 1 when it drives our way along its lane. */
  protected blow(c: TrafficCar, fx: number, fy: number, ox: number, oy: number, nx: number, ny: number, ahead: 1 | -1, lx = 1, ly = 0): number {
    const { car } = this, T = VEHICLES[c.type], first = this.time - (this.touched.get(c.id) ?? -9) > 0.45, D = deflect(fx, fy, car.speed, car.spec.mass, ox, oy, T.mass, nx, ny, first); this.touched.set(c.id, this.time); this.beside.set(c.id, -1); if (D.closing < 0.03) return 0;
    const side: 1 | -1 = fy * nx - fx * ny > 0 ? -1 : 1; car.speed = D.speed;
    if (this.traffic) { // Push the other car along its lane and out of ours. In a shared drive the traffic belongs to everybody and stays where it is.
      const v = Math.hypot(ox, oy) || 1, along = -(nx * ox + ny * oy) / v, across = -(nx * lx + ny * ly); c.speed = clamp(c.speed + D.shove * (v > 0.5 ? along : 0), 0, 75); c.shoveV = clamp((c.shoveV ?? 0) + D.shove * across * 0.55 * ahead + (D.kind === 'side' ? 0 : (first ? 1.6 + D.closing * 0.05 : 0.02) * side * ahead), -5, 5); c.hurt = Math.max(c.hurt ?? 0, D.kind === 'side' ? 0.5 : 2.2);
    }
    if (!first || D.closing < 0.6 && D.kind !== 'side') return D.turn * (first ? 1 : 0.15);
    car.kick(side * clamp(0.02 + D.closing * 0.004, 0, 0.09), clamp(D.closing * 0.002, 0, 0.06)); const crash = D.kind === 'front' && D.closing > 9;
    this.events.push({ type: 'contact', hard: D.kind !== 'side' && D.closing > 9, side, speed: D.closing, how: D.kind }); if (D.kind !== 'side') this.knocks++;
    const lost = crash && this.opt.mode !== 'multi' ? 1 : this.score.breakCombo(); if (lost > 1) this.events.push({ type: 'comboLost', combo: lost });
    if (crash) { this.totals.crashes++; if (this.opt.mode === 'multi') { /* a shared drive goes on, only the combo is gone */ } else if (this.timed) this.finish('crash'); else this.bank(); } return D.turn;
  }
  knocks = 0;
  /** Share of the usual traffic, for the test mode. */
  get density() { return this.traffic?.share ?? 1; } set density(v: number) { if (this.traffic) this.traffic.share = v; }
  /** Counts a pass when we have gone by a car without touching it. */
  protected passed(c: TrafficCar, gap: number, speed: number, side: 1 | -1) {
    const { car, score } = this, tier = gap >= 0 ? tierFor(gap) : null; if (!tier || this.ghost > 0 || speed <= RULES.minPassSpeed || this.shoulder) return; const points = score.addPass(tier, car.mph, car.nitroOn);
    car.nitro = Math.min(1, car.nitro + RULES.refill[tier]); car.kick(-side * 0.006, 0.002); if (car.nitroOn) this.totals.nitroPasses++; if (this.inTunnel) this.totals.tunnelPasses++;
    this.events.push({ type: 'pass', tier, points, combo: score.combo, mph: car.mph, side, gap, vehicle: c.type });
    if (tier !== 'near' && (this.time - (this.honks.get(c.id) ?? -9)) > 5 && (c.id * 7 + score.passes) % 3 === 0) { this.honks.set(c.id, this.time); this.events.push({ type: 'honk', vehicle: c.type }); }
  }
  protected get inTunnel() { return this.route.tunnel(this.car.s) > 0.5; }
  private contacts() {
    const { car, score } = this, sp = car.spec;
    for (const c of this.cars) {
      const T = VEHICLES[c.type], along = c.s - car.s;
      if (Math.abs(along) < T.halfLength + sp.halfLength) { const was = this.beside.get(c.id) ?? Infinity; if (was >= 0) this.beside.set(c.id, Math.min(was, Math.max(0.01, separation(hull(car.d, car.s, car.yaw + car.slide * 0.5, sp.halfWidth, sp.halfLength), hull(c.d, c.s, c.yaw, T.halfWidth, T.halfLength))))); }
      else if (this.beside.has(c.id)) { const gap = this.beside.get(c.id)!; this.beside.delete(c.id); if (along < 0 && car.s >= score.furthest - 0.5) this.passed(c, gap, car.speed - c.speed, c.d > car.d ? 1 : -1); }
    }
  }

  /** What this drive is worth right now. In a shared drive a crash doesn't bank, so the running score counts as well. */
  get earned() { return this.totals.credits + (this.opt.mode === 'multi' && !this.over ? creditsFor(Math.floor(this.score.score), this.score.passes) : 0); }
  /** Pays out the current score and starts a new one. */
  bank() {
    const s = this.score, t = this.totals;
    if (s.time > RULES.minBankSeconds && s.score >= 1) {
      const points = Math.floor(s.score), credits = creditsFor(points, s.passes), best = points > s.best;
      if (best) { s.best = points; t.newBest = true; }
      t.credits += credits; t.points += points; t.passes += s.passes; t.bestScore = Math.max(t.bestScore, points); t.bestCombo = Math.max(t.bestCombo, s.topCombo); t.topMph = Math.max(t.topMph, s.topMph);
      for (const k of ['near', 'close', 'insane'] as const) t.tiers[k] += s.tiers[k];
      this.events.push({ type: 'bank', points, credits, passes: s.passes, best });
    }
    s.restart(this.car.s); this.beside.clear();
  }
  finish(reason: 'time' | 'crash' | 'quit') { if (this.over) return; this.bank(); this.over = true; this.events.push({ type: 'end', reason }); }
}
