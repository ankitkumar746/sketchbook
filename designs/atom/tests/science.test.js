import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { decode, look, scatter, surface, within } from '../src/electrons.js';
import { SOURCES, describe } from '../src/facts.js';
import { SHAPES, boxes } from '../src/harmonics.js';
import { chargeRadius, edge, pack, quarks } from '../src/nucleus.js';
import { find, place } from '../src/chooser.js';
import { SAMPLES, STEP } from '../src/grid.js';
import { FAR, HIGH, WIDE, sums } from '../src/sums.js';
import { Atom, parse } from '../tools/dft.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')), elements = read('src/elements.json'), nist = read('tests/nist.json'), atoms = elements.map((e) => decode(read(`public/radial/${e.z}.json`)));
const CORES = { Ne: 10, Ar: 18, Kr: 36, Cd: 48, Xe: 54, Hg: 80, Rn: 86 };

test('the solver agrees with NIST for elements 1 to 92: total energies to 1 part in 500 million, orbital energies to 0.00001 hartree', () => {
  let total = 0, level = 0, levels = 0;
  for (const [z, { total: known, levels: want, ours }] of Object.entries(nist)) {
    total = Math.max(total, Math.abs((ours[0] - known) / known)); const names = atoms[z - 1].subshells.map((s) => s.name); assert.deepEqual([...names].sort(), Object.keys(want).sort(), `${z}: same subshells as NIST`);
    names.forEach((n, i) => { level = Math.max(level, Math.abs(ours[i + 1] - want[n])); levels++; });
  }
  assert.equal(Object.keys(nist).length, 92); assert.ok(level < 1e-5, `worst orbital ${level}`); assert.ok(total < 1e-6, `worst total ${total}`); assert.ok(total < 2e-9); console.log(`worst total 1 part in ${Math.round(1 / total)}, worst of ${levels} orbital energies ${level.toExponential(1)} hartree`);
});
test('the stored energies are what the solver gives today', () => {
  for (const [z, config] of [[2, '1s2'], [18, '1s2.2s2.2p6.3s2.3p6'], [79, '1s2.2s2.2p6.3s2.3p6.3d10.4s2.4p6.4d10.4f14.5s2.5p6.5d10.6s1']]) { const { energy } = new Atom(z, parse(config)).solve(); assert.ok(Math.abs(energy.total - nist[z].ours[0]) < 2e-6 * z, `${z}`); }
});
test('every element has all its electrons, and every subshell holds one electron\'s worth of chance', () => {
  assert.equal(elements.length, 118);
  elements.forEach((e, i) => {
    const a = atoms[i]; assert.equal(a.subshells.reduce((s, x) => s + x.occ, 0), e.z); assert.ok(Math.abs(within(a, 1e9) - e.z) < 1e-3 * e.z);
    for (const s of a.subshells) { assert.ok(s.occ <= 4 * s.l + 2 && s.l < s.n && s.energy < 0); const nodes = [...s.wave].filter((v, k, w) => k && Math.abs(v) > 2e-4 && Math.sign(v) !== Math.sign(w.slice(0, k).findLast((x) => Math.abs(x) > 2e-4) ?? v)).length; assert.ok(nodes <= s.n - s.l - 1, `${e.sym} ${s.name}: ${nodes} zeros`); }
    const m = e.config.match(/^\[(\w+)\]/), rest = [...e.config.replace(/\[\w+\]/, '').matchAll(/\d[spdf](\d*)/g)].reduce((n, x) => n + Number(x[1] || 1), 0); assert.equal((m ? CORES[m[1]] : 0) + rest, e.z, e.config);
  });
});
test('hydrogen is exact: 13.6 eV, most likely at the Bohr radius, chance inside it 1 - 5/e²', () => {
  const [s] = atoms[0].subshells; assert.ok(Math.abs(s.energy + 13.606) < 0.001); assert.ok(Math.abs(s.peak - 52918) < 60); assert.ok(Math.abs(within(atoms[0], 52917.7) - (1 - 5 / Math.E ** 2)) < 0.004);
});
test('the known exceptions among the configurations', () => { for (const [sym, end] of [['Cr', '3d5 4s'], ['Cu', '3d10 4s'], ['Pd', '4d10'], ['La', '5d 6s2'], ['Gd', '4f7 5d 6s2'], ['Au', '4f14 5d10 6s'], ['U', '5f3 6d 7s2'], ['Lr', '5f14 7s2 7p']]) assert.ok(elements.find((e) => e.sym === sym).config.endsWith(end), sym); });
test('orbital shapes: each holds one electron, none overlaps another, and a full subshell is round', () => {
  const n = 40000, points = Array.from({ length: n }, (_, i) => { const z = 1 - (2 * i + 1) / n, a = i * Math.PI * (3 - Math.sqrt(5)), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; }), all = SHAPES.flat();
  all.forEach((a, i) => all.slice(0, i + 1).forEach((b) => { const v = points.reduce((s, p) => s + a.at(...p) * b.at(...p), 0) * 4 * Math.PI / n; assert.ok(Math.abs(v - (a === b ? 1 : 0)) < 1e-3, `${a.name} ${b.name} ${v}`); }));
  SHAPES.forEach((row, l) => { assert.equal(row.length, 2 * l + 1); for (const p of points.slice(0, 200)) assert.ok(Math.abs(row.reduce((s, x) => s + x.at(...p) ** 2, 0) - (2 * l + 1) / (4 * Math.PI)) < 1e-5); });
});
test('Hund\'s rule', () => { assert.deepEqual(boxes(1, 2), [1, 1, 0]); assert.deepEqual(boxes(1, 4), [2, 1, 1]); assert.deepEqual(boxes(2, 5), [1, 1, 1, 1, 1]); assert.deepEqual(boxes(2, 10), [2, 2, 2, 2, 2]); });
test('the dots follow the chance, and three quarters of them lie inside an orbital\'s surface', () => {
  const s = atoms[78].subshells.find((x) => x.name === '5d'), d = scatter(atoms[78], { subshell: s, m: 2 }), n = d.length / 6, half = s.below.findIndex((v) => v >= 0.5); let inside = 0; for (let i = 0; i < n; i++) if ((d[i * 6 + 3] - Math.log(1e-4 * 52917.7)) / STEP < half) inside++;
  assert.ok(Math.abs(inside / n - 0.5) < 0.03, inside / n); const { radial, level } = surface(s, 2, d); let held = 0; for (let i = 0; i < n; i++) { const x = (d[i * 6 + 3] - Math.log(1e-4 * 52917.7)) / STEP, k = Math.floor(x); if (Math.abs(radial[k] * SHAPES[2][2].at(d[i * 6], d[i * 6 + 1], d[i * 6 + 2])) >= level) held++; } assert.ok(Math.abs(held / n - 0.75) < 0.03, held / n);
});
test('the looked-up light along a line equals the sum along that line', () => {
  const s = atoms[0].subshells[0], t = sums([{ chance: s.chance }], [[1, 1, 1]], 1e9), b = 60000, col = Math.round(((Math.log(b) - Math.log(1e-4 * 52917.7)) / STEP / (SAMPLES - 1)) * (WIDE - 1)), real = Math.exp((col / (WIDE - 1)) * (SAMPLES - 1) * STEP) * 1e-4 * 52917.7; let sum = 0;
  for (let x = 0; x < 2e6; x += 50) { const r = Math.hypot(real, x + 25); sum += look(s.chance, r) / r * 50; } assert.ok(Math.abs(t[((HIGH - 1) * WIDE + col) * 4] / sum - 1) < 0.01, `${t[((HIGH - 1) * WIDE + col) * 4]} ${sum}`); assert.equal(FAR, 14);
});
test('nuclei: the right number of protons, the measured charge radius, no two nucleons in one place', () => {
  for (const [sym, i] of [['He', 0], ['C', 0], ['Fe', 0], ['Au', 0], ['U', 0], ['Og', 0]]) {
    const e = elements.find((x) => x.sym === sym), [A, , , r] = e.iso[i], p = pack(e.z, A, r); assert.equal(p.length, A); assert.equal(p.filter((x) => x.proton).length, e.z);
    const rms = Math.sqrt(p.reduce((s, x) => s + x.at[0] ** 2 + x.at[1] ** 2 + x.at[2] ** 2, 0) / A + 0.84075 ** 2); assert.ok(Math.abs(rms / chargeRadius(A, r) - 1) < 0.01, `${sym} ${rms}`);
    let least = 9; p.forEach((a, k) => p.slice(0, k).forEach((b) => { least = Math.min(least, Math.hypot(...a.at.map((v, j) => v - b.at[j]))); })); assert.ok(least > 1.1, `${sym} ${least}`);
  }
  const gold = elements[78].iso[0], density = 197 / (4 / 3 * Math.PI * edge(gold[3]) ** 3); assert.ok(density > 0.12 && density < 0.18, `${density} nucleons per fm³`);
});
test('isotopes: known shares, and none claimed for elements without stable ones', () => {
  const iso = (sym) => elements.find((e) => e.sym === sym).iso; assert.equal(iso('Fe')[0][0], 56); assert.equal(iso('U')[0][0], 238); assert.equal(iso('Pb')[0][0], 208); assert.equal(iso('Tc')[0][1], 0);
  elements.forEach((e) => { const sum = e.iso.reduce((s, x) => s + x[1], 0); assert.ok(sum === 0 || Math.abs(sum - 100) < 0.35, `${e.sym} ${sum}`); e.iso.forEach(([A]) => assert.ok(A >= e.z)); });
});
test('three quarks: charges add up, colours always differ, all inside the nucleon', () => {
  for (let t = 0; t < 60; t += 0.37) for (const proton of [true, false]) { const q = quarks(proton, 3, t); assert.equal(Math.round(q.reduce((s, x) => s + (x.up ? 2 : -1), 0) / 3), proton ? 1 : 0); assert.equal(new Set(q.map((x) => x.charge)).size, 3); q.forEach((x) => assert.ok(Math.hypot(...x.at) < 0.7)); }
});
test('every part has words and a source; every source has an address', () => {
  Object.values(SOURCES).forEach(([name, url]) => assert.ok(name && url.startsWith('https://')));
  elements.forEach((element, i) => {
    const atom = atoms[i], q = { element, atom, isotope: element.iso[0], radius: 1, measured: element.iso[0][3] > 0, ratio: 1e4, inside: 0.1, proton: true, quark: 'up' }, parts = [...atom.shells.map((s) => ({ kind: 'shell', n: s.n })), ...atom.subshells.map((_, index) => ({ kind: 'subshell', index })), ...['nucleus', 'proton', 'neutron', 'up', 'down', 'gluons', 'pairs'].map((kind) => ({ kind }))];
    for (const [s, level] of [...parts.map((p) => [p, 'atom']), ...['atom', 'between', 'nucleus', 'nucleon', 'quark'].map((l) => [null, l])]) { const d = describe(s, { ...q, level }); assert.ok(d.title && (d.text || d.facts.length) && d.sources.length && d.sources.every((k) => SOURCES[k]), `${element.sym} ${JSON.stringify(s)} ${level}`); assert.ok(!JSON.stringify(d).match(/undefined|NaN|null/), JSON.stringify(d)); }
  });
});
test('the table: every element has its own place, and can be found', () => {
  assert.equal(new Set(elements.map((e) => place(e.z).join())).size, 118); assert.deepEqual(place(79), [11, 6]); assert.deepEqual(place(26), [8, 4]); assert.deepEqual(place(118), [18, 7]);
  for (const [t, sym] of [['gold', 'Au'], ['au', 'Au'], ['79', 'Au'], ['c', 'C'], ['tin', 'Sn'], ['uran', 'U']]) assert.equal(find(elements, t)[0].sym, sym, t); assert.equal(find(elements, 'xyzzy').length, 0);
});
