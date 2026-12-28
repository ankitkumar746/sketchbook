import { GLSL } from './harmonics.js';

const HEAD = '#version 300 es\nprecision highp float; precision highp sampler2D; precision highp sampler3D;\nprecision highp int;\n';
const RANDOM = `
uvec3 scramble(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 random3(ivec3 p) { return vec3(scramble(uvec3(p)) >> 8u) / 16777216.0; }
`;
/** The camera of view.js. Lengths are in spans, from the focus. */
const CAMERA = `
uniform vec3 uEye, uRight, uUp, uAhead; uniform vec2 uLens, uShift;
vec3 sight(vec2 at) { at = at * 2.0 - 1.0 - uShift; return normalize(uAhead + uRight * at.x * uLens.x + uUp * at.y * uLens.y); }
vec4 seen(vec3 p, out float deep) { vec3 v = p - uEye; deep = dot(v, uAhead); return vec4(vec2(dot(v, uRight), dot(v, uUp)) / uLens + uShift * deep, 0.0, deep); }
`;
export const FULLSCREEN = `${HEAD}
out vec2 uv;
void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`;

/** Background and electron cloud. uSums holds, for a line of sight that passes the nucleus at distance b, the light gathered from the
 *  nearest point up to a distance b cosh(u): so the whole cloud costs a few look-ups, however many electrons it has. */
export const CLOUD = `${HEAD}${CAMERA}
in vec2 uv; out vec4 color; uniform sampler2D uSums; uniform vec3 uCentre; uniform float uLog, uCut, uCloud; uniform vec4 uTable; // start, length, u's length, one step of u
vec3 sum(float x, float b, float s) { float u = asinh(abs(s) / b); return sign(s) * texture(uSums, vec2(x, clamp(u / uTable.z, 0.0, 1.0) * (1.0 - uTable.w) + 0.5 * uTable.w)).rgb; }
float place(float r) { return (log(r) + uLog - uTable.x) / uTable.y; }
void main() {
  vec2 e = uv - 0.5 - uShift * 0.5; vec3 c = mix(vec3(0.0004, 0.0052, 0.0090), vec3(0.0010, 0.0185, 0.0270), exp(-dot(e, e) * 5.0));
  if (uCloud > 0.0) {
    vec3 d = sight(uv), m = uEye - uCentre; float near = -dot(m, d); vec3 low = m + d * near; float b = max(length(low), 1e-5), x = place(b); // s: distance along the line, from the nearest point
    vec3 all = sum(x, b, 1e6) - sum(x, b, -near), light = all;
    if (uCut > 0.0) { // an eighth is lifted out: x, y and z all positive
      vec3 t = -low / d; vec3 go = step(0.0, d), a = mix(vec3(-1e6), t, go), z = mix(t, vec3(1e6), go);
      float from = max(max(a.x, max(a.y, a.z)), -near), to = min(z.x, min(z.y, z.z));
      if (to > from) {
        light = sum(x, b, from) - sum(x, b, -near);
        if (to < 1e5) { // the cut faces: what is there, and a little of what lies behind
          vec3 p = low + d * to; float r = max(length(p), 1e-5), side = z.x == to ? 1.0 : z.y == to ? 0.80 : 0.62; vec3 g = texture(uSums, vec2(place(r), uTable.w * 2.5)).rgb / (uTable.w * uTable.z * 2.0 / (1.0 - uTable.w));
          float most = max(g.r, max(g.g, g.b)), rim = exp(-min(length(p.xy), min(length(p.yz), length(p.zx))) * 90.0) * 0.5; light += side * 2.1 * g * (most / (most + 0.25)) * (1.0 + rim) + (sum(x, b, 1e6) - sum(x, b, to)) * 0.35;
        } else light += sum(x, b, 1e6) - sum(x, b, to);
        light = mix(all, light, uCut);
      }
    }
    light = max(light, 0.0) * uCloud; float most = max(light.r, max(light.g, light.b)); c += light * (0.25 + most / (most + 0.12)) / (1.0 + 1.5 * most); // bright places keep their colour
  }
  color = vec4(c, 1.0);
}`;

