import { Vector3, Vector4, Quaternion } from 'three';

const STEP = 1 / 120; // small fixed steps, so it feels the same at any frame rate
const LAGS = [11, 12.5, 14, 16]; // stiffness in radians per second; each stem follows one of these, so they don't all move as one
const POKES = 4;
const PRESS = 0.1; // seconds a touch keeps pushing, like a fingertip
const list = (n) => Array.from({ length: n }, () => new Vector3());
const was = new Quaternion(), rate = new Vector3(), change = new Vector3();

/** One step of a damped spring that wants to be at zero. */
function spring(x, v, stiff, damp, h) {
  v.addScaledVector(x, -stiff * stiff * h).multiplyScalar(Math.exp(-2 * damp * stiff * h));
  x.addScaledVector(v, h);
}

/**
 * Plants have weight. When the skull speeds up or stops they lag behind, overshoot and settle;
 * when one is touched it gives way and swings back. Everything is in the skull's own space.
 */
export class Sway {
  lag = list(LAGS.length); // small rotations about the skull's centre
  lagSpeed = list(LAGS.length);
  poke = list(POKES); // how far each touched stem is pushed
  pokeSpeed = list(POKES);
  pokePush = list(POKES);
  pokeLeft = Array(POKES).fill(0); // seconds of pushing left
  pokeAt = Array.from({ length: POKES }, () => new Vector4(0, 0, 0, -99)); // where, and which stem (its phase)
  pokeTip = list(POKES); // where the fingertip was, for the petals under it
  pokeFlex = Array(POKES).fill(1); // how loose the stem is at that spot
  spin = new Vector3();
  wobble = 1; // strength of the lag; 0 is stiff
  facing = null;

  /** `q` is how the skull is turned right now. */
  tick(q, dt) {
    if (dt <= 0) return;
    this.facing ??= q.clone();
    was.copy(this.facing).invert().multiply(q);
    if (was.w < 0) was.set(-was.x, -was.y, -was.z, -was.w);
    rate.set(was.x, was.y, was.z).multiplyScalar(2 / Math.max(dt, 0.004));
    this.facing.copy(q);
    change.copy(this.spin);
    this.spin.lerp(rate, 1 - Math.exp(-dt * 60)); // mouse movement arrives unevenly
    change.sub(this.spin).multiplyScalar(0.5 * this.wobble);
    const n = Math.ceil(dt / STEP), h = dt / n;
    this.lag.forEach((x, i) => {
      const v = this.lagSpeed[i];
      for (let k = 0; k < n; k++) { v.addScaledVector(change, 1 / n); spring(x, v, LAGS[i], 0.26, h); }
      x.clampLength(0, 0.2);
    });
    this.poke.forEach((x, i) => {
      for (let k = 0; k < n; k++) {
        const push = Math.min(h, this.pokeLeft[i]);
        this.pokeLeft[i] -= push;
        this.pokeSpeed[i].addScaledVector(this.pokePush[i], push / PRESS);
        spring(x, this.pokeSpeed[i], 6.5, 0.62, h); // well damped: it eases back, with hardly any overshoot
      }
    });
  }

  /** Pushes one stem: { at, tip, phase, flex, push }. `push` is a speed. */
  touch({ at, tip = at, phase, flex, push }) {
    const energy = (i) => this.poke[i].length() * 7 + this.pokeSpeed[i].length() + (this.pokeLeft[i] > 0 ? 9 : 0);
    let i = this.pokeAt.findIndex((c, k) => energy(k) > 0.01 && c.w === phase && at.distanceTo(c) < 0.15); // the same flower again
    if (i < 0) {
      i = this.poke.map((_, k) => k).sort((a, b) => energy(a) - energy(b))[0];
      this.poke[i].set(0, 0, 0); this.pokeSpeed[i].set(0, 0, 0);
    }
    this.pokeAt[i].set(at.x, at.y, at.z, phase);
    this.pokeTip[i].copy(tip);
    this.pokeFlex[i] = Math.max(0.05, flex);
    this.pokePush[i].copy(push); this.pokeLeft[i] = PRESS;
  }

  reset() {
    for (const v of [...this.lag, ...this.lagSpeed, ...this.poke, ...this.pokeSpeed, this.spin]) v.set(0, 0, 0);
    this.pokeLeft.fill(0);
    this.facing = null;
  }
}

/** How hard a click was: 1 for a quick tap, falling towards 0.2 the longer the button was held. */
export const tapStrength = (ms) => 0.2 + 0.8 * Math.exp(-Math.max(0, ms - 60) / 170);
