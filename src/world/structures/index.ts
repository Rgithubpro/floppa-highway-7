// Everything that belongs to the road itself: barriers, lamps with their light cones, gantries, tunnels, the trench and the bridge.
import * as THREE from 'three/webgpu';
import { abs, attribute, positionViewDirection, normalView, uv } from 'three/tsl';
import { hash01 } from '../../core/math.ts';
import { DETAIL_LAYER } from '../../engine/frame.ts';
import { LAMP_COLORS, TUNNEL_COLOR, TUNNEL_LIGHT_LENGTH, TUNNEL_LIGHT_STEP, TUNNEL_LIGHT_Y, field } from '../../engine/lightField.ts';
import { uBeams, uDay } from '../../engine/uniforms.ts';
import { noVelocity } from '../../engine/engine.ts';
import type { Section } from '../../core/types.ts';
import { Builder, Chunks, M, type Mat, signMaterial, solidMaterial } from '../kit.ts';
import type { WorldContext, WorldPart } from '../part.ts';
import { grove } from '../region/flora.ts';
import SIGNS from '../signs.json';

export const signRect = (n: string) => (SIGNS as unknown as Record<string, [number, number, number, number, number]>)[n];
let atlas: THREE.Texture | null = null;
export async function loadAtlas() { if (!atlas) { const t = atlas = await new THREE.TextureLoader().loadAsync('./textures/signs.webp'); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; } return atlas; }
/** A sign board facing traffic (towards smaller s), centred at d, y. */
export function board(b: Builder, name: string, s: number, d: number, y: number, h: number, bright: number, turn = 0) { const r = signRect(name), w = h * r[4], a = Math.sin(turn) * w / 2, c = Math.cos(turn) * w / 2; b.quad(b.at(s - a, d - c, y - h / 2), b.at(s + a, d + c, y - h / 2), b.at(s + a, d + c, y + h / 2), b.at(s - a, d - c, y + h / 2), M.white, [r[0], r[1], r[2], r[3]], [bright, 0, 0, 0]); }

