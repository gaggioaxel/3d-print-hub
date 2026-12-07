// Environment-independent helpers shared by the browser app (main.js), the prompt and the Node CLI:
// model info as plain JSON, parameter schema, STL export of a built model, and URL/config encoding.
// No DOM, no WASM loading here.
import { DEFAULTS, LIMITS, UNITS, ENUMS, BOOLS, TEXTS, PHONES, PHONE_IDS, BUTTON_STYLES, DENSITY, sanitize, normalizeModel, normalizeEnum, normalizeBool, derive, coverGeometry, toSTL, isAlwaysOpen, autoArtRotate } from './geometry.js';
import { TEXT_CHARS, TEXT_MAX, normalizeText } from './font.js';
import { makeZip } from '../shared/zip.js';

export const NUMERIC_KEYS = Object.keys(LIMITS);
export const ENUM_KEYS = Object.keys(ENUMS);
export const KNOWN_KEYS = ['model', ...NUMERIC_KEYS, ...ENUM_KEYS, ...BOOLS, ...TEXTS];
export { PHONES, PHONE_IDS, BUTTON_STYLES, ENUMS };
const ALIASES = { lipHeight: 'lip', button: 'buttons', phone: 'model', bumperThickness: 'bumper', camera: 'protectCamera' };

const r2 = (v) => Math.round(v * 100) / 100;
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const grams = (cm3, rho) => Math.round(cm3 * rho * 10) / 10;

