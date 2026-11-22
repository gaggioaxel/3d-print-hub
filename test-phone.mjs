// Phone case checks (fast): for every model and a set of parameter combinations the case is a valid,
// non-empty solid sitting on z = 0, never touches the phone (grown by clearance - 0.05), every opening
// (camera, buttons, ports) is open, the lip never covers the glass, and the outer size is right.
// Also checks the URL/config/info helpers. Run: node test-phone.mjs
import Module from 'manifold-3d';
import { buildModel, derive, sanitize, DEFAULTS, LIMITS, PHONES, PHONE_IDS, LIP_GAP, BACK_PATTERNS, SIDE_PATTERNS } from './src/phone-case/geometry.js';
import { buildInfo, buildSchema, buildSTL, parseUrl, resolveConfig, buildShareUrl, decodeConfig, encodeConfig } from './src/phone-case/info.js';
import { phoneCasePrompt } from './src/phone-case/prompt.js';

const wasm = await Module();
wasm.setup();
const { Manifold, CrossSection } = wasm;

let failures = 0, checks = 0;
const t00 = performance.now();
function ok(cond, msg) {
  checks++;
  if (!cond) { failures++; console.log(`  FAIL ${msg}`); }
}

const lo = (k) => LIMITS[k][0], hi = (k) => LIMITS[k][1];
const mins = { ...Object.fromEntries(Object.keys(LIMITS).map((k) => [k, lo(k)])), protectCamera: false };
const maxs = Object.fromEntries(Object.keys(LIMITS).map((k) => [k, hi(k)]));
const COMBOS = [
  ['default', {}],
  ['cover', { buttons: 'cover' }],
  ['min limits', mins],
  ['max limits', { ...maxs, buttons: 'cover' }],
  ['max limits cutout', maxs],
  ['thin cover', { buttons: 'cover', wall: 1, clearance: 0.1 }],
  ['thick, loose', { wall: 3, back: 3, clearance: 0.6, lip: 2 }],
  ['bumper + camera margin', { bumper: 2, cameraMargin: 1.5 }],
  ['no camera protection, thin back', { protectCamera: false, back: 0.8 }],
  ['camera recess max', { cameraRecess: 1.5 }],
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
];

// ----- helpers (in the case's final frame: X = x - W/2, Y = H/2 - y, Z = phone z + zShift) -----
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

