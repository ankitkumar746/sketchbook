import './style.css';
import { createRenderer } from './renderer.js';
import { FOUR, TWO, alike, blend, moment, shape, smooth, state, turn } from './timeline.js';
import { View } from './view.js';
import { Poke } from './poke.js';
import { Drift } from './drift.js';
import { drawn, nextFrame, progress, wait } from './loading.js';

const root = document.documentElement, canvas = document.querySelector('canvas'), button = document.querySelector('.play'), cellChoices = [...document.querySelectorAll('.cells button')], lookChoices = [...document.querySelectorAll('.look button')], slider = document.querySelector('input'), shown = document.querySelector('output');
const params = new URLSearchParams(location.search);
const calmer = matchMedia('(prefers-reduced-motion: reduce)').matches;
const view = new View(), poke = new Poke(), drift = new Drift(), renderer = createRenderer(canvas, drift);
const LOOKS = { teal: [0, 0], deep: [1, 1], dark: [1, 0] }; // how dark, how uneven
if (renderer) start(); else fallback();
function fallback() { root.classList.add('flat', 'ready'); }

function start() {
  // Asked for less motion: the page opens paused, at a moment worth looking at.
  // The address remembers what was chosen, such as #four,dark,1.5x
  const chosen = location.hash.slice(1).split(',');
  let plan = chosen.includes('four') ? FOUR : TWO, look = chosen.find((w) => w in LOOKS) ?? 'teal', tint = [...LOOKS[look]];
  slider.value = parseFloat(chosen.find((w) => /^[\d.]+x$/.test(w))) || 1; let speed = Number(slider.value);
  // clock drives the water, at the place in the round. They run together, until a change between two and four moves `at`.
  let clock = Number(params.get('t') ?? (calmer ? plan.still : plan.start)), at = clock, rolled = 0, before = null, since = 0, playing = !calmer && !params.has('t'), last = 0, born = 0, quality = 1, slow = 0, counted = 0, running = false, rest = 0;
  const size = () => {
    // At most 1.6 million pixels: enough for this soft picture, and it keeps memory and heat low.
    const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio, 2, Math.sqrt(1.6e6 / (w * h))) * quality;
    renderer.resize(w * d, h * d);
  };
  const MORPH = 1.8; // seconds from two to four and back
  const cells = () => { const now = moment(plan, at); return shape(before ? blend(before, now, smooth(0, MORPH, since)) : now, turn(plan, at) + rolled); };
  const camera = (now = cells()) => view.camera(innerWidth, innerHeight, clock, now.spread);
  const picture = () => { const now = cells(); renderer.render(now, camera(now), poke.now, clock, ...tint.map((v) => smooth(0, 1, v))); };
  const label = () => {
    button.textContent = playing ? 'Pause' : 'Play'; shown.textContent = `${speed.toFixed(1)}x`; slider.setAttribute('aria-valuetext', `${speed.toFixed(1)} times`);
    cellChoices.forEach((c) => c.setAttribute('aria-pressed', (c.value === 'four') === (plan === FOUR))); lookChoices.forEach((c) => c.setAttribute('aria-pressed', c.value === look));
  };
  const changed = () => {
    const words = [plan === FOUR && 'four', look !== 'teal' && look, speed !== 1 && `${speed}x`].filter(Boolean).join(',');
    history.replaceState(null, '', location.pathname + location.search + (words && `#${words}`)); label(); wake();
  };
  /** Goes over to two or four cells from whatever shape they are in now. */
  function choose(next) {
    if (next === plan) return;
    const now = moment(plan, at), rolls = turn(plan, at) + rolled, moving = playing || !calmer;
    before = moving ? (before ? blend(before, now, smooth(0, MORPH, since)) : now) : null; since = 0;
    at = moving ? alike(next, plan, at) : next.still; plan = next; rolled = rolls - turn(plan, at);
    changed();
  }

  /** Everything is compiled, fetched and drawn behind the loading screen before it opens. */
  async function load() {
    while (renderer.compiled < 1) { progress(0.05 + 0.6 * renderer.compiled); await wait(30); }
    renderer.prepare(); size(); progress(0.75);
    await Promise.race([document.fonts.load('1rem "Familjen Grotesk"'), wait(3000)]); progress(0.85);
    for (let i = 0; i < 3; i++) { await nextFrame(); picture(); }
    await drawn(renderer.gl);
    if (import.meta.env.DEV) await wait(1000 * (Number(params.get('loading')) || 0)); // ?loading=4 holds it, to look at it
    progress(1); label(); root.classList.add('ready'); wake();
  }
  function frame(time) {
    const dt = Math.min(0.1, (time - last) / 1000 || 0); last = time; born ||= time;
    if (playing) { const step = dt * speed; clock += step; at += step; }
    if (before && (since += dt) >= MORPH) before = null;
    const goal = LOOKS[look]; tint = tint.map((v, i) => (calmer ? goal[i] : v + Math.sign(goal[i] - v) * Math.min(Math.abs(goal[i] - v), dt / 1.2)));
    view.tick(dt); const wobbling = poke.tick(dt), pushing = drift.tick(dt, playing);
    picture(); adapt(dt);
    rest = playing || before || tint.some((v, i) => v !== goal[i]) || wobbling || pushing || Math.abs(view.goalYaw - view.yaw) + Math.abs(view.goalPitch - view.pitch) > 1e-4 ? 0 : rest + 1;
    running = rest < 5; // paused and still: nothing left to draw
    if (running) requestAnimationFrame(frame);
  }
  /** Fewer pixels if the device cannot keep up. */
  function adapt(dt) {
    if (dt <= 0 || dt >= 0.1 || last - born < 1500) return;
    slow += dt; counted++;
    if (counted < 50) return;
    if (slow / counted > 1 / 38 && quality > 0.45) { quality *= 0.8; size(); }
    slow = counted = 0;
  }
  function wake() { rest = 0; if (!running && root.classList.contains('ready')) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
  /** On a cell: dents its skin. In the water: pushes what floats there. */
  function tap(x, y) { const now = cells(), from = camera(now); if (!poke.at(x, y, from, now)) drift.push(x, y, clock, now, from); wake(); }
  const toggle = () => { playing = !playing; label(); wake(); };

  addEventListener('hashchange', () => location.reload()); // somebody changed the address by hand
  button.addEventListener('click', toggle);
  cellChoices.forEach((c) => c.addEventListener('click', () => choose(c.value === 'four' ? FOUR : TWO)));
  lookChoices.forEach((c) => c.addEventListener('click', () => { look = c.value; changed(); }));
  slider.addEventListener('input', () => { speed = Number(slider.value); changed(); });
  addEventListener('resize', () => { if (root.classList.contains('ready')) { size(); wake(); } });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setTimeout(() => location.reload(), 300); });
  let held = null, travelled = 0;
  canvas.addEventListener('pointerdown', (e) => { if (held !== null) return; canvas.setPointerCapture(e.pointerId); held = e.pointerId; travelled = 0; });
  canvas.addEventListener('pointermove', (e) => { if (e.pointerId !== held) return; travelled += Math.hypot(e.movementX, e.movementY); view.turn(e.movementX * 0.004, e.movementY * 0.003); wake(); });
  canvas.addEventListener('pointerup', (e) => { if (e.pointerId !== held) return; held = null; if (travelled < 6) tap(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); });
  canvas.addEventListener('pointercancel', () => { held = null; });
  canvas.addEventListener('dblclick', () => { view.home(); wake(); });
  canvas.addEventListener('keydown', (e) => {
    const go = { ArrowLeft: () => view.turn(0.15, 0), ArrowRight: () => view.turn(-0.15, 0), ArrowUp: () => view.turn(0, 0.1), ArrowDown: () => view.turn(0, -0.1), Home: () => view.home(), ' ': toggle }[e.key];
    if (go) { e.preventDefault(); go(); wake(); }
  });
  load().catch((e) => { console.error(e); fallback(); });
  if (import.meta.env.DEV) window.cell = { view, renderer, poke, camera, cells, state, TWO, FOUR, get plan() { return plan; }, drift, get tint() { return tint; }, get speed() { return speed; }, get clock() { return clock; }, set clock(x) { clock = at = x; }, get quality() { return quality; }, get playing() { return playing; } };
}
