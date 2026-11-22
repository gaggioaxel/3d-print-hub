// Geometry checks: every part builds into a valid solid, the lid never hits
// the base while the hinge swings, closing never levers on the pin, the snap
// only interferes while it is engaging, and the insert clears box and lid.
// Run: node test.mjs            named cases + 40 random configurations
//      node test.mjs 200        named cases + 200 random configurations
import Module from 'manifold-3d';
import { buildModel, openLid, printLid, LIMITS } from './src/box/geometry.js';

const wasm = await Module();
wasm.setup();

const cases = [
  { name: 'default', p: {} },
  { name: 'no latch', p: { latch: false, insert: false } },
  { name: 'low', p: { height: 16 } },
  { name: 'tall and wide', p: { width: 220, depth: 140, height: 80, thickness: 3, dividersX: [0.33, 0.66], dividersY: [0.5] } },
  { name: 'big corners', p: { width: 177, radius: 12, clearance: 0.55, dividersX: [0.3, 0.68], dividersY: [0.3, 0.6] } },
  { name: 'non-grid', p: { width: 150, depth: 110, walls: [
    { axis: 'Y', f: 1 / 3, a: 0, b: 1, handle: { c: 0.3, len: 40 } },
    { axis: 'Y', f: 2 / 3, a: 0, b: 1 },
    { axis: 'X', f: 1 / 3, a: 2 / 3, b: 1 }, { axis: 'X', f: 2 / 3, a: 2 / 3, b: 1 },
    { axis: 'X', f: 0.5, a: 1 / 3, b: 2 / 3, handle: { c: 0.5, len: 20 } },
  ] } },
  // Shallow boxes: large pivot angle when closing (regression for armGap / slot scaling).
  { name: 'shallow deep40', p: { width: 190, depth: 40, height: 29, thickness: 3.6, radius: 8, fillet: 4.6, wave: false, clearance: 0.4 } },
  { name: 'shallow tall', p: { width: 212, depth: 40, height: 84, thickness: 2.2, radius: 29.5, fillet: 1.8, clearance: 0.45, latch: false, insert: false } },
  // Small corner radius with large waves: the base bottom fillet must not go negative.
  { name: 'tiny radius wave', p: { width: 253, depth: 206, height: 102, thickness: 2.9, radius: 1, fillet: 0.4, waveAmp: 1.2, wavePeriod: 14, clearance: 0.5, wave: true } },
  { name: 'tiny radius 2', p: { width: 233, depth: 276, height: 134, thickness: 2.3, radius: 1.5, fillet: 2.7, waveAmp: 1.3, wavePeriod: 5.5, clearance: 0.55, wave: true, insert: false } },
  // Snap-on clip hinge.
  { name: 'snap default', p: { hinge: 'snap' } },
  { name: 'snap low', p: { hinge: 'snap', height: 16, thickness: 3 } },
  { name: 'snap thin lid', p: { hinge: 'snap', height: 20, thickness: 1.2 } },
  { name: 'snap tall', p: { hinge: 'snap', width: 220, depth: 140, height: 120, thickness: 3, dividersX: [0.33, 0.66], dividersY: [0.5] } },
  { name: 'snap small', p: { hinge: 'snap', width: 40, depth: 40, height: 25, radius: 8 } },
  { name: 'snap tiny corners', p: { hinge: 'snap', width: 45, depth: 60, height: 30, radius: 16, wave: false } },
  { name: 'pip small', p: { width: 40, depth: 40, height: 25, radius: 8 } },
  { name: 'smooth', p: { wave: false, fillet: 0, radius: 2, width: 60, depth: 45, height: 20 } },
];

const vol = (a, b) => {
  const x = a.intersect(b);
  const v = x.volume();
  x.delete();
  return v;
};
const swing = (m, lid, axis, deg, other = m.base) => {
  const l = openLid(lid, axis, deg);
  const v = vol(other, l);
  l.delete();
  return v;
};