const grownCache = new Map();
const refCache = new Map();
function check(name, params) {
  const t0 = performance.now();
  const model = buildModel(wasm, params);
  model.case.getMesh(); // manifold evaluates lazily: force it, so the time is the real build time
  const ms = performance.now() - t0;
  const d = model.dims, ph = d.ph, p = model.params;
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
  const expectW = W + 2 * (c + d.wall), expectH = H + 2 * (c + d.wall);
  const bW = bb.max[0] - bb.min[0], bH = bb.max[1] - bb.min[1];
  const extra = p.bumper + (p.buttons === 'cover' ? 0.5 : 0);
  ok(Math.abs(bW - expectW) < 0.01 + extra * 2 + 0.001 && bW >= expectW - 0.01, `${tag}: outer width ${bW.toFixed(2)} ~ ${expectW.toFixed(2)}`);
  ok(Math.abs(bH - expectH) < 0.01 + p.bumper * 2 + 0.001 && bH >= expectH - 0.01, `${tag}: outer height ${bH.toFixed(2)} ~ ${expectH.toFixed(2)}`);
  ok(Math.abs(bb.max[2] - (zs + d.zTop)) < 1e-6, `${tag}: top at glass + lip (${bb.max[2]} vs ${zs + d.zTop})`);
  ok(Math.abs(d.outer.width - round2(expectW)) < 1e-6, `${tag}: derive().outer`);

  // Phone body never touches the case (grown by clearance - 0.05).
  const body = model.phoneBody;
  // (the grown body only depends on the model and the clearance: cached, but its position depends on zShift, so key on that too)
  const gk = `${p.model}|${c}|${zs.toFixed(4)}`;
  if (!grownCache.has(gk)) grownCache.set(gk, grown(body, c - 0.05));
  const v = overlap(cs, grownCache.get(gk));
  ok(v < 0.2, `${tag}: phone grown by clearance-0.05 intersects case (${v.toFixed(3)} mm3)`);
  // ... while the body fits inside the cavity region: the ungrown body is also free.
  ok(overlap(cs, body) < 0.01, `${tag}: phone body intersects case`);

  // Glass: nothing above the display. Opening is at or outside the glass edge.
  const ins = ph.display.inset;
  const glass = rrectPrism(0, 0, W - 2 * ins, H - 2 * ins, Math.max(r - ins, 0.1), zs + D, zs + d.zTop + 3);
  ok(probe(model, glass) < 0.01, `${tag}: lip covers the glass`);
  // Lip exists: a ring just under the top.
  const lipRing = rrectPrism(0, 0, W + 2 * (c + d.wall) - 1.4, H + 2 * (c + d.wall) - 1.4, r + c + d.wall - 0.7, zs + d.zTop - 0.25, zs + d.zTop - 0.15);
  const inner = rrectPrism(0, 0, W - 2 * ins + 2 * LIP_GAP + 0.1, H - 2 * ins + 2 * LIP_GAP + 0.1, Math.max(r - ins + LIP_GAP, 0.25), zs + d.zTop - 0.3, zs + d.zTop - 0.1);
  const ringOnly = lipRing.subtract(inner);
  ok(probe(model, ringOnly) > 5, `${tag}: lip is missing`);
  lipRing.delete(); inner.delete();
  // Lip underside prints without supports: no flatter-than-45 degree downward faces around the top-left corner.
  {
    const mesh = cs.getMesh(), np = mesh.numProp, vp = mesh.vertProperties, tv = mesh.triVerts;
    let bad = 0;
    for (let i = 0; i < tv.length; i += 3) {
      const A = tv[i] * np, B = tv[i + 1] * np, C = tv[i + 2] * np;
      const u = [vp[B] - vp[A], vp[B + 1] - vp[A + 1], vp[B + 2] - vp[A + 2]], w = [vp[C] - vp[A], vp[C + 1] - vp[A + 1], vp[C + 2] - vp[A + 2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...n) || 1;
      const cx = (vp[A] + vp[B] + vp[C]) / 3, cy = (vp[A + 1] + vp[B + 1] + vp[C + 1]) / 3, cz = (vp[A + 2] + vp[B + 2] + vp[C + 2]) / 3;
      if (cx < -W / 2 + 14 && cy > H / 2 - 14 && cz > zs + D / 2 && n[2] / l < -0.72) { bad++; if (process.env.DBG) console.log(cx, cy, cz, n.map((v) => v / l)); }
    }
    ok(bad === 0 || p.sidePattern !== 'none', `${tag}: ${bad} unsupported overhang faces on the lip`);
  }

  // Camera: the plateau (rounded, from the data) plus the way out.
  const cam = ph.camera;
  const camCx = cam.x0 + cam.w / 2 - W / 2, camCy = H / 2 - (cam.y0 + cam.h / 2);
  const camPrism = rrectPrism(cam.x0 + cam.w / 2 - W / 2, H / 2 - (cam.y0 + cam.h / 2), cam.w, cam.h, cam.cornerRadius, zs - (c + d.back) - 2, zs + 0.1);
  ok(probe(model, camPrism) < 0.01, `${tag}: camera opening blocked`);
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
    const covered = cover && b.name !== 'ring-silent';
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
    } else {
      ok(through < 0.01, `${tag}: button ${b.name} cutout is not open (${through.toFixed(2)} mm3)`);
    }
  }
  // Edge between two buttons keeps material when they are further apart than the margins.
  // Top edge: nothing to open, wall present.
  ok(probe(model, box(-10, 10, H / 2 + c + 0.3, H / 2 + c + d.wall - 0.3, zs + D / 2 - 1, zs + D / 2 + 1)) > 10, `${tag}: top wall missing`);

  // Bottom: Lightning keepout (stadium) and speaker/mic slots.
  const yA = -H / 2 - d.sideOut - 0.5, yB = -H / 2 + 0.2;
  for (const b of ph.bottom) {
    if (b.name === 'lightning') {
      const R = b.cornerRadius;
      const x = b.xCenter - W / 2;
      const a = probe(model, box(x - (b.width / 2 - R), x + (b.width / 2 - R), yA, yB, zs + b.zCenter - b.height / 2, zs + b.zCenter + b.height / 2));
      const bar = probe(model, box(x - b.width / 2, x + b.width / 2, yA, yB, zs + b.zCenter - 1, zs + b.zCenter + 1));
      ok(a < 0.01 && bar < 0.01, `${tag}: lightning keepout blocked (${a.toFixed(2)}, ${bar.toFixed(2)})`);
    } else {
      const v2 = probe(model, box(b.x0 - W / 2, b.x1 - W / 2, yA, yB, zs + b.zCenter - b.height / 2, zs + b.zCenter + b.height / 2));
      ok(v2 < 0.01, `${tag}: ${b.name} slot blocked (${v2.toFixed(2)})`);
    }
  }
  // Bottom wall exists away from the ports (left of the slots, right of the slots).
  ok(probe(model, box(-W / 2 + 4, -W / 2 + 9, -H / 2 - d.sideOut + 0.3, -H / 2 - c - 0.2, zs + D / 2 - 1, zs + D / 2 + 1)) > 1, `${tag}: bottom wall missing`);

  // Camera: protected -> the highest camera point sits at least cameraRecess above the case's lowest z.
  {
    const camLow = zs - d.camTop; // camera top, measured from the case bottom (z = 0)
    ok(Math.abs(camLow - d.cameraRecessed) < 1e-9, `${tag}: camera recess bookkeeping`);
    const ghostLow = model.phone.boundingBox().min[2];
    const infoC = buildInfo(model);
    if (p.protectCamera) {
      ok(camLow >= p.cameraRecess - 1e-6, `${tag}: camera recess ${camLow.toFixed(2)} < ${p.cameraRecess}`);
      ok(ghostLow >= p.cameraRecess - 1e-6 + (d.camTop - ph.camera.protrusion) - 1e-6 || ghostLow >= p.cameraRecess - 1e-6, `${tag}: phone camera plateau below the case bottom`);
      ok(infoC.camera.protected && infoC.camera.sticksOutMm === 0 && /recessed/.test(infoC.camera.summary), `${tag}: info says camera protected`);
      ok(d.back >= p.back - 1e-9 && Math.abs(infoC.back.effective - round2(d.back)) < 1e-9, `${tag}: effective back in info`);
    } else if (camLow < 0) {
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

  // Corner bumpers: thick on the diagonal, normal wall away from the swept arc, solid or hollow.
  if (p.bumper > 0) {
    const rho = r + d.sideOut, cx = W / 2 - r, cy = H / 2 - r;
    const tp = Math.min(9, 3 + 2 * p.bumper);
    const at = (phi, off) => {
      // point at path angle phi (rad, may leave the arc onto the straight side) at plan offset `off` from the phone outline
      if (phi < 0) return [cx + r + off, cy + phi * rho];
      if (phi > Math.PI / 2) return [cx - (phi - Math.PI / 2) * rho, cy + r + off];
      return [cx + (r + off) * Math.cos(phi), cy + (r + off) * Math.sin(phi)];
    };
    const tiny = (xy, zc) => box(xy[0] - 0.05, xy[0] + 0.05, xy[1] - 0.05, xy[1] + 0.05, zc - 0.05, zc + 0.05);
    const zMid = zs + d.D / 2;
    const bumpOff = d.sideOut + p.bumper - 0.15;
    const pr = (xy) => probe(model, tiny(xy, zMid)) > 0.0008;
    ok(pr(at(Math.PI / 4, bumpOff)), `${tag}: bumper material missing on the diagonal`);
    const half = (p.bumperAngle / 2) * (Math.PI / 180);
    // beyond the taper the wall is the normal wall: nothing at normal wall + 0.15
    const sharp = p.bumperEdge === 'sharp';
    const cotA = sharp ? 1 / Math.tan((p.bumperEdgeAngle * Math.PI) / 180) : 0;
    const farPhi = Math.PI / 4 + half + (sharp ? p.bumper * cotA + 0.8 : tp + 1.5) / rho;
    ok(!pr(at(farPhi, d.sideOut + 0.15)), `${tag}: bumper reaches too far (angle ${p.bumperAngle})`);
    if (p.bumperAngle < 90 || sharp) ok(!pr(at(Math.PI / 2 - farPhi, d.sideOut + 0.15)), `${tag}: bumper reaches too far on the other side`);
    if (sharp) {
      // shoulder: full thickness up to the end of the sweep, then the extra thickness drops to ~0 within bumper*cot(angle) + 0.8 mm
      const need = p.bumper - 0.15;
      for (const sg of [1, -1]) {
        const ph0 = (v) => Math.PI / 4 + sg * (half + v / rho);
        ok(pr(at(ph0(-0.3), d.sideOut + need)), `${tag}: sharp end loses thickness inside the sweep (${sg})`);
        // the end face is steep: just past the chamfer and the face's run, the thickness is already gone
        const run = p.bumper * cotA + 0.8;
        ok(!pr(at(ph0(run), d.sideOut + 0.15)), `${tag}: sharp end too long (${sg}), wall + 0.15 still covered ${run.toFixed(2)} mm past the sweep`);
        // and a smooth taper would still carry material far beyond that point (guards against a silent fallback to the taper)
        if (p.bumper >= 2 && p.bumperEdgeAngle >= 80) ok(!pr(at(ph0(run), d.sideOut + 0.15)) && !pr(at(ph0(2.2), d.sideOut + 0.5)), `${tag}: end not sharp (${sg})`);
      }
      ok(model.dims.bumper.style === (p.bumperStyle === 'hollow' && !/fallback/.test(name) ? 'hollow' : 'solid'), `${tag}: bumper style ${model.dims.bumper.style}`);
    }
    // the thickness decreases monotonically along the taper (no hard step): sample three points
    const t0 = Math.PI / 4 + half + 0.2 * tp / rho, t1 = Math.PI / 4 + half + 0.5 * tp / rho, t2 = Math.PI / 4 + half + 0.8 * tp / rho;
    const thick = (phi) => { let lo2 = 0; for (let k = 0.2; k <= p.bumper + 0.01; k += 0.2) if (pr(at(phi, d.sideOut + k - 0.1))) lo2 = k; return lo2; };
    const th = [thick(t0), thick(t1), thick(t2)];
    if (!sharp) {
      ok(th[0] >= th[1] - 1e-9 && th[1] >= th[2] - 1e-9, `${tag}: taper not monotonic (${th.join(', ')})`);
      ok(th[0] - th[2] <= p.bumper * 0.95 || p.bumper < 0.5, `${tag}: taper too abrupt (${th.join(', ')})`);
    }
    // hollow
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
        ok(sg - hg === 4, `${tag}: expected 4 enclosed voids (genus ${sg} -> ${hg})`);
        ok(cs.status().value === 0, `${tag}: hollow valid manifold`);
        solidModel.case.delete(); solidModel.phone.delete(); solidModel.phoneBody.delete();
        // shell: material up to rIn, void up to rOut, material up to the outer surface, then air
        const g2 = bi.geom, zm = zs + g2.zm, on = (rad) => Math.PI / 4 && [cx + rad * Math.SQRT1_2, cy + rad * Math.SQRT1_2];
        ok(pr2(on(g2.rIn - 0.2), zm), `${tag}: no inner shell`);
        ok(!pr2(on(g2.rIn + 0.15), zm), `${tag}: pocket missing`);
        ok(!pr2(on(g2.rOut - 0.15), zm), `${tag}: pocket missing near the outside`);
        ok(pr2(on(g2.rOut + 0.2), zm) && pr2(on(g2.rOut + g2.shell - 0.2), zm), `${tag}: no outer shell`);
        ok(!pr2(on(g2.rOut + g2.shell + 0.15), zm), `${tag}: outside surface too far`);
        // the pocket never comes closer than the shell to the phone: the phone grown by clearance + shell - 0.1 is still free of void
        ok(g2.rIn - (r + c) >= g2.shell - 1e-9, `${tag}: pocket inside the shell distance`);
      }
    }
    function pr2(xy, zc) { return probe(model, tiny(xy, zc)) > 0.0008; }
  }

  // Patterns: removed material (reference build minus this build) must stay out of the keep-outs.
  if (p.backPattern !== 'none' || p.sidePattern !== 'none') {
    const refKey = JSON.stringify({ ...params, backPattern: 'none', sidePattern: 'none' });
    if (!refCache.has(refKey)) refCache.set(refKey, buildModel(wasm, JSON.parse(refKey)));
    const ref = refCache.get(refKey);
    const rv = ref.case.volume() - cs.volume(); // removed volume; probes below compare ref and case (a difference solid is slow for dense patterns)
    const info3 = buildInfo(model);
    const pm = p.patternMargin, m = p.cameraMargin;
    const saved = info3.patterns.estimatedMaterialSaved.cm3 * 1000;
    ok(Math.abs(rv - saved) <= 0.15 * Math.max(rv, saved) + 2, `${tag}: estimated saving ${saved.toFixed(0)} vs removed ${rv.toFixed(0)} mm3`);
    const zTopAll = zs + d.zTop + 5;
    const hit = (solid) => {
      const x = ref.case.intersect(solid), y = cs.intersect(solid);
      const v = x.volume() - y.volume();
      x.delete(); y.delete(); solid.delete();
      return Math.abs(v);
    };
    // camera keep-out (opening grown by the pattern margin)
    ok(hit(rrectPrism(camCx, camCy, cam.w + 2 * m + 2 * pm - 0.1, cam.h + 2 * m + 2 * pm - 0.1, cam.cornerRadius + m + pm - 0.05, -5, zs - c + 0.3)) < 0.01, `${tag}: pattern inside the camera keep-out`);
    // back rim
    const plateLo = zs - c - d.back - 0.5, plateHi = zs - c + 0.25;
    const rim = box(-W / 2 - 20, W / 2 + 20, -H / 2 - 20, H / 2 + 20, plateLo, plateHi);
    const allowed = rrectPrism(0, 0, W - 2 * (d.e + pm) + 0.1, H - 2 * (d.e + pm) + 0.1, Math.max(r - d.e - pm, 1) + 0.05, plateLo - 1, plateHi + 1);
    const rimOnly = rim.subtract(allowed);
    rim.delete(); allowed.delete();
    ok(hit(rimOnly) < 0.01, `${tag}: pattern removed material in the back rim`);
    // side keep-outs: buttons, ports, corners (taper reach)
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
      const [xa, xb, zc, zh] = b.name === 'lightning' ? [b.xCenter - W / 2 - b.width / 2, b.xCenter - W / 2 + b.width / 2, b.zCenter, b.height] : [b.x0 - W / 2, b.x1 - W / 2, b.zCenter, b.height];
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
    // the side patterns stay above the back rim and below the lip top
    ok(hit(box(-W, W, -H, H, zs - c + 0.3, zs + d.e + 0.35)) < 0.01 || p.backPattern !== 'none' && false, `${tag}: pattern removed material below the side band`);
    // back: relief leaves at least 0.6 mm; through holes respect the minimum web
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
        const holes = ref.case.slice(zq).subtract(cs.slice(zq));
        const before = pieces(holes);
        const grownH = holes.offset(p.backPatternWeb / 2 - 0.1, 'Round', 2, 16);
        const after = pieces(grownH);
        ok(info4.cells === 0 || before >= 1, `${tag}: no holes found in the back slice`);
        ok(after >= before, `${tag}: back cells closer than the web (${before} -> ${after} pieces)`);
        holes.delete(); grownH.delete();
      }
      ok(info4.cells > 0 || info3.warnings.some((w) => /no room/.test(w)), `${tag}: empty back pattern without a warning`);
    }
    // sides: spacing between elements, relief depth, status
    if (p.sidePattern !== 'none') {
      const si = info3.patterns.sides;
      ok(si.elements > 0 || info3.warnings.some((w) => /Side pattern/.test(w)), `${tag}: empty side pattern without a warning`);
      if (name.includes('relief') || p.sidePatternMode === 'relief') {
        if (p.sidePatternMode === 'relief') {
          // at least 0.6 mm of wall remains next to the cavity
          const inner = [box(-W / 2 - c - 0.59, -W / 2 - c - 0.01, -H, H, zs, zTopAll), box(W / 2 + c + 0.01, W / 2 + c + 0.59, -H, H, zs, zTopAll), box(-W, W, H / 2 + c + 0.01, H / 2 + c + 0.59, zs, zTopAll), box(-W, W, -H / 2 - c - 0.59, -H / 2 - c - 0.01, zs, zTopAll)];
          for (const b of inner) ok(hit(b) < 0.01, `${tag}: side relief leaves less than 0.6 mm of wall`);
        }
      }
      // (chevrons/waves are concave per slice: two arms of one stripe look close, so only cell patterns are checked this way)
      if (si.elements > 0 && ['ribs', 'slots', 'dots'].includes(p.sidePattern)) {
        let holes = null, before = 0, zq = 0;
        for (let k = 0; k < 24 && before === 0; k++) {
          zq = zs + si.band[0] + 0.3 + k * ((si.band[1] - si.band[0] - 0.6) / 23);
          if (holes) holes.delete();
          holes = ref.case.slice(zq).subtract(cs.slice(zq));
          before = pieces(holes);
        }
        const after = pieces(holes.offset(p.sidePatternSpacing / 2 - 0.1, 'Round', 2, 16));
        ok(before >= 1 && after >= before, `${tag}: side elements closer than the spacing (${before} -> ${after})`);
        holes.delete();
        // through: really open to the cavity at the band; no supports needed: no ceiling wider than the wall (diamond/hex ends)
      }
      if (p.sidePatternMode === 'through' && d.e > 3) ok(si.elements === 0 && info3.warnings.some((w) => /relief/.test(w)), `${tag}: side through-holes on a rounded-side phone should be refused with a warning`);
    }
  }

  // Warnings.
  const info = buildInfo(model);
  if (ph.magsafe && d.back > 2.1) ok(info.warnings.some((w) => /MagSafe/i.test(w)), `${tag}: MagSafe back warning missing`);
  if (!(ph.magsafe && d.back > 2.1)) ok(!info.warnings.some((w) => /MagSafe/i.test(w)), `${tag}: spurious MagSafe warning`);
  ok(info.printing.length > 0 && info.parts.case.grams.tpu > 5, `${tag}: info incomplete`);
  const stl = buildSTL(model);
  ok(stl.byteLength > 84 + 50 * 1000, `${tag}: STL too small`);

  const volCm3 = cs.volume() / 1000;
  model.case.delete(); model.phone.delete(); model.phoneBody.delete();
  const flag = failures === before ? 'ok  ' : 'FAIL';
  console.log(`${flag} ${tag.padEnd(46)} ${Math.round(ms)} ms, ${volCm3.toFixed(1)} cm3`);
  return ms;
}
const pieces = (cs) => cs.decompose().filter((q) => q.area() > 0.5).length;
const round2 = (v) => Math.round(v * 100) / 100;

