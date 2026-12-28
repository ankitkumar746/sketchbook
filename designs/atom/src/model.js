// What there is to see at the present zoom, and what is under the pointer. Lengths in fm; the scene for the renderer is in spans (see view.js).
import { dice, distanceFor, look, scatter, surface, within } from './electrons.js';
import { COLOURS, PROTON_FM, QUARK_LIMIT_FM, TONES, count, length } from './facts.js';
import { SHAPES, boxes, code } from './harmonics.js';
import { chargeRadius, edge, pack, quarks } from './nucleus.js';
import { sums, through } from './sums.js';
import { passes, project, sight } from './view.js';

export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const linear = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const TONE = Object.fromEntries(Object.entries({ ...TONES, ...COLOURS }).map(([k, v]) => [k, linear(v)])), KINDS = ['proton', 'neutron', 'up', 'down', 'gluons', 'pairs'], ease = (now, goal, by) => (Math.abs(goal - now) < 0.004 ? goal : now + (goal - now) * by);
const PAIRS = 22, balls = new Float32Array(320 * 8), points = new Float32Array((PAIRS * 2 + 4) * 8);
export const same = (a, b) => a === b || (!!a && !!b && a.kind === b.kind && a.n === b.n && a.index === b.index && a.m === b.m && a.k === b.k);

export class Model {
  constructor(view) { this.view = view; this.clock = 3; this.lit = []; this.kinds = Object.fromEntries(KINDS.map((k) => [k, 1])); this.cut = this.cutGoal = 1; this.grow = 1; this.show = 0; this.nucleon = this.quark = null; this.version = 0; }
  set(element, atom) { this.element = element; this.atom = atom; this.iso = 0; this.ballsOf = null; this.nucleon = this.quark = null; this.lit = atom.subshells.map(() => 1); this.grow = 0; this.orbital = null; this.show = 0; this.dots = scatter(atom); this.version++; }
  setIsotope(i) { this.iso = i; this.ballsOf = null; this.nucleon = this.quark = null; }
  get isotope() { return this.element.iso[this.iso]; }
  get A() { return this.isotope[0]; }
  get measured() { return this.isotope[3] > 0; }
  /** Charge radius. */
  get radius() { return chargeRadius(this.A, this.isotope[3]); }
  /** Where the nucleus ends. */
  get edge() { return this.A === 1 ? PROTON_FM : edge(this.radius); }
  get ratio() { return this.atom.outer.peak / this.edge; }
  /** Protons and neutrons are only placed when one comes near enough to see them. */
  get nucleons() { return (this.ballsOf ??= pack(this.element.z, this.A, this.isotope[3])); }
  get level() { const s = this.view.span; return s > this.atom.shells[0].peak * 0.4 ? 'atom' : s > this.edge * 8 ? 'between' : s > 2.2 && this.A > 1 ? 'nucleus' : s > 0.03 ? 'nucleon' : 'quark'; }
  get inside() { return smooth(Math.log(2.3), Math.log(0.95), Math.log(this.view.span)); } // how far one is into a nucleon, 0 to 1
  get lively() { return this.inside > 0.01; }
  get atQuarks() { return quarks(this.nucleons[this.nucleon ?? 0].proton, this.nucleon ?? 0, this.clock).map((q) => ({ ...q, at: q.at.map((v, i) => v + this.nucleons[this.nucleon ?? 0].at[i]) })); }
  spanOf(s) { const a = this.atom; if (s.kind === 'shell') return Math.max(...a.shells.find((x) => x.n === s.n).own.map((x) => distanceFor(x, 0.85))) * 1.5; return distanceFor(a.subshells[s.index], s.kind === 'orbital' ? 0.96 : 0.85) * (s.kind === 'orbital' ? 1.25 : 1.5); }

  /** The place one is drawn to when zooming in: the nucleus, then one of its nucleons, then one of its quarks. */
  anchor() {
    const { span, pointer } = this.view, line = () => sight(...pointer, this.camera);
    if (span > this.edge * 1.6) this.nucleon = null; if (span > 0.8) this.quark = null; if (this.A === 1) this.nucleon = 0;
    if (span > this.edge * 1.3 && this.nucleon === null) return [0, 0, 0];
    if (this.nucleon === null) { const s = line(); this.nucleon = this.nearest(this.nucleons.map((n) => n.at), s, PROTON_FM); }
    if (span > 0.55 && this.quark === null) return this.nucleons[this.nucleon].at;
    const all = this.atQuarks; if (this.quark === null) this.quark = this.nearest(all.map((q) => q.at), line(), 0.02);
    return all[this.quark].at;
  }
  nearest(places, line, r) { let best = 0, least = Infinity; places.forEach((p, i) => { const { along, near } = passes(line, this.here(p)), v = near / Math.max(r / this.view.span, 0.02) + along * 0.6 + (along < 0.5 ? 1e3 : 0); if (v < least) { least = v; best = i; } }); return best; }
  /** From fm to spans from the focus. */
  here(p) { const { focus, span } = this.view; return [(p[0] - focus[0]) / span, (p[1] - focus[1]) / span, (p[2] - focus[2]) / span]; }

