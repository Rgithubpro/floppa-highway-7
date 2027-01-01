// Tuning parts that fit the car: they are shaped along the real surface of the body they are bolted to.
import * as THREE from 'three/webgpu';
import type { Build } from '../core/types.ts';
import { toned } from './modelKit.ts';

const STEP = 0.04, N = 160, MID = N / 2, AXIS = ['x', 'y', 'z'] as const;
/** Looks at the body from one side and remembers how far out it is at every spot: a height map of the car. */
function relief(list: THREE.BufferGeometry[], a: 0 | 1 | 2, b: 0 | 1 | 2, d: 0 | 1 | 2, sign: 1 | -1) {
  const map = new Float32Array(N * N).fill(-99), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), [ka, kb, kd] = [AXIS[a], AXIS[b], AXIS[d]];
  for (const g of list) { const P = g.attributes.position, I = g.index!; for (let i = 0; i < I.count; i += 3) {
    A.fromBufferAttribute(P, I.getX(i)); B.fromBufferAttribute(P, I.getX(i + 1)); C.fromBufferAttribute(P, I.getX(i + 2)); const ax = A[ka] / STEP + MID, ay = A[kb] / STEP + MID, bx = B[ka] / STEP + MID, by = B[kb] / STEP + MID, cx = C[ka] / STEP + MID, cy = C[kb] / STEP + MID, area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(area) < 1e-9) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= Math.min(N - 1, Math.max(ay, by, cy)); y++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= Math.min(N - 1, Math.max(ax, bx, cx)); x++) { const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area; if (v < -1e-6 || w < -1e-6 || v + w > 1.000001) continue; const h = sign * (A[kd] + v * (B[kd] - A[kd]) + w * (C[kd] - A[kd])), k = y * N + x; if (h > map[k]) map[k] = h; } } }
  const cell = (x: number, y: number) => x < 0 || y < 0 || x >= N || y >= N ? -99 : map[y * N + x];
  /** Value at a spot; where the body has no surface the nearest one counts. Returns null when there is none close by. */
  return (p: number, q: number): number | null => { const x = p / STEP + MID, y = q / STEP + MID, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, c = [cell(i, j), cell(i + 1, j), cell(i, j + 1), cell(i + 1, j + 1)]; if (c.every(h => h > -50)) return sign * ((c[0] * (1 - u) + c[1] * u) * (1 - v) + (c[2] * (1 - u) + c[3] * u) * v); for (let r = 0; r < 6; r++) { let best = -99; for (let m = -r; m <= r + 1; m++) for (let n = -r; n <= r + 1; n++) best = Math.max(best, cell(i + n, j + m)); if (best > -50) return sign * best; } return null; };
}
export interface Fit { W: number; H: number; front: number; rear: number; wheels: { at: THREE.Vector3; r: number; w: number; left: boolean }[]; pipes: THREE.Vector3[]; paint: THREE.BufferGeometry[] }

/** A surface through rows of points. Every row is one cut; the same number of points in each. */
function skin(rows: THREE.Vector3[][], ring: boolean, caps = true) {
  const n = rows[0].length, at: number[] = [], index: number[] = []; for (const r of rows) for (const p of r) at.push(p.x, p.y, p.z);
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < (ring ? n : n - 1); j++) { const a = i * n + j, b = i * n + (j + 1) % n, c = a + n, d = b + n; index.push(a, c, b, b, c, d); }
  if (caps && ring) for (const [i, turn] of [[0, false], [rows.length - 1, true]] as const) { const o = at.length / 3, m = rows[i].reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(n); for (const p of rows[i]) at.push(p.x, p.y, p.z); at.push(m.x, m.y, m.z); for (let j = 0; j < n; j++) { const k = (j + 1) % n; if (turn) index.push(o + j, o + k, o + n); else index.push(o + j, o + n, o + k); } }
  // The outside has to be the outside, whichever way the rows were given.
  if (ring) { let vol = 0; for (let i = 0; i < index.length; i += 3) { const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3]; vol += at[a] * (at[b + 1] * at[c + 2] - at[b + 2] * at[c + 1]) + at[a + 1] * (at[b + 2] * at[c] - at[b] * at[c + 2]) + at[a + 2] * (at[b] * at[c + 1] - at[b + 1] * at[c]); } if (vol < 0) index.reverse(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), span = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
