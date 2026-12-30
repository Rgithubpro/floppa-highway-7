import type { Settings } from './types.ts';

export const DEFAULT_BINDINGS: Record<string, string[]> = {
  throttle: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], nitro: ['ShiftLeft', 'ShiftRight'], handbrake: ['Space'],
  camera: ['KeyC'], look: ['KeyB'], horn: ['KeyH'], restart: ['KeyR'], pause: ['Escape', 'KeyP'], mute: ['KeyM'], gearUp: ['KeyE'], gearDown: ['KeyQ'], photo: ['KeyF'], interact: ['KeyX', 'Enter'], map: ['KeyN'],
};
export const DEFAULT_SETTINGS: Settings = {
  quality: 'auto', renderScale: 1, units: 'mph', view: 'chase', mirrors: true,
  motionBlur: 0.7, shake: 0.7, fov: 0, bloom: true, dof: true, grain: true, showFps: false,
  weather: 'wet', festive: 'auto', time: 'night', regionTime: 'day', regionWeather: 'dry',
  abs: true, tcs: true, steerAssist: 1, autoGears: true, steerSpeed: 1,
  touch: 'arrows', touchSensitivity: 1, vibration: true,
  master: 0.9, engine: 0.9, effects: 0.9, ambience: 0.7, music: 0.45, muted: false,
  reducedMotion: false, colorSafe: false, bindings: DEFAULT_BINDINGS, wheelMap: null,
};
/** Christmas lights hang from December 1 to January 7 unless the player decides otherwise. */
export const isFestive = (s: Settings, now = new Date()) => s.festive === 'on' || (s.festive === 'auto' && (now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 7)));
