// Draws an iron nucleus on white. scripts/pencil.mjs makes the main page's pencil drawing from it. Needs `npm run dev`.   node tools/study.mjs [address]
import { chromium } from 'playwright';
import sharp from 'sharp';

const url = process.argv[2] ?? 'http://localhost:5173/', mac = process.platform === 'darwin' ? ['--use-angle=metal'] : [];
const browser = await chromium.launch({ args: [...mac, '--enable-gpu'] }), page = await browser.newPage({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 1.5 });
await page.goto(`${url}#Fe`); await page.waitForFunction(() => document.documentElement.classList.contains('ready')); await page.addStyleTag({ content: 'body > :not(canvas) { display: none !important; }' });
await page.evaluate(() => { const { view, model, wake } = atom; view.home = model.edge * 1.25; view.focus = [0, 0, 0]; view.span = view.goalSpan = model.edge * 1.25; wake(); }); await page.waitForTimeout(2500);
const shot = await page.screenshot(); await browser.close();
await sharp(shot).resize(1800, 1125).greyscale().normalise({ lower: 25, upper: 99.8 }).negate().jpeg({ quality: 88, mozjpeg: true }).toFile(new URL('./study.jpg', import.meta.url).pathname);