/** A wing: a real section, thick at the nose and thin behind, curved so that it pushes down. Origin at the middle of the front edge. */
function foil(w: number, chord: number, rise = 0.2, thick = 0.11, tips = 0.12, sag = 0) {
  const s = [1, 0.8, 0.58, 0.38, 0.22, 0.1, 0.03, 0], half = (k: number) => thick * chord * 2.6 * (0.2969 * Math.sqrt(k) - 0.126 * k - 0.3516 * k * k + 0.2843 * k ** 3 - 0.1 * k ** 4) + 0.0016, mid = (k: number) => rise * chord * k ** 1.7;
  const cut = [...s.map(k => [k, mid(k) + half(k) * 0.7]), ...s.slice(0, -1).reverse().map(k => [k, mid(k) - half(k) * 1.25])];
  return skin(span(-1, 1, 25).map(u => { const c = 1 - tips * Math.abs(u) ** 3; return cut.map(([k, y]) => V(u * w / 2, y * c - sag * u * u, (k * c + (1 - c) * 0.35) * chord)); }), true);
}
/** A flat plate cut along an outline in the (length, height) plane, standing upright. */
function plate(outline: [z: number, y: number][], x: number, t: number, round = 0.014) {
  const s = new THREE.Shape(), n = outline.length, p = outline.map(q => new THREE.Vector2(q[0], q[1])); for (let i = 0; i < n; i++) { const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], ra = Math.min(round, a.distanceTo(b) * 0.45), rc = Math.min(round, c.distanceTo(b) * 0.45), q0 = b.clone().lerp(a, ra / a.distanceTo(b)), q1 = b.clone().lerp(c, rc / c.distanceTo(b)); if (i) s.lineTo(q0.x, q0.y); else s.moveTo(q0.x, q0.y); s.quadraticCurveTo(b.x, b.y, q1.x, q1.y); } s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 4 }); g.translate(0, 0, -t / 2).rotateY(-Math.PI / 2).translate(x, 0, 0); return g;
}
const box = (w: number, h: number, l: number, x: number, y: number, z: number, rx = 0) => new THREE.BoxGeometry(w, h, l).rotateX(rx).translate(x, y, z);