  /** Lets time pass. on: the selection that is lit. Returns whether anything still changes. */
  tick(dt, on, moving, calm) {
    const by = calm ? 1 : 1 - Math.exp(-dt * 12), before = [...this.lit, ...KINDS.map((k) => this.kinds[k]), this.cut, this.grow, this.show].join(), away = on && !['shell', 'subshell', 'orbital'].includes(on.kind);
    this.lit = this.lit.map((v, i) => { const s = this.atom.subshells[i], hit = on?.kind === 'shell' ? s.n === on.n : on?.kind === 'subshell' ? i === on.index : false; return ease(v, !on ? 1 : on.kind === 'orbital' ? 0.035 : away ? 0.45 : hit ? 1.35 : 0.09, by); });
    for (const k of KINDS) this.kinds[k] = ease(this.kinds[k], !on || !KINDS.includes(on.kind) || on.kind === k ? 1 : 0.13, by);
    this.cut = ease(this.cut, on?.kind === 'orbital' ? 0 : this.cutGoal, by * 0.6); this.grow = calm ? 1 : Math.min(1, this.grow + dt / 1.1);
    if (on?.kind === 'orbital' && !(this.orbital && this.orbital.index === on.index && this.orbital.m === on.m)) this.prepare(on);
    this.show = ease(this.show, on?.kind === 'orbital' ? 1 : 0, by); if (!this.show && this.orbital) { this.orbital = null; this.dots = scatter(this.atom); this.version++; }
    if (moving && this.lively) { // the quark one looks at stays where it is on the picture
      const old = this.quark === null ? null : this.atQuarks[this.quark].at; this.clock += dt * Math.min(1, this.view.span / 0.25 + 0.12);
      if (old) { const now = this.atQuarks[this.quark].at, hold = smooth(0.8, 0.25, this.view.span); this.view.focus = this.view.focus.map((v, i) => v + (now[i] - old[i]) * hold); }
    }
    return before !== [...this.lit, ...KINDS.map((k) => this.kinds[k]), this.cut, this.grow, this.show].join() || (moving && this.lively);
  }
  prepare({ index, m }) {
    const subshell = this.atom.subshells[index], dots = scatter(this.atom, { subshell, m }), { radial, level } = surface(subshell, m, dots); this.dots = dots; this.version++;
    this.orbital = { index, m, radial, level, reach: distanceFor(subshell, 0.985), kind: code(subshell.l, m) }; this.fresh = true;
  }

