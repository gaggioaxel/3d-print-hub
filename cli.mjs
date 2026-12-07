#!/usr/bin/env node
// Command-line generator: same geometry and info JSON as the web app.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import Module from 'manifold-3d';
import { DEFAULTS, LIMITS, sanitize, buildModel } from './src/box/geometry.js';
import * as phone from './src/phone-case/info.js';
import { sanitize as phoneSanitize, buildModel as buildPhone, LIMITS as PHONE_LIMITS, PHONE_IDS, BOOLS as PHONE_BOOLS } from './src/phone-case/geometry.js';
import { buildInfo, buildSchema, buildSTL, stlFileNames, resolveConfig, parseUrl, buildShareUrl, NUMERIC_KEYS, BOOLEAN_KEYS } from './src/box/info.js';

const HELP = `Usage: node cli.mjs [options]

Generates a hinged box (print-in-place or snap-on clip hinge, snap latch) and its insert as STL files
and prints the model info as JSON on stdout.

Tools: --tool box (default) | --tool phone-case (run: node cli.mjs --tool phone-case --help)

Options:
  --width N --depth N --height N      outer size in mm
  --thickness --radius --fillet --waveAmp --wavePeriod --clearance --insertWall --insertGap N
  --wave / --no-wave, --latch / --no-latch, --insert / --no-insert   (also --wave=0|1)
  --hinge print-in-place|snap   hinge type (default print-in-place; snap = separate base and lid, pushed together)
  --latchStyle flap|guarded     latch style when the latch is on: simple flap (default) or guarded tongue
                                (guide rails on the base + slit tongue on the lid flap); alias: tongue
  --rows 3,2,1      compartments: rows from back (hinge) to front, n equal columns each
  --cols 2,3        compartments: columns left to right, n equal rows each
  --grid 3x2        compartments: even grid, columns x rows
  --handle 1|none   which full-length divider is the handle (default: automatic)
  --config FILE|JSON   params as a JSON file path or inline JSON (CLI flags override it)
  --out DIR         output directory (default: current directory)
  --json            print only the info JSON, write no files
  --schema          print the parameter schema and exit
  --help            this text

Ranges: ${NUMERIC_KEYS.map((k) => `${k} ${LIMITS[k][0]}..${LIMITS[k][1]}`).join(', ')}
Out-of-range values are clamped (see "warnings" in the output).
Files: hinged-box_WxDxH.stl (print-in-place: base + lid opened 180°; snap: base and upside-down lid side by side) and hinged-box_WxDxH_insert.stl.
Example: node cli.mjs --width 120 --depth 80 --height 40 --rows 3,2,1 --out out/
`;

function fail(msg) { console.error(`error: ${msg}\n(run with --help)`); process.exit(2); }

