/** Plays the timeline by itself. A scroll only chooses the direction; the pace is always the same. */
export class Play {
  p = 0;
  way = 0; // 1 towards full bloom, -1 back to the start
  speed = 0; // progress per second, right now
  constructor(seconds) { this.top = 1 / seconds; }

  tick(dt) {
    if (!this.way || dt <= 0) return;
    const left = this.way > 0 ? 1 - this.p : this.p;
    const want = this.way * this.top * Math.max(0.12, Math.min(1, left / 0.07)); // slows down before it arrives
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * 3.2)); // and never starts or turns round abruptly
    this.p += this.speed * dt;
    if (this.p <= 0 || this.p >= 1) {
      this.p = Math.min(1, Math.max(0, this.p));
      this.speed = 0;
      if (this.p === (this.way > 0 ? 1 : 0)) this.way = 0;
    }
  }
}

/** Calls go(1) or go(-1) for a wheel, a swipe or a key. Small jitters are ignored. */
export function listen(go, ignoreSwipe) {
  let sum = 0, at = 0;
  addEventListener('wheel', (e) => {
    if (e.ctrlKey || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return; // zooming, or a sideways swipe
    if (e.timeStamp - at > 250 || Math.sign(e.deltaY) !== Math.sign(sum)) sum = 0;
    at = e.timeStamp; sum += e.deltaY * (e.deltaMode ? 30 : 1);
    if (Math.abs(sum) > 8) go(Math.sign(sum));
  }, { passive: true });

  let finger = null, y = 0;
  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    if (!e.isPrimary) finger = null; // a second finger means pinching
    else if (!ignoreSwipe(e)) { finger = e.pointerId; y = e.clientY; }
  }, { capture: true });
  addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger || Math.abs(y - e.clientY) < 18) return;
    go(Math.sign(y - e.clientY)); y = e.clientY;
  });
  for (const end of ['pointerup', 'pointercancel']) addEventListener(end, (e) => { if (e.pointerId === finger) finger = null; });

  const keys = { ArrowDown: 1, PageDown: 1, End: 1, ' ': 1, ArrowUp: -1, PageUp: -1, Home: -1 };
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input') || e.metaKey || e.ctrlKey || e.altKey || !keys[e.key]) return;
    go(e.key === ' ' && e.shiftKey ? -1 : keys[e.key]);
  });
}
