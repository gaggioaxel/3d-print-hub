// Phone case checks (fast): for every model and a set of parameter combinations the case is a valid,
// non-empty solid sitting on z = 0, never touches the phone (grown by clearance - 0.05, plus exact
// mesh minGap), every opening (camera, flash, mic, buttons, ports, sensor cones) is open, the hook
// lip reaches lipOverlap over the glass all around with >= screenGap vertical clearance and a
// printable 45 deg undercut, and the phoneBody matches Apple's tabulated corner & section profiles.
// Also checks the URL/config/info helpers. Run: node test-phone.mjs
import Module from 'manifold-3d';
import { buildModel, derive, sanitize, artLayout, DEFAULTS, LIMITS, PHONES, PHONE_IDS, BACK_PATTERNS, SIDE_PATTERNS, isPort, isAlwaysOpen } from './src/phone-case/geometry.js';
import { buildInfo, buildSchema, buildSTL, buildDownload, parseUrl, resolveConfig, buildShareUrl, decodeConfig, encodeConfig } from './src/phone-case/info.js';
import { phoneCasePrompt } from './src/phone-case/prompt.js';
import { measureCorner, measureRing } from './src/phone-case/measure.js';
import { cutRange, sectionCameraConfig, normalizeViewName } from './src/phone-case/section.js';
import { hotspots } from './src/phone-case/hotspots.js';
import { textStrokes } from './src/phone-case/font.js';

const wasm = await Module();
wasm.setup();
const { Manifold, CrossSection } = wasm;

let failures = 0, checks = 0;
const t00 = performance.now();
function ok(cond, msg) {
  checks++;
  if (!cond) { failures++; console.log(`  FAIL ${msg}`); }
}

// Literal Apple dimensional drawing tables (independent oracle: never uses geometry.js outline/section helpers).
const APPLE = {
  'iphone-12-mini': {
    W: 64.21, H: 131.5, D: 7.39, widestZ: 3.695, inset: 1.05, activeAreaInset: 3.27, diag: 2.93, rCorner: 13.03,
    corner: [[0, 13.03], [0.11, 9.42], [0.94, 5.92], [2.93, 2.93], [5.92, 0.94], [9.42, 0.11], [13.03, 0]],
    section: [
      [1.15, 0], [0.95, 0.075], [0.51, 0.105], [0.15, 0.335], [0.01, 0.755],
      [0, 1.195], [0, 6.195],
      [0.01, 6.635], [0.15, 7.055], [0.51, 7.285], [0.95, 7.315], [1.15, 7.39],
    ],
    dents: [0.95], // the flat-area start (1.15) makes the table non-convex here: ~0.042 mm
    camera: { x0: 33.45, y0: 1.67, w: 29.09, h: 32.28, cornerRadius: 8.8 },
    flash: { x: 42.0, y: 17.81, diameter: 5.66 },
    mic: { x: 42.0, y: 10.22, diameter: 2.4 },
    frontKeepouts: [
      { xCenter: 32.11, yCenter: 5.32, w: 33.36, h: 5.7, r: 2.85, coneDeg: 120 },
      { xCenter: 32.74, yCenter: 3.2, w: 5.31, h: 4.81, r: 1.77, coneDeg: 130 },
    ],
  },
  'iphone-xr': {
    W: 75.72, H: 150.91, D: 8.32, widestZ: 4.16, inset: 2.2, activeAreaInset: 5.57, diag: 3.51, rCorner: 16.46,
    corner: [[0, 16.46], [0.005, 14.07], [0.66, 8.4], [3.51, 3.51], [8.4, 0.66], [14.07, 0.005], [16.46, 0]],
    section: [
      [4.58, 0], [2.19, 0.415], [1.4, 0.925], [0.25, 2.645],
      [0, 4.16],
      [0.25, 5.675], [1.4, 7.395], [2.19, 7.905], [4.58, 8.32],
    ],
    camera: { x0: 57.975, y0: 6.815, w: 10.93, h: 10.93, cornerRadius: 5.465 },
    flash: { x: 63.44, y: 26.29, diameter: 4.18, coneDeg: 108 },
    mic: { x: 63.44, y: 21.18, diameter: 1.5 },
    frontKeepouts: [
      { xCenter: 37.86, yCenter: 5.88, w: 34.96, h: 7.3, r: 3.65, coneDeg: 120 },
    ],
  },
  // iphone-14-pro.pdf sheet 1 / 2: only the labelled values (detail A corner, detail B profile, z = 3.925 + Apple z).
  'iphone-14-pro': {
    W: 71.45, H: 147.46, D: 7.85, widestZ: 3.925, inset: 1.05, activeAreaInset: 3.19, diag: 3.61, rCorner: 17.32,
    corner: [[0, 17.32], [0.08, 12.45], [1.0, 7.68], [3.61, 3.61], [7.68, 1.0], [12.45, 0.08], [17.32, 0]],
    section: [
      [1.05, 0], [0.91, 0.075], [0.48, 0.115], [0.13, 0.355], [0, 0.765],
      [0, 1.195], [0, 6.655],
      [0, 7.085], [0.13, 7.495], [0.48, 7.735], [0.91, 7.775], [1.05, 7.85],
    ],
    dents: [0.91], // the flat-area start (1.05) makes the table non-convex here: ~0.046 mm
    camera: { x0: 27.33, y0: 2.19, w: 41.93, h: 43.42, cornerRadius: 12.3 },
    flash: { x: 39.33, y: 10.32, diameter: 6.9 },
    mic: { x: 33.54, y: 33.98, diameter: 1.15 },
    frontKeepouts: [
      { xCenter: 35.73, yCenter: 1.375, w: 14.4, h: 0.75, r: 0.375, coneDeg: 0 },
      { xCenter: 35.73, yCenter: 8.1, w: 19.74, h: 5.12, r: 2.56, coneDeg: 94 },
      { xCenter: 35.815, yCenter: 12.57, w: 10.15, h: 4.33, r: 2.165, coneDeg: 120 },
      { xCenter: 29.755, yCenter: 15.77, w: 8.01, h: 8.18, r: 2.4, coneDeg: 90 },
    ],
  },
  // iphone-17-pro-max.pdf: only the labelled values (detail corner, detail section, z = 4.375 + Apple z).
  'iphone-17-pro-max': {
    W: 77.98, H: 163.43, D: 8.75, widestZ: 4.375, inset: 1.2, activeAreaInset: 2.56, diag: 3.8, rCorner: 19.43,
    corner: [[0, 19.43], [0.04, 13.9], [0.92, 8.46], [3.8, 3.8], [8.46, 0.92], [13.9, 0.04], [19.43, 0]],
    section: [
      [3.79, 0], [2.35, 0.025], [0.97, 0.365], [0.17, 1.515], [0, 2.935],
      [0.01, 5.875], [0.15, 7.365], [0.9, 8.615], [1.2, 8.665], [2.61, 8.75],
    ],
    camera: { x0: 5.02, y0: 5.02, w: 67.94, h: 37.93, cornerRadius: 9.5 },
    flash: { x: 13.82, y: 13.82, diameter: 6.8 },
    mic: { x: 13.82, y: 23.99, diameter: 1.15 },
    frontKeepouts: [
      { xCenter: 38.99, yCenter: 1.375, w: 28.85, h: 0.45, r: 0.225, coneDeg: 0 },
      { xCenter: 39.0, yCenter: 7.91, w: 19.74, h: 5.12, r: 2.55, coneDeg: 104 },
      { xCenter: 24.93, yCenter: 10.76, w: 5.55, h: 1.4, r: 0.7, coneDeg: 120 },
    ],
  },
};

const lo = (k) => LIMITS[k][0], hi = (k) => LIMITS[k][1];
const mins = { ...Object.fromEntries(Object.keys(LIMITS).map((k) => [k, lo(k)])), protectCamera: false };
const maxs = Object.fromEntries(Object.keys(LIMITS).map((k) => [k, hi(k)]));
// The combinations were written for a plain case: they start from no bumpers (solid, 1 mm shell when used).
const BASE = { bumper: 0, bumperStyle: 'solid', bumperShell: 1 };
const COMBOS = [
  ['product defaults', { bumper: DEFAULTS.bumper, bumperStyle: DEFAULTS.bumperStyle, bumperShell: DEFAULTS.bumperShell }],
  ['product defaults + portrait', { bumper: DEFAULTS.bumper, bumperStyle: DEFAULTS.bumperStyle, bumperShell: DEFAULTS.bumperShell, backArt: 'portrait' }],
  ['default', {}],
  ['cover', { buttons: 'cover' }],
  ['min limits', mins],
  ['max limits', { ...maxs, buttons: 'cover' }],
  ['max limits cutout', maxs],
  ['thin cover', { buttons: 'cover', wall: 1, clearance: 0.1 }],
  ['cover touching the buttons', { buttons: 'cover', buttonGap: 0 }],
  ['cover with air 0.6', { buttons: 'cover', buttonGap: 0.6 }],
  ['cutouts', { buttons: 'cutout' }],
  ['long grille slots', { grille: 'slot' }],
  ['no top rounding', { topRound: 0 }],
  ['big top rounding', { topRound: 2 }],
  ['big top rounding, thin wall, square hook', { topRound: 2, wall: 1, clearance: 0.1, hookAngle: 90 }],
  ['thick, loose', { wall: 3, back: 3, clearance: 0.6, lip: 2 }],
  ['bumper + camera margin', { bumper: 2, cameraMargin: 1.5 }],
  ['no camera protection, thin back', { protectCamera: false, back: 0.8 }],
  ['camera recess max', { cameraRecess: 1.5 }],
  // hook lip & sensor relief combinations
  ['hook zero overlap', { lipOverlap: 0 }],
  ['hook max overlap', { lipOverlap: 1.5, screenGap: 0.8 }],
  ['hook tight screenGap', { lipOverlap: 0.8, screenGap: 0.3 }],
  ['hook tall screenGap', { lipOverlap: 1.0, screenGap: 2.0 }],
  ['hook 45 ramp', { hookAngle: 45 }],
  ['hook 90 square L', { hookAngle: 90 }],
  ['hook 90 L, max overlap, tall', { hookAngle: 90, lipOverlap: 1.5, screenGap: 2 }],
  ['engraved portrait', { backArt: 'portrait' }],
  ['engraved portrait deep + camera unprotected', { backArt: 'portrait', artDepth: 1, protectCamera: false, back: 1.2 }],
  ['engraved dog', { backArt: 'dog' }],
  ['engraved griffin', { backArt: 'griffin', artWidth: 54 }],
  ['engraved griffin, widest', { backArt: 'griffin', artWidth: 70 }],
  ['engraved dog upright 72', { backArt: 'dog', artWidth: 72 }],
  ['engraved eyesweb', { backArt: 'eyesweb', artWidth: 50 }],
  ['engraved eyesweb + text', { backArt: 'eyesweb', artWidth: 40, artText: 'EYESWEB 2026', textSize: 4 }],
  ['engraved text only, big', { artText: 'GENOVA', textSize: 9 }],
  ['eyesweb + two lines, lower case', { backArt: 'eyesweb', artWidth: 45, artText: 'Infomus', artText2: 'Casa Paganini · Genova', textSize: 5, textGap: 8 }],
  // two-piece variant (17 Pro Max): thin flat back + a separate camera ring; other phones get no ring and a warning
  ['camera ring', { cameraRing: true, back: 1.2, wall: 1, cameraRecess: 0.2 }],
  ['camera ring, max recess, thinnest back', { cameraRing: true, back: LIMITS.back[0], cameraRecess: LIMITS.cameraRecess[1] }],
  ['camera ring, thick back (no ring)', { cameraRing: true, back: 3 }],
  // thick, short bumpers: the ring's groove leaves no room round the top corners, which go solid on their own
  ['camera ring + thick bumpers (top corners solid)', { cameraRing: true, back: 1.2, wall: 1, cameraRecess: 1, bumper: 2.5, bumperAngle: 45, bumperStyle: 'hollow', bumperShell: 0.8 }],
  ['camera ring + eyesweb + text on a perforated back', { cameraRing: true, backArt: 'eyesweb', artWidth: 50, artText: 'INFOMUS', textGap: 12.5, backPattern: 'hex', backPatternMode: 'through', backPatternSize: 5, backPatternWeb: 1.2, patternMargin: 1.5, bumper: 2, wall: 1, back: 1.2, cameraRecess: 0.2 }],
  ['eyesweb + text on a perforated back', { backArt: 'eyesweb', artWidth: 50, artText: 'INFOMUS', textGap: 12.5, backPattern: 'hex', backPatternMode: 'through', backPatternSize: 5, backPatternWeb: 1.2, patternMargin: 1.5, bumper: 2, wall: 1, back: 1.2, cameraRecess: 0.2 }],
  ['engraved griffin turned 30, moved', { backArt: 'griffin', artWidth: 45, artRotate: 30, artX: 6, artY: -8 }],
  ['engraved dog lying, widest, shifted down (edge cut off)', { backArt: 'dog', artRotate: '0', artWidth: 75, artY: -10 }],
  ['engraved portrait turned 270', { backArt: 'portrait', artRotate: '270' }],
  ['hook no sensor relief', { lipOverlap: 0.8, sensorRelief: false }],
  ['hook + hollow bumper', { lipOverlap: 1.0, screenGap: 1.0, bumper: 2.5, bumperAngle: 60, bumperStyle: 'hollow' }],
  // corner bumpers: angle x thickness, solid and hollow (+ fallbacks)
  ['bumper 5/1', { bumper: 1, bumperAngle: 5 }],
  ['bumper 45/2', { bumper: 2, bumperAngle: 45 }],
  ['bumper 90/3', { bumper: 3, bumperAngle: 90 }],
  ['hollow 90/2.5', { bumper: 2.5, bumperAngle: 90, bumperStyle: 'hollow' }],
  ['hollow 40/3 shell .8', { bumper: 3, bumperAngle: 40, bumperStyle: 'hollow', bumperShell: 0.8 }],
  ['hollow 60/3 thick wall', { bumper: 3, bumperAngle: 60, bumperStyle: 'hollow', wall: 2.4 }],
  ['hollow too thin (fallback)', { bumper: 0.5, bumperAngle: 90, bumperStyle: 'hollow', wall: 1 }],
  ['hollow too narrow (fallback)', { bumper: 3, bumperAngle: 5, bumperStyle: 'hollow' }],
  // back patterns, both modes
  ...BACK_PATTERNS.filter((k) => k !== 'none').flatMap((k) => [
    [`back ${k} through`, { backPattern: k, backPatternMode: 'through' }],
    [`back ${k} relief`, { backPattern: k, backPatternMode: 'relief', backPatternSize: 5 }],
  ]),
  // side patterns, both modes
  ...SIDE_PATTERNS.filter((k) => k !== 'none').flatMap((k) => [
    [`side ${k} through`, { sidePattern: k, sidePatternMode: 'through' }],
    [`side ${k} relief`, { sidePattern: k, sidePatternMode: 'relief' }],
  ]),
  // dense and sparse extremes, combined with bumpers
  // sharp bumper ends: edge angle x coverage x solid/hollow, thin and thick
  ...[30, 80, 90].flatMap((ea) => [5, 45, 90].flatMap((ba) => [
    [`sharp ${ea}/${ba} thin 0.6`, { bumper: 0.6, bumperAngle: ba, bumperEdge: 'sharp', bumperEdgeAngle: ea }],
    [`sharp ${ea}/${ba} solid 2.5`, { bumper: 2.5, bumperAngle: ba, bumperEdge: 'sharp', bumperEdgeAngle: ea }],
    [`sharp ${ea}/${ba} hollow 2.5${ba < 45 ? ' (fallback)' : ''}`, { bumper: 2.5, bumperAngle: ba, bumperEdge: 'sharp', bumperEdgeAngle: ea, bumperStyle: 'hollow' }],
  ])),
  ['sharp 85 hollow 3 shell .8 + patterns', { bumper: 3, bumperAngle: 60, bumperEdge: 'sharp', bumperEdgeAngle: 85, bumperStyle: 'hollow', bumperShell: 0.8, backPattern: 'hex', sidePattern: 'chevrons', sidePatternSize: 4 }],
  ['sharp 90 max bumper + cover + dots', { bumper: 3, bumperAngle: 90, bumperEdge: 'sharp', bumperEdgeAngle: 90, buttons: 'cover', sidePattern: 'dots', sidePatternSize: 2, sidePatternSpacing: 1.2, patternMargin: 1 }],
  ['dense hex through + chevrons', { backPattern: 'hex', backPatternSize: 3, backPatternWeb: 1.2, patternMargin: 1, sidePattern: 'dots', sidePatternSize: 2, sidePatternSpacing: 1.2, sidePatternMode: 'through', bumper: 2, bumperAngle: 60 }],
  ['dense circles relief + dots relief', { backPattern: 'circles', backPatternMode: 'relief', backPatternSize: 3, backPatternWeb: 1.2, backPatternDepth: 1.5, patternMargin: 1, sidePattern: 'dots', sidePatternSize: 2, sidePatternSpacing: 1.2, sidePatternDepth: 1.2, buttons: 'cover' }],
  ['dense triangles + slots', { backPattern: 'triangles', backPatternSize: 3, backPatternWeb: 1.2, patternMargin: 1, sidePattern: 'slots', sidePatternSize: 2, sidePatternSpacing: 1.2, sidePatternMode: 'through' }],
  ['dense lines + ribs', { backPattern: 'lines', backPatternSize: 3, backPatternWeb: 1.2, patternMargin: 1, sidePattern: 'ribs', sidePatternSize: 2, sidePatternSpacing: 1.2 }],
  ['dense waves + waves', { backPattern: 'waves', backPatternSize: 3, backPatternWeb: 1.2, patternMargin: 1, sidePattern: 'waves', sidePatternSize: 2, sidePatternSpacing: 1.2, sidePatternMode: 'through' }],
  ['sparse squares + chevrons', { backPattern: 'squares', backPatternSize: 20, backPatternWeb: 6, patternMargin: 10, sidePattern: 'chevrons', sidePatternSize: 12, sidePatternSpacing: 8, backPatternMode: 'relief' }],
  ['sparse diamonds + dots', { backPattern: 'diamonds', backPatternSize: 20, backPatternWeb: 6, patternMargin: 10, sidePattern: 'dots', sidePatternSize: 12, sidePatternSpacing: 8, sidePatternMode: 'through' }],
  ['wide margins', { buttonMargin: 1.5, cameraMargin: 2, buttons: 'cutout' }],
  ['big switch opening', { switchMargin: 2.5 }],
  ['camera control room', { controlMargin: 3 }],
  ['camera control notch', { controlOpening: 'notch', controlMargin: 1 }],
  ['camera control plain bridge', { controlOpening: 'bridge' }],
  ['max switch opening, cutouts', { switchMargin: 4, buttons: 'cutout', buttonMargin: 1.5 }],
];

