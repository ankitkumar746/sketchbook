// The outline of the two cells along the line between their centres. shaders.js draws the same shape, with lumps added.
// d: half the distance between the centres, k: how softly the two flow into each other, r: radius of each.
export function join(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - (h * h * k) / 4; }
const outside = (x, y, d, k, r) => join(Math.hypot(x + d, y) - r, Math.hypot(x - d, y) - r, k);

/** How thick the shape is at x, measured from the axis. 0 where there is nothing. */
export function thickness(x, d, k, r) {
  if (outside(x, 0, d, k, r) >= 0) return 0;
  let lo = 0, hi = r + k;
  for (let i = 0; i < 16; i++) { const y = (lo + hi) / 2; if (outside(x, y, d, k, r) < 0) lo = y; else hi = y; }
  return lo;
}
export function volume(d, k, r, slices = 28) {
  const end = d + r + k / 4, step = end / slices; let sum = 0;
  for (let i = 0; i < slices; i++) sum += thickness((i + 0.5) * step, d, k, r) ** 2;
  return 2 * Math.PI * sum * step;
}
/** The radius that gives both cells together the wanted volume: nothing is gained or lost when they merge. */
export function radiusFor(wanted, d, k) {
  let r = Math.cbrt(wanted / 6);
  for (let i = 0; i < 8; i++) { // Newton's method; three rounds are usually enough
    const v = volume(d, k, r), slope = (volume(d, k, r + 0.01) - v) / 0.01, change = (wanted - v) / Math.max(slope, 0.1);
    r = Math.max(0.05, r + change); if (Math.abs(change) < 2e-5) break;
  }
  return r;
}
