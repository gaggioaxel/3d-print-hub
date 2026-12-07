// Dots and click zones on the 3D model: where they are, which settings they open and from where to look at them.
// A spot with a `zone` (one or a list) is drawn as a glowing patch over that part instead of a dot: face (left |
// right | top | bottom | back), u0..u1 and v0..v1 on that face (left/right: y and z; top/bottom: x and z; back: x
// and y), corner radius r, and depth = [inner, outer] distance from the phone's centre plane out through the wall
// (back: z below the back face); or face 'path', a band along the outline (see cornerBand). `soft` zones glow
// fainter (big areas); `frame` (mm) glows only along the rim of a face patch; `hit`, when given, is the clickable area instead of the glowing one.
// Pure data (no DOM, no three.js). Model frame: X right, Y up, Z towards the screen, bed at z = 0.
import { featureLabel } from './phones.js';
import { planOutline, sharpEnd } from './geometry.js';

const isAlwaysOpenB = (b) => b.alwaysOpen === 'switch' || b.alwaysOpen === 'keepout';

export function hotspots(d) {
  const { W, H, D, sideOut: so, zShift: zs } = d, p = d.p, cam = d.ph.camera;
  const mid = zs + D / 2, out = so + (p.bumper || 0);
  const camX = cam.x0 + cam.w / 2 - W / 2, camY = H / 2 - (cam.y0 + cam.h / 2);
  const c0 = d.ph.outlineCorner.reduce((m, q) => (Math.abs(q[0] - q[1]) < Math.abs(m[0] - m[1]) ? q : m))[0];
  const list = [];
  const corner = cornerBand(d);
  for (const [sx, sy, name] of [[1, 1, 'top right'], [-1, 1, 'top left'], [-1, -1, 'bottom left'], [1, -1, 'bottom right']]) {
    const zone = { ...corner, pts: corner.pts.map(([x, y, nx, ny, w]) => [sx * x, sy * y, sx * nx, sy * ny, w]) };
    list.push({ group: 'Corner bumpers', label: `Corner bumper, ${name}`, at: [sx * (W / 2 - c0 + out * Math.SQRT1_2), sy * (H / 2 - c0 + out * Math.SQRT1_2), mid], n: [sx, sy, 0], eye: [sx, sy, 0.9], dist: 75, zone });
  }
  // Side controls: a click zone over each one, from Apple's drawings (the button itself plus a little room; for the
  // always-open ones, the opening the case really has). Plain buttons share the "Side buttons" settings; the silent
  // switch and Camera Control have their own.
  const ZONE_PAD = 0.6;
  const groupOf = (b) => (b.alwaysOpen === 'switch' ? 'Silent switch' : b.alwaysOpen === 'keepout' ? 'Camera Control' : 'Side buttons');
  for (const b of d.ph.buttons) {
    const sx = b.side === 'left' ? -1 : 1;
    const o = isAlwaysOpenB(b) ? (d.openings || []).find((q) => q.face === b.side && (q.names || [q.name]).includes(b.name)) : null;
    const [a0, a1, z0, z1] = o ? [o.a, o.b, o.z0, o.z1] : [b.y0 - ZONE_PAD, b.y1 + ZONE_PAD, b.zCenter - b.zSize / 2 - ZONE_PAD, b.zCenter + b.zSize / 2 + ZONE_PAD];
    const zone = { face: b.side, u0: H / 2 - a1, u1: H / 2 - a0, v0: zs + z0, v1: zs + z1, r: Math.min(o?.r ?? 1.4, (z1 - z0) / 2), depth: [W / 2 - 0.2, W / 2 + so + (o ? 0.25 : 0.8)] }; // covered buttons: over the bump on the membrane
    list.push({ group: groupOf(b), label: groupOf(b) === 'Side buttons' ? `Side button: ${featureLabel(b)}` : featureLabel(b), at: [sx * (W / 2 + so), H / 2 - (b.y0 + b.y1) / 2, zs + b.zCenter], n: [sx, 0, 0], eye: [sx, -0.25, 0.45], dist: 75, zone });
  }
  // Bottom: the charging port and each speaker / microphone row, as the case opens them.
  for (const o of (d.openings || []).filter((q) => q.face === 'bottom')) {
    const zone = { face: 'bottom', u0: o.a - W / 2, u1: o.b - W / 2, v0: zs + o.z0, v1: zs + o.z1, r: Math.min(o.kind === 'port' ? o.src.cornerRadius ?? 1 : 0.8, (o.z1 - o.z0) / 2), depth: [H / 2 - 0.2, H / 2 + so + 0.25] };
    const xc = (o.a + o.b) / 2 - W / 2;
    list.push({ group: 'Bottom opening', label: o.kind === 'port' ? 'Bottom opening: charging port' : `Bottom opening: ${o.label}`, at: [xc, -H / 2 - so, zs + (o.z0 + o.z1) / 2], n: [0, -1, 0], eye: [0.15, -1, 0.35], dist: 70, zone });
  }
  const back = { n: [0, 0, -1], eye: [0, 0.15, -1] };
  // Camera: the camera window on the back (and through the camera ring, which stands out below the back face).
  const cm = p.cameraMargin || 0, ringOut = d.ring?.standsOut || 0;
  const camZone = { face: 'back', u0: cam.x0 - cm - W / 2, u1: cam.x0 + cam.w + cm - W / 2, v0: H / 2 - (cam.y0 + cam.h + cm), v1: H / 2 - (cam.y0 - cm), r: (cam.cornerRadius || 2) + cm, depth: [-0.3, ringOut + 0.25] };
  list.push({ group: 'Camera', label: 'Camera', at: [camX, camY, 0], ...back, dist: 110, zone: { ...camZone, frame: 1.6 }, hit: camZone }); // glows on its rim only
  // The back: picture, text and pattern share one card. It glows only along the back's edge (so it never covers the
  // picture), and the whole back face is clickable.
  const loop = outlineLoop(d);
  const backRing = { face: 'path', closed: true, soft: true, pts: loop, v0: -0.2, v1: 0.2, inner: so - 1.8, base: so, bumper: 0, pad: 0.15 };
  const backHit = { face: 'back', u0: -(W / 2 + so - 1), u1: W / 2 + so - 1, v0: -(H / 2 + so - 1), v1: H / 2 + so - 1, r: c0 * 0.7 + so - 1, depth: [-0.3, 0.1] }; // 1 mm in: not the rim seen from the front
  list.push({ group: 'Back picture and text (engraved)', groups: ['Back picture and text (engraved)', 'Back pattern'], label: 'Back: picture, text and pattern', at: [0, -H * 0.1, 0], ...back, dist: 300, zone: backRing, hit: backHit });
  // Side walls, walls and screen hook: one short glowing stretch each, in the longest free run of its face (clear
  // of the corner bumpers, the buttons and the openings), so no two zones overlap.
  const cy = Math.min(...corner.pts.map((q) => q[1])), cx = Math.min(...corner.pts.map((q) => q[0]));
  const onFace = (f) => list.flatMap((q) => (Array.isArray(q.zone) ? q.zone : [q.zone])).filter((z) => z?.face === f).map((z) => [z.u0, z.u1]);
  const stretch = (half, ends, used, maxLen) => {
    const g = freeRun(-half, half, [[ends, half], [-half, -ends], ...used], 1.5);
    if (!g) return null;
    const c = (g[0] + g[1]) / 2, L = Math.min(maxLen, g[1] - g[0]);
    return [c - L / 2, c + L / 2];
  };
  const band = (face, [u0, u1]) => ({ face, u0, u1, v0: zs + D * 0.3, v1: zs + D * 0.7, r: 1.2, depth: face === 'left' || face === 'right' ? [W / 2 - 0.2, W / 2 + so + 0.12] : [H / 2 - 0.2, H / 2 + so + 0.12], soft: true });
  const sides = ['right', 'left'].map((f) => [f, stretch(H / 2, cy, onFace(f), 34)]).filter((q) => q[1]);
  if (sides.length) list.push({ group: 'Side pattern', label: 'Side pattern (both long sides)', at: [W / 2 + so, -H * 0.22, mid], n: [1, 0, 0], eye: [1, -0.2, 0.35], dist: 150, zone: sides.map(([f, r]) => band(f, r)) });
  const top = stretch(W / 2, cx, onFace('top'), 22);
  list.push({ group: 'Fit and walls', label: 'Fit and walls', at: [0, H / 2 + so, mid], n: [0, 1, 0], eye: [0.2, 1, 0.5], dist: 120, ...(top ? { zone: band('top', top) } : {}) });
  // Screen hook: the rim over the glass along the middle of the bottom edge, from over the glass edge to the outside
  // of the wall, at the top.
  const lipZ = zs + d.zTop, lipX = W * 0.25;
  const lipPts = loop.filter(([x, y, , ny]) => ny < -0.99 && y < 0 && Math.abs(x) <= lipX).sort((a, b) => a[0] - b[0]);
  if (lipPts.length < 2) lipPts.splice(0, lipPts.length, [-lipX, -H / 2, 0, -1, 0], [lipX, -H / 2, 0, -1, 0]);
  else { lipPts.unshift([-lipX, lipPts[0][1], 0, -1, 0]); lipPts.push([lipX, lipPts[lipPts.length - 1][1], 0, -1, 0]); }
  list.push({ group: 'Screen lip', label: 'Screen hook', at: [0, -H / 2 - so / 2, lipZ], n: [0, -0.4, 1], eye: [0.25, -0.9, 0.8], dist: 80,
    zone: { face: 'path', pts: lipPts, v0: lipZ - 1.2, v1: lipZ + 0.2, inner: -((p.lipOverlap || 0) + 0.3), base: so, bumper: 0, pad: 0.2 } });
  return list;
}

