// Geometry of a box with a hinge (no hardware). Two hinge types:
//   'print-in-place': 4 joints (base | lid | base knuckles with a pin), printed
//     assembled with the lid opened by 180° so it lies flat next to the base;
//   'snap': 4 C-shaped clips on the base and pins on the lid; base and lid are
//     printed separately (lid upside down) and pushed together.
// Axes: X = width, Y = depth (front = -Y, back = +Y), Z = up.
// All sizes in mm. The lid is modelled closed; the hinge rotates around the X
// axis through (y = axis.y, z = axis.z).

export const DEFAULTS = {
  width: 100,
  depth: 100,
  height: 30,
  thickness: 2,
  radius: 6,
  fillet: 2,
  wave: true,
  waveAmp: 0.8,
  wavePeriod: 6,
  clearance: 0.35,
  latch: true,
  // 'flap': simple flexible flap with a hook; 'guarded': flap with guide rails
  // on the base and a slit tongue carrying the hook (only used when latch is on).
  latchStyle: 'flap',
  hinge: 'print-in-place',
  // Insert: a separate tray that sits inside the (empty) box and carries the
  // compartments.
  insert: true,
  insertWall: 1.2,
  insertGap: 0.4,
  // Insert dividers as segments, in 0..1 fractions of the insert interior:
  //   { axis: 'X', f, a, b }  vertical at x = f, from y = a to y = b
  //   { axis: 'Y', f, a, b }  horizontal at y = f, from x = a to x = b
  // with an optional handle: { c, len } (centre of the finger slot along the
  // segment 0..1, slot length in mm). When missing, the layout starts with a
  // central divider along the long side that works as a handle. The older
  // dividersX / dividersY / handles format is accepted and converted.
  walls: undefined,
};

// Compartments formed by the segments: rectangles { x0, x1, y0, y1 } in
// fractions. For a point, find the closest dividers enclosing it in the four
// directions; layouts made by splitting compartments are always rectangular.
export function cellAt(walls, px, py) {
  const e = 1e-6;
  let x0 = 0, x1 = 1, y0 = 0, y1 = 1;
  for (const w of walls) {
    if (w.axis === 'X' && w.a - e <= py && py <= w.b + e) {
      if (w.f < px && w.f > x0) x0 = w.f;
      if (w.f > px && w.f < x1) x1 = w.f;
    } else if (w.axis === 'Y' && w.a - e <= px && px <= w.b + e) {
      if (w.f < py && w.f > y0) y0 = w.f;
      if (w.f > py && w.f < y1) y1 = w.f;
    }
  }
  return { x0, x1, y0, y1 };
}
export function cellsOf(walls) {
  const xs = [0, 1], ys = [0, 1];
  for (const w of walls) {
    (w.axis === 'X' ? xs : ys).push(w.f);
    (w.axis === 'X' ? ys : xs).push(w.a, w.b);
  }
  const ux = [...new Set(xs)].sort((a, b) => a - b), uy = [...new Set(ys)].sort((a, b) => a - b);
  const out = new Map();
  for (let i = 0; i < ux.length - 1; i++) {
    for (let j = 0; j < uy.length - 1; j++) {
      if (ux[i + 1] - ux[i] < 1e-4 || uy[j + 1] - uy[j] < 1e-4) continue;
      const c = cellAt(walls, (ux[i] + ux[i + 1]) / 2, (uy[j] + uy[j + 1]) / 2);
      out.set([c.x0, c.x1, c.y0, c.y1].map((v) => v.toFixed(5)).join(), c);
    }
  }
  return [...out.values()];
}

export const LIMITS = {
  width: [40, 300, 1],
  depth: [40, 300, 1],
  height: [16, 150, 1],
  thickness: [1.2, 4, 0.1],
  radius: [1, 30, 0.5],
  fillet: [0, 5, 0.1],
  waveAmp: [0.3, 1.5, 0.05],
  wavePeriod: [3, 15, 0.5],
  clearance: [0.2, 0.6, 0.05],
  insertWall: [0.8, 3, 0.1],
  insertGap: [0.2, 1, 0.05],
};

export const HINGES = ['print-in-place', 'snap'];
// Accepts a few spellings; returns null when not recognised.
export function normalizeHinge(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (['print-in-place', 'printinplace', 'pip', 'pin', 'print'].includes(s)) return 'print-in-place';
  if (['snap', 'snap-on', 'snapon', 'clip', 'snap-on-clip'].includes(s)) return 'snap';
  return null;
}

export const LATCH_STYLES = ['flap', 'guarded'];
// Accepts a few spellings; returns null when not recognised.
export function normalizeLatchStyle(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (['flap', 'simple', 'simple-flap', 'plain'].includes(s)) return 'flap';
  if (['guarded', 'tongue', 'guarded-tongue', 'guard', 'rails'].includes(s)) return 'guarded';
  return null;
}

