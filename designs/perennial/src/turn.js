import * as THREE from 'three';

const axis = new THREE.Vector3(), step = new THREE.Quaternion();

/** Turning the skull by hand. Works like a ball under the finger: any direction, no locked axis. */
export class Turn {
  q = new THREE.Quaternion();
  spin = new THREE.Vector2(); // radians per second, kept after letting go
  moved = new THREE.Vector2();
  held = false;
  auto = 0; // radians per second it keeps turning by itself, left to right

  /** x turns it sideways, y tips it. Both in radians, as seen on screen. */
  by(x, y) {
    const angle = Math.hypot(x, y);
    if (angle < 1e-6) return;
    this.q.premultiply(step.setFromAxisAngle(axis.set(y / angle, x / angle, 0), angle)).normalize();
  }
  drag(x, y) { this.by(x, y); this.moved.x += x; this.moved.y += y; }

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
    this.moved.set(0, 0);
  }
  reset() { this.q.identity(); this.spin.set(0, 0); this.moved.set(0, 0); this.held = false; }
}
