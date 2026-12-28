// One round: apart, drawn together, fused, one cell, stretched, pinched, apart. Splitting is not merging played backwards:
// the skins fuse first and the cores follow, but the cores part first and the skin follows, on a thin neck.
import { radiusFor } from './shape.js';

export const ROUND = 30; // seconds
//             time   skin: distance, softness   cores: distance, softness
const KEYS = [[0,     1.60, 0.06,                1.58, 0.10],
              [3.5,   1.36, 0.10,                1.30, 0.12],
              [6.2,   1.05, 0.22,                0.96, 0.20],
              [7.4,   0.93, 0.44,                0.82, 0.26],
              [9.6,   0.56, 0.60,                0.50, 0.32],
              [12.2,  0.17, 0.62,                0.20, 0.36],
              [14.4,  0.02, 0.60,                0.07, 0.36],
              [17.2,  0.02, 0.60,                0.06, 0.36],
              [19.6,  0.26, 0.60,                0.38, 0.34],
              [21.8,  0.66, 0.58,                0.78, 0.26],
              [23.8,  1.00, 0.56,                1.08, 0.18],
              [25.2,  1.20, 0.56,                1.24, 0.14],
              [26.4,  1.40, 0.30,                1.40, 0.12],
              [30,    1.60, 0.06,                1.58, 0.10]];
export const FUSE = 6.4, PINCH = 24.8;
const SKIN = (4 / 3) * Math.PI * 2, CORES = SKIN * 0.5 ** 3; // two cells of radius 1, with cores half as wide

const N = KEYS.length - 1;
const slope = (i, c) => { const a = KEYS[(i - 1 + N) % N], b = KEYS[i % N], n = KEYS[i % N + 1], back = (KEYS[(i - 1 + N) % N + 1][c] - a[c]) / (KEYS[(i - 1 + N) % N + 1][0] - a[0]), on = (n[c] - b[c]) / (n[0] - b[0]); return back * on <= 0 ? 0 : (2 * back * on) / (back + on); };
/** A smooth curve through the keys that never overshoots them. */
function curve(t, c) {
  let i = 0; while (i < N - 1 && t >= KEYS[i + 1][0]) i++;
  const [a, b] = [KEYS[i], KEYS[i + 1]], h = b[0] - a[0], x = (t - a[0]) / h;
  return a[c] * (1 + 2 * x) * (1 - x) ** 2 + slope(i, c) * h * x * (1 - x) ** 2 + b[c] * x * x * (3 - 2 * x) + slope(i + 1, c) * h * x * x * (x - 1);
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** What is left of a knock at time `at`: a wobble that dies away. */
const ring = (t, at, speed, fade) => (t < at ? 0 : Math.sin((t - at) * speed) * Math.exp(-(t - at) / fade) * smooth(at, at + 0.5, t));

/** Everything about the two cells at a moment. clock: seconds, any number of rounds. */
export function state(clock) {
  const rounds = Math.floor(clock / ROUND), t = clock - rounds * ROUND;
  const [d, k, coreD, coreK] = [1, 2, 3, 4].map((c) => curve(t, c));
  const wobble = 0.05 * ring(t, 10.2, 2.6, 1.7) + 0.05 * ring(t, PINCH, 4.2, 0.9) * (1 - smooth(28, 30, t));
  return {
    t, d, k, r: radiusFor(SKIN, d, k), coreD, coreK, coreR: radiusFor(CORES, coreD, coreK),
    stretch: 1 + wobble, // longer along the line between them, thinner across
    turn: clock * 0.07 + 1.5 * (rounds + smooth(7, 20, t)), // the inside rolls slowly, faster while they are one
  };
}
