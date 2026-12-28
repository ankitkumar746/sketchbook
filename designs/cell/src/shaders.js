const HEAD = '#version 300 es\nprecision highp float; precision highp sampler2D; precision highp sampler3D;\nprecision highp int;\n';
export const FULLSCREEN = `${HEAD}
out vec2 uv;
void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`;

const RANDOM = `
uvec3 scramble(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 random3(ivec3 p) { return vec3(scramble(uvec3(p)) >> 8u) / 16777216.0; }
`;

/** Noise that repeats: r soft clouds, g round holes of many sizes, b finer clouds, a small grains. All 0 to 1, 0.5 in the middle. */
export const NOISE = `${HEAD}${RANDOM}
in vec2 uv; out vec4 color; uniform float uDepth;
float wave(vec3 p, int n, int seed) { // gradient noise, n cells before it repeats
  // Shifted differently for every layer: unshifted, all layers are 0 at the same points, and that shows.
  p = p * float(n) + random3(ivec3(seed, 5, n)) * float(n); ivec3 i = ivec3(floor(p)); vec3 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); float v = 0.0;
  for (int k = 0; k < 8; k++) { ivec3 c = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 g = random3((i + c) % n + seed) * 2.0 - 1.0, w = mix(1.0 - u, u, vec3(c)); v += w.x * w.y * w.z * dot(g, f - vec3(c)); }
  return v;
}
float holes(vec3 p, int n, int seed) { // 0.5 at the edge of a hole, more inside
  p *= float(n); ivec3 i = ivec3(floor(p)); vec3 f = fract(p); float best = 9.0;
  for (int k = 0; k < 27; k++) { ivec3 c = ivec3(k % 3, (k / 3) % 3, k / 9) - 1, at = (i + c + n) % n; vec3 r = random3(at + seed); best = min(best, length(vec3(c) + 0.15 + 0.7 * r - f) - 0.08 - 0.42 * pow(random3(at + seed + 50).x, 1.6)); }
  return 0.5 - best;
}
void main() {
  vec3 p = vec3(uv, uDepth);
  float soft = wave(p, 4, 1) + 0.5 * wave(p, 8, 2) + 0.25 * wave(p, 16, 3) + 0.12 * wave(p, 32, 4), fine = wave(p, 9, 5) + 0.5 * wave(p, 18, 6) + 0.2 * wave(p, 36, 7);
  color = vec4(0.5 + 0.75 * soft, holes(p, 7, 11), 0.5 + 0.8 * fine, holes(p, 18, 23));
}`;

