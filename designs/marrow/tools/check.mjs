// Behaviour checks in a real browser. node tools/check.mjs [--url http://localhost:5173] [--only fps]
import { chromium } from 'playwright';
import sharp from 'sharp';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const url = arg('url', 'http://localhost:5173');
const only = arg('only', '').split(',').filter(Boolean); // e.g. --only touch,turn
const gpu = ['--use-angle=metal', '--enable-gpu'];
const browser = await chromium.launch({ args: gpu });
let failed = 0;
const report = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${detail}`); };
async function open(options = {}, path = '/?spin=off') {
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
    await page.addStyleTag({ content: 'main, .options { display: none !important }' });
    const worst = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);
    // Film grain is random per frame, so compare against two shots taken with no scrolling between them.
    const first = await at(0.45), again = await at(0.45);
    await at(1); const away = await at(0);
    const back = await at(0.45);
    const grain = worst(first, again), trip = worst(first, back);
    report('scrolling to the end and back restores the same picture', trip <= grain + 2 && worst(first, away) > 40, `difference ${trip}/255, grain alone ${grain}/255`);
  },
  async play() {
    const page = await open({}, '/?seconds=3&spin=off');
    const state = () => page.evaluate(() => window.__bloom.state);
    const until = (f) => page.waitForFunction(f, null, { timeout: 15000 });
    await page.waitForTimeout(500);
    report('waits at the start until someone scrolls', (await state()).p === 0);
    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, 3); await page.waitForTimeout(400);
    report('a tiny nudge does not start it', (await state()).p === 0);
    await page.mouse.wheel(0, 60); await until(() => window.__bloom.state.p === 1);
    report('one scroll plays it to the end', Number(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--end'))) === 1);
    await page.mouse.wheel(0, -60); await until(() => window.__bloom.state.p === 0);
    report('one scroll the other way plays it all the way back', (await state()).p === 0);
    await page.mouse.wheel(0, 60); await until(() => window.__bloom.state.p > 0.45);
    await page.mouse.wheel(0, -60); await until(() => window.__bloom.state.p === 0);
    report('it can be turned round half way', true);
    await page.keyboard.press('ArrowDown'); await until(() => window.__bloom.state.p === 1);
    await page.keyboard.press('Home'); await until(() => window.__bloom.state.p < 0.5);
    report('keys work too', true);
    report('no errors in the console', page.errors.length === 0, page.errors.join(' | ').slice(0, 300));
  },
  async switcher() {
    const page = await open();
    await page.locator('input[value=night]').focus();
    await page.keyboard.press('ArrowRight');
    report('backdrop changes by keyboard and is kept in the address', page.url().includes('bg=plate'), page.url());
    const shown = () => page.evaluate(() => Number(getComputedStyle(document.querySelector('.options')).opacity));
    await page.evaluate(() => document.activeElement.blur());
    await page.mouse.move(400, 500); await page.waitForTimeout(500);
    const away = await shown(); await page.mouse.move(1200, 40); await page.waitForTimeout(500);
    report('options are hidden until the pointer goes there', away === 0 && (await shown()) === 1);
    await page.setViewportSize({ width: 700, height: 900 });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    report('no sideways scroll after resizing', wide);
  },
  async turn() {
    const page = await open({}, '/?seconds=2&spin=off');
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
    const end = async () => { await page.mouse.wheel(0, 100); await page.waitForFunction(() => window.__bloom.state.p === 1); await page.waitForTimeout(100); };
    await end();
    const front = await facing();
    report('faces exactly front at the end, wherever the mouse is', front[2] > 0.99999, front.map((v) => v.toFixed(4)).join(' '));
    await drag(200, 0, 400); const side = await facing();
    await drag(-200, 0, 400); const home = await facing();
    await drag(0, 200, 400); const down = await facing();
    await drag(0, -400, 400); const up = await facing();
    report('drag turns it right, back, down and up', side[0] > 0.6 && home[2] > 0.98 && down[1] < -0.6 && up[1] > 0.6, [side, home, down, up].map((v) => v.map((n) => n.toFixed(2)).join(' ')).join(' | '));
    await page.mouse.wheel(0, -100);
    await page.waitForFunction(() => window.__bloom.state.p < 0.6);
    await end();
    report('playing back and forth returns it to the front', (await facing())[2] > 0.99999);
    report('no errors while turning', page.errors.length === 0, page.errors.join(' | ').slice(0, 300));
  },
  async touch() {
    const page = await open({}, '/?seconds=2&spin=off');
    await page.mouse.move(640, 400); await page.mouse.wheel(0, 100);
    await page.waitForFunction(() => window.__bloom.state.p === 1); await page.waitForTimeout(2500);
    const spot = await page.evaluate(() => {
      const { heads, figure, stage } = window.__bloom, h = heads[0].list[1].now.pos.clone();
      figure.updateMatrixWorld(); h.applyMatrix4(figure.matrixWorld).project(stage.camera);
      return [(h.x + 1) / 2 * innerWidth, (1 - h.y) / 2 * innerHeight];
    });
    const most = () => page.evaluate(() => Math.max(...window.__bloom.sway.poke.map((v) => v.length())));
    const before = (await page.evaluate(() => window.__bloom.state.facing))[2];
    await page.mouse.click(...spot); await page.waitForTimeout(120);
    const hit = await most(); await page.waitForTimeout(4000);
    report('a clicked flower gives way and comes back', hit > 0.02 && (await most()) < 0.002, `moved ${hit.toFixed(3)}`);
    report('a click does not turn the skull', Math.abs(before - (await page.evaluate(() => window.__bloom.state.facing))[2]) < 1e-6);
    await page.mouse.click(660, 240); await page.waitForTimeout(100);
    report('clicking bare bone moves no plant', (await most()) < 0.002, `${await most()}`);
    const blown = async (hold) => {
      await page.evaluate(() => window.__bloom.petals.userData.reset());
      await page.mouse.move(250, 400); await page.mouse.down(); await page.waitForTimeout(hold); await page.mouse.up();
      return page.evaluate(() => Math.max(...window.__bloom.petals.userData.pushed.map((q) => q.speed.length())));
    };
    const quick = await blown(0), slow = await blown(700);
    report('a quick click blows petals harder than a slow one', quick > 1.5 * slow && slow > 0, `${quick.toFixed(2)} against ${slow.toFixed(2)}`);
    await page.mouse.move(1200, 40); await page.locator('.spin').first().click(); await page.waitForTimeout(3000);
    const f = await page.evaluate(() => window.__bloom.state.facing);
    report('"Keep turning" turns it left to right and is kept in the address', f[0] > 0.4 && page.url().includes('spin=1'), f.map((v) => v.toFixed(2)).join(' '));
    report('no errors while touching', page.errors.length === 0, page.errors.join(' | ').slice(0, 300));
  },
  async byItself() {
    const page = await open({}, '/?seconds=2');
    const now = () => page.evaluate(() => { const { cycle: c, turn, state } = window.__bloom; return { decay: c.decay, stage: c.stage, turned: Math.abs(turn.q.y), p: state.p }; });
    await page.mouse.move(640, 400); await page.mouse.wheel(0, 100);
    await page.waitForFunction(() => window.__bloom.state.p === 1, null, { timeout: 9000 }); await page.waitForTimeout(2300);
    const early = await now(); await page.waitForTimeout(3000); const late = await now();
    report('it rests for 3 seconds once it is up', early.turned === 0 && early.stage === 'bloom', JSON.stringify(early));
    report('then life and death starts by itself', late.turned > 0.1 && late.stage === 'dying' && late.decay > 0, JSON.stringify(late));
    await page.mouse.move(1200, 40); await page.locator('.spin:has([value="decay"])').click();
    report('switching it off is kept in the address', page.url().includes('spin=off'));
    await page.reload(); await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
    report('and it stays off after a reload', (await page.locator('.spin input:checked').count()) === 0);
    report('no errors when it starts by itself', page.errors.length === 0, page.errors.join(' | ').slice(0, 300));
  },
  async loading() {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    let let_go; const held = new Promise((go) => { let_go = go; });
    await page.route('**/skull.glb', async (route) => { await held; await route.continue(); });
    await page.goto(`${url}/?spin=off`); await page.waitForTimeout(1500);
    const seen = () => page.evaluate(() => { const see = (q) => { const s = getComputedStyle(document.querySelector(q)); return s.visibility === 'visible' && s.opacity > 0; }; return { loading: see('.loading'), scroll: see('.hint'), canvas: see('canvas'), done: Number(document.querySelector('.loading').getAttribute('aria-valuenow')) }; });
    const before = await seen();
    report('while it loads, only the loading screen shows', before.loading && !before.scroll && !before.canvas && before.done > 5 && before.done < 90, JSON.stringify(before));
    await page.mouse.move(640, 400); await page.mouse.wheel(0, 200); await page.waitForTimeout(300);
    let_go(); await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 15000 }); await page.waitForTimeout(1600);
    const after = await seen();
    report('then everything shows at once, still at the start', !after.loading && after.scroll && after.canvas && after.done === 100 && (await page.evaluate(() => window.__bloom.state.p)) === 0, JSON.stringify(after));
    const broken = await browser.newPage(); await broken.route('**/garden.json', (route) => route.abort());
    await broken.goto(url); await broken.waitForTimeout(3000);
    report('if a file cannot be loaded, the picture shows instead', (await broken.locator('.poster').isVisible()) && !(await broken.locator('.loading').isVisible()));
  },
  async cycle() {
    const page = await open({}, '/?seconds=2&life=6&spin=decay');
    const now = () => page.evaluate(() => { const { cycle: c, shed, state } = window.__bloom; return { stage: c.stage, grow: c.grow, decay: c.decay, loose: shed.loose.length, p: state.p }; });
    const until = (f) => page.waitForFunction(f, null, { timeout: 20000 });
    const press = async (value) => { await page.mouse.move(1200, 40); await page.locator(`.spin:has([value="${value}"])`).click(); };
    await page.mouse.move(640, 400); await page.mouse.wheel(0, 100);
    await until(() => window.__bloom.state.p > 0.7);
    report('nothing decays while it comes up', (await now()).decay === 0);
    await until(() => window.__bloom.cycle.decay > 0.6);
    report('petals drop as it dies', (await now()).loose > 3, `${(await now()).loose} in the air`);
    await press('decay');
    const off = await now(); await page.waitForTimeout(1500); const later = await now();
    report('switched off, it stays as it is', off.grow === later.grow && off.decay === later.decay && later.decay > 0.5, JSON.stringify(later));
    await press('decay');
    await until(() => window.__bloom.cycle.bare > 0.3);
    const breaking = await page.evaluate(() => ({ stems: window.__bloom.shed.loose.filter((l) => l.riders).length, uses: window.__bloom.cycle.stand }));
    report('then stems snap and fall instead of receding', breaking.stems > 5 && breaking.uses === 1, JSON.stringify(breaking));
    await until(() => window.__bloom.cycle.stage === 'bare'); await until(() => window.__bloom.cycle.stage === 'bloom');
    report('it goes bare and grows back', (await now()).decay === 0);
    await until(() => window.__bloom.cycle.decay > 0.3);
    await page.mouse.move(640, 400); await page.mouse.wheel(0, -100); await until(() => window.__bloom.state.p === 0);
    await press('decay');
    await page.mouse.move(640, 400); await page.mouse.wheel(0, 100); await until(() => window.__bloom.state.p === 1); await page.waitForTimeout(500);
    const back = await now();
    report('after going down and up again it is in full bloom, without decay', back.grow === 1 && back.decay === 0, JSON.stringify(back));
    await press('decay'); await press('1');
    report('only one kind of turning at a time', (await page.locator('.spin input:checked').count()) === 1 && page.url().includes('spin=1'));
    const lean = () => page.evaluate(() => { const { x, z } = window.__bloom.turn.q; return 1 - 2 * (x * x + z * z); });
    const pull = async () => { await page.mouse.move(640, 300); await page.mouse.down(); await page.mouse.move(640, 400, { steps: 8 }); await page.waitForTimeout(300); await page.mouse.up(); await page.waitForTimeout(1200); };
    await pull(); const tilted = await lean(); await page.waitForTimeout(800);
    report('while it turns by itself, the tilt you give it stays', tilted < 0.9 && Math.abs(await lean() - tilted) < 0.15, `${tilted.toFixed(2)} ${(await lean()).toFixed(2)}`);
    await press('decay'); await page.waitForTimeout(6000);
    report('pressing a turning button stands it upright', (await lean()) > 0.999);
    report('no errors in the life and death cycle', page.errors.length === 0, page.errors.join(' | ').slice(0, 300));
  },
  async midFall() {
    const page = await open({}, '/?seconds=2');
    const until = (f) => page.waitForFunction(f, null, { timeout: 20000 });
    const scroll = (way) => page.mouse.wheel(0, 100 * way);
    const missing = () => page.evaluate(() => { const { shed } = window.__bloom; return shed.items.filter((l) => l.state || shed.data[l.index * 16] < 0.999).length; });
    const breakIt = async () => { await page.evaluate(() => { const c = window.__bloom.cycle; c.decay = 0.75; c.stage = 'dying'; }); await until(() => window.__bloom.cycle.fall > 0.65); };
    await page.mouse.move(640, 400); await scroll(1); await until(() => window.__bloom.state.p === 1);
    await breakIt(); const broken = await missing();
    await scroll(-1); await until(() => window.__bloom.state.p < 0.7); await scroll(1); await until(() => window.__bloom.cycle.stage === 'bloom');
    const half = await missing();
    report('scrolled away while stems fall, then back: nothing is missing', broken > 100 && half === 0, `${broken} pieces off, then ${half}`);
    await breakIt(); await scroll(-1); await until(() => window.__bloom.state.p === 0); await scroll(1); await until(() => window.__bloom.state.p === 1);
    report('the same after going all the way down', (await missing()) === 0 && page.errors.length === 0, `${await missing()} missing`);
  },
  async letGo() {
    const page = await open();
    // The same moment twice: with the falling petals still attached, and with all of them just let go.
    for (const late of [false, true]) {
    const r = await page.evaluate((late) => {
      const { show, draw, cycle, shed, stage } = window.__bloom, canvas = document.querySelector('canvas');
      show(1);
      const shot = () => { draw(0); draw(0); /* shadows are redrawn every other frame; then once more without the film grain */ const c = new OffscreenCanvas(720, 450), x = c.getContext('2d'); stage.renderer.setRenderTarget(null); stage.renderer.clear(); stage.renderer.render(stage.scene, stage.camera); x.drawImage(canvas, 0, 0, 720, 450); return x.getImageData(0, 0, 720, 450).data; };
      const apart = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 12) n++; return n; };
      cycle.decay = late ? 1 : 0.62; cycle.fall = late ? 0.6 : 0;
      const falling = shed.items.filter((l) => l.falls && !!l.late === late);
      for (const l of falling) l.when += 1;
      const attached = shot(), again = shot();
      for (const l of falling) l.when -= 1;
      shed.decay = shed.fall = 0;
      const loose = shot(), n = shed.loose.length;
      for (let i = 0; i < 40; i++) draw(1 / 60);
      return { n, pieces: shed.items.length, fall: falling.length, same: apart(attached, again), loose: apart(attached, loose), later: apart(attached, shot()) };
    }, late);
    report(`${late ? 'stems, ferns and leaves' : 'petals'} look exactly the same the moment they let go`, r.n > 20 && r.same === 0 && r.loose <= 20 && r.later > 1000, JSON.stringify(r));
    }
  },
  async turnTouch() {
    const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, '/?seconds=2&spin=off');
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (x, y, dx, dy) => {
      const send = (type, k) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx * k, y: y + dy * k }] });
      await send('touchStart', 0);
      for (let i = 1; i <= 10; i++) { await send('touchMove', i / 10); await page.waitForTimeout(16); }
      await page.waitForTimeout(200); await send('touchEnd', 1); await page.waitForTimeout(500);
    };
    await swipe(195, 600, 0, -150);
    await page.waitForFunction(() => window.__bloom.state.p === 1);
    report('one swipe up plays it to the end', true);
    const now = () => page.evaluate(() => [window.__bloom.state.p, window.__bloom.state.facing[1]]);
    await swipe(195, 422, 0, 120); const b = await now();
    report('a finger on the skull tips it without playing it back', b[0] === 1 && b[1] < -0.3, `facing y ${b[1].toFixed(2)}`);
    await swipe(195, 90, 0, 150);
    await page.waitForFunction(() => window.__bloom.state.p === 0);
    report('a swipe down beside the skull plays it back', true);
    const url0 = page.url();
    await page.touchscreen.tap(360, 40); await page.waitForTimeout(600);
    report('on a phone, a tap in the corner shows the options without picking one', page.url() === url0 && await page.evaluate(() => getComputedStyle(document.querySelector('.options')).opacity === '1'));
  },
  async reduced() {
    const page = await open({ reducedMotion: 'reduce' });
    const s = await page.evaluate(() => [window.__bloom.state.p, document.documentElement.scrollHeight <= innerHeight + 1]);
    report('reduced motion shows the full bloom, still, on one screen', s[0] === 1 && s[1]);
  },
  async lostContext() {
    const page = await open({ reducedMotion: 'reduce' });
    await page.addStyleTag({ content: 'main, .options { display: none !important }' });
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
async function fps(name, path, wait) {
  const page = await open({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, path);
  await page.waitForTimeout(800);
  await page.evaluate(() => dispatchEvent(new WheelEvent('wheel', { deltaY: 100 })));
  await page.waitForTimeout(wait);
  const r = await page.evaluate(() => new Promise((done) => {
    const ms = []; let last = 0; const t0 = performance.now();
    const step = (t) => {
      if (last) ms.push(t - last); last = t;
      if (performance.now() - t0 < 11000) requestAnimationFrame(step); else done(ms);
    };
    requestAnimationFrame(step);
  }));
  const state = await page.evaluate(() => window.__bloom?.state);
  const s = [...r].sort((a, b) => a - b), q = (f) => s[Math.floor(s.length * f)].toFixed(1);
  report(`frame rate ${name}, 1440x900 at 2x`, 1000 / (r.reduce((a, b) => a + b) / r.length) > 40,
    `mean ${(1000 / (r.reduce((a, b) => a + b) / r.length)).toFixed(0)} fps, median ${q(0.5)} ms, p95 ${q(0.95)} ms, worst ${q(0.999)} ms, final dpr ${state?.dpr}`);
}
// One at a time, closing pages in between: several 3D pages at once can fill a small computer's memory.
for (const [k, f] of Object.entries(checks)) {
  if (only.length && !only.includes(k)) continue;
  await f().catch((e) => report(k, false, e.message.slice(0, 300)));
  for (const c of browser.contexts()) await c.close();
}
if (!only.length || only.includes('fps')) {
  await fps('while it plays', '/?seconds=9&spin=1', 0);
  await fps('while it decays', '/?seconds=2&spin=decay&life=2', 9000);
} // alone, so nothing else is using the GPU
await browser.close();
process.exit(failed ? 1 : 0);
