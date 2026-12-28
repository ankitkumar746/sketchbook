// The words and buttons around the picture.
import { COLOURS, SOURCES, TONES, describe, length, plural, raise } from './facts.js';
import { same } from './model.js';
import { DEEPEST, clamp } from './view.js';

const $ = (q, from = document) => from.querySelector(q), el = (name, props = {}, ...inside) => { const e = Object.assign(document.createElement(name), props); e.append(...inside); return e; };
const NS = 'http://www.w3.org/2000/svg', text = (e, t) => { if (e.textContent !== t) e.textContent = t; };

/** act: { hover(selection or null), pick(selection, from the list), fly(span), isotope(i) } */
export function createParts(model, act) {
  const list = $('.list'), title = $('h2'), body = $('.what .text'), dl = $('dl'), note = $('.note'), boxes = $('.boxes'), sources = $('.sources ul'), chart = $('.chart'), ladder = $('.ladder'), knob = $('.rail i'), scale = $('.scale span'), size = $('.scale output'), over = $('.over'), labels = $('.labels'); let rows = [], shown = '', listed = '', stops = '';
  const row = (selection, name, amount, tone) => { const b = el('button', { type: 'button' }, el('i'), el('span', { textContent: name }), el('em', { textContent: amount })); b.style.setProperty('--tone', tone); return bind(b, selection); };
  const bind = (b, selection) => { b.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && act.hover(selection)); b.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && act.hover(null)); b.addEventListener('focus', () => b.matches(':focus-visible') && act.hover(selection)); b.addEventListener('blur', () => act.hover(null)); b.addEventListener('click', () => act.pick(selection)); rows.push([b, selection]); return b; };

  function fill(open) {
    const { level, element: e, atom, A } = model, key = [e.z, model.iso, level === 'between' ? 'atom' : level, open, model.facts.proton].join(); if (key === listed) return; listed = key; const held = rows.find(([b]) => b === document.activeElement)?.[1]; rows = [];
    if (level === 'atom' || level === 'between') {
      list.replaceChildren(...atom.shells.flatMap((s) => [row({ kind: 'shell', n: s.n }, `Shell ${s.n}`, plural(s.count, 'electron'), TONES[s.n]), ...(s.n === open ? [el('div', { className: 'subs' }, ...s.own.map((x) => bind(el('button', { type: 'button', textContent: x.name + raise(x.occ), ariaLabel: `Subshell ${x.name}, ${plural(x.occ, 'electron')}` }), { kind: 'subshell', index: atom.subshells.indexOf(x) })))] : [])]), row({ kind: 'nucleus' }, 'Nucleus', `${e.sym}-${A}`, COLOURS.proton));
    } else if (level === 'nucleus') list.replaceChildren(row({ kind: 'proton' }, 'Protons', e.z, COLOURS.proton), ...(A > e.z ? [row({ kind: 'neutron' }, 'Neutrons', A - e.z, COLOURS.neutron)] : []));
    else { const up = model.facts.proton ? 2 : 1; list.replaceChildren(row({ kind: 'up' }, plural(up, 'up quark'), '+2/3 each'.slice(0, up > 1 ? 9 : 4), COLOURS.up), row({ kind: 'down' }, plural(3 - up, 'down quark'), up > 1 ? '−1/3' : '−1/3 each', COLOURS.down), row({ kind: 'gluons' }, 'Gluon field', '', COLOURS.field), row({ kind: 'pairs' }, 'Short-lived pairs', '', '#d9f6f4')); }
    if (level === 'nucleus' || (level === 'nucleon' && A === 1)) list.append(el('div', { className: 'isotopes' }, el('p', { textContent: 'Isotope' }), ...e.iso.map(([a], i) => { const b = el('button', { type: 'button', textContent: a, ariaLabel: `${e.name}-${a}` }); b.setAttribute('aria-pressed', i === model.iso); b.addEventListener('click', () => act.isotope(i)); return b; })));
    if (held) rows.find(([, s]) => same(s, held))?.[0].focus({ preventScroll: true }); // the list was built anew under the keyboard
  }
  function panel(selection, pinned) {
    const s = selection?.k === undefined ? selection : { ...selection, charge: model.charge(selection.k) }, d = describe(s, model.facts), key = JSON.stringify(d) + JSON.stringify(pinned); if (key === shown) return; shown = key;
    title.replaceChildren(...(d.tone ? [Object.assign(el('i'), { style: `background:${d.tone}` })] : []), d.title, ...(d.sub ? [el('small', { textContent: d.sub })] : [])); body.textContent = d.text; note.textContent = d.note ?? '';
    dl.replaceChildren(...d.facts.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
    sources.replaceChildren(...d.sources.map((k) => el('li', {}, el('a', { href: SOURCES[k][1], textContent: SOURCES[k][0], target: '_blank', rel: 'noreferrer' })))); $('.sources').hidden = !d.sources.length;
    // The single orbitals of the subshell that is chosen, with its electrons as arrows.
    const index = s?.kind === 'subshell' || s?.kind === 'orbital' ? s.index : pinned?.index !== undefined && ['subshell', 'orbital'].includes(pinned.kind) && !s ? pinned.index : null;
    boxes.replaceChildren(...(index === null ? [] : model.orbitals(index).map((o) => { const b = el('button', { type: 'button' }, el('b', { textContent: ['', '↑', '↑↓'][o.fill], ariaHidden: true }), el('span', { textContent: o.name })); b.setAttribute('aria-label', `Orbital ${o.name}, ${['empty', 'one electron', 'two electrons'][o.fill]}`); b.setAttribute('aria-pressed', same(o, s)); b.addEventListener('click', () => { act.pick(o); [...boxes.children][o.m]?.focus({ preventScroll: true }); }); return b; })));
  }
  return {
    update(on, pinned) {
      const n = on?.n ?? (on?.index !== undefined && ['subshell', 'orbital'].includes(on.kind) ? model.atom.subshells[on.index].n : null), open = pinned?.n ?? (pinned && ['subshell', 'orbital'].includes(pinned.kind) ? model.atom.subshells[pinned.index].n : null);
      fill(open); panel(on, pinned); chart.hidden = !['atom', 'between'].includes(model.level);
      for (const [b, s] of rows) { b.classList.toggle('on', same(s, on) || (s.kind === on?.kind && s.index === undefined && s.n === undefined) || (s.kind === 'shell' && s.n === n)); b.setAttribute('aria-pressed', same(s, pinned) || (pinned?.kind === 'orbital' && s.kind === 'subshell' && s.index === pinned.index)); }
      return n;
    },
    /** Scale bar, ladder and names: follow every move. */
    follow() {
      const { view } = model, perFm = innerHeight / 2 / view.span, room = 130 / perFm, step = 10 ** Math.floor(Math.log10(room)), long = [5, 2, 1].find((k) => k * step <= room) * step; scale.style.width = `${(long * perFm).toFixed(1)}px`; text(size, length(long, 1));
      const at = (span) => (Math.log(view.home / span) / Math.log(view.home / DEEPEST)) * 100, now = model.stops(), names = now.join() + view.home;
      if (names !== stops) { const focus = [...ladder.querySelectorAll('button')].indexOf(document.activeElement); stops = names; ladder.querySelectorAll('button').forEach((b) => b.remove()); now.forEach(([name, span]) => { const b = el('button', { type: 'button' }, el('span', { textContent: name })); b.style.left = `${at(span)}%`; b.addEventListener('click', () => act.fly(span)); ladder.append(b); }); ladder.querySelectorAll('button')[focus]?.focus(); }
      knob.style.left = `${clamp(at(view.span), 0, 100)}%`; const place = { atom: 0, between: 0, nucleus: 1, nucleon: now.length - 2, quark: now.length - 1 }[model.level]; ladder.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-current', i === place));
      const { rings, labels: names2 } = model.notes(), w = innerWidth, h = innerHeight; while (over.children.length < rings.length) over.append(document.createElementNS(NS, 'circle')); while (over.children.length > rings.length) over.lastChild.remove();
      rings.forEach((r, i) => { const c = over.children[i]; c.setAttribute('cx', (r.x + 1) / 2 * w); c.setAttribute('cy', (1 - r.y) / 2 * h); c.setAttribute('r', r.r * h / 2); c.style.opacity = r.alpha; c.setAttribute('class', r.limit ? 'limit' : ''); });
      while (labels.children.length < names2.length) labels.append(el('span')); while (labels.children.length > names2.length) labels.lastChild.remove();
      names2.forEach((l, i) => { const e = labels.children[i]; text(e, l.text); if (e.className !== l.kind) e.className = l.kind; e.style.transform = `translate(${((l.x + 1) / 2 * w).toFixed(1)}px, ${((1 - l.y) / 2 * h).toFixed(1)}px)`; e.style.opacity = l.alpha; });
    },
  };
}
