// The electrons of one element, from its table in public/radial/. Distances in fm unless said otherwise.
import { BOHR, FIRST, SAMPLES, STEP } from './grid.js';
import { SHAPES } from './harmonics.js';

export const BOHR_FM = BOHR * 1e15, START = Math.log(FIRST * BOHR_FM); // logarithm of the first distance, in fm
export const LETTERS = 'spdf', dots = 26000;
const cache = new Map();

export function dice(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function decode(rows) {
  const subshells = rows.map(({ n, l, occ, E, peak, top, P }) => {
    const raw = atob(P), ints = new Int16Array(Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer), wave = Float32Array.from(ints, (v) => (v / 32767) * top);
    // Chance per step in the logarithm of the distance: P² r. The tables are in bohr, and so is the chance: it has no unit after multiplying by r.
    const chance = wave.map((p, i) => p * p * FIRST * Math.exp(i * STEP)), below = new Float32Array(SAMPLES); let sum = 0;
    for (let i = 0; i < SAMPLES; i++) { sum += (chance[i] + (chance[i - 1] ?? 0)) * STEP / 2; below[i] = sum; }
    return { n, l, occ, name: `${n}${LETTERS[l]}`, energy: E * 27.211386245981, peak: peak * BOHR_FM, wave, chance: chance.map((v) => v / sum), below: below.map((v) => v / sum) };
  });
  const shells = [...new Set(subshells.map((s) => s.n))].map((n) => {
    const own = subshells.filter((s) => s.n === n), count = own.reduce((s, x) => s + x.occ, 0), chance = new Float32Array(SAMPLES);
    for (const s of own) for (let i = 0; i < SAMPLES; i++) chance[i] += s.occ * s.chance[i];
    let top = 0; chance.forEach((v, i) => { if (v * Math.exp(-i * STEP) > chance[top] * Math.exp(-top * STEP)) top = i; }); // most likely distance: chance per length, not per step
    return { n, own, count, chance, peak: Math.exp(START + top * STEP) };
  });
  const outer = subshells.reduce((a, b) => (b.peak > a.peak ? b : a));
  return { subshells, shells, outer, reach: distanceFor(outer, 0.92) };
}
/** Within which distance an electron of this subshell is found with the given chance. */
export function distanceFor(s, share) { let i = s.below.findIndex((v) => v >= share); if (i < 1) i = 1; return Math.exp(START + (i - 1 + (share - s.below[i - 1]) / (s.below[i] - s.below[i - 1] || 1)) * STEP); }
/** How many electrons are, on average, within a distance. */
export function within(atom, r) {
  const x = (Math.log(r) - START) / STEP;
  return atom.subshells.reduce((sum, s) => { if (x <= 0) return sum + s.occ * s.below[0] * Math.exp(x * STEP * (2 * s.l + 3)); const i = Math.min(SAMPLES - 2, Math.floor(x)), t = Math.min(1, x - i); return sum + s.occ * (s.below[i] + (s.below[i + 1] - s.below[i]) * t); }, 0);
}
/** A table's value at a distance; nothing outside it. */
export function look(table, r) { const x = (Math.log(r) - START) / STEP; if (x < 0) return table[0] * Math.exp(3 * x * STEP); if (x >= SAMPLES - 1) return 0; const i = Math.floor(x); return table[i] + (table[i + 1] - table[i]) * (x - i); }
/** Places where the electrons could be found: direction, logarithm of the distance, subshell, sign of the wave. Each subshell gets dots by its share of electrons. */
export function scatter(atom, only) {
  const roll = dice(atom.shells.length * 1000 + atom.subshells.length), out = new Float32Array(dots * 6), list = only ? [only.subshell] : atom.subshells, all = list.reduce((s, x) => s + x.occ, 0), shape = only && SHAPES[only.subshell.l][only.m]; let k = 0, given = 0, done = 0;
  const most = shape ? Math.max(...Array.from({ length: 4000 }, () => { const d = direction(roll); return shape.at(...d) ** 2; })) * 1.02 : 1;
  const sign = (d, s, i) => (shape && shape.at(...d) * s.wave[i] < 0 ? -1 : 1);
  for (const s of list) {
    given += s.occ; const until = Math.round((dots * given) / all);
    for (; k < until; k++) {
      const u = roll(); let lo = 0, hi = SAMPLES - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s.below[mid] < u) lo = mid; else hi = mid; }
      let d = direction(roll); if (shape) while (shape.at(...d) ** 2 < roll() * most) d = direction(roll);
      out.set([...d, START + (lo + (u - s.below[lo]) / (s.below[hi] - s.below[lo] || 1)) * STEP, atom.subshells.indexOf(s), sign(d, s, lo)], done++ * 6);
    }
  }
  return out;
}
function direction(roll) { const z = roll() * 2 - 1, a = roll() * 2 * Math.PI, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; }
/** The value of |wave| on the surface that encloses the given share of one orbital, as a share of the table's largest value of R. */
export function surface(subshell, m, points, share = 0.75) {
  const { radial, top } = radialTable(subshell), shape = SHAPES[subshell.l][m], n = 4000, values = new Float32Array(n);
  for (let i = 0; i < n; i++) { const k = i * 6; values[i] = Math.abs(valueAt(radial, points[k + 3]) * shape.at(points[k], points[k + 1], points[k + 2])); }
  return { radial, top, level: values.sort()[Math.floor(n * (1 - share))] };
}
const valueAt = (table, ln) => { const x = Math.min(SAMPLES - 1.001, Math.max(0, (ln - START) / STEP)), i = Math.floor(x); return table[i] + (table[i + 1] - table[i]) * (x - i); };
/** R = P / r, scaled for the shader so that it is largest where the outer lobes are. */
export function radialTable(s) {
  const r = Float32Array.from(s.wave, (p, i) => p / Math.exp(i * STEP)); let peak = Math.round((Math.log(s.peak) - START) / STEP);
  const top = Math.abs(r[peak]); return { radial: r.map((v) => Math.max(-50, Math.min(50, v / top))), top };
}
export async function electrons(z) {
  if (!cache.has(z)) { const load = fetch(`./radial/${z}.json`).then((r) => { if (!r.ok) throw new Error(`radial/${z}.json: ${r.status}`); return r.json(); }).then(decode); cache.set(z, load); load.catch(() => cache.delete(z)); if (cache.size > 8) cache.delete(cache.keys().next().value); }
  return cache.get(z);
}
