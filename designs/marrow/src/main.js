import '@fontsource-variable/grenze-gotisch';
import './style.css';
import * as THREE from 'three';
import { Stage } from './stage.js';
import { BACKDROPS, DEFAULT_BACKDROP } from './backdrops.js';
import { loadSkull } from './skull.js';
import { buildPetals, buildMotes, buildTitle } from './air.js';
import { U, sway, unflatten, V } from './plants/shared.js';
import { buildStems, breakUp } from './plants/stems.js';
import { buildLeaves } from './plants/leaves.js';
import { Heads, buildBells } from './plants/flowers.js';
import { buildFerns, buildMoss } from './plants/ground.js';
import { rng } from './rng.js';
import { smooth, pose, mood, petalFall, handed } from './timeline.js';
import { Turn } from './turn.js';
import { Play, listen } from './play.js';
import { tapStrength } from './sway.js';
import { Cycle, BLOOM_REST } from './cycle.js';
import { Shed } from './shed.js';
import { plantAt, rayAt } from './touch.js';
import { progress, load, frame, steady } from './loading.js';

const TITLE = 'Marrow';
const SECONDS = 10; // how long the whole thing takes to play, either way
const TURNING = 0.3; // speed of "Keep turning", in radians per second: once round in 21 s
const SPIN = 'decay'; // how it turns by itself unless the visitor chose otherwise: 'decay' (life and death), '1' (just turning) or 'off'
const TOUCH = 0.85; // how hard a click pushes a flower
const BASE = import.meta.env.BASE_URL;
const root = document.documentElement;
const canvas = document.querySelector('canvas');
const query = new URLSearchParams(location.search);
const tryOut = (key, normal) => (import.meta.env.DEV && query.has(key) ? Number(query.get(key)) : normal); // only while developing
const still = matchMedia('(prefers-reduced-motion: reduce)');
const small = matchMedia('(pointer: coarse), (max-width: 760px)').matches;
const tier = small
  ? { dpr: 1.5, shadow: 1024, samples: 2, dof: false, moss: 0.55, petals: 22, motes: 60 }
  : { dpr: 1.5, shadow: 2048, samples: 2, dof: true, moss: 1, petals: 42, motes: 130 };

function chooseBackdrop() {
  const box = document.querySelector('.backdrops');
  let current = Object.hasOwn(BACKDROPS, query.get('bg')) ? query.get('bg') : DEFAULT_BACKDROP;
  for (const [name, b] of Object.entries(BACKDROPS)) {
    const label = document.createElement('label');
    label.innerHTML = `<input type="radio" name="backdrop" value="${name}"><i style="background:linear-gradient(${b.swatch})"></i><span>${b.label}</span>`;
    label.firstChild.checked = name === current;
    box.append(label);
  }
  box.addEventListener('change', (e) => {
    current = e.target.value;
    remember('bg', current);
    box.dispatchEvent(new Event('picked'));
  });
  return { box, get current() { return current; } };
}
function remember(key, value) {
  if (value) query.set(key, value); else query.delete(key);
  history.replaceState(null, '', `${location.pathname}${query.size ? `?${query}` : ''}`);
}
/** The corner with the options. A finger has no hover, so there a tap opens it for a few seconds. */
function chooseSpin(started) {
  const box = document.querySelector('.options'), all = [...box.querySelectorAll('.spin input')];
  const chosen = query.get('spin') ?? SPIN;
  for (const input of all) {
    input.checked = input.value === chosen;
    input.addEventListener('change', () => {
      for (const other of all) if (other !== input) other.checked = false; // one at a time, or none
      const now = input.checked ? input.value : 'off';
      remember('spin', now === SPIN ? '' : now);
      if (input.checked) started();
    });
  }
  let timer;
  box.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') return;
    clearTimeout(timer);
    setTimeout(() => box.classList.add('open')); // after this tap, so it can't also pick something unseen
    timer = setTimeout(() => box.classList.remove('open'), 5000);
  });
  // after a mouse click, give the arrow keys back to the animation
  box.addEventListener('change', (e) => { if (!e.target.matches(':focus-visible')) e.target.blur(); });
  return { get kind() { return all.find((i) => i.checked)?.value ?? ''; } };
}

