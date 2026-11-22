// Phone case checks (fast): for every model and a set of parameter combinations the case is a valid,
// non-empty solid sitting on z = 0, never touches the phone (grown by clearance - 0.05), every opening
// (camera, buttons, ports) is open, the lip never covers the glass, and the outer size is right.
// Also checks the URL/config/info helpers. Run: node test-phone.mjs
import Module from 'manifold-3d';
import { buildModel, derive, sanitize, DEFAULTS, LIMITS, PHONES, PHONE_IDS, LIP_GAP } from './src/phone-case/geometry.js';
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
const mins = Object.fromEntries(Object.keys(LIMITS).map((k) => [k, lo(k)]));
const maxs = Object.fromEntries(Object.keys(LIMITS).map((k) => [k, hi(k)]));
const COMBOS = [
  ['default', {}],
  ['cover', { buttons: 'cover' }],
  ['min limits', mins],
  ['max limits', { ...maxs, buttons: 'cover' }],
  ['max limits cutout', maxs],
  ['thin cover', { buttons: 'cover', wall: 1, clearance: 0.1 }],
  ['thick, loose', { wall: 3, back: 3, clearance: 0.6, lip: 2 }],
  ['bumper + ring', { bumper: 2, cameraRing: 2, cameraMargin: 1.5 }],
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

function check(name, params) {
  const t0 = performance.now();
  const model = buildModel(wasm, params);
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
  const g = grown(body, c - 0.05);
  const v = overlap(cs, g);
  g.delete();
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
    ok(bad === 0, `${tag}: ${bad} unsupported overhang faces on the lip`);
  }

  // Camera: the plateau (rounded, from the data) plus the way out.
  const cam = ph.camera;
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

  // Warnings.
  const info = buildInfo(model);
  if (ph.magsafe && p.back > 2.1) ok(info.warnings.some((w) => /MagSafe/i.test(w)), `${tag}: MagSafe back warning missing`);
  if (!(ph.magsafe && p.back > 2.1)) ok(!info.warnings.some((w) => /MagSafe/i.test(w)), `${tag}: spurious MagSafe warning`);
  ok(info.printing.length > 0 && info.parts.case.grams.tpu > 5, `${tag}: info incomplete`);
  const stl = buildSTL(model);
  ok(stl.byteLength > 84 + 50 * 1000, `${tag}: STL too small`);

  const volCm3 = cs.volume() / 1000;
  model.case.delete(); model.phone.delete(); model.phoneBody.delete();
  const flag = failures === before ? 'ok  ' : 'FAIL';
  console.log(`${flag} ${tag.padEnd(46)} ${Math.round(ms)} ms, ${volCm3.toFixed(1)} cm3`);
  return ms;
}
const round2 = (v) => Math.round(v * 100) / 100;

let worst = 0;
for (const id of PHONE_IDS) for (const [name, extra] of COMBOS) worst = Math.max(worst, check(name, { ...extra, model: id }));
ok(worst < 1000, `build time ${Math.round(worst)} ms`);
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
  const sc = buildSchema();
  ok(sc.numeric.wall.min === 1 && sc.enum.model.values.length === PHONE_IDS.length && sc.enum.buttons.values.includes('cover'), 'schema');
  const prompt = phoneCasePrompt(sanitize({ model: 'iphone-xr' }), 'https://gaggioaxel.github.io/3d-print-hub/phone-case/');
  ok(prompt.includes('iphone-12-mini') && prompt.includes('buttons') && prompt.includes('wall') && /TPU/.test(prompt), 'prompt content');
}

console.log(`${checks} checks, ${failures} failed, ${((performance.now() - t00) / 1000).toFixed(1)} s`);
process.exit(failures ? 1 : 0);
