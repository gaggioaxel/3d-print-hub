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

import { PHONES, PHONE_IDS } from './phones.js';
import { BACK_PATTERNS, SIDE_PATTERNS, PATTERN_MODES, buildBackPattern, buildSidePattern } from './patterns.js';

export { PHONES, PHONE_IDS, BACK_PATTERNS, SIDE_PATTERNS, PATTERN_MODES };

export const DEFAULTS = {
  model: 'iphone-12-mini',
  wall: 1.6, // side wall thickness
  back: 1.4, // back plate thickness
  clearance: 0.3, // gap between phone and case on all sides
  lip: 1.2, // lip top above the glass plane
  cameraMargin: 1.0, // camera opening is the camera plateau grown by this
  protectCamera: true, // thicken the whole back so the camera ends up below the outer back face
  cameraRecess: 0.4, // how far the highest point of the camera sits below the outer back face (protectCamera)
  buttons: 'cutout', // 'cutout' | 'cover'
  buttonMargin: 0.5, // cutout margin around each button
  bumper: 0, // extra thickness at the four corners
  bumperAngle: 90, // angular sweep (degrees) of each corner arc that gets the extra thickness
  bumperStyle: 'solid', // 'solid' | 'hollow' (enclosed air pocket, softer, TPU)
  bumperEdge: 'smooth', // 'smooth' (long taper into the wall) | 'sharp' (short shoulder)
  bumperEdgeAngle: 80, // sharp ends: angle (degrees) between the end face and the side wall in top view (90 = square step)
  bumperShell: 1.0, // hollow bumpers: material left around the pocket
  backPattern: 'none',
  backPatternMode: 'through', // 'through' | 'relief'
  backPatternDepth: 0.6, // relief depth into the outer back face
  backPatternSize: 6, // cell size
  backPatternWeb: 1.6, // material between cells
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
  cameraMargin: [0.3, 2, 0.1],
  cameraRecess: [0, 1.5, 0.1],
  buttonMargin: [0.2, 1.5, 0.1],
  bumper: [0, 3, 0.1],
  bumperAngle: [5, 90, 5],
  bumperEdgeAngle: [30, 90, 5],
  bumperShell: [0.8, 2, 0.1],
  backPatternDepth: [0.2, 1.5, 0.1],
  backPatternSize: [3, 20, 0.5],
  backPatternWeb: [1.2, 6, 0.1],
  patternMargin: [1, 10, 0.5],
  sidePatternDepth: [0.2, 1.2, 0.1],
  sidePatternSize: [2, 12, 0.5],
  sidePatternSpacing: [1.2, 8, 0.1],
};

export const UNITS = { bumperAngle: 'deg', bumperEdgeAngle: 'deg' };
export const BUTTON_STYLES = ['cutout', 'cover'];
export const BUMPER_STYLES = ['solid', 'hollow'];
export const BUMPER_EDGES = ['smooth', 'sharp'];
// Enum params: key -> allowed values (first = canonical). Aliases are matched in normalizeEnum.
export const ENUMS = {
  buttons: BUTTON_STYLES,
  bumperStyle: BUMPER_STYLES,
  bumperEdge: BUMPER_EDGES,
  backPattern: BACK_PATTERNS,
  backPatternMode: PATTERN_MODES,
  sidePattern: SIDE_PATTERNS,
  sidePatternMode: PATTERN_MODES,
};
export const BOOLS = ['protectCamera'];

// Fixed design constants (mm).
export const LIP_GAP = 0.2; // the lip opening is this far outside the glass edge
const LIP_BAND = 0.4; // minimum straight band of the lip above the chamfer
const TOP_ROUND = 0.6; // rounding of the outer top edge
const MIN_BACK_LEFT = 0.6; // relief never leaves less than this of the back plate
const MIN_SIDE_LEFT = 0.6; // ... or of the side wall
const SHARP_ROUND = 0.5; // chamfer on the outer edge of a sharp bumper shoulder
const MIN_HOLLOW_CLEAR = 0.8; // hollow bumper: smallest pocket cross-section width
const COVER_WALL = 0.8; // flexible membrane over covered buttons
const COVER_POCKET = 0.4; // pocket margin around a covered button
const BUMP = 0.5; // height of the button bump on a cover
const MIN_WEB = 1.0; // minimum material between adjacent openings (closer ones are merged)
const PORT_MARGIN = 0.2; // margin around the Lightning keepout
const GRILLE_Z = 0.8, GRILLE_X = 0.5; // speaker/mic slot margins
const SLOT_R = 1.0; // corner radius of the button slots
export const DENSITY = { tpu: 1.21, pla: 1.24 }; // g/cm3

