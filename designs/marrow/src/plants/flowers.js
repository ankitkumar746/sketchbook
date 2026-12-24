import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plantMaterial, instances, basis, along, reaches, claim, V } from './shared.js';
import { growth, smooth } from '../timeline.js';
import { rng } from '../rng.js';
import { pieceAt } from './stems.js';

/** Flat grid of petals. The shader bends each into shape, so it can open. */
function petals(layers, cols, rows) {
  const random = rng(5);
  const list = [];
  const parts = layers.flatMap(([n, offset, layer]) => Array.from({ length: n }, (_, i) => {
    const g = new THREE.PlaneGeometry(2, 1, cols, rows).translate(0, 0.5, 0);
    const angle = ((i + offset) / n) * Math.PI * 2;
    const seed = random();
    const number = list.push([angle, layer, seed]) - 1;
    g.setAttribute('aPetal', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [angle, layer, seed, number]).flat(), 4));
    return g;
  }));
  const all = mergeGeometries(parts);
  all.userData = { list };
  return all;
}
// A petal is an arc of constant bend, swept around the flower's axis.
const PETAL = `
  piece(aPiece + aPetal.w);
  float lag = aPetal.y * uLayer.y;
  float u = p.x, b = smoothstep(lag, lag + 1.0 - uLayer.w, aBloom); // outer layers open first
  float v = p.y * (1.0 - uShape.z * u * u);
  float a0 = mix(uShut.x, uOpen.x, b) + (aPetal.z - 0.5) * 0.3 * b - aPetal.y * uLayer.x * b;
  float k = mix(uShut.y, uOpen.y, b);
  a0 += 0.3 * gWilt; k -= 1.1 * gWilt; // hangs open and curls at the edge
  if (abs(k) < 0.02) k = 0.02; // the bend passes through zero as some petals open
  float L = uShape.x * mix(uShut.z, 1.0, b) * (1.0 - aPetal.y * uLayer.z);
  float a = a0 + k * v;
  float r = L * (cos(a0) - cos(a)) / k + 0.012;
  float y = L * (sin(a) - sin(a0)) / k;
  float wide = uShape.y * mix(1.0, sqrt(max(0.0, 1.0 - v * v * v * v)), uShape.w) * mix(1.25, 1.0, b);
  float phi = aPetal.x + u * wide;
  float w1 = u * 6.0 + aPetal.z * 40.0, w2 = u * 15.0 + aPetal.z * 17.0;
  float amp = (uOpen.z + 0.02 * gWilt) * v * v * v * mix(0.25, 1.0, b);
  float ruffle = amp * (sin(w1) + 0.45 * sin(w2 + v * 5.0)) + aPetal.y * 0.012 + 0.006 * u;
  float slope = amp * (6.0 * cos(w1) + 6.7 * cos(w2 + v * 5.0)) / max(0.05, r * wide);
  vec3 radial = vec3(cos(phi), 0.0, sin(phi)), round = vec3(-sin(phi), 0.0, cos(phi));
  n = normalize(-cos(a) * radial + vec3(0.0, sin(a), 0.0));
  p = radial * r + vec3(0.0, y, 0.0) + n * ruffle;
  n = normalize(n - round * slope * 0.6);
  p *= (1.0 - 0.2 * gWilt) * gKeep;
  gSoft = v * v * b; vP = vec2(u, v); vTint = aTint; vBloom = b; vLayer = aPetal.y;`;
const HEAD_ATTRS = 'attribute vec4 aPetal; attribute float aBloom, aTint, aPiece; uniform vec4 uShape, uLayer; uniform vec3 uShut, uOpen; varying float vBloom, vLayer;\n';

