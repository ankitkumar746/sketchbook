// Draws the flowers on white, without the skull. scripts/pencil.mjs makes the main page's pencil drawing from it. Needs `npm run dev`.   node tools/study.mjs [address]
import { chromium } from 'playwright';
import sharp from 'sharp';

const url = process.argv[2] ?? 'http://localhost:5173/', mac = process.platform === 'darwin' ? ['--use-angle=metal'] : [];
const browser = await chromium.launch({ args: [...mac, '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 1.5, reducedMotion: 'reduce' });
await page.goto(`${url}?bg=plate`); await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
await page.addStyleTag({ content: 'body > :not(canvas) { visibility: hidden !important; }' });
const draw = async (flowers) => {
  await page.evaluate((flowers) => {
    const { stage, figure, show } = window.__bloom, eye = stage.camera;
    figure.children.find((c) => c.name === 'Skull').visible = false; figure.children.at(-1).visible = false; // and the moss, which would show its outline
    if (stage.dofPass) stage.dofPass.enabled = false;
    for (const c of [...stage.scene.children]) if (!c.isLight && c.type !== 'Object3D' && c !== figure) stage.scene.remove(c); // sky, wall, falling petals
    figure.visible = flowers;
    stage.scene.background = new stage.rim.color.constructor(0.85, 0.85, 0.85);
    stage.frame = () => { eye.position.set(-4.25, 0.56, 3.3); eye.lookAt(-0.5, 0.16, 0.55); };
    show(1, 14);
  }, flowers);
  return sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
};
const { data, info } = await draw(true), empty = (await draw(false)).data; await browser.close();
for (let i = 0; i < data.length; i++) data[i] = Math.min(255, (data[i] / empty[i]) * 255); // the lens darkens the corners: divide that out
// Keep the bouquet and drop what floats free of it: without the skull, a few daisies and strands hang on nothing.
const { width: w, height: h } = info, part = new Int32Array(w * h), sizes = [0], ink = (i) => Math.min(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) < 225;
for (let s = 0; s < w * h; s++) if (!part[s] && ink(s)) {
  const id = sizes.length, todo = [s]; part[s] = id; let n = 0;
  while (todo.length) { const i = todo.pop(); n++; for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) { const j = i + y * w + x; if (j >= 0 && j < w * h && !part[j] && ink(j)) { part[j] = id; todo.push(j); } } }
  sizes.push(n);
}
const bouquet = sizes.indexOf(Math.max(...sizes));
for (let i = 0; i < w * h; i++) if (part[i] !== bouquet) data.fill(255, i * 3, i * 3 + 3);
await sharp(data, { raw: info }).jpeg({ quality: 88, mozjpeg: true }).toFile(new URL('./study.jpg', import.meta.url).pathname);
