// Checks the page in a real browser: the graphics card against the tested maths in src/kerr.js, then every control and fallback.
// Needs `npm run dev` and `npx playwright install chromium`.   node tools/check.mjs [address]
import { chromium } from 'playwright';
import { observer, startRay, trace } from '../src/kerr.js';
import { SPIN } from '../src/shaders.js';

const url = process.argv[2] ?? 'http://localhost:5173/', mac = process.platform === 'darwin' ? ['--use-angle=metal'] : [];
const browser = await chromium.launch({ args: [...mac, '--enable-gpu'] });
let failed = 0;
const ok = (name, good, info = '') => { console.log(`${good ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `   ${info}` : ''}`); if (!good) failed++; };
async function open(query = '', { init, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 750 }, ...options }), page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  if (init) await page.addInitScript(init);
  await page.goto(url + query); await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 15000 });
  return page;
}
const close = (page) => page.context().close();
const state = (page) => page.evaluate(() => ({ ...gargantuan.view.now, look: gargantuan.look }));

// 1. The graphics card finds the same paths as kerr.js.
{
  const page = await open(), W = 96, H = 60;
  for (const at of [{ r: 60, theta: 1.457 }, { r: 30, theta: 0.5 }, { r: 170, theta: 2.6 }]) {
    const view = { ...at, azimuth: 0, lens: at.r > 100 ? 0.09 : 0.2, tilt: -0.15, centre: [0.2, 0.1], density: 1 };
    const [hits, sky] = await page.evaluate(([v, w, h]) => ['vec4(ray.r, float(ray.hits))', 'vec4(ray.sky, ray.free ? 1.0 : 0.0)'].map((what) => [...gargantuan.renderer.probe(v, w, h, what)]), [view, W, H]);
    const o = observer(SPIN, view.r, view.theta), offR = [], offSky = []; let other = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const px = (((x + 0.5) / W) * 2 - 1 - view.centre[0]) * (W / H), py = ((y + 0.5) / H) * 2 - 1 - view.centre[1], c = Math.cos(view.tilt), s = Math.sin(view.tilt);
      const qx = (c * px - s * py) * view.lens, qy = (s * px + c * py) * view.lens, n = Math.hypot(1, qx, qy);
      const ray = trace(SPIN, startRay(o, [-1 / n, -qy / n, qx / n])), i = (y * W + x) * 4;
      if (Boolean(ray.sky) !== sky[i + 3] > 0.5 || Math.min(ray.hits.length, 3) !== Math.min(hits[i + 3], 3)) { other++; continue; }
      if (ray.sky) offSky.push(Math.hypot(...ray.sky.map((v, k) => v - sky[i + k])));
      ray.hits.slice(0, 1).forEach((hit) => { if (hit.r < 30) offR.push(Math.abs(hit.r - hits[i])); });
    }
    const most = (list) => list.sort((a, b) => a - b)[Math.floor(list.length * 0.98)];
    ok(`same light paths from r = ${at.r}`, other <= W * H * 0.004 && most(offSky) < 5e-4 && most(offR) < 0.02, `sky ${most(offSky).toExponential(1)}, gas ${most(offR).toExponential(1)}, different ${other} of ${W * H}`);
  }

  // 2. Controls.
  const home = await state(page);
  await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(700, 380, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(900);
  const dragged = await state(page);
  ok('dragging goes round it', Math.abs(dragged.azimuth - home.azimuth) > 0.4 && Math.abs(dragged.theta - home.theta) > 0.1);
  ok('the hint goes away', await page.evaluate(() => { const e = document.querySelector('.hint'); return getComputedStyle(e).opacity < 0.05 || getComputedStyle(e).visibility === 'hidden'; }));
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 90);
  await page.waitForTimeout(900); const away = await state(page);
  ok('scrolling moves away, up to a limit', away.r > 160 && away.r <= 170, away.r.toFixed(1));
  await page.mouse.dblclick(500, 300); await page.waitForTimeout(1500); const back = await state(page);
  ok('double-click goes back', Math.abs(back.r - 60) < 0.5 && Math.abs(back.theta - 1.457) < 0.01);
  await page.focus('canvas'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('-'); await page.waitForTimeout(900); const keyed = await state(page);
  ok('keys work', keyed.r > 64 && Math.abs(keyed.azimuth - back.azimuth) > 0.1);
  await page.click('label:has([value=true])'); await page.waitForTimeout(700); const half = (await state(page)).look;
  await page.waitForTimeout(1500); const full = (await state(page)).look;
  ok('the switch fades between the looks', half > 0.1 && half < 0.95 && full === 1, half.toFixed(2));
  ok('the look is in the address', page.url().includes('look=true'));
  ok('no errors', page.errors.length === 0, page.errors[0]);

  // 3. If the graphics card drops the page, it starts again.
  const again = page.waitForNavigation({ timeout: 8000 }).then(() => true, () => false);
  await page.evaluate(() => gargantuan.renderer.gl.getExtension('WEBGL_lose_context').loseContext());
  ok('recovers from a lost graphics context', await again && await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 15000 }).then(() => true, () => false));
  await close(page);
}

