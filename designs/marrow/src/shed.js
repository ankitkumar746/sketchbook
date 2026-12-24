import * as THREE from 'three';
import { onset, wilt, droop } from './cycle.js';
import { smooth } from './timeline.js';
import { U, PER_ROW } from './plants/shared.js';

// How many of each let go and fall. The others shrivel up where they are.
const FALL = { poppy: 0.5, anemone: 0.35, peony: 0.14, gold: 0.1, blossom: 0.15, daisy: 0.02, leaf: 0.05, bell: 0.12 };
const FLOOR = -3;
const V = () => new THREE.Vector3();
const at = V(), size = V(), m = new THREE.Matrix4(), back = new THREE.Matrix4(), q = new THREE.Quaternion();
const ATTACHED = 0, LOOSE = 1, GONE = 2;

/**
 * Petals and leaves of dying plants. Nothing is swapped for a stand-in: each piece keeps its own shape and colour,
 * and once it lets go, the plant shader moves it by the matrix written here (see PIECE in plants/shared.js).
 */
export class Shed {
  constructor(heads, leaves, bells, random) {
    this.items = [];
    const add = (index, kind, late, phase, flex, matrix, middle) => {
      const falls = random() < FALL[kind];
      this.items.push({ index, falls, when: onset(phase) + 0.24 + 0.36 * random() + late, phase, flex, matrix, middle, state: ATTACHED, seed: random() });
    };
    for (const { kind, list, first } of heads) {
      const petals = kind.petals.userData.list, long = kind.shape[0];
      list.forEach((h, i) => petals.forEach(([angle, layer], k) => add(first + i * petals.length + k, kind.name, 0.015 * layer, h.phase,
        () => h.now.flex, () => h.matrix, new THREE.Vector3(0.45 * Math.cos(angle), 0.15, 0.45 * Math.sin(angle)).multiplyScalar(long))));
    }
    for (const [mesh, kind] of [...leaves.map((l) => [l, 'leaf']), [bells, 'bell']]) {
      mesh.userData.list.forEach((l, i) => add(mesh.userData.first + i, kind, 0, l.phase, () => l.flex, () => l.matrix, new THREE.Vector3(0, 0.5, 0)));
    }
    this.random = random;
    this.loose = [];
    this.last = 0;
    const rows = Math.ceil(this.items.length / PER_ROW);
    this.data = new Float32Array(PER_ROW * 4 * rows * 4);
    this.texture = new THREE.DataTexture(this.data, PER_ROW * 4, rows, THREE.RGBAFormat, THREE.FloatType);
    U.uPieces.value = this.texture;
    this.reset();
  }

  /** `down` is gravity in the skull's own space, `spin` how fast the skull turns. */
  tick(decay, figure, down, spin, dt) {
    if (decay === this.last && !this.loose.length) return;
    const healing = decay < this.last;
    this.last = decay;
    for (const l of this.items) {
      if (l.state === LOOSE) continue;
      if (l.falls && l.state === ATTACHED && decay >= l.when) { this.drop(l, decay, figure, down, spin); continue; }
      if (l.state === GONE && decay < l.when) l.state = ATTACHED;
      this.data[l.index * 16] = l.state === GONE ? 0 : 1 - (l.falls ? (healing ? smooth(l.when - 0.25, l.when, decay) : 0) : smooth(l.when - 0.1, Math.min(1, l.when + 0.3), decay));
      this.data[l.index * 16 + 1] = 0;
    }
    if (healing) for (const l of this.loose) l.fading = true;
    for (const l of this.loose) this.fly(l, dt);
    this.loose = this.loose.filter((l) => l.state === LOOSE);
    this.texture.needsUpdate = true;
  }

  drop(l, decay, figure, down, spin) {
    const w = wilt(l.phase, decay);
    at.copy(l.middle).applyMatrix4(l.matrix());
    if (l.phase >= 0) at.addScaledVector(down, droop(l.flex(), w));
    at.applyMatrix4(figure.matrixWorld);
    Object.assign(l, {
      state: LOOSE, age: 0, fade: 1, fading: false, wilt: w, pos: at.clone(), q: new THREE.Quaternion(),
      from: back.makeTranslation(-at.x, -at.y, -at.z).multiply(figure.matrixWorld).clone(),
      speed: new THREE.Vector3(spin * at.z, 0, -spin * at.x), // leaves with the speed it had
      axis: new THREE.Vector3(this.random() - 0.5, (this.random() - 0.5) * 0.6, this.random() - 0.5).normalize(),
    });
    this.loose.push(l);
  }

  fly(l, dt) {
    const flutter = l.age * (2.2 + l.seed) + l.seed * 40, ease = Math.min(1, l.age * 1.5);
    // falls to a steady speed, sliding from side to side as a flat thing does
    l.speed.x += (Math.sin(flutter) * 0.42 * ease - l.speed.x * 1.4) * dt;
    l.speed.z += (Math.cos(flutter * 0.8) * 0.3 * ease - l.speed.z * 1.4) * dt;
    l.speed.y += (-(0.5 + 0.28 * l.seed) - l.speed.y) * 1.6 * dt;
    if (l.age > 0) l.pos.addScaledVector(l.speed, dt); // its first frame is still exactly where it hung
    l.q.premultiply(q.setFromAxisAngle(l.axis, dt * (0.7 + 1.6 * l.seed) * ease));
    l.age += dt;
    if (l.fading) l.fade -= dt * 2.5;
    if (l.pos.y < FLOOR || l.fade <= 0) l.state = GONE;
    const e = m.compose(l.pos, l.q, size.setScalar(Math.max(0, l.fade))).multiply(l.from).elements, o = l.index * 16;
    this.data[o] = l.state === GONE ? 0 : 1; this.data[o + 1] = l.state === GONE ? 0 : 1; this.data[o + 2] = l.wilt;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) this.data[o + 4 + r * 4 + c] = e[r + c * 4];
  }

  /** The same puff of air that moves the other petals. */
  puff(ray, strength) {
    for (const l of this.loose) {
      ray.closestPointToPoint(l.pos, at);
      at.subVectors(l.pos, at);
      const d = at.length();
      if (d < 1.1) l.speed.addScaledVector(at.normalize().addScaledVector(ray.direction, 0.45), 1.5 * strength * Math.exp(-d * d * 4));
    }
  }
  reset() {
    this.loose = []; this.last = 0;
    for (const l of this.items) { l.state = ATTACHED; this.data[l.index * 16] = 1; this.data[l.index * 16 + 1] = 0; }
    this.texture.needsUpdate = true;
  }
}