/** The camera and the cells: a distance field, negative inside. Two halves, and each half is one cell or two. */
const CELLS = `
uniform vec4 uSkin;          // half the distance between the halves, softness, radius, stretch
uniform vec4 uLeft, uRightHalf; uniform float uLeftSoft, uRightHalfSoft; // from the middle of a half to its upper cell, radius of its cells; softness
uniform vec3 uEye, uRight, uUp, uAhead; uniform vec2 uLens; // lens: size of half the picture, per unit of distance
uniform float uTime, uDark; uniform vec4 uPoke;             // where a finger pushed the skin, and how deep it is now
float join(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float lump(vec3 p, float s) { return sin(p.x * 2.3 + s + uTime * 0.31) * sin(p.y * 2.1 - s * 1.7 + uTime * 0.23) + sin(p.z * 2.6 + s * 2.3 - uTime * 0.27) * sin(p.x * 1.7 + p.y * 1.9 + s) + 0.45 * sin(p.x * 4.3 - s) * sin(p.y * 4.7 + p.z * 3.1 + s + uTime * 0.2); }
float skin(vec3 p) {
  float s = uSkin.w; vec3 q = p * vec3(1.0 / s, vec2(sqrt(s))), a = q + vec3(uSkin.x, 0, 0), b = q - vec3(uSkin.x, 0, 0), e = p - uPoke.xyz; float near = dot(e, e);
  
  float l = join(length(a - uLeft.xyz), length(a + uLeft.xyz), uLeftSoft) - uLeft.w, r = join(length(b - uRightHalf.xyz), length(b + uRightHalf.xyz), uRightHalfSoft) - uRightHalf.w, apart = l - r;
  // Lumps are at most 0.2 high, and higher in the dark look. Where one half is too far away to matter, its lumps need not be worked out.
  float high = 0.034 + 0.034 * uDark, room = uSkin.y + 5.3 * high;
  if (apart < room) l += high * lump(a, 1.0);
  if (apart > -room) r += high * lump(b, 4.0);
  float f = join(l, r, uSkin.y);
  return near < 1.0 ? f + uPoke.w * exp(-near * 7.0) * (1.0 - near) : f;
}
/** How much each of two joined distances counts for the direction. */
vec2 shares(float a, float b, float k) { float h = 0.5 * max(k - abs(a - b), 0.0) / k; return a < b ? vec2(1.0 - h, h) : vec2(h, 1.0 - h); }
vec3 lumpSlope(vec3 p, float s) {
  vec3 a = vec3(p.x * 2.3 + s + uTime * 0.31, p.z * 2.6 + s * 2.3 - uTime * 0.27, p.x * 4.3 - s), b = vec3(p.y * 2.1 - s * 1.7 + uTime * 0.23, p.x * 1.7 + p.y * 1.9 + s, p.y * 4.7 + p.z * 3.1 + s + uTime * 0.2);
  vec3 u = cos(a) * sin(b) * vec3(1.0, 1.0, 0.45), v = sin(a) * cos(b) * vec3(1.0, 1.0, 0.45);
  return vec3(2.3 * u.x + 1.7 * v.y + 4.3 * u.z, 2.1 * v.x + 1.9 * v.y + 4.7 * v.z, 2.6 * u.y + 3.1 * v.z);
}
/** The way the skin faces: the slope of skin(), worked out by hand. Sampling skin() around p instead costs four times as much. */
vec3 facing(vec3 p) {
  float s = uSkin.w; vec3 grow = vec3(1.0 / s, vec2(sqrt(s))), q = p * grow, a = q + vec3(uSkin.x, 0, 0), b = q - vec3(uSkin.x, 0, 0), e = p - uPoke.xyz; float near = dot(e, e);
  vec3 a1 = a - uLeft.xyz, a2 = a + uLeft.xyz, b1 = b - uRightHalf.xyz, b2 = b + uRightHalf.xyz; vec4 far = vec4(length(a1), length(a2), length(b1), length(b2)) + 1e-6;
  float l = join(far.x, far.y, uLeftSoft) - uLeft.w, r = join(far.z, far.w, uRightHalfSoft) - uRightHalf.w, apart = l - r, high = 0.034 + 0.034 * uDark, room = uSkin.y + 5.3 * high;
  vec2 i = shares(far.x, far.y, uLeftSoft), j = shares(far.z, far.w, uRightHalfSoft); vec3 u = a1 / far.x * i.x + a2 / far.y * i.y, v = b1 / far.z * j.x + b2 / far.w * j.y;
  if (apart < room) { l += high * lump(a, 1.0); u += high * lumpSlope(a, 1.0); }
  if (apart > -room) { r += high * lump(b, 4.0); v += high * lumpSlope(b, 4.0); }
  vec2 k = shares(l, r, uSkin.y); vec3 n = (u * k.x + v * k.y) * grow;
  if (near < 1.0) n -= 2.0 * e * uPoke.w * exp(-near * 7.0) * (8.0 - 7.0 * near);
  return normalize(n);
}
`;