export const DESCRIPTIONS = {
  model: 'Phone model id',
  wall: 'Side wall thickness',
  back: 'Back plate thickness (with protectCamera on the effective thickness is raised to keep the camera recessed; MagSafe phones: Apple allows at most 2.1)',
  clearance: 'Gap between the phone and the case on every side (TPU: 0.2-0.3, rigid plastic: 0.4+)',
  lip: 'Height of the lip top above the glass (raised automatically when too low for the hook)',
  grille: "Speaker and microphone openings in the bottom edge: 'holes' (one opening with an arched top per hole and thin posts in between: no long bridge to sag when printing; the posts can be cut away afterwards) or 'slot' (one long slot per row)",
  topRound: 'Rounding of the two top edges of the lip, the outer one and the one facing the screen (shrunk automatically when the top is narrower)',
  lipOverlap: 'How far the screen hook reaches inward over the glass edge all around including corners (clamped clear of the active display area)',
  screenGap: 'Minimum free vertical height above the glass plane everywhere under the hook (room for a screen protector and clearance)',
  hookAngle: 'Overhang of the hook underside, degrees from the vertical: 45 = ramp, 55 = crisper and still without supports, 90 = square L that needs supports',
  sensorRelief: 'Cut the hook clear of Apple\'s front sensor and receiver keep-out cones at the top of the screen',
  cameraMargin: 'Margin of the camera opening around the camera plateau',
  protectCamera: 'Thicken the whole back plate (flat, no supports) so the highest point of the camera sits below the outer back face by cameraRecess; the back is then at least cameraTop - clearance + cameraRecess',
  cameraRecess: 'How far the highest point of the camera (lens glass or turret) sits below the outer back face when protectCamera is on, or below the face of the camera ring',
  cameraRing: 'Phones with a camera plateau across the whole width (iPhone 17 Pro Max): instead of thickening the whole back, a separate raised ring round the camera keeps a table off the lenses. It is a second STL, pushed in from the outside through the open back over the camera, before the phone: a thin collar all round (top, sides and along the camera step) slides between the case wall and the phone with a press fit, a one-layer bump clicks into a groove in the wall, and the phone then presses it against the wall. The case back stays thin. Turns protectCamera off.',
  buttons: "Side buttons: 'cover' (the case wall rests just above volume and side buttons, buttonGap of air, with a bump to find them; pressed through, for TPU; the silent switch and Camera Control are always cut out) or 'cutout' (open slots; the buttons stay recessed in the wall)",
  buttonMargin: 'Margin of the cutouts around each button',
  controlMargin: 'Camera Control opening (always cut, whatever the buttons mode): extra room past Apple\'s keepout, along the side and across the thickness; larger = easier to reach with a thumb. Stops 1 mm before the next button opening and 0.4 mm inside the back face and the glass (the info JSON says when it was limited)',
  controlOpening: "Camera Control opening: 'window' (closed, the back and the screen hook run on over it; its 25 mm top is held up while printing by controlPosts thin posts, cut away afterwards), 'bridge' (closed, a plain 25 mm bridge with nothing under it: print it with slicer supports in TPU, or in a rigid material) or 'notch' (open through the screen edge, the hook stops over it: nothing to bridge)",
  controlPosts: "Camera Control window (controlOpening 'window'): thin posts (0.8 mm) across it that hold its top up while printing, since TPU cannot bridge 25 mm; cut them away flush after printing. More posts = shorter spans",
  switchMargin: 'Ring/silent switch opening (always cut, also with button covers): how far it reaches past the switch along the side and across the thickness; larger = easier to flip with a fingertip. Clamped 1 mm short of the next button opening and 0.4 mm inside the back face and the glass plane',
  buttonGap: 'Covers: air between the top of each button and the inside of the cover (0 = touching; near zero so a press reaches the button straight away)',
  portPillars: 'Posts beside the port: width of the two posts that close the bottom opening on each side of the Lightning / USB-C port, tying the back to the lip (they may cover the two screws; narrowed automatically to stay clear of the microphone / speaker holes; 0 = open slot)',
  portClearance: 'Posts beside the port: free room between the port opening and each post, for the cable plug',
  bumper: 'Corner bumpers: extra wall thickness at the four corners (0 = none)',
  bumperAngle: 'Corner coverage: angular sweep (degrees) of each corner arc that gets the bumper thickness, centred on the 45 degree diagonal (90 = whole arc, 5 = small pad at the tip); the ends taper smoothly unless bumperEdge is sharp',
  bumperStyle: "Bumper style: 'solid' or 'hollow' (enclosed air pocket inside each bumper, softer and better at absorbing impacts; works best in TPU; falls back to solid with a warning when too thin or too short)",
  bumperEdge: "Bumper ends: 'smooth' (long taper into the wall, pointed look from above) or 'sharp' (a short shoulder where the end face turns back towards the wall, the reinforcement stays concentrated on the corner; the end faces are vertical, no supports)",
  bumperEdgeAngle: "Sharp bumper ends: angle between the end face and the side wall seen from above (90 = square step, smaller = steeper chamfer, longer end); only used with bumperEdge=sharp",
  bumperShell: 'Hollow bumpers: material left around the air pocket on every side',
  backPattern: "Back pattern: 'none', 'hex', 'circles', 'diamonds', 'squares', 'triangles', 'lines' or 'waves'",
  backPatternMode: "Back pattern mode: 'through' (holes through the back plate) or 'relief' (engraved into the outer back face)",
  backPatternDepth: 'Back relief depth (reduced so that at least 0.6 mm of back remains)',
  backPatternSize: 'Back pattern cell size (hole width / diameter / stripe width)',
  backPatternWeb: 'Material between back pattern cells (at least 1.2)',
  backArt: "Picture engraved on the back as 0.7-1 mm grooves ('none', 'portrait', 'dog', 'griffin' or 'eyesweb'); prints back-down without supports and replaces the back pattern",
  artWidth: 'Width of the engraved picture as drawn, before rotating (up to 100; the dog fits the back best at 72, the griffin at 54, the eyesweb logo at 50)',
  artRotate: "Turn of the engraved picture in degrees, counter-clockwise as seen from the back, any angle (-180..180). Default 'auto': the picture's own preferred turn (the dog stands head-up along the phone, 90).",
  artText: 'A line of text engraved under the picture (or on its own without one), kept as typed: upper and lower case, digits, a little punctuation and the accents à á â ä (on any letter; others are dropped), up to 32 characters',
  artText2: 'A second line of text under the first (same letters and size), up to 32 characters',
  textSize: 'Letter height of the engraved text (the groove is about an eighth of it, 0.5 to 1.2 mm)',
  textGap: 'Gap from the lowest point of the picture to the top of the text',
  artX: 'Horizontal shift of the picture from the middle of the back, as seen from the back (+ = right); the page also has a map to drag it',
  artY: 'Vertical shift of the picture from the middle of the area below the camera (+ = up)',
  artDepth: 'Depth of the engraved grooves (reduced so that at least 0.6 mm of back remains)',
  patternMargin: 'Distance of the patterns and the picture from the back edge rounding, the camera opening and the side cut-outs; with a picture or text and a back pattern, the solid plate left round each of them',
  sidePattern: "Side pattern on the straight side faces: 'none', 'ribs', 'slots', 'dots', 'chevrons' or 'waves'",
  sidePatternMode: "Side pattern mode: 'through' (holes through the wall, only where the cavity wall is straight, so mostly the 12 mini) or 'relief' (engraved)",
  sidePatternDepth: 'Side relief depth (reduced so that at least 0.6 mm of wall remains)',
  sidePatternSize: 'Side pattern element size (slot / rib width, dot diameter, stripe thickness)',
  sidePatternSpacing: 'Material between side pattern elements',
};

