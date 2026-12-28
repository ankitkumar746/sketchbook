// What happens when. Splitting is not merging played backwards: the skins fuse first and the cores follow, but the cores
// part first and the skin follows, on a thin neck.
import { radiusFor } from './shape.js';

// `along`: the two halves, side by side. `across`: each half divides once more, upwards and downwards.
// The times are a first draft: `paced` then plays merging and splitting QUICK times as fast, and makes every rest PAUSE seconds longer.
const QUICK = 1.5, PAUSE = 2;
function paced(plan) {
  const when = (t) => plan.rests.flatMap(([from, to]) => [[from, to], [from - plan.round, to - plan.round]])
    .reduce((sum, [from, to]) => sum + Math.max(0, Math.min(t, to) - Math.max(0, from)) * ((to - from + PAUSE) / (to - from) - 1 / QUICK), t / QUICK);
  const keys = (table) => table?.map(([t, ...rest]) => [when(t), ...rest]);
  return { ...plan, ...Object.fromEntries(['round', 'start', 'still', 'fuse', 'pinch'].map((k) => [k, when(plan[k])])), roll: plan.roll.map(when), along: keys(plan.along), across: keys(plan.across), knocks: keys(plan.knocks) };
}
//        time   skin: distance, softness   cores: distance, softness
export const TWO = paced({
  round: 30, start: 3, still: 9.2, fuse: 6.4, pinch: 24.8, roll: [7, 20], pace: 0.07, rests: [[14.4, 17.2], [26.4, 33.5]], // seconds; start: apart, about to come together
  along: [[0,     1.60, 0.06,                1.58, 0.10],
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
          [30,    1.60, 0.06,                1.58, 0.10]],
  knocks: [[10.2, 2.6, 1.7, 0.05], [24.8, 4.2, 0.9, 0.05]], // time, speed, fade, size: wobbles after fusing and parting
});
export const FOUR = paced({
  round: 24, start: 0.4, still: 20.2, fuse: 6.8, pinch: 17.7, roll: [6, 16], pace: 0.1, rests: [[11.7, 13.0], [22.4, 24.6]],
  along: [[0,     1.55, 0.06,                1.54, 0.10],
          [5.0,   1.36, 0.10,                1.30, 0.12],
          [6.7,   1.05, 0.22,                0.96, 0.20],
          [7.4,   0.93, 0.44,                0.82, 0.26],
          [8.8,   0.56, 0.60,                0.50, 0.32],
          [10.4,  0.17, 0.62,                0.20, 0.36],
          [11.7,  0.02, 0.60,                0.07, 0.36],
          [13.0,  0.02, 0.60,                0.06, 0.36],
          [14.5,  0.26, 0.60,                0.38, 0.34],
          [15.9,  0.66, 0.58,                0.78, 0.26],
          [17.1,  1.00, 0.56,                1.08, 0.18],
          [18.0,  1.20, 0.56,                1.24, 0.14],
          [18.8,  1.38, 0.30,                1.38, 0.12],
          [24,    1.55, 0.06,                1.54, 0.10]],
  across: [[0,    1.12, 0.05,                1.10, 0.08],
          [0.6,   1.08, 0.08,                1.04, 0.10],
          [2.3,   0.84, 0.18,                0.77, 0.16],
          [3.0,   0.74, 0.35,                0.66, 0.21],
          [4.4,   0.45, 0.48,                0.40, 0.26],
          [5.8,   0.14, 0.50,                0.16, 0.29],
          [7.0,   0.00, 0.50,                0.04, 0.29],
          [16.6,  0.00, 0.50,                0.04, 0.29],
          [18.1,  0.21, 0.48,                0.30, 0.27],
          [19.5,  0.53, 0.46,                0.62, 0.21],
          [20.7,  0.80, 0.45,                0.86, 0.14],
          [21.6,  0.96, 0.45,                0.99, 0.11],
          [22.4,  1.08, 0.24,                1.10, 0.10],
          [24,    1.12, 0.05,                1.10, 0.08]],
  knocks: [[9.2, 3.4, 1.2, 0.05], [17.7, 5, 0.7, 0.04], [21.4, 5, 0.6, 0.03]],
});
const LATE = 0.35; // the right half divides, and closes up again, this much after the left one
// Which way each half divides: not quite upright, and not quite flat to the picture.
const LEFT = [0.20, 0.94, 0.28], RIGHT = [-0.16, 0.95, -0.27];
const SKIN = (4 / 3) * Math.PI * 2, CORES = SKIN * 0.5 ** 3; // two cells of radius 1, or four smaller ones, with cores half as wide