const SEG = 64;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function sanitize(p) {
  const q = { ...DEFAULTS, ...p };
  for (const [k, [a, b]] of Object.entries(LIMITS)) {
    const v = Number(q[k]);
    q[k] = clamp(Number.isFinite(v) ? v : DEFAULTS[k], a, b);
  }
  q.wave = !!q.wave;
  q.latch = !!q.latch;
  q.insert = !!q.insert;
  q.hinge = normalizeHinge(q.hinge) ?? DEFAULTS.hinge;
  q.latchStyle = normalizeLatchStyle(q.latchStyle) ?? DEFAULTS.latchStyle;
  const fr = (arr) =>
    (Array.isArray(arr) ? arr : [])
      .map(Number)
      .filter((f) => Number.isFinite(f) && f > 0.01 && f < 0.99)
      .sort((a, b) => a - b);
  if (!Array.isArray(q.walls)) {
    // Convert from the old grid format.
    const walls = [
      ...fr(q.dividersX).map((f) => ({ axis: 'X', f, a: 0, b: 1 })),
      ...fr(q.dividersY).map((f) => ({ axis: 'Y', f, a: 0, b: 1 })),
    ];
    let hs = Array.isArray(q.handles) ? q.handles : null;
    if (!hs && q.insertHandle !== false) {
      const axis = q.width >= q.depth ? 'Y' : 'X';
      let w = walls.filter((v) => v.axis === axis && v.f >= 0.25 && v.f <= 0.75)
        .sort((m, n) => Math.abs(m.f - 0.5) - Math.abs(n.f - 0.5))[0];
      if (!w) walls.push((w = { axis, f: 0.5, a: 0, b: 1 }));
      hs = [{ axis, f: w.f, c: 0.5, len: 50 }];
    }
    for (const h of hs || []) {
      const w = walls.find((v) => v.axis === h.axis && Math.abs(v.f - h.f) < 1e-6);
      if (w) w.handle = { c: h.c, len: h.len };
    }
    q.walls = walls;
  }
  const num = (v, dflt) => (Number.isFinite(Number(v)) ? Number(v) : dflt);
  q.walls = q.walls
    .map((w) => {
      const o = { axis: w.axis === 'X' ? 'X' : 'Y', f: clamp(num(w.f, 0.5), 0.01, 0.99), a: clamp(num(w.a, 0), 0, 1), b: clamp(num(w.b, 1), 0, 1) };
      if (w.handle) o.handle = { c: clamp(num(w.handle.c, 0.5), 0, 1), len: clamp(num(w.handle.len, 50), 10, 300) };
      return o;
    })
    .filter((w) => w.b - w.a > 0.01);
  delete q.dividersX;
  delete q.dividersY;
  delete q.handles;
  delete q.insertHandle;
  return q;
}

