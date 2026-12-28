// The camera. It sways a little by itself, and dragging looks round the cells.
const DISTANCE = 9, FILL = 0.8, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class View {
  constructor() { this.yaw = this.pitch = this.goalYaw = this.goalPitch = 0; }
  turn(x, y) { this.goalYaw = clamp(this.goalYaw - x, -0.9, 0.9); this.goalPitch = clamp(this.goalPitch + y, -0.6, 0.6); }
  home() { this.goalYaw = this.goalPitch = 0; }
  tick(dt) { const t = 1 - Math.exp(-dt * 5); this.yaw += (this.goalYaw - this.yaw) * t; this.pitch += (this.goalPitch - this.pitch) * t; }
  /** On a wide picture the cells lie side by side, the right one a little higher; on a tall one, one above the other. */
  camera(width, height, clock, spread = 0) {
    const aspect = width / height, tall = clamp((1.15 - aspect) / 0.4, 0, 1);
    const yaw = this.yaw + 0.05 * Math.sin(clock * 0.11), pitch = this.pitch + 0.035 * Math.sin(clock * 0.083 + 1), roll = -0.09 - (1.2 + 0.24 * spread) * tall + 0.03 * Math.sin(clock * 0.13);
    const eye = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], ahead = eye.map((v) => -v);
    const flat = [Math.cos(yaw), 0, -Math.sin(yaw)], top = cross(eye, flat), c = Math.cos(roll), s = Math.sin(roll);
    const right = flat.map((v, i) => c * v + s * top[i]), up = top.map((v, i) => c * v - s * flat[i]);
    // Room for the cells at their furthest, and for one large one. spread, 0 to 1: how far each half has divided once more. FILL: smaller leaves more water round them.
    const half = (1 / FILL) * Math.max(1.72 + 0.50 * spread, tall > 0.5 ? Math.max(2.95, (1.62 + 0.62 * spread) / aspect) : 3.0 / aspect);
    return { eye: eye.map((v) => v * DISTANCE), right, up, ahead, lens: [(half * aspect) / DISTANCE, half / DISTANCE], drift: [yaw * 0.5, pitch * 0.5] };
  }
}
