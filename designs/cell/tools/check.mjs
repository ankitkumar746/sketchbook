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
/** Where the cells are on the page: x, y, radius in pixels, left upper, left lower, right upper, right lower. */
const places = (page) => page.evaluate(() => {
  const s = cell.cells(), { eye, right, up, ahead, lens } = cell.camera(s), dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
  return [[-s.d, s.left], [s.d, s.right]].flatMap(([x, h]) => [1, -1].map((way) => { const to = [x + way * h.off[0] - eye[0], way * h.off[1] - eye[1], way * h.off[2] - eye[2]], deep = dot(to, ahead); return [(0.5 + dot(to, right) / deep / lens[0] / 2) * innerWidth, (0.5 - dot(to, up) / deep / lens[1] / 2) * innerHeight, h.r / deep / lens[1] / 2 * innerHeight]; }));
});
const close = (page) => page.context().close();
const state = (page) => page.evaluate(() => ({ yaw: cell.view.yaw, pitch: cell.view.pitch, clock: cell.clock, dent: Math.abs(cell.poke.now[3]), playing: cell.playing }));

// 1. The whole loops, drawn small: from one picture to the next nothing may change much more than just before or after.
for (const name of ['two', 'four', 'four,dark', 'four,deep']) {
  const page = await open(`?t=0#${name}`, { viewport: { width: 480, height: 300 } });
  const change = await page.evaluate(async () => {
    const { renderer, camera, state, plan, tint } = cell, { gl } = renderer, w = gl.canvas.width, h = gl.canvas.height, out = []; let last;
    for (let i = 0; i <= (plan.round + 1.5) * 20; i++) {
      const t = i / 20, now = new Uint8Array(w * h * 4); const now1 = state(t, plan); renderer.render(now1, camera(now1), [0, 0, 0, 0], t, ...tint); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, now);
      if (last) { let sum = 0; for (let k = 1; k < now.length; k += 4) sum += Math.abs(now[k] - last[k]); out.push(sum / (w * h)); }
      last = now; if (i % 40 === 0) await new Promise((r) => setTimeout(r));
    }
    return out;
  });
  const jumps = change.map((c, i) => ({ t: (i + 1) / 20, by: c / Math.max(...[-4, -3, 3, 4].map((k) => change[i + k] ?? 0)) })).filter((j) => j.by > 1.8);
  ok(`${name}: nothing pops during the loop, or where it starts again`, jumps.length === 0, jumps.slice(0, 5).map((j) => `${j.t} s: x${j.by.toFixed(1)}`).join(', ') || `most ${Math.max(...change).toFixed(1)} of 255`);
  await close(page);
}
// 2. Controls.
{
  const page = await open();
  const a = await state(page); await page.waitForTimeout(500); ok('it plays by itself', (await state(page)).clock > a.clock + 0.3);
  await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(600, 360, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(900);
  const dragged = await state(page); ok('dragging looks round', Math.abs(dragged.yaw) > 0.3 && Math.abs(dragged.pitch) > 0.1 && dragged.dent === 0);
  await page.mouse.dblclick(20, 20); await page.waitForTimeout(1300); ok('double-click goes back', Math.abs((await state(page)).yaw) < 0.01);
  const [spot] = await places(page); await page.mouse.click(spot[0], spot[1]); let most = 0; for (let i = 0; i < 8; i++) { await page.waitForTimeout(30); most = Math.max(most, (await state(page)).dent); }
  ok('a tap dents the skin', most > 0.05, most.toFixed(2)); await page.waitForTimeout(2600); ok('and it settles', (await state(page)).dent < 0.002);
  await page.click('.play'); const p1 = await state(page); await page.waitForTimeout(400); const p2 = await state(page);
  ok('the button pauses', p1.clock === p2.clock && !p2.playing && (await page.innerText('.play')) === 'Play');
  await page.focus('canvas'); await page.keyboard.press(' '); await page.waitForTimeout(300); ok('the space bar goes on', (await state(page)).playing);
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(700); ok('arrow keys look round', Math.abs((await state(page)).yaw) > 0.1);
  // Speed, by hand and with the keys.
  const pace = () => page.evaluate(async () => { const from = cell.clock, t = performance.now(); await new Promise((r) => setTimeout(r, 700)); return (cell.clock - from) / (performance.now() - t) * 1000; });
  await page.locator('input').fill('2.5'); const fast = await pace(), says = await page.innerText('output'); await page.focus('input'); await page.keyboard.press('Home'); const slow = await pace();
  ok('the slider sets the speed', Math.abs(fast - 2.5) < 0.25 && Math.abs(slow - 0.2) < 0.05 && says === '2.5x', `${says}: ${fast.toFixed(2)}, 0.2x: ${slow.toFixed(2)}`);
  await page.click('[value=dark]'); await page.waitForTimeout(1500); const night = await page.evaluate(() => [cell.tint.join(), location.hash]); await page.reload(); await ready(page);
  ok('dark, and a reload keeps the choices', night[0] === '1,0' && night[1] === '#dark,0.2x' && await page.evaluate(() => cell.tint.join() === '1,0' && cell.speed === 0.2));
  await page.click('[value=teal]'); await page.locator('input').fill('1'); await page.waitForTimeout(1500); ok('and back to teal', await page.evaluate(() => cell.tint.join() === '0,0' && location.hash === ''));
  // Two to four and back: the picture may not jump, and the address remembers it.
  const watch = () => page.evaluate(() => new Promise((done) => { const all = []; const f = () => { const s = cell.cells(); all.push([s.d, s.left.off[1], s.right.off[1], s.r, s.stretch, Math.sin(s.turn)]); all.length < 130 ? requestAnimationFrame(f) : done(Math.max(...all.slice(1).flatMap((v, i) => v.map((x, k) => Math.abs(x - all[i][k]))))); }; f(); }));
  for (const [name, hash] of [['four', '#four'], ['two', '']]) {
    const seen = watch(); await page.click(`[value=${name}]`); const step = await seen;
    ok(`changes smoothly to ${name}`, step < 0.06 && await page.evaluate(([n, h]) => cell.plan === cell[n] && location.hash === h && document.querySelector('.cells [aria-pressed=true]').value === n.toLowerCase(), [name.toUpperCase(), hash]), `largest step ${step.toFixed(3)}`);
  }
  ok('no errors', page.errors.length === 0, page.errors[0]);
  const again = page.waitForNavigation({ timeout: 8000 }).then(() => true, () => false);
  await page.evaluate(() => cell.renderer.gl.getExtension('WEBGL_lose_context').loseContext());
  ok('recovers from a lost graphics context', await again && await ready(page).then(() => true, () => false));
  await close(page);
}
// 3. Phones.
for (const cells of ['two', 'four']) for (const [device, width, height] of [['phone', 390, 844], ['phone on its side', 844, 390], ['small phone', 320, 568], ['computer', 1440, 810]]) {
  const name = `${device}, ${cells}`, page = await open(`?t=0#${cells}`, { viewport: { width, height }, deviceScaleFactor: 3, isMobile: device !== 'computer', hasTouch: true });
  const fit = await page.evaluate(() => {
    const c = cell.renderer.gl.canvas, s = cell.cells(), { eye, right, up, ahead, lens } = cell.camera(s), dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
    const cells = [[-s.d, s.left], [s.d, s.right]].flatMap(([x, h]) => [-1, 1].flatMap((way) => { const to = [x + way * h.off[0] - eye[0], way * h.off[1] - eye[1], way * h.off[2] - eye[2]], deep = dot(to, ahead); return [Math.abs(dot(to, right)) + h.r, Math.abs(dot(to, up)) + h.r].map((v, i) => v / deep / lens[i]); }));
    return { pixels: c.width * c.height, cells: Math.max(...cells), inside: [...document.querySelectorAll('h1, button, .speed')].every((e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight; }) };
  });
  ok(`${name}: everything fits`, fit.inside && fit.cells < 1.01 && fit.pixels < 1.65e6 && page.errors.length === 0, `cells reach ${(fit.cells * 100).toFixed(0)}% of the way to the edge, ${(fit.pixels / 1e6).toFixed(2)} M pixels ${page.errors[0] ?? ''}`);
  if (name === 'phone, two') { const [spot] = await places(page); await page.touchscreen.tap(spot[0], spot[1]); await page.waitForTimeout(60); ok('phone: a tap dents the skin', (await state(page)).dent > 0.02); }
  await close(page);
}
// Specks: drawn where drift.js thinks they are, pushed by a click in the water, and not moved by a dent in a cell.
{
  const page = await open('?t=1#dark'), at = await page.evaluate(() => {
    const now = cell.cells(), from = cell.camera(now), [w, h] = from.lens; window.spot = (i) => { const s = cell.drift.place(i, 1, now, from); return [(0.5 + s.x / w / 2) * innerWidth, (0.5 - s.y / h / 2) * innerHeight, s]; };
    window.picture = (dent = [0, 0, 0, 0]) => { const { gl } = cell.renderer, W = gl.canvas.width, H = gl.canvas.height, px = new Uint8Array(W * H * 4); cell.renderer.render(now, from, dent, 1, 1, 0); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return { W, H, px }; };
    window.light = ({ W, H, px }, x, y) => { let most = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) most = Math.max(most, px[4 * ((Math.round((1 - y / innerHeight) * H) + j) * W + Math.round(x / innerWidth * W) + i) + 1] ?? 0); return most; };
    const now1 = picture(); let sure = -1, hits = 0, all = 0;
    for (let i = 44; i < 620; i++) { const [x, y, s] = spot(i); if (s.inside || s.deep < 6.5 || s.deep > 11 || cell.drift.traits[i * 9 + 6] < 0.75 || cell.drift.traits[i * 9 + 8] < 0.3 || Math.abs(x / innerWidth - 0.5) > 0.42 || Math.abs(y / innerHeight - 0.5) > 0.35) continue; const lit = light(now1, x, y) > 45; all++; hits += lit; if (lit && Math.abs(x / innerWidth - 0.5) > 0.3) sure = i; }
    // A dent in the side of a cell: what changes further out than the skin can bulge?
    const c = now.left, dent = picture([-now.d - c.r * 0.7, c.r * 0.7, 0.2, 0.18]), k = now1.W / innerWidth, places = [-now.d, now.d].map((q) => { const to = [q - from.eye[0], -from.eye[1], -from.eye[2]], dot = (u) => to[0] * u[0] + to[1] * u[1] + to[2] * u[2], deep = dot(from.ahead); return [(0.5 + dot(from.right) / deep / w / 2) * now1.W, (0.5 + dot(from.up) / deep / h / 2) * now1.H, c.r / deep / h / 2 * now1.H]; });
    let on = 0, out = 0; for (let y = 0; y < now1.H; y++) for (let x = 0; x < now1.W; x++) { const p = 4 * (y * now1.W + x) + 1; if (Math.abs(now1.px[p] - dent.px[p]) < 14) continue; if (places.every(([a, b, r]) => Math.hypot(x - a, y - b) > r * 1.32)) out++; else on++; }
    return { sure, hits, all, on, out, spot: spot(sure).slice(0, 2) };
  });
  ok('specks are drawn where they are thought to be', at.all >= 8 && at.hits / at.all > 0.85, `${at.hits} of ${at.all}`);
  ok('a dent in a cell does not move the specks around it', at.on > 300 && at.out === 0, `${at.on} pixels change on the cell, ${at.out} away from it`);
  await page.mouse.click(at.spot[0] - 2, at.spot[1]); await page.waitForTimeout(2500);
  const gone = await page.evaluate(([i, x, y]) => { const [a, b] = spot(i); return [Math.hypot(a - x, b - y), light(picture(), a, b), cell.poke.now[3]]; }, [at.sure, ...at.spot]);
  ok('a click in the water pushes a speck gently', gone[0] > 15 && gone[0] < 130 && gone[1] > 45 && gone[2] === 0, `${gone[0].toFixed(0)} pixels, and it is drawn there`);
  await close(page);
}
// The upper cells look a little lighter than the lower ones, not much.
for (const look of ['teal', 'deep', 'dark']) {
  const page = await open(`?t=0.4#four,${look}`), spots = await places(page);
  const light = await page.evaluate((spots) => {
    const { gl } = cell.renderer; cell.renderer.render(cell.cells(), cell.camera(), [0, 0, 0, 0], cell.clock, ...cell.tint); const k = gl.canvas.width / innerWidth;
    return spots.map(([x, y, r]) => { const n = Math.round(r * k * 1.2), px = new Uint8Array(n * n * 4); gl.readPixels(Math.round(x * k - n / 2), Math.round(gl.canvas.height - y * k - n / 2), n, n, gl.RGBA, gl.UNSIGNED_BYTE, px); let sum = 0; for (let i = 0; i < px.length; i += 4) sum += 0.21 * px[i] + 0.72 * px[i + 1] + 0.07 * px[i + 2]; return sum / (n * n); });
  }, spots);
  ok(`four, ${look}: upper and lower cells are about as light`, Math.max(light[0] / light[1], light[2] / light[3]) < 1.35 && Math.min(light[0] / light[1], light[2] / light[3]) > 0.8, `upper ${light[0].toFixed(0)} and ${light[2].toFixed(0)}, lower ${light[1].toFixed(0)} and ${light[3].toFixed(0)}`);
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
  ok('less motion: opens paused and stops drawing', a === b && !(await state(page)).playing && (await page.innerText('.play')) === 'Play');
  await page.click('[value=four]'); await page.waitForTimeout(500); ok('less motion: a change of cells just appears', await page.evaluate(() => cell.cells().left.e > 0.4 && !cell.playing));
  const c = await page.evaluate(() => asked); await page.click('.play'); await page.waitForTimeout(300); ok('less motion: Play plays', (await page.evaluate(() => asked)) > c + 5); await close(page);
}
// 7. Without WebGL2 a picture is shown.
{
  const page = await open('', { init: () => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgl2' ? null : real.call(this, kind, ...rest); }; } });
  const shown = await page.evaluate(async () => { const m = getComputedStyle(document.body).backgroundImage, i = new Image(); i.src = m.slice(5, -2); try { await i.decode(); return i.naturalWidth; } catch { return 'picture missing'; } });
  ok('without WebGL2: the picture', shown > 1000 && page.errors.length === 0, shown); await close(page);
}
await browser.close();
console.log(failed ? `${failed} failed` : 'all good'); process.exit(failed ? 1 : 0);