// Derived sizes, used by both the geometry and the UI.
export function derive(p) {
  const W = p.width, D = p.depth, H = p.height, t = p.thickness, c = p.clearance;
  const amp = p.wave ? p.waveAmp : 0;
  const R = clamp(p.radius, 1, Math.min(W, D) / 2 - 4);
  // Base/lid seam. The hinge axis sits at mid height (needed to print the lid
  // open and flat); if the seam were much higher, the knuckles and the latch
  // would work on long lever arms when closing. Above 11 mm over the axis the
  // seam moves down and the lid becomes a shallow tray with its own walls.
  const Hb = Math.min(H - t, H / 2 + 11);
  const wallIn = amp + t; // inset from the nominal outline to the inner face
  const Wi = W - 2 * wallIn;
  const Di = D - 2 * wallIn;
  const Ri = Math.max(0.5, R - wallIn);

  const snap = p.hinge === 'snap';
  const gx = Math.max(0.5, c); // axial clearance between knuckles / clip and arms
  let za, Rk, ya, armGap, rp;
  const sn0 = {};
  if (!snap) {
    // Print-in-place: axis at mid height, so when opened by 180° the lid lies on the bed.
    za = H / 2;
    Rk = clamp(H / 2 - t - 1.5, 2.5, 4.5); // knuckle radius
    // Room between knuckles and back wall: also needed when the lid pivots on
    // the top edge of the wall (see the slotted hole below).
    ya = D / 2 + Rk + c + 0.9;
    rp = Rk * 0.45; // pin built into the base knuckles
  } else {
    // Snap-on clip: the axis is level with the seam (lowered a little when the
    // lid plate is too thin to hold the pin inside its top face), just behind
    // the back wall. Every lid point is then above the axis and in front of it,
    // so the lid swings up and back and can hang behind the box at 180°.
    rp = 1.6; // pin built into the lid arms
    sn0.ri = rp + c; // inner radius of the clip ring
    sn0.Rc = sn0.ri + 1.8; // outer radius of the clip ring (wall 1.8)
    sn0.Ra = rp + 1.5; // radius of the lid arm tips
    sn0.drop = Math.max(0, rp + 0.6 - (H - Hb)); // axis below the seam
    za = Hb - sn0.drop;
    Rk = sn0.Rc;
    ya = D / 2 + sn0.Rc + c + 0.4;
  }
  // Expected pivot angle while closing: the front is still up to 4 mm high.
  const phi = Math.asin(Math.min(0.5, 4.2 / D));
  // The arm bottom (at the axis height) moves forward by about phi·(Hb − za)
  // towards the back wall, so the gap has to grow for shallow boxes.
  armGap = Math.max(c + 0.6, phi * (Hb - za) + c + 0.25);

  // Joints: up to 4 fixed-size units spread evenly along the straight part
  // of the back edge (fewer, down to 2, when the box is too narrow; below
  // that the segments get shorter). A joint is  outer | middle | outer  with
  // an axial gap between them: print-in-place: base 5 | lid 7 | base 5 mm;
  // snap: lid arm 3.5 | base clip 7 | lid arm 3.5 mm.
  const segA0 = snap ? 3.5 : 5, segB0 = 7, gapMin = 4;
  const U = Math.max(0, W - 2 * R); // straight part of the back edge
  const Lj0 = 2 * segA0 + segB0 + 2 * gx;
  let joints = clamp(Math.floor((U + gapMin) / (Lj0 + gapMin)), 1, 4);
  let k = 1;
  if (joints < 2) {
    joints = 2;
    k = clamp(((U - gapMin) / 2 - 2 * gx) / (Lj0 - 2 * gx), 0.6, 1);
  }
  const segA = segA0 * k, segB = segB0 * k;
  const jointL = 2 * segA + segB + 2 * gx;
  const span = Math.max(U, joints * jointL + (joints - 1) * gapMin);
  const jx = Array.from({ length: joints }, (_, i) => -span / 2 + (i * (span - jointL)) / (joints - 1));
  const L = span;
  const jointsWanted = 4;

  // Slotted holes in the lid knuckles (print-in-place only). When closing, the lid rests on the top
  // edge of the back wall (y = D/2, z = Hb) and pivots there while the front
  // is still raised: the knuckles, behind and below that edge, move forward
  // and down relative to the pin. Without the slot the pin would act as the
  // counter-lever and receive a multiplied closing force; with it the pin
  // stays unloaded and the force goes into the wall.
  const sh = Hb - za, se = ya - D / 2, sn = Math.hypot(sh, se);
  const slot = {
    // Knuckle travel is phi·sn; the hole radius already gives c of play.
    // Never leave less than 0.9 mm of knuckle wall around the slot.
    len: snap || p.hingeSlot === false ? 0 : clamp(Math.max(0.9, phi * sn - c + 0.15), 0, Math.max(0, Rk - rp - c - 0.9)),
    dir: [sh / sn, se / sn], // (y, z) direction the hole is stretched in: back and up
  };

  // Snap clip: C-shaped ring around the pin whose mouth (facing up and back
  // at 45°) is narrower than the pin by 0.45 mm; the entry is a V chamfer.
  const clip = snap ? (() => {
    const mw = 2 * rp - 0.45;
    return {
      ri: sn0.ri, Rc: sn0.Rc, Ra: sn0.Ra, drop: sn0.drop,
      mouth: mw, interference: 2 * rp - mw,
      mouthU: Math.sqrt(sn0.ri * sn0.ri - (mw / 2) ** 2), // where the pin first touches the mouth, along the 45° axis
    };
  })() : null;

  // Inner rim of the lid (lip) on front and sides.
  const lipH = clamp(H / 2 - t - 1, 1.5, 3);
  const lipT = 1.2;
  const dz = Hb - za;
  const d0 = ya - (D / 2 - wallIn);
  // The side lips must end before the back lip band (else a thin sliver of
  // it would stay at the back, which matters when the hinge axis is at the seam).
  const lipStop = Math.max((-d0 + Math.sqrt(d0 * d0 + 4 * lipH * dz)) / 2 + 1.5, c + lipT + 0.5);

  const fl = clamp(p.fillet, 0, t - 0.4); // lid top edge fillet
  // Base bottom edge fillet: no larger than the corner radius minus the waves.
  const fb = clamp(p.fillet, 0, Math.max(0, Math.min(1.5 * t, R - amp - 0.3)));

  // Insert: clearance to the box on every side, as tall as just below the lid
  // lip (so the lid closes without touching it).
  const iw = p.insertWall, ig = p.insertGap;
  const ins = {
    W: Wi - 2 * ig, D: Di - 2 * ig, R: Math.max(0.5, Ri - ig),
    z0: t, H: Hb - lipH - 0.6 - t,
    wall: iw, floor: Math.max(1, iw),
  };
  ins.inW = ins.W - 2 * iw;
  ins.inD = ins.D - 2 * iw;
  ins.inR = Math.max(0.3, ins.R - iw);
  ins.inH = ins.H - ins.floor;
  const divT = iw;

  // Handles: the divider gets thicker, rises flush with the rim of the outer
  // box (there is no lid lip in the middle) and has a finger slot that can be
  // moved and resized along the divider.
  // If the lid is a flat plate resting right on that rim, the handle stops
  // 0.6 mm below it so the lid closes without touching it.
  const hTop = H - Hb <= t + 0.2 ? Hb - 0.6 : Hb;
  // Finger slot: fixed 12 mm depth below a 3.5 mm top bar, just enough for a
  // fingertip grip (less, down to 8 mm, on low boxes).
  const slotTop = hTop - 3.5;
  const slotBot = Math.max(ins.z0 + ins.floor + 2.5, slotTop - 12);
  const slotH = slotTop - slotBot >= 8 ? slotTop - slotBot : 0;
  const e = 1e-6;
  const hThick = Math.max(2.4, 2 * iw);
  ins.walls = (p.insert ? p.walls : []).map((w) => {
    const alongX = w.axis === 'Y'; // 'Y' dividers run along X
    const full = alongX ? ins.inW : ins.inD; // size along the segment
    const across = alongX ? ins.inD : ins.inW;
    const pos = -across / 2 + w.f * across; // position of the divider plane
    const s0 = -full / 2 + w.a * full, s1 = -full / 2 + w.b * full;
    const th = w.handle ? hThick : divT;
    // At each end the segment goes into the outer wall or the divider it ends on.
    const endExt = (fr) => {
      if (fr <= e || fr >= 1 - e) return iw * 0.5 + 0.3;
      const other = p.walls.find((v) => v.axis !== w.axis && Math.abs(v.f - fr) < e && v.a - e <= w.f && w.f <= v.b + e);
      return other ? (other.handle ? hThick : divT) / 2 : 0;
    };
    const o = { ...w, alongX, pos, s0, s1, th, ext0: endExt(w.a), ext1: endExt(w.b) };
    if (w.handle) {
      // Raised part: the whole segment, but 4 mm away from the outer walls
      // (that is where the lid lip is).
      o.r0 = s0 + (w.a <= e ? 4 : 0);
      o.r1 = s1 - (w.b >= 1 - e ? 4 : 0);
      o.top = hTop;
      const m0 = s0 + (w.a <= e ? 6 : 3), m1 = s1 - (w.b >= 1 - e ? 6 : 3);
      o.room = Math.max(0, m1 - m0);
      // Minimum length = height: the slot becomes a round hole.
      let L = slotH ? clamp(w.handle.len, slotH, o.room) : 0;
      if (L < slotH) L = 0;
      o.slotL = L;
      o.slotH = L ? slotH : 0;
      o.slotC = clamp(s0 + w.handle.c * (s1 - s0), m0 + L / 2, Math.max(m0 + L / 2, m1 - L / 2));
      o.slotMid = (slotTop + slotBot) / 2;
      o.slotMin = slotH;
    }
    return o;
  });

  // Snap latch on the front: long, thin flap and a small engagement, so little
  // force is needed to close it (PLA strain below 2%).
  const fw = clamp(W * 0.22, 12, 22);
  const bd = 0.9; // catch protrusion on the base (engagement = bd - clearance)
  // The catch sits at hinge-axis height: there, in the last degrees of
  // closing, the hook moves straight down instead of rubbing sideways on the
  // wall. The flap runs from the lid down to it (6 to 20 mm long).
  const zc = clamp(za + 1.5, Hb - 20, Hb - 6); // height of the catch underside
  const ft = clamp(0.14 * (Hb - zc), 1.4, 2.2); // flap thickness
  const bumpTop = zc + 0.6 + (bd + 0.5) * 2.0;
  // When opening, the hook rises on an arc and gets closer to the wall by about
  // (z - za)² / (2 · distance from the axis): above the catch the wall is
  // recessed slightly, as a wedge, so the hook does not rub.
  const Df = ya + D / 2;
  const relief = clamp((Hb - za) ** 2 / (2 * Df) - c + 0.3, 0, wallIn - 0.8);

  // Guarded tongue latch: two guide rails on the base form a channel; the lid
  // flap runs down inside it and a slit tongue in its lower part carries the
  // hook. Same catch / hook / relief rules as the simple flap.
  const guarded = p.latch && p.latchStyle === 'guarded';
  let g = null;
  if (guarded) {
    const rw = clamp(W * 0.03, 2, 3); // rail width
    // Rails and flap must stay on the straight part of the front (the outline
    // may recede at most ~1 mm under the outermost rail edge).
    const half = Math.max(0, W / 2 - R) + Math.sqrt(2 * R * 1.0);
    const gfw = Math.max(10, Math.min(clamp(W * 0.22, 14, 26), 2 * (half - c - rw)));
    const sw = 1.0; // slit width
    const tw = Math.round(gfw * 0.56 * 2) / 2; // tongue width
    const prot = bd + c + ft; // rail protrusion = flap outer face
    const zb = zc - 4; // flap / tongue bottom
    g = {
      fw: gfw, rw, sw, tw, prot, zb,
      railX0: gfw / 2 + c, railX1: gfw / 2 + c + rw,
      zr0: Math.max(zb - 0.5, fb + 0.1), // rail bottom (45° chamfer up to the outer face)
      zt: Hb + 0.3, // slit top = tongue root
      rr: Math.min(2, ft + bd + c - 0.1), // flap top outer fillet
      tongueLen: Hb + 0.3 - (zc - c),
    };
  }

  return {
    W, D, H, t, c, amp, R, Hb, wallIn, Wi, Di, Ri,
    hinge: p.hinge, za, Rk, ya, armGap, rp, gx, L, slot, clip,
    joints, jointsWanted, jx, jointL, segA, segB, segScale: k,
    lipH, lipT, lipStop, fl, fb, divT, ins,
    fw: g ? g.fw : fw, bd, ft, zc, bumpTop, relief, Df,
    latchStyle: p.latchStyle, guard: g,
  };
}

