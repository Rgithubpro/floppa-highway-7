// Keyboard, gamepad, steering wheel and touch, turned into one DriveInput.
import { clamp } from '../core/math.ts';
import type { DriveInput, Settings } from '../core/types.ts';

export type Action = 'throttle' | 'brake' | 'left' | 'right' | 'nitro' | 'handbrake' | 'camera' | 'look' | 'horn' | 'restart' | 'pause' | 'mute' | 'gearUp' | 'gearDown' | 'photo' | 'interact' | 'map';
const PAD_BUTTONS: Partial<Record<Action, number[]>> = { nitro: [0, 5], handbrake: [2], camera: [3, 8], pause: [9], horn: [10], look: [11], gearUp: [1], gearDown: [4], interact: [12], map: [13] };
/** The touch controls write here; see ui/touch.tsx. */
export const touch = { active: false, steer: 0, throttle: 0, brake: 0, nitro: false, handbrake: false };

export class InputManager {
  settings: () => Settings; private down = new Set<string>(); private was = new Set<Action>(); private presses = new Set<Action>(); device: 'keys' | 'pad' | 'wheel' | 'touch' = 'keys'; padName = '';
  constructor(settings: () => Settings) {
    this.settings = settings;
    window.addEventListener('keydown', e => { if (isTyping(e)) return; const all = this.actionsOf(e.code), a = all[0]; if (a && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (!e.repeat) { this.down.add(e.code); for (const x of all) this.presses.add(x); this.device = 'keys'; } });
    window.addEventListener('keyup', e => this.down.delete(e.code)); window.addEventListener('blur', () => this.down.clear());
  }
  /** One key may stand for two things that never happen together, such as E: gear up, and looking at what stands next to you. */
  private actionsOf(code: string) { return Object.entries(this.settings().bindings).filter(([, codes]) => codes.includes(code)).map(([a]) => a as Action); }
  private key(a: Action) { return (this.settings().bindings[a] ?? []).some(c => this.down.has(c)); }
  private pad(): Gamepad | null { try { for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && (p.mapping === 'standard' || p.id === this.settings().wheelMap?.id)) return p; } catch { /* blocked in some frames */ } return null; }
  /** Call once a frame, before pressed(). */
  poll() {
    const p = this.pad(), now = new Set<Action>(); if (p) { this.padName = p.id; for (const [a, list] of Object.entries(PAD_BUTTONS)) if (list!.some(i => p.buttons[i]?.pressed)) now.add(a as Action); for (const a of now) if (!this.was.has(a)) { this.presses.add(a); this.device = 'pad'; } }
    this.was = now;
  }
  /** True once for each press. */
  pressed(a: Action) { return this.presses.delete(a); }
  held(a: Action) { return this.key(a) || this.was.has(a); }
  flush() { this.presses.clear(); }
  drive(): DriveInput {
    const st = this.settings(), k = (a: Action) => (this.key(a) ? 1 : 0), out: DriveInput = { throttle: k('throttle'), brake: k('brake'), steer: k('right') - k('left'), nitro: this.key('nitro'), handbrake: this.key('handbrake') };
    const p = this.pad(), w = st.wheelMap;
    if (p && w && p.id === w.id) {
      const pedal = (axis: number, rest: number, full: number) => clamp(((p.axes[axis] ?? rest) - rest) / ((full - rest) || 1)), mid = (w.steerMin + w.steerMax) / 2, v = ((p.axes[w.steerAxis] ?? mid) - mid) / ((w.steerMax - w.steerMin) / 2 || 1);
      if (Math.abs(v) > 0.01) this.device = 'wheel'; out.steer = clamp(out.steer + v * 2.2 * st.steerSpeed, -1, 1); out.throttle = Math.max(out.throttle, pedal(w.gasAxis, w.gasRest, w.gasFull)); out.brake = Math.max(out.brake, pedal(w.brakeAxis, w.brakeRest, w.brakeFull)); out.nitro ||= !!p.buttons[w.nitroButton]?.pressed;
    } else if (p) {
      const x = p.axes[0] ?? 0, dead = 0.07, v = Math.abs(x) > dead ? Math.sign(x) * ((Math.abs(x) - dead) / (1 - dead)) ** 1.35 * st.steerSpeed : 0; if (v) this.device = 'pad';
      out.steer += v + (p.buttons[15]?.pressed ? 1 : 0) - (p.buttons[14]?.pressed ? 1 : 0); out.throttle = Math.max(out.throttle, p.buttons[7]?.value ?? 0); out.brake = Math.max(out.brake, p.buttons[6]?.value ?? 0); out.nitro ||= this.was.has('nitro'); out.handbrake ||= this.was.has('handbrake');
    }
    if (touch.active) { this.device = 'touch'; out.steer += touch.steer * st.touchSensitivity; out.throttle = Math.max(out.throttle, touch.throttle); out.brake = Math.max(out.brake, touch.brake); out.nitro ||= touch.nitro; out.handbrake ||= touch.handbrake; }
    out.steer = clamp(out.steer * (this.device === 'keys' ? st.steerSpeed : 1), -1, 1); return out;
  }
  rumble(strong: number, weak: number, ms: number) { if (!this.settings().vibration) return; const p = this.pad(); try { p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp(strong), weakMagnitude: clamp(weak) }); if (this.device === 'touch') navigator.vibrate?.(ms * Math.max(strong, weak)); } catch { /* not supported */ } }
}
const isTyping = (e: Event) => { const t = e.target as HTMLElement | null; return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
