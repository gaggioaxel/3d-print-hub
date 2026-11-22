// 2D pattern generators for the phone case (back plate and side walls). Pure 2D: every pattern comes out
// as ONE CrossSection (all cells in a single polygon set) that geometry.js extrudes once and subtracts once.
//
// Cell patterns (hex, circles, diamonds, squares, triangles, ribs, slots, dots) are placed on a lattice and a
// cell is kept only if it lies completely inside the allowed region (cut cells are dropped: no slivers);
// the lattice offset with the most cells wins, which centres the pattern. Stripe patterns (lines, waves,
// chevrons) are segmented ribbons clipped to the region, and clipped pieces below a minimum size are dropped.

export const BACK_PATTERNS = ['none', 'hex', 'circles', 'diamonds', 'squares', 'triangles', 'lines', 'waves'];
export const SIDE_PATTERNS = ['none', 'ribs', 'slots', 'dots', 'chevrons', 'waves'];
export const PATTERN_MODES = ['through', 'relief'];
export const MAX_CELLS = 900; // cap on the number of cells in one pattern (keeps builds fast)

const S3 = Math.sqrt(3);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const reg = (n, R, a0) => Array.from({ length: n }, (_, i) => {
  const a = a0 + (2 * Math.PI * i) / n;
  return [R * Math.cos(a), R * Math.sin(a)];
});

// Rounded-rectangle signed distance (negative inside), centred at the origin.
export const sdRR = (x, y, hw, hh, rad) => {
  const qx = Math.abs(x) - (hw - rad), qy = Math.abs(y) - (hh - rad);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;
};

// A hexagon-ended vertical slot (45 degree ends: prints without supports), width w, total height h.
const slotPoly = (w, h) => {
  const t = Math.max(h / 2 - w / 2, 0);
  return [[w / 2, -t], [w / 2, t], [0, h / 2], [-w / 2, t], [-w / 2, -t], [0, -h / 2]];
};

// Lattice description: basis a, b, motifs (offset + polygon around its centre), circumradius rc.
function lattice(kind, size, web) {
  const P = size + web;
  switch (kind) {
    case 'hex': return { a: [P, 0], b: [P / 2, (P * S3) / 2], motifs: [{ o: [0, 0], poly: reg(6, size / S3, Math.PI / 6) }], rc: size / S3 };
    case 'circles': return { a: [P, 0], b: [P / 2, (P * S3) / 2], motifs: [{ o: [0, 0], poly: reg(clamp(Math.round(6 + size * 1.5), 12, 28), size / 2, 0) }], rc: size / 2 };
    case 'diamonds': {
      const Q = size + web * Math.SQRT2;
      return { a: [Q, 0], b: [0, Q], motifs: [{ o: [0, 0], poly: reg(4, size / 2, 0) }, { o: [Q / 2, Q / 2], poly: reg(4, size / 2, 0) }], rc: size / 2 };
    }
    case 'squares': return { a: [P, 0], b: [0, P], motifs: [{ o: [0, 0], poly: reg(4, size / Math.SQRT2, Math.PI / 4) }], rc: size / Math.SQRT2 };
    case 'triangles': {
      const L = size + S3 * web, h = (L * S3) / 2;
      return {
        a: [L, 0], b: [L / 2, h],
        motifs: [{ o: [0, 0], poly: reg(3, size / S3, Math.PI / 2) }, { o: [L / 2, h / 3], poly: reg(3, size / S3, -Math.PI / 2) }],
        rc: size / S3,
      };
    }
    default: return null;
  }
}
const cellArea = (lat) => Math.abs(lat.a[0] * lat.b[1] - lat.a[1] * lat.b[0]) / lat.motifs.length;

