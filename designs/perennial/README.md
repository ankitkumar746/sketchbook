# Perennial

A skull rises and turns as you scroll, and a garden grows out of it. three.js, no backend.

```
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/, works from any folder
npm test
```

- **Backgrounds:** `src/backdrops.js`. Add an entry and it appears in the switcher. Link to one with `?bg=dawn|night|plate`.
- **Default background:** `DEFAULT_BACKDROP` in the same file.
- **Flowers:** shapes and colours in `src/plants/flowers.js` (`KINDS`); where they grow in `tools/build-assets.mjs` (`plant(...)`).
- **Scroll choreography:** `src/timeline.js`.
- **Turning by hand:** once the skull is up, drag it in any direction (`src/turn.js`). Scrolling away brings it back to the front.
- **Words:** `TITLE` in `src/main.js`, the rest in `index.html`.

`node tools/check.mjs` runs the browser checks and `node tools/shots.mjs out.png` draws a contact sheet (both need `npm run dev` running and `npx playwright install chromium`; their GPU flags are set for macOS).

To change where plants grow, download `ScatteringSkull.glb` from the
[Khronos sample assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/ScatteringSkull) and run `npm run assets -- path/to/ScatteringSkull.glb`.

Re-growing also moves the moss and ivy a little: the published garden was grown with an earlier noise formula.

## Credits
Skull model by Vladimir Petkovic (CC0). Typeface: Grenze Gotisch (OFL 1.1). Full licence texts of everything used: `public/LICENSES.txt`.
