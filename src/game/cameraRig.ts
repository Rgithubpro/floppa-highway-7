import * as THREE from 'three/webgpu';
import { clamp, damp, smoothstep, wrapAngle } from '../core/math.ts';
import type { Settings, ViewId } from '../core/types.ts';
import type { Car } from '../sim/car.ts';
import type { CarModel } from '../vehicles/carModel.ts';

const noise = (t: number, k: number) => Math.sin(t * 13.7 + k) * 0.5 + Math.sin(t * 23.1 + k * 2.3) * 0.3 + Math.sin(t * 41.3 + k * 5.1) * 0.2;
const UP = new THREE.Vector3(0, 1, 0), LEAN = Math.PI / 30;      // the horizon never tilts more than 6 degrees
export interface Land { tilt: number; bank: number; floor(x: number, z: number): number; /** How much of the way from one point to another is free of walls, 0..1. */ clear(ax: number, az: number, bx: number, bz: number, y: number): number }
/** Chase, hood and cockpit cameras. Runs last in the frame: first the physics, then the car is drawn in between two steps, then the camera looks at it. */
export class CameraRig {
  private turn = new THREE.Quaternion(); private goal = new THREE.Quaternion(); private euler = new THREE.Euler(0, 0, 0, 'YXZ'); private fresh = true; private held = 0; private reversing = 0; private behind = false; private arm = 1;
  private back = 0; private side = 0; private fov = 70; private time = 0; private knock = 0; private slope = 0; private high = 0; private roll = 0; look = 0;
  reset() { this.fresh = true; this.back = this.side = this.knock = this.roll = this.reversing = 0; this.behind = false; this.arm = 1; this.fov = 70; }
  bump(strength: number) { this.knock = Math.max(this.knock, clamp(strength)); }
  update(cam: THREE.PerspectiveCamera, view: ViewId, car: Car, model: CarModel, heading: number, set: Settings, dt: number, lookBack: boolean, land: Land | null = null) {
    this.time += dt; this.knock = damp(this.knock, 0, 4, dt); this.look = damp(this.look, lookBack ? 1 : 0, 14, dt);
    const fast = smoothstep(50, 200, car.mph), calm = set.reducedMotion ? 0 : set.shake, shake = (fast * fast * 0.5 + this.knock * 3 + (car.nitroOn ? 0.35 : 0)) * calm, t = this.time, g = model.group.position, size = model.anchors.size;
    const wide = view === 'chase' ? 62 : view === 'hood' ? 72 : 70, want = wide + set.fov + (set.reducedMotion ? 0 : (view === 'chase' ? 20 : 14) * fast + (car.nitroOn ? 8 : 0));
    this.fov = damp(this.fov, want, car.nitroOn ? 5 : 3.5, dt); if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    // Rolling backwards for a third of a second turns the camera round. A tap on the brake, or standing still, does not.
    const v = car.speed; this.reversing = v < -2.2 ? this.reversing + dt : v > -1.5 ? 0 : this.reversing; if (this.reversing >= 0.35) this.behind = true; else if (v > 1.5) this.behind = false;
    const back = this.look > 0.5, tilt = land?.tilt ?? 0, bank = land?.bank ?? 0; this.slope = damp(this.slope, tilt, 5, dt); this.high = this.fresh || Math.abs(this.high - g.y) > 6 || !land ? g.y : damp(this.high, g.y, 16, dt);
    if (view === 'chase') {
      // The camera points along the car, and in tight bends partly along the way it really slides.
      const tight = smoothstep(0.12, 0.6, Math.abs(car.yawRate)), slip = -car.slide * (0.2 + 0.15 * tight); if (this.fresh) this.held = heading; if (Math.abs(v) > 1.5 || this.behind) this.held = heading + (land ? 0 : car.yaw * 0.55) + slip;
      this.goal.setFromAxisAngle(UP, -(this.held + (this.behind ? Math.PI : 0))); if (this.fresh) this.turn.copy(this.goal); else this.turn.slerp(this.goal, 1 - Math.exp(-(land ? 5.5 + 3.5 * tight : 9) * dt));
      this.euler.setFromQuaternion(this.turn); const aim = -this.euler.y + (back ? Math.PI : 0), rear = back !== this.behind;
      this.back = damp(this.back, clamp(car.accel * 0.05, -0.7, 0.8) + (car.nitroOn ? 0.6 : 0), 3, dt); this.side = damp(this.side, clamp(car.lateral * 0.03, -0.4, 0.4), 4, dt);
      const tall = cam.aspect < 0.8 ? 1 : 0 /* a phone held upright: step back, so the car stays above the pedals */, dist = size.z / 2 + 3.3 + tall * 1.9 + this.back, fx = Math.sin(aim), fz = -Math.cos(aim), rx = Math.cos(aim), rz = Math.sin(aim), climb = this.slope * (rear ? -1 : 1);
      const lift = size.y + 0.72 + tall * 0.5 - climb * dist * 0.85; let x = -fx * dist - rx * this.side, y = lift, z = -fz * dist - rz * this.side;
      if (land) { // A ball on a stick from just above the roof: pulled in at once when a wall or a slope is in the way, let out slowly.
        let free = land.clear(g.x, g.z, g.x + x, g.z + z, g.y + 1.35); for (let i = 1; i <= 4; i++) { const u = i / 4, over = this.high + 1.35 + (y - 1.35) * u - land.floor(g.x + x * u, g.z + z * u); if (over < 0.35) free = Math.min(free, Math.max(0.3, u - 0.25 + 0.25 * clamp((over + 1.2) / 1.55))); }
        this.arm += (free - this.arm) * (1 - (free < this.arm ? 0.35 : 0.92) ** (dt * 60)); x *= this.arm; z *= this.arm; y = 1.35 + (y - 1.35) * this.arm;
      }
      const jx = noise(t, 1) * shake * 0.03; cam.position.set(g.x + x + rx * jx, this.high + y + noise(t, 7) * shake * 0.025, g.z + z + rz * jx); if (land) cam.position.y = Math.max(cam.position.y, land.floor(cam.position.x, cam.position.z) + 0.55);
      this.roll = damp(this.roll, set.reducedMotion ? 0 : clamp(-car.lateral * 0.0012 - bank * 0.25 * (rear ? -1 : 1), -LEAN, LEAN), 6, dt);
      cam.quaternion.setFromEuler(this.euler.set(-0.085 - tall * 0.075 - (1 - this.arm) * 0.16 + Math.atan(climb) * 0.85 + noise(t, 3) * shake * 0.0035, -aim, clamp(this.roll + noise(t, 9) * shake * 0.004, -LEAN, LEAN)));
    } else {
      const a = view === 'hood' ? model.anchors.hood : model.anchors.eye, h = heading + (land ? 0 : car.yaw) + car.slide * (land ? 1 : 0.6), c = Math.cos(h), s = Math.sin(h), lean = view === 'cockpit' ? -clamp(car.lateral * 0.002, -0.03, 0.03) : 0, x = a.x + lean + noise(t, 1) * shake * 0.006, y = g.y + a.y - a.z * tilt + a.x * bank + car.heave * 0.6 + noise(t, 7) * shake * 0.007, z = a.z + (view === 'cockpit' ? clamp(car.accel * 0.0025, -0.03, 0.03) : 0);
      cam.position.set(g.x + c * x - s * z, y, g.z + s * x + c * z);
      const glance = view === 'cockpit' && !set.reducedMotion ? clamp(car.steer * 0.05, -0.06, 0.06) : 0;
      cam.quaternion.setFromEuler(this.euler.set((view === 'cockpit' ? -0.07 : -0.045) + Math.atan(tilt) * (back ? -1 : 1) + car.pitch * 0.35 + noise(t, 3) * shake * 0.002, -wrapAngle(h + glance + (back ? Math.PI : 0)), -car.roll * 0.5 - Math.atan(bank) * (back ? -1 : 1) + noise(t, 9) * shake * 0.0025)); this.turn.setFromAxisAngle(UP, -h); this.held = h;
    }
    this.fresh = false;
  }
}