// Returns a list of problems (empty = all good) and a one-line summary.
function check(p, { step = 2.5, verbose = false } = {}) {
  const problems = [];
  const t0 = performance.now();
  const m = buildModel(wasm, p);
  const ms = performance.now() - t0;
  const d = m.dims;
  const snap = d.hinge === 'snap';
  if (d.joints < 2 || d.joints > 4) problems.push(`joint count ${d.joints}`);
  if (d.W - 2 * d.R >= 4 * 18 + 3 * 4 && d.joints !== 4 && !snap) problems.push(`expected 4 joints, got ${d.joints}`);
  // Joints are inside the box width and do not overlap.
  for (let i = 0; i < d.joints; i++) {
    if (d.jx[i] < -d.W / 2 || d.jx[i] + d.jointL > d.W / 2) problems.push(`joint ${i} outside the width`);
    if (i && d.jx[i] - (d.jx[i - 1] + d.jointL) < 3.9) problems.push(`joints ${i - 1}/${i} too close`);
  }
  for (const [k, s] of [['base', m.base], ['lid', m.lid], ['insert', m.insert]]) {
    if (s && (s.status().value !== 0 || s.isEmpty())) problems.push(`${k} invalid (status ${s.status().value})`);
  }

  // Lid vs base across the whole swing. With the latch on, the first degrees
  // are the intended snap (the hook flexes over the catch).
  const hits = [];
  for (let a = 0; a <= 180; a += step) {
    const v = swing(m, m.lid, m.axis, a);
    if (v > 0.01) hits.push([a, v]);
  }
  const late = hits.filter(([a]) => (p.latch === false ? true : a > 15));
  if (late.length) problems.push(`lid hits base at ${late.map(([a, v]) => `${a}°:${v.toFixed(2)}`).join(' ')}`);

  // Snap: only interferes while hook and catch overlap in height.
  let snapInfo = '';
  if (p.latch !== false) {
    const travel = d.bumpTop - (d.zc - d.c - 0.6 - (d.bd + 0.3) * 2) + 1;
    const maxDeg = (Math.atan(travel / d.Df) * 180) / Math.PI;
    let last = 0, peak = 0;
    for (let a = 0.25; a <= 15; a += 0.25) {
      const v = swing(m, m.lid, m.axis, a);
      if (v > 0.005) last = a;
      peak = Math.max(peak, v);
    }
    snapInfo = `snap until ${last}° (max ${maxDeg.toFixed(1)}°), peak ${peak.toFixed(1)} mm³`;
    if (last > maxDeg) problems.push(`snap interferes until ${last}° (max ${maxDeg.toFixed(1)}°)`);
  }

  if (!snap) {
    // Leverage on the hinge: while closing, the lid rests on the top edge of the
    // back wall and pivots there. With the front still up to 4 mm high, the lid
    // knuckles must not touch the pin. Latch excluded.
    const ml = buildModel(wasm, { ...p, latch: false });
    const F = { y: ml.dims.D / 2, z: ml.dims.Hb };
    const lever = [];
    for (const lift of [0.5, 1, 2, 3, 4]) {
      const v = swing(ml, ml.lid, F, (Math.asin(lift / ml.dims.D) * 180) / Math.PI, ml.base);
      if (v > 0.001) lever.push(`${lift}mm:${v.toFixed(3)}`);
    }
    if (lever.length) problems.push(`closing levers on the pin: ${lever.join(' ')}`);

    // With the lid at the far end of the slotted hole it must still open freely.
    // Below 20° the lid rests on the back wall, which pushes it back along the
    // slot, so the shifted pose is not physically possible there.
    const sh = ml.dims.slot;
    const shifted = ml.lid.translate([0, -sh.len * sh.dir[0], -sh.len * sh.dir[1]]);
    const shiftHits = [];
    for (let a = 20; a <= 180; a += 5) {
      const v = swing(ml, shifted, ml.axis, a, ml.base);
      if (v > 0.01) shiftHits.push(`${a}°:${v.toFixed(2)}`);
    }
    if (shiftHits.length) problems.push(`lid at slot end hits base: ${shiftHits.join(' ')}`);
    shifted.delete();
    ml.base.delete();
    ml.lid.delete();
    ml.insert?.delete();

  } else {
    // Snap clip: the pin has clearance inside the ring, interferes with the
    // mouth by the intended amount, and the lid pops out through the mouth.
    const cl = d.clip;
    const ml = buildModel(wasm, { ...p, latch: false });
    const shiftVol = (s) => {
      const q = Math.SQRT1_2;
      const l = ml.lid.translate([0, s * q, s * q]);
      const v = vol(ml.base, l);
      l.delete();
      return v;
    };
    if (Math.abs(cl.interference - 0.45) > 1e-6 || cl.mouth <= 0.5) problems.push(`mouth ${cl.mouth.toFixed(2)}, interference ${cl.interference.toFixed(2)}`);
    if (cl.ri - d.rp < d.c - 1e-9) problems.push(`pin clearance in the ring ${(cl.ri - d.rp).toFixed(2)}`);
    const v0 = shiftVol(0), vMouth = shiftVol(cl.mouthU + 0.4), vOut = shiftVol(cl.Rc + d.rp + 1.5);
    if (v0 > 0.001) problems.push(`pin touches the clip ring at rest: ${v0.toFixed(3)}`);
    if (vMouth < 0.2) problems.push(`pin does not interfere with the mouth: ${vMouth.toFixed(3)}`);
    if (vOut > 0.001) problems.push(`lid does not clear the clips when pulled out: ${vOut.toFixed(3)}`);
    ml.base.delete();
    ml.lid.delete();
    ml.insert?.delete();
  }

  // Insert: clear of the box and of the lid at every angle.
  if (m.insert) {
    const vb = vol(m.insert, m.base);
    if (vb > 0.001) problems.push(`insert hits base: ${vb.toFixed(2)}`);
    for (let a = 0; a <= 180; a += 10) {
      const v = swing(m, m.lid, m.axis, a, m.insert);
      if (v > 0.001) problems.push(`insert hits lid at ${a}°: ${v.toFixed(2)}`);
    }
  }

  // Print pose: both parts on the bed.
  const open = printLid(m);
  const zLid = open.boundingBox().min[2], zBase = m.base.boundingBox().min[2];
  if (snap) {
    const bb = open.boundingBox(), bs = m.base.boundingBox();
    if (bb.min[0] < bs.max[0] + 5) problems.push('lid overlaps the base in the print layout');
  }
  if (Math.abs(zLid) > 0.01 || Math.abs(zBase) > 0.01) problems.push(`not on the bed: lid z ${zLid.toFixed(2)}, base z ${zBase.toFixed(2)}`);
  open.delete();

  const summary =
    `${ms.toFixed(0)}ms  base ${(m.base.volume() / 1000).toFixed(1)}cm³  lid ${(m.lid.volume() / 1000).toFixed(1)}cm³` +
    `  ${d.hinge} ×${d.joints}` +
    (m.insert ? `  insert ${d.ins.W.toFixed(1)}×${d.ins.D.toFixed(1)}×${d.ins.H.toFixed(1)}` : '') +
    (verbose && snapInfo ? `  ${snapInfo}` : '');
  m.base.delete();
  m.lid.delete();
  m.insert?.delete();
  return { problems, summary };
}

