// Draws the cover for the main page: the flowers by moonlight. The skull stays a secret, so it is left out. Needs `npm run dev`.   node tools/cover.mjs [address]
import { chromium } from 'playwright';
import sharp from 'sharp';

const url = process.argv[2] ?? 'http://localhost:5173/', mac = process.platform === 'darwin' ? ['--use-angle=metal'] : [];
const browser = await chromium.launch({ args: [...mac, '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 1.5, reducedMotion: 'reduce' });
await page.goto(`${url}?bg=night`); await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
await page.addStyleTag({ content: 'body > :not(canvas) { visibility: hidden !important; }' });
await page.evaluate(() => {
  const { stage, figure, show } = window.__bloom, eye = stage.camera;
  figure.children.find((c) => c.name === 'Skull').visible = false; figure.children.at(-1).visible = false; // and the moss, which would show its outline
  if (stage.dofPass) stage.dofPass.enabled = false;
  stage.frame = () => { eye.position.set(-3.05, 0.48, 2.7); eye.lookAt(-0.4, 0.36, 0.8); };
  show(1, 14);
});
const shot = await page.screenshot(); await browser.close();
await sharp(shot).jpeg({ quality: 82, mozjpeg: true }).toFile(new URL('../public/cover.jpg', import.meta.url).pathname);
