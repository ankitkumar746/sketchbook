import * as THREE from 'three';
import { plantMaterial, finish, V } from './shared.js';

const RADIUS = { poppy: 0.0105, foxglove: 0.017, blossom: 0.0085, peony: 0.0125, gold: 0.0095, anemone: 0.0095, sprig: 0.0075, ivy: 0.0085 };
const SIDES = 6;

/** Every stem and vine in one mesh. Each vertex knows its centre line and when the tip passes it. */
export function buildStems(stems) {
  const P = [], N = [], C = [], T = [], W = [], F = [], H = [], I = [];
  for (const s of stems) {
    const { pts } = s;
    const base = P.length / 3;
    const radius = (RADIUS[s.kind] ?? 0.008) * (s.twig ? 0.6 : 1);
    let side = V(0.3, 0.1, 0.9);
    pts.forEach((p, i) => {
      const t = i / (pts.length - 1);
      const dir = V().subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
      side = side.addScaledVector(dir, -side.dot(dir)).normalize();
      const other = V().crossVectors(dir, side);
      const r = radius * (1 - 0.45 * t);
      for (let k = 0; k < SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2;
        const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(other, Math.sin(a));
        P.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
        N.push(n.x, n.y, n.z);
        C.push(p.x, p.y, p.z);
        T.push(t);
        W.push(s.t0, s.t1);
        F.push(s.flex[0] + (s.flex[1] - s.flex[0]) * t);
        H.push(s.phase);
        if (i < pts.length - 1) {
          const q = base + i * SIDES + k, e = base + i * SIDES + ((k + 1) % SIDES);
          I.push(q, e, q + SIDES, e, e + SIDES, q + SIDES);
        }
      }
    });
  }
  const g = new THREE.BufferGeometry();
  const set = (name, a, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
  set('position', P, 3); set('normal', N, 3); set('aCentre', C, 3); set('aT', T, 1);
  set('aWindow', W, 2); set('aFlex', F, 1); set('aPhase', H, 1);
  g.setIndex(I);
  const material = plantMaterial({
    attrs: 'attribute vec3 aCentre; attribute float aT; attribute vec2 aWindow;',
    deform: `
      float x = clamp((uGrow - aWindow.x) / (aWindow.y - aWindow.x), 0.0, 1.0);
      float g = x * x * (3.0 - 2.0 * x);
      p = mix(aCentre, p, step(0.0001, x) * smoothstep(-0.004, 0.14, g * 1.004 - aT + 0.02 * step(1.0, x)));
      p = mix(aCentre, p, 1.0 - 0.45 * gWilt); // dries thin
      vTint = aT;`,
    color: 'diffuseColor.rgb = mix(vec3(0.115,0.135,0.045), vec3(0.20,0.33,0.09), vTint);',
    through: 0.1, side: THREE.FrontSide, roughness: 0.7,
  });
  return finish(new THREE.Mesh(g, material));
}
