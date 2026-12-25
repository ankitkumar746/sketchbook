import test from 'node:test';
import assert from 'node:assert/strict';
import { horizon, innermostOrbit, lightRing, observer, shift, startRay, trace, stepSize } from '../src/kerr.js';

const near = (x, y, tolerance, what = '') => assert.ok(Math.abs(x - y) <= tolerance, `${what} ${x} is not ${y} ± ${tolerance}`);
const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const angle = (p, q) => 2 * Math.asin(Math.min(1, Math.hypot(...p.map((x, i) => x - q[i])) / 2));

test('known radii', () => {
  near(horizon(0), 2, 1e-12); near(lightRing(0, 1), 3, 1e-12); near(innermostOrbit(0), 6, 1e-12);
  near(innermostOrbit(0.6), 3.829, 1e-3); near(innermostOrbit(0.999), 1.182, 1e-3);
  near(lightRing(0.6, -1), 2.189, 1e-3); near(lightRing(0.6, 1), 3.630, 1e-3);
});

/** The edge of the shadow, as angular momentum b, for rays in the plane of the disk. */
function edge(a, side) {
  const o = observer(a, 1000, Math.PI / 2);
  let lo = 0, hi = 0.012;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (trace(a, startRay(o, [-Math.cos(m), 0, side * Math.sin(m)]), undefined, 400).sky) hi = m; else lo = m; }
  return startRay(o, [-Math.cos(lo), 0, side * Math.sin(lo)]).b;
}
test('the shadow has the size it should, and spin pushes it to one side', () => {
  near(edge(0, -1), Math.sqrt(27), 2e-3); near(edge(0, 1), -Math.sqrt(27), 2e-3);
  const a = 0.6, b = (r) => -(r ** 3 - 3 * r * r + a * a * r + a * a) / (a * (r - 1));
  near(edge(a, -1), b(lightRing(a, -1)), 2e-3, 'with the spin'); near(edge(a, 1), b(lightRing(a, 1)), 2e-3, 'against it');
});
test('far from the hole light bends by 4M/b', () => {
  const o = observer(0, 1e6, Math.PI / 2), m = 1e-3, ray = startRay(o, [-Math.cos(m), 0, Math.sin(m)]), b = Math.abs(ray.b);
  const { sky } = trace(0, ray);
  near(angle(sky, [-Math.cos(m), Math.sin(m), 0]), 4 / b + (15 * Math.PI) / (4 * b * b), 2e-5);
});

