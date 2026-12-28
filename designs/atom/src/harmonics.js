// The shapes of single orbitals: real spherical harmonics, as formulas in x, y, z (a direction of length 1).
// The same text runs here and in the shaders.
export const SHAPES = [
  [['s', '0.2820948']],
  [['pz', '0.4886025 * z'], ['px', '0.4886025 * x'], ['py', '0.4886025 * y']],
  [['dz²', '0.3153916 * (3.0 * z * z - 1.0)'], ['dxz', '1.0925484 * x * z'], ['dyz', '1.0925484 * y * z'], ['dx²−y²', '0.5462742 * (x * x - y * y)'], ['dxy', '1.0925484 * x * y']],
  [['fz³', '0.3731763 * z * (5.0 * z * z - 3.0)'], ['fxz²', '0.4570458 * x * (5.0 * z * z - 1.0)'], ['fyz²', '0.4570458 * y * (5.0 * z * z - 1.0)'], ['fz(x²−y²)', '1.4453057 * z * (x * x - y * y)'],
    ['fxyz', '2.8906114 * x * y * z'], ['fx(x²−3y²)', '0.5900436 * x * (x * x - 3.0 * y * y)'], ['fy(3x²−y²)', '0.5900436 * y * (3.0 * x * x - y * y)']],
].map((row, l) => row.map(([name, formula], m) => ({ l, m, name, formula, at: new Function('x', 'y', 'z', `return ${formula}`) })));
/** One number for the shaders. */
export const code = (l, m) => l * l + m;
export const GLSL = `float harmonic(int k, vec3 d) { float x = d.x, y = d.y, z = d.z; switch (k) {${SHAPES.flat().map((s) => `case ${code(s.l, s.m)}: return ${s.formula};`).join(' ')} } return 0.0; }`;
/** Hund's rule: every orbital of a subshell gets one electron before any gets two. */
export const boxes = (l, occ) => Array.from({ length: 2 * l + 1 }, (_, m) => (occ > m ? 1 : 0) + (occ > 2 * l + 1 + m ? 1 : 0));
