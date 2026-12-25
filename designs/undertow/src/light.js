// The colour and brightness of something glowing at a given temperature: Planck's law seen through the eye's colour curves.

export const COOLEST = 700, HOTTEST = 40000, SIZE = 256;

// Fits of the CIE 1931 curves by Wyman, Sloan and Shirley (2013). Wavelengths in nanometres.
const bump = (x, m, s1, s2) => Math.exp(-0.5 * ((x - m) / (x < m ? s1 : s2)) ** 2);
const eye = (l) => [
  1.056 * bump(l, 599.8, 37.9, 31.0) + 0.362 * bump(l, 442.0, 16.0, 26.7) - 0.065 * bump(l, 501.1, 20.4, 26.2),
  0.821 * bump(l, 568.8, 46.9, 40.5) + 0.286 * bump(l, 530.9, 16.3, 31.1),
  1.217 * bump(l, 437.0, 11.8, 36.0) + 0.681 * bump(l, 459.0, 26.0, 13.8),
];

/** rgb: linear sRGB with a luminance of 1. brightness: luminance, compared with 4500 K. */
export function glow(T) {
  const xyz = [0, 0, 0];
  for (let l = 380; l <= 780; l += 5) {
    const power = (l / 560) ** -5 / Math.expm1(1.4387769e7 / (l * T));
    eye(l).forEach((e, i) => { xyz[i] += e * power; });
  }
  const [x, y, z] = xyz.map((v) => v / xyz[1]);
  const rgb = [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z].map((v) => Math.max(v, 0));
  const level = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  return { rgb: rgb.map((v) => v / level), brightness: xyz[1] / reference };
}
let reference = 1;
reference = glow(4500).brightness;

/** For the graphics card: colour, and log2 of the brightness, evenly spaced in the logarithm of the temperature. */
export function glowTable() {
  const out = new Float32Array(SIZE * 4);
  for (let i = 0; i < SIZE; i++) { const { rgb, brightness } = glow(COOLEST * (HOTTEST / COOLEST) ** (i / (SIZE - 1))); out.set([...rgb, Math.log2(brightness)], i * 4); }
  return out;
}