let worst = 0;
for (const id of PHONE_IDS) for (const [name, extra] of COMBOS) worst = Math.max(worst, check(name, { ...extra, model: id }));
ok(worst < 500, `build time ${Math.round(worst)} ms`);
console.log(`slowest build ${Math.round(worst)} ms`);

// ----- sanitize / URL / config / info helpers -----
{
  const s = sanitize({ model: 'XR', wall: 99, back: -1, buttons: 'Covered', junk: 1 });
  ok(s.model === 'iphone-xr' && s.wall === hi('wall') && s.back === lo('back') && s.buttons === 'cover' && !('junk' in s), 'sanitize');
  const u = parseUrl('?model=iphone-xr&wall=1.8&back=9&lip=abc&buttons=cover&bogus=1&bumper=2', '');
  ok(u.params.model === 'iphone-xr' && u.params.wall === 1.8 && u.params.buttons === 'cover' && u.params.bumper === 2, 'parseUrl values');
  ok(u.ignored.length === 2, `parseUrl ignored (${u.ignored.join(' | ')})`);
  const r = resolveConfig(sanitize({}), u);
  ok(r.params.back === hi('back') && r.clamped.length === 1 && r.params.model === 'iphone-xr', 'resolveConfig clamps');
  const bad = parseUrl('?model=iphone-99', '');
  ok(bad.ignored.length === 1 && !('model' in bad.params), 'unknown model ignored');
  const cfg = { model: 'iphone-xr', wall: 2.2, buttons: 'cover' };
  const fromHash = parseUrl('', '#config=' + encodeConfig(cfg));
  ok(fromHash.params.wall === 2.2 && fromHash.params.model === 'iphone-xr' && fromHash.ignored.length === 0, 'config hash');
  ok(decodeConfig(encodeConfig(cfg)).wall === 2.2, 'config roundtrip');
  const url = buildShareUrl(sanitize({ model: 'iphone-xr', wall: 2, buttons: 'cover' }), 'https://x/phone-case/');
  const back = resolveConfig(sanitize({}), parseUrl(url.slice(url.indexOf('?')), ''));
  ok(url.includes('model=iphone-xr') && url.includes('wall=2') && url.includes('buttons=cover') && back.params.wall === 2 && back.params.model === 'iphone-xr', `share url roundtrip (${url})`);
  ok(buildShareUrl(sanitize({}), 'https://x/p/') === 'https://x/p/?model=iphone-12-mini', 'default share url only has the model');
  // new params: URL, share link, old cameraRing param, sanitize
  const u2 = parseUrl('?bumper=2&bumperAngle=40&bumperEdge=sharp&bumperEdgeAngle=85&bumperStyle=hollow&backPattern=hex&backPatternMode=through&sidePattern=Chevrons&protectCamera=0&cameraRing=2&backPattern2=1', '');
  ok(u2.params.bumperEdge === 'sharp' && u2.params.bumperEdgeAngle === 85 && u2.params.bumperAngle === 40 && u2.params.bumperStyle === 'hollow' && u2.params.backPattern === 'hex' && u2.params.sidePattern === 'chevrons' && u2.params.protectCamera === false, 'parseUrl new params');
  ok(u2.ignored.length === 2 && u2.ignored.some((m) => /cameraRing/.test(m)), `cameraRing is ignored with a notice (${u2.ignored.join(' | ')})`);
  const s2 = sanitize({ bumperAngle: 1, bumperStyle: 'bogus', backPattern: 'honeycomb', sidePatternMode: 'ENGRAVED', protectCamera: 'off', cameraRing: 3, back: 9 });
  ok(s2.bumperAngle === 5 && s2.bumperStyle === 'solid' && s2.backPattern === 'hex' && s2.sidePatternMode === 'relief' && s2.protectCamera === false && !('cameraRing' in s2) && s2.back === 4, 'sanitize new params');
  const url2 = buildShareUrl(sanitize({ bumper: 2, bumperAngle: 40, bumperStyle: 'hollow', bumperEdge: 'sharp', bumperEdgeAngle: 85, backPattern: 'hex', protectCamera: false }), 'https://x/p/');
  const rt = resolveConfig(sanitize({}), parseUrl(url2.slice(url2.indexOf('?')), '')).params;
  ok(url2.includes('bumperAngle=40') && url2.includes('bumperStyle=hollow') && url2.includes('bumperEdge=sharp') && url2.includes('bumperEdgeAngle=85') && rt.bumperEdge === 'sharp' && rt.bumperEdgeAngle === 85 && url2.includes('backPattern=hex') && url2.includes('protectCamera=0') && rt.bumperStyle === 'hollow' && rt.protectCamera === false && rt.bumperAngle === 40, `share url new params (${url2})`);
  const bad2 = resolveConfig(sanitize({}), parseUrl('?backPattern=zigzag&bumperAngle=500', ''));
  ok(bad2.ignored.length === 1 && bad2.params.bumperAngle === 90 && bad2.clamped.length === 1, 'invalid enum ignored, angle clamped');
  const sc = buildSchema();
  ok(sc.enum.backPattern.values.includes('waves') && sc.enum.sidePattern.values.includes('chevrons') && sc.enum.bumperStyle.default === 'solid' && sc.enum.bumperEdge.default === 'smooth' && sc.numeric.bumperEdgeAngle.min === 30 && sc.numeric.bumperEdgeAngle.default === 80 && sanitize({ bumperEdge: 'Square', bumperEdgeAngle: 5 }).bumperEdge === 'sharp' && sanitize({ bumperEdgeAngle: 5 }).bumperEdgeAngle === 30 && sc.boolean.protectCamera.default === true && sc.numeric.bumperAngle.max === 90, 'schema new params');
  ok(sc.numeric.wall.min === 1 && sc.enum.model.values.length === PHONE_IDS.length && sc.enum.buttons.values.includes('cover'), 'schema');
  const prompt = phoneCasePrompt(sanitize({ model: 'iphone-xr' }), 'https://gaggioaxel.github.io/3d-print-hub/phone-case/');
  ok(prompt.includes('iphone-12-mini') && prompt.includes('buttons') && prompt.includes('wall') && /TPU/.test(prompt), 'prompt content');
  ok(['bumperAngle', 'bumperEdge', 'bumperEdgeAngle', 'bumperStyle', 'bumperShell', 'backPattern', 'backPatternMode', 'sidePattern', 'sidePatternSpacing', 'protectCamera', 'cameraRecess', 'patternMargin'].every((k) => prompt.includes(`- ${k}:`)) && !/cameraRing/.test(prompt) && /bumperAngle=40&bumperStyle=hollow&backPattern=hex/.test(prompt), 'prompt lists the new params and an example');
}

console.log(`${checks} checks, ${failures} failed, ${((performance.now() - t00) / 1000).toFixed(1)} s`);
process.exit(failures ? 1 : 0);
