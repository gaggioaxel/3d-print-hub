// "Use with AI" prompt for the phone case page. Pure functions (no DOM, no WASM): built from the
// live schema, limits, models and share-link code, so it never drifts from the app.
import { DEFAULTS, LIMITS, PHONES, PHONE_IDS, BUTTON_STYLES, ENUMS, BOOLS, TEXTS } from './geometry.js';
import { buildShareUrl, buildSchema, NUMERIC_KEYS } from './info.js';

export const SITE = 'https://gaggioaxel.github.io/3d-print-hub/';
export const PHONE_CASE_URL = SITE + 'phone-case/';

export const phoneModelLines = () => PHONE_IDS.map((id) => `${id} (${PHONES[id].name}${PHONES[id].magsafe ? ', MagSafe' : ''})`);

// Compact one-liners for every query param, generated from schema + limits.
export function phoneParamLines() {
  const s = buildSchema();
  const lines = [`- model: ${PHONE_IDS.join(' | ')}, default ${DEFAULTS.model}`];
  for (const k of NUMERIC_KEYS) {
    const n = s.numeric[k];
    lines.push(`- ${k}: ${n.description}, ${n.unit === 'deg' ? 'degrees' : n.unit === 'count' ? 'count' : 'mm'}, ${n.min}..${n.max}, default ${n.default}`);
  }
  for (const k of BOOLS) lines.push(`- ${k}: ${s.boolean[k].description}; 1 or 0, default ${DEFAULTS[k] ? 1 : 0}`);
  lines.push(`- buttons: ${BUTTON_STYLES.join(' | ')}, default ${DEFAULTS.buttons} (cover = the case wall rests buttonGap mm above volume and side buttons, with a bump, and they are pressed through it, meant for TPU; cutout = open slots where the buttons stay recessed in the wall; the silent switch is always cut out)`);
  lines.push(`- switchMargin: ${LIMITS.switchMargin[0]}..${LIMITS.switchMargin[1]} mm, default ${DEFAULTS.switchMargin}: how far the silent switch opening reaches past the switch (larger = easier to flip; stops 1 mm before the volume button)`);
  for (const k of Object.keys(ENUMS).filter((x) => x !== 'buttons')) lines.push(`- ${k}: ${ENUMS[k].join(' | ')}, default ${DEFAULTS[k]} (${s.enum[k].description})`);
  for (const k of TEXTS) lines.push(`- ${k}: ${s.text[k].description} (URL-encode it, e.g. artText=GENOVA%202026)`);
  return lines;
}

export function phoneSummary(p) {
  const ph = PHONES[p.model];
  return `${ph.name}, wall ${p.wall}, back ${p.back}, clearance ${p.clearance}, lip ${p.lip}, buttons ${p.buttons}${p.cameraRing && ph.plateau && !p.protectCamera ? `, separate camera ring (lenses ${p.cameraRecess} below its face)` : p.protectCamera ? `, camera protected (recess ${p.cameraRecess})` : ', camera not protected'}${p.bumper ? `, corner bumpers ${p.bumper} over ${p.bumperAngle} deg (${p.bumperStyle}, ${p.bumperEdge === 'sharp' ? `sharp ends at ${p.bumperEdgeAngle} deg` : 'smooth ends'})` : ''}${p.backPattern !== 'none' ? `, back pattern ${p.backPattern} (${p.backPatternMode})` : ''}${p.sidePattern !== 'none' ? `, side pattern ${p.sidePattern} (${p.sidePatternMode})` : ''} (mm)`;
}

export function phoneCasePrompt(p, baseUrl = PHONE_CASE_URL) {
  const cur = buildShareUrl(p, baseUrl);
  const ex = (q) => `- ${baseUrl}?${q}`;
  return [
    `You are helping me design a 3D-printable protective phone case with the free web tool at ${baseUrl}. The tool runs in the browser, fits the case to exact phone dimensions (Apple dimensional drawings) and exports an STL file.`,
    '',
    'SUPPORTED PHONES',
    ...phoneModelLines().map((l) => `- ${l}`),
    '',
    'HOW TO GIVE ME A DESIGN',
    '- Always answer with one clickable link: the base URL above plus query parameters. I open it, check the 3D preview (with a ghost of the phone inside) and press Download STL.',
    '- All params are optional (missing = default). Values out of range are clamped; invalid or unknown params are ignored (the page shows a notice). Sizes are in mm.',
    ...phoneParamLines(),
    'Examples:',
    ex('model=iphone-12-mini&wall=1.6&back=1.4&lip=1.2&buttons=cover'),
    ex('model=iphone-xr&wall=2&bumper=1.5&bumperEdge=sharp&bumperEdgeAngle=85&buttons=cutout'),
    ex('model=iphone-12-mini&bumper=2.5&bumperAngle=40&bumperStyle=hollow&backPattern=hex&backPatternMode=through&backPatternSize=6&sidePattern=chevrons&sidePatternMode=relief'),
    ex('model=iphone-12-mini&back=1.8&cameraMargin=1.5&clearance=0.4'),
    '',
    'MY CURRENT DESIGN',
    `- ${cur}`,
    `- ${phoneSummary(p)}. Start from this link and change only what I ask.`,
    '',
    'MATERIAL AND PRINTING',
    '- Use TPU 95A: the lip has to flex over the phone. Rigid PLA/PETG cases are hard to fit: raise the clearance to 0.4+ and expect a tight fit that can break the lip.',
    '- Patterns: back through-holes and engraved relief print back-down without supports; side patterns use shapes that print without supports. Hollow bumpers have a closed air pocket with a 45 degree roof (no supports). Side through-holes only fit where the cavity wall is straight (mostly the 12 mini): use relief on the XR.',
    '- The STL is ready to print: back on the bed, opening up, no supports. MagSafe phones (iPhone 12 mini): keep the back at 2.1 mm or less (the page warns above that).',
    '',
    'IF YOU CAN CONTROL A BROWSER',
    `Open the link, then run in the page: await phoneCase.ready; phoneCase.setParams({model:'iphone-xr', wall:2}) (returns info); phoneCase.getInfo() (sizes, weights, warnings); phoneCase.getSTL('case',{format:'base64'}) returns an STL; phoneCase.download() saves it (with a camera ring: one zip with the case and the ring STLs).`,
    '',
    'BEFORE PROPOSING A LINK, ASK ME',
    '- Which phone model? Will I print it in TPU or in a rigid filament (PLA/PETG)? Do I want the side buttons covered (cover, pressed through, TPU) or open (cutout)? Do I want the camera protected (thicker back, camera below the back face; on the 12 mini that may weaken MagSafe), corner bumpers (solid or hollow, TPU) and how far around the corner, and a back and/or side pattern (through holes or engraved)?',
  ].join('\n');
}
