// Every statement and number the page shows, with where it comes from. The numbers of each element are in elements.json, those of its electrons in public/radial/.
export const SOURCES = {
  ciaaw: ['IUPAC (CIAAW), abridged standard atomic weights', 'https://www.ciaaw.org/abridged-atomic-weights.htm'],
  asd: ['NIST Atomic Spectra Database, ground states and ionization energies', 'https://physics.nist.gov/PhysRefData/ASD/ionEnergy.html'],
  dft: ['NIST reference data for electronic structure calculations: the method, and what ours was checked against', 'https://www.nist.gov/pml/atomic-reference-data-electronic-structure-calculations'],
  pubchem: ['PubChem periodic table (predicted configurations)', 'https://pubchem.ncbi.nlm.nih.gov/ptable/'],
  bond: ['Pyykkö and Atsumi 2009, single-bond covalent radii', 'https://doi.org/10.1002/chem.200800987'],
  nubase: ['NUBASE2020: isotopes, shares, half-lives', 'https://www-nds.iaea.org/amdc/'],
  radii: ['IAEA nuclear charge radii (Angeli and Marinova 2013)', 'https://www-nds.iaea.org/radii/'],
  codata: ['CODATA 2022 constants (NIST)', 'https://physics.nist.gov/cuu/Constants/'],
  proton: ['Particle Data Group: proton', 'https://pdglive.lbl.gov/Particle.action?node=S016'],
  neutron: ['Particle Data Group: neutron', 'https://pdglive.lbl.gov/Particle.action?node=S017'],
  quarks: ['Particle Data Group 2025: quarks', 'https://pdg.lbl.gov/2025/tables/rpp2025-sum-quarks.pdf'],
  limit: ['ZEUS collaboration 2016: limit on the size of quarks', 'https://arxiv.org/abs/1604.01280'],
  sea: ['Particle Data Group 2025: structure functions', 'https://pdg.lbl.gov/2025/reviews/rpp2025-rev-structure-functions.pdf'],
  colour: ['US Department of Energy: quarks and gluons', 'https://www.energy.gov/science/doe-explainsquarks-and-gluons'],
  whole: ['Brookhaven National Laboratory: what the Electron-Ion Collider is for', 'https://www.bnl.gov/eic/science.php'],
  drop: ['Liquid drop model of the nucleus (Wikipedia)', 'https://en.wikipedia.org/wiki/Liquid_drop_model'],
  mass: ['Yang and others 2018: where the mass of the proton comes from', 'https://arxiv.org/abs/1808.08677'],
};
export const ELECTRON_MEV = 0.51099895069, PROTON_MEV = 938.27208943, NEUTRON_MEV = 939.56542194;
export const PROTON_FM = 0.84075, QUARK_LIMIT_FM = 4.3e-4, UP_MEV = 2.16, DOWN_MEV = 4.70; // the limit: 95% confidence. Quark masses: MS-bar scheme at 2 GeV
export const MASS_SHARES = [['Movement of the quarks', 33], ['Energy of the gluon field', 37], ['A quantum effect of the strong force (trace anomaly)', 23], ['Quark masses, with the field around them', 9]];

export const TONES = { 1: '#ff5f9f', 2: '#b78cff', 3: '#7398ff', 4: '#43bff2', 5: '#35dcc4', 6: '#86e59c', 7: '#e9d58e' };
export const COLOURS = { proton: '#ff5f9f', neutron: '#4fb6f0', up: '#ffc46b', down: '#8fa8ff', plus: '#ff5f9f', minus: '#43d5ea', field: '#46dcd2' };
export const NAMES = { s: 'ball-shaped', p: 'two lobes', d: 'mostly four lobes', f: 'mostly six or eight lobes' };

const small = new Intl.NumberFormat('en', { maximumSignificantDigits: 3 });
/** A length given in fm, in the unit that suits it. */
export function length(fm, digits = 3) { const [v, unit] = fm >= 1e6 ? [fm / 1e6, 'nm'] : fm >= 1e3 ? [fm / 1e3, 'pm'] : fm >= 0.1 ? [fm, 'fm'] : [fm * 1e3, 'am']; return `${+v.toPrecision(digits)}\u00a0${unit}`; }
export const count = (x) => (x >= 100 ? Math.round(+x.toPrecision(2)).toLocaleString('en') : small.format(x));
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const LIVES = { ys: 'yoctoseconds', zs: 'zeptoseconds', as: 'attoseconds', fs: 'femtoseconds', ps: 'picoseconds', ns: 'nanoseconds', us: 'microseconds', ms: 'milliseconds', s: 'seconds', m: 'minutes', h: 'hours', d: 'days', y: 'years', ky: 'thousand years', My: 'million years', Gy: 'billion years', Ty: 'trillion years', Py: 'quadrillion years', Ey: 'quintillion years', Zy: 'sextillion years', Yy: 'septillion years' };
export const life = (text) => { const [v, unit] = text.split(' '); return unit ? `half of it decays in ${v} ${LIVES[unit]}` : 'stable, as far as anyone has seen'; };
const RAISED = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' }; export const raise = (n) => String(n).replace(/\d/g, (d) => RAISED[d]);
export const configuration = (text) => text.replace(/(\d[spdf])(\d*)/g, (_, k, n) => k + raise(n || 1));

