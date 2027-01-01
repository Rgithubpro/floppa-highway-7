// A shared drive. The host moves the traffic and the computer drivers and sends them round; everyone sends their own car.
import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';
import { clamp, damp } from '../core/math.ts';
import { carById } from '../data/cars.ts';
import { noVelocity } from '../engine/engine.ts';
import { autoDrive } from '../sim/driver.ts';
import { Session } from '../sim/session.ts';
import type { Presence, TrafficCar } from '../sim/traffic.ts';
import { CarModel, REST_POSE } from '../vehicles/carModel.ts';
import { type Room, type RoomPlayer, link, say } from './api.ts';

interface Other { p: RoomPlayer; bot: Session | null; s: number; d: number; speed: number; yaw: number; toS: number; toD: number; steer: number; brake: boolean; nitro: number; score: number; combo: number; model: CarModel | null; tag: THREE.Sprite; seen: number }
export class NetDrive {
  readonly room: Room; readonly host: boolean; readonly others: Other[] = []; private me: RoomPlayer; private session!: Session; private scene: THREE.Scene; private remote: TrafficCar[] | undefined; private clock = 0; private gone = false;
  constructor(room: Room, scene: THREE.Scene) { this.room = room; this.me = room.players.find(p => p.you)!; this.host = room.offline || this.me.host; this.scene = scene; this.remote = this.host ? undefined : []; }
  get traffic() { return this.remote; }
  /** Everyone starts side by side. */
  slot(p = this.me) { return this.room.players.findIndex(x => x.id === p.id); }
  begin(session: Session) {
    this.session = session; const R = session.route; session.car.d = R.laneCenter(this.slot() % R.lanes);
    for (const p of this.room.players) {
      if (p.you) continue; const d = R.laneCenter(this.slot(p) % R.lanes), bot = p.bot && this.host ? new Session({ route: R, spec: carById(p.car).spec, mode: 'multi', seed: 1, start: 60, remoteTraffic: session.traffic!.cars as TrafficCar[], weather: session.opt.weather }) : null; if (bot) bot.car.d = d;
      const o: Other = { p, bot, s: 60, d, speed: 38, yaw: 0, toS: 60, toD: d, steer: 0, brake: false, nitro: 0, score: 0, combo: 1, model: null, tag: this.label(p), seen: 0 }; this.others.push(o); this.scene.add(o.tag); void CarModel.load(p.car, p.build, false, 20).then(m => { if (this.gone) m.dispose(); else { o.model = m; this.scene.add(m.group); m.setView('chase'); } });
    }
    link.players = list => { for (const x of list) { const o = this.others.find(q => q.p.id === (x[0] as unknown as string)); if (!o || !x.slice(1).every(Number.isFinite)) continue; [, o.toS, o.toD, o.speed, o.yaw, o.steer] = x; o.brake = !!x[6]; o.nitro = x[7]; o.score = x[8]; o.combo = x[9]; if (Math.abs(o.toS - o.s) > 60) o.s = o.toS; o.seen = 0; } };
    link.traffic = list => { const T = this.remote; if (!T) return; list.forEach((x, i) => { if (!x.every(Number.isFinite)) return; const [id, type, color, seed, s, d, speed, yaw, signal, accel] = x, c = T[i]; if (!c || c.id !== id) T[i] = { id, type, color, seed: seed / 1000, lane: 0, target: 0, s, d, speed, desired: speed, accel, yaw, signal: signal as never, signalTime: 0, move: 0, born: 0 }; else { c.s += (s - c.s) * (Math.abs(s - c.s) > 12 ? 1 : 0.25); c.move = d; c.speed = speed; c.yaw = yaw; c.signal = signal as never; c.accel = accel; } }); };
  }
  private label(p: RoomPlayer) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d')!; x.font = 'italic 700 38px "Barlow Condensed", sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(8,10,12,.72)'; const w = Math.min(250, x.measureText(p.name).width + 36); x.fillRect(128 - w / 2, 6, w, 50); x.fillStyle = p.color; x.fillRect(128 - w / 2, 6, 6, 50); x.fillText(p.name, 131, 44); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false }); m.colorNode = texture(t); m.mrtNode = noVelocity(); const s = new THREE.Sprite(m as never); s.scale.set(2.2, 0.55, 1); return s; }
  /** Before the own car moves: move the computer drivers and tell the rules where everybody is. */
  before(dt: number) {
    for (const o of this.others) if (o.bot) { const b = o.bot, ahead = b.car.s - this.session.car.s, nerve = clamp(0.55 - ahead / 900, 0.15, 0.9); b.advance(dt, autoDrive(b.car, b.cars, b.route, b.wet, nerve)); b.events.length = 0; const c = b.car; o.toS = o.s = c.s; o.toD = o.d = c.d; o.speed = c.speed; o.yaw = c.yaw + c.slide; o.steer = c.steer; o.brake = c.load < 0.02; o.nitro = c.nitroOn ? 1 : 0; o.score = Math.floor(Math.max(b.totals.bestScore, b.score.score)); o.combo = b.score.combo; } else { o.seen += dt; o.toS += o.speed * dt; o.s += o.speed * dt; o.s = damp(o.s, o.toS, 6, dt); o.d = damp(o.d, o.toD, 9, dt); }
    this.session.others = this.others.map(o => { const S = carById(o.p.car).spec; return { s: o.s, d: o.d, speed: o.speed, halfWidth: S.halfWidth, halfLength: S.halfLength, ghost: false } satisfies Presence; }); if (this.remote) for (const c of this.remote) { c.s += c.speed * dt; c.d = damp(c.d, c.move || c.d, 9, dt); }
  }
  after(dt: number, eye: THREE.Vector3) {
    const R = this.session.route, at = { x: 0, z: 0 }; for (const o of this.others) { const h = R.place(o.s, o.d, at), far = Math.abs(o.s - this.session.car.s) > 500; if (o.model) { o.model.group.visible = !far; o.model.group.position.set(at.x, 0, at.z); o.model.group.rotation.set(0, -(h + o.yaw), 0); if (!far) o.model.update(dt, { ...REST_POSE, steer: o.steer * 0.12, speed: o.speed, brake: o.brake, nitro: o.nitro }); } const dist = Math.hypot(at.x - eye.x, at.z - eye.z), k = clamp(dist / 14, 0.55, 4); o.tag.visible = !far && dist > 4 && o.seen < 5; o.tag.position.set(at.x, 1.9 + k * 0.45, at.z); o.tag.scale.set(2.2 * k, 0.55 * k, 1); }
    if (this.room.offline) return; this.clock += dt; if (this.clock < 1 / 15) return; this.clock = 0; const n = (v: number, d = 2) => +v.toFixed(d), row = (id: string, c: Session) => [id, n(c.car.s), n(c.car.d), n(c.car.speed), n(c.car.yaw + c.car.slide, 3), n(c.car.steer), c.car.load < 0.02 ? 1 : 0, c.car.nitroOn ? 1 : 0, Math.floor(Math.max(c.totals.bestScore, c.score.score)), c.score.combo];
    say({ t: 's', p: [row(this.me.id, this.session), ...this.others.filter(o => o.bot).map(o => row(o.p.id, o.bot!))] }); if (this.host && this.session.traffic) say({ t: 'c', c: this.session.traffic.cars.map(c => [c.id, c.type, c.color, Math.floor(c.seed * 1000), n(c.s, 1), n(c.d), n(c.speed, 1), n(c.yaw), c.signal, n(c.accel, 1)]) });
  }
  get board() { return this.others.map(o => ({ name: o.p.name, score: o.score, metres: o.s - this.session.car.s, color: o.p.color, combo: o.combo, x: o.model?.group.position.x, z: o.model?.group.position.z })); }
  rivals(mine: number) { return [{ name: this.me.name, score: mine, you: true }, ...this.others.map(o => ({ name: o.p.name, score: o.score }))].sort((a, b) => b.score - a.score); }
  dispose() { this.gone = true; link.players = link.traffic = null; for (const o of this.others) { o.model?.dispose(); o.model?.group.removeFromParent(); o.tag.removeFromParent(); } }
}
