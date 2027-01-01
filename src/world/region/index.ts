// The region as one part of the world, and everything there is to do in it: cars for sale, hidden cars, photo spots, speed cameras, the hill climb.
import * as THREE from 'three/webgpu';
import { MPH, hash01 } from '../../core/math.ts';
import type { Build } from '../../core/types.ts';
import { CARS, carById, fullName, stockBuild } from '../../data/cars.ts';
import { PARTS, type PartKind } from '../../data/parts.ts';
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
import { type Place, STREET, TOWN, ground, onPad, pads, places, roads } from './net.ts';
import { steam } from '../steam.ts';
import { parked, streets } from './plan.ts';
import { buildSites, lampsOf } from './sites.ts';
import { roadMesh, roadside, slopesAbove } from './roads.ts';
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
const o = { x: 0, z: 0 }, PASS = roads.find(q => q.id === 'pass')!.route, SUMMIT = (() => { let s = 0, y = -99; for (let t = 0; t < PASS.length; t += 4) if (PASS.height(t) > y) { y = PASS.height(t); s = t; } return s; })();

/** A badge above a place, always facing you: a round picture, and for a car its name with the price, OWNED or LIMITED. */
function badge(kind: Place['kind'], name: string, price: string, limited: boolean) {
  const c = document.createElement('canvas'), wide = name ? 640 : 160; c.width = wide; c.height = 160; const g = c.getContext('2d')!, col = POI_COLORS[kind]; g.fillStyle = 'rgba(11,13,16,.88)'; g.beginPath(); g.roundRect(6, 14, wide - 12, 132, 34); g.fill(); g.lineWidth = 6; g.strokeStyle = limited ? '#ff5fa8' : col; g.stroke(); g.fillStyle = col; g.beginPath(); g.arc(80, 80, 44, 0, 7); g.fill(); g.fillStyle = '#0b0d10'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 italic 48px "Barlow Condensed", sans-serif'; g.fillText({ sale: 'CR', treasure: '?', photo: '◎', radar: '⚡', garage: '⌂', dealer: '★', sprint: '⚑' }[kind], 78, 84);
  if (name) { g.textAlign = 'left'; g.fillStyle = '#f3efe4'; g.font = '800 italic 56px "Barlow Condensed", sans-serif'; g.fillText(name, 142, 56, limited ? 330 : 470); g.fillStyle = price === 'OWNED' ? '#7dffb0' : '#ffb12e'; g.font = '800 46px "Barlow Condensed", sans-serif'; g.fillText(price, 142, 110, 470); if (limited) { g.fillStyle = '#ff5fa8'; g.beginPath(); g.roundRect(490, 32, 132, 46, 8); g.fill(); g.fillStyle = '#1a0510'; g.textAlign = 'center'; g.font = '800 italic 36px "Barlow Condensed", sans-serif'; g.fillText('LIMITED', 556, 57, 118); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.SpriteNodeMaterial({ map: t, transparent: true, depthWrite: false, fog: false }); m.mrtNode = noVelocity(); const s = new THREE.Sprite(m); s.userData.wide = wide / 160; s.renderOrder = 9; return s;
}
/** What the cars at a meet look like: nobody leaves theirs as it came. */
function tuned(look: number): { car: string; build: Build } {
  const all = CARS.filter(c => !c.limited), r = (k: number) => hash01(look, k, 77), car = all[Math.floor(r(1) * all.length)].id, of = <T,>(l: readonly T[], k: number) => l[Math.floor(r(k) * l.length)], id = (k: PartKind, n: number, skip: string[] = []) => of(PARTS[k].filter(p => p.id !== 'custom' && !skip.includes(p.id)), n).id;
  return { car, build: { ...stockBuild(car), paint: id('paint', 2), wheels: id('wheels', 3), spoiler: r(4) > 0.45 ? id('spoiler', 5) : 'none', underglow: r(6) > 0.6 ? id('underglow', 7) : 'none', rimColor: id('rimColor', 8), ride: 0.4 + r(9) * 0.6, stance: r(10) > 0.6 ? 0.8 : 0.2, tint: r(11), plate: of(['MEET 07', 'FLOPPA', 'NEKO 22', 'KARA 5', 'NO HESI', 'YORU 11', 'GRIPPA', 'KIT 101'], 12) } as Build };
}
/** Manholes near the crossings, and the vents of the bath house and the tea house. */
function vents(): [number, number, number, number, number][] { const { x0, z0, px, pz, nx, nz, half } = TOWN, out: [number, number, number, number, number][] = []; for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const r = hash01(i, j, 33); if (r > 0.55) out.push([x0 + i * px + (r > 0.78 ? 1.6 : -1.6), STREET + 0.1, z0 + j * pz + 13 + r * 20, 1.5 + r, i % 2]); else if (r < 0.3) out.push([x0 + i * px + half + 2.4, STREET + 0.3, z0 + j * pz + 26 + r * 40, 1.3, j % 2]); } return out; }
export function createRegion({ scene, engine, route }: WorldContext): WorldPart {
  const land = new Terrain(scene, engine.preset.details), flora = new Flora(scene, engine), tiles = new Tiles(route), group = new THREE.Group(), solid = solidMaterial(), facade = facadeMaterial(); let signs: THREE.Material; scene.add(group);
  const cars = new Map<string, { model: CarModel | null; car: string }>(), glow = new THREE.PointLight(0xffdcae, 0, 75, 1.25), badges = new Map<string, THREE.Sprite>(); let radarAt = '', radarBest = 0, busy = 0, tick = 0; scene.add(glow);
  const label = (p: Place) => { if (p.kind !== 'sale') return ['', '', '']; const o2 = store.saleAt(p.id); return [fullName(carById(o2.car)), store.owns(o2.car) ? 'OWNED' : `${o2.price.toLocaleString('en-US')} CR`, o2.limited ? 'x' : '']; };
  const pin = (p: Place) => { const l = label(p), key = l.join('|'), old = badges.get(p.id); if (old) { if (old.userData.key === key) return; (old.material as THREE.SpriteMaterial).map?.dispose(); old.material.dispose(); old.removeFromParent(); } const b = badge(p.kind, l[0], l[1], !!l[2]); b.userData.key = key; b.position.set(p.x, p.y + (p.kind === 'radar' ? 5 : p.kind === 'garage' || p.kind === 'dealer' ? 4.6 : p.kind === 'sale' ? 3.1 : 3.3), p.z); badges.set(p.id, b); group.add(b); }, pins = () => places.forEach(pin);
  /** Put a car down on whatever is below it: nose and sides follow the slope. */
  const stand = (key: string, car: string, build: Build, x: number, y: number, z: number, h: number, lights: boolean, steer: number) => { const slot = { model: null as CarModel | null, car }; cars.set(key, slot); busy++; void CarModel.load(car, build, false, 20).then(m => { busy--; if (cars.get(key) !== slot) { m.dispose(); return; } slot.model = m; const fx = Math.sin(h), fz = -Math.cos(h), at = (a: number, b: number) => ground(x + fx * a - fz * b, z + fz * a + fx * b, y + 1).y; m.group.position.set(x, at(0, 0), z); m.group.rotation.order = 'YXZ'; m.group.rotation.set(Math.atan((at(1.4, 0) - at(-1.4, 0)) / 2.8), -h, Math.atan((at(0, 0.8) - at(0, -0.8)) / 1.6)); m.update(0, { ...REST_POSE, headlights: lights, steer }); m.setView('chase'); group.add(m.group); }, () => { busy--; }); };
  const gone = (key: string) => { const c = cars.get(key); c?.model?.dispose(); c?.model?.group.removeFromParent(); cars.delete(key); };
  region.refresh = () => { const s = cars.get(region.near?.id ?? ''); if (region.near?.kind === 'treasure' && s?.model) { s.model.group.removeFromParent(); } };
  return {
    async load(progress) {
      signs = signMaterial(await loadAtlas()); await land.load(p => progress(p * 0.4)); group.add(roadMesh(route), townGround()); await new Promise(r => setTimeout(r)); slopesAbove.length = 0; roadside(tiles, route); land.patch(slopesAbove); progress(0.6); await new Promise(r => setTimeout(r)); townHouses(tiles); await new Promise(r => setTimeout(r)); townProps(tiles); group.add(signals(tiles), buildSites(tiles), steam(vents()));  tiles.finish(group, { solid, facade, sign: signs, small: solid }); progress(0.85); pins();
    },
    update(f) {
      uSignal.value = f.roam?.time ?? f.time; land.update(f); flora.update(f, !f.dt); tiles.update(f); region.near = null; let best = 1e9;
      for (const p of places) {
        const d = Math.hypot(p.x - f.x, p.z - f.z), b = badges.get(p.id)!, found = !!store.save.value.found[p.id], show = d < (p.kind === 'treasure' ? 70 : p.kind === 'radar' ? 160 : 420) && !(p.kind === 'treasure' && found) && f.view !== 'photo'; b.visible = show; if (show) { const k = Math.min(9, Math.max(0.95, d * 0.034)); b.scale.set(k * b.userData.wide, k, 1); (b.material as THREE.SpriteMaterial).opacity = Math.min(1, (420 - d) / 90); }
        const reach = p.kind === 'garage' || p.kind === 'dealer' ? 12 : p.kind === 'treasure' ? 13 : p.kind === 'radar' ? 0 : 16; if (d < reach && d < best && f.view !== 'menu' && !(p.kind === 'treasure' && found)) { best = d; region.near = p; }
        if (d < 24 && p.kind !== 'treasure' && p.kind !== 'radar' && f.roam && f.view !== 'menu' && f.view !== 'photo') store.discover(p.id, p.kind, p.name);
        if ((p.kind === 'sale' || p.kind === 'treasure') && d < 270 && !cars.has(p.id) && !busy && !(p.kind === 'treasure' && found)) { const id = p.kind === 'sale' ? store.saleAt(p.id).car : store.HIDDEN[p.id]; stand(p.id, id, stockBuild(id), p.x, p.y, p.z, p.heading, p.kind === 'sale', 0.35); } else if (d > 420) gone(p.id);
        // Speed cameras note the highest speed while you go by.
        if (p.kind === 'radar' && f.view !== 'menu') { const v = f.speed * MPH, inside = d < 26 && Math.abs(f.y - p.y) < 4; if (inside) { radarAt = p.id; radarBest = Math.max(radarBest, v); } else if (radarAt === p.id) { radarAt = ''; const mph = Math.round(radarBest); radarBest = 0; if (mph > 30) { if (!found) store.discover(p.id, p.kind, p.name); const r = store.record(p.id, mph); store.toast(`${p.name.toUpperCase()}: ${mph} MPH`, r.pay ? `New best. ${r.pay.toLocaleString('en-US')} CR` : `Your best is ${r.best} mph`, r.pay ? 'good' : 'info'); } } }
      }
      // The other cars at the meets arrive one at a time, so nothing stutters; weak computers see only a few.
      tick++; if (tick % 20 === 0) { for (let k = 0; k < parked.length; k++) { const q = parked[k], key = `park${k}`, d = Math.hypot(q.x - f.x, q.z - f.z); if (cars.has(key)) { if (d > 330) gone(key); } else if (d < 210 && !busy && Math.abs(q.y - f.y) < 90 && (engine.preset.details > 0.55 || k % 3 === 0)) { const t = tuned(q.look); stand(key, t.car, t.build, q.x, q.y, q.z, q.h, q.look % 4 === 0, (q.look % 3 - 1) * 0.5); } } if (f.view !== 'menu') places.forEach(p => { if (p.kind === 'sale' && Math.hypot(p.x - f.x, p.z - f.z) < 300) pin(p); }); }
      if (tick % 10 === 1) { let to: (typeof pads)[number] | null = null, near = 130; for (const p of pads) { const d = Math.hypot(p.x - f.x, p.z - f.z); if (d < near && Math.abs(p.y - f.y) < 25 && lampsOf(p).length) { near = d; to = p; } } if (to) { const y = onPad(to, 0, (to.b0 + to.b1) / 2, o); glow.position.set(o.x, y + 7.5, o.z); } glow.intensity = to ? 150 * Math.max(0, 1 - f.day * 1.2) * Math.min(1, (130 - near) / 40) : 0; }
      const N: Place | null = region.near, C = region.climb; region.prompt = !N ? '' : N.kind === 'sale' ? `Inspect ${fullName(carById(store.saleAt(N.id).car))}` : N.kind === 'treasure' ? 'Inspect this car' : N.kind === 'photo' ? 'Take a photo' : N.kind === 'garage' ? 'Open the garage' : N.kind === 'dealer' ? 'Visit the dealership' : 'Start the hill climb';
      if (C && f.roam) { C.t = f.roam.time - C.start; const pass = roads.find(q => q.id === 'pass')!.route; if (f.route !== pass && f.route !== route && C.t > 3 || C.t > 400 || C.t < 0) { region.climb = null; if (C.t > 3) store.toast('HILL CLIMB', 'You left the pass, so this one does not count'); } else if (f.route === pass && f.s > SUMMIT) { region.climb = null; const t = Math.round(C.t * 10) / 10, r = store.record('climb', t, true); store.toast(`SUMMIT IN ${t.toFixed(1)} S`, r.pay ? `New best. ${r.pay.toLocaleString('en-US')} CR` : `Your best is ${r.best.toFixed(1)} s`, r.pay ? 'good' : 'info'); } }
    },
    dispose() { for (const c of cars.values()) c.model?.dispose(); land.dispose(); flora.dispose(); tiles.dispose(); group.traverse(x => { if (x instanceof THREE.Mesh) x.geometry.dispose(); }); group.removeFromParent(); glow.removeFromParent(); region.near = null; region.prompt = ''; region.climb = null; },
  };
}
