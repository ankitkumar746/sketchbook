import { dots, START } from './electrons.js';
import { aim, createGl, draw, even, program, solid, target, texture } from './gl.js';
import { SAMPLES, STEP } from './grid.js';
import { BALL, BALLS, CLOUD, COPY, DEVELOP, DOT, DOTS, FIELD, FULLSCREEN, MARK, MARKS, NOISE, ORBITAL, SHRINK, SPREAD } from './shaders.js';
import { HIGH, TABLE, WIDE } from './sums.js';

const HALOS = 5;
/** Draws only what the scene holds. Programs for the deeper levels are compiled after the page has opened. */
export function createRenderer(canvas) {
  const gl = createGl(canvas); if (!gl) return null;
  const SOURCES = { cloud: [FULLSCREEN, CLOUD], dots: [DOTS, DOT], shrink: [FULLSCREEN, SHRINK], spread: [FULLSCREEN, SPREAD], develop: [FULLSCREEN, DEVELOP], marks: [MARKS, MARK], orbital: [FULLSCREEN, ORBITAL], balls: [BALLS, BALL], field: [FULLSCREEN, FIELD], copy: [FULLSCREEN, COPY], noise: [FULLSCREEN, NOISE] };
  const made = {}, first = ['cloud', 'dots', 'shrink', 'spread', 'develop', 'marks'], start = (name) => (made[name] ??= Object.assign(program(gl, ...SOURCES[name]), { sure: false }));
  const get = (name) => { const p = start(name); if (!p.sure) { p.check(); p.sure = true; } return p; };
  first.forEach(start);
  const plain = gl.createVertexArray();
  const list = (parts, each) => { // values for many equal shapes: parts of 4 or 2 numbers
    const array = gl.createVertexArray(), buffer = gl.createBuffer(), stride = parts.reduce((a, b) => a + b) * 4; gl.bindVertexArray(array); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); let offset = 0;
    parts.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, offset); gl.vertexAttribDivisor(i, each); offset += n * 4; }); gl.bindVertexArray(plain);
    return { array, count: 0, fill(data, count) { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); this.count = count; } };
  };
  const spots = list([4, 2], 0), balls = list([4, 4], 1), marks = list([4, 4], 1); gl.bindVertexArray(plain);
  const table = (w, h) => texture(gl, gl.RGBA16F, w, h), sums = table(WIDE, HIGH), radial = table(SAMPLES, 1); let noise, image, soft, halos = [];
  const put = (t, w, h, data) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, data); };
  const blend = (a, b, run) => { gl.enable(gl.BLEND); gl.blendFunc(a, b); run(); gl.disable(gl.BLEND); };
  const many = (l) => { gl.bindVertexArray(l.array); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, l.count); gl.bindVertexArray(plain); };

  return {
    gl, passes: [],
    get compiled() { return first.filter((n) => made[n].done).length / first.length; },
    /** Starts compiling the rest, in the background. */
    warm() { Object.keys(SOURCES).forEach(start); },
    has(name) { return start(name).done; },
    resize(width, height) {
      [width, height] = [even(width), even(height)]; if (image?.width === width && image.height === height) return;
      [image, soft, ...halos].forEach((t) => t?.free()); soft = null; canvas.width = width; canvas.height = height; image = target(gl, gl.BRIGHT, width, height);
      halos = Array.from({ length: HALOS }, (_, i) => target(gl, gl.BRIGHT, Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1))));
    },
    setSums: (data) => put(sums, WIDE, HIGH, data),
    setDots: (data) => spots.fill(data, dots),
    setRadial(values) { const d = new Float32Array(SAMPLES * 4); values.forEach((v, i) => { d[i * 4] = v; }); put(radial, SAMPLES, 1, d); },
    /** scene: camera, cut, cloud, dots { tones, grow, signed }, orbital, balls [Float32Array, count, depth], field, marks [Float32Array, count]. What is missing is not drawn. */
    render(scene) {
      if (gl.isContextLost()) return; const c = scene.camera, uLog = Math.log(c.span), uPixels = image.height; this.passes = [];
      const eye = { uEye: c.eye, uRight: c.right, uUp: c.up, uAhead: c.ahead, uLens: c.lens, uShift: c.shift }, place = { ...eye, uCentre: c.centre, uLog };
      gl.bindVertexArray(plain); get('cloud').use({ ...place, uSums: sums, uCut: scene.cut, uCloud: scene.cloud, uTable: TABLE }); draw(gl, image); if (scene.cloud) this.passes.push('cloud');
      if (scene.dots && spots.count) {
        const p = get('dots'); p.use({ ...place, uCut: scene.cut, uPixels, uGrow: scene.dots.grow, uSigned: scene.dots.signed ? 1 : 0, ...Object.fromEntries(scene.dots.tones.map((t, i) => [`uShells[${i}]`, t])) });
        blend(gl.ONE, gl.ONE, () => { gl.bindVertexArray(spots.array); gl.drawArrays(gl.POINTS, 0, spots.count); gl.bindVertexArray(plain); }); this.passes.push('dots');
      }
      if (scene.orbital) { const { reach, level, kind, show, plus, minus } = scene.orbital; get('orbital').use({ ...place, uRadial: radial, uTable: TABLE_1D, uReach: reach / c.span, uLevel: level, uKind: kind, uShow: show, uPlus: plus, uMinus: minus }); blend(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, () => draw(gl, image)); this.passes.push('orbital'); }
      if (scene.balls) { const [data, count, uDepth] = scene.balls; balls.fill(data, count); get('balls').use({ ...eye, uDepth }); aim(gl, image); blend(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, () => many(balls)); this.passes.push('balls'); }
      if (scene.field) {
        noise ??= solid(gl, 64, (uDepth) => get('noise').use({ uDepth })); soft ??= target(gl, gl.BRIGHT, image.width >> 1, image.height >> 1);
        const f = scene.field; get('field').use({ ...eye, uNoise: noise, uCentre: f.centre, uQuark0: f.quarks[0], uQuark1: f.quarks[1], uQuark2: f.quarks[2], uTone: f.tone, uRadius: f.radius, uSpan: c.span, uTime: f.time, uShow: f.show, uField: f.field }); draw(gl, soft);
        get('copy').use({ uFrom: soft.image }); aim(gl, image); blend(gl.ONE, gl.ONE, () => gl.drawArrays(gl.TRIANGLES, 0, 3)); this.passes.push('field');
      } else if (soft) { soft.free(); soft = null; }
      if (scene.marks?.[1]) { marks.fill(...scene.marks); get('marks').use({ ...eye, uPixels }); aim(gl, image); blend(gl.ONE, gl.ONE, () => many(marks)); this.passes.push('marks'); }
      halos.forEach((to, i) => { const from = halos[i - 1] ?? image; get('shrink').use({ uFrom: from.image, uTexel: [1 / from.width, 1 / from.height] }); draw(gl, to); });
      blend(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, () => { for (let i = HALOS - 1; i > 0; i--) { const from = halos[i]; get('spread').use({ uFrom: from.image, uTexel: [1 / from.width, 1 / from.height], uShare: 0.6 }); draw(gl, halos[i - 1]); } });
      get('develop').use({ uImage: image.image, uHalo: halos[0].image }); draw(gl, null);
    },
    /** Forgets what only the deep levels need. */
    rest() { if (noise) { gl.deleteTexture(noise); noise = null; } },
  };
}



const TABLE_1D = [START - STEP / 2, SAMPLES * STEP, 0, 0];
