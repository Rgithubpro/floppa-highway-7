import type { Settings } from './types.ts';

export const DEFAULT_BINDINGS: Record<string, string[]> = {
  throttle: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], nitro: ['ShiftLeft', 'ShiftRight'], handbrake: ['Space'],
  camera: ['KeyC'], look: ['KeyB'], horn: ['KeyH'], restart: ['KeyR'], pause: ['Escape', 'KeyP'], mute: ['KeyM'], gearUp: ['KeyE', 'PageUp'], gearDown: ['KeyQ', 'PageDown'], photo: ['KeyF'], interact: ['KeyE', 'KeyX', 'Enter'], map: ['KeyN'],
};
export const DEFAULT_SETTINGS: Settings = {
  quality: 'auto', renderScale: 1, units: 'mph', view: 'chase', mirrors: true,
  motionBlur: 0.33, shake: 0.7, fov: 0, bloom: true, beams: true, dof: true, grain: true, showFps: false,
  weather: 'cycle', festive: 'auto', time: 'night', regionTime: 'day', regionWeather: 'dry',
  abs: true, tcs: true, steerAssist: 1, autoGears: true, steerSpeed: 1, turnIn: 0.3,
  touch: 'arrows', touchSensitivity: 1, vibration: true,
  master: 0.9, engine: 0.9, effects: 0.9, ambience: 0.7, music: 0.45, muted: false,
  reducedMotion: false, colorSafe: false, bindings: DEFAULT_BINDINGS, wheelMap: null,
};
/** Christmas lights hang from December 1 to January 7 unless the player decides otherwise. */
export const isFestive = (s: Settings, now = new Date()) => s.festive === 'on' || (s.festive === 'auto' && (now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 7)));

/** One press sets time of day and weather on every road. */
export const LOOKS: { id: string; name: string; line: string; set: Pick<Settings, 'time' | 'weather' | 'regionTime' | 'regionWeather'> }[] = [
  { id: 'nightwet', name: 'Night Wet', line: 'Neon and puddles', set: { time: 'night', weather: 'wet', regionTime: 'night', regionWeather: 'wet' } },
  { id: 'golden', name: 'Golden Hour', line: 'Low sun, long shadows', set: { time: 'sunset', weather: 'damp', regionTime: 'sunset', regionWeather: 'dry' } },
  { id: 'blue', name: 'Blue Hour', line: 'The city lights wake up', set: { time: 'dusk', weather: 'damp', regionTime: 'dusk', regionWeather: 'damp' } },
  { id: 'misty', name: 'Misty Morning', line: 'Soft light, clouds in the valley', set: { time: 'morning', weather: 'damp', regionTime: 'morning', regionWeather: 'damp' } },
  { id: 'clear', name: 'Clear Day', line: 'Blue sky, sharp shadows', set: { time: 'day', weather: 'dry', regionTime: 'day', regionWeather: 'dry' } },
];
export const lookOf = (s: Settings) => LOOKS.find(l => (Object.entries(l.set) as [keyof Settings, unknown][]).every(([k, v]) => s[k] === v))?.id ?? '';
