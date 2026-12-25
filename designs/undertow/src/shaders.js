import { STEP, STEPS, lightRing } from './kerr.js';
import { COOLEST, HOTTEST, SIZE } from './light.js';

export const SPIN = 0.6;               // as in the film; the story would need almost 1
export const INNER = 4.1, OUTER = 24;  // the gas, in units of the hole's mass; the closest stable orbit is at 3.83
const f = (x) => { const s = String(x); return /[.e]/.test(s) ? s : s + '.0'; };

const HEAD = '#version 300 es\nprecision highp float; precision highp sampler2D;\nprecision highp int;\n';
export const FULLSCREEN = `${HEAD}
out vec2 uv;
void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`;

const RANDOM = `
uvec3 scramble(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 random3(ivec3 p) { return vec3(scramble(uvec3(p)) >> 8u) / 16777216.0; }
`;

/** Streaks in the gas, drawn once at the start. Across: round the hole. Up: from the inner to the outer edge. */
export const STREAKS = `${HEAD}${RANDOM}
in vec2 uv; out vec4 color;
float noise(vec2 p, int around, int seed) {
  ivec2 i = ivec2(floor(p)); vec2 t = fract(p), s = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  float v[4];
  for (int k = 0; k < 4; k++) {
    ivec2 c = ivec2(k & 1, k >> 1), n = i + c;
    float a = 6.2831853 * random3(ivec3((n.x % around + around) % around, n.y, seed)).x;
    v[k] = dot(vec2(cos(a), sin(a)), t - vec2(c));
  }
  return 1.5 * mix(mix(v[0], v[1], s.x), mix(v[2], v[3], s.x), s.y);
}
float layers(vec2 f, int n, float fade, int seed) {
  float sum = 0.0, w = 1.0, all = 0.0;
  for (int i = 0; i < n; i++) { sum += w * noise(uv * f, int(f.x), seed + i); all += w * w; w *= fade; f *= 2.0; }
  return 0.5 + 0.5 * sum / sqrt(all);
}
void main() {
  color = vec4(
    layers(vec2(6, 7), 6, 0.62, 10),    // clouds
    layers(vec2(9, 40), 4, 0.8, 20),  // threads
    layers(vec2(36, 230), 2, 0.9, 30), // hair
    layers(vec2(3, 14), 4, 0.65, 40));  // lanes
}`;