const KINDS = {
  poppy: {
    petals: petals([[3, 0, 0], [3, 0.5, 1]], 12, 9),
    shape: [0.27, 0.98, 0.1, 0.12], shut: [0.95, -2.0, 0.42], open: [1.5, -0.62, 0.017],
    scale: 1.0, facing: [0, 0.35, 0.75], nod: true, through: 1.5,
    colour: `
      vec3 red = mix(vec3(0.72,0.030,0.018), vec3(0.88,0.17,0.075), smoothstep(0.35, 0.95, vTint));
      red = mix(red, vec3(0.90,0.42,0.27), step(0.86, vTint) * 0.8);
      float streak = 0.5 + 0.5 * sin(vP.x * 74.0 + sin(vP.x * 31.0) * 2.0);
      diffuseColor.rgb = red * (0.80 + 0.20 * streak * (1.0 - vP.y)) * (0.78 + 0.34 * vP.y);
      diffuseColor.rgb = mix(vec3(0.028,0.008,0.022), diffuseColor.rgb, smoothstep(0.17, 0.31, vP.y + 0.05 * streak - 0.06 * vP.x * vP.x));
      diffuseColor.rgb = mix(vec3(0.17,0.25,0.08), diffuseColor.rgb, smoothstep(0.1, 0.42, vBloom + vP.y * 0.05));`,
  },
  blossom: {
    petals: petals([[5, 0, 0]], 6, 7),
    shape: [0.098, 0.6, 0.02, 1], shut: [0.9, -1.9, 0.6], open: [1.32, 0.35, 0.004],
    scale: 1.0, facing: [0, 0.25, 0.8], through: 0.5,
    colour: `
      diffuseColor.rgb = mix(vec3(0.62,0.68,0.36), vec3(0.76,0.75,0.70), smoothstep(0.02, 0.4, vP.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86,0.36,0.52), smoothstep(0.25, 1.0, vP.y) * smoothstep(0.25, 0.8, vTint));
      diffuseColor.rgb = mix(vec3(0.45,0.55,0.25), diffuseColor.rgb, smoothstep(0.0, 0.35, vBloom));`,
  },
  peony: {
    petals: petals([[6, 0, 0], [7, 0.3, 1], [7, 0.6, 2], [8, 0.1, 3], [6, 0.5, 4]], 8, 7),
    shape: [0.27, 0.72, 0.13, 0.25], shut: [0.8, -1.9, 0.4], open: [1.55, -0.6, 0.017], layer: [0.25, 0.1, 0.085, 0.4],
    scale: 1.0, facing: [0, 0.3, 0.85], through: 0.75,
    colour: `
      vec3 deep = mix(vec3(0.74,0.10,0.30), vec3(0.80,0.24,0.36), vTint), pale = mix(vec3(0.90,0.50,0.62), vec3(0.93,0.68,0.68), vTint);
      diffuseColor.rgb = mix(deep, pale, clamp(smoothstep(0.1, 1.0, vP.y) * (1.0 - 0.12 * vLayer) + 0.12 * sin(vP.x * 41.0) * (1.0 - vP.y), 0.0, 1.0));
      diffuseColor.rgb = mix(vec3(0.20,0.27,0.09), diffuseColor.rgb, smoothstep(0.0, 0.3, vBloom + vLayer * 0.08));`,
  },
  gold: {
    petals: petals([[7, 0, 0], [8, 0.4, 1], [8, 0.2, 2], [8, 0.7, 3], [6, 0.5, 4]], 6, 6),
    shape: [0.185, 0.6, 0.1, 0.35], shut: [0.8, -2.0, 0.4], open: [1.5, -0.85, 0.004], layer: [0.24, 0.1, 0.12, 0.4],
    scale: 1.0, facing: [0, 0.3, 0.85], through: 0.8,
    colour: `
      diffuseColor.rgb = mix(vec3(0.80,0.33,0.01), mix(vec3(0.90,0.60,0.03), vec3(0.92,0.76,0.20), vTint), smoothstep(0.05, 0.8, vP.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50,0.55,0.08), 0.6 * smoothstep(3.0, 4.0, vLayer));
      diffuseColor.rgb = mix(vec3(0.20,0.29,0.07), diffuseColor.rgb, smoothstep(0.0, 0.3, vBloom + vLayer * 0.08));`,
  },
  anemone: {
    petals: petals([[5, 0, 0], [5, 0.5, 1]], 9, 9),
    shape: [0.21, 0.66, 0.05, 0.55], shut: [0.9, -2.1, 0.42], open: [1.5, -0.42, 0.007], layer: [0.14, 0.15, 0.08, 0.15],
    scale: 1.0, facing: [0, 0.3, 0.85], nod: true, through: 0.9,
    colour: `
      vec3 violet = mix(vec3(0.16,0.06,0.55), vec3(0.46,0.09,0.52), vTint);
      float line = 0.5 + 0.5 * sin(vP.x * 52.0);
      diffuseColor.rgb = violet * (0.75 + 0.55 * vP.y) * (0.9 + 0.12 * line);
      diffuseColor.rgb = mix(vec3(0.82,0.78,0.88), diffuseColor.rgb, smoothstep(0.26, 0.42, vP.y + 0.04 * line));
      diffuseColor.rgb = mix(violet * 0.35, diffuseColor.rgb, smoothstep(0.12, 0.2, vP.y));
      diffuseColor.rgb = mix(vec3(0.17,0.24,0.10), diffuseColor.rgb, smoothstep(0.05, 0.4, vBloom));`,
  },
  daisy: {
    petals: petals([[13, 0, 0]], 2, 5),
    shape: [0.062, 0.2, 0.0, 1], shut: [0.5, -1.2, 0.6], open: [1.35, 0.3, 0],
    scale: 1.0, facing: [0, 0, 0], through: 0.6,
    colour: 'diffuseColor.rgb = mix(vec3(0.86,0.85,0.80), vec3(0.84,0.66,0.74), 0.5 * smoothstep(0.6, 1.0, vP.y) * vTint);',
  },
};

