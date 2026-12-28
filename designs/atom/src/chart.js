// How likely electrons are at each distance: one hill for each shell, distance in tenfold steps.
import { START } from './electrons.js';
import { SAMPLES, STEP } from './grid.js';
import { TONES, length } from './facts.js';

const W = 280, H = 84, NS = 'http://www.w3.org/2000/svg';
export function createChart(svg, { hover, pick }) {
  let atom, from, to, paths = []; const x = (ln) => ((ln - from) / (to - from)) * W, ln = (px) => from + (px / W) * (to - from);
  const make = (name, attributes, parent = svg) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v); parent.append(e); return e; };
  let band;
  const under = (e) => { const b = svg.getBoundingClientRect(), i = (ln(((e.clientX - b.left) / b.width) * W) - START) / STEP; let best = null, most = 0.02; for (const s of atom.shells) { const v = s.chance[Math.round(Math.min(SAMPLES - 1, Math.max(0, i)))] / Math.sqrt(s.count); if (v > most) { most = v; best = s.n; } } return best; };
  svg.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && atom && hover(under(e))); svg.addEventListener('pointerleave', () => hover(null)); svg.addEventListener('click', (e) => atom && pick(under(e)));
  return {
    set(next) {
      atom = next; svg.replaceChildren(); svg.setAttribute('viewBox', `0 0 ${W} ${H + 16}`);
      from = Math.log(atom.shells[0].peak) - 2.4; to = Math.log(atom.outer.peak) + 1.6; const top = Math.max(...atom.shells.map((s) => Math.max(...s.chance)));
      band = make('rect', { y: 0, height: H, class: 'band' });
      for (let p = Math.ceil(from / Math.LN10); p <= to / Math.LN10; p++) { const at = x(p * Math.LN10); make('path', { d: `M${at} 0V${H}`, class: 'tick' }); if (at > 14 && at < W - 14) make('text', { x: at, y: H + 13, 'text-anchor': 'middle' }).textContent = length(10 ** p, 1); }
      paths = atom.shells.map((s) => { let d = `M0 ${H}`; for (let px = 0; px <= W; px += 2) { const i = (ln(px) - START) / STEP, k = Math.floor(i), v = i < 0 || k >= SAMPLES - 1 ? 0 : s.chance[k] + (s.chance[k + 1] - s.chance[k]) * (i - k); d += `L${px} ${(H - (v / top) * (H - 6)).toFixed(1)}`; } return [s.n, make('path', { d: `${d}L${W} ${H}Z`, fill: TONES[s.n], stroke: TONES[s.n], class: 'hill' })]; });
    },
    light(n) { paths.forEach(([k, p]) => p.classList.toggle('dim', n !== null && k !== n)); },
    /** What the picture shows now, up to its edge. */
    view(span) { if (!band) return; band.setAttribute('x', 0); band.setAttribute('width', Math.max(0, Math.min(W, x(Math.log(span))))); },
  };
}