export function buildSchema() {
  const numeric = {};
  for (const [key, [min, max, step]] of Object.entries(LIMITS)) {
    numeric[key] = { type: 'number', unit: UNITS[key] ?? 'mm', min, max, step, default: DEFAULTS[key], description: DESCRIPTIONS[key] };
  }
  return {
    numeric,
    enum: {
      model: {
        type: 'enum', values: PHONE_IDS, names: Object.fromEntries(PHONE_IDS.map((id) => [id, PHONES[id].name])),
        default: DEFAULTS.model, description: DESCRIPTIONS.model,
      },
      buttons: { type: 'enum', values: BUTTON_STYLES, default: DEFAULTS.buttons, description: DESCRIPTIONS.buttons, urlAliases: ['covers, covered, flex (cover)', 'cut, open (cutout)'] },
      ...Object.fromEntries(ENUM_KEYS.filter((k) => k !== 'buttons').map((k) => [k, { type: 'enum', values: ENUMS[k], default: DEFAULTS[k], description: DESCRIPTIONS[k] }])),
    },
    boolean: Object.fromEntries(BOOLS.map((k) => [k, { type: 'boolean', default: DEFAULTS[k], description: DESCRIPTIONS[k] }])),
    text: Object.fromEntries(TEXTS.map((k) => [k, { type: 'string', maxLength: TEXT_MAX, characters: TEXT_CHARS, default: DEFAULTS[k], description: DESCRIPTIONS[k] }])),
  };
}

// ---------- Info ----------
export function stlFileName(p) {
  return `phone-case_${p.model}.stl`;
}
export const zipFileName = (p) => `phone-case_${p.model}.zip`;
export function ringFileName(p) {
  return `phone-case_${p.model}_camera-ring.stl`;
}

