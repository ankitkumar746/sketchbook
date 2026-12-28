// Collects the facts about all 118 elements from their sources and works out their electrons (dft.mjs).
// Writes src/elements.json, public/radial/<number>.json and tests/nist.json.   node tools/data.mjs [folder for downloads]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Atom, parse } from './dft.mjs';
import { FIRST, SAMPLES, STEP } from '../src/grid.js';

const here = (path) => new URL(`../${path}`, import.meta.url), cache = process.argv[2] ?? here('node_modules/.cache/atom').pathname;
const NIST = 'https://www.nist.gov/pml/atomic-reference-data-electronic-structure-calculations';
const SOURCES = {
  'ie.txt': 'https://physics.nist.gov/cgi-bin/ASD/ie.pl?spectra=H-Og+i&submit=Retrieve+Data&units=1&format=3&order=0&at_num_out=on&sp_name_out=on&el_name_out=on&shells_out=on&conf_out=on&level_out=on&e_out=0&unc_out=on&biblio=on',
  'radii.csv': 'https://www-nds.iaea.org/radii/charge_radii.csv', 'nubase.txt': 'https://www-nds.iaea.org/amdc/ame2020/nubase_4.mas20.txt',
  'ciaaw.html': 'https://www.ciaaw.org/abridged-atomic-weights.htm', 'pubchem.csv': 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/periodictable/CSV',
  'radius_wiki.txt': 'https://en.wikipedia.org/w/index.php?title=Covalent_radius&action=raw', 'dft.html': NIST,
};
async function read(name, url = SOURCES[name]) {
  const path = `${cache}/${name}`;
  if (!existsSync(path)) { mkdirSync(path.replace(/\/[^/]*$/, ''), { recursive: true }); const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); writeFileSync(path, Buffer.from(await r.arrayBuffer())); }
  return readFileSync(path, 'utf8');
}
const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&plusmn;/g, '±').replace(/&#8209;|&minus;/g, '-').replace(/\s+/g, ' ').trim();

// Names and weights: IUPAC (CIAAW).
const names = {}; for (const [row] of (await read('ciaaw.html')).matchAll(/<tr.*?<\/tr>/gs)) { const c = [...row.matchAll(/<td.*?<\/td>/gs)].map((m) => plain(m[0])); if (/^\d+$/.test(c[0])) names[+c[0]] = { sym: c[1], name: c[2][0].toUpperCase() + c[2].slice(1), weight: c[3]?.includes('±') ? c[3].split('±')[0].trim() : null }; }
// Configurations and ionisation energies: NIST, to hassium. Beyond it: predictions, from PubChem.
const CORES = { Ne: '1s2.2s2.2p6', Ar: '1s2.2s2.2p6.3s2.3p6' }; CORES.Kr = `${CORES.Ar}.3d10.4s2.4p6`; CORES.Cd = `${CORES.Kr}.4d10.5s2`; CORES.Xe = `${CORES.Cd}.5p6`; CORES.Hg = `${CORES.Xe}.4f14.5d10.6s2`; CORES.Rn = `${CORES.Hg}.6p6`;
const whole = (c) => c.replace(/\[(\w+)\]/, (_, k) => CORES[k]), found = {};
for (const line of (await read('ie.txt')).split('\n')) { const c = line.split('\t').map((x) => x.replace(/"/g, '')); if (/^\d+$/.test(c[0])) found[+c[0]] = { short: c[3], ie: c[7] ? +c[7] : null, sure: { '': 'measured', '(': 'calculated', '[': 'estimated' }[c[6]] }; }
for (const line of (await read('pubchem.csv')).split('\n')) { const m = line.match(/^(\d+),.*"\[Rn\]([^"(]+)\((?:predicted|calculated)\)"/); if (m && m[1] > 108) found[+m[1]] = { short: `[Rn].${m[2].trim().match(/\d[spdf]\d+/g).sort((a, b) => a[0] - b[0] || 'spdf'.indexOf(a[1]) - 'spdf'.indexOf(b[1])).join('.')}`, ie: null, predicted: true }; }
// Single-bond covalent radii of Pyykkö and Atsumi 2009, from the table in Wikipedia: rows of symbols, numbers, radii.
const bond = {}; { const cells = (row) => row.replace(/\n(?![|])/g, '<br>').split(/\|\||\n\|/).map((c) => c.replace(/^.*\|/s, '').trim()); let z = [];
  for (const row of (await read('radius_wiki.txt')).split(/\n\|-[^\n]*\n/)) { const c = cells(`\n${row}`); if (c.some((x) => /^\d+$/.test(x))) z = c.filter((x) => /^\d+$/.test(x)); else { const v = c.map((x) => x.match(/^(\d+)<br>/)?.[1]).filter(Boolean); if (v.length && v.length === z.length) v.forEach((r, i) => { bond[z[i]] = +r; }); } } }
// Isotopes: NUBASE2020. Charge radii: Angeli and Marinova 2013, kept by the IAEA.
const size = {}; for (const line of (await read('radii.csv')).split('\n')) { const c = line.split(','); const r = c[4] || c[6]; if (/^\d+$/.test(c[0]) && r) size[`${c[0]} ${c[3]}`] = +(+r).toFixed(3); }
size['1 1'] = 0.841; // CODATA 2022, 0.84075 fm: newer and smaller than the table's value
const UNIT = { ys: 1e-24, zs: 1e-21, as: 1e-18, fs: 1e-15, ps: 1e-12, ns: 1e-9, us: 1e-6, ms: 1e-3, s: 1, m: 60, h: 3600, d: 86400, y: 1, ky: 1e3, My: 1e6, Gy: 1e9, Ty: 1e12, Py: 1e15, Ey: 1e18, Zy: 1e21, Yy: 1e24 }, YEAR = 31556926;
const nuclei = {}; for (const line of (await read('nubase.txt')).split('\n')) {
  if (!/^\d{3} \d{3}0/.test(line)) continue;
  const A = +line.slice(0, 3), Z = +line.slice(4, 7), t = line.slice(69, 78).trim(), unit = line.slice(78, 80).trim(), share = line.match(/IS=([\d.]+)/), seconds = t === 'stbl' ? Infinity : t.includes('#') || !UNIT[unit] ? NaN : parseFloat(t.replace(/[<>~]/, '')) * UNIT[unit] * (/y$/.test(unit) ? YEAR : 1);
  (nuclei[Z] ??= []).push({ A, share: share ? +share[1] : 0, seconds, life: t === 'stbl' ? 'stable' : `${parseFloat(t.replace(/[<>~]/, ''))} ${unit}` });
}
const isotopes = (Z) => { const all = nuclei[Z], common = all.filter((x) => x.share).sort((a, b) => b.share - a.share), lasting = all.filter((x) => !x.share && x.seconds > 0).sort((a, b) => b.seconds - a.seconds); return [...common, ...lasting.slice(0, common.length ? 1 : 3)].map((x) => [x.A, x.share || 0, x.life, size[`${Z} ${x.A}`] ?? 0]); };

mkdirSync(here('public/radial/'), { recursive: true });
const elements = [], nist = {}, pages = Object.fromEntries([...(await read('dft.html')).matchAll(/href="(\/pml[^"]*electronic-7-\d+)"[^>]*>(.*?)<\/a>/gs)].map(([, u, t]) => [plain(t).split(',').pop().trim(), u]));
for (let z = 1; z <= 118; z++) {
  const f = found[z], config = whole(f.short), shells = parse(config).sort((a, b) => a.n - b.n || a.l - b.l), electrons = shells.reduce((s, x) => s + x.occ, 0); if (electrons !== z) throw new Error(`${z}: ${config} has ${electrons} electrons`);
  const atom = new Atom(z, shells), { orbitals, energy } = atom.solve();
  // A lone electron does not push itself away, as this method has it: hydrogen gets its exact solution.
  const shown = z === 1 ? [{ ...orbitals[0], ...atom.orbital(1, 0, atom.r.map((x) => -1 / x)) }] : orbitals;
  const rows = shown.map((o) => {
    const at = (r) => { const x = Math.log(r / atom.r[0]) / atom.h, i = Math.min(atom.r.length - 3, Math.max(1, Math.floor(x))), t = x - i, [a, b, c, d] = [o.P[i - 1], o.P[i], o.P[i + 1], o.P[i + 2]]; return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); };
    const P = Array.from({ length: SAMPLES }, (_, i) => at(FIRST * Math.exp(i * STEP))), top = P.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    let peak = 0; o.P.forEach((v, i) => { if (v * v > o.P[peak] ** 2) peak = i; });
    const [a, b, c] = [-1, 0, 1].map((k) => o.P[peak + k] ** 2), top_ = atom.r[peak] * Math.exp((atom.h * (a - c)) / (2 * (a - 2 * b + c))); // between the points of the grid
    const sign = Math.sign(o.P[peak]); // the outermost lobe is the positive one
    return { n: o.n, l: o.l, occ: o.occ, E: +o.E.toPrecision(7), peak: +top_.toPrecision(4), top: +top.toPrecision(6), P: Buffer.from(Int16Array.from(P, (v) => Math.round((v / top) * 32767 * sign)).buffer).toString('base64') };
  });
  writeFileSync(here(`public/radial/${z}.json`), JSON.stringify(rows));
  const { sym, name, weight } = names[z];
  elements.push({ z, sym, name, weight, config: f.short.replaceAll('.', ' '), ...(f.predicted && { predicted: true }), ...(f.ie && { ie: +f.ie.toFixed(3), sure: f.sure }), bond: bond[z], iso: isotopes(z) });
  const page = pages[{ Aluminium: 'Aluminum', Caesium: 'Cesium' }[name] ?? name];
  if (z <= 92) {
    const t = plain(await read(`dft/${page.match(/\d+$/)[0]}.html`, `https://www.nist.gov${page}`)), from = t.indexOf('Etot ='), end = t.indexOf('Energy', from), body = t.slice(from, end < 0 ? undefined : end), total = body.match(/Etot = ([-\d. ]+?) Ekin/)[1].match(/-\d+\.\d{6}/g);
    nist[z] = { total: +total[3], levels: Object.fromEntries([...body.matchAll(/(\d[spdf])((?: ?-\d+\.\d{3,6})+)/g)].map(([, k, v]) => [k, +v.match(/-\d+\.\d{3,6}/g).pop()])) };
  }
  const off = nist[z] ? energy.total - nist[z].total : NaN; nist[z] && (nist[z].ours = [+energy.total.toFixed(6), ...orbitals.map((o) => +o.E.toFixed(6))]);
  console.log(z, sym, energy.total.toFixed(5), nist[z] ? `NIST ${off.toExponential(1)}, worst level ${Math.max(...orbitals.map((o) => Math.abs(o.E - (nist[z].levels[`${o.n}${'spdf'[o.l]}`] ?? NaN)))).toExponential(1)}` : 'no reference', 'outermost', rows.reduce((a, b) => (b.peak > a.peak ? b : a)).peak);
}
writeFileSync(here('src/elements.json'), `[\n${elements.map((e) => JSON.stringify(e)).join(',\n')}\n]\n`);
writeFileSync(here('tests/nist.json'), `{\n${Object.entries(nist).map(([k, v]) => `"${k}": ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
