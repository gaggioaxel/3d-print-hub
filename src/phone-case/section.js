// Pure-math section slicing, polygon-with-holes classification, orthographic camera framing,
// and 2D contour snapping. No DOM, no Three.js imports (Node-importable).
//
// Model frame: X = x - W/2, Y = H/2 - y, Z = phone z + dims.zShift (bed z = 0, screen up = +Z).

export const VIEWS = {
  '3d': { id: '3d', label: '3D view', ortho: false, axis: null },
  profile: { id: 'profile', label: 'Profile', ortho: true, axis: 'x' },
  back: { id: 'back', label: 'Back thickness', ortho: true, axis: 'y' },
  wall: { id: 'wall', label: 'Side wall', ortho: true, axis: 'y' },
  hook: { id: 'hook', label: 'Screen hook', ortho: true, axis: 'y' },
  corner: { id: 'corner', label: 'Corner air', ortho: true, axis: 'z' },
};

export const VIEW_IDS = ['3d', 'profile', 'back', 'wall', 'hook', 'corner'];

const VIEW_ALIASES = {
  '3d': '3d',
  '3dview': '3d',
  perspective: '3d',
  profile: 'profile',
  back: 'back',
  backthickness: 'back',
  wall: 'wall',
  side: 'wall',
  sidewall: 'wall',
  hook: 'hook',
  lip: 'hook',
  screenhook: 'hook',
  corner: 'corner',
  cornerair: 'corner',
  air: 'corner',
  airchamber: 'corner',
  bumper: 'corner',
  bumpers: 'corner',
};

export function normalizeViewName(name) {
  const k = String(name ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  return VIEW_ALIASES[k] ?? null;
}

export function normalizeFlank(flank) {
  const s = String(flank ?? '').trim().toLowerCase();
  if (s === 'left' || s === 'l') return 'left';
  if (s === 'right' || s === 'r') return 'right';
  return null;
}

// Column-major 4x4 proper rotations (det = +1) for Manifold.transform() so slice(h) cuts at:
//  - axis 'y': (x, y, z) -> (x, z, -y), so slice(-yCut) yields 2D polygons in (u = x, v = z).
//  - axis 'x': (x, y, z) -> (y, z, x),  so slice(xCut)  yields 2D polygons in (u = y, v = z).
//  - axis 'z': no transform, slice(zCut) yields 2D polygons in (u = x, v = y) (seen from above).
const MAT_SLICE_Y = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];
const MAT_SLICE_X = [0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1];

/**
 * Slice a Manifold solid along the plane Y = cut (axis='y') or X = cut (axis='x').
 * Returns an array of 2D simple polygons [[u, v], ...]:
 *   axis='y' -> u = X, v = Z
 *   axis='x' -> u = Y, v = Z
 *   axis='z' -> u = X, v = Y
 * Deletes every temporary WASM object before returning.
 */
export function sliceManifold(manifold, axis, cut) {
  if (!manifold) return [];
  const bb = manifold.boundingBox();
  const idx = axis === 'x' ? 0 : axis === 'z' ? 2 : 1;
  if (cut < bb.min[idx] - 1e-6 || cut > bb.max[idx] + 1e-6) return [];

  let rotated = null;
  let cs = null;
  try {
    if (axis === 'z') {
      cs = manifold.slice(cut);
    } else if (axis === 'x') {
      rotated = manifold.transform(MAT_SLICE_X);
      cs = rotated.slice(cut);
    } else {
      rotated = manifold.transform(MAT_SLICE_Y);
      cs = rotated.slice(-cut);
    }
    const raw = cs.toPolygons();
    return raw.map((ring) => ring.map(([u, v]) => [u, v]));
  } finally {
    if (cs) cs.delete();
    if (rotated) rotated.delete();
  }
}

export function poly2DTo3D(u, v, axis, cut) {
  if (axis === 'z') return [u, v, cut];
  return axis === 'x' ? [cut, u, v] : [u, cut, v];
}

export function signedArea(poly) {
  let a = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % n];
    a += x0 * y1 - x1 * y0;
  }
  return a * 0.5;
}

