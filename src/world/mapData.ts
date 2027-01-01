// What the round map in the corner and the big map draw: roads as lines and places as dots, in world metres.
import type { MapId } from '../core/types.ts';
import { getRoute } from './route.ts';

/** What the player calls each road. */
export const MAP_NAMES: Record<MapId, string> = { loop: 'NIGHT LOOP', bay: 'BAYSIDE LINE', region: 'KITAMI REGION' };
export type RoadKind = 'highway' | 'ramp' | 'street' | 'touge' | 'ridge' | 'forest' | 'coast' | 'dirt';
export interface MapRoad { kind: RoadKind; name: string; pts: [number, number][] }
export type PoiKind = 'garage' | 'dealer' | 'sale' | 'treasure' | 'photo' | 'radar' | 'sprint';
export interface Poi { id: string; kind: PoiKind; name: string; x: number; z: number; heading: number }
export const POI_COLORS: Record<PoiKind, string> = { garage: '#5ec8ff', dealer: '#ffb12e', sale: '#7dffb0', treasure: '#c78bff', photo: '#ffffff', radar: '#ff6a8a', sprint: '#ffe08a' };
export const ROAD_COLORS: Record<RoadKind, string> = { highway: '#ffb12e', ramp: '#d99a35', street: '#e9e6dc', touge: '#8dd8ff', ridge: '#d9b8ff', forest: '#ffd36b', coast: '#7fe0c0', dirt: '#b98a5a' };
const extra: Partial<Record<MapId, { roads: MapRoad[]; pois: Poi[] }>> = {}, cache = new Map<MapId, { roads: MapRoad[]; pois: Poi[] }>();
export const addMapData = (id: MapId, roads: MapRoad[], pois: Poi[]) => { extra[id] = { roads, pois }; cache.delete(id); };
export function mapData(id: MapId) {
  let m = cache.get(id); if (!m) { const r = getRoute(id), pts: [number, number][] = [], o = { x: 0, z: 0 }; for (let s = 0; s <= r.length; s += 16) { r.place(s, 0, o); pts.push([o.x, o.z]); } cache.set(id, m = { roads: [{ kind: 'highway', name: r.name, pts }, ...(extra[id]?.roads ?? [])], pois: extra[id]?.pois ?? [] }); } return m;
}
