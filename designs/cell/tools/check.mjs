// Checks the page in a real browser: the loop, every control and every fallback.
// Needs `npm run dev` and `npx playwright install chromium`.   node tools/check.mjs [address]
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:5173/', mac = process.platform === 'darwin' ? ['--use-angle=metal'] : [];
const browser = await chromium.launch({ args: [...mac, '--enable-gpu'] });
let failed = 0;
const ok = (name, good, info = '') => { console.log(`${good ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `   ${info}` : ''}`); if (!good) failed++; };
const ready = (page) => page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 15000 });
async function open(query = '', { init, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 750 }, ...options }), page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  if (init) await page.addInitScript(init);
  await page.goto(url + query); await ready(page);
  return page;
}
const close = (page) => page.context().close();
const state = (page) => page.evaluate(() => ({ yaw: cell.view.yaw, pitch: cell.view.pitch, clock: cell.clock, dent: Math.abs(cell.poke.now[3]), playing: cell.playing }));

// 1. The whole loop, drawn small: from one picture to the next nothing may change much more than just before or after.
{
  const page = await open('?t=0', { viewport: { width: 480, height: 300 } });
  const change = await page.evaluate(async () => {
    const { renderer, camera, state } = cell, { gl } = renderer, w = gl.canvas.width, h = gl.canvas.height, out = []; let last;
    for (let i = 0; i <= 640; i++) {
      const t = i / 20, now = new Uint8Array(w * h * 4); renderer.render(state(t), camera(), [0, 0, 0, 0], t); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, now);
      if (last) { let sum = 0; for (let k = 1; k < now.length; k += 4) sum += Math.abs(now[k] - last[k]); out.push(sum / (w * h)); }
      last = now; if (i % 40 === 0) await new Promise((r) => setTimeout(r));
    }
    return out;
  });
  const jumps = change.map((c, i) => ({ t: (i + 1) / 20, by: c / Math.max(...[-4, -3, 3, 4].map((k) => change[i + k] ?? 0)) })).filter((j) => j.by > 1.8);
  ok('nothing pops during the loop, or where it starts again', jumps.length === 0, jumps.slice(0, 5).map((j) => `${j.t} s: x${j.by.toFixed(1)}`).join(', ') || `most ${Math.max(...change).toFixed(1)} of 255`);
  await close(page);
}
// 2. Controls.
{
  const page = await open();
  const a = await state(page); await page.waitForTimeout(500); ok('it plays by itself', (await state(page)).clock > a.clock + 0.3);
  await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(600, 360, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(900);
  const dragged = await state(page); ok('dragging looks round', Math.abs(dragged.yaw) > 0.3 && Math.abs(dragged.pitch) > 0.1 && dragged.dent === 0);
  await page.mouse.dblclick(20, 20); await page.waitForTimeout(1300); ok('double-click goes back', Math.abs((await state(page)).yaw) < 0.01);
  await page.mouse.click(330, 400); let most = 0; for (let i = 0; i < 8; i++) { await page.waitForTimeout(30); most = Math.max(most, (await state(page)).dent); }
  ok('a tap dents the skin', most > 0.05, most.toFixed(2)); await page.waitForTimeout(2600); ok('and it settles', (await state(page)).dent < 0.002);
  await page.click('button'); const p1 = await state(page); await page.waitForTimeout(400); const p2 = await state(page);
  ok('the button pauses', p1.clock === p2.clock && !p2.playing && (await page.innerText('button')) === 'Play');
  await page.focus('canvas'); await page.keyboard.press(' '); await page.waitForTimeout(300); ok('the space bar goes on', (await state(page)).playing);
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(700); ok('arrow keys look round', Math.abs((await state(page)).yaw) > 0.1);
  ok('no errors', page.errors.length === 0, page.errors[0]);
  const again = page.waitForNavigation({ timeout: 8000 }).then(() => true, () => false);
  await page.evaluate(() => cell.renderer.gl.getExtension('WEBGL_lose_context').loseContext());
  ok('recovers from a lost graphics context', await again && await ready(page).then(() => true, () => false));
  await close(page);
}
// 3. Phones.
for (const [name, width, height] of [['phone', 390, 844], ['phone on its side', 844, 390], ['small phone', 320, 568]]) {
  const page = await open('?t=0', { viewport: { width, height }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const fit = await page.evaluate(() => {
    const c = cell.renderer.gl.canvas, { eye, right, up, ahead, lens } = cell.camera(), s = cell.state(0), dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
    const cells = [-s.d, s.d].flatMap((x) => { const to = [x - eye[0], -eye[1], -eye[2]], deep = dot(to, ahead); return [Math.abs(dot(to, right)) + s.r, Math.abs(dot(to, up)) + s.r].map((v, i) => v / deep / lens[i]); });
    return { pixels: c.width * c.height, cells: Math.max(...cells), inside: [...document.querySelectorAll('h1, button')].every((e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight; }) };
  });
  ok(`${name}: everything fits`, fit.inside && fit.cells < 1.01 && fit.pixels < 1.65e6 && page.errors.length === 0, `cells reach ${(fit.cells * 100).toFixed(0)}% of the way to the edge, ${(fit.pixels / 1e6).toFixed(2)} M pixels ${page.errors[0] ?? ''}`);
  if (name === 'phone') { await page.touchscreen.tap(195, 250); await page.waitForTimeout(60); ok('phone: a tap dents the skin', (await state(page)).dent > 0.02); }
  await close(page);
}
// 4. Loading: nothing else shows until the picture is there; if the script cannot be fetched, the still picture shows.
{
  const context = await browser.newContext(), page = await context.newPage();
  const seen = () => page.evaluate(() => Object.fromEntries(['.loading', 'canvas', 'main'].map((q) => [q, getComputedStyle(document.querySelector(q)).visibility])));
  await page.goto(`${url}?loading=1.2`); await page.waitForFunction(() => document.querySelector('.loading').getAttribute('aria-valuenow') >= 80, null, { timeout: 15000 });
  const during = await seen(); await ready(page); await page.waitForTimeout(1100); const after = await seen();
  ok('only the loading screen shows while loading', during['.loading'] === 'visible' && during.canvas === 'hidden' && during.main === 'hidden');
  ok('then only the page', after['.loading'] === 'hidden' && after.canvas === 'visible' && after.main === 'visible');
  await page.route('**/main.js*', (r) => r.abort()); await page.goto(url).catch(() => {});
  ok('no script: does not load for ever', await page.waitForFunction(() => document.documentElement.classList.contains('flat'), null, { timeout: 4000 }).then(() => true, () => false));
  await context.close();
}
// 5. Graphics chips that only offer the larger colour format.
{
  const page = await open('?t=2', { init: () => { const real = WebGL2RenderingContext.prototype.getExtension; WebGL2RenderingContext.prototype.getExtension = function (name) { return name === 'EXT_color_buffer_float' ? null : real.call(this, name); }; } });
  const lit = await page.evaluate(() => { const { gl } = cell.renderer; cell.renderer.render(cell.state(2), cell.camera(), [0, 0, 0, 0], 2); const px = new Uint8Array(4); gl.readPixels(gl.canvas.width / 2, gl.canvas.height * 0.95, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[2]; });
  ok('works with the larger colour format', lit > 60 && page.errors.length === 0, `${lit} ${page.errors[0] ?? ''}`); await close(page);
}
// 6. Less motion: opens paused, stops drawing, and plays only when asked.
{
  const page = await open('', { reducedMotion: 'reduce', init: () => { const real = window.requestAnimationFrame.bind(window); window.asked = 0; window.requestAnimationFrame = (f) => { window.asked++; return real(f); }; } });
  await page.waitForTimeout(900); const a = await page.evaluate(() => asked); await page.waitForTimeout(500); const b = await page.evaluate(() => asked);
  ok('less motion: opens paused and stops drawing', a === b && !(await state(page)).playing && (await page.innerText('button')) === 'Play');
  await page.click('button'); await page.waitForTimeout(300); ok('less motion: Play plays', (await page.evaluate(() => asked)) > b + 5); await close(page);
}
// 7. Without WebGL2 a picture is shown.
{
  const page = await open('', { init: () => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgl2' ? null : real.call(this, kind, ...rest); }; } });
  const shown = await page.evaluate(async () => { const m = getComputedStyle(document.body).backgroundImage, i = new Image(); i.src = m.slice(5, -2); try { await i.decode(); return i.naturalWidth; } catch { return 'picture missing'; } });
  ok('without WebGL2: the picture', shown > 1000 && page.errors.length === 0, shown); await close(page);
}
await browser.close();
console.log(failed ? `${failed} failed` : 'all good'); process.exit(failed ? 1 : 0);
