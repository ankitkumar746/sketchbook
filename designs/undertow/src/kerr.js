// Light around a spinning black hole. Lengths are in units of its mass M (G = c = 1).
// shaders.js does the same on the graphics card; the tests check this file, tools/check.mjs checks that the two agree.
//
// The usual equations for a ray (James et al. 2015, appendix A.1) break down at the poles. Measured in "Mino time" and written for
//   u = 1/r,   z = cos(theta),   (x, y) = sin(theta) at the azimuth, seen from a frame that is dragged round by the hole,
// each of them becomes a plain oscillator with no trouble spots, and the path reaches infinity (u = 0) in finite time:
//   u'' = (a² - b² - q) u + 3 ((b - a)² + q) u² - 2 a² q u³
//   z'' = -(q + b² - a² + 2 a² z²) z
//   (x, y)'' = -(q + b² + 2 a² z²) (x, y)
// b and q stay the same along a ray: its angular momentum around the axis, and Carter's constant.

export const horizon = (a) => 1 + Math.sqrt(1 - a * a);
/** Radii of the circular light paths that go with (-) and against (+) the spin. */
export const lightRing = (a, sign) => 2 * (1 + Math.cos((2 / 3) * Math.acos(sign * a)));
/** The closest stable orbit for gas that goes round with the spin. */
export function innermostOrbit(a) {
  const z1 = 1 + Math.cbrt(1 - a * a) * (Math.cbrt(1 + a) + Math.cbrt(1 - a)), z2 = Math.sqrt(3 * a * a + z1 * z1);
  return 3 + z2 - Math.sqrt((3 - z1) * (3 + z1 + 2 * z2));
}

/** What a camera at rest among its surroundings needs to start rays: distance r, angle theta from the axis. */
export function observer(a, r, theta) {
  const s = Math.sin(theta), z = Math.cos(theta);
  const rho = Math.sqrt(r * r + a * a * z * z), delta = r * r - 2 * r + a * a;
  const sigma = Math.sqrt((r * r + a * a) ** 2 - a * a * delta * s * s);
  return { a, r, s, z, rho, delta, alpha: (rho * Math.sqrt(delta)) / sigma, omega: (2 * a * r) / (sigma * sigma), pomega: (sigma * s) / rho };
}

/** Starts a ray that is followed backwards from the camera. look: unit vector (outwards, away from the north pole, along the spin). */
export function startRay(o, [lr, lt, lp]) {
  const energy = 1 / (o.alpha - o.omega * o.pomega * lp);
  const b = -energy * o.pomega * lp, pt = -energy * o.rho * lt;
  const q = pt * pt + o.z * o.z * ((b * b) / (o.s * o.s) - o.a * o.a);
  return {
    b, q, energy, drag: 0,
    y: [1 / o.r, o.z, o.s, 0],
    v: [(-energy * o.rho * Math.sqrt(o.delta) * lr) / (o.r * o.r), o.s * pt, -o.z * pt, -b / o.s],
  };
}

export const force = (a, b, q, [u, z, x, y]) => {
  const k = 2 * a * a * z * z, l = q + b * b;
  return [((a * a - l) + (3 * ((b - a) ** 2 + q) - 2 * a * a * q * u) * u) * u, -(l - a * a + k) * z, -(l + k) * x, -(l + k) * y];
};
/** How fast the hole drags the frame round, for a ray followed backwards. */
export const dragging = (a, b, u) => (-a * u * (2 - a * b * u)) / (1 - 2 * u + a * a * u * u);

/** One Runge-Kutta-Nyström step, 4th order. */
export function step(a, ray, h) {
  const { y, v, b, q } = ray, add = (f) => y.map((_, i) => f(i));
  const k1 = force(a, b, q, y);
  const mid = add((i) => y[i] + (h / 2) * v[i] + ((h * h) / 8) * k1[i]), k2 = force(a, b, q, mid);
  const end = add((i) => y[i] + h * v[i] + ((h * h) / 2) * k2[i]), k3 = force(a, b, q, end);
  const next = add((i) => y[i] + h * v[i] + ((h * h) / 6) * (k1[i] + 2 * k2[i]));
  ray.drag += (h / 6) * (dragging(a, b, y[0]) + 4 * dragging(a, b, mid[0]) + dragging(a, b, next[0]));
  ray.v = add((i) => v[i] + (h / 6) * (k1[i] + 4 * k2[i] + k3[i]));
  ray.y = next;
}

export const STEP = 0.3, STEPS = 60; // STEP: how far round the hole one step goes, in radians
export const stepSize = (b, q) => Math.min(STEP / Math.sqrt(Math.max(q + b * b, 1)), 0.05);

const hermite = (y0, v0, y1, v1, h, t) => y0 + t * (h * v0 + t * (3 * (y1 - y0) - h * (2 * v0 + v1) + t * (2 * (y0 - y1) + h * (v0 + v1))));
/** Where along a step (0..1) a value passes through zero. */
export function crossing(y0, v0, y1, v1, h) {
  let lo = 0, hi = 1, t = y0 / (y0 - y1);
  for (let i = 0; i < 40; i++) { const f = hermite(y0, v0, y1, v1, h, t); if (f * y0 > 0) lo = t; else hi = t; t = (lo + hi) / 2; }
  return t;
}

/**
 * Follows a ray back to where its light came from.
 * hits: where it passes through the plane of the disk, as { r, phi }. sky: the direction it came from, or null if out of the hole.
 */
export function trace(a, ray, h = stepSize(ray.b, ray.q), steps = STEPS) {
  const hits = [], inside = 1 / lightRing(a, -1);
  for (let n = 0; n < steps; n++) {
    const { y, v, drag } = ray;
    step(a, ray, h);
    const at = (i, t) => hermite(y[i], v[i], ray.y[i], ray.v[i], h, t);
    const out = ray.y[0] <= 0 ? crossing(y[0], v[0], ray.y[0], ray.v[0], h) : 1;
    if (y[1] * ray.y[1] < 0) {
      const t = crossing(y[1], v[1], ray.y[1], ray.v[1], h);
      if (t < out) hits.push({ r: 1 / at(0, t), phi: Math.atan2(at(3, t), at(2, t)) + drag + (ray.drag - drag) * t });
    }
    if (ray.y[0] <= 0) {
      // Once more, but exactly as far as infinity: neighbouring rays must agree here to much less than a pixel.
      Object.assign(ray, { y, v, drag }); step(a, ray, h * out);
      const [, z, x, yy] = ray.y, c = Math.cos(ray.drag), s = Math.sin(ray.drag);
      return { hits, sky: [c * x - s * yy, s * x + c * yy, z] };
    }
    if (ray.y[0] > inside && ray.v[0] > 0) return { hits, sky: null };
  }
  return { hits, sky: null, lost: true };
}

/** Frequency received over frequency sent, for gas on a circular orbit at r: its speed and the hole's gravity together. */
export function shift(a, r, b, energy) {
  const w = r ** -1.5;
  return (energy * Math.sqrt(1 - 3 / r + 2 * a * w)) / (1 + a * w - b * w);
}
