// The line between the game and its screens. Screens call `game`, and read `hud` and the signals below.
import { signal } from '@preact/signals';
import type { Build, GameEvent, MapId, ModeId, Upgrades, ViewId } from '../core/types.ts';
import type { DevAction } from './dev.ts';
import type { Payout } from '../meta/store.ts';
import type { Totals } from '../sim/session.ts';
import type { GarageLight } from '../world/garage.ts';

export type Screen = 'loading' | 'menu' | 'modes' | 'maps' | 'garage' | 'shop' | 'pass' | 'missions' | 'rankings' | 'lobby' | 'drive' | 'photo' | 'results';
export type Overlay = null | 'menu' | 'settings' | 'howto' | 'bug' | 'coins' | 'profile' | 'controls' | 'map' | 'lot';
export const screen = signal<Screen>('loading');
export const overlay = signal<Overlay>(null);
export const paused = signal(false);
/** The loading screen lies over everything while this is on, whatever is being drawn behind it. */
export const cover = signal(true);
export const loading = signal<{ part: number; what: string }>({ part: 0, what: 'Starting' });
export const failure = signal<string | null>(null);

export interface DriveOptions { mode: ModeId; map: MapId; car?: string; build?: Build; loaner?: boolean; /** A test drive, with these upgrades on top. Pays nothing and counts nowhere. */ trial?: Partial<Upgrades>; seed?: number; duel?: boolean; room?: unknown; /** Region: where to start. */ at?: { x: number; z: number; heading: number; y?: number; speed?: number } }
export interface Results { options: DriveOptions; reason: 'time' | 'crash' | 'quit'; totals: Totals; payout: Payout; rivals?: { name: string; score: number; you?: boolean }[] }
export const results = signal<Results | null>(null);

/** Live numbers, changed in place every frame. Read them in a frame callback, not in a render function. */
export const hud = {
  score: 0, best: 0, combo: 1, comboLeft: 0, mph: 0, gear: 1, rpm: 0, nitro: 0, nitroOn: false, time: 0, left: 0, timed: false, bonus: 1, noPoints: '' as '' | 'shoulder' | 'wrongway',
  s: 0, d: 0, lap: 0, route: 0, district: '', next: '', nextMetres: 0, wet: 0, rain: 0, fps: 0, ghost: 0, view: 'chase' as ViewId, credits: 0, mapId: 'loop' as MapId,
  others: [] as { name: string; score: number; metres: number; color: string; combo: number; x?: number; z?: number }[], ping: 0,
  x: 0, z: 0, heading: 0, dots: [] as [number, number][], seen: new Set<string>(), prompt: '', place: '', lot: '',
};
type Listener = (e: GameEvent) => void;
const listeners = new Set<Listener>(), frames = new Set<(dt: number) => void>();
export const onEvent = (f: Listener) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const emit = (e: GameEvent) => { for (const f of listeners) f(e); };
/** Runs after every game frame, for HUD updates. */
export const onFrame = (f: (dt: number) => void) => { frames.add(f); return () => { frames.delete(f); }; };
export const runFrames = (dt: number) => { for (const f of frames) f(dt); };

export type GarageCamera = 'front' | 'rear' | 'side' | 'top' | 'wheel' | 'light' | 'cabin' | 'tail';
export interface PhotoSettings { fov: number; roll: number; focus: number; aperture: number; exposure: number; time: number; filter: 'none' | 'warm' | 'cold' | 'mono' | 'neon'; frame: 'none' | 'wide' | 'square'; hideDriver: boolean }
export interface GameApi {
  drive(o: DriveOptions): Promise<void>;
  pause(on?: boolean): void; restart(): void; quit(): void; view(v?: ViewId): void;
  /** Leave results, garage or shop. */
  toMenu(): void; toGarage(): void;
  /** Show a car in the garage hall without buying or fitting anything. No argument: back to the player's own car. */
  preview(car?: string, build?: Build): void;
  garageCamera(c: GarageCamera): void; garageLight(l: GarageLight): void; orbit(dx: number, dy: number, zoom: number): void;
  /** Look at, collect or use whatever is next to the car on the region map. */
  interact(): void; travel(x: number, z: number, heading: number): void;
  /** Test mode only. */
  dev(a: DevAction): void; info(): { ms: number; calls: number; triangles: number; y: number; pieces: number };
  photo(on: boolean): void; photoSet(p: Partial<PhotoSettings>): void;
  /** The current picture without any screen elements, as a PNG blob. */
  capture(): Promise<Blob | null>;
}
export let game: GameApi = null!;
export const setGame = (g: GameApi) => { game = g; };
