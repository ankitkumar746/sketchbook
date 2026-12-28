# Cell

Two see-through cells drift together in teal water, become one, and part again, in a loop of 27 seconds. Choose Four and each half divides once more: one, two, four and back, at a quicker pace, in 21 seconds. Plain WebGL2, no libraries, no backend.

```
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/, works from any folder
npm test
```

Teal, Deep or Dark changes the water, and a slider sets the speed, from 0.2x to 3x. Drag to look round them, tap a cell to make its skin wobble, tap the water to push what floats there, double-click to go back to the front. Arrow keys, Home and the space bar (pause) do the same. Visitors who ask their device for less motion get a paused picture and a Play button.

## Where things are

- **The loop:** the tables `TWO` and `FOUR` in `src/timeline.js` say how far apart the skins and the cores are at which second. Changing between them blends the numbers, not the pictures, so the cells flow from one to the other. Merging and splitting differ on purpose: the skins fuse before the cores, but the cores part before the skin.
- **The pace:** `QUICK` in `src/timeline.js` is how much faster merging and splitting run than the tables say, `PAUSE` how many seconds longer the rests are.
- **The shape:** `src/shape.js`. The radius is worked out so that the volume stays the same throughout; the tests check that.
- **The look:** `src/shaders.js`: `WATER`, `DRIFT` and `SPECK` (specks and scraps, which make way for the cells; their places come from `src/drift.js`), `CELL` (skin, haze, cores), `DEVELOP` (glow, lens, grain). All patterns come from one block of noise, drawn once at the start.
- **Choices:** the address remembers them, so a link can open with any of them: `#four`, `#dark`, `#1.5x`, or together, `#four,dark,1.5x`.
- **Tapping:** `src/poke.js` for a cell, `src/drift.js` for the water. **Camera:** `src/view.js`; on tall screens the cells stand one above the other. `FILL` sets how large the cells are.
- **Speed:** at most 1.6 million pixels (`size` in `src/main.js`), fewer on slow devices.
- **While developing:** `?t=8.5` opens paused at that second,  `?loading=4` holds the loading screen.

This is a picture, not a biology lesson: real cells do fuse and divide, but not like this, and not in half a minute.

`node tools/check.mjs` runs the browser checks and `node tools/pictures.mjs` redraws the cover and the fallback picture. Both need `npm run dev` running and `npx playwright install chromium`.

## Known gaps

- Not yet tried on a real phone, or in Safari or Firefox. Affects visitors who use those.

## Credits
Inspired by the cell scenes in the film *Lucy*; nothing from it is used. Typeface: Familjen Grotesk (OFL 1.1). Licence text: `public/LICENSES.txt`.
