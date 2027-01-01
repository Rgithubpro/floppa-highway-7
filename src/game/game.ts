// Ties everything together: loading, the title scene, the garage, driving and photo mode.
import { effect } from '@preact/signals';
import * as THREE from 'three/webgpu';
import { audio } from '../audio/audio.ts';
import { TAU, clamp, damp, smoothstep, wrapAngle } from '../core/math.ts';
import { pause } from '../core/slice.ts';
import type { Build, DriveInput, MapId, Quality, ViewId } from '../core/types.ts';
import { carById, stockBuild, voiceOf } from '../data/cars.ts';
import { Engine } from '../engine/engine.ts';
import type { Frame } from '../engine/frame.ts';
import { uBeams, updateUniforms } from '../engine/uniforms.ts';
import * as store from '../meta/store.ts';
import type { Car } from '../sim/car.ts';
import { upgraded } from '../sim/car.ts';
import { autoDrive } from '../sim/driver.ts';
import { speedBonus } from '../sim/scoring.ts';
import { RULES } from '../sim/scoring.ts';
import { RoamSession, autoRoam } from '../sim/roam.ts';
import { STEP, Session } from '../sim/session.ts';
import { ground, onRing, places } from '../world/region/net.ts';
import { clearWay } from '../world/region/plan.ts';
import { type Around, QUIET, around } from '../world/region/around.ts';
import { region } from '../world/region/index.ts';
import { TrafficView } from '../traffic/trafficView.ts';
import { CarModel, REST_POSE } from '../vehicles/carModel.ts';
import { Cockpit } from '../vehicles/cockpit.ts';
import { Garage, type GarageLight } from '../world/garage.ts';
import { Showroom } from '../world/showroom.ts';
import * as net from '../net/api.ts';
import { NetDrive } from '../net/drive.ts';
import { getRoute } from '../world/route.ts';
import { MAP_NAMES } from '../world/mapData.ts';
import { AIR } from '../world/region/sky.ts';
import { World } from '../world/world.ts';
import { type DriveOptions, type GameApi, type GarageCamera, type PhotoSettings, cover, emit, failure, hud, loading, overlay, paused, results, runFrames, screen } from './api.ts';
import { CameraRig } from './cameraRig.ts';
import { DEV_CAR, DEV_KEYS, type DevAction, dev, devMode, setDev, toggleDev, watchNitro } from './dev.ts';
import { LOOKS, lookOf } from '../core/settings.ts';
import { HitBoxes } from './hitboxes.ts';
import { Air } from '../world/air.ts';
import { byDay } from '../world/world.ts';
import { testSpots } from '../world/region/net.ts';
import { InputManager } from './input.ts';

/** In front of the garage in Kitami, looking north. */
const home = () => { const p = places.find(q => q.id === 'home')!; return { x: p.x - 5.4, z: p.z + 12, heading: 0, y: -9 }; };
/** Set while a road is being built and taken away afterwards. If it is still there at the next start, the page died halfway: too little memory, most likely. */
const TRY = 'floppa-highway-7:start', tried = () => { try { return JSON.parse(localStorage.getItem(TRY) ?? 'null') as { map: MapId; n: number } | null; } catch { return null; } }, mark = (v: { map: MapId; n: number } | null) => { try { if (v) localStorage.setItem(TRY, JSON.stringify(v)); else localStorage.removeItem(TRY); } catch { /* no storage here */ } };
const NAMES = MAP_NAMES;
const MENU_SPOT = { loop: 2650, bay: 300, region: 2650 };
const PARKED = { steer: 0, mph: 0, rpm: 0.1, gear: 1, nitro: 1, throttle: 0, brake: 0, gripFront: 1, gripRear: 1, district: 'GARAGE', next: 'NIGHT LOOP', nextMetres: 1200, bend: 0, signal: 0 as const, shifting: 0, score: 0, combo: 1 };
export class Game implements GameApi {
  readonly engine: Engine; readonly input: InputManager; readonly rig = new CameraRig();
  world!: World; garage!: Garage; showroom!: Showroom; traffic!: TrafficView; cockpit!: Cockpit; car!: CarModel; session: Session | null = null;
  private shown = ''; private previewing: { car: string; build: Build } | null = null; private options: DriveOptions | null = null; private time = 0; private last = 0; private fps = 60; private carJob = 0;
  private orbitYaw = 0.75; private orbitPitch = 0.16; private orbitDist = 6; private orbitTo = { yaw: 0.75, pitch: 0.16, dist: 6, y: 0.62 }; private orbitY = 0.62; private photoSettings: PhotoSettings = { fov: 45, roll: 0, focus: 6, aperture: 0.3, exposure: 0, time: 0, filter: 'none', frame: 'none', hideDriver: false };
  private net: NetDrive | null = null; private menuTraffic: Session | null = null; auto = false; frozen = false;
  /** Free camera for inspection: road coordinates relative to the player, angles in degrees (yaw 0 looks along the road). */
  debugCam: { s: number; d: number; y: number; yaw: number; pitch: number; fov?: number } | null = null; private pose = { ...REST_POSE }; private waving = 0;