/** What the panel says. s: the selection; q: { element, atom, isotope, radius, measured, level, ratio, spanElectrons }. Returns { title, sub, text, facts, sources }. */
export function describe(s, q) {
  const { element: e, atom, isotope: [A, share, lasts] } = q, N = A - e.z, eV = (x) => `${+Math.abs(x).toPrecision(4)}\u00a0eV`;
  const sure = e.predicted ? 'The configuration is a prediction: too few atoms of it have been made to measure.' : '';
  switch (s?.kind) {
    case 'shell': {
      const shell = atom.shells.find((x) => x.n === s.n), full = 2 * s.n * s.n, closed = shell.own.every((x) => x.occ === 4 * x.l + 2);
      return { title: `Shell ${s.n}`, tone: TONES[s.n], text: `${plural(shell.count, 'electron')} in ${shell.own.map((x) => x.name).join(', ')}. ${closed ? 'All its subshells are full, and full subshells are perfectly round.' : 'It is drawn round: the average over all directions.'}`,
        facts: [['Electrons', `${shell.count} of at most ${full}`], ['Most likely distance', length(shell.peak)], ['Energy', shell.own.map((x) => `${x.name}\u00a0−${eV(x.energy)}`).join(', ')]], sources: ['dft', e.predicted ? 'pubchem' : 'asd'] };
    }
    case 'subshell': case 'orbital': {
      const x = atom.subshells[s.index], boxes = s.kind === 'orbital';
      return { title: boxes ? `Orbital ${x.n}${s.name}` : `Subshell ${x.name}`, tone: TONES[x.n],
        text: boxes ? `The surface holds three quarters of the chance of finding the electron. The two colours are the two signs of its wave, not two charges.${s.fill === 0 ? ' It is empty in this atom.' : ''}` : `${plural(x.occ, 'electron')} spread over ${2 * x.l + 1 === 1 ? 'one orbital, a ball' : `${2 * x.l + 1} orbitals, ${NAMES['spdf'[x.l]]} each`}. ${2 * x.l + 1 === 1 ? '' : 'Together they are drawn round. Pick one below to see its shape.'}`,
        facts: [boxes ? ['Electrons', ['none', 'one', 'two, with opposite spins'][s.fill]] : ['Electrons', `${x.occ} of at most ${4 * x.l + 2}`], ['Energy in the model', `−${eV(x.energy)}`], ['Most likely distance', length(x.peak)]], sources: ['dft', e.predicted ? 'pubchem' : 'asd'] };
    }
    case 'nucleus': return { title: 'Nucleus', tone: COLOURS.proton, text: `${plural(e.z, 'proton')}${N ? ` and ${plural(N, 'neutron')}` : ''}, in a ball 1/${count(q.ratio)} as wide as the atom. Here it is drawn far too large, or you could not see it.`, facts: [['Radius', `${length(q.radius)}${q.measured ? '' : ' (estimated)'}`], ['Isotope', `${e.name}-${A}`]], sources: [q.measured ? (A === 1 ? 'codata' : 'radii') : 'nubase'] };
    case 'proton': case 'neutron': return nucleon(s.kind === 'proton', s.index === undefined ? (s.kind === 'proton' ? e.z : N) : 0);
    case 'up': case 'down': { const up = s.kind === 'up'; return { title: up ? 'Up quark' : 'Down quark', tone: COLOURS[s.kind], text: `Nobody has found a size, or anything smaller inside it. It is drawn as a mark that never grows.${s.charge ? ` Right now it carries the “${s.charge}” colour charge: just a name for a kind of charge, not a colour one could see. The three together are colourless.` : ''}`, facts: [['Electric charge', up ? '+2/3' : '−1/3'], ['Mass', `${up ? UP_MEV : DOWN_MEV.toFixed(2)} MeV, ${count((up ? UP_MEV : DOWN_MEV) / ELECTRON_MEV)} electrons`], ['Size', `below ${length(QUARK_LIMIT_FM, 2)}`]], sources: ['quarks', 'limit', ...(s.charge ? ['colour', 'whole'] : [])] }; }
    case 'gluons': return { title: 'Gluon field', tone: COLOURS.field, text: 'Gluons carry the strong force that holds the quarks together. Its energy, with the movement of the quarks, makes most of the mass of everything you can touch. The threads are a picture of its restlessness, not a measured shape.', facts: MASS_SHARES.map(([k, v]) => [k, `about ${v}%`]), sources: ['mass'], note: 'Shares of the mass of the proton, calculated.' };
    case 'pairs': return { title: 'Short-lived pairs', tone: '#d9f6f4', text: 'Gluons split into pairs of a quark and an antiquark. The finer one looks, the more of them there are, so more are drawn as you go in. How many, and where, is made up.', facts: [], sources: ['sea'] };
    default:
  }
  if (q.level === 'atom') return { title: e.name, sub: `Element ${e.z}`, text: sure, facts: [
    ['Standard atomic weight', e.weight ?? 'none: no stable isotopes'], ['Configuration', configuration(e.config)],
    ['Energy to remove one electron', e.ie ? `${e.ie} eV${e.sure === 'measured' ? '' : `, ${e.sure}`}` : 'not known'],
    ['Radius in a single bond', `${e.bond} pm`], ['Outermost electrons, most likely at', length(atom.outer.peak)]], sources: ['ciaaw', e.predicted ? 'pubchem' : 'asd', 'bond', 'dft'] };
  if (q.level === 'between') return { title: 'On the way in', text: `Between the electrons and the nucleus there is almost nothing to see. The whole atom is ${count(q.ratio)} times as wide as its nucleus.`, facts: [['Electrons inside this picture', `${q.inside >= 0.01 ? q.inside.toFixed(2) : q.inside > 1e-12 ? q.inside.toExponential(1).replace(/e-(\d+)/, (_, n) => ` × 10⁻${raise(n)}`) : 'practically none'} of ${e.z}, on average`]], sources: ['dft', 'radii'] };
  if (q.level === 'nucleus') return { title: `${e.name}-${A}`, sub: 'Nucleus', text: `${plural(e.z, 'proton')} and ${plural(N, 'neutron')}, drawn as separate balls. Really they have no fixed places: together they behave much like a drop of liquid.`, facts: [
    [share ? 'Share in nature' : 'In nature', share ? `${share}%` : 'hardly or not found'], ['Life', life(lasts)], ['Charge radius', `${length(q.radius)}${q.measured ? '' : ' (estimated)'}`], ['Width compared with the atom', `1/${count(q.ratio)}`]], sources: ['nubase', ...(q.measured ? ['radii'] : []), 'drop'] };
  return q.level === 'nucleon' ? nucleon(q.proton, 0) : describe({ kind: q.quark }, q);
}
function nucleon(proton, many) {
  return proton ? { title: many > 1 ? 'Protons' : 'Proton', tone: COLOURS.proton, text: 'Two up quarks and one down quark in a sea of gluons. The number of protons makes the element.', facts: [['Electric charge', '+1'], ['Mass', `${PROTON_MEV.toFixed(2)} MeV, 1,836 electrons`], ['Charge radius', `${PROTON_FM.toFixed(2)} fm`], ['Life', 'no decay ever seen']], sources: ['proton', 'codata'] }
    : { title: many > 1 ? 'Neutrons' : 'Neutron', tone: COLOURS.neutron, text: 'One up quark and two down quarks. It has no charge as a whole. Alone it decays; in a stable nucleus it lasts.', facts: [['Electric charge', '0'], ['Mass', `${NEUTRON_MEV.toFixed(2)} MeV, 1,839 electrons`], ['Mean life when alone', '878 seconds']], sources: ['neutron', 'codata'] };
}