/** Seed heads and stamens, coloured per vertex. */
function centre(kind) {
  const parts = [];
  const paint = (g, r, gr, b) => {
    const c = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < c.length; i += 3) c.set([r, gr, b], i);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    parts.push(g.index ? g.toNonIndexed() : g);
  };
  const stamens = (n, r0, r1, h0, h1, thread, tip, size) => {
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, f = Math.sqrt((i + 0.5) / n), r = r0 + (r1 - r0) * f, h = h0 + (h1 - h0) * (1 - f);
      const top = V(Math.cos(a) * r, h, Math.sin(a) * r);
      paint(new THREE.TubeGeometry(new THREE.LineCurve3(V(Math.cos(a) * r * 0.25, 0.005, Math.sin(a) * r * 0.25), top), 1, 0.0013, 3), ...thread);
      paint(new THREE.IcosahedronGeometry(size, 0).scale(1, 0.75, 1.3).translate(top.x, top.y, top.z), ...tip);
    }
  };
  if (kind === 'poppy' || kind === 'anemone') {
    paint(new THREE.SphereGeometry(0.026, 14, 10).scale(1, 1.15, 1).translate(0, 0.03, 0), ...(kind === 'poppy' ? [0.24, 0.33, 0.13] : [0.03, 0.02, 0.06]));
    if (kind === 'poppy') paint(new THREE.CylinderGeometry(0.029, 0.022, 0.008, 14).translate(0, 0.058, 0), 0.3, 0.36, 0.17);
    for (let i = 0; i < 7 && kind === 'poppy'; i++) paint(new THREE.BoxGeometry(0.052, 0.004, 0.003).rotateY((i / 7) * Math.PI).translate(0, 0.063, 0), 0.06, 0.05, 0.04);
    stamens(64, 0.036, 0.075, 0.028, 0.062, [0.05, 0.02, 0.05], [0.035, 0.028, 0.045], 0.0048);
  } else if (kind === 'blossom' || kind === 'peony' || kind === 'gold') {
    paint(new THREE.SphereGeometry(0.011, 8, 6).translate(0, 0.006, 0), 0.42, 0.5, 0.1);
    stamens(14, 0.012, 0.03, 0.02, 0.034, [0.7, 0.68, 0.45], [0.8, 0.46, 0.05], 0.0036);
  } else {
    paint(new THREE.SphereGeometry(0.019, 10, 6).scale(1, 0.55, 1).translate(0, 0.005, 0), 0.78, 0.46, 0.04);
  }
  for (const g of parts) g.deleteAttribute('uv');
  return mergeGeometries(parts);
}

