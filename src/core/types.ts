// Shared vocabulary of the game. No imports from other folders, so that every module can use it.
export type MapId = 'loop' | 'bay' | 'region';
export type ModeId = 'free' | 'ranked' | 'daily' | 'multi';
export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export type ViewId = 'chase' | 'hood' | 'cockpit';
export type Weather = 'dry' | 'damp' | 'wet' | 'rain' | 'cycle';

export type SectionKind = 'viaduct' | 'surface' | 'trench' | 'tunnel' | 'bridge';
export type CitySort = 'harbour' | 'lowrise' | 'neon' | 'tower' | 'oldtown' | 'waterfront' | 'none';
export interface Section { from: number; to: number; name: string; kind: SectionKind; city: CitySort; lamp: 'sodium' | 'led' | 'warm' }

export interface DriveInput { throttle: number; brake: number; steer: number; nitro: boolean; handbrake: boolean }

export type PassTier = 'near' | 'close' | 'insane';
export type GameEvent =
  | { type: 'pass'; tier: PassTier; points: number; combo: number; mph: number; side: -1 | 1; gap: number; vehicle: number }
  | { type: 'bank'; points: number; credits: number; passes: number; best: boolean }
  | { type: 'contact'; hard: boolean; side: -1 | 1; speed: number }
  | { type: 'comboLost'; combo: number }
  | { type: 'district'; name: string; kind: SectionKind }
  | { type: 'gear'; gear: number; up: boolean }
  | { type: 'backfire' }
  | { type: 'honk'; vehicle: number }
  | { type: 'lap'; count: number }
  | { type: 'end'; reason: 'time' | 'crash' | 'quit' };

export interface Upgrades { engine: number; turbo: number; tires: number; nitro: number }   // 0..5
export type UpgradeId = keyof Upgrades;

/** Everything visual and audible about one car. All ids point into data/parts.ts. */
export interface Build {
  paint: string; finish: string; paint2: string; livery: string; liveryColor: string;
  kit: string; spoiler: string; hood: string; roofBox: boolean; ride: number;             // ride: 0 stock .. 1 slammed
  wheels: string; rimColor: string; caliper: string;
  headlight: string; tail: string; underglow: string; tint: number; plate: string;       // tint 0..1
  cabin: string; trim: string; gauges: string; charm: string;
  exhaust: string; blowoff: string; horn: string;
}

export interface Settings {
  quality: Quality | 'auto'; renderScale: number;
  units: 'mph' | 'kmh'; view: ViewId; mirrors: boolean;
  motionBlur: number; shake: number; fov: number; bloom: boolean; dof: boolean; grain: boolean; showFps: boolean;
  weather: Weather; festive: 'auto' | 'on' | 'off'; time: 'night' | 'dusk'; regionTime: 'morning' | 'day' | 'sunset' | 'night'; regionWeather: Weather;
  abs: boolean; tcs: boolean; steerAssist: number; autoGears: boolean; steerSpeed: number;
  touch: 'arrows' | 'wheel' | 'tilt'; touchSensitivity: number; vibration: boolean;
  master: number; engine: number; effects: number; ambience: number; music: number; muted: boolean;
  reducedMotion: boolean; colorSafe: boolean;
  bindings: Record<string, string[]>; wheelMap: WheelMap | null;
}
export interface WheelMap { id: string; steerAxis: number; steerMin: number; steerMax: number; gasAxis: number; gasRest: number; gasFull: number; brakeAxis: number; brakeRest: number; brakeFull: number; nitroButton: number }
