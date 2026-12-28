import test from 'node:test';
import assert from 'node:assert/strict';
import { COUNT, Drift, SCRAPS } from '../src/drift.js';
import { state, FOUR, TWO } from '../src/timeline.js';
import { View } from '../src/view.js';

const T = 1, cells = state(T, FOUR), camera = new View().camera(1440, 810, T, cells.spread), [w, h] = camera.lens;
const seen = (drift, clock = T) => Array.from({ length: COUNT }, (_, i) => drift.place(i, clock, cells, camera));
/** A speck in open water, well inside the picture. */
const target = (all) => all.findIndex((s, i) => i >= SCRAPS && !s.inside && s.deep > 7 && s.deep < 10 && Math.abs(s.x / w) > 0.7 && Math.abs(s.x / w) < 0.9 && Math.abs(s.y / h) < 0.7);

test('a click pushes the speck under it gently, and leaves the far ones alone', () => {
  const drift = new Drift(), before = seen(drift), i = target(before), { x, y } = before[i];
  assert.ok(drift.push(x / w - 0.01, y / h, T, cells, camera) >= 1);
  for (let k = 0; k < 180; k++) drift.tick(1 / 60, false);
  const after = seen(drift), went = Math.hypot(after[i].x - x, after[i].y - y) / h;
  assert.ok(went > 0.05 && went < 0.3, `went ${went.toFixed(3)} of half the picture's height`); assert.ok(after[i].x > x, 'away from the click');
  before.forEach((s, j) => { if (Math.hypot(s.x - x, s.y - y) > 0.5 * h + 2 * s.size) assert.ok(Math.hypot(after[j].x - s.x, after[j].y - s.y) < 1e-6, `${j} moved too`); });
});
test('its path stays changed, and the push comes to rest', () => {
  const drift = new Drift(), plain = new Drift(), all = seen(drift), i = target(all); drift.push(all[i].x / w, all[i].y / h, T, cells, camera);
  let felt = 0; for (let k = 0; k < 60 * 200 && drift.pushed; k++) if (drift.tick(1 / 60, true)) felt = k / 60;
  assert.ok(felt > 1 && felt < 12, `felt for ${felt} s`); assert.equal(drift.pushed, false);
  assert.ok(Math.hypot(...[0, 1, 2].map((k) => drift.moved[i * 3 + k] - plain.moved[i * 3 + k])) > 0.2);
});
test('a push takes next to no time', () => {
  const drift = new Drift(); drift.push(0.8, 0, T, cells, camera); const start = performance.now();
  for (let k = 0; k < 600; k++) drift.tick(1 / 60, true);
  assert.ok((performance.now() - start) / 600 < 0.5, `${(performance.now() - start) / 600} ms per picture`);
});
test('no speck is thrown about while the cells merge and split', () => {
  const drift = new Drift(), view = new View(), dt = 1 / 20;
  for (const plan of [TWO, FOUR]) {
    const last = []; let worst = 0, who = -1;
    for (let t = 0; t < plan.round; t += dt) {
      const now = state(t, plan), from = view.camera(1440, 810, t, now.spread);
      for (let i = 0; i < COUNT; i++) {
        const s = drift.place(i, t, now, from), before = last[i]; last[i] = s;
        if (!before || s.inside || before.inside || s.deep < 3 || Math.abs(s.deep - before.deep) > 2 || Math.hypot(s.x - before.x, s.y - before.y) > h) continue; // so far in one step: it starts again at the far side, unseen
        const speed = Math.hypot(s.x - before.x, s.y - before.y) / dt / h; if (speed > worst) { worst = speed; who = i; }
      }
    }
    assert.ok(worst < 0.25, `speck ${who} crosses ${worst.toFixed(2)} of half the picture's height in a second`);
  }
});