// `model` is the result of buildModel(); warnings = extra messages (clamped URL params, ...).
export function buildInfo(model, warnings = []) {
  const p = model.params, d = model.dims, ph = d.ph;
  const warn = [...warnings];
  if (ph.magsafe && d.back > 2.1) {
    warn.push(`Effective back thickness ${r2(d.back)} mm is above the 2.1 mm Apple allows for MagSafe${p.protectCamera && d.back > p.back ? ' (raised by the camera protection)' : ''}: wireless charging and magnets may work poorly (total gap to the phone: ${r2(d.back + d.c)} mm). Camera protection may weaken MagSafe: it is your choice, lower cameraRecess or turn protectCamera off to prefer MagSafe.`);
  }
  if (p.lip < d.lipEff - 1e-9) warn.push(`Lip height raised from ${p.lip} to ${r2(d.lipEff)} mm: the sloped underside of the hook needs that much room.`);
  if (p.hookAngle > 55) warn.push(`Hook underside at ${p.hookAngle} degrees from the vertical: ${p.hookAngle >= 75 ? 'it needs supports' : 'it may need supports (or 0.12 mm layers)'}. Up to 55 prints without.`);
  if (d.lipOverlapClamped) warn.push(`Lip overlap clamped from ${p.lipOverlap} to ${r2(d.lipOverlap)} mm so the hook stays at least 0.3 mm clear of the active display area.`);
  if (p.sensorRelief && d.sensorReliefCut) warn.push('Front sensor relief interrupts the top screen hook over the notch/sensors to keep Apple\'s front keep-out cones clear.');
  if (!p.sensorRelief && d.sensorObstructed) warn.push('Front sensor relief is off: the top lip obstructs Apple\'s front sensor/receiver keep-out cones.');
  if (p.cameraRing && !d.ringActive) warn.push(d.plateau ? `The camera ring needs the camera plateau (${d.plateau.height} mm) standing out of the back: use a back under ${r2(d.plateau.height)} mm. No ring was built.` : 'The camera ring is for phones with a camera plateau across the whole width (iPhone 17 Pro Max): no ring was built.');
  if (!p.protectCamera && d.cameraRecessed < 0 && !d.ringActive) {
    warn.push(`The camera sticks out ${r2(-d.cameraRecessed)} mm beyond the case back, so the lenses can touch a table. Turn on protectCamera or use a back of at least ${r2(d.camTop - d.c + p.cameraRecess)} mm.`);
  }
  if (p.bumperStyle === 'hollow' && p.bumper > 0 && d.bumper.notes.length) warn.push(...d.bumper.notes);
  if (p.bumperStyle === 'hollow' && p.bumper === 0) warn.push('Hollow bumpers need a bumper thickness above 0: nothing was changed.');
  const switches = d.openings.filter((o) => o.kind === 'switch'), keepouts = d.openings.filter((o) => o.kind === 'keepout');
  for (const o of switches) if (o.clamped) warn.push(`${cap(o.label)} opening limited to ${r2(o.along)} mm along the side and ${r2(o.across)} mm across the thickness (asked ${r2(o.requested)}): it stops 1 mm before the next button and keeps the back and the screen lip whole.`);
  for (const o of keepouts) {
    if (o.notch) warn.push(`${cap(o.label)} opening is a notch open through the screen edge, so it prints without supports; the screen hook stops for ${o.length} mm there${o.clamped ? ', and the opening stays 0.4 mm above the back face' : ''}.`);
    else {
      warn.push(o.posts.length
        ? `${cap(o.label)} window: ${o.posts.length} thin posts hold its top up while printing (spans of ${o.span} mm); cut them away flush after printing.`
        : `${cap(o.label)} window: its top is a plain ${o.length} mm bridge; in TPU print it with supports (or choose the window with print posts).`);
      if (o.clamped) warn.push(`${cap(o.label)} opening: Apple's keepout is ${o.requestedHeight} mm across the thickness; the opening stops 0.4 mm short of the back face and the glass (${o.height} mm) so the back and the screen lip run on unbroken.`);
    }
  }
  if (d.ringActive) { /* the ring covers what stands out */ } else if (d.plateau?.open) warn.push(`The camera plateau (${d.plateau.height} mm) is thicker than the back (${r2(d.back)} mm): the case is open over the whole plateau, only its sides are covered. Turn on protectCamera to cover it.`);
  else if (d.plateau && d.plateau.skin < 0.6) warn.push(`Only ${d.plateau.skin} mm of back is left over the camera plateau pocket: use a thicker back or turn on protectCamera.`);
  warn.push(...(d.portPillars?.notes || []));
  warn.push(...(d.grille?.notes || []));
  warn.push(...(d.patterns?.warnings || []));
  const covers = d.covers || [];
  if (covers.some((c) => c.tooThin)) warn.push('Wall is too thin for the button covers: the membrane over a button may rub on it. Increase the wall or use cutouts.');
  const vol = model.case.volume() / 1000;

  const camera = ph.camera;
  const openings = {
    camera: { x0: camera.x0, y0: camera.y0, width: camera.w, height: camera.h, margin: p.cameraMargin },
    buttons: p.buttons === 'cover'
      ? { style: 'cover', cutouts: ph.buttons.filter(isAlwaysOpen).map((b) => b.name), covered: ph.buttons.filter((b) => !isAlwaysOpen(b)).map((b) => b.name), gapOverButton: Math.min(...(d.covers || []).map((c) => c.gap)), coverThickness: Math.min(...(d.covers || []).map((c) => r2(c.thickness))) }
      : { style: 'cutout', cutouts: ph.buttons.map((b) => b.name), covered: [] },
    keepouts: keepouts.map((o) => ({ name: o.name, style: o.notch ? 'notch' : o.posts.length ? 'window' : 'bridge', printPosts: o.posts.length, postSpan: o.posts.length ? o.span : null, margin: o.margin, length: o.length, height: o.height, cornerRadius: r2(o.r), flareDeg: o.flareDeg, limited: o.clamped })),
    plateau: d.plateau ? { height: d.plateau.height, fromTop: d.plateau.bottom, backLeftOver: Math.max(0, d.plateau.skin), open: d.plateau.open } : null,
    switch: switches.length ? { margin: p.switchMargin, alongSide: switches[0].along, acrossThickness: switches[0].across, length: switches[0].length, height: switches[0].height, limited: switches[0].clamped } : null,
    bottom: ph.bottom.map((b) => b.name),
    grille: d.grille ? { style: d.grille.style, rows: d.grille.rows } : null,
    portPosts: d.portPillars && d.portPillars.width > 0
      ? { width: d.portPillars.width, clearanceToPort: p.portClearance, roomForPlug: d.portPillars.gapBetween }
      : null,
    mergedGroups: d.openings.filter((o) => o.names?.length > 1).map((o) => o.names),
  };
  return {
    model: p.model,
    phone: {
      name: ph.name, width: ph.body.width, height: ph.body.height, depth: ph.body.depth, magsafe: !!ph.magsafe,
      confidence: ph.confidence, notes: ph.notes, sources: ph.sources,
    },
    outer: { width: d.outer.width, height: d.outer.height, thickness: d.outer.thickness, unit: 'mm' },
    wallToPhone: r2(d.sideOut),
    backToPhone: r2(d.c + d.back),
    back: { requested: p.back, effective: r2(d.back), raisedByCameraProtection: p.protectCamera && d.backRaised },
    lip: {
      requested: p.lip,
      effective: r2(d.lipEff),
      overlap: r2(d.lipOverlap),
      screenGap: p.screenGap,
      hookGap: r2(d.hookGap),
      undersideChamferDeg: p.hookAngle,
    },
    camera: {
      topAboveBackGlass: r2(d.camTop), protected: d.ringActive || (p.protectCamera && d.cameraRecessed >= p.cameraRecess - 1e-6),
      recessBelowBackFace: r2(d.cameraRecessed), sticksOutMm: r2(Math.max(0, -d.cameraRecessed)),
      summary: d.ringActive ? `camera ring: lenses ${r2(d.ring.lensClearance)} mm below its face, which stands ${r2(d.ring.standsOut)} mm out of the back` : d.cameraRecessed >= 0 ? `camera recessed by ${r2(d.cameraRecessed)} mm${p.protectCamera ? ' (protected)' : ''}` : `camera sticks out by ${r2(-d.cameraRecessed)} mm`,
    },
    // separate part that locks into the case from the inside (see the printing notes)
    cameraRing: d.ringActive ? { ...d.ring, file: ringFileName(p) } : null,
    bumpers: p.bumper > 0 ? { thickness: p.bumper, coverageDeg: p.bumperAngle, edge: p.bumperEdge, edgeAngleDeg: p.bumperEdge === 'sharp' ? p.bumperEdgeAngle : null, style: d.bumper.style, requestedStyle: p.bumperStyle, shell: d.bumper.style === 'hollow' ? p.bumperShell : null, pocketVolumeCm3: r2(d.bumper.pocketVolume / 1000), ...(d.bumper.style === 'hollow' ? { hollowCorners: d.bumper.hollowCorners ?? 4 } : {}) } : null,
    patterns: {
      back: d.patterns.back, sides: d.patterns.sides,
      art: d.patterns.art ? (({ map, ...a }) => a)(d.patterns.art) : null, // placement included; the map polygons are for the page
      estimatedMaterialSaved: { cm3: r2(d.patterns.savedMm3 / 1000), grams: { tpu: grams(d.patterns.savedMm3 / 1000, DENSITY.tpu), pla: grams(d.patterns.savedMm3 / 1000, DENSITY.pla) } },
    },
    openings,
    parts: {
      case: { volumeCm3: r2(vol), grams: { tpu: grams(vol, DENSITY.tpu), pla: grams(vol, DENSITY.pla) } },
      ...(d.ringActive ? { ring: { volumeCm3: d.ring.volumeCm3, grams: { tpu: grams(d.ring.volumeCm3, DENSITY.tpu), pla: grams(d.ring.volumeCm3, DENSITY.pla) } } } : {}),
    },
    material: { recommended: 'TPU 95A', densityGcm3: DENSITY, note: 'Rigid PLA/PETG cases are hard to fit: the lip does not flex over the phone. Use TPU 95A.' },
    printing: [
      'Print with the back on the bed and the opening up: the STL is already in that orientation, no supports needed.',
      'Material: TPU 95A recommended (flexible, the lip snaps over the phone). Rigid PLA/PETG: increase the clearance and expect a hard fit.',
      'TPU tips: print slowly (20-30 mm/s), retraction minimal, 3 perimeters, 15-20% infill.',
      ...(d.ringActive ? ['Camera ring: print it face down too (its STL is in that orientation, no supports: the bump on the collar slopes at 45 degrees; the collar is one line thick, so print it with one perimeter and no ironing). Fit it before the phone: from the outside push the collar into the open back over the camera until the bump clicks into the groove all round, then put the phone in, it presses the collar against the wall.'] : []),
    ],
    files: { case: stlFileName(p), ...(d.ringActive ? { ring: ringFileName(p) } : {}), download: d.ringActive ? zipFileName(p) : stlFileName(p) },
    params: JSON.parse(JSON.stringify(p)),
    warnings: warn,
  };
}