// ----- independent mesh & 2D geometry helpers (in the case's final frame) -----
const MAT_SLICE_Y = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];
const MAT_SLICE_X = [0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1];
function sliceAxis(manifold, axis, cut) {
  const rot = manifold.transform(axis === 'x' ? MAT_SLICE_X : MAT_SLICE_Y);
  const cs = rot.slice(axis === 'x' ? cut : -cut);
  const polys = cs.toPolygons();
  cs.delete(); rot.delete();
  return polys;
}
function sliceZPolys(manifold, z) {
  const cs = manifold.slice(z);
  const polys = cs.toPolygons();
  cs.delete();
  return polys;
}
function signedArea2D(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    a += x0 * y1 - x1 * y0;
  }
  return a * 0.5;
}
function isConvexPoly(poly) {
  const ccw = signedArea2D(poly) >= 0 ? poly : [...poly].reverse();
  const n = ccw.length;
  for (let i = 0; i < n; i++) {
    const a = ccw[i], b = ccw[(i + 1) % n], c = ccw[(i + 2) % n];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (l1 > 1e-6 && l2 > 1e-6 && cr / (l1 * l2) < -1e-4) return false;
  }
  return true;
}
function distToPolys(polys, pt) {
  let best = Infinity;
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / l2));
      const d = Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dy));
      if (d < best) best = d;
    }
  }
  return best;
}
function pointInPoly(poly, pt) {
  const [px, py] = pt;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function pointInPolys(polys, pt) {
  let inside = false;
  for (const poly of polys) if (pointInPoly(poly, pt)) inside = !inside;
  return inside;
}
// Ray origin + t*dir (t > 0) intersection with a 2D polygon boundary; returns smallest positive t.
function rayPolyHit(poly, orig, dir) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const det = dir[0] * (-ey) - dir[1] * (-ex);
    if (Math.abs(det) < 1e-12) continue;
    const rx = a[0] - orig[0], ry = a[1] - orig[1];
    const t = (rx * (-ey) - ry * (-ex)) / det;
    const u = (dir[0] * ry - dir[1] * rx) / det;
    if (t > 1e-6 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t;
  }
  return best;
}
// Build a CCW polygon walk directly from a sliced phone CrossSection polygon (no geometry.js helpers).
function meshOutlineWalk(poly) {
  const ccw = signedArea2D(poly) >= 0 ? poly : [...poly].reverse();
  const n = ccw.length;
  const seg = [];
  const nrm = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = ccw[i], b = ccw[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    seg.push(L); total += L;
    nrm.push([dy / L, -dx / L]);
  }
  const vn = nrm.map((b, i) => {
    const a = nrm[(i - 1 + n) % n];
    const sx = a[0] + b[0], sy = a[1] + b[1], L = Math.hypot(sx, sy) || 1;
    return [sx / L, sy / L];
  });
  const ang = vn.map(([nx, ny]) => ((Math.atan2(ny, nx) * 180) / Math.PI + 360) % 360);
  // Sample point + outward normal at arc length s in [0, total)
  const sampleAtArc = (s) => {
    let r = ((s % total) + total) % total;
    for (let i = 0; i < n; i++) {
      if (r <= seg[i] || i === n - 1) {
        const f = Math.max(0, Math.min(1, r / (seg[i] || 1)));
        const a = ccw[i], b = ccw[(i + 1) % n];
        return { p: [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])], n: nrm[i] };
      }
      r -= seg[i];
    }
  };
  return { ccw, n, seg, nrm, vn, ang, total, sampleAtArc };
}
// Distance from 2D point to a rounded-rectangle pill centred at (cx, cy), size (w, h), corner radius r.
function sdPill2D(px, py, cx, cy, w, h, r) {
  const rr = Math.min(r, Math.min(w, h) / 2);
  const qx = Math.abs(px - cx) - (w / 2 - rr);
  const qy = Math.abs(py - cy) - (h / 2 - rr);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
}
// The relief cut is each cone swept 4 mm on towards the middle of the screen (no thin strip of lip left between
// the cut and the screen opening).
const SENSOR_SWEEP = 4;
const sweepDir = (k, W, H) => {
  const kx = k.xCenter - W / 2, ky = H / 2 - k.yCenter;
  return Math.abs(ky) / H >= Math.abs(kx) / W ? [0, -Math.sign(ky)] : [-Math.sign(kx), 0];
};
function inAnyFrontKeepout(pt, keepouts, W, H, dz) {
  for (const k of keepouts) {
    const g = Math.tan(((k.coneDeg / 2) * Math.PI) / 180) * Math.max(0, dz) + 0.35, [dx, dy] = sweepDir(k, W, H);
    for (let t = 0; t <= SENSOR_SWEEP + 1e-9; t += 0.25) {
      if (sdPill2D(pt[0] - t * dx, pt[1] - t * dy, k.xCenter - W / 2, H / 2 - k.yCenter, k.w + 2 * g, k.h + 2 * g, k.r + g) <= 0) return true;
    }
  }
  return false;
}

const overlap = (a, b) => {
  const x = a.intersect(b);
  const v = x.volume();
  x.delete();
  return v;
};
function box(x0, x1, y0, y1, z0, z1) {
  return Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
}
function rrectPrism(cx, cy, w, h, rad, z0, z1) {
  const rr = Math.min(rad, Math.min(w, h) / 2);
  const cs = CrossSection.square([Math.max(w - 2 * rr, 0.02), Math.max(h - 2 * rr, 0.02)], true).offset(rr, 'Round', 2, 48);
  const m = cs.extrude(z1 - z0).translate([cx, cy, z0]);
  cs.delete();
  return m;
}
function sensorConeSolid(k, W, H, zBase, zHi) {
  const kx = k.xCenter - W / 2, ky = H / 2 - k.yCenter;
  const g = Math.tan(((k.coneDeg / 2) * Math.PI) / 180) * (zHi - zBase);
  const bot = rrectPrism(kx, ky, k.w, k.h, k.r, zBase, zBase + 0.02);
  const top = rrectPrism(kx, ky, k.w + 2 * g, k.h + 2 * g, k.r + g, zHi - 0.02, zHi);
  const [dx, dy] = sweepDir(k, W, H), d = [dx * SENSOR_SWEEP, dy * SENSOR_SWEEP, 0];
  const bot2 = bot.translate(d), top2 = top.translate(d);
  const frustum = Manifold.hull([bot, top, bot2, top2]);
  bot.delete(); top.delete(); bot2.delete(); top2.delete();
  return frustum;
}
const probe = (model, solid) => {
  const v = overlap(model.case, solid);
  solid.delete();
  return v;
};

// Hull of spheres centred on every phone-body vertex = body grown by `rad`.
function grown(body, rad) {
  const mesh = body.getMesh();
  const seen = new Set(), pts = [];
  const sph = Manifold.sphere(1, 12).getMesh();
  const dirs = [];
  const seenD = new Set();
  for (let i = 0; i < sph.vertProperties.length; i += sph.numProp) {
    const q = [sph.vertProperties[i], sph.vertProperties[i + 1], sph.vertProperties[i + 2]];
    const kd = q.map((v) => v.toFixed(3)).join();
    if (!seenD.has(kd)) { seenD.add(kd); dirs.push(q); }
  }
  for (let i = 0; i < mesh.vertProperties.length; i += mesh.numProp) {
    const v = [mesh.vertProperties[i], mesh.vertProperties[i + 1], mesh.vertProperties[i + 2]];
    const k = v.map((a) => a.toFixed(3)).join();
    if (seen.has(k)) continue;
    seen.add(k);
    for (const q of dirs) pts.push([v[0] + q[0] * rad, v[1] + q[1] * rad, v[2] + q[2] * rad]);
  }
  return Manifold.hull(pts);
}

// ----- Independent Apple geometry oracle for phoneBody (runs once per phone) -----
function checkPhoneBodyOracle(id) {
  const ref = APPLE[id];
  const model = buildModel(wasm, { model: id });
  const body = model.phoneBody;
  const zs = model.dims.zShift;
  const tag = `${PHONES[id].name} / phoneBody oracle`;

  // 1. Exact bounding box = W x H x D within 0.005
  const bb = body.boundingBox();
  const bW = bb.max[0] - bb.min[0], bH = bb.max[1] - bb.min[1], bD = bb.max[2] - bb.min[2];
  ok(Math.abs(bW - ref.W) <= 0.005, `${tag}: bbox width ${bW.toFixed(4)} vs ${ref.W}`);
  ok(Math.abs(bH - ref.H) <= 0.005, `${tag}: bbox height ${bH.toFixed(4)} vs ${ref.H}`);
  ok(Math.abs(bD - ref.D) <= 0.005, `${tag}: bbox depth ${bD.toFixed(4)} vs ${ref.D}`);

  // 2. Plan slice at zWidest: convexity, all 4 corners' Apple points <= 0.02, diagonal cut, area bound
  const planCS = body.slice(zs + ref.widestZ);
  const planPolys = planCS.toPolygons();
  ok(planPolys.length === 1, `${tag}: plan slice at zWidest has 1 contour`);
  const planPoly = planPolys[0];
  ok(isConvexPoly(planPoly), `${tag}: plan section at zWidest is convex`);

  for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    for (const [u, v] of ref.corner) {
      const q = [sx * (ref.W / 2 - u), sy * (ref.H / 2 - v)];
      const dist = distToPolys(planPolys, q);
      ok(dist <= 0.02, `${tag}: corner (${sx},${sy}) point [${u},${v}] dist ${dist.toFixed(4)} > 0.02`);
    }
    // Diagonal cut (perpendicular coordinate u = v from bounding-box corner along 45 deg ray)
    const orig = [sx * (ref.W / 2), sy * (ref.H / 2)];
    const hitT = rayPolyHit(planPoly, orig, [-sx * Math.SQRT1_2, -sy * Math.SQRT1_2]);
    const perp = hitT * Math.SQRT1_2;
    ok(Math.abs(perp - ref.diag) <= 0.02, `${tag}: corner (${sx},${sy}) diagonal cut ${perp.toFixed(4)} vs ${ref.diag}`);
  }

  // Plan area lower bound from literal Apple corner polygon (inscribed convex hull of tabulated points)
  let cornerLoss = 0;
  for (let i = 0; i < ref.corner.length - 1; i++) {
    cornerLoss += ((ref.corner[i][0] + ref.corner[i + 1][0]) * (ref.corner[i][1] - ref.corner[i + 1][1])) / 2;
  }
  const minPlanArea = ref.W * ref.H - 4 * cornerLoss;
  const actualPlanArea = planCS.area();
  ok(actualPlanArea >= minPlanArea - 0.05 && actualPlanArea <= minPlanArea * 1.015, `${tag}: plan area ${actualPlanArea.toFixed(2)} vs [${minPlanArea.toFixed(2)}, ${(minPlanArea * 1.015).toFixed(2)}]`);
  planCS.delete();

  // 3. Mid-side vertical slices (X = 0 and Y = 0): convexity and every Apple section point on all 4 sides
  const sliceY0 = sliceAxis(body, 'y', 0); // [x, z] for left & right mid-sides
  const sliceX0 = sliceAxis(body, 'x', 0); // [y, z] for top & bottom mid-sides
  ok(sliceY0.length === 1 && isConvexPoly(sliceY0[0]), `${tag}: Y=0 section is convex`);
  ok(sliceX0.length === 1 && isConvexPoly(sliceX0[0]), `${tag}: X=0 section is convex`);
  for (const [u, z] of ref.section) {
    // Documented exceptions (ref.dents): points where Apple's table is not convex. The body is a convex hull, so
    // it passes just outside them: the phone model is a hair larger there, the case a hair looser.
    const dent = (ref.dents || []).some((q) => Math.abs(u - q) < 0.01);
    const tol = dent ? 0.05 : 0.02;
    const dRight = distToPolys(sliceY0, [ref.W / 2 - u, zs + z]);
    const dLeft = distToPolys(sliceY0, [-(ref.W / 2 - u), zs + z]);
    const dTop = distToPolys(sliceX0, [ref.H / 2 - u, zs + z]);
    const dBot = distToPolys(sliceX0, [-(ref.H / 2 - u), zs + z]);
    ok(dRight <= tol, `${tag}: right section [${u},${z}] dist ${dRight.toFixed(4)} > ${tol}`);
    ok(dLeft <= tol, `${tag}: left section [${u},${z}] dist ${dLeft.toFixed(4)} > ${tol}`);
    ok(dTop <= tol, `${tag}: top section [${u},${z}] dist ${dTop.toFixed(4)} > ${tol}`);
    ok(dBot <= tol, `${tag}: bottom section [${u},${z}] dist ${dBot.toFixed(4)} > ${tol}`);
  }

  // 4. Body volume bound from Apple section + plan area (trapezoidal integration of cross-sectional area)
  const perimApprox = 2 * (ref.W + ref.H - 4 * ref.rCorner) + 4 * ref.corner.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - ref.corner[i][0], q[1] - ref.corner[i][1]), 0);
  const areaAtU = (u) => Math.max(0, minPlanArea - perimApprox * u + Math.PI * u * u);
  let vTrap = 0;
  for (let i = 0; i < ref.section.length - 1; i++) {
    const [u0, z0] = ref.section[i], [u1, z1] = ref.section[i + 1];
    vTrap += 0.5 * (areaAtU(u0) + areaAtU(u1)) * (z1 - z0);
  }
  const actualVol = body.volume();
  ok(actualVol >= vTrap * 0.97 && actualVol <= actualPlanArea * ref.D, `${tag}: body volume ${actualVol.toFixed(1)} vs [${(vTrap * 0.97).toFixed(1)}, ${(actualPlanArea * ref.D).toFixed(1)}]`);
  ok(actualVol <= vTrap * 1.03, `${tag}: body volume ${actualVol.toFixed(1)} <= ${(vTrap * 1.03).toFixed(1)}`);

  model.case.delete(); model.phone.delete(); model.phoneBody.delete(); model.ring?.delete();
}