/** The water: light from above, murk below. */
export const WATER = `${HEAD}${RANDOM}
in vec2 uv; out vec4 color; uniform sampler3D uNoise; uniform float uTime, uAspect, uDark, uMurk; uniform vec2 uDrift;
void main() {
  vec2 p = (uv - 0.5) * vec2(uAspect, 1.0) + uDrift;
  vec3 far = texture(uNoise, vec3(p * 0.16, uTime * 0.0035)).rgb, near = texture(uNoise, vec3(p * 0.33 + far.rg * 0.12 - vec2(uTime * 0.0025, 0), 0.4 + uTime * 0.005)).rgb;
  float cloud = far.r * 0.6 + near.r * 0.4, height = uv.y + (cloud - 0.5) * 0.75 - 0.10 * abs(p.x + 0.1);
  vec3 c = mix(vec3(0.0004, 0.0022, 0.0085), vec3(0.002, 0.040, 0.066), smoothstep(0.08, 0.62, height));
  c = mix(c, vec3(0.003, 0.160, 0.215), smoothstep(0.45, 1.25, height));
  // Faint shafts of light, fanning out from above the picture.
  vec2 from = p - vec2(0.05, 1.25); float fan = atan(from.x, -from.y), shaft = texture(uNoise, vec3(fan * 0.55, 0.3, uTime * 0.006)).b;
  c += vec3(0.001, 0.026, 0.032) * smoothstep(0.45, 0.90, shaft) * smoothstep(0.1, 1.0, uv.y);
  c = mix(c, vec3(0.0003, 0.0010, 0.0022) + vec3(0.0004, 0.0030, 0.0048) * smoothstep(0.45, 0.85, cloud), uDark);
  if (uMurk > 0.0) { // the deep look: dark, but uneven. Banks of murk, a pale glow from the upper left, a violet corner.
    vec3 bank = texture(uNoise, vec3(p * 0.24 + near.gb * 0.10 + 0.37, 0.7 + uTime * 0.004)).rgb; float glow = exp(-2.2 * dot(p - vec2(-0.45, 0.32), p - vec2(-0.45, 0.32))), thick = smoothstep(0.34, 0.74, bank.r * 0.65 + near.b * 0.35);
    vec3 deep = vec3(0.0006, 0.0028, 0.0070) + vec3(0.0012, 0.0200, 0.0300) * thick * (0.35 + 1.5 * glow) + vec3(0.0010, 0.0170, 0.0240) * glow;
    deep += vec3(0.0060, 0.0030, 0.0170) * smoothstep(0.50, 0.75, far.b) * smoothstep(0.1, 0.9, uv.x - uv.y * 0.4 + 0.2);
    c = mix(c, deep, uMurk);
  }
  color = vec4(c, 1.0);
}`;

