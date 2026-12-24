import { smooth, clamp01 } from './timeline.js';

/**
 * Life and death while the skull turns by itself: one turn to die, one turn to grow back, and again.
 * `grow` is how much of the garden is there (0..1). `decay` is how dead it is; only the 'decay' kind uses it.
 */
export class Cycle {
  grow = 1;
  decay = 0;
  dying = true; // what the current turn does
  t = 0; // how far through the current turn
  running = false;

  /** kind: 'fade', 'decay' or ''. turned: radians it turned by itself. leaving: the skull is going back down. */
  tick(kind, turned, dt, leaving) {
    if (!kind) return this.rest(dt, leaving);
    if (!this.running) {
      this.running = true; this.dying = this.grow > 0.5;
      this.t = this.dying ? 0 : clamp01((this.grow - 0.08) / 1.02);
    }
    this.t += turned / (2 * Math.PI);
    if (this.t >= 1) { this.t -= 1; this.dying = !this.dying; }
    const { t } = this;
    if (!this.dying) { this.decay = 0; this.grow = this.ease(0.08 + t * 1.02, dt); }
    else if (kind === 'decay') { this.decay = Math.max(this.decay, clamp01((t - 0.03) / 0.65)); this.grow = this.ease(1 - (t - 0.6) / 0.38, dt); }
    else { this.decay = this.mend(dt); this.grow = this.ease(1 - (t - 0.04) / 0.92, dt); }
  }
  /** Follows the plan, but never jumps, even if the button is pressed half way through something. */
  ease(to, dt) {
    const most = dt * 0.35;
    return this.grow + Math.min(most, Math.max(-most, clamp01(to) - this.grow));
  }
  mend(dt) { return this.grow < 0.02 ? 0 : Math.max(0, this.decay - dt / 2); }
  /** Switched off: back to full bloom. On the way down nothing grows; it is made whole at the bottom. */
  rest(dt, leaving) {
    this.running = false;
    this.decay = this.mend(dt);
    if (!leaving) this.grow = Math.min(1, this.grow + dt / 6);
  }
  reset() { this.grow = 1; this.decay = 0; this.t = 0; this.dying = true; this.running = false; }
  /** 0 in full bloom, 1 when everything is gone. */
  get gloom() { return Math.max(1 - smooth(0.3, 0.92, this.grow), smooth(0.1, 0.95, this.decay)); }
}

// When each part dies, as a value of `decay`. The shaders use the same formulas (see WILT in plants/shared.js).
const fract = (x) => x - Math.floor(x);
export const onset = (phase) => fract(Math.abs(phase) * 3.7) * 0.3;
export const wilt = (phase, decay) => smooth(onset(phase), onset(phase) + 0.4, decay);
export const petalFalls = (phase, seed, layer) => onset(phase) + 0.14 + 0.3 * fract(seed * 7.3) + 0.05 * layer;
export const leafFalls = (phase, tint) => onset(phase) + 0.2 + 0.45 * fract(tint * 13.7);
export const bellFalls = (phase, birth) => onset(phase) + 0.15 + 0.45 * fract(birth * 57);
export const DROOP = 0.4;
/** How far a wilted stem hangs, given how loose it is there. */
export const droop = (flex, w) => (DROOP * w * flex * flex) / (flex * flex + 0.25);
