// Mesh-based measurements for the phone case and reference phone body.
// Every returned dimension is computed from the Manifold meshes (exact 2D slices + ray intersections),
// never copied from dims (only ph.display.inset is used to locate the glass edge relative to the
// measured phone bounding box, per contract).
//
// No DOM, no Three.js imports (Node-importable).

import { sliceManifold } from './section.js';

const r4 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 1e4) / 1e4);
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * Exact 1D solid intervals along the vertical line x = x0 through a set of 2D polygons [[x, z], ...].
 * Uses half-open crossings so outer contours and holes combine via the even-odd rule.
 */
function solidIntervalsAtX(polygons, x0) {
  const zs = [];
  for (const poly of polygons) {
    const n = poly.length;
    if (n < 3) continue;
    for (let i = 0; i < n; i++) {
      const [x1, z1] = poly[i];
      const [x2, z2] = poly[(i + 1) % n];
      if ((x1 <= x0 && x2 > x0) || (x2 <= x0 && x1 > x0)) {
        const t = (x0 - x1) / (x2 - x1);
        zs.push(z1 + t * (z2 - z1));
      }
    }
  }
  zs.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < zs.length; i += 2) {
    if (zs[i + 1] - zs[i] > 1e-6) out.push([zs[i], zs[i + 1]]);
  }
  return out;
}

/**
 * Exact 1D solid intervals along the horizontal line z = z0 through a set of 2D polygons [[x, z], ...].
 */
function solidIntervalsAtZ(polygons, z0) {
  const xs = [];
  for (const poly of polygons) {
    const n = poly.length;
    if (n < 3) continue;
    for (let i = 0; i < n; i++) {
      const [x1, z1] = poly[i];
      const [x2, z2] = poly[(i + 1) % n];
      if ((z1 <= z0 && z2 > z0) || (z2 <= z0 && z1 > z0)) {
        const t = (z0 - z1) / (z2 - z1);
        xs.push(x1 + t * (x2 - x1));
      }
    }
  }
  xs.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (xs[i + 1] - xs[i] > 1e-6) out.push([xs[i], xs[i + 1]]);
  }
  return out;
}

/**
 * Ordered list of candidate Y positions radiating outward from yReq within [yLo, yHi].
 */
function candidateYs(yReq, yLo, yHi) {
  const clampY = (v) => Math.min(yHi, Math.max(yLo, v));
  const seen = new Set();
  const out = [];
  const add = (v) => {
    if (v < yLo - 1e-6 || v > yHi + 1e-6) return;
    const vv = Math.round(clampY(v) * 1000) / 1000;
    if (!seen.has(vv)) {
      seen.add(vv);
      out.push(vv);
    }
  };
  add(yReq);
  // Fine steps near yReq (to clear narrow pattern holes or slots quickly).
  for (let d = 0.5; d <= 12; d += 0.5) {
    add(yReq + d);
    add(yReq - d);
  }
  // Medium steps across the whole body (to clear buttons, camera, or wide pattern cells).
  const maxSpan = Math.max(yHi - yReq, yReq - yLo);
  for (let d = 13; d <= maxSpan + 1; d += 1.5) {
    add(yReq + d);
    add(yReq - d);
  }
  // Always ensure y = 0 and near-edge flat zones are tested as fallbacks.
  add(0);
  return out;
}

/**
 * Find the widest plane Z and maximum signed extent u = sgn * x of the phone body in a Y cross-section.
 */
function phoneSideExtents(phonePolys, sgn) {
  let uMax = -Infinity;
  for (const poly of phonePolys) {
    for (const [x] of poly) {
      const u = sgn * x;
      if (u > uMax) uMax = u;
    }
  }
  if (!Number.isFinite(uMax) || uMax <= 0) return null;
  let zLo = Infinity;
  let zHi = -Infinity;
  for (const poly of phonePolys) {
    for (const [x, z] of poly) {
      if (sgn * x >= uMax - 0.005) {
        if (z < zLo) zLo = z;
        if (z > zHi) zHi = z;
      }
    }
  }
  if (!Number.isFinite(zLo)) return null;
  return { uMax, zWidest: (zLo + zHi) * 0.5, zFlatLo: zLo, zFlatHi: zHi };
}

