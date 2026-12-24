import '@fontsource-variable/grenze-gotisch';
import './style.css';
import * as THREE from 'three';
import { Stage } from './stage.js';
import { BACKDROPS, DEFAULT_BACKDROP } from './backdrops.js';
import { loadSkull } from './skull.js';
import { buildPetals, buildMotes, buildTitle } from './air.js';
import { U, unflatten, V } from './plants/shared.js';
import { buildStems } from './plants/stems.js';
import { buildLeaves } from './plants/leaves.js';
import { Heads, buildBells } from './plants/flowers.js';
import { buildFerns, buildMoss } from './plants/ground.js';
import { rng } from './rng.js';
import { clamp01, smooth, pose, mood, petalFall, handed } from './timeline.js';
import { Turn } from './turn.js';

const TITLE = 'Perennial';
const BASE = import.meta.env.BASE_URL;
const root = document.documentElement;
const canvas = document.querySelector('canvas');
const query = new URLSearchParams(location.search);
const still = matchMedia('(prefers-reduced-motion: reduce)');
const small = matchMedia('(pointer: coarse), (max-width: 760px)').matches;
const tier = small
  ? { dpr: 1.5, shadow: 1024, samples: 2, dof: false, moss: 0.55, petals: 22, motes: 60 }
  : { dpr: 1.5, shadow: 2048, samples: 2, dof: true, moss: 1, petals: 42, motes: 130 };

const scrollProgress = () => clamp01(scrollY / Math.max(1, root.scrollHeight - innerHeight));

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
    query.set('bg', current);
    history.replaceState(null, '', `?${query}`);
    box.dispatchEvent(new Event('picked'));
  });
  return { box, get current() { return current; } };
}