const TRACE = `
const float A = ${f(SPIN)}, INSIDE = ${f(1 / lightRing(SPIN, -1))};
uniform vec4 uAt;    // camera: r, sin(theta), cos(theta), azimuth
uniform vec4 uPlace; // rho, delta, alpha, omega there
uniform float uPomega;

vec4 force(vec4 y, float k2, float k3, float l) {
  float s = 2.0 * A * A * y.y * y.y;
  return vec4(((A * A - l) + (3.0 * k2 - k3 * y.x) * y.x) * y.x, -(l - A * A + s) * y.y, -(l + s) * y.zw);
}
float dragging(float u, float b) { return -A * u * (2.0 - A * b * u) / (1.0 - 2.0 * u + A * A * u * u); }
vec4 along(vec4 y0, vec4 v0, vec4 y1, vec4 v1, float h, float t) { return y0 + t * (h * v0 + t * (3.0 * (y1 - y0) - h * (2.0 * v0 + v1) + t * (2.0 * (y0 - y1) + h * (v0 + v1)))); }
float zero(float y0, float v0, float y1, float v1, float h) {
  float t = y0 / (y0 - y1);
  float c2 = 3.0 * (y1 - y0) - h * (2.0 * v0 + v1), c3 = 2.0 * (y0 - y1) + h * (v0 + v1), c1 = h * v0;
  for (int i = 0; i < 3; i++) t -= (y0 + t * (c1 + t * (c2 + t * c3))) / (c1 + t * (2.0 * c2 + t * 3.0 * c3));
  return clamp(t, 0.0, 1.0);
}

struct Path { vec4 y, v; float turn; };
Path advance(vec4 y, vec4 v, float turn, float h, float b, float k2, float k3, float l) { // one step, as in kerr.js
  vec4 a1 = force(y, k2, k3, l), mid = y + 0.5 * h * v + 0.125 * h * h * a1, a2 = force(mid, k2, k3, l), a3 = force(y + h * v + 0.5 * h * h * a2, k2, k3, l);
  vec4 y1 = y + h * v + h * h / 6.0 * (a1 + 2.0 * a2);
  return Path(y1, v + h / 6.0 * (a1 + 4.0 * a2 + a3), turn + h / 6.0 * (dragging(y.x, b) + 4.0 * dragging(mid.x, b) + dragging(y1.x, b)));
}

struct Ray { float b, q, energy; int hits; vec3 r, phi; bool free; vec3 sky; };
// See kerr.js. look: outwards, away from the north pole, along the spin.
Ray trace(vec3 look) {
  Ray ray; ray.hits = 0; ray.r = vec3(1e3); ray.phi = vec3(0); ray.free = false; ray.sky = vec3(0, 0, 1);
  float s = uAt.y, c = uAt.z, e = 1.0 / (uPlace.z - uPlace.w * uPomega * look.z);
  float b = -e * uPomega * look.z, pt = -e * uPlace.x * look.y, q = pt * pt + c * c * (b * b / (s * s) - A * A);
  ray.b = b; ray.q = q; ray.energy = e;
  vec4 y = vec4(1.0 / uAt.x, c, s, 0.0), v = vec4(-e * uPlace.x * sqrt(uPlace.y) * look.x / (uAt.x * uAt.x), s * pt, -c * pt, -b / s);
  float l = q + b * b, k2 = (b - A) * (b - A) + q, k3 = 2.0 * A * A * q, h = min(${f(STEP)} / sqrt(max(l, 1.0)), 0.05), drag = uAt.w;
  for (int n = 0; n < ${STEPS}; n++) {
    Path next = advance(y, v, drag, h, b, k2, k3, l); vec4 y1 = next.y, v1 = next.v; float turn = next.turn - drag;
    float end = y1.x <= 0.0 ? zero(y.x, v.x, y1.x, v1.x, h) : 1.0;
    if (y.y * y1.y < 0.0 && ray.hits < 3) {
      float t = zero(y.y, v.y, y1.y, v1.y, h);
      if (t < end) { vec4 at = along(y, v, y1, v1, h, t); ray.r[ray.hits] = 1.0 / max(at.x, 1e-3); ray.phi[ray.hits] = atan(at.w, at.z) + drag + turn * t; ray.hits++; }
    }
    if (y1.x <= 0.0) {
      Path last = advance(y, v, drag, h * end, b, k2, k3, l); float cp = cos(last.turn), sp = sin(last.turn);
      ray.sky = normalize(vec3(cp * last.y.z - sp * last.y.w, sp * last.y.z + cp * last.y.w, last.y.y)); ray.free = true; break;
    }
    if (y1.x > INSIDE && v1.x > 0.0) break;
    y = y1; v = v1; drag += turn;
  }
  return ray;
}
`;

// Frames are averaged in a squeezed scale, or one very bright sample would outweigh all others and leave thin lines jagged.
const SQUEEZE = `
vec3 squeeze(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 release(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.004); }
`;
const GLOW = `
uniform sampler2D uGlow;
vec4 glow(float T) { return texture(uGlow, vec2((log(clamp(T, ${f(COOLEST)}, ${f(HOTTEST)}) / ${f(COOLEST)}) / ${f(Math.log(HOTTEST / COOLEST))} * ${f(SIZE - 1)} + 0.5) / ${f(SIZE)}, 0.5)); }
`;
// How a path is remembered: radius and azimuth of three crossings in 16 bits each, then its two constants.
const PACK = `
const float TURN = 6.2831853, INNER = ${f(INNER)}, OUTER = ${f(OUTER)}, MARGIN = 0.5;
uint packR(float r) { return uint(65535.0 * clamp((r - INNER + MARGIN) / (OUTER - INNER + 2.0 * MARGIN), 0.0, 1.0) + 0.5); }
uint packTurns(float phi) { return uint(65536.0 * fract(phi / TURN)) & 0xffffu; }
float radius(uint x) { return float(x) / 65535.0 * (OUTER - INNER + 2.0 * MARGIN) + INNER - MARGIN; }
float turns(uint x) { return float(x) / 65536.0; }
`;