// All accepted cells of a lattice shifted by `off` inside bbox [x0,x1,y0,y1].
function enumerate(lat, bbox, off, accept) {
  const [ax, ay] = lat.a, [bx, by] = lat.b;
  const det = ax * by - ay * bx;
  const ij = (x, y) => [(by * x - bx * y) / det, (-ay * x + ax * y) / det];
  let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
  for (const [x, y] of [[bbox[0], bbox[2]], [bbox[1], bbox[2]], [bbox[0], bbox[3]], [bbox[1], bbox[3]]]) {
    const [i, j] = ij(x - off[0], y - off[1]);
    i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
  }
  const out = [];
  for (let j = Math.floor(j0) - 2; j <= Math.ceil(j1) + 2; j++) {
    for (let i = Math.floor(i0) - 2; i <= Math.ceil(i1) + 2; i++) {
      for (const m of lat.motifs) {
        const cx = off[0] + i * ax + j * bx + m.o[0], cy = off[1] + i * ay + j * by + m.o[1];
        if (cx < bbox[0] - lat.rc || cx > bbox[1] + lat.rc || cy < bbox[2] - lat.rc || cy > bbox[3] + lat.rc) continue;
        const verts = m.poly.map(([x, y]) => [cx + x, cy + y]);
        if (accept(verts, cx, cy, lat.rc)) out.push(verts);
      }
    }
  }
  return out;
}

// Picks the lattice shift (0, a/2, b/2, (a+b)/2 around `centre`) that fits the most cells.
function bestCells(lat, bbox, centre, accept) {
  const [ax, ay] = lat.a, [bx, by] = lat.b;
  const shifts = [[0, 0], [ax / 2, ay / 2], [bx / 2, by / 2], [(ax + bx) / 2, (ay + by) / 2]];
  let best = null;
  for (const s of shifts) {
    const cells = enumerate(lat, bbox, [centre[0] + s[0], centre[1] + s[1]], accept);
    if (!best || cells.length > best.length) best = cells;
  }
  return best;
}

// Polygon of a ribbon y = yc + f(x) +- vt/2 for x in [xs, xe], with extra knots every knotStep.
function ribbon(f, xs, xe, yc, vt, knotStep) {
  const xsK = [xs];
  for (let k = Math.floor(xs / knotStep) + 1; k * knotStep < xe - 1e-9; k++) if (k * knotStep > xs + 1e-9) xsK.push(k * knotStep);
  xsK.push(xe);
  const low = xsK.map((x) => [x, yc + f(x) - vt / 2]);
  const up = xsK.map((x) => [x, yc + f(x) + vt / 2]).reverse();
  return [...low, ...up];
}

// Parallel segmented ribbons covering bbox, rows symmetric about `centre`. rowFn(yc) -> f; stagger alternates rows.
function ribbonRows(bbox, centre, o) {
  const { pitch, vt, segLen, gap, f, knotStep } = o;
  const polys = [];
  const nRows = Math.ceil((bbox[3] - bbox[2]) / pitch) + 3;
  const segPitch = segLen + gap;
  // rows centred on the middle (odd count: a row on the centre line, even: two rows around it)
  const odd = o.oddRows ?? true;
  for (let k = -nRows; k <= nRows; k++) {
    const yc = centre[1] + (k + (odd ? 0 : 0.5)) * pitch;
    if (yc < bbox[2] - vt || yc > bbox[3] + vt) continue;
    const phase = (Math.abs(k) % 2) * (segPitch / 2);
    const nSeg = Math.ceil((bbox[1] - bbox[0]) / segPitch) + 2;
    for (let j = -nSeg; j <= nSeg; j++) {
      const xc = centre[0] + j * segPitch + phase;
      const xs = xc - segLen / 2, xe = xc + segLen / 2;
      if (xe < bbox[0] || xs > bbox[1]) continue;
      polys.push(ribbon(f, xs, xe, yc, vt, knotStep));
    }
  }
  return polys;
}

function rectCS(CrossSection, T, x0, x1, y0, y1) {
  return T(CrossSection.square([x1 - x0, y1 - y0]).translate([x0, y0]));
}

// Clips polygons to a region, decomposes and keeps pieces that pass the minimum feature size.
function clipAndFilter(wasm, T, polys, region, minW, minH, minArea) {
  const { CrossSection } = wasm;
  if (!polys.length) return { cs: null, count: 0, area: 0 };
  const raw = T(new CrossSection(polys, 'NonZero'));
  const clipped = T(raw.intersect(region));
  const pieces = clipped.decompose();
  const kept = [];
  for (const p of pieces) {
    const b = p.bounds();
    const w = b.max[0] - b.min[0], h = b.max[1] - b.min[1];
    if (w >= minW && h >= minH && p.area() >= minArea) kept.push(p); else p.delete();
  }
  if (!kept.length) return { cs: null, count: 0, area: 0 };
  const cs = T(CrossSection.compose(kept));
  for (const p of kept) p.delete();
  return { cs, count: kept.length, area: cs.area() };
}

