import './style.css';
import elements from './elements.json';
import { createChart } from './chart.js';
import { createChooser } from './chooser.js';
import { electrons } from './electrons.js';
import { ABOUT, SOURCES } from './facts.js';
import { drawn, nextFrame, progress, wait } from './loading.js';
import { Model, same } from './model.js';
import { createParts } from './parts.js';
import { createRenderer } from './renderer.js';
import { DEEPEST, View } from './view.js';

const $ = (q) => document.querySelector(q), root = document.documentElement, canvas = $('canvas'), params = new URLSearchParams(location.search), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const renderer = createRenderer(canvas); if (renderer) start(); else fallback();
function fallback() { root.classList.add('flat', 'ready'); }

function start() {
  const view = new View(), model = new Model(view); let hover = null, pinned = null, playing = !calm, running = false, last = 0, rest = 0, quality = 1, sharp = true, slow = 0, counted = 0, frames = 0, wanted = 0, version = -1, letGo = 0;
  const wide = () => innerWidth > 760, shift = () => (wide() ? [0, 0] : [0, 0.24]), byName = (word) => elements.find((e) => e.sym.toLowerCase() === word.toLowerCase());
  const camera = () => ({ ...view.camera(innerWidth / innerHeight, shift()), pixels: canvas.height / innerHeight });
  const size = () => { // At most 1.6 million pixels; fewer while moving if the device cannot keep up.
    const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio, 2, Math.sqrt(1.6e6 / (w * h))) * (sharp ? 1 : quality); renderer.resize(w * d, h * d);
  };
  const home = () => (model.atom.reach * 1.22) / Math.min(wide() ? 1 : 0.62, (innerWidth / innerHeight) * (wide() ? 0.62 : 1.02));
  const AT = { atom: ['shell', 'subshell', 'orbital', 'nucleus'], nucleus: ['proton', 'neutron'], nucleon: ['up', 'down', 'gluons', 'pairs'] }; AT.between = AT.atom; AT.quark = AT.nucleon;
  const here = (s) => (s && AT[model.level].includes(s.kind) ? s : null), lit = () => here(hover) ?? here(pinned); // a shell chosen outside stays chosen, but says nothing inside the nucleus
  const hovering = (s) => { clearTimeout(letGo); if (same(s, hover)) return; if (s) { hover = s; wake(); } else letGo = setTimeout(() => { hover = null; wake(); }, 90); }; // a short wait, so that nothing blinks between two rows
  const pick = (s, fly = true) => { // chosen from the list: also goes where it can be seen
    clearTimeout(letGo); hover = null; pinned = same(s, pinned) && !(s?.kind === 'orbital') ? null : s;
    if (pinned && fly && ['shell', 'subshell', 'orbital'].includes(pinned.kind)) { touched(); const to = Math.min(view.home, model.spanOf(pinned)); if (view.span / to > 1.9 || view.span / to < 0.75) view.fly(to); }
    if (pinned?.kind === 'nucleus' && fly) { pinned = null; view.fly(model.edge * (model.A === 1 ? 2 : 1.75)); } wake();
  };
  const parts = createParts(model, { hover: hovering, pick, fly: (span) => { pinned = hover = null; touched(); view.fly(span); wake(); }, isotope: (i) => { model.setIsotope(i); pinned = hover = null; view.fit(home(), model.edge); wake(); } });
  const chart = createChart($('.chart svg'), { hover: (n) => hovering(n ? { kind: 'shell', n } : null), pick: (n) => n && pick({ kind: 'shell', n }) });
  const chooser = createChooser({ button: $('.chosen'), panel: $('.chooser'), elements, choose });

  async function choose(z, first = false) {
    const element = elements[Math.min(118, Math.max(1, z)) - 1], ticket = ++wanted; $('.sorry').hidden = true;
    let atom; try { atom = await electrons(element.z); } catch (e) { if (first) throw e; $('.sorry').textContent = `${element.name} could not be loaded. Check the connection and choose it again.`; $('.sorry').hidden = false; return; }
    if (ticket !== wanted) return; // another one was chosen meanwhile
    const deep = !first && view.span < model.atom.shells[0].peak * 0.4 ? model.level : null; pinned = hover = null; model.set(element, atom); if (first || calm) model.grow = first && !calm ? 0 : 1;
    if (first) { view.home = view.goalSpan = view.span = home(); } view.fit(home(), model.edge); if (first) view.span = view.goalSpan; if (deep === 'nucleus') view.goalSpan = model.edge * 1.75; if (deep && deep !== 'between') view.focus = [0, 0, 0];
    const button = $('.chosen'); button.querySelector('small').textContent = element.z; button.querySelector('b').textContent = element.sym; button.querySelector('span').textContent = element.name; button.setAttribute('aria-label', `Element: ${element.name}, ${element.z}. Choose another`); document.title = `${element.name} · Atom`;
    document.querySelectorAll('.step').forEach((b) => { b.disabled = !elements[element.z - 1 + Number(b.dataset.by)]; }); chooser.set(element.z); chart.set(atom);
    if (!first) history.replaceState(null, '', `${location.pathname}${location.search}#${element.sym}`); wake();
  }

  function picture() {
    const c = camera(), scene = model.scene(c); if (model.version !== version) { version = model.version; renderer.setDots(model.dots); } if (scene.sums) renderer.setSums(scene.sums);
    if (scene.orbital) { if (model.fresh) { renderer.setRadial(model.orbital.radial); model.fresh = false; } }
    for (const [part, program] of [['orbital', 'orbital'], ['balls', 'balls'], ['field', 'field']]) if (scene[part] && !renderer.has(program)) { delete scene[part]; rest = 0; } // still being compiled: a moment later
    renderer.render(scene); frames++;
  }
  function words() { const n = parts.update(lit(), here(pinned)); chart.light(n); chart.view(view.span); parts.follow(); $('.play').hidden = !model.lively; $('.cut').hidden = model.level !== 'atom'; canvas.classList.toggle('on', !!hover); }
  function frame(time) {
    const dt = Math.min(0.1, (time - last) / 1000 || 0); last = time; model.on = lit();
    const moved = view.tick(dt, () => model.anchor(), calm), changed = model.tick(dt, lit(), playing, calm); rest = moved || changed ? 0 : rest + 1;
    if (rest === 0) adapt(dt); if (rest >= 4 && !sharp) { sharp = true; size(); } // at rest: the full number of pixels again
    model.camera = camera(); picture(); if (mouse && !held.size && (rest === 3 || (model.lively && frames % 8 === 0))) hovering(model.pick(...mouse, lit(), innerHeight)); words(); // things move under a resting pointer if (!model.lively && rest > 2) renderer.rest();
    running = rest < 6; if (running) requestAnimationFrame(frame);
  }
  function adapt(dt) {
    if (dt <= 0 || dt >= 0.1) return; slow += dt; counted++; if (counted < 24) return;
    if (slow / counted > 1 / 42 && quality > 0.45) { quality *= 0.8; sharp = false; size(); } else if (quality < 1 && sharp) { sharp = false; size(); } slow = counted = 0;
  }
  const touched = () => $('.hint').classList.add('gone');
  function wake() { rest = 0; if (!running && root.classList.contains('ready')) { running = true; last = performance.now(); slow = counted = 0; requestAnimationFrame(frame); } }

  async function load() {
    while (renderer.compiled < 1) { progress(0.05 + 0.5 * renderer.compiled); await wait(20); }
    await choose((byName(location.hash.slice(1)) ?? elements[78]).z, true); size(); progress(0.8); // gold, if nothing else is asked for
    await Promise.race([document.fonts.load('1rem "Familjen Grotesk"'), wait(3000)]); progress(0.9);
    if (import.meta.env.DEV && params.get('span')) { view.span = view.goalSpan = Number(params.get('span')); model.grow = 1; }
    model.camera = camera(); for (let i = 0; i < 2; i++) { await nextFrame(); picture(); } await drawn(renderer.gl);
    if (import.meta.env.DEV) await wait(1000 * (Number(params.get('loading')) || 0)); // ?loading=4 holds it, to look at it
    progress(1); words(); root.classList.add('ready'); wake(); (window.requestIdleCallback ?? setTimeout)(() => renderer.warm());
  }

  // Mouse, fingers and keys.
  const at = (x, y) => { const s = shift(); return [x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, s]; }, held = new Map(); let travelled = 0, apart = 0, middle = null, moving = false, mouse = null;
  const away = (x, y) => { const [a, b, s] = at(x, y); return [(a - s[0]) * innerWidth / innerHeight, b - s[1]]; }; // from the middle of the picture, in spans
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); held.set(e.pointerId, [e.clientX, e.clientY]); if (held.size === 1) travelled = 0; else travelled = 99; apart = 0; middle = null; moving = e.button === 2 || e.button === 1 || e.shiftKey; chooser.close(); touched(); });
  canvas.addEventListener('pointermove', (e) => {
    const before = held.get(e.pointerId); if (!before) { if (e.pointerType === 'mouse') { mouse = at(e.clientX, e.clientY).slice(0, 2); hovering(model.pick(...mouse, lit(), innerHeight)); } return; }
    const x = e.clientX - before[0], y = e.clientY - before[1]; held.set(e.pointerId, [e.clientX, e.clientY]); travelled += Math.hypot(x, y); if (travelled < 4) return; if (hover) { hover = null; }
    if (held.size === 1) { if (moving) view.move(x / innerHeight * 2, -y / innerHeight * 2); else view.turn(x * 0.006, y * 0.005); }
    else { const [a, b] = [...held.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (apart) view.zoom((apart / d) ** 1.6, ...away(...m)); if (middle) view.move((m[0] - middle[0]) / innerHeight * 2, -(m[1] - middle[1]) / innerHeight * 2); apart = d; middle = m; }
    wake();
  });
  const release = (e) => { if (!held.delete(e.pointerId)) return; apart = 0; middle = null; if (e.type === 'pointerup' && travelled < 6 && e.button === 0) { const [x, y] = at(e.clientX, e.clientY), s = model.pick(x, y, pinned, innerHeight, true); pinned = same(s, pinned) ? null : s; hover = null; wake(); } };
  canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release); canvas.addEventListener('pointerleave', () => { mouse = null; hovering(null); }); canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); touched(); const d = e.deltaY * (e.deltaMode === 1 ? 18 : 1); view.zoom(Math.exp(Math.max(-90, Math.min(90, d)) * (e.ctrlKey ? 0.012 : 0.0034)), ...away(e.clientX, e.clientY)); wake(); }, { passive: false });
  const reset = () => { pinned = hover = null; view.focus = view.span > view.home * 0.02 ? view.focus : [0, 0, 0]; view.reset(); wake(); };
  canvas.addEventListener('dblclick', reset); $('.reset').addEventListener('click', reset);
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('dialog').open) { pinned = hover = null; wake(); return; } if (e.target !== canvas && e.target !== document.body) return;
    const go = { ArrowLeft: () => view.turn(-0.15, 0), ArrowRight: () => view.turn(0.15, 0), ArrowUp: () => view.turn(0, 0.1), ArrowDown: () => view.turn(0, -0.1), '+': () => view.zoom(1 / 1.5), '=': () => view.zoom(1 / 1.5), '-': () => view.zoom(1.5), Home: reset, ' ': () => model.lively && $('.play').click() }[e.key]; if (go) { e.preventDefault(); go(); wake(); }
  });
  $('.cut').addEventListener('click', (e) => { model.cutGoal = 1 - model.cutGoal; e.currentTarget.setAttribute('aria-pressed', model.cutGoal === 1); wake(); });
  $('.play').textContent = playing ? 'Pause' : 'Play'; $('.play').addEventListener('click', () => { playing = !playing; $('.play').textContent = playing ? 'Pause' : 'Play'; wake(); });
  document.querySelectorAll('.step').forEach((b) => b.addEventListener('click', () => choose(model.element.z + Number(b.dataset.by))));
  $('.parts-toggle').addEventListener('click', (e) => { const open = $('.parts').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', open); });
  const dialog = $('dialog'); $('dialog div').innerHTML = ABOUT.map(([h, p]) => `<h3>${h}</h3><p>${p}</p>`).join('') + `<h3>Sources</h3><ul>${Object.values(SOURCES).map(([name, url]) => `<li><a href="${url}" target="_blank" rel="noreferrer">${name}</a></li>`).join('')}</ul><p><a href="./LICENSES.txt">Credits and licences</a></p>`;
  $('.about').addEventListener('click', () => dialog.showModal()); $('.close').addEventListener('click', () => dialog.close()); dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  addEventListener('hashchange', () => { const e = byName(location.hash.slice(1)); if (e && e !== model.element) choose(e.z); });
  addEventListener('resize', () => { if (!root.classList.contains('ready')) return; size(); view.fit(home(), model.edge); wake(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setTimeout(() => location.reload(), 300); });
  load().catch((e) => { console.error(e); fallback(); });
  if (import.meta.env.DEV) window.atom = { view, model, renderer, choose, wake, size, DEEPEST, get frames() { return frames; }, get running() { return running; }, get hover() { return hover; }, get pinned() { return pinned; }, get quality() { return quality; }, set playing(x) { playing = x; } };
}
