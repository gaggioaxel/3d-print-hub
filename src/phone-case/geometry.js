// Geometry of a phone case, driven by the data in phones.js (adding a phone = adding an entry there).
//
// Frames. Phone data is in the "phone frame" seen from the FRONT: x from the left edge, y from the top
// edge, z from the back face. Here the model uses X = x - width/2, Y = height/2 - y (up), Z = phone z.
// The case is built in this frame (cavity around the phone at Z 0..depth), then moved up by `zShift`
// so that its lowest point is on the bed (z = 0): print orientation = back on the bed, opening up.
//
// Method: the phone body is a convex solid (rounded rectangle plan, circular edge rounding), so the
// phone, the cavity and the outer shell are all convex hulls of a few plan outlines stacked at
// different heights. The lip underside is a 45 degree chamfer (prints without supports).

import { PHONES, PHONE_IDS, isPort, isAlwaysOpen, featureLabel } from './phones.js';
import { ARTWORKS } from './artwork.js';
import { normalizeText, textStrokes } from './font.js';
import { BACK_PATTERNS, SIDE_PATTERNS, PATTERN_MODES, buildBackPattern, buildSidePattern } from './patterns.js';

export { PHONES, PHONE_IDS, isPort, isAlwaysOpen, featureLabel, BACK_PATTERNS, SIDE_PATTERNS, PATTERN_MODES };

export const DEFAULTS = {
  model: 'iphone-12-mini',
  wall: 1.6, // side wall thickness
  back: 1.4, // back plate thickness
  clearance: 0.3, // gap between phone and case on all sides
  lip: 1.2, // lip top above the glass plane
  topRound: 1, // rounding of both top edges of the lip (outside and towards the screen)
  lipOverlap: 0.6, // how far the hook reaches inward over the glass edge (all round incl. corners)
  screenGap: 0.8, // minimum free vertical height above the glass plane everywhere under the hook
  hookAngle: 55, // overhang of the hook underside from the vertical: 45 = ramp, 90 = square L (needs supports)
  sensorRelief: true, // cut the hook clear of Apple's front sensor keep-out cones
  cameraMargin: 1.0, // camera opening is the camera plateau grown by this
  protectCamera: true, // thicken the whole back so the camera ends up below the outer back face
  cameraRecess: 0.4, // how far the highest point of the camera sits below the outer back face (protectCamera)
  cameraRing: false, // full-width camera plateau (17 Pro Max): a separate raised ring round the camera instead of a thick back
  buttons: 'cover', // 'cover' (wall over the button, pressed through) | 'cutout' (open slot)
  buttonMargin: 0.5, // cutout margin around each button
  buttonGap: 0.1, // covers: air between the top of the button and the inside of the cover (near zero = direct press)
  switchMargin: 0.5, // ring/silent switch: how far its opening extends past the switch, along the side and across the thickness
  controlMargin: 0, // Camera Control: extra room past Apple's keepout, along the side and across the thickness
  controlOpening: 'window', // Camera Control: 'window' = closed, with print posts under its top | 'bridge' = closed, plain bridge (no posts) | 'notch' = open through the screen edge
  controlPosts: 3, // Camera Control window: thin posts holding up its top while printing (TPU cannot bridge 25 mm), cut away afterwards
  portPillars: 3, // width of the two posts that close the bottom opening either side of the port (0 = open slot)
  portClearance: 2, // free room between the port opening and each post, for cable plugs
  grille: 'holes', // speaker / mic: 'holes' = one arched opening per hole, posts in between (no long bridge to sag) | 'slot'
  bumper: 4, // extra thickness at the four corners (sticks out so the air chamber inside has room to cushion)
  bumperAngle: 90, // angular sweep (degrees) of each corner arc that gets the extra thickness
  bumperStyle: 'hollow', // 'solid' | 'hollow' (enclosed air pocket, softer, TPU)
  bumperEdge: 'smooth', // 'smooth' (long taper into the wall) | 'sharp' (short shoulder)
  bumperEdgeAngle: 80, // sharp ends: angle (degrees) between the end face and the side wall in top view (90 = square step)
  bumperShell: 0.8, // hollow bumpers: material left around the pocket
  backPattern: 'none',
  backPatternMode: 'through', // 'through' | 'relief'
  backPatternDepth: 0.6, // relief depth into the outer back face
  backPatternSize: 6, // cell size
  backPatternWeb: 1.6, // material between cells
  backArt: 'none', // picture engraved as ~1 mm grooves (prints back-down without supports); replaces the back pattern
  artWidth: 56,
  artX: 0, // shift right (+) or left (-) as seen from the back, from the middle of the back
  artY: 0, // shift up (+) or down (-) from the middle of the area below the camera
  artRotate: 'auto', // any angle in degrees, counter-clockwise as seen from the back; 'auto' = the picture's own preferred turn
  artDepth: 0.6,
  artText: '', // a line of text engraved under the picture (as typed; on its own when there is no picture)
  artText2: '', // a second line under the first
  textSize: 5, // its letter height
  textGap: 3, // from the lowest point of the picture to the top of the letters
  patternMargin: 2.5, // distance of the patterns from the edges and from the openings
  sidePattern: 'none',
  sidePatternMode: 'relief',
  sidePatternDepth: 0.6,
  sidePatternSize: 3,
  sidePatternSpacing: 2.5,
};

export const LIMITS = {
  wall: [1, 3, 0.1],
  back: [0.8, 4, 0.1],
  clearance: [0.1, 1, 0.05],
  lip: [0.6, 3, 0.1],
  topRound: [0, 2, 0.1],
  lipOverlap: [0, 1.5, 0.1],
  screenGap: [0.3, 2, 0.1],
  hookAngle: [45, 90, 5],
  cameraMargin: [0.3, 2, 0.1],
  cameraRecess: [0, 1.5, 0.1],
  buttonMargin: [0.2, 1.5, 0.1],
  buttonGap: [0, 1, 0.05],
  switchMargin: [0.2, 4, 0.1],
  controlMargin: [0, 4, 0.1],
  portPillars: [0, 3, 0.1],
  controlPosts: [1, 6, 1],
  portClearance: [0.5, 3, 0.1],
  bumper: [0, 6, 0.1],
  bumperAngle: [5, 90, 5],
  bumperEdgeAngle: [30, 90, 5],
  bumperShell: [0.8, 2, 0.1],
  backPatternDepth: [0.2, 1.5, 0.1],
  backPatternSize: [3, 20, 0.5],
  backPatternWeb: [1.2, 6, 0.1],
  artWidth: [20, 100, 1],
  artX: [-40, 40, 0.5],
  artY: [-60, 60, 0.5],
  artRotate: [-180, 180, 1],
  artDepth: [0.2, 1, 0.1],
  textSize: [3, 12, 0.5],
  textGap: [0, 20, 0.5],
  patternMargin: [1, 10, 0.5],
  sidePatternDepth: [0.2, 1.2, 0.1],
  sidePatternSize: [2, 12, 0.5],
  sidePatternSpacing: [1.2, 8, 0.1],
};

export const UNITS = { hookAngle: 'deg', bumperAngle: 'deg', bumperEdgeAngle: 'deg', artRotate: 'deg', controlPosts: 'count' };
export const BUTTON_STYLES = ['cutout', 'cover'];
export const BUMPER_STYLES = ['solid', 'hollow'];
export const BUMPER_EDGES = ['smooth', 'sharp'];
export const GRILLE_STYLES = ['holes', 'slot'];
export const CONTROL_OPENINGS = ['window', 'bridge', 'notch'];
// Enum params: key -> allowed values (first = canonical). Aliases are matched in normalizeEnum.
export const ENUMS = {
  buttons: BUTTON_STYLES,
  bumperStyle: BUMPER_STYLES,
  bumperEdge: BUMPER_EDGES,
  grille: GRILLE_STYLES,
  controlOpening: CONTROL_OPENINGS,
  backArt: ['none', ...Object.keys(ARTWORKS)],
  backPattern: BACK_PATTERNS,
  backPatternMode: PATTERN_MODES,
  sidePattern: SIDE_PATTERNS,
  sidePatternMode: PATTERN_MODES,
};
export const BOOLS = ['protectCamera', 'sensorRelief', 'cameraRing'];
export const TEXTS = ['artText', 'artText2']; // free text, see normalizeText() in font.js

// Fixed design constants (mm).
const LIP_BAND = 0.4; // minimum straight band of the lip above the chamfer
const MIN_BACK_LEFT = 0.6; // relief never leaves less than this of the back plate
// Camera ring (cameraRing): fits and sizes of the separate part, see buildModel()
// A thin collar round the plateau band, pressed between the phone and the case wall, with a one-layer click bump.
const RING_GAP = 0.05; // between the ring's plate and the plateau face (the phone presses on it)
const RING_FIT = 0.02; // between the collar and the case: a press fit
const RING_COLLAR = 0.45; // collar thickness: one TPU line
const RING_BUMP = 0.2; // click bump on the collar's outside, one layer, 45 degree flanks
const RING_LEDGE = 0.5; // case material under the bump, from the bed
const RING_TOP_GAP = 0.05; // collar top below the phone's back glass
const RING_SKIN = 0.6; // case wall left outside the bump's pocket (the wall grows if it is thinner)
const RING_PLATE_OUT = 0.75; // the plate reaches this far past the collar, so its corners can be rounded
const RING_CORNER_R = 2.5; // plan radius of the plate's corners (the square ones along the camera step)
const RING_CHAMFER = 0.6; // 45 degree chamfer round the face that touches the table
// Heights of the collar (model frame): bump base, collar top, top of its cut in the case.
function ringHeights(zMin) {
  // (on a thin back the bump moves down so it stays below the collar's sloped top)
  const zTopC = -RING_TOP_GAP, zB = Math.min(zMin + RING_LEDGE, zTopC - RING_COLLAR + 0.05 - 2 * RING_BUMP - 0.02);
  return { zB, zTopC, zCeil: zTopC + RING_FIT };
}
const MIN_SIDE_LEFT = 0.6; // ... or of the side wall
const SHARP_ROUND = 0.5; // chamfer on the outer edge of a sharp bumper shoulder
const MIN_HOLLOW_CLEAR = 0.8; // hollow bumper: smallest pocket cross-section width
const COVER_MIN = 0.5; // thinnest wall left over a covered button
const COVER_POCKET = 0.3; // pocket margin around a covered button (along it and across the thickness)
const BUMP = 0.5; // height of the button bump on a cover
const MIN_WEB = 1.0; // minimum material between adjacent openings (closer ones are merged)
const CONTROL_POST = 0.8; // width of the Camera Control window's print posts (two TPU lines)
const NOTCH_MOUTH = 0.8; // Camera Control notch: 45° chamfer where it meets the screen edge
const SWITCH_Z_KEEP = 0.4; // the switch opening stays this far above the back face and below the glass
const TEXT_LEAD = 1.7; // engraved text: baseline to baseline of the two lines, in letter heights (room for descenders)
const ART_LINE = 0.7, ART_HATCH = 1.0, ART_RIB = 0.8; // engraved artwork: groove width, material between contour and hatching
const PORT_MARGIN = 0.2; // margin around the Lightning / USB-C keepout
const PILLAR_HOLE_GAP = 0.3, PILLAR_MIN = 0.8; // posts beside the port: distance kept from the nearest grille hole, narrowest post built
const GRILLE_Z = 0.8, GRILLE_X = 0.5; // speaker/mic slot margins
const GRILLE_HOLE = 0.2, GRILLE_POST_MIN = 0.5; // per-hole openings: margin around each hole, thinnest post between two
const SLOT_R = 1.0; // corner radius of the button slots
export const DENSITY = { tpu: 1.21, pla: 1.24 }; // g/cm3

const SEG = 48;
const COS45 = Math.SQRT1_2;
const CORNER_STEPS = 4; // interpolated points per segment of Apple's corner table
const MAX_OUTLINE_CHORD = 1.0; // ... but no outline chord shorter than this is split further (sag < 0.02 mm)
const EDGE_STEP = 6; // sampling step (mm) along the straight edges of the outline
const PLATEAU_TAPER = 14; // mm below a full-width camera plateau over which the wall round it fades back to the plain wall
const SECTION_STEPS = 3; // ... and per segment of its side-section table
const EXT = 1; // how far the face planes are extended inward to give the section polyline an end normal
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------- Exact outline and section (Apple's tables, see phones.js) ----------
// Convex, G1-smooth, symmetric quadratic-Bezier interpolation of a tabulated Apple curve.
// Operates in CCW coordinates (corner: [-u, -v]; section: [-u, z]):
//  - Takes the upper/right convex chain first so a slight non-convexity in the table (12 mini's
//    1.15 flat-area start point makes [0.95, 0.075] sit ~0.04 mm inside the convex hull) is bridged
//    by a straight hull chord rather than creating an inward dent or bulging further away.
//  - Uses symmetric unit-bisector tangents at interior vertices (pinned along vertical flat bands
//    and straight edge tangents at the endpoints), so every quadratic Bezier segment is guaranteed
//    strictly convex, passes exactly through every convex tabulated point, preserves diagonal /
//    mid-plane symmetry, and never overshoots the phone bounding box.
function densifyConvex(pts, steps, tStart, tEnd, isSec) {
  if (pts.length < 3) return pts.map((q) => [...q]);
  const toCCW = ([u, v]) => (isSec ? [-u, v] : [-u, -v]);
  const fromCCW = ([x, y]) => (isSec ? [-x, y] : [-x, -y]);
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
  const chain = [];
  for (let idx = 0; idx < pts.length; idx++) {
    const q = toCCW(pts[idx]);
    while (chain.length >= 2 && cross(chain[chain.length - 2].q, chain[chain.length - 1].q, q) < -1e-9) chain.pop();
    chain.push({ idx, q });
  }
  const P = chain.map((s) => s.q);
  const n = P.length;
  const chords = [];
  const isBridge = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1];
    const L = Math.hypot(dx, dy) || 1;
    chords.push([dx / L, dy / L]);
    isBridge.push(chain[i + 1].idx - chain[i].idx > 1);
  }
  const T = new Array(n);
  T[0] = tStart;
  T[n - 1] = tEnd;
  for (let i = 1; i < n - 1; i++) {
    const a = chords[i - 1], b = chords[i];
    if (isSec && (Math.abs(a[0]) < 1e-9 || Math.abs(b[0]) < 1e-9)) {
      T[i] = Math.abs(a[0]) < 1e-9 ? a : b;
    } else {
      const sx = a[0] + b[0], sy = a[1] + b[1], L = Math.hypot(sx, sy) || 1;
      T[i] = [sx / L, sy / L];
    }
  }
  const out = [P[0]];
  for (let i = 0; i < n - 1; i++) {
    const p0 = P[i], p2 = P[i + 1], d0 = T[i], d1 = T[i + 1];
    if (steps <= 1 || isBridge[i]) { out.push(p2); continue; }
    const det = d0[0] * d1[1] - d0[1] * d1[0];
    const dx = p2[0] - p0[0], dy = p2[1] - p0[1];
    const s = det > 1e-9 ? (dx * d1[1] - dy * d1[0]) / det : -1;
    const t = det > 1e-9 ? (d0[0] * dy - d0[1] * dx) / det : -1;
    if (s > 1e-9 && t > 1e-9) {
      const Q = [p0[0] + s * d0[0], p0[1] + s * d0[1]];
      // Plan outline: subdivide only as much as the chord needs (a densely tabulated corner, like the
      // XR's, would otherwise multiply the vertex count and the build time for no gain in accuracy).
      const nk = isSec ? steps : Math.min(steps, Math.max(1, Math.ceil(Math.hypot(dx, dy) / MAX_OUTLINE_CHORD)));
      for (let k = 1; k <= nk; k++) {
        const u = k / nk, v = 1 - u;
        out.push([v * v * p0[0] + 2 * u * v * Q[0] + u * u * p2[0], v * v * p0[1] + 2 * u * v * Q[1] + u * u * p2[1]]);
      }
    } else {
      out.push(p2);
    }
  }
  return out.map(fromCCW);
}