/** Flower heads ride the growing tips, so their matrices follow the scroll. */
export class Heads {
  constructor(kind, list) {
    const k = KINDS[kind];
    k.name = kind;
    list.forEach((h, i) => { h.phase ??= -1 - i * 0.137; }); // below zero: it sits on the bone
    this.list = list;
    this.kind = k;
    const each = k.petals.userData.list.length;
    this.first = claim(list.length * each);
    const blank = list.map(() => new THREE.Matrix4());
    const shared = {
      aBloom: [1, list.map(() => 0)], aTint: [1, list.map((h) => h.hue)],
      aPhase: [1, list.map((h) => h.phase)], aFlex: [1, list.map((h) => h.flex?.[1] ?? 0.5)],
    };
    const uniforms = { uShape: { value: k.shape }, uLayer: { value: k.layer ?? [0.22, 0, 0.12, 0] }, uShut: { value: k.shut }, uOpen: { value: k.open } };
    const petalMat = plantMaterial({ attrs: HEAD_ATTRS, deform: PETAL, color: k.colour, through: k.through, uniforms, roughness: 0.55 });
    const patch = petalMat.onBeforeCompile;
    petalMat.onBeforeCompile = (s) => { patch(s); s.fragmentShader = s.fragmentShader.replace('varying float vTint;', 'varying float vTint; varying float vBloom, vLayer;'); };
    const centreMat = plantMaterial({
      attrs: 'attribute float aBloom, aTint, aPiece;', deform: 'if (aPiece >= 0.0) piece(aPiece); p *= mix(0.45, 1.0, aBloom) * step(0.02, aBloom) * gKeep;', through: 0, vertexColors: true, roughness: 0.75,
    });
    this.meshes = [instances(k.petals, petalMat, blank, { ...shared, aPiece: [1, list.map((_, i) => this.first + i * each)] }), instances(centre(kind), centreMat, blank, { ...shared, aPiece: [1, list.map((h) => (h.pts ? pieceAt(h, 1)?.index : undefined) ?? -1)] })];
  }

  update(p) {
    const up = V(...this.kind.facing), pos = V(), dir = V();
    this.list.forEach((h, i) => {
      let bloom, size, axis, flex = 0.3;
      if (h.pts) {
        const g = growth(p, h.t0, h.t1);
        flex = h.flex[0] + (h.flex[1] - h.flex[0]) * g; // as loose as the stem is where the head sits now
        bloom = smooth(h.t1 - 0.1, h.t1 + 0.22, p);
        size = h.size * this.kind.scale * smooth(0, 0.85, g);
        along(h.pts, g * 0.999, pos, dir);
        axis = dir.clone().multiplyScalar(0.75).add(up).add(V(pos.x * 0.35, 0, 0)).normalize();
        // poppy buds hang their heads until they open
        if (this.kind.nod) axis.lerp(V(dir.x * 0.6, -0.9, 0.5), 0.8 * (1 - smooth(0, 0.7, bloom))).normalize();
      } else {
        pos.copy(h.pos); axis = h.n;
        bloom = smooth(h.t0 + 0.02, h.t0 + 0.24, p);
        size = h.size * smooth(h.t0, h.t0 + 0.16, p);
      }
      h.now = { pos: pos.clone(), size, flex };
      const m = basis(axis, V(0.2, 0.1, 1), pos, Math.max(1e-5, size));
      h.matrix = m;
      for (const mesh of this.meshes) {
        mesh.setMatrixAt(i, m);
        mesh.geometry.attributes.aBloom.setX(i, bloom);
        mesh.geometry.attributes.aFlex.setX(i, flex);
      }
    });
    for (const mesh of this.meshes) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.geometry.attributes.aBloom.needsUpdate = mesh.geometry.attributes.aFlex.needsUpdate = true;
    }
  }
}

