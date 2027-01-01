import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { audio } from '../audio/audio.ts';
import { fmt } from '../core/math.ts';
import { game, overlay, screen, type Screen } from '../game/api.ts';
import { claimable, save, toasts } from '../meta/store.ts';
import { LOGO } from './logo.ts';

export const Mark = ({ size = 34 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"><path d={LOGO.ring} fill="none" stroke="var(--amber)" stroke-width="6" /><path d={LOGO.red} fill="none" stroke="var(--red)" stroke-width="6" /><path d={LOGO.road} fill="var(--ink)" /><path d={LOGO.dashes} fill="#0b0d10" /></svg>;
const PATHS: Record<string, string> = { coin: 'M12 2a10 10 0 100 20 10 10 0 000-20zm1 5v10h-2V9H9V7z', lock: 'M7 10V7a5 5 0 0110 0v3h2v12H5V10zm2 0h6V7a3 3 0 00-6 0z', close: 'M5 3l7 7 7-7 2 2-7 7 7 7-2 2-7-7-7 7-2-2 7-7-7-7z', back: 'M14 4l2 2-5 5h11v3H11l5 5-2 2-9-8z', check: 'M9 17l-5-5-2 2 7 7L22 7l-2-2z', camera: 'M8 5l2-2h4l2 2h5v15H3V5zm4 3a5 5 0 100 10 5 5 0 000-10z', top: 'M12 3l9 5-9 5-9-5zM3 12l9 5 9-5v3l-9 5-9-5z', seat: 'M7 3h6l2 10h4v8H7z', light: 'M12 2a7 7 0 00-4 13v3h8v-3a7 7 0 00-4-13zM9 20h6v2H9z', reset: 'M12 4V1L7 5l5 4V6a6 6 0 11-6 6H4a8 8 0 108-8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z', plus: 'M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z' };
export const Icon = ({ n }: { n: string }) => <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[n]} fill-rule="evenodd" /></svg>;
type BtnProps = { onClick: () => void; children: ComponentChildren; kind?: string; disabled?: boolean; label?: string; on?: boolean; sound?: Parameters<typeof audio.ui>[0] };
export const Btn = ({ onClick, children, kind = '', disabled, label, on, sound = 'click' }: BtnProps) => <button type="button" class={`btn ${kind} ${on ? 'on' : ''}`} disabled={disabled} aria-label={label} aria-pressed={on} onPointerEnter={() => !disabled && audio.ui('hover')} onClick={() => { audio.ui(sound); onClick(); }}>{children}</button>;
export const Cr = ({ v }: { v: number }) => <span class="cr">{fmt(v)}<i>CR</i></span>;
export const Coins = ({ v }: { v: number }) => <span class="coins"><Icon n="coin" />{fmt(v)}</span>;
export const Bar = ({ v, tone = '' }: { v: number; tone?: string }) => <div class={`bar ${tone}`}><i style={{ width: `${Math.min(100, v * 100)}%` }} /></div>;

/** Copies text, also on plain http addresses in the home network, where browsers have no clipboard for pages. */
export async function copyText(t: string) { if (navigator.clipboard) return navigator.clipboard.writeText(t); const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); if (!ok) throw new Error('This browser does not let the page copy'); }
const go = (s: Screen) => { if (s === 'menu') game.toMenu(); else if (s === 'garage' || s === 'shop' || s === 'pass') { game.preview(); screen.value = s; game.toGarage(); } else screen.value = s; };
export { go };
export function TopBar({ tabs, back }: { tabs: [Screen, string][]; back?: Screen }) {
  const s = save.value, c = claimable.value, dot: Partial<Record<Screen, number>> = { missions: c.missions, pass: c.pass };
  return <header class="top">
    {back ? <Btn kind="back" onClick={() => go(back)} sound="back"><Icon n="back" />Back</Btn> : <div class="logo"><Mark /><b>FLOPPA HIGHWAY <em>7</em></b></div>}
    <nav>{tabs.map(([id, name]) => <button type="button" key={id} class={screen.value === id ? 'on' : ''} onClick={() => { audio.ui('click'); go(id); }}>{name}{!!dot[id] && <sup>{dot[id]}</sup>}</button>)}</nav>
    <div class="purse"><span class="pill"><Coins v={s.coins} /><button type="button" aria-label="How to earn coins" onClick={() => { overlay.value = 'coins'; }}><Icon n="plus" /></button></span><span class="pill"><Cr v={s.credits} /></span><Btn kind="ghost" onClick={() => { overlay.value = 'profile'; }}>{s.signedIn ? `${s.driver} · ${s.level}` : 'Sign in'}</Btn>{!back && <Btn kind="ghost" onClick={() => { overlay.value = 'menu'; }}>Menu <kbd>Esc</kbd></Btn>}</div>
  </header>;
}
export const Dialog = ({ title, children, wide, onClose = () => { overlay.value = null; } }: { title: string; children: ComponentChildren; wide?: boolean; onClose?: () => void }) => {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.code === 'Escape') { e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true); }, []);
  return <div class="shade" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}><section class={`dialog ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}><h2>{title}</h2><Btn kind="x" label="Close" sound="back" onClick={onClose}><Icon n="close" /></Btn><div class="body">{children}</div></section></div>;
};
export const Toasts = () => <div class={`toasts ${screen.value === 'drive' ? 'drive' : ''}`} aria-live="polite">{toasts.value.map(t => <div key={t.id} class={t.tone}><b>{t.title}</b>{t.detail && <span>{t.detail}</span>}</div>)}</div>;
export const useKeys = (map: Record<string, () => void>) => useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.target as HTMLElement).tagName === 'INPUT' || overlay.value) return; const f = map[e.code]; if (f) { e.preventDefault(); f(); } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });
