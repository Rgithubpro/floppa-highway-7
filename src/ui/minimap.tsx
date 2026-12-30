import { useEffect, useRef } from 'preact/hooks';
import { hud, onFrame } from '../game/api.ts';
import { POI_COLORS, ROAD_COLORS, mapData } from '../world/mapData.ts';

const paths = new Map<string, { path: Path2D; color: string; wide: number }[]>();
export function roadPaths(id: typeof hud.mapId) {
  const data = mapData(id), key = `${id}${data.roads.length}`; let p = paths.get(key);
  if (!p) paths.set(key, p = data.roads.map(r => { const path = new Path2D(); r.pts.forEach(([x, z], i) => (i ? path.lineTo(x, z) : path.moveTo(x, z))); return { path, color: ROAD_COLORS[r.kind], wide: r.kind === 'highway' ? 26 : r.kind === 'dirt' ? 7 : 12 }; })); return p;
}
/** The round map: turns with the car, shows roads, traffic and places nearby. */
export function MiniMap({ onClick }: { onClick?: () => void }) {
  const at = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = at.current!, g = c.getContext('2d')!; let skip = 0;
    return onFrame(() => {
      if (skip++ % 2) return; const size = c.clientWidth; if (!size) return; const px = Math.round(size * Math.min(2, devicePixelRatio)); if (c.width !== px) c.width = c.height = px;
      const R = px / 2, k = px / 200, zoom = R / (190 + Math.min(230, hud.mph * 1.5)), cy = R * 1.28, dot = (x: number, z: number, r: number, color: string, edge = false) => { const dx = x - hud.x, dz = z - hud.z, cs = Math.cos(-hud.heading), sn = Math.sin(-hud.heading); let u = R + (dx * cs - dz * sn) * zoom, v = cy + (dx * sn + dz * cs) * zoom; const l = Math.hypot(u - R, v - R), max = R - 13 * k; if (l > max) { if (!edge) return; u = R + (u - R) / l * max; v = R + (v - R) / l * max; } g.fillStyle = color; g.beginPath(); g.arc(u, v, r * k, 0, 7); g.fill(); if (r > 4) { g.lineWidth = 1.5 * k; g.strokeStyle = '#0b0d10'; g.stroke(); } };
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, px, px); g.save(); g.beginPath(); g.arc(R, R, R - 4 * k, 0, 7); g.fillStyle = 'rgba(9,12,15,.66)'; g.fill(); g.clip();
      g.translate(R, cy); g.rotate(-hud.heading); g.scale(zoom, zoom); g.translate(-hud.x, -hud.z); g.lineJoin = g.lineCap = 'round'; const roads = roadPaths(hud.mapId); for (const r of roads) { g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = r.wide + 5 / zoom * k; g.stroke(r.path); } for (const r of roads) { g.strokeStyle = r.color; g.lineWidth = Math.max(r.wide, 3 * k / zoom); g.stroke(r.path); }
      g.setTransform(1, 0, 0, 1, 0, 0); for (const [x, z] of hud.dots) dot(x, z, 2.4, 'rgba(255,255,255,.85)'); for (const o of hud.others) if (o.x !== undefined) dot(o.x, o.z!, 5, o.color, true); for (const p of mapData(hud.mapId).pois) if (p.kind !== 'treasure' || hud.seen.has(p.id)) { const near = Math.hypot(p.x - hud.x, p.z - hud.z); if (near < 1500) dot(p.x, p.z, 5.5, POI_COLORS[p.kind], near < 900); } g.restore();
      g.save(); g.translate(R, cy); g.fillStyle = '#ffb12e'; g.strokeStyle = '#0b0d10'; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(0, -11 * k); g.lineTo(8 * k, 9 * k); g.lineTo(0, 5 * k); g.lineTo(-8 * k, 9 * k); g.closePath(); g.stroke(); g.fill(); g.restore();
      g.lineWidth = 3 * k; g.strokeStyle = 'rgba(243,239,228,.55)'; g.beginPath(); g.arc(R, R, R - 3 * k, 0, 7); g.stroke(); const a = -hud.heading - Math.PI / 2, nx = R + Math.cos(a) * (R - 11 * k), ny = R + Math.sin(a) * (R - 11 * k); g.fillStyle = '#0b0d10'; g.beginPath(); g.arc(nx, ny, 9 * k, 0, 7); g.fill(); g.fillStyle = '#f3efe4'; g.font = `700 ${13 * k}px "Barlow Condensed"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', nx, ny + 0.5 * k);
    });
  }, []);
  return <canvas class="minimap" ref={at} onClick={onClick} aria-label="Map of the roads around you" />;
}