  private constructor(engine: Engine) { this.engine = engine; this.input = new InputManager(() => store.settings.value); this.listen(); store.devCar(); }
  static async create(canvas: HTMLCanvasElement, opt: { webgl?: boolean } = {}) {
    const say = (part: number, what: string) => { loading.value = { part, what }; }, before = tried();
    say(0.02, 'Waking the graphics card'); const engine = await Engine.create(canvas, opt.webgl), g = new Game(engine); engine.lost = why => g.fell(why);
    if (before) { g.levelDown = before.n; if (before.n > 1 && store.save.value.map !== 'loop') store.choose({ map: 'loop' }); store.toast('LOWER GRAPHICS', before.n > 1 ? 'The last starts stopped halfway, so this one opens the Night Loop' : 'The last start stopped halfway, so this one is lighter', 'info'); }
    engine.applySettings(store.settings.value, g.guessQuality()); const map = store.save.value.map; mark({ map, n: (before?.n ?? 0) + 1 }); window.addEventListener('pagehide', () => mark(null));
    // Everything is fetched side by side; only the drawing afterwards goes one by one.
    const parts = [0, 0, 0, 0], total = () => say(0.05 + 0.6 * (parts[0] * 0.7 + parts[1] * 0.1 + parts[2] * 0.1 + parts[3] * 0.1), parts[0] < 1 ? `Building the ${NAMES[map]}` : 'Opening the garage'), part = async (i: number, work: Promise<unknown>) => { await work; parts[i] = 1; total(); };
    g.garage = new Garage(engine); g.showroom = new Showroom(engine); await part(0, g.loadWorld(p => { parts[0] = p; total(); })); await part(1, g.garage.load()); await part(2, g.showroom.load()); await part(3, Cockpit.load(engine).then(c => { g.cockpit = c; }));
    say(0.66, 'Warming the tyres'); await g.syncCar(); await g.warm(say); mark(null);
    effect(() => { const s = store.settings.value; uBeams.value = s.beams ? 1 : 0; engine.applySettings(s, g.guessQuality()); audio.setVolumes(s); if (engine.version !== g.drawn) void g.again(); });
    effect(() => { store.currentCar.value; store.currentBuild.value; void g.syncCar(); });
    net.link.start = r => { void g.drive({ mode: 'multi', map: 'loop', seed: r.seed, duel: r.kind === 'duel', room: r }); }; net.link.end = () => { if (screen.value === 'drive' && g.options?.mode === 'multi') g.quit(); };
    window.addEventListener('resize', () => engine.resize(store.settings.value.renderScale));
    window.addEventListener('pagehide', () => g.secure()); document.addEventListener('visibilitychange', () => { if (document.hidden) { g.secure(); store.flush(); } if (document.hidden && screen.value === 'drive') g.pause(true); });
    for (const e of ['pointerdown', 'keydown'] as const) window.addEventListener(e, () => audio.unlock(), { capture: true });
    say(1, 'Ready'); g.last = performance.now(); g.hold = false; cover.value = false; engine.renderer.setAnimationLoop(() => g.tick()); return g;
  }
  // ── behind the loading screen ──
  /** Nothing moves and nothing is drawn while a road is being changed. */
  private hold = true; private known = new Set<string>(); private drawn = 0; private queue: Promise<unknown> = Promise.resolve();
  /** Changes of scene happen one after another, in the order they were asked for. */
  private inTurn<T>(work: () => Promise<T>): Promise<T> { const p = this.queue.then(work); this.queue = p.catch(e => { console.error(e); this.hold = false; cover.value = false; }); return p; }
  private hide(part: number, what: string) { loading.value = { part, what }; cover.value = true; }
  /** Draws the present scene behind the loading screen until it is complete. The next time it is known, and shows at once. */
  private async reveal(key: string, what: string, from = 0, to = 1) {
    if (this.drawn !== this.engine.version) { this.known.clear(); this.drawn = this.engine.version; } if (this.known.has(key)) return; const own = !cover.value; if (own) this.hide(from, what); this.hold = true; await pause();
    await this.engine.settle(() => { this.step(0.001); this.engine.render(); }, p => { loading.value = { part: from + (to - from) * p, what }; }); this.known.add(key); this.last = performance.now(); if (own) { this.hold = false; cover.value = false; }
  }
  /** Every hall and view once, so that no door opens on something unfinished. Phones only prepare what they show first and the rest when it is needed. */
  private async warm(say: (part: number, what: string) => void) {
    const all = this.engine.quality !== 'low'; this.known.clear(); this.drawn = this.engine.version; say(0.68, 'Polishing the paint');
    if (all) { screen.value = 'garage'; this.openHall(); await this.reveal('garage', 'Opening the garage', 0.68, 0.78); screen.value = 'shop'; this.openHall(); await this.reveal('shop', 'Opening the showroom', 0.78, 0.85); await this.start({ mode: 'free', map: store.save.value.map, seed: 1 }, 0.85, 0.96); this.session = null; }
    this.enterMenu(); await this.reveal('menu', 'Nearly there', 0.96, 1);
  }
  /** The picture settings changed: prepare what is on screen again, out of sight. */
  private again() { return this.inTurn(async () => { if (this.drawn === this.engine.version) return; const sc = screen.value; await this.reveal(sc === 'pass' ? 'shop' : sc, 'Changing the picture'); }); }
  /** The graphics card stopped. Money and choices are safe; start again with a lighter picture, but do not keep trying for ever. */
  private fell(why: string) { this.hold = true; this.secure(); store.flush(); const n = (tried()?.n ?? this.levelDown) + 1; mark({ map: store.save.value.map, n }); if (n > 3) { mark(null); failure.value = why; } else location.reload(); }
  private slow = 0; private levelDown = 0; private checked = 0;
  /** On automatic quality: after three slow seconds in a drive the picture gets a little coarser, and sharper again after a good while with room to spare. The quality level itself never changes during a drive. */
  private watchSpeed(now: number) {
    if (now - this.checked < 1000) return; this.checked = now; if (store.settings.value.quality !== 'auto' || screen.value !== 'drive' || document.hidden || paused.value) { this.slow = 0; return; } const e = this.engine; this.slow = this.fps < 50 ? Math.max(0, this.slow) + 1 : this.fps > 57 && e.ease < 1 ? Math.min(0, this.slow) - 1 : 0;
    const to = this.slow >= 3 ? Math.max(0.6, e.ease - 0.1) : this.slow <= -20 ? Math.min(1, e.ease + 0.1) : e.ease; if (to !== e.ease) { this.slow = 0; e.ease = to; e.resize(store.settings.value.renderScale); }
  }
  guessQuality(): Quality { const order: Quality[] = ['low', 'medium', 'high'], i = order.indexOf(this.firstGuess()); return order[Math.max(0, i - this.levelDown)]; }
  private firstGuess(): Quality { const small = Math.min(window.innerWidth, window.innerHeight) < 600 || navigator.maxTouchPoints > 2 && (navigator.hardwareConcurrency ?? 4) <= 8; return small ? 'low' : this.engine.backend === 'webgpu' ? 'high' : 'medium'; }
  /** The old road goes before the new one comes, so that there is never memory in use for two. */
  private async loadWorld(progress: (p: number) => void = () => {}, map = store.save.value.map) {
    const old = this.world as World | undefined; if (old) { this.traffic?.group.removeFromParent(); this.car?.group.removeFromParent(); this.cockpit?.group.removeFromParent(); this.engine.show(new THREE.Scene()); old.dispose(); await pause(); }
    for (const k of ['menu', 'drive']) this.known.delete(k); this.world = new World(this.engine, getRoute(map)); await this.world.load(progress); this.traffic ??= new TrafficView(this.engine); await this.traffic.load(); this.world.scene.add(this.traffic.group);
  }
  /** Changes the road behind the loading screen. If a road will not load, the Night Loop is there instead. */
  private async changeWorld(map: MapId, to: number) {
    this.hold = true; this.hide(0.02, `Driving to the ${NAMES[map]}`); store.flush(); mark({ map, n: (tried()?.n ?? 0) + 1 }); await pause(); const go = (m: MapId) => this.loadWorld(p => { loading.value = { part: 0.02 + p * (to - 0.02), what: `Building the ${NAMES[m]}` }; }, m);
    try { await go(map); } catch (e) { console.error(e); if (map === 'loop') throw e; store.choose({ map: 'loop' }); store.toast('THAT ROAD WOULD NOT LOAD', 'Here is the Night Loop instead', 'bad'); await go('loop'); }
  }

