import * as THREE from 'three';
import { onset, wilt, droop, FALLING } from './cycle.js';
import { rng } from './rng.js';
import { smooth } from './timeline.js';
import { U, PER_ROW } from './plants/shared.js';
import { pieceAt } from './plants/stems.js';

// How many of each let go by themselves. Other petals shrivel up where they are; other leaves come down with their stem.
const FALL = { poppy: 0.5, anemone: 0.35, peony: 0.14, gold: 0.1, blossom: 0.15, daisy: 0.02, bell: 0.12, clinging: 0.05, leaf: 0.12 };
const SNAP = 0.55; // seconds a breaking stem takes to tip over before it comes off
const HURRY = 1.8; // how much the falling speeds up; 1 is a steady pace
const FLOOR = -3;
const V = () => new THREE.Vector3();
const at = V(), pull = V(), size = V(), m = new THREE.Matrix4(), back = new THREE.Matrix4(), q = new THREE.Quaternion();
const ATTACHED = 0, LOOSE = 1, GONE = 2;

/**
 * When each length of stem snaps, from 0 to 1. One here and there at first, then gradually more, and never many at once:
 * the moments are laid out in advance and dealt out at random. Each stem goes from its tip down.
 */
export function schedule(plants, random) {
  const n = plants.reduce((sum, pieces) => sum + pieces.length, 0);
  const moments = Array.from({ length: n }, (_, i) => ((i + 0.5) / n) ** (1 / HURRY));
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [moments[i], moments[j]] = [moments[j], moments[i]]; }
  for (const pieces of plants) {
    const own = moments.splice(0, pieces.length).sort((a, b) => b - a);
    pieces.forEach((q, i) => { q.when = i ? Math.max(0.001, Math.min(own[i], pieces[i - 1].when - (SNAP + 0.1) / FALLING)) : own[i]; }); // the part above is off first
  }
}

/**
 * Everything that comes off a dying plant. Nothing is swapped for a stand-in: each piece keeps its own shape and colour,
 * and once it lets go, the plant shader moves it by the matrix written here (see piece() in plants/shared.js).
 * Petals go while the garden dies (`decay`). From before the last petals on, leaves, ferns, stems and hanging vines go (`fall`, so they are `late`).
 * What still sits on a stem when it snaps rides down with it: the stem is its `carrier`.
 */
export class Shed {
  constructor({ heads, leaves, bells, stems, fronds }, random) {
    this.items = [];
    const add = (item) => { this.items.push(Object.assign(item, { state: ATTACHED, seed: random() })); item.carrier?.riders.push(item); };
    const plants = [...stems.filter((s) => !s.twig), ...fronds].map((s) => s.pieces ?? []);
    schedule(plants, rng(61));
    this.carriers = plants.flat();
    for (const piece of this.carriers) piece.riders = [];
    const petal = (index, kind, late, phase, flex, matrix, middle, carrier) =>
      add({ index, falls: random() < FALL[kind], when: onset(phase) + 0.24 + 0.36 * random() + late, phase, flex, matrix, middle, carrier });
    for (const { kind, list, first } of heads) {
      const petals = kind.petals.userData.list, long = kind.shape[0];
      list.forEach((h, i) => petals.forEach(([angle, layer], k) => petal(first + i * petals.length + k, kind.name, 0.015 * layer, h.phase,
        () => h.now.flex, () => h.matrix, new THREE.Vector3(0.45 * Math.cos(angle), 0.15, 0.45 * Math.sin(angle)).multiplyScalar(long), h.pts && pieceAt(h, 1))));
    }
    for (const piece of this.carriers) add(Object.assign(piece, { late: true, falls: true }));
    const middle = new THREE.Vector3(0, 0.5, 0);
    bells.userData.list.forEach((l, i) => petal(bells.userData.first + i, 'bell', 0, l.phase, () => l.flex, () => l.matrix, middle, pieceAt(l.stem, l.t)));
    for (const mesh of leaves) mesh.userData.list.forEach((l, i) => {
      const index = mesh.userData.first + i, flex = () => l.flex, matrix = () => l.matrix;
      if (l.phase < 0) return petal(index, 'clinging', 0, l.phase, flex, matrix, middle); // on the vines that recede
      const carrier = pieceAt(l.stem, Math.max(l.t, l.stem.pieces[0]?.from ?? 0));
      add({ index, late: true, falls: random() < FALL.leaf, when: 0.85 * carrier.when * Math.sqrt(random()), // a leaf falls slower, so the last ones leave a little earlier
        phase: l.phase, flex, matrix, middle, carrier });
    });
    this.random = random;
    const rows = Math.ceil(this.items.length / PER_ROW);
    this.data = new Float32Array(PER_ROW * 4 * rows * 4);
    this.texture = new THREE.DataTexture(this.data, PER_ROW * 4, rows, THREE.RGBAFormat, THREE.FloatType);
    U.uPieces.value = this.texture;
    this.reset();
  }

