// Free roam: the car moves in world space over roads, streets and land. Traffic drives both ways, near misses count everywhere on asphalt.
import { Rng, clamp, damp, wrapAngle } from '../core/math.ts';
import type { DriveInput } from '../core/types.ts';
import { EXIT_A, EXIT_B, type Ground, STREET, TOWN, TX1, TZ1, X0, ground, locate, onRing, outside, roads } from '../world/region/net.ts';
import { NS, type Wall, green, streets, wallsNear } from '../world/region/plan.ts';
import type { Route } from '../world/route.ts';
import { fullAssists } from './car.ts';
import { hull, separation, substeps, sweep } from './collide.ts';
import { STEP, Session, type SessionOptions } from './session.ts';
import type { Surface } from './surface.ts';
import { Traffic, type TrafficCar, VEHICLES } from './traffic.ts';

const LINES: { route: Route; pace: number; street: number }[] = [...roads.filter(r => r.kind !== 'ramp').map(r => ({ route: r.route, pace: { touge: 15, ridge: 20, forest: 12, coast: 19, dirt: 8, street: 11, highway: 24, ramp: 14 }[r.kind], street: -1 })), ...streets.map((route, i) => ({ route, pace: 11, street: i }))];
const o = { x: 0, z: 0 };
/** Where each end of a line meets another one. */
const ENDS = LINES.map(({ route }) => [0, route.length].map(s => { route.place(s, 0, o); const x = o.x, z = o.z, list: { line: number; s: number }[] = []; LINES.forEach((l, i) => { if (l.route === route) return; let best = 15, at = -1; for (let t = 0; t <= l.route.length; t += 4) { l.route.place(t, 0, o); const d = Math.hypot(o.x - x, o.z - z); if (d < best) { best = d; at = t; } } if (at >= 0) list.push({ line: i, s: at }); }); return list; }));
interface RoamCar extends TrafficCar { line: number; dir: 1 | -1; at: { x: number; y: number; z: number; h: number; p: number } }

export class RoamSession extends Session {
  x = 0; y = 0; z = 0; heading = 0; vy = 0; air = 0; tilt = 0; bank2 = 0; ringS = 0; ringD = 1e9; under: Ground = { y: 0, surface: 'asphalt', spot: null }; now: { route: Route; s: number; d: number; lamps: boolean };
  private local: RoamCar[] = []; private dice: Rng; private walls: Wall[] = []; private ids = 1e6; private tick = 0; private soles: Surface[] = ['asphalt', 'asphalt', 'asphalt', 'asphalt']; private wetTime = 0; private told = 0; /** Not blinking: the car was put here on purpose. */ quiet = false; private all: TrafficCar[] = []; private stuck = 0;
  constructor(opt: SessionOptions, start: { x: number; z: number; heading: number; y?: number; speed?: number }) { super(opt); this.dice = new Rng(opt.seed ^ 0x5a5a); this.now = { route: this.route, s: 0, d: 0, lamps: true }; this.local = Array.from({ length: 19 }, () => ({ id: -1, type: 0, color: 0, seed: 0, lane: 0, target: 0, s: 0, d: 0, speed: 0, desired: 0, accel: 0, yaw: 0, signal: 0, signalTime: 0, move: 0, born: 0, line: 0, dir: 1, at: { x: 1e9, y: 0, z: 0, h: 0, p: 0 } })); this.car.s = 0; this.car.d = 0; this.put(start.x, start.z, start.heading, start.y, start.speed ?? 0); this.score.restart(0); }
  override get cars(): readonly TrafficCar[] { return this.all ?? []; }
  override get shoulder() { return !['asphalt', 'gutter', 'dirt'].includes(this.under.surface); }
  /** Set the car down somewhere, standing or rolling. */
  put(x: number, z: number, heading: number, y?: number, speed = 0) { this.x = x; this.z = z; this.heading = heading; const r = onRing(x, z); this.ringS = r.s; this.ringD = r.d; const g = ground(x, z, y ?? 1e3, this.ringD); this.y = g.y; this.under = g; this.vy = 0; this.car.speed = speed; this.car.gear = 1; this.car.steer = 0; this.ghost = 1.2; this.quiet = true; this.beside.clear(); Object.assign(this.was, { x, y: this.y, z, heading }); this.whereAmI(); this.gather(); }
  /** Back on the nearest road, pointing along it. */
  rescue() { let best = 1e9, to = { x: this.x, z: this.z, h: this.heading, y: this.y }; for (const l of [...LINES.map(q => q.route), this.route]) for (let s = 6; s < l.length - 6; s += 12) { l.place(s, 0, o); const d = Math.hypot(o.x - this.x, o.z - this.z) + Math.abs(l.height(s) - this.y) * 2; if (d < best) { best = d; const same = l === this.route || Math.cos(l.at(s).heading - this.heading) >= 0, h = l.at(s).heading; l.place(s, l === this.route ? l.laneCenter(0) : (same ? -1 : 1) * l.laneWidth / 2, o); to = { x: o.x, z: o.z, h: same ? h : h + Math.PI, y: l.height(s) }; } } this.put(to.x, to.z, to.h, to.y); }

