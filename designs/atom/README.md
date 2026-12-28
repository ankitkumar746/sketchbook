# Atom

Every element, from its electron clouds down to the quarks. One zoom at true scale, about half a
billion times from end to end.

`npm install`, `npm run dev`, then open the address it prints. `#Fe` in the address opens iron.

- Drag turns, the wheel or two fingers zoom, the right button or two fingers move, a double click goes home.
- Arrow keys, `+`, `-` and `Esc` do the same. Everything in the picture is also a button in the list.
- Point at a shell, a proton or a quark to light it and read about it; click to keep it. A subshell opens its orbitals.

## How it works

- `tools/dft.mjs` works out the electrons of all 118 elements (density-functional theory, scalar-relativistic, the method
  of the NIST reference tables). `tools/data.mjs` runs it, collects the other facts from their sources and writes
  `src/elements.json`, `public/radial/` and `tests/nist.json`.
- For elements 1 to 92 the total energies agree with NIST to 1 part in 500 million, and all 915 orbital energies to
  0.000004 hartree.
- Plain WebGL2, no library: each level is one or two passes made for it, and the whole page is about 40 kB of script.
- The cloud is not marched through. The light along every possible line is summed up once in a small table, and the
  picture looks it up, so uranium costs about as much as hydrogen.
- Only the level one is at is worked out and drawn. The nucleus is packed when it comes into sight. An element is
  loaded when chosen (13 kB at most). At rest nothing is drawn, except inside a proton or neutron, which can be paused.
- Positions are kept in double precision and handed to the graphics chip relative to what one looks at.

`npm test` checks the science. `node tools/check.mjs` checks the page in a browser. `node tools/pictures.mjs` draws the cover.

## Where it departs from reality

The page says this under About: averaged open shells, nucleons as balls, made-up paths of quarks and threads of gluons,
invented colours.

## Known gaps

- Elements 93 to 118 have no reference tables to check against. Configurations of 109 to 118 are predictions.
- No spin-orbit splitting: 2p is one subshell here, though in heavy atoms its two halves differ a lot.
- Energies of orbitals are those of the model (Kohn-Sham), not measured binding energies.
- Nuclei are drawn round. Some, such as uranium, are a little longer than wide.
- Charge radii of many short-lived isotopes are not measured; those are estimated and say so.
- Only tried in Chromium on a Mac so far, with phones imitated.