// Plan outline of the phone, centred on the origin, counter-clockwise, as [x, y]. One corner comes
// from Apple's table and is mirrored into the other three; the straight edges are the segments
// between consecutive corners.
export function planOutline(ph) {
  const { width: W, height: H } = ph.body;
  const q = densifyConvex(ph.outlineCorner, CORNER_STEPS, [0, 1], [-1, 0], false); // [u, v] inward from the corner, u increasing
  const tr = q.map(([u, v]) => [W / 2 - u, H / 2 - v]); // +x,+y corner: right edge -> top edge (CCW)
  const mir = (pts, sx, sy) => pts.map(([x, y]) => [sx * x, sy * y]);
  const corners = [tr, mir(tr, -1, 1).reverse(), mir(tr, -1, -1), mir(tr, 1, -1).reverse()];
  // The straight edges between corners get intermediate points too: the corner bumpers and the wall
  // offsets are measured along the outline, so it has to be sampled evenly all the way round.
  const out = [];
  for (let k = 0; k < 4; k++) {
    out.push(...corners[k]);
    const a = corners[k][corners[k].length - 1], b = corners[(k + 1) % 4][0];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / EDGE_STEP));
    for (let i = 1; i < n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  }
  return out;
}

// Outward unit normal of every edge of a counter-clockwise polygon.
function edgeNormals(poly) {
  return poly.map(([x0, y0], i) => {
    const [x1, y1] = poly[(i + 1) % poly.length];
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
    return [dy / L, -dx / L];
  });
}

// Miter direction at every vertex: where the vertex goes when the outline is offset by 1 mm. For a
// convex outline this is the exact offset of the edges; no rounding is needed because the densified
// outline turns by a fraction of a degree per vertex.
function miters(normals, closed) {
  const n = normals.length;
  return normals.map((b, i) => {
    const a = normals[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    return miterOf(a, b);
  });
}
// Miter of two unit normals, capped so a near-cusp cannot throw the offset point to infinity.
function miterOf(a, b) {
  const k = 1 + a[0] * b[0] + a[1] * b[1];
  if (k < 0.5) return [(a[0] + b[0]) / 2 || b[0], (a[1] + b[1]) / 2 || b[1]];
  return [(a[0] + b[0]) / k, (a[1] + b[1]) / k];
}

// The plan outline offset by s (negative = inward).
export function offsetOutline(poly, s) {
  if (!s) return poly.map((q) => [...q]);
  const m = miters(edgeNormals(poly), true);
  return poly.map(([x, y], i) => [x + s * m[i][0], y + s * m[i][1]]);
}

// Side section as [s, z] stations: s is the plan offset from the widest plane (0 there, negative
// inward), z the height above the back face. Both faces are extended inward by EXT so the polyline
// has a well-defined outward normal at each end (pointing down at the back, up at the front).
export function sectionLine(ph) {
  const pts = densifyConvex(ph.sectionProfile.points, SECTION_STEPS, [1, 0], [-1, 0], true).map(([u, z]) => [-u, z]);
  const a = pts[0], b = pts[pts.length - 1];
  return [[a[0] - EXT, a[1]], ...pts, [b[0] - EXT, b[1]]];
}

// Offset the section away from the phone: by A in the plan direction, by B(mz) in z. B is a function
// so the back plate can be thicker than the side wall while the two blend smoothly.
// Returns stations { s, z, mx, mz }, (mx, mz) being the miter direction there.
export function offsetSection(line, A, B = () => A) {
  const nrm = [];
  for (let i = 0; i < line.length - 1; i++) {
    const [s0, z0] = line[i], [s1, z1] = line[i + 1];
    const ds = s1 - s0, dz = z1 - z0, L = Math.hypot(ds, dz) || 1;
    nrm.push([dz / L, -ds / L]);
  }
  // vertex i lies between edge i-1 and edge i; the two end vertices only touch one edge
  const vm = line.map((_, i) => miterOf(nrm[clamp(i - 1, 0, nrm.length - 1)], nrm[clamp(i, 0, nrm.length - 1)]));
  return line.map(([s, z], i) => {
    const [mx, mz] = vm[i];
    // At the widest plane the miter is a hair longer than 1 (0.01 mm on a 7 mm offset): the wall stays exact.
    return { s: s + A * Math.min(mx, 1), z: z + B(mz) * mz, mx, mz };
  });
}

export function normalizeButtons(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (['cutout', 'cutouts', 'cut', 'open', 'holes'].includes(s)) return 'cutout';
  if (['cover', 'covers', 'covered', 'flex', 'membrane'].includes(s)) return 'cover';
  return null;
}
const ENUM_ALIASES = {
  grille: { hole: 'holes', round: 'holes', dots: 'holes', bridged: 'holes', slots: 'slot', open: 'slot', long: 'slot' },
  controlOpening: { open: 'notch', slot: 'notch', u: 'notch', posts: 'window', closed: 'window', plain: 'bridge', bridged: 'bridge', original: 'bridge', hole: 'bridge' },
  bumperStyle: { soft: 'hollow', air: 'hollow', filled: 'solid', full: 'solid' },
  bumperEdge: { square: 'sharp', step: 'sharp', hard: 'sharp', round: 'smooth', rounded: 'smooth', taper: 'smooth', tapered: 'smooth' },
  backPattern: { off: 'none', hexagon: 'hex', hexagons: 'hex', honeycomb: 'hex', circle: 'circles', dots: 'circles', diamond: 'diamonds', square: 'squares', triangle: 'triangles', line: 'lines', stripes: 'lines', wave: 'waves' },
  sidePattern: { off: 'none', rib: 'ribs', slot: 'slots', dot: 'dots', chevron: 'chevrons', wave: 'waves' },
  backPatternMode: { hole: 'through', holes: 'through', cut: 'through', engrave: 'relief', engraved: 'relief' },
  sidePatternMode: { hole: 'through', holes: 'through', cut: 'through', engrave: 'relief', engraved: 'relief' },
};
export function normalizeEnum(key, v) {
  if (key === 'buttons') return normalizeButtons(v);
  const s = String(v ?? '').trim().toLowerCase();
  if (ENUMS[key].includes(s)) return s;
  return ENUM_ALIASES[key]?.[s] ?? null;
}
export function normalizeBool(v) {
  if (typeof v === 'boolean') return v;
  const s = String(v ?? '').trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(s)) return true;
  if (['0', 'false', 'no', 'off'].includes(s)) return false;
  return null;
}
export function normalizeModel(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (PHONES[s]) return s;
  const t = s.replace(/-/g, '');
  const key = (id) => id.replace(/-/g, '');
  const exact = PHONE_IDS.find((id) => key(id) === t || PHONES[id].name.toLowerCase().replace(/[\s_-]+/g, '') === t);
  if (exact) return exact;
  // Unique suffix, e.g. "xr" or "12mini".
  const tail = PHONE_IDS.filter((id) => t.length >= 2 && key(id).endsWith(t));
  return tail.length === 1 ? tail[0] : null;
}

// The turn a picture gets when artRotate is 'auto' (the dog stands head-up along the phone).
export const autoArtRotate = (backArt) => ARTWORKS[backArt]?.rotate ?? 0;
// Any angle, folded into -180..180 ('auto', empty or an unknown word: the picture's own preferred turn).
function artRotateOf(q) {
  const w = String(q.artRotate ?? '').trim().toLowerCase(), v = Number(q.artRotate);
  const words = { none: 0, upright: 90 };
  if (w in words) return words[w];
  if (w === '' || !Number.isFinite(v)) return autoArtRotate(normalizeEnum('backArt', q.backArt) ?? DEFAULTS.backArt);
  const a = ((v % 360) + 360) % 360;
  return a > 180 ? a - 360 : a;
}

export function sanitize(p = {}) {
  const q = { ...DEFAULTS, ...p };
  q.artRotate = artRotateOf(q);
  for (const [k, [a, b]] of Object.entries(LIMITS)) {
    const v = Number(q[k]);
    q[k] = clamp(Number.isFinite(v) ? v : DEFAULTS[k], a, b);
  }
  q.model = normalizeModel(q.model) ?? DEFAULTS.model;
  const out = { model: q.model, ...Object.fromEntries(Object.keys(LIMITS).map((k) => [k, q[k]])) };
  for (const k of Object.keys(ENUMS)) out[k] = normalizeEnum(k, q[k]) ?? DEFAULTS[k];
  for (const k of BOOLS) out[k] = normalizeBool(q[k]) ?? DEFAULTS[k];
  for (const k of TEXTS) out[k] = normalizeText(q[k]);
  // the ring replaces the thick back on a phone with a full-width camera plateau (elsewhere it is ignored)
  if (out.cameraRing && PHONES[out.model]?.plateau) out.protectCamera = false;
  return out;
}

// Sharp bumper ends: chamfer f on the outer edge, then the end face at `bumperEdgeAngle` to the side wall.
// Returns the plan lengths along the outline (mm) past the fully thickened sweep.
export function sharpEnd(p) {
  const b = p.bumper;
  const f = Math.min(SHARP_ROUND, 0.3 * b);
  const cot = 1 / Math.tan((p.bumperEdgeAngle * Math.PI) / 180);
  const L = (b - f) * Math.max(cot, 0);
  return { f, L, extent: f + L };
}

// ---------- Derived sizes (no WASM) ----------
// Shared by the geometry, the UI and the info JSON.
export function derive(params) {
  const p = sanitize(params);
  const ph = PHONES[p.model];
  const { width: W, height: H, depth: D, cornerRadius: r } = ph.body;
  const { clearance: c, wall } = p;
  const camera = ph.camera;
  // Highest point of the camera above the back glass (lens glass or turret) and the effective back thickness.
  const camTop = Math.max(camera.protrusion, camera.lensProtrusion ?? 0);
  const backNeeded = camTop - c + p.cameraRecess;
  const back = p.protectCamera ? Math.max(p.back, backNeeded) : p.back;
  const backRaised = back > p.back + 1e-9;
  const inset = ph.display.inset;
  const sGlass = -inset;
  const maxLipOverlap = Math.max(0, ph.display.activeAreaInset - 0.3 - inset);
  const lipOverlap = Math.min(p.lipOverlap, maxLipOverlap);
  const lipOverlapClamped = lipOverlap < p.lipOverlap - 1e-9;
  // Side section, from Apple's table: where the back face stops being flat, where the widest plane is
  // and (if any) how tall the dead-flat band of the side is.
  const sec = ph.sectionProfile;
  const secPts = sec.points;
  const eBack = secPts[0][0]; // plan inset at which the back face starts to curve away
  const eFront = secPts[secPts.length - 1][0];
  const zWidest = sec.widestZ;
  const flatZ = secPts.filter(([u]) => u <= 1e-6).map(([, z]) => z);
  const zFlat0 = flatZ.length ? Math.min(...flatZ) : zWidest;
  const zFlat1 = flatZ.length ? Math.max(...flatZ) : zWidest;
  // Legacy single-radius view of the section, still used as a fallback by callers outside this file.
  const e = Math.min(ph.body.edgeRadius, D / 2 - 0.05);
  const R = e + c;
  // Cavity: the real section offset outward by the clearance, meeting the straight
  // undercut line t * s + z = K, t = 1 / tan(hookAngle) (45 degrees: s + z = K). K is the larger of:
  //  - kTan: tangent to the clearance-offset section (never cuts closer than c to the phone);
  //  - kGap: D + screenGap - t * inset, so at the glass edge s = -inset the underside sits at
  //    z >= D + screenGap (and slopes upward inward over the glass).
  // When kGap > kTan the cavity rises vertically at s = c from zWidest to s + z = K.
  const line = sectionLine(ph);
  const cavityStations = offsetSection(line, c);
  const tH = p.hookAngle >= 89.9 ? 0 : 1 / Math.tan((p.hookAngle * Math.PI) / 180); // rise per mm inward
  let knee = cavityStations[0], kTan = -Infinity;
  for (const q of cavityStations) {
    if (tH * q.s + q.z > kTan + 1e-9) { kTan = tH * q.s + q.z; knee = q; }
  }
  const kGap = D + p.screenGap - tH * inset;
  const K = Math.max(kTan, kGap);
  const gapDriven = K > kTan + 1e-9;
  const sStart = gapDriven ? c : knee.s;
  const zStart = gapDriven ? K - tH * c : knee.z;
  const sOpen = sGlass - lipOverlap;
  const zChamfer = K - tH * sOpen;
  const hookGap = K + tH * inset - D; // actual min height of the hook underside above the glass at s = -inset
  const lipEff = Math.max(p.lip, zChamfer - D + LIP_BAND);
  const zTop = D + lipEff;
  const hookThickness = zTop - zChamfer;
  const plateBottom = -(c + back);
  const zMin = plateBottom;
  const cameraRecessed = c + back - camTop; // camera top below the outer back face (negative = sticks out)
  const sideOut = c + wall; // plan offset of the outer wall relative to the phone outline
  // Top edges of the lip: the outer one rounded by topRound, the one facing the screen by topRound across and at
  // most the straight band above the hook in height (an elliptic slope: the lip keeps its height and its hook).
  // Shrunk together when the top is too narrow.
  const topWidth = sideOut - sOpen;
  let roundOut = Math.min(p.topRound, sideOut), roundInH = p.topRound;
  if (roundOut + roundInH > topWidth - 0.2) { const k = Math.max(0, topWidth - 0.2) / (roundOut + roundInH); roundOut *= k; roundInH *= k; }
  const roundIn = Math.min(roundInH, Math.max(0, hookThickness - 0.05));
  const frontKeepouts = (ph.frontKeepouts || []).map((k) => ({ ...k }));
  // Camera plateau across the width (17 Pro Max): a pocket plateau.height + c deep in the inside of the back.
  // What is left of the back over it; at 0 or less the case is open over the whole plateau.
  const plateau = ph.plateau ? { height: ph.plateau.height, bottom: ph.plateau.bottom, skin: round2(back - ph.plateau.height), open: back - ph.plateau.height < 1e-9 } : null;
  // the separate camera ring needs the plateau standing out of a thin back (see buildModel)
  const ringActive = !!(p.cameraRing && plateau && plateau.open);
  // what the ring's collar and its groove take from the back below the plateau step (plan, along y)
  const ringSlot = ringActive ? Math.max(0, RING_COLLAR + RING_BUMP + RING_FIT - c) : 0;
  // the wall round the plateau band grows until RING_SKIN is left outside the grip's pocket
  const ringGrow = ringActive ? round2(Math.max(0, RING_COLLAR + RING_BUMP + RING_FIT + RING_SKIN - (c + wall))) : 0;
  const d = {
    p, ph, W, H, D, r, e, c, wall, back, backRequested: p.back, backRaised, camTop, cameraRecessed, inset, R, sStart, zStart,
    sGlass, sOpen, lipOverlap, lipOverlapRequested: p.lipOverlap, lipOverlapClamped, screenGap: p.screenGap, hookGap,
    zChamfer, lipEff, zTop, hookThickness, roundOut, roundIn, roundInH, K, gapDriven, plateBottom, zMin, zShift: -zMin, sideOut,
    line, cavityStations, knee, eBack, eFront, zWidest, zFlat0, zFlat1, frontKeepouts, plateau, ringActive, ringSlot, ringGrow,
    outer: { width: round2(W + 2 * (sideOut + ringGrow)), height: round2(H + 2 * sideOut + ringGrow), thickness: round2(zTop - zMin) },
    magsafe: !!ph.magsafe,
  };
  d.openings = sideOpenings(d, p); // everything cut, pocketed or kept clear in the side walls
  return d;
}
const round2 = (v) => Math.round(v * 100) / 100;