  private whereAmI() {
    const on = this.ringD > -this.route.wall - 1 && this.ringD < this.route.oncoming + this.route.wall && this.y > -3, n = this.now;
    if (on) { n.route = this.route; n.s = this.ringS; n.d = this.ringD; n.lamps = true; return; } const spot = this.under.spot ?? locate(this.x, this.z, this.y);
    if (this.x > TOWN.x0 - 8 && this.x < TX1 + 8 && this.z > TOWN.z0 - 8 && this.z < TZ1 + 8 && this.y < STREET + 3) { const i = Math.round((this.x - TOWN.x0) / TOWN.px), j = Math.round((this.z - TOWN.z0) / TOWN.pz), du = Math.abs(this.x - TOWN.x0 - i * TOWN.px), dv = Math.abs(this.z - TOWN.z0 - j * TOWN.pz), ns = Math.min(du, dv) > 9 ? du < dv : Math.abs(du - dv) < 9 ? Math.abs(Math.cos(this.heading)) > 0.707 : du < dv, R = streets[ns ? clamp(i, 0, TOWN.nx) : NS + clamp(j, 0, TOWN.nz)]; n.route = R; n.lamps = true; if (ns) { n.s = clamp(TZ1 - this.z, 0, R.length); n.d = this.x - TOWN.x0 - i * TOWN.px; } else { n.s = clamp(this.x - TOWN.x0, 0, R.length); n.d = this.z - TOWN.z0 - j * TOWN.pz; } return; }
    if (spot && Math.abs(spot.d) < 40) { n.route = spot.road.route; n.s = spot.s; n.d = spot.d; n.lamps = spot.road.lamps; }
  }
  override step(input: DriveInput) {
    const dt = STEP, { car, score } = this; this.time += dt; this.tick++; this.weather(dt); const g = this.under, dirt = g.spot?.road.kind === 'dirt', was = this.x, wz = this.z; Object.assign(this.was, { x: was, y: this.y, z: wz, heading: this.heading + car.slide });
    const at = this.now, rh = at.route.at(at.s).heading, off = wrapAngle(this.heading - rh), back = Math.abs(off) > Math.PI / 2, road = !this.shoulder || dirt ? { yaw: back ? wrapAngle(off - Math.PI) : off, curve: at.route.curvature(at.s) * (back ? -1 : 1) } : null;
    car.feel(dt, i => this.soles[i]); this.heading = wrapAngle(this.heading + car.stepFree(dt, input, { wet: this.wet, slope: this.tilt, air: this.air > 0.08, road }, this.opt.assists ?? fullAssists, this.opt.autoGears ?? true, this.manual)); this.manual = 0;
    const flat = 1 / Math.sqrt(1 + this.tilt * this.tilt), n = this.pieces = substeps(car.speed, dt); for (let i = 0; i < n; i++) { const x = this.x, z = this.z, h = this.heading + car.slide * 0.35; this.x += Math.sin(h) * car.speed * flat * dt / n; this.z -= Math.cos(h) * car.speed * flat * dt / n; this.encounter(x, z); this.hitWalls(); } const hx = Math.sin(this.heading), hz = -Math.cos(this.heading);
    // Height: roll along the ground, or fly when it drops away faster than we fall.
    if (Math.abs(outside(this.x, this.z) + 20) < 260) { const r = onRing(this.x, this.z, this.ringS); this.ringS = r.s; this.ringD = r.d; } else { this.ringD = 1e9; if (this.tick % 60 === 0) this.ringS = onRing(this.x, this.z).s; }
    const next = this.under = ground(this.x, this.z, this.y, this.ringD); this.vy -= 9.81 * dt; const fall = this.y + this.vy * dt; if (fall <= next.y) { if (this.air > 0.25) { car.kick(0.01, 0.05 + this.air * 0.12); this.events.push({ type: 'contact', hard: false, side: 1, speed: 1, how: 'land' }); } this.vy = clamp(this.tilt * car.speed, -30, 14); this.y = next.y; this.air = 0; } else { this.y = fall; this.air += dt; }
    if (this.tick % 2 === 0) { const L = car.spec.halfLength * 0.62, w = car.spec.halfWidth * 0.8, Y = [[L, -w], [L, w], [-L, -w], [-L, w]].map(([a, b], i) => { const q = ground(this.x + hx * a - hz * b, this.z + hz * a + hx * b, this.y + 0.5, this.ringD); this.soles[i] = q.surface; return q.y; }), up = (Y[0] + Y[1] - Y[2] - Y[3]) / (4 * L), lean = (Y[1] + Y[3] - Y[0] - Y[2]) / (4 * w), k = this.air > 0.08 ? 0.6 : 14; this.tilt = damp(this.tilt, clamp(up, -0.9, 0.9), k, dt * 2); this.bank2 = damp(this.bank2, clamp(lean, -0.8, 0.8), k, dt * 2); }
    if (next.surface === 'water' || this.x < X0 + 150 || this.z > 3120 || this.z < -3500) { this.wetTime += dt; if (this.wetTime > 1.1) { this.wetTime = 0; this.bank(); this.rescue(); } } else this.wetTime = 0;
    this.whereAmI(); if (outside(this.x, this.z) < 420) this.traffic!.step(dt, [{ s: this.ringS, d: Math.abs(this.ringD) < 60 && this.y > -3 ? this.ringD : -99, speed: car.speed * Math.cos(wrapAngle(this.heading - this.route.at(this.ringS).heading)), halfWidth: car.spec.halfWidth, halfLength: car.spec.halfLength, ghost: this.ghost > 0 }]);
    this.drive(dt); if (this.tick % 6 === 0) this.gather(); this.near();
    if (car.shifted) this.events.push({ type: 'gear', gear: car.gear, up: car.shifted > 0 }); if (car.backfired) this.events.push({ type: 'backfire' }); this.scrape -= dt;
    const lost = score.step(dt, car.s, car.speed, this.shoulder || car.speed < 1, car.nitroOn); if (car.speed < 1) score.paused = ''; if (lost > 1) this.events.push({ type: 'comboLost', combo: lost });
    if (this.ghost > 0) this.ghost -= dt; this.totals.metres += Math.hypot(this.x - was, this.z - wz); this.totals.seconds += dt;
    const name = at.route === this.route ? this.route.sectionAt(at.s).name : at.route.name; if (name !== this.section && (!this.shoulder || !this.section)) { this.section = name; this.events.push({ type: 'district', name, kind: 'surface' }); }
    // Say in good time where the slip roads are.
    if (at.route === this.route && this.tick % 30 === 0 && car.speed > 5) for (const [s, name] of [[EXIT_A, 'KITAMI TOWN'], [EXIT_B, 'HARBOUR AND COAST']] as const) { const to = s + 30 - this.ringS; if (to > 60 && to < 420 && this.told !== s) { this.told = s; this.events.push({ type: 'district', name: `EXIT ${name}: KEEP LEFT`, kind: 'surface' }); } }
    this.stuck = input.throttle > 0.5 && Math.abs(car.speed) < 0.6 ? this.stuck + dt : 0; if (this.stuck > 4) { this.stuck = 0; this.rescue(); }
  }
  private hitWalls() {
    const { car } = this, hw = car.spec.halfWidth, reach = car.spec.halfLength - hw; if (this.tick % 4 === 0 || !this.walls.length) wallsNear(this.x, this.z, this.walls); const h = this.heading + car.slide * 0.5; let hit = 0, turn = 0, side: 1 | -1 = 1;
    for (const w of this.walls) { if (Math.abs(w.y - this.y) > 3.2) continue; for (const e of [reach, -reach]) { const cx = this.x + Math.sin(h) * e, cz = this.z - Math.cos(h) * e, vx = w.bx - w.ax, vz = w.bz - w.az, l2 = vx * vx + vz * vz, t = l2 ? clamp(((cx - w.ax) * vx + (cz - w.az) * vz) / l2) : 0, dx = cx - w.ax - vx * t, dz = cz - w.az - vz * t, d = Math.hypot(dx, dz) || 1e-3, deep = hw + w.r - d; if (deep <= 0) continue; const nx = dx / d, nz = dz / d; this.x += nx * deep; this.z += nz * deep; const into = -(Math.sin(this.heading) * nx - Math.cos(this.heading) * nz) * car.speed; if (into > 0) { const right = Math.cos(this.heading) * nx + Math.sin(this.heading) * nz; hit = Math.max(hit, into); side = right > 0 ? -1 : 1; const glance = clamp(1 - into / Math.max(1, Math.abs(car.speed))); turn = Math.sign(right) * into / Math.max(6, Math.abs(car.speed)) * (e > 0 ? 0.9 : 0.2); car.speed *= l2 ? 0.25 + 0.75 * glance ** 0.35 : 0.35; if (!l2 || glance < 0.35) car.speed = 0; } } }
    if (!hit) return; this.heading += turn * 0.5; if (hit > 1.2 && this.scrape <= 0) { this.scrape = 0.35; car.kick(hit * 0.02 * side, 0.01 * hit); const c = this.score.breakCombo(); if (c > 1) this.events.push({ type: 'comboLost', combo: c }); this.events.push({ type: 'contact', hard: hit > 7, side, speed: hit, how: 'wall' }); if (hit > 9) this.bank(); }
  }

