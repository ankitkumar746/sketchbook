// The electrons of a free atom: density-functional theory in the local-density approximation, with the scalar-relativistic
// equation of Koelling and Harmon. Same method as the NIST tables (NISTIR 5984), so the results can be compared.
// Hartree atomic units: lengths in bohr, energies in hartree.
export const LIGHT = 137.0359895; // speed of light as NIST used it
const N = 2400, FIRST = 1e-6, LAST = 60;

/** Exchange and correlation for one density: [energy per electron, potential]. Vosko, Wilk, Nusair 1980; relativistic exchange: MacDonald, Vosko 1979. */
export function exchange(density, relativistic) {
  if (density < 1e-30) return [0, 0];
  const rs = Math.cbrt(3 / (4 * Math.PI * density)), x = Math.sqrt(rs), A = 0.0310907, x0 = -0.10498, b = 3.72744, c = 12.9352, Q = Math.sqrt(4 * c - b * b);
  const X = rs + b * x + c, X0 = x0 * x0 + b * x0 + c, turn = Math.atan(Q / (2 * x + b));
  const ec = A * (Math.log(rs / X) + (2 * b / Q) * turn - (b * x0 / X0) * (Math.log((x - x0) ** 2 / X) + (2 * (b + 2 * x0) / Q) * turn));
  const vc = ec - (A / 3) * (c * (x - x0) - b * x0 * x) / ((x - x0) * X);
  let ex = -0.75 * Math.cbrt((3 * density) / Math.PI), vx = (4 / 3) * ex;
  if (relativistic) {
    const beta = Math.cbrt(3 * Math.PI ** 2 * density) / LIGHT, mu = Math.sqrt(1 + beta * beta), log = Math.log(beta + mu);
    if (beta > 1e-3) { vx *= 1.5 * log / (beta * mu) - 0.5; ex *= 1 - 1.5 * ((beta * mu - log) / (beta * beta)) ** 2; }
  }
  return [ex + ec, vx + vc];
}

