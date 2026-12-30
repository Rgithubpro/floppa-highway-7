// One drive: the player's car, the traffic, the score and the rules of the chosen mode.
import { clamp } from '../core/math.ts';
import type { DriveInput, GameEvent, ModeId, Weather } from '../core/types.ts';
import type { Route } from '../world/route.ts';
import { type Assists, Car, type CarSpec, fullAssists } from './car.ts';
import { RULES, Scoring, creditsFor, tierFor } from './scoring.ts';
import { type Presence, Traffic, type TrafficCar, VEHICLES } from './traffic.ts';

export const STEP = 1 / 120;
const GHOST_SECONDS = 2;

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
  private beside = new Map<number, number>();      // traffic id -> smallest gap while alongside; -1 = does not count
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
  get shoulder() { return Math.abs(this.car.d) + this.car.spec.halfWidth > this.route.edge + 0.5; }
  presence(): Presence { const c = this.car; return { s: c.s, d: c.d, speed: c.speed, halfWidth: c.spec.halfWidth, halfLength: c.spec.halfLength, ghost: this.ghost > 0 }; }

  /** Advance by any amount of time in fixed steps. Returns how far we are into the next step (0..1). */
  advance(dt: number, input: DriveInput) {
    this.carry = Math.min(this.carry + dt, 0.1);
    while (this.carry >= STEP && !this.over) { this.step(input); this.carry -= STEP; }
    return this.carry / STEP;
  }

  step(input: DriveInput) {
    const { car, score, route } = this, dt = STEP, before = car.s;
    this.time += dt; this.weather(dt);
    car.step(dt, input, route, this.wet, this.opt.assists ?? fullAssists, this.opt.autoGears ?? true, this.manual); this.manual = 0;
    if (this.traffic) { const all = this.crew; all.length = 1; const c = this.car, me = all[0]; me.s = c.s; me.d = c.d; me.speed = c.speed; me.ghost = this.ghost > 0; for (const x of this.others) all.push(x); this.traffic.step(dt, all); }
    if (car.shifted) this.events.push({ type: 'gear', gear: car.gear, up: car.shifted > 0 });
    if (car.backfired) this.events.push({ type: 'backfire' });
    this.scrape -= dt;
    if (car.wallHit > 0 && this.scrape <= 0) { this.scrape = 0.35; const c = score.breakCombo(); if (c > 1) this.events.push({ type: 'comboLost', combo: c }); this.events.push({ type: 'contact', hard: car.wallHit > 5, side: car.wallSide, speed: car.wallHit }); }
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
    const w = this.opt.weather ?? 'wet'; let wet = { dry: 0, damp: 0.45, wet: 0.85, rain: 1, cycle: 0 }[w], rain = w === 'rain' ? 1 : 0;
    if (w === 'cycle') { const t = this.time / 420 * Math.PI * 2; rain = clamp(Math.sin(t) * 1.8 - 0.6); wet = clamp(0.62 - 0.5 * Math.cos(t - 0.9)); }
    if (dt === 0) { this.wet = wet; this.rain = rain; } else { this.wet += clamp(wet - this.wet, -dt / 40, dt / 25); this.rain += clamp(rain - this.rain, -dt / 12, dt / 12); }
  }

  private contacts() {
    const { car, score } = this;
    for (const c of this.cars) {
      const T = VEHICLES[c.type], along = c.s - car.s, bodies = T.halfLength + car.spec.halfLength;
      if (Math.abs(along) < bodies) {
        const gap = Math.abs(c.d - car.d) - T.halfWidth - car.reach, was = this.beside.get(c.id) ?? Infinity;
        if (gap < 0) { if (this.ghost <= 0) { this.crash(c); return; } this.beside.set(c.id, -1); } else if (was >= 0) this.beside.set(c.id, Math.min(was, gap));
      } else if (this.beside.has(c.id)) {
        const gap = this.beside.get(c.id)!; this.beside.delete(c.id); const tier = gap >= 0 ? tierFor(gap) : null;
        if (tier && along < 0 && this.ghost <= 0 && car.speed - c.speed > RULES.minPassSpeed && !this.shoulder && car.s >= score.furthest - 0.5) {
          const points = score.addPass(tier, car.mph, car.nitroOn), side = c.d > car.d ? 1 : -1;
          car.nitro = Math.min(1, car.nitro + RULES.refill[tier]); car.kick(-side * 0.006, 0.002);
          if (this.route.tunnel(car.s) > 0.5) this.totals.tunnelPasses++; if (car.nitroOn) this.totals.nitroPasses++;
          this.events.push({ type: 'pass', tier, points, combo: score.combo, mph: car.mph, side, gap, vehicle: c.type });
          if (tier !== 'near' && (this.time - (this.honks.get(c.id) ?? -9)) > 5 && (c.id * 7 + score.passes) % 3 === 0) { this.honks.set(c.id, this.time); this.events.push({ type: 'honk', vehicle: c.type }); }
        }
      }
    }
  }

  private crash(c: TrafficCar) {
    const { car } = this, hit = car.speed, side = c.d > car.d ? 1 : -1;
    this.totals.crashes++; car.speed = Math.max(0, Math.min(car.speed, c.speed) * 0.55 + car.speed * 0.15);
    if (hit > c.speed && this.traffic) c.speed = Math.min(c.speed + (hit - c.speed) * 0.25, 45);
    car.yaw *= -0.3; car.kick(side * 0.09, 0.06); this.ghost = GHOST_SECONDS;
    this.events.push({ type: 'contact', hard: hit - c.speed > 8, side, speed: Math.abs(hit - c.speed) });
    if (this.opt.mode === 'multi') { const lost = this.score.breakCombo(); if (lost > 1) this.events.push({ type: 'comboLost', combo: lost }); this.beside.clear(); return; }
    if (this.timed) { this.finish('crash'); return; }
    this.bank();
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