/**
 * Measure hook/lip features on the chosen flank (u = sgn * x > 0) from a Y cross-section.
 */
const HOOK_IN = 0.2; // where the hook thickness is measured, in from its tip (mm)
function measureHookOnSlice(casePolys, sgn, uPhoneMax, zWidest, zGlass, glassInset) {
  const uGlass = uPhoneMax - glassInset;
  // Collect all contour points on the chosen flank at or above the glass plane, including
  // exact segment intersections with z = zGlass, so uTip is exact even if a slanted edge crosses zGlass.
  let uTip = Infinity;
  const lipPts = [];
  for (const poly of casePolys) {
    const n = poly.length;
    if (n < 3) continue;
    for (let i = 0; i < n; i++) {
      const [x1, z1] = poly[i];
      const [x2, z2] = poly[(i + 1) % n];
      const u1 = sgn * x1;
      const u2 = sgn * x2;
      if (u1 > 0.5 && z1 >= zGlass - 1e-4) {
        lipPts.push([u1, z1]);
        if (u1 < uTip) uTip = u1;
      }
      if ((z1 < zGlass && z2 > zGlass) || (z2 < zGlass && z1 > zGlass)) {
        const t = (zGlass - z1) / (z2 - z1);
        const ui = u1 + t * (u2 - u1);
        if (ui > 0.5) {
          lipPts.push([ui, zGlass]);
          if (ui < uTip) uTip = ui;
        }
      }
    }
  }
  if (!Number.isFinite(uTip) || !lipPts.length) return null;

  const hookOverlap = uGlass - uTip;

  // Hook vertical thickness HOOK_IN mm in from the inner tip (above zWidest): the very tip is rounded towards
  // the screen, so measuring right on it would only show the last sliver of the edge.
  const uMeas = uTip + HOOK_IN;
  let zTipBot = Infinity;
  let zTipTop = -Infinity;
  let hookThickness = null;
  const ints = solidIntervalsAtX(casePolys, sgn * uMeas).filter(([, hi]) => hi > zWidest + 0.05);
  if (ints.length) {
    const topInt = ints[ints.length - 1];
    zTipBot = topInt[0];
    zTipTop = topInt[1];
    hookThickness = zTipTop - zTipBot;
  }

  // Gap under hook: minimum vertical clearance between the glass plane (zGlass) and the
  // underside of the hook over the glass (u in [uTip, uGlass]).
  // If the lip stops outside the glass edge (hookOverlap < -0.05), there is no hook over the glass -> null.
  let hookGap = null;
  let uGapAt = uGlass;
  let zUnderMin = Infinity;
  if (hookOverlap >= -0.05) {
    const uLo = uTip + 0.005;
    const uHi = Math.max(uLo, uGlass);
    const probes = new Set([uLo, uHi]);
    if (uHi - uLo > 0.02) {
      for (let k = 1; k < 8; k++) probes.add(uLo + ((uHi - uLo) * k) / 8);
      for (const [u] of lipPts) {
        if (u > uLo && u < uHi) probes.add(u);
      }
    }
    for (const u of probes) {
      const ints = solidIntervalsAtX(casePolys, sgn * u).filter(([, hi]) => hi > zWidest + 0.1);
      if (!ints.length) continue;
      // The hook is the solid interval above the phone cavity (highest interval above zWidest).
      const hookInt = ints[ints.length - 1];
      if (hookInt[0] < zUnderMin) {
        zUnderMin = hookInt[0];
        uGapAt = u;
      }
    }
    if (Number.isFinite(zUnderMin)) {
      hookGap = zUnderMin - zGlass;
    }
  }

  return {
    uTip,
    uMeas,
    uGlass,
    zTipBot: Number.isFinite(zTipBot) ? zTipBot : zGlass,
    zTipTop: Number.isFinite(zTipTop) ? zTipTop : zGlass,
    hookOverlap,
    hookGap,
    uGapAt,
    zUnderMin: Number.isFinite(zUnderMin) ? zUnderMin : null,
    hookThickness,
  };
}

