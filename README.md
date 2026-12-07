# 3D Print Hub

A hub of browser tools for 3D printing. Everything runs locally in your browser and exports STL files.

**Try it:** https://gaggioaxel.github.io/3d-print-hub/

| Tool | Page | What it does |
|------|------|--------------|
| Hinged Box | [`/box/`](https://gaggioaxel.github.io/3d-print-hub/box/) | Box with a print-in-place or snap-on hinge, snap latch and compartment insert |
| Phone Case | [`/phone-case/`](https://gaggioaxel.github.io/3d-print-hub/phone-case/) | Custom-fit protective case for iPhone 12 mini, iPhone XR, iPhone 14 Pro and iPhone 17 Pro Max (TPU recommended) |

AI: every page has a **Use with AI** button that gives you instructions to paste into ChatGPT, Claude, Gemini or any assistant. Agents can also read [`public/llms.txt`](public/llms.txt) (served as `llms.txt` at the site root).

## Hinged Box

A parametric, 3D-printable box with a **print-in-place or snap-on clip hinge**, a **snap latch** and a separate
**compartment insert** — designed in the browser, exported as STL. No hardware, no supports.

**Try it:** https://gaggioaxel.github.io/3d-print-hub/box/

Everything runs locally in your browser (three.js preview, [manifold](https://github.com/elalish/manifold)
for the solid geometry). The built page is a single self-contained HTML file that also works offline.

### Features

- **Outer box**: width, depth and height, wall thickness, corner radius, edge fillet, optional wavy (fluted) walls.
- **Hinge with 4 joints** (fewer, down to 2, on very narrow boxes), each a fixed-size unit that does not
  grow with the box, spread evenly along the back edge. Two types:
  - **Print-in-place** (default): base | lid | base knuckles with a built-in pin. The box STL comes out in print
    pose: lid opened 180° and lying flat on the bed next to the base.
  - **Snap-on clip**: C-shaped clips on the base and pins on the lid; the lid opens up to 180° and hangs behind the
    box. The box STL holds two separate parts side by side: the base upright and the lid upside down.
- **Snap latch** on the front, in two styles: a simple flexible flap (default) with a small engagement, so it closes
  with little force, or a **guarded tongue**: two guide rails on the base form a channel for the lid flap and a slit
  tongue carries the hook that clicks under a catch (`latchStyle=guarded` in the URL).
- **Insert with compartments**: a separate tray that drops into the (empty) box with a set clearance per side.
  - Click a compartment to split it into N columns or rows — every row can have a different number of columns.
  - Click a divider to drag it, turn it into a handle or remove it (double-click also removes it; the compartments merge).
  - **Handles**: a thicker divider that rises flush with the rim of the outer box, with a finger slot you can
    move and resize by dragging (or with the sliders).
- In the preview, opening the lid past 135° lifts the insert out of the box.

### Closing without stressing the hinge

- (Print-in-place) The holes in the lid knuckles are slotted: when you close the lid it pivots on the top edge of the back wall,
  and the slot keeps the pin unloaded, so the closing force goes into the wall instead of the hinge.
- The latch catch sits at hinge-axis height, so the hook moves straight down in the last degrees instead of
  rubbing sideways on the wall.
- To open, pull the tab at the bottom of the latch flap, not the lid.
- On tall boxes the seam moves down (at most 11 mm above the hinge axis) and the lid becomes a shallow tray.

### Printing tips

- **Snap-on clip hinge**: print the lid upside down (as in the STL), then press the lid pins into the clips (the
  clip mouth is 0.45 mm narrower than the pin). If it is too tight, raise *Hinge and latch clearance*.
- Print-in-place: print the box (base + lid together) and the insert as two separate jobs/objects.
- If the print-in-place hinge prints fused, increase *Hinge and latch clearance*; if the insert is too tight or loose,
  adjust *Insert-to-box clearance*.
- Print-in-place: flex the lid firmly the first time to free the hinge.

### Automation (AI assistants, agents and scripts)

- **Use with AI button** (top right of the box page, and on the hub): opens a dialog with ready-made instructions.
  Press **Copy**, paste into your AI assistant (chat or agentic), and describe the box you want. The AI answers with
  a link that opens your design; press Download. The text includes your current design, so the AI can refine it.
  The component is `src/shared/ai-button.js` (`mountAiButton({ container, label, getPrompt })`); the box prompt is
  generated from the live params and limits in `src/box/prompt.js`.
- **Link (no browser needed)**: build a URL with short query params and share it, e.g.
  `https://gaggioaxel.github.io/3d-print-hub/box/?width=120&depth=80&height=40&wave=0&rows=3,2,1`.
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

## Phone Case

A parametric, 3D-printable **protective phone case** fitted to the exact phone: sizes come from Apple's
dimensional drawings (iPhone 12 mini, iPhone XR, iPhone 14 Pro, iPhone 17 Pro Max). Cutouts for the rear camera (kept below the back face by a thicker flat back), the side
buttons (a wall resting just above the buttons with a bump, pressed through, or open slots) and the Lightning / USB-C port / speaker (Camera Control on the 17 Pro Max is always left open), a screen lip that
rises above the glass but never touches it (underside chamfered, no supports), optional corner bumpers (solid or hollow, adjustable coverage) and back/side patterns. The STL comes out
in print pose: back on the bed, opening up.

**Try it:** https://gaggioaxel.github.io/3d-print-hub/phone-case/

**Material: TPU 95A recommended.** The lip has to flex over the phone; rigid PLA/PETG cases are hard to fit (raise the clearance to 0.4 mm or more).
On the iPhone 12 mini keep the back at 2.1 mm or less (MagSafe); the page warns above that. Corner radii of the phones are estimates
(the rest is measured from Apple's drawings), so check the first print.

Adding a phone = adding an entry to [`src/phone-case/phones.js`](src/phone-case/phones.js) (body, display, camera, buttons, ports).

### Link parameters

All optional; out-of-range values are clamped, invalid ones ignored (the page shows a notice).
Example: `/phone-case/?model=iphone-12-mini&wall=1.6&back=1.4&lip=1.2&buttons=cover`
With bumpers and patterns: `/phone-case/?bumper=2.5&bumperAngle=40&bumperStyle=hollow&backPattern=hex&sidePattern=chevrons`.
The old `cameraRing` parameter was removed (it lifted the case off the bed): unknown parameters are ignored with a notice.

| name | meaning | min..max | default |
|------|---------|----------|---------|
| `model` | `iphone-12-mini`, `iphone-xr`, `iphone-14-pro` or `iphone-17-pro-max` | | `iphone-12-mini` |
| `wall` | side wall thickness (mm) | 1..3 | 1.6 |
| `back` | back plate thickness (mm); raised automatically by `protectCamera` when the camera needs more | 0.8..4 | 1.4 |
| `clearance` | gap to the phone (mm) | 0.1..1 | 0.3 |
| `lip` | lip height above the glass (mm) | 0.6..3 | 1.2 |
| `topRound` | rounding of the two top edges of the lip, outside and towards the screen (mm) | 0..2 | 1 |
| `cameraMargin` | camera opening margin (mm) | 0.3..2 | 1 |
| `protectCamera` | 1/0: thicker flat back so the camera sits below the back face (the 12 mini may leave the 2.1 mm MagSafe limit: the page warns) | 1 or 0 | 1 |
| `cameraRecess` | camera recess below the back face (mm) | 0..1.5 | 0.4 |
| `buttons` | `cover` (the wall rests just above the button, pressed through, with a bump; TPU) or `cutout` (open slots) | | `cover` |
| `buttonGap` | covers: air between the button and the inside of the cover (mm) | 0..1 | 0.1 |
| `switchMargin` | ring/silent switch opening: how far it reaches past the switch, along the side and across the thickness (mm; stops 1 mm before the volume button) | 0.2..4 | 0.5 |
| `buttonMargin` | cutout margin around buttons (mm) | 0.2..1.5 | 0.5 |
| `portPillars` | width of the two posts either side of the port that close the bottom opening (mm, 0 = open slot) | 0..3 | 3 |
| `portClearance` | room between the port opening and each post, for the cable plug (mm) | 0.5..3 | 2 |
| `grille` | speaker / mic openings: `holes` (one arched opening per hole, posts between: nothing sags) or `slot` | | `holes` |
| `bumper` | how far the corners stick out (mm, 0 = none); with hollow bumpers also the air chamber width | 0..6 | 4 |
| `bumperAngle` | corner coverage: degrees of each corner arc, centred on the diagonal, smooth taper | 5..90 | 90 |
| `bumperEdge` | bumper ends: `smooth` (long taper) or `sharp` (short shoulder, vertical end faces) | | `smooth` |
| `bumperEdgeAngle` | sharp ends: angle between the end face and the side wall (90 = square step) | 30..90 | 80 |
| `bumperStyle` | `solid` or `hollow` (sealed air chamber that cushions impacts, best in TPU; falls back to solid with a warning when too thin) | | `hollow` |
| `bumperShell` | hollow bumpers: material around the air chamber (mm) | 0.8..2 | 0.8 |
| `backPattern` | `none` `hex` `circles` `diamonds` `squares` `triangles` `lines` `waves` | | `none` |
| `backPatternMode` | `through` (holes) or `relief` (engraved into the outer back face) | | `through` |
| `backPatternSize`, `backPatternWeb`, `backPatternDepth` | cell size, material between cells, relief depth (mm) | 3..20, 1.2..6, 0.2..1.5 | 6, 1.6, 0.6 |
| `patternMargin` | pattern distance from edges, camera and cut-outs (mm) | 1..10 | 2.5 |
| `sidePattern` | `none` `ribs` `slots` `dots` `chevrons` `waves` (straight side faces, clear of buttons and ports) | | `none` |
| `sidePatternMode` | `relief` or `through` (through only where the cavity wall is straight: 12 mini) | | `relief` |
| `sidePatternSize`, `sidePatternSpacing`, `sidePatternDepth` | element size, spacing, relief depth (mm) | 2..12, 1.2..8, 0.2..1.2 | 3, 2.5, 0.6 |

`#config=<base64url JSON>` carries an exact config. **Use with AI** gives an assistant everything it needs to answer with a link;
agents with a browser can use `window.phoneCase` (`ready`, `getParams`, `setParams`, `getInfo`, `schema`, `getSTL`, `download`, `reset`;
event `phonecase:change`). See [`public/llms.txt`](public/llms.txt).

### Command line

```bash
node cli.mjs --tool phone-case --model iphone-xr --wall 1.6 --buttons cover --out out/   # writes phone-case_iphone-xr.stl
node cli.mjs --tool phone-case --model iphone-12-mini --json                              # info JSON only
```

## Development

```bash
npm install
npm run build   # writes dist/ (hub + one page per tool)
npm test        # box geometry checks (named cases + random configurations)
node test-phone.mjs   # phone case checks (every model and parameter combination, a few seconds)
```

- `src/hub/` — landing page (`dist/index.html`)
- `src/box/` — Hinged Box tool: `geometry.js` (all geometry, manifold-3d), `main.js` + `index.html` (UI, compartment editor, three.js preview), `info.js` (info/schema/STL/share links)
- `src/phone-case/` — Phone Case tool: `phones.js` (phone data), `geometry.js` (case geometry, manifold-3d), `main.js` + `index.html` (UI, three.js preview), `info.js` (info/schema/STL/share links), `prompt.js` ("Use with AI" prompt)
- `build.mjs` builds `src/hub/` into `dist/index.html` and every `src/<tool>/` that has `main.js` + `index.html` into `dist/<tool>/index.html`
  (each a single self-contained file with the WASM inlined; folders without both files are skipped), then copies `public/*` to `dist/`.
  To add a tool, create `src/<tool>/` with those two files and link it from `src/hub/index.html`.
- `test-phone.mjs` — every phone model and parameter combination (limits, both button styles): valid solid on z = 0, phone body never touches the case, camera / buttons / ports really open, lip never covers the glass, no flat overhangs under the lip, outer size, URL/config helpers.
- `test.mjs` — builds many box configurations and checks that every part is a valid solid, the lid never hits the
  base from 0° to 180°, closing never levers on the hinge pin (print-in-place), the snap pins interfere with the clip mouths by the intended amount (snap hinge), the snap only interferes while engaging, and the
  insert clears box and lid. `node test.mjs 200` runs 200 random configurations.

The site is deployed to GitHub Pages by `.github/workflows/pages.yml` on every push to `main`.
Old box links at the site root (`/?width=...`, `/#config=...`) are redirected by the hub page to `box/`.

## License

[MIT](LICENSE)
