// Draws exact scroll positions into one contact sheet.
// node tools/shots.mjs <out.png> --p 0,0.25,0.5 --bg dawn,night --size 960x600 --url http://localhost:5173
import { chromium } from 'playwright';
import sharp from 'sharp';
const [out, ...rest] = process.argv.slice(2);
const opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
const [w, h] = opt('size', '960x600').split('x').map(Number);
const ps = opt('p', '0,0.2,0.4,0.6,0.8,1').split(',').map(Number);
const cols = Number(opt('cols', '3')), dpr = Number(opt('dpr', '1'));
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
const frames = (await Promise.all(opt('bg', 'dawn').split(',').map(async (bg) => {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, reducedMotion: 'reduce', hasTouch: rest.includes('--touch'), isMobile: rest.includes('--touch') });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(bg, m.text().slice(0, 1500)); });
  page.on('pageerror', (e) => console.log(bg, 'PAGE ERROR', e.message));
  await page.goto(`${opt('url', 'http://localhost:5173')}/?bg=${bg}`);
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'), null, { timeout: 40000 });
  const shots = [];
  for (const p of ps) { await page.evaluate((q) => window.__bloom.show(q), p); shots.push(await page.screenshot()); }
  return shots;
}))).flat();
await browser.close();
const n = Math.min(cols, frames.length), W = w * dpr, H = h * dpr;
await sharp({ create: { width: W * n, height: H * Math.ceil(frames.length / n), channels: 3, background: '#000' } })
  .composite(frames.map((input, i) => ({ input, left: (i % n) * W, top: Math.floor(i / n) * H }))).png().toFile(out);
console.log('wrote', out);