/** Foxglove bells, opening from the bottom of the spike upwards. */
export function buildBells(stems, random) {
  const g = new THREE.PlaneGeometry(1, 1, 15, 8).translate(0.5, 0.5, 0);
  g.index.array.reverse(); // wrapping the sheet into a tube turns it inside out
  const list = [];
  for (const s of stems.filter((x) => x.kind === 'foxglove')) {
    const n = 30;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1), t = 0.4 + 0.59 * f;
      const { pos, dir } = along(s.pts, t);
      const angle = i * 2.4;
      const out = V(Math.cos(angle), 0, Math.sin(angle) * 0.75 + 0.5).normalize();
      const size = (0.185 - 0.135 * Math.pow(f, 1.3)) * random.range(0.9, 1.1);
      const hang = out.clone().add(V(0, -0.75 + 0.95 * f, 0));
      const from = pos.clone().addScaledVector(out, 0.012);
      list.push({ matrix: basis(hang, dir, from, size), birth: Math.min(0.86, reaches(s, t) - 0.03), open: 1 - smooth(0.62, 0.95, f), tint: s.hue, stem: s, t, phase: s.phase, flex: s.flex[1] * t });
    }
  }
  const material = plantMaterial({
    attrs: 'attribute float aBirth, aOpen, aTint, aPiece;',
    deform: `
      piece(aPiece);
      float b = smoothstep(aBirth, aBirth + 0.18, grown());
      float v = p.y, th = p.x * 6.28318;
      float lip = smoothstep(0.8, 1.0, v) * aOpen * b;
      float r = 0.09 + 0.20 * smoothstep(0.0, 0.45, v) + 0.05 * v;
      r *= mix(1.0 - 0.75 * smoothstep(0.5, 1.0, v), 1.0, aOpen * b);
      r += lip * (0.13 + 0.045 * cos(th * 5.0));
      float slope = mix(0.35, 0.05, v) + lip * 1.4;
      n = normalize(vec3(cos(th), -slope, sin(th)));
      p = vec3(cos(th) * r, v * mix(0.7, 1.0, b) + lip * 0.10 * sin(th), sin(th) * r) * smoothstep(0.0, 0.7, b) * (1.0 - 0.3 * gWilt) * gKeep;
      gSoft = v * v * b; vP = vec2(th, v); vTint = aTint;`,
    color: `
      vec3 pink = mix(vec3(0.50,0.085,0.33), vec3(0.62,0.22,0.46), vTint);
      diffuseColor.rgb = mix(vec3(0.60,0.50,0.42), pink, smoothstep(0.0, 0.4, vP.y)) * (0.86 + 0.14 * cos(vP.x * 5.0));
      if (!gl_FrontFacing) {
        vec2 q = vec2(vP.x * 3.2, vP.y * 9.0); q.x += 0.5 * mod(floor(q.y), 2.0);
        float spot = 1.0 - smoothstep(0.16, 0.26, length(fract(q) - 0.5));
        diffuseColor.rgb = mix(vec3(0.80,0.62,0.72), vec3(0.20,0.01,0.09), spot * smoothstep(0.35, 0.6, vP.y));
      }`,
    through: 0.95, roughness: 0.5,
  });
  const first = claim(list.length);
  const mesh = instances(g, material, list.map((l) => l.matrix), {
    aPiece: [1, list.map((_, i) => first + i)],
    aBirth: [1, list.map((l) => l.birth)], aOpen: [1, list.map((l) => l.open)], aTint: [1, list.map((l) => l.tint)],
    aPhase: [1, list.map((l) => l.phase)], aFlex: [1, list.map((l) => l.flex)],
  });
  Object.assign(mesh.userData, { list, first });
  return mesh;
}
