// Draws the cover for the main page and the picture shown where WebGL2 is missing. Needs `npm run dev`.   node tools/pictures.mjs [address]
import { chromium } from 'playwright';
import sharp from 'sharp';

const url = process.argv[2] ?? 'http://localhost:5173/', mac = process.platform === 'darwin' ? ['--use-angle=metal'] : [];
const browser = await chromium.launch({ args: [...mac, '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 1.5 });
await page.goto(url + '?t=8.5'); await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
await page.addStyleTag({ content: 'main { display: none !important; }' }); await page.waitForTimeout(3000);
const shot = await page.screenshot(); await browser.close();
const at = (file) => new URL(`../public/${file}`, import.meta.url).pathname;
await sharp(shot).jpeg({ quality: 82, mozjpeg: true }).toFile(at('poster.jpg'));
await sharp(shot).resize(1200, 750).jpeg({ quality: 82, mozjpeg: true }).toFile(at('cover.jpg'));
