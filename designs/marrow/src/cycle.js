import { smooth } from './timeline.js';

// How long each part of "Life and death" takes, in seconds. The turning has its own speed.
export const BLOOM_REST = 3, BARE_REST = 3, GROWING = 30;
// Dying takes as long as growing. Its parts overlap: once plants have mostly withered (at LET_GO), stems start to fall and the bone starts to clear.
export const WITHERING = 18, LET_GO = 2 / 3, FALLING = 13.5, CLEARING = GROWING - WITHERING * LET_GO;
const STUBS = 0.72; // the stubs of stems recede last, from this `bare` on

/**
 * Life and death, over and over, while the skull turns.
 * `grow` is how much of the garden is there (0..1). `decay` is how dead it is.
 * `fall` runs from 0 to 1 while stems snap and fall with their leaves (see shed.js).
 * `bare` runs from 0 to 1 while moss crumbles and what clings to the bone recedes.
 */
export class Cycle {
  reset() { this.grow = 1; this.decay = 0; this.fall = 0; this.bare = 0; this.stage = 'bloom'; this.rested = 0; }
  constructor() { this.reset(); }

  /** on: the button is pressed. p and up: where the scroll animation is and which way it goes. falling: pieces still in the air. */
  tick(on, dt, p = 1, up = true, falling = 0) {
    if (p < 1 || !up) this.stage = 'healing'; // the scroll is in charge, and it knows no decay
    if (this.stage === 'healing') return this.heal(dt, p, up);
    if (!on) return; // switched off: stays exactly as it is
    if (this.stage === 'bloom') {
      if ((this.rested += dt) >= BLOOM_REST) this.go('dying');
    } else if (this.stage === 'dying') {
      this.decay = Math.min(1, this.decay + dt / WITHERING);
      if (this.decay < LET_GO) return;
      this.fall = Math.min(1, this.fall + dt / FALLING);
      this.grow = Math.max(0, this.grow - dt / CLEARING);
      this.bare = 1 - this.grow;
      if (this.grow === 0 && !falling) { this.decay = this.fall = this.bare = 0; this.go('bare'); }
    } else if (this.stage === 'bare') {
      if ((this.rested += dt) >= BARE_REST) this.go('growing');
    } else {
      this.grow = Math.min(1, this.grow + dt / GROWING);
      if (this.grow === 1) this.go('bloom');
    }
  }
  go(stage) { this.stage = stage; this.rested = 0; }

  /** Going down, nothing grows; what is missing is made whole once it could not be seen anyway. */
  heal(dt, p, up) {
    if (p === 0) return this.reset();
    this.decay = this.grow < 0.02 ? 0 : Math.max(0, this.decay - dt / 2);
    if (up) { this.grow = Math.min(1, this.grow + dt / 6); this.bare = Math.max(0, this.bare - dt / 6); this.fall = Math.max(0, this.fall - dt / 6); }
    else if (p < this.grow) this.grow = 1;
    if (p === 1 && up && this.grow === 1 && this.decay === 0 && this.fall === 0 && this.bare === 0) this.go('bloom');
  }
  /** How far grown everything is that does not go back the way it came: moss, stems, leaves, ferns and hanging vines. */
  get stand() { return this.bare > 0 ? 1 : this.grow; }
  /** The same for the stubs that snapped stems leave in the holes. */
  get stub() { return this.bare > 0 ? 1 - Math.max(0, this.bare - STUBS) / (1 - STUBS) : this.grow; }
  /** 0 in full bloom, 1 when everything is gone. */
  get gloom() { return Math.max(1 - smooth(0.3, 0.92, this.grow), smooth(0.1, 0.95, this.decay)); }
}

// When each plant dies, as a value of `decay`. The shaders use the same formulas (see WILT in plants/shared.js).
export const onset = (phase) => { const x = Math.abs(phase) * 3.7; return (x - Math.floor(x)) * 0.3; };
export const wilt = (phase, decay) => smooth(onset(phase), onset(phase) + 0.4, decay);
export const DROOP = 0.4;
/** How far a wilted stem hangs, given how loose it is there. */
export const droop = (flex, w) => (DROOP * w * flex * flex) / (flex * flex + 0.25);