for (const id of PHONE_IDS) checkPhoneBodyOracle(id);

const boxAround = (b, m) => box(b.min[0] - m, b.max[0] + m, b.min[1] - m, b.max[1] + m, b.min[2] - m, b.max[2] + m);
const grownCache = new Map();
const refCache = new Map();
function check(name, params) {
  const t0 = performance.now();
  const model = buildModel(wasm, params);
  model.case.getMesh(); // manifold evaluates lazily: force it, so the time is the real build time
  const ms = performance.now() - t0;
  const d = model.dims, ph = d.ph, p = model.params;
  const ref = APPLE[p.model];
  const tag = `${ph.name} / ${name}`;
  const { W, H, D, r } = d;
  const zs = d.zShift;
  const c = d.c;
  const before = failures;

  const cs = model.case;
  ok(cs.status().value === 0 && !cs.isEmpty() && cs.volume() > 3000, `${tag}: valid non-empty manifold (status ${cs.status().value}, vol ${cs.volume().toFixed(0)})`);
  const bb = cs.boundingBox();
  ok(Math.abs(bb.min[2]) < 1e-6, `${tag}: sits on z = 0 (min z ${bb.min[2]})`);
  // outer size = phone + 2 (clearance + wall), height top = glass + lip
  const expectW = W + 2 * (c + d.wall + d.ringGrow), expectH = H + 2 * (c + d.wall) + d.ringGrow;
  const bW = bb.max[0] - bb.min[0], bH = bb.max[1] - bb.min[1];
  const extra = p.bumper + (p.buttons === 'cover' ? 0.5 : 0);
  ok(Math.abs(bW - expectW) < 0.01 + extra * 2 + 0.001 && bW >= expectW - 0.01, `${tag}: outer width ${bW.toFixed(2)} ~ ${expectW.toFixed(2)}`);
  ok(Math.abs(bH - expectH) < 0.01 + p.bumper * 2 + 0.001 && bH >= expectH - 0.01, `${tag}: outer height ${bH.toFixed(2)} ~ ${expectH.toFixed(2)}`);
  ok(Math.abs(bb.max[2] - (zs + d.zTop)) < 1e-6, `${tag}: top at glass + lip (${bb.max[2]} vs ${zs + d.zTop})`);
  ok(Math.abs(d.outer.width - round2(expectW)) < 1e-6, `${tag}: derive().outer`);

  // Phone body & full phone (incl. buttons/camera/lenses) never touch the case. With a loose fit the button
  // covers get a pad that comes closer than the clearance on purpose (it rests buttonGap above the button):
  // those pads are left out here and checked by the button tests.
  const padCut = (d.covers || []).filter((k) => k.pad).map((k) => {
    const bs = k.names.map((n) => ph.buttons.find((b) => b.name === n)), sx = k.side === 'left' ? -1 : 1, m = 0.35;
    const ya = H / 2 - Math.max(...bs.map((b) => b.y1)) - m, yb = H / 2 - Math.min(...bs.map((b) => b.y0)) + m;
    const za = zs + Math.min(...bs.map((b) => b.zCenter - b.zSize / 2)) - m, zb = zs + Math.max(...bs.map((b) => b.zCenter + b.zSize / 2)) + m;
    const [xa, xb] = sx < 0 ? [-W / 2 - c - 0.01, -W / 2 + 0.5] : [W / 2 - 0.5, W / 2 + c + 0.01];
    return box(xa, xb, ya, yb, za, zb);
  });
  const csFit = padCut.length ? cs.subtract(Manifold.union(padCut)) : cs;
  const body = model.phoneBody;
  const gk = `${p.model}|${c}|${zs.toFixed(4)}`;
  if (!grownCache.has(gk)) grownCache.set(gk, grown(body, c - 0.05));
  const v = overlap(csFit, grownCache.get(gk));
  ok(v < 0.2, `${tag}: phone grown by clearance-0.05 intersects case (${v.toFixed(3)} mm3)`);
  ok(overlap(cs, body) < 0.01, `${tag}: phone body intersects case`);
  ok(overlap(cs, model.phone) < 0.01, `${tag}: phone (with buttons & camera) intersects case`);

  // Exact 3D mesh minimum gap between case and phoneBody: >= c - 0.02 everywhere, <= c + 0.02 on flat wall/back.
  const gap = csFit.minGap(body, c + 1);
  ok(gap >= c - 0.02 && gap <= c + 0.02, `${tag}: mesh minGap ${gap.toFixed(4)} vs clearance ${c}`);
  // Independent flat-back & straight-side clearance probe from sliced mesh (when no pattern occupies that exact spot)
  if (p.backPattern === 'none' && p.sidePattern === 'none') {
    // [x, z] below the camera, at least 3 mm clear of every side opening: the first such y from -25 down
    let yMid = -25;
    const nearOpening = (y) => d.openings.some((o) => o.face !== 'bottom' && H / 2 - o.keep.b - 3 < y && y < H / 2 - o.keep.a + 3);
    while (nearOpening(yMid) && yMid > -H / 2 + 25) yMid -= 1;
    ok(!nearOpening(yMid), `${tag}: no straight side wall left to probe`);
    const midY = sliceAxis(cs, 'y', yMid);
    const sideHit = Math.min(...midY.map((poly) => rayPolyHit(poly, [ref.W / 2, zs + ref.widestZ], [1, 0])));
    const backHit = Math.min(...midY.map((poly) => rayPolyHit(poly, [0, zs], [0, -1])));
    ok(sideHit >= c - 0.02 && sideHit <= c + 0.02, `${tag}: side wall clearance ${sideHit.toFixed(4)} vs ${c}`);
    ok(backHit >= c - 0.02 && backHit <= c + 0.02, `${tag}: back clearance ${backHit.toFixed(4)} vs ${c}`);
  }

  // Phone outline at zWidest directly from phoneBody mesh (used by independent hook & bumper oracles).
  const bodyPlanCS = body.slice(zs + ref.widestZ);
  // (a slice exactly on a ring of vertices returns each of them twice: the zero-length edges have no direction)
  const bodyPlanPoly = bodyPlanCS.toPolygons()[0].filter((q, i, all) => { const n = all[(i + 1) % all.length]; return Math.hypot(q[0] - n[0], q[1] - n[1]) > 1e-3; });
  const walk = meshOutlineWalk(bodyPlanPoly);

  // Hook lip check (replaces "lip covers the glass"):
  // Around the entire glass perimeter in >= 40 positions (incl. all 4 corners, outside sensor cones):
  //  - material MUST exist above the glass at inward depth lipOverlap - 0.1
  //  - NO material beyond lipOverlap + 0.05
  //  - NO material lower than D + screenGap above the glass
  {
    const topSlice = sliceZPolys(cs, zs + d.zTop - 0.15);
    // material at the hook tip: just above the chamfer (the top edge towards the screen is rounded away)
    const hookSlice = sliceZPolys(cs, zs + d.zChamfer + Math.min(0.03, (d.hookThickness - d.roundIn) / 2));
    const chamSlice = sliceZPolys(cs, zs + d.zChamfer + 0.05);
    const gapSlice = sliceZPolys(cs, zs + ref.D + p.screenGap - 0.04);
    const samples = [];
    // Explicit 4 corner diagonals first
    for (const phi of [45, 135, 225, 315]) {
      let bestI = 0, bestD = Infinity;
      for (let i = 0; i < walk.n; i++) {
        const dd = Math.abs(((walk.ang[i] - phi + 540) % 360) - 180);
        if (dd < bestD) { bestD = dd; bestI = i; }
      }
      samples.push({ p: walk.ccw[bestI], n: walk.vn[bestI], label: `corner ${phi}` });
    }
    // 48 uniformly spaced perimeter points all the way around
    for (let k = 0; k < 48; k++) {
      const s = walk.sampleAtArc((k / 48) * walk.total);
      samples.push({ p: s.p, n: s.n, label: `perim ${k}` });
    }
    let checked = 0, missHook = 0, overReach = 0, tooLow = 0;
    const dzTop = d.zTop - ref.D;
    for (const sm of samples) {
      const pIn = [sm.p[0] - (ref.inset + d.lipOverlap - 0.1) * sm.n[0], sm.p[1] - (ref.inset + d.lipOverlap - 0.1) * sm.n[1]];
      const pOut = [sm.p[0] - (ref.inset + d.lipOverlap + 0.05) * sm.n[0], sm.p[1] - (ref.inset + d.lipOverlap + 0.05) * sm.n[1]];
      const pGlass = [sm.p[0] - (ref.inset + 0.05) * sm.n[0], sm.p[1] - (ref.inset + 0.05) * sm.n[1]];
      const inSensor = p.sensorRelief && (inAnyFrontKeepout(pIn, ref.frontKeepouts, ref.W, ref.H, dzTop) || inAnyFrontKeepout(sm.p, ref.frontKeepouts, ref.W, ref.H, dzTop));
      // the Camera Control notch runs out through the screen edge: no hook there (checked with the openings)
      const inNotch = d.openings.some((o) => o.notch && Math.sign(sm.p[0]) === (o.face === 'left' ? -1 : 1) && Math.abs(sm.p[0]) > ref.W / 4
        && sm.p[1] > ref.H / 2 - o.b - 2.5 && sm.p[1] < ref.H / 2 - o.a + 2.5);
      if (!inSensor && !inNotch) {
        checked++;
        if (!pointInPolys(hookSlice, pIn)) missHook++;
      }
      if (pointInPolys(topSlice, pOut) || pointInPolys(chamSlice, pOut)) overReach++;
      if (pointInPolys(gapSlice, pGlass) || (d.lipOverlap > 0.1 && pointInPolys(gapSlice, pIn))) tooLow++;
    }
    ok(checked >= 40, `${tag}: checked ${checked} hook perimeter positions (need >= 40)`);
    ok(missHook === 0, `${tag}: hook missing material at depth lipOverlap-0.1 on ${missHook} positions`);
    ok(overReach === 0, `${tag}: hook reaches past lipOverlap+0.05 on ${overReach} positions`);
    ok(tooLow === 0, `${tag}: case dips below D + screenGap on ${tooLow} positions`);

    // Full-area glass clearance check below D + screenGap everywhere over the glass
    const glassCS = bodyPlanCS.offset(-ref.inset - 0.02, 'Round', 2, 16);
    const gapBand = glassCS.extrude(p.screenGap - 0.04).translate([0, 0, zs + ref.D + 0.02]);
    glassCS.delete();
    ok(probe(model, gapBand) < 0.01, `${tag}: material intrudes below D + screenGap over the glass`);

    // Sensor cones: zero material inside Apple's front keep-out cones when sensorRelief is on
    const infoS = buildInfo(model);
    if (p.sensorRelief) {
      for (let ki = 0; ki < ref.frontKeepouts.length; ki++) {
        const cone = sensorConeSolid(ref.frontKeepouts[ki], ref.W, ref.H, zs + ref.D, zs + d.zTop + 1);
        ok(probe(model, cone) < 0.01, `${tag}: material inside front sensor cone #${ki} or between it and the screen opening (a thin strip of lip there would hang in the air)`);
      }
      ok(infoS.warnings.some((w) => /sensor relief/i.test(w)), `${tag}: sensor relief hook-interruption warning missing`);
    } else {
      ok(infoS.warnings.some((w) => /sensor.*obstruct/i.test(w)), `${tag}: sensor obstructed warning missing when sensorRelief=false`);
    }
  }

  // Lip underside prints without supports: no flatter-than-45 degree downward faces ANYWHERE on the entire lip (all 360 deg).
  {
    const mesh = cs.getMesh(), np = mesh.numProp, vp = mesh.vertProperties, tv = mesh.triVerts;
    let bad = 0;
    const zLipMin = zs + ref.D - 0.05;
    for (let i = 0; i < tv.length; i += 3) {
      const A = tv[i] * np, B = tv[i + 1] * np, C = tv[i + 2] * np;
      const u = [vp[B] - vp[A], vp[B + 1] - vp[A + 1], vp[B + 2] - vp[A + 2]], w = [vp[C] - vp[A], vp[C + 1] - vp[A + 1], vp[C + 2] - vp[A + 2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...n) || 1;
      const cx = (vp[A] + vp[B] + vp[C]) / 3, cy = (vp[A + 1] + vp[B + 1] + vp[C + 1]) / 3, cz = (vp[A + 2] + vp[B + 2] + vp[C + 2]) / 3;
      // Check entire 360 deg inner lip chamfer & hook above zStart (excluding outer-wall side-pattern relief & button/port roofs)
      const onInnerLip = l > 1e-6 && cz > zLipMin && (p.sidePattern === 'none' || (Math.abs(cx) < W / 2 + c + 0.25 && Math.abs(cy) < H / 2 + c + 0.25));
      if (onInnerLip && n[2] / l < -Math.sin((p.hookAngle * Math.PI) / 180) - 0.0129) { bad++; if (process.env.DBG) console.log(cx, cy, cz, n.map((v2) => v2 / l)); }
    }
    ok(bad === 0, `${tag}: ${bad} unsupported overhang faces on the lip`);
  }

  // Engraved artwork: shallow grooves only, 0.6 mm of back left, every groove roof is a short bridge.
  if (p.backArt !== 'none' || p.artText || p.artText2) {
    // With a back pattern too, the reference has neither, and only the plates the pattern keeps clear of count
    // (each box grown by the margin, see placement): holes are cut everywhere else.
    const withPat = p.backPattern !== 'none';
    const plain = buildModel(wasm, { ...params, backArt: 'none', artText: '', artText2: '', ...(withPat ? { backPattern: 'none' } : {}) });
    const plates = [d.patterns.art.placement.picture, d.patterns.art.placement.text].filter(Boolean)
      .map((b) => CrossSection.square([b.x[1] - b.x[0] + 2 * (p.patternMargin - 0.1), b.y[1] - b.y[0] + 2 * (p.patternMargin - 0.1)], true).translate([-(b.x[0] + b.x[1]) / 2, (b.y[0] + b.y[1]) / 2]));
    const plateCS = CrossSection.union(plates);
    const at = (z) => { const q = plain.case.slice(z).subtract(cs.slice(z)); return withPat ? q.intersect(plateCS) : q; };
    const depth = Math.min(p.artDepth, d.back - 0.6);
    // what is engraved is the picture the info reports (and not a speck of it)
    const artArea = at(0.05).area(), claimed = d.patterns.art.areaMm2;
    ok(claimed > 50 && Math.abs(artArea - claimed) < 0.02 * claimed + 0.5, `${tag}: artwork is missing (${artArea.toFixed(1)} vs ${claimed} mm2)`);
    ok(at(depth + 0.02).area() < 0.01, `${tag}: artwork deeper than ${depth}`);
    ok(at(0.05).offset(-1.6, 'Round', 2, 16).area() < 0.01, `${tag}: artwork groove wider than 3.2 mm (unsupported roof)`);
    if (!withPat) ok(cs.genus() === plain.case.genus() && cs.decompose().length === plain.case.decompose().length, `${tag}: artwork changes the topology`);
    // the reported placement (seen from the back: x = -model x) is where the grooves are, and the room adds up
    const pl = d.patterns.art.placement, eb = at(0.05).bounds();
    const boxes = [pl.picture, pl.text].filter(Boolean);
    const u = { x: [Math.min(...boxes.map((b) => b.x[0])), Math.max(...boxes.map((b) => b.x[1]))], y: [Math.min(...boxes.map((b) => b.y[0])), Math.max(...boxes.map((b) => b.y[1]))] };
    const g = { x: [-eb.max[0], -eb.min[0]], y: [eb.min[1], eb.max[1]] };
    // grooves are the outlines grown by half a line; clipping at the edge margin only shrinks them (to the free
    // area's box); on the camera side a clipped picture can still run past the camera's lowest point beside it
    const fr = pl.free, cl = { x: [Math.max(u.x[0], fr.x[0]), Math.min(u.x[1], fr.x[1])], y: [Math.max(u.y[0], fr.y[0]), u.y[1]] };
    const near = (a, b) => Math.abs(a - b) < 1;
    ok(g.x[0] >= u.x[0] - 1 && g.x[1] <= u.x[1] + 1 && g.y[0] >= u.y[0] - 1 && g.y[1] <= u.y[1] + 1 && (d.patterns.art.cutOffPercent > 2 || (near(g.x[0], cl.x[0]) && near(g.x[1], cl.x[1]) && near(g.y[0], cl.y[0]) && (u.y[1] > fr.y[1] || near(g.y[1], u.y[1])))),
      `${tag}: art placement box ${JSON.stringify(u)} vs grooves ${JSON.stringify(g)}`);
    ok(Math.abs(d.patterns.art.cutOffPercent - 2) < 0.1 || (d.patterns.art.cutOffPercent > 2) === d.patterns.warnings.some((w) => /cut off/.test(w)), `${tag}: cutOffPercent ${d.patterns.art.cutOffPercent} and the cut-off warning disagree`);
    ok(Math.abs(pl.room.left - (u.x[0] - pl.free.x[0])) < 0.02 && Math.abs(pl.room.below - (u.y[0] - pl.free.y[0])) < 0.02 && (!pl.text || Math.abs((pl.text.x[0] + pl.text.x[1]) / 2 - pl.anchor[0]) < 0.02), `${tag}: art room / text centring`);
    ok(buildInfo(model).patterns.art?.placement && !('map' in buildInfo(model).patterns.art), `${tag}: art placement missing from the info`);
    plain.case.delete(); plain.phone.delete(); plain.phoneBody.delete(); plain.ring?.delete();
    if (withPat) {
      // no hole of the back pattern on the plates under the picture and the text
      const ref2 = buildModel(wasm, { ...params, backPattern: 'none' });
      const zMid = cs.boundingBox().min[2] + d.back / 2;
      const holesOnPlates = ref2.case.slice(zMid).subtract(cs.slice(zMid)).intersect(plateCS).area();
      ok(holesOnPlates < 0.01, `${tag}: back pattern holes on the picture/text plates (${holesOnPlates.toFixed(2)} mm2)`);
      ok(d.patterns.back.cells > 0, `${tag}: no back pattern next to the picture`);
      ref2.case.delete(); ref2.phone.delete(); ref2.phoneBody.delete(); ref2.ring?.delete();
    }
    plates.forEach((q) => q.delete()); plateCS.delete();
  }

  // Camera + flash + rear mic: completely open through the back plate on BOTH phones.
  const cam = ph.camera;
  const camCx = cam.x0 + cam.w / 2 - W / 2, camCy = H / 2 - (cam.y0 + cam.h / 2);
  const camPrism = rrectPrism(camCx, camCy, cam.w, cam.h, cam.cornerRadius, zs - (c + d.back) - 2, zs + 0.1);
  ok(probe(model, camPrism) < 0.01, `${tag}: camera opening blocked`);
  // Flash (cone on XR, cylinder on 12 mini)
  {
    const fl = ref.flash;
    const flX = fl.x - ref.W / 2, flY = ref.H / 2 - fl.y;
    if (fl.coneDeg) {
      const zBot = 0, zTopF = zs;
      const g = Math.tan(((fl.coneDeg / 2) * Math.PI) / 180) * (zTopF - zBot);
      const topCS = CrossSection.circle(fl.diameter / 2, 48);
      const botCS = CrossSection.circle(fl.diameter / 2 + g, 48);
      const topC = topCS.extrude(0.02).translate([flX, flY, zTopF - 0.02]);
      const botC = botCS.extrude(0.02).translate([flX, flY, zBot]);
      topCS.delete(); botCS.delete();
      const cone = Manifold.hull([topC, botC]);
      topC.delete(); botC.delete();
      ok(probe(model, cone) < 0.01, `${tag}: flash cone blocked`);
    } else {
      const flCyl = rrectPrism(flX, flY, fl.diameter, fl.diameter, fl.diameter / 2, -1, zs + 0.1);
      ok(probe(model, flCyl) < 0.01, `${tag}: flash opening blocked`);
    }
    // Rear microphone
    const mc = ref.mic;
    const mcCyl = rrectPrism(mc.x - ref.W / 2, ref.H / 2 - mc.y, mc.diameter, mc.diameter, mc.diameter / 2, -1, zs + 0.1);
    ok(probe(model, mcCyl) < 0.01, `${tag}: rear mic opening blocked`);
  }
  // Material right next to the camera hole remains (not a missing back).
  ok(probe(model, box(-W / 2 + 4, -W / 2 + 24, -H / 2 + 20, -H / 2 + 40, zs - c - d.back + 0.1, zs - c - 0.1)) > 100, `${tag}: back plate missing`);

  // Buttons.
  const cover = p.buttons === 'cover';
  for (const b of ph.buttons) {
    const sgn = b.side === 'left' ? -1 : 1;
    const y0 = H / 2 - b.y1, y1 = H / 2 - b.y0;
    const z0 = zs + b.zCenter - b.zSize / 2, z1 = zs + b.zCenter + b.zSize / 2;
    const edge = sgn * W / 2;
    const ex = (a, bb2) => (sgn < 0 ? [edge - bb2, edge - a] : [edge + a, edge + bb2]);
    const covered = cover && !isAlwaysOpen(b);
    const [xa, xb] = ex(-0.2, b.protrusion);
    const sh = 0.15; // slot ends are rounded: probe the button body without its corners
    ok(probe(model, box(xa, xb, y0 + sh, y1 - sh, z0 + sh, z1 - sh)) < 0.01, `${tag}: button ${b.name} volume blocked`);
    const reach = d.sideOut + p.bumper + 0.5;
    const [fa, fb] = ex(b.protrusion, reach);
    const through = probe(model, box(fa, fb, y0 + sh, y1 - sh, z0 + sh, z1 - sh));
    if (covered) {
      ok(through > 5, `${tag}: button ${b.name} should be covered (${through.toFixed(1)})`);
      const [ma, mb] = ex(d.sideOut - 0.3, d.sideOut + 0.3);
      ok(probe(model, box(ma, mb, y0 + 1, y1 - 1, z0 + 0.3, z1 - 0.3)) > 0.2, `${tag}: cover membrane of ${b.name} missing`);
      // The inside of the cover rests buttonGap above the button: air below it, solid case right above it.
      const gapTop = Math.min(b.protrusion + p.buttonGap, d.sideOut - 0.5);
      if (gapTop - b.protrusion > 0.04) { const [ga, gb] = ex(b.protrusion + 0.01, gapTop - 0.02); ok(probe(model, box(ga, gb, y0 + sh, y1 - sh, z0 + sh, z1 - sh)) < 0.01, `${tag}: no air left over ${b.name}`); }
      const [sa, sb] = ex(gapTop + 0.03, gapTop + 0.25), slab = (y1 - y0 - 2 * sh) * (z1 - z0 - 2 * sh) * 0.22;
      ok(probe(model, box(sa, sb, y0 + sh, y1 - sh, z0 + sh, z1 - sh)) > 0.98 * slab, `${tag}: cover over ${b.name} is not resting on it (air deeper than ${p.buttonGap} mm)`);
    } else if (!d.openings.some((o) => o.kind === 'keepout' && o.name === b.name && o.posts.length)) { // print posts: checked with the keepouts
      ok(through < 0.01, `${tag}: button ${b.name} cutout is not open (${through.toFixed(2)} mm3)`);
    }
  }
  // Top edge: nothing to open, wall present.
  ok(probe(model, box(-10, 10, H / 2 + c + 0.3, H / 2 + c + d.wall - 0.3, zs + D / 2 - 1, zs + D / 2 + 1)) > 10, `${tag}: top wall missing`);

  // Ring/silent switch opening: switchMargin past the switch (less only where it would come within 1 mm of the next
  // button opening or 0.4 mm of the back face / glass plane), open right through the wall, solid beyond it.
  for (const sw of ph.buttons.filter((b) => b.alwaysOpen === 'switch')) {
    const sc = d.openings.find((o) => o.kind === 'switch' && o.name === sw.name), m = p.switchMargin, sgn = sw.side === 'left' ? -1 : 1;
    const nb = ph.buttons.filter((b) => b.side === sw.side && b !== sw && b.y0 >= sw.y1).sort((a, b) => a.y0 - b.y0)[0];
    const nbEdge = nb ? nb.y0 - (cover ? 0.3 : p.buttonMargin) : Infinity;
    const expY1 = Math.min(sw.y1 + m, nbEdge - 1.0), expY0 = sw.y0 - m;
    const expZ0 = Math.max(sw.zCenter - sw.zSize / 2 - m, 0.4), expZ1 = Math.min(sw.zCenter + sw.zSize / 2 + m, D - 0.4);
    ok(sc && Math.abs(sc.y0 - expY0) < 1e-6 && Math.abs(sc.y1 - expY1) < 1e-6 && Math.abs(sc.z0 - expZ0) < 1e-6 && Math.abs(sc.z1 - expZ1) < 1e-6, `${tag}: switch opening extent (${sc && [sc.y0, sc.y1, sc.z0, sc.z1].map((v) => v.toFixed(2))})`);
    ok(!!sc && sc.clamped === (expY1 < sw.y1 + m - 1e-9 || expZ0 > sw.zCenter - sw.zSize / 2 - m + 1e-9 || expZ1 < sw.zCenter + sw.zSize / 2 + m - 1e-9), `${tag}: switch opening clamped flag`);
    const edge = sgn * W / 2, reach = d.sideOut + p.bumper + 0.5;
    const [xa, xb] = sgn < 0 ? [edge - reach, edge + 0.1] : [edge - 0.1, edge + reach];
    const rr = Math.min(1.0, (expY1 - expY0) / 2, (expZ1 - expZ0) / 2) + 0.05; // rounded slot ends: stay inside
    ok(probe(model, box(xa, xb, H / 2 - expY1 + rr, H / 2 - expY0 - rr, zs + expZ0 + 0.05, zs + expZ1 - 0.05)) < 0.01, `${tag}: switch opening blocked`);
    const zm = zs + (expZ0 + expZ1) / 2;
    ok(probe(model, box(xa, xb, H / 2 - expY0 - 0.3, H / 2 - expY0 - 0.05, zm - 0.2, zm + 0.2)) < 0.01, `${tag}: switch opening shorter than switchMargin (top end)`);
    if (nb) ok(probe(model, box(xa, xb, H / 2 - (nbEdge - 0.15), H / 2 - (expY1 + 0.15), zs + expZ0 + 0.3, zs + expZ1 - 0.3)) > 0.05, `${tag}: no wall left between the switch opening and ${nb.name}`);
  }

  // The openings list covers every button and bottom feature exactly once, on the face the data puts it on.
  {
    const seen = d.openings.flatMap((o) => (o.names || [o.name]).map((n) => `${o.face}:${n}`)).sort();
    const want = [...ph.buttons.map((q) => `${q.side}:${q.name}`), ...ph.bottom.map((q) => `bottom:${q.name}`)].sort();
    ok(JSON.stringify(seen) === JSON.stringify(want), `${tag}: openings list (${seen.join(', ')})`);
  }

  // Always-open keepouts (Camera Control): the full keepout (length x height, clamped 0.4 mm inside the faces) is open
  // right through the wall, whatever the buttons mode.
  for (const b of ph.buttons.filter((q) => q.alwaysOpen === 'keepout')) {
    const k = d.openings.find((q) => q.kind === 'keepout' && q.name === b.name), sgn = b.side === 'left' ? -1 : 1, yc = (b.y0 + b.y1) / 2;
    // controlMargin grows it all round (no neighbour within reach on the 17 Pro Max: the side button ends 39 mm before)
    const m = p.controlMargin || 0;
    const expZ0 = Math.max(b.zCenter - b.keepout.height / 2 - m, 0.4), expZ1 = p.controlOpening !== 'notch' ? Math.min(b.zCenter + b.keepout.height / 2 + m, D - 0.4) : d.zTop; // notch: open through the screen edge
    ok(k && Math.abs(k.y0 - (yc - b.keepout.length / 2 - m)) < 1e-9 && Math.abs(k.y1 - (yc + b.keepout.length / 2 + m)) < 1e-9 && Math.abs(k.z0 - expZ0) < 1e-9 && Math.abs(k.z1 - expZ1) < 1e-9, `${tag}: ${b.name} keepout extent`);
    if (!k) continue;
    const edge = sgn * W / 2, reach = d.sideOut + p.bumper + 0.5, rr = Math.min(k.r, (k.z1 - k.z0) / 2) + 0.05;
    const [xa, xb] = sgn < 0 ? [edge - reach, edge + 0.1] : [edge - 0.1, edge + reach];
    // open between the print posts of a closed window (all of it without posts); the posts stand across the wall
    const gaps = [], posts = k.posts || [];
    let ga = k.y0;
    for (const [pa, pb] of posts) { gaps.push([ga, pa]); ga = pb; }
    gaps.push([ga, k.y1]);
    ok(posts.length === (p.controlOpening === 'window' ? Math.round(p.controlPosts) : 0), `${tag}: ${b.name} ${posts.length} print posts`);
    if (posts.length) ok(Math.abs(Math.max(...gaps.map(([a, c]) => c - a)) - k.span) < 0.01 && (k.span <= 8 || p.controlPosts < 3), `${tag}: ${b.name} spans up to ${k.span} mm between posts`);
    gaps.forEach(([ga2, gb], i) => {
      const ea = i === 0 ? rr : 0.05, eb = i === gaps.length - 1 ? rr : 0.05;
      ok(probe(model, box(xa, xb, H / 2 - gb + eb, H / 2 - ga2 - ea, zs + k.z0 + 0.05, zs + k.z1 - 0.05)) < 0.01, `${tag}: ${b.name} keepout blocked (span ${i + 1})`);
    });
    for (const [pa, pb] of posts) {
      const [wa, wb] = sgn < 0 ? [-W / 2 - d.sideOut + 0.1, -W / 2 - d.c - 0.1] : [W / 2 + d.c + 0.1, W / 2 + d.sideOut - 0.1];
      const vol = probe(model, box(wa, wb, H / 2 - pb + 0.1, H / 2 - pa - 0.1, zs + k.z0 + 0.1, zs + k.z1 - 0.1));
      ok(vol > 0.9 * (wb - wa) * (pb - pa - 0.2) * (k.z1 - k.z0 - 0.2), `${tag}: ${b.name} print post at ${pa.toFixed(1)} is solid (${vol.toFixed(2)} mm3)`);
    }
    const end0 = posts.length ? posts[0][0] : k.y1, end1 = posts.length ? posts[posts.length - 1][1] : k.y0;
    ok(probe(model, box(xa, xb, H / 2 - end0 + 0.05, H / 2 - k.y0 - 0.05, zs + (k.z0 + k.z1) / 2 - 0.2, zs + (k.z0 + k.z1) / 2 + 0.2)) < 0.01
      && probe(model, box(xa, xb, H / 2 - k.y1 + 0.05, H / 2 - end1 - 0.05, zs + (k.z0 + k.z1) / 2 - 0.2, zs + (k.z0 + k.z1) / 2 + 0.2)) < 0.01, `${tag}: ${b.name} keepout shorter than ${b.keepout.length}`);
    if (k.notch) { // nothing bridges it: the hook over the glass is gone along the notch too
      const [ha, hb] = sgn < 0 ? [edge - 0.1, edge + (p.lipOverlap || 0) + 0.3] : [edge - (p.lipOverlap || 0) - 0.3, edge + 0.1];
      ok(probe(model, box(ha, hb, H / 2 - k.y1 + 0.05, H / 2 - k.y0 - 0.05, zs + D + 0.05, zs + d.zTop + 0.5)) < 0.01, `${tag}: ${b.name} notch bridged by the hook`);
    }
  }

  // Click zones (hotspots.js): one per side control, in its own settings group, on its face and covering the control
  // as Apple draws it; one per bottom opening; the plain dots on the sides stay off every opening.
  {
    const hs = hotspots(model.dims), e = 1e-9;
    for (const b of ph.buttons) {
      const want = b.alwaysOpen === 'switch' ? 'Silent switch' : b.alwaysOpen === 'keepout' ? 'Camera Control' : 'Side buttons';
      const hit = hs.find((q) => q.zone && q.zone.face === b.side && q.group === want && q.zone.u0 <= H / 2 - b.y1 + e && q.zone.u1 >= H / 2 - b.y0 - e
        && q.zone.v0 <= zs + b.zCenter - b.zSize / 2 + e && q.zone.v1 >= zs + b.zCenter + b.zSize / 2 - e);
      ok(!!hit, `${tag}: no ${want} click zone over ${b.name}`);
    }
    for (const o of d.openings.filter((q) => q.face === 'bottom')) {
      ok(hs.some((q) => q.zone?.face === 'bottom' && q.group === 'Bottom opening' && Math.abs(q.zone.u0 - (o.a - W / 2)) < e && Math.abs(q.zone.u1 - (o.b - W / 2)) < e), `${tag}: no click zone over the bottom ${o.name}`);
    }
    // corner bumpers: a band on each corner, centred on the diagonal, as wide as the coverage asks (full weight over it)
    const cz = hs.filter((q) => q.group === 'Corner bumpers' && q.zone?.face === 'path');
    ok(cz.length === 4, `${tag}: ${cz.length} corner bumper zones instead of 4`);
    for (const q of cz) {
      const full = q.zone.pts.filter((t) => t[4] > 0.999), ang = full.map(([, , nx, ny]) => (Math.atan2(Math.abs(ny), Math.abs(nx)) * 180) / Math.PI);
      ok(full.length >= 1 && Math.abs(Math.min(...ang) - (45 - p.bumperAngle / 2)) < 6 && Math.abs(Math.max(...ang) - (45 + p.bumperAngle / 2)) < 6 && Math.sign(q.zone.pts[0][0]) === Math.sign(q.at[0]) && Math.sign(q.zone.pts[0][1]) === Math.sign(q.at[1]),
        `${tag}: ${q.label} zone covers ${Math.min(...ang).toFixed(0)}..${Math.max(...ang).toFixed(0)} deg, expected ${45 - p.bumperAngle / 2}..${45 + p.bumperAngle / 2}`);
    }
    // no dots left: every part is a zone, and every settings group of the card is reachable from one
    ok(hs.every((q) => q.zone), `${tag}: spots without a zone: ${hs.filter((q) => !q.zone).map((q) => q.label).join(', ')}`);
    const reach = new Set(hs.flatMap((q) => q.groups || [q.group]));
    ok(['Corner bumpers', 'Side buttons', 'Bottom opening', 'Camera', 'Back pattern', 'Back picture and text (engraved)', 'Side pattern', 'Fit and walls', 'Screen lip'].every((g) => reach.has(g)), `${tag}: groups without a zone (${[...reach].join(', ')})`);
  }

  // Camera plateau (17 Pro Max): the case keeps the clearance around the plateau and leaves its pocket empty.
  if (ph.plateau) {
    const h = ph.plateau.height, big = 1000;
    const band = Manifold.cube([big, big, big]).translate([-big / 2, H / 2 - ph.plateau.bottom, -big / 2]);
    const plat = body.translate([0, 0, -h]).intersect(band);
    const pg = csFit.minGap(plat, c + 1);
    ok(pg >= c - 0.02, `${tag}: camera plateau gap ${pg.toFixed(4)} < clearance ${c}`);
    ok(probe(model, box(-10, 10, H / 2 - ph.plateau.bottom + 0.1, H / 2 - ph.plateau.bottom + 3, zs - h + 0.05, zs - 0.05)) < 0.01, `${tag}: camera plateau pocket filled`);
    band.delete(); plat.delete();
    // Below the plateau band the wall widens smoothly (no step on the long sides): the outer edge just above the
    // bed, sampled every 0.5 mm along y, never jumps by more than a few tenths.
    if (p.sidePattern === 'none') {
      const z0 = cs.boundingBox().min[2], yEdge = H / 2 - ph.plateau.bottom - c - p.wall;
      for (const dz of [0.3, 1.5]) {
        const sl = cs.slice(z0 + dz);
        let prev = null, worstJump = 0;
        for (let y = yEdge + 4; y >= yEdge - 22; y -= 0.5) {
          const st = sl.intersect(CrossSection.square([300, 0.1], true).translate([0, y]));
          const b = st.bounds(), wNow = b.max[0] - b.min[0];
          if (prev !== null) worstJump = Math.max(worstJump, Math.abs(wNow - prev));
          prev = wNow;
          st.delete();
        }
        sl.delete();
        ok(worstJump < 0.4, `${tag}: step in the wall below the camera plateau (${worstJump.toFixed(2)} mm over 0.5 mm at ${dz} mm above the bed)`);
      }
    }
  }

  // Bottom: Lightning / USB-C keepout (stadium) and speaker/mic slots, open everywhere except where the posts beside the
  // port stand (those are checked on their own below).
  const yA = -H / 2 - d.sideOut - 0.5, yB = -H / 2 + 0.2;
  const posts = d.portPillars ? d.portPillars.posts : [];
  const freeX = (x0, x1) => {
    let iv = [[x0, x1]];
    for (const [p0, p1] of posts) iv = iv.flatMap(([a, b]) => (p1 <= a || p0 >= b ? [[a, b]] : [[a, p0 - 0.05], [p1 + 0.05, b]].filter(([u, v]) => v - u > 0.05)));
    return iv;
  };
  const probeFree = (x0, x1, z0, z1) => freeX(x0, x1).reduce((sum, [a, b]) => sum + probe(model, box(a, b, yA, yB, z0, z1)), 0);
  for (const b of ph.bottom) {
    if (isPort(b)) {
      const R = b.cornerRadius;
      const x = b.xCenter - W / 2;
      const a = probeFree(x - (b.width / 2 - R), x + (b.width / 2 - R), zs + b.zCenter - b.height / 2, zs + b.zCenter + b.height / 2);
      const bar = probeFree(x - b.width / 2, x + b.width / 2, zs + b.zCenter - 1, zs + b.zCenter + 1);
      ok(a < 0.01 && bar < 0.01, `${tag}: ${b.name} keepout blocked (${a.toFixed(2)}, ${bar.toFixed(2)})`);
    } else if (p.grille === 'holes' && b.holes) {
      // One opening per hole (round top, so no long bridge), solid posts between neighbouring holes.
      const zc = zs + b.zCenter, hr = b.holeDia / 2 - 0.05;
      for (const x of b.holes) { const v2 = probeFree(x - W / 2 - hr, x - W / 2 + hr, zc - hr, zc + hr); ok(v2 < 0.01, `${tag}: ${b.name} hole at ${x} blocked (${v2.toFixed(2)})`); }
      const xs = [...b.holes].sort((u, v) => u - v);
      for (let i = 1; i < xs.length; i++) {
        const xm = (xs[i - 1] + xs[i]) / 2 - W / 2;
        ok(probe(model, box(xm - 0.15, xm + 0.15, -H / 2 - d.sideOut + 0.2, -H / 2 - c - 0.2, zc - 0.5, zc + 0.5)) > 0.95 * 0.3 * (d.wall - 0.4) * 1.0, `${tag}: ${b.name} no post between holes ${xs[i - 1]} and ${xs[i]}`);
      }
      const row = model.dims.grille.rows.find((r) => r.name === b.name);
      ok(row && row.style === 'holes' && row.opening[0] < 2.1, `${tag}: ${b.name} should be bridged hole by hole`);
    } else {
      const v2 = probeFree(b.x0 - W / 2, b.x1 - W / 2, zs + b.zCenter - b.height / 2, zs + b.zCenter + b.height / 2);
      ok(v2 < 0.01, `${tag}: ${b.name} slot blocked (${v2.toFixed(2)})`);
    }
  }
  // Bottom wall exists away from the ports (left of the slots).
  ok(probe(model, box(-W / 2 + 10, -W / 2 + 13, -H / 2 - d.sideOut + 0.3, -H / 2 - c - 0.2, zs + D / 2 - 1, zs + D / 2 + 1)) > 1, `${tag}: bottom wall missing`);

  // Camera: protected -> the highest camera point sits at least cameraRecess above the case's lowest z.
  {
    const camLow = zs - d.camTop;
    ok(Math.abs(camLow - d.cameraRecessed) < 1e-9, `${tag}: camera recess bookkeeping`);
    const ghostLow = model.phone.boundingBox().min[2];
    const infoC = buildInfo(model);
    if (p.protectCamera) {
      ok(camLow >= p.cameraRecess - 1e-6, `${tag}: camera recess ${camLow.toFixed(2)} < ${p.cameraRecess}`);
      ok(ghostLow >= p.cameraRecess - 1e-6 + (d.camTop - ph.camera.protrusion) - 1e-6 || ghostLow >= p.cameraRecess - 1e-6, `${tag}: phone camera plateau below the case bottom`);
      ok(infoC.camera.protected && infoC.camera.sticksOutMm === 0 && /recessed/.test(infoC.camera.summary), `${tag}: info says camera protected`);
      ok(d.back >= p.back - 1e-9 && Math.abs(infoC.back.effective - round2(d.back)) < 1e-9, `${tag}: effective back in info`);
    } else if (camLow < 0 && !d.ringActive) {
      ok(infoC.camera.sticksOutMm > 0 && /sticks out/.test(infoC.camera.summary) && infoC.warnings.some((w) => /sticks out/.test(w)), `${tag}: info should report the camera sticking out`);
    }
    // No supports: the bottom is one flat face at z = 0 (no other downward horizontal faces below the cavity floor, except relief ceilings).
    const mesh = cs.getMesh(), np = mesh.numProp, vp = mesh.vertProperties, tv = mesh.triVerts;
    let badFace = 0;
    for (let i = 0; i < tv.length; i += 3) {
      const A = tv[i] * np, B = tv[i + 1] * np, C = tv[i + 2] * np;
      const u = [vp[B] - vp[A], vp[B + 1] - vp[A + 1], vp[B + 2] - vp[A + 2]], w = [vp[C] - vp[A], vp[C + 1] - vp[A + 1], vp[C + 2] - vp[A + 2]];
      const nz = (u[0] * w[1] - u[1] * w[0]) / (Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) || 1);
      const zA = vp[A + 2], zB = vp[B + 2], zC = vp[C + 2];
      const area2 = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
      if (nz < -0.999 && zA > 1e-6 && zA < zs - 0.01 && Math.abs(zA - zB) < 1e-6 && Math.abs(zA - zC) < 1e-6 && area2 > 30) badFace++;
    }
    ok(p.backPatternMode === 'relief' && p.backPattern !== 'none' ? true : badFace === 0, `${tag}: ${badFace} downward horizontal faces above the bed in the back (not a single flat bottom)`);
  }

  // Corner bumpers: built from independent mesh slice oracle (phoneBody.slice & case.slice, no geometry.js outline helpers).
  if (p.bumper > 0) {
    const tp = Math.min(9, 3 + 2 * p.bumper);
    // Find vertex on the top-right corner of the sliced phoneBody mesh where outward normal faces 45 deg.
    let i0 = 0, bestD = Infinity;
    for (let i = 0; i < walk.n; i++) {
      const dd = Math.abs(((walk.ang[i] - 45 + 540) % 360) - 180);
      if (dd < bestD) { bestD = dd; i0 = i; }
    }
    const arcV = new Array(walk.n);
    arcV[i0] = 0;
    for (let k = 1; k < walk.n; k++) {
      const i = (i0 + k) % walk.n, prev = (i0 + k - 1) % walk.n;
      arcV[i] = arcV[prev] + walk.seg[prev];
    }
    for (let i = 0; i < walk.n; i++) if (arcV[i] > walk.total / 2) arcV[i] -= walk.total;
    const near = [...Array(walk.n).keys()].filter((i) => Math.abs(arcV[i]) <= walk.total / 4).sort((a, b) => arcV[a] - arcV[b]);
    const atV = (dv, off) => {
      let k = 0;
      while (k < near.length - 2 && arcV[near[k + 1]] < dv) k++;
      const a = near[k], b = near[k + 1];
      const f = (dv - arcV[a]) / ((arcV[b] - arcV[a]) || 1);
      const px = walk.ccw[a][0] + f * (walk.ccw[b][0] - walk.ccw[a][0]);
      const py = walk.ccw[a][1] + f * (walk.ccw[b][1] - walk.ccw[a][1]);
      const nx = walk.vn[a][0] + f * (walk.vn[b][0] - walk.vn[a][0]);
      const ny = walk.vn[a][1] + f * (walk.vn[b][1] - walk.vn[a][1]);
      const nl = Math.hypot(nx, ny) || 1;
      return [px + off * (nx / nl), py + off * (ny / nl)];
    };
    const k0 = near.indexOf(i0);
    const vAt = (deg) => {
      const dir = deg >= 0 ? 1 : -1;
      let prevK = k0, prevA = ((walk.ang[near[k0]] - 45 + 540) % 360) - 180;
      for (let k = k0 + dir; k >= 0 && k < near.length; k += dir) {
        const curA = ((walk.ang[near[k]] - 45 + 540) % 360) - 180;
        // Stop at the corner-to-straight-edge junction (never step down the straight side wall)
        if (Math.abs(curA) >= 45 - 1e-3) return arcV[near[prevK]];
        if ((dir > 0 && curA >= deg - 1e-4) || (dir < 0 && curA <= deg + 1e-4)) {
          const da = curA - prevA;
          const f = Math.abs(da) > 1e-9 ? Math.max(0, Math.min(1, (deg - prevA) / da)) : 1;
          return arcV[near[prevK]] + f * (arcV[near[k]] - arcV[near[prevK]]);
        }
        prevK = k; prevA = curA;
      }
      return arcV[near[prevK]];
    };
    const zMid = zs + ref.widestZ;
    const midPolys = sliceZPolys(cs, zMid);
    const pr = (xy) => pointInPolys(midPolys, xy);
    const bumpOff = d.sideOut + p.bumper - 0.15;
    ok(pr(atV(0, bumpOff)), `${tag}: bumper material missing on the diagonal`);
    const half = p.bumperAngle / 2;
    const vEnd = [vAt(-half), vAt(half)];
    const sharp = p.bumperEdge === 'sharp';
    const cotA = sharp ? 1 / Math.tan((p.bumperEdgeAngle * Math.PI) / 180) : 0;
    const far = sharp ? p.bumper * cotA + 0.8 : tp + 1.5;
    ok(!pr(atV(vEnd[1] + far, d.sideOut + 0.15)), `${tag}: bumper reaches too far (angle ${p.bumperAngle})`);
    if (p.bumperAngle < 90 || sharp) ok(!pr(atV(vEnd[0] - far, d.sideOut + 0.15)), `${tag}: bumper reaches too far on the other side`);
    if (sharp) {
      const need = p.bumper - 0.15;
      for (const sg of [1, -1]) {
        const ph0 = (vv) => (sg > 0 ? vEnd[1] + vv : vEnd[0] - vv);
        ok(pr(atV(ph0(-0.3), d.sideOut + need)), `${tag}: sharp end loses thickness inside the sweep (${sg})`);
        const run = p.bumper * cotA + 0.8;
        ok(!pr(atV(ph0(run), d.sideOut + 0.15)), `${tag}: sharp end too long (${sg}), wall + 0.15 still covered ${run.toFixed(2)} mm past the sweep`);
        if (p.bumper >= 2 && p.bumperEdgeAngle >= 80) ok(!pr(atV(ph0(run), d.sideOut + 0.15)) && !pr(atV(ph0(2.2), d.sideOut + 0.5)), `${tag}: end not sharp (${sg})`);
      }
      ok(model.dims.bumper.style === (p.bumperStyle === 'hollow' && !/fallback/.test(name) ? 'hollow' : 'solid'), `${tag}: bumper style ${model.dims.bumper.style}`);
    }
    const [t0v, t1v, t2v] = [0.2, 0.5, 0.8].map((f) => vEnd[1] + f * tp);
    const thick = (tv2) => { let lo2 = 0; for (let k = 0.2; k <= p.bumper + 0.01; k += 0.2) if (pr(atV(tv2, d.sideOut + k - 0.1))) lo2 = k; return lo2; };
    const th = [thick(t0v), thick(t1v), thick(t2v)];
    if (!sharp) {
      ok(th[0] >= th[1] - 1e-9 && th[1] >= th[2] - 1e-9, `${tag}: taper not monotonic (${th.join(', ')})`);
      ok(th[0] - th[2] <= p.bumper * 0.95 || p.bumper < 0.5, `${tag}: taper too abrupt (${th.join(', ')})`);
    }
    // Hollow pockets: independent diagonal ray on sliced case mesh at z = zm
    const bi = model.dims.bumper;
    const info2 = buildInfo(model);
    if (p.bumperStyle === 'hollow') {
      const wantHollow = !/fallback/.test(name);
      ok((bi.style === 'hollow') === wantHollow, `${tag}: hollow style ${bi.style}, expected ${wantHollow ? 'hollow' : 'solid fallback'}`);
      if (!wantHollow) ok(info2.warnings.some((w) => /Hollow bumpers need|too small for a hollow/.test(w)) && bi.pocketVolume === 0, `${tag}: fallback warning missing`);
      else {
        const solidModel = buildModel(wasm, { ...params, bumperStyle: 'solid' });
        const dv = solidModel.case.volume() - cs.volume();
        const sg = solidModel.case.genus(), hg = cs.genus();
        ok(Math.abs(dv - bi.pocketVolume) < 0.005 * bi.pocketVolume + 0.5 && bi.pocketVolume > 20, `${tag}: pocket volume ${bi.pocketVolume.toFixed(1)} vs volume removed ${dv.toFixed(1)}`);
        const nHollow = bi.hollowCorners;
        const wantCorners = /top corners solid/.test(name) && model.dims.ringActive ? 2 : 4;
        ok(nHollow === wantCorners, `${tag}: ${nHollow} hollow corners, expected ${wantCorners}`);
        if (nHollow < 4) ok(info2.bumpers.hollowCorners === nHollow && info2.warnings.some((w) => /of 4 corner bumpers built solid/.test(w)), `${tag}: solid corners not reported`);
        ok(sg - hg === nHollow, `${tag}: expected ${nHollow} enclosed voids (genus ${sg} -> ${hg})`);
        ok(cs.status().value === 0, `${tag}: hollow valid manifold`);
        const solidModel2 = buildModel(wasm, { ...params, bumperStyle: 'solid' });
        solidModel.case.delete(); solidModel.phone.delete(); solidModel.phoneBody.delete(); solidModel.ring?.delete();
        if (bi.notes.length) ok(bi.notes.every((n) => info2.warnings.includes(n)), `${tag}: hollow bumper notes missing from info.warnings`);
        // Probe along the 45 deg diagonal outward from the actual phoneBody corner point at z = zm
        // (the top-right corner: skipped when it is one of the corners left solid)
        const zm = zs + ref.widestZ;
        if (nHollow === 4) {
        const zmPolys = sliceZPolys(cs, zm);
        const pDiag = atV(0, 0);
        const onDiag = (dist) => [pDiag[0] + dist * Math.SQRT1_2, pDiag[1] + dist * Math.SQRT1_2];
        const sIn = c + p.bumperShell;
        const sOut = c + d.wall + p.bumper - p.bumperShell;
        ok(pointInPolys(zmPolys, onDiag(sIn - 0.2)), `${tag}: no inner shell`);
        ok(!pointInPolys(zmPolys, onDiag(sIn + 0.15)), `${tag}: pocket missing`);
        ok(!pointInPolys(zmPolys, onDiag(sOut - 0.15)), `${tag}: pocket missing near the outside`);
        ok(pointInPolys(zmPolys, onDiag(sOut + 0.2)) && pointInPolys(zmPolys, onDiag(sOut + p.bumperShell - 0.2)), `${tag}: no outer shell`);
        ok(!pointInPolys(zmPolys, onDiag(sOut + p.bumperShell + 0.15)), `${tag}: outside surface too far`);
        }
        // the chamber is a real cushion: in the middle of every corner most of the bumper is air, over most of the height,
        // and nowhere does it come closer than the shell to the outside or to the cavity (void grown by the shell stays inside)
        // (specks below 0.01 mm3 are rounding between the two separate builds, not chambers)
        const rawVoid = solidModel2.case.subtract(cs);
        const parts = rawVoid.decompose().filter((q) => q.volume() > 0.01);
        const voidM = Manifold.union(parts);
        rawVoid.delete();
        ok(parts.length === nHollow, `${tag}: ${parts.length} air chambers instead of ${nHollow}`);
        if (nHollow === 2) ok(parts.every((q) => { const b = q.boundingBox(); return b.max[1] < 0; }), `${tag}: the solid corners should be the top two, next to the ring`);
        const vb = voidM.boundingBox(), caseH = zs + d.zTop;
        ok(vb.max[2] - vb.min[2] > 0.55 * caseH, `${tag}: air chamber only ${(vb.max[2] - vb.min[2]).toFixed(2)} mm tall of ${caseH.toFixed(2)}`);
        const filled = cs.add(voidM);
        const air = boxAround(filled.boundingBox(), 2).subtract(filled);
        ok(voidM.minGap(air, 3) > p.bumperShell - 0.06, `${tag}: chamber wall ${voidM.minGap(air, 3).toFixed(3)} thinner than the shell ${p.bumperShell}`);
        let badRoof = 0;
        const vm = voidM.getMesh();
        for (let i = 0; i < vm.triVerts.length; i += 3) {
          const P = [0, 1, 2].map((k) => [0, 1, 2].map((j) => vm.vertProperties[vm.triVerts[i + k] * vm.numProp + j]));
          const a = P[1].map((x, j) => x - P[0][j]), b = P[2].map((x, j) => x - P[0][j]);
          const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n);
          if (l > 1e-3 && n[2] / l > 0.75) badRoof += l / 2;
        }
        ok(badRoof < 0.5, `${tag}: ${badRoof.toFixed(2)} mm2 of chamber roof flatter than 45 degrees`);
        for (const o of [voidM, filled, air, ...parts]) o.delete();
        solidModel2.case.delete(); solidModel2.phone.delete(); solidModel2.phoneBody.delete(); solidModel2.ring?.delete();
        ok(bi.geom.sIn - c >= bi.geom.shell - 1e-9, `${tag}: pocket inside the shell distance`);
      }
    }
  }

  // Patterns: removed material (reference build minus this build) must stay out of the keep-outs.
  if (p.backPattern !== 'none' || p.sidePattern !== 'none') {
    const refKey = JSON.stringify({ ...params, backPattern: 'none', sidePattern: 'none' });
    if (!refCache.has(refKey)) refCache.set(refKey, buildModel(wasm, JSON.parse(refKey)));
    const refM = refCache.get(refKey);
    const rv = refM.case.volume() - cs.volume();
    const info3 = buildInfo(model);
    const pm = p.patternMargin, m = p.cameraMargin;
    // the reference keeps the picture, so what it does not have is the patterns alone
    const artSaved = info3.patterns.art ? info3.patterns.art.areaMm2 * info3.patterns.art.depth : 0;
    const saved = info3.patterns.estimatedMaterialSaved.cm3 * 1000 - artSaved;
    ok(Math.abs(rv - saved) <= 0.15 * Math.max(rv, saved) + 2, `${tag}: estimated saving ${saved.toFixed(0)} vs removed ${rv.toFixed(0)} mm3`);
    const zTopAll = zs + d.zTop + 5;
    const hit = (solid) => {
      const x = refM.case.intersect(solid), y = cs.intersect(solid);
      const v2 = x.volume() - y.volume();
      x.delete(); y.delete(); solid.delete();
      return Math.abs(v2);
    };
    // Camera + flash/mic keep-out (opening grown by patternMargin)
    {
      const camBase = CrossSection.square([Math.max(cam.w + 2 * m - 2 * (cam.cornerRadius + m), 0.02), Math.max(cam.h + 2 * m - 2 * (cam.cornerRadius + m), 0.02)], true)
        .offset(cam.cornerRadius + m, 'Round', 2, 32).translate([camCx, camCy]);
      let camKeep2D = camBase;
      if (ref.flash.coneDeg) {
        const rFl = ref.flash.diameter / 2 + Math.tan(((ref.flash.coneDeg / 2) * Math.PI) / 180) * (c + d.back);
        const flC = CrossSection.circle(rFl, 32).translate([ref.flash.x - ref.W / 2, ref.H / 2 - ref.flash.y]);
        camKeep2D = CrossSection.hull([camBase, flC]);
        camBase.delete(); flC.delete();
      }
      const grownKeep = camKeep2D.offset(pm - 0.1, 'Round', 2, 32);
      const keepSolid = grownKeep.extrude(zs - c + 0.3 + 5).translate([0, 0, -5]);
      camKeep2D.delete(); grownKeep.delete();
      ok(hit(keepSolid) < 0.01, `${tag}: pattern inside the camera/flash keep-out`);
    }
    // Back rim (using independent phoneBody outline offset by Apple's eBack + patternMargin)
    const plateLo = zs - c - d.back - 0.5, plateHi = zs - c + 0.25;
    const rim = box(-W / 2 - 20, W / 2 + 20, -H / 2 - 20, H / 2 + 20, plateLo, plateHi);
    const eBackApple = ref.section[0][0];
    const allowedCS = bodyPlanCS.offset(-(eBackApple + pm - 0.05), 'Round', 2, 24);
    const rimOnly = allowedCS.isEmpty() ? rim : rim.subtract(allowedCS.extrude(plateHi - plateLo + 2).translate([0, 0, plateLo - 1]));
    if (!allowedCS.isEmpty()) rim.delete();
    allowedCS.delete();
    ok(hit(rimOnly) < 0.01, `${tag}: pattern removed material in the back rim`);
    // Side keep-outs: buttons, ports, corners (taper reach)
    const bumpReach = p.bumper <= 0 ? 0 : p.bumperEdge === 'sharp' ? 0.5 + p.bumper * (1 / Math.tan((p.bumperEdgeAngle * Math.PI) / 180)) + 0.5 : Math.min(9, 3 + 2 * p.bumper);
    const wallBox = (face, ua, ub, za, zb) => {
      const reach = d.sideOut + p.bumper + 1.5;
      if (face === 'left') return box(-W / 2 - reach, -W / 2 + 0.2, ua, ub, za, zb);
      if (face === 'right') return box(W / 2 - 0.2, W / 2 + reach, ua, ub, za, zb);
      if (face === 'top') return box(ua, ub, H / 2 - 0.2, H / 2 + reach, za, zb);
      return box(ua, ub, -H / 2 - reach, -H / 2 + 0.2, za, zb);
    };
    const gb = pm - 0.15;
    for (const b of ph.buttons) {
      ok(hit(wallBox(b.side, H / 2 - b.y1 - gb, H / 2 - b.y0 + gb, zs + b.zCenter - b.zSize / 2 - gb, zs + b.zCenter + b.zSize / 2 + gb)) < 0.01, `${tag}: pattern near button ${b.name}`);
    }
    for (const b of ph.bottom) {
      const [xa, xb, zc, zh] = isPort(b) ? [b.xCenter - W / 2 - b.width / 2, b.xCenter - W / 2 + b.width / 2, b.zCenter, b.height] : [b.x0 - W / 2, b.x1 - W / 2, b.zCenter, b.height];
      ok(hit(wallBox('bottom', xa - gb, xb + gb, zs + zc - zh / 2 - gb, zs + zc + zh / 2 + gb)) < 0.01, `${tag}: pattern near port ${b.name}`);
    }
    for (const sgn of [-1, 1]) {
      const yEdge = H / 2 - r - pm - bumpReach, xEdge = W / 2 - r - pm - bumpReach;
      for (const face of ['left', 'right']) {
        ok(hit(wallBox(face, sgn > 0 ? yEdge + 0.1 : -H / 2 - 5, sgn > 0 ? H / 2 + 5 : -yEdge - 0.1, zs + d.e, zTopAll)) < 0.01, `${tag}: side pattern reaches the corners (${face})`);
      }
      for (const face of ['top', 'bottom']) {
        ok(hit(wallBox(face, sgn > 0 ? xEdge + 0.1 : -W / 2 - 5, sgn > 0 ? W / 2 + 5 : -xEdge - 0.1, zs + d.e, zTopAll)) < 0.01, `${tag}: side pattern reaches the corners (${face})`);
      }
    }
    // The side patterns stay above the back rim and below the lip top
    ok(hit(box(-W, W, -H, H, zs - c + 0.3, zs + d.e + 0.35)) < 0.01, `${tag}: pattern removed material below the side band`);
    // Back: relief leaves at least 0.6 mm; through holes respect the minimum web
    if (p.backPattern !== 'none') {
      const info4 = info3.patterns.back;
      if (p.backPatternMode === 'relief') {
        ok(hit(box(-W, W, -H, H, zs - c - 0.6 + 0.01, zs - c + 0.05)) < 0.01, `${tag}: relief left less than 0.6 mm of back`);
        if (info4.cells) ok(hit(box(-W, W, -H, H, zs - c - d.back - 0.01, zs - c - d.back + 0.1)) > 0.1, `${tag}: relief not engraved into the outer back face`);
      } else if (info4.cells) {
        ok(hit(box(-W, W, -H, H, zs - c - d.back - 0.01, zs - c + 0.05)) > 0.1, `${tag}: through holes missing`);
      }
      if (name.includes('through') || p.backPatternMode === 'through' || p.backPatternMode === 'relief') {
        const zq = zs - c - d.back + (p.backPatternMode === 'relief' ? (info4.depth ?? 0.2) / 2 : d.back / 2);
        const holesRaw = refM.case.slice(zq).subtract(cs.slice(zq));
        const holes = holesRaw.simplify(1e-3);
        holesRaw.delete();
        const before2 = pieces(holes);
        const grownH = holes.offset(p.backPatternWeb / 2 - 0.1, 'Round', 2, 16);
        const after = pieces(grownH);
        ok(info4.cells === 0 || before2 >= 1, `${tag}: no holes found in the back slice`);
        ok(after >= before2, `${tag}: back cells closer than the web (${before2} -> ${after} pieces)`);
        holes.delete(); grownH.delete();
      }
      ok(info4.cells > 0 || info3.warnings.some((w) => /no room/.test(w)), `${tag}: empty back pattern without a warning`);
    }
    // Sides: spacing between elements, relief depth, status
    if (p.sidePattern !== 'none') {
      const si = info3.patterns.sides;
      ok(si.elements > 0 || info3.warnings.some((w) => /Side pattern/.test(w)), `${tag}: empty side pattern without a warning`);
      if (p.sidePatternMode === 'relief') {
        const inner = [box(-W / 2 - c - 0.59, -W / 2 - c - 0.01, -H, H, zs, zTopAll), box(W / 2 + c + 0.01, W / 2 + c + 0.59, -H, H, zs, zTopAll), box(-W, W, H / 2 + c + 0.01, H / 2 + c + 0.59, zs, zTopAll), box(-W, W, -H / 2 - c - 0.59, -H / 2 - c - 0.01, zs, zTopAll)];
        for (const b of inner) ok(hit(b) < 0.01, `${tag}: side relief leaves less than 0.6 mm of wall`);
      }
      if (si.elements > 0 && ['ribs', 'slots', 'dots'].includes(p.sidePattern)) {
        let holes = null, before2 = 0, zq = 0;
        for (let k = 0; k < 24 && before2 === 0; k++) {
          zq = zs + si.band[0] + 0.3 + k * ((si.band[1] - si.band[0] - 0.6) / 23);
          if (holes) holes.delete();
          holes = refM.case.slice(zq).subtract(cs.slice(zq));
          before2 = pieces(holes);
        }
        const after = pieces(holes.offset(p.sidePatternSpacing / 2 - 0.1, 'Round', 2, 16));
        ok(before2 >= 1 && after >= before2, `${tag}: side elements closer than the spacing (${before2} -> ${after})`);
        holes.delete();
      }
      if (p.sidePatternMode === 'through' && d.e > 3) ok(si.elements === 0 && info3.warnings.some((w) => /relief/.test(w)), `${tag}: side through-holes on a rounded-side phone should be refused with a warning`);
    }
  }

  // Warnings & info structure.
  const info = buildInfo(model);
  if (ph.magsafe && d.back > 2.1) ok(info.warnings.some((w) => /MagSafe/i.test(w)), `${tag}: MagSafe back warning missing`);
  if (!(ph.magsafe && d.back > 2.1)) ok(!info.warnings.some((w) => /MagSafe/i.test(w)), `${tag}: spurious MagSafe warning`);
  ok(info.lip && 'overlap' in info.lip && 'screenGap' in info.lip && 'hookGap' in info.lip && !('openingOutsideGlass' in info.lip) && info.lip.undersideChamferDeg === p.hookAngle, `${tag}: info.lip fields`);
  ok(info.printing.length > 0 && info.parts.case.grams.tpu > 5, `${tag}: info incomplete`);
  const stl = buildSTL(model);
  ok(stl.byteLength > 84 + 50 * 1000, `${tag}: STL too small`);

  // Camera ring: a separate part, one solid around the lens window, clear of the case (slot fit) and the phone,
  // lenses cameraRecess below its face, printable face down (nothing steeper than 45 degrees above the bed).
  if (p.cameraRing) {
    const rg = model.ring;
    if (d.ringActive) {
      ok(rg && rg.status().value === 0 && !rg.isEmpty() && rg.decompose().length === 1 && rg.genus() === 1, `${tag}: camera ring is one solid with one window`);
      ok(overlap(rg, cs) < 0.01 && overlap(rg, model.phone) < 0.01, `${tag}: camera ring intersects the case or the phone`);
      const gCase = rg.minGap(cs, 1), gPhone = rg.minGap(model.phone, 1);
      ok(gCase <= 0.05 && gPhone <= 0.06, `${tag}: camera ring fit (case ${gCase.toFixed(3)}, phone ${gPhone.toFixed(3)})`);
      const rb = rg.boundingBox(), lens = model.phone.boundingBox().min[2];
      ok(lens - rb.min[2] >= p.cameraRecess - 1e-3 && rb.min[2] < 0, `${tag}: lenses ${(lens - rb.min[2]).toFixed(3)} above the ring face (want ${p.cameraRecess})`);
      ok(Math.abs(info.cameraRing.standsOut + rb.min[2]) < 0.02 && info.camera.protected && info.files.ring && info.parts.ring.grams.tpu > 0.5, `${tag}: info.cameraRing`);
      const m2 = rg.getMesh(), np2 = m2.numProp, vp2 = m2.vertProperties, tv2 = m2.triVerts;
      let steep = 0;
      for (let i = 0; i < tv2.length; i += 3) {
        const A = tv2[i] * np2, B = tv2[i + 1] * np2, C = tv2[i + 2] * np2;
        const u = [vp2[B] - vp2[A], vp2[B + 1] - vp2[A + 1], vp2[B + 2] - vp2[A + 2]], w = [vp2[C] - vp2[A], vp2[C + 1] - vp2[A + 1], vp2[C + 2] - vp2[A + 2]];
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        if (Math.max(vp2[A + 2], vp2[B + 2], vp2[C + 2]) > rb.min[2] + 1e-4 && n[2] / (Math.hypot(...n) || 1) < -0.72) steep++;
      }
      ok(steep === 0, `${tag}: camera ring has ${steep} overhangs steeper than 45 degrees`);
      const g = info.cameraRing.grip;
      ok(g && g.sides.length === 4 && g.lengthMm > 2 * ph.plateau.bottom + W && g.collar > 0 && g.bump > 0, `${tag}: camera ring collar all round (${JSON.stringify(g)})`);
      // the bump really sits in the wall on every side: ring material just outside the collar at the bump's peak,
      // case material under it (that is what holds the ring in)
      const sB = g.collar + 0.06, zPk = g.bumpAboveBed + g.bump, ysB = H / 2 - ph.plateau.bottom, e = 0.08;
      for (const [px, py, nm] of [[-W / 2 - sB, ysB + 10, 'left'], [W / 2 + sB, ysB + 10, 'right'], [0, H / 2 + sB, 'top'], [0, ysB - sB, 'bottom']]) {
        const q = Manifold.cube([e, e, e], true).translate([px, py, zPk]), inRing = rg.intersect(q).volume();
        const under = Manifold.cube([e, e, e], true).translate([px, py, g.bumpAboveBed - 0.15]), inCase = cs.intersect(under).volume();
        ok(inRing > 0.8 * e ** 3 && inCase > 0.8 * e ** 3, `${tag}: ${nm} bump not held in the wall (ring ${inRing.toFixed(5)}, case under ${inCase.toFixed(5)})`);
        q.delete(); under.delete();
      }
      // lying on its back on a table (on the cover's bottom edge and the ring): the lenses stay off it
      const mr = measureRing(model);
      ok(mr && Math.abs(mr.ringOut - info.cameraRing.standsOut) < 0.02 && mr.lensOverRingFace >= p.cameraRecess - 1e-3 && mr.lensToTable >= p.cameraRecess - 1e-3 && mr.restsOn[0] < -H / 2 + 5 && mr.restsOn[1] > 0, `${tag}: camera ring on a table ${JSON.stringify(mr)}`);
      // one Download: a zip with the case and the ring (stored entries; EOCD at the end lists 2 files)
      const dl = buildDownload(model), z = dl.data, zv = new DataView(z.buffer, z.byteOffset, z.byteLength);
      const nm = new TextDecoder().decode(z.subarray(30, 30 + zv.getUint16(26, true)));
      ok(dl.type === 'application/zip' && dl.name === info.files.download && zv.getUint32(0, true) === 0x04034b50 && zv.getUint32(z.length - 22, true) === 0x06054b50 && zv.getUint16(z.length - 12, true) === 2 && nm === info.files.case && zv.getUint32(18, true) === cs.getMesh().numTri * 50 + 84, `${tag}: download zip (${dl.name}, first ${nm})`);
      ok(buildSTL(model, 'ring').byteLength > 84 + 50 * 500, `${tag}: camera ring STL too small`);
    } else ok(!rg && !info.cameraRing && buildDownload(model).name.endsWith('.stl') && info.warnings.some((w) => /camera ring/i.test(w)), `${tag}: no camera ring, with a warning`);
  }

  bodyPlanCS.delete();
  const volCm3 = cs.volume() / 1000;
  model.case.delete(); model.phone.delete(); model.phoneBody.delete(); model.ring?.delete();
  const flag = failures === before ? 'ok  ' : 'FAIL';
  console.log(`${flag} ${tag.padEnd(46)} ${Math.round(ms)} ms, ${volCm3.toFixed(1)} cm3`);
  return ms;
}
const pieces = (cs) => cs.decompose().filter((q) => q.area() > 0.5).length;
const round2 = (v) => Math.round(v * 100) / 100;