// Cap on the cell count: returns the size to use (the requested one unless the cap bites).
function capSize(kind, size, web, area, build) {
  const est = area / cellArea(build(kind, size, web));
  if (est <= MAX_CELLS) return { size, capped: false };
  const f = Math.sqrt(est / MAX_CELLS);
  return { size: Math.round(((size + web) * f - web) * 10) / 10, capped: true };
}

// ---------- Back pattern ----------
// o: { kind, size, web, hw, hh, rad (allowed outline, rounded rectangle about the origin),
//      keeps: [{ cx, cy, hw, hh, rad }] (rounded-rectangle keep-outs, already grown by the margin) }
// Returns { cs (CrossSection | null), count, size, capped, area }.
export function buildBackPattern(wasm, T, o) {
  const { CrossSection } = wasm;
  const { kind, web, hw, hh, rad, keeps } = o;
  if (kind === 'none' || hw <= 1 || hh <= 1) return { cs: null, count: 0, size: o.size, capped: false, area: 0 };
  let size = o.size, capped = false;
  const outlineArea = 4 * hw * hh;
  const rrect = (cx, cy, w, h, r) => {
    const rr = Math.min(r, Math.min(w, h) / 2 - 1e-3);
    return T(T(T(CrossSection.square([Math.max(w - 2 * rr, 0.02), Math.max(h - 2 * rr, 0.02)], true)).offset(rr, 'Round', 2, 64)).translate([cx, cy]));
  };
  if (kind === 'lines' || kind === 'waves') {
    let region = rrect(0, 0, 2 * hw, 2 * hh, rad);
    for (const k of keeps) region = T(region.subtract(rrect(k.cx, k.cy, 2 * k.hw, 2 * k.hh, k.rad)));
    const seg = clamp(8 * size, 18, 40);
    const bbox = [-hw, hw, -hh, hh];
    let polys;
    if (kind === 'lines') {
      const P = size + web;
      const n = Math.floor((2 * hw + web) / P);
      polys = [];
      const segPitch = seg + web;
      for (let k = -Math.ceil(n / 2) - 1; k <= Math.ceil(n / 2) + 1; k++) {
        const xc = (k + (n % 2 ? 0 : 0.5)) * P;
        const phase = (Math.abs(k) % 2) * (segPitch / 2);
        for (let j = -Math.ceil((2 * hh) / segPitch) - 1; j <= Math.ceil((2 * hh) / segPitch) + 1; j++) {
          const yc = j * segPitch + phase;
          if (yc + seg / 2 < -hh || yc - seg / 2 > hh) continue;
          polys.push([[xc - size / 2, yc - seg / 2], [xc + size / 2, yc - seg / 2], [xc + size / 2, yc + seg / 2], [xc - size / 2, yc + seg / 2]]);
        }
      }
    } else {
      const A = 0.6 * size, lam = Math.max(8 * size, 24);
      const cm = 1 / Math.sqrt(1 + (2 * Math.PI * A / lam) ** 2);
      const pitch = size + web / cm;
      const n = Math.floor((2 * hh + web) / pitch);
      polys = ribbonRows(bbox, [0, 0], {
        pitch, vt: size, segLen: seg, gap: web, f: (x) => A * Math.sin((2 * Math.PI * x) / lam), knotStep: lam / 16, oddRows: n % 2 === 1,
      });
    }
    const res = clipAndFilter(wasm, T, polys, region, 0.95 * size, 0.95 * size, 2 * size * size);
    return { cs: res.cs, count: res.count, size, capped: false, area: res.area };
  }
  // Cell patterns.
  ({ size, capped } = capSize(kind, size, web, outlineArea, lattice));
  const lat = lattice(kind, size, web);
  const accept = (verts, cx, cy, rc) => {
    for (const [x, y] of verts) if (sdRR(x, y, hw, hh, rad) > -1e-6) return false;
    for (const k of keeps) if (sdRR(cx - k.cx, cy - k.cy, k.hw, k.hh, k.rad) < rc) return false;
    return true;
  };
  const cells = bestCells(lat, [-hw, hw, -hh, hh], [0, 0], accept);
  if (!cells.length) return { cs: null, count: 0, size, capped, area: 0 };
  const cs = T(new CrossSection(cells, 'NonZero'));
  return { cs, count: cells.length, size, capped, area: cs.area() };
}