export const ABOUT = [
  ['What is measured or calculated', 'The electron clouds are worked out for each of the 118 elements from quantum mechanics, by the same method as the NIST reference tables, and agree with them for elements 1 to 92. For heavier elements there are no such tables. All distances are to one true scale, from the atom to the quarks.'],
  ['What the cloud shows', 'Its light shows how likely an electron is at each distance from the nucleus. The chance in each spot is highest at the nucleus itself, which would hide everything else. Crowded shells are dimmed, so the sparse outer ones can be seen. Each dot is one place where an electron could be found. Electrons do not circle like planets.'],
  ['What is simplified', 'Each electron moves in the average field of all others. The energies of single orbitals are those of the model, not the energies needed to remove them. Hydrogen is exact. Atoms are alone here: in a molecule or a solid the outer shells change shape. Open shells are averaged over all directions.'],
  ['What is made up', 'All colours. Nucleons as separate balls, and where each one sits. The paths of the quarks, the threads of the gluon field, and the pairs that come and go: physicists know their amounts and averages, not such a picture. Marks for the nucleus from afar and for quarks are far too large.'],
  ['What nobody knows', 'Whether quarks and electrons have a size or parts. Measurements say a quark must be smaller than 0.43 attometres, about 1/2,000 of a proton.'],
];
