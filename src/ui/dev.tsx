import { useEffect, useRef } from 'preact/hooks';
import { LOOKS, lookOf } from '../core/settings.ts';
import { game, hud, onFrame } from '../game/api.ts';
import { type DevAction, burst, dev, devMode } from '../game/dev.ts';
import { settings } from '../meta/store.ts';

/** Row of test switches with a small readout. Drawn only in test mode. */
export const DevBar = () => devMode.value ? <Bar /> : null;
function Bar() {
  const out = useRef<HTMLPreElement>(null), d = dev.value; useEffect(() => { let t = 0; return onFrame(dt => { if ((t += dt) < 0.12 && dt) return; t = 0; const i = game.info(); if (out.current) out.current.textContent = `${hud.fps.toFixed(0)} FPS  ${i.ms.toFixed(1)} ms  ${i.calls} calls  ${(i.triangles / 1e6).toFixed(2)} M triangles\nx ${hud.x.toFixed(0)}  z ${hud.z.toFixed(0)}  y ${i.y.toFixed(1)}  s ${hud.s.toFixed(0)}  ${hud.mph.toFixed(0)} mph  steps ${i.pieces}\nnitro ${burst.before.toFixed(0)} → ${burst.peak.toFixed(0)} → ${burst.after.toFixed(0)} mph, used ${(burst.used * 100).toFixed(0)}%`; }); }, []);
  const key = (n: number, a: DevAction, name: string, v: string) => <button type="button" data-tap onClick={() => game.dev(a)}><kbd>{n}</kbd>{name}<b>{v}</b></button>;
  return <div class="dev">{d.readout && <pre ref={out} />}<nav>{key(1, 'look', 'Look', LOOKS.find(l => l.id === lookOf(settings.value))?.name ?? 'Own mix')}{key(2, 'place', 'Go to', 'next')}{key(3, 'traffic', 'Traffic', `${Math.round(d.traffic * 100)}%`)}{key(4, 'nitro', 'Endless nitro', d.endless ? 'on' : 'off')}{key(5, 'limit', 'Tune', d.unlimited ? 'UNLIMITED' : 'STOCK TEST')}{key(6, 'fly', 'Free camera', d.fly ? 'on' : 'off')}{key(7, 'boxes', 'Hitboxes', d.boxes ? 'on' : 'off')}{key(8, 'readout', 'Numbers', d.readout ? 'on' : 'off')}</nav></div>;
}