// The top-right corner bumper as a band along the phone's real outline (Apple's corner table): the stretch the
// bumper thickens (bumperAngle centred on the diagonal) and its tapering ends, as points [x, y, nx, ny, w] on the
// phone's outline with the outward normal and the share of the bumper thickness there (1 = full). The band runs
// from just inside the wall's outer face to just outside the bumper, over the middle of the wall's height.
function cornerBand(d) {
  const { W, H, D, sideOut: so, zShift: zs } = d, p = d.p;
  const ext = Math.max(...d.ph.outlineCorner.flat()) + 14, ox = W / 2 - ext, oy = H / 2 - ext;
  const pts = planOutline(d.ph).filter(([x, y]) => x > ox && y > oy).sort((a, b) => Math.atan2(a[1] - oy, a[0] - ox) - Math.atan2(b[1] - oy, b[0] - ox));
  const n = pts.length, s = [0], ang = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    ang.push((Math.atan2(-(b[0] - a[0]), b[1] - a[1]) * 180) / Math.PI); // outward normal of the CCW outline: 0 = right edge, 90 = top
    if (i) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const sAt = (deg) => { // arc length where the normal points at deg
    for (let i = 1; i < n; i++) if (ang[i] >= deg) return s[i - 1] + ((s[i] - s[i - 1]) * (deg - ang[i - 1])) / ((ang[i] - ang[i - 1]) || 1);
    return s[n - 1];
  };
  const half = p.bumperAngle / 2, sA = sAt(45 - half), sB = sAt(45 + half);
  const taper = p.bumperEdge === 'sharp' ? sharpEnd(p).extent + 0.3 : Math.min(9, 3 + 2 * p.bumper);
  const weight = (q) => {
    const x = q < sA ? (sA - q) / taper : q > sB ? (q - sB) / taper : 0;
    return x >= 1 ? 0 : 1 - (3 * x * x - 2 * x * x * x);
  };
  const band = [];
  for (let i = 0; i < n; i++) {
    if (s[i] < sA - taper - 0.5 || s[i] > sB + taper + 0.5) continue;
    const r = (ang[i] * Math.PI) / 180;
    band.push([pts[i][0], pts[i][1], Math.cos(r), Math.sin(r), weight(s[i])]);
  }
  return { face: 'path', pts: band, v0: zs + D * 0.15, v1: zs + D * 0.85, inner: so - 0.3, base: so, bumper: p.bumper || 0, pad: 0.3 };
}

// The longest stretch of lo..hi that keeps `pad` clear of every used [a, b] interval, or null.
function freeRun(lo, hi, used, pad) {
  let best = null, at = lo;
  for (const [a, b] of [...used.map(([a, b]) => [a - pad, b + pad]).sort((x, y) => x[0] - y[0]), [hi, hi]]) {
    const end = Math.min(a, hi);
    if (end - at > 1 && (!best || end - at > best[1] - best[0])) best = [at, end];
    at = Math.max(at, b);
  }
  return best;
}

// The whole outline of the phone (Apple's corners and the straight edges), counter-clockwise, as [x, y, nx, ny, 0]
// with the outward normal at each point.
function outlineLoop(d) {
  const pts = planOutline(d.ph), n = pts.length;
  return pts.map(([x, y], i) => {
    const [ax, ay] = pts[(i + n - 1) % n], [bx, by] = pts[(i + 1) % n];
    const tx = bx - ax, ty = by - ay, L = Math.hypot(tx, ty) || 1;
    return [x, y, ty / L, -tx / L, 0];
  });
}