  /** `down` is gravity in the skull's own space, `spin` how fast the skull turns. */
  tick(decay, fall, figure, down, spin, dt) {
    if (decay === this.decay && fall === this.fall && !this.loose.length) return;
    const healing = decay < this.decay || fall < this.fall;
    this.decay = decay; this.fall = fall;
    for (const c of this.carriers) if (c.state === GONE && fall < c.when) c.state = ATTACHED; // before what sits on them looks
    for (const l of this.items) {
      if (l.state === LOOSE) continue;
      const now = l.late ? fall : decay;
      if (l.state === GONE && now < l.when) l.state = ATTACHED;
      if (l.falls && l.state === ATTACHED && !l.carrier?.state && !healing && now >= l.when) { this.drop(l, decay, figure, down, spin); continue; }
      this.data[l.index * 16] = l.state === GONE || l.carrier?.state === GONE ? 0 : 1 - this.lost(l, now, healing);
      this.data[l.index * 16 + 1] = 0;
    }
    if (healing) for (const l of this.loose) l.fading = true;
    for (const l of this.loose) this.fly(l, figure, down, spin, dt);
    this.loose = this.loose.filter((l) => l.state === LOOSE);
    this.texture.needsUpdate = true;
  }
  /** How much of a piece that is still attached has shrivelled away, or has yet to come back. */
  lost(l, now, healing) {
    if (l.falls) return healing ? smooth(Math.max(0, l.when - 0.25), l.when, now) : 0;
    return l.late ? 0 : smooth(l.when - 0.1, Math.min(1, l.when + 0.3), now);
  }

  drop(l, decay, figure, down, spin) {
    const w = wilt(l.phase, decay);
    Object.assign(l, { state: LOOSE, age: 0, fade: 1, fading: false, wilt: w, pos: V(), q: new THREE.Quaternion(), from: new THREE.Matrix4(), speed: V(),
      axis: new THREE.Vector3(this.random() - 0.5, (this.random() - 0.5) * 0.6, this.random() - 0.5).normalize() });
    this.loose.push(l);
    if (l.riders) {
      // tips over towards the ground, around the place where it snaps
      this.hung(at, l.hinge, l.hingeFlex, w, down); this.hung(pull, l.middle, l.flex, w, down);
      pull.sub(at).normalize().cross(down);
      l.turn = 0; l.swinging = pull.length() > 0.3;
      if (l.swinging) l.axis.copy(pull.normalize().transformDirection(figure.matrixWorld));
      else l.turn = 0.25 + 0.4 * l.seed; // hangs straight down already, so it just drops
      return;
    }
    at.copy(l.middle).applyMatrix4(l.matrix());
    if (l.phase >= 0) at.addScaledVector(down, droop(l.flex(), w));
    l.pos.copy(at.applyMatrix4(figure.matrixWorld));
    l.from.makeTranslation(-at.x, -at.y, -at.z).multiply(figure.matrixWorld);
    l.speed.set(spin * at.z, 0, -spin * at.x); // leaves with the speed it had
  }
  /** Where a point of a wilted stem hangs, in the skull's space. The same as give() in the plant shader. */
  hung(out, point, flex, w, down) {
    const d = droop(flex, w);
    return out.copy(point).addScaledVector(down, d).addScaledVector(size.copy(point).normalize(), -0.6 * d * d);
  }