// Cover over a button of the given protrusion: the inside face rests `gap` above the top of the button, so a
// press goes straight onto it (a deep air pocket made the cover flex a long way before reaching the button).
export function coverGeometry(d, protrusion, gap = DEFAULTS.buttonGap) {
  const outerFace = d.sideOut;
  let inner = protrusion + gap;
  const tooThin = inner > outerFace - COVER_MIN;
  if (tooThin) inner = outerFace - COVER_MIN;
  return { inner, outer: outerFace, thickness: outerFace - inner, gap: round2(inner - protrusion), tooThin };
}

// ---------- Openings in the side walls (no WASM) ----------
// Every opening of the side wall, worked out once from the phone data (phones.js says what each feature needs)
// and used by everything else: the solids that cut or cover it, the patterns that keep clear of it, the info
// JSON and the tests. Phone frame: `a`..`b` runs along the face (y from the top edge on the left / right sides,
// x from the left edge on the bottom), z0..z1 across the thickness from the back face.
//   kind 'switch'   always open, switchMargin past the control (alwaysOpen: 'switch');
//        'keepout'  always open, Apple's keepout at the phone's surface, ends flaring outward (alwaysOpen: 'keepout');
//        'cutout'   open slot, buttonMargin round the buttons (neighbours closer than MIN_WEB merge into one);
//        'cover'    pocket in the inside of the wall over the buttons (merged likewise), covered by a membrane;
//        'port'     the charging port (Apple's connector keepout + PORT_MARGIN);
//        'grille'   a speaker / microphone row.
// `keep` is the footprint on the outer face that the patterns stay clear of (they add patternMargin).
export function sideOpenings(d, p) {
  const { ph } = d;
  const out = [];
  for (const side of ['left', 'right']) {
    const list = ph.buttons.filter((b) => b.side === side);
    for (const b of list.filter((q) => q.alwaysOpen === 'keepout')) {
      const k = keepoutOpening(d, p, b), g = (d.sideOut + 0.3) * k.flare; // the flared ends, as wide as at the outer face
      out.push({ ...k, kind: 'keepout', face: side, label: featureLabel(b), a: k.y0, b: k.y1, keep: { a: k.y0 - g, b: k.y1 + g, z0: k.z0, z1: k.z1 } });
    }
    for (const sw of list.filter((q) => q.alwaysOpen === 'switch')) {
      const s = switchOpening(d, p, sw);
      out.push({ ...s, kind: 'switch', face: side, name: sw.name, label: featureLabel(sw), a: s.y0, b: s.y1, keep: { a: s.y0, b: s.y1, z0: s.z0, z1: s.z1 } });
    }
    const plain = list.filter((b) => !isAlwaysOpen(b));
    if (p.buttons === 'cover') {
      for (const g of mergeRanges(plain, COVER_POCKET)) {
        const z0 = g.zCenter - g.zSize / 2 - COVER_POCKET, z1 = g.zCenter + g.zSize / 2 + COVER_POCKET;
        // the bump on the membrane reaches 0.3 past the pocket
        out.push({ ...g, kind: 'cover', face: side, z0, z1, keep: { a: g.a - 0.3, b: g.b + 0.3, z0: z0 - 0.3, z1: z1 + 0.3 } });
      }
    } else {
      for (const g of mergeRanges(plain, p.buttonMargin)) {
        const z0 = g.zCenter - g.zSize / 2 - p.buttonMargin, z1 = g.zCenter + g.zSize / 2 + p.buttonMargin;
        out.push({ ...g, kind: 'cutout', face: side, z0, z1, keep: { a: g.a, b: g.b, z0, z1 } });
      }
    }
  }
  for (const b of ph.bottom) {
    if (isPort(b)) {
      const m = PORT_MARGIN, a = b.xCenter - b.width / 2 - m, bb = b.xCenter + b.width / 2 + m, z0 = b.zCenter - b.height / 2 - m, z1 = b.zCenter + b.height / 2 + m;
      out.push({ kind: 'port', face: 'bottom', name: b.name, label: featureLabel(b), src: b, a, b: bb, z0, z1, keep: { a, b: bb, z0, z1 } });
    } else {
      const a = b.x0 - GRILLE_X, bb = b.x1 + GRILLE_X, z0 = b.zCenter - b.height / 2 - GRILLE_Z, z1 = b.zCenter + b.height / 2 + GRILLE_Z;
      out.push({ kind: 'grille', face: 'bottom', name: b.name, label: featureLabel(b), src: b, a, b: bb, z0, z1, keep: { a, b: bb, z0, z1 } });
    }
  }
  return out;
}

// Opening for a control that has to be flipped (ring/silent switch), always cut, also with button covers.
// It extends switchMargin past the switch along the side and across the thickness, but
// - along the side it stops MIN_WEB short of the next opening on that side (cover pocket or cutout of a neighbour);
// - across the thickness it stays SWITCH_Z_KEEP above the back face and below the glass, so the back plate and
//   the screen lip run on unbroken over it.
function switchOpening(d, p, sw) {
  const m = p.switchMargin;
  let roomBefore = -Infinity, roomAfter = Infinity;
  for (const b of d.ph.buttons) {
    if (b === sw || b.side !== sw.side) continue;
    const g = p.buttons === 'cover' ? COVER_POCKET : p.buttonMargin;
    if (b.y0 >= sw.y1) roomAfter = Math.min(roomAfter, b.y0 - g - MIN_WEB);
    else if (b.y1 <= sw.y0) roomBefore = Math.max(roomBefore, b.y1 + g + MIN_WEB);
  }
  const yLo = Math.max(sw.y0 - m, roomBefore), yHi = Math.min(sw.y1 + m, roomAfter);
  const zLo = Math.max(sw.zCenter - sw.zSize / 2 - m, SWITCH_Z_KEEP), zHi = Math.min(sw.zCenter + sw.zSize / 2 + m, d.D - SWITCH_Z_KEEP);
  const along = Math.min(sw.y0 - yLo, yHi - sw.y1), across = Math.min(sw.zCenter - sw.zSize / 2 - zLo, zHi - sw.zCenter - sw.zSize / 2);
  return {
    side: sw.side, y0: yLo, y1: yHi, z0: zLo, z1: zHi, requested: m,
    along: round2(along), across: round2(across),
    length: round2(yHi - yLo), height: round2(zHi - zLo),
    clamped: along < m - 1e-9 || across < m - 1e-9,
  };
}

// Opening for a control with an Apple keepout of its own (Camera Control), always cut: keepout.length along the
// side and keepout.height across the thickness, both measured at the phone's surface, corner radius keepout.r;
// along the side its ends open outward at keepout.flareDeg from the surface. controlMargin grows it all round
// (never smaller than the keepout): along the side it stops MIN_WEB short of the next button opening, across the
// thickness it stays SWITCH_Z_KEEP above the back face and below the glass (like the switch), so the back and the
// lip run on. Its top is then a 25 mm bridge, which TPU cannot print in the air: controlPosts thin posts across the
// window hold it up (spans of a few mm) and are cut away after printing; 'bridge' leaves the plain bridge (supports in
// the slicer, or a rigid material). controlOpening 'notch' instead runs it out
// through the screen edge, hook included: no bridge at all, no posts.
function keepoutOpening(d, p, b) {
  const k = b.keepout, yc = (b.y0 + b.y1) / 2, m = p.controlMargin || 0;
  let roomBefore = -Infinity, roomAfter = Infinity;
  for (const o of d.ph.buttons) {
    if (o === b || o.side !== b.side) continue;
    const g = p.buttons === 'cover' ? COVER_POCKET : p.buttonMargin;
    if (o.y0 >= b.y1) roomAfter = Math.min(roomAfter, o.y0 - g - MIN_WEB);
    else if (o.y1 <= b.y0) roomBefore = Math.max(roomBefore, o.y1 + g + MIN_WEB);
  }
  const k0 = yc - k.length / 2, k1 = yc + k.length / 2;
  const y0 = Math.min(k0, Math.max(k0 - m, roomBefore)), y1 = Math.max(k1, Math.min(k1 + m, roomAfter));
  const notch = p.controlOpening === 'notch';
  const z0 = Math.max(b.zCenter - k.height / 2 - m, SWITCH_Z_KEEP), z1 = notch ? d.zTop : Math.min(b.zCenter + k.height / 2 + m, d.D - SWITCH_Z_KEEP);
  const flare = 1 / Math.tan((k.flareDeg * Math.PI) / 180); // growth of each end per mm away from the phone's side
  const r = notch ? Math.min(k.r + m, (y1 - y0) / 2 - 0.01) : Math.min(k.r + m, (z1 - z0) / 2 - 0.01);
  return {
    name: b.name, side: b.side, y0, y1, z0, z1, r, flareDeg: k.flareDeg, flare, margin: m, notch, ...windowPosts(y0, y1, p.controlOpening === 'window' ? Math.round(p.controlPosts) : 0),
    length: round2(y1 - y0), height: round2(z1 - z0), requestedLength: round2(k.length + 2 * m), requestedHeight: round2(k.height + 2 * m),
    clamped: (notch ? 0 : z1 - z0 < k.height + 2 * m - 1e-9) || y1 - y0 < k.length + 2 * m - 1e-9 || z0 > b.zCenter - k.height / 2 - m + 1e-9,
  };
}

// Print posts across a window from y0 to y1: n posts CONTROL_POST wide, evenly spaced, as [a, b] along the side, and
// the longest span left between them (at the phone's side).
function windowPosts(y0, y1, n) {
  const span = (y1 - y0 - n * CONTROL_POST) / (n + 1);
  const posts = Array.from({ length: n }, (_, i) => { const a = y0 + (i + 1) * span + i * CONTROL_POST; return [a, a + CONTROL_POST]; });
  return { posts, span: round2(span) };
}

// Groups the buttons of one side: ranges closer than MIN_WEB (after margins) are merged into one.
function mergeRanges(items, margin) {
  const sorted = items.map((b) => ({ ...b, a: b.y0 - margin, b: b.y1 + margin })).sort((m, n) => m.a - n.a);
  const out = [];
  for (const it of sorted) {
    const last = out[out.length - 1];
    if (last && it.a - last.b < MIN_WEB && Math.abs(it.zCenter - last.zCenter) < 0.5) {
      last.b = Math.max(last.b, it.b);
      last.zSize = Math.max(last.zSize, it.zSize);
      last.protrusion = Math.max(last.protrusion, it.protrusion);
      last.names.push(it.name);
      last.labels.push(featureLabel(it));
    } else out.push({ ...it, names: [it.name], labels: [featureLabel(it)] });
  }
  return out.map(({ labels, ...g }) => ({ ...g, label: labels.join(' + ') }));
}

// Where the engraved picture and its line of text go (model frame). The picture's anchor (art.anchor, picture
// pixels; default its middle) lands artX to the right and artY up, as seen from the back, from `base`; toMm maps
// picture pixels (y down) to the model frame: u right and w up as seen from the back, turned by the rotation, then
// x mirrored into the model. The text stays level, centred under the anchor, textGap below the lowest point of
// the picture (with no picture it is centred on the anchor point itself). art may be null (text only).
export function artLayout(art, p, base) {
  const cx = base[0] - p.artX, cy = base[1] + p.artY;
  let rot = 0, toMm = null, low = null;
  if (art) {
    const [pw, ph] = art.size, [ax, ay] = art.anchor ?? [pw / 2, ph / 2], k = p.artWidth / pw;
    rot = p.artRotate === 'auto' ? art.rotate || 0 : Number(p.artRotate) || 0;
    const exact = (v) => (Math.abs(v - Math.round(v)) < 1e-12 ? Math.round(v) : v); // quarter turns stay exact
    const ca = exact(Math.cos((rot * Math.PI) / 180)), sa = exact(Math.sin((rot * Math.PI) / 180));
    toMm = ([x, y]) => { const u = (x - ax) * k, w = -(y - ay) * k; return [cx - (u * ca - w * sa), cy + u * sa + w * ca]; };
    low = Infinity;
    for (const loops of Object.values(art.layers)) for (const l of loops) for (const q of l) low = Math.min(low, toMm(q)[1]);
  }
  // Up to two lines of text, each centred under the anchor, the second TEXT_LEAD letter heights lower.
  let text = null;
  const rows = [p.artText, p.artText2].filter(Boolean);
  if (rows.length) {
    const size = p.textSize, f = size / 6, lead = TEXT_LEAD * size, block = size + (rows.length - 1) * lead;
    const top = low === null ? cy + block / 2 : low - p.textGap;
    const lines = [];
    let width = 0;
    rows.forEach((row, k) => {
      const t = textStrokes(row), base = top - size - k * lead;
      width = Math.max(width, t.width * f);
      for (const st of t.strokes) lines.push(st.map(([u, v]) => [cx - (u - t.width / 2) * f, base + v * f]));
    });
    text = { text: rows.join('\n'), rows, lines, size, width: round2(width), top, groove: round2(clamp(0.13 * size, 0.5, 1.2)) };
  }
  return { rot, toMm, at: [cx, cy], text };
}

