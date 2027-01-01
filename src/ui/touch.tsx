// On-screen controls for phones and tablets: dark glass buttons with line icons. Every finger is followed on its own, so steering, gas and nitro work together.
import { useEffect, useRef } from 'preact/hooks';
import { game, overlay, paused, screen } from '../game/api.ts';
import { touch } from '../game/input.ts';
import { settings } from '../meta/store.ts';

const LINES: Record<string, string> = {
  left: 'M15 4 7 12l8 8', right: 'M9 4l8 8-8 8',
  gas: 'M8.500 3.500h6l2 13.500h-7zM9.500 7.500h5.300M9.900 11h5.400M6.500 20.500h12', brake: 'M5.500 6.500h13l-1.500 9h-10zM9 9.500v3M12 9.500v3M15 9.500v3M4.500 20h15',
  nitro: 'M13.500 2.500 5.500 13.500h5l-1 8 9-11.500h-5.500z', handbrake: 'M12 7.500v5.500M12 16v.6M12 4.500a7.500 7.500 0 1 0 0 15 7.500 7.500 0 0 0 0-15zM3.800 5.500a10.500 10.500 0 0 0 0 13M20.200 5.500a10.500 10.500 0 0 1 0 13',
  camera: 'M3.500 7.500h4l1.500-2.500h6l1.500 2.500h4v11.500h-17zM12 9.800a3.300 3.300 0 1 0 0 6.600 3.300 3.300 0 0 0 0-6.600z', horn: 'M4 9.500h4l7-4v13l-7-4H4zM18 9a4.500 4.500 0 0 1 0 6',
};
const Line = ({ n }: { n: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={LINES[n]} fill="none" stroke="currentColor" stroke-width="1.700" stroke-linejoin="round" stroke-linecap="round" /></svg>;

/** One button that is held down. Lets go when the finger lifts, slides away from the screen or the page loses the touch. */
function Hold({ n, cls, label, on }: { n: string; cls: string; label: string; on: (down: boolean) => void }) {
  const ref = useRef<HTMLButtonElement>(null), finger = useRef(-1);
  useEffect(() => { const off = () => { if (finger.current === -1) return; finger.current = -1; ref.current?.classList.remove('down'); on(false); }; window.addEventListener('blur', off); document.addEventListener('visibilitychange', off); return () => { off(); window.removeEventListener('blur', off); document.removeEventListener('visibilitychange', off); }; }, []);
  const up = (e: PointerEvent) => { if (e.pointerId !== finger.current) return; finger.current = -1; ref.current?.classList.remove('down'); on(false); };
  return <button type="button" ref={ref} class={`t ${cls}`} aria-label={label} onPointerDown={e => { e.preventDefault(); if (finger.current !== -1) return; finger.current = e.pointerId; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the finger is gone already */ } e.currentTarget.classList.add('down'); on(true); }} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onContextMenu={e => e.preventDefault()}><Line n={n} /></button>;
}
/** While driving, a touch is only ever a control: no zoom, no scrolling, no selecting, no magnifier. */
export function useCalmTouch() {
  useEffect(() => {
    const driving = () => screen.value === 'drive' && !paused.value && !overlay.value, free = (e: Event) => !!(e.target as HTMLElement | null)?.closest?.('[data-tap], .shade, .dialog, .bigmap, .lot, input, textarea'), stop = (e: Event) => { if (driving() && !free(e) && e.cancelable) e.preventDefault(); }, zoom = (e: Event) => { if (e.cancelable) e.preventDefault(); }, menu = (e: Event) => { if (driving() || (e.target as HTMLElement | null)?.tagName === 'CANVAS') e.preventDefault(); };
    for (const t of ['touchstart', 'touchmove', 'touchend'] as const) document.addEventListener(t, stop, { passive: false }); for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(t, zoom, { passive: false }); document.addEventListener('contextmenu', menu); document.addEventListener('selectstart', menu);
    return () => { for (const t of ['touchstart', 'touchmove', 'touchend'] as const) document.removeEventListener(t, stop); for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.removeEventListener(t, zoom); document.removeEventListener('contextmenu', menu); document.removeEventListener('selectstart', menu); };
  }, []);
}
export function Touch() {
  const st = settings.value, zone = useRef<{ id: number; x: number } | null>(null), side = useRef({ l: 0, r: 0 }), rim = useRef<HTMLDivElement>(null), steer = () => { touch.steer = side.current.r - side.current.l; };
  useEffect(() => {
    touch.active = true; const tilt = (e: DeviceOrientationEvent) => { if (settings.value.touch !== 'tilt') return; const turned = window.screen.orientation?.angle ?? 0, g = turned === 270 ? -(e.beta ?? 0) : turned === 90 ? (e.beta ?? 0) : (e.gamma ?? 0), v = Math.abs(g) < 1.5 ? 0 : g - Math.sign(g) * 1.5; touch.steer = Math.max(-1, Math.min(1, v / 20)); };
    window.addEventListener('deviceorientation', tilt); return () => { touch.active = false; Object.assign(touch, { steer: 0, throttle: 0, brake: 0, nitro: false, handbrake: false }); window.removeEventListener('deviceorientation', tilt); };
  }, []);
  const turn = (v: number) => { touch.steer = v; if (rim.current) rim.current.style.transform = `rotate(${v * 80}deg)`; }, end = (e: PointerEvent) => { if (zone.current?.id === e.pointerId) { zone.current = null; turn(0); } };
  return <div class="touch">
    {st.touch === 'arrows' && <><Hold n="left" cls="l" label="Steer left" on={d => { side.current.l = d ? 1 : 0; steer(); }} /><Hold n="right" cls="r" label="Steer right" on={d => { side.current.r = d ? 1 : 0; steer(); }} /></>}
    {st.touch === 'wheel' && <div class="pad" onPointerDown={e => { e.preventDefault(); zone.current = { id: e.pointerId, x: e.clientX }; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={e => { if (zone.current?.id === e.pointerId) turn(Math.max(-1, Math.min(1, (e.clientX - zone.current.x) / 70))); }} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}><div class="rim" ref={rim}><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 5a27 27 0 1 0 0 54 27 27 0 0 0 0-54zM32 27a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM26 32H5M38 32h21M32 38v21" fill="none" stroke="currentColor" stroke-width="3" /></svg></div></div>}
    <Hold n="gas" cls="gas" label="Accelerate" on={d => { touch.throttle = d ? 1 : 0; }} /><Hold n="brake" cls="brk" label="Brake" on={d => { touch.brake = d ? 1 : 0; }} /><Hold n="nitro" cls="nos" label="Nitro" on={d => { touch.nitro = d; }} /><Hold n="handbrake" cls="hand" label="Handbrake" on={d => { touch.handbrake = d; }} />
    <button type="button" class="t cam" data-tap aria-label="Change camera" onClick={() => game.view()}><Line n="camera" /></button>
  </div>;
}
