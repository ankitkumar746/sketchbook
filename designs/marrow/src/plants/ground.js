import * as THREE from 'three';
import { plantMaterial, instances, basis, claim, V, U, CRUMBLE, ORDER_SPAN } from './shared.js';
import { curlTable } from '../curl.js';
import { noise3 } from '../rng.js';

/** One frond, laid flat: x across, aS along the rachis. The shader bends it with the unroll table. */
function frondGeometry() {
  const P = [], S = [], I = [];
  const quadStrip = (n, at) => {
    const base = P.length / 3;
    for (let i = 0; i <= n; i++) {
      for (const side of [-1, 1]) { const [x, y, z, s] = at(i / n, side); P.push(x, y, z); S.push(s); }
      if (i < n) { const a = base + i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  };
  quadStrip(24, (t, side) => [side * 0.007 * (1.1 - t), 0, 0.004, t]);
  const PAIRS = 25;
  for (let i = 0; i < PAIRS; i++) {
    const s = 0.1 + (0.89 * i) / (PAIRS - 1);
    const reach = 0.25 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.62)), 0.8) + 0.012;
    for (const lr of [-1, 1]) {
      quadStrip(12, (t, side) => {
        const teeth = 0.72 + 0.28 * Math.abs(Math.sin(t * 12 * Math.PI * 0.5));
        const half = 0.0185 * teeth * Math.pow(1 - t, 0.55) * (0.55 + reach * 2);
        return [lr * t * reach, t * reach * 0.42 + side * lr * half, -0.55 * t * t * reach + 0.004, s];
      });
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 1));
  g.setIndex(I);
  return g;
}

export function buildFerns(fronds) {
  const { data, nS, nU } = curlTable();
  const table = new THREE.DataTexture(Uint16Array.from(data, THREE.DataUtils.toHalfFloat), nS, nU, THREE.RGBAFormat, THREE.HalfFloatType);
  table.minFilter = table.magFilter = THREE.LinearFilter;
  table.needsUpdate = true;
  const material = plantMaterial({
    attrs: 'attribute float aS, aTint, aPiece; attribute vec2 aBirth; uniform sampler2D uCurl;',
    deform: `
      piece(aPiece);
      float x = clamp((uStand - aBirth.x) / (aBirth.y - aBirth.x), 0.0, 1.0);
      float u = x * x * (3.0 - 2.0 * x);
      vec4 c = texture2D(uCurl, vec2((aS * ${nS - 1}.0 + 0.5) / ${nS}.0, (u * ${nU - 1}.0 + 0.5) / ${nU}.0));
      float ch = cos(c.z), sh = sin(c.z);
      float spread = smoothstep(-0.02, 0.3, u * 1.32 - aS);
      vec3 T = vec3(0.0, ch, sh), N = vec3(0.0, -sh, ch);
      float px = p.x * spread;
      float across = abs(p.x) * 4.0;
      vec3 q = vec3(px, c.x, c.y) + T * p.y * spread - N * p.z * mix(-1.5, 1.0, spread);
      q.x *= 1.0 - 0.45 * gWilt; // leaflets fold in as it dries
      p = q * smoothstep(0.0, 0.25, x) * mix(0.55, 1.0, u) * gKeep;
      n = normalize(-N + vec3(sign(px) * across * 0.5, 0.0, 0.0));
      gFlex = aFlex * aS; gLimp = 1.0;
      vP = vec2(across, aS); vTint = aTint;`,
    color: `
      diffuseColor.rgb = mix(vec3(0.045,0.13,0.035), vec3(0.17,0.30,0.055), clamp(vP.y * 0.75 + vTint * 0.35, 0.0, 1.0));
      diffuseColor.rgb = mix(vec3(0.16,0.13,0.05), diffuseColor.rgb, smoothstep(0.0, 0.05, vP.x));`,
    through: 0.9, uniforms: { uCurl: { value: table } }, roughness: 0.6,
  });
  const at = (a) => V(...a);
  for (const f of fronds) { // dead, each snaps off where it comes out
    f.pieces = [{ index: claim(1), from: 0, phase: f.phase, hinge: at(f.pos), hingeFlex: 0, middle: at(f.pos).addScaledVector(at(f.dir), f.len * 0.5), flex: f.len * 0.5 }];
  }
  return instances(frondGeometry(), material, fronds.map((f) => basis(at(f.dir), at(f.bend), at(f.pos), f.len)), {
    aPiece: [1, fronds.map((f) => f.pieces[0].index)], aBirth: [2, fronds.flatMap((f) => [f.t0, f.t1])], aTint: [1, fronds.map((f) => f.hue)],
    aPhase: [1, fronds.map((f) => f.phase)], aFlex: [1, fronds.map((f) => f.len)],
  });
}