  /** A stem that has snapped but still hangs on by a fibre. */
  swing(l, figure, down, spin, dt) {
    this.hung(at, l.hinge, l.hingeFlex, l.wilt, down).applyMatrix4(figure.matrixWorld);
    l.pos.copy(at);
    l.from.makeTranslation(-at.x, -at.y, -at.z).multiply(figure.matrixWorld);
    if (l.swinging) l.turn += (1.2 + 5 * l.age) * dt;
    l.q.premultiply(q.setFromAxisAngle(l.axis, l.turn * dt));
    if (l.swinging && l.age < SNAP) return;
    // comes off: from here it turns around its own middle
    m.compose(l.pos, l.q, size.setScalar(1)).multiply(l.from);
    this.hung(pull, l.middle, l.flex, l.wilt, down).applyMatrix4(m);
    l.speed.copy(l.axis).multiplyScalar(l.turn).cross(size.subVectors(pull, at));
    l.speed.x += spin * pull.z; l.speed.z -= spin * pull.x;
    if (!l.hang) l.speed.addScaledVector(size.set(pull.x, 0, pull.z).normalize(), 0.3); // clear of the bone
    l.pos.copy(pull); l.q.identity();
    l.from.multiplyMatrices(back.makeTranslation(-pull.x, -pull.y, -pull.z), m);
    l.free = true;
  }

  fly(l, figure, down, spin, dt) {
    if (l.age === 0) l.free = !l.riders;
    if (!l.free) this.swing(l, figure, down, spin, dt);
    else {
      const heavy = !!l.riders, flutter = l.age * (2.2 + l.seed) + l.seed * 40, ease = Math.min(1, l.age * 1.5) * (heavy ? 0.25 : 1);
      // falls to a steady speed, sliding from side to side as a flat thing does; a stem falls faster and straighter
      l.speed.x += (Math.sin(flutter) * 0.42 * ease - l.speed.x * (heavy ? 0.7 : 1.4)) * dt;
      l.speed.z += (Math.cos(flutter * 0.8) * 0.3 * ease - l.speed.z * (heavy ? 0.7 : 1.4)) * dt;
      l.speed.y += (-(heavy ? 1.5 + 0.5 * l.seed : 0.5 + 0.28 * l.seed) - l.speed.y) * 1.6 * dt;
      if (l.age > 0) l.pos.addScaledVector(l.speed, dt); // its first frame is still exactly where it hung
      l.q.premultiply(q.setFromAxisAngle(l.axis, dt * (heavy ? l.turn : (0.7 + 1.6 * l.seed) * ease)));
    }
    l.age += dt;
    if (l.fading) l.fade -= dt * 2.5;
    if (l.pos.y < FLOOR || l.fade <= 0) l.state = GONE;
    const e = m.compose(l.pos, l.q, size.setScalar(Math.max(0, l.fade))).multiply(l.from).elements, o = l.index * 16;
    this.data[o] = l.state === GONE ? 0 : 1; this.data[o + 1] = l.state === GONE ? 0 : 1; this.data[o + 2] = l.wilt;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) this.data[o + 4 + r * 4 + c] = e[r + c * 4];
    for (const r of l.riders ?? []) {
      if (r.state !== ATTACHED) continue;
      this.data.copyWithin(r.index * 16 + 1, o + 1, o + 16); // everything but its own size
      if (l.state === GONE) this.data[r.index * 16] = 0;
    }
  }

  /** The same puff of air that moves the other petals. */
  puff(ray, strength) {
    for (const l of this.loose) {
      ray.closestPointToPoint(l.pos, at);
      at.subVectors(l.pos, at);
      const d = at.length();
      if (d < 1.1) l.speed.addScaledVector(at.normalize().addScaledVector(ray.direction, 0.45), (l.riders ? 0.4 : 1.5) * strength * Math.exp(-d * d * 4));
    }
  }
  reset() {
    this.loose = []; this.decay = this.fall = 0;
    for (const l of this.items) { l.state = ATTACHED; this.data[l.index * 16] = 1; this.data[l.index * 16 + 1] = 0; }
    this.texture.needsUpdate = true;
  }
}