// ---------- Side pattern ----------
// o: { kind, mode, size, spacing, u0, u1, z0, z1 (allowed band), keeps: [{ u0, u1, z0, z1 }] (grown by the margin) }
export function buildSidePattern(wasm, T, o) {
  const { CrossSection } = wasm;
  const { kind, mode, spacing, u0, u1, z0, z1, keeps } = o;
  const empty = (size = o.size, note = null) => ({ cs: null, count: 0, size, area: 0, note });
  const bandH = z1 - z0, bandW = u1 - u0;
  if (kind === 'none' || bandH < 1.2 || bandW < 3) return empty(o.size, bandH < 1.2 ? 'band too short' : null);
  let size = o.size;
  let note = null;
  const bbox = [u0, u1, z0, z1];
  const centre = [(u0 + u1) / 2, (z0 + z1) / 2];
  const accept = (verts) => {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const [x, y] of verts) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
    if (a < u0 - 1e-6 || b > u1 + 1e-6 || c < z0 - 1e-6 || d > z1 + 1e-6) return false;
    for (const k of keeps) if (!(b <= k.u0 || a >= k.u1 || d <= k.z0 || c >= k.z1)) return false;
    return true;
  };
  const region = () => {
    let r = rectCS(CrossSection, T, u0, u1, z0, z1);
    for (const k of keeps) r = T(r.subtract(rectCS(CrossSection, T, k.u0, k.u1, k.z0, k.z1)));
    return r;
  };
  const cellsToCS = (cells) => {
    if (!cells.length) return empty(size, note);
    const cs = T(new CrossSection(cells, 'NonZero'));
    return { cs, count: cells.length, size, area: cs.area(), note };
  };
  if (kind === 'ribs' || kind === 'slots') {
    const w = size, P = w + spacing;
    let hs = bandH;
    if (kind === 'slots') hs = Math.min(bandH, 3 * w);
    if (hs < w) return empty(size, 'band too short');
    const rowPitch = kind === 'slots' ? hs + spacing : 4 * bandH + spacing;
    const lat = { a: [P, 0], b: [kind === 'slots' ? P / 2 : 0, rowPitch], motifs: [{ o: [0, 0], poly: slotPoly(w, hs) }], rc: Math.hypot(w, hs) / 2 };
    return cellsToCS(bestCells(lat, bbox, centre, accept));
  }
  if (kind === 'dots') {
    const lat = lattice(mode === 'through' ? 'diamonds' : 'circles', size, spacing);
    return cellsToCS(bestCells(lat, bbox, centre, accept));
  }
  // Stripe patterns: chevrons (zigzag, 45 degree arms) and waves.
  let polys;
  if (kind === 'chevrons') {
    const vtMax = bandH - 0.5;
    if (size * Math.SQRT2 > vtMax) {
      const ns = Math.max(1.2, Math.floor((vtMax / Math.SQRT2) * 10) / 10);
      if (ns < size - 0.05) { size = ns; note = `chevron thickness reduced to ${size} mm to fit the band`; }
    }
    const vt = size * Math.SQRT2;
    const hp = clamp(size * 1.5, 1.5, Math.max(1.5, bandH * 0.4));
    const pitch = (size + spacing) * Math.SQRT2;
    const tri = (x) => hp - Math.abs((((x % (2 * hp)) + 2 * hp) % (2 * hp)) - hp);
    polys = ribbonRows(bbox, [centre[0], centre[1] - hp / 2], {
      pitch, vt, segLen: Math.max(4 * hp, 14), gap: spacing, f: tri, knotStep: hp, oddRows: true,
    });
  } else {
    const A = 0.6 * size, lam = Math.max(8 * size, 24);
    const cm = 1 / Math.sqrt(1 + (2 * Math.PI * A / lam) ** 2);
    polys = ribbonRows(bbox, centre, {
      pitch: size + spacing / cm, vt: size, segLen: clamp(6 * size, 12, 30), gap: spacing,
      f: (x) => A * Math.sin((2 * Math.PI * x) / lam), knotStep: lam / 16, oddRows: true,
    });
  }
  const res = clipAndFilter(wasm, T, polys, region(), 0.9 * size, 0.9 * size, 1.2 * size * size);
  return { cs: res.cs, count: res.count, size, area: res.area, note };
}