  /** Everything the renderer needs. camera: view.camera(). */
  scene(camera) {
    this.camera = camera; const { atom, view, kinds } = this, { span } = view, scene = { camera, cut: this.cut, cloud: 0.13 * smooth(Math.log(25), Math.log(160), Math.log(span)) };
    const share = this.edge / span, far = smooth(0.05, 0.012, share), inside = this.inside;
    if (scene.cloud) {
      const last = atom.shells.length, open = (s) => smooth(0, 0.45, this.grow * 1.45 - (atom.shells.findIndex((x) => x.n === s.n) / last)), tones = atom.subshells.map((s, i) => { const shell = atom.shells.find((x) => x.n === s.n); return TONE[s.n].map((v) => v * this.lit[i] * open(s) * shell.count ** -0.75); });
      const key = `${this.version} ${span} ${this.lit} ${this.grow}`; if (key !== this.key) { this.key = key; scene.sums = sums(atom.subshells.map((s) => ({ chance: s.scaled ??= s.chance.map((v) => v * s.occ) })), tones, span); }
      const o = this.orbital; scene.dots = { grow: 0.5 * smooth(Math.log(25), Math.log(160), Math.log(span)), signed: !!o, tones: o ? [TONE.plus, TONE.minus].map((t) => t.map((v) => v * 0.55 * this.show)) : atom.subshells.map((s, i) => TONE[s.n].map((v) => v * Math.min(1, this.lit[i]) * open(s))) };
      if (o && this.show) scene.orbital = { ...o, show: this.show, plus: TONE.plus, minus: TONE.minus };
    }
    if (share > 0.012 && inside < 1) {
      const chosen = this.nucleon, near = smooth(3, 1.3, span), order = this.nucleons.map((n, i) => { const p = this.here(n.at); return [p, i, (p[0] - camera.eye[0]) * camera.ahead[0] + (p[1] - camera.eye[1]) * camera.ahead[1] + (p[2] - camera.eye[2]) * camera.ahead[2]]; }).sort((a, b) => b[2] - a[2]); let n = 0;
      const mid = chosen === null ? 4 : order.find((o) => o[1] === chosen)[2];
      for (const [p, i, deep] of order) {
        const { proton } = this.nucleons[i], kind = proton ? 'proton' : 'neutron', single = this.on?.index === i && KINDS.includes(this.on.kind), light = this.on?.index !== undefined && KINDS.includes(this.on?.kind) ? (single ? 1 : 0.35) : kinds[kind];
        const before = i === chosen ? 0 : smooth(0, 0.8 * PROTON_FM / span, mid - deep), alpha = (1 - far) * (1 - inside) * (1 - near * (i === chosen ? 0 : 0.55 + 0.45 * before));
        if (alpha < 0.01) continue; balls.set([...p, PROTON_FM / span, ...TONE[kind].map((v) => v * (0.12 + 0.88 * light)), alpha], n++ * 8);
      }
      if (n) scene.balls = [balls, n, 4 - share];
    }
    let marks = 0; const mark = (p, size, tone, alpha) => points.set([...p, size, ...tone, alpha], marks++ * 8);
    if (far > 0) mark(this.here([0, 0, 0]), 13 * camera.pixels, TONE.proton, far * (this.on && this.on.kind !== 'nucleus' ? 0.5 : 1) * this.grow);
    if (inside > 0.01) {
      const all = this.atQuarks, proton = this.nucleons[this.nucleon ?? 0].proton, heart = this.nucleons[this.nucleon ?? 0].at;
      scene.field = { centre: this.here(heart), quarks: all.map((q) => this.here(q.at)), tone: TONE[proton ? 'proton' : 'neutron'], radius: PROTON_FM / span, time: this.clock, show: inside, field: 0.15 + 0.85 * kinds.gluons };
      for (const q of all) mark(this.here(q.at), 26 * camera.pixels, TONE[q.up ? 'up' : 'down'], inside * kinds[q.up ? 'up' : 'down']);
      this.pairs(heart, (p, size, tone, alpha) => mark(p, size * camera.pixels, tone, alpha * inside * kinds.pairs));
    }
    scene.marks = [points, marks]; return scene;
  }
  /** Quarks and antiquarks that come and go, wherever one looks inside the nucleon. */
  pairs(heart, mark) {
    const { focus, span } = this.view, reach = Math.min(0.62, span * 0.95), centre = span < 0.65 ? focus : heart, many = Math.round(PAIRS * (0.45 + 0.55 * smooth(0.6, 0.05, span)));
    for (let i = 0; i < many; i++) {
      const age = this.clock * (0.55 + (i % 5) * 0.09) + i * 0.618, born = Math.floor(age), t = age - born, roll = dice(i * 977 + born * 131), at = [0, 1, 2].map((k) => centre[k] + (roll() * 2 - 1) * reach), away = [0, 1, 2].map(() => (roll() * 2 - 1) * 0.07 * Math.min(span, 0.9) * Math.sin(t * Math.PI));
      if (Math.hypot(...at.map((v, k) => v - heart[k])) > 0.72) continue; const glow = Math.sin(t * Math.PI) ** 2 * 0.6;
      mark(this.here(at.map((v, k) => v + away[k])), 11, TONE.up, glow); mark(this.here(at.map((v, k) => v - away[k])), 11, TONE.down, glow);
    }
  }

