import * as THREE from 'three';
import { plantMaterial, finish, claim, V } from './shared.js';

const RADIUS = { poppy: 0.0105, foxglove: 0.017, blossom: 0.0085, peony: 0.0125, gold: 0.0095, anemone: 0.0095, sprig: 0.0075, ivy: 0.0085 };
const SIDES = 6;

/**
 * Decides where each stem and hanging vine snaps once it is dead. `pieces` run from the root to the tip, and the tip goes first.
 * A short stub stays in the hole and recedes. Vines on the bone get no pieces.
 */
export function breakUp(stems, random) {
  let parent;
  for (const s of stems) {
    if (s.phase < 0) continue;
    const { pts } = s, last = pts.length - 1;
    if (s.twig) { // a side shoot falls with the stem it grows on
      const near = parent.pts.reduce((best, p, i) => (p.distanceTo(pts[0]) < parent.pts[best].distanceTo(pts[0]) ? i : best), 0);
      s.pieces = [pieceAt(parent, near / (parent.pts.length - 1))].filter(Boolean);
      continue;
    }
    parent = s;
    const stub = s.hang ? 0 : Math.max(1, pts.findIndex((p) => p.distanceTo(pts[0]) > 0.16));
    const n = s.hang ? 2 : s.kind === 'sprig' ? (random() < 0.5 ? 1 : 2) : s.flex[1] > 0.85 ? 3 : 2;
    const cuts = Array.from({ length: n + 1 }, (_, k) => Math.round(stub + (last - stub) * (k === 0 ? 0 : k === n ? 1 : (k + random.range(-0.2, 0.2)) / n)));
    const flex = (i) => s.flex[0] + ((s.flex[1] - s.flex[0]) * i) / last;
    s.pieces = cuts.slice(0, -1).map((a, k) => {
      const b = cuts[k + 1], mid = (a + b) >> 1;
      return { index: claim(1), a, b, from: a / last, to: b / last, phase: s.phase, hinge: pts[a], hingeFlex: flex(a), middle: pts[mid], flex: flex(mid), hang: s.hang };
    });
  }
}
/** The piece a point of the stem belongs to; none for the stub and for vines on the bone. */
export const pieceAt = (s, t) => s.pieces?.find((q) => t >= q.from && (t < q.to || q.to === 1)) ?? (s.twig ? s.pieces?.[0] : undefined);

/** Every stem and vine in one mesh. Each vertex knows its centre line and when the tip passes it. */
export function buildStems(stems) {
  const P = [], N = [], C = [], T = [], W = [], F = [], H = [], Q = [], I = [];
  for (const s of stems) {
    const { pts } = s;
    const radius = (RADIUS[s.kind] ?? 0.008) * (s.twig ? 0.6 : 1);
    let side = V(0.3, 0.1, 0.9), ring;
    pts.forEach((p, i) => {
      const t = i / (pts.length - 1);
      const dir = V().subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
      side = side.addScaledVector(dir, -side.dot(dir)).normalize();
      const other = V().crossVectors(dir, side);
      const r = radius * (1 - 0.45 * t);
      // where it will snap there are two rings in the same place, one for each side
      const above = pieceAt(s, t)?.index ?? -1, below = i > 0 ? pieceAt(s, (i - 0.5) / (pts.length - 1))?.index ?? -1 : above;
      for (const piece of above === below ? [above] : [below, above]) for (let k = 0; k < SIDES; k++) {
        if (k === 0) ring = P.length / 3;
        const a = (k / SIDES) * Math.PI * 2;
        const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(other, Math.sin(a));
        P.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
        N.push(n.x, n.y, n.z);
        C.push(p.x, p.y, p.z);
        T.push(t);
        W.push(s.t0, s.t1);
        F.push(s.flex[0] + (s.flex[1] - s.flex[0]) * t);
        H.push(s.phase); Q.push(piece);
        if (i < pts.length - 1 && piece === above) {
          const q = ring + k, e = ring + ((k + 1) % SIDES);
          I.push(q, e, q + SIDES, e, e + SIDES, q + SIDES);
        }
      }
    });
  }
  const g = new THREE.BufferGeometry();
  const set = (name, a, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
  set('position', P, 3); set('normal', N, 3); set('aCentre', C, 3); set('aT', T, 1);
  set('aWindow', W, 2); set('aFlex', F, 1); set('aPhase', H, 1); set('aPiece', Q, 1);
  g.setIndex(I);
  const material = plantMaterial({
    attrs: 'attribute vec3 aCentre; attribute float aT, aPiece; attribute vec2 aWindow; uniform float uStub;',
    deform: `
      if (aPiece >= 0.0) piece(aPiece);
      float x = clamp(((aPiece >= 0.0 ? uStand : aPhase < 0.0 ? uGrow : uStub) - aWindow.x) / (aWindow.y - aWindow.x), 0.0, 1.0);
      float g = x * x * (3.0 - 2.0 * x);
      p = mix(aCentre, p, step(0.0001, x) * smoothstep(-0.004, 0.14, g * 1.004 - aT + 0.02 * step(1.0, x)));
      p = mix(aCentre, p, (1.0 - 0.45 * gWilt) * gKeep); // dries thin
      vTint = aT;`,
    color: 'diffuseColor.rgb = mix(vec3(0.115,0.135,0.045), vec3(0.20,0.33,0.09), vTint);',
    through: 0.1, side: THREE.FrontSide, roughness: 0.7,
  });
  return finish(new THREE.Mesh(g, material));
}
