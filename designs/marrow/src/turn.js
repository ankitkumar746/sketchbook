import * as THREE from 'three';

const axis = new THREE.Vector3(), step = new THREE.Quaternion(), upright = new THREE.Quaternion();

/** Turning the skull by hand. Works like a ball under the finger: any direction, no locked axis. */
export class Turn {
  q = new THREE.Quaternion();
  spin = new THREE.Vector2(); // radians per second, kept after letting go
  moved = new THREE.Vector2();
  held = false;
  levelling = false;
  levelled = 0; // seconds since it started
  auto = 0; // radians per second it keeps turning by itself, left to right

  /** x turns it sideways, y tips it. Both in radians, as seen on screen. */
  by(x, y) {
    const angle = Math.hypot(x, y);
    if (angle < 1e-6) return;
    this.q.premultiply(step.setFromAxisAngle(axis.set(y / angle, x / angle, 0), angle)).normalize();
  }
  /** Swings it slowly back upright, over about four seconds. Whatever way it faces, it keeps. A drag cancels it. */
  level() { this.levelling = true; this.levelled = 0; this.spin.y = 0; }
  drag(x, y) { this.levelling = false; this.by(x, y); this.moved.x += x; this.moved.y += y; }

  /** Once per frame: measure the speed while held, coast to a stop after. */
  tick(dt) {
    if (dt <= 0) return;
    if (this.held) {
      const k = 1 - Math.exp(-dt * 18);
      this.spin.x += (this.moved.x / dt - this.spin.x) * k;
      this.spin.y += (this.moved.y / dt - this.spin.y) * k;
    } else {
      const k = Math.exp(-dt * (this.auto ? 1.8 : 2.6));
      this.spin.x = this.auto + (this.spin.x - this.auto) * k;
      this.spin.y *= k;
      if (!this.auto && this.spin.lengthSq() < 1e-5) this.spin.set(0, 0);
      this.by(this.spin.x * dt, this.spin.y * dt);
    }
    if (this.levelling) {
      const { y, w } = this.q;
      this.levelled += dt;
      if (Math.hypot(y, w) < 1e-3) upright.identity(); else upright.set(0, y, 0, w).normalize(); // only the turn about the vertical
      if (this.q.angleTo(upright) < 1e-3) { this.q.copy(upright); this.levelling = false; }
      else this.q.slerp(upright, 1 - Math.exp(-dt * 1.3 * Math.min(1, this.levelled / 1.2))); // sets off gently
    }
    this.moved.set(0, 0);
  }
  reset() { this.levelling = false; this.q.identity(); this.spin.set(0, 0); this.moved.set(0, 0); this.held = false; }
}
