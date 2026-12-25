# Gargantuan

A spinning black hole with a disk of glowing gas, after the one in *Interstellar*. Plain WebGL2, no libraries, no backend.

```
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/, works from any folder
npm test
```

Drag to go round it, scroll or pinch to change the distance, double-click to go back. Arrow keys, `+`, `-` and Home do the same.

## What is physics and what is not

- **Computed:** how light bends around a hole spinning at 0.6 of the limit (the value used for the film), including the images of the disk's far side and underside, and the thin ring. In the "True" look also how the gas's speed and the hole's gravity change its brightness and colour.
- **Chosen by eye:** the gas's temperature, streaks, relief and overall brightness, the glow, and the stars. The gas is a flat sheet.
- **Film look:** leaves out the brightness and colour change, as the film did, so both sides are equally bright.

## Where things are

- **The maths:** `src/kerr.js`, tested against the equations in the [paper on the film's hole](https://arxiv.org/abs/1502.03808). `src/shaders.js` does the same on the graphics card.
- **Speed:** light paths don't change while the camera stands still, so they are kept and only the gas is redrawn (`render` in `src/renderer.js`). At most 2.2 million pixels, fewer on slow devices.
- **Size of the disk, spin:** `INNER`, `OUTER`, `SPIN` in `src/shaders.js`. Opening view: `HOME` and `frame` in `src/view.js`. Speed of the gas: `GAS` in `src/main.js`.
- **Links:** `?look=true` opens on the True look, `?heat=4500` sets its hottest gas in kelvin (11000 by default; the paper used 4500), `?clock=60` sets the moment the gas starts from.

`node tools/check.mjs` runs the browser checks and `node tools/pictures.mjs` redraws the cover and the fallback picture. Both need `npm run dev` running and `npx playwright install chromium`.

- **Loading screen:** in `index.html`, so it shows first; `src/loading.js` moves it. It opens once everything is compiled, fetched and drawn sharply. While developing, `?loading=4` holds it for 4 more seconds.

## Known gaps

- Not yet tried on a real phone, or in Safari or Firefox. Affects visitors who use those.

## Credits
Typeface: Familjen Grotesk (OFL 1.1). Licence text: `public/LICENSES.txt`.