// Binary STL: part 'case' (print pose, on the bed), 'phone' (reference body, same frame) or 'ring' (the camera ring,
// face down on the bed).
export function buildSTL(model, part = 'case') {
  if (part === 'case') return toSTL([model.case.getMesh()]);
  if (part === 'phone') return toSTL([model.phone.getMesh()]);
  if (part === 'ring') {
    if (!model.ring) throw new Error('No camera ring in this model: set cameraRing on a phone with a full-width camera plateau.');
    const onBed = model.ring.translate([0, 0, -model.ring.boundingBox().min[2]]); // face down on the bed
    const stl = toSTL([onBed.getMesh()]);
    onBed.delete();
    return stl;
  }
  throw new Error(`Unknown part "${part}": use 'case', 'phone' or 'ring'.`);
}

// What the Download button saves: the case STL, or with a camera ring one zip holding both STLs.
export function buildDownload(model) {
  const p = model.params;
  if (!model.ring) return { name: stlFileName(p), data: buildSTL(model, 'case'), type: 'model/stl' };
  const files = [{ name: stlFileName(p), data: buildSTL(model, 'case') }, { name: ringFileName(p), data: buildSTL(model, 'ring') }];
  return { name: zipFileName(p), data: makeZip(files), type: 'application/zip' };
}

