// The camera: what it looks at (focus, in fm from the middle of the atom), from which side, and how much it sees (span: fm from the middle to the top of the picture).
export const DISTANCE = 4, DEEPEST = 6e-4, clamp = (x, a, b) => Math.min(b, Math.max(a, x)); // the eye stands DISTANCE spans away; at 6e-4 fm the limit on the size of a quark fills the picture
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const YAW = 0.72, PITCH = 0.42; // looks into the opened eighth
export class View {
  constructor() { this.yaw = this.goalYaw = YAW; this.pitch = this.goalPitch = PITCH; this.focus = [0, 0, 0]; this.span = this.goalSpan = this.home = 1e5; this.edge = 5; this.pointer = [0, 0]; this.flight = null; this.anchor = null; }
  /** home: span that shows the whole atom. edge: radius of the nucleus. */
  fit(home, edge) { const same = Math.abs(Math.log(this.goalSpan / this.home)) < 0.05; if (this.flight?.to === this.home) this.flight.to = home; this.home = home; this.edge = edge; if (same) this.goalSpan = home; this.goalSpan = clamp(this.goalSpan, DEEPEST, home * 2.5); }
  turn(x, y) { this.goalYaw -= x; this.goalPitch = clamp(this.goalPitch + y, -1.5, 1.5); }
  zoom(factor, x = 0, y = 0) { this.flight = null; this.pointer = [x, y]; this.goalSpan = clamp(this.goalSpan * factor, DEEPEST, this.home * 2.5); }
  move(x, y) { const { right, up } = this.axes(); for (let k = 0; k < 3; k++) this.focus[k] -= (right[k] * x + up[k] * y) * this.span; this.keepNear(); }
  fly(span, anchor = null) { this.pointer = [0, 0]; this.anchor = anchor; const far = Math.abs(Math.log10(span / this.span)); this.flight = { from: this.span, to: clamp(span, DEEPEST, this.home * 2.5), time: 0, long: clamp(0.6 + far * 0.55, 0.7, 4.2) }; }
  reset() { this.goalYaw = YAW; this.goalPitch = PITCH; this.yaw = ((this.yaw - YAW + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI + YAW; this.fly(this.home); }
  axes() { const { yaw, pitch } = this, back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], right = [Math.cos(yaw), 0, -Math.sin(yaw)]; return { right, up: cross(back, right), ahead: back.map((v) => -v) }; }
  /** There is nothing to see away from the nucleus once the shells are left behind, so the view never strays further than it can see. */
  keepNear() { const far = Math.hypot(...this.focus), most = this.anchor ? Infinity : Math.min(this.home * 0.8, Math.max(this.edge, 0.9 * this.span)) * clamp((this.home * 1.3 - this.span) / (this.home * 0.6), 0, 1); if (far > most) this.focus = this.focus.map((v) => (v * most) / far); }
  /** anchor(): the place to be drawn to when going in, or null. Returns whether anything moved. */
  tick(dt, anchor, calm) {
    const ease = calm ? 1 : 1 - Math.exp(-dt * 9), before = this.span, was = [this.yaw, this.pitch];
    this.yaw += (this.goalYaw - this.yaw) * ease; this.pitch += (this.goalPitch - this.pitch) * ease;
    if (this.flight) {
      const f = this.flight; f.time += dt; const t = calm ? 1 : Math.min(1, f.time / f.long), s = t * t * (3 - 2 * t); this.span = this.goalSpan = f.from * (f.to / f.from) ** s; if (t >= 1) this.flight = null;
    } else { const left = Math.log(this.goalSpan / this.span); this.span = Math.abs(left) < 1e-4 ? this.goalSpan : this.span * Math.exp(left * ease); }
    const k = this.span / before;
    if (k !== 1) {
      const { right, up } = this.axes(), [x, y] = this.pointer, to = anchor();
      if (to && k < 1) { const keep = k ** 2.2; this.focus = this.focus.map((v, i) => to[i] + (v - to[i]) * keep); } // offsets shrink faster than the view: it ends up in the middle
      else if (k < 1) for (let i = 0; i < 3; i++) this.focus[i] += (right[i] * x + up[i] * y) * (before - this.span);
    }
    this.keepNear();
    if (Math.abs(this.goalYaw - this.yaw) + Math.abs(this.goalPitch - this.pitch) < 1e-4) { this.yaw = this.goalYaw; this.pitch = this.goalPitch; }
    return k !== 1 || was[0] !== this.yaw || was[1] !== this.pitch || !!this.flight;
  }
  /** For the shaders, everything in spans and from the focus: that keeps the numbers small at every depth. shift: how far the middle is moved aside for the panel. */
  camera(aspect, shift = [0, 0]) { const a = this.axes(); return { ...a, eye: a.ahead.map((v) => -v * DISTANCE), lens: [aspect / DISTANCE, 1 / DISTANCE], shift, aspect, span: this.span, centre: this.focus.map((v) => -v / this.span) }; }
}
/** Where a place (in spans from the focus) is on the picture: x, y from -1 to 1, how deep, and how large a length of 1 is there. */
export function project(p, { eye, right, up, ahead, lens, shift }) { const v = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], deep = dot(v, ahead); return { x: dot(v, right) / deep / lens[0] + shift[0], y: dot(v, up) / deep / lens[1] + shift[1], deep, size: 1 / (deep * lens[1]) }; }
/** The line of sight through a point of the picture. */
export function sight(x, y, { eye, right, up, ahead, lens, shift }) { const d = ahead.map((v, i) => v + right[i] * (x - shift[0]) * lens[0] + up[i] * (y - shift[1]) * lens[1]), l = Math.hypot(...d); return { eye, dir: d.map((v) => v / l) }; }
/** How close a line of sight passes to a place, and how far along it that is. */
export function passes({ eye, dir }, p) { const v = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], along = dot(v, dir); return { along, near: Math.sqrt(Math.max(0, dot(v, v) - along * along)) }; }