let worst = 0;
// ONLY=<text> runs just the combos whose name contains it (quick checks while developing)
for (const id of PHONE_IDS) for (const [name, extra] of COMBOS) if (!process.env.ONLY || name.includes(process.env.ONLY)) worst = Math.max(worst, check(name, { ...BASE, ...extra, model: id }));
// 600: the rounded lip opening and the per-hole grille add ~60-80 ms on the heaviest pattern configurations.
// The 17 Pro Max is the biggest phone and carries the extra plateau pocket: its builds are the slowest.
// 1000: the heaviest 17 Pro Max combos (dense hex through + side dots, portrait) build in ~850-950 ms and the same
// build varies by about +-60 ms from run to run on the same machine (measured), so 900 failed on noise alone.
ok(worst < 1000, `build time ${Math.round(worst)} ms`);
console.log(`slowest build ${Math.round(worst)} ms`);

// ----- sanitize / URL / config / info helpers -----
{
  const s = sanitize({ model: 'XR', wall: 99, back: -1, buttons: 'Covered', junk: 1 });
  ok(s.model === 'iphone-xr' && s.wall === hi('wall') && s.back === lo('back') && s.buttons === 'cover' && !('junk' in s), 'sanitize');
  const u = parseUrl('?model=iphone-xr&wall=1.8&back=9&lip=abc&buttons=cover&bogus=1&bumper=2', '');
  ok(u.params.model === 'iphone-xr' && u.params.wall === 1.8 && u.params.buttons === 'cover' && u.params.bumper === 2, 'parseUrl values');
  // free rotation: any angle folded into -180..180, 'auto' / missing = the picture's own turn
  ok(sanitize({ backArt: 'dog' }).artRotate === 90 && sanitize({ backArt: 'dog', artRotate: 'auto' }).artRotate === 90 && sanitize({ artRotate: 270 }).artRotate === -90 && sanitize({ artRotate: '-30' }).artRotate === -30 && sanitize({ artRotate: 'upright' }).artRotate === 90 && sanitize({}).artRotate === 0, 'artRotate any angle');
  ok(parseUrl('?artRotate=auto&backArt=dog', '').ignored.length === 0 && buildShareUrl(sanitize({ backArt: 'dog' }), 'x/') === 'x/?model=iphone-12-mini&backArt=dog' && buildShareUrl(sanitize({ backArt: 'dog', artRotate: 15 }), 'x/').includes('artRotate=15'), 'artRotate in links');
  // engraved text: capitals, accents dropped, only the font's characters, URL round trip
  ok(sanitize({ artText: '  Genova è  bella~ ' }).artText === 'Genova è bella' && sanitize({}).artText === '' && sanitize({ artText: 'x'.repeat(50) }).artText.length === 32, 'artText normalised (case and accents kept)');
  ok(sanitize({ artText2: 'Città ñ ÀÈ' }).artText2 === 'Città n ÀÈ' && sanitize({}).artText2 === '', 'artText2 normalised (unknown accents dropped, letter kept)');
  {
    // the lower case letters exist and sit on the baseline / x-height / descender lines; accents stand over the letter
    const xs = textStrokes('abcdefghijklmnopqrstuvwxyz');
    const ys = xs.strokes.flat().map(([, y]) => y);
    ok(Math.min(...ys) > -1.95 && Math.max(...ys) < 6.05 && xs.width > 80, `lower case glyphs (${Math.min(...ys).toFixed(2)}..${Math.max(...ys).toFixed(2)}, width ${xs.width.toFixed(1)})`);
    const top = (t) => Math.max(...textStrokes(t).strokes.flat().map(([, y]) => y));
    ok(top('è') > 5.8 && top('È') > 7.5 && top('e') < 4.3 && textStrokes('ì').strokes.length === 2, 'accents over the letters, i loses its dot');
    // two lines: the second sits TEXT_LEAD letter heights lower, the block centred on the anchor
    const one = artLayout(null, sanitize({ artText: 'Infomus', textSize: 5 }), [0, 0]).text, two = artLayout(null, sanitize({ artText: 'Infomus', artText2: 'Genova 2026', textSize: 5 }), [0, 0]).text;
    const yr = (L) => L.flat().map(([, y]) => y), xr = (L) => L.flat().map(([x]) => x);
    ok(two.rows.length === 2 && two.lines.length > one.lines.length && Math.max(...yr(two.lines)) - Math.min(...yr(two.lines)) > Math.max(...yr(one.lines)) - Math.min(...yr(one.lines)) + 6 && Math.abs(Math.max(...xr(two.lines)) + Math.min(...xr(two.lines))) < 0.5, 'two lines of text, centred');
  }
  const tu = buildShareUrl(sanitize({ artText: 'EYESWEB 2026 & CO.' }), 'x/');
  ok(tu.includes('artText=EYESWEB%202026%20%26%20CO.') && parseUrl(tu.slice(tu.indexOf('?')), '').params.artText === 'EYESWEB 2026 & CO.', 'artText in links');
  ok(resolveConfig(sanitize({}), { params: { artText: 'ciao~' }, ignored: [] }).clamped.some((c) => c.startsWith('artText')) && resolveConfig(sanitize({}), { params: { artText: 'Ciao è' }, ignored: [] }).clamped.length === 0, 'artText clamping notice only for dropped characters');
  ok(u.ignored.length === 2, `parseUrl ignored (${u.ignored.join(' | ')})`);
  const r = resolveConfig(sanitize({}), u);
  ok(r.params.back === hi('back') && r.clamped.length === 1 && r.params.model === 'iphone-xr', 'resolveConfig clamps');
  const bad = parseUrl('?model=iphone-99', '');
  ok(bad.ignored.length === 1 && !('model' in bad.params), 'unknown model ignored');
  const cfg = { model: 'iphone-xr', wall: 2.2, buttons: 'cover' };
  const fromHash = parseUrl('', '#config=' + encodeConfig(cfg));
  ok(fromHash.params.wall === 2.2 && fromHash.params.model === 'iphone-xr' && fromHash.ignored.length === 0, 'config hash');
  ok(decodeConfig(encodeConfig(cfg)).wall === 2.2, 'config roundtrip');
  const url = buildShareUrl(sanitize({ model: 'iphone-xr', wall: 2, buttons: 'cutout' }), 'https://x/phone-case/');
  const back = resolveConfig(sanitize({}), parseUrl(url.slice(url.indexOf('?')), ''));
  ok(url.includes('model=iphone-xr') && url.includes('wall=2') && url.includes('buttons=cutout') && back.params.wall === 2 && back.params.model === 'iphone-xr', `share url roundtrip (${url})`);
  ok(buildShareUrl(sanitize({}), 'https://x/p/') === 'https://x/p/?model=iphone-12-mini', 'default share url only has the model');
  // new params: URL, share link, unknown param, sanitize, hook & sensorRelief params
  const u2 = parseUrl('?bumper=2&bumperAngle=40&bumperEdge=sharp&bumperEdgeAngle=85&bumperStyle=hollow&backPattern=hex&backPatternMode=through&sidePattern=Chevrons&protectCamera=0&cameraHalo=2&backPattern2=1&lipOverlap=0.9&screenGap=1.1&sensorRelief=0', '');
  ok(u2.params.bumperEdge === 'sharp' && u2.params.bumperEdgeAngle === 85 && u2.params.bumperAngle === 40 && u2.params.bumperStyle === 'hollow' && u2.params.backPattern === 'hex' && u2.params.sidePattern === 'chevrons' && u2.params.protectCamera === false && u2.params.lipOverlap === 0.9 && u2.params.screenGap === 1.1 && u2.params.sensorRelief === false, 'parseUrl new params');
  ok(u2.ignored.length === 2 && u2.ignored.some((m) => /cameraHalo/.test(m)), `unknown cameraHalo is ignored with a notice (${u2.ignored.join(' | ')})`);
  const s2 = sanitize({ bumperAngle: 1, bumperStyle: 'bogus', backPattern: 'honeycomb', sidePatternMode: 'ENGRAVED', protectCamera: 'off', cameraHalo: 3, back: 9, lipOverlap: 9, screenGap: 0.01, sensorRelief: 'no' });
  ok(s2.bumperAngle === 5 && s2.bumperStyle === DEFAULTS.bumperStyle && s2.backPattern === 'hex' && s2.sidePatternMode === 'relief' && s2.protectCamera === false && !('cameraHalo' in s2) && s2.back === 4 && s2.lipOverlap === 1.5 && s2.screenGap === 0.3 && s2.sensorRelief === false, 'sanitize new params');
  const url2 = buildShareUrl(sanitize({ bumper: 2, bumperAngle: 40, bumperStyle: 'solid', bumperEdge: 'sharp', bumperEdgeAngle: 85, backPattern: 'hex', protectCamera: false, lipOverlap: 1.0, screenGap: 1.2, sensorRelief: false }), 'https://x/p/');
  const rt = resolveConfig(sanitize({}), parseUrl(url2.slice(url2.indexOf('?')), '')).params;
  ok(url2.includes('bumperAngle=40') && url2.includes('bumperStyle=solid') && url2.includes('bumperEdge=sharp') && url2.includes('bumperEdgeAngle=85') && rt.bumperEdge === 'sharp' && rt.bumperEdgeAngle === 85 && url2.includes('backPattern=hex') && url2.includes('protectCamera=0') && rt.bumperStyle === 'solid' && rt.protectCamera === false && rt.bumperAngle === 40 && rt.lipOverlap === 1.0 && rt.screenGap === 1.2 && rt.sensorRelief === false, `share url new params (${url2})`);
  const bad2 = resolveConfig(sanitize({}), parseUrl('?backPattern=zigzag&bumperAngle=500', ''));
  ok(bad2.ignored.length === 1 && bad2.params.bumperAngle === 90 && bad2.clamped.length === 1, 'invalid enum ignored, angle clamped');
  const sc = buildSchema();
  ok(sc.enum.backPattern.values.includes('waves') && sc.enum.sidePattern.values.includes('chevrons') && sc.enum.bumperStyle.default === 'hollow' && sc.enum.bumperEdge.default === 'smooth' && sc.numeric.bumperEdgeAngle.min === 30 && sc.numeric.bumperEdgeAngle.default === 80 && sanitize({ bumperEdge: 'Square', bumperEdgeAngle: 5 }).bumperEdge === 'sharp' && sanitize({ bumperEdgeAngle: 5 }).bumperEdgeAngle === 30 && sc.boolean.protectCamera.default === true && sc.boolean.sensorRelief.default === true && sc.numeric.lipOverlap.default === 0.6 && sc.numeric.screenGap.default === 0.8 && sc.numeric.bumperAngle.max === 90, 'schema new params');
  ok(sc.numeric.wall.min === 1 && sc.enum.model.values.length === PHONE_IDS.length && sc.enum.buttons.values.includes('cover'), 'schema');
  // Contract dims fields check
  for (const id of PHONE_IDS) {
    const dd = derive({ model: id });
    ok(dd.sGlass === -APPLE[id].inset && Math.abs(dd.sOpen - (-APPLE[id].inset - dd.lipOverlap)) < 1e-9 && dd.hookGap >= dd.screenGap - 1e-9 && Math.abs(dd.hookThickness - (dd.zTop - dd.zChamfer)) < 1e-9 && Array.isArray(dd.frontKeepouts) && dd.frontKeepouts.length === APPLE[id].frontKeepouts.length, `contract dims fields (${id})`);
  }
  const prompt = phoneCasePrompt(sanitize({ model: 'iphone-xr' }), 'https://gaggioaxel.github.io/3d-print-hub/phone-case/');
  ok(prompt.includes('iphone-12-mini') && prompt.includes('buttons') && prompt.includes('wall') && /TPU/.test(prompt), 'prompt content');
  ok(['bumperAngle', 'bumperEdge', 'bumperEdgeAngle', 'bumperStyle', 'bumperShell', 'backPattern', 'backPatternMode', 'sidePattern', 'sidePatternSpacing', 'protectCamera', 'cameraRecess', 'patternMargin', 'lipOverlap', 'screenGap', 'sensorRelief'].every((k) => prompt.includes(`- ${k}:`)) && prompt.includes('- cameraRing:') && !/cameraHalo/.test(prompt) && /bumperAngle=40&bumperStyle=hollow&backPattern=hex/.test(prompt), 'prompt lists the new params and an example');
}