async function start() {
  const backdrop = chooseBackdrop();
  const stage = new Stage(canvas, tier);
  const get = async (f, as) => {
    const r = await fetch(BASE + f);
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    return r[as]();
  };
  const [skull, garden, mossBytes, title] = await Promise.all([
    loadSkull(BASE), get('garden.json', 'json'), get('moss.bin', 'arrayBuffer'), buildTitle(TITLE),
  ]);

  const random = rng(77);
  const stems = garden.stems.map((s) => ({ ...s, pts: unflatten(s.pts) }));
  const ivy = garden.ivy.map((s) => ({ ...s, kind: 'ivy', pts: unflatten(s.pts), normals: s.normals && unflatten(s.normals), flex: s.hang ? [0.1, 0.9] : [0.3, 0.3] }));
  const heads = [
    ...['poppy', 'peony', 'gold', 'anemone', 'blossom'].map((kind) => new Heads(kind, stems.filter((s) => s.kind === kind))),
    new Heads('daisy', garden.daisies.map((d) => ({ ...d, pos: V(...d.pos).addScaledVector(V(...d.n), 0.03), n: V(...d.n), flex: [0, 0.3] }))),
  ];
  const figure = new THREE.Group();
  figure.add(skull, buildStems([...stems, ...ivy]), ...buildLeaves([...stems, ...ivy], random), ...heads.flatMap((h) => h.meshes),
    buildBells(stems, random), buildFerns(garden.fronds), buildMoss(new Int16Array(mossBytes), tier.moss, random));
  const petals = buildPetals(tier.petals, random), motes = buildMotes(tier.motes, random);
  stage.scene.add(figure, title, petals, motes);

  const pointer = { x: 0, y: 0 }, turn = new Turn(), byHand = new THREE.Quaternion();
  let dpr = 1;
  let p = scrollProgress(), time = 0, last = 0, drawnP = -1, drawnInk = '';

  /** Draws one frame for scroll position p. Only a turn made by hand is remembered, and only until you scroll away. */
  function draw() {
    const at = pose(p), m = mood(p), hand = handed(p), free = 1 - hand;
    U.uGrow.value = p; U.uTime.value = time;
    if (p !== drawnP) { for (const h of heads) h.update(p); drawnP = p; }
    // tall screens show more below the skull, so it has to start lower
    figure.position.y = (at.y < 0 ? at.y * stage.fit : at.y) + 0.022 * Math.sin(time * 0.55);
    figure.rotation.set(at.pitch, at.yaw + 0.03 * free * Math.sin(time * 0.23), at.roll);
    if (hand === 0) turn.reset();
    else figure.quaternion.premultiply(byHand.identity().slerp(turn.q, hand));
    root.classList.toggle('turnable', hand === 1);
    root.classList.toggle('turning', turn.held);
    stage.light(m, time);
    stage.frame(at.distance, pointer.x * free, pointer.y * free);
    stage.dof?.set('strength', 5.5 * smooth(0.12, 0.42, p));
    const ink = 1 - smooth(0.1, 0.27, p);
    title.material.opacity = 0.92 * ink; title.visible = ink > 0.004;
    title.material.color.copy(stage.mix('text', 0));
    title.scale.setScalar(Math.min(1, 0.72 * stage.camera.aspect * stage.fit));
    petals.userData.uniforms.uFall.value = petalFall(p); petals.userData.uniforms.uTime.value = time;
    petals.visible = petalFall(p) > 0;
    const u = motes.material.uniforms;
    u.uTime.value = time; u.uTint.value.copy(stage.mix('motes', m)); u.uGlow.value = stage.mix('moteGlow', m);
    u.uFly.value = stage.blend.night; u.uScale.value = innerHeight * dpr * 1.87;
    const inkNow = `#${stage.mix('text', smooth(0.62, 0.8, p)).getHexString()}`;
    if (inkNow !== drawnInk) root.style.setProperty('--ink', drawnInk = inkNow);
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
    const to = scrollProgress();
    p += (to - p) * (1 - Math.exp(-dt * 4.2));
    if (Math.abs(to - p) < 0.0002) p = to;
    stage.setBackdrop(backdrop.current, 1 - Math.exp(-dt * 3.5));
    turn.tick(dt);
    if (ms > 0 && !restarted) adapt(ms); // before drawing, because resizing clears the canvas
    draw();
  }
  function once() { p = 1; time = 12; stage.setBackdrop(backdrop.current, 1); draw(); }
  function mode() {
    root.classList.toggle('still', still.matches);
    size();
    if (still.matches) once();
    else { p = scrollProgress(); last = 0; requestAnimationFrame(loop); }
  }

  document.addEventListener('visibilitychange', () => { last = 0; }); // time spent hidden is not a slow frame
  canvas.addEventListener('webglcontextrestored', () => { stage.relight(); if (still.matches) once(); });
  addEventListener('resize', () => { size(); if (still.matches) once(); });

  // Drag to turn. A mouse can start anywhere; a finger has to start on the skull, so the rest of the screen still scrolls.
  const perPixel = () => 0.536 * pose(p).distance * stage.fit / innerHeight; // scene units, and radians at the skull's surface
  const onSkull = (e) => Math.hypot(e.clientX - innerWidth / 2, e.clientY - innerHeight / 2) * perPixel() < 1.15;
  let finger = null, from = null;
  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1 && handed(p) === 1 && onSkull(e.touches[0])) e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0 || handed(p) < 1 || (e.pointerType === 'touch' && !onSkull(e))) return;
    canvas.setPointerCapture(e.pointerId);
    finger = e.pointerId; from = e; turn.held = true; turn.spin.set(0, 0);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger || !turn.held) return;
    turn.drag((e.clientX - from.clientX) * perPixel(), (e.clientY - from.clientY) * perPixel());
    from = e;
    if (still.matches) requestAnimationFrame(once);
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
    window.__bloom = { stage, show(at, t = 12) { p = at; time = t; stage.setBackdrop(backdrop.current, 1); draw(); }, get state() { return { p, dpr, level: pace.level, settled: pace.settled, facing: new THREE.Vector3(0, 0, 1).applyQuaternion(figure.quaternion).toArray() }; }, turn, adapt };
  }
  // Draw the busiest moment once while hidden, so shaders are compiled before anyone scrolls.
  const here = p;
  size(); p = 1; draw(); p = here;
  mode();
  root.classList.add('ready');
}

start().catch((error) => {
  console.error(error);
  root.classList.add('ready', 'no-3d');
});
