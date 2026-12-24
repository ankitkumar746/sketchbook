import * as THREE from 'three';
import { reachedAt } from '../timeline.js';
import { Sway } from '../sway.js';
import { DROOP } from '../cycle.js';

// One set of uniforms drives every plant. uGrow is scroll progress.
export const sway = new Sway();
export const U = {
  uLag: { value: sway.lag }, uPoke: { value: sway.poke }, uPokeAt: { value: sway.pokeAt }, uPokeFlex: { value: sway.pokeFlex }, uPokeTip: { value: sway.pokeTip },
  uGrow: { value: 0 },
  uDecay: { value: 0 }, // 0 alive, 1 dead; see cycle.js
  uStub: { value: 0 }, // growth of the stubs left in the holes
  uStand: { value: 0 }, uBare: { value: 0 }, // growth of what crumbles or falls instead of receding, and how much of that has gone; see cycle.js
  uOrder: { value: new Float32Array(17) }, // what share of the moss grows before each moment; filled in by ground.js
  uDown: { value: new THREE.Vector3(0, -1, 0) }, // gravity in the skull's own space
  uTime: { value: 0 },
  uPieces: { value: null }, // what every petal and leaf is doing; written by shed.js
  uTrans: { value: 1 }, // light coming through petals and leaves
};

// Everything that can drop has a number (petals, leaves, ferns, lengths of stem), and 4 texels in uPieces: (size left, loose, wilt when it let go), then a matrix.
export const PER_ROW = 64;
let claimed = 0;
export const claim = (n) => (claimed += n) - n;

// Moss that grew last crumbles first. `order` spreads that evenly over the area, so it goes at a steady pace.
export const ORDER_SPAN = 0.8;
export const CRUMBLE = /* glsl */ `
uniform float uBare, uOrder[17];
float orderOf(float birth){ float x = clamp(birth / ${ORDER_SPAN}, 0.0, 0.999) * 16.0; int i = int(x); return 1.0 - mix(uOrder[i], uOrder[i + 1], fract(x)); }
float crumbled(float order){ return smoothstep(order * 0.74, order * 0.74 + 0.26, uBare); }
`;

