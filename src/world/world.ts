// The outside world: a list of parts, each in its own folder.
import * as THREE from 'three/webgpu';
import type { Engine } from '../engine/engine.ts';
import type { Frame } from '../engine/frame.ts';
import { createCity } from './city/index.ts';
import type { WorldContext, WorldPart } from './part.ts';
import { createRoad } from './road/index.ts';
import { createRegion } from './region/index.ts';
import { createRegionSky } from './region/sky.ts';
import type { TimeOfDay } from '../core/types.ts';
import { settings } from '../meta/store.ts';
import type { Route } from './route.ts';
import { createSky } from './sky/index.ts';
import { createStructures } from './structures/index.ts';

/** The big loops have their own night and blue hour; by daylight they share the sky of the region. */
export const byDay = (t: TimeOfDay) => t === 'morning' || t === 'day' || t === 'sunset';
export class World {
  readonly scene = new THREE.Scene(); readonly route: Route; readonly parts: Record<string, WorldPart>;
  constructor(engine: Engine, route: Route) { this.route = route; const c = this.context = { engine, scene: this.scene, route }; const region = route.id === 'region'; this.parts = { sky: region || byDay(settings.value.time) ? createRegionSky(c) : createSky(c), road: createRoad(c), structures: createStructures(c), city: createCity(c), ...(region ? { region: createRegion(c) } : {}) }; }
  private ready = false;
  async load(progress: (part: number) => void = () => {}) {
    const list = Object.values(this.parts), done = list.map(() => 0), tell = () => progress(done.reduce((a, b) => a + b, 0) / list.length);
    await Promise.all(list.map(async (p, i) => { await p.load?.(v => { done[i] = v; tell(); }); done[i] = 1; tell(); })); this.ready = true;
  }
  private air = ''; private context!: WorldContext;
  /** Another time of day in the settings may need the other sky. */
  private changeSky(f: Frame) { const want = this.route.id === 'region' || byDay(f.tod) ? 'day' : 'night'; if (this.air === want) return; const first = !this.air; this.air = want; if (first) return; this.parts.sky.dispose(); const sky = this.parts.sky = want === 'day' ? createRegionSky(this.context) : createSky(this.context); void sky.load?.(() => {}); }
  update(f: Frame) { if (this.ready) this.changeSky(f); if (this.ready) for (const p of Object.values(this.parts)) p.update(f); }
  dispose() { for (const p of Object.values(this.parts)) p.dispose(); }
}
