// The loading screen in index.html: a shell that draws itself round a nucleus as the page gets ready.
const box = document.querySelector('.loading');
let shown = 0;
/** 0 to 1. Never goes back. */
export function progress(x) {
  if (x <= shown) return;
  shown = Math.min(1, x); box.style.setProperty('--done', shown.toFixed(3)); box.setAttribute('aria-valuenow', Math.round(shown * 100));
}
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));
export const nextFrame = () => new Promise((done) => requestAnimationFrame(done));
/** Waits until the graphics chip has finished everything it was given, but never long. */
export async function drawn(gl, limit = 2000) {
  const start = performance.now(), fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
  while (fence && !gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - start < limit) await nextFrame();
}