export class Atom {
  /** shells: [{ n, l, occ }] */
  constructor(Z, shells, relativistic = true) {
    this.Z = Z; this.shells = shells; this.relativistic = relativistic; this.c = relativistic ? LIGHT : 1e8;
    this.h = Math.log(LAST / (FIRST / Z)) / (N - 1); this.r = Float64Array.from({ length: N }, (_, i) => (FIRST / Z) * Math.exp(i * this.h));
  }
  /** Running integral of f dr from the centre (fourth order), and its total. */
  running(f) {
    const { r, h } = this, out = new Float64Array(N), g = (i) => (i < 0 ? 0 : i >= N ? 0 : f[i] * r[i]);
    out[0] = f[0] * r[0] / 3;
    for (let i = 1; i < N; i++) out[i] = out[i - 1] + (h / 24) * (-g(i - 2) + 13 * g(i - 1) + 13 * g(i) - g(i + 1));
    return out;
  }
  /** One orbital in the potential V: energy, P = r R and Q, normalised. */
  orbital(n, l, V, guess) {
    const { r, h, c, Z } = this, P = new Float64Array(N), Q = new Float64Array(N), nodes = n - l - 1, ll = l * (l + 1), half = new Float64Array(N);
    for (let i = 0; i < N - 1; i++) { const a = V[Math.max(0, i - 1)], b = V[i], d = V[i + 1], e = V[Math.min(N - 1, i + 2)]; half[i] = i > 0 && i < N - 2 ? (-a + 9 * b + 9 * d - e) / 16 : (b + d) / 2; }
    const grow = Math.exp(h / 2);
    let low = -Z * Z * 1.2 - 10, high = -1e-6, E = Math.min(Math.max(guess ?? -Z * Z / (2 * n * n), low), -1e-5);
    // d/dt with t = ln r: P' = P + 2 M r Q, Q' = -Q + (l(l+1) / (2 M r) + r (V - E)) P
    const put = (i, dir) => {
      const s = dir * h, i1 = i + dir, p = P[i], q = Q[i], r0 = r[i], r1 = dir > 0 ? r0 * grow : r0 / grow, r2 = r[i1], v0 = V[i], v1 = half[dir > 0 ? i : i1], v2 = V[i1], k = 1 / (2 * c * c);
      const m0 = 1 + (E - v0) * k, m1 = 1 + (E - v1) * k, m2 = 1 + (E - v2) * k, a0 = 2 * m0 * r0, a1 = 2 * m1 * r1, a2 = 2 * m2 * r2, b0 = ll / a0 + r0 * (v0 - E), b1 = ll / a1 + r1 * (v1 - E), b2 = ll / a2 + r2 * (v2 - E);
      const p1 = p + a0 * q, q1 = b0 * p - q; let x = p + s / 2 * p1, y = q + s / 2 * q1; const p2 = x + a1 * y, q2 = b1 * x - y; x = p + s / 2 * p2; y = q + s / 2 * q2; const p3 = x + a1 * y, q3 = b1 * x - y; x = p + s * p3; y = q + s * q3; const p4 = x + a2 * y, q4 = b2 * x - y;
      P[i1] = p + s / 6 * (p1 + 2 * p2 + 2 * p3 + p4); Q[i1] = q + s / 6 * (q1 + 2 * q2 + 2 * q3 + q4);
    };
    let norm = 1;
    for (let round = 0; round < 200; round++) {
      let turn = N - 1; while (turn > 20 && ll / (2 * r[turn] ** 2) + V[turn] > E) turn--;
      turn = Math.min(turn, N - 40);
      if (turn <= 20) { low = Math.max(low, E); E = (low + high) / 2; continue; }
      // From the centre outwards, starting as r^power.
      const power = this.relativistic ? Math.sqrt(ll + 1 - (Z / c) ** 2) : l + 1, M0 = 1 + (E - V[0]) / (2 * c * c);
      P[0] = 1e-3 * (r[0] * Z) ** power; Q[0] = !this.relativistic && l === 0 ? -Z * P[0] / 2 : P[0] * (power - 1) / (2 * M0 * r[0]);
      let count = 0;
      for (let i = 0; i < turn; i++) { put(i, 1); if (P[i + 1] * P[i] < 0) count++; }
      if (count !== nodes) { if (count > nodes) high = Math.min(high, E); else low = Math.max(low, E); E = (low + high) / 2; if (low > -1e-5) throw new Error(`Z ${Z}: ${n}${'spdf'[l]} is not bound`); continue; }
      const pOut = P[turn], qOut = Q[turn];
      let end = turn, decay = 0; while (end < N - 1 && decay < 38) { decay += Math.sqrt(2 * Math.max(0, V[end] + ll / (2 * r[end] ** 2) - E)) * (r[end + 1] - r[end]); end++; }
      P.fill(0, end); Q.fill(0, end); P[end] = 1e-12; Q[end] = -P[end] * (Math.sqrt(Math.max(1e-12, -2 * E)) + 1 / r[end]) / 2;
      for (let i = end; i > turn; i--) put(i, -1);
      const fit = pOut / P[turn]; for (let i = turn; i <= end; i++) { P[i] *= fit; Q[i] *= fit; }
      const jump = Q[turn] - qOut; Q[turn] = (Q[turn] + qOut) / 2;
      norm = this.running(P.map((p) => p * p))[N - 1];
      const change = -jump * pOut / norm; // first-order correction that makes the two pieces meet
      if (Math.abs(change) < 1e-10 * Math.max(1, Math.abs(E))) break;
      if (change > 0) low = Math.max(low, E); else high = Math.min(high, E);
      const next = E + change; E = next > low && next < high ? next : (low + high) / 2;
    }
    const by = 1 / Math.sqrt(norm); for (let i = 0; i < N; i++) { P[i] *= by; Q[i] *= by; }
    return { n, l, E, P, Q };
  }
  /** Repeats until the electrons and the field they make agree. */
  solve({ limit = 300, exact = 1e-7 } = {}) {
    const { r, Z, shells } = this;
    let V = r.map((x) => { const y = x * Math.cbrt(Z) / 0.8853, phi = 1 / (1 + 0.02747 * Math.sqrt(y) + 1.243 * y - 0.1486 * y ** 1.5 + 0.2302 * y * y + 0.007298 * y ** 2.5 + 0.006944 * y ** 3); return -Math.max(1, Z * phi) / x; });
    const past = [], e = shells.map(() => undefined);
    for (let round = 0; round < limit; round++) {
      const orbitals = shells.map((s, i) => { const o = this.orbital(s.n, s.l, V, e[i]); e[i] = o.E; return { ...o, occ: s.occ }; });
      const cloud = new Float64Array(N); for (const o of orbitals) for (let i = 0; i < N; i++) cloud[i] += o.occ * o.P[i] ** 2; // electrons per bohr of distance
      const inside = this.running(cloud), outer = this.running(cloud.map((v, i) => v / r[i])), Vh = r.map((x, i) => inside[i] / x + outer[N - 1] - outer[i]), xc = new Float64Array(N), ex = new Float64Array(N);
      for (let i = 0; i < N; i++) [ex[i], xc[i]] = exchange(cloud[i] / (4 * Math.PI * r[i] ** 2), this.relativistic);
      const off = r.map((x, i) => (-Z / x + Vh[i] + xc[i] - V[i]) * x), worst = off.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      if (worst < exact) {
        const sum = (f) => this.running(cloud.map((v, i) => v * f[i]))[N - 1], bands = orbitals.reduce((s, o) => s + o.occ * o.E, 0), kinetic = bands - sum(V), nucleus = sum(r.map((x) => -Z / x)), coulomb = sum(Vh) / 2, exch = sum(ex);
        return { orbitals, energy: { total: kinetic + nucleus + coulomb + exch, kinetic, nucleus, coulomb, exchange: exch }, rounds: round, electrons: inside[N - 1] };
      }
      // Anderson mixing: the best blend of the last few tries.
      const x = V.map((v, i) => v * r[i]); past.push({ x, off }); if (past.length > 6) past.shift();
      const m = past.length - 1, now = past[m], dot = (a, b) => { let s = 0; for (let i = 0; i < N; i++) s += a[i] * b[i] * r[i]; return s; };
      const d = past.slice(0, m).map((p) => p.off.map((v, i) => now.off[i] - v)), G = d.map((a, i) => [...d.map((b, j) => dot(a, b) * (i === j ? 1 + 1e-9 : 1)), dot(a, now.off)]);
      for (let i = 0; i < m; i++) { let k = i; for (let j = i + 1; j < m; j++) if (Math.abs(G[j][i]) > Math.abs(G[k][i])) k = j; [G[i], G[k]] = [G[k], G[i]]; for (let j = 0; j < m; j++) if (j !== i) { const f = G[j][i] / G[i][i]; for (let q = i; q <= m; q++) G[j][q] -= f * G[i][q]; } }
      const mix = G.map((g, i) => g[m] / g[i]), b = 0.3;
      V = V.map((_, i) => { let s = now.x[i] + b * now.off[i]; for (let j = 0; j < m; j++) s -= mix[j] * (now.x[i] - past[j].x[i] + b * d[j][i]); return s / r[i]; });
    }
    throw new Error(`Z ${Z}: not settled`);
  }
}
/** '1s2.2s2.2p3' to a list of subshells. */
export const parse = (config) => config.split('.').map((s) => { const [, n, l, occ] = s.match(/^(\d)([spdf])(\d*)$/); return { n: +n, l: 'spdf'.indexOf(l), occ: +occ || 1 }; });
