// Seeded randomness: the garden must be identical on every load.
// Generator: mulberry32 by Tommy Ettinger, public domain.
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (a, b) => a + (b - a) * next();
  next.pick = (list) => list[Math.floor(next() * list.length)];
  return next;
}

// Scrambles the bits of a whole number. The constants are digits of the square roots of 2, 3 and 5.
const stir = (h) => {
  h = Math.imul(h ^ (h >>> 15), 0x6a09e667);
  h = Math.imul(h ^ (h >>> 13), 0xbb67ae85);
  return h ^ (h >>> 16);
};
const hash = (x, y, z) => (stir(x + stir(y + stir(z + 0x3c6ef373))) >>> 0) / 4294967296;
/** The same scramble for shaders. */
export const STIR = /* glsl */ `
uint stir(uint h){ h = (h ^ (h >> 15)) * 0x6a09e667u; h = (h ^ (h >> 13)) * 0xbb67ae85u; return h ^ (h >> 16); }
`;
const fade = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

/** Smooth 3D value noise, 0..1. */
export function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const u = fade(x - X), v = fade(y - Y), w = fade(z - Z);
  const row = (j, k) => mix(hash(X, Y + j, Z + k), hash(X + 1, Y + j, Z + k), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
}