const PHONE_HELP = `Usage: node cli.mjs --tool phone-case [options]

Generates a custom-fit phone case (print pose: back on the bed, opening up) as an STL file and prints the
model info as JSON on stdout (with the shareable "url").

Options:
  --model ID          ${PHONE_IDS.join(' | ')} (default iphone-12-mini)
  --wall --back --clearance --lip --topRound --cameraMargin --cameraRecess --buttonGap --buttonMargin --switchMargin --controlMargin --controlPosts --portPillars --portClearance --bumper --bumperAngle --bumperEdgeAngle --bumperShell --backPatternDepth --backPatternSize --backPatternWeb --patternMargin --sidePatternDepth --sidePatternSize --sidePatternSpacing N   (mm; bumperAngle in degrees)
  --protectCamera 1|0       thicken the flat back so the camera sits below the back face (default 1)
  --bumperStyle solid|hollow   hollow = closed air pocket in the bumpers (TPU)
  --bumperEdge smooth|sharp    bumper ends: long taper, or a short shoulder (--bumperEdgeAngle 30..90 degrees to the wall)
  --backPattern none|hex|circles|diamonds|squares|triangles|lines|waves  --backPatternMode through|relief
  --sidePattern none|ribs|slots|dots|chevrons|waves  --sidePatternMode through|relief
  --buttons cover|cutout    side buttons: wall resting on them with a bump, pressed through (TPU, default), or open slots
  --controlOpening window|bridge|notch   Camera Control: closed window with --controlPosts N thin print posts under its top, cut away after (default),
                      closed window with a plain bridge (slicer supports), or open through the screen edge
  --grille holes|slot      speaker / mic: one arched opening per hole (no sagging bridge, default) or one long slot
  --backArt none|portrait|dog|griffin|eyesweb  engraved picture (--artWidth, --artRotate any angle, --artX / --artY to move it)
  --artText TEXT          a line of text engraved under the picture, as typed (--textSize, --textGap)
  --artText2 TEXT         a second line under the first
  --cameraRing            17 Pro Max: thin back + a separate raised ring round the camera (second STL), instead of protectCamera
  --config FILE|JSON  params as a JSON file path or inline JSON (CLI flags override it)
  --out DIR           output directory (default: current directory)
  --json              print only the info JSON, write no files
  --schema            print the parameter schema and exit
  --help              this text

Ranges: ${Object.entries(PHONE_LIMITS).map(([k, v]) => `${k} ${v[0]}..${v[1]}`).join(', ')}
Out-of-range values are clamped, unknown ones ignored (see "warnings" in the output).
Files: phone-case_<model>.stl (+ phone-case_<model>_camera-ring.stl with --cameraRing). Material: TPU 95A recommended.
Example: node cli.mjs --tool phone-case --model iphone-xr --wall 1.6 --buttons cover --out out/
         node cli.mjs --tool phone-case --bumper 2 --bumperAngle 40 --bumperStyle hollow --backPattern hex --out out/
`;

async function runPhone(rest) {
  const opts = { out: '.', json: false };
  const query = new URLSearchParams();
  let config = {};
  for (let i = 0; i < rest.length; i++) {
    let a = rest[i];
    if (!a.startsWith('--')) fail(`unexpected argument "${a}"`);
    a = a.slice(2);
    let val = null;
    const eq = a.indexOf('=');
    if (eq >= 0) { val = a.slice(eq + 1); a = a.slice(0, eq); }
    const next = () => { if (val != null) return val; if (i + 1 >= rest.length) fail(`--${a} needs a value`); return rest[++i]; };
    if (a === 'help' || a === 'h') { console.log(PHONE_HELP); process.exit(0); }
    else if (a === 'schema') { console.log(JSON.stringify(phone.buildSchema(), null, 2)); process.exit(0); }
    else if (a === 'json') opts.json = true;
    else if (a === 'out') opts.out = next();
    else if (a === 'config') {
      const t = next();
      try { config = JSON.parse(t.trim().startsWith('{') ? t : readFileSync(t, 'utf8')); } catch (e) { fail(`cannot read config: ${e.message}`); }
    } else if (PHONE_BOOLS.includes(a) && val == null && (i + 1 >= rest.length || rest[i + 1].startsWith('--'))) query.set(a, '1'); // bare flag
    else if (a.startsWith('no-') && PHONE_BOOLS.includes(a.slice(3))) query.set(a.slice(3), '0');
    else if (phone.KNOWN_KEYS.includes(a) || ['lipHeight', 'button', 'phone', 'bumperThickness', 'camera'].includes(a)) query.set(a, next());
    else fail(`unknown option --${a}`);
  }
  const parsed = phone.parseUrl(`?${query}`, '');
  const fromCfg = phone.resolveConfig(phoneSanitize({}), { params: config, ignored: [] });
  const { params, ignored, clamped } = phone.resolveConfig(fromCfg.params, parsed);
  const warnings = [...fromCfg.ignored, ...fromCfg.clamped.map((c) => `Clamped ${c}`), ...ignored.map((m) => `Ignored: ${m}`), ...clamped.map((c) => `Clamped ${c}`)];
  const wasm = await Module();
  wasm.setup();
  const model = buildPhone(wasm, params);
  const info = phone.buildInfo(model, warnings);
  info.url = phone.buildShareUrl(model.params, 'https://gaggioaxel.github.io/3d-print-hub/phone-case/');
  if (!opts.json) {
    mkdirSync(opts.out, { recursive: true });
    const path = join(opts.out, phone.stlFileName(model.params));
    writeFileSync(path, Buffer.from(phone.buildSTL(model, 'case')));
    info.written = [path];
    if (model.ring) {
      const ringPath = join(opts.out, phone.ringFileName(model.params));
      writeFileSync(ringPath, Buffer.from(phone.buildSTL(model, 'ring')));
      info.written.push(ringPath);
    }
    for (const f of info.written) console.error(`wrote ${f}`);
  }
  console.log(JSON.stringify(info, null, 2));
}