/** All loose parts of a build: painted ones and the rest. */
export function bodyParts(b: Build, f: Fit): { paint: THREE.BufferGeometry[]; solid: THREE.BufferGeometry[] } {
  const paint: THREE.BufferGeometry[] = [], solid: THREE.BufferGeometry[] = [], { W, H, front, rear } = f, dark = (g: THREE.BufferGeometry, m = 'carbon') => { solid.push(toned(g, m)); }, colour = (g: THREE.BufferGeometry) => { paint.push(toned(g, 'paint')); };
  type Map2 = ReturnType<typeof relief> | null; let lids: Map2 = null, noses: Map2 = null, tails: Map2 = null, flanks: Map2 = null;
  const top = (x: number, z: number) => (lids ??= relief(f.paint, 0, 2, 1, 1))(x, z) ?? 0.8, nose = (x: number, y: number) => (noses ??= relief(f.paint, 0, 1, 2, -1))(x, y) ?? front + 0.3, tail = (x: number, y: number) => (tails ??= relief(f.paint, 0, 1, 2, 1))(x, y) ?? rear - 0.3, flank = (z: number, y: number) => (flanks ??= relief(f.paint, 2, 1, 0, 1))(z, y) ?? W / 2 - 0.05;
  const deck = top(0, rear - 0.2), edge = (x: number) => { let z = -9; for (const d of [0.03, 0.06, 0.1]) z = Math.max(z, tail(x, deck - d)); return Math.min(z, rear); };
  if (b.kit !== 'stock') {
    const track = b.kit !== 'street', low = 0.155, reach = track ? 0.075 : 0.04, xs = span(-1, 1, 41).map(u => u * (W / 2 - 0.03));
    // Front lip: runs along the nose and back to the wheels.
    const zs = xs.map(x => Math.min(nose(Math.sign(x) * Math.min(Math.abs(x), W / 2 - 0.1), low + 0.05), front + 0.75)), calm = zs.map((_, i) => { let s = 0, n = 0; for (let k = -3; k <= 3; k++) { const q = zs[Math.max(0, Math.min(zs.length - 1, i + k))]; s += q; n++; } return s / n; });
    dark(skin(xs.map((x, i) => { const z = calm[i] - reach * (1 - 0.35 * Math.abs(x / (W / 2)) ** 4), y = low - 0.045; return [V(x, y + 0.014, z + 0.26), V(x, y + 0.016, z + 0.02), V(x, y + 0.010, z), V(x, y, z + 0.006), V(x, y - 0.004, z + 0.26)]; }), true));
    if (track) for (const k of [-1, 1]) { const x = k * (W / 2 - 0.1), z = nose(x, low + 0.05); dark(plate([[z - 0.05, low - 0.04], [z + 0.3, low - 0.04], [z + 0.3, low + 0.03], [z + 0.06, low + 0.075], [z - 0.02, low + 0.03]], k * (W / 2 - 0.045), 0.009)); for (const [n, y] of [[0, 0.33], [1, 0.45]]) { const d = nose(k * (W / 2 - 0.16), y); dark(foil(0.2, 0.13, 0.42, 0.06, 0.2).rotateZ(k * -0.1).translate(k * (W / 2 - 0.13), y, d + 0.02 + n * 0.03)); } }
    // Side skirts along the sills.
    const [zf, zr] = [f.wheels.find(w => w.at.z < 0)!, f.wheels.find(w => w.at.z > 0)!], a = zf.at.z + zf.r + 0.08, c = zr.at.z - zr.r - 0.08;
    for (const k of [-1, 1]) dark(skin(span(a, c, 26).map((z, i, all) => { const u = i / (all.length - 1), out = (track ? 0.05 : 0.028) * (0.55 + 0.45 * u) * Math.min(1, (1 - u) * 9 + 0.25), x = flank(z, low + 0.05) + out, y = low - 0.05; return [V(k * (x - 0.16), y, z), V(k * x, y, z), V(k * (x + 0.002), y + 0.012, z), V(k * (x - 0.02), y + 0.022, z), V(k * (x - 0.16), y + 0.05 + 0.03 * u, z)]; }).map(r => k > 0 ? r : r.reverse()), true));
    if (track) for (const k of [-1, 1]) { const x = flank(c - 0.12, low + 0.05) + 0.045; dark(plate([[c - 0.24, low - 0.045], [c, low - 0.045], [c, low + 0.1], [c - 0.05, low + 0.12]], k * x, 0.008)); }
    // Diffuser: a floor that climbs towards the tail, with fins under it.
    const d0 = rear - 0.44, dw = W * 0.35; dark(skin(span(-1, 1, 9).map(u => [V(u * dw, low + 0.0, d0), V(u * dw, low + 0.03, rear - 0.2), V(u * dw, low + 0.105, rear - 0.02 - 0.05 * u * u), V(u * dw, low + 0.12, rear - 0.03 - 0.05 * u * u), V(u * dw, low + 0.045, rear - 0.22)]), true)); const fins = track ? 7 : 5;
    for (let i = 0; i < fins; i++) { const x = (i / (fins - 1) - 0.5) * W * 0.62; dark(plate([[d0 + 0.05, low], [rear - 0.1, low - 0.045], [rear + (track ? 0.035 : 0) - 0.06 * (2 * x / W) ** 2, low - 0.02], [rear + (track ? 0.02 : -0.02) - 0.06 * (2 * x / W) ** 2, low + 0.1], [rear - 0.2, low + 0.035]], x, 0.009)); }
  }
  // Wide arches: a bolted-on flare with a flat outer face and a rolled lip.
  if (b.kit === 'wide') for (const w of f.wheels) { const r = w.r + 0.03, k = w.left ? -1 : 1, x0 = Math.abs(w.at.x) + w.w / 2, face = Math.max(x0 + 0.03, flank(w.at.z, w.at.y + r + 0.06) + 0.03), rows = span(-0.1, Math.PI + 0.1, 33).map(t => { const e = 1 - 0.55 * Math.abs(Math.cos(t)) ** 6, pt = (R: number, x: number) => V(k * x, w.at.y + Math.sin(t) * R, w.at.z + Math.cos(t) * R * 1.03), q = [pt(r, face - 0.1), pt(r, face - 0.008), pt(r + 0.008, face), pt(r + 0.05 * e, face - 0.002), pt(r + 0.066 * e, face - 0.012), pt(r + 0.1 * e, face - 0.1)]; return k > 0 ? q.reverse() : q; }); colour(skin(rows, false)); }
  const gate = (w: number, n: number) => span(-1, 1, n).map(u => u * w / 2);
  if (b.spoiler === 'lip') colour(skin(gate(W * 0.74, 29).map((x, i, all) => { const z = edge(x), e = Math.min(1, Math.min(i, all.length - 1 - i) / 3), y = (d: number) => top(x, z - d); return [V(x, y(0.15) - 0.004, z - 0.15), V(x, y(0.08) + 0.012 * e, z - 0.08), V(x, y(0.05) + 0.034 * e, z - 0.012), V(x, y(0.05) + 0.031 * e, z + 0.004), V(x, y(0.06) - 0.02, z - 0.012)]; }), true));
  if (b.spoiler === 'duck') colour(skin(gate(W * 0.78, 33).map((x, i, all) => { const z = edge(x), e = Math.min(1, Math.min(i, all.length - 1 - i) / 4) ** 0.7, y = (d: number) => top(x, z - d); return [V(x, y(0.3) - 0.004, z - 0.3), V(x, y(0.2) + 0.016 * e, z - 0.2), V(x, y(0.1) + 0.056 * e, z - 0.095), V(x, y(0.06) + 0.098 * e, z + 0.006), V(x, y(0.06) + 0.1 * e, z + 0.022), V(x, y(0.06) + 0.092 * e, z + 0.026), V(x, y(0.06) - 0.03, z - 0.008)]; }), true));
  if (b.spoiler === 'gt' || b.spoiler === 'swan' || b.spoiler === 'maxi') {
    const swan = b.spoiler === 'swan', maxi = b.spoiler === 'maxi', h = maxi ? 0.42 : swan ? 0.33 : 0.26, w = W * (maxi ? 0.98 : swan ? 0.92 : 0.84), chord = maxi ? 0.36 : 0.28, z = rear - chord * (maxi ? 0.55 : 0.8), y = deck + h, fx = W * (maxi ? 0.2 : 0.25), foot = top(fx, z - 0.1) - 0.012;
    dark(foil(w, chord, swan ? 0.17 : 0.2, 0.1, 0.1, swan ? 0.012 : 0.004).translate(0, y, z)); if (maxi) dark(foil(w, 0.16, 0.42, 0.08, 0.05).rotateX(-0.3).translate(0, y + 0.1, z + chord * 0.93)); dark(box(w * 0.98, 0.012, 0.004, 0, y + (swan ? 0.17 : 0.2) * chord + 0.005, z + chord * 0.985));
    for (const k of [-1, 1]) {
      const e = k * (w / 2 + 0.003), up = maxi ? 0.2 : 0.085, down = maxi ? 0.16 : 0.1; dark(plate([[z - 0.03, y - down * 0.55], [z + chord * 0.55, y - down], [z + chord * (maxi ? 1.42 : 1.08), y - down * 0.75], [z + chord * (maxi ? 1.45 : 1.12), y + up], [z + chord * 0.55, y + up * 0.92], [z - 0.02, y + up * 0.35]], e, 0.01, 0.03));
      if (swan) { const o: [number, number][] = []; for (const t of span(0, 1, 15)) { const a = t * Math.PI * 0.93; o.push([z + chord * 0.33 - 0.24 * Math.cos(a) * (t < 0.5 ? 1 : 0.42) - 0.05, y + 0.03 + Math.sin(a) * 0.085]); } const arc = o, inner = arc.map(([p, q], i) => { const t = i / 14; return [p + (t < 0.5 ? 0.06 * (1 - t) : -0.035 * t) , q - 0.03 * Math.sin(t * Math.PI) - 0.004] as [number, number]; }).reverse(); dark(plate([[arc[0][0] - 0.05, foot], [arc[0][0], y - 0.02], ...arc, ...inner, [inner[inner.length - 1][0], y - 0.03], [arc[0][0] + 0.11, foot]], k * fx, 0.012, 0.004)); dark(box(0.05, 0.008, 0.2, k * fx, foot + 0.012, arc[0][0] + 0.03)); }
      else { dark(plate([[z - 0.12, foot], [z + 0.02, y - 0.004], [z + chord * 0.62, y + 0.012], [z + chord * 0.3, y - h * 0.45], [z + 0.07, foot]], k * fx, 0.012, 0.01)); dark(box(0.055, 0.008, 0.22, k * fx, foot + 0.012, z - 0.03)); }
    }
  }
  if (b.pipes !== 'stock') {
    const tube = (x: number, y: number, z: number, r: number, m: string) => { const prof = [[r * 0.9, -0.14], [r * 0.9, -0.002], [r * 0.93, 0.004], [r, 0.002], [r, -0.14]].map(q => new THREE.Vector2(q[0], q[1])); solid.push(toned(new THREE.LatheGeometry(prof, 28).rotateX(Math.PI / 2).translate(x, y, z + 0.03), m), toned(new THREE.CircleGeometry(r * 0.92, 24).translate(x, y, z - 0.07), 'gap')); if (m === 'titan') solid.push(toned(new THREE.TorusGeometry(r * 1.005, r * 0.06, 8, 28).translate(x, y, z - 0.01), 'titan2')); };
    const at = f.pipes.length ? f.pipes : [V(0.5, 0.29, rear - 0.04)], y = Math.min(at[0].y, 0.36), out = (x: number) => Math.min(rear, Math.max(rear - 0.16, tail(x, y + 0.08) + 0.01));
    if (b.pipes === 'quad') for (const k of [-1, 1]) for (const i of [0, 1]) { const x = k * (W * 0.235 + i * 0.125); tube(x, y, out(x), 0.052, 'chrome'); } else if (b.pipes === 'big') tube(at[0].x, at[0].y, at[0].z, 0.085, 'metal'); else for (const e of at) tube(e.x, e.y, e.z, 0.056, 'titan');
  }
  if (b.hood === 'vent') for (const k of [-1, 1]) for (let i = 0; i < 4; i++) { const z = front * 0.58 + i * 0.07, x = k * 0.3, y = (top(x - 0.1, z) + top(x + 0.1, z)) / 2, slope = Math.atan2(top(x, z + 0.06) - top(x, z - 0.06), 0.12); dark(box(0.24, 0.006, 0.05, x, y + 0.006, z, 0.22 - slope)); dark(box(0.235, 0.004, 0.03, x, y + 0.001, z + 0.035, -slope), 'gap'); }
  if (b.roofBox) { dark(new THREE.CapsuleGeometry(0.33, 1.15, 10, 28).rotateX(Math.PI / 2).scale(1, 0.5, 1).translate(0, H + 0.22, 0.35), 'gloss'); for (const z of [-0.2, 0.85]) { dark(box(W * 0.6, 0.026, 0.05, 0, top(0, z) + 0.05, z), 'metal'); for (const k of [-1, 1]) dark(box(0.06, 0.06, 0.07, k * W * 0.27, (top(k * W * 0.27, z) + top(0, z)) / 2 + 0.03, z), 'trim'); } }
  return { paint, solid };
}