/** Moss: thousands of tiny tufts. `bin` is Int16 x 8 per tuft, written by tools/build-assets.mjs. */
export function buildMoss(bin, share, random) {
  const P = [], N = [], I = [];
  for (let b = 0; b < 5; b++) {
    const a = b * 2.4, lean = 0.35 + 0.5 * ((b * 0.618) % 1), h = 0.024 + 0.014 * ((b * 0.37) % 1), w = 0.0066;
    const c = Math.cos(a), s = Math.sin(a), k = P.length / 3;
    const spine = (t) => [c * (0.005 + lean * h * t * t), h * t * (1 - 0.2 * t), s * (0.005 + lean * h * t * t)];
    for (const [t, width] of [[0, 0.8], [0.55, 1], [1, 0]]) {
      const [x, y, z] = spine(t);
      for (const side of width ? [-1, 1] : [0]) { P.push(x - s * w * width * side, y, z + c * w * width * side); N.push(c * 0.35, 1, s * 0.35); }
    }
    I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setIndex(I);
  const matrices = [], birth = [], tint = [];
  const n = Math.floor((bin.length / 8) * share);
  for (let i = 0; i < n; i++) {
    const o = i * 8, p = V(bin[o], bin[o + 1], bin[o + 2]).divideScalar(8192);
    const up = V(bin[o + 3], bin[o + 4], bin[o + 5]).normalize();
    matrices.push(basis(up, V(random() - 0.5, random() - 0.5, random() - 0.5), p, (bin[o + 7] / 16384) * 1.15));
    birth.push(bin[o + 6] / 32767);
    tint.push(noise3(p.x * 5, p.y * 5, p.z * 5) * 0.75 + 0.25 * random());
  }
  const sorted = Float32Array.from(birth).sort();
  U.uOrder.value.forEach((_, i, order) => { const at = sorted.findIndex((b) => b > (i / 16) * ORDER_SPAN); order[i] = at < 0 ? 1 : at / n; });
  const material = plantMaterial({
    attrs: `attribute float aBirth, aTint;${CRUMBLE}`,
    deform: `
      float g = smoothstep(aBirth, aBirth + 0.18, uStand) * (1.0 - crumbled(clamp(orderOf(aBirth) + 0.2 * (fract(aTint * 91.0) - 0.5), 0.0, 1.0)));
      float spot = 0.55 * fract(aTint * 5.3); // moss dies in patches
      gWilt = smoothstep(spot, spot + 0.4, uDecay);
      p *= g * (1.0 - 0.4 * gWilt);
      vP = vec2(0.0, position.y / 0.036); vTint = aTint;`,
    color: 'diffuseColor.rgb = mix(mix(vec3(0.030,0.055,0.012), vec3(0.055,0.085,0.018), vTint), mix(vec3(0.10,0.17,0.035), vec3(0.30,0.33,0.06), vTint), vP.y);',
    through: 0.4, roughness: 0.9, sameNormal: true,
  });
  return instances(g, material, matrices, {
    aBirth: [1, birth], aTint: [1, tint], aPhase: [1, birth.map(() => -1)], aFlex: [1, birth.map(() => 0.34)],
  }, { cast: false });
}
