// Draws the cover for the main page and the picture shown where WebGL2 is missing. Needs `npm run dev`.   node tools/pictures.mjs [address]
import { chromium } from 'playwright';
import sharp from 'sharp';

const url = process.argv[2] ?? 'http://localhost:5173/', mac = process.platform === 'darwin' ? ['--use-angle=metal'] : [];
const browser = await chromium.launch({ args: [...mac, '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 1.5 });
await page.goto(url + '?t=11'); await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
await page.addStyleTag({ content: 'main { display: none !important; }' }); 
await page.evaluate(() => { // one cell, nearer than on the page, and drawn at the full size of the picture
  const { view, renderer } = window.cell, camera = view.camera.bind(view);
  view.camera = (...a) => { const c = camera(...a); return { ...c, lens: c.lens.map((v) => v * 0.8) }; };
  renderer.resize(1800, 1125); document.querySelector('canvas').dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));
});
await page.waitForTimeout(2000);
const shot = await page.screenshot(); await browser.close();
const at = (file) => new URL(`../public/${file}`, import.meta.url).pathname;
await sharp(shot).jpeg({ quality: 82, mozjpeg: true }).toFile(at('poster.jpg'));
await sharp(shot).jpeg({ quality: 82, mozjpeg: true }).toFile(at('cover.jpg'));