  // ── the others ──
  private place(c: RoamCar): boolean {
    for (let i = 0; i < 10; i++) { const a = this.dice.unit() * 6.283, r = this.dice.range(this.time < 1 ? 40 : 170, 470), x = this.x + Math.sin(a) * r, z = this.z - Math.cos(a) * r; let line = -1, s = 0; if (x > TOWN.x0 && x < TX1 && z > TOWN.z0 && z < TZ1) { const ns = this.dice.unit() < 0.5; line = LINES.findIndex(l => l.street === (ns ? Math.round((x - TOWN.x0) / TOWN.px) : NS + Math.round((z - TOWN.z0) / TOWN.pz))); s = ns ? TZ1 - z : x - TOWN.x0; } else { const spot = locate(x, z); if (spot && spot.road.kind !== 'ramp') { line = LINES.findIndex(l => l.route === spot.road.route); s = spot.s; } } if (line < 0 || LINES[line].pace < 9 && this.dice.unit() < 0.72) continue; const dir = this.dice.int(2) ? 1 : -1; if (this.local.some(q => q !== c && q.id > 0 && q.line === line && q.dir === dir && Math.abs(q.s - s) < 26)) continue;
      LINES[line].route.place(s, 0, o); if (Math.hypot(o.x - this.x, o.z - this.z) < (this.time < 1 ? 35 : 140)) continue; let roll = this.dice.unit() * 0.93, type = 0; while (type < 6 && (roll -= VEHICLES[type].share) > 0) type++; Object.assign(c, { id: ++this.ids, type, color: this.dice.int(VEHICLES[type].colors), seed: this.dice.unit(), line, dir, s, desired: LINES[line].pace * VEHICLES[type].pace * this.dice.range(0.85, 1.1), speed: LINES[line].pace, accel: 0, signal: 0, shove: 0, shoveV: 0, hurt: 0 }); this.pose(c, 1); return true; } return false;
  }
  private pose(c: RoamCar, k: number) { const { route } = LINES[c.line], h = route.place(c.s, c.dir * ((c.shove ?? 0) - route.laneWidth / 2), o) + (c.dir < 0 ? Math.PI : 0); c.at.x += (o.x - c.at.x) * k; c.at.z += (o.z - c.at.z) * k; c.at.y += (route.height(c.s, c.dir * -route.laneWidth / 2) - c.at.y) * k; c.at.p += ((route.height(c.s + 2 * c.dir) - route.height(c.s - 2 * c.dir)) / 4 - c.at.p) * k; c.at.h = k === 1 ? h : c.at.h + wrapAngle(h - c.at.h) * k; }
  private drive(dt: number) {
    const fx = Math.sin(this.heading), fz = -Math.cos(this.heading); let index = 0; for (const c of this.local) {
      if (index++ >= this.local.length * this.density) { c.id = -1; continue; }
      const far = Math.hypot(c.at.x - this.x, c.at.z - this.z); if (c.id < 0 || far > 560) { if ((this.tick + c.color) % 12 === 0 || this.time < 1) if (!this.place(c)) c.id = -1; continue; } const L = LINES[c.line], R = L.route, T = VEHICLES[c.type]; let gap = 1e9, lead = 0;
      for (const q of this.local) if (q !== c && q.id > 0 && q.line === c.line && q.dir === c.dir) { const g = (q.s - c.s) * c.dir; if (g > 0 && g - T.halfLength - VEHICLES[q.type].halfLength < gap) { gap = g - T.halfLength - VEHICLES[q.type].halfLength; lead = q.speed; } }
      const dx = this.x - c.at.x, dz = this.z - c.at.z, ch = Math.sin(c.at.h), cz = -Math.cos(c.at.h), ahead = dx * ch + dz * cz, across = -dx * cz + dz * ch; if (this.ghost <= 0 && ahead > 0 && ahead < 70 && Math.abs(across) < T.halfWidth + this.car.spec.halfWidth + 0.15 && Math.abs(this.y - c.at.y) < 3) { const g = ahead - T.halfLength - this.car.spec.halfLength; if (g < gap) { gap = g; lead = Math.max(0, this.car.speed * (fx * ch + fz * cz)); } }
      if (L.street >= 0 && !green(L.street < NS, this.time)) { const pitch = L.street < NS ? TOWN.pz : TOWN.px, u = c.dir > 0 ? pitch - (((c.s % pitch) + pitch) % pitch) : ((c.s % pitch) + pitch) % pitch, stop = u - 8.5 - T.halfLength; if (stop > -1.5 && stop < gap && (c.speed * c.speed) / 9 < stop + 3) { gap = Math.max(0.2, stop); lead = 0; } }
      /* Look ahead: brake in time for a bend, with the lights on, and not in the middle of it. */ let want = c.desired; for (let k = 0; k < 5; k++) { const on = 5 + k * (5 + c.speed * 0.75), slow = 3.4 / Math.max(Math.abs(R.curvature(c.s + c.dir * on)), 1e-4); want = Math.min(want, Math.sqrt(slow + 4.4 * Math.max(0, on - 8))); } let a = 1.8 * (1 - (c.speed / Math.max(want, 1)) ** 4); Traffic.recover(c, dt); if (c.hurt) a = Math.min(a, c.speed > 6 ? -3.2 : 0); if (gap < 200) { const need = 2.6 + Math.max(0, c.speed * 1.1 + c.speed * (c.speed - lead) / 5); a -= 1.8 * (need / Math.max(gap, 0.4)) ** 2; } c.accel = clamp(a, -8, 1.8); c.speed = Math.max(0, c.speed + c.accel * dt); c.s += c.dir * c.speed * dt;
      if (c.s < 1 || c.s > R.length - 1) { const list = ENDS[c.line][c.s < 1 ? 0 : 1]; if (!list.length) { if (far > 220) { c.id = -1; continue; } c.dir = -c.dir as 1 | -1; } else { const to = list[this.dice.int(list.length)], len = LINES[to.line].route.length; c.line = to.line; c.s = clamp(to.s, 2, len - 2); c.dir = to.s < 12 ? 1 : to.s > len - 12 ? -1 : this.dice.int(2) ? 1 : -1; c.desired = LINES[c.line].pace * T.pace; } }
      this.pose(c, 1 - Math.exp(-7 * dt));
    }
  }
  private gather() { this.all = this.local ? [...(outside(this.x, this.z) < 420 && this.traffic ? this.traffic.cars.filter(c => c.id >= 0) : []), ...this.local.filter(c => c.id > 0)] : []; }
  /** Everything close by in the car's own directions: x to the right, z ahead. */
  *around(range: number) { const fx = Math.sin(this.heading), fz = -Math.cos(this.heading); for (const c of this.all) { let x: number, z: number, y: number, h: number; if (c.at) ({ x, y, z, h } = c.at); else { h = this.route.place(c.s, c.d, o) + c.yaw; x = o.x; z = o.z; y = 0; } const dx = x - this.x, dz = z - this.z; if (Math.abs(dx) > range || Math.abs(dz) > range || Math.abs(y - this.y) > 4) continue; yield { c, x, z, h, along: dx * fx + dz * fz, side: -dx * fz + dz * fx, turn: wrapAngle(h - this.heading) }; } }
  private body(x = this.x, z = this.z) { const sp = this.car.spec; return hull(x, -z, this.heading + this.car.slide * 0.5, sp.halfWidth, sp.halfLength); }
  /** The way from (x, z) to where the car is now: stops at the first car in the way and slides along it. */
  private encounter(x: number, z: number) {
    if (this.ghost > 0) return; for (const { c, x: cx, z: cz, h } of this.around(15)) {
      const T = VEHICLES[c.type], vx = this.x - x, vy = z - this.z, hit = sweep(this.body(x, z), hull(cx, -cz, h, T.halfWidth, T.halfLength), vx, vy); if (!hit) continue;
      const t = Math.max(0, hit.t - 0.002 / Math.max(Math.hypot(vx, vy), 0.002)), out = Math.min(hit.deep, 0.2) + 0.002; let rx = vx * (1 - t), ry = vy * (1 - t); const into = rx * hit.nx + ry * hit.ny; if (into < 0) { rx -= hit.nx * into; ry -= hit.ny * into; }
      this.x = x + vx * t + hit.nx * out + rx; this.z = z - vy * t - hit.ny * out - ry; const lane = c.at ? h : this.route.at(c.s).heading;
      this.heading = wrapAngle(this.heading + this.blow(c, Math.sin(this.heading), Math.cos(this.heading), Math.sin(h) * c.speed, Math.cos(h) * c.speed, hit.nx, hit.ny, 1, Math.cos(lane), -Math.sin(lane))); x = this.x; z = this.z;
    }
  }
  protected override get inTunnel() { return this.now.route === this.route ? this.route.tunnel(this.ringS) > 0.5 : this.now.route.tunnel(this.now.s) > 0.5; }
  private near() {
    const { car } = this, seen = this.beside; for (const { c, x, z, h, along, side, turn } of this.around(22)) {
      const T = VEHICLES[c.type], hl = T.halfLength * Math.abs(Math.cos(turn)) + T.halfWidth * Math.abs(Math.sin(turn));
      if (Math.abs(along) < hl + car.spec.halfLength) { const was = seen.get(c.id) ?? Infinity; if (was >= 0) seen.set(c.id, Math.min(was, Math.max(0.01, separation(this.body(), hull(x, -z, h, T.halfWidth, T.halfLength))))); }
      else if (seen.has(c.id)) { const gap = seen.get(c.id)!; seen.delete(c.id); if (along < 0 && car.speed > 9) this.passed(c, gap, car.speed - c.speed * Math.cos(turn), side > 0 ? 1 : -1); }
    }
  }
}
/** A calm driver for tests and the photo of the map card: follows the road it is on. */
export function autoRoam(s: RoamSession, pace = 1): DriveInput {
  const R = s.now.route, dir = Math.cos(s.heading - R.at(s.now.s).heading) >= 0 ? 1 : -1, look = 7 + s.car.speed * 0.75, ring = R === s.route, h = R.place(s.now.s + dir * look, ring ? R.laneCenter(1) : -dir * R.laneWidth / 2, o); void h; const want = Math.atan2(o.x - s.x, -(o.z - s.z)), err = wrapAngle(want - s.heading); let bend = 0; for (let k = 0; k < 6; k++) bend = Math.max(bend, Math.abs(R.curvature(s.now.s + dir * (k * 9 + 4)))); const v = Math.min(ring ? 45 : 30, Math.sqrt(5.5 / Math.max(bend, 1e-4))) * pace, d = v - s.car.speed;
  return { steer: clamp(err * 3.2, -1, 1), throttle: clamp(d * 0.4), brake: clamp(-d * 0.18), nitro: false, handbrake: false };
}