export function toBase64(buf) {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

// ---------- Params, URL and config ----------
// Keeps known keys only (aliases mapped); returns { params, ignored }.
export function pickKnown(obj) {
  const params = {}, ignored = [];
  for (const [k0, v] of Object.entries(obj && typeof obj === 'object' ? obj : {})) {
    const k = ALIASES[k0] ?? k0;
    if (KNOWN_KEYS.includes(k)) params[k] = v; else ignored.push(k0);
  }
  return { params, ignored };
}

// Merge (or replace) a partial config; returns { params (sanitized), ignored, clamped }.
export function mergeParams(current, partial = {}, replace = false) {
  const { params: inc, ignored } = pickKnown(partial);
  const next = replace ? { ...DEFAULTS, ...inc } : { ...current, ...inc };
  const params = sanitize(next);
  const clamped = [];
  for (const k of NUMERIC_KEYS) {
    if (k === 'artRotate') continue; // any angle is fine (folded into -180..180, words become the picture's own turn)
    if (k in inc && Number(inc[k]) !== params[k]) clamped.push(`${k}: ${JSON.stringify(inc[k])} -> ${params[k]} (allowed ${LIMITS[k][0]}..${LIMITS[k][1]})`);
  }
  if ('model' in inc && normalizeModel(inc.model) == null) clamped.push(`model: ${JSON.stringify(inc.model)} -> ${params.model} (allowed ${PHONE_IDS.join(', ')})`);
  for (const k of ENUM_KEYS) {
    if (k in inc && normalizeEnum(k, inc[k]) == null) clamped.push(`${k}: ${JSON.stringify(inc[k])} -> ${params[k]} (allowed ${ENUMS[k].join(', ')})`);
  }
  for (const k of TEXTS) {
    // extra spaces are expected to go; say so only when characters had to go
    const plain = k in inc ? String(inc[k] ?? '').normalize('NFC').replace(/\s+/g, ' ').trim() : null;
    if (plain !== null && plain !== params[k]) clamped.push(`${k}: ${JSON.stringify(inc[k])} -> ${JSON.stringify(params[k])} (letters A-Z and a-z, digits, ${TEXT_CHARS.replace(/[A-Za-z0-9 ]/g, '').replace(/[^\x00-\x7f]/g, '')} and the accents à á â ä on vowels, at most ${TEXT_MAX})`);
  }
  for (const k of BOOLS) {
    if (k in inc && normalizeBool(inc[k]) == null) clamped.push(`${k}: ${JSON.stringify(inc[k])} -> ${params[k]} (allowed true, false)`);
  }
  return { params, ignored, clamped };
}

export function encodeConfig(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeConfig(text) {
  const b64 = String(text).trim().replace(/-/g, '+').replace(/_/g, '/');
  const s = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0))));
}
const readConfig = (text) => {
  const t = String(text).trim();
  return t.startsWith('{') ? JSON.parse(t) : decodeConfig(t);
};

