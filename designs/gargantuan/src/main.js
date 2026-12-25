import './style.css';
import { createRenderer } from './renderer.js';
import { View } from './view.js';
import { drawn, nextFrame, progress, wait } from './loading.js';

const root = document.documentElement, canvas = document.querySelector('canvas'), form = document.querySelector('form');
const params = new URLSearchParams(location.search), still = matchMedia('(prefers-reduced-motion: reduce)');
const GAS = 2.4; // how fast the gas goes round: units of the hole's mass per second. The inside goes round in about half a minute.

let wake = () => {};
// Temperature of the hottest gas in the true look, in kelvin. Chosen by eye, for the colour; the paper on the film's hole used 4500.
const heat = Math.min(40000, Math.max(2000, Number(params.get('heat')) || 11000));
let look = params.get('look') === 'true' ? 1 : 0, goal = look;
form.elements.look.value = look ? 'true' : 'film';
form.addEventListener('change', () => {
  goal = form.elements.look.value === 'true' ? 1 : 0;
  if (goal) params.set('look', 'true'); else params.delete('look');
  history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}`);
  wake();
});

const view = new View();
const renderer = createRenderer(canvas);
if (renderer) start(); else fallback();

function fallback() { root.classList.add('flat', 'ready'); }

function start() {
  let clock = Number(params.get('clock') ?? 60), last = 0, born = 0, calm = 0, quality = 1, slow = 0, counted = 0, running = false;
  const size = () => {
    // At most 2.2 million pixels: enough for a sharp picture, and it keeps memory and heat low.
    const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio, 2, Math.sqrt(2.2e6 / (w * h))) * quality;
    renderer.resize(w * d, h * d);
  };
  const picture = (moving) => renderer.render(view.frame(innerWidth, innerHeight), { look: look * look * (3 - 2 * look), clock, heat, moving });
  /** Everything is compiled, fetched and drawn sharply behind the loading screen before it opens. */
  async function load() {
    while (renderer.compiled < 1) { progress(0.05 + 0.55 * renderer.compiled); await wait(30); }
    renderer.prepare(); size(); progress(0.65);
    await Promise.race([document.fonts.load('1rem "Familjen Grotesk"'), wait(3000)]); progress(0.7);
    const start = performance.now();
    for (let i = 1; i <= 16 && performance.now() - start < 2500; i++) { await nextFrame(); picture(false); progress(0.7 + 0.28 * (i / 16)); }
    await drawn(renderer.gl);
    if (import.meta.env.DEV) await wait(1000 * (Number(params.get('loading')) || 0)); // ?loading=4 holds it, to look at it
    progress(1); root.classList.add('ready'); wake();
  }

  function frame(time) {
    const dt = Math.min(0.1, (time - last) / 1000 || 0); last = time; born ||= time;
    if (!still.matches) clock += dt * GAS;
    const moved = view.tick(dt, still.matches), before = look;
    look = still.matches ? goal : look + Math.sign(goal - look) * Math.min(Math.abs(goal - look), dt / 1.6);
    const change = Math.abs(look - before) > 0 ? 0.1 : 0;
    picture(moved > 0.05);
    if (moved <= 0.05) adapt(dt);
    // With reduced motion nothing moves by itself, so once the picture is sharp there is nothing left to draw.
    calm = moved || change ? 0 : calm + 1;
    running = !(still.matches && calm > 40);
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
  wake = () => { calm = 0; if (!running && root.classList.contains('ready')) { running = true; last = performance.now(); requestAnimationFrame(frame); } };
  addEventListener('resize', () => { if (root.classList.contains('ready')) { size(); wake(); } });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setTimeout(() => location.reload(), 300); });
  still.addEventListener('change', () => wake());
  load().catch((e) => { console.error(e); fallback(); });
  controls();
  if (import.meta.env.DEV) window.gargantuan = { view, renderer, get look() { return look; }, get clock() { return clock; }, get quality() { return quality; }, set clock(x) { clock = x; } };
}

function controls() {
  const fingers = new Map(), gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const used = () => root.classList.add('used');
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
  canvas.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId); if (!f) return;
    const before = fingers.size === 2 && gap(), dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (fingers.size === 2) view.move(before / Math.max(gap(), 1)); else view.turn(dx * 0.0035, dy * 0.0028);
    used(); wake();
  });
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, (e) => fingers.delete(e.pointerId));
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); view.move(Math.exp(Math.max(-90, Math.min(90, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.0016)); used(); wake(); }, { passive: false });
  canvas.addEventListener('dblclick', () => { view.home(); wake(); });
  canvas.addEventListener('keydown', (e) => {
    const go = { ArrowLeft: () => view.turn(0.12, 0), ArrowRight: () => view.turn(-0.12, 0), ArrowUp: () => view.turn(0, 0.05), ArrowDown: () => view.turn(0, -0.05), '+': () => view.move(0.9), '=': () => view.move(0.9), '-': () => view.move(1.1), Home: () => view.home() }[e.key];
    if (go) { e.preventDefault(); go(); used(); wake(); }
  });
}
