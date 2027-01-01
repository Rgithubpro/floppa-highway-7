// Test mode: only with ?dev=1 in the address, or after Shift+F9. Nobody else ever sees the test car, and its drives never count for money, ranks or boards.
import { signal } from '@preact/signals';

const KEY = 'floppa-highway-7:dev', stored = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
export const DEV_CAR = 'dev00';
export const devMode = signal(typeof location !== 'undefined' && (new URLSearchParams(location.search).get('dev') === '1' || stored()));
export const dev = signal({ unlimited: true, endless: true, traffic: 1 as 0 | 0.7 | 1, boxes: false, fly: false, readout: true });
export const setDev = (x: Partial<typeof dev.value>) => { dev.value = { ...dev.value, ...x }; };
export const toggleDev = () => { devMode.value = !devMode.value; try { if (devMode.value) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* no storage */ } return devMode.value; };
/** The last nitro burst: speed just before, the highest during, and two seconds after. */
export const burst = { before: 0, peak: 0, after: 0, fuel: 0, used: 0, since: 0, on: false };
/** Follows the nitro of a car and writes each burst to the console in test mode. */
export function watchNitro(on: boolean, mph: number, fuel: number, dt: number) {
  const b = burst; if (on && !b.on) { b.on = true; b.before = b.peak = mph; b.fuel = fuel; b.since = 0; } else if (on) b.peak = Math.max(b.peak, mph); else if (b.on) { b.on = false; b.used = b.fuel - fuel; b.since = 0.001; }
  if (!on && b.since > 0 && (b.since += dt) > 2) { b.since = 0; b.after = mph; if (devMode.value) console.info(`nitro: ${b.before.toFixed(0)} mph before, ${b.peak.toFixed(0)} during (+${(b.peak - b.before).toFixed(0)}), ${b.after.toFixed(0)} two seconds after, ${(b.used * 100).toFixed(0)}% of the bottle`); }
}
export type DevAction = 'look' | 'place' | 'traffic' | 'nitro' | 'limit' | 'fly' | 'boxes' | 'readout';
export const DEV_KEYS: Record<string, DevAction> = { Digit1: 'look', Digit2: 'place', Digit3: 'traffic', Digit4: 'nitro', Digit5: 'limit', Digit6: 'fly', Digit7: 'boxes', Digit8: 'readout' };
