import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { pose, mood, growth, reachedAt, petalFall, handed } from '../src/timeline.js';
import { Turn } from '../src/turn.js';
import { Play } from '../src/play.js';
import { Sway, tapStrength } from '../src/sway.js';
import { buildPetals } from '../src/air.js';
import { Cycle, BLOOM_REST, BARE_REST } from '../src/cycle.js';
import { Vector3, Quaternion, Ray } from 'three';
import { curlTable } from '../src/curl.js';
import { rng, noise3 } from '../src/rng.js';
import { breakUp, pieceAt } from '../src/plants/stems.js';
import { schedule } from '../src/shed.js';
import { unflatten } from '../src/plants/shared.js';

test('skull starts low, faces exactly front at both ends and turns right round between', () => {
  for (const p of [0, 1]) {
    const { yaw, pitch, roll } = pose(p);
    assert.ok(Math.cos(yaw) > 0.999999 && Math.abs(pitch) < 1e-6 && Math.abs(roll) < 1e-6);
  }
  assert.ok(Math.cos(pose(0.32).yaw) < -0.95);
  assert.ok(pose(0).y < pose(1).y - 1);
  assert.ok(pose(0).y + 1.3 < -Math.tan(Math.PI / 12) * pose(0).distance, 'starts out of sight, below the frame');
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
const DT = 1 / 60;
const until = (c, stage, falling = 0) => { let n = 0; while (c.stage !== stage) { c.tick(true, DT, 1, true, falling); assert.ok(++n < 1e4, `never reaches ${stage}`); } return n * DT; };
test('life and death goes round and round, without jumps, and rests in between', () => {
  const c = new Cycle();
  for (let round = 0; round < 2; round++) {
    assert.ok(until(c, 'dying') >= Math.max(3, BLOOM_REST) - DT, 'rests in bloom');
    assert.deepEqual([c.grow, c.decay], [1, 0]);
    const dying = until(c, 'bare');
    assert.deepEqual([c.grow, c.decay], [0, 0]);
    assert.ok(until(c, 'growing') >= Math.max(3, BARE_REST) - DT, 'rests as bare bone');
    let growing = 0;
    for (let was = c.grow; c.stage === 'growing'; was = c.grow, growing += DT) { c.tick(true, DT); assert.ok(c.grow - was < 0.002 && c.decay === 0); }
    assert.ok(Math.abs(dying - growing) < 0.1, `dying takes ${dying} s, growing ${growing} s`);
  }
});
test('dead moss crumbles at a steady pace and never jumps', () => {
  const c = new Cycle(); until(c, 'dying');
  let was = 0;
  while (c.stage === 'dying') { c.tick(true, DT); if (c.stage === 'bare') break; assert.ok(c.bare >= was && c.bare - was < 0.002 && c.stand === 1); was = c.bare; }
  assert.ok(was > 0.99 && c.stand === 0 && c.bare === 0);
});
test('stems start to fall with the last petals, and all have snapped before their stubs recede', () => {
  const c = new Cycle(); until(c, 'dying');
  while (!c.fall) c.tick(true, DT, 1, true, 9);
  assert.ok(c.decay > 0.6 && c.decay < 0.8, 'no pause after the petals');
  let was = c.fall;
  while (c.fall < 1) { c.tick(true, DT, 1, true, 9); assert.ok(c.fall - was < 0.002); was = c.fall; }
  assert.ok(c.stub === 1 || c.stub > 0.85, `stubs at ${c.stub}`);
});
test('falling starts slowly, speeds up evenly, and never comes in bursts', () => {
  const plants = Array.from({ length: 80 }, (_, i) => Array.from({ length: 1 + (i % 3) }, () => ({})));
  schedule(plants, rng(61));
  const part = [0, 0, 0, 0, 0];
  for (const pieces of plants) pieces.forEach((q, i) => { part[Math.min(4, Math.floor(q.when * 5))]++; if (i) assert.ok(q.when < pieces[i - 1].when, 'tip first'); });
  assert.ok(part[0] > 3 && part.every((n, i) => !i || n > part[i - 1]), part.join());
  assert.ok(Math.max(...part) < 0.36 * plants.flat().length, part.join());
});
test('the bone is not bare until the last stem has landed', () => {
  const c = new Cycle(); until(c, 'dying');
  for (let i = 0; i < 3000; i++) c.tick(true, DT, 1, true, 1);
  assert.deepEqual([c.stage, c.grow, c.stand], ['dying', 0, 1]);
  c.tick(true, DT);
  assert.equal(c.stage, 'bare');
});
test('every stem and hanging vine has places to snap; vines on the bone never do', () => {
  const garden = JSON.parse(readFileSync(new URL('../public/garden.json', import.meta.url)));
  const stems = [...garden.stems, ...garden.ivy.map((s) => ({ ...s, kind: 'ivy', phase: s.hang ? s.phase : -1 - s.phase, flex: s.hang ? [0.1, 0.9] : [0.3, 0.3] }))].map((s) => ({ ...s, pts: unflatten(s.pts) }));
  breakUp(stems, rng(53));
  for (const s of stems) {
    if (s.phase < 0) { assert.equal(s.pieces, undefined); continue; }
    assert.ok(s.pieces.length > 0 && pieceAt(s, 1), 'the tip falls, with its flower');
    if (s.twig) continue;
    assert.equal(s.pieces.at(-1).to, 1);
    assert.ok(s.hang ? s.pieces[0].from === 0 : s.pieces[0].from > 0 && s.pieces[0].from < 0.5);
    s.pieces.forEach((q, i) => {
      const next = s.pieces[i + 1];
      if (next) assert.equal(next.from, q.to);
    });
  }
});
test('switched off, life and death stays as it is, and goes on from there', () => {
  const c = new Cycle();
  for (const stage of ['dying', 'growing']) {
    until(c, stage);
    for (let i = 0; i < 200; i++) c.tick(true, DT);
    const was = [c.stage, c.grow, c.decay];
    for (let i = 0; i < 900; i++) c.tick(false, DT);
    assert.deepEqual([c.stage, c.grow, c.decay], was);
    c.tick(true, DT);
    assert.ok(Math.abs(c.grow - was[1]) + Math.abs(c.decay - was[2]) < 0.01);
  }
});
test('scrolling away heals everything, on or off, and never adds decay', () => {
  for (const on of [true, false]) for (const stage of ['dying', 'bare', 'growing']) {
    const c = new Cycle(); until(c, stage); for (let i = 0; i < 100; i++) c.tick(true, DT);
    let seen = Math.min(1, c.grow), rot = c.decay;
    for (let p = 1; p >= 0; p -= 0.002) { c.tick(on, DT, Math.max(0, p), false); const now = Math.min(p, c.grow); assert.ok(Math.abs(now - seen) < 0.01, 'no jump'); assert.ok(c.decay <= rot); seen = now; rot = c.decay; }
    c.tick(on, DT, 0, false);
    assert.deepEqual([c.grow, c.decay], [1, 0]);
  }
  const c = new Cycle(); until(c, 'dying'); for (let i = 0; i < 900; i++) c.tick(true, DT);
  c.tick(false, DT, 0.98, false);
  for (let i = 0; i < 600; i++) c.tick(false, DT, 1, true);
  assert.deepEqual([c.grow, c.decay, c.stage], [1, 0, 'bloom'], 'also after only a nudge');
});
test('levelling stands the skull upright, keeps the way it faces, and gives in to a drag', () => {
  const t = new Turn(), up = () => new Vector3(0, 1, 0).applyQuaternion(t.q).y;
  t.auto = 0.3; t.by(0.4, 0); t.by(0, 1.2); t.by(0.5, 0.6);
  assert.ok(up() < 0.7);
  t.level();
  const lean = [up()];
  for (let i = 0; i < 720; i++) { t.tick(DT); lean.push(up()); }
  const pace = lean.slice(1).map((v, i) => v - lean[i]);
  assert.ok(pace[2] < 0.25 * Math.max(...pace), 'sets off gently');
  assert.ok(lean[90] < 0.93 && lean[270] > 0.99, `takes a few seconds: ${lean[90]} ${lean[270]}`);
  assert.ok(up() > 0.99999 && !t.levelling);
  assert.ok(t.spin.x > 0.29, 'and it keeps turning');
  t.held = true; t.drag(0, 0.8); t.held = false; t.spin.set(0, 0);
  const tilted = up();
  for (let i = 0; i < 240; i++) t.tick(DT);
  assert.ok(Math.abs(up() - tilted) < 1e-6 && tilted < 0.8, 'the tilt you give it stays');
  t.by(0, Math.PI); t.level(); for (let i = 0; i < 900; i++) t.tick(DT);
  assert.ok(up() > 0.99, 'even from upside down');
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