  /** What is at a point of the picture (-1 to 1). Whoever is already chosen keeps a small lead, so that nothing flickers between two. The gluon field is everywhere inside a nucleon, so it takes a click. */
  pick(x, y, held, height = 800, click = false) {
    const { atom, camera, view } = this, { span } = view, line = sight(x, y, camera), share = this.edge / span, inside = this.inside;
    if (inside > 0.4) {
      const all = this.atQuarks; let best = null, least = 30; all.forEach((q, k) => { const p = project(this.here(q.at), camera), d = Math.hypot((p.x - x) * camera.aspect, p.y - y) * height / 2 - (held?.k === k ? 6 : 0); if (p.deep > 0 && d < least) { least = d; best = k; } });
      if (best !== null) return { kind: all[best].up ? 'up' : 'down', k: best };
      return click && passes(line, this.here(this.nucleons[this.nucleon ?? 0].at)).near * span < 0.8 ? { kind: 'gluons' } : null;
    }
    if (share > 0.03) {
      let best = null, least = Infinity; this.nucleons.forEach((n, i) => { const { along, near } = passes(line, this.here(n.at)), r = PROTON_FM / span; if (near < r && along > 0) { const hit = along - Math.sqrt(r * r - near * near); if (hit < least) { least = hit; best = i; } } });
      return best === null ? null : { kind: this.nucleons[best].proton ? 'proton' : 'neutron', index: best };
    }
    const middle = this.here([0, 0, 0]), dot = project(middle, camera); if (Math.hypot((dot.x - x) * camera.aspect, dot.y - y) * height / 2 < (held?.kind === 'nucleus' ? 16 : 11)) return { kind: 'nucleus' };
    if (span < 160) return null;
    const { near } = passes(line, middle), face = this.cut > 0.5 ? this.face(line, middle) : 0; let best = null, most = 0.14;
    for (const s of atom.shells) { const dim = s.count ** -0.75, past = 1 - smooth(0.8, 2.2, s.peak / span), v = (face ? 0.35 * through(s.chance, near * span) + 2 * look(s.chance, face * span) : through(s.chance, near * span)) * dim * past * (held?.n === s.n ? 1.25 : 1); if (v > most) { most = v; best = s.n; } }
    return best === null ? null : { kind: 'shell', n: best };
  }
  /** Where a line of sight meets a face of the opened eighth: how far that is from the nucleus, or 0. */
  face({ eye, dir }, middle) {
    let from = 0, to = Infinity; for (let k = 0; k < 3; k++) { const m = eye[k] - middle[k], t = -m / dir[k]; if (dir[k] > 0) from = Math.max(from, t); else to = Math.min(to, t); }
    return to > from && to < 1e5 ? Math.hypot(...eye.map((v, k) => v + dir[k] * to - middle[k])) : 0;
  }

  /** Circles for tenfold steps on the empty way to the nucleus, the limit on the size of a quark, and names next to things. */
  notes() {
    const { camera, view, atom } = this, { span } = view, rings = [], labels = [], way = smooth(atom.shells[0].peak * 1.2, atom.shells[0].peak * 0.35, span) * smooth(this.edge * 5, this.edge * 14, span), centre = project(this.here([0, 0, 0]), camera);
    if (way > 0) for (let p = Math.floor(Math.log10(span)); p > Math.log10(span) - 2.2; p--) { const r = 10 ** p / span, a = way * smooth(0.03, 0.12, r) * smooth(1.0, 0.8, r); if (a > 0.01 && 10 ** p > this.edge) { rings.push({ x: centre.x, y: centre.y, r: r * centre.size, alpha: a * 0.4 }); labels.push({ text: length(10 ** p, 1), x: centre.x, y: centre.y + r * centre.size, alpha: a, kind: 'ring' }); } }
    const far = way * smooth(0.05, 0.012, this.edge / span); if (far > 0.02) labels.push({ text: 'The nucleus is here, still far too small to draw', x: centre.x, y: centre.y, alpha: far, kind: 'side wide' });
    if (this.inside > 0.3) {
      const all = this.atQuarks; all.forEach((q, k) => { const p = project(this.here(q.at), camera); if (p.deep > 0.3 && Math.abs(p.x) < 1.1) labels.push({ text: `${q.up ? 'up' : 'down'}, ${q.charge}`, x: p.x, y: p.y, alpha: smooth(0.3, 0.9, this.inside) * (k === this.quark || span > 0.05 ? 1 : 0), kind: 'side' }); });
      const r = QUARK_LIMIT_FM / span, a = smooth(0.02, 0.09, r), p = a > 0 && this.quark !== null && project(this.here(all[this.quark].at), camera); if (p && p.deep > 0.5) { rings.push({ x: p.x, y: p.y, r: r * p.size, alpha: a, limit: true }); labels.push({ text: 'If a quark has a size at all, it is smaller than this', x: p.x, y: p.y - r * p.size - 0.05, alpha: a, kind: 'ring' }); }
    }
    return { rings, labels };
  }
  /** For facts.js. */
  get facts() { const n = this.A === 1 ? 0 : this.nucleon ?? 0, near = this.lively || this.ballsOf; return { element: this.element, atom: this.atom, isotope: this.isotope, radius: this.radius, measured: this.measured, level: this.level, ratio: this.ratio, inside: within(this.atom, this.view.span), proton: near ? this.nucleons[n].proton : true, quark: near && this.quark !== null ? (this.atQuarks[this.quark].up ? 'up' : 'down') : 'up' }; }
  charge(k) { return this.atQuarks[k].charge; }
  orbitals(index) { const s = this.atom.subshells[index]; return boxes(s.l, s.occ).map((fill, m) => ({ kind: 'orbital', index, m, fill, name: SHAPES[s.l][m].name })); }
  stops() { return [['Atom', this.view.home], ...(this.A > 1 ? [['Nucleus', this.edge * 1.75]] : []), [this.A === 1 || this.nucleon === null || this.nucleons[this.nucleon].proton ? 'Proton' : 'Neutron', 0.92], ['Quark', 6e-4]]; }
}
