import { COUNT } from './drift.js';
import { aim, createGl, draw, even, program, solid, target } from './gl.js';
import { CELL, DEVELOP, DRIFT, FULLSCREEN, NOISE, SHRINK, SPECK, SPREAD, WATER } from './shaders.js';

const HALOS = 6;
const halves = (name, { off, r, soft }) => ({ [name]: [...off, r], [`${name}Soft`]: Math.max(soft, 1e-4) });

/** floating: the specks, see drift.js. */
export function createRenderer(canvas, floating) {
  const gl = createGl(canvas);
  if (!gl) return null;
  const full = (fragment) => program(gl, FULLSCREEN, fragment);
  const programs = { noise: full(NOISE), water: full(WATER), drift: program(gl, DRIFT, SPECK), cell: full(CELL), shrink: full(SHRINK), spread: full(SPREAD), develop: full(DEVELOP) };
  const plain = gl.createVertexArray(), specks = gl.createVertexArray(), traits = gl.createBuffer(), moved = gl.createBuffer(); let known = -1;
  gl.bindVertexArray(specks);
  const perSpeck = (at, stride, offset) => { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 3, gl.FLOAT, false, stride, offset); gl.vertexAttribDivisor(at, 1); };
  gl.bindBuffer(gl.ARRAY_BUFFER, traits); gl.bufferData(gl.ARRAY_BUFFER, floating.traits, gl.STATIC_DRAW); [0, 1, 2].forEach((i) => perSpeck(i, 36, i * 12));
  gl.bindBuffer(gl.ARRAY_BUFFER, moved); gl.bufferData(gl.ARRAY_BUFFER, floating.moved, gl.DYNAMIC_DRAW); perSpeck(3, 12, 0);
  gl.bindVertexArray(plain);
  let noise, water, image, halos = [], frames = 0;

  return {
    gl,
    /** Share of the programs the browser has finished compiling, 0 to 1. */
    get compiled() { const all = Object.values(programs); return all.filter((p) => p.done).length / all.length; },
    /** Once all programs are compiled: checks them and draws the noise. */
    prepare() {
      Object.values(programs).forEach((p) => p.check());
      noise = solid(gl, 128, (uDepth) => programs.noise.use({ uDepth }));
    },
    resize(width, height) {
      [width, height] = [even(width), even(height)];
      if (image?.width === width && image.height === height) return;
      [water, image, ...halos].forEach((t) => t?.free());
      canvas.width = width; canvas.height = height;
      water = target(gl, gl.BRIGHT, width, height); image = target(gl, gl.BRIGHT, width, height);
      halos = Array.from({ length: HALOS }, (_, i) => target(gl, gl.BRIGHT, Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1))));
    },
    /** cells: see timeline.js. camera: see view.js. poke: [x, y, z, depth]. clock: seconds. dark: 0 for teal water, 1 for the dark look. murk: 1 for uneven water. */
    render(cells, camera, poke, clock, dark = 0, murk = 0) {
      if (gl.isContextLost()) return;
      const shape = {
        uSkin: [cells.d, cells.k, cells.r, cells.stretch], ...halves('uLeft', cells.left), ...halves('uRightHalf', cells.right), uPoke: poke, uTime: clock, uDark: dark,
        uEye: camera.eye, uRight: camera.right, uUp: camera.up, uAhead: camera.ahead, uLens: camera.lens,
      };
      if (known !== floating.version) { known = floating.version; gl.bindBuffer(gl.ARRAY_BUFFER, moved); gl.bufferSubData(gl.ARRAY_BUFFER, 0, floating.moved); }
      const drift = (uSide, to) => {
        // They keep clear of the cells, but a dent somebody pushes into the skin is no business of theirs.
        programs.drift.use({ ...shape, uPoke: [0, 0, 0, 0], uSide, uPixels: image.height, uNoise: noise });
        aim(gl, to); gl.bindVertexArray(specks); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, COUNT); gl.disable(gl.BLEND); gl.bindVertexArray(plain);
      };
      programs.water.use({ uNoise: noise, uTime: clock, uAspect: image.width / image.height, uDark: dark, uMurk: murk, uDrift: camera.drift }); draw(gl, water);
      drift(1, water);
      programs.cell.use({ ...shape, uHeart: [cells.coreD, cells.coreK, cells.coreR, cells.turn], ...halves('uCoreLeft', cells.coreLeft), ...halves('uCoreRight', cells.coreRight), uFour: cells.four, uSize: [image.width, image.height], uWater: water.image, uNoise: noise }); draw(gl, image);
      drift(0, image);
      halos.forEach((to, i) => { const from = halos[i - 1] ?? image; programs.shrink.use({ uFrom: from.image, uTexel: [1 / from.width, 1 / from.height] }); draw(gl, to); });
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      for (let i = HALOS - 1; i > 0; i--) { const from = halos[i]; programs.spread.use({ uFrom: from.image, uTexel: [1 / from.width, 1 / from.height], uShare: 0.6 }); draw(gl, halos[i - 1]); }
      gl.disable(gl.BLEND);
      programs.develop.use({ uImage: image.image, uHalo: halos[0].image, uGrain: frames++ % 997, uDark: dark }); draw(gl, null);
    },
  };
}
