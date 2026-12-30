// The outside world: a list of parts, each in its own folder.
import * as THREE from 'three/webgpu';
import type { Engine } from '../engine/engine.ts';
import type { Frame } from '../engine/frame.ts';
import { createCity } from './city/index.ts';
import type { WorldPart } from './part.ts';
import { createRoad } from './road/index.ts';
import { createRegion } from './region/index.ts';
import { createRegionSky } from './region/sky.ts';
import type { Route } from './route.ts';
import { createSky } from './sky/index.ts';
import { createStructures } from './structures/index.ts';

export class World {
  readonly scene = new THREE.Scene(); readonly route: Route; readonly parts: Record<string, WorldPart>;
  constructor(engine: Engine, route: Route) { this.route = route; const c = { engine, scene: this.scene, route }; const region = route.id === 'region'; this.parts = { sky: region ? createRegionSky(c) : createSky(c), road: createRoad(c), structures: createStructures(c), city: createCity(c), ...(region ? { region: createRegion(c) } : {}) }; }
  private ready = false;
  async load(progress: (part: number) => void = () => {}) {
    const list = Object.values(this.parts), done = list.map(() => 0), tell = () => progress(done.reduce((a, b) => a + b, 0) / list.length);
    await Promise.all(list.map(async (p, i) => { await p.load?.(v => { done[i] = v; tell(); }); done[i] = 1; tell(); })); this.ready = true;
  }
  update(f: Frame) { if (this.ready) for (const p of Object.values(this.parts)) p.update(f); }
  dispose() { for (const p of Object.values(this.parts)) p.dispose(); }
}
