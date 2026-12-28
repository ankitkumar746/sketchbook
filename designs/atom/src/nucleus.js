// Protons and neutrons, packed. Lengths in fm.
import { dice } from './electrons.js';

export const PROTON = 0.84075; // charge radius: how large the balls are drawn
/** Charge radius of a nucleus: measured, or 1.2 fm times the cube root of A for the edge, which makes sqrt(3/5) of that as a root-mean-square. */
export const chargeRadius = (A, measured) => measured || Math.sqrt(3 / 5) * 1.2 * Math.cbrt(A);
/** Where the edge would be if the nucleus had a sharp one. */
export const edge = (rms) => Math.sqrt(5 / 3) * rms;

/** Places and kinds: [{ at: [x, y, z], proton }]. They are pushed apart like balls, then scaled so that the whole has the measured size. */
export function pack(Z, A, measured) {
  if (A === 1) return [{ at: [0, 0, 0], proton: Z === 1 }];
  const roll = dice(Z * 1000 + A), p = Array.from({ length: A }, () => { let v; do v = [roll() * 2 - 1, roll() * 2 - 1, roll() * 2 - 1]; while (Math.hypot(...v) > 1); return v.map((x) => x * Math.cbrt(A) * 0.62); });
  for (let round = 0; round < 260; round++) { // drawn to the middle ever more weakly, and never closer than 1 to each other
    const pull = 0.03 * (1 - round / 260);
    for (const a of p) for (let k = 0; k < 3; k++) a[k] *= 1 - pull;
    for (let i = 0; i < A; i++) for (let j = 0; j < i; j++) {
      const a = p[i], b = p[j], x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2], d2 = x * x + y * y + z * z; if (d2 >= 1) continue;
      const d = Math.sqrt(d2) + 1e-9, s = (1 - d) * 0.42 / d; a[0] += x * s; a[1] += y * s; a[2] += z * s; b[0] -= x * s; b[1] -= y * s; b[2] -= z * s;
    }
  }
  const mid = [0, 1, 2].map((k) => p.reduce((s, a) => s + a[k], 0) / A); for (const a of p) for (let k = 0; k < 3; k++) a[k] -= mid[k];
  // The charge radius holds the spread of the protons and the size of each proton: r² = spread² + 0.84².
  const spread = Math.sqrt(Math.max(0.3, chargeRadius(A, measured) ** 2 - PROTON ** 2)), now = Math.sqrt(p.reduce((s, a) => s + a[0] ** 2 + a[1] ** 2 + a[2] ** 2, 0) / A);
  const order = p.map((_, i) => i); for (let i = A - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const kind = new Uint8Array(A); order.slice(0, Z).forEach((i) => { kind[i] = 1; });
  return p.map((a, i) => ({ at: a.map((x) => (x * spread) / now), proton: kind[i] === 1 }));
}
const TURNS = [0, 2.094, 4.189];
/** The three valence quarks of a nucleon at time t. Their paths are invented; that they keep within about half a femtometre is not. */
export function quarks(proton, i, t) {
  const u = t * 0.55 + i * 7, places = TURNS.map((a, k) => { const r = 0.36 + 0.10 * Math.sin(u * 0.9 + k * 2.2), b = a + u * 0.5 + 0.45 * Math.sin(u * 0.7 + k * 1.9), h = 0.22 * Math.sin(u * 0.8 + k * 2.6 + 1); return [r * Math.cos(b), h, r * Math.sin(b)]; });
  const mid = [0, 1, 2].map((k) => (places[0][k] + places[1][k] + places[2][k]) / 3);
  return places.map((p, k) => ({ at: p.map((v, j) => v - mid[j]), up: proton ? k < 2 : k < 1, charge: ['red', 'green', 'blue'][(k + swaps(t)) % 3] }));
}
/** Each exchange of a gluon swaps colour charges: the three always differ, so the whole stays neutral. */
const swaps = (t) => Math.floor(t / 2.2) % 3;