// ---------- Solids ----------
// profile matrices: extrude a 2D profile along an axis
// (u, v, w) -> (x = w, y = u, z = v)
const YZ_TO_X = [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1];
// (u, v, w) -> (x = u, y = -w, z = v)
const XZ_TO_NEGY = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];

export function buildModel(wasm, params) {
  const { Manifold, CrossSection } = wasm;
  const d = derive(params);
  const { p, ph, W, H, D, r, e, c, wall, back, zTop, sideOut } = d;
  const trash = new Set();
  const T = (o) => (trash.add(o), o);

  // Plan outline (the phone's own outline, offset by s) as 3D points at height z.
  const outline = planOutline(ph);
  const ringCache = new Map();
  const ringAt = (s) => {
    const k = Math.round(s * 1e6);
    let v = ringCache.get(k);
    if (!v) { v = offsetOutline(outline, s); ringCache.set(k, v); }
    return v;
  };
  const ringPts = (s, z, out) => {
    for (const [x, y] of ringAt(s)) out.push([x, y, z]);
  };

  // Walk of the plan outline, used by the corner bumpers: each vertex with its miter direction, the
  // direction the wall faces there, and the signed distance along the outline from a corner diagonal.
  // (With Apple's outline the corner is not an arc of constant radius, so the bumpers follow the real
  // outline rather than a circle: "coverage" is how far the wall has turned away from the diagonal.)
  const walk = (() => {
    const nrm = edgeNormals(outline), mit = miters(nrm, true), n = outline.length;
    const seg = outline.map(([x, y], i) => {
      const [x1, y1] = outline[(i + 1) % n];
      return Math.hypot(x1 - x, y1 - y);
    });
    const ang = mit.map(([mx, my]) => ((Math.atan2(my, mx) * 180) / Math.PI + 360) % 360);
    return { mit, seg, ang, n, total: seg.reduce((a, b) => a + b, 0) };
  })();
  const dAng = (a, b) => ((a - b + 540) % 360) - 180;
  const makeCorner = (phiD) => {
    const { mit, seg, ang, n, total } = walk;
    let i0 = 0, best = Infinity;
    for (let i = 0; i < n; i++) {
      const dd = Math.abs(dAng(ang[i], phiD));
      if (dd < best) { best = dd; i0 = i; }
    }
    const v = new Array(n);
    v[i0] = 0;
    for (let k = 1; k < n; k++) {
      const i = (i0 + k) % n, prev = (i0 + k - 1) % n;
      v[i] = v[prev] + seg[prev];
    }
    for (let i = 0; i < n; i++) if (v[i] > total / 2) v[i] -= total;
    const near = [...Array(n).keys()].filter((i) => Math.abs(v[i]) <= total / 4).sort((a, b) => v[a] - v[b]);
    // The corner's own vertices: walk out from the diagonal in both directions and stop as soon as the
    // wall has turned 45 degrees, i.e. where the straight edge begins. Everything past that point faces
    // the same way, so it must never be pulled into the sweep by a rounding error.
    const k0 = near.indexOf(near.find((i) => v[i] === 0));
    const arc45 = [k0, k0];
    while (arc45[0] > 0 && Math.abs(dAng(ang[near[arc45[0] - 1]], phiD)) < 45 - 1e-3) arc45[0]--;
    while (arc45[1] < near.length - 1 && Math.abs(dAng(ang[near[arc45[1] + 1]], phiD)) < 45 - 1e-3) arc45[1]++;
    // Where the wall has turned halfDeg from the diagonal, interpolated between vertices (never past the corner).
    const span = (halfDeg) => {
      const walkTo = (dir, end) => {
        for (let k = k0; k !== end; k += dir) {
          const a0 = Math.abs(dAng(ang[near[k]], phiD)), a1 = Math.abs(dAng(ang[near[k + dir]], phiD));
          if (a1 >= halfDeg) return v[near[k]] + clamp((halfDeg - a0) / ((a1 - a0) || 1), 0, 1) * (v[near[k + dir]] - v[near[k]]);
        }
        return v[near[end]];
      };
      return { vA: walkTo(-1, arc45[0]), vB: walkTo(1, arc45[1]) };
    };
    const at = (t) => {
      let k = 0;
      while (k < near.length - 2 && v[near[k + 1]] < t) k++;
      const a = near[k], b = near[k + 1];
      const f = clamp((t - v[a]) / ((v[b] - v[a]) || 1), -2, 2);
      const lerp = (u, w) => u + (w - u) * f;
      return {
        x: lerp(outline[a][0], outline[b][0]), y: lerp(outline[a][1], outline[b][1]),
        mx: lerp(mit[a][0], mit[b][0]), my: lerp(mit[a][1], mit[b][1]),
      };
    };
    const inside = (halfDeg) => near.filter((i) => Math.abs(dAng(ang[i], phiD)) <= halfDeg);
    return { span, at, inside, v, mit, phiD };
  };
  const corners = [45, 135, 225, 315].map(makeCorner);
  // Convex solid from a list of [plan offset, z] stations.
  // Vertices where the outline really turns: the samples along the straight sides only serve the bumpers.
  const loftIdx = outline.map((_, i) => i).filter((i) => {
    const n = outline.length, a = outline[(i + n - 1) % n], b = outline[i], q = outline[(i + 1) % n];
    const ux = b[0] - a[0], uy = b[1] - a[1], wx = q[0] - b[0], wy = q[1] - b[1];
    return Math.abs(ux * wy - uy * wx) > 1e-9 * Math.hypot(ux, uy) * Math.hypot(wx, wy);
  });
  // Explicit loft instead of Manifold.hull(): with thousands of nearly coplanar points quickhull dropped
  // vertices (0.04 mm cut into the phone's clearance on the XR) and left folded slivers. All rings are
  // miter offsets of one outline, so the side quads are planar and the solid is exact. With `big` each
  // vertex moves from `stations` towards `big` by its weight w (corner bumpers).
  // With `raw` the stations are used as given (rising z, any profile: e.g. a concave flare), no convex chain.
  // `move` (optional) changes each ring vertex [x, y, z] as it is made: Manifold merges collinear vertices of flat
  // faces when the mesh is built, so a later warp() would not see them.
  const loft = (verts, stations, big = stations, raw = false, move = null) => {
    const order = stations.map((_, i) => i).sort((a, b) => stations[a][1] - stations[b][1] || stations[a][0] - stations[b][0]);
    const chain = raw ? order : []; // convex chain, bottom to top (station indices)
    if (!raw) for (const iq of order) {
      const q = stations[iq];
      const prev = chain.length ? stations[chain[chain.length - 1]] : null;
      if (prev && q[1] - prev[1] < 1e-6) { // same height: keep the outermost ring
        if (q[0] <= prev[0]) continue;
        chain.pop();
      }
      while (chain.length >= 2) {
        const u = stations[chain[chain.length - 2]], v = stations[chain[chain.length - 1]];
        if ((v[0] - u[0]) * (q[1] - u[1]) <= (q[0] - u[0]) * (v[1] - u[1]) + 1e-9) chain.pop(); else break;
      }
      chain.push(iq);
    }
    if (chain.length < 2) throw new Error('degenerate section');
    const n = verts.length, K = chain.length, vp = new Float32Array(n * K * 3), tv = [];
    chain.forEach((si, k) => verts.forEach((q, i) => {
      const o = stations[si][0] + q.w * (big[si][0] - stations[si][0]);
      const pt = [q.x + o * q.mx, q.y + o * q.my, stations[si][1]];
      vp.set(move ? move(pt) : pt, (k * n + i) * 3);
    }));
    for (let k = 0; k + 1 < K; k++) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, A = k * n + i, B = k * n + j, C = A + n, E = B + n;
      tv.push(A, B, E, A, E, C);
    }
    const extra = [];
    const top = (K - 1) * n;
    if (big === stations) {
      for (let a = 0, z = n - 1, left = true; z - a >= 2; left = !left) { // zigzag caps: no long fans
        const m = left ? a + 1 : z - 1;
        tv.push(a, z, m, top + a, top + m, top + z);
        if (left) a++; else z--;
      }
    } else {
      // Cap = the plain outline (zigzag) plus a strip out to the thickened one. Triangulating the whole
      // outline at once gave long slivers that doubled the time of a patterned back.
      for (const [k, flip] of [[0, true], [K - 1, false]]) {
        const inner = [], uniq = [];
        verts.forEach((q, i) => {
          const o = stations[chain[k]][0], x = q.x + o * q.mx, y = q.y + o * q.my;
          if (Math.abs(q.w) < 1e-9) { inner.push(k * n + i); } else { extra.push(x, y, stations[chain[k]][1]); inner.push(n * K + extra.length / 3 - 1); }
          const prev = uniq.length ? uniq[uniq.length - 1] : null;
          if (!prev || Math.hypot(prev.x - x, prev.y - y) > 1e-4) uniq.push({ id: inner[i], x, y });
          else inner[i] = prev.id;
        });
        const tri = (a, b, q) => { if (a !== b && b !== q && a !== q) tv.push(...(flip ? [a, q, b] : [a, b, q])); };
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n, A = k * n + i, B = k * n + j;
          tri(A, B, inner[j]);
          tri(A, inner[j], inner[i]);
        }
        for (let a = 0, z = uniq.length - 1, left = true; z - a >= 2; left = !left) {
          const m = left ? a + 1 : z - 1;
          tri(uniq[a].id, uniq[m].id, uniq[z].id);
          if (left) a++; else z--;
        }
      }
    }
    return T(T(new Manifold(new wasm.Mesh({ numProp: 3, vertProperties: extra.length ? Float32Array.of(...vp, ...extra) : vp, triVerts: new Uint32Array(tv) }))).asOriginal());
  };
  const plainVerts = loftIdx.map((i) => ({ x: outline[i][0], y: outline[i][1], mx: walk.mit[i][0], my: walk.mit[i][1], w: 0 }));
  const hullOf = (stations) => loft(plainVerts, stations);
  const arc = (cs, cz, rh, rv, a0, a1, steps) => {
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
      out.push([cs + rh * Math.cos(a), cz + rv * Math.sin(a)]);
    }
    return out;
  };

  // Phone body: the plan outline swept along Apple's own side section, hulled into a convex solid.
  // Every station is a point Apple tabulates, so the surface passes exactly through them.
  const bodyStations = d.line.map(([s, z]) => [s, z]);
  const phoneBody = hullOf(bodyStations);

  // Cavity: the same section offset outward by the clearance (an exact normal offset), meeting the
  // 45 degree undercut line s + z = K (rising straight at s = c from zWidest when screenGap > tangent).
  const cavStations = d.gapDriven
    ? [
        ...d.cavityStations.filter((q) => q.z <= d.zWidest + 1e-9).map((q) => [q.s, q.z]),
        [c, d.zStart],
        [d.sOpen, d.zChamfer],
      ]
    : [
        ...d.cavityStations.filter((q) => q.z <= d.zStart + 1e-9).map((q) => [q.s, q.z]),
        [d.sOpen, d.zChamfer],
      ];
  const cavity = hullOf(cavStations);

  // Outer shell: the section offset by wall on the sides and by back underneath (the two blend over the
  // back edge), vertical above the widest plane, rounded top edge.
  const outerStations = (extra) => {
    const so = sideOut + extra;
    const rt = Math.min(d.roundOut, so);
    const zB = (mz) => (mz < 0 ? c + back : c + wall);
    const bottom = offsetSection(d.line, c + wall + extra, zB)
      .filter((q) => q.z <= d.zWidest + 1e-9)
      .map((q) => [q.s, q.z]);
    return [...bottom, ...arc(so - rt, zTop - rt, rt, rt, 0, 90, 5)];
  };
  let shell = hullOf(outerStations(0));
  const bumperInfo = { style: 'solid', requestedStyle: p.bumperStyle, pocketVolume: 0, notes: [] };
  const cornerPocketSlices = [];
  if (p.bumper > 0) {
    // Thicker corners: for each corner, the hull of the outline stations along a path that is fully thickened
    // over the requested angular sweep (centred on the 45 degree diagonal) and tapers smoothly to the normal
    // wall over `taper` mm along the outline (first on the corner arc, then on the straight side).
    const base = outerStations(0), big = outerStations(p.bumper);
    const taper = Math.min(9, 3 + 2 * p.bumper);
    const sharp = p.bumperEdge === 'sharp';
    const se = sharpEnd(p);
    const half = p.bumperAngle / 2;
    const paths = [];
    for (const corner of corners) {
      // [v, weight] along the outline: fully thickened while the outline has turned less than half the
      // requested coverage away from the diagonal, then tapering to the plain wall.
      const { vA, vB } = corner.span(half);
      const path = [];
      const nFlat = Math.max(1, Math.ceil(p.bumperAngle / 12));
      for (let i = 0; i <= nFlat; i++) path.push([vA + ((vB - vA) * i) / nFlat, 1]);
      if (sharp) {
        // Short shoulder: a small 45 degree chamfer on the outer edge, then the end face (vertical, no
        // supports) turning back to the wall at `bumperEdgeAngle`. The hull gives the straight faces.
        const ends = [[se.f, 1 - se.f / p.bumper], [se.extent, 0]];
        if (se.f < 0.05) ends.shift();
        for (const [dv, w] of ends) {
          path.unshift([vA - dv, w]);
          path.push([vB + dv, w]);
        }
      } else {
        for (let j = 1; j <= 7; j++) {
          const x = j / 7, w = 1 - (3 * x * x - 2 * x * x * x);
          path.unshift([vA - taper * x, w]);
          path.push([vB + taper * x, w]);
        }
      }
      paths.push(path);
    }
    // One loft with a per-vertex thickness: no union of nearly coincident solids (those left slivers).
    const wAt = (path, v) => {
      if (v <= path[0][0] || v >= path[path.length - 1][0]) return 0;
      let k = 0;
      while (path[k + 1][0] < v) k++;
      const [v0, w0] = path[k], [v1, w1] = path[k + 1];
      return v1 - v0 < 1e-9 ? Math.max(w0, w1) : w0 + ((w1 - w0) * (v - v0)) / (v1 - v0);
    };
    const keepV = new Set(loftIdx), verts = [];
    corners.forEach((cn, ci) => {
      const path = paths[ci], list = [];
      for (let i = 0; i < outline.length; i++) {
        if (!keepV.has(i) || corners.some((o, oi) => Math.abs(o.v[i]) < Math.abs(cn.v[i]) || (oi < ci && Math.abs(o.v[i]) === Math.abs(cn.v[i])))) continue;
        list.push({ v: cn.v[i], w: wAt(path, cn.v[i]), x: outline[i][0], y: outline[i][1], mx: walk.mit[i][0], my: walk.mit[i][1] });
      }
      // Every path knot becomes a vertex (a 90 degree end has two at the same place: full and zero thickness);
      // outline vertices that fall on a knot give way to it.
      const knots = path.map(([v, w], k) => ({ v, w, k, ...cn.at(v) }));
      const own = list.filter((q) => !knots.some((t) => Math.abs(q.v - t.v) < 0.02));
      list.length = 0;
      list.push(...own, ...knots);
      verts.push(...list.sort((m, q) => m.v - q.v || (m.k ?? 0) - (q.k ?? 0)));
    });
    shell = loft(verts, base, big);

    if (p.bumperStyle === 'hollow') {
      // Enclosed air chamber swept along each corner's
      // real outline over the fully thickened arc, leaving `bumperShell` mm to the cavity and outside.
      const sh = p.bumperShell;
      const sIn = c + sh, sOut = sideOut + p.bumper - sh;
      const wPocket = sOut - sIn;
      // Sharp ends: the end face stands about f (chamfer) past the sweep at the pocket's outer tip; the
      // pocket stops so that `shell` mm of material (measured across the face) remain beyond its end.
      const endTrim = sharp ? Math.max(0, sh / Math.sin((p.bumperEdgeAngle * Math.PI) / 180) - se.f) : 0.4 * sh; // smooth ends: the taper starts right past the sweep
      const spans = corners.map((cn) => cn.span(p.bumperAngle / 2));
      const arcLen = Math.min(...spans.map((s) => s.vB - s.vA)) - 2 * endTrim;
      const minThick = 2 * sh + MIN_HOLLOW_CLEAR - wall;
      if (wPocket < MIN_HOLLOW_CLEAR) {
        bumperInfo.notes.push(`Hollow bumpers need wall + bumper thickness of at least ${round2(2 * sh + MIN_HOLLOW_CLEAR)} mm with a ${sh} mm shell (bumper at least ${round2(Math.max(minThick, 0.1))} mm with this wall): built solid instead.`);
      } else if (arcLen < Math.max(2.5, wPocket)) {
        bumperInfo.notes.push(`Corner coverage ${p.bumperAngle} deg is too small for a hollow bumper: the pocket would be ${round2(Math.max(arcLen, 0))} mm long along the corner and it needs at least ${round2(Math.max(2.5, wPocket))} mm${sharp ? `, with sharp ends taking ${round2(2 * endTrim)} mm of it` : ''}. Built solid instead.`);
      } else {
        const hwp = wPocket / 2;
        const sm = (sIn + sOut) / 2;
        const zm = d.zWidest;
        // Cross-section: an air chamber as tall as the case allows. Vertical sides, 45 degree gable roof (prints
        // without support), floor parallel to the rounded outer edge; `sh` of material everywhere around it.
        const skin = offsetSection(d.line, sideOut + p.bumper, (mz) => (mz < 0 ? c + back : sideOut)).map((q) => [q.s, q.z]);
        const inner = offsetSection(skin, -sh)
          .filter((q) => q.z <= zm).map((q) => [q.s, q.z]);
        const floor = [];
        for (let i = 1; i < inner.length; i++) {
          const [q0, q1] = [inner[i - 1], inner[i]];
          if (q1[0] < sIn) continue;
          if (q0[0] < sIn) floor.push([sIn, q0[1] + ((q1[1] - q0[1]) * (sIn - q0[0])) / (q1[0] - q0[0])]);
          floor.push(q1);
        }
        const zPeak = zTop - Math.max(sh, d.roundOut);
        const quad = [...floor, [sOut, zm], [sOut, zPeak - hwp], [sm, zPeak], [sIn, zPeak - hwp]];
        const quadPad = quad.map(([s, z]) => [s <= sm ? s - sh : s + sh, z <= zm ? z - sh : z + sh]);
        for (const cn of corners) {
          const { vA, vB } = cn.span(p.bumperAngle / 2);
          const a = vA + endTrim, b = vB - endTrim;
          const n = Math.max(2, Math.ceil((b - a) / 1.2));
          const ringOf = (qPts, t) => {
            const q = cn.at(t);
            return qPts.map(([s, z]) => [q.x + s * q.mx, q.y + s * q.my, z]);
          };
          const slices = [];
          for (let i = 1; i <= n; i++) {
            const t0 = a + ((b - a) * (i - 1)) / n;
            const t1 = a + ((b - a) * i) / n;
            const padSolid = T(Manifold.hull([...ringOf(quadPad, t0 - sh), ...ringOf(quadPad, t1 + sh)]));
            slices.push({ padSolid, t0, t1, ring: (t) => ringOf(quad, t) });
          }
          cornerPocketSlices.push(slices);
        }
        bumperInfo.style = 'hollow';
        bumperInfo.geom = { sIn, sOut, zm, hwp, shell: sh, arcLenMm: round2(arcLen) };
      }
    }
  }

  // Camera plateau across the whole width (17 Pro Max): in the top band of the back the phone is the same body
  // moved plateau.height further back (the side band and the back rounding carry on). The cavity gets that same
  // shifted cavity in the band (a pocket on the inside of the back), and the shell the shifted shell, cut at the
  // bed, so the wall keeps its thickness round the plateau's sides. Both are exact offsets of the shifted body.
  let cavityAll = cavity, platBody = null;
  const plat = ph.plateau;
  if (plat) {
    const h = plat.height, big = 1000;
    const band = (fromTop) => T(Manifold.cube([big, big, big]).translate([-big / 2, H / 2 - fromTop, -big / 2]));
    // Only the back part of each section is moved: up to where the side is dead flat again (zFlat0 after the
    // shift), where the moved surface meets the unmoved one in the same vertical face. Lighter than moving the
    // whole solids, and exactly the same shape.
    const zEnd = d.zFlat0 + h;
    const low = (st) => st.filter(([, z]) => z < zEnd - 1e-6);
    const cavLow = [...low(d.cavityStations.map((q) => [q.s, q.z])), [c, zEnd]].map(([s0, z]) => [s0, z - h]);
    cavityAll = T(Manifold.union([cavity, T(T(hullOf(cavLow)).intersect(band(plat.bottom + c)))]));
    // The wall round the plateau's sides (the plain wall: the corner bumpers stay as they are), cut at the bed.
    // Below the band it does not stop in a sharp step on the long sides: over PLATEAU_TAPER the wall's outer
    // offset at every height blends (smoothstep) from the plateau section back to the plain one, so the wall widens
    // smoothly into the band. The taper lies on the straight part of the long sides, where every vertex of the
    // loft moves straight out along x; the outline is sampled densely there so the blend is smooth.
    const outPlain = [...low(offsetSection(d.line, c + wall, (mz) => (mz < 0 ? c + back : c + wall)).map((q) => [q.s, q.z])), [sideOut, zEnd]];
    // With the camera ring the wall grows by ringGrow up to above the ring's grip pocket, then fades back to plain
    // below the top of the moved part (zFlat0), so nothing steps where it meets the unmoved wall.
    const zG0 = ringHeights(d.zMin).zCeil + 0.5, zG1 = d.zFlat0 - 0.1;
    const growAt = (z) => { const t = clamp((z - zG0) / (zG1 - zG0), 0, 1); return d.ringGrow * (1 - t * t * (3 - 2 * t)); };
    const outLow = outPlain.map(([s0, z]) => [s0 + growAt(z - h), z - h]);
    const yb = H / 2 - (plat.bottom + c + wall), y0 = yb - PLATEAU_TAPER;
    const dense = [];
    outline.forEach((a, i) => {
      dense.push(a);
      const b = outline[(i + 1) % outline.length];
      if (Math.abs(a[0] - b[0]) > 1e-6 || Math.abs(a[0]) < W / 4) return; // only the long straight sides
      const lo = Math.max(Math.min(a[1], b[1]), y0 - 1), hi = Math.min(Math.max(a[1], b[1]), yb + 1);
      const ys = [];
      for (let y = Math.ceil(lo / 0.5) * 0.5; y < hi; y += 0.5) if (Math.abs(y - a[1]) > 0.05 && Math.abs(y - b[1]) > 0.05) ys.push(y);
      if (b[1] < a[1]) ys.reverse();
      for (const y of ys) dense.push([a[0], y]);
    });
    const denseMit = miters(edgeNormals(dense), true);
    const denseVerts = dense.map(([x, y], i) => ({ x, y, mx: denseMit[i][0], my: denseMit[i][1], w: 0 }));
    // plain outer offset at height z (below the bed: the offset at the bed; that part is cut off anyway)
    const plainSt = [...outPlain].sort((u, v) => u[1] - v[1] || v[0] - u[0]);
    const sPlain = (z) => {
      if (z <= plainSt[0][1]) return plainSt[0][0];
      for (let i = 1; i < plainSt.length; i++) {
        const [s1, z1] = plainSt[i], [s0, z0] = plainSt[i - 1];
        if (z <= z1) return z1 - z0 < 1e-9 ? Math.max(s0, s1) : s0 + ((s1 - s0) * (z - z0)) / (z1 - z0);
      }
      return plainSt[plainSt.length - 1][0];
    };
    const fade = (y) => { const t = clamp((y - y0) / PLATEAU_TAPER, 0, 1); return t * t * (3 - 2 * t); };
    const shifted = loft(denseVerts, outLow, outLow, false, (v) => {
      const f = fade(v[1]);
      if (f >= 1 || Math.abs(v[0]) < W / 4) return v;
      const sx = Math.sign(v[0]), o = sx * v[0] - W / 2, sp = sPlain(v[2]);
      return [sx * (W / 2 + sp + f * (o - sp)), v[1], v[2]];
    });
    const aboveBed = T(Manifold.cube([big, big, big]).translate([-big / 2, -big / 2, d.zMin]));
    shell = T(Manifold.union([shell, T(T(shifted.intersect(band(plat.bottom + c + wall + PLATEAU_TAPER))).intersect(aboveBed))]));
    platBody = T(T(phoneBody.translate([0, 0, -h])).intersect(band(plat.bottom)));
  }

  // ----- profile helpers -----
  const rrectCS = (w, h, rad) => {
    const rr = Math.min(rad, Math.min(w, h) / 2);
    return T(T(CrossSection.square([Math.max(w - 2 * rr, 0.02), Math.max(h - 2 * rr, 0.02)], true)).offset(rr, 'Round', 2, SEG));
  };
  // Prism along X from xa to xb, profile in (y, z).
  const prismX = (yc, zc, w, h, rad, xa, xb) =>
    T(T(T(T(rrectCS(w, h, rad)).extrude(xb - xa)).transform(YZ_TO_X)).translate([xa, yc, zc]));
  // Prism along Y from ya to yb, profile in (x, z).
  const prismY = (xc, zc, w, h, rad, ya, yb) =>
    T(T(T(T(rrectCS(w, h, rad)).extrude(yb - ya)).transform(XZ_TO_NEGY)).translate([xc, yb, zc]));
  // Prism along Z from za to zb, profile in (x, y).
  const prismZ = (xc, yc, w, h, rad, za, zb) =>
    T(T(T(rrectCS(w, h, rad)).extrude(zb - za)).translate([xc, yc, za]));

  const cuts = [];
  const adds = [];

  // Lip opening: straight through, built from the same outline points as the chamfer end (no slivers),
  // then flaring out along a quarter circle so the edge towards the screen is rounded by roundIn. The flare is
  // concave, so it is cut as a run of thin convex frustums, one per arc step.
  const ri = d.roundIn, rh = d.roundInH;
  let lipCut;
  if (ri > 0.02 && rh > 0.02) {
    const st = [[d.sOpen, d.zChamfer - 0.5]], steps = 5;
    for (let i = 0; i <= steps; i++) { const t = (i / steps) * (Math.PI / 2); st.push([d.sOpen + rh - rh * Math.cos(t), zTop - ri + ri * Math.sin(t)]); }
    st.push([d.sOpen + rh, zTop + 2]);
    lipCut = loft(plainVerts, st, st, true);
  } else lipCut = hullOf([[d.sOpen, d.zChamfer - 0.5], [d.sOpen, zTop + 2]]);
  cuts.push(lipCut);

  // Rear camera opening (the thicker back, see derive(), keeps the camera below the outer back face).
  // Phones with separate rear openings outside the turret (XR: flash cone + mic) get one stadium/hull opening.
  const cam = ph.camera;
  const camX = cam.x0 + cam.w / 2 - W / 2, camY = H / 2 - (cam.y0 + cam.h / 2);
  const m = p.cameraMargin;
  const backOpenings = (cam.backOpenings || []).map((op) => ({
    ...op,
    cx: op.x - W / 2,
    cy: H / 2 - op.y,
    rad: op.diameter / 2 + (op.coneDeg ? Math.tan(((op.coneDeg / 2) * Math.PI) / 180) * (c + back) : m),
  }));
  // Openings in the back, each one convex hull of a few rounded rectangles / circles in plan: the camera (its window
  // grown by cameraMargin, joined to the separate rear openings when there are any) and the pocket of a full-width
  // camera plateau, which is closed on the outside but leaves less back. The camera cut, the back pattern and the
  // artwork all keep clear of this one list.
  const backKeepouts = [{ name: 'camera', open: true, rr: { cx: camX, cy: camY, w: cam.w + 2 * m, h: cam.h + 2 * m, rad: cam.cornerRadius + m }, circles: backOpenings.map((op) => ({ cx: op.cx, cy: op.cy, rad: op.rad })) }];
  if (plat) backKeepouts.push({ name: 'plateau', open: false, rr: { cx: 0, cy: H / 2, w: W + 10, h: 2 * (plat.bottom + c + d.ringSlot), rad: 1 }, circles: [] });
  const keepoutCS = (k) => {
    const rr = T(rrectCS(k.rr.w, k.rr.h, k.rr.rad).translate([k.rr.cx, k.rr.cy]));
    return k.circles.length ? T(CrossSection.hull([rr, ...k.circles.map((q) => T(CrossSection.circle(q.rad, SEG).translate([q.cx, q.cy])))])) : rr;
  };
  // ... as rounded rectangles grown by the margin, for the back pattern (a hull with circles becomes a chain of
  // rectangles stepping from the window to each circle)
  const keepoutRects = (k, pm) => {
    const { cx, cy, w, h, rad } = k.rr, r0 = rad + pm, out = [{ cx, cy, hw: w / 2 + pm, hh: h / 2 + pm, rad: r0 }];
    for (const q of k.circles) {
      const r1 = q.rad + pm, steps = 8;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, rk = r0 + t * (r1 - r0) + (i < steps ? 0.08 : 0);
        out.push({ cx: cx + t * (q.cx - cx), cy: cy + t * (q.cy - cy), hw: rk, hh: rk, rad: rk });
      }
    }
    return out;
  };
  const camZTop = backOpenings.length ? Math.max(-c + 0.15, 0.05) : -c + 0.15;
  for (const k of backKeepouts.filter((q) => q.open)) cuts.push(T(T(keepoutCS(k).extrude(camZTop - (d.zMin - 2))).translate([0, 0, d.zMin - 2])));

  // ----- Camera ring (cameraRing, phones with a full-width camera plateau) -----
  // A separate part that keeps a table off the lenses while the case back stays thin: a plate resting on the
  // plateau (which stands out of the thin back), with a window for the lenses and its face cameraRecess beyond
  // them, and a thin collar standing up from it all round the plateau band (top, both sides with their rounded
  // corners, and along the plateau step). It is pushed in from the outside through the open band, before the
  // phone: the collar slides between the case wall and where the phone goes (a press fit) and a one-layer bump on
  // its outside clicks into a matching groove in the wall. The phone then presses the collar against the wall from
  // the inside and its plateau rests on the plate, so nothing can fold back. Both parts print face down without supports
  // (the bump's and the groove's flanks and the collar's top are 45 degree slopes).
  let ring = null, ringInfo = null, ringCut = null;
  if (d.ringActive) {
    const ys = H / 2 - plat.bottom; // the plateau step
    const zFace = -plat.height - RING_GAP; // ring side on the plateau
    const zOut = -d.camTop - p.cameraRecess; // ring face towards the table
    const { zB, zTopC } = ringHeights(d.zMin), t = RING_COLLAR, b = RING_BUMP, fit = RING_FIT;
    // the band in plan: the phone outline above the plateau step (convex), clipped at y = ys
    const band = [];
    outline.forEach((q, i) => {
      const r2 = outline[(i + 1) % outline.length], inQ = q[1] >= ys, inR = r2[1] >= ys;
      if (inQ) band.push(q);
      if (inQ !== inR) { const f = (ys - q[1]) / (r2[1] - q[1]); band.push([q[0] + f * (r2[0] - q[0]), ys]); }
    });
    const bm = miters(edgeNormals(band), true);
    const bandVerts = band.map(([x, y], i) => ({ x, y, mx: bm[i][0], my: bm[i][1], w: 0 }));
    const bandAt = (o) => T(new CrossSection([band.map(([x, y], i) => [x + o * bm[i][0], y + o * bm[i][1]])], 'NonZero'));
    // the collar: outside face t off the phone with the bump, top falling in at 45 degrees
    const collarOut = loft(bandVerts, [[t, zFace - 0.3], [t, zB], [t + b, zB + b], [t, zB + 2 * b], [t, zTopC - t + 0.05], [0.05, zTopC]], undefined, true);
    const inside = T(T(bandAt(0).extrude(zTopC - zOut + 2)).translate([0, 0, zOut - 1]));
    const collar = T(collarOut.subtract(inside));
    // the plate: a little past the collar, its corners rounded, the edge of its face chamfered at 45 degrees
    // (it sits below the case's bed, so it can be wider than the collar), with the lens window
    const window = keepoutCS(backKeepouts[0]);
    const plateOut = T(T(T(bandAt(t + RING_PLATE_OUT).offset(-RING_CORNER_R, 'Round', 2, 32))).offset(RING_CORNER_R, 'Round', 2, 32));
    const ch = Math.min(RING_CHAMFER, (zFace - zOut) / 2);
    const plateHull = T(Manifold.hull([T(T(T(plateOut.offset(-ch, 'Round', 2, 32)).extrude(0.01)).translate([0, 0, zOut])), T(T(plateOut.extrude(zFace - zOut - ch)).translate([0, 0, zOut + ch]))]));
    const plate = T(plateHull.subtract(T(T(window.extrude(zFace - zOut + 2)).translate([0, 0, zOut - 1]))));
    ring = T(Manifold.union([plate, collar]));
    // the case: the collar's room (and its groove) through the bed, up to its top
    ringCut = loft(bandVerts, [[t + fit, d.zMin - 1], [t + fit, zB], [t + b + fit, zB + b], [t + fit, zB + 2 * b], [t + fit, zTopC - t + 0.05], [0.05 + fit, zTopC + fit]], undefined, true);
    cuts.push(ringCut);
    const rb = ring.boundingBox();
    let perim = 0;
    band.forEach((q, i) => { const r2 = band[(i + 1) % band.length]; perim += Math.hypot(r2[0] - q[0], r2[1] - q[1]); });
    ringInfo = {
      standsOut: round2(d.zMin - zOut), lensClearance: p.cameraRecess, plateThickness: round2(zFace - zOut),
      size: [round2(rb.max[0] - rb.min[0]), round2(rb.max[1] - rb.min[1])],
      grip: { sides: ['bottom', 'left', 'right', 'top'], collar: t, bump: b, collarHeight: round2(zTopC - zFace), bumpAboveBed: round2(zB - d.zMin), lengthMm: round2(perim), wallGrowth: d.ringGrow },
      volumeCm3: round2(ring.volume() / 1000),
    };
  }

  // Side buttons: one solid (or pocket, pad and bump) per entry of the openings list.
  const thru = sideOut + p.bumper + 2; // outer extent of a through cut, from the phone side
  const { openings } = d;
  const covers = [];
  for (const o of openings.filter((q) => q.face !== 'bottom')) {
    const sgn = o.face === 'left' ? -1 : 1;
    const xr = (inner, outer) => (sgn < 0 ? [-W / 2 - outer, -W / 2 - inner] : [W / 2 + inner, W / 2 + outer]);
    const len = o.b - o.a, zs = o.z1 - o.z0, yc = H / 2 - (o.a + o.b) / 2, zc = (o.z0 + o.z1) / 2;
    const slotR = Math.min(len, zs, 2 * SLOT_R) / 2;
    if (o.kind === 'keepout') {
      // flared ends: exactly o.length long at the phone's side (x = W/2), longer outward
      const at = (t, t2) => { const L = len + 2 * t * o.flare, [xa, xb] = xr(t, t2); return prismX(yc, zc, L, zs, Math.min(o.r + Math.max(t, 0) * o.flare, L / 2, zs / 2), xa, xb); };
      if (o.notch) {
        // open through the screen edge: the flared slot runs up past the top, the hook over the glass goes too, and
        // the mouth gets a 45° chamfer (wider upward: nothing overhangs)
        const top = zTop + 2 + o.r + thru * o.flare, hN = top - o.z0; // high enough that its rounded top corners are clear of the case
        const atN = (t, t2, grow, za, zb) => { const L = len + 2 * t * o.flare + 2 * grow, [xa, xb] = xr(t, t2); return prismX(yc, (za + zb) / 2, L, zb - za, Math.min(o.r + Math.max(t, 0) * o.flare + grow, L / 2, (zb - za) / 2), xa, xb); };
        cuts.push(T(Manifold.hull([atN(-0.3, -0.29, 0, o.z0, top), atN(thru - 0.01, thru, 0, o.z0, top)])));
        const lo = zTop - NOTCH_MOUTH, hi = zTop + 1; // thin slabs (square corners): their hull is the 45° chamfer
        cuts.push(T(Manifold.hull([atN(-0.3, -0.29, 0, lo, lo + 0.02), atN(thru - 0.01, thru, 0, lo, lo + 0.02), atN(-0.3, -0.29, hi - lo, hi, hi + 0.02), atN(thru - 0.01, thru, hi - lo, hi, hi + 0.02)])));
        const [ma, mb] = xr(-4, 0); // and inward, over the glass
        cuts.push(T(Manifold.hull([prismX(yc, lo + 0.01, len, 0.02, 0.005, ma, mb), prismX(yc, hi + 0.01, len + 2 * (hi - lo), 0.02, 0.005, ma, mb)])));
        const [ia, ib] = xr(-4, 0); // the hook over the glass, inward of the phone's side
        cuts.push(prismX(yc, (o.z0 + top) / 2, len, hN, Math.min(o.r, len / 2), ia, ib));
      } else {
        // closed window: the posts are left standing (cut away after printing)
        let win = T(Manifold.hull([at(-0.3, -0.29), at(thru - 0.01, thru)]));
        if (o.posts.length) {
          const [pa, pb] = xr(-0.5, thru + 0.5);
          win = T(win.subtract(T(Manifold.union(o.posts.map(([a, b2]) => prismX(H / 2 - (a + b2) / 2, zc, b2 - a, zs + 2, 0.01, pa, pb))))));
        }
        cuts.push(win);
      }
    } else if (o.kind === 'switch' || o.kind === 'cutout') {
      const [xa, xb] = xr(-0.3, thru);
      cuts.push(prismX(yc, zc, len, zs, slotR, xa, xb));
    } else if (o.kind === 'cover') {
      const cg = coverGeometry(d, o.protrusion, p.buttonGap);
      covers.push({ names: o.names, ...cg, side: o.face });
      const [pa, pb] = xr(-0.3, cg.inner);
      cuts.push(prismX(yc, zc, len, zs, slotR, pa, pb));
      // Loose fit (clearance wider than button + gap): a pad on the inside of the wall reaches down to the
      // button, so the cover still rests on it instead of leaving the clearance as air.
      if (cg.inner < c - 0.01) {
        const [qa, qb] = xr(cg.inner, c + 0.2);
        adds.push(prismX(yc, zc, len, zs, slotR, qa, qb));
        covers[covers.length - 1].pad = round2(c - cg.inner);
      }
      // Bump: a low dome on the outside of the membrane (tapered slab).
      const bl = len - 2 * COVER_POCKET; // button length
      const bz = o.zSize;
      const [ba, bb] = xr(cg.outer - 0.45, cg.outer);
      const [ta, tb] = xr(cg.outer + BUMP - 0.05, cg.outer + BUMP);
      const base = prismX(yc, zc, bl + 0.6, bz + 0.6, Math.min(bl + 0.6, bz + 0.6) / 2, ba, bb);
      const top = prismX(yc, zc, Math.max(bl - 0.4, 0.8), Math.max(bz - 0.4, 0.8), Math.min(Math.max(bl - 0.4, 0.8), Math.max(bz - 0.4, 0.8)) / 2, ta, tb);
      adds.push(T(Manifold.hull([base, top])));
    }
  }

  // Bottom edge: Lightning / USB-C keepout and speaker/mic slots.
  const [ya, yb] = [-H / 2 - thru, -H / 2 + 0.3];
  // Posts either side of the port: they tie the back to the lip across the bottom opening. Each one starts
  // `portClearance` from the port opening (room for the cable plug, the screws may end up covered) and is
  // `portPillars` wide, never closer than PILLAR_HOLE_GAP to the first microphone / speaker hole.
  const pillars = { requested: p.portPillars, clearance: p.portClearance, width: 0, gapBetween: null, posts: [], notes: [] };
  const port = ph.bottom.find(isPort);
  if (p.portPillars > 0 && port && port.opening) {
    const xc = (port.opening[0] + port.opening[1]) / 2, half = (port.opening[1] - port.opening[0]) / 2;
    const inner = half + p.portClearance;
    const holeEdge = Math.min(...port.nearestHoles.map((x) => Math.abs(x - xc))) - port.holeDia / 2;
    const w = Math.min(p.portPillars, holeEdge - PILLAR_HOLE_GAP - inner);
    if (w < PILLAR_MIN) {
      pillars.notes.push(`No room for the posts beside the port: with ${p.portClearance} mm of clearance they would be ${round2(Math.max(w, 0))} mm wide before the first microphone / speaker hole (at least ${PILLAR_MIN} mm needed). Bottom left open.`);
    } else {
      if (w < p.portPillars - 1e-9) pillars.notes.push(`Posts beside the port narrowed from ${p.portPillars} to ${round2(w)} mm to stay ${PILLAR_HOLE_GAP} mm clear of the microphone / speaker holes.`);
      pillars.width = round2(w);
      pillars.gapBetween = round2(2 * inner);
      if (2 * inner < port.width - 1e-9) pillars.notes.push(`Between the posts there are ${round2(2 * inner)} mm for the cable plug (Apple recommends ${port.width} mm of room): very wide plugs may not fit.`);
      for (const sgn of [-1, 1]) pillars.posts.push([xc - W / 2 + sgn * inner, xc - W / 2 + sgn * (inner + w)].sort((a, b) => a - b));
    }
  }
  const postBoxes = pillars.posts.map(([x0, x1]) => T(Manifold.cube([x1 - x0, thru + 2, 100]).translate([x0, -H / 2 - thru - 1, -50])));
  const bottomCut = (m) => (postBoxes.length ? T(m.subtract(T(Manifold.union(postBoxes)))) : m);
  const grilleInfo = { style: p.grille, rows: [], notes: [] };
  for (const o of openings.filter((q) => q.face === 'bottom')) {
    const b = o.src;
    if (o.kind === 'port') {
      // With posts, the opening reaches at least the posts: the whole plug room stays free even when it is wider
      // than Apple's keepout (large portClearance).
      const wPort = Math.max(b.width + 2 * PORT_MARGIN, pillars.gapBetween ? pillars.gapBetween + 0.1 : 0);
      cuts.push(bottomCut(prismY(b.xCenter - W / 2, b.zCenter, wPort, b.height + 2 * PORT_MARGIN, b.cornerRadius + PORT_MARGIN, ya, yb)));
    } else if (p.grille === 'holes' && b.holes && b.holes.length) {
      // One opening per hole, as tall as the slot but with a round top: printed back-down the roof is a ~2 mm
      // arch instead of a 12-16 mm bridge that sags, and the posts left between the holes carry the wall.
      const xs = [...b.holes].sort((u, v) => u - v);
      // Holes packed closely (17 Pro Max: 1.53 holes every 2.25 mm) get a smaller margin, down to 0.05 mm, so the
      // posts between them stay GRILLE_POST_MIN wide; only closer than that the row becomes one slot.
      const pitch = Math.min(...xs.slice(1).map((x, i) => x - xs[i]));
      const gm = xs.length > 1 ? clamp((pitch - b.holeDia - GRILLE_POST_MIN) / 2, 0.05, GRILLE_HOLE) : GRILLE_HOLE;
      const w = b.holeDia + 2 * gm, h = b.holeDia + 2 * GRILLE_Z;
      const minPost = Math.min(...xs.slice(1).map((x, i) => x - xs[i] - w));
      if (xs.length > 1 && minPost < GRILLE_POST_MIN - 1e-9) {
        grilleInfo.notes.push(`${b.name}: holes too close for posts between them (${round2(minPost)} mm), one slot instead.`);
        const ws = b.x1 - b.x0 + 2 * GRILLE_X;
        cuts.push(bottomCut(prismY((b.x0 + b.x1) / 2 - W / 2, b.zCenter, ws, h, h / 2, ya, yb)));
        grilleInfo.rows.push({ name: b.name, style: 'slot' });
      } else {
        // all the holes of a row as one 2D section, extruded once (cheaper than one prism per hole)
        const row = T(CrossSection.union(xs.map((x) => T(T(rrectCS(w, h, w / 2)).translate([x - W / 2, b.zCenter])))));
        cuts.push(bottomCut(T(T(T(row.extrude(yb - ya)).transform(XZ_TO_NEGY)).translate([0, yb, 0]))));
        grilleInfo.rows.push({ name: b.name, style: 'holes', holes: xs.length, opening: [round2(w), round2(h)], post: xs.length > 1 ? round2(minPost) : null });
      }
    } else {
      const w = b.x1 - b.x0 + 2 * GRILLE_X, h = b.height + 2 * GRILLE_Z;
      cuts.push(bottomCut(prismY((b.x0 + b.x1) / 2 - W / 2, b.zCenter, w, h, h / 2, ya, yb)));
      grilleInfo.rows.push({ name: b.name, style: 'slot', bridge: round2(w) });
    }
  }

  // ----- patterns -----
  const patInfo = { back: null, sides: null, warnings: [], savedMm3: 0 };
  // Back: one 2D pattern inside the flat back (offset patternMargin from where the edge rounding starts),
  // outside the camera opening grown by the margin, extruded once.
  // The picture and the text each sit on a solid plate: a back pattern keeps clear of their boxes grown by the margin.
  const artKeeps = [];
  if (p.backArt !== 'none' || p.artText || p.artText2) {
    // Grooves only: 0.7 mm contour lines between the colour regions, plus hatching (1 mm groove, 1 mm rib)
    // in the regions the artwork's style asks for. Printed back-down every groove roof is a short bridge, so no supports are needed.
    const art = ARTWORKS[p.backArt] ?? null, line = art?.line ?? ART_LINE, hw2 = line / 2;
    const depth = Math.min(p.artDepth, Math.max(0, d.back - MIN_BACK_LEFT));
    if (depth < p.artDepth - 1e-9) patInfo.warnings.push(`Artwork depth reduced from ${p.artDepth} to ${round2(depth)} mm so that ${MIN_BACK_LEFT} mm of the back remains.`);
    // the picture stays clear of the camera and of a plateau pocket (the back is thinner over it)
    const camZone = T(T(CrossSection.union(backKeepouts.map(keepoutCS))).offset(p.patternMargin, 'Round', 2, 32));
    const camLow = camZone.bounds().min[1];
    const base = [0, (camLow + (-H / 2 + d.eBack + p.patternMargin)) / 2]; // where artX = artY = 0 puts the anchor
    const { rot, toMm, at: [cx, cy], text } = artLayout(art, p, base);
    const grooves = [];
    // open centre lines engraved at a fixed width (r = half of it) in mm, whatever the picture size
    const strokeCS = (lines, r) => {
      const parts = [];
      for (const q of lines) {
        for (let i = 0; i < q.length; i++) {
          parts.push(T(T(CrossSection.circle(r, 12)).translate(q[i])));
          if (i === 0) continue;
          const [ax, ay] = q[i - 1], [bx, by] = q[i], L = Math.hypot(bx - ax, by - ay);
          if (L < 1e-6) continue;
          const nx = (-(by - ay) / L) * r, ny = ((bx - ax) / L) * r;
          parts.push(T(new CrossSection([[[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]]], 'NonZero')));
        }
      }
      return parts.length ? T(CrossSection.union(parts)) : null;
    };
    if (text) { const g = strokeCS(text.lines, text.groove / 2); if (g) grooves.push(g); }
    for (const [name, loops] of Object.entries(art?.layers ?? {})) {
      // seen from the back, x is mirrored with respect to the model frame (and so is the winding, twice with y)
      const st = art.style?.[name] || {};
      if (st.stroke) {
        const g = strokeCS(loops.map((l) => l.map(toMm)), st.stroke / 2);
        if (g) grooves.push(g);
        continue;
      }
      const cs = T(new CrossSection(loops.map((l) => l.map(toMm)), 'EvenOdd'));
      if (st.fill) { grooves.push(cs); continue; }
      if (st.rings !== undefined) {
        // concentric contour lines filling the region, st.rings mm of material between them
        for (let i = 0, step = line + st.rings; i < 12; i++) {
          const ring = T(T(cs.offset(-i * step + hw2, 'Round', 2, 12)).subtract(T(cs.offset(-i * step - hw2, 'Round', 2, 12))));
          if (ring.isEmpty()) break;
          grooves.push(ring);
        }
        continue;
      }
      const outline = st.outline !== false;
      if (outline) {
        const grown = T(cs.offset(hw2, 'Round', 2, 12)), shrunk = T(cs.offset(-hw2, 'Round', 2, 12));
        grooves.push(T(grown.subtract(shrunk)));
      }
      if (st.hatch === undefined) continue;
      const bars = [];
      const bw = st.width ?? ART_HATCH, pitch = bw + (st.gap ?? ART_HATCH);
      for (let t = -120; t <= 120; t += pitch) bars.push(T(T(CrossSection.square([300, bw], true)).translate([0, t])));
      const hatch = T(T(T(CrossSection.union(bars)).rotate(st.hatch - rot)).translate([cx, cy]));
      const inset = outline ? hw2 + (st.rib ?? ART_RIB) : 0;
      grooves.push(T(hatch.intersect(inset > 0 ? T(cs.offset(-inset, 'Round', 2, 12)) : cs)));
    }
    let g = T(CrossSection.union(grooves));
    g = T(T(g.offset(0.15, 'Round', 2, 8)).offset(-0.15, 'Round', 2, 8)); // close slits too thin to print
    const area = T(T(new CrossSection([ringAt(-(d.eBack + p.patternMargin))], 'NonZero')).subtract(camZone));
    const full = g.area();
    g = T(g.intersect(area));
    if (full - g.area() > 0.02 * full) patInfo.warnings.push(`Part of the ${art && text ? 'artwork and text' : art ? 'artwork' : 'text'} (${Math.round((100 * (full - g.area())) / full)}%) falls on the camera or past the edge margin and is cut off: reduce its width or move it.`);
    if (depth > 0.05 && g.area() > 0) {
      cuts.push(T(T(g.extrude(depth + 1)).translate([0, 0, d.zMin - 1])));
      patInfo.savedMm3 += g.area() * depth;
    }
    // Placement, in mm, seen from the back (x to the right, y up, origin at the middle of the case): the boxes
    // around the picture and the text, the free area they can use and the room left around them.
    const boxOf = (pts, grow = 0) => {
      if (!pts.length) return null;
      const xs = pts.map((q) => -q[0]), ys = pts.map((q) => q[1]);
      return { x: [round2(Math.min(...xs) - grow), round2(Math.max(...xs) + grow)], y: [round2(Math.min(...ys) - grow), round2(Math.max(...ys) + grow)] };
    };
    const picBox = art ? boxOf(Object.values(art.layers).flat().flatMap((l) => l.map(toMm))) : null;
    const textBox = text ? boxOf(text.lines.flat(), text.groove / 2) : null;
    const edgeBox = boxOf(ringAt(-(d.eBack + p.patternMargin)));
    const free = { x: edgeBox.x, y: [edgeBox.y[0], round2(camLow)] };
    const all = [picBox, textBox].filter(Boolean);
    for (const b of all) {
      // back frame -> model frame (x mirrored)
      artKeeps.push({ cx: -(b.x[0] + b.x[1]) / 2, cy: (b.y[0] + b.y[1]) / 2, hw: (b.x[1] - b.x[0]) / 2 + p.patternMargin, hh: (b.y[1] - b.y[0]) / 2 + p.patternMargin, rad: p.patternMargin });
    }
    const group = { x: [Math.min(...all.map((b) => b.x[0])), Math.max(...all.map((b) => b.x[1]))], y: [Math.min(...all.map((b) => b.y[0])), Math.max(...all.map((b) => b.y[1]))] };
    const roomOf = (b) => b && { left: round2(b.x[0] - free.x[0]), right: round2(free.x[1] - b.x[1]), below: round2(b.y[0] - free.y[0]), above: round2(free.y[1] - b.y[1]) };
    patInfo.art = {
      name: p.backArt, width: art ? p.artWidth : null, rotation: rot, depth: round2(depth), areaMm2: round2(g.area()), at: [p.artX, p.artY],
      cutOffPercent: full > 0 ? Math.round((1000 * (full - g.area())) / full) / 10 : 0, // past the edge margin or on the camera
      text: text ? { text: text.text, lines: text.rows, size: text.size, width: text.width, groove: text.groove, gap: art ? p.textGap : null } : null,
      placement: {
        frame: 'mm seen from the back: x to the right, y up, 0,0 = middle of the case',
        anchor: [round2(-cx), round2(cy)], centre: [round2(-base[0]), round2(base[1])],
        free, picture: picBox, text: textBox, room: roomOf(group),
        // around the text alone; above = up to the picture when there is one
        textRoom: textBox && { ...roomOf(textBox), ...(picBox ? { above: round2(picBox.y[0] - textBox.y[1]) } : {}) },
      },
      // for the placement map (model frame): the case outline, the back edge and the camera keep-out the picture
      // stays clear of, and the point artX = artY = 0 stands for
      map: { outer: ringAt(sideOut).map(([x, y]) => [x, y]), edge: ringAt(-(d.eBack + p.patternMargin)).map(([x, y]) => [x, y]), keep: camZone.toPolygons(), base },
    };
  }
  if (p.backPattern !== 'none') {
    const pm = p.patternMargin;
    // Area available on the flat back: the real outline pulled in to where the back face starts to
    // curve away, minus the margin. Use CrossSection.offset so large margins never self-intersect.
    const hw = W / 2 - d.eBack - pm, hh = H / 2 - d.eBack - pm;
    const innerCS = T(T(new CrossSection([outline], 'NonZero')).offset(-(d.eBack + pm), 'Round', 2, 16));
    const innerPoly = innerCS.isEmpty() ? [] : innerCS.toPolygons()[0] || [];
    // Largest rounded-rect corner radius strictly inscribed inside innerCS (so stripes never cross into the rim).
    let reqRad = 1;
    for (const [x, y] of innerPoly) {
      const a = hw - Math.abs(x), b = hh - Math.abs(y);
      if (a > 1e-3 && b > 1e-3) reqRad = Math.max(reqRad, a + b + Math.sqrt(2 * a * b));
    }
    const rad = clamp(reqRad, 1, Math.max(1, Math.min(hw, hh)));
    const keeps = [...backKeepouts.flatMap((k) => keepoutRects(k, pm)), ...artKeeps];
    const res = buildBackPattern(wasm, T, { kind: p.backPattern, size: p.backPatternSize, web: p.backPatternWeb, hw, hh, rad, keeps });
    const through = p.backPatternMode === 'through';
    let depth = d.back;
    if (!through) {
      depth = Math.min(p.backPatternDepth, d.back - MIN_BACK_LEFT);
      if (depth < p.backPatternDepth - 1e-9) patInfo.warnings.push(`Back relief depth reduced from ${p.backPatternDepth} to ${round2(depth)} mm so that ${MIN_BACK_LEFT} mm of the back remains (back ${round2(d.back)} mm).`);
    }
    if (!through && res.size > 10) patInfo.warnings.push(`Engraved back cells wider than 10 mm (${res.size} mm) have a bridged ceiling when printed back-down: prefer cells of 10 mm or less in relief mode.`);
    if (res.capped) patInfo.warnings.push(`Back pattern has too many cells: cell size increased from ${p.backPatternSize} to ${res.size} mm (cap ${900} cells).`);
    if (!res.cs) patInfo.warnings.push(`Back pattern ${p.backPattern} has no room at this size (cells that do not fit are dropped): use a smaller cell size or margin.`);
    else {
      const top = through ? -c + 0.3 : d.plateBottom + depth;
      cuts.push(T(T(res.cs.extrude(top - (d.zMin - 1))).translate([0, 0, d.zMin - 1])));
      patInfo.savedMm3 += res.area * (through ? d.back : depth);
    }
    patInfo.back = { pattern: p.backPattern, mode: p.backPatternMode, cells: res.count, cellSize: res.size, web: p.backPatternWeb, depth: through ? null : round2(depth), areaMm2: round2(res.area) };
  }
  // Sides: a 2D pattern in (u along the side, z) per straight side face, between the back rim and the lip,
  // away from the cut-outs and the corners (and bumper tapers); one extrusion per face.
  if (p.sidePattern !== 'none') {
    const through = p.sidePatternMode === 'through';
    const pm = p.patternMargin;
    const bumpReach = p.bumper <= 0 ? 0 : p.bumperEdge === 'sharp' ? sharpEnd(p).extent + 0.5 : Math.min(9, 3 + 2 * p.bumper);
    // Through-holes need the dead-flat band of the cavity wall (Apple's section says where it is);
    // relief only needs the part of the outer wall that is vertical, which starts at the widest plane.
    const z0 = through ? d.zFlat0 + 0.4 : d.zWidest + 0.4;
    const z1 = Math.max(z0, through ? d.zFlat1 - 0.3 : zTop - d.roundOut - 0.8);
    let depth = wall;
    if (!through) {
      depth = Math.min(p.sidePatternDepth, wall - MIN_SIDE_LEFT);
      if (depth < p.sidePatternDepth - 1e-9) patInfo.warnings.push(`Side relief depth reduced from ${p.sidePatternDepth} to ${round2(depth)} mm so that ${MIN_SIDE_LEFT} mm of the wall remains (wall ${wall} mm).`);
    }
    const faces = [];
    const reach = (half, rr) => half - rr - pm - bumpReach;
    const grow = (lo, hi, g) => [lo - g, hi + g];
    const side = { cells: 0, areaMm2: 0, faces: {}, band: [round2(z0), round2(z1)] };
    for (const f of ['left', 'right', 'top', 'bottom']) {
      const horizontal = f === 'top' || f === 'bottom'; // top/bottom faces run along X
      const half = horizontal ? W / 2 : H / 2;
      const ur = reach(half, r);
      // every opening on this face, grown by the margin (u runs up the sides, rightward along the bottom)
      const keeps = openings.filter((o) => o.face === f).map(({ keep: k }) => {
        const [ua, ub] = f === 'bottom' ? grow(k.a - W / 2, k.b - W / 2, pm) : grow(H / 2 - k.b, H / 2 - k.a, pm);
        const [za, zb] = grow(k.z0, k.z1, pm);
        return { u0: ua, u1: ub, z0: za, z1: zb };
      });
      if (f === 'top' && p.sensorRelief) {
        for (const k of d.frontKeepouts) {
          const dz = Math.max(0, z1 - (D - 0.05));
          const g = Math.tan(((k.coneDeg / 2) * Math.PI) / 180) * dz;
          if (k.yCenter - k.h / 2 - g < -sideOut + depth + 0.2) {
            const kx = k.xCenter - W / 2;
            const [ua, ub] = grow(kx - k.w / 2 - g, kx + k.w / 2 + g, pm);
            keeps.push({ u0: ua, u1: ub, z0: D - 0.1 - pm, z1: zTop + 2 });
          }
        }
      }
      const res = buildSidePattern(wasm, T, { kind: p.sidePattern, mode: p.sidePatternMode, size: p.sidePatternSize, spacing: p.sidePatternSpacing, u0: -ur, u1: ur, z0, z1, keeps });
      side.faces[f] = res.count;
      if (res.note && !patInfo.warnings.includes(`Side pattern: ${res.note}.`)) patInfo.warnings.push(`Side pattern: ${res.note}.`);
      if (!res.cs) continue;
      side.cells += res.count;
      side.areaMm2 += res.area;
      patInfo.savedMm3 += res.area * depth;
      // (u, z) profile -> prism through the wall
      const outerS = sideOut + 2, innerS = through ? c - 0.5 : sideOut - depth;
      const len = outerS - innerS;
      let solid;
      if (!horizontal) {
        const sgn = f === 'left' ? -1 : 1;
        const [xa, xb] = sgn < 0 ? [-W / 2 - outerS, -W / 2 - innerS] : [W / 2 + innerS, W / 2 + outerS];
        solid = T(T(T(res.cs.extrude(xb - xa)).transform(YZ_TO_X)).translate([xa, 0, 0]));
      } else {
        const [ya, yb] = f === 'top' ? [H / 2 + innerS, H / 2 + outerS] : [-H / 2 - outerS, -H / 2 - innerS];
        solid = T(T(T(res.cs.extrude(yb - ya)).transform(XZ_TO_NEGY)).translate([0, yb, 0]));
      }
      void len;
      cuts.push(solid);
    }
    side.areaMm2 = round2(side.areaMm2);
    if (!side.cells) patInfo.warnings.push(through && z1 - z0 < 3 ? `Side pattern: the straight part of the cavity wall is only ${round2(z1 - z0)} mm tall on this phone, too little for through-holes: use mode relief.` : `Side pattern ${p.sidePattern} has no room at this size (cells that do not fit are dropped, openings are kept clear): use smaller elements or margin.`);
    patInfo.sides = { pattern: p.sidePattern, mode: p.sidePatternMode, elements: side.cells, faces: side.faces, elementSize: p.sidePatternSize, spacing: p.sidePatternSpacing, depth: through ? null : round2(depth), band: side.band, areaMm2: side.areaMm2 };
  }
  patInfo.savedMm3 = Math.round(patInfo.savedMm3);

  // Front sensor keep-out frustums (base slightly below z = D, expanding upward at coneDeg/2 above zTop).
  const sensorFrustums = [];
  for (const k of d.frontKeepouts) {
    const kx = k.xCenter - W / 2, ky = H / 2 - k.yCenter;
    const z0 = D - 0.05, z1 = zTop + 2;
    const g = Math.tan(((k.coneDeg / 2) * Math.PI) / 180) * (z1 - z0);
    const bot = prismZ(kx, ky, k.w, k.h, k.r, z0, z0 + 0.02);
    const top = prismZ(kx, ky, k.w + 2 * g, k.h + 2 * g, k.r + g, z1 - 0.02, z1);
    // Swept on towards the middle of the screen (open there anyway): the hook stops at the cut instead of leaving
    // a thin strip of lip between the cut and the screen opening, which would hang in the air when printed.
    const toward = Math.abs(ky) / H >= Math.abs(kx) / W ? [0, -Math.sign(ky) * 4, 0] : [-Math.sign(kx) * 4, 0, 0];
    sensorFrustums.push(T(Manifold.hull([bot, top, T(bot.translate(toward)), T(top.translate(toward))])));
  }

  // ----- assemble -----
  const body = T(Manifold.difference(shell, cavityAll));
  // Test sensor frustums against the pre-pattern lip body (fast, ~2 ms) and include them in the single cuts union.
  let sensorReliefCut = false;
  let sensorObstructed = false;
  if (sensorFrustums.length) {
    const allSensors = sensorFrustums.length === 1 ? sensorFrustums[0] : T(Manifold.union(sensorFrustums));
    const lipBody = T(Manifold.difference(body, lipCut));
    const hitVol = T(Manifold.intersection([lipBody, allSensors])).volume();
    if (p.sensorRelief) {
      sensorReliefCut = hitVol > 0.01;
      if (sensorReliefCut) cuts.push(allSensors);
    } else {
      sensorObstructed = hitVol > 0.01;
    }
  }
  // Button bumps are added first: the opening cuts then trim whatever they cross.
  const withAdds = adds.length ? T(Manifold.union([body, ...adds])) : body;
  let result = T(Manifold.difference(withAdds, T(Manifold.union(cuts))));
  // The camera ring's groove runs round the top corners close to the pockets: the per-slice hull test below is
  // a little larger than the real pocket, so the groove is checked against each slice of the real pocket instead.
  const cutsForPockets = cuts.filter((cu) => cu !== ringCut);
  if (cornerPocketSlices.length) {
    // Hollow bumpers: keep ONE continuous pocket per corner, clear of every cut solid by bumperShell
    // (real solid intersection when bounding boxes overlap). A corner with no room for one is built solid on its own.
    const sh = p.bumperShell;
    const cutBoxes = cutsForPockets.map((cu) => cu.boundingBox());
    const boxHit = (a, b) => [0, 1, 2].every((k) => a.min[k] < b.max[k] && a.max[k] > b.min[k]);
    // One closed tube through a list of cross-section rings (joined vertex by vertex): no unions, so no slivers.
    const tubeFrom = (rings) => {
      const M = rings[0].length, tv = [];
      for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < M; i++) {
        const j = (i + 1) % M, A = k * M + i, B = k * M + j;
        tv.push(A, B + M, B, A, A + M, B + M);
      }
      const last = (rings.length - 1) * M;
      for (let i = 1; i + 1 < M; i++) tv.push(0, i, i + 1, last, last + i + 1, last + i);
      const mk = () => new Manifold(new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(rings.flat(2)), triVerts: new Uint32Array(tv) }));
      let tube = T(mk());
      if (tube.volume() < 0) {
        for (let i = 0; i < tv.length; i += 3) [tv[i + 1], tv[i + 2]] = [tv[i + 2], tv[i + 1]];
        tube = T(mk());
      }
      return tube;
    };
    const ringBox = ringCut ? ringCut.boundingBox() : null;
    const grow = (b, r) => ({ min: b.min.map((v) => v - r), max: b.max.map((v) => v + r) });
    let ringTrimmed = 0;
    const sliceClear = (sl) => {
      const pb = sl.padSolid.boundingBox();
      for (let j = 0; j < cutsForPockets.length; j++) {
        if (!boxHit(pb, cutBoxes[j])) continue;
        const inter = Manifold.intersection([sl.padSolid, cutsForPockets[j]]);
        const vol = inter.volume();
        inter.delete();
        if (vol > 1e-6) return false;
      }
      if (ringBox && boxHit(grow(pb, sh), ringBox)) {
        const tb = tubeFrom([sl.ring(sl.t0), sl.ring(sl.t1)]);
        const gap = tb.minGap(ringCut, sh); // tb is freed with the build's other temporaries (T)
        if (gap < sh - 0.05) { ringTrimmed++; return false; }
      }
      return true;
    };
    const cornerPockets = [];
    let totalSlices = 0, droppedSlices = 0, shortenedCorners = 0, solidCorners = 0;
    for (const slices of cornerPocketSlices) {
      totalSlices += slices.length;
      // Find the longest contiguous run of clear slices so each corner stays a single closed void.
      let bestLo = 0, bestLen = 0, curLo = 0, curLen = 0;
      for (let i = 0; i < slices.length; i++) {
        if (sliceClear(slices[i])) {
          if (curLen === 0) curLo = i;
          curLen++;
          if (curLen > bestLen) { bestLo = curLo; bestLen = curLen; }
        } else {
          curLen = 0;
        }
      }
      const run = slices.slice(bestLo, bestLo + bestLen);
      if (bestLen === 0 || run[run.length - 1].t1 - run[0].t0 < 1.0) { solidCorners++; continue; }
      if (bestLen < slices.length) {
        shortenedCorners++;
        droppedSlices += slices.length - bestLen;
      }
      cornerPockets.push(tubeFrom([run[0].ring(run[0].t0), ...run.map((sl) => sl.ring(sl.t1))]));
    }
    const why = ringTrimmed ? `openings and the camera ring's groove` : 'openings';
    if (cornerPockets.length) {
      if (shortenedCorners > 0) {
        bumperInfo.notes.push(`Hollow bumper pocket shortened on ${shortenedCorners} corner${shortenedCorners > 1 ? 's' : ''} (${droppedSlices} of ${totalSlices} slices left solid) to stay ${sh} mm clear of ${why}.`);
      }
      if (solidCorners) bumperInfo.notes.push(`${solidCorners} of 4 corner bumpers built solid: no room for an air pocket ${sh} mm clear of ${why}.`);
      const allPockets = T(Manifold.union(cornerPockets));
      const beforeVol = result.volume();
      result = T(Manifold.difference(result, allPockets));
      bumperInfo.pocketVolume = beforeVol - result.volume();
    } else {
      bumperInfo.style = 'solid';
      bumperInfo.pocketVolume = 0;
      bumperInfo.notes.push(`No room for a hollow pocket ${sh} mm clear of ${why} in any corner: built solid instead.`);
    }
    bumperInfo.hollowCorners = cornerPockets.length;
  }
  const shifted = result.translate([0, 0, d.zShift]);

  // Reference model of the phone itself: body + camera plateau, lenses, flash and mic + side buttons.
  // Everything here is a dimension Apple gives, so it is what the case has to clear.
  const ghostParts = [phoneBody];
  if (platBody) ghostParts.push(platBody);
  ghostParts.push(prismZ(camX, camY, cam.w, cam.h, cam.cornerRadius, -cam.protrusion, 0.3));
  const round = (fx, fy, dia, top) => {
    if (!dia) return;
    ghostParts.push(prismZ(fx - W / 2, H / 2 - fy, dia, dia, dia / 2, -top, -cam.protrusion + 0.05));
  };
  // Lens glass stands proud of the plateau (12 mini: 1.51 against 0.73). The flash and the rear mic sit
  // flush, on the plateau or on the back glass, so they add nothing to the solid.
  const lensTop = cam.lensProtrusion ?? cam.protrusion;
  if (lensTop > cam.protrusion) for (const l of cam.lenses ?? []) round(l.x, l.y, l.diameter, lensTop);
  for (const b of ph.buttons) {
    const sgn = b.side === 'left' ? -1 : 1;
    const xa = sgn < 0 ? -W / 2 - b.protrusion : W / 2 - 0.3, xb = sgn < 0 ? -W / 2 + 0.3 : W / 2 + b.protrusion;
    ghostParts.push(prismX(H / 2 - (b.y0 + b.y1) / 2, b.zCenter, b.y1 - b.y0, b.zSize, Math.min(b.y1 - b.y0, b.zSize) / 2, xa, xb));
  }
  const ghost = T(Manifold.union(ghostParts)).translate([0, 0, d.zShift]);
  const bodyOut = phoneBody.translate([0, 0, d.zShift]);

  const ringOut = ring ? ring.translate([0, 0, d.zShift]) : null; // assembled, in the case's print frame
  trash.delete(shifted);
  for (const o of trash) o.delete();
  return { case: shifted, phone: ghost, phoneBody: bodyOut, ring: ringOut, params: p, dims: { ...d, covers, patterns: patInfo, bumper: bumperInfo, portPillars: pillars, grille: grilleInfo, sensorReliefCut, sensorObstructed, ring: ringInfo } };
}

// Binary STL from manifold meshes (getMesh()).
export function toSTL(meshes) {
  let triCount = 0;
  for (const mesh of meshes) triCount += mesh.triVerts.length / 3;
  const buf = new ArrayBuffer(84 + triCount * 50);
  const dv = new DataView(buf);
  const header = 'Phone case generator';
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i));
  dv.setUint32(80, triCount, true);
  let o = 84;
  for (const mesh of meshes) {
    const v = mesh.vertProperties, np = mesh.numProp, tv = mesh.triVerts;
    for (let i = 0; i < tv.length; i += 3) {
      const a = tv[i] * np, b = tv[i + 1] * np, cI = tv[i + 2] * np;
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
      const wx = v[cI] - v[a], wy = v[cI + 1] - v[a + 1], wz = v[cI + 2] - v[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const l = Math.hypot(nx, ny, nz) || 1;
      dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true);
      o += 12;
      for (const idx of [a, b, cI]) {
        dv.setFloat32(o, v[idx], true); dv.setFloat32(o + 4, v[idx + 1], true); dv.setFloat32(o + 8, v[idx + 2], true);
        o += 12;
      }
      dv.setUint16(o, 0, true);
      o += 2;
    }
  }
  return buf;
}
