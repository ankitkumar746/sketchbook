// The loading screen in index.html: a stem that grows as the page arrives.
const box = document.querySelector('.loading');
const FILES = { 'skull.glb': 1200, 'moss.bin': 144, 'garden.json': 74 }; // rough sizes in kB, only used to show progress
const TOTAL = Object.values(FILES).reduce((a, b) => a + b);
const got = {};
let shown = 0;

/** 0 to 1. Never goes back. */
export function progress(x) {
  if (x <= shown) return;
  shown = Math.min(1, x);
  box.style.setProperty('--done', shown.toFixed(3));
  box.setAttribute('aria-valuenow', Math.round(shown * 100));
}
/** Fetches a file and counts it as it comes in. Files make up most of the wait; the rest is getting the scene ready to draw. */
export async function load(base, name) {
  const r = await fetch(base + name);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  const chunks = [], reader = r.body.getReader();
  let size = 0;
  for (let part; !(part = await reader.read()).done;) {
    chunks.push(part.value); size += part.value.length;
    got[name] = Math.min(FILES[name], size / 1024);
    progress(0.12 + 0.68 * Object.values(got).reduce((a, b) => a + b) / TOTAL);
  }
  return new Response(new Blob(chunks));
}
export const frame = () => new Promise((done) => requestAnimationFrame(done));
/** Waits until the graphics chip has finished what it was given and frames come at an even pace, but never long. */
export async function steady(gl, limit = 2000) {
  const start = performance.now(), fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  let even = 0, last = await frame();
  while (even < 6 && performance.now() - start < limit) {
    const now = await frame(), drawn = !fence || gl.isContextLost() || gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED;
    even = drawn && now - last < 50 ? even + 1 : 0;
    last = now;
  }
}