/** Specks and scraps in the water. They make way for the cells. Keep in step with place() in drift.js. */
export const DRIFT = `${HEAD}${CELLS}
layout(location = 0) in vec3 a; layout(location = 1) in vec3 b; layout(location = 2) in vec3 c; layout(location = 3) in vec3 moved; // see drift.js
uniform float uSide, uPixels; out vec2 at; flat out vec4 look; flat out vec3 pick;
const vec3 BOX = vec3(13.5, 10.0, 8.0);
void main() {
  int id = gl_InstanceID; bool scrap = id < 44;
  vec3 way = (b - 0.5) * vec3(0.10, 0.07, 0.06) + vec3(0.03, 0.012, 0.0), p = (fract(a + (way * uTime * (scrap ? 0.6 : 1.0) + moved) / BOX) - 0.5) * BOX;
  vec3 edge = 1.0 - smoothstep(0.40, 0.5, abs(p) / BOX); p += 0.09 * sin(uTime * (0.25 + 0.3 * c) + b * 40.0);
  float room = scrap ? 0.32 : 0.10, d = skin(p);
  if (d < room + 0.6) {
    vec3 v = vec3(0); float all = 0.0;
    for (int i = 0; i < 4; i++) { vec4 h = i < 2 ? uLeft : uRightHalf; vec3 to = p - vec3(i < 2 ? -uSkin.x : uSkin.x, 0, 0) - h.xyz * (i % 2 == 0 ? 1.0 : -1.0); float far = length(to) + 1e-4, w = exp(-6.0 * (far - h.w)); all += w; v += w * to / far; }
    p += v / all * 0.32 * (1.0 - smoothstep(room - 0.3, room + 0.6, d));
  }
  d = skin(p);
  vec3 to = p - uEye; float deep = dot(to, uAhead), off = deep - length(uEye);
  float blur = (0.0080 - 0.0036 * uDark) * abs(off + 0.3) * (off < 0.0 ? 1.9 : 1.0), size = scrap ? 0.12 + 0.20 * c.x : 0.0075 + 0.027 * pow(c.x, 5.0), whole = size + blur;
  whole = max(whole, 1.1 * uLens.y * deep / uPixels);
  at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float roll = uTime * (b.x - 0.5) * 0.25 + b.y * 6.3; vec2 corner = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * at * whole;
  vec2 place = (vec2(dot(to, uRight), dot(to, uUp)) + corner) / (deep * uLens);
  float share = scrap ? 1.0 : min(1.0, size * size / (whole * whole) * 1.6);
  float bright = edge.x * edge.y * edge.z * smoothstep(-0.05, scrap ? 0.25 : 0.05, d) * smoothstep(1.5, 3.0, deep) * share;
  look = vec4(bright, blur / whole, scrap ? 1.0 : 0.0, 0.55 + 0.45 * smoothstep(-2.5, 2.5, p.y)); pick = c;
  bool behind = off > 0.0; gl_Position = behind == (uSide > 0.5) && bright > 0.002 ? vec4(place, 0.0, 1.0) : vec4(2.0, 2.0, 0.0, 1.0);
}`;
export const SPECK = `${HEAD}
in vec2 at; flat in vec4 look; flat in vec3 pick; out vec4 color; uniform sampler3D uNoise; uniform float uDark;
void main() {
  float r = length(at); vec3 tint = mix(vec3(0.05, 0.62, 0.60), vec3(0.32, 0.95, 0.90), pick.y) * look.w; float a;
  tint = mix(tint, mix(vec3(0.03, 0.40, 0.62), vec3(0.22, 0.95, 0.80), pick.y) * 1.15, uDark);
  if (look.z > 0.5) {
    // A scrap: a tangle of fine threads, torn at the edges.
    vec3 q = vec3(at * 0.17, pick.x * 7.0); vec4 n = texture(uNoise, q), m = texture(uNoise, q * 2.1 + n.rgb * 0.18);
    float fine = 0.03 + 0.10 * look.y, thread = (1.0 - smoothstep(0.0, fine, abs(m.b - 0.5))) + 0.7 * (1.0 - smoothstep(0.0, fine, abs(m.r - 0.47)));
    a = thread * smoothstep(0.95, 0.35, r + (n.b - 0.5) * 1.7) * 0.16 * (1.0 - 0.75 * look.y);
  } else { float soft = max(0.25, 1.0 - look.y); a = (1.0 - smoothstep(1.0 - soft, 1.0, r)) * (0.75 + 0.35 * r * look.y) * (0.35 + 0.75 * pick.z); }
  color = vec4(tint * a * look.x, 0.0);
}`;

