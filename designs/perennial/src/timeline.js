// Everything the scroll controls, as pure functions of progress p (0..1).
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

/** How far along a stem has grown. The stem shader uses the same curve, so flower heads ride the tip. */
export const growth = (p, t0, t1) => {
  const x = clamp01((p - t0) / (t1 - t0));
  return x * x * (3 - 2 * x);
};
/** Inverse of growth: the scroll position at which the tip reaches t. */
export const reachedAt = (t, t0, t1) => t0 + (t1 - t0) * (0.5 - Math.sin(Math.asin(1 - 2 * clamp01(t)) / 3));

/** Skull position, turn and camera. One full turn: faces the viewer at the start and at the end. */
export function pose(p) {
  p = clamp01(p);
  const x = clamp01(p / 0.8), turn = smooth(0, 1, x ** 0.75); // the last quarter of the turn is the slowest
  const sway = Math.sin(Math.PI * x) ** 2; // leans a little on the way round, upright at both ends
  return {
    y: mix(-1.78, 0.02, smooth(0, 0.42, p)) + 0.2 * smooth(0.8, 1, p),
    yaw: 2 * Math.PI * (1 - turn),
    pitch: 0.1 * sway,
    roll: -0.06 * sway,
    distance: mix(7.4, 6.9, smooth(0.05, 0.55, p)) + 0.75 * smooth(0.5, 1, p),
  };
}

/** 1 once the skull is up and can be turned by hand. */
export const handed = (p) => smooth(0.78, 0.86, p);

/** Light level: 0 is dusk, 1 is dawn. */
export const mood = (p) => smooth(0.3, 0.92, p);
/** Loose petals only start once flowers are open. */
export const petalFall = (p) => smooth(0.86, 0.98, p);
