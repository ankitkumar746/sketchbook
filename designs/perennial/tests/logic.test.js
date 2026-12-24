import test from 'node:test';
import assert from 'node:assert/strict';
import { pose, mood, growth, reachedAt, petalFall, handed } from '../src/timeline.js';
import { Turn } from '../src/turn.js';
import { Play } from '../src/play.js';
import { Sway, tapStrength } from '../src/sway.js';
import { buildPetals } from '../src/air.js';
import { Cycle, petalFalls, leafFalls, bellFalls } from '../src/cycle.js';
import { Vector3, Quaternion, Ray } from 'three';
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
test('plays by itself to either end, at one steady pace and without jolts', () => {
  const play = new Play(14), dt = 1 / 60;
  const run = (way, until) => {
    play.way = way;
    let n = 0, worst = 0, before = play.speed;
    while (!until() && n < 5000) { play.tick(dt); n++; if (play.p > 0 && play.p < 1) worst = Math.max(worst, Math.abs(play.speed - before)); before = play.speed; }
    return { seconds: n * dt, worst };
  };
  play.tick(dt);
  assert.equal(play.p, 0, 'nothing moves before a scroll');
  for (const [way, end] of [[1, 1], [-1, 0]]) {
    const { seconds, worst } = run(way, () => play.p === end);
    assert.ok(seconds > 13 && seconds < 18, `took ${seconds}`);
    assert.ok(worst < 0.06 / 14, `jolt ${worst}`);
  }
  run(1, () => play.p > 0.5);
  assert.ok(run(-1, () => play.p === 0).worst < 0.12 / 14, 'turning round is smooth');
  play.way = 1; play.tick(5);
  assert.ok(play.p <= 1);
});
test('left to itself it keeps turning left to right, and stops when told to', () => {
  const t = new Turn(); t.auto = 0.4;
  for (let i = 0; i < 180; i++) t.tick(1 / 60);
  assert.ok(new Vector3(0, 0, 1).applyQuaternion(t.q).x > 0.5);
  assert.ok(Math.abs(t.spin.x - 0.4) < 0.01);
  t.auto = 0;
  for (let i = 0; i < 400; i++) t.tick(1 / 60);
  assert.equal(t.spin.length(), 0);
});
test('plants lag when the skull starts, swing past when it stops, then come to rest', () => {
  for (const fps of [30, 60, 120]) {
    const s = new Sway(), q = new Quaternion(), up = new Vector3(0, 1, 0), dt = 1 / fps;
    const run = (seconds, speed) => { let lo = 0, hi = 0; for (let i = 0; i < seconds * fps; i++) { q.premultiply(new Quaternion().setFromAxisAngle(up, speed * dt)); s.tick(q, dt); lo = Math.min(lo, s.lag[1].y); hi = Math.max(hi, s.lag[1].y); } return { lo, hi }; };
    run(0.1, 0);
    assert.ok(run(0.15, 3).lo < -0.04, 'lags behind, and soon');
    run(4, 3);
    const stop = run(0.6, 0);
    assert.ok(stop.hi > 0.04 && stop.hi < 0.1 && stop.lo < -0.01, `swings both ways at ${fps} fps: ${stop.lo} ${stop.hi}`);
    run(5, 0);
    assert.ok(s.lag.every((v) => v.length() < 0.002), 'settles');
  }
});
test('a touched flower gives way gently, then eases back without bouncing', () => {
  const s = new Sway(), q = new Quaternion(), touch = () => s.touch({ at: new Vector3(1, 0, 0), phase: 2, flex: 1, push: new Vector3(0, 0, -0.9) });
  const run = () => { const z = []; for (let i = 0; i < 180; i++) { s.tick(q, 1 / 60); z.push(-s.poke[0].z); } return z; };
  touch();
  const z = run(), far = Math.max(...z), back = Math.min(...z);
  assert.ok(far > 0.04 && far < 0.09, `moved ${far}`);
  assert.ok(back > -0.2 * far && back <= 0, `swings past by ${back}`);
  assert.ok(Math.abs(z.at(-1)) < 0.001, 'returns');
  for (let i = 0; i < 40; i++) { touch(); s.tick(q, 1 / 60); assert.ok(s.poke[0].length() < 0.25, 'frantic clicking stays gentle'); }
});
test('plants answer a sudden stop within a tenth of a second or so', () => {
  const s = new Sway(), q = new Quaternion(), up = new Vector3(0, 1, 0), step = new Quaternion().setFromAxisAngle(up, 4 / 60);
  for (let i = 0; i < 300; i++) { q.premultiply(step); s.tick(q, 1 / 60); }
  const swing = Array.from({ length: 60 }, () => { s.tick(q, 1 / 60); return s.lag.map((v) => v.y); });
  for (let k = 0; k < 4; k++) { const one = swing.map((v) => v[k]); assert.ok(one.indexOf(Math.max(...one)) <= 8, `spring ${k} peaks at frame ${one.indexOf(Math.max(...one))}`); }
});
test('a quick click blows petals further than a slow one, and only those nearby', () => {
  const after = (strength) => {
    const { place, puff, at, pushed } = buildPetals(40, rng(3)).userData;
    place(10);
    const was = new Vector3().fromBufferAttribute(at, 7);
    puff(new Ray(was.clone().add(new Vector3(0.1, 0, 5)), new Vector3(0, 0, -1)), strength);
    const moved = pushed.map((q) => q.speed.length());
    place(10.1, 0.1);
    return { near: moved[7], none: moved.filter((m) => m === 0).length };
  };
  const quick = after(tapStrength(50)), slow = after(tapStrength(600));
  assert.ok(quick.near > 3 * slow.near && slow.near > 0.1, `${quick.near} ${slow.near}`);
  assert.ok(quick.none > 5);
});
test('life and death takes one turn each way, over and over, and never jumps', () => {
  for (const kind of ['fade', 'decay']) {
    const c = new Cycle(), dt = 1 / 60, step = 0.3 * dt, turn = Math.round(2 * Math.PI / step), ends = [];
    let before = 1, most = 0;
    for (let i = 1; i <= turn * 4; i++) {
      c.tick(kind, step, dt, false);
      assert.ok(Math.abs(c.grow - before) < 0.008, `jumps by ${c.grow - before}`);
      before = c.grow; most = Math.max(most, c.decay);
      if (i % turn === turn - 2) ends.push(Math.round(c.grow * 10) / 10);
    }
    assert.deepEqual(ends, [0, 1, 0, 1]);
    assert.equal(most, kind === 'decay' ? 1 : 0, 'only the decay kind rots');
  }
});
test('switching life and death off brings the garden back; scrolling down does not', () => {
  const c = new Cycle();
  for (let i = 0; i < 700; i++) c.tick('decay', 0.3 / 60, 1 / 60, false);
  assert.ok(c.decay > 0.5);
  for (let i = 0; i < 700; i++) c.tick('', 0, 1 / 60, false);
  assert.ok(c.grow === 1 && c.decay === 0);
  c.grow = 0.4; c.tick('', 0, 1 / 60, true);
  assert.equal(c.grow, 0.4);
});
test('everything that can drop has dropped before the plants wither away', () => {
  for (let i = 0; i < 500; i++) for (const when of [petalFalls(i * 0.13, i * 0.017, 4), leafFalls(i * 0.13, i * 0.017), bellFalls(i * 0.13, i * 0.017)]) assert.ok(when > 0.1 && when < 1, `${when}`);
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
