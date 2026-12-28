import './style.css';
import { createRenderer } from './renderer.js';
import { state } from './timeline.js';
import { View } from './view.js';
import { Poke } from './poke.js';
import { drawn, nextFrame, progress, wait } from './loading.js';

const root = document.documentElement, canvas = document.querySelector('canvas'), button = document.querySelector('button');
const params = new URLSearchParams(location.search), START = 3; // seconds into the round: apart, about to come together
const calmer = matchMedia('(prefers-reduced-motion: reduce)').matches;
const view = new View(), poke = new Poke(), renderer = createRenderer(canvas);
if (renderer) start(); else fallback();
function fallback() { root.classList.add('flat', 'ready'); }

function start() {
  // Asked for less motion: the page opens paused, at a moment worth looking at.
  let clock = Number(params.get('t') ?? (calmer ? 9.2 : START)), playing = !calmer && !params.has('t'), last = 0, born = 0, quality = 1, slow = 0, counted = 0, running = false, rest = 0;
  const size = () => {
    // At most 1.6 million pixels: enough for this soft picture, and it keeps memory and heat low.
    const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio, 2, Math.sqrt(1.6e6 / (w * h))) * quality;
    renderer.resize(w * d, h * d);
  };
  const camera = () => view.camera(innerWidth, innerHeight, clock);
  const picture = () => renderer.render(state(clock), camera(), poke.now, clock);
  const label = () => { button.textContent = playing ? 'Pause' : 'Play'; };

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
    if (playing) clock += dt * (Number(params.get('speed')) || 1);
    view.tick(dt); const wobbling = poke.tick(dt);
    picture(); adapt(dt);
    rest = playing || wobbling || Math.abs(view.goalYaw - view.yaw) + Math.abs(view.goalPitch - view.pitch) > 1e-4 ? 0 : rest + 1;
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
  const toggle = () => { playing = !playing; label(); wake(); };

  button.addEventListener('click', toggle);
  addEventListener('resize', () => { if (root.classList.contains('ready')) { size(); wake(); } });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setTimeout(() => location.reload(), 300); });
  let held = null, travelled = 0;
  canvas.addEventListener('pointerdown', (e) => { if (held !== null) return; canvas.setPointerCapture(e.pointerId); held = e.pointerId; travelled = 0; });
  canvas.addEventListener('pointermove', (e) => { if (e.pointerId !== held) return; travelled += Math.hypot(e.movementX, e.movementY); view.turn(e.movementX * 0.004, e.movementY * 0.003); wake(); });
  canvas.addEventListener('pointerup', (e) => { if (e.pointerId !== held) return; held = null; if (travelled < 6) { poke.at(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2, camera(), state(clock)); wake(); } });
  canvas.addEventListener('pointercancel', () => { held = null; });
  canvas.addEventListener('dblclick', () => { view.home(); wake(); });
  canvas.addEventListener('keydown', (e) => {
    const go = { ArrowLeft: () => view.turn(0.15, 0), ArrowRight: () => view.turn(-0.15, 0), ArrowUp: () => view.turn(0, 0.1), ArrowDown: () => view.turn(0, -0.1), Home: () => view.home(), ' ': toggle }[e.key];
    if (go) { e.preventDefault(); go(); wake(); }
  });
  load().catch((e) => { console.error(e); fallback(); });
  if (import.meta.env.DEV) window.cell = { view, renderer, poke, camera, state, get clock() { return clock; }, set clock(x) { clock = x; }, get quality() { return quality; }, get playing() { return playing; } };
}