export function createStructures({ scene, route, engine }: WorldContext): WorldPart {
  const { wall: W, edge: E, median, oncoming: O } = route, far = O + W, mid = W + median / 2, tunnelY = 6.4; let chunks: Chunks, hedge: THREE.Group | null = null; const ivy: { x: number; y: number; z: number; h: number; kind: number }[] = [], leafy = { x: 0, z: 0 };
  const cone = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }); cone.colorNode = ((attribute('tone', 'vec3') as any).mul((uv() as any).y.pow(2.2)).mul(abs((normalView as any).dot(positionViewDirection)).pow(1.5)).mul(0.055).mul(field.power).mul((uDay as any).oneMinus()) as any).mul(uBeams); cone.mrtNode = noVelocity();
  const build = (i: number, s0: number, s1: number): [Builder, THREE.Material, number?][] => {
    const b = new Builder(route), detail = new Builder(route), sign = new Builder(route, true), beam = new Builder(route, true), secs = route.sections.map(x => ({ x, a: Math.max(s0, x.from), z: Math.min(s1, x.to) })).filter(r => r.z > r.a);
    // Where a slip road leaves, the left barrier has a gap.
    const shut = (a: number, z: number) => { let list = [[a, z]]; for (const e of route.exits) list = list.flatMap(([p, q]) => [[p, Math.min(q, e.from)], [Math.max(p, e.to), q]].filter(([v, w]) => w > v + 0.01)); return list; };
    for (const { x, a, z } of secs) { const A = a, Z = z;
      const open = x.kind !== 'tunnel';
      if (open) {
        // Median: two safety shapes back to back with an anti-glare fence.
        b.sweep([[W, 0], [W + 0.16, 0.28], [W + 0.4, 0.95], [W + median - 0.4, 0.95], [W + median - 0.16, 0.28], [W + median, 0]], a, z, M.concrete);
        for (let s = Math.ceil(a / 4) * 4; s < z; s += 4) detail.box(s, mid, 0.95, 1.5, 0.28, 0.05, M.green);
        for (const [side, at] of [[-1, -W], [1, far]] as const) for (const [a, z] of side < 0 ? shut(A, Z) : [[A, Z]]) {
          if (x.kind === 'surface') { b.sweep([[at, 0], [at, 0.16], [at + side * 0.5, 0.16], [at + side * 3.5, 0.05]], a, z, M.concrete); b.sweep([[at + side * 0.25, 0.45], [at + side * 0.18, 0.56], [at + side * 0.25, 0.67], [at + side * 0.18, 0.78]], a, z, M.steel); for (let s = Math.ceil(a / 4) * 4; s < z; s += 4) b.box(s, at + side * 0.3, 0, 0.75, 0.1, 0.1, M.steel); }
          else if (x.kind === 'trench') { b.sweep([[at, 0], [at + side * 0.12, 0.5], [at + side * 0.2, 0.55], [at + side * 1.0, 7.2], [at + side * 0.8, 7.2], [at + side * 0.8, 7.6], [at + side * 2.2, 7.6], [at + side * 14, 7.6]], a, z, M.stone); for (let s = Math.ceil(a / 8) * 8; s < z; s += 8) { b.box(s, at + side * 0.52, 0.2, 7.1, 0.5, 0.5, M.dark); const h = hash01(s, side, 4); if (h > 0.35) for (let k = 0; k < 3; k++) { const size = 1.9 + h * 1.5; route.place(s + 4 + k, at + side * 0.75, leafy); ivy.push({ x: leafy.x, y: 7.3 - h * k * 1.3 - size / 2, z: leafy.z, h: size, kind: 5 }); } } b.sweep([[at + side * 1.6, 7.6], [at + side * 1.6, 8.6]], a, z, M.paintSteel); }
          else {
            b.sweep([[at, 0], [at + side * 0.14, 0.28], [at + side * 0.3, 0.95], [at + side * 0.62, 0.95], [at + side * 0.62, -1.9], [at + side * 0.1, -2.4]], a, z, M.concrete);
            if (x.kind === 'bridge') { b.sweep([[at + side * 0.42, 1.55], [at + side * 0.5, 1.55]], a, z, M.steel); b.sweep([[at + side * 0.46, 1.5], [at + side * 0.46, 1.6]], a, z, M.steel); b.sweep([[at + side * 0.46, 1.2], [at + side * 0.46, 1.26]], a, z, M.steel); }
            else if (x.city === 'lowrise' || x.city === 'neon' && hash01(i, side) > 0.5) { b.sweep([[at + side * 0.46, 0.95], [at + side * 0.46, 2.1]], a, z, M.panel, 5); b.sweep([[at + side * 0.4, 3.35], [at + side * 0.52, 3.35], [at + side * 0.52, 3.25]], a, z, M.steel); for (let s = Math.ceil(a / 4) * 4; s < z; s += 4) detail.box(s, at + side * 0.46, 0.95, 3.35, 0.14, 0.12, M.steel); }
            else { b.sweep([[at + side * 0.4, 1.22], [at + side * 0.52, 1.28], [at + side * 0.4, 1.34]], a, z, M.steel); for (let s = Math.ceil(a / 4) * 4; s < z; s += 4) detail.box(s, at + side * 0.46, 0.95, 1.3, 0.08, 0.08, M.steel); }
          }
          for (let s = Math.ceil(a / 10) * 10; s < z; s += 10) detail.box(s, at - side * -0.1, 0.62, 0.74, 0.05, 0.11, M.orange);
        }
        lamps(b, beam, x, a, z);
      } else tunnel(b, detail, sign, x, a, z);
      if (x.kind === 'bridge') bridge(b, x, a, z);
      if (x.kind === 'trench') for (let s = Math.ceil((a - x.from) / 230) * 230 + x.from + 90; s < z; s += 230) { b.box(s, mid, 6.1, 7.4, far + W + 6, 9, M.concrete); for (const e of [-4.3, 4.3]) b.box(s + e, mid, 7.4, 8.4, far + W + 6, 0.2, M.paintSteel); for (const e of [-3, 0, 3]) b.box(s + e, mid, 5.7, 6.1, far + W, 0.7, M.dark); }
    }
    // Gantries with route signs, and a message board now and then.
    for (let s = Math.ceil(s0 / 100) * 100; s < s1; s += 100) {
      const n = Math.round(s / 100), sec = route.sectionAt(s); if (sec.kind === 'tunnel' || n % 6 !== 2 && n % 9 !== 5 || sec.to - s < 60 || s - sec.from < 30) continue; const g = s + 10, top = 8.2; for (const y of [top - 0.6, top + 0.6]) for (const o of [-0.35, 0.35]) b.bar([g + o, -W - 1, y], [g + o, W + median / 2, y], 0.09, M.paintSteel, 4);
      for (let d = -W - 1; d < W; d += 1.6) { b.bar([g, d, top - 0.6], [g, d + 0.8, top + 0.6], 0.05, M.paintSteel, 3); b.bar([g, d + 0.8, top + 0.6], [g, d + 1.6, top - 0.6], 0.05, M.paintSteel, 3); } for (const d of [-W - 0.8, mid]) b.box(g, d, 0, top + 0.8, 0.45, 0.45, M.paintSteel);
      if (n % 9 === 5) { b.box(g - 0.5, 0, top - 1.05, top + 1.05, 8.6, 0.35, M.black); board(sign, 'vms' + (n % 2 + 1), g - 0.7, 0, top, 1.9, 3.2); } else { const k = 'route' + (route.id === 'bay' ? 4 : n % 3 + 1); board(sign, k, g - 0.45, -E * 0.45, top, 3.3, 0.55); board(sign, 'route' + (n % 4 + 1), g - 0.45, E * 0.48, top, 3.3, 0.55); b.box(g - 0.3, -E * 0.45, top - 1.65, top + 1.65, 5.7, 0.08, M.steel); b.box(g - 0.3, E * 0.48, top - 1.65, top + 1.65, 5.7, 0.08, M.steel); }
    }
    for (let s = Math.ceil(s0 / 60) * 60 + 5; s < s1; s += 60) { const k = route.curvature(s + 20), sec = route.sectionAt(s); if (sec.kind === 'tunnel' || route.open(s)) continue; if (Math.abs(k) > 0.0009) board(sign, 'chevron', s, k > 0 ? -W - 0.35 : W + 0.6, 1.75, 0.9 * (k > 0 ? 1 : -1) || 0.9, 0.35); else if (s % 480 < 60) board(sign, 'speed', s, -W - 0.4, 3.1, 1.1, 0.4); }
    return [[b, solid], [detail, solid, DETAIL_LAYER], [sign, signs], [beam, cone, DETAIL_LAYER]];
  };
  function lamps(b: Builder, beam: Builder, x: Section, a: number, z: number) {
    const col = LAMP_COLORS[x.lamp], head: Mat = [col.getHex(), 0.4, 0, 24], H = route.lampHeight, glow = (s: number, d: number) => { const n = 10; for (let k = 0; k < n; k++) { const p = (r: number, y: number, t: number) => beam.at(s + Math.cos(t / n * Math.PI * 2) * r * 1.3, d + Math.sin(t / n * Math.PI * 2) * r, y); beam.quad(p(5.2, 0.4, k), p(5.2, 0.4, k + 1), p(0.35, H - 0.1, k + 1), p(0.35, H - 0.1, k), head, [0, 0, 1, 1]); } };
    const one = (s: number, post: number, d: number) => { const side = Math.sign(d - post); b.bar([s, post, H - 0.9], [s, post + side * 0.9, H + 0.1], 0.07, M.paintSteel, 5); b.bar([s, post + side * 0.9, H + 0.1], [s, d - side * 0.4, H + 0.12], 0.06, M.paintSteel, 5); b.box(s, d, H + 0.02, H + 0.2, 0.42, 1.15, M.paintSteel); b.quad(b.at(s - 0.5, d - 0.17, H), b.at(s + 0.5, d - 0.17, H), b.at(s + 0.5, d + 0.17, H), b.at(s - 0.5, d + 0.17, H), head); glow(s, d); };
    for (let s = Math.ceil(a / 40) * 40; s < z; s += 40) for (const [post, d] of [[-W - 0.35, -W + 1.9], [far + 0.35, far - 1.9]]) { if (post < 0 && route.open(s)) continue; b.bar([s, post, 0.9], [s, post, H - 0.9], 0.09, M.paintSteel, 6); one(s, post, d); }
    for (let s = Math.ceil((a - 20) / 40) * 40 + 20; s < z; s += 40) { b.bar([s, mid, 0.9], [s, mid, H - 0.9], 0.11, M.paintSteel, 6); one(s, mid, mid - 2.1); one(s, mid, mid + 2.1); }
  }
  function tunnel(b: Builder, detail: Builder, sign: Builder, x: Section, a: number, z: number) {
    const white = x.name.startsWith('SEABED'), tile = white ? M.panel : M.tile, light: Mat = [TUNNEL_COLOR.getHex(), 0.4, 0, 15], strip: Mat = white ? [0x3a7dff, 0.4, 0, 2.4] : [0xffb46a, 0.4, 0, 1.2], T = tunnelY;
    for (const c of [0, O]) {
      for (const k of [-1, 1]) { b.sweep([[c + k * W, 0], [c + k * (W - 0.12), 0.35], [c + k * (W + 0.02), 0.9]], a, z, M.concrete); b.sweep([[c + k * (W + 0.02), 0.9], [c + k * (W + 0.02), 3.6]], a, z, tile, 5); b.sweep([[c + k * W, 3.6], [c + k * W, 3.72]], a, z, strip); b.sweep([[c + k * (W + 0.02), 3.72], [c + k * (W - 0.25), 5.2], [c + k * (W - 1.0), 6.1], [c + k * (W - 2.2), T], [c, T + 0.1]], a, z, M.dark); for (let s = Math.ceil(a / 5) * 5; s < z; s += 5) detail.box(s, c + k * (W - 0.0), 0.9, 3.6, 0.03, 0.05, M.dark); b.bar([a, c + k * (W - 0.5), 5.0], [z, c + k * (W - 0.5), 5.0], 0.09, M.steel, 5); }
      for (let s = Math.ceil(a / TUNNEL_LIGHT_STEP) * TUNNEL_LIGHT_STEP; s < z; s += TUNNEL_LIGHT_STEP) for (const k of [-1, 1]) { const d = c + k * E * 0.58, h = TUNNEL_LIGHT_LENGTH / 2; b.box(s, d, TUNNEL_LIGHT_Y + 0.02, TUNNEL_LIGHT_Y + 0.2, 0.42, TUNNEL_LIGHT_LENGTH + 0.2, M.steel); b.quad(b.at(s - h, d - 0.16, TUNNEL_LIGHT_Y), b.at(s + h, d - 0.16, TUNNEL_LIGHT_Y), b.at(s + h, d + 0.16, TUNNEL_LIGHT_Y), b.at(s - h, d + 0.16, TUNNEL_LIGHT_Y), light); }
      for (let s = Math.ceil(a / 120) * 120; s < z; s += 120) for (const k of [-0.28, 0.28]) { const n = 12, R = 0.55, y = T - 0.75; for (let q = 0; q < n; q++) { const p = (e: number, r: number, t: number) => b.at(s + e, c + k * E + Math.cos(t / n * 6.2832) * r, y + Math.sin(t / n * 6.2832) * r); b.quad(p(-1.8, R, q), p(1.8, R, q), p(1.8, R, q + 1), p(-1.8, R, q + 1), M.steel); b.quad(p(-1.8, R, q), p(-1.8, R, q + 1), p(-1.6, 0.1, q + 1), p(-1.6, 0.1, q), M.black); } b.box(s, c + k * E, y + 0.5, T + 0.1, 0.1, 0.1, M.steel); }
    }
    for (let s = Math.ceil(a / 50) * 50; s < z; s += 50) { board(sign, s % 100 ? 'exit' : 'sos', s, -W + 0.5, 2.9, s % 100 ? 0.7 : 1.3, 3); if (!(s % 100)) b.box(s + 2, -W - 0.05, 0.9, 2.9, 0.3, 1.4, M.glassy); }
    // Portals: a thick concrete frame with a lit name board.
    for (const [s, dir] of [[x.from, 1], [x.to, -1]] as const) if (s >= a - 1 && s <= z + 1) { const e = s - dir * 0.6; b.box(e, mid, T + 0.1, T + 4.6, far + W + 24, 1.6, M.concrete); for (const d of [-W - 6, far + 6]) b.box(e, d, -9, T + 0.1, 12, 1.6, M.concrete); b.box(e, mid, 0, T + 0.1, median, 1.6, M.concrete); b.box(e - dir * 0.9, mid, T + 4.4, T + 4.9, far + W + 24, 0.4, M.dark); }
  }
  function bridge(b: Builder, x: Section, a: number, z: number) {
    const len = x.to - x.from, T = [x.from + len * 0.25, x.from + len * 0.75], top = 82, low = 4, span = T[1] - T[0], y = (s: number) => { const u = s < T[0] ? (s - x.from) / (T[0] - x.from) : s > T[1] ? (x.to - s) / (x.to - T[1]) : -1; if (u >= 0) return low + (top - low) * u * u; const k = (s - T[0]) / span * 2 - 1; return low + 4 + (top - low - 4) * k * k; }, bulb: Mat = [0xcfe4ff, 0.4, 0, 9];
    for (const d of [-W - 1.3, far + 1.3]) { for (let s = a; s < z - 0.1; s += 10) { b.bar([s, d, y(s)], [Math.min(z, s + 10), d, y(Math.min(z, s + 10))], 0.34, M.steel, 6); b.box(s, d, y(s) + 0.4, y(s) + 0.75, 0.3, 0.3, bulb); if (y(s) > 6) b.bar([s, d, 0.2], [s, d, y(s)], 0.05, M.steel, 3); } b.sweep([[d, 0.1], [d + Math.sign(d) * 0.6, 0.1], [d + Math.sign(d) * 0.6, -3.2], [d, -3.2]], a, z, M.paintSteel); }
    for (const t of T) if (t >= a && t < z) { const up: Mat = [0x9fb2c4, 0.5, 0.2, 0.16]; for (const d of [-W - 1.9, far + 1.9]) { b.box(t, d, -12, top + 3, 3.0, 5, up); b.box(t, d, top + 3, top + 4.2, 1, 1, M.beacon); } for (const h of [16, 40, 62, top]) { b.box(t, mid, h, h + 3.2, far + W + 3, 3.4, up); b.box(t - 1.75, mid, h + 0.2, h + 0.5, far + W, 0.1, bulb); } }
  }
  const solid = solidMaterial(); let signs: THREE.Material;
  return { async load(progress) { signs = signMaterial(await loadAtlas()); chunks = new Chunks(scene, route, engine.preset.drawDistance + 100, build); await chunks.all(progress); if (ivy.length) scene.add(hedge = grove(ivy)); }, update(f) { chunks.update(f); }, dispose() { chunks.dispose(); hedge?.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); hedge?.removeFromParent(); } };
}
