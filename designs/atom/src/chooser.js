// The list of all elements: a periodic table that can be searched by name, symbol or number.
/** Column and row in the usual table; the two rows of 14 stand below it. */
export function place(z) {
  if (z === 1) return [1, 1]; if (z === 2) return [18, 1];
  for (const [first, row] of [[3, 2], [11, 3]]) if (z < first + 8) { const k = z - first; return [k < 2 ? k + 1 : k + 11, row]; }
  for (const [first, row] of [[19, 4], [37, 5]]) if (z < first + 18) return [z - first + 1, row];
  for (const [first, row] of [[55, 6], [87, 7]]) if (z < first + 32) { const k = z - first; return k < 2 ? [k + 1, row] : k < 16 ? [k + 1, row + 2.5] : [k - 13, row]; }
}
export function find(elements, text) {
  const t = text.trim().toLowerCase(); if (!t) return elements;
  const rank = (e) => (String(e.z) === t || e.sym.toLowerCase() === t ? 0 : e.name.toLowerCase().startsWith(t) ? 1 : e.sym.toLowerCase().startsWith(t) ? 2 : e.name.toLowerCase().includes(t) ? 3 : String(e.z).startsWith(t) && /^\d+$/.test(t) ? 4 : 9);
  return elements.map((e) => [rank(e), e]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0] || a[1].z - b[1].z).map(([, e]) => e);
}
export function createChooser({ button, panel, elements, choose }) {
  const search = panel.querySelector('input'), grid = panel.querySelector('.table'), none = panel.querySelector('.none'); let cells = [], now = 1;
  const build = () => { cells = elements.map((e) => { const b = document.createElement('button'), [col, row] = place(e.z); b.type = 'button'; b.style.setProperty('--col', col); b.style.setProperty('--row', Math.ceil(row)); b.dataset.z = e.z; b.setAttribute('aria-label', `${e.name}, ${e.z}`); b.innerHTML = `<small>${e.z}</small><b>${e.sym}</b><i>${e.name}</i>`; b.classList.toggle('predicted', !!e.predicted); grid.append(b); return b; }); };
  const mark = (first) => cells.forEach((c) => { c.setAttribute('aria-current', Number(c.dataset.z) === now); c.classList.toggle('first', first === Number(c.dataset.z)); });
  const filter = () => { const hits = find(elements, search.value), ids = new Set(hits.map((e) => e.z)); cells.forEach((c) => { const out = !ids.has(Number(c.dataset.z)); c.classList.toggle('out', out); c.tabIndex = out ? -1 : 0; }); none.hidden = hits.length > 0; mark(search.value.trim() ? hits[0]?.z : 0); return hits; };
  const open = (yes, back = true) => { if (yes === !panel.hidden) return; if (yes && !cells.length) build(); panel.hidden = !yes; button.setAttribute('aria-expanded', yes); if (yes) { search.value = ''; filter(); if (matchMedia('(pointer: fine)').matches) search.focus(); else grid.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'center' }); } else if (back) button.focus(); };
  const take = (z) => { open(false); choose(z); };
  button.addEventListener('click', () => open(panel.hidden));
  search.addEventListener('input', filter);
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const [hit] = filter(); if (hit && search.value.trim()) take(hit.z); } else if (e.key === 'ArrowDown') { e.preventDefault(); (cells.find((c) => c.classList.contains('first')) ?? cells[now - 1]).focus(); } });
  grid.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) take(Number(b.dataset.z)); });
  grid.addEventListener('keydown', (e) => { // arrow keys go to the next cell in that direction
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], at = e.target.closest('button')?.getBoundingClientRect(); if (!way || !at) return; e.preventDefault(); e.stopPropagation(); let best = null, near = Infinity;
    for (const c of cells) { if (c.tabIndex < 0) continue; const b = c.getBoundingClientRect(), x = b.x - at.x, y = b.y - at.y, on = x * way[0] + y * way[1], off = Math.abs(x * way[1]) + Math.abs(y * way[0]); if (on > 2 && on + off * 4 < near) { near = on + off * 4; best = c; } } best?.focus();
  });
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); open(false); } });
  addEventListener('pointerdown', (e) => { if (!panel.hidden && !panel.contains(e.target) && !button.contains(e.target)) open(false, false); });
  return { set(z) { now = z; if (cells.length) mark(); }, close: () => open(false, false), get open() { return !panel.hidden; } };
}
