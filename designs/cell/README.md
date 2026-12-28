# Cell

Two see-through cells drift together in teal water, become one, and part again, in a loop of 30 seconds. Plain WebGL2, no libraries, no backend.

```
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/, works from any folder
npm test
```

Drag to look round them, tap a cell to make its skin wobble, double-click to go back to the front. Arrow keys, Home and the space bar (pause) do the same. Visitors who ask their device for less motion get a paused picture and a Play button.

## Where things are

- **The loop:** the table `KEYS` in `src/timeline.js` says how far apart the skins and the cores are at which second. Merging and splitting differ on purpose: the skins fuse before the cores, but the cores part before the skin.
- **The shape:** `src/shape.js`. The radius is worked out so that the volume stays the same throughout; the tests check that.
- **The look:** `src/shaders.js`: `WATER`, `DRIFT` and `SPECK` (specks and scraps, which make way for the cells), `CELL` (skin, haze, cores), `DEVELOP` (glow, lens, grain). All patterns come from one block of noise, drawn once at the start.
- **Tapping:** `src/poke.js`. **Camera:** `src/view.js`; on tall screens the cells stand one above the other.
- **Speed:** at most 1.6 million pixels (`size` in `src/main.js`), fewer on slow devices.
- **While developing:** `?t=9.4` opens paused at that second, `?speed=3` runs faster, `?loading=4` holds the loading screen.

This is a picture, not a biology lesson: real cells do fuse and divide, but not like this, and not in 30 seconds.

`node tools/check.mjs` runs the browser checks and `node tools/pictures.mjs` redraws the cover and the fallback picture. Both need `npm run dev` running and `npx playwright install chromium`.

## Known gaps

- Not yet tried on a real phone, or in Safari or Firefox. Affects visitors who use those.

## Credits
Inspired by the cell scenes in the film *Lucy*; nothing from it is used. Typeface: Familjen Grotesk (OFL 1.1). Licence text: `public/LICENSES.txt`.
