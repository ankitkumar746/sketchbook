// Turns each design's cover into the pencil drawing on the main page (public/drawing.webp).
// node scripts/pencil.mjs [name ...]
// The covers glow on black, so light becomes graphite. A design may bring its own tools/study.jpg, a picture on white: there, dark becomes graphite.
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', 'designs'), W = 1600, H = 1000, N = W * H;
const names = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Three box blurs, close to a Gaussian. */
function blur(src, r) {
  let a = Float32Array.from(src), b = new Float32Array(N);
  const pass = (from, to, count, length, step, next) => { for (let i = 0; i < count; i++) { const o = i * next; let sum = 0; for (let k = -r; k <= r; k++) sum += from[o + clamp(k, 0, length - 1) * step]; for (let k = 0; k < length; k++) { to[o + k * step] = sum / (2 * r + 1); sum += from[o + Math.min(length - 1, k + r + 1) * step] - from[o + Math.max(0, k - r) * step]; } } };
  for (let n = 0; n < 3; n++) { pass(a, b, H, W, 1, W); pass(b, a, W, H, W, 1); }
  return a;
}

/** Noise smeared along a direction field: pencil strokes. Evened out so that a tone t covers the share t of the paper. */
function strokes(dx, dy, length, seed) {
  const noise = new Float32Array(N), out = new Float32Array(N);
  for (let i = 0; i < N; i++) { seed = (seed * 16807) % 2147483647; noise[i] = seed / 2147483647; }
  const grain = noise;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let sum = grain[y * W + x];
    for (const way of [1, -1]) { let px = x + 0.5, py = y + 0.5, ox = 0, oy = 0; for (let k = 0; k < length; k++) { const i = (clamp(py | 0, 0, H - 1)) * W + clamp(px | 0, 0, W - 1); let vx = dx[i], vy = dy[i]; if (k ? vx * ox + vy * oy < 0 : way < 0) { vx = -vx; vy = -vy; } px += vx; py += vy; ox = vx; oy = vy; sum += grain[clamp(py | 0, 0, H - 1) * W + clamp(px | 0, 0, W - 1)]; } }
    out[y * W + x] = sum;
  }
  const order = Float32Array.from(out).sort(), rank = (v) => { let a = 0, b = N - 1; while (a < b) { const m = (a + b) >> 1; if (order[m] < v) a = m + 1; else b = m; } return a / N; };
  return out.map(rank);
}

for (const name of names) {
  const dir = join(root, name), study = join(dir, 'tools/study.jpg'), onWhite = existsSync(study), source = onWhite ? study : join(dir, 'public/cover.jpg');
  const sharp = createRequire(join(dir, 'package.json'))('sharp');
  const rgb = await sharp(source).resize(W, H).removeAlpha().raw().toBuffer();
  const channel = [0, 1, 2].map((c) => Float32Array.from({ length: N }, (_, i) => rgb[i * 3 + c] / 255)), light = Float32Array.from({ length: N }, (_, i) => 0.3 * channel[0][i] + 0.55 * channel[1][i] + 0.15 * channel[2][i]);

  // Which way the forms run: the direction of least change, from all three colours.
  const xx = new Float32Array(N), xy = new Float32Array(N), yy = new Float32Array(N), edge = new Float32Array(N);
  for (const c of channel) { const s = blur(c, 1); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, gx = s[i + 1] - s[i - 1], gy = s[i + W] - s[i - W]; xx[i] += gx * gx; xy[i] += gx * gy; yy[i] += gy * gy; } }
  for (let i = 0; i < N; i++) edge[i] = Math.sqrt(xx[i] + yy[i]);
  const [bx, bc, by] = [xx, xy, yy].map((t) => blur(t, onWhite ? 3 : 9)), dx = new Float32Array(N), dy = new Float32Array(N), hx = new Float32Array(N), hy = new Float32Array(N), calm = 2e-5;
  for (let i = 0; i < N; i++) { // where nothing is going on, the hand falls back to a plain slant
    const a = bx[i] + calm, d = by[i] + calm, b = bc[i] + calm * 0.8, t = 0.5 * Math.atan2(2 * b, a - d) + Math.PI / 2;
    dx[i] = Math.cos(t); dy[i] = Math.sin(t); hx[i] = Math.cos(t + 0.9); hy[i] = Math.sin(t + 0.9);
  }

  // Outlines: a line stands out against its own surroundings, so faint edges are drawn too.
  const around = blur(edge, 14), line = new Float32Array(N);
  for (let i = 0; i < N; i++) line[i] = smooth(0.4, 0.95, edge[i] / (edge[i] + around[i] * 0.9 + 0.015)) * smooth(0.01, 0.08, edge[i]);

  // Tone, stretched between the picture's own darkest and lightest parts.
  const soft = blur(light, onWhite ? 1 : 2), wide = blur(light, 16), sorted = Float32Array.from(soft).sort(), lo = sorted[(N * (onWhite ? 0.01 : 0.22)) | 0], hi = sorted[(N * 0.985) | 0];
  const first = strokes(dx, dy, onWhite ? 9 : 16, 11), second = strokes(hx, hy, 12, 97), scribble = strokes(hx.fill(0.78), hy.fill(-0.62), 34, 5), out = Buffer.alloc(N);
  for (let i = 0; i < N; i++) {
    const x = ((i % W) / W) * 2 - 1, y = (((i / W) | 0) / H) * 2 - 1, v = clamp((soft[i] + (onWhite ? 1.7 * (soft[i] - wide[i]) * (1 - smooth(0.9, 1, wide[i])) : 0) - lo) / (hi - lo));
    const from = Math.hypot(x, y) + (scribble[i] - 0.5) * 0.34, side = Math.max(Math.abs(x), Math.abs(y)) + (scribble[i] - 0.5) * (onWhite ? 0.06 : 0.24), keep = onWhite ? 1 - smooth(0.93, 0.97, side) : (1 - smooth(0.62, 1, from)) * (1 - smooth(0.66, 0.88, side)); // the drawing runs out in loose strokes, not at a frame
    const tone = Math.max(0, 1.05 * Math.pow(onWhite ? 1 - v : v, onWhite ? 1.4 : 0.9) * (onWhite ? 0.8 : 1) * keep - 0.05);
    const a = clamp(tone * (1.35 - 1.15 * first[i])) * 0.72, b = clamp(tone * 1.4 - 0.55) * (1 - second[i]) * 0.6, l = line[i] * Math.min(1, keep * 1.2) * (0.95 - 0.45 * first[i]);
    out[i] = 255 * (1 - 0.9 * (1 - (1 - a) * (1 - b) * (1 - l)));
  }
  const file = process.env.OUT ? join(process.env.OUT, `${name}.webp`) : join(dir, 'public/drawing.webp');
  const { size } = await sharp(out, { raw: { width: W, height: H, channels: 1 } }).webp({ quality: 70 }).toFile(file);
  console.log(`${name}: ${Math.round(size / 1024)} KB, from ${onWhite ? 'study' : 'cover'}`);
}