// Corner air view: a horizontal slice at the default height must show the 4 sealed chambers, and the
// chamber and its two skins measured on the mesh along the corner diagonal must match what was asked for.
for (const id of PHONE_IDS) {
  for (const extra of [{}, { bumper: 2.5 }, { bumper: LIMITS.bumper[1] }, { bumperStyle: 'solid' }]) {
    const tag = `corner air ${id} ${JSON.stringify(extra)}`;
    const m = buildModel(wasm, { model: id, ...extra });
    const d = m.dims, r = cutRange(d, 'z');
    ok(r.min > 0 && r.max < d.outer.thickness && r.defaultCut >= r.min && r.defaultCut <= r.max, `${tag}: cut range`);
    const cfg = sectionCameraConfig('corner', d, { flank: 'left', cut: r.defaultCut });
    ok(normalizeViewName('Corner air') === 'corner' && cfg.axis === 'z' && cfg.position[2] > r.defaultCut && cfg.target[0] < 0, `${tag}: camera above, framed on the left corner`);
    for (const side of ['left', 'right']) {
      const c = measureCorner(m, { z: r.defaultCut, side });
      const wallNom = d.sideOut + d.p.bumper - d.c;
      ok(Math.abs(c.cornerWall - wallNom) < 0.03, `${tag} ${side}: corner wall ${c.cornerWall} vs ${wallNom}`);
      if (d.bumper.style === 'hollow') {
        const g = d.bumper.geom;
        ok(c.chambers === 4, `${tag}: ${c.chambers} chambers in the slice`);
        ok(Math.abs(c.airChamber - (g.sOut - g.sIn)) < 0.03, `${tag} ${side}: air ${c.airChamber} vs ${g.sOut - g.sIn}`);
        ok(c.innerSkin > g.shell - 0.06 && c.outerSkin > g.shell - 0.06, `${tag} ${side}: skins ${c.innerSkin} / ${c.outerSkin} thinner than ${g.shell}`);
      } else ok(c.chambers === 0 && c.airChamber == null, `${tag}: solid corner shows no chamber`);
    }
    m.case.delete(); m.phone.delete(); m.phoneBody.delete(); m.ring?.delete();
  }
}
// Posts beside the port: probe the bottom wall at the port height. Material where the posts are; nothing within
// portClearance of the port opening; the nearest microphone / speaker holes stay open.
{
  const probe = (m, x, y, z, s = 0.12) => {
    const c = Manifold.cube([s, s, s], true).translate([x, y, z]), q = m.intersect(c), v = q.volume();
    c.delete(); q.delete();
    return v > s * s * s * 0.5;
  };
  for (const id of PHONE_IDS) {
    for (const extra of [{}, { portClearance: 3 }, { portPillars: 1.2 }, { portPillars: 0 }]) {
      const tag = `port posts ${id} ${JSON.stringify(extra)}`;
      const m = buildModel(wasm, { model: id, ...extra });
      const d = m.dims, pp = d.portPillars, p = d.p, port = d.ph.bottom.find(isPort);
      const xc = (port.opening[0] + port.opening[1]) / 2 - d.W / 2, half = (port.opening[1] - port.opening[0]) / 2;
      const yw = -d.H / 2 - d.sideOut / 2, z = d.zShift + port.zCenter, zHole = d.zShift + d.ph.bottom.find((b) => !isPort(b)).zCenter;
      for (let dx = -half - p.portClearance + 0.15; dx <= half + p.portClearance - 0.15; dx += 0.5) ok(!probe(m.case, xc + dx, yw, z), `${tag}: material ${dx.toFixed(2)} mm from the port centre, inside the plug room`);
      for (const hx of port.nearestHoles) ok(!probe(m.case, hx - d.W / 2, yw, zHole), `${tag}: hole at ${hx} covered`);
      if (p.portPillars > 0) {
        ok(pp.width > 0 && pp.width <= p.portPillars + 1e-9 && pp.posts.length === 2, `${tag}: posts built (${pp.width})`);
        for (const [x0, x1] of pp.posts) {
          ok(Math.min(Math.abs(x0 - xc), Math.abs(x1 - xc)) >= half + p.portClearance - 1e-6, `${tag}: post closer than ${p.portClearance} to the port`);
          for (const f of [0.2, 0.5, 0.8]) ok(probe(m.case, x0 + f * (x1 - x0), yw, z), `${tag}: no material inside the post at ${f}`);
          const holeEdge = Math.min(...port.nearestHoles.map((hx) => Math.abs(hx - d.W / 2 - (x0 + x1) / 2))) - port.holeDia / 2 - (x1 - x0) / 2;
          ok(holeEdge >= 0.3 - 1e-6, `${tag}: post only ${holeEdge.toFixed(2)} mm from a grille hole`);
        }
      } else ok(pp.width === 0 && pp.posts.length === 0, `${tag}: no posts when off`);
      m.case.delete(); m.phone.delete(); m.phoneBody.delete(); m.ring?.delete();
    }
  }
}
ok(DEFAULTS.bumper >= 4 && DEFAULTS.bumperStyle === 'hollow', 'corner bumpers stick out by default (4 mm air chamber)');

console.log(`${checks} checks, ${failures} failed, ${((performance.now() - t00) / 1000).toFixed(1)} s`);
process.exit(failures ? 1 : 0);