  // ── cars on show ──
  private async syncCar() {
    const want = this.options && screen.value === 'drive' ? { car: this.options.car ?? store.save.value.current, build: this.options.build ?? store.currentBuild.value } : this.previewing ?? { car: store.save.value.current, build: store.currentBuild.value };
    if (this.shown !== want.car) { const job = ++this.carJob, m = await CarModel.load(want.car, want.build, true, screen.value === 'drive' ? 0 : 8); if (job !== this.carJob) { m.dispose(); return; } const parent = this.car?.group.parent; this.car?.dispose(); this.car = m; this.shown = want.car; if (this.seated) m.setView('cockpit'); parent?.add(m.group); if (!parent) this.stage()?.add(m.group); } else this.car.apply(want.build);
    this.cockpit.apply(want.build); const info = carById(want.car); audio.setCar(voiceOf(info, want.build.engine), want.build.exhaust, want.build.blowoff, want.build.horn);
  }
  private hall() { return screen.value === 'shop' || screen.value === 'pass' ? this.showroom?.scene : this.garage?.scene; }
  private stage() { return ['garage', 'shop', 'pass'].includes(screen.value) ? this.hall() : this.world?.scene; }
  preview(car?: string, build?: Build) { this.previewing = car ? { car, build: build ?? store.save.value.cars[car]?.build ?? stockBuild(car) } : null; void this.syncCar(); }