// Outline of a rounded rectangle sampled along its perimeter, with vertical
// inward flutes (wavy texture). `inset` moves the whole outline inward along
// the normal; the point count does not change, so outlines at different
// heights can be joined into a loft.
function wavyOutline(W, D, R, amp, period, inset = 0) {
  const sx = W - 2 * R, sy = D - 2 * R, arc = (Math.PI / 2) * R;
  const P = 2 * sx + 2 * sy + 4 * arc;
  const nW = Math.max(8, Math.round(P / period));
  const per = P / nW;
  const n = nW * 10;
  const pieces = [
    { len: sx, f: (u) => [[-W / 2 + R + u, -D / 2], [0, -1]] },
    { len: arc, f: (u) => corner(W / 2 - R, -D / 2 + R, -90 + (u / arc) * 90) },
    { len: sy, f: (u) => [[W / 2, -D / 2 + R + u], [1, 0]] },
    { len: arc, f: (u) => corner(W / 2 - R, D / 2 - R, (u / arc) * 90) },
    { len: sx, f: (u) => [[W / 2 - R - u, D / 2], [0, 1]] },
    { len: arc, f: (u) => corner(-W / 2 + R, D / 2 - R, 90 + (u / arc) * 90) },
    { len: sy, f: (u) => [[-W / 2, D / 2 - R - u], [-1, 0]] },
    { len: arc, f: (u) => corner(-W / 2 + R, -D / 2 + R, 180 + (u / arc) * 90) },
  ];
  function corner(cx, cy, deg) {
    const a = (deg * Math.PI) / 180, nx = Math.cos(a), ny = Math.sin(a);
    return [[cx + R * nx, cy + R * ny], [nx, ny]];
  }
  const pts = [];
  for (let i = 0; i < n; i++) {
    let s = (i / n) * P;
    const depth = amp * (0.5 - 0.5 * Math.cos((2 * Math.PI * s) / per));
    let k = 0;
    while (k < pieces.length - 1 && s > pieces[k].len) s -= pieces[k++].len;
    const [[x, y], [nx, ny]] = pieces[k].f(Math.min(s, pieces[k].len));
    pts.push([x - nx * (depth + inset), y - ny * (depth + inset)]);
  }
  return pts;
}