async function start() {
  let p = 0, risen = 0; // progress, and how many seconds the skull has been all the way up
  const turn = new Turn(), backdrop = chooseBackdrop(), spin = chooseSpin(() => { turn.level(); if (p === 1) risen = BLOOM_REST; }); // pressed by hand: no waiting
  progress(0.12); // the program itself has arrived
  const stage = new Stage(canvas, tier), slow = tryOut('loading', 0);
  for (let i = 0; i < slow * 10; i++) { progress(0.9 * i / slow / 10); await new Promise((r) => setTimeout(r, 100)); } // to look at the loading screen
  const [skull, garden, mossBytes, title] = await Promise.all([
    loadSkull(BASE, load(BASE, 'skull.glb')), load(BASE, 'garden.json').then((r) => r.json()), load(BASE, 'moss.bin').then((r) => r.arrayBuffer()), buildTitle(TITLE),
  ]);

  const random = rng(77);
  const stems = garden.stems.map((s) => ({ ...s, pts: unflatten(s.pts) }));
  const ivy = garden.ivy.map((s) => ({ ...s, kind: 'ivy', pts: unflatten(s.pts), phase: s.hang ? s.phase : -1 - s.phase, normals: s.normals && unflatten(s.normals), flex: s.hang ? [0.1, 0.9] : [0.3, 0.3] }));
  breakUp([...stems, ...ivy], rng(53));
  const heads = [
    ...['poppy', 'peony', 'gold', 'anemone', 'blossom'].map((kind) => new Heads(kind, stems.filter((s) => s.kind === kind))),
    new Heads('daisy', garden.daisies.map((d) => ({ ...d, pos: V(...d.pos).addScaledVector(V(...d.n), 0.03), n: V(...d.n), flex: [0, 0.3] }))),
  ];
  const figure = new THREE.Group();
  const leaves = buildLeaves([...stems, ...ivy], random), bells = buildBells(stems, random);
  figure.add(skull, buildStems([...stems, ...ivy]), ...leaves, ...heads.flatMap((h) => h.meshes), bells,
    buildFerns(garden.fronds), buildMoss(new Int16Array(mossBytes), tier.moss, random));
  const petals = buildPetals(tier.petals, random), motes = buildMotes(tier.motes, random);
  for (const h of heads) h.update(1); // Shed needs to know where the open flowers are
  const shed = new Shed({ heads, leaves, bells, stems: [...stems, ...ivy], fronds: garden.fronds }, rng(31)), cycle = new Cycle();
  stage.scene.add(figure, title, petals, motes);

  const pointer = { x: 0, y: 0 }, byHand = new THREE.Quaternion();
  let dpr = 1;
  sway.wobble = tryOut('wobble', 1);
  const play = new Play(tryOut('seconds', SECONDS));
  const turning = TURNING * tryOut('turning', 1), living = tryOut('life', 1);
  let time = 0, last = 0, drawnHeads = '', drawnInk = '';

  /** How much of the garden is there: what the scroll has grown, less what the life-and-death turning has taken. `standing` is for what falls instead of receding. */
  const grown = () => Math.min(p, cycle.grow), standing = () => Math.min(p, cycle.stand);
  /** Draws one frame for progress p. Only a turn made by hand is remembered, and only until it plays back. */
  function draw(dt = 0) {
    const g = grown(), up = standing(), at = pose(p), m = mood(p) * (1 - 0.4 * cycle.gloom), hand = handed(p), free = 1 - hand;
    U.uGrow.value = g; U.uDecay.value = cycle.decay; U.uStand.value = up; U.uStub.value = Math.min(p, cycle.stub); U.uBare.value = cycle.bare; U.uTime.value = time;
    if (drawnHeads !== (drawnHeads = `${g} ${up}`)) for (const h of heads) h.update(h.list[0].pts ? up : g);
    // tall screens show more below the skull, so it has to start lower
    figure.position.y = (at.y < 0 ? at.y * stage.fit : at.y) + 0.022 * Math.sin(time * 0.55);
    figure.rotation.set(at.pitch, at.yaw + 0.03 * free * Math.sin(time * 0.23), at.roll);
    if (hand === 0) turn.reset();
    else figure.quaternion.premultiply(byHand.identity().slerp(turn.q, hand));
    U.uDown.value.set(0, -1, 0).applyQuaternion(byHand.copy(figure.quaternion).invert());
    figure.updateMatrixWorld();
    shed.tick(cycle.decay, cycle.fall, figure, U.uDown.value, turn.spin.x, dt);
    sway.tick(figure.quaternion, dt); // before drawing, so plants answer in the same frame
    root.classList.toggle('turnable', hand === 1);
    root.classList.toggle('turning', turn.held);
    stage.light(m, time);
    stage.frame(at.distance, pointer.x * free, pointer.y * free);
    stage.dof?.set('strength', 5.5 * smooth(0.12, 0.42, p));
    const ink = 1 - smooth(0.1, 0.27, p);
    title.material.opacity = 0.92 * ink; title.visible = ink > 0.004;
    title.material.color.copy(stage.mix('text', 0));
    title.scale.setScalar(Math.min(1, 0.72 * stage.camera.aspect * stage.fit));
    petals.userData.place(time, dt);
    const fall = petalFall(g) * (1 - smooth(0.02, 0.35, cycle.decay));
    petals.userData.uniforms.uFall.value = fall; petals.userData.uniforms.uTime.value = time;
    petals.visible = fall > 0;
    const u = motes.material.uniforms;
    u.uTime.value = time; u.uTint.value.copy(stage.mix('motes', m)); u.uGlow.value = stage.mix('moteGlow', m);
    u.uFly.value = stage.blend.night; u.uScale.value = innerHeight * dpr * 1.87;
    const inkNow = `#${stage.mix('text', smooth(0.62, 0.8, p)).getHexString()}`;
    if (inkNow !== drawnInk) root.style.setProperty('--ink', drawnInk = inkNow);
    root.classList.toggle('started', p > 0.06);
    root.style.setProperty('--start', 1 - smooth(0.01, 0.06, p));
    root.style.setProperty('--end', smooth(0.93, 0.985, p));
    stage.render(still.matches || turn.held || turn.spin.x !== 0 || turn.spin.y !== 0);
  }

  // Quality steps for slow GPUs: [pixel ratio limit, lens blur].
  const LEVELS = [[tier.dpr, true], [1.25, true], [1.25, false], [1, false]];
  const pace = { level: 0, frames: 0, sum: 0, first: 0, settled: false };
  function setLevel(n) {
    pace.level = n;
    if (stage.dofPass) stage.dofPass.enabled = LEVELS[n][1];
    size();
  }
  function adapt(ms) {
    if (pace.settled) return;
    pace.sum += ms;
    // about a second of frames, or fewer if each one is very slow
    if (++pace.frames < 50 && pace.sum < 3000) return;
    const mean = pace.sum / pace.frames;
    pace.frames = pace.sum = 0;
    if (mean < 24) return;
    pace.first ||= mean;
    if (pace.level < LEVELS.length - 1) return setLevel(pace.level + 1);
    // Lowest quality and no faster: the browser is capping frames (low-power mode), so give quality back.
    if (mean > 28 && mean < 36 && mean > pace.first * 0.9) setLevel(0);
    pace.settled = true;
  }
  function size() {
    dpr = Math.min(devicePixelRatio, LEVELS[pace.level][0]);
    stage.resize(innerWidth, innerHeight, dpr);
  }
  function loop(now) {
    if (still.matches) return;
    requestAnimationFrame(loop);
    const restarted = !last, ms = restarted ? 16 : now - last;
    last = now;
    const dt = Math.min(0.05, ms / 1000);
    time += dt;
    play.tick(dt);
    p = play.p;
    stage.setBackdrop(backdrop.current, 1 - Math.exp(-dt * 3.5));
    const up = play.way >= 0;
    risen = p === 1 && up ? risen + dt : 0;
    turn.auto = spin.kind && risen >= BLOOM_REST ? turning : 0;
    turn.tick(dt);
    cycle.tick(spin.kind === 'decay', dt * living, p, up, shed.loose.length);
    if (ms > 0 && !restarted && root.classList.contains('ready')) adapt(ms); // before drawing, because resizing clears the canvas
    draw(dt);
  }
  function once() { p = 1; time = 12; stage.setBackdrop(backdrop.current, 1); draw(); }
  function mode() {
    root.classList.toggle('still', still.matches);
    sway.reset(); petals.userData.reset(); cycle.reset(); shed.reset();
    size();
    if (still.matches) once();
    else { p = play.p; last = 0; requestAnimationFrame(loop); }
  }

  document.addEventListener('visibilitychange', () => { last = 0; }); // time spent hidden is not a slow frame
  canvas.addEventListener('webglcontextrestored', () => { stage.relight(); if (still.matches) once(); });
  addEventListener('resize', () => { size(); if (still.matches) once(); });

  // Drag to turn. A mouse can start anywhere; a finger has to start on the skull, so a swipe beside it can still play it back.
  const perPixel = () => 0.536 * pose(p).distance * stage.fit / innerHeight; // scene units, and radians at the skull's surface
  const onSkull = (e) => Math.hypot(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2) * perPixel() < 1.15;
  let finger = null, from = null, down = null;
  listen((way) => { if (!still.matches && root.classList.contains('ready')) play.way = way; }, (e) => handed(p) === 1 && e.target === canvas && onSkull(e));
  canvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    down = e;
    if (!still.matches) {
      const hit = plantAt(e.clientX, e.clientY, stage.camera, figure, skull, { heads, stems: [...stems, ...ivy], fronds: garden.fronds }, grown(), standing());
      if (hit) { hit.push.multiplyScalar(TOUCH * tryOut('touch', 1)); sway.touch(hit); }
    }
    if (handed(p) < 1 || (e.pointerType === 'touch' && !onSkull(e))) return;
    canvas.setPointerCapture(e.pointerId);
    finger = e.pointerId; from = e;
    if (!spin.kind) turn.spin.set(0, 0); // a press stops it coasting
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    if (!turn.held && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 4) return; // still a click
    turn.held = true;
    turn.drag((e.clientX - from.clientX) * perPixel(), (e.clientY - from.clientY) * perPixel());
    from = e;
    if (still.matches) requestAnimationFrame(once);
  });
  // A click sends a puff of air at the petals: the quicker the click, the stronger.
  addEventListener('pointerup', (e) => {
    if (!down || e.pointerId !== down.pointerId) return;
    const clicked = Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 10;
    if (clicked && !still.matches) {
      const ray = rayAt(e.clientX, e.clientY, stage.camera), strength = tapStrength(e.timeStamp - down.timeStamp);
      if (petals.visible) petals.userData.puff(ray, strength);
      shed.puff(ray, strength);
    }
    down = null;
  });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(end, (e) => {
    if (e.pointerId !== finger) return;
    finger = null; turn.held = false;
    if (still.matches) { turn.spin.set(0, 0); once(); }
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    pointer.x = (e.clientX / innerWidth) * 2 - 1; pointer.y = 1 - (e.clientY / innerHeight) * 2;
  }, { passive: true });
  backdrop.box.addEventListener('picked', () => { if (still.matches) once(); });
  still.addEventListener('change', mode);
  stage.setBackdrop(backdrop.current, 1);

  if (import.meta.env.DEV) {
    // Lets the checks in tools/ draw exact moments without real scrolling.
    window.__bloom = { stage, show(at, t = 12) { p = play.p = at; play.way = play.speed = 0; sway.reset(); petals.userData.reset(); cycle.reset(); shed.reset(); time = t; stage.setBackdrop(backdrop.current, 1); draw(); }, get state() { return { p, way: play.way, dpr, level: pace.level, settled: pace.settled, facing: new THREE.Vector3(0, 0, 1).applyQuaternion(figure.quaternion).toArray() }; }, turn, adapt, draw, sway, petals, heads, figure, cycle, shed };
  }
  // Behind the loading screen: draw moments from the whole way up once, so nothing has to be prepared while it plays.
  size();
  for (const [i, at] of [1, 0.6, 0.3, 0].entries()) { p = at; draw(); progress(0.84 + 0.04 * i); await frame(); }
  mode();
  await steady(stage.renderer.getContext());
  progress(1);
  root.classList.add('ready');
}

start().catch((error) => {
  console.error(error);
  root.classList.add('ready', 'no-3d');
});