let fail = 0;
for (const { name, p } of cases) {
  const { problems, summary } = check(p, { verbose: true });
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${name.padEnd(18)} ${summary}`);
  for (const pr of problems) console.log(`       ${pr}`);
  if (problems.length) fail++;
}

// Random configurations across the whole parameter range (seeded, so a
// failure can be reproduced from the printed parameters).
let seed = 12345;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (k) => {
  const [a, b, s] = LIMITS[k];
  return Math.round((a + rnd() * (b - a)) / s) * s;
};
const runs = Number(process.argv[2] ?? 40);
for (let i = 0; i < runs; i++) {
  const p = {};
  for (const k of Object.keys(LIMITS)) p[k] = +pick(k).toFixed(3);
  p.wave = rnd() > 0.3;
  p.latch = rnd() > 0.2;
  p.insert = rnd() > 0.2;
  p.hinge = rnd() > 0.5 ? 'snap' : 'print-in-place';
  const walls = [];
  const nY = Math.floor(rnd() * 3), nX = Math.floor(rnd() * 3);
  for (let k = 1; k <= nY; k++) walls.push({ axis: 'Y', f: k / (nY + 1), a: 0, b: 1, ...(k === 1 && rnd() > 0.4 ? { handle: { c: rnd(), len: 10 + rnd() * 80 } } : {}) });
  for (let k = 1; k <= nX; k++) walls.push({ axis: 'X', f: k / (nX + 1), a: nY ? 1 / (nY + 1) : 0, b: 1, ...(rnd() > 0.7 ? { handle: { c: rnd(), len: 10 + rnd() * 40 } } : {}) });
  p.walls = walls;
  const { problems } = check(p, { step: 5 });
  if (problems.length) {
    fail++;
    console.log(`FAIL random #${i}: ${JSON.stringify(p)}`);
    for (const pr of problems) console.log(`       ${pr}`);
  }
}
console.log(`${runs} random configurations checked`);
console.log(fail ? `FAILED (${fail})` : 'OK');
process.exit(fail ? 1 : 0);
