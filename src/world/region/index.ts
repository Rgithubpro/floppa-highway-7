// The region as one part of the world, and everything there is to do in it: cars for sale, hidden cars, photo spots, speed cameras, the hill climb.
import * as THREE from 'three/webgpu';
import { MPH } from '../../core/math.ts';
import { stockBuild } from '../../data/cars.ts';
import { emit } from '../../game/api.ts';
import { noVelocity } from '../../engine/engine.ts';
import * as store from '../../meta/store.ts';
import type { RoamSession } from '../../sim/roam.ts';
import { CarModel, REST_POSE } from '../../vehicles/carModel.ts';
import { facadeMaterial, signMaterial, solidMaterial } from '../kit.ts';
import { type MapRoad, POI_COLORS, addMapData } from '../mapData.ts';
import type { WorldContext, WorldPart } from '../part.ts';
import { loadAtlas } from '../structures/index.ts';
import { Flora } from './flora.ts';
import { type Place, ground, places, roads } from './net.ts';
import { streets } from './plan.ts';
import { roadMesh, roadside } from './roads.ts';
import { Terrain } from './terrain.ts';
import { Tiles } from './tiles.ts';
import { signals, townGround, townHouses, townProps, uSignal } from './town.ts';

const line = (r: { length: number; place(s: number, d: number, o: { x: number; z: number }): number }, step: number) => { const pts: [number, number][] = [], o = { x: 0, z: 0 }; for (let s = 0; s < r.length + step; s += step) { r.place(Math.min(s, r.length), 0, o); pts.push([o.x, o.z]); } return pts; };
addMapData('region', [...roads.map((r): MapRoad => ({ kind: r.kind, name: r.name, pts: line(r.route, 10) })), ...streets.map((r): MapRoad => ({ kind: 'street', name: 'KITAMI', pts: line(r, 200) }))], places.map(p => ({ id: p.id, kind: p.kind, name: p.name, x: p.x, z: p.z, heading: p.heading })));

/** What the game and the HUD need to know about the region. */
export const region = {
  near: null as Place | null, prompt: '', finds: -1, climb: null as { t: number; start: number } | null, refresh: () => {},
  startClimb(s: RoamSession) { const p = places.find(q => q.id === 'climb')!, r = roads.find(q => q.id === 'pass')!; r.route.place(p.s, -1.7, o); s.put(o.x, o.z, r.route.at(p.s).heading, r.route.height(p.s)); region.climb = { t: 0, start: s.time }; emit({ type: 'district', name: 'HILL CLIMB: TO THE SUMMIT', kind: 'surface' }); },
};
const o = { x: 0, z: 0 }, SUMMIT = 0.42;

/** A round badge with a picture and, for a car, its price. Drawn on a canvas, always facing you. */
function badge(kind: Place['kind'], text: string) {
  const c = document.createElement('canvas'), wide = text ? 512 : 160; c.width = wide; c.height = 160; const g = c.getContext('2d')!, col = POI_COLORS[kind]; g.fillStyle = 'rgba(11,13,16,.88)'; g.beginPath(); g.roundRect(6, 20, wide - 12, 120, 60); g.fill(); g.lineWidth = 7; g.strokeStyle = col; g.stroke(); g.fillStyle = col; g.beginPath(); g.arc(80, 80, 46, 0, 7); g.fill(); g.fillStyle = '#0b0d10'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 italic 50px "Barlow Condensed", sans-serif'; g.fillText({ sale: 'CR', treasure: '?', photo: '◎', radar: '⚡', garage: '⌂', dealer: '★', sprint: '⚑' }[kind], 78, 84); if (text) { g.fillStyle = '#f3efe4'; g.textAlign = 'left'; g.font = '800 italic 66px "Barlow Condensed", sans-serif'; g.fillText(text, 146, 84, 340); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.SpriteNodeMaterial({ map: t, transparent: true, depthWrite: false, fog: false }); m.mrtNode = noVelocity(); const s = new THREE.Sprite(m); s.userData.wide = wide / 160; s.renderOrder = 9; return s;
}

