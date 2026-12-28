import test from 'node:test';
import assert from 'node:assert/strict';
import { distance, thickness, volume } from '../src/shape.js';
import { FOUR, TWO, alike, blend, moment, shape, state } from '../src/timeline.js';

const neck = (s) => thickness(0, s.d, s.k, s.r), pairNeck = (h) => thickness(0, h.e, h.soft, h.r);
const times = (plan) => Array.from({ length: Math.floor(plan.round * 10) }, (_, i) => i / 10);
const numbers = (s) => [s.d, s.k, s.r, s.coreD, s.coreK, s.coreR, s.stretch, s.turn, ...[s.left, s.right, s.coreLeft, s.coreRight].flatMap((h) => [...h.off, h.r, h.soft])];
/** The volume of any shape, by counting points in a box. */
function amount(s, step = 0.07) {
  let n = 0; for (let x = -3 + step / 2; x < 3; x += step) for (let y = -2.2 + step / 2; y < 2.2; y += step) for (let z = -1.7 + step / 2; z < 1.7; z += step) if (distance([x, y, z], s) < 0) n++;
  return n * step ** 3;
}

test('two: nothing is gained or lost when they merge or split', () => {
  const all = times(TWO).map((t) => { const s = state(t); return volume(s.d, s.k, s.r, 400); });
  assert.ok(Math.max(...all) / Math.min(...all) < 1.012, `${Math.min(...all)} to ${Math.max(...all)}`);
});
test('four: nothing is gained or lost either, nor on the way from two to four', () => {
  const all = Array.from({ length: 24 }, (_, i) => amount(state(i, FOUR)));
  for (const share of [0.3, 0.6]) all.push(amount(shape(blend(moment(TWO, 9), moment(FOUR, 20.5), share))));
  assert.ok(Math.max(...all) / Math.min(...all) < 1.04, all.map((v) => v.toFixed(2)).join(' '));
});
for (const [name, plan] of [['two', TWO], ['four', FOUR]]) {
  test(`${name}: the end of a round flows into the next`, () => {
    const [a, b, c] = [-0.01, 0, 0.01].map((x) => numbers(state(plan.round + x, plan)));
    b.forEach((v, i) => { assert.ok(Math.abs(v - a[i]) < 0.005, `${i} jumps`); assert.ok(Math.abs(v - a[i] - (c[i] - v)) < 0.001, `${i} jerks`); });
  });
  test(`${name}: nothing jumps during a round`, () => {
    for (const t of times(plan)) { const a = numbers(state(t, plan)), b = numbers(state(t + 0.02, plan)); a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.045, `${i} at ${t}`)); }
  });
  test(`${name}: the halves touch once, become one round cell, and part once`, () => {
    const joined = times(plan).filter((t) => neck(state(t, plan)) > 0);
    assert.ok(Math.abs(joined[0] - plan.fuse) < 0.6, `touch at ${joined[0]}`); assert.ok(Math.abs(joined.at(-1) - plan.pinch) < 0.6, `part at ${joined.at(-1)}`);
    assert.equal(joined.length, Math.round((joined.at(-1) - joined[0]) * 10) + 1);
    const one = state((plan.along[6][0] + plan.along[7][0]) / 2, plan); assert.ok(Math.abs(neck(one) - Math.cbrt(2)) < 0.02, `${neck(one)}`);
  });
  test(`${name}: when they split, the cores part before the skin`, () => {
    const apart = times(plan).find((t) => { const s = state(t, plan); return t > plan.along[7][0] && thickness(0, s.coreD, s.coreK, s.coreR) === 0; });
    assert.ok(apart < plan.pinch - 0.6, `cores part at ${apart}`);
  });
}
test('four: four cells become two, one, two and four again', () => {
  const counts = times(FOUR).map((t) => { const s = state(t, FOUR); return neck(s) > 0 ? 1 : (pairNeck(s.left) > 0 ? 1 : 2) + (pairNeck(s.right) > 0 ? 1 : 2); });
  assert.deepEqual(counts.filter((n, i) => n !== counts[i - 1]), [4, 3, 2, 1, 2, 3, 4]);
});
test('changing between two and four goes on from a similar shape', () => {
  for (const t of [1, 8, 12, 15, 21, 26]) { const a = moment(TWO, t), b = moment(FOUR, alike(FOUR, TWO, t)); assert.ok(Math.abs(a[0] - b[0]) < 0.3, `${t}: ${a[0]} to ${b[0]}`); }
});
