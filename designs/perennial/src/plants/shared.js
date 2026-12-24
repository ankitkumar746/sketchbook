import * as THREE from 'three';
import { reachedAt } from '../timeline.js';

// One set of uniforms drives every plant. uGrow is scroll progress.
export const U = {
  uGrow: { value: 0 },
  uTime: { value: 0 },
  uTrans: { value: 1 }, // light coming through petals and leaves
};

const HEAD = /* glsl */ `
#include <common>
uniform float uGrow, uTime;
attribute float aPhase, aFlex;
varying vec2 vP; varying float vTint; varying float vShade;
float gFlex;
float ramp(float a, float b, float x){ return smoothstep(a, b, x); }
vec3 sway(float phase, float flex){
  float a = uTime * 0.8 + phase * 0.35;
  vec3 d = vec3(sin(a) + 0.35 * sin(a * 2.7 + phase), 0.3 * sin(a * 1.6 + phase), cos(a * 0.83) + 0.3 * sin(a * 2.1));
  return d * min(flex * flex, 1.4) * 0.028;
}
`;
const PROJECT = /* glsl */ `
vec4 localPos = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  localPos = instanceMatrix * localPos;
#endif
localPos.xyz += sway(aPhase, gFlex);
vec4 mvPosition = modelViewMatrix * localPos;
gl_Position = projectionMatrix * mvPosition;
`;
const WORLD = /* glsl */ `
#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
  vec4 worldPosition = modelMatrix * localPos;
#endif
`;
const THROUGH = /* glsl */ `
#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
    reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[ i ].color * saturate( dot( - normal, directionalLights[ i ].direction ) ) * uTrans * THROUGH * vShade * RECIPROCAL_PI;
  }
  #pragma unroll_loop_end
#endif
`;

let serial = 0;
/**
 * Patches a standard material, and builds a matching shadow material, so that both
 * run the same `deform(inout vec3 p, inout vec3 n)`.
 */
export function plantMaterial({ attrs = '', deform, color = '', through = 0.5, sameNormal = false, uniforms = {}, ...params }) {
  const key = `plant${serial++}`;
  const vertex = (shader, depth) => {
    Object.assign(shader.uniforms, U, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `${HEAD}${attrs}\nvoid deform(inout vec3 p, inout vec3 n){ ${deform} }`)
      .replace('#include <project_vertex>', PROJECT);
    if (depth) {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', 'gFlex = aFlex; vec3 transformed = position; vec3 dN = vec3(0.0,1.0,0.0); deform(transformed, dN);');
    } else {
      shader.vertexShader = shader.vertexShader
        .replace('#include <beginnormal_vertex>', 'gFlex = aFlex; vTint = 0.0; vP = vec2(0.0); vec3 dP = position; vec3 objectNormal = normal; deform(dP, objectNormal); vShade = mix(0.3, 1.0, smoothstep(0.02, 0.34, gFlex));')
        .replace('#include <begin_vertex>', 'vec3 transformed = dP;')
        .replace('#include <worldpos_vertex>', WORLD);
    }
  };
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.62, ...params });
  material.onBeforeCompile = (shader) => {
    vertex(shader, false);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTrans; varying vec2 vP; varying float vTint; varying float vShade;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ ${color} }\ndiffuseColor.rgb *= mix(0.45, 1.0, vShade);`)
      .replace('#include <lights_fragment_end>', THROUGH.replace('THROUGH', through.toFixed(3)));
  };
  if (sameNormal) {
    // tiny blades: light both sides alike, or half of them turn black
    const patch = material.onBeforeCompile;
    material.onBeforeCompile = (s) => { patch(s); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;'); };
  }
  material.customProgramCacheKey = () => key;
  const shadow = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  shadow.onBeforeCompile = (shader) => vertex(shader, true);
  shadow.customProgramCacheKey = () => `${key}d`;
  material.userData.shadow = shadow;
  return material;
}

export function finish(mesh, { cast = true } = {}) {
  mesh.frustumCulled = false; // shaders move vertices, so CPU bounds are wrong
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  mesh.customDepthMaterial = mesh.material.userData.shadow;
  return mesh;
}

/** An instanced mesh plus per-instance attributes given as { name: [itemSize, flatArray] }. */
export function instances(geometry, material, matrices, attributes, options) {
  const g = geometry.clone();
  for (const [name, [size, values]] of Object.entries(attributes)) {
    g.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(values), size));
  }
  const mesh = new THREE.InstancedMesh(g, material, matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  return finish(mesh, options);
}

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const unflatten = (a) => {
  const out = [];
  for (let i = 0; i < a.length; i += 3) out.push(V(a[i], a[i + 1], a[i + 2]));
  return out;
};
/** Matrix whose Y axis is `y` and whose Z axis is as close as possible to `z`. */
export function basis(y, z, position, scale) {
  const Y = y.clone().normalize();
  const X = V().crossVectors(Y, z);
  if (X.lengthSq() < 1e-6) X.crossVectors(Y, V(0.31, 0.2, 0.93));
  X.normalize();
  const Z = V().crossVectors(X, Y);
  return new THREE.Matrix4().makeBasis(X, Y, Z).scale(V(scale, scale, scale)).setPosition(position);
}
/** Position and direction at t (0..1) on an evenly spaced polyline. */
export function along(pts, t, pos = V(), dir = V()) {
  const f = Math.min(pts.length - 1.0001, Math.max(0, t * (pts.length - 1)));
  const i = Math.floor(f);
  pos.lerpVectors(pts[i], pts[i + 1], f - i);
  dir.subVectors(pts[i + 1], pts[i]).normalize();
  return { pos, dir };
}
export const reaches = (stem, t) => reachedAt(t, stem.t0, stem.t1);
