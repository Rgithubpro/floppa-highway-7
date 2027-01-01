// Renderer, quality levels and the picture's final look.
import * as THREE from 'three/webgpu';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { Fn, clamp, dot, float, fract, interleavedGradientNoise, luminance, max, mix, mrt, output, pass, projectionDepth, renderOutput, screenCoordinate, screenUV, select, smoothstep, step, uniform, vec3, vec4, velocity } from 'three/tsl';
import { pause } from '../core/slice.ts';
import type { Quality, Settings } from '../core/types.ts';

export interface QualityPreset { pixelRatio: number; mirrorScale: number; shadows: number; lamps: number; drawDistance: number; blurSamples: number; details: number }
export const PRESETS: Record<Quality, QualityPreset> = {
  low: { pixelRatio: 0.7, mirrorScale: 0.25, shadows: 0, lamps: 2, drawDistance: 420, blurSamples: 0, details: 0.3 },
  medium: { pixelRatio: 0.85, mirrorScale: 0.4, shadows: 1024, lamps: 4, drawDistance: 560, blurSamples: 7, details: 0.6 },
  high: { pixelRatio: 1, mirrorScale: 0.5, shadows: 2048, lamps: 6, drawDistance: 720, blurSamples: 12, details: 1 },
  ultra: { pixelRatio: 1.5, mirrorScale: 0.75, shadows: 4096, lamps: 8, drawDistance: 900, blurSamples: 18, details: 1 },
};
/** For see-through things: keeps them out of the motion data, so the road below them still blurs. */
export const noVelocity = () => mrt({ velocity: vec4(0) });
const LATER = Symbol('later'), nap = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const FILTERS = ['none', 'warm', 'cold', 'mono', 'neon'];

export class Engine {
  readonly renderer: THREE.WebGPURenderer; readonly camera = new THREE.PerspectiveCamera(70, 1, 0.08, 4000);
  quality: Quality = 'high'; preset = PRESETS.high; scene = new THREE.Scene(); private still = false; private bloomOn = true; private dofOn = true; private scale = 1;
  /** Motion blur: how many frame-lengths the shutter stays open. The game sets it. */
  readonly blur = uniform(0); readonly look = { exposure: uniform(1), filter: uniform(0), grain: uniform(1), focus: uniform(6), aperture: uniform(0.35), vignette: uniform(1) };
  private pipes!: { still: THREE.RenderPipeline; moving: THREE.RenderPipeline }; private scenePass!: ReturnType<typeof pass>; private steps: { dispose?: () => void }[] = [];
  /** Called when the graphics card gives up (driver restart, out of memory). */
  lost: (why: string) => void = () => {};

  private glows: { threshold: { value: number } }[] = [];
  /** In daylight white walls are bright without being lamps, so the glow starts much higher. */
  daylight(day: number) { for (const g of this.glows) g.threshold.value = 1.9 + day * 5; }

