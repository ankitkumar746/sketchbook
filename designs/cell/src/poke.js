// A tap pushes a dent into the skin, which springs back and wobbles.
import { join } from './shape.js';
const STIFF = 95, DAMP = 5;

export class Poke {
  constructor() { this.now = [0, 0, 0, 0]; this.speed = 0; }
  /** x, y: where on the picture, -1 to 1. Returns whether there was a cell there. */
  at(x, y, { eye, right, up, ahead, lens }, { d, k, r }) {
    const dir = ahead.map((v, i) => v + right[i] * x * lens[0] + up[i] * y * lens[1]), long = Math.hypot(...dir);
    for (let t = 0, i = 0; i < 90 && t < 16; i++) {
      const [a, b, c] = eye.map((v, j) => v + (dir[j] / long) * t), side = Math.hypot(b, c), far = join(Math.hypot(a + d, side) - r, Math.hypot(a - d, side) - r, k);
      if (far < 0.01) { this.now = [a, b, c, this.now[3]]; this.speed += 2.6; return true; }
      t += far * 0.9;
    }
    return false;
  }
  /** Returns whether it still moves. */
  tick(dt) {
    for (let left = dt; left > 0; left -= 1 / 120) { const h = Math.min(left, 1 / 120); this.speed += (-STIFF * this.now[3] - DAMP * this.speed) * h; this.now[3] += this.speed * h; }
    if (Math.abs(this.now[3]) + Math.abs(this.speed) > 2e-4) return true;
    this.now[3] = this.speed = 0; return false;
  }
}
