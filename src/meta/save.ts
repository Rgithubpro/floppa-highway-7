import { DEFAULT_SETTINGS } from '../core/settings.ts';
import type { Build, MapId, Settings, Upgrades } from '../core/types.ts';
import { stockBuild } from '../data/cars.ts';
import { hashString } from '../core/math.ts';
import type { Counter } from '../data/progress.ts';

export interface OwnedCar { build: Build; upgrades: Upgrades; metres: number }
export interface RunRecord { at: number; map: MapId; mode: string; car: string; score: number; passes: number; combo: number; topMph: number }
export interface Paid { from: number; credits: number; xp: number; metres: number; at: number; done: boolean }
export interface SavedBuild { name: string; car: string; build: Build }
export interface Save {
  version: 1; id: string; driver: string; signedIn: boolean; created: number;
  credits: number; coins: number; level: number; xp: number;
  cars: Record<string, OwnedCar>; current: string; parts: Record<string, 1>; keepParts: boolean; builds: SavedBuild[];
  bay: boolean; map: MapId; mode: 'free' | 'ranked' | 'daily' | 'multi';
  best: Record<string, number>;                         // "<map>:<mode>"
  stats: Partial<Record<Counter, number>>;              // lifetime, for skill challenges
  skills: Record<string, 1>;                            // claimed challenges
  daily: { day: string; progress: Partial<Record<Counter, number>>; claimed: string[]; best: number; weekly: Record<string, number>; week: string };
  streak: { day: string; count: number };
  pass: { metres: number; claimed: number[] };
  rank: { rp: number; season: number; best: number };
  /** What each drive has paid so far, by its own number. A drive that is paid again only gets the difference, so nothing is lost or paid twice. */
  ledger: Record<string, Paid>;
  found: Record<string, 1>;                             // cars, photo spots and speed cameras found on the region map
  runs: RunRecord[]; settings: Settings; tips: Record<string, 1>;
}
const KEY = 'floppa-highway-7';
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const weekKey = (d = new Date()) => { const m = new Date(d); m.setDate(m.getDate() - (m.getDay() + 6) % 7); return dayKey(m); };

export const newSave = (): Save => ({
  version: 1, id: Math.random().toString(36).slice(2, 10), driver: 'GUEST DRIVER', signedIn: false, created: Date.now(),
  credits: 2500, coins: 0, level: 1, xp: 0, cars: { miraz: { build: stockBuild('miraz'), upgrades: { engine: 0, turbo: 0, tires: 0, nitro: 0 }, metres: 0 } }, current: 'miraz', parts: {}, keepParts: false, builds: [],
  bay: false, map: 'loop', mode: 'free', best: {}, stats: {}, skills: {}, daily: { day: '', progress: {}, claimed: [], best: 0, weekly: {}, week: '' }, streak: { day: '', count: 0 },
  pass: { metres: 0, claimed: [] }, rank: { rp: 0, season: 0, best: 0 }, ledger: {}, found: {}, runs: [], settings: structuredClone(DEFAULT_SETTINGS), tips: {},
});
/** Fills in anything an older or damaged save lacks, so that a new version of the game never loses progress. */
export function repair(raw: unknown): Save {
  const base = newSave(); if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<Save>, num = (v: unknown, d: number) => typeof v === 'number' && Number.isFinite(v) ? v : d;
  const s: Save = { ...base, ...r, version: 1, settings: { ...base.settings, ...r.settings, bindings: { ...base.settings.bindings, ...r.settings?.bindings } }, daily: { ...base.daily, ...r.daily }, streak: { ...base.streak, ...r.streak }, pass: { ...base.pass, ...r.pass }, rank: { ...base.rank, ...r.rank }, ledger: { ...r.ledger }, found: { ...r.found } };
  s.credits = Math.max(0, num(r.credits, base.credits)); s.coins = Math.max(0, num(r.coins, 0)); s.level = Math.max(1, num(r.level, 1)); s.xp = Math.max(0, num(r.xp, 0));
  s.cars = { ...base.cars }; for (const [id, c] of Object.entries(r.cars ?? {})) s.cars[id] = { build: { ...stockBuild(id), ...c?.build }, upgrades: Object.assign({ engine: 0, turbo: 0, tires: 0, nitro: 0 }, c?.upgrades), metres: num(c?.metres, 0) };
  if (!s.cars[s.current]) s.current = 'miraz';
  if (!s.bay && s.map === 'bay') s.map = 'loop';
  return s;
}
/** Saves carry a check number: "FH7|<number>|<json>". Text without it comes from before that and is taken as it is. */
export const seal = (s: Save) => { const j = JSON.stringify(s); return `FH7|${hashString(j)}|${j}`; };
export function unseal(t: string | null): Save | null {
  if (!t) return null; try { if (!t.startsWith('FH7|')) return repair(JSON.parse(t)); const cut = t.indexOf('|', 4), j = t.slice(cut + 1); return t.slice(4, cut) === String(hashString(j)) ? repair(JSON.parse(j)) : null; } catch { return null; }
}
/** The last good save; the spare copy if the main one is damaged. */
export const load = (): Save => { try { const main = localStorage.getItem(KEY), s = unseal(main); if (s) { localStorage.setItem(KEY + ':spare', main!); return s; } return unseal(localStorage.getItem(KEY + ':spare')) ?? newSave(); } catch { return newSave(); } };
/** Writes the save and reads it back. True only if it is really there. */
export const store = (s: Save) => { try { const t = seal(s); localStorage.setItem(KEY, t); return localStorage.getItem(KEY) === t; } catch { return false; } };
const encode = (o: unknown) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = (t: string) => JSON.parse(decodeURIComponent(escape(atob(t.trim().replace(/-/g, '+').replace(/_/g, '/')))));
export const saveToCode = (s: Save) => 'FH7S.' + encode(s);
export const saveFromCode = (code: string): Save | null => { try { if (!code.trim().startsWith('FH7S.')) return null; const o = decode(code.trim().slice(5)); return o?.version === 1 ? repair(o) : null; } catch { return null; } };
/** A build sheet as text, to share or keep. */
export const buildToCode = (car: string, b: Build) => 'FH7B.' + encode([car, b]);
export const buildFromCode = (code: string): { car: string; build: Build } | null => { try { if (!code.trim().startsWith('FH7B.')) return null; const [car, b] = decode(code.trim().slice(5)); return typeof car === 'string' && b && typeof b === 'object' ? { car, build: { ...stockBuild(car), ...b } } : null; } catch { return null; } };