/**
 * Measure all key dimensions directly from the Manifold meshes of a built model.
 * Contract:
 *   measureModel(model, { y = 0, side = 'right' } = {}) ->
 *   { phoneThickness, backThickness, wallThickness, hookOverlap, hookGap,
 *     clearanceSide, clearanceBack, hookThickness, segments, warnings }
 */
export function measureModel(model, { y = 0, side = 'right' } = {}) {
  const warnings = [];
  const segments = {};
  const empty = {
    phoneThickness: null,
    backThickness: null,
    wallThickness: null,
    hookOverlap: null,
    hookGap: null,
    clearanceSide: null,
    clearanceBack: null,
    hookThickness: null,
    segments,
    warnings,
  };
  if (!model || !model.case || !model.phoneBody) {
    warnings.push('Model meshes are missing.');
    return empty;
  }

  const flank = side === 'left' ? 'left' : 'right';
  const sgn = flank === 'left' ? -1 : 1;
  const glassInset = model.dims?.ph?.display?.inset ?? 0;

  const phoneBB = model.phoneBody.boundingBox();
  const caseBB = model.case.boundingBox();
  const zPhoneMinBB = phoneBB.min[2];
  const zPhoneMaxBB = phoneBB.max[2];
  const zCaseMinBB = caseBB.min[2];
  const uPhoneEdgeBB = flank === 'left' ? -phoneBB.min[0] : phoneBB.max[0];

  const yLo = phoneBB.min[1] + 1.5;
  const yHi = phoneBB.max[1] - 1.5;
  const yReq = Number.isFinite(y) ? y : 0;

  // Cache 2D Y-slices for this measurement call.
  const sliceCache = new Map();
  const getSlices = (yv) => {
    const key = Math.round(yv * 1000);
    let entry = sliceCache.get(key);
    if (!entry) {
      entry = {
        casePolys: sliceManifold(model.case, 'y', yv),
        phonePolys: sliceManifold(model.phoneBody, 'y', yv),
      };
      sliceCache.set(key, entry);
    }
    return entry;
  };

  const cands = candidateYs(yReq, yLo, yHi);

  // ---------- 1. Back axis (x = 0): phoneThickness, backThickness, clearanceBack ----------
  let phoneThickness = null;
  let backThickness = null;
  let clearanceBack = null;
  let zGlassMeasured = zPhoneMaxBB;
  let backMatch = null;
  let backFallback = null;
  let phoneOnlyMatch = null;

  for (const yTry of cands) {
    const { casePolys, phonePolys } = getSlices(yTry);
    const pInts = solidIntervalsAtX(phonePolys, 0);
    if (pInts.length !== 1) continue;
    const [zP0, zP1] = pInts[0];
    // Require the flat central back and front faces of the phone (away from top/bottom curves).
    if (Math.abs(zP0 - zPhoneMinBB) > 0.03 || Math.abs(zP1 - zPhoneMaxBB) > 0.03) continue;

    if (!phoneOnlyMatch) phoneOnlyMatch = { y: yTry, zP0, zP1 };

    const cInts = solidIntervalsAtX(casePolys, 0).filter(([, hi]) => hi <= zP0 + 0.05);
    if (!cInts.length) continue;
    // Pick the solid layer closest to the phone back (below zP0).
    const [zC0, zC1] = cInts[cInts.length - 1];
    const fullBack = zC0 <= zCaseMinBB + 0.05;
    if (fullBack) {
      backMatch = { y: yTry, zP0, zP1, zC0, zC1 };
      break;
    }
    if (!backFallback || zC1 - zC0 > backFallback.zC1 - backFallback.zC0) {
      backFallback = { y: yTry, zP0, zP1, zC0, zC1 };
    }
  }

  const chosenBack = backMatch || backFallback;
  if (chosenBack) {
    const { y: yB, zP0, zP1, zC0, zC1 } = chosenBack;
    zGlassMeasured = zP1;
    phoneThickness = r4(zP1 - zP0);
    backThickness = r4(zC1 - zC0);
    clearanceBack = r4(zP0 - zC1);
    segments.phoneThickness = { a: [0, yB, zP0], b: [0, yB, zP1], value: phoneThickness };
    segments.backThickness = { a: [0, yB, zC0], b: [0, yB, zC1], value: backThickness };
    segments.clearanceBack = { a: [0, yB, zC1], b: [0, yB, zP0], value: clearanceBack };
    if (Math.abs(yB - yReq) > 1e-3) {
      warnings.push(`Back measurement shifted y from ${r2(yReq)} to ${r2(yB)} mm to avoid an opening or pattern recess.`);
    }
    if (!backMatch) {
      warnings.push('Back plate has a relief recess along the entire centre axis; measured on the thickest remaining web.');
    }
  } else if (phoneOnlyMatch) {
    const { y: yB, zP0, zP1 } = phoneOnlyMatch;
    zGlassMeasured = zP1;
    phoneThickness = r4(zP1 - zP0);
    segments.phoneThickness = { a: [0, yB, zP0], b: [0, yB, zP1], value: phoneThickness };
    warnings.push('No solid back plate found on the phone centre axis (x = 0): backThickness and clearanceBack are n/a.');
  } else {
    warnings.push('Could not intersect the phone body on the centre axis.');
  }

  // ---------- 2. Side wall & hook (flank = side): wallThickness, clearanceSide, hook* ----------
  let wallThickness = null;
  let clearanceSide = null;
  let hookOverlap = null;
  let hookGap = null;
  let hookThickness = null;

  let sideMatch = null;
  let sideAnyClean = null;
  for (const yTry of cands) {
    const { casePolys, phonePolys } = getSlices(yTry);
    const pe = phoneSideExtents(phonePolys, sgn);
    if (!pe || pe.uMax < uPhoneEdgeBB - 0.025) continue;

    // Sample wall intervals at zWidest (with a tiny fallback offset if a vertex sits exactly on zWidest).
    let xInts = solidIntervalsAtZ(casePolys, pe.zWidest);
    if (!xInts.length) xInts = solidIntervalsAtZ(casePolys, pe.zWidest + 1e-4);

    // Keep intervals on the chosen flank (u = sgn * x > 0) beyond the mid-width.
    const uInts = xInts
      .map(([a, b]) => (sgn > 0 ? [a, b] : [-b, -a]))
      .filter(([u0, u1]) => u0 > 0 && u1 > pe.uMax * 0.5);

    // Must be a single solid wall (0 = cutout/pattern hole, >= 2 = hollow bumper pocket).
    if (uInts.length !== 1) continue;
    const [uIn, uOut] = uInts[0];
    if (uIn < pe.uMax - 0.05 || uOut - uIn < 0.1) continue;

    // Detect if this slice lies on a button cover pocket/bump or a corner bumper taper:
    // on a plain vertical wall, uOut at zWidest matches uOut slightly above/below, and there is no
    // outward bump protrusion. If yTry is a fallback away from yReq, also avoid local step-outs.
    const hook = measureHookOnSlice(casePolys, sgn, pe.uMax, pe.zWidest, zGlassMeasured, glassInset);
    const cand = { y: yTry, pe, uIn, uOut, hook };
    if (!sideAnyClean) sideAnyClean = cand;
    if (hook) {
      sideMatch = cand;
      break;
    }
  }

  const chosenSide = sideMatch || sideAnyClean;
  if (chosenSide) {
    const { y: yS, pe, uIn, uOut, hook } = chosenSide;
    wallThickness = r4(uOut - uIn);
    clearanceSide = r4(uIn - pe.uMax);
    segments.wallThickness = {
      a: [sgn * uIn, yS, pe.zWidest],
      b: [sgn * uOut, yS, pe.zWidest],
      value: wallThickness,
    };
    segments.clearanceSide = {
      a: [sgn * pe.uMax, yS, pe.zWidest],
      b: [sgn * uIn, yS, pe.zWidest],
      value: clearanceSide,
    };

    if (Math.abs(yS - yReq) > 1e-3) {
      warnings.push(`Side measurement (${flank}) shifted y from ${r2(yReq)} to ${r2(yS)} mm to avoid an opening, corner, or hollow pocket.`);
    }

    if (hook) {
      hookOverlap = r4(hook.hookOverlap);
      hookThickness = r4(hook.hookThickness);
      hookGap = r4(hook.hookGap);

      // Place hookOverlap along the top of the lip so it never collides visually with hookGap below.
      const zOverlapSeg = hook.zTipTop;
      segments.hookOverlap = {
        a: [sgn * hook.uGlass, yS, zOverlapSeg],
        b: [sgn * hook.uTip, yS, zOverlapSeg],
        value: hookOverlap,
      };
      if (hookThickness != null) {
        segments.hookThickness = {
          a: [sgn * hook.uMeas, yS, hook.zTipBot],
          b: [sgn * hook.uMeas, yS, hook.zTipTop],
          value: hookThickness,
        };
      }
      if (hookGap != null && hook.zUnderMin != null) {
        segments.hookGap = {
          a: [sgn * hook.uGapAt, yS, zGlassMeasured],
          b: [sgn * hook.uGapAt, yS, hook.zUnderMin],
          value: hookGap,
        };
      } else {
        warnings.push(`Lip stops ${r2(-hook.hookOverlap)} mm outside the glass edge; hookGap is n/a.`);
      }
    } else {
      warnings.push(`Could not detect a screen lip/hook on the ${flank} side.`);
    }
  } else {
    warnings.push(`No solid side wall found on the ${flank} flank: wallThickness, clearanceSide, and hook metrics are n/a.`);
  }

  return {
    phoneThickness,
    backThickness,
    wallThickness,
    hookOverlap,
    hookGap,
    clearanceSide,
    clearanceBack,
    hookThickness,
    segments,
    warnings,
  };
}