/** Follows the light and draws the sky. None of this depends on time, so the result is kept until the camera moves. */
const PATHS = `
uniform vec2 uSize, uJitter, uCentre; uniform vec4 uLens; // lens: size of half the height, cos and sin of the tilt, pixels per point
// ---- stars ----
vec3 cube(ivec3 cell, vec2 p) { vec3 v = vec3(p, 1.0); int f = cell.z >> 1; if ((cell.z & 1) == 1) v.z = -1.0; return normalize(f == 0 ? v.zxy : f == 1 ? v.yzx : v); }
/**
 * Stars are points: gravity makes them brighter where it magnifies the sky, never larger. Along one thin line the
 * magnification has no limit; there they fade out, or faint ones would flash up in single pixels.
 */
vec3 stars(vec3 dir, vec3 dx, vec3 dy, float cells, float pixel, float rare, float power, int seed) {
  vec3 m = abs(dir); int f = m.x > m.y && m.x > m.z ? 0 : m.y > m.z ? 1 : 2;
  vec3 v = f == 0 ? dir.yzx : f == 1 ? dir.zxy : dir; int face = f * 2 + (v.z < 0.0 ? 1 : 0);
  vec2 p = (v.xy / abs(v.z) * 0.5 + 0.5) * cells, base = floor(p - 0.5);
  float xx = dot(dx, dx), xy = dot(dx, dy), yy = dot(dy, dy), det = max(xx * yy - xy * xy, 1e-20);
  float larger = pixel * pixel / sqrt(det), grow = min(larger, 12.0) * (1.0 - smoothstep(300.0, 1500.0, larger)), wide = sqrt(max(xx, yy)) * cells * 0.6;
  if (wide > 0.7) return vec3(0);
  float soft = 0.42 * uLens.w * uLens.w; vec3 sum = vec3(0);
  for (int k = 0; k < 4; k++) {
    ivec3 cell = ivec3(ivec2(base) + ivec2(k & 1, k >> 1), face);
    if (any(lessThan(cell.xy, ivec2(0))) || any(greaterThanEqual(cell.xy, ivec2(cells)))) continue; // belongs to the next side of the cube
    vec3 a = random3(ivec3(cell.xy, face + 8 * seed)), c = random3(ivec3(cell.yx, face + 8 * seed + 4001));
    vec3 to = cube(cell, (vec2(cell.xy) + 0.15 + 0.7 * a.xy) / cells * 2.0 - 1.0) - dir;
    vec2 o = vec2(dot(dx, to), dot(dy, to)); o = vec2(yy * o.x - xy * o.y, xx * o.y - xy * o.x) / det;
    float light = pow(c.x, rare) * power * exp(-dot(o, o) / (2.0 * soft)) * step(a.z, 0.8);
    sum += light * glow(mix(3200.0, 11000.0, c.y * c.y)).rgb;
  }
  return sum * grow * (1.0 - smoothstep(0.25, 0.7, wide));
}
float cloud(vec3 p) {
  ivec3 i = ivec3(floor(p)) + 512; vec3 t = fract(p); t = t * t * t * (t * (t * 6.0 - 15.0) + 10.0); float v = 0.0;
  for (int k = 0; k < 8; k++) { ivec3 c = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 w = mix(1.0 - t, t, vec3(c)); v += w.x * w.y * w.z * random3(i + c).x; }
  return v;
}
vec3 sky(vec3 dir, vec3 dx, vec3 dy, float pixel) {
  vec3 c = stars(dir, dx, dy, 34.0, pixel, 9.0, 5.0, 1) + stars(dir, dx, dy, 120.0, pixel, 2.6, 0.6, 2) + stars(dir, dx, dy, 210.0, pixel, 1.4, 0.16, 3);
  // A faint band of far-off stars and dust.
  float band = dot(dir, normalize(vec3(0.35, -0.42, 0.84))) + 0.10; vec3 p = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6) * dir * 7.0;
  float haze = 0.55 * cloud(p) + 0.28 * cloud(p * 2.3) + 0.17 * cloud(p * 5.1), dust = 0.6 * cloud(p * 1.7 + 40.0) + 0.4 * cloud(p * 4.3 + 40.0);
  float strip = exp(-band * band * 9.0);
  return c * (0.55 + 0.8 * strip) + vec3(0.034, 0.027, 0.021) * strip * smoothstep(0.25, 0.85, haze) * (1.0 - 0.75 * smoothstep(0.42, 0.72, dust)) + vec3(0.0016, 0.0015, 0.0014);
}

in vec2 uv;
#ifdef PROBE
out vec4 color;
#else
layout(location = 0) out uvec4 first; layout(location = 1) out uvec4 second; layout(location = 2) out vec4 behind;
#endif
void main() {
  vec2 p = ((gl_FragCoord.xy + uJitter) / uSize * 2.0 - 1.0 - uCentre) * vec2(uSize.x / uSize.y, 1.0);
  p = mat2(uLens.y, uLens.z, -uLens.z, uLens.y) * p * uLens.x;
  Ray ray = trace(normalize(vec3(-1.0, -p.y, p.x)));
  vec3 dx = dFdx(ray.sky), dy = dFdy(ray.sky);
#ifdef PROBE
  color = PROBE;
#else
  uint constants = packHalf2x16(vec2(ray.b, sqrt(max(ray.q, 0.0))));
  first = uvec4(packR(ray.r.x), packTurns(ray.phi.x), packR(ray.r.y), packTurns(ray.phi.y));
  second = uvec4(packR(ray.r.z), packTurns(ray.phi.z), constants & 0xffffu, constants >> 16u);
  behind = vec4(ray.free ? sky(ray.sky, dx, dy, 2.0 * uLens.x / uSize.y) : vec3(0), 1.0);
#endif
}`;

