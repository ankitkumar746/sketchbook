// The light gathered along a line of sight through a ball-shaped cloud, worked out here once and only looked up by the shader.
import { START } from './electrons.js';
import { SAMPLES, STEP } from './grid.js';

export const WIDE = 128, HIGH = 80, LONG = (SAMPLES - 1) * STEP, FAR = 14; // table: distance to the nucleus, by u
const half = 0.5 / WIDE, light = new Float32Array(SAMPLES * 3), out = new Float32Array(WIDE * HIGH * 4), COSH = Float64Array.from({ length: HIGH }, (_, j) => Math.log(Math.cosh((j * FAR) / (HIGH - 1))));
/** Where the table's first distance is and how long it is, so that the shader can look up the middle of each column. */
export const TABLE = [START - LONG * half / (1 - 2 * half), LONG / (1 - 2 * half), FAR, 1 / HIGH];
/** shells: with .chance (electrons per step in ln r). tones: [r, g, b] for each. Shells much larger than the picture are left out: one looks past them. */
export function sums(shells, tones, span) {
  light.fill(0); const far = (Math.log(span) - START) / STEP;
  shells.forEach((s, k) => { const [r, g, b] = tones[k]; for (let i = 0; i < SAMPLES; i++) { const past = Math.min(1, Math.max(0, ((i - far) * STEP + 1.0) / 1.75)), v = s.chance[i] * (1 - past * past * (3 - 2 * past)); light[i * 3] += v * r; light[i * 3 + 1] += v * g; light[i * 3 + 2] += v * b; } });
  const du = FAR / (HIGH - 1);
  for (let i = 0; i < WIDE; i++) {
    const at = (i / (WIDE - 1)) * (SAMPLES - 1); let r = 0, g = 0, b = 0, r0 = 0, g0 = 0, b0 = 0;
    for (let j = 0; j < HIGH; j++) {
      const x = at + COSH[j] / STEP; let r1 = 0, g1 = 0, b1 = 0;
      if (x < SAMPLES - 1) { const n = Math.floor(x), t = x - n, p = n * 3; r1 = light[p] + (light[p + 3] - light[p]) * t; g1 = light[p + 1] + (light[p + 4] - light[p + 1]) * t; b1 = light[p + 2] + (light[p + 5] - light[p + 2]) * t; }
      if (j) { r += (r0 + r1) * du / 2; g += (g0 + g1) * du / 2; b += (b0 + b1) * du / 2; } r0 = r1; g0 = g1; b0 = b1;
      const q = (j * WIDE + i) * 4; out[q] = r; out[q + 1] = g; out[q + 2] = b; out[q + 3] = 1;
    }
  }
  return out;
}
/** Light of one shell for a line of sight that passes at distance r (fm): used to find what is under the pointer. */
export function through(chance, r) {
  const at = (Math.log(r) - START) / STEP; let sum = 0;
  for (let u = 0.1; u < FAR; u += 0.2) { const x = at + Math.log(Math.cosh(u)) / STEP; if (x >= SAMPLES - 1) break; if (x >= 0) sum += chance[Math.floor(x)] * 0.4; }
  return sum;
}
