import * as THREE from 'three';
import { plantMaterial, instances, basis, along, reaches, claim, V } from './shared.js';

/** Long leaf, folded along its midrib. Length 1 along +Y, upper face +Z. */
function lance() {
  const g = new THREE.PlaneGeometry(2, 1, 6, 9);
  const p = g.attributes.position, uv = [];
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getY(i) + 0.5;
    const w = 0.2 * Math.pow(Math.sin(Math.PI * Math.pow(v, 0.72)), 0.85) + 0.004;
    p.setXYZ(i, u * w, v, Math.abs(u) * w * 0.42 - 0.24 * v * v + 0.018 * Math.sin(v * 15 + u * 2) * Math.abs(u));
    uv.push(u, v);
  }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
/** Five-lobed ivy leaf, as rings shrinking towards the vein junction. */
function lobed() {
  const half = [[0, 0.06], [0.16, -0.08], [0.36, -0.06], [0.53, 0.12], [0.45, 0.27], [0.5, 0.47], [0.33, 0.6], [0.17, 0.82], [0, 1.0]];
  const outline = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => V(x, y));
  const curve = new THREE.CatmullRomCurve3(outline, true, 'centripetal');
  const N = 40, RINGS = 4, P = [0, 0.2, 0], uv = [0, 0], I = [];
  for (let r = 1; r <= RINGS; r++) {
    for (let k = 0; k < N; k++) {
      const c = curve.getPoint(k / N), f = r / RINGS;
      const x = c.x * f, y = 0.2 + (c.y - 0.2) * f;
      P.push(x, y, 0.05 * Math.cos(Math.atan2(x, y - 0.2) * 5) * f - 0.16 * f * f + 0.04 * f);
      uv.push(Math.atan2(x, y - 0.2), f);
      const a = 1 + (r - 1) * N + k, b = 1 + (r - 1) * N + ((k + 1) % N);
      if (r === 1) I.push(0, b, a);
      else I.push(a - N, b, a, a - N, b - N, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  if (g.attributes.normal.getZ(0) < 0) { g.setIndex(I.reverse()); g.computeVertexNormals(); }
  return g;
}

const ATTRS = 'attribute vec2 aBirth; attribute float aTint, aPiece;';
// Leaves come out folded and rolled, then open and tip away from the stem.
const UNFOLD = `
  piece(aPiece);
  float x = clamp((grown() - aBirth.x) / aBirth.y, 0.0, 1.0);
  float g = x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
  float f = (1.0 - g) * 1.35 + gWilt * 1.0; // curls up as it dries
  float px = p.x;
  p.x = px * cos(f);
  p.z += abs(px) * sin(f) + (1.0 - g) * p.y * p.y * 0.8 - gWilt * p.y * p.y * 0.45;
  n = normalize(vec3(n.x - sign(px) * sin(f), n.y, n.z));
  p *= g * (1.0 - 0.25 * gWilt) * gKeep;
  vP = uv; vTint = aTint;`;
const leafColour = (veins) => `
  vec3 deep = mix(vec3(0.030,0.095,0.040), vec3(0.075,0.150,0.030), vTint);
  vec3 young = mix(vec3(0.13,0.27,0.07), vec3(0.30,0.36,0.08), vTint);
  float vein = ${veins};
  diffuseColor.rgb = mix(deep, young, 0.22 + 0.4 * vP.y * vP.y * vTint) * (0.86 + 0.28 * fract(vTint * 7.3));
  diffuseColor.rgb = mix(diffuseColor.rgb, young * 1.25, vein * 0.5);
  if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.21,0.29,0.14), 0.45);`;

function batch(geometry, veins, list) {
  const material = plantMaterial({ attrs: ATTRS, deform: UNFOLD, color: leafColour(veins), through: 0.85, roughness: 0.48 });
  const first = claim(list.length);
  const mesh = instances(geometry, material, list.map((l) => l.matrix), {
    aPiece: [1, list.map((_, i) => first + i)],
    aBirth: [2, list.flatMap((l) => [l.birth, l.dur])],
    aTint: [1, list.map((l) => l.tint)],
    aPhase: [1, list.map((l) => l.phase)],
    aFlex: [1, list.map((l) => l.flex)],
  });
  Object.assign(mesh.userData, { list, first });
  return mesh;
}

export function buildLeaves(stems, random) {
  const long = [], ivy = [];
  const add = (list, s, t, dir, face, size, tint = random()) => {
    const { pos } = along(s.pts, t);
    list.push({ matrix: basis(dir, face, pos, size), birth: reaches(s, t) - 0.02, dur: random.range(0.15, 0.2), tint, stem: s, t, phase: s.phase, flex: s.flex[0] + (s.flex[1] - s.flex[0]) * t });
  };
  const PLAN = { sprig: [0.24, 1, 13, 0.21], poppy: [0.16, 0.6, 5, 0.23], blossom: [0.2, 0.86, 7, 0.17], peony: [0.2, 0.82, 7, 0.27], gold: [0.18, 0.7, 5, 0.18], anemone: [0.2, 0.85, 5, 0.2], foxglove: [0.1, 0.42, 9, 0.36] };
  for (const s of stems) {
    if (s.twig) continue;
    if (s.kind === 'ivy') {
      for (let i = 2; i < s.pts.length; i += 2) {
        const t = i / (s.pts.length - 1);
        const { dir } = along(s.pts, t);
        const face = s.hang ? V(s.pts[i].x, 0.25, s.pts[i].z).normalize() : s.normals[i];
        const across = V().crossVectors(face, dir).normalize().multiplyScalar((i / 2) % 2 ? 1 : -1);
        const out = across.addScaledVector(dir, random.range(0.1, 0.7)).addScaledVector(face, random.range(0.1, 0.4));
        if (s.hang) out.y -= 0.25;
        add(ivy, s, t, out, face.clone().add(V(random.range(-0.3, 0.3), 0.25, random.range(-0.3, 0.3))), random.range(0.1, 0.19) * (s.hang ? 0.72 : 1) * (1.1 - 0.5 * t));
      }
      continue;
    }
    const [from, to, n, size] = PLAN[s.kind];
    const spin = random() * 6.28;
    for (let i = 0; i < n; i++) {
      const t = from + ((to - from) * i) / (n - 1);
      const { dir } = along(s.pts, t);
      const a = V(0.2, 0.3, 0.93).cross(dir).normalize(), b = V().crossVectors(dir, a);
      const angle = spin + i * 2.4;
      const out = a.multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle));
      const last = s.kind === 'sprig' && i === n - 1;
      const heading = last ? dir.clone() : out.clone().addScaledVector(dir, 0.75);
      add(long, s, Math.min(0.99, t), heading, dir.clone().addScaledVector(out, -0.6).addScaledVector(V(0, 1, 0), 0.4), size * random.range(0.7, 1.15) * (1 - 0.35 * t));
    }
  }
  return [
    batch(lance(), 'max(1.0 - smoothstep(0.03, 0.10, abs(vP.x)), 0.5 * smoothstep(0.86, 1.0, sin((vP.y - abs(vP.x) * 0.16) * 62.0)))', long),
    batch(lobed(), '(1.0 - smoothstep(0.0, 0.10, abs(abs(abs(vP.x) - 1.0) - 0.55) * vP.y)) * (1.0 - vP.y * 0.6)', ivy),
  ];
}