/** A smooth curve through the keys, round and round, that never overshoots them. */
function curve(keys, t, c) {
  const n = keys.length - 1; t -= Math.floor(t / keys[n][0]) * keys[n][0];
  const rise = (i) => (keys[i + 1][c] - keys[i][c]) / (keys[i + 1][0] - keys[i][0]);
  const slope = (i) => { const back = rise((i - 1 + n) % n), on = rise(i % n); return back * on <= 0 ? 0 : (2 * back * on) / (back + on); };
  let i = 0; while (i < n - 1 && t >= keys[i + 1][0]) i++;
  const [a, b] = [keys[i], keys[i + 1]], h = b[0] - a[0], x = (t - a[0]) / h;
  return a[c] * (1 + 2 * x) * (1 - x) ** 2 + slope(i) * h * x * (1 - x) ** 2 + b[c] * x * x * (3 - 2 * x) + slope(i + 1) * h * x * x * (x - 1);
}
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** What is left of a knock at time `at`: a wobble that dies away. */
const ring = (t, at, speed, fade) => (t < at ? 0 : Math.sin((t - at) * speed) * Math.exp(-(t - at) / fade) * smooth(at, at + 0.5, t));

/** The moment as plain numbers, which can be blended: along, left half, right half (4 each), stretch, share of `FOUR`. */
export function moment(plan, clock) {
  const t = clock - Math.floor(clock / plan.round) * plan.round, four = (keys, at) => [1, 2, 3, 4].map((c) => curve(keys, at, c));
  const wobble = plan.knocks.reduce((sum, [at, speed, fade, size]) => sum + size * ring(t, at, speed, fade), 0) * (1 - smooth(plan.round - 2, plan.round, t));
  return [...four(plan.along, t), ...(plan.across ? [...four(plan.across, t), ...four(plan.across, t - LATE)] : [0, 0, 0, 0, 0, 0, 0, 0]), 1 + wobble, plan.across ? 1 : 0];
}
export const blend = (a, b, share) => a.map((v, i) => v + (b[i] - v) * share);
/** How far the inside has rolled: slowly, and faster while there is only one cell. */
export function turn(plan, clock) { const rounds = Math.floor(clock / plan.round); return clock * plan.pace + 1.5 * (rounds + smooth(...plan.roll, clock - rounds * plan.round)); }

/** Radii for a moment, so that nothing is gained or lost. First as if neither half were divided, then each half by itself. */
export function shape(m, turned = 0) {
  const [d, k, coreD, coreK] = m, r = radiusFor(SKIN, d, k), coreR = radiusFor(CORES, coreD, coreK), ball = (x) => (4 / 3) * Math.PI * x ** 3;
  const half = (way, at, whole) => { const [e, soft] = [m[at], m[at + 1]]; return { off: way.map((v) => v * e), e, soft, r: e < 1e-4 ? whole - soft / 4 : radiusFor(ball(whole), e, soft) }; };
  return {
    d, k, r, coreD, coreK, coreR, left: half(LEFT, 4, r), right: half(RIGHT, 8, r), coreLeft: half(LEFT, 6, coreR), coreRight: half(RIGHT, 10, coreR),
    stretch: m[12], four: m[13], // stretch: longer along the line between the halves, thinner across
    spread: smooth(0, 1, (m[4] + m[8]) / 2.24), turn: turned,
  };
}
export const state = (clock, plan = TWO) => shape(moment(plan, clock), turn(plan, clock));

/** Where in `plan` the cells look, and move, most like they do at `clock` in `from`. */
export function alike(plan, from, clock) {
  const now = [moment(from, clock), moment(from, clock + 0.5)]; let best = 0, least = Infinity;
  for (let t = 0; t < plan.round; t += 0.1) {
    const off = [0, 0.5].reduce((sum, later, i) => { const m = moment(plan, t + later); return sum + Math.abs(m[0] - now[i][0]) + Math.abs(m[4] - now[i][4]); }, 0);
    if (off < least) { least = off; best = t; }
  }
  return best;
}
