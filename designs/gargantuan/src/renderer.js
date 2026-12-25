import { createGl, draw, even, program, target, texture } from './gl.js';
import { glowTable, SIZE } from './light.js';
import { observer } from './kerr.js';
import { DEVELOP, FULLSCREEN, GAS_ALONG, SHRINK, SPIN, SPREAD, STREAKS, paths } from './shaders.js';

const HALOS = 7;
const STRIPS = 4;     // while the camera stands still, one strip of the picture gets fresh light paths per frame
const ROUGH = 0.75;   // share of the width and height that is drawn while the camera moves
const halton = (i, base) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); } return r; };

const camera = (o, view, width, height) => ({
  uAt: [o.r, o.s, o.z, view.azimuth], uPlace: [o.rho, o.delta, o.alpha, o.omega], uPomega: o.pomega,
  uSize: [width, height], uCentre: view.centre, uLens: [view.lens, Math.cos(view.tilt), Math.sin(view.tilt), width / innerWidth],
});

export function createRenderer(canvas) {
  const gl = createGl(canvas);
  if (!gl) return null;
  const programs = { streaks: program(gl, FULLSCREEN, STREAKS), paths: program(gl, FULLSCREEN, paths()), gas: program(gl, FULLSCREEN, GAS_ALONG), shrink: program(gl, FULLSCREEN, SHRINK), spread: program(gl, FULLSCREEN, SPREAD), develop: program(gl, FULLSCREEN, DEVELOP) };
  gl.bindVertexArray(gl.createVertexArray());
  let streaks, table, known, image, halos = [], frames = 0, part = 1;

  return {
    gl,
    /** Share of the programs the browser has finished compiling, 0 to 1. */
    get compiled() { const all = Object.values(programs); return all.filter((p) => p.done).length / all.length; },
    /** Once all programs are compiled: checks them and draws the streaks. */
    prepare() {
      Object.values(programs).forEach((p) => p.check());
      const mips = 11, t = target(gl, gl.RGBA8, 2048, 1024, { mips, wrap: gl.REPEAT });
      programs.streaks.use({}); draw(gl, t);
      gl.bindTexture(gl.TEXTURE_2D, t.image); gl.generateMipmap(gl.TEXTURE_2D);
      const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      gl.deleteFramebuffer(t.frame);
      streaks = t.image; table = texture(gl, gl.RGBA16F, SIZE, 1, { data: glowTable() });
    },
    resize(width, height) {
      [width, height] = [even(width), even(height)];
      if (image?.width === width && image.height === height) return;
      [known, image, ...halos].forEach((t) => t?.free());
      canvas.width = width; canvas.height = height; frames = 0;
      known = target(gl, [gl.RGBA16UI, gl.RGBA16UI, gl.BRIGHT], width, height);
      image = target(gl, gl.RGBA16F, width, height);
      halos = Array.from({ length: HALOS }, (_, i) => target(gl, gl.BRIGHT, Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1))));
    },
    /**
     * view: { r, theta, azimuth, lens, tilt, centre: [x, y] }, look: 0 film .. 1 true, clock: time for the gas,
     * heat: temperature of the hottest gas in the true look, in kelvin.
     * moving: the camera is not where it was. Still pictures get sharper over the next frames.
     */
    render(view, { look, clock, moving, heat = 11000, exposure = 1 }) {
      if (gl.isContextLost()) return;
      const share = moving ? ROUGH : 1;
      if (moving || share !== part) frames = 0;
      part = share;
      const o = observer(SPIN, view.r, view.theta), width = even(known.width * part), height = even(known.height * part);
      const strip = frames % STRIPS, turn = Math.floor(frames / STRIPS) + 1;
      programs.paths.use({ ...camera(o, view, width, height), uJitter: frames ? [halton(turn % 64, 2) - 0.5, halton(turn % 64, 3) - 0.5] : [0, 0], uGlow: table });
      if (frames) { gl.enable(gl.SCISSOR_TEST); const y = Math.floor((height * strip) / STRIPS); gl.scissor(0, y, width, Math.floor((height * (strip + 1)) / STRIPS) - y); }
      draw(gl, known, part);
      gl.disable(gl.SCISSOR_TEST);
      programs.gas.use({ uFirst: known.images[0], uSecond: known.images[1], uBehind: known.images[2], uCamera: [o.alpha, o.omega], uTrue: look, uClock: clock, uHeat: heat, uSharp: 0.7, uStreaks: streaks, uGlow: table });
      gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, Math.max(1 / (frames + 1), 1 / 32)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
      draw(gl, image, part);
      gl.disable(gl.BLEND);
      frames++;
      halos.forEach((to, i) => { const from = halos[i - 1] ?? image; programs.shrink.use({ uFrom: from.image, uTexel: [1 / from.width, 1 / from.height], uFirst: i ? 0 : 1, uPart: i ? 1 : part }); draw(gl, to); });
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      for (let i = HALOS - 1; i > 0; i--) { const from = halos[i]; programs.spread.use({ uFrom: from.image, uTexel: [1 / from.width, 1 / from.height], uShare: 0.68 }); draw(gl, halos[i - 1]); }
      gl.disable(gl.BLEND);
      programs.develop.use({ uImage: image.image, uHalo: halos[0].image, uTrue: look, uExposure: exposure, uGrain: frames % 997, uPart: part });
      draw(gl, null);
    },
    /** For checks: what the graphics card finds for one view, as numbers. */
    probe(view, width, height, what = 'vec4(ray.r[0], ray.phi[0], ray.b, ray.free ? 1.0 : 0.0)') {
      const p = program(gl, FULLSCREEN, paths(what)); p.check();
      const o = observer(SPIN, view.r, view.theta), t = target(gl, gl.RGBA32F, width, height), out = new Float32Array(width * height * 4);
      p.use({ ...camera(o, view, width, height), uJitter: [0, 0] });
      draw(gl, t); gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, out); t.free();
      return out;
    },
  };
}