  // ── places ──
  private enterMenu() { this.sit(false); this.options = null; this.session = null; paused.value = false; const map = store.save.value.map; this.menuTraffic = new Session({ route: getRoute(map), spec: store.currentSpec.value, mode: 'free', seed: Date.now() % 1e6, start: MENU_SPOT[map], weather: map === 'region' ? store.settings.value.regionWeather : store.settings.value.weather }); this.engine.show(this.world.scene, true); this.engine.look.focus.value = 5.5; this.engine.look.aperture.value = 0.22; this.world.scene.add(this.car.group); this.car.setView('chase'); this.cockpit.group.removeFromParent(); screen.value = 'menu'; audio.scene('menu'); store.newDay(); }
  toMenu() { return this.inTurn(async () => { this.previewing = null; const fresh = this.world.route.id !== store.save.value.map; if (fresh) await this.changeWorld(store.save.value.map, 0.8); this.enterMenu(); await this.syncCar(); await this.reveal('menu', 'Nearly there', 0.8, 1); mark(null); this.hold = false; cover.value = false; }); }
  toGarage() { this.openHall(); const key = this.hall() === this.garage.scene ? 'garage' : 'shop'; if (!this.known.has(key) || this.drawn !== this.engine.version) void this.inTurn(async () => { if (this.stage() === this.hall()) await this.reveal(key, key === 'garage' ? 'Opening the garage' : 'Opening the showroom'); }); }
  private openHall() { this.sit(false); if (!['garage', 'shop', 'pass'].includes(screen.value)) screen.value = 'garage'; const hall = this.hall(); this.engine.daylight(0); this.engine.adapt(1, 0); this.engine.show(hall, true); this.engine.look.focus.value = 5.5; this.engine.look.aperture.value = 0.18; hall.add(this.car.group); this.car.group.position.set(0, 0, 0); this.car.group.rotation.set(0, 0, 0); this.car.setView('chase'); this.garageCamera('front'); audio.scene('garage'); }
  drive(o: DriveOptions) { return this.inTurn(async () => { await this.start(o); mark(null); this.hold = false; cover.value = false; }); }
  private async start(o: DriveOptions, from = 0.8, to = 1) {
    this.sit(false); this.options = o; this.previewing = null; if (this.world.route.id !== o.map) { await this.changeWorld(o.map, 0.8); if (this.world.route.id !== o.map) this.options = o = { ...o, map: this.world.route.id as MapId }; } const route = getRoute(o.map), car = o.car ?? store.save.value.current, st = store.settings.value;
    screen.value = 'drive'; overlay.value = null; paused.value = false; results.value = null; await this.syncCar();
    const spec = o.trial ? upgraded(carById(car).spec, Object.assign({ engine: 0, turbo: 0, tires: 0, nitro: 0 }, store.save.value.cars[car]?.upgrades, o.trial)) : o.loaner ? carById(car).spec : store.owns(car) ? store.currentSpec.value : carById(car).spec;
    this.net?.dispose(); this.net = o.room ? new NetDrive(o.room as net.Room, this.world.scene) : null;
    const options = { remoteTraffic: this.net?.traffic, route, spec, mode: o.mode, seed: o.seed ?? (Math.random() * 2 ** 31 | 0), best: store.bestFor(o.map, o.mode), weather: o.mode === 'daily' || o.room ? 'wet' as const : o.map === 'region' ? st.regionWeather : st.weather, assists: { abs: st.abs, tcs: st.tcs, steerAssist: st.steerAssist, turnIn: st.turnIn }, autoGears: st.autoGears, duel: o.duel, start: 60 }; this.session = o.map === 'region' ? new RoamSession(options, o.at ?? home()) : new Session(options);
    this.runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`; this.lastCheck = this.time; this.net?.begin(this.session); this.engine.show(this.world.scene); this.world.scene.add(this.car.group); this.rig.reset(); this.input.flush();
    if (!this.known.has('drive') || this.drawn !== this.engine.version) { this.view('cockpit', false); await this.reveal('cockpit', 'Adjusting the mirrors', from, (from + to) / 2); this.view('chase', false); await this.reveal('drive', 'Letting traffic in', (from + to) / 2, to); this.session.time = 0; this.session.events = []; }
    this.rig.reset(); this.input.flush(); this.view(st.view, false); audio.scene('drive'); this.tune();
  }
  pause(on = !paused.value) { if (screen.value !== 'drive' || !this.session || this.session.over) return; if (this.options?.mode !== 'multi') { /* a shared road does not stop */ } paused.value = on; if (!on) overlay.value = null; }
  restart() { if (this.options?.room) { this.quit(); return; } if (this.options) { this.settle('quit', true); void this.drive({ ...this.options }); } }
  quit() { if (this.session && !this.session.over) this.session.finish('quit'); this.flushEvents(); }
  view(v?: ViewId, keep = !v) { const order: ViewId[] = ['chase', 'hood', 'cockpit'], next = v ?? order[(order.indexOf(hud.view) + 1) % 3]; hud.view = next; this.car.setView(next); if (next === 'cockpit') { this.world.scene.add(this.cockpit.group); } else this.cockpit.group.removeFromParent(); if (keep) store.setSetting('view', next); }
  private settle(reason: 'time' | 'crash' | 'quit', silent = false) {
    const s = this.session, o = this.options; if (!s || !o) return; if (!s.over) s.bank(); const totals = s.totals, test = this.unpaid, payout = store.finishRun({ id: this.runId, test, mode: o.mode, map: o.map, car: o.car ?? store.save.value.current, totals, loaner: o.loaner }); this.session = null;
    const rivals = this.net?.rivals(totals.bestScore); if (this.net) { net.finished(); this.net.dispose(); this.net = null; } else if (!test) void net.submitScore(o.mode, o.map, o.car ?? store.save.value.current, totals.bestScore);
    if (!silent) { results.value = { options: o, reason, totals, payout, rivals }; paused.value = false; screen.value = 'results'; }
  }
  private flushEvents() {
    const s = this.session; if (!s) return; const list = s.events; s.events = [];
    for (const e of list) {
      emit(e); audio.event(e); if (e.type === 'bank') this.secure();
      if (e.type === 'contact') { if (this.lastFrame && e.how !== 'land') this.air.sparks(this.lastFrame, e.side, e.hard); this.rig.bump(e.hard ? 1 : 0.4); this.input.rumble(e.hard ? 1 : 0.4, 0.6, e.hard ? 350 : 150); this.cockpit.wave(); this.waving = 2.5; }
      if (e.type === 'pass') { this.rig.bump(e.tier === 'insane' ? 0.22 : e.tier === 'close' ? 0.12 : 0.05); this.input.rumble(0, e.tier === 'insane' ? 0.7 : 0.35, 90); }
      if (e.type === 'end') { this.settle(e.reason); return; }
    }
  }

  // ── garage and photo cameras ──
  /** In the garage you can sit in the car: the same cockpit as while driving. */
  private seated = false; private seat = { yaw: 0, pitch: -0.1 };
  private sit(on: boolean) { if (on === this.seated) return; this.seated = on; this.engine.look.aperture.value = on ? 0 : 0.18; this.seat = { yaw: 0.18, pitch: -0.2 }; this.car.setView(on ? 'cockpit' : 'chase'); if (on) this.hall()?.add(this.cockpit.group); else this.cockpit.group.removeFromParent(); }
  garageCamera(c: GarageCamera) { this.touched = this.time; this.sit(c === 'cabin' && screen.value === 'garage'); const v: Record<GarageCamera, [number, number, number, number]> = { front: [0.72, 0.13, 6.6, 0.62], rear: [2.45, 0.15, 6.4, 0.65], side: [1.57, 0.08, 6.9, 0.62], top: [0.5, 1.15, 7.6, 0.4], wheel: [1.05, 0.05, 3.1, 0.42], light: [0.45, 0.1, 3.3, 0.6], cabin: [1.2, 0.35, 3.0, 0.95], tail: [2.75, 0.12, 3.6, 0.65] }; const [yaw, pitch, dist, y] = v[c], turns = Math.round((this.orbitTo.yaw - yaw) / TAU); this.orbitTo = { yaw: yaw + turns * TAU, pitch, dist, y }; }
  garageLight(l: GarageLight) { this.garage.setLight(l); }
  private touched = 0;
  orbit(dx: number, dy: number, zoom: number) { if (this.seated) { const q = this.seat; q.yaw = clamp(q.yaw - dx * 0.004, -1.5, 1.5); q.pitch = clamp(q.pitch - dy * 0.004, -0.9, 0.5); return; } const o = this.orbitTo; this.touched = this.time; o.yaw -= dx * 0.006; o.pitch = clamp(o.pitch + dy * 0.004, 0.02, 1.3); o.dist = clamp(o.dist * (1 + zoom * 0.1), 2.4, screen.value === 'photo' ? 16 : 9); }
  /** Use whatever is next to the car: look at a car for sale, open the garage, start the climb. */
  interact() { const s = this.session, p = region.near; if (!(s instanceof RoamSession) || !p || paused.value) return; if (p.kind === 'sale') { hud.lot = p.id; paused.value = true; overlay.value = 'lot'; } else if (p.kind === 'treasure') { store.discover(p.id, p.kind, p.name); region.refresh(); } else if (p.kind === 'photo') this.photo(true); else if (p.kind === 'garage' || p.kind === 'dealer') { this.settle('quit', true); void this.toMenu().then(() => { screen.value = p.kind === 'dealer' ? 'shop' : 'garage'; this.toGarage(); }); } else if (p.kind === 'sprint') region.startClimb(s); }
  travel(x: number, z: number, heading: number) { const s = this.session; if (!(s instanceof RoamSession)) return; s.bank(); s.put(x, z, heading); s.rescue(); this.rig.reset(); overlay.value = null; paused.value = false; }
  photo(on: boolean) { this.sit(false); const P = this.photoSettings, L = this.engine.look; if (on) { Object.assign(P, { fov: 45, roll: 0, focus: 6, aperture: 0.3, exposure: 0, filter: 'none' }); L.focus.value = 6; L.aperture.value = 0.3; this.engine.show(this.engine.scene, true); } else { L.exposure.value = 1; this.engine.setFilter('none'); this.engine.show(this.engine.scene, this.photoFrom !== 'drive'); } if (on) { this.photoFrom = screen.value; this.orbitTo = { yaw: 2.6, pitch: 0.12, dist: 6.5, y: 0.7 }; screen.value = 'photo'; this.car.setView('chase'); this.cockpit.group.removeFromParent(); } else { screen.value = this.photoFrom; if (this.photoFrom === 'drive') { this.view(hud.view); this.rig.reset(); } } }
  private runId = ''; private lastCheck = 0;
  /** Money earned so far goes to the bank every few seconds, and at once when the page goes away. */
  private secure() { const s = this.session; this.lastCheck = this.time; if (s && this.runId && !s.over && s.totals.seconds > 3 && !this.unpaid) store.checkpoint(this.runId, { credits: s.earned, xp: 0, metres: s.totals.metres }); }
  private photoFrom: typeof screen.value = 'garage';
  photoSet(p: Partial<PhotoSettings>) { const P = Object.assign(this.photoSettings, p), L = this.engine.look; L.focus.value = P.focus; L.aperture.value = P.aperture; L.exposure.value = 2 ** P.exposure; this.engine.setFilter(P.filter); }
  async capture(): Promise<Blob | null> { this.engine.render(); const c = this.engine.renderer.domElement as HTMLCanvasElement; return new Promise(r => c.toBlob(r, 'image/png')); }
  private orbitCamera(dt: number, shift: number, fov: number) {
    const o = this.orbitTo, cam = this.engine.camera, base = this.car.group, size = this.car.anchors.size; this.orbitYaw = damp(this.orbitYaw, o.yaw, 6, dt); this.orbitPitch = damp(this.orbitPitch, o.pitch, 6, dt); this.orbitDist = damp(this.orbitDist, o.dist, 6, dt); this.orbitY = damp(this.orbitY, o.y, 6, dt);
    const a = this.orbitYaw - base.rotation.y, d = this.orbitDist * (0.55 + 0.1 * size.z) * clamp(0.95 / cam.aspect, 1, 2.05), cp = Math.cos(this.orbitPitch); cam.position.set(base.position.x + Math.sin(a) * cp * d, base.position.y + Math.max(0.18, this.orbitY + Math.sin(this.orbitPitch) * d), base.position.z - Math.cos(a) * cp * d);
    cam.up.set(0, 1, 0); cam.lookAt(base.position.x, base.position.y + this.orbitY, base.position.z); const portrait = cam.aspect < 1; if (!portrait) cam.translateX(-shift * d * 0.16); if (portrait) cam.translateY(d * (['garage', 'shop', 'pass'].includes(screen.value) ? 0.035 : -0.12)); if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }

  // ── the loop ──
  private tick() {
    if (this.hold) { this.last = performance.now(); return; } const now = performance.now(), dt = this.frozen ? 0 : Math.min((now - this.last) / 1000, 0.1); this.fps = damp(this.fps, 1000 / Math.max(now - this.last, 0.1), 2, 0.016); this.last = now; hud.fps = this.fps; this.watchSpeed(now); this.input.poll(); this.step(dt); this.engine.render(); runFrames(dt);
  }
  step(dt: number) {
    this.time += dt; const sc = screen.value;
    if (sc === 'drive') this.driveStep(dt); else if (sc === 'garage' || sc === 'shop' || sc === 'pass' || (sc === 'photo' && this.photoFrom !== 'drive')) this.garageStep(dt); else if (sc === 'photo') this.worldFrame(0, this.session!.car, 'photo'); else this.menuStep(dt);
    if (this.debugCam && this.world) { const c = this.debugCam, cam = this.engine.camera, r = this.world.route, o = { x: 0, z: 0 }, S = this.session, base = S?.car.s ?? MENU_SPOT[r.id], free = S instanceof RoamSession ? S : null; let h = free ? free.heading : r.place(base + c.s, c.d, o); if (free) { o.x = free.x + Math.sin(h) * c.s + Math.cos(h) * c.d; o.z = free.z - Math.cos(h) * c.s + Math.sin(h) * c.d; } cam.position.set(o.x, c.y + (free?.y ?? 0), o.z); cam.rotation.set(c.pitch * Math.PI / 180, -h - c.yaw * Math.PI / 180, 0, 'YXZ'); cam.fov = c.fov ?? 60; cam.updateProjectionMatrix(); }
    if (sc === 'photo') { this.orbitCamera(dt, 0, this.photoSettings.fov); this.engine.camera.rotateZ(this.photoSettings.roll); }
  }
  private sitStep(dt: number) {
    const cam = this.engine.camera, g = this.cockpit.group, r = this.car.group.rotation; this.car.group.updateMatrixWorld(); g.position.copy(this.car.anchors.eye).applyMatrix4(this.car.group.matrixWorld); g.rotation.set(0, r.y, 0); this.cockpit.update(dt, { ...PARKED, metres: store.save.value.cars[this.car.id]?.metres ?? 0, units: store.settings.value.units });
    cam.position.copy(g.position); cam.up.set(0, 1, 0); cam.rotation.set(this.seat.pitch, r.y + this.seat.yaw, 0, 'YXZ'); if (Math.abs(cam.fov - 62) > 0.01) { cam.fov = 62; cam.updateProjectionMatrix(); }
  }
  private heard: Around = { ...QUIET }; private target: Around = QUIET; private listenIn = 0;
  /** What you hear of the place you are at; it changes slowly as you drive. */
  private surround(f: Frame, dt: number): Around { if ((this.listenIn -= dt) <= 0) { this.listenIn = 0.4; if (f.roam) this.target = around(f.x, f.y, f.z); else { const s = f.route.sectionAt(f.s), c = s.city; this.target = { ...QUIET, town: s.kind === 'tunnel' ? 0 : c === 'neon' || c === 'tower' ? 1 : c === 'lowrise' || c === 'oldtown' ? 0.7 : 0.3, waves: s.kind === 'bridge' ? 0.5 : c === 'waterfront' || c === 'harbour' ? 0.35 : 0 }; } } for (const k of Object.keys(this.heard) as (keyof Around)[]) this.heard[k] += (this.target[k] - this.heard[k]) * Math.min(1, dt * 1.5); return this.heard; }
  private garageStep(dt: number) { const cam = this.engine.camera; this.engine.blur.value = 0; this.car.update(dt, { ...REST_POSE, backfire: this.popped() }); if (screen.value === 'shop' && this.time - this.touched > 6 && !store.settings.value.reducedMotion) this.orbitTo.yaw += dt * 0.1; if (this.seated) this.sitStep(dt); else if (screen.value !== 'photo') this.orbitCamera(dt, -1, 34); this.garage.update(dt, this.time, cam); audio.update(dt, { rpm: 0, load: 0, boost: 0, speed: 0, nitro: 0, wheelspin: 0, lateral: 0, tunnel: 0, rain: 0, wet: 0, interior: false, off: 0, soil: 'asphalt', around: QUIET, night: 0, paused: false }, []); }
  private menuStep(dt: number) {
    // The title scene: our car stands on the hard shoulder side of the road while the traffic goes by.
    const m = this.menuTraffic!, r = m.route, s = MENU_SPOT[r.id], o = { x: 0, z: 0 }, h = r.place(s, r.laneCenter(0) - 0.4, o); m.car.s = s; m.car.d = -r.wall - 3; m.car.speed = 38; m.ghost = 1; m.traffic!.step(dt, [{ s: s - 60, d: -99, speed: 38, halfWidth: 1, halfLength: 2, ghost: true }]);
    this.car.group.position.set(o.x, 0, o.z); this.car.group.rotation.set(0, -h, 0); this.car.update(dt, { ...REST_POSE }); m.car.d = r.laneCenter(0); this.orbitTo = { yaw: 0.78 + Math.sin(this.time * 0.11) * 0.05, pitch: 0.075, dist: 6.4, y: 0.72 }; this.orbitCamera(dt, -1.1, 36); this.engine.blur.value = 0; m.car.speed = 0; this.worldFrame(dt, m.car, 'menu', m); m.car.speed = 38;
  }
  private flames = 0; private popped() { const n = audio.flames, yes = n !== this.flames; this.flames = n; return yes; }
  private dots(s: Session) { const out: [number, number][] = [], p = { x: 0, z: 0 }; for (const c of s.cars) if (c.at) { if (Math.abs(c.at.x - hud.x) + Math.abs(c.at.z - hud.z) < 600) out.push([c.at.x, c.at.z]); } else if (Math.abs(c.s - (s instanceof RoamSession ? s.ringS : s.car.s)) < 420) { s.route.place(c.s, c.d, p); out.push([p.x, p.z]); } return out; }
  private worldFrame(dt: number, car: Car, view: Frame['view'], ses: Session = this.session!) {
    const roam = ses instanceof RoamSession ? ses : null, r = roam ? roam.now.route : ses.route, s = roam ? roam.now.s : car.s, d = roam ? roam.now.d : car.d, o = { x: 0, z: 0 }, h = roam ? roam.heading : r.place(s, d, o), st = store.settings.value; if (roam) { o.x = roam.x; o.z = roam.z; } const wide = this.world.route.id === 'region', tod = wide ? st.regionTime : st.time, ring = roam ? { s: roam.ringS, off: Math.max(0, roam.ringD < 1e8 ? Math.abs(roam.ringD) - r.wall : 2000), time: roam.time } : wide ? { s, off: 0, time: ses.time } : null;
    const f: Frame = { time: this.time, dt, route: r, s, d, speed: car.speed, x: o.x, z: o.z, y: roam?.y ?? 0, heading: h, view, camera: this.engine.camera, wet: ses.wet, rain: ses.rain, tunnel: r.tunnel(s), dusk: !wide && st.time === 'dusk' ? 1 : 0, day: wide || byDay(tod) ? AIR[tod].day : 0, tod, lamps: roam ? roam.now.lamps : true, roam: ring, festive: store.festive.value, nitro: car.nitroOn ? 1 : 0 }, cam = this.engine.camera, near = wide ? view === 'cockpit' ? 0.08 : 0.22 : 0.08, far = wide ? 16000 : 4000; if (cam.near !== near || cam.far !== far) { cam.near = near; cam.far = far; cam.updateProjectionMatrix(); }
    this.car.beam = f.day > 0.6 ? 0.25 : f.day > 0.3 ? 1.5 : f.lamps ? 1 : f.day > 0.1 ? 2.6 : 5; this.engine.daylight(f.day); this.engine.adapt(1 + f.tunnel * 0.22 * f.day + (1 - f.tunnel) * (f.lamps || f.day > 0.1 ? 0 : 0.3) + (f.tod === 'dusk' ? 0.12 : 0), dt); updateUniforms(f); this.world.update(f); this.traffic.update(ses.cars, f, view === 'menu' || view === 'photo' ? 0 : (1 - this.part) * STEP); return f;
  }
  // ── test mode ──
  private lastFrame: Frame | null = null; private air = new Air(); private boxes = new HitBoxes(); private spot = 0; private fly = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }; private keys = new Set<string>();
  info() { const r = this.engine.renderer.info.render, s = this.session; return { ms: 1000 / Math.max(1, this.fps), calls: r.drawCalls, triangles: r.triangles, y: s instanceof RoamSession ? s.y : 0, pieces: s?.pieces ?? 1 }; }
  /** The test car changes its numbers while you drive. */
  private tune() { const s = this.session, d = dev.value; if (!s) return; s.density = d.traffic; if (s.opt.assists) s.opt.assists.endlessNitro = d.endless && this.testing; if (this.testing) { const base = carById(DEV_CAR).spec; s.car.spec = d.unlimited ? { ...base, topMph: 380, zeroTo100: 1.7, grip: base.grip * 1.15, brake: base.brake * 1.15 } : base; } }
  /** Test drives and the test car pay nothing and count nowhere. */
  private get unpaid() { return this.testing || !!this.options?.trial; }
  private get testing() { return devMode.value && (this.options?.car ?? store.save.value.current) === DEV_CAR; }
  dev(a: DevAction) {
    if (!devMode.value) return; const d = dev.value, s = this.session;
    if (a === 'look') { const i = LOOKS.findIndex(l => l.id === lookOf(store.settings.value)), l = LOOKS[(i + 1) % LOOKS.length]; store.update(q => { Object.assign(q.settings, l.set); }); if (s) s.opt.weather = s instanceof RoamSession ? l.set.regionWeather : l.set.weather; store.toast(l.name.toUpperCase(), l.line); }
    else if (a === 'traffic') setDev({ traffic: d.traffic === 1 ? 0 : d.traffic === 0 ? 0.7 : 1 }); else if (a === 'nitro') setDev({ endless: !d.endless }); else if (a === 'limit') setDev({ unlimited: !d.unlimited }); else if (a === 'boxes') setDev({ boxes: !d.boxes }); else if (a === 'readout') setDev({ readout: !d.readout });
    else if (a === 'fly') { const c = this.engine.camera, e = new THREE.Euler().setFromQuaternion(c.quaternion, 'YXZ'); this.fly = { x: c.position.x, y: c.position.y, z: c.position.z, yaw: -e.y, pitch: e.x }; setDev({ fly: !d.fly }); }
    else if (a === 'place' && s instanceof RoamSession) { const list = testSpots(), q = list[this.spot++ % list.length]; s.put(q.x, q.z, q.heading, q.y, 20); this.rig.reset(); store.toast(q.name.toUpperCase(), 'Test mode'); }
    else if (a === 'place' && s) { const R = s.route, n = R.sections[this.spot++ % R.sections.length], by = n.from + 80 - R.along(s.car.s); s.car.s += by; s.score.furthest = s.car.s; for (const c of s.cars) (c as { s: number }).s += by; this.rig.reset(); }
    this.tune();
  }
  private flying(dt: number) { const f = this.fly, k = (c: string) => (this.keys.has(c) ? 1 : 0), v = (k('ShiftLeft') ? 120 : 28) * dt, a = k('KeyW') - k('KeyS'), b = k('KeyD') - k('KeyA'); f.yaw += (k('ArrowRight') - k('ArrowLeft')) * dt * 1.4; f.pitch = clamp(f.pitch + (k('ArrowUp') - k('ArrowDown')) * dt * 1.1, -1.5, 1.5); f.x += (Math.sin(f.yaw) * a * Math.cos(f.pitch) + Math.cos(f.yaw) * b) * v; f.z += (-Math.cos(f.yaw) * a * Math.cos(f.pitch) + Math.sin(f.yaw) * b) * v; f.y += (Math.sin(f.pitch) * a + k('KeyE') - k('KeyQ')) * v; const c = this.engine.camera; c.position.set(f.x, f.y, f.z); c.quaternion.setFromEuler(new THREE.Euler(f.pitch, -f.yaw, 0, 'YXZ')); }
  private listen() {
    window.addEventListener('keyup', e => this.keys.delete(e.code)); window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('keydown', e => { if (e.code === 'F9' && e.shiftKey) { e.preventDefault(); const on = toggleDev(); if (!on) { setDev({ fly: false, boxes: false, traffic: 1 }); if (store.save.value.current === DEV_CAR) store.update(s => { s.current = 'miraz'; }); } store.devCar(); store.toast(on ? 'TEST MODE ON' : 'TEST MODE OFF', on ? 'DEV-00 is in your garage. Keys 1 to 8 while driving.' : 'DEV-00 is gone again'); return; } if (!devMode.value || e.repeat) return; this.keys.add(e.code); const a = DEV_KEYS[e.code]; if (a && screen.value === 'drive' && !(e.target as HTMLElement | null)?.closest?.('input, textarea')) this.dev(a); });
  }
  private part = 1;
  private driveStep(dt: number) {
    const s = this.session; if (!s) return; const st = store.settings.value, I = this.input, multi = this.options?.mode === 'multi';
    if (I.pressed('pause')) this.pause(); if (!paused.value) { if (I.pressed('camera')) this.view(); if (I.pressed('restart') && !multi) { if (s instanceof RoamSession) { s.rescue(); this.rig.reset(); } else { this.restart(); return; } } if (s instanceof RoamSession) { if (I.pressed('interact')) { this.interact(); if (!this.session) return; } if (I.pressed('map')) { paused.value = true; overlay.value = 'map'; } } if (I.pressed('mute')) store.setSetting('muted', !st.muted); if (I.pressed('photo') && !multi) { this.photo(true); return; } if (I.pressed('gearUp')) s.manual = 1; if (I.pressed('gearDown')) s.manual = -1; } else I.flush();
    const flying = devMode.value && dev.value.fly, run = (!paused.value || multi) && !flying, input: DriveInput = this.auto ? s instanceof RoamSession ? autoRoam(s, 0.8) : autoDrive(s.car, s.cars, s.route, s.wet, 0.75) : paused.value ? { throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false } : I.drive();
    if (run) { this.net?.before(dt); this.part = s.advance(dt, input); }
    // What you see lies between the last two physics steps, so that nothing judders when the screen and the physics run at different speeds.
    const back = 1 - this.part, W = s.was, c = s.car, roam = s instanceof RoamSession ? s : null, R = roam ? roam.now.route : s.route, S = roam ? roam.now.s : c.s, D = roam ? roam.now.d : c.d, o = { x: roam ? roam.x + (W.x - roam.x) * back : 0, z: roam ? roam.z + (W.z - roam.z) * back : 0 }, h = roam ? roam.heading + wrapAngle(W.heading - c.slide - roam.heading) * back : s.route.place(c.s + (W.s - c.s) * back, c.d + (W.d - c.d) * back, o), yaw = roam ? 0 : c.yaw, land = roam ? { clear: (ax: number, az: number, bx: number, bz: number, y: number) => clearWay(ax, az, bx, bz, y, 0.35), tilt: roam.tilt, bank: roam.bank2, floor: (x: number, z: number) => ground(x, z, roam.y + 2, roam.ringD < 1e8 ? onRing(x, z, roam.ringS).d : 1e9).y } : null; this.car.group.position.set(o.x, roam ? roam.y + (W.y - roam.y) * back : 0, o.z); this.car.group.rotation.set(Math.atan(roam?.tilt ?? 0), -(h + yaw + c.slide), -Math.atan(roam?.bank2 ?? 0), 'YXZ'); this.waving = Math.max(0, this.waving - dt);
    const p = this.pose; Object.assign(p, { steer: c.steer * (0.42 - 0.3 * clamp(c.speed / 60)), speed: c.speed, pitch: c.pitch, roll: c.roll, heave: c.heave, brake: input.brake > 0.05 && c.speed > 0.3, reverse: c.speed < -0.1, signal: this.waving > 0 ? 2 : 0, nitro: damp(p.nitro, c.nitroOn ? 1 : 0, 12, dt), backfire: s.events.some(e => e.type === 'backfire') || this.popped(), ghost: roam?.quiet ? 0 : s.ghost, wheelspin: c.wheelspin }); this.car.update(run ? dt : 0, p);
    this.rig.update(this.engine.camera, hud.view, c, this.car, h, st, run ? dt : 0, I.held('look'), land); this.engine.blur.value = st.motionBlur * smoothstep(38, 98, c.speed) * (paused.value ? 0 : 1) * clamp(0.55 / 60 / Math.max(dt, 1 / 400), 0.3, 3); const f = this.worldFrame(run ? dt : 0, c, hud.view); this.net?.after(dt, this.engine.camera.position); hud.others = this.net?.board ?? [];
    this.air.update(this.world.scene, f, s, run); this.lastFrame = f; if (hud.view === 'cockpit') this.cockpit.screen.update(run ? dt : 0, s.rain, c.speed, f.tunnel);
    watchNitro(c.nitroOn, c.mph, c.nitro, dt); if (flying) this.flying(dt); this.boxes.update(devMode.value && dev.value.boxes, this.world.scene, s, this.car.group.position);
    if (this.time - this.lastCheck > 10) this.secure();
    // Instruments
    const sec = R.sectionAt(S), i = R.sections.indexOf(sec), next = R.sections[(i + 1) % R.sections.length], along = R.along(S);
    Object.assign(hud, { score: Math.floor(s.score.score), best: s.score.best, combo: s.score.combo, comboLeft: clamp(s.score.timer / RULES.comboSeconds), mph: c.mph, gear: c.gear, rpm: c.rpm, nitro: c.nitro, nitroOn: c.nitroOn, time: s.score.time, left: s.left, timed: s.timed, bonus: speedBonus(c.mph), noPoints: s.score.time > 0.5 ? s.score.paused : '', s: S, d: D, lap: s.laps, route: along / R.length, district: sec.name, next: next.name, nextMetres: sec.to - along, wet: s.wet, rain: s.rain, ghost: s.ghost, credits: s.totals.credits, mapId: s.route.id, x: o.x, z: o.z, heading: h + yaw, dots: this.dots(s), prompt: roam ? region.prompt : '' }); if (roam && region.finds !== Object.keys(store.save.value.found).length) { region.finds = Object.keys(store.save.value.found).length; hud.seen = new Set(Object.keys(store.save.value.found)); }
    if (hud.view === 'cockpit') { const e = this.car.anchors.eye, g = this.cockpit.group; g.position.copy(e).applyMatrix4(this.car.group.matrixWorld); this.car.group.updateMatrixWorld(); g.position.copy(e).applyMatrix4(this.car.group.matrixWorld); g.position.y += c.heave; g.rotation.set(c.pitch + this.car.group.rotation.x, this.car.group.rotation.y, this.car.group.rotation.z - c.roll, 'YXZ'); this.cockpit.update(dt, { steer: c.steer, mph: c.mph, rpm: c.rpm, gear: c.gear, nitro: c.nitro, throttle: input.throttle, brake: input.brake, gripFront: clamp(1 - Math.abs(c.lateral) / 16), gripRear: clamp(1 - c.wheelspin - Math.abs(c.slide)), metres: (store.save.value.cars[this.car.id]?.metres ?? 0) + s.totals.metres, units: st.units, district: sec.name, next: next.name, nextMetres: hud.nextMetres, bend: R.curvature(S + 120), signal: p.signal, shifting: c.shifting, score: hud.score, combo: hud.combo }); if (st.mirrors) this.engine.gently(() => this.cockpit.renderMirrors(this.engine, this.world.scene)); }
    const near = roam ? [...roam.around(45)].map(q => ({ id: q.c.id, type: q.c.type, x: q.side, z: q.along, speed: q.c.speed * Math.cos(q.turn) })) : s.cars.filter(t => Math.abs(t.s - c.s) < 45).map(t => ({ id: t.id, type: t.type, x: t.d - c.d, z: t.s - c.s, speed: t.speed }));
    audio.update(dt, { rpm: c.rpm, load: c.load, boost: c.boost, speed: c.speed, nitro: p.nitro, wheelspin: c.wheelspin + c.locked, lateral: c.lateral, tunnel: f.tunnel, rain: s.rain, wet: s.wet, interior: hud.view === 'cockpit', off: s.wheelsOff(), soil: s.looseSoil(), around: this.surround(f, dt), night: 1 - f.day, paused: paused.value && !multi }, near); audio.horn(I.held('horn') && !paused.value); this.flushEvents();
  }
}