// Solid made by joining outlines with the same point count at increasing
// heights (counter-clockwise rings seen from above). Much faster than unioning
// extruded slices when the outlines have thousands of vertices.
function loft(wasm, levels) {
  const K = levels.length, n = levels[0].pts.length;
  const verts = new Float32Array(K * n * 3);
  levels.forEach(({ z, pts }, k) => {
    pts.forEach(([x, y], i) => {
      const o = (k * n + i) * 3;
      verts[o] = x; verts[o + 1] = y; verts[o + 2] = z;
    });
  });
  const tris = [];
  for (let k = 0; k < K - 1; k++) {
    for (let i = 0; i < n; i++) {
      const a = k * n + i, b = k * n + ((i + 1) % n);
      const c = (k + 1) * n + ((i + 1) % n), d = (k + 1) * n + i;
      tris.push(a, b, c, a, c, d);
    }
  }
  const top = (K - 1) * n;
  for (const [p, q, r] of wasm.triangulate([levels[K - 1].pts])) tris.push(top + p, top + q, top + r);
  for (const [p, q, r] of wasm.triangulate([levels[0].pts])) tris.push(p, r, q);
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: verts, triVerts: new Uint32Array(tris) });
  return new wasm.Manifold(mesh);
}

// Matrix mapping an extrusion (a, b, h) to (x = h, y = a, z = b): used for
// profiles drawn in the Y-Z plane and extruded along X.
const YZ_TO_X = [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1];
// Matrix mapping (a, b, h) to (x = a, y = -h, z = b).
const XZ_TO_Y = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];

