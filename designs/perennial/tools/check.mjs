// Behaviour checks in a real browser. node tools/check.mjs [--url http://localhost:5173] [--only fps]
import { chromium } from 'playwright';
import sharp from 'sharp';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const url = arg('url', 'http://localhost:5173');
const only = arg('only', '');
const gpu = ['--use-angle=metal', '--enable-gpu'];
const browser = await chromium.launch({ args: gpu });
let failed = 0;
const report = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${detail}`); };
async function open(options = {}, path = '/') {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, ...options });
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  await page.goto(url + path);
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 30000 });
  return page;
}
const checks = {
  async scrollBack() {
    const page = await open({ reducedMotion: 'reduce' });
    const at = async (p) => { await page.evaluate((q) => window.__bloom.show(q), p); return sharp(await page.screenshot()).blur(3).raw().toBuffer(); };
    await page.addStyleTag({ content: 'main, .backdrops { display: none !important }' });
    const worst = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);
    // Film grain is random per frame, so compare against two shots taken with no scrolling between them.
    const first = await at(0.45), again = await at(0.45);
    await at(1); const away = await at(0);
    const back = await at(0.45);
    const grain = worst(first, again), trip = worst(first, back);
    report('scrolling to the end and back restores the same picture', trip <= grain + 2 && worst(first, away) > 40, `difference ${trip}/255, grain alone ${grain}/255`);
  },
  async reload() {
    const page = await open();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight * 0.6));
    await page.waitForTimeout(1500);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
    const { p } = await page.evaluate(() => window.__bloom.state);
    report('reload mid-page starts there', p > 0.4, `p=${p.toFixed(2)}`);
    await page.evaluate(() => scrollTo(0, 1e9));
    await page.waitForTimeout(2500);
    const end = await page.evaluate(() => [window.__bloom.state.p, getComputedStyle(document.documentElement).getPropertyValue('--end')]);
    report('scrolling to the bottom reaches the end', end[0] === 1 && Number(end[1]) === 1, `p=${end[0]}`);
    report('no errors in the console', page.errors.length === 0, page.errors.join(' | ').slice(0, 300));
  },
  async switcher() {
    const page = await open();
    await page.locator('input[value=night]').focus();
    await page.keyboard.press('ArrowRight');
    report('backdrop changes by keyboard and is kept in the address', page.url().includes('bg=plate'), page.url());
    await page.setViewportSize({ width: 700, height: 900 });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    report('no sideways scroll after resizing', wide);
  },
  async turn() {
    const page = await open();
    const facing = () => page.evaluate(() => window.__bloom.state.facing);
    const drag = async (dx, dy, hold) => {
      await page.mouse.move(640, 400); await page.mouse.down();
      await page.mouse.move(640 + dx, 400 + dy, { steps: 12 });
      await page.waitForTimeout(hold); await page.mouse.up(); await page.waitForTimeout(60);
    };
    await page.waitForTimeout(400);
    const start = await facing();
    await drag(200, 0, 400);
    report('faces front before scrolling, and a drag does nothing yet', start[2] > 0.995 && (await facing())[2] > 0.995, start.map((v) => v.toFixed(3)).join(' '));
    const end = async () => { await page.evaluate(() => scrollTo(0, 1e9)); await page.waitForFunction(() => window.__bloom.state.p === 1); await page.waitForTimeout(100); };
    await end();
    const front = await facing();
    report('faces exactly front at the end, wherever the mouse is', front[2] > 0.99999, front.map((v) => v.toFixed(4)).join(' '));
    await drag(200, 0, 400); const side = await facing();
    await drag(-200, 0, 400); const home = await facing();
    await drag(0, 200, 400); const down = await facing();
    await drag(0, -400, 400); const up = await facing();
    report('drag turns it right, back, down and up', side[0] > 0.6 && home[2] > 0.98 && down[1] < -0.6 && up[1] > 0.6, [side, home, down, up].map((v) => v.map((n) => n.toFixed(2)).join(' ')).join(' | '));
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight * 0.4));
    await page.waitForFunction(() => window.__bloom.state.p < 0.6);
    await end();
    report('scrolling away and back returns it to the front', (await facing())[2] > 0.99999);
    report('no errors while turning', page.errors.length === 0, page.errors.join(' | ').slice(0, 300));
  },
  async turnTouch() {
    const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (x, y, dx, dy) => {
      const send = (type, k) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx * k, y: y + dy * k }] });
      await send('touchStart', 0);
      for (let i = 1; i <= 10; i++) { await send('touchMove', i / 10); await page.waitForTimeout(16); }
      await page.waitForTimeout(200); await send('touchEnd', 1); await page.waitForTimeout(500);
    };
    await page.evaluate(() => scrollTo(0, 1e9));
    await page.waitForFunction(() => window.__bloom.state.p === 1);
    const now = () => page.evaluate(() => [scrollY, window.__bloom.state.facing[1]]);
    const a = await now(); await swipe(195, 422, 0, 120); const b = await now();
    report('a finger on the skull tips it without scrolling', Math.abs(a[0] - b[0]) < 1 && b[1] < -0.3, `facing y ${b[1].toFixed(2)}`);
    await swipe(195, 90, 0, 300); const c = await now();
    report('a finger off the skull still scrolls', c[0] < b[0] - 150, `${b[0].toFixed(0)} to ${c[0].toFixed(0)}`);
  },
  async reduced() {
    const page = await open({ reducedMotion: 'reduce' });
    const s = await page.evaluate(() => [window.__bloom.state.p, document.documentElement.scrollHeight <= innerHeight + 1]);
    report('reduced motion shows the full bloom, still, on one screen', s[0] === 1 && s[1]);
  },
  async lostContext() {
    const page = await open({ reducedMotion: 'reduce' });
    await page.addStyleTag({ content: 'main, .backdrops { display: none !important }' });
    const shot = async () => { await page.evaluate(() => window.__bloom.show(1)); return sharp(await page.screenshot()).blur(3).raw().toBuffer(); };
    const before = await shot();
    await page.evaluate(() => new Promise((done) => {
      const c = document.querySelector('canvas'), x = c.getContext('webgl2').getExtension('WEBGL_lose_context');
      c.addEventListener('webglcontextlost', () => setTimeout(() => x.restoreContext(), 100));
      c.addEventListener('webglcontextrestored', () => setTimeout(done, 300));
      x.loseContext();
    }));
    const after = await shot();
    const gap = before.reduce((s, v, i) => s + Math.abs(v - after[i]), 0) / before.length;
    report('picture is the same after the GPU drops and restores the page', gap < 1, `mean difference ${gap.toFixed(2)}/255`);
  },
  async blockedFont() {
    const page = await browser.newPage();
    await page.route(/woff2/, (r) => r.abort());
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 30000 });
    report('a blocked font still shows the 3D scene', !(await page.evaluate(() => document.documentElement.classList.contains('no-3d'))));
  },
  async pacing() {
    const run = async (...steps) => {
      const page = await open({ reducedMotion: 'reduce' }); // no live loop, so only these fake frame times count
      return page.evaluate((all) => { for (const [ms, n] of all) for (let i = 0; i < n; i++) window.__bloom.adapt(ms); return window.__bloom.state; }, steps);
    };
    const [fast, capped, crawling] = await Promise.all([run([16.7, 500]), run([33.3, 500]), run([400, 60])]);
    report('fast GPU keeps full quality', fast.level === 0, JSON.stringify(fast));
    report('30 fps cap ends at full quality', capped.level === 0 && capped.settled, JSON.stringify(capped));
    report('very slow GPU steps down to the lightest level', crawling.level === 3, JSON.stringify(crawling));
  },
  async noWebgl() {
    const b = await chromium.launch({ args: ['--disable-gpu', '--disable-3d-apis'] });
    const page = await b.newPage();
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.classList.contains('no-3d'), null, { timeout: 20000 });
    const ok = await page.evaluate(async () => { const i = document.querySelector('.poster'); await i.decode(); return i.naturalWidth > 500 && getComputedStyle(i).display !== 'none'; }).catch(() => false);
    report('without WebGL the poster image shows', ok);
    await b.close();
  },
};
async function fps() {
  const page = await open({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => new Promise((done) => {
    const ms = []; let last = 0; const t0 = performance.now(), max = document.documentElement.scrollHeight - innerHeight;
    const step = (t) => {
      if (last) ms.push(t - last); last = t;
      const k = (performance.now() - t0) / 9000;
      scrollTo(0, max * Math.min(1, k));
      if (k < 1.25) requestAnimationFrame(step); else done(ms);
    };
    requestAnimationFrame(step);
  }));
  const state = await page.evaluate(() => window.__bloom?.state);
  const s = [...r].sort((a, b) => a - b), q = (f) => s[Math.floor(s.length * f)].toFixed(1);
  report('frame rate over a full scroll, 1440x900 at 2x', 1000 / (r.reduce((a, b) => a + b) / r.length) > 40,
    `mean ${(1000 / (r.reduce((a, b) => a + b) / r.length)).toFixed(0)} fps, median ${q(0.5)} ms, p95 ${q(0.95)} ms, worst ${q(0.999)} ms, final dpr ${state?.dpr}`);
}
if (only !== 'fps') await Promise.all(Object.entries(checks).filter(([k]) => !only || k === only).map(([k, f]) => f().catch((e) => report(k, false, e.message.slice(0, 300)))));
if (!only || only === 'fps') await fps(); // alone, so nothing else is using the GPU
await browser.close();
process.exit(failed ? 1 : 0);