/** The paper's own equations (A.15), in small steps: slow, and in other coordinates. */
function reference(a, o, look) {
  const E = 1 / (o.alpha - o.omega * o.pomega * look[2]), b = -E * o.pomega * look[2];
  let s = [o.r, Math.acos(o.z), 0, (-E * o.rho * look[0]) / Math.sqrt(o.delta), -E * o.rho * look[1]];
  const q = s[4] ** 2 + o.z ** 2 * ((b / o.s) ** 2 - a * a);
  const energyLike = (r, th) => { // the part of the Hamiltonian without momenta
    const c = Math.cos(th), n = Math.sin(th), D = r * r - 2 * r + a * a, P = r * r + a * a - a * b, R = P * P - D * ((b - a) ** 2 + q), T = q - c * c * ((b / n) ** 2 - a * a);
    return { D, rho2: r * r + a * a * c * c, V: (R + D * T) / (2 * D * (r * r + a * a * c * c)), dphi: ((b / n) ** 2 * 1 / b || 0) + (a * (2 * r - a * b)) / D };
  };
  const f = ([r, th, , pr, pt]) => {
    const H = energyLike(r, th), e = 1e-5, d = (g) => [(g(r + e, th) - g(r - e, th)) / (2 * e), (g(r, th + e) - g(r, th - e)) / (2 * e)];
    const A = d((x, y) => { const k = energyLike(x, y); return k.D / (2 * k.rho2); }), B = d((x, y) => 1 / (2 * energyLike(x, y).rho2)), V = d((x, y) => energyLike(x, y).V);
    return [(H.D / H.rho2) * pr, pt / H.rho2, H.dphi / H.rho2, -A[0] * pr * pr - B[0] * pt * pt + V[0], -A[1] * pr * pr - B[1] * pt * pt + V[1]].map((x) => -x);
  };
  const hits = [];
  for (let i = 0; i < 200000 && hits.length < 2; i++) {
    const h = 0.004 * s[0], add = (k, m) => s.map((x, j) => x + k[j] * m);
    const k1 = f(s), k2 = f(add(k1, h / 2)), k3 = f(add(k2, h / 2)), k4 = f(add(k3, h)), n = s.map((x, j) => x + (h / 6) * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]));
    const c0 = Math.cos(s[1]), c1 = Math.cos(n[1]);
    if (c0 * c1 < 0) { const t = c0 / (c0 - c1); hits.push({ r: s[0] + t * (n[0] - s[0]), phi: s[2] + t * (n[2] - s[2]) }); }
    s = n;
    if (s[0] > 3000 || s[0] < horizon(a) * 1.02) break;
  }
  return { hits, end: s };
}
// Not for rays that pass over a pole: there the paper's coordinates break down, not ours.
test("agrees with the paper's equations around a spinning hole", () => {
  const a = 0.6, o = observer(a, 45, 1.42);
  let compared = 0;
  for (const [x, y] of [[-0.3, 0.02], [-0.15, 0.05], [-0.13, -0.03], [0.02, 0.15], [0.14, 0.04], [0.2, -0.06], [0.05, -0.16], [-0.1, 0.12]]) {
    const look = unit([-1, y, x]), mine = trace(a, startRay(o, look), undefined, 400), ref = reference(a, o, look);
    for (let i = 0; i < Math.min(2, ref.hits.length); i++) {
      if (ref.hits[i].r > 40 || ref.hits[i].r < 2.5) continue;
      near(mine.hits[i].r, ref.hits[i].r, 4e-3 * ref.hits[i].r, `r of hit ${i} at ${x},${y}:`);
      near(Math.sin((mine.hits[i].phi - ref.hits[i].phi) / 2), 0, 4e-3, `azimuth of hit ${i} at ${x},${y}:`); compared++;
    }
  }
  assert.ok(compared >= 8, `${compared} compared`);
});
test('the steps the page takes are fine enough', () => {
  const a = 0.6, o = observer(a, 45, 1.42);
  let lost = 0, seen = 0; const errors = [];
  for (let x = -0.4; x < 0.4; x += 0.0131) for (let y = -0.25; y < 0.25; y += 0.0127) {
    const look = unit([-1, y, x]), ray = startRay(o, look), rough = trace(a, ray), r2 = startRay(o, look), fine = trace(a, r2, stepSize(r2.b, r2.q) / 8, 4000);
    seen++; if (rough.lost) lost++;
    if (!rough.sky !== !fine.sky) continue;
    if (rough.sky) errors.push(angle(rough.sky, fine.sky));
  }
  assert.ok(lost / seen < 0.002, `${lost} of ${seen} lost`); errors.sort((p, q) => p - q);
  // A pixel is about 2e-4. Rays that graze the edge of the shadow go round several times, and there any error grows without limit.
  const at = (part) => errors[Math.floor(errors.length * part)];
  assert.ok(at(0.5) < 1e-4 && at(0.9) < 4e-4 && at(0.99) < 3e-3, `errors: ${at(0.5)}, ${at(0.9)}, ${at(0.99)}`);
});
test('gas coming towards us is shifted to blue, gas going away to red', () => {
  const o = observer(0.6, 74.1, 1.511), g = [];
  for (const side of [-1, 1]) {
    // the ray that meets the disk at its inner edge, exactly beside the hole
    let best = 9;
    for (let x = 0.08; x < 0.2; x += 0.001) for (let y = 0; y < 0.1; y += 0.001) {
      const ray = startRay(o, unit([-1, y, side * x])), { b, energy } = ray, h = trace(0.6, ray).hits[0];
      const off = h ? Math.abs(h.r - 9.26) + 9 * Math.abs(Math.cos(h.phi)) : 9;
      if (off < best) { best = off; g[(side + 1) / 2] = shift(0.6, h.r, b, energy); }
    }
  }
  assert.ok(g[0] > 1.15 && g[0] < 1.6 && g[1] > 0.4 && g[1] < 0.7, String(g));
  near(shift(0, 10, 0, 1), Math.sqrt(1 - 0.3), 1e-12, 'seen from above:');
});