/**
 * Corner air chamber, measured on a horizontal slice of the case at height z (model frame).
 * A ray leaves the corner along its 45 degree diagonal (top right for side 'right', top left for 'left')
 * and every crossing with the slice contours is collected: cavity wall, chamber inner face, chamber outer
 * face, outside of the case. Nothing is copied from dims except where the corner is (phone size and the
 * extent of Apple's corner table) and the nominal values the panel compares against.
 */
export function measureCorner(model, { z, side = 'right' } = {}) {
  const warnings = [];
  const segments = {};
  const out = { innerSkin: null, airChamber: null, outerSkin: null, cornerWall: null, chambers: 0, z, segments, warnings };
  if (!model || !model.case || !model.dims) {
    warnings.push('Model meshes are missing.');
    return out;
  }
  const d = model.dims;
  const zc = Number.isFinite(z) ? z : (d.zShift ?? 0) + (d.zWidest ?? d.D / 2) + 0.5;
  out.z = r4(zc);
  const polys = sliceManifold(model.case, 'z', zc);
  if (!polys.length) {
    warnings.push(`No case material at z = ${zc.toFixed(1)} mm.`);
    return out;
  }
  // Holes are clockwise. Air chambers are the holes lying wholly inside a corner square (the phone cavity
  // is not always a closed hole: a side button opening can break the ring at this height).
  const area = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length]; a += x0 * y1 - x1 * y0; } return a / 2; };
  const ext = Math.max(...(d.ph?.outlineCorner ?? [[0, 0]]).flat());
  const inCorner = (poly) => poly.every(([x, y]) => Math.abs(x) > d.W / 2 - ext - 1 && Math.abs(y) > d.H / 2 - ext - 1);
  out.chambers = polys.filter((p) => area(p) < -0.05 && inCorner(p)).length;

  const sgn = side === 'left' ? -1 : 1;
  const ox = sgn * (d.W / 2 - ext), oy = d.H / 2 - ext;
  const dx = sgn * Math.SQRT1_2, dy = Math.SQRT1_2;
  const ts = [];
  for (const poly of polys) {
    for (let i = 0, n = poly.length; i < n; i++) {
      const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % n];
      const ex = x2 - x1, ey = y2 - y1, den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((x1 - ox) * ey - (y1 - oy) * ex) / den;
      const u = ((x1 - ox) * dy - (y1 - oy) * dx) / den;
      if (t > 0 && u >= 0 && u < 1) ts.push(t);
    }
  }
  ts.sort((a, b) => a - b);
  const P = (t) => [ox + dx * t, oy + dy * t, zc];
  const seg = (name, t0, t1) => {
    const v = r4(t1 - t0);
    segments[name] = { a: P(t0), b: P(t1), value: v };
    return v;
  };
  if (ts.length === 2) {
    out.cornerWall = seg('cornerWall', ts[0], ts[1]);
    warnings.push(`No air chamber on the corner diagonal at z = ${zc.toFixed(1)} mm: this corner is solid here.`);
  } else if (ts.length >= 4) {
    out.innerSkin = seg('innerSkin', ts[0], ts[1]);
    out.airChamber = seg('airChamber', ts[1], ts[2]);
    out.outerSkin = seg('outerSkin', ts[2], ts[3]);
    out.cornerWall = r4(ts[3] - ts[0]);
    segments.cornerWall = { a: P(ts[0]), b: P(ts[3]), value: out.cornerWall };
    if (ts.length > 4) warnings.push(`${ts.length} contour crossings on the corner diagonal (expected 4).`);
  } else {
    warnings.push(`Unexpected corner section (${ts.length} crossings on the diagonal).`);
  }
  return out;
}