const SEG = 48;
const COS45 = Math.SQRT1_2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function normalizeButtons(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (['cutout', 'cutouts', 'cut', 'open', 'holes'].includes(s)) return 'cutout';
  if (['cover', 'covers', 'covered', 'flex', 'membrane'].includes(s)) return 'cover';
  return null;
}
const ENUM_ALIASES = {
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

export function sanitize(p = {}) {
  const q = { ...DEFAULTS, ...p };
  for (const [k, [a, b]] of Object.entries(LIMITS)) {
    const v = Number(q[k]);
    q[k] = clamp(Number.isFinite(v) ? v : DEFAULTS[k], a, b);
  }
  q.model = normalizeModel(q.model) ?? DEFAULTS.model;
  const out = { model: q.model, ...Object.fromEntries(Object.keys(LIMITS).map((k) => [k, q[k]])) };
  for (const k of Object.keys(ENUMS)) out[k] = normalizeEnum(k, q[k]) ?? DEFAULTS[k];
  for (const k of BOOLS) out[k] = normalizeBool(q[k]) ?? DEFAULTS[k];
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
  const e = Math.min(ph.body.edgeRadius, D / 2 - 0.05);
  const { clearance: c, wall } = p;
  const camera = ph.camera;
  // Highest point of the camera above the back glass (lens glass or turret) and the effective back thickness.
  const camTop = Math.max(camera.protrusion, camera.lensProtrusion ?? 0);
  const backNeeded = camTop - c + p.cameraRecess;
  const back = p.protectCamera ? Math.max(p.back, backNeeded) : p.back;
  const backRaised = back > p.back + 1e-9;
  const inset = ph.display.inset;
  const R = e + c;
  // Top of the cavity: arc around the phone edge up to 45 degrees, then a 45 degree chamfer to the opening.
  const sStart = -e + R * COS45;
  const zStart = D - e + R * COS45;
  const sOpen = -inset + LIP_GAP;
  const zChamfer = zStart + Math.max(0, sStart - sOpen);
  const lipEff = Math.max(p.lip, zChamfer - D + LIP_BAND);
  const zTop = D + lipEff;
  const plateBottom = -(c + back);
  const zMin = plateBottom;
  const cameraRecessed = c + back - camTop; // camera top below the outer back face (negative = sticks out)
  const sideOut = c + wall; // plan offset of the outer wall relative to the phone outline
  return {
    p, ph, W, H, D, r, e, c, wall, back, backRequested: p.back, backRaised, camTop, cameraRecessed, inset, R, sStart, zStart, sOpen,
    zChamfer, lipEff, zTop, plateBottom, zMin, zShift: -zMin, sideOut,
    outer: { width: round2(W + 2 * sideOut), height: round2(H + 2 * sideOut), thickness: round2(zTop - zMin) },
    magsafe: !!ph.magsafe,
  };
}
const round2 = (v) => Math.round(v * 100) / 100;

// Cover membrane geometry for a button of the given protrusion.
export function coverGeometry(d, protrusion) {
  const outerFace = d.sideOut;
  let inner = Math.max(protrusion + 0.25, outerFace - COVER_WALL);
  const tooThin = inner > outerFace - 0.5;
  if (tooThin) inner = outerFace - 0.5;
  return { inner, outer: outerFace, thickness: outerFace - inner, tooThin };
}

// Groups the openings of one side: ranges closer than MIN_WEB (after margins) are merged into one.
export function mergeRanges(items, margin) {
  const sorted = items.map((b) => ({ ...b, a: b.y0 - margin, b: b.y1 + margin })).sort((m, n) => m.a - n.a);
  const out = [];
  for (const it of sorted) {
    const last = out[out.length - 1];
    if (last && it.a - last.b < MIN_WEB && Math.abs(it.zCenter - last.zCenter) < 0.5) {
      last.b = Math.max(last.b, it.b);
      last.zSize = Math.max(last.zSize, it.zSize);
      last.protrusion = Math.max(last.protrusion, it.protrusion);
      last.names.push(it.name);
    } else out.push({ ...it, names: [it.name] });
  }
  return out;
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

  // Plan outline (rounded rectangle of the phone grown by s) as 3D points at height z.
  const ringPts = (s, z, out) => {
    const hw = W / 2 + s, hh = H / 2 + s;
    const rr = clamp(r + s, 0.25, Math.min(hw, hh));
    const cx = hw - rr, cy = hh - rr, n = 12;
    const corners = [[cx, cy], [-cx, cy], [-cx, -cy], [cx, -cy]];
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i <= n; i++) {
        const a = (Math.PI / 2) * (k + i / n);
        out.push([corners[k][0] + rr * Math.cos(a), corners[k][1] + rr * Math.sin(a), z]);
      }
    }
  };
  // Convex solid from a list of [plan offset, z] stations.
  const hullOf = (stations) => {
    const pts = [];
    for (const [s, z] of stations) ringPts(s, z, pts);
    return T(Manifold.hull(pts));
  };
  const arc = (cs, cz, rh, rv, a0, a1, steps) => {
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
      out.push([cs + rh * Math.cos(a), cz + rv * Math.sin(a)]);
    }
    return out;
  };

  // Phone body (ghost).
  const bodyStations = [...arc(-e, e, e, -e, 0, 90, 8), ...arc(-e, D - e, e, e, 0, 90, 8)];
  const phoneBody = hullOf(bodyStations);

  // Cavity: grown phone (exact normal offset c), chamfer to the lip opening.
  const cavStations = [
    ...arc(-e, e, d.R, -d.R, 0, 90, 9), // bottom edge, floor at z = -c
    ...arc(-e, D - e, d.R, d.R, 0, 45, 5), // top edge up to 45 degrees
    [d.sOpen, d.zChamfer],
  ];
  const cavity = hullOf(cavStations);

  // Outer shell: ellipse at the bottom (side wall + back thickness), vertical sides, rounded top edge.
  const outerStations = (extra) => {
    const a = d.R + wall + extra, b = d.R + back;
    const so = sideOut + extra;
    const rt = Math.min(TOP_ROUND, so);
    return [...arc(-e, e, a, -b, 0, 90, 10), ...arc(so - rt, zTop - rt, rt, rt, 0, 90, 5)];
  };
  let shell = hullOf(outerStations(0));
  const bumperInfo = { style: 'solid', requestedStyle: p.bumperStyle, pocketVolume: 0, notes: [] };
  const pockets = [];
  if (p.bumper > 0) {
    // Thicker corners: for each corner, the hull of the outline stations along a path that is fully thickened
    // over the requested angular sweep (centred on the 45 degree diagonal) and tapers smoothly to the normal
    // wall over `taper` mm along the outline (first on the corner arc, then on the straight side).
    const base = outerStations(0), big = outerStations(p.bumper);
    const rho = r + sideOut;
    const half = (p.bumperAngle / 2) * (Math.PI / 180);
    const taper = Math.min(9, 3 + 2 * p.bumper);
    const vFlat = rho * half;
    const sharp = p.bumperEdge === 'sharp';
    const se = sharpEnd(p);
    const path = []; // [v, weight]
    const nFlat = Math.max(1, Math.ceil(p.bumperAngle / 12));
    for (let i = 0; i <= nFlat; i++) path.push([-vFlat + (2 * vFlat * i) / nFlat, 1]);
    if (sharp) {
      // Short shoulder: a small 45 degree chamfer on the outer edge, then the end face (vertical, no supports) turning
      // back to the wall at `bumperEdgeAngle`. The convex hull of the stations gives the straight faces.
      const ends = [[se.f, 1 - se.f / p.bumper], [se.extent, 0]];
      if (se.f < 0.05) ends.shift();
      for (const [dv, w] of ends) {
        path.unshift([-(vFlat + dv), w]);
        path.push([vFlat + dv, w]);
      }
    } else {
      for (let j = 1; j <= 7; j++) {
        const x = j / 7, w = 1 - (3 * x * x - 2 * x * x * x);
        path.unshift([-(vFlat + taper * x), w]);
        path.push([vFlat + taper * x, w]);
      }
    }
    const cx = W / 2 - r, cy = H / 2 - r;
    const pads = [];
    for (let q = 0; q < 4; q++) {
      const sx = q === 0 || q === 3 ? 1 : -1, sy = q < 2 ? 1 : -1;
      const pts = [];
      for (const [v, w] of path) {
        const phi = Math.PI / 4 + v / rho;
        for (let i = 0; i < base.length; i++) {
          const s = base[i][0] + w * (big[i][0] - base[i][0]);
          let x, y;
          if (phi < 0) { x = cx + r + s; y = cy + phi * rho; }
          else if (phi > Math.PI / 2) { x = cx - (phi - Math.PI / 2) * rho; y = cy + r + s; }
          else { x = cx + (r + s) * Math.cos(phi); y = cy + (r + s) * Math.sin(phi); }
          pts.push([sx * x, sy * y, base[i][1]]);
        }
      }
      pads.push(T(Manifold.hull(pts)));
    }
    shell = T(Manifold.union([shell, ...pads]));

    if (p.bumperStyle === 'hollow') {
      // Enclosed pocket: a diamond cross-section (45 degree roof, no supports) revolved around each corner centre,
      // over the fully thickened part of the arc, leaving `bumperShell` mm to the cavity and to the outside.
      const sh = p.bumperShell;
      const rIn = r + c + sh, rOut = r + sideOut + p.bumper - sh;
      const wPocket = rOut - rIn;
      // Sharp ends: the end face stands about f (chamfer) past the sweep at the pocket's outer tip; the pocket stops so
      // that `shell` mm of material (measured across the face) remain beyond its end.
      let pocketDeg = p.bumperAngle;
      if (sharp) {
        const sinA = Math.sin((p.bumperEdgeAngle * Math.PI) / 180);
        pocketDeg = Math.min(p.bumperAngle, p.bumperAngle + 2 * ((se.f - sh / sinA) / rho) * (180 / Math.PI));
      }
      const arcLen = rho * pocketDeg * (Math.PI / 180);
      const minThick = 2 * sh + MIN_HOLLOW_CLEAR - wall;
      if (wPocket < MIN_HOLLOW_CLEAR) {
        bumperInfo.notes.push(`Hollow bumpers need wall + bumper thickness of at least ${round2(2 * sh + MIN_HOLLOW_CLEAR)} mm with a ${sh} mm shell (bumper at least ${round2(Math.max(minThick, 0.1))} mm with this wall): built solid instead.`);
      } else if (arcLen < Math.max(2.5, wPocket)) {
        bumperInfo.notes.push(`Corner coverage ${p.bumperAngle} deg is too small for a hollow bumper (the pocket needs about ${Math.ceil((Math.max(2.5, wPocket) / rho) * (180 / Math.PI))} deg of arc${sharp ? `, and sharp ends take ${round2(p.bumperAngle - pocketDeg)} deg of it` : ''}): built solid instead.`);
      } else {
        const hwp = wPocket / 2;
        const zm = Math.max(D / 2, e + hwp + 0.3);
        const rm = (rIn + rOut) / 2;
        const prof = T(new CrossSection([[[rIn, zm], [rm, zm - hwp], [rOut, zm], [rm, zm + hwp]]], 'NonZero'));
        const sweep = T(Manifold.revolve(prof, 96, pocketDeg));
        const base0 = T(sweep.rotate([0, 0, 45 - pocketDeg / 2]));
        for (let q = 0; q < 4; q++) {
          const sx = q === 0 || q === 3 ? 1 : -1, sy = q < 2 ? 1 : -1;
          // quadrant q: mirror the (+,+) pocket
          let m = base0;
          if (sx < 0) m = T(m.mirror([1, 0, 0]));
          if (sy < 0) m = T(m.mirror([0, 1, 0]));
          pockets.push(T(m.translate([sx * cx, sy * cy, 0])));
        }
        bumperInfo.style = 'hollow';
        bumperInfo.geom = { rIn, rOut, zm, hwp, shell: sh, arcDeg: pocketDeg };
      }
    }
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

  // Lip opening: straight through, built from the same outline points as the chamfer end (no slivers).
  cuts.push(hullOf([[d.sOpen, d.zChamfer - 0.5], [d.sOpen, zTop + 2]]));

  // Rear camera opening (the thicker back, see derive(), keeps the camera below the outer back face).
  const cam = ph.camera;
  const camX = cam.x0 + cam.w / 2 - W / 2, camY = H / 2 - (cam.y0 + cam.h / 2);
  const m = p.cameraMargin;
  cuts.push(prismZ(camX, camY, cam.w + 2 * m, cam.h + 2 * m, cam.cornerRadius + m, d.zMin - 2, -c + 0.15));

  // Side buttons.
  const thru = sideOut + p.bumper + 2; // outer extent of a through cut, from the phone side
  const covers = [];
  for (const side of ['left', 'right']) {
    const sgn = side === 'left' ? -1 : 1;
    const xr = (inner, outer) => (sgn < 0 ? [-W / 2 - outer, -W / 2 - inner] : [W / 2 + inner, W / 2 + outer]);
    const list = ph.buttons.filter((b) => b.side === side);
    const isCover = (b) => p.buttons === 'cover' && b.name !== 'ring-silent';
    const cutList = list.filter((b) => !isCover(b)), coverList = list.filter(isCover);
    for (const g of mergeRanges(cutList, p.buttonMargin)) {
      const len = g.b - g.a, zs = g.zSize + 2 * p.buttonMargin;
      const [xa, xb] = xr(-0.3, thru);
      cuts.push(prismX(H / 2 - (g.a + g.b) / 2, g.zCenter, len, zs, Math.min(len, zs, 2 * SLOT_R) / 2, xa, xb));
    }
    for (const g of mergeRanges(coverList, COVER_POCKET)) {
      const cg = coverGeometry(d, g.protrusion);
      covers.push({ names: g.names, ...cg, side });
      const len = g.b - g.a, zs = g.zSize + 2 * COVER_POCKET;
      const yc = H / 2 - (g.a + g.b) / 2;
      const [pa, pb] = xr(-0.3, cg.inner);
      cuts.push(prismX(yc, g.zCenter, len, zs, Math.min(len, zs, 2 * SLOT_R) / 2, pa, pb));
      // Bump: a low dome on the outside of the membrane (tapered slab).
      const bl = g.b - g.a - 2 * COVER_POCKET; // button length
      const bz = g.zSize;
      const [ba, bb] = xr(cg.outer - 0.45, cg.outer);
      const [ta, tb] = xr(cg.outer + BUMP - 0.05, cg.outer + BUMP);
      const base = prismX(yc, g.zCenter, bl + 0.6, bz + 0.6, Math.min(bl + 0.6, bz + 0.6) / 2, ba, bb);
      const top = prismX(yc, g.zCenter, Math.max(bl - 0.4, 0.8), Math.max(bz - 0.4, 0.8), Math.min(Math.max(bl - 0.4, 0.8), Math.max(bz - 0.4, 0.8)) / 2, ta, tb);
      adds.push(T(Manifold.hull([base, top])));
    }
  }

  // Bottom edge: Lightning keepout and speaker/mic slots.
  const [ya, yb] = [-H / 2 - thru, -H / 2 + 0.3];
  for (const b of ph.bottom) {
    if (b.name === 'lightning') {
      cuts.push(prismY(b.xCenter - W / 2, b.zCenter, b.width + 2 * PORT_MARGIN, b.height + 2 * PORT_MARGIN, b.cornerRadius + PORT_MARGIN, ya, yb));
    } else {
      const w = b.x1 - b.x0 + 2 * GRILLE_X, h = b.height + 2 * GRILLE_Z;
      cuts.push(prismY((b.x0 + b.x1) / 2 - W / 2, b.zCenter, w, h, h / 2, ya, yb));
    }
  }

  // ----- patterns -----
  const patInfo = { back: null, sides: null, warnings: [], savedMm3: 0 };
  // Back: one 2D pattern inside the flat back (offset patternMargin from where the edge rounding starts),
  // outside the camera opening grown by the margin, extruded once.
  if (p.backPattern !== 'none') {
    const pm = p.patternMargin;
    const hw = W / 2 - e - pm, hh = H / 2 - e - pm, rad = Math.max(r - e - pm, 1);
    const keeps = [{ cx: camX, cy: camY, hw: (cam.w + 2 * m) / 2 + pm, hh: (cam.h + 2 * m) / 2 + pm, rad: cam.cornerRadius + m + pm }];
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
    const z0 = through ? e + 0.4 : e + 0.8, z1 = through ? D - e - 0.3 : zTop - TOP_ROUND - 0.8;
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
      const keeps = [];
      if (f === 'left' || f === 'right') {
        for (const b of ph.buttons.filter((bb) => bb.side === f)) {
          const g = Math.max(p.buttons === 'cover' && b.name !== 'ring-silent' ? COVER_POCKET + 0.3 : p.buttonMargin, 0) + pm;
          const [ua, ub] = grow(H / 2 - b.y1, H / 2 - b.y0, g);
          const [za, zb] = grow(b.zCenter - b.zSize / 2, b.zCenter + b.zSize / 2, g);
          keeps.push({ u0: ua, u1: ub, z0: za, z1: zb });
        }
      } else if (f === 'bottom') {
        for (const b of ph.bottom) {
          if (b.name === 'lightning') {
            const g = PORT_MARGIN + pm;
            const [ua, ub] = grow(b.xCenter - W / 2 - b.width / 2, b.xCenter - W / 2 + b.width / 2, g);
            const [za, zb] = grow(b.zCenter - b.height / 2, b.zCenter + b.height / 2, g);
            keeps.push({ u0: ua, u1: ub, z0: za, z1: zb });
          } else {
            const [ua, ub] = grow(b.x0 - W / 2 - GRILLE_X, b.x1 - W / 2 + GRILLE_X, pm);
            const [za, zb] = grow(b.zCenter - b.height / 2 - GRILLE_Z, b.zCenter + b.height / 2 + GRILLE_Z, pm);
            keeps.push({ u0: ua, u1: ub, z0: za, z1: zb });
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

  // ----- assemble -----
  const body = T(Manifold.difference(shell, cavity));
  // Button bumps are added first: the opening cuts then trim whatever they cross.
  const withAdds = adds.length ? T(Manifold.union([body, ...adds])) : body;
  let result = T(Manifold.difference(withAdds, T(Manifold.union(cuts))));
  if (pockets.length) {
    // Hollow bumpers: the pockets lie fully inside the material, so they stay closed voids.
    bumperInfo.pocketVolume = pockets.reduce((a, pk) => a + pk.volume(), 0);
    result = T(Manifold.difference(result, T(Manifold.union(pockets))));
  }
  const shifted = result.translate([0, 0, d.zShift]);

  // Phone ghost: body + camera plateau + buttons.
  const ghostParts = [phoneBody];
  ghostParts.push(prismZ(camX, camY, cam.w, cam.h, cam.cornerRadius, -cam.protrusion, 0.3));
  for (const b of ph.buttons) {
    const sgn = b.side === 'left' ? -1 : 1;
    const xa = sgn < 0 ? -W / 2 - b.protrusion : W / 2 - 0.3, xb = sgn < 0 ? -W / 2 + 0.3 : W / 2 + b.protrusion;
    ghostParts.push(prismX(H / 2 - (b.y0 + b.y1) / 2, b.zCenter, b.y1 - b.y0, b.zSize, Math.min(b.y1 - b.y0, b.zSize) / 2, xa, xb));
  }
  const ghost = T(Manifold.union(ghostParts)).translate([0, 0, d.zShift]);
  const bodyOut = phoneBody.translate([0, 0, d.zShift]);

  trash.delete(shifted);
  for (const o of trash) o.delete();
  return { case: shifted, phone: ghost, phoneBody: bodyOut, params: p, dims: { ...d, covers, patterns: patInfo, bumper: bumperInfo } };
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
