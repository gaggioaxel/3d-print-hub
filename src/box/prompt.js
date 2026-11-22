// "Use with AI" prompt for the box page. Pure functions (no DOM, no WASM): built from the
// live params and the same limits/defaults/share-link code as the app, so it never drifts.
import { DEFAULTS, LIMITS, HINGES, LATCH_STYLES, cellsOf } from './geometry.js';
import { buildShareUrl, buildSchema, BOOLEAN_KEYS } from './info.js';

export const SITE = 'https://gaggioaxel.github.io/3d-print-hub/';
export const BOX_URL = SITE + 'box/';

// Compact one-liners for every query param, generated from schema + limits.
export function boxParamLines() {
  const s = buildSchema();
  const lines = [];
  for (const k of Object.keys(LIMITS)) {
    const n = s.numeric[k];
    lines.push(`- ${k}: ${n.description.replace(/ \(used when.*\)/, '')}, mm, ${n.min}..${n.max}, default ${n.default}`);
  }
  for (const k of BOOLEAN_KEYS) lines.push(`- ${k}: ${s.boolean[k].description}, 1/0, default ${DEFAULTS[k] ? 1 : 0}`);
  lines.push(`- hinge: ${HINGES.join(' | ')}, default ${DEFAULTS.hinge} (snap = clip hinge, lid and base printed apart then pushed together)`);
  lines.push(`- latchStyle: ${LATCH_STYLES.join(' | ')}, default ${DEFAULTS.latchStyle} (used when latch=1; guarded = guide rails on the base and a slit tongue on the lid flap; alias: tongue)`);
  return lines;
}

export function boxSummary(p) {
  const n = cellsOf(p.walls || []).length;
  return `${p.width} x ${p.depth} x ${p.height} mm outer, ${p.insert ? n + ' compartment' + (n === 1 ? '' : 's') : 'no insert'}, ${p.hinge} hinge`;
}

export function boxPrompt(p, baseUrl = BOX_URL) {
  const cur = buildShareUrl(p, baseUrl);
  const ex = (q) => `- ${baseUrl}?${q}`;
  return [
    `You are helping me design a 3D-printable hinged box with the free web tool at ${baseUrl}. The tool runs in the browser and exports STL files.`,
    '',
    'HOW TO GIVE ME A DESIGN',
    '- Always answer with one clickable link: the base URL above plus query parameters. I open it, check the 3D preview and press Download.',
    '- All params are optional (missing = default). Values are clamped to the limits; unknown params are ignored. Sizes are in mm.',
    ...boxParamLines(),
    '- Compartments (use only one): rows=3,2,1 = rows from back (hinge) to front, each number = equal columns in that row; cols=2,3 = columns left to right, each number = equal rows; grid=3x2 = even grid (columns x rows). Counts 1..12. rows=1 = a single compartment.',
    '- handle=1 (or 2, ...) makes that full-length divider a lifting handle with a finger slot; handle=none = no handle.',
    'Examples:',
    ex('width=70&depth=45&height=20&insert=0'),
    ex('width=200&depth=100&height=50&cols=4&handle=none'),
    ex('width=120&depth=80&height=40&hinge=snap&latchStyle=guarded&rows=3,2,1'),
    '',
    'MY CURRENT DESIGN',
    `- ${cur}`,
    `- ${boxSummary(p)}. Start from this link and change only what I ask.`,
    '',
    'IF YOU CAN CONTROL A BROWSER',
    `Open the link, then run in the page: await hingedBox.ready; hingedBox.setParams({width:120}) (returns info); hingedBox.getInfo() (sizes, compartments, warnings); hingedBox.getSTL('box'|'insert',{format:'base64'}) returns an STL; hingedBox.download('box'|'insert') saves it.`,
    '',
    'BEFORE PROPOSING A LINK, ASK ME',
    '- What will it store, and how big are the items? What is the largest outer size I want, and my printer bed size? Keep the box within 300 mm.',
  ].join('\n');
}
