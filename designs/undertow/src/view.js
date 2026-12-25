// Where the camera is. Drag goes round the hole, scrolling and pinching change the distance.
export const HOME = { r: 60, theta: 1.457, azimuth: 0 }, NEAREST = 30, FARTHEST = 170;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class View {
  constructor() { this.now = { ...HOME }; this.goal = { ...HOME }; }
  turn(dx, dy) { this.goal.azimuth -= dx; this.goal.theta = clamp(this.goal.theta - dy, 0.06, Math.PI - 0.06); }
  /** by: above 1 moves away. */
  move(by) { this.goal.r = clamp(this.goal.r * by, NEAREST, FARTHEST); }
  home() { const { azimuth } = this.goal; this.goal = { ...HOME, azimuth: Math.round(azimuth / (2 * Math.PI)) * 2 * Math.PI }; }
  /** Eases towards the goal. Returns how far it moved, about 1 for a clearly new picture. */
  tick(dt, instant = false) {
    const t = instant ? 1 : 1 - Math.exp(-dt * 7); let moved = 0;
    for (const k of ['r', 'theta', 'azimuth']) { const d = (this.goal[k] - this.now[k]) * t; if (Math.abs(this.goal[k] - this.now[k]) < 1e-5) this.now[k] = this.goal[k]; else { this.now[k] += d; moved += Math.abs(k === 'r' ? d / this.now.r : d) * 400; } }
    return moved;
  }
  /** At home the hole is cut off by the right edge; further away it comes to the middle. */
  frame(width, height) {
    const aspect = width / height, out = smooth(HOME.r * 1.05, HOME.r * 1.75, this.now.r);
    return {
      ...this.now, tilt: -0.15,
      lens: 0.126 * Math.max(1, 0.98 / aspect),
      centre: [mix(aspect > 1 ? 0.94 : 0.8, 0, out), mix(aspect > 1 ? 0.24 : 0.12, 0, out)],
    };
  }
}