let args = process.argv.slice(2);
{
  const ti = args.findIndex((a) => a === '--tool' || a.startsWith('--tool='));
  if (ti >= 0) {
    const eq = args[ti].indexOf('=');
    const tool = eq >= 0 ? args[ti].slice(eq + 1) : args[ti + 1];
    args = args.filter((_, i) => i !== ti && !(eq < 0 && i === ti + 1));
    if (tool === 'phone-case' || tool === 'phone') { await runPhone(args); process.exit(0); }
    if (tool !== 'box') fail(`unknown tool "${tool}" (use box or phone-case)`);
  }
}
const opts = { out: '.', json: false };
const query = new URLSearchParams();
let config = {};
for (let i = 0; i < args.length; i++) {
  let a = args[i];
  if (!a.startsWith('--')) fail(`unexpected argument "${a}"`);
  a = a.slice(2);
  let val = null;
  const eq = a.indexOf('=');
  if (eq >= 0) { val = a.slice(eq + 1); a = a.slice(0, eq); }
  const next = () => { if (val != null) return val; if (i + 1 >= args.length) fail(`--${a} needs a value`); return args[++i]; };
  if (a === 'help' || a === 'h') { console.log(HELP); process.exit(0); }
  else if (a === 'schema') { console.log(JSON.stringify(buildSchema(), null, 2)); process.exit(0); }
  else if (a === 'json') opts.json = true;
  else if (a === 'out') opts.out = next();
  else if (a === 'config') {
    const t = next();
    try { config = JSON.parse(t.trim().startsWith('{') ? t : readFileSync(t, 'utf8')); } catch (e) { fail(`cannot read config: ${e.message}`); }
  } else if (BOOLEAN_KEYS.includes(a)) {
    if (val == null && !(args[i + 1] || '--').match(/^(0|1|true|false|yes|no|on|off)$/i)) query.set(a, '1'); else query.set(a, next());
  } else if (a.startsWith('no-') && BOOLEAN_KEYS.includes(a.slice(3))) query.set(a.slice(3), '0');
  else if (NUMERIC_KEYS.includes(a) || a === 'hinge' || a === 'latchStyle' || a === 'rows' || a === 'cols' || a === 'grid' || a === 'handle') query.set(a, next());
  else fail(`unknown option --${a}`);
}

const parsed = parseUrl(`?${query}`, '');
// Config file first, then flags on top.
const base = sanitize({});
const fromCfg = resolveConfig(base, { params: config, layout: null, ignored: [] });
const { params, ignored, clamped } = resolveConfig(fromCfg.params, parsed);
const warnings = [...fromCfg.ignored, ...fromCfg.clamped.map((c) => `Clamped ${c}`), ...ignored.map((m) => `Ignored: ${m}`), ...clamped.map((c) => `Clamped ${c}`)];

const wasm = await Module();
wasm.setup();
const model = buildModel(wasm, params);
const info = buildInfo(model, warnings);
info.url = buildShareUrl(model.params, 'https://gaggioaxel.github.io/3d-print-hub/box/');

if (!opts.json) {
  mkdirSync(opts.out, { recursive: true });
  const names = stlFileNames(model.params, model.dims);
  const written = [];
  for (const part of ['box', 'insert']) {
    if (!names[part]) continue;
    const path = join(opts.out, names[part]);
    writeFileSync(path, Buffer.from(buildSTL(model, part)));
    written.push(path);
  }
  info.written = written;
  console.error(`wrote ${written.join(', ')}`);
}
console.log(JSON.stringify(info, null, 2));
