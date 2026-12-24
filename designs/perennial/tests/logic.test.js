import test from 'node:test';
import assert from 'node:assert/strict';
import { pose, mood, growth, reachedAt, petalFall, handed } from '../src/timeline.js';
import { Turn } from '../src/turn.js';
import { Vector3 } from 'three';
import { curlTable } from '../src/curl.js';
import { rng, noise3 } from '../src/rng.js';

test('skull starts low, faces exactly front at both ends and turns right round between', () => {
  for (const p of [0, 1]) {
    const { yaw, pitch, roll } = pose(p);
    assert.ok(Math.cos(yaw) > 0.999999 && Math.abs(pitch) < 1e-6 && Math.abs(roll) < 1e-6);
  }
  assert.ok(Math.cos(pose(0.32).yaw) < -0.95);
  assert.ok(pose(0).y < pose(1).y - 1);
});
test('pose is clamped and has no jumps', () => {
  assert.deepEqual(pose(-3), pose(0));
  assert.deepEqual(pose(9), pose(1));
  for (let i = 0; i < 1000; i++) {
    const a = pose(i / 1000), b = pose((i + 1) / 1000);
    for (const k in a) assert.ok(Math.abs(a[k] - b[k]) < 0.02, `${k} jumps at ${i}`);
  }
});
test('growth, mood and petal fall run 0 to 1 and never go backwards', () => {
  for (const f of [(p) => growth(p, 0.3, 0.6), mood, petalFall]) {
    assert.equal(f(0), 0);
    assert.equal(f(1), 1);
    for (let i = 0; i < 100; i++) assert.ok(f((i + 1) / 100) >= f(i / 100));
  }
});
test('growth eases in and out, and reachedAt undoes it', () => {
  assert.ok(growth(0.31, 0.3, 0.6) < 0.01 && growth(0.59, 0.3, 0.6) > 0.99);
  for (let t = 0; t <= 1; t += 0.05) assert.ok(Math.abs(growth(reachedAt(t, 0.3, 0.6), 0.3, 0.6) - t) < 1e-6);
});
test('the skull never stalls mid-turn', () => {
  for (let p = 0.1; p < 0.62; p += 0.02) assert.ok(Math.abs(pose(p + 0.02).yaw - pose(p).yaw) > 0.01, `stalls at ${p}`);
});
test('turning by hand follows the drag in every direction, then coasts to a stop', () => {
  const nose = (x, y) => { const t = new Turn(); t.drag(x, y); return new Vector3(0, 0, 1).applyQuaternion(t.q); };
  assert.ok(nose(0.5, 0).x > 0.4 && nose(-0.5, 0).x < -0.4);
  assert.ok(nose(0, 0.5).y < -0.4 && nose(0, -0.5).y > 0.4); // screen y points down
  assert.ok(nose(0, Math.PI).z < -0.99, 'can go right over the top');
  const t = new Turn(); t.held = true;
  for (let i = 0; i < 20; i++) { t.drag(0.03, 0); t.tick(1 / 60); }
  t.held = false;
  const at = t.q.clone(); t.tick(1 / 60);
  assert.ok(t.q.angleTo(at) > 0.01);
  for (let i = 0; i < 400; i++) t.tick(1 / 60);
  assert.equal(t.spin.length(), 0);
  assert.ok(handed(0.7) === 0 && handed(0.9) === 1);
});
test('fern tip is coiled near its roll when furled and far away when open', () => {
  const { data, nS, nU } = curlTable();
  assert.ok(data.every(Number.isFinite));
  const tip = (j) => Math.hypot(data[(j * nS + nS - 1) * 4], data[(j * nS + nS - 1) * 4 + 1]);
  assert.ok(tip(0) < 0.2, `furled tip at ${tip(0)}`);
  assert.ok(tip(nU - 1) > 0.8, `open tip at ${tip(nU - 1)}`);
});
test('randomness repeats for a seed and noise stays in range', () => {
  assert.deepEqual([1, 2, 3].map(rng(7)), [1, 2, 3].map(rng(7)));
  for (let i = 0; i < 500; i++) {
    const n = noise3(i * 0.37 - 80, i * 0.11, -i * 0.23);
    assert.ok(n >= 0 && n <= 1);
  }
});