/** The cells: a skin seen from outside and from within, haze, and two spongy cores. */
export const CELL = `${HEAD}${RANDOM}${CELLS}
in vec2 uv; out vec4 color; uniform sampler2D uWater; uniform sampler3D uNoise; uniform vec2 uSize;
uniform vec4 uHeart, uCoreLeft, uCoreRight; uniform float uCoreLeftSoft, uCoreRightSoft, uFour; // heart: distance, softness, radius, turn; the rest as for the skin
const vec3 LAMP = vec3(0.0, 4.2, -1.6);
vec3 rolled(vec3 p) { float c = cos(uHeart.w), s = sin(uHeart.w); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
/** Coordinates that travel with each cell, so its pattern stays on it. They run into one another in the middle. */
vec3 along(vec3 p, float d, float apart, float seam) {
  float e = 0.5 * (uLeft.y + uRightHalf.y), v = tanh(p.y / mix(0.35, 0.08, smoothstep(0.75, 0.88, e))), h = tanh(p.x / seam);
  return rolled(vec3(p.x - (d - apart) * h, p.yz) - mix(uLeft.xyz, uRightHalf.xyz, 0.5 + 0.5 * h) * v) + vec3(0.0, 0.5, 0.3) * v * e;
}
/** side: above 0 nearer to the right half; upper: for the left and the right half, above 0 nearer to its upper core. */
float heart(vec3 p, out float side, out vec2 upper) {
  vec3 l = p + vec3(uHeart.x, 0, 0), r = p - vec3(uHeart.x, 0, 0); vec4 far = vec4(length(l - uCoreLeft.xyz), length(l + uCoreLeft.xyz), length(r - uCoreRight.xyz), length(r + uCoreRight.xyz));
  upper = far.yw - far.xz; float a = join(far.x, far.y, uCoreLeftSoft) - uCoreLeft.w, b = join(far.z, far.w, uCoreRightSoft) - uCoreRight.w; side = a - b; return join(a, b, uHeart.y);
}

vec3 membrane(vec3 p, vec3 n, vec3 dir, float inner) {
  vec3 q = along(p, uSkin.x, 0.75, mix(0.3, 0.08, smoothstep(1.0, 1.16, uSkin.x))), lamp = normalize(LAMP - p); vec4 a = texture(uNoise, q * 0.21), b = texture(uNoise, q * 0.43 + a.rgb * 0.22), c = texture(uNoise, q * vec3(0.5, 1.9, 0.8) + a.gbr * 0.1);
  float edge = 1.0 - abs(dot(n, dir)), lit = 0.5 + 0.5 * dot(n, lamp); lit = 0.10 + 1.15 * lit * lit;
  float rim = mix(pow(edge, 3.2) * 1.25 + pow(edge, 11.0) * 1.3, pow(edge, 2.2) * 0.75 + pow(edge, 9.0) * 0.5, uDark); lit = mix(lit, 0.26 + 0.42 * lit, uDark);
  // Fine creases that catch the light, and in a few places a tangle of thin bright threads.
  vec4 d = texture(uNoise, q * 0.95 + b.rgb * 0.16);
  float crease = smoothstep(0.50, 0.74, c.b) * (0.2 + edge) + 0.5 * smoothstep(0.56, 0.70, d.r) * edge;
  float where = smoothstep(0.56, 0.68, a.r) * smoothstep(0.40, 0.58, d.b) * (0.35 + 0.65 * lit) * smoothstep(0.05, 0.4, abs(p.x)), wide = 0.0007 * uSize.y;
  float thread = 1.0 - smoothstep(wide, wide + 1.2, abs(b.b - 0.52) / (fwidth(b.b) + 1e-5)) + 0.7 * (1.0 - smoothstep(wide * 0.7, wide * 0.7 + 1.2, abs(d.r - 0.5) / (fwidth(d.r) + 1e-5)));
  // Where the noise is almost flat a line would spread into stripes.
  float dot1 = 2.0 * uLens.y * length(uEye) / uSize.y; thread *= where * smoothstep(0.5, 1.2, fwidth(b.b) / dot1);
  vec3 teal = mix(vec3(0.004, 0.17, 0.19), vec3(0.01, 0.72, 0.74), clamp(lit * 0.8, 0.0, 1.0)) * mix(vec3(1), vec3(0.9, 0.74, 0.80), uDark);
  return teal * lit * (0.05 + rim + (0.22 + 0.16 * uDark) * crease + 0.05 * a.r) * inner + vec3(0.20, 0.95, 1.05) * thread * (0.06 + 0.85 * lit) * (1.0 - 0.25 * uDark) * inner;
}

void main() {
  vec2 s = uv * 2.0 - 1.0; vec3 dir = normalize(uAhead + uRight * s.x * uLens.x + uUp * s.y * uLens.y), water = texture(uWater, uv).rgb;
  // Only where the picture comes near one of the cells is there anything to look for.
  float reach = max(uLeft.w + 0.25 * uLeftSoft, uRightHalf.w + 0.25 * uRightHalfSoft) + 0.25 * uSkin.y + 0.36 + 0.09 * uDark + 2.0 * max(-uPoke.w, 0.0), pixel = 2.0 * uLens.y * length(uEye) / uSize.y; vec3 half2 = vec3(uSkin.x * uSkin.w, 0, 0);
  mat4x3 middle = mat4x3(uLeft.xyz - half2, -uLeft.xyz - half2, half2 + uRightHalf.xyz, half2 - uRightHalf.xyz), seen = mat4x3(uEye - middle[0], uEye - middle[1], uEye - middle[2], uEye - middle[3]);
  vec4 mid = -(dir * seen), room = reach * reach - vec4(dot(seen[0], seen[0]), dot(seen[1], seen[1]), dot(seen[2], seen[2]), dot(seen[3], seen[3])) + mid * mid;
  if (max(max(room.x, room.y), max(room.z, room.w)) < 0.0) { color = vec4(water, 1.0); return; }
  vec4 wide = sqrt(max(room, 0.0)), from = mix(vec4(99), mid - wide, greaterThan(room, vec4(0))), to = mix(vec4(0), mid + wide, greaterThan(room, vec4(0)));
  float t = min(min(from.x, from.y), min(from.z, from.w)), end = max(max(to.x, to.y), max(to.z, to.w)), best = 9.0, tBest = t; bool hit = false;
  for (int i = 0; i < 48 && t < end; i++) { float f = skin(uEye + dir * t); if (f < best) { best = f; tBest = t; } if (f < 0.0015) { hit = true; break; } t += max(f * (0.92 - 0.12 * uDark), 0.006); }
  float cover = hit ? 1.0 : clamp(1.0 - (best - 0.0015) / pixel, 0.0, 1.0);
  vec3 edge = uEye + dir * tBest, away = vec3(0); // blended between neighbours, or the glow would have a hard line where one cell takes over from the next
  for (int i = 0; i < 4; i++) { vec3 v = edge - middle[i]; float far = length(v); away += v / far * exp(-7.0 * far); }
  away = normalize(away + vec3(0, 1e-9, 0));
  float fade = clamp(1.0 - best / 0.28, 0.0, 1.0), side0 = 0.5 + 0.5 * dot(away, normalize(LAMP - edge));
  vec3 aura = vec3(0.0, 0.10, 0.11) * exp(-max(best, 0.0) * 8.0) * fade * fade * mix(side0 * side0, 0.22, uDark);
  if (cover <= 0.0) { color = vec4(water + aura, 1.0); return; }
  if (!hit) t = tBest;
  float back = end; for (int i = 0; i < 32 && back > t; i++) { float f = skin(uEye + dir * back); if (f < 0.003) break; back -= max(f * (0.92 - 0.12 * uDark), 0.006); }
  back = max(back, t);
  vec3 p = uEye + dir * t, n = facing(p), p2 = uEye + dir * back, n2 = facing(p2);

  // What lies behind, bent a little by the curved skin.
  vec2 shift = vec2(dot(n, uRight), dot(n, uUp)); float lens = pow(1.0 - abs(dot(n, dir)), 2.0);
  vec3 behind = texture(uWater, clamp(uv - shift * (0.015 + 0.07 * lens), 0.001, 0.999)).rgb;
  // Four cells: the upper ones have bright water behind them and the lower ones dark. Made less see-through, all four look alike.
  float four = smoothstep(0.0, 1.0, 0.5 * (uLeft.y + uRightHalf.y)), level = 1.0 - 0.65 * four;
  float depth = back - t, high = smoothstep(-1.3, 1.3, 0.5 * (p.y + p2.y) * level);
  behind = mix(behind, vec3(0.002, 0.042, 0.060), 0.55 * four * (1.0 - uDark));
  float fog = 1.0 - exp(-depth * mix(mix(0.42, 0.90, four), 1.3, uDark)); behind = mix(behind, mix(mix(vec3(0.001, 0.012, 0.026), vec3(0.004, 0.105, 0.135), high), mix(vec3(0.001, 0.024, 0.044), vec3(0.002, 0.056, 0.078), high), uDark), fog * mix(0.8, 0.95, uDark)) + membrane(p2, n2, dir, 0.55) * exp(-depth * 0.25);

  // The cores.
  vec3 glow = vec3(0); float through = 1.0, at = t + 0.040 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), side; vec2 upper;
  for (int i = 0; i < 52 && at < back && through > 0.02; i++) {
    vec3 c = uEye + dir * at; float f = heart(c, side, upper), stride = f < 0.42 ? 0.040 : max(0.040, f - 0.40);
    float haze = exp(-max(f, 0.0) * 5.5) * 0.9; vec3 mist = through * haze * mix(vec3(0.002, 0.055, 0.26), vec3(0.004, 0.14, 0.34), smoothstep(-0.5, 0.6, c.y * level)); glow += mist * stride;
    if (f < 0.42) {
      // Each core keeps its own pattern. Where they meet, the border between the two runs along the clumps, not straight.
      vec3 turned = rolled(c); vec4 clump = textureLod(uNoise, turned * 0.37 + 0.6, 0.0); float across = side + (clump.r - 0.5) * 1.7 + (clump.b - 0.5) * 0.8; bool right = across > 0.0;
      vec4 own = right ? uCoreRight : uCoreLeft; float small = own.w + 0.25 * (right ? uCoreRightSoft : uCoreLeftSoft), over = (right ? upper.y : upper.x) + ((clump.b - 0.5) * 1.5 - (clump.r - 0.5) * 0.7) * uFour;
      float top = uFour * (over > 0.0 ? 1.0 : -1.0); vec3 q = rolled(c - own.xyz * top) + (right ? vec3(0.9 - uHeart.x, 0.3, 0.1) : vec3(uHeart.x - 0.9, 0, 0)) + vec3(0.2, 0.9, 0.5) * top; vec4 a = textureLod(uNoise, q * 0.31 + 0.1, 0.0);
      // Solid needs an edge below 0.06, crumbs one below 0.32 and b.b above 0.44 + 0.35 * edge. So from 0.32 on, b cannot make anything appear:
      // no need to look closer, and the further out, the longer the next step may be.
      float rough = min(1.0, small * 2.0), edge = f + (a.r - 0.5) * 0.46 * rough; if (edge > 0.32) { float more = max(0.0, (edge - 0.32) * 0.6 - stride); glow += mist * more; at += stride + more; continue; }
      vec4 b = textureLod(uNoise, q * 0.80 + a.rgb * 0.08, 0.0); edge += (b.b - 0.5) * 0.26 * rough; if (edge > 0.32) { at += stride; continue; }
      float solid = smoothstep(0.06, -0.06, edge);
      float hole = max(smoothstep(0.515, 0.555, b.g + (b.b - 0.5) * 0.45), smoothstep(0.50, 0.60, b.a) * smoothstep(0.42, 0.56, a.b));
      float half1 = smoothstep(-0.30, 0.30, over) * 2.0 - 1.0, high1 = (c.y - own.y * half1) / small, up = high1 + 0.35 * own.y * half1 + (a.b - 0.5) * 2.6, which = smoothstep(-0.30, 0.30, across);
      vec3 hot = mix(vec3(0.80, 0.012, 0.085), vec3(0.50, 0.008, 0.56), smoothstep(-0.8, 0.6, up)), pale = mix(vec3(0.46, 0.07, 0.36), vec3(0.20, 0.20, 0.66), smoothstep(-0.9, 0.0, up));
      hot = mix(hot, mix(vec3(0.74, 0.060, 0.170), vec3(0.50, 0.012, 0.56), smoothstep(0.5, 1.2, up)), uDark); pale = mix(pale, vec3(0.62, 0.11, 0.30), uDark * smoothstep(0.3, -0.5, up));
      pale = mix(pale, vec3(0.05, 0.42, 0.70), smoothstep(0.1, 1.1, up)); vec3 tone = mix(mix(hot, vec3(0.06, 0.42, 0.66), 0.85 * uDark * smoothstep(0.75, 1.25, high1 + (a.b - 0.5) * 2.0 + (clump.r - 0.5) * 1.5)), pale, which);
      tone = mix(tone, vec3(0.42, 0.50, 0.86), (0.25 + 0.35 * which) * smoothstep(0.55, 0.72, b.r) * smoothstep(-0.2, 0.0, edge));
      float lit = 0.30 + 0.62 * smoothstep(-1.1, 1.0, high1) + 0.25 * smoothstep(0.45, 0.75, b.b);
      // Around each core a loose sponge of blue crumbs.
      float crumbs = (1.0 - solid) * smoothstep(0.48, 0.62, b.b + (0.10 - edge) * 0.35) * smoothstep(0.32, 0.02, edge);
      float thick = solid * (17.0 + 60.0 * hole) + crumbs * (7.0 + 14.0 * hole), a1 = 1.0 - exp(-thick * stride);
      vec3 light = mix(tone * lit, vec3(0.012, 0.17, 0.52) * lit, crumbs / max(crumbs + solid, 1e-3)); light = mix(light, vec3(0.001, 0.018, 0.065) * (1.0 - 0.35 * uDark), hole * (0.94 + 0.04 * uDark));
      light += vec3(0.6, 0.85, 1.0) * smoothstep(0.74, 0.84, b.b) * (1.0 - hole) * solid * 0.5;
      glow += through * a1 * light; through *= 1.0 - a1;
    }
    at += stride;
  }
  vec3 inside = behind * through + glow; float front = 1.0 - exp(-max(at - t, 0.0) * 0.22);
  inside = mix(inside, vec3(0.003, 0.085, 0.120) * (0.3 + high), front * 0.45);
  color = vec4(mix(water + aura, inside + membrane(p, n, dir, 1.0), cover), 1.0);
}`;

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
in vec2 uv; out vec4 color; uniform sampler2D uImage, uHalo; uniform float uGrain, uDark;
void main() {
  // Towards the corners the colours come apart a little, as in a microscope's lens.
  vec2 e = uv - 0.5, split = e * dot(e, e) * 0.010;
  vec3 c = vec3(texture(uImage, uv + split).r, texture(uImage, uv).g, texture(uImage, uv - split).b);
  if (uDark > 0.0) { // a stronger lens: towards the edges every speck is drawn out into a small streak, green to blue
    vec2 far = e * pow(dot(e, e), 1.3) * 0.075; vec3 sum = vec3(0), all = vec3(0);
    for (int i = 0; i < 8; i++) { float x = float(i) / 7.0; vec3 w = max(1.0 - abs(x * 2.0 - vec3(0.35, 0.75, 1.65)) * vec3(1.9, 1.9, 1.9), 0.0); sum += w * texture(uImage, uv - far * (x - 0.4)).rgb; all += w; }
    c = mix(c, sum / all, uDark);
  }
  c = mix(c, texture(uHalo, uv).rgb, 0.20) * 1.45; c *= 1.0 - 0.75 * dot(e, e);
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);               // film curve (Narkowicz)
  c = mix(12.92 * c, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (random3(ivec3(gl_FragCoord.xy, uGrain)) + random3(ivec3(gl_FragCoord.yx, uGrain + 7.0)) - 1.0) * 0.010; // grain, which also hides steps between shades
  color = vec4(c, 1.0);
}`;