// Parses a URL: `config` (hash #config=... or ?config=..., base64url JSON or URL-encoded JSON), then
// individual query params (?model=iphone-xr&wall=1.8&buttons=cover). Returns { params, ignored }.
// Invalid values are listed in `ignored` (human-readable), out-of-range ones are clamped later by mergeParams.
export function parseUrl(search = '', hash = '') {
  const q = new URLSearchParams(String(search).replace(/^\?/, ''));
  const h = new URLSearchParams(String(hash).replace(/^#/, ''));
  const params = {}, ignored = [];
  const cfg = h.get('config') ?? q.get('config');
  if (cfg) {
    try {
      const { params: c, ignored: ig } = pickKnown(readConfig(cfg));
      Object.assign(params, c);
      ig.forEach((k) => ignored.push(`config key "${k}" is unknown`));
    } catch { ignored.push('config could not be decoded (expected base64url or URL-encoded JSON)'); }
  }
  for (const src of [h, q]) {
    for (const [k0, v] of src) {
      const k = ALIASES[k0] ?? k0;
      if (k0 === 'config') continue;
      if (k === 'model') {
        const m = normalizeModel(v);
        if (m) params.model = m; else ignored.push(`model=${v} is not a known phone (use ${PHONE_IDS.join(', ')})`);
      } else if (ENUM_KEYS.includes(k)) {
        const b = normalizeEnum(k, v);
        if (b) params[k] = b; else ignored.push(`${k0}=${v} is not valid (use ${ENUMS[k].join(', ')})`);
      } else if (BOOLS.includes(k)) {
        const b = normalizeBool(v);
        if (b != null) params[k] = b; else ignored.push(`${k0}=${v} is not valid (use 1 or 0)`);
      } else if (TEXTS.includes(k)) {
        params[k] = normalizeText(v);
      } else if (k === 'artRotate' && ['auto', 'default', 'none', 'upright'].includes(v.trim().toLowerCase())) {
        params[k] = v.trim().toLowerCase(); // words sanitize() turns into an angle (auto = the picture's own turn)
      } else if (NUMERIC_KEYS.includes(k)) {
        if (v.trim() !== '' && Number.isFinite(Number(v))) params[k] = Number(v);
        else ignored.push(`${k0}=${v} is not a number`);
      } else ignored.push(`unknown parameter "${k0}"`);
    }
  }
  return { params, ignored };
}

// Final params for a URL/CLI request: current + partial.
export function resolveConfig(current, parsed, replace = false) {
  const m = mergeParams(current, parsed.params, replace);
  return { params: m.params, ignored: [...parsed.ignored, ...m.ignored.map((k) => `unknown key "${k}"`)], clamped: m.clamped };
}

// Param keys that differ from the defaults (compact config for links).
export function diffFromDefaults(p) {
  const out = {};
  // artRotate's default is the picture's own turn, so it depends on backArt
  const def = (k) => (k === 'artRotate' ? autoArtRotate(p.backArt) : DEFAULTS[k]);
  for (const k of KNOWN_KEYS) if (p[k] !== def(k) && !(k === 'artRotate' && p[k] === 'auto')) out[k] = p[k];
  return out;
}

// Shareable URL: short readable query form (model always, then the changed params only).
export function buildShareUrl(p, base) {
  const diff = diffFromDefaults(p);
  const q = [];
  q.push(`model=${p.model}`);
  for (const k of [...NUMERIC_KEYS, ...ENUM_KEYS, ...BOOLS, ...TEXTS]) if (k in diff) q.push(`${k}=${typeof diff[k] === 'boolean' ? (diff[k] ? 1 : 0) : encodeURIComponent(diff[k])}`);
  return `${base}?${q.join('&')}`;
}

export { derive, coverGeometry };
