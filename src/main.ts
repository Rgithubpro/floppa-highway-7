import { h, render } from 'preact';
import type { MapId, ModeId, ViewId, Weather } from './core/types.ts';
import { audio } from './audio/audio.ts';
import { failure, hud, screen, setGame } from './game/api.ts';
import { Game } from './game/game.ts';
import * as store from './meta/store.ts';
import { RoamSession } from './sim/roam.ts';
import { roads } from './world/region/net.ts';
import { App } from './ui/App.tsx';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/barlow-condensed/800-italic.css';
import './ui/style.css';

const q = new URLSearchParams(location.search);
const ui = document.getElementById('ui')!; ui.textContent = ''; render(h(App, {}), ui);
try {
  // Test switches, used by tools/shot.mjs. They never touch the player's save unless a drive is finished.
  if (q.has('test')) store.update(s => { s.settings.quality = (q.get('quality') as never) ?? 'high'; s.settings.weather = (q.get('weather') as Weather) ?? 'wet'; if (q.has('festive')) s.settings.festive = q.get('festive') as never; if (q.has('tod')) s.settings.regionTime = q.get('tod') as never; s.settings.regionWeather = (q.get('weather') as Weather) ?? 'dry'; if (q.has('time')) s.settings.time = q.get('time') as never; s.bay = true; s.map = (q.get('map') as MapId) ?? 'loop'; const car = q.get('car'); if (car) { s.cars[car] ??= { build: { ...s.cars.miraz.build }, upgrades: { engine: 0, turbo: 0, tires: 0, nitro: 0 }, metres: 0 }; s.current = car; } if (q.has('credits')) s.credits = +q.get('credits')!; if (q.has('coins')) s.coins = +q.get('coins')!; });
  const game = await Game.create(document.getElementById('view') as HTMLCanvasElement, { webgl: q.has('webgl') });
  setGame(game); Object.assign(window, { game, store, hud, screen, regionRoads: roads, audioLevel: () => audio.level() });
  if (q.has('go')) { // ?test&go=drive&view=chase&s=5000&d=0&speed=60&auto
    const go = q.get('go');
    if (go === 'drive') { await game.drive({ mode: (q.get('mode') as ModeId) ?? 'free', map: (q.get('map') as MapId) ?? 'loop', seed: +(q.get('seed') ?? 7) }); game.auto = q.has('auto'); const ses = game.session!; if (ses instanceof RoamSession) { const o = { x: 0, z: 0 }; if (q.has('road')) { const [id, share, dir] = q.get('road')!.split(':'), r = roads.find(p => p.id === id)!.route, u = +share * r.length, back = dir === '-1', h = r.place(u, back ? r.laneWidth / 2 : -r.laneWidth / 2, o); ses.put(o.x, o.z, back ? h + Math.PI : h, r.height(u)); } else if (q.has('at')) { const [x, z, h, y] = q.get('at')!.split(',').map(Number); ses.put(x, z, h * Math.PI / 180, y); } else if (q.has('s')) { const r = ses.route, h = r.place(+q.get('s')!, r.laneCenter(1), o); ses.put(o.x, o.z, h, 0); } } else if (q.has('s')) { const ds = +q.get('s')! - ses.car.s; ses.car.s += ds; ses.score.furthest = ses.car.s; for (const c of ses.cars) (c as { s: number }).s += ds; } if (q.has('d')) ses.car.d = +q.get('d')!; if (q.has('speed')) ses.car.speed = +q.get('speed')!; if (q.has('view')) game.view(q.get('view') as ViewId); }
    else if (go === 'garage' || go === 'shop' || go === 'pass') { screen.value = go; game.toGarage(); } else if (go !== 'menu') screen.value = go as never;
  }
  if (q.has('cam')) { const [s, d, y, yaw, pitch, fov] = q.get('cam')!.split(',').map(Number); game.debugCam = { s, d, y, yaw, pitch, fov }; }
  Object.assign(window, { ready: true });
} catch (e) { console.error(e); failure.value = e instanceof Error ? e.message : String(e); }
