// How much the picture changes per 1% of scroll. Spikes are pops; flat is smooth.
// node tools/smooth.mjs [--url http://localhost:5173]
import { chromium } from 'playwright';
import sharp from 'sharp';
const i = process.argv.indexOf('--url'), url = i < 0 ? 'http://localhost:5173' : process.argv[i + 1];
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
const half = async (from, to) => {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 }, reducedMotion: 'reduce' });
  await page.goto(url);
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
  await page.addStyleTag({ content: 'main, .backdrops { display: none !important }' });
  const out = [];
  let last;
  for (let s = from; s <= to; s++) {
    await page.evaluate((p) => window.__bloom.show(p), s / 100);
    const now = await sharp(await page.screenshot()).blur(1.5).raw().toBuffer();
    if (last) out.push(now.reduce((sum, v, k) => sum + Math.abs(v - last[k]), 0) / now.length);
    last = now;
  }
  return out;
};
const d = (await Promise.all([half(0, 34), half(34, 67), half(67, 100)])).flat();
await browser.close();
for (let k = 0; k < 100; k += 5) console.log(`${String(k).padStart(3)}%  ${d.slice(k, k + 5).map((v) => v.toFixed(2)).join(' ')}  ${'#'.repeat(Math.round(d.slice(k, k + 5).reduce((a, b) => a + b) * 3))}`);
// jerk: how far each step strays from the average of its neighbours
const jerk = d.slice(1, -1).map((v, k) => Math.abs(v - (d[k] + d[k + 2]) / 2));
console.log(`peak ${Math.max(...d).toFixed(2)}, worst jerk ${Math.max(...jerk).toFixed(3)} at ${jerk.indexOf(Math.max(...jerk)) + 1}%`);
