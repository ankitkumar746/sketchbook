# Sketchbook

Interactive visual experiments for the browser: 3D, generative art and motion.

**See them live: https://ankitkumar746.github.io/sketchbook/**

[![The top of a bare skull at dusk, its eyes just rising into view](designs/marrow/public/cover.jpg)](https://ankitkumar746.github.io/sketchbook/marrow/)

| Design | What it does | Made with |
|---|---|---|
| [Cell](designs/cell/) | Two cells drift together, become one, and part again | WebGL2 |
| [Gargantuan](designs/gargantuan/) | A spinning black hole, drawn by following light along its bent paths | WebGL2 |
| [Marrow](designs/marrow/) | Something is asleep down there. Scroll to wake it | three.js |

## Folders

```
index.html           main page; the build adds a card for each design
assets/              font for the main page
designs/<name>/      one design each, fully independent of the others
scripts/build.mjs    builds every design and the main page into _site/
.github/workflows/   publishes _site/ to GitHub Pages on every push to main
```

## Run it

```
cd designs/marrow && npm install && npm run dev     # work on one design
node scripts/build.mjs && node scripts/preview.mjs     # the whole site, as it is published
```

Needs Node 22 or newer.

## Add a design

1. Make `designs/<name>/`. The folder name becomes its address.
2. Add a `design.json` (copy the one from [Marrow](designs/marrow/design.json)). `cover` and `credits` are paths inside the finished page. Pick a cover that doesn't give the ending away: it is also the link preview.
3. Pick one:
   - **No build step** (plain HTML, p5.js from a file): put `index.html` in the folder. It is published as it is.
   - **With a build step** (Vite and similar): add a `package.json` whose `npm run build` writes to `dist/`, and commit its `package-lock.json`. Use relative paths (`base: './'` in Vite).
4. Renaming a design later changes its address. Put the old folder name in `formerly` (a list, in `design.json`) and old links are sent on.
5. List other people's work it uses in its credits file, with their licence texts.
6. Push to `main`.

Each design has its own packages, so upgrading one cannot break another.

## Licence

Code: [MIT](LICENSE). Libraries, fonts and models keep their own licences, listed with each design
([Cell](designs/cell/public/LICENSES.txt), [Gargantuan](designs/gargantuan/public/LICENSES.txt), [Marrow](designs/marrow/public/LICENSES.txt)). The main page uses [Recursive](https://github.com/arrowtype/recursive), under the [SIL Open Font License](assets/recursive-LICENSE.txt).