export function buildModel(wasm, params) {
  const { Manifold, CrossSection } = wasm;
  const p = sanitize(params);
  const d = derive(p);
  const trash = [];
  const T = (o) => (trash.push(o), o);

  const rrect = (w, dd, r) =>
    r <= 0.05
      ? T(CrossSection.square([w, dd], true))
      : T(T(CrossSection.square([w - 2 * r, dd - 2 * r], true)).offset(r, 'Round', 2, SEG));
  const box = (x0, x1, y0, y1, z0, z1) =>
    T(T(Manifold.cube([x1 - x0, y1 - y0, z1 - z0])).translate([x0, y0, z0]));
  const cylX = (x0, x1, y, z, r) =>
    T(T(T(Manifold.cylinder(x1 - x0, r, r, SEG)).rotate([0, 90, 0])).translate([x0, y, z]));
  const prismX = (polyYZ, x0, x1) =>
    T(T(T(T(new CrossSection([polyYZ], 'NonZero')).extrude(x1 - x0)).transform(YZ_TO_X)).translate([x0, 0, 0]));
  const union = (list) => T(Manifold.union(list));
  const cylY = (y0, y1, x, z, r) =>
    T(T(T(Manifold.cylinder(y1 - y0, r, r, SEG)).rotate([-90, 0, 0])).translate([x, y0, z]));
  // Profile in the X-Z plane extruded along Y (no mirroring: determinant +1).
  const prismY = (polyXZ, y0, y1) =>
    T(T(T(T(new CrossSection([polyXZ], 'NonZero')).extrude(y1 - y0)).transform(XZ_TO_Y)).translate([0, y1, 0]));

  const { W, D, H, t, c, amp, R, Hb, wallIn, Wi, Di, Ri } = d;

  // ---------- Base ----------
  // Outer shell: loft from the filleted bottom up to the lid seam.
  const levels = [];
  if (d.fb > 0.2) {
    const n = 8;
    for (let j = 0; j <= n; j++) {
      const z = (d.fb * j) / n;
      const inset = d.fb - Math.sqrt(d.fb * d.fb - (d.fb - z) ** 2);
      levels.push({ z, pts: wavyOutline(W, D, R, amp, p.wavePeriod, inset) });
    }
  } else {
    levels.push({ z: 0, pts: wavyOutline(W, D, R, amp, p.wavePeriod) });
  }
  levels.push({ z: Hb, pts: wavyOutline(W, D, R, amp, p.wavePeriod) });

  const baseAdd = [T(loft(wasm, levels))];

  // Outline of the back wall at |x| = xa (lower in the corner curves), so
  // the hinge supports always reach the wall.
  const yBack = (xa) => {
    const dx = Math.max(0, xa - (W / 2 - R));
    return D / 2 - R + Math.sqrt(Math.max(0, R * R - dx * dx));
  };
  const profX = (cs, x0, x1) => T(T(T(cs.extrude(x1 - x0)).transform(YZ_TO_X)).translate([x0, 0, 0]));
  const snap = p.hinge === 'snap';
  const { ya, za, rp, gx, segA, segB, jointL } = d;

  // Hinge, base side.
  for (const xs of d.jx) {
    const x0 = xs + segA + gx, x1 = x0 + segB; // middle segment
    const yb = yBack(Math.max(Math.abs(x0), Math.abs(x1))) - amp - t * 0.5;
    const q = Math.SQRT1_2;
    if (!snap) {
      // Outer knuckles (base) with a through pin along the whole joint. Each
      // knuckle hangs from the back wall on a gusset whose underside is a 45°
      // line tangent to the knuckle (printable upright without supports)
      // instead of a solid block down to the floor.
      const Rk = d.Rk;
      const zw = za - Math.SQRT2 * Rk - (ya - yb);
      const lo = Math.max(zw, 0);
      let prof = T(T(CrossSection.circle(Rk, SEG)).translate([ya, za]));
      prof = T(prof.add(T(new CrossSection([[[yb, lo], [yb + (lo - zw), lo], [ya + q * Rk, za - q * Rk], [ya, za], [yb, za]]], 'NonZero'))));
      for (const [a0, a1] of [[xs, xs + segA], [xs + jointL - segA, xs + jointL]]) baseAdd.push(profX(prof, a0, a1));
      baseAdd.push(cylX(xs, xs + jointL, ya, za, rp));
    } else {
      // C-shaped clip: ring around the pin, mouth facing up and back, carried by a
      // block whose underside is a 45° line tangent to the ring (printable
      // upright without supports).
      const { ri, Rc, mouth } = d.clip;
      const zw = za - Math.SQRT2 * Rc - (ya - yb);
      const lo = Math.max(zw, 0);
      const block = [[yb, lo], [yb + (lo - zw), lo], [ya + q * Rc, za - q * Rc], [ya, za], [ya, Hb], [yb, Hb]];
      const loc = (u, v) => [ya + q * (u - v), za + q * (u + v)]; // (u along the mouth, v across) -> (y, z)
      const uf = ri + 0.6, ue = Rc + 1, h0 = mouth / 2, h1 = h0 + (ue - uf);
      const slotPoly = [loc(0, -h0), loc(uf, -h0), loc(ue, -h1), loc(ue, h1), loc(uf, h0), loc(0, h0)];
      let prof = T(T(CrossSection.circle(Rc, SEG)).translate([ya, za]));
      prof = T(prof.add(T(new CrossSection([block], 'NonZero'))));
      prof = T(prof.subtract(T(T(CrossSection.circle(ri, SEG)).translate([ya, za]))));
      prof = T(prof.subtract(T(new CrossSection([slotPoly], 'NonZero'))));
      baseAdd.push(profX(prof, x0, x1));
    }
  }

  // Latch, base side: flat pad + catch with a ramp on top.
  const G = d.guard;
  if (G) {
    // Guarded tongue latch, base side: flat pad over the whole latch zone, two
    // rails (45° chamfered bottoms) forming the channel, catch on the floor.
    const Ny = -D / 2;
    const py = Ny + wallIn - t * 0.5;
    const xo = G.railX1 + 0.5;
    baseAdd.push(prismX([[Ny, d.fb], [py, d.fb], [py, Hb], [Ny + 1, Hb], [Ny, Hb - 1]], -xo, xo));
    const rail = [[Ny + 1, G.zr0], [Ny, G.zr0], [Ny - G.prot, G.zr0 + G.prot], [Ny - G.prot, Hb], [Ny + 1, Hb]];
    baseAdd.push(prismX(rail, G.railX0, G.railX1));
    baseAdd.push(prismX(rail, -G.railX1, -G.railX0));
    const cx = G.tw / 2 + 0.8;
    baseAdd.push(prismX([
      [Ny + 0.5, d.zc],
      [Ny + 0.5, d.bumpTop],
      [Ny - d.bd, d.zc + 0.6],
      [Ny - d.bd, d.zc],
    ], -cx, cx));
  } else if (p.latch) {
    const Ny = -D / 2;
    // Pad with a chamfered top edge: when opening, the hook slides over it.
    const py = Ny + wallIn - t * 0.5;
    baseAdd.push(prismX([
      [Ny, d.fb],
      [py, d.fb],
      [py, Hb],
      [Ny + 1, Hb],
      [Ny, Hb - 1],
    ], -d.fw / 2 - 1.5, d.fw / 2 + 1.5));
    baseAdd.push(prismX([
      [Ny + 0.5, d.zc],
      [Ny + 0.5, d.bumpTop],
      [Ny - d.bd, d.zc + 0.6],
      [Ny - d.bd, d.zc],
    ], -d.fw / 2 + 1, d.fw / 2 - 1));
  }

  const cavity = T(T(rrect(Wi, Di, Ri).extrude(Hb)).translate([0, 0, t]));
  let base = T(union(baseAdd).subtract(cavity));
  if (p.latch && d.relief > 0.05) {
    const Ny = -D / 2, r = d.relief;
    const rx = G ? G.fw / 2 + c - 0.05 : d.fw / 2 + 0.8; // guarded: the whole channel, not the rails
    base = T(base.subtract(prismX([
      [Ny - 2, d.bumpTop],
      [Ny, d.bumpTop],
      [Ny + r, Hb - 0.6],
      [Ny + r + 0.6, Hb + 0.1],
      [Ny - 2, Hb + 0.1],
    ], -rx, rx)));
  }

  // ---------- Lid ----------
  // Outer shell: same wavy outline as the base (the flutes continue across the
  // seam), lofted from the seam up to the filleted top edge.
  const lidLevels = [{ z: Hb, pts: wavyOutline(W, D, R, amp, p.wavePeriod) }];
  if (d.fl > 0.2) {
    lidLevels.push({ z: H - d.fl, pts: wavyOutline(W, D, R, amp, p.wavePeriod) });
    const n = 8;
    for (let j = 1; j <= n; j++) {
      const zm = (d.fl * j) / n;
      const inset = d.fl - Math.sqrt(d.fl * d.fl - zm * zm);
      lidLevels.push({ z: H - d.fl + zm, pts: wavyOutline(W, D, R, amp, p.wavePeriod, inset) });
    }
  } else {
    lidLevels.push({ z: H, pts: wavyOutline(W, D, R, amp, p.wavePeriod) });
  }
  const lidAdd = [T(loft(wasm, lidLevels))];
  // Tray lid: hollow out the inside below the top plate.
  if (H - Hb > t + 0.2) {
    const shell = T(union(lidAdd).subtract(T(T(rrect(Wi, Di, Ri).extrude(H - t - Hb + 0.01)).translate([0, 0, Hb - 0.01]))));
    lidAdd.length = 0;
    lidAdd.push(shell);
  }

  // Inner lip on front and sides (not at the back: it would collide when
  // opening). The bottom of the lip tapers inward so it centres itself.
  const ringAt = (inset) => T(rrect(Wi - 2 * (c + inset), Di - 2 * (c + inset), Math.max(0.3, Ri - c - inset))
    .subtract(rrect(Wi - 2 * c - 2 * d.lipT, Di - 2 * c - 2 * d.lipT, Math.max(0.3, Ri - c - d.lipT))));
  // The side lips end before the back corner curve: inside the curve they
  // would hit the wall when opening.
  const yStop = Math.min(D / 2 - wallIn - d.lipStop, Di / 2 - Ri - 0.3);
  const keep = T(T(CrossSection.square([W + 2, yStop + D / 2 + 1])).translate([-W / 2 - 1, -D / 2 - 1]));
  const lead = Math.min(0.9, d.lipH / 2);
  const steps = [[0, lead, d.lipH - lead], [0.25, lead * 0.5, lead * 0.5], [0.5, 0, lead * 0.5]]; // [inset, z offset, height]
  for (const [inset, z0, h] of steps) {
    // +0.01: overlap the lid above so the union fuses instead of touching.
    lidAdd.push(T(T(T(ringAt(inset).intersect(keep)).extrude(h + 0.01)).translate([0, 0, Hb - d.lipH + z0])));
  }
  // Tray lid: the lip would hang free below the hollow, so a bridge joins it
  // to the lid wall and the top plate (above the seam, clear of the base).
  if (H - Hb > t + 0.2) {
    const bridge = T(rrect(Wi + 0.4, Di + 0.4, Ri + 0.2)
      .subtract(rrect(Wi - 2 * c - 2 * d.lipT, Di - 2 * c - 2 * d.lipT, Math.max(0.3, Ri - c - d.lipT))));
    lidAdd.push(T(T(T(bridge.intersect(keep)).extrude(H - t - Hb + 0.02)).translate([0, 0, Hb])));
  }

  // Hinge, lid side.
  for (const xs of d.jx) {
    const x0 = xs + segA + gx, x1 = x0 + segB; // middle segment
    const yb = yBack(Math.max(Math.abs(x0), Math.abs(x1))) - 3;
    if (!snap) {
      // Inner knuckle with arm and slotted hole.
      const k = union([
        cylX(x0, x1, ya, za, d.Rk),
        box(x0, x1, D / 2 + d.armGap, ya, za, H),
        box(x0, x1, yb, ya, Hb, H),
      ]);
      const kn = d.slot.dir, sl = d.slot.len;
      const hole = sl > 0.01
        ? T(Manifold.hull([
            cylX(x0 - 0.1, x1 + 0.1, ya, za, rp + c),
            cylX(x0 - 0.1, x1 + 0.1, ya + sl * kn[0], za + sl * kn[1], rp + c),
          ]))
        : cylX(x0 - 0.1, x1 + 0.1, ya, za, rp + c);
      lidAdd.push(T(k.subtract(hole)));
    } else {
      // Two arms (one each side of the base clip) with a pin through the joint.
      // Arm profile: from the lid back edge to an octagon-ish tip around the
      // axis, 45° chamfers so it prints (upside down) without supports.
      const ra = d.clip.Ra;
      const poly = [[yb, H], [ya + ra, H], [ya + ra, za], [ya, za - ra], [ya - ra, za]];
      if (za < Hb - 1e-6) poly.push([ya - ra, Hb]);
      poly.push([yb, Hb]);
      for (const [a0, a1] of [[xs, xs + segA], [xs + jointL - segA, xs + jointL]]) lidAdd.push(prismX(poly, a0, a1));
      lidAdd.push(cylX(xs, xs + jointL, ya, za, rp));
    }
  }

  // Latch, lid side: flexible flap with hook and finger tab. The flap reaches
  // into the lid wall past the bottom of the wave flutes.
  const lap = Math.max(1.5, amp + 0.6);
  if (G) {
    // Guarded tongue latch, lid side: flap with a rounded top running down the
    // channel, two slits freeing a central tongue with the hook and finger tab.
    const Ny = -D / 2;
    const yi = Ny - d.bd - c, yo = yi - d.ft, zb = G.zb;
    const x0 = -G.fw / 2, x1 = G.fw / 2, rr = G.rr;
    const prof = [[yo, zb], [yo, H - rr]];
    for (let i = 1; i <= 8; i++) {
      const a = (i / 8) * (Math.PI / 2);
      prof.push([yo + rr - rr * Math.cos(a), H - rr + rr * Math.sin(a)]);
    }
    prof.push([Ny + lap, H], [Ny + lap, Hb], [yi, Hb], [yi, zb]);
    let flap = prismX(prof, x0, x1);
    // Slits: from below the flap up to the tongue root; they only cut the flap
    // outside the lid wall (y < Ny).
    for (const s of [-1, 1]) {
      const a = s * G.tw / 2, b = s * (G.tw / 2 + G.sw);
      flap = T(flap.subtract(box(Math.min(a, b), Math.max(a, b), yo - 3, Ny, zb - 1, G.zt)));
    }
    lidAdd.push(flap);
    const t0 = -G.tw / 2, t1 = G.tw / 2;
    lidAdd.push(prismX([
      [yo + 0.1, zb],
      [yo + 0.1, zb + 3.2],
      [yo - 2.5, zb + 0.6],
      [yo - 2.5, zb],
    ], t0, t1));
    lidAdd.push(prismX([
      [yi - 0.3, d.zc - c],
      [yi - 0.3, d.zc - c - 0.6 - (d.bd + 0.3) * 2.0],
      [Ny - c, d.zc - c - 0.6],
      [Ny - c, d.zc - c],
    ], t0, t1));
  } else if (p.latch) {
    const Ny = -D / 2;
    const yi = Ny - d.bd - c, yo = yi - d.ft, zb = d.zc - 4;
    const x0 = -d.fw / 2, x1 = d.fw / 2;
    lidAdd.push(box(x0, x1, yo, yi, zb, H));
    lidAdd.push(box(x0, x1, yo, Ny + lap, Hb, H));
    // Fingernail tab: 45° face towards the bed in the print pose.
    lidAdd.push(prismX([
      [yo + 0.1, zb],
      [yo + 0.1, zb + 3.2],
      [yo - 2.5, zb + 0.6],
      [yo - 2.5, zb],
    ], x0, x1));
    lidAdd.push(prismX([
      [yi - 0.3, d.zc - c],
      [yi - 0.3, d.zc - c - 0.6 - (d.bd + 0.3) * 2.0],
      [Ny - c, d.zc - c - 0.6],
      [Ny - c, d.zc - c],
    ], x0, x1));
  }

  let lid = union(lidAdd);

  // ---------- Insert with compartments ----------
  let insert = null;
  if (p.insert) {
    const I = d.ins, top = I.z0 + I.H;
    const shell = T(T(rrect(I.W, I.D, I.R).extrude(I.H)).translate([0, 0, I.z0]));
    const hollow = T(T(rrect(I.inW, I.inD, I.inR).extrude(I.H)).translate([0, 0, I.z0 + I.floor]));
    const parts = [T(shell.subtract(hollow))];
    const z0 = I.z0 + I.floor - 0.05;
    const divs = [];
    for (const w of I.walls) {
      const a = w.s0 - w.ext0, b = w.s1 + w.ext1;
      divs.push(w.alongX
        ? box(a, b, w.pos - w.th / 2, w.pos + w.th / 2, z0, top)
        : box(w.pos - w.th / 2, w.pos + w.th / 2, a, b, z0, top));
    }
    if (divs.length) parts.push(T(union(divs).intersect(T(rrect(I.W - 0.1, I.D - 0.1, I.R).extrude(H)))));
    insert = union(parts);
    for (const w of I.walls) {
      if (!w.handle) continue;
      // Raised part with 45° chamfered ends, then the finger slot.
      const rise = w.top - top, th = w.th;
      const prof = [[w.r0, top - 0.05], [w.r1, top - 0.05], [w.r1 - rise, w.top], [w.r0 + rise, w.top]];
      const r = w.slotH / 2, a = w.slotC - (w.slotL / 2 - r), b = w.slotC + (w.slotL / 2 - r);
      const q0 = w.pos - th / 2, q1 = w.pos + th / 2;
      if (w.alongX) {
        if (rise > 0.3 && w.r1 - w.r0 > 2 * rise) insert = T(insert.add(prismY(prof, q0, q1)));
        if (r > 0) insert = T(insert.subtract(T(Manifold.hull([cylY(q0 - 0.01, q1 + 0.01, a, w.slotMid, r), cylY(q0 - 0.01, q1 + 0.01, b, w.slotMid, r)]))));
      } else {
        if (rise > 0.3 && w.r1 - w.r0 > 2 * rise) insert = T(insert.add(prismX(prof, q0, q1)));
        if (r > 0) insert = T(insert.subtract(T(Manifold.hull([cylX(q0 - 0.01, q1 + 0.01, a, w.slotMid, r), cylX(q0 - 0.01, q1 + 0.01, b, w.slotMid, r)]))));
      }
    }
  }

  // Coplanar faces in the unions (e.g. hinge arm tops flush with a filleted
  // lid top) can leave flat zero-volume slivers as separate pieces: drop them
  // so every part is one solid.
  const clean = (s) => {
    if (!s) return s;
    const pieces = s.decompose();
    const solid = pieces.filter((x) => x.volume() > 1e-3);
    if (solid.length === pieces.length) {
      for (const x of pieces) x.delete();
      return s;
    }
    const r = T(Manifold.compose(solid));
    for (const x of pieces) x.delete();
    return r;
  };
  base = clean(base);
  lid = clean(lid);
  insert = clean(insert);

  // Returned objects: the caller must free them.
  const keepSet = new Set([base, lid, insert]);
  for (const o of trash) if (!keepSet.has(o)) o.delete();

  return { base, lid, insert, params: p, dims: d, axis: { y: d.ya, z: d.za } };
}