/** One dot is one place where an electron could be found. */
export const DOTS = `${HEAD}${CAMERA}
layout(location = 0) in vec4 aPlace; layout(location = 1) in vec2 aKind; uniform vec3 uCentre, uShells[20]; uniform float uLog, uCut, uPixels, uGrow, uSigned; out vec3 light;
void main() {
  float r = exp(aPlace.w - uLog), deep; vec3 at = aPlace.xyz * r; gl_Position = seen(uCentre + at, deep);
  float inside = step(0.0, min(at.x, min(at.y, at.z))), size = uPixels * 0.0034 * 4.0 / max(deep, 0.1);
  light = uSigned > 0.5 ? (aKind.y > 0.0 ? uShells[0] : uShells[1]) : uShells[int(aKind.x)];
  light *= (1.0 - uCut * inside) * smoothstep(0.3, 1.6, deep) * smoothstep(3.0, 0.8, r) * min(size * size / 2.6, 1.0) * uGrow * min(1.0, 0.06 + r * r * 9.0); // near the nucleus they pile up
  gl_PointSize = clamp(size, 1.6, 5.0); if (dot(light, vec3(1)) < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const DOT = `${HEAD}
in vec3 light; out vec4 color;
void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; color = vec4(light * max(1.0 - dot(p, p), 0.0), 0.0); }`;

/** The surface of one orbital: |wave| = uLevel. Two colours for the two signs of the wave. */
export const ORBITAL = `${HEAD}${CAMERA}
in vec2 uv; out vec4 color; uniform sampler2D uRadial; uniform vec3 uCentre, uPlus, uMinus; uniform vec4 uTable; uniform float uLog, uReach, uLevel, uShow; uniform float uKind;
${GLSL}
float wave(vec3 p) { float r = max(length(p), 1e-6); return texture(uRadial, vec2((log(r) + uLog - uTable.x) / uTable.y, 0.5)).r * harmonic(int(uKind), p / r) / uLevel; }
void main() {
  color = vec4(0); vec3 d = sight(uv), m = uEye - uCentre; float near = -dot(m, d); vec3 low = m + d * near; float b = length(low); if (b > uReach) return;
  float half_ = sqrt(uReach * uReach - b * b), from = max(-half_, 0.02 - near); if (from >= half_) return;
  // Steps are short near the nucleus, where the wave changes fastest.
  float k = max(b, 0.06 * uReach), u0 = asinh(from / k), u1 = asinh(half_ / k); const int N = 72; float s0 = from, f0 = wave(low + d * from); vec3 light = vec3(0); float through = 1.0;
  for (int i = 1; i <= N; i++) {
    float s = k * sinh(mix(u0, u1, float(i) / float(N))), f = wave(low + d * s), a = abs(f0) - 1.0, z = abs(f) - 1.0;
    if (a * z < 0.0) {
      float lo = s0, hi = s, fl = a; for (int j = 0; j < 4; j++) { float mid = 0.5 * (lo + hi), v = abs(wave(low + d * mid)) - 1.0; if (v * fl > 0.0) lo = mid; else hi = mid; }
      vec3 p = low + d * 0.5 * (lo + hi); float h = 0.004 * max(length(p), 0.05 * uReach);
      vec3 n = normalize(vec3(abs(wave(p + vec3(h, 0, 0))) - abs(wave(p - vec3(h, 0, 0))), abs(wave(p + vec3(0, h, 0))) - abs(wave(p - vec3(0, h, 0))), abs(wave(p + vec3(0, 0, h))) - abs(wave(p - vec3(0, 0, h)))) + 1e-9);
      float face = abs(dot(n, d)), rim = pow(1.0 - face, 2.2), key = max(dot(-n, normalize(uUp * 0.8 + uRight * 0.3 - uAhead * 0.5)), 0.0); vec3 tone = (a < 0.0 ? f0 : f) > 0.0 ? uPlus : uMinus;
      float cover = mix(0.24, 0.82, rim); light += through * cover * (tone * (0.16 + 1.5 * rim + 0.30 * key) + vec3(0.7, 0.95, 1.0) * pow(key, 24.0) * 0.4); through *= 1.0 - cover; if (through < 0.03) break;
    }
    s0 = s; f0 = f;
  }
  color = vec4(light, 1.0 - through) * uShow;
}`;

/** Protons and neutrons: see-through balls, far ones first. */
export const BALLS = `${HEAD}${CAMERA}
layout(location = 0) in vec4 aBall; layout(location = 1) in vec4 aTone; out vec2 at; flat out vec4 tone; flat out float haze;
void main() {
  at = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * 1.12; float deep; gl_Position = seen(aBall.xyz, deep); float away = length(aBall.xyz - uEye), r = aBall.w * away / sqrt(max(away * away - aBall.w * aBall.w, 1e-3));
  gl_Position.xy += at * r / uLens; tone = aTone; haze = deep; if (deep < 0.05 || aTone.a < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const BALL = `${HEAD}
in vec2 at; flat in vec4 tone; flat in float haze; out vec4 color; uniform float uDepth;
void main() {
  float q = dot(at, at), edge = fwidth(sqrt(q)) + 0.002; vec3 n = vec3(at, sqrt(max(1.0 - q, 0.0)));
  float in_ = 1.0 - smoothstep(1.0 - edge * 1.5, 1.0, sqrt(q)), rim = pow(1.0 - n.z, 2.6), key = max(dot(n, normalize(vec3(0.35, 0.75, 0.55))), 0.0), core = exp(-q * 3.0);
  vec3 c = tone.rgb * (0.10 + 0.34 * key + 1.15 * rim + 0.30 * core) + vec3(0.8, 0.95, 1.0) * pow(key, 40.0) * 0.45;
  float dark = exp(-max(haze - uDepth, 0.0) * 0.55), glow = exp(-max(sqrt(q) - 1.0, 0.0) * 30.0) * (1.0 - in_) * 0.10, cover = in_ * mix(0.72, 0.95, rim);
  color = vec4((c * cover + tone.rgb * glow) * dark, cover) * tone.a;
}`;

/** Points without a size: the nucleus from afar, quarks, short-lived pairs. Drawn equally large at every zoom. */
export const MARKS = `${HEAD}${CAMERA}
layout(location = 0) in vec4 aPoint; layout(location = 1) in vec4 aTone; uniform float uPixels; out vec2 at; flat out vec4 tone;
void main() { at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; float deep; gl_Position = seen(aPoint.xyz, deep); gl_Position.xy += at * aPoint.w * 2.0 / vec2(uPixels * uLens.x / uLens.y, uPixels) * deep; tone = aTone; if (deep < 0.05) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`;
export const MARK = `${HEAD}
in vec2 at; flat in vec4 tone; out vec4 color;
void main() { float q = length(at); if (q > 1.0) discard; float fall = 1.0 - q; color = vec4((tone.rgb * (0.55 * fall * fall * fall + 1.3 * smoothstep(0.20, 0.10, q)) + vec3(1.0) * smoothstep(0.11, 0.05, q)) * tone.a, 0.0); }`;

/** Inside a proton or neutron: the gluon field as moving threads, thicker towards the middle; the closer one looks, the finer the threads. */
export const FIELD = `${HEAD}${CAMERA}
in vec2 uv; out vec4 color; uniform sampler3D uNoise; uniform vec3 uCentre, uQuark0, uQuark1, uQuark2, uTone; uniform float uRadius, uSpan, uTime, uShow, uField;
float threads(vec3 p, float seed) { vec4 n = texture(uNoise, p + vec3(seed, seed * 0.7, -seed)); return pow(clamp(1.0 - abs(n.r * 2.0 - 1.0) * 2.6, 0.0, 1.0), 2.0) * (0.4 + 1.2 * n.g); }
float line(vec3 m, vec3 d, vec3 a, vec3 b) { // how near the line of sight comes to the piece from a to b
  vec3 v = b - a, w = m - a; float B = dot(d, v), C = dot(v, v), D = dot(d, w), E = dot(v, w), q = C - B * B; float t = clamp(q > 1e-9 ? (E - B * D) / q : 0.0, 0.0, 1.0); vec3 p = a + v * t; return length(cross(p - m, d)); }
void main() {
  vec3 d = sight(uv), m = uEye - uCentre; float near = -dot(m, d); vec3 low = m + d * near; float b2 = dot(low, low), R = uRadius * 1.25; color = vec4(0); if (b2 > R * R) return;
  float half_ = sqrt(R * R - b2), from = max(-half_, 1.6 - near), to = min(half_, 6.4 - near); if (to <= from) return; // no deeper than the neighbourhood of what one looks at
  float level = log2(1.2 / uSpan), k = floor(level), w = fract(level), f = exp2(k) * 0.30, sum_ = 0.0; const int N = 26; float step_ = (to - from) / float(N), shake = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  for (int i = 0; i < N; i++) {
    float s = from + (float(i) + 0.5 + 0.7 * (shake - 0.5)) * step_, edge = smoothstep(2.4, 1.2, abs(s + near - 4.0)); vec3 p = (low + d * s) * uSpan; float r = length(p), dens = exp(-r * 3.3) * smoothstep(1.05, 0.75, r);
    sum_ += dens * mix(1.0, edge, smoothstep(1.2, 3.0, uRadius)) * mix(threads(p * f, uTime * 0.012), threads(p * f * 2.0, uTime * 0.017), w) ;
  }
  float whole = sum_ * step_ * uField / min(uRadius, 3.2);
  whole *= mix(2.4, 0.75, smoothstep(1.0, 6.0, uRadius)); whole = whole * whole * 3.2 / (1.0 + whole * 2.4); vec3 c = mix(vec3(0.05, 0.42, 0.50), mix(uTone, vec3(0.6, 0.9, 1.0), 0.45), smoothstep(0.05, 0.6, whole)) * whole;
  float tube = 0.0, width = 0.10 / uSpan; tube += exp(-pow(line(m, d, uQuark0, uCentre * 0.0) / width, 2.0)); tube += exp(-pow(line(m, d, uQuark1, uCentre * 0.0) / width, 2.0)); tube += exp(-pow(line(m, d, uQuark2, uCentre * 0.0) / width, 2.0));
  c += vec3(0.95, 0.75, 0.45) * tube * 0.055 * uField * smoothstep(0.05, 0.3, uSpan);
  float edge = sqrt(b2) / uRadius, skin = 0.24 * exp(-pow((edge - 1.0) / 0.012, 2.0)) + 0.10 * pow(clamp(edge, 0.0, 1.0), 7.0) * smoothstep(1.015, 0.985, edge) + 0.03 * exp(-max(edge - 1.0, 0.0) * 22.0); c += uTone * skin * smoothstep(0.15, 0.6, uSpan);
  color = vec4(c * uShow, 0.0);
}`;
export const COPY = `${HEAD}
in vec2 uv; out vec4 color; uniform sampler2D uFrom; void main() { color = vec4(texture(uFrom, uv).rgb, 0.0); }`;

/** Noise that repeats: r and g soft clouds. */
export const NOISE = `${HEAD}${RANDOM}
in vec2 uv; out vec4 color; uniform float uDepth;
float wave(vec3 p, int n, int seed) {
  p = p * float(n) + random3(ivec3(seed, 5, n)) * float(n); ivec3 i = ivec3(floor(p)); vec3 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); float v = 0.0;
  for (int k = 0; k < 8; k++) { ivec3 c = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 g = random3((i + c) % n + seed) * 2.0 - 1.0, w = mix(1.0 - u, u, vec3(c)); v += w.x * w.y * w.z * dot(g, f - vec3(c)); }
  return v;
}
void main() { vec3 p = vec3(uv, uDepth); color = vec4(0.5 + 0.9 * (wave(p, 4, 1) + 0.45 * wave(p, 9, 2) + 0.2 * wave(p, 19, 3)), 0.5 + 0.9 * wave(p, 5, 4), 0.0, 1.0); }`;

export const SHRINK = `${HEAD}
in vec2 uv; out vec4 color; uniform sampler2D uFrom; uniform vec2 uTexel;
vec3 at(vec2 o) { return min(texture(uFrom, uv + o * uTexel).rgb, 20.0); }
void main() {
  color = vec4(at(vec2(0)) * 0.125 + (at(vec2(-2, -2)) + at(vec2(2, -2)) + at(vec2(-2, 2)) + at(vec2(2, 2))) * 0.03125
    + (at(vec2(-2, 0)) + at(vec2(2, 0)) + at(vec2(0, -2)) + at(vec2(0, 2))) * 0.0625 + (at(vec2(-1, -1)) + at(vec2(1, -1)) + at(vec2(-1, 1)) + at(vec2(1, 1))) * 0.125, 1.0);
}`;
export const SPREAD = `${HEAD}
in vec2 uv; out vec4 color; uniform sampler2D uFrom; uniform vec2 uTexel; uniform float uShare;
vec3 at(float x, float y) { return texture(uFrom, uv + vec2(x, y) * uTexel).rgb; }
void main() { color = vec4((at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.) + 2.0 * (at(0., -1.) + at(0., 1.) + at(-1., 0.) + at(1., 0.)) + 4.0 * at(0., 0.)) / 16.0, uShare); }`;
export const DEVELOP = `${HEAD}${RANDOM}
in vec2 uv; out vec4 color; uniform sampler2D uImage, uHalo;
void main() {
  vec2 e = uv - 0.5; vec3 c = mix(texture(uImage, uv).rgb, texture(uHalo, uv).rgb, 0.22) * 1.45; c *= 1.0 - 0.6 * dot(e, e);
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);               // film curve (Narkowicz)
  c = mix(12.92 * c, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (random3(ivec3(gl_FragCoord.xy, 3)) + random3(ivec3(gl_FragCoord.yx, 10)) - 1.0) * 0.009; // hides the steps between shades
  color = vec4(c, 1.0);
}`;
