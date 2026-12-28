import test from 'node:test';
import assert from 'node:assert/strict';
import { thickness, volume } from '../src/shape.js';
import { FUSE, PINCH, ROUND, state } from '../src/timeline.js';

const neck = (s) => thickness(0, s.d, s.k, s.r);
const times = Array.from({ length: ROUND * 10 }, (_, i) => i / 10);

test('nothing is gained or lost when they merge or split', () => {
  const all = times.map((t) => { const s = state(t); return volume(s.d, s.k, s.r, 400); });
  assert.ok(Math.max(...all) / Math.min(...all) < 1.012, `${Math.min(...all)} to ${Math.max(...all)}`);
});
test('the end of a round flows into the next', () => {
  const [a, b, c] = [state(ROUND - 0.01), state(ROUND), state(ROUND + 0.01)];
  for (const key of ['d', 'k', 'r', 'coreD', 'coreK', 'coreR', 'stretch', 'turn']) {
    assert.ok(Math.abs(b[key] - a[key]) < 0.005, `${key} jumps`);
    assert.ok(Math.abs(b[key] - a[key] - (c[key] - b[key])) < 0.001, `${key} jerks`);
  }
});
test('nothing jumps during a round', () => {
  for (const t of times) { const a = state(t), b = state(t + 0.02); for (const key of ['d', 'k', 'r', 'coreD', 'coreR', 'stretch', 'turn']) assert.ok(Math.abs(a[key] - b[key]) < 0.03, `${key} at ${t}`); }
});
test('they touch once, become one round cell, and part once', () => {
  const joined = times.filter((t) => neck(state(t)) > 0);
  assert.ok(Math.abs(joined[0] - FUSE) < 0.6, `touch at ${joined[0]}`);
  assert.ok(Math.abs(joined.at(-1) - PINCH) < 0.6, `part at ${joined.at(-1)}`);
  assert.equal(joined.length, Math.round((joined.at(-1) - joined[0]) * 10) + 1);
  const one = state(15.5); assert.ok(Math.abs(neck(one) - Math.cbrt(2)) < 0.02, `${neck(one)}`);
});
test('when they split, the cores part before the skin', () => {
  const apart = times.find((t) => { const s = state(t); return t > 17 && thickness(0, s.coreD, s.coreK, s.coreR) === 0; });
  assert.ok(apart < PINCH - 1.5, `cores part at ${apart}`);
});
