// The specks and scraps in the water: where each one is, and what happens when somebody pushes them.
// The shader DRIFT works out the same places from the same numbers.
import { distance } from './shape.js';
import { smooth } from './timeline.js';

export const COUNT = 620, SCRAPS = 44; // the first ones are scraps
const BOX = [13.5, 10, 8], FAST = 0.9, SLOW = 14; // seconds a push lasts, and the change of course after it

/** Even, repeatable random numbers. */
function dice(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Drift {
  constructor() {
    const roll = dice(746); this.traits = Float32Array.from({ length: COUNT * 9 }, roll); // nine numbers each: start, way, looks
    this.moved = new Float32Array(COUNT * 3); this.fast = new Float32Array(COUNT * 3); this.slow = new Float32Array(COUNT * 3); this.version = 0; this.pushed = false;
  }
  /** Where speck i is, and how large it looks. */
  place(i, clock, cells, camera) {
    const scrap = i < SCRAPS, [a, b, c] = [0, 3, 6].map((k) => this.traits.subarray(i * 9 + k, i * 9 + k + 3)), way = [(b[0] - 0.5) * 0.10 + 0.03, (b[1] - 0.5) * 0.07 + 0.012, (b[2] - 0.5) * 0.06];
    const p = [0, 1, 2].map((k) => { const x = a[k] + (way[k] * clock * (scrap ? 0.6 : 1) + this.moved[i * 3 + k]) / BOX[k]; return (x - Math.floor(x) - 0.5) * BOX[k] + 0.09 * Math.sin(clock * (0.25 + 0.3 * c[k]) + b[k] * 40); });
    const room = scrap ? 0.32 : 0.10, d = distance(p, cells);
    if (d < room + 0.6) {
      // Away from all cells at once, the near ones counting most. Between two cells the pushes cancel, so a speck caught there
      // is swallowed where it is. Away from the nearest one only, it would be thrown to and fro as they close in.
      const by = 0.32 * (1 - smooth(room - 0.3, room + 0.6, d)), v = [0, 0, 0]; let all = 0;
      for (const [x, h] of [[-cells.d, cells.left], [cells.d, cells.right]]) for (const s of [1, -1]) {
        const to = [p[0] - x - s * h.off[0], p[1] - s * h.off[1], p[2] - s * h.off[2]], far = Math.hypot(...to) + 1e-4, w = Math.exp(-6 * (far - h.r)); all += w; for (let k = 0; k < 3; k++) v[k] += (w * to[k]) / far;
      }
      for (let k = 0; k < 3; k++) p[k] += (v[k] / all) * by;
    }
    const to = p.map((v, k) => v - camera.eye[k]), dot = (u) => to[0] * u[0] + to[1] * u[1] + to[2] * u[2], deep = dot(camera.ahead), off = deep - Math.hypot(...camera.eye);
    const size = (scrap ? 0.12 + 0.20 * c[0] : 0.0075 + 0.027 * c[0] ** 5) + 0.0080 * Math.abs(off + 0.3) * (off < 0 ? 1.9 : 1);
    return { x: dot(camera.right) / deep, y: dot(camera.up) / deep, deep, size: size / deep, way, inside: distance(p, cells) < 0 };
  }
  /** Somebody clicked at x, y (-1 to 1): what floats there gives way, and drifts on by a slightly different path. Returns how many moved. */
  push(x, y, clock, cells, camera) {
    let count = 0; const reach = 0.10 * camera.lens[1];
    for (let i = 0; i < COUNT; i++) {
      const at = this.place(i, clock, cells, camera); if (at.deep < 1.5 || at.inside) continue;
      let dx = at.x - x * camera.lens[0], dy = at.y - y * camera.lens[1]; const far = Math.hypot(dx, dy), near = Math.exp(-((far / (reach + at.size)) ** 2) * 1.6);
      if (near < 0.03) continue;
      // Hit in the middle: it goes on the way it was going, only faster.
      const share = Math.min(1, far / (0.3 * at.size + 1e-4)), long = Math.hypot(at.way[0], at.way[1]) || 1; dx = (dx / (far || 1)) * share + (at.way[0] / long) * (1 - share); dy = (dy / (far || 1)) * share + (at.way[1] / long) * (1 - share);
      const by = 0.42 * near * Math.min(1.3, at.deep / 9) * (i < SCRAPS ? 0.6 : 1);
      for (let k = 0; k < 3; k++) { const v = by * (dx * camera.right[k] + dy * camera.up[k] + 0.35 * camera.ahead[k]); this.fast[i * 3 + k] += v; this.slow[i * 3 + k] += 0.09 * v; }
      count++;
    }
    this.pushed ||= count > 0; return count;
  }
  /** Returns whether a push is still being felt. The change of course goes on only while the water moves. */
  tick(dt, flowing) {
    if (!this.pushed) return false;
    const a = Math.exp(-dt / FAST), b = Math.exp(-dt / SLOW); let fast = 0, slow = 0;
    for (let i = 0; i < this.moved.length; i++) {
      this.moved[i] += this.fast[i] * FAST * (1 - a); this.fast[i] *= a; fast = Math.max(fast, Math.abs(this.fast[i]));
      if (flowing) { this.moved[i] += this.slow[i] * SLOW * (1 - b); this.slow[i] *= b; } slow = Math.max(slow, Math.abs(this.slow[i]));
    }
    this.version++; if (fast < 1e-3 && slow < 1e-3) { this.pushed = false; this.fast.fill(0); this.slow.fill(0); }
    return fast >= 1e-3;
  }
}
