import type { Scene } from 'three/webgpu';
import type { Engine } from '../engine/engine.ts';
import type { Frame } from '../engine/frame.ts';
import type { Route } from './route.ts';

export interface WorldContext { engine: Engine; scene: Scene; route: Route }
/** One piece of the outside world. Create it with everything it needs, keep `update` cheap, free GPU memory in `dispose`. */
export interface WorldPart { load?(progress: (part: number) => void): Promise<void>; update(f: Frame): void; dispose(): void }
