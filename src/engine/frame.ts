import type { PerspectiveCamera } from 'three/webgpu';
import type { ViewId } from '../core/types.ts';
import type { Route } from '../world/route.ts';

/** What every visual module gets each frame. Read only. */
export interface Frame {
  time: number; dt: number; route: Route;
  s: number; d: number; speed: number;          // the player on the road
  x: number; z: number; heading: number;        // the same, in world space
  view: ViewId | 'menu' | 'photo'; camera: PerspectiveCamera;
  /** Height of the ground under the car; on the big loops always 0. */
  y: number;
  /** 0 night .. 1 full daylight. Only the region has daylight. */
  day: number; tod: 'morning' | 'day' | 'sunset' | 'night';
  /** Are there street lamps on this road? */
  lamps: boolean;
  /** Free roam: place on the ring expressway and distance to it. */
  roam: { s: number; off: number; time: number } | null;
  wet: number; rain: number; tunnel: number; dusk: number; festive: boolean; nitro: number;
}
/** Objects on this layer are left out of the road mirror and the car mirrors: small details nobody would miss there. */
export const DETAIL_LAYER = 1;