export function pointInPolygon(pt, poly) {
  const [px, py] = pt;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Group 2D polygons from Manifold CrossSection.toPolygons() into { outer, holes } shapes.
 * Manifold uses positive signed area (CCW) for outer boundaries and negative (CW) for holes.
 * Each hole is assigned to the smallest enclosing outer contour so nested islands work properly.
 */
export function groupPolygonsWithHoles(polygons) {
  const outers = [];
  const holes = [];
  for (const poly of polygons) {
    if (!poly || poly.length < 3) continue;
    const area = signedArea(poly);
    if (Math.abs(area) < 1e-8) continue;
    if (area > 0) outers.push({ outer: poly, area, holes: [] });
    else holes.push({ poly, area: -area });
  }
  // Sort outers ascending by area so the first containing outer is the tightest enclosing parent.
  outers.sort((a, b) => a.area - b.area);
  for (const h of holes) {
    const sample = h.poly[0];
    const parent = outers.find((o) => o.area > h.area && pointInPolygon(sample, o.outer));
    if (parent) parent.holes.push(h.poly);
  }
  return outers.map(({ outer, holes: hs }) => ({ outer, holes: hs }));
}

/**
 * Slider bounds for the cut plane position along the given axis.
 */
export function cutRange(dims, axis) {
  if (axis === 'z') {
    // Horizontal cut, from just above the bed to just under the lip. Default: a little above the widest
    // point of the phone, where the corner air chambers have their vertical sides.
    const t = dims.outer.thickness;
    const min = 0.5, max = Math.max(min, Math.floor((t - 0.5) * 10) / 10);
    const def = Math.round(((dims.zShift ?? 0) + (dims.zWidest ?? dims.D / 2) + 0.5) * 10) / 10;
    return { min, max, step: 0.1, defaultCut: Math.min(max, Math.max(min, def)) };
  }  const span = axis === 'x' ? dims.outer.width : dims.outer.height;
  const half = Math.max(1, Math.floor((span / 2 - 0.5) * 2) / 2);
  return { min: -half, max: half, step: 0.5, defaultCut: 0 };
}

/**
 * Pure-math camera and clipping plane specification for a section view.
 * Screen orientation: +Z (phone screen) is ALWAYS up.
 * - Cross-section views (axis='y': back, wall, hook): camera looks along +Y from (cx, cut - dist, cz),
 *   so +X is right on screen, -X is left on screen, +Z is up; keeps Y >= cut.
 * - Profile view (axis='x'): camera looks along -X (flank='right') or +X (flank='left') at X = cut,
 *   +Z is up; keeps X <= cut (right) or X >= cut (left).
 */
export function sectionCameraConfig(viewName, dims, { flank = 'right', cut = 0 } = {}) {
  const v = VIEWS[viewName];
  if (!v || !v.ortho) return null;

  const sgn = flank === 'left' ? -1 : 1;
  const outerW = dims.outer.width;
  const outerH = dims.outer.height;
  const outerT = dims.outer.thickness;
  const zShift = dims.zShift ?? 0;
  const zWidest = zShift + (dims.zWidest ?? dims.D / 2);
  const zGlass = zShift + dims.D;
  const lipEff = dims.lipEff ?? dims.p?.lip ?? 1.2;
  const bumper = dims.p?.bumper ?? 0;
  const dist = Math.max(outerH, outerW) * 2.5 + 100;

  let target;
  let halfHeight;
  let halfWidth;
  let position;
  let clipNormal;
  let clipConstant;
  let capOffset;

  let up = [0, 0, 1];
  if (v.axis === 'z') {
    // Corner air: horizontal cut seen from above (screen side), keeps Z <= cut, framed on the top corner of the
    // chosen flank so the chamber and its two skins are big enough to read (zoom out to see all four).
    const ext = Math.max(...(dims.ph?.outlineCorner ?? [[0, 10]]).flat());
    const span = ext * 0.9 + bumper + (dims.sideOut ?? 2);
    target = [sgn * (dims.W / 2 - ext * 0.25), dims.H / 2 - ext * 0.25, cut];
    halfHeight = span;
    halfWidth = span;
    position = [target[0], target[1], cut + dist];
    up = [0, 1, 0];
    clipNormal = [0, 0, -1];
    clipConstant = cut;
    capOffset = [0, 0, 0.004];
  } else if (v.axis === 'x') {
    // Profile: camera on chosen flank looking toward origin across the cut plane X = cut.
    target = [cut, 0, outerT * 0.5];
    halfHeight = Math.max(outerT * 1.45, 16);
    halfWidth = outerH * 0.56;
    if (flank === 'right') {
      position = [cut + dist, target[1], target[2]];
      clipNormal = [-1, 0, 0];
      clipConstant = cut;
      capOffset = [0.004, 0, 0];
    } else {
      position = [cut - dist, target[1], target[2]];
      clipNormal = [1, 0, 0];
      clipConstant = -cut;
      capOffset = [-0.004, 0, 0];
    }
  } else {
    // Cross-section perpendicular to Y, looking along +Y with +Z up.
    if (viewName === 'back') {
      target = [0, cut, outerT * 0.45];
      halfHeight = Math.max(outerT * 0.92, 9);
      halfWidth = Math.max(outerW * 0.34, 18);
    } else if (viewName === 'wall') {
      const xFocus = sgn * (dims.W / 2 + dims.sideOut * 0.35);
      target = [xFocus, cut, zWidest];
      halfHeight = Math.max(outerT * 0.72, 7.5);
      halfWidth = Math.max(dims.sideOut + bumper + 4.5, 8.5);
    } else {
      // 'hook': zoomed on the screen lip / hook detail on the chosen flank
      const xFocus = sgn * (dims.W / 2 - dims.inset * 0.35 + dims.sideOut * 0.25);
      const zFocus = zGlass + lipEff * 0.2;
      target = [xFocus, cut, zFocus];
      halfHeight = Math.max(lipEff * 3.0 + 1.2, 4.2);
      halfWidth = Math.max(dims.sideOut + dims.inset + 3.0, 6.2);
    }
    position = [target[0], cut - dist, target[2]];
    clipNormal = [0, 1, 0];
    clipConstant = -cut;
    capOffset = [0, -0.004, 0];
  }

  return {
    view: viewName,
    axis: v.axis,
    flank,
    cut,
    target,
    position,
    up,
    halfHeight,
    halfWidth,
    near: 1,
    far: dist * 4,
    clipPlane: { normal: clipNormal, constant: clipConstant },
    capOffset,
  };
}

/**
 * Snap a screen-space cursor position [mx, my] to the nearest vertex or edge of 2D cap contours
 * within `thresholdPx` pixels. Vertices get a slight preference when within 1.5 px of an edge hit.
 * `project2DToPx(u, v)` maps a 2D point on the cut plane to [px, py] in canvas pixels.
 * Returns { u, v, px, py, snapped: 'vertex' | 'edge' } or null if nothing is within threshold.
 */
export function snapToContours2D(cursorPx, contours2D, project2DToPx, thresholdPx = 8) {
  const [mx, my] = cursorPx;
  let bestVert = null;
  let bestVertD = thresholdPx;
  let bestEdge = null;
  let bestEdgeD = thresholdPx;

  for (const poly of contours2D) {
    const n = poly.length;
    if (n < 2) continue;
    const projected = new Array(n);
    for (let i = 0; i < n; i++) {
      const [u, v] = poly[i];
      const [px, py] = project2DToPx(u, v);
      projected[i] = [px, py];
      const d = Math.hypot(px - mx, py - my);
      if (d <= bestVertD) {
        bestVertD = d;
        bestVert = { u, v, px, py, snapped: 'vertex' };
      }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [ax, ay] = projected[i];
      const [bx, by] = projected[j];
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      if (len2 < 1e-6) continue;
      let t = ((mx - ax) * dx + (my - ay) * dy) / len2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const qx = ax + t * dx;
      const qy = ay + t * dy;
      const d = Math.hypot(qx - mx, qy - my);
      if (d <= bestEdgeD) {
        bestEdgeD = d;
        const [u0, v0] = poly[i];
        const [u1, v1] = poly[j];
        bestEdge = {
          u: u0 + t * (u1 - u0),
          v: v0 + t * (v1 - v0),
          px: qx,
          py: qy,
          snapped: 'edge',
        };
      }
    }
  }

  // CAD-style priority: any vertex within thresholdPx wins over edge-nearest projection.
  if (bestVert) return bestVert;
  return bestEdge;
}
