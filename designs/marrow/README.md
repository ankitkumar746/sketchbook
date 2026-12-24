# Marrow

Scroll once and a skull rises, turns and grows a garden, by itself. Scroll the other way and it all goes back. three.js, no backend.

```
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/, works from any folder
npm test
```

- **Backgrounds:** `src/backdrops.js`. Add an entry and it appears in the switcher. Link to one with `?bg=dawn|night|plate`.
- **Default background:** `DEFAULT_BACKDROP` in the same file.
- **Flowers:** shapes and colours in `src/plants/flowers.js` (`KINDS`); where they grow in `tools/build-assets.mjs` (`plant(...)`).
- **Speed:** `SECONDS` in `src/main.js`. While developing, try others with `?seconds=14`. The same goes for `?touch=0.5` and `?wobble=0.5`, where 1 is normal.
- **Choreography:** `src/timeline.js`. What starts it (wheel, swipe, keys): `src/play.js`.
- **Turning by hand:** once the skull is up, drag it in any direction (`src/turn.js`). Playing it back returns it to the front.
- **Touching:** clicking a flower pushes it and it springs back (`src/touch.js`, `src/sway.js`). The same springs make plants lag and wobble when the skull turns. Clicking near a falling petal blows it off course (`puff` in `src/air.js`).
- **Options:** top right, hidden until the pointer goes there (on a phone, tap that corner). Three seconds after the skull is up it starts turning by itself, in the way set by `SPIN` in `src/main.js`; the speed is `TURNING`. Visitors can change it, and each choice has its own link. Pressing a button stands the skull upright again:
  - `?spin=1` Keep turning
  - `?spin=off` Stay still
  - `?spin=decay` Life and death, the default: the plants wither, brown and drop their petals. Then stems, ferns and hanging vines snap and fall with their leaves (`src/shed.js`; where they snap: `breakUp` in `src/plants/stems.js`), while moss crumbles and the vines on the bone recede. Then it grows back. Its timing is at the top of `src/cycle.js`, how many petals and leaves fall by themselves is `FALL` in `src/shed.js`. While developing, `?life=5` runs it five times as fast
- **Loading screen:** in `index.html`, so it shows first; `src/loading.js` moves it. Nothing else shows until everything has arrived and been drawn once. While developing, `?loading=6` holds it for 6 seconds
- **Words:** `TITLE` in `src/main.js`, the rest in `index.html`.

`node tools/check.mjs` runs the browser checks and `node tools/shots.mjs out.png` draws a contact sheet (both need `npm run dev` running and `npx playwright install chromium`; their GPU flags are set for macOS).

To change where plants grow, download `ScatteringSkull.glb` from the
[Khronos sample assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/ScatteringSkull) and run `npm run assets -- path/to/ScatteringSkull.glb`.

Re-growing also moves the moss and ivy a little: the published garden was grown with an earlier noise formula.

## Credits
Skull model by Vladimir Petkovic (CC0). Typeface: Grenze Gotisch (OFL 1.1). Full licence texts of everything used: `public/LICENSES.txt`.
