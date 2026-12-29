// Builds every folder in designs/ and the main page into _site/.
// node scripts/build.mjs [name ...]   only these designs, if any are named.   SITE_URL=https://... adds link previews, which need full addresses.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..'), out = join(root, '_site');
const only = process.argv.slice(2);
const site = process.env.SITE_URL?.replace(/\/+$/, '');
const text = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const npm = (cwd, ...args) => execFileSync('npm', args, { cwd, stdio: 'inherit' });

function preview(file, { title, description, path, cover }) {
  if (!site) return;
  const tags = { 'og:type': 'website', 'og:title': title, 'og:description': description, 'og:url': `${site}/${path}`, 'og:image': `${site}/${cover}` };
  const html = readFileSync(file, 'utf8');
  if (!html.includes('</head>')) throw new Error(`${file}: no </head>, so link previews cannot be added`);
  writeFileSync(file, html.replace('</head>', () => `${Object.entries(tags).map(([k, v]) => `<meta property="${k}" content="${text(v)}">`).join('\n')}
<meta name="twitter:card" content="summary_large_image">\n</head>`));
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out);

const designs = readdirSync(join(root, 'designs'), { withFileTypes: true }).filter((d) => d.isDirectory() && (!only.length || only.includes(d.name))).map(({ name }) => {
  const dir = join(root, 'designs', name), to = join(out, name);
  const info = JSON.parse(readFileSync(join(dir, 'design.json'), 'utf8'));
  for (const k of ['title', 'description', 'date', 'tools', 'cover', 'coverAlt']) if (!info[k]) throw new Error(`designs/${name}/design.json: "${k}" is missing`);
  if (existsSync(join(dir, 'package.json'))) {
    if (process.env.CI || !existsSync(join(dir, 'node_modules'))) npm(dir, 'ci');
    npm(dir, 'test', '--if-present');
    npm(dir, 'run', 'build');
    cpSync(join(dir, 'dist'), to, { recursive: true });
  } else cpSync(dir, to, { recursive: true }); // plain HTML: nothing to build
  for (const f of ['index.html', info.cover, info.credits]) if (f && !existsSync(join(to, f))) throw new Error(`designs/${name}: ${f} is missing from the built page`);
  if (!existsSync(join(to, 'drawing.webp'))) throw new Error(`designs/${name}: drawing.webp is missing; make it with: node scripts/pencil.mjs ${name}`);
  preview(join(to, 'index.html'), { ...info, path: `${name}/`, cover: `${name}/${info.cover}` });
  return { name, ...info };
}).sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name)); // newest first

// A renamed design keeps its old addresses: each gets a small page that sends people on.
for (const d of designs) for (const old of d.formerly ?? []) {
  if (existsSync(join(out, old))) throw new Error(`designs/${d.name}/design.json: "${old}" is in use`);
  mkdirSync(join(out, old));
  writeFileSync(join(out, old, 'index.html'), `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>${text(d.title)}</title>
<meta name="robots" content="noindex">
<script>location.replace('../${d.name}/' + location.search)</script>
<meta http-equiv="refresh" content="0; url=../${d.name}/">
<p>This page is now called <a href="../${d.name}/">${text(d.title)}</a>.</p>
</html>
`);
}

const cards = designs.map((d, i) => `
    <article>
      <img src="./${d.name}/drawing.webp" alt="Pencil drawing of ${text(d.title)}" width="1600" height="1000" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}>
      <div class="words">
        <h2><a href="./${d.name}/">${text(d.title)}</a></h2>
        <p>${text(d.description)}</p>
        <p class="made">Made with ${text(d.tools.join(', '))}, ${new Date(d.date).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}.${d.credits ? ` <a href="./${d.name}/${text(d.credits)}">Credits</a>` : ''}</p>
      </div>
    </article>`).join('');
const home = readFileSync(join(root, 'index.html'), 'utf8');
if (!home.includes('<!-- designs -->')) throw new Error('index.html: the <!-- designs --> marker is missing');
const repo = process.env.GITHUB_REPOSITORY; // set by GitHub when it builds the site
writeFileSync(join(out, 'index.html'), home.replace('<!-- designs -->', () => cards)
  .replace('<!-- source -->', () => (repo ? ` <a href="https://github.com/${text(repo)}">See how they are made</a>` : '')));
cpSync(join(root, 'assets'), join(out, 'assets'), { recursive: true });
preview(join(out, 'index.html'), { title: 'Sketchbook', description: 'Interactive visual experiments for the browser.', path: '', cover: `${designs[0].name}/${designs[0].cover}` });
console.log(`Built ${designs.length} design(s) into _site/`);
