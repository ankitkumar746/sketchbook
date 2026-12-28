// The little of WebGL2 this page needs.
export function createGl(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  // Bright colours need more than 8 bits. Some phones may only draw into the larger of the two formats.
  const small = gl.getExtension('EXT_color_buffer_float'), large = gl.getExtension('EXT_color_buffer_half_float');
  gl.BRIGHT = small ? gl.R11F_G11F_B10F : gl.RGBA16F;
  return small || large ? gl : null;
}

export function program(gl, vertex, fragment) {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  const at = {};
  return {
    /** Browsers compile in the background; asking for the result too early would freeze the page. */
    get done() { const x = gl.getExtension('KHR_parallel_shader_compile'); return !x || gl.getProgramParameter(p, x.COMPLETION_STATUS_KHR); },
    check() { if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join('\n') || gl.getProgramInfoLog(p)); },
    /** values: numbers, lists of 2 to 4 numbers, or textures (solid ones as made by `solid`). */
    use(values) {
      gl.useProgram(p); let unit = 0;
      for (const [name, v] of Object.entries(values)) {
        const l = (at[name] ??= gl.getUniformLocation(p, name));
        if (v instanceof WebGLTexture) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(v.solid ? gl.TEXTURE_3D : gl.TEXTURE_2D, v); gl.uniform1i(l, unit++); }
        else if (typeof v === 'number') gl.uniform1f(l, v);
        else gl[`uniform${v.length}f`](l, ...v);
      }
    },
  };
}

export function texture(gl, format, width, height, { mips = 1, wrap = gl.CLAMP_TO_EDGE, data } = {}) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, mips, format, width, height);
  if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.FLOAT, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

/** Something to draw into. formats: one, or several to be drawn at once. */
export function target(gl, formats, width, height, options) {
  const images = [formats].flat().map((format) => texture(gl, format, width, height, options)), frame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  images.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  gl.drawBuffers(images.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  return { image: images[0], images, frame, width, height, free() { images.forEach((t) => gl.deleteTexture(t)); gl.deleteFramebuffer(frame); } };
}

/** A block of size³ values that repeats in every direction, drawn slice by slice. paint(depth 0..1) draws one slice. */
export function solid(gl, size, paint) {
  const t = gl.createTexture(), frame = gl.createFramebuffer(); t.solid = true;
  gl.bindTexture(gl.TEXTURE_3D, t); gl.texStorage3D(gl.TEXTURE_3D, Math.log2(size) + 1, gl.RGBA8, size, size, size);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, size, size);
  for (let i = 0; i < size; i++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, i); paint((i + 0.5) / size); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  gl.deleteFramebuffer(frame); gl.bindTexture(gl.TEXTURE_3D, t); gl.generateMipmap(gl.TEXTURE_3D);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT);
  return t;
}

/** Draws over the whole of `to`, or over the screen. */
export function draw(gl, to) { aim(gl, to); gl.drawArrays(gl.TRIANGLES, 0, 3); }
export function aim(gl, to) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, to?.frame ?? null);
  gl.viewport(0, 0, to?.width ?? gl.drawingBufferWidth, to?.height ?? gl.drawingBufferHeight);
}
/** Whole pairs of pixels: the graphics card compares neighbours two by two, and a lone last row has none. */
export const even = (x) => 2 * Math.max(1, Math.round(x / 2));
