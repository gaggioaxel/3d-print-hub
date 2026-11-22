# Hinged Box Generator

A parametric, 3D-printable box with a **print-in-place or snap-on clip hinge**, a **snap latch** and a separate
**compartment insert** — designed in the browser, exported as STL. No hardware, no supports.

**Try it:** https://gaggioaxel.github.io/hinged-box-generator/

Everything runs locally in your browser (three.js preview, [manifold](https://github.com/elalish/manifold)
for the solid geometry). The built page is a single self-contained HTML file that also works offline.

## Features

- **Outer box**: width, depth and height, wall thickness, corner radius, edge fillet, optional wavy (fluted) walls.
- **Hinge with exactly 4 joints** (fewer, down to 2, on very narrow boxes), each a fixed-size unit that does not
  grow with the box, spread evenly along the back edge. Two types:
  - **Print-in-place** (default): base | lid | base knuckles with a built-in pin. The box STL comes out in print
    pose: lid opened 180° and lying flat on the bed next to the base.
  - **Snap-on clip**: C-shaped clips on the base and pins on the lid; the lid opens up to 180° and hangs behind the
    box. The box STL holds two separate parts side by side: the base upright and the lid upside down.
- **Snap latch** on the front: a long, thin flap with a small engagement, so it closes with little force.
- **Insert with compartments**: a separate tray that drops into the (empty) box with a set clearance per side.
  - Click a compartment to split it into N columns or rows — every row can have a different number of columns.
  - Click a divider to drag it, turn it into a handle or remove it (double-click also removes it; the compartments merge).
  - **Handles**: a thicker divider that rises flush with the rim of the outer box, with a finger slot you can
    move and resize by dragging (or with the sliders).
- In the preview, opening the lid past 135° lifts the insert out of the box.

## Closing without stressing the hinge

- (Print-in-place) The holes in the lid knuckles are slotted: when you close the lid it pivots on the top edge of the back wall,
  and the slot keeps the pin unloaded, so the closing force goes into the wall instead of the hinge.
- The latch catch sits at hinge-axis height, so the hook moves straight down in the last degrees instead of
  rubbing sideways on the wall.
- To open, pull the tab at the bottom of the latch flap, not the lid.
- On tall boxes the seam moves down (at most 11 mm above the hinge axis) and the lid becomes a shallow tray.

## Printing tips

- **Snap-on clip hinge**: print the lid upside down (as in the STL), then press the lid pins into the clips (the
  clip mouth is 0.45 mm narrower than the pin). If it is too tight, raise *Hinge and latch clearance*.
- Print-in-place: print the box (base + lid together) and the insert as two separate jobs/objects.
- If the print-in-place hinge prints fused, increase *Hinge and latch clearance*; if the insert is too tight or loose,
  adjust *Insert-to-box clearance*.
- Print-in-place: flex the lid firmly the first time to free the hinge.

## Development

```bash
npm install
npm run build   # writes dist/index.html
npm test        # geometry checks (named cases + random configurations)
```

- `src/geometry.js` — all geometry (manifold-3d)
- `src/main.js`, `src/index.html` — UI, compartment editor and 3D preview (three.js)
- `test.mjs` — builds many configurations and checks that every part is a valid solid, the lid never hits the
  base from 0° to 180°, closing never levers on the hinge pin (print-in-place), the snap pins interfere with the clip mouths by the intended amount (snap hinge), the snap only interferes while engaging, and the
  insert clears box and lid. `node test.mjs 200` runs 200 random configurations.

The site is deployed to GitHub Pages by `.github/workflows/pages.yml` on every push to `main`.

## Automation (agents and scripts)

- **Link (no browser needed)**: build a URL with short query params and share it, e.g.
  `https://gaggioaxel.github.io/hinged-box-generator/?width=120&depth=80&height=40&wave=0&rows=3,2,1`.
  `rows=3,2,1` splits the insert into rows from the back (hinge) to the front, each with that many equal
  columns; `cols=2,3` is the transposed version; `grid=3x2` is an even grid; `handle=1` / `handle=none`
  picks the finger-slot divider.
  Invalid or unknown params are ignored (a notice is shown), out-of-range values are clamped. Exact configs:
  `#config=<base64url JSON>` or `?config=<URL-encoded JSON>`. The *Copy link* button writes the current box
  as a link. Full parameter table: [`public/llms.txt`](public/llms.txt) (served as `llms.txt` next to the page).
- **Browser API**: `window.hingedBox` (`ready`, `getParams`, `setParams`, `getInfo`, `schema`, `getSTL`,
  `download`, `setOpen`, `splitCompartment`, `setGrid`, `reset`) and a `hingedbox:change` event; see `llms.txt`.
- **CLI**: `node cli.mjs --width 120 --depth 80 --height 40 --rows 3,2,1 --out out/` writes the box and insert
  STLs and prints the info JSON (`--json`: info only, `--help`; also `npm run cli -- ...`).

## License

[MIT](LICENSE)