/** The moving gas, along the remembered paths. */
const GAS = `${SQUEEZE}
const float A = ${f(SPIN)}, CYCLE = ${f(110)};
uniform float uTrue, uClock, uSharp, uHeat; uniform vec2 uCamera; // camera: alpha, omega (see observer in kerr.js)
uniform sampler2D uStreaks, uBehind; uniform highp usampler2D uFirst, uSecond;

// ---- gas ----
struct Slope { vec2 x, y; }; // how fast (azimuth in turns, radius) change from one pixel to the next
vec4 streaks(float r, float turns, float age, Slope d, float inwards) {
  float w = pow(r, -1.5), speed = w / (1.0 + A * w) / TURN;
  float shear = -1.5 * speed / r * age; // inner gas overtakes outer gas, which draws every cloud out into a streak
  float k = 1.0 / (OUTER - INNER);
  vec2 gx = vec2(d.x.x - shear * d.x.y, d.x.y * k), gy = vec2(d.y.x - shear * d.y.y, d.y.y * k);
  return textureGrad(uStreaks, vec2(turns - speed * age + shear * inwards, (r - INNER - inwards) * k), gx * uSharp, gy * uSharp);
}
// Clouds cannot be drawn out for ever: two sets take turns, each fading in fresh while the other fades out.
vec4 gas(float r, float turns, Slope d, float inwards) {
  float t = uClock / CYCLE; vec2 at = fract(vec2(t, t + 0.5)), w = 0.5 - 0.5 * cos(TURN * at), start = floor(vec2(t, t + 0.5));
  vec4 a = streaks(r, turns + 0.37 * start.x, (at.x + 0.25) * CYCLE, d, inwards), b = streaks(r, turns + 0.5 + 0.37 * start.y, (at.y + 0.25) * CYCLE, d, inwards);
  return 0.5 + (w.x * (a - 0.5) + w.y * (b - 0.5)) / sqrt(w.x * w.x + w.y * w.y);
}
float thickness(vec4 n) { return 0.5 + 0.62 * (n.x - 0.5) + (0.35 + 0.9 * n.x) * (0.62 * (n.y - 0.5) + 0.42 * (n.z - 0.5)) - 0.4 * (n.w - 0.5); }

/** Light sent out by the gas where a ray crosses it (rgb) and how much it blocks (a). */
vec4 disk(float r, float turns, Slope d, float b, float rootQ, float energy) {
  if (r < INNER || r > OUTER) return vec4(0);
  float w = pow(r, -1.5), g = energy * sqrt(1.0 - 3.0 / r + 2.0 * A * w) / (1.0 + A * w - b * w);
  float slant = max(rootQ * g / (energy * r), 0.03); // cosine of the angle at which the light leaves the gas
  float out01 = (r - INNER) / (OUTER - INNER);
  vec4 n = gas(r, turns, d, 0.0);
  float n0 = thickness(n);
  // The glowing inside is also what lights the gas further out: ridges catch it, and what is behind a ridge lies in its shadow.
  float n1 = thickness(gas(r, turns, d, 0.12)), n2 = thickness(gas(r, turns, d, 0.45));
  float lit = clamp(1.0 + 2.2 * (n0 - n1), 0.25, 2.2) * exp(-2.6 * max(n2 - n0, 0.0));

  // Thick and smooth inside, thinning out to torn wisps.
  float edge = smoothstep(0.0, 0.05, out01) * (1.0 - smoothstep(0.35, 1.0, out01));
  float dust = 0.5 * n.x * n.x * (1.0 - n.w) * 2.0; // fine dust between the streaks
  float dense = edge * exp(-2.2 * out01) * (0.45 * dust + pow(max(n0 * 1.8, 0.0), mix(1.4, 4.4, smoothstep(0.0, 0.75, out01))));
  float cover = 1.0 - exp(-dense * 1.15 / slant);

  float fall = INNER / r;
  float T = mix(3850.0 * pow(fall, 0.44) * (0.74 + 0.44 * clamp(n0, 0.0, 1.0)), uHeat * pow(fall, 0.75), uTrue);
  vec4 c = glow(T * mix(1.0, g, uTrue));
  // Film: how bright each part is, is a choice. True: the black-body law, brightness and colour both follow from the shifted temperature.
  float film = (2.7 * pow(fall, 2.1) + 0.06) * lit * (0.35 + 1.3 * clamp(n0, 0.0, 1.2));
  float real = 3.2 * exp2(c.a - glow(uHeat).a) * mix(1.0, lit, 0.5);
  return vec4(c.rgb * exp2(mix(log2(film), log2(max(real, 1e-6)), uTrue)), 1.0) * cover;
}

in vec2 uv; out vec4 color;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  uvec4 one = texelFetch(uFirst, at, 0), two = texelFetch(uSecond, at, 0);
  vec3 r = vec3(radius(one.x), radius(one.z), radius(two.x)), t = vec3(turns(one.y), turns(one.w), turns(two.y));
  vec3 rx = dFdx(r), ry = dFdy(r), tx = dFdx(t), ty = dFdy(t); tx -= round(tx); ty -= round(ty);
  vec2 c = unpackHalf2x16(two.z | (two.w << 16u)); float energy = (1.0 - uCamera.y * c.x) / uCamera.x;
  vec3 light = vec3(0); float through = 1.0;
  for (int i = 0; i < 3 && through > 0.004; i++) {
    vec4 d = disk(r[i], t[i], Slope(vec2(tx[i], rx[i]), vec2(ty[i], ry[i])), c.x, c.y, energy);
    light += through * d.rgb; through *= 1.0 - d.a;
  }
  color = vec4(squeeze(min(light + through * texelFetch(uBehind, at, 0).rgb, 200.0)), 1.0);
}`;
export const paths = (probe) => `${HEAD}${probe ? `#define PROBE ${probe}\n` : ''}${RANDOM}${GLOW}${PACK}${TRACE}${PATHS}`;
export const GAS_ALONG = `${HEAD}precision highp usampler2D;\n${GLOW}${PACK}${GAS}`;