export function createRegion({ scene, engine, route }: WorldContext): WorldPart {
  const land = new Terrain(scene, engine.preset.details), flora = new Flora(scene, engine), tiles = new Tiles(route), group = new THREE.Group(), solid = solidMaterial(), facade = facadeMaterial(); let signs: THREE.Material; scene.add(group);
  const cars = new Map<string, { model: CarModel | null; car: string }>(), badges = new Map<string, THREE.Sprite>(); let radarAt = '', radarBest = 0;
  const label = (p: Place) => p.kind === 'sale' ? store.saleAt(p.id).price.toLocaleString('en-US') : ''; const pins = () => { for (const p of places) { if (badges.has(p.id)) continue; const b = badge(p.kind, label(p)); b.position.set(p.x, p.y + (p.kind === 'radar' ? 5 : p.kind === 'garage' || p.kind === 'dealer' ? 4.6 : 3.3), p.z); badges.set(p.id, b); group.add(b); } }; region.refresh = () => { const s = cars.get(region.near?.id ?? ''); if (region.near?.kind === 'treasure' && s?.model) { s.model.group.removeFromParent(); } };
  return {
    async load(progress) {
      signs = signMaterial(await loadAtlas()); await land.load(p => progress(p * 0.4)); group.add(roadMesh(route), townGround()); await new Promise(r => setTimeout(r)); roadside(tiles, route); progress(0.6); await new Promise(r => setTimeout(r)); townHouses(tiles); await new Promise(r => setTimeout(r)); townProps(tiles); group.add(signals(tiles)); tiles.finish(group, { solid, facade, sign: signs, small: solid }); progress(0.85); pins();
    },
    update(f) {
      uSignal.value = f.roam?.time ?? f.time; land.update(f); flora.update(f, !f.dt); tiles.update(f); region.near = null; let best = 1e9;
      for (const p of places) {
        const d = Math.hypot(p.x - f.x, p.z - f.z), b = badges.get(p.id)!, found = !!store.save.value.found[p.id], show = d < (p.kind === 'treasure' ? 70 : p.kind === 'radar' ? 160 : 420) && !(p.kind === 'treasure' && found) && f.view !== 'photo'; b.visible = show; if (show) { const k = Math.min(9, Math.max(0.95, d * 0.034)); b.scale.set(k * b.userData.wide, k, 1); (b.material as THREE.SpriteMaterial).opacity = Math.min(1, (420 - d) / 90); }
        const reach = p.kind === 'garage' || p.kind === 'dealer' ? 12 : p.kind === 'treasure' ? 13 : p.kind === 'radar' ? 0 : 16; if (d < reach && d < best && f.view !== 'menu' && !(p.kind === 'treasure' && found)) { best = d; region.near = p; }
        if (d < 24 && p.kind !== 'treasure' && p.kind !== 'radar' && f.roam && f.view !== 'menu' && f.view !== 'photo') store.discover(p.id, p.kind, p.name);
        if ((p.kind === 'sale' || p.kind === 'treasure') && d < 270 && !cars.has(p.id) && !(p.kind === 'treasure' && found)) { const slot = { model: null as CarModel | null, car: p.kind === 'sale' ? store.saleAt(p.id).car : store.HIDDEN[p.id] }; cars.set(p.id, slot); void CarModel.load(slot.car, stockBuild(slot.car)).then(m => { if (cars.get(p.id) !== slot) { m.dispose(); return; } slot.model = m; m.group.position.set(p.x, ground(p.x, p.z, p.y).y, p.z); m.group.rotation.y = -p.heading; m.update(0, { ...REST_POSE, headlights: p.kind === 'sale' }); m.setView('chase'); group.add(m.group); }); } else if (d > 420 && cars.has(p.id)) { cars.get(p.id)!.model?.dispose(); cars.get(p.id)!.model?.group.removeFromParent(); cars.delete(p.id); }
        // Speed cameras note the highest speed while you go by.
        if (p.kind === 'radar' && f.view !== 'menu') { const v = f.speed * MPH, inside = d < 26 && Math.abs(f.y - p.y) < 4; if (inside) { radarAt = p.id; radarBest = Math.max(radarBest, v); } else if (radarAt === p.id) { radarAt = ''; const mph = Math.round(radarBest); radarBest = 0; if (mph > 30) { if (!found) store.discover(p.id, p.kind, p.name); const r = store.record(p.id, mph); store.toast(`${p.name.toUpperCase()}: ${mph} MPH`, r.pay ? `New best. ${r.pay.toLocaleString('en-US')} CR` : `Your best is ${r.best} mph`, r.pay ? 'good' : 'info'); } } }
      }
      const N: Place | null = region.near, C = region.climb; region.prompt = !N ? '' : N.kind === 'sale' ? 'Look at this car' : N.kind === 'treasure' ? 'Take this car home' : N.kind === 'photo' ? 'Take a photo' : N.kind === 'garage' ? 'Open the garage' : N.kind === 'dealer' ? 'Visit the dealership' : 'Start the hill climb';
      if (C && f.roam) { C.t = f.roam.time - C.start; const pass = roads.find(q => q.id === 'pass')!.route; if (f.route !== pass && f.route !== route && C.t > 3 || C.t > 400 || C.t < 0) { region.climb = null; if (C.t > 3) store.toast('HILL CLIMB', 'You left the pass, so this one does not count'); } else if (f.route === pass && f.s > pass.length * SUMMIT) { region.climb = null; const t = Math.round(C.t * 10) / 10, r = store.record('climb', t, true); store.toast(`SUMMIT IN ${t.toFixed(1)} S`, r.pay ? `New best. ${r.pay.toLocaleString('en-US')} CR` : `Your best is ${r.best.toFixed(1)} s`, r.pay ? 'good' : 'info'); } }
    },
    dispose() { for (const c of cars.values()) c.model?.dispose(); land.dispose(); flora.dispose(); tiles.dispose(); group.traverse(x => { if (x instanceof THREE.Mesh) x.geometry.dispose(); }); group.removeFromParent(); region.near = null; region.prompt = ''; region.climb = null; },
  };
}
