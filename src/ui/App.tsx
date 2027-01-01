import { cover, failure, overlay, paused, screen } from '../game/api.ts';
import { Garage, Photo } from './garage.tsx';
import { Pass, Shop } from './shop.tsx';
import { Hud, Pause, Results } from './hud.tsx';
import { Toasts } from './kit.tsx';
import { useCalmTouch } from './touch.tsx';
import { Loading, Lobby, Maps, Menu, Missions, Modes, Overlays, Rankings } from './menus.tsx';

const SCREENS = { loading: Loading, menu: Menu, modes: Modes, maps: Maps, garage: Garage, shop: Shop, pass: Pass, missions: Missions, rankings: Rankings, lobby: Lobby, drive: Hud, photo: Photo, results: Results };
export function App() {
  useCalmTouch();
  if (failure.value) return <div class="loading"><h1>The game can’t start here</h1><p>It needs WebGPU or WebGL 2. Try the newest Chrome, Edge or Firefox, and switch on hardware acceleration.</p><p class="hint">{failure.value}</p><button type="button" class="btn go" onClick={() => location.reload()}>Try again</button></div>;
  if (cover.value) return <><Loading /><Toasts /></>;
  const S = SCREENS[screen.value]; return <><S />{screen.value === 'drive' && paused.value && overlay.value !== 'map' && overlay.value !== 'lot' && <Pause />}{overlay.value && <Overlays />}<Toasts /></>;
}