  private constructor(renderer: THREE.WebGPURenderer) { this.renderer = renderer; this.camera.layers.enable(1); }
  static async create(canvas: HTMLCanvasElement, forceWebGL = false) {
    const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL, powerPreference: 'high-performance' }); await renderer.init();
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; const e = new Engine(renderer); e.neverWait(); (renderer as any).onDeviceLost = (info: { message?: string; reason?: string }) => { (renderer as any)._isDeviceLost = true; if (info.reason !== 'destroyed') e.lost(info.message ?? 'The graphics card stopped'); }; e.build(); e.resize(); return e;
  }
  get backend() { return (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl'; }
  private build() {
    const old = this.pipes, used = this.steps; this.steps = []; this.glows = []; this.scenePass = pass(this.scene, this.camera); this.scenePass.setMRT(mrt({ output, velocity })); this.steps.push(this.scenePass);
    const color = this.scenePass.getTextureNode('output'), depth = this.scenePass.getTextureNode('depth'), vel: any = this.scenePass.getTextureNode('velocity'), L = this.look, smooth: any = traa(color, depth, vel, this.camera), chain = (still: boolean) => { let image: any = smooth; const keep = (n: any) => { this.steps.push(n); return n; };
    /* The smoothing of edges compares with where the last picture was in a world that stands still. A car that moves along with the camera then counts as new in every frame and stays jagged, so its depth as it was last time counts as well. */ if (!smooth.follows) { smooth.follows = true; const R = smooth._reprojection, stands = R.getPreviousDepth; R.getPreviousDepth = function (at: any, range: any) { return (max as any)(stands.call(this, at, range), projectionDepth(this.previousDepthNode.sample(at).r, range.x, range.y)); }; }
    if (still && this.dofOn && this.quality !== 'low') image = keep(dof(image, this.scenePass.getViewZNode(), L.focus, float(3.2).div(L.aperture.add(0.08)), L.aperture.mul(5))); else if (!still && this.preset.blurSamples) image = this.motion(image, vel, this.preset.blurSamples);
    if (this.bloomOn) { /* The sun in a window is a thousand times brighter than a lamp: cut off, so it sparkles and does not become a white blob. */ const glow = keep(bloom((image as any).min(7), 0.3, 0.6, 1.9)); this.glows.push(glow); image = image.add(glow); }
    const uv = screenUV, off = uv.sub(0.5), vig = smoothstep(0.95, 0.25, dot(off, off).mul(2.1)).mul(0.42).add(0.58), graded: any = renderOutput(vec4(image.rgb.mul(L.exposure).mul(this.eye).mul(mix(float(1), vig, L.vignette)), 1)), c = graded.rgb, grey = luminance(c);
    const F = L.filter, looks = [c, c.mul(vec3(1.08, 1.0, 0.86)), c.mul(vec3(0.88, 1.0, 1.12)), vec3(grey).mul(1.05), mix(c, vec3(c.r.mul(1.15), c.g.mul(0.9), c.b.mul(1.25)), 0.8)]; let out: any = looks[0]; looks.forEach((v, i) => { if (i) out = select(F.sub(i).abs().lessThan(0.5), v, out); });
    const n = fract(interleavedGradientNoise(screenCoordinate.xy as any).add(uniform(0).onRenderUpdate(() => Math.random()) as any)).sub(0.5); out = out.add(n.mul(L.grain).mul(0.022)); const pipe = new THREE.RenderPipeline(this.renderer); pipe.outputColorTransform = false; pipe.outputNode = vec4(out, 1); return pipe; };
    // Menus and driving share the picture of the scene and only finish it differently, so switching costs nothing.
    this.pipes = { still: chain(true), moving: chain(false) }; this.steps.push(smooth); old?.still.dispose(); old?.moving.dispose(); for (const n of used) n.dispose?.(); this.version++;
  }
  /** Like an eye: dark places slowly become readable, and coming out of a tunnel is bright for a moment. */
  adapt(to: number, dt: number) { this.eye.value += (to - this.eye.value) * (dt > 0 ? 1 - Math.exp(-dt * (to > this.eye.value ? 0.9 : 1.8)) : 1); }
  private eye = uniform(1);
  /** Blurs along each pixel's own movement, mostly near the edges of the screen and never far: three hundredths of the screen at most. Samples that hit something standing still on screen (our car) are left out, so the car stays sharp. */
  private motion(image: any, vel: any, samples: number) {
    const tex = image.getTextureNode ? image.getTextureNode() : image;
    return Fn(() => {
      const here = vel.sample(screenUV).xy.toVar(), off = screenUV.sub(0.5).mul(2), edge = smoothstep(0.3, 1.15, off.length()), v = here.mul(this.blur).mul(edge.mul(0.85).add(0.15)).toVar(), len = v.length().toVar(); v.mulAssign(clamp(float(0.032).div(len.max(1e-5)), 0, 1)); const jitter = interleavedGradientNoise((screenCoordinate.xy as any).add(uniform(0).onRenderUpdate(({ frameId }: any) => (frameId % 64) * 5.588238))).sub(0.5), sum = vec4(tex.sample(screenUV).rgb, 1).toVar(), fast = here.length();
      for (let i = 0; i < samples; i++) { const at = screenUV.add(v.mul(float(i + 0.5).add(jitter).div(samples).sub(0.5))), w = step(fast.mul(0.35), vel.sample(at).xy.length()).mul(step(0, at.x)).mul(step(at.x, 1)).mul(step(0, at.y)).mul(step(at.y, 1)); sum.addAssign(vec4(tex.sample(at).rgb, 1).mul(w)); }
      return vec4(sum.rgb.div(sum.w), 1);
    })();
  }
  applySettings(s: Settings, auto: Quality) { const q = s.quality === 'auto' ? auto : s.quality; this.look.grain.value = s.grain ? 1 : 0; if (q !== this.quality || s.bloom !== this.bloomOn || s.dof !== this.dofOn) { this.quality = q; this.preset = PRESETS[q]; this.bloomOn = s.bloom; this.dofOn = s.dof; this.build(); } this.resize(s.renderScale); }
  /** `still`: menus, garage and photos, with depth of field instead of motion blur. */
  show(scene: THREE.Scene, still = false) { this.scene = scene; this.still = still; this.scenePass.scene = scene; }
  setFilter(name: string) { this.look.filter.value = Math.max(0, FILTERS.indexOf(name)); }
  /** On automatic quality the picture gets a little coarser when the frame rate drops. That costs nothing to change, unlike a quality level. */
  ease = 1;
  resize(scale = this.scale) { this.scale = scale; const w = window.innerWidth, h = window.innerHeight; this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * this.preset.pixelRatio * scale * this.ease); this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  /** Goes up when the picture chain is new, so that whoever draws knows it has to be prepared again. */
  version = 0;
  private soft = false; private waiting = 0; private skipped = 0; private spent = 0; private fresh = 0; private room = 4;
  /**
   * No shader is ever made while the picture waits for it. Two changes inside the renderer do that:
   * pipelines are always made in the background, and working out new materials stops when a frame has used up its share of time.
   * Whatever is not ready is left out of the picture for the moment and appears a few frames later. Things that are drawn only once (the sky for reflections, baked pictures) must not be left out: they wait.
   */
  private neverWait() {
    const r = this.renderer as any, pipes = r._pipelines, nodes = r._nodes, direct = r._renderObjectDirect, make = pipes.getForRender, look = nodes.needsRefresh, once = (o: any) => !this.soft || /PMREM/i.test(o.material.name) || !!r.getRenderTarget()?.texture?.isCubeTexture, jobs = { push: (p: Promise<unknown>) => { this.waiting++; const done = () => { this.waiting--; }; p.then(done, done); } };
    pipes.getForRender = (o: unknown, promises: unknown = null) => make.call(pipes, o, promises ?? (once(o) ? null : jobs));
    nodes.needsRefresh = (o: any) => { if (o._nodeBuilderState || once(o)) return look.call(nodes, o); if (this.spent > this.room) { this.skipped++; throw LATER; } const t = performance.now(), v = look.call(nodes, o), ms = performance.now() - t; this.spent += ms; if (ms > 0.6) this.fresh++; return v; };
    // Throwing away a shape whose material was never worked out would otherwise work it out now, for no picture at all, and keep that wrong result.
    const geo = r._geometries, drop = geo.deleteNodeAttributes; if (drop) geo.deleteNodeAttributes = (o: any) => { if (o._nodeBuilderState) drop.call(geo, o); };
    // WebGL (every address that is not https or localhost, so also the one in the home network): three.js keeps asking about a shader for ever if it was thrown away before it was ready. This version stops asking.
    const b = r.backend, wait = b.parallel, sync = b.createRenderPipeline; if (this.backend === 'webgl' && wait) b.createRenderPipeline = (o: any, promises: Promise<void>[] | null) => {
      if (!promises) { sync.call(b, o, null); return; } const gl = b.gl as WebGL2RenderingContext, pipe = o.pipeline, fragmentShader = b.get(pipe.fragmentProgram).shaderGPU, vertexShader = b.get(pipe.vertexProgram).shaderGPU, programGPU = gl.createProgram()!; gl.attachShader(programGPU, fragmentShader); gl.attachShader(programGPU, vertexShader); gl.linkProgram(programGPU); b.set(pipe, { programGPU, fragmentShader, vertexShader });
      promises.push(new Promise<void>(done => { const ask = () => { if (!b.has(pipe) || b.get(pipe).programGPU !== programGPU || gl.isContextLost()) done(); else if (gl.getProgramParameter(programGPU, wait.COMPLETION_STATUS_KHR)) due.push(() => { if (b.has(pipe) && b.get(pipe).programGPU === programGPU) b._completeCompile(o, pipe); done(); }); else setTimeout(ask, 6); }; ask(); }));
    };
    // The driver does a second part of the work when a shader is used for the first time, and nothing on the screen moves meanwhile. So they come in a few at a time, and the next ones only when the card has caught up.
    const due: (() => void)[] = []; let fence: WebGLSync | null = null, since = 0, many = 1, fresh = false; if (this.backend === 'webgl' && wait) {
      const gl = b.gl as WebGL2RenderingContext; this.letIn = () => { if (fence && !gl.isContextLost()) { if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return; gl.deleteSync(fence); fence = null; many = performance.now() - since > 45 ? Math.max(1, many >> 1) : Math.min(16, many * 2); } fresh = due.length > 0; for (const f of due.splice(0, many)) f(); };
      this.mark = () => { if (!fresh) return; fresh = false; fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); since = performance.now(); };
    }
    r._renderObjectDirect = function (...a: unknown[]) { try { direct.apply(this, a); } catch (e) { if (e !== LATER) throw e; } };
  }
  /** For passes outside the main picture that come round again, such as the car's mirrors: they may also leave out what is not ready. */
  gently(draw: () => void) { const was = this.soft; this.soft = true; try { draw(); } finally { this.soft = was; } }
  /** Draws behind the loading screen until everything in the picture is ready, a little at a time. */
  async settle(draw: () => void, progress: (part: number) => void = () => {}) {
    let quiet = 0, most = 1, part = 0; this.room = 9; const end = performance.now() + 45000; try { while (quiet < 3 && performance.now() < end) { this.skipped = this.fresh = 0; draw(); const left = this.skipped + this.waiting; most = Math.max(most, left); progress(part = Math.max(part, 1 - left / most)); quiet = left || this.fresh ? 0 : quiet + 1; if (this.waiting && !this.skipped) await nap(10); else await pause(); } } finally { this.room = 4; }
    await (this.renderer.backend as any).device?.queue?.onSubmittedWorkDone?.();
  }
  private letIn = () => {}; private mark = () => {};
  render() { this.spent = 0; this.letIn(); this.gently(() => { (this.still ? this.pipes.still : this.pipes.moving).render(); }); this.mark(); }
}