// ---- the camera ----
export const SHRINK = `${HEAD}${SQUEEZE}
in vec2 uv; out vec4 color; uniform sampler2D uFrom; uniform vec2 uTexel; uniform float uFirst, uPart; // part: how much of the image is in use
vec3 at(vec2 o) { vec3 c = texture(uFrom, min(uv * uPart + o * uTexel, uPart - uTexel)).rgb; return uFirst > 0.5 ? release(c) : c; }
void main() {
  color = vec4(at(vec2(0)) * 0.125 + (at(vec2(-2, -2)) + at(vec2(2, -2)) + at(vec2(-2, 2)) + at(vec2(2, 2))) * 0.03125
    + (at(vec2(-2, 0)) + at(vec2(2, 0)) + at(vec2(0, -2)) + at(vec2(0, 2))) * 0.0625 + (at(vec2(-1, -1)) + at(vec2(1, -1)) + at(vec2(-1, 1)) + at(vec2(1, 1))) * 0.125, 1.0);
}`;
export const SPREAD = `${HEAD}
in vec2 uv; out vec4 color; uniform sampler2D uFrom; uniform vec2 uTexel; uniform float uShare;
vec3 at(float x, float y) { return texture(uFrom, uv + vec2(x, y) * uTexel).rgb; }
void main() { color = vec4((at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.) + 2.0 * (at(0., -1.) + at(0., 1.) + at(-1., 0.) + at(1., 0.)) + 4.0 * at(0., 0.)) / 16.0, uShare); }`;
export const DEVELOP = `${HEAD}${SQUEEZE}${RANDOM}
in vec2 uv; out vec4 color; uniform sampler2D uImage, uHalo; uniform float uTrue, uExposure, uGrain, uPart;
void main() {
  vec3 c = mix(release(texture(uImage, uv * uPart).rgb), texture(uHalo, uv).rgb, mix(0.24, 0.17, uTrue)) * uExposure;
  vec2 e = (uv - 0.5) * vec2(1.0, 0.8); c *= 1.0 - 0.55 * dot(e, e);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, 1.06);
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);               // film curve (Narkowicz)
  c = mix(12.92 * c, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (random3(ivec3(gl_FragCoord.xy, uGrain)) + random3(ivec3(gl_FragCoord.yx, uGrain + 7.0)) - 1.0) * mix(0.016, 0.006, l); // grain, which also hides steps between shades
  color = vec4(c, 1.0);
}`;