// The same formulas as onset() and wilt() in cycle.js.
const WILT = /* glsl */ `
float onset(float phase){ return fract(abs(phase) * 3.7) * 0.3; }
float wiltOf(float phase){ float a = onset(phase); return smoothstep(a, a + 0.4, uDecay); }
`;
const HEAD = /* glsl */ `
#include <common>
uniform float uGrow, uStand, uTime, uDecay; uniform vec3 uDown, uLag[4], uPoke[4], uPokeTip[4]; uniform vec4 uPokeAt[4]; uniform float uPokeFlex[4];
attribute float aPhase, aFlex;
varying vec2 vP; varying float vTint; varying float vShade; varying float vWilt;
${WILT}
float gWilt; // how dead this plant is
float gFlex;
float gSoft = 0.0; // 0 where a petal is attached, 1 at its edge
uniform highp sampler2D uPieces;
float gKeep = 1.0, gLoose = 0.0; mat4 gMove;
float grown(){ return aPhase < 0.0 ? uGrow : uStand; } // what clings to the bone recedes, the rest stands until it falls
void piece(float number){
  int i = int(number + 0.5); ivec2 at = ivec2(i % ${PER_ROW} * 4, i / ${PER_ROW});
  vec4 s = texelFetch(uPieces, at, 0);
  gKeep = s.x; gLoose = s.y;
  if (gLoose < 0.5) return;
  gWilt = s.z; // keeps the look it had when it let go
  gMove = transpose(mat4(texelFetch(uPieces, at + ivec2(1, 0), 0), texelFetch(uPieces, at + ivec2(2, 0), 0), texelFetch(uPieces, at + ivec2(3, 0), 0), vec4(0.0, 0.0, 0.0, 1.0)));
}
float gLimp = 0.0; // 1 for things that bend along their length instead of tilting as one piece
float ramp(float a, float b, float x){ return smoothstep(a, b, x); }
vec3 sway(float phase, float flex){
  float a = uTime * 0.8 + phase * 0.35;
  vec3 d = vec3(sin(a) + 0.35 * sin(a * 2.7 + phase), 0.3 * sin(a * 1.6 + phase), cos(a * 0.83) + 0.3 * sin(a * 2.1));
  return d * min(flex * flex, 1.4) * 0.028;
}
// How far a point gives way to turning (uLag) and touching (uPoke). Roots stay put, tips move most.
vec3 give(vec3 at, float phase, float flex){
  vec3 d = cross(uLag[int(mod(floor(abs(phase) * 7.0), 4.0))], at) * min(flex * flex, 1.1);
  d += uDown * wiltOf(phase) * ${DROOP.toFixed(2)} * flex * flex / (flex * flex + 0.25);
  for (int i = 0; i < 4; i++) {
    // only the touched stem moves, bending from its root like a rod; things on the bone only near the finger
    vec3 r = at - uPokeAt[i].xyz;
    float x = min(flex / uPokeFlex[i], 1.15);
    d += (1.0 - gLoose) * uPoke[i] * step(abs(phase - uPokeAt[i].w), 0.00004) * (phase < 0.0 ? exp(-dot(r, r) * 60.0) : x * x);
  }
  return d;
}
`;
const PROJECT = /* glsl */ `
vec4 localPos = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  localPos = instanceMatrix * localPos;
  vec3 root = mix(instanceMatrix[3].xyz, localPos.xyz, gLimp);
#else
  vec3 root = localPos.xyz;
#endif
vec3 bent = give(root, aPhase, gFlex);
#ifdef USE_INSTANCING
  vec3 tilt = cross(normalize(root), bent) * 1.5;
  vec3 fold = vec3(0.0); // petals under the finger give way more than the head does
  for (int i = 0; i < 4; i++) { vec3 r = localPos.xyz - uPokeTip[i]; fold += (1.0 - gLoose) * uPoke[i] * step(abs(aPhase - uPokeAt[i].w), 0.00004) * exp(-dot(r, r) * 45.0); }
  // soft edges trail behind the middle
  localPos.xyz += cross(tilt * (1.0 + 0.7 * gSoft) / (1.0 + 0.6 * length(tilt)), localPos.xyz - root) + fold * gSoft * 1.1;
#endif
// a negative phase marks what clings to the bone: it may tilt, but not slide
localPos.xyz += sway(aPhase, gFlex) + (bent - normalize(root) * dot(bent, bent) * 0.6) * step(0.0, aPhase);
vec4 mvPosition = gLoose > 0.5 ? viewMatrix * gMove * localPos : modelViewMatrix * localPos;
gl_Position = projectionMatrix * mvPosition;
`;
const WORLD = /* glsl */ `
#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
  vec4 worldPosition = gLoose > 0.5 ? gMove * localPos : modelMatrix * localPos;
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

// Dying: first the colour yellows and dulls, then it goes brown and dry.
const DEAD = /* glsl */ `
if (vWilt > 0.0) {
  float grey = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
  vec3 faded = mix(diffuseColor.rgb, grey * vec3(1.55, 1.15, 0.4), 0.65);
  vec3 dry = mix(vec3(0.060, 0.034, 0.016), vec3(0.34, 0.215, 0.10), smoothstep(0.0, 0.45, grey));
  diffuseColor.rgb = mix(mix(diffuseColor.rgb, faded, smoothstep(0.0, 0.5, vWilt)), dry, smoothstep(0.3, 1.0, vWilt) * 0.92);
}`;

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
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', 'gFlex = aFlex; gWilt = wiltOf(aPhase); vec3 transformed = position; vec3 dN = vec3(0.0,1.0,0.0); deform(transformed, dN); vWilt = gWilt;');
    } else {
      shader.vertexShader = shader.vertexShader
        .replace('#include <beginnormal_vertex>', 'gFlex = aFlex; gWilt = wiltOf(aPhase); vTint = 0.0; vP = vec2(0.0); vec3 dP = position; vec3 objectNormal = normal; deform(dP, objectNormal); vWilt = gWilt; vShade = mix(0.3, 1.0, smoothstep(0.02, 0.34, gFlex));')
        .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
          #ifdef USE_INSTANCING
            if (gLoose > 0.5) transformedNormal = mat3(viewMatrix) * mat3(gMove) * mat3(instanceMatrix) * objectNormal;
          #else
            if (gLoose > 0.5) transformedNormal = mat3(viewMatrix) * mat3(gMove) * objectNormal;
          #endif`)
        .replace('#include <begin_vertex>', 'vec3 transformed = dP;')
        .replace('#include <worldpos_vertex>', WORLD);
    }
  };
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.62, ...params });
  material.onBeforeCompile = (shader) => {
    vertex(shader, false);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTrans; varying vec2 vP; varying float vTint; varying float vShade; varying float vWilt;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ ${color} }\n${DEAD}\ndiffuseColor.rgb *= mix(0.45, 1.0, vShade);`)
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
