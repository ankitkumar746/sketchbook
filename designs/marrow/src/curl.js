// A fern frond unrolling. For each (s along the frond, u unfurled) this stores the
// point and heading of the rachis, so the vertex shader only does a texture lookup.
const COIL = 17; // radians per unit length in the rolled part
const ARCH = 1.25; // droop of an open frond

export function curlPoint(u) {
  const heading = (s) => ARCH * s * s * u - COIL * Math.max(0, s - u) * (1 - 0.25 * u);
  return heading;
}

/** Rows are u, columns are s. Four floats each: along, out, heading, 0. */
export function curlTable(nS = 64, nU = 48) {
  const data = new Float32Array(nS * nU * 4);
  const sub = 6;
  for (let j = 0; j < nU; j++) {
    const heading = curlPoint(j / (nU - 1));
    let along = 0, out = 0;
    for (let i = 0; i < nS; i++) {
      const s = i / (nS - 1);
      data.set([along, out, heading(s), 0], (j * nS + i) * 4);
      const ds = 1 / (nS - 1) / sub;
      for (let k = 0; k < sub; k++) {
        const a = heading(s + (k + 0.5) * ds);
        along += Math.cos(a) * ds;
        out += Math.sin(a) * ds;
      }
    }
  }
  return { data, nS, nU };
}
