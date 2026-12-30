import * as THREE from 'three/webgpu';
import { clamp, damp, smoothstep, wrapAngle } from '../core/math.ts';
import type { Settings, ViewId } from '../core/types.ts';
import type { Car } from '../sim/car.ts';
import type { CarModel } from '../vehicles/carModel.ts';

const noise = (t: number, k: number) => Math.sin(t * 13.7 + k) * 0.5 + Math.sin(t * 23.1 + k * 2.3) * 0.3 + Math.sin(t * 41.3 + k * 5.1) * 0.2;
/** Chase, hood and cockpit cameras. */
export class CameraRig {
  private yaw = 0; private back = 0; private side = 0; private fov = 70; private time = 0; private knock = 0; private slope = 0; private high = 0; look = 0;
  reset() { this.yaw = 0; this.back = 0; this.side = 0; this.fov = 70; this.knock = 0; }
  bump(strength: number) { this.knock = Math.max(this.knock, clamp(strength)); }
  update(cam: THREE.PerspectiveCamera, view: ViewId, car: Car, model: CarModel, heading: number, set: Settings, dt: number, lookBack: boolean, land: { tilt: number; bank: number; floor(x: number, z: number): number } | null = null) {
    this.time += dt; this.knock = damp(this.knock, 0, 4, dt); this.look = damp(this.look, lookBack ? 1 : 0, 14, dt);
    const fast = smoothstep(50, 200, car.mph), calm = set.reducedMotion ? 0 : set.shake, shake = (fast * fast * 0.5 + this.knock * 3 + (car.nitroOn ? 0.35 : 0)) * calm, t = this.time, g = model.group.position, size = model.anchors.size;
    const wide = view === 'chase' ? 62 : view === 'hood' ? 72 : 70, want = wide + set.fov + (set.reducedMotion ? 0 : (view === 'chase' ? 20 : 14) * fast + (car.nitroOn ? 6 : 0));
    this.fov = damp(this.fov, want, 3.5, dt); if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    const back = this.look > 0.5, tilt = land?.tilt ?? 0, bank = land?.bank ?? 0; this.slope = damp(this.slope, tilt, 5, dt); this.high = Math.abs(this.high - g.y) > 6 ? g.y : damp(this.high, g.y, 16, dt); if (!land) this.high = g.y;
    if (view === 'chase') {
      this.yaw = damp(this.yaw, car.yaw * 0.5, 4.5, dt); this.back = damp(this.back, clamp(car.accel * 0.05, -0.7, 0.8) + (car.nitroOn ? 0.5 : 0), 3, dt); this.side = damp(this.side, clamp(car.lateral * 0.03, -0.4, 0.4), 4, dt);
      const h = heading + this.yaw + (back ? Math.PI : 0), dist = size.z / 2 + 3.3 + this.back, fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h);
      cam.position.set(g.x - fx * dist - rx * this.side + rx * noise(t, 1) * shake * 0.03, this.high - this.slope * dist * (back ? -1 : 1) * 0.85 + size.y + 0.72 + noise(t, 7) * shake * 0.025, g.z - fz * dist - rz * this.side + rz * noise(t, 1) * shake * 0.03);
      if (land) cam.position.y = Math.max(cam.position.y, land.floor(cam.position.x, cam.position.z) + 0.6);
      cam.rotation.set(-0.085 + Math.atan(this.slope) * (back ? -1 : 1) * 0.85 + noise(t, 3) * shake * 0.0035, -h, noise(t, 9) * shake * 0.004 - (set.reducedMotion ? 0 : car.lateral * 0.0012), 'YXZ');
    } else {
      const a = view === 'hood' ? model.anchors.hood : model.anchors.eye, h = heading + car.yaw + car.slide * 0.6, c = Math.cos(h), s = Math.sin(h), lean = view === 'cockpit' ? -clamp(car.lateral * 0.002, -0.03, 0.03) : 0, x = a.x + lean + noise(t, 1) * shake * 0.006, y = g.y + a.y - a.z * tilt + a.x * bank + car.heave * 0.6 + noise(t, 7) * shake * 0.007, z = a.z + (view === 'cockpit' ? clamp(car.accel * 0.0025, -0.03, 0.03) : 0);
      cam.position.set(g.x + c * x - s * z, y, g.z + s * x + c * z);
      const glance = view === 'cockpit' && !set.reducedMotion ? clamp(car.steer * 0.05, -0.06, 0.06) : 0;
      cam.rotation.set((view === 'cockpit' ? -0.07 : -0.045) + Math.atan(tilt) * (back ? -1 : 1) + car.pitch * 0.35 + noise(t, 3) * shake * 0.002, -wrapAngle(h + glance + (back ? Math.PI : 0)), -car.roll * 0.5 + Math.atan(bank) * (back ? -1 : 1) + noise(t, 9) * shake * 0.0025, 'YXZ');
    }
  }
}