// 4. Phones.
for (const [name, width, height] of [['phone', 390, 844], ['phone on its side', 844, 390], ['small phone', 320, 568]]) {
  const page = await open('', { viewport: { width, height }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const fit = await page.evaluate(() => { const c = gargantuan.renderer.gl.canvas; return { pixels: c.width * c.height, wide: document.documentElement.scrollWidth <= innerWidth, inside: [...document.querySelectorAll('h1, form, .hint')].every((e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight; }) }; });
  ok(`${name}: everything fits`, fit.wide && fit.inside && fit.pixels < 2.25e6, `${(fit.pixels / 1e6).toFixed(2)} M pixels`);
  if (name === 'phone') {
    await page.evaluate(() => { const c = document.querySelector('canvas'); c.setPointerCapture = () => {}; const send = (type, id, x) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: 300, bubbles: true })); send('pointerdown', 1, 180); send('pointerdown', 2, 220); send('pointermove', 1, 120); send('pointermove', 2, 280); send('pointerup', 1, 120); send('pointerup', 2, 280); });
    await page.waitForTimeout(900); const { r } = await state(page);
    ok('phone: the hint says pinch', (await page.evaluate(() => document.querySelector('.hint').innerText)).includes('. Pinch to'));
    ok('phone: pinching open moves closer', r < 45, r.toFixed(1));
  }
  ok(`${name}: no errors`, page.errors.length === 0, page.errors[0]);
  await close(page);
}

// 5. Loading: nothing else shows until the picture is there; if the script cannot be fetched, the still picture shows.
{
  const context = await browser.newContext({ viewport: { width: 1200, height: 750 } }), page = await context.newPage();
  await page.goto(`${url}?loading=1.5`); await page.waitForFunction(() => document.querySelector('.loading').getAttribute('aria-valuenow') >= 90, null, { timeout: 15000 });
  const seen = () => page.evaluate(() => Object.fromEntries(['.loading', 'canvas', 'main', '.hint'].map((q) => [q, getComputedStyle(document.querySelector(q)).visibility])));
  const during = await seen(); await page.waitForFunction(() => document.documentElement.classList.contains('ready')); await page.waitForTimeout(1100); const after = await seen();
  ok('only the ring shows while loading', during['.loading'] === 'visible' && ['canvas', 'main', '.hint'].every((q) => during[q] === 'hidden'));
  ok('then the page, without the ring', after['.loading'] === 'hidden' && ['canvas', 'main', '.hint'].every((q) => after[q] === 'visible'));
  await page.route('**/main.js*', (r) => r.abort()); await page.goto(url).catch(() => {});
  ok('no script: does not load for ever', await page.waitForFunction(() => document.documentElement.classList.contains('flat'), null, { timeout: 4000 }).then(() => true, () => false));
  await context.close();
}
// Graphics chips that only offer the larger colour format.
{
  const page = await open('', { init: () => { const real = WebGL2RenderingContext.prototype.getExtension; WebGL2RenderingContext.prototype.getExtension = function (name) { return name === 'EXT_color_buffer_float' ? null : real.call(this, name); }; } });
  const lit = await page.evaluate(() => { const { gl } = gargantuan.renderer; gargantuan.renderer.render(gargantuan.view.frame(innerWidth, innerHeight), { look: 0, clock: 60, moving: true }); const px = new Uint8Array(4); gl.readPixels(gl.canvas.width * 0.6, gl.canvas.height * 0.52, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[0]; });
  ok('works with the larger colour format', lit > 60 && page.errors.length === 0, `${lit} ${page.errors[0] ?? ''}`);
  await close(page);
}

// 6. Reduced motion: nothing moves by itself, and drawing stops once the picture is sharp.
{
  const page = await open('', { reducedMotion: 'reduce', init: () => { const real = window.requestAnimationFrame.bind(window); window.asked = 0; window.requestAnimationFrame = (f) => { window.asked++; return real(f); }; } });
  const clock = await page.evaluate(() => gargantuan.clock); await page.waitForTimeout(2500);
  const before = await page.evaluate(() => asked); await page.waitForTimeout(700); const after = await page.evaluate(() => asked);
  ok('reduced motion: still, and stops drawing', clock === await page.evaluate(() => gargantuan.clock) && before === after, `${before} frames`);
  await page.keyboard.press('Tab'); await page.focus('canvas'); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(300);
  ok('reduced motion: still answers to keys', (await page.evaluate(() => asked)) > after);
  await close(page);
}

// 7. Without WebGL2 a picture is shown.
{
  const page = await open('', { init: () => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgl2' ? null : real.call(this, kind, ...rest); }; } });
  const shown = await page.evaluate(async () => { const m = [document.body, document.documentElement, document.querySelector('canvas')].map((e) => getComputedStyle(e).backgroundImage).find((b) => b.includes('poster')); if (!m) return 'no picture set'; const i = new Image(); i.src = m.slice(5, -2); try { await i.decode(); return i.naturalWidth; } catch { return 'picture missing'; } });
  ok('without WebGL2: the picture', shown > 1000, shown);
  ok('without WebGL2: no errors', page.errors.length === 0, page.errors[0]);
  await close(page);
}
await browser.close();
console.log(failed ? `${failed} failed` : 'all good'); process.exit(failed ? 1 : 0);