// Lid rotated by `deg` degrees around the hinge axis (opening).
export function openLid(lid, axis, deg) {
  const a = lid.translate([0, -axis.y, -axis.z]);
  const b = a.rotate([-deg, 0, 0]);
  const r = b.translate([0, axis.y, axis.z]);
  a.delete();
  b.delete();
  return r;
}

// Lid in its print pose, next to the base (the caller frees the result).
// Print-in-place: opened by 180° so it lies flat. Snap: separate part, turned
// upside down (top face on the bed) beside the base with a 10 mm gap.
export function printLid(model) {
  const d = model.dims;
  if (d.hinge !== 'snap') return openLid(model.lid, model.axis, 180);
  const a = model.lid.rotate([0, 180, 0]);
  const r = a.translate([d.W + 10, 0, d.H]);
  a.delete();
  return r;
}

// Binary STL from a list of manifold meshes (getMesh()).
export function toSTL(meshes) {
  let triCount = 0;
  for (const m of meshes) triCount += m.triVerts.length / 3;
  const buf = new ArrayBuffer(84 + triCount * 50);
  const dv = new DataView(buf);
  const header = 'Hinged box generator';
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i));
  dv.setUint32(80, triCount, true);
  let o = 84;
  for (const m of meshes) {
    const v = m.vertProperties, np = m.numProp, tv = m.triVerts;
    for (let i = 0; i < tv.length; i += 3) {
      const a = tv[i] * np, b = tv[i + 1] * np, cI = tv[i + 2] * np;
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
      const wx = v[cI] - v[a], wy = v[cI + 1] - v[a + 1], wz = v[cI + 2] - v[a + 2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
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
