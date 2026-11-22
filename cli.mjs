#!/usr/bin/env node
// Command-line generator: same geometry and info JSON as the web app.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import Module from 'manifold-3d';
import { DEFAULTS, LIMITS, sanitize, buildModel } from './src/geometry.js';
import { buildInfo, buildSchema, buildSTL, stlFileNames, resolveConfig, parseUrl, buildShareUrl, NUMERIC_KEYS, BOOLEAN_KEYS } from './src/info.js';

const HELP = `Usage: node cli.mjs [options]

Generates a hinged box (print-in-place or snap-on clip hinge, snap latch) and its insert as STL files
and prints the model info as JSON on stdout.

Options:
  --width N --depth N --height N      outer size in mm
  --thickness --radius --fillet --waveAmp --wavePeriod --clearance --insertWall --insertGap N
  --wave / --no-wave, --latch / --no-latch, --insert / --no-insert   (also --wave=0|1)
  --hinge print-in-place|snap   hinge type (default print-in-place; snap = separate base and lid, pushed together)
  --rows 3,2,1      compartments: rows from back (hinge) to front, n equal columns each
  --cols 2,3        compartments: columns left to right, n equal rows each
  --grid 3x2        compartments: even grid, columns x rows
  --handle 1|none   which full-length divider is the handle (default: automatic)
  --config FILE|JSON   params as a JSON file path or inline JSON (CLI flags override it)
  --out DIR         output directory (default: current directory)
  --json            print only the info JSON, write no files
  --schema          print the parameter schema and exit
  --help            this text

Ranges (mm): ${NUMERIC_KEYS.map((k) => `${k} ${LIMITS[k][0]}..${LIMITS[k][1]}`).join(', ')}
Out-of-range values are clamped (see "warnings" in the output).
Files: hinged-box_WxDxH.stl (print-in-place: base + lid opened 180°; snap: base and upside-down lid side by side) and hinged-box_WxDxH_insert.stl.
Example: node cli.mjs --width 120 --depth 80 --height 40 --rows 3,2,1 --out out/
`;

function fail(msg) { console.error(`error: ${msg}\n(run with --help)`); process.exit(2); }

const args = process.argv.slice(2);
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
  else if (NUMERIC_KEYS.includes(a) || a === 'hinge' || a === 'rows' || a === 'cols' || a === 'grid' || a === 'handle') query.set(a, next());
  else fail(`unknown option --${a}`);
}

const parsed = parseUrl(`?${query}`, '');
// Config file first, then flags on top.
const base = sanitize({});
const fromCfg = resolveConfig(base, { params: config, layout: null, ignored: [] });
const { params, ignored, clamped } = resolveConfig(fromCfg.params, parsed);
const warnings = [...fromCfg.ignored, ...ignored.map((m) => `Ignored: ${m}`), ...clamped.map((c) => `Clamped ${c}`)];

const wasm = await Module();
wasm.setup();
const model = buildModel(wasm, params);
const info = buildInfo(model, warnings);
info.url = buildShareUrl(model.params, 'https://gaggioaxel.github.io/hinged-box-generator/');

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