/**
 * Camera ring, from the meshes: how far it stands out of the case back, how far the lenses sit inside its face,
 * and the phone lying on its back on a table: it rests on the lowest support line of case + ring in the
 * y-z plane under its middle (the cover's bottom edge and the ring), and the lowest lens is lensToTable above it.
 * Returns null without a ring.
 */
export function measureRing(model) {
  if (!model || !model.ring) return null;
  const pts = [];
  for (const man of [model.case, model.ring]) {
    const g = man.getMesh();
    for (let i = 0; i < g.vertProperties.length; i += g.numProp) pts.push([g.vertProperties[i + 1], g.vertProperties[i + 2]]);
  }
  // lower convex hull in (y, z)
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const hull = [];
  for (const q of pts) {
    while (hull.length >= 2) {
      const a = hull[hull.length - 2], b = hull[hull.length - 1];
      if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) <= 0) hull.pop(); else break;
    }
    hull.push(q);
  }
  // the edge under the phone's middle (y = 0)
  let k = 0;
  while (k < hull.length - 2 && hull[k + 1][0] < 0) k++;
  const [a, b] = [hull[k], hull[k + 1]];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ny = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L; // up, off the table
  const above = (y, z) => (y - a[0]) * ny + (z - a[1]) * nz;
  const ringMin = model.ring.boundingBox().min[2];
  const g = model.phone.getMesh();
  let lens = Infinity, lensFace = Infinity;
  for (let i = 0; i < g.vertProperties.length; i += g.numProp) {
    const y = g.vertProperties[i + 1], z = g.vertProperties[i + 2];
    if (z > 0) continue; // only what stands out of the case back
    lens = Math.min(lens, above(y, z));
    lensFace = Math.min(lensFace, z - ringMin);
  }
  return {
    ringOut: r4(-ringMin),
    lensOverRingFace: r4(lensFace),
    lensToTable: r4(lens),
    tiltDeg: r2((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI),
    restsOn: [r2(a[0]), r2(b[0])],
  };
}
