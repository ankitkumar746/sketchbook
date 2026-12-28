// Draws the cover for the main page and the picture shown where WebGL2 is missing. Needs `npm run dev`.   node tools/pictures.mjs [address]
import { chromium } from 'playwright';
import sharp from 'sharp';

const url = process.argv[2] ?? 'http://localhost:5173/', mac = process.platform === 'darwin' ? ['--use-angle=metal'] : [];
const browser = await chromium.launch({ args: [...mac, '--enable-gpu'] }), page = await browser.newPage({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 1.5 }), at = (file) => new URL(`../public/${file}`, import.meta.url).pathname;
await page.goto(`${url}#Xe`); await page.waitForFunction(() => document.documentElement.classList.contains('ready')); await page.addStyleTag({ content: 'body > :not(canvas) { display: none !important; }' }); await page.waitForTimeout(2500);
for (const [file, span, up, dim] of [['poster', 1.05, 0, 0], ['cover', 0.36, 0.2, 1]]) { // the cover is nearer, and calm where the title stands
  const shot = Buffer.from((await page.evaluate(([span, up]) => {
    const { view, model, renderer } = atom; renderer.resize(1800, 1125); view.span = view.goalSpan = model.atom.reach * 1.22 * span; const scene = model.scene({ ...view.camera(1.6, [0, up]), pixels: 1.5 }); if (scene.sums) renderer.setSums(scene.sums); renderer.render(scene); return renderer.gl.canvas.toDataURL('image/png');
  }, [span, up])).split(',')[1], 'base64'), shade = Buffer.from('<svg width="1800" height="1125"><defs><linearGradient id="g" x2="0" y2="1"><stop offset="0.6" stop-color="#01131c" stop-opacity="0"/><stop offset="0.95" stop-color="#01131c" stop-opacity="0.85"/></linearGradient></defs><rect width="1800" height="1125" fill="url(#g)"/></svg>');
  await sharp(shot).extract({ left: 0, top: 0, width: 1800, height: 1125 }).composite(dim ? [{ input: shade }] : []).jpeg({ quality: 82, mozjpeg: true }).toFile(at(`${file}.jpg`));
}
await browser.close();
