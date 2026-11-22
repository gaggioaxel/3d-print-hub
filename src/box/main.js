import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import Module from 'manifold-3d';
import wasmBinary from '../../node_modules/manifold-3d/manifold.wasm';
import { DEFAULTS, LIMITS, sanitize, derive, buildModel, cellsOf, cellAt } from './geometry.js';
import { buildInfo, buildSchema, buildSTL, stlFileNames, toBase64, mergeParams, parseUrl, resolveConfig, buildShareUrl } from './info.js';
import { version } from '../../package.json';
import { mountAiButton } from '../shared/ai-button.js';
import { boxPrompt } from './prompt.js';

const STORE = 'hinged-box-generator:v1';
const $ = (id) => document.getElementById(id);
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// ---------- State ----------
// URL parameters (?width=120, #config=..., rows=3,2,1) take precedence over localStorage.
const urlCfg = resolveConfig(sanitize(loadParams()), parseUrl(location.search, location.hash));
let params = urlCfg.params;
let notices = [...urlCfg.ignored, ...urlCfg.clamped.map((c) => `clamped ${c}`)];
function loadParams() {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
}
function saveParams() {
  try { localStorage.setItem(STORE, JSON.stringify(params)); } catch { /* ignore */ }
}

// ---------- Panel ----------
const GROUPS = [
  { title: 'Outer size', items: [['width', 'Width', 'X'], ['depth', 'Depth', 'Y'], ['height', 'Height (closed)', 'Z']] },
  { title: 'Walls', items: [['thickness', 'Thickness'], ['radius', 'Corner radius'], ['fillet', 'Edge fillet']] },
  { title: 'Texture', toggle: ['wave', 'Wavy walls'], items: [['waveAmp', 'Wave depth'], ['wavePeriod', 'Wave pitch']] },
  {
    title: 'Hinge, latch and tolerances',
    choice: ['hinge', [['print-in-place', 'Print-in-place hinge (printed assembled)'], ['snap', 'Snap-on clip hinge (print apart, push together)']]],
    toggle: ['latch', 'Snap latch'],
    choice2: ['latchStyle', [['flap', 'Simple flap'], ['guarded', 'Guarded tongue']]],
    items: [['clearance', 'Hinge and latch clearance']] },
  {
    title: 'Insert with compartments',
    toggle: ['insert', 'Make the insert'],
    items: [['insertWall', 'Insert wall thickness'], ['insertGap', 'Insert-to-box clearance']],
  },
];
const inputs = {};
function buildPanel() {
  const root = $('controls');
  for (const g of GROUPS) {
    const sec = document.createElement('section');
    const h = document.createElement('h2');
    h.textContent = g.title;
    sec.append(h);
    const addChoice = (key, options, aria) => {
      const box = document.createElement('div');
      box.setAttribute('role', 'radiogroup');
      box.setAttribute('aria-label', aria);
      box.style.marginBottom = '10px';
      inputs[key] = { radios: [], box };
      for (const [value, label] of options) {
        const lab = document.createElement('label');
        lab.className = 'toggle';
        lab.style.marginBottom = '6px';
        const rb = Object.assign(document.createElement('input'), { type: 'radio', name: key, value, checked: params[key] === value });
        rb.addEventListener('change', () => { if (rb.checked) { params[key] = value; changed(); } });
        lab.append(rb, label);
        box.append(lab);
        inputs[key].radios.push(rb);
      }
      sec.append(box);
    };
    if (g.choice) addChoice(g.choice[0], g.choice[1], 'Hinge type');
    if (g.toggle) {
      const [key, label] = g.toggle;
      const lab = document.createElement('label');
      lab.className = 'toggle';
      lab.style.marginBottom = '10px';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = params[key];
      cb.addEventListener('change', () => { params[key] = cb.checked; changed(); });
      lab.append(cb, label);
      sec.append(lab);
      inputs[key] = { cb };
    }
    if (g.choice2) addChoice(g.choice2[0], g.choice2[1], 'Latch style');
    for (const [key, label, axis] of g.items) {
      const [min, max, step] = LIMITS[key];
      const f = document.createElement('div');
      f.className = 'field';
      f.dataset.key = key;
      f.innerHTML = `<label><span>${label}</span>${axis ? `<small>${axis}</small>` : ''}</label>`;
      const range = Object.assign(document.createElement('input'), { type: 'range', min, max, step, value: params[key] });
      range.setAttribute('aria-label', label);
      const wrap = document.createElement('div');
      wrap.className = 'num';
      const num = Object.assign(document.createElement('input'), { type: 'number', min, max, step, value: params[key] });
      num.setAttribute('aria-label', label + ' in mm');
      const unit = document.createElement('span');
      unit.textContent = 'mm';
      wrap.append(num, unit);
      range.addEventListener('input', () => { num.value = range.value; params[key] = +range.value; changed(); });
      num.addEventListener('change', () => {
        const raw = num.value.trim() === '' ? NaN : +num.value;
        const v = Math.min(max, Math.max(min, Number.isFinite(raw) ? raw : params[key]));
        num.value = v; range.value = v; params[key] = v; changed();
      });
      f.append(range, wrap);
      sec.append(f);
      inputs[key] = { range, num, field: f };
    }
    for (const [key, label] of g.after || []) {
      const lab = document.createElement('label');
      lab.className = 'toggle';
      lab.style.marginBottom = '10px';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = params[key];
      cb.addEventListener('change', () => { params[key] = cb.checked; changed(); });
      lab.append(cb, label);
      sec.append(lab);
      inputs[key] = { cb, field: lab };
    }
    root.append(sec);
  }
  refreshPanel();
}
function refreshPanel() {
  for (const [key, el] of Object.entries(inputs)) {
    if (el.radios) for (const rb of el.radios) rb.checked = rb.value === params[key];
    if (el.cb) el.cb.checked = params[key];
    if (el.range) { el.range.value = params[key]; el.num.value = params[key]; }
  }
  inputs.latchStyle.box.style.opacity = params.latch ? '' : '0.45';
  for (const rb of inputs.latchStyle.radios) rb.disabled = !params.latch;
  for (const k of ['waveAmp', 'wavePeriod']) inputs[k].field.classList.toggle('disabled', !params.wave);
  for (const k of ['insertWall', 'insertGap']) inputs[k].field.classList.toggle('disabled', !params.insert);
  $('dividers').classList.toggle('disabled', !params.insert);
  $('downloadInsert').hidden = !params.insert;
}

// ---------- 3D scene ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
camera.up.set(0, 0, 1);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.12;

scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8478, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.7);
sun.position.set(-1.2, -2, 3);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xffffff, 0.5);
fill.position.set(2, 1.5, 1);
scene.add(fill);

let grid = null;
function makeGrid() {
  if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
  grid = new THREE.GridHelper(600, 60, css('--grid-a'), css('--grid-b'));
  grid.rotation.x = Math.PI / 2;
  grid.position.z = -0.05;
  scene.add(grid);
}

const material = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.0 });
const edgeMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.35 });
const insertMat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.0 });
const insertEdge = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.35 });
function applyTheme() {
  scene.background = new THREE.Color(css('--viewport'));
  material.color.set(css('--model'));
  edgeMat.color.set(css('--edge'));
  insertMat.color.set(css('--insert'));
  insertEdge.color.set(css('--insert-edge'));
  makeGrid();
}

const baseGroup = new THREE.Group();
const pivot = new THREE.Group();
const lidGroup = new THREE.Group();
pivot.add(lidGroup);
const insertGroup = new THREE.Group();
scene.add(baseGroup, pivot, insertGroup);

function clearGroup(group) {
  for (const c of [...group.children]) { group.remove(c); c.geometry.dispose(); }
}
function toObject(mesh, group, mat = material, edge = edgeMat) {
  clearGroup(group);
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mesh.vertProperties.filter((_, i) => i % mesh.numProp < 3)), 3));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.triVerts), 1));
  const edges = new THREE.EdgesGeometry(geo, 40);
  geo = toCreasedNormals(geo, THREE.MathUtils.degToRad(32));
  group.add(new THREE.Mesh(geo, mat), new THREE.LineSegments(edges, edge));
}

function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / Math.max(1, r.height);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas.parentElement);

function fitView() {
  const d = derive(params);
  const open = openDeg > 90; // open: also frame the lid lying on the bed
  const span = open ? Math.max(d.W * 1.1, (2 * d.ya + d.D) * 0.8, d.H * 1.4) : Math.max(d.W * 1.1, d.D + d.ya * 0.6, d.H * 1.4);
  const dist = span * 2.6;
  const target = new THREE.Vector3(0, open ? d.ya : d.ya * 0.35, d.H * (open ? 0.7 : 0.4));
  controls.target.copy(target);
  camera.position.set(target.x + dist * 0.62, target.y - dist * 0.72, target.z + dist * 0.55);
  camera.near = dist / 50;
  camera.far = dist * 20;
  camera.updateProjectionMatrix();
  controls.update();
}

// Opening the lid past 135° lifts the insert out of the box: by 180° it sits
// fully above the rim, so the compartments are easy to see.
let openDeg = 0;
function placeInsert() {
  const d = derive(params);
  const t = Math.min(1, Math.max(0, (openDeg - 135) / 45));
  const ease = t * t * (3 - 2 * t);
  insertGroup.position.z = ease * (d.Hb - d.ins.z0 + 6);
}

function setOpen(deg) {
  openDeg = deg;
  $('open').value = deg;
  pivot.rotation.x = THREE.MathUtils.degToRad(-deg);
  $('openVal').textContent = `${deg}°`;
  placeInsert();
}

renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

// ---------- Rebuild ----------
let wasm = null;
let model = null;
let timer = 0;
let lastSize = '';
let lastInfo = null;
let lastError = null;
let lastNotes = []; // clamping notices of the last setParams call

function changed() {
  refreshPanel();
  saveParams();
  drawDividers();
  clearTimeout(timer);
  $('busy').classList.add('on');
  timer = setTimeout(rebuild, 90);
}
// Runs a pending debounced rebuild right now.
function flush() {
  if (timer) rebuild();
}

function rebuild() {
  clearTimeout(timer);
  timer = 0;
  if (!wasm) return false;
  const t0 = performance.now();
  let next;
  try {
    next = buildModel(wasm, params);
  } catch (err) {
    console.error(err);
    lastError = String(err?.message || err);
    $('busy').textContent = 'Geometry error';
    return false;
  }
  lastError = null;
  if (model) { model.base.delete(); model.lid.delete(); model.insert?.delete(); }
  model = next;
  const d = model.dims;
  toObject(model.base.getMesh(), baseGroup);
  toObject(model.lid.getMesh(), lidGroup);
  if (model.insert) toObject(model.insert.getMesh(), insertGroup, insertMat, insertEdge);
  else clearGroup(insertGroup);
  placeInsert();
  pivot.position.set(0, d.ya, d.za);
  lidGroup.position.set(0, -d.ya, -d.za);

  const vol = (model.base.volume() + model.lid.volume()) / 1000;
  const volI = model.insert ? model.insert.volume() / 1000 : 0;
  const I = d.ins;
  const cells = cellsOf(params.walls).length;
  $('stats').innerHTML = [
    ['Outside', `${fmt(d.W)} × ${fmt(d.D)} × ${fmt(d.H)} mm`],
    ['Box inside', `${fmt(d.Wi)} × ${fmt(d.Di)} × ${fmt(d.H - 2 * d.t)} mm`],
    ...(model.insert ? [
      ['Insert', `${fmt(I.W)} × ${fmt(I.D)} × ${fmt(I.H)} mm`],
      ['Compartments', `${cells} · ${fmt(I.inH)} mm deep`],
    ] : []),
    ['Hinge', d.hinge === 'snap'
      ? `snap-on clip, ${d.joints} joints, Ø ${fmt(d.rp * 2)} mm pins<br>print base and lid apart`
      : `print-in-place, ${d.joints} joints, Ø ${fmt(d.rp * 2)} mm pins`],
    ['Material', `box ${fmt(vol)} cm³ (~${Math.round(vol * 1.24)} g)` + (volI ? `<br>insert ${fmt(volI)} cm³ (~${Math.round(volI * 1.24)} g)` : '')],
    ['Compute', `${Math.round(performance.now() - t0)} ms`],
  ].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');

  const size = `${d.W}|${d.D}|${d.H}`;
  if (size !== lastSize) { if (!lastSize) fitView(); lastSize = size; }
  $('busy').classList.remove('on');
  $('busy').textContent = 'Computing…';
  $('download').disabled = false;
  $('downloadInsert').disabled = false;
  lastInfo = buildInfo(model);
  window.dispatchEvent(new CustomEvent('hingedbox:change', { detail: lastInfo }));
  return true;
}
const fmt = (v) => (Math.round(v * 10) / 10).toString();

function saveFile(stl, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([stl], { type: 'model/stl' }));
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function download(part = 'box') {
  flush();
  if (!model || (part === 'insert' && !model.insert)) return;
  saveFile(buildSTL(model, part), stlFileNames(model.params, model.dims)[part]);
}
function downloadInsert() { download('insert'); }

// ---------- Compartment editor (top view) ----------
// Front (latch side) at the bottom, back (hinge) at the top. Divider
// coordinates are 0..1 fractions of the insert interior.
const gc = $('gridCanvas');
const gx = gc.getContext('2d');
const EPS = 1e-6;
let layout = null;
let sel = null; // { type: 'cell', rect } | { type: 'wall', w }
let drag = null;

const toPx = (fx, fy) => [layout.x0 + fx * layout.w, layout.y0 + (1 - fy) * layout.h];
const toFr = (px, py) => [(px - layout.x0) / layout.w, 1 - (py - layout.y0) / layout.h];
function wallInfo(w) {
  const i = params.walls.indexOf(w);
  return i >= 0 ? derive(params).ins.walls[i] : null;
}
// Position in mm along a segment (same convention as geometry.js) <-> pixels.
function alongPx(w, mm) {
  const I = layout.I;
  return w.axis === 'Y'
    ? toPx((mm + I.inW / 2) / I.inW, w.f)
    : toPx(w.f, (mm + I.inD / 2) / I.inD);
}
function pointerAlongMm(w, px, py) {
  const I = layout.I, [fx, fy] = toFr(px, py);
  return w.axis === 'Y' ? fx * I.inW - I.inW / 2 : fy * I.inD - I.inD / 2;
}

function drawDividers() {
  const d = derive(params);
  const I = d.ins;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = gc.clientWidth || 288;
  const pad = 22;
  const scale = Math.min((cssW - 2 * pad) / I.inW, 220 / I.inD);
  const cssH = Math.round(I.inD * scale + 2 * pad);
  gc.style.height = cssH + 'px';
  gc.width = Math.round(cssW * dpr);
  gc.height = Math.round(cssH * dpr);
  gx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = I.inW * scale, h = I.inD * scale;
  layout = { x0: (cssW - w) / 2, y0: pad, w, h, scale, d, I };
  const { x0, y0 } = layout;

  gx.clearRect(0, 0, cssW, cssH);
  gx.fillStyle = css('--panel');
  gx.strokeStyle = css('--muted');
  gx.lineWidth = 1.5;
  gx.beginPath();
  gx.roundRect(x0, y0, w, h, Math.min(I.inR * scale, w / 2, h / 2));
  gx.fill();
  gx.stroke();
  gx.fillStyle = css('--muted');
  gx.font = '10px system-ui, sans-serif';
  gx.textAlign = 'center';
  gx.fillText('back · hinge', x0 + w / 2, y0 - 7);
  gx.fillText('front', x0 + w / 2, y0 + h + 15);

  // Selected compartment.
  if (sel?.type === 'cell') {
    const [ax, ay] = toPx(sel.rect.x0, sel.rect.y1), [bx, by] = toPx(sel.rect.x1, sel.rect.y0);
    gx.fillStyle = css('--accent');
    gx.globalAlpha = 0.15;
    gx.fillRect(ax, ay, bx - ax, by - ay);
    gx.globalAlpha = 1;
  }

  // Dividers.
  params.walls.forEach((wl, i) => {
    const info = I.walls[i];
    if (!info) return;
    const [ax, ay] = wl.axis === 'X' ? toPx(wl.f, wl.a) : toPx(wl.a, wl.f);
    const [bx, by] = wl.axis === 'X' ? toPx(wl.f, wl.b) : toPx(wl.b, wl.f);
    const selected = sel?.type === 'wall' && sel.w === wl;
    gx.strokeStyle = css('--accent');
    gx.lineWidth = Math.max(wl.handle ? 5 : 2, info.th * scale) + (selected ? 3 : 0);
    gx.globalAlpha = selected ? 1 : 0.85;
    gx.beginPath(); gx.moveTo(ax, ay); gx.lineTo(bx, by); gx.stroke();
    gx.globalAlpha = 1;
    if (wl.handle && info.slotL > 0) {
      // Finger slot with its two resize grips.
      const [p0x, p0y] = alongPx(wl, info.slotC - info.slotL / 2);
      const [p1x, p1y] = alongPx(wl, info.slotC + info.slotL / 2);
      gx.strokeStyle = css('--panel');
      gx.lineWidth = 3;
      gx.lineCap = 'round';
      gx.beginPath(); gx.moveTo(p0x, p0y); gx.lineTo(p1x, p1y); gx.stroke();
      gx.lineCap = 'butt';
      gx.fillStyle = css('--text');
      for (const [cx, cy] of [[p0x, p0y], [p1x, p1y]]) { gx.beginPath(); gx.arc(cx, cy, 3.5, 0, Math.PI * 2); gx.fill(); }
    }
  });

  // Compartment sizes (clear span, approximated with the base thickness).
  gx.fillStyle = css('--text');
  gx.textAlign = 'center';
  for (const c of cellsOf(params.walls)) {
    const wmm = (c.x1 - c.x0) * I.inW - d.divT * ((c.x0 > EPS) + (c.x1 < 1 - EPS)) / 2;
    const hmm = (c.y1 - c.y0) * I.inD - d.divT * ((c.y0 > EPS) + (c.y1 < 1 - EPS)) / 2;
    const [cx, cy] = toPx((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2);
    const label = `${fmt(wmm)}×${fmt(hmm)}`;
    if (gx.measureText(label).width < (c.x1 - c.x0) * w - 4 && (c.y1 - c.y0) * h > 12) gx.fillText(label, cx, cy + 3);
  }
  renderTools();
}

// What is under the pointer: slot end, slot, divider, compartment.
function hitTest(px, py) {
  if (!layout) return null;
  const I = layout.I;
  for (let i = params.walls.length - 1; i >= 0; i--) {
    const wl = params.walls[i], info = I.walls[i];
    if (!wl.handle || !info || !info.slotL) continue;
    const ends = [info.slotC - info.slotL / 2, info.slotC + info.slotL / 2];
    for (let k = 0; k < 2; k++) {
      const [ex, ey] = alongPx(wl, ends[k]);
      if (Math.hypot(px - ex, py - ey) < 8) return { kind: 'end', w: wl, side: k };
    }
    const [ax, ay] = alongPx(wl, ends[0]), [bx, by] = alongPx(wl, ends[1]);
    const inX = wl.axis === 'Y' ? px > ax && px < bx && Math.abs(py - ay) < 6 : py < ay && py > by && Math.abs(px - ax) < 6;
    if (inX) return { kind: 'slot', w: wl, grab: pointerAlongMm(wl, px, py) - info.slotC };
  }
  const [fx, fy] = toFr(px, py);
  let best = null, bd = 7;
  for (const wl of params.walls) {
    const [lx, ly] = wl.axis === 'X' ? toPx(wl.f, 0) : toPx(0, wl.f);
    const dist = wl.axis === 'X' ? Math.abs(px - lx) : Math.abs(py - ly);
    const t = wl.axis === 'X' ? fy : fx;
    if (dist < bd && t >= wl.a - 0.02 && t <= wl.b + 0.02) { bd = dist; best = wl; }
  }
  if (best) return { kind: 'wall', w: best };
  if (fx > 0 && fx < 1 && fy > 0 && fy < 1) return { kind: 'cell', rect: cellAt(params.walls, fx, fy) };
  return null;
}

// Dividers ending on `w` (T-junctions): they follow it when it moves.
function attachedTo(w, f = w.f) {
  const out = [];
  for (const v of params.walls) {
    if (v === w || v.axis === w.axis) continue;
    if (v.f < w.a - EPS || v.f > w.b + EPS) continue;
    if (Math.abs(v.a - f) < EPS) out.push([v, 'a']);
    if (Math.abs(v.b - f) < EPS) out.push([v, 'b']);
  }
  return out;
}

gc.addEventListener('pointerdown', (ev) => {
  const r = gc.getBoundingClientRect();
  const hit = hitTest(ev.clientX - r.left, ev.clientY - r.top);
  drag = null; // drop any drag left over from a lost pointerup
  if (!hit) { sel = null; drawDividers(); return; }
  sel = hit.kind === 'cell' ? { type: 'cell', rect: hit.rect } : { type: 'wall', w: hit.w };
  if (hit.kind !== 'cell') {
    drag = { ...hit, moved: false, attached: hit.kind === 'wall' ? attachedTo(hit.w) : [] };
    gc.setPointerCapture(ev.pointerId);
  }
  drawDividers();
});
gc.addEventListener('pointermove', (ev) => {
  const r = gc.getBoundingClientRect();
  const px = ev.clientX - r.left, py = ev.clientY - r.top;
  if (!drag) {
    const hit = hitTest(px, py);
    gc.style.cursor = !hit ? 'default'
      : hit.kind === 'cell' ? 'pointer'
      : hit.kind === 'slot' ? 'grab'
      : (hit.w.axis === 'X') === (hit.kind === 'wall') ? 'ew-resize' : 'ns-resize';
    return;
  }
  const w = drag.w;
  drag.moved = true;
  if (drag.kind === 'wall') {
    const [fx, fy] = toFr(px, py);
    let f = Math.min(0.97, Math.max(0.03, w.axis === 'X' ? fx : fy));
    // Attached segments must not flip over.
    for (const [v, end] of drag.attached) {
      const other = end === 'a' ? v.b : v.a;
      f = end === 'a' ? Math.min(f, other - 0.03) : Math.max(f, other + 0.03);
    }
    for (const [v, end] of drag.attached) v[end] = f;
    w.f = f;
  } else {
    const info = wallInfo(w);
    if (!info) return;
    const mm = pointerAlongMm(w, px, py);
    if (drag.kind === 'slot') {
      w.handle.c = Math.min(1, Math.max(0, (mm - drag.grab - info.s0) / (info.s1 - info.s0)));
    } else {
      w.handle.len = Math.max(info.slotMin || 10, Math.min(info.room || 300, 2 * Math.abs(mm - info.slotC)));
    }
  }
  drawDividers();
});
const endDrag = () => {
  if (drag?.moved) changed();
  drag = null;
};
gc.addEventListener('pointerup', endDrag);
gc.addEventListener('pointercancel', endDrag);
gc.addEventListener('dblclick', (ev) => {
  const r = gc.getBoundingClientRect();
  const hit = hitTest(ev.clientX - r.left, ev.clientY - r.top);
  if (hit && hit.kind !== 'cell') removeWall(hit.w);
});

// Removes a divider: segments that ended on it are extended to the next
// divider (or the wall), so the compartments merge.
function removeWall(w) {
  const att = attachedTo(w);
  params.walls = params.walls.filter((v) => v !== w);
  for (const [v, end] of att) {
    const dir = end === 'a' ? -1 : 1;
    let lim = dir < 0 ? 0 : 1;
    for (const o of params.walls) {
      if (o.axis !== w.axis || v.f < o.a - EPS || v.f > o.b + EPS) continue;
      if (dir < 0 && o.f < w.f - EPS && o.f > lim) lim = o.f;
      if (dir > 0 && o.f > w.f + EPS && o.f < lim) lim = o.f;
    }
    v[end] = lim;
  }
  // Identical segments after merging: keep one.
  params.walls = params.walls.filter((v, i, all) =>
    all.findIndex((o) => o.axis === v.axis && Math.abs(o.f - v.f) < EPS && Math.abs(o.a - v.a) < EPS && Math.abs(o.b - v.b) < EPS) === i);
  sel = null;
  changed();
}

// Splits a compartment into n equal parts with segments across it.
function splitWalls(walls, rect, axis, n) {
  const out = walls.map((w) => ({ ...w }));
  for (let k = 1; k < n; k++) {
    if (axis === 'X') out.push({ axis: 'X', f: rect.x0 + ((rect.x1 - rect.x0) * k) / n, a: rect.y0, b: rect.y1 });
    else out.push({ axis: 'Y', f: rect.y0 + ((rect.y1 - rect.y0) * k) / n, a: rect.x0, b: rect.x1 });
  }
  return out;
}
function splitCell(rect, axis, n) {
  params.walls = splitWalls(params.walls, rect, axis, n);
  sel = null;
  changed();
}

// Panel below the editor: actions for the selected compartment or divider.
function renderTools() {
  const box = $('divTools');
  const I = layout?.I;
  if (!I) return;
  if (!sel) {
    box.dataset.mode = '';
    box.innerHTML = '<p class="hint">Click a compartment to split it, or a divider to move it, turn it into a handle or remove it.</p>';
    return;
  }
  if (sel.type === 'cell') {
    const { rect } = sel;
    const wmm = fmt((rect.x1 - rect.x0) * I.inW), hmm = fmt((rect.y1 - rect.y0) * I.inD);
    const key = [rect.x0, rect.x1, rect.y0, rect.y1].map((v) => v.toFixed(5)).join() + `|${wmm}|${hmm}`;
    if (box.dataset.mode === 'cell' && box.dataset.key === key) return;
    box.dataset.mode = 'cell';
    box.dataset.key = key;
    box.innerHTML = `<p class="tools-title">Compartment ${wmm} × ${hmm} mm</p>
      <div class="row"><span>Split into</span><input id="splitN" type="number" min="2" max="8" value="2" aria-label="Number of parts">
      <button id="splitV">columns</button><button id="splitH">rows</button></div>`;
    // Split whatever compartment is selected at click time.
    $('splitV').onclick = () => sel?.type === 'cell' && splitCell(sel.rect, 'X', clampN($('splitN').value));
    $('splitH').onclick = () => sel?.type === 'cell' && splitCell(sel.rect, 'Y', clampN($('splitN').value));
    return;
  }
  const w = sel.w, info = wallInfo(w);
  if (!info) { sel = null; box.dataset.mode = ''; renderTools(); return; }
  const key = `${params.walls.indexOf(w)}|${!!w.handle}|${info.room?.toFixed(1)}|${info.slotMin?.toFixed(1)}|${info.slotL > 0}|${fmt(info.s1 - info.s0)}`;
  if (box.dataset.mode === 'wall' && box.dataset.key === key) {
    syncWallTools(w, info);
    return;
  }
  box.dataset.mode = 'wall';
  box.dataset.key = key;
  const len = fmt(info.s1 - info.s0);
  box.innerHTML = `<p class="tools-title">${w.axis === 'X' ? 'Vertical' : 'Horizontal'} divider · ${len} mm</p>
    <label class="toggle"><input type="checkbox" id="isHandle" ${w.handle ? 'checked' : ''}> Handle with finger slot</label>
    ${w.handle ? (info.slotL > 0 ? `
    <div class="field"><label><span>Slot width</span></label>
      <input type="range" id="slotLen" min="${Math.ceil(info.slotMin)}" max="${Math.floor(info.room)}" step="1">
      <div class="num"><input type="number" id="slotLenN" min="${Math.ceil(info.slotMin)}" max="${Math.floor(info.room)}" step="1"><span>mm</span></div></div>
    <div class="field"><label><span>Slot position</span></label>
      <input type="range" id="slotPos" min="0" max="100" step="1">
      <div class="num"><input type="number" id="slotPosN" min="0" max="100" step="1"><span>%</span></div></div>`
      : '<p class="hint">No room for a finger slot here (box too low or segment too short): the divider stays raised.</p>') : ''}
    <div class="row"><button id="delWall">Remove divider</button></div>`;
  // Handlers act on the divider selected at event time, never a stale one.
  const cur = () => (sel?.type === 'wall' ? sel.w : null);
  $('isHandle').onchange = (e) => {
    const c = cur();
    if (!c) return;
    if (e.target.checked) c.handle = { c: 0.5, len: 50 }; else delete c.handle;
    changed();
  };
  $('delWall').onclick = () => { const c = cur(); if (c) removeWall(c); };
  if (w.handle && info.slotL > 0) {
    const setLen = (v) => { const c = cur(); if (c?.handle && Number.isFinite(+v)) { c.handle.len = +v; changed(); } };
    const setPos = (v) => { const c = cur(); if (c?.handle && Number.isFinite(+v)) { c.handle.c = Math.min(1, Math.max(0, +v / 100)); changed(); } };
    $('slotLen').oninput = (e) => setLen(e.target.value);
    $('slotLenN').onchange = (e) => setLen(e.target.value);
    $('slotPos').oninput = (e) => setPos(e.target.value);
    $('slotPosN').onchange = (e) => setPos(e.target.value);
    syncWallTools(w, info);
  }
}
function syncWallTools(w, info) {
  if (!w.handle || !info.slotL) return;
  const pos = Math.round(((info.slotC - info.s0) / (info.s1 - info.s0)) * 100);
  for (const [id, v] of [['slotLen', Math.round(info.slotL)], ['slotLenN', Math.round(info.slotL)], ['slotPos', pos], ['slotPosN', pos]]) {
    const el = $(id);
    if (el && document.activeElement !== el) el.value = v;
  }
}
const clampN = (v) => Math.max(2, Math.min(8, Math.round(+v || 2)));

$('divClear').addEventListener('click', () => { params.walls = []; sel = null; changed(); });
// Even n x m grid; keeps a handle if there was one.
function evenGrid(n, m) {
  const hadHandle = params.walls.some((w) => w.handle);
  const walls = [
    ...Array.from({ length: n - 1 }, (_, i) => ({ axis: 'X', f: (i + 1) / n, a: 0, b: 1 })),
    ...Array.from({ length: m - 1 }, (_, i) => ({ axis: 'Y', f: (i + 1) / m, a: 0, b: 1 })),
  ];
  if (hadHandle) {
    const axis = params.width >= params.depth ? 'Y' : 'X';
    const c = walls.filter((w) => w.axis === axis).sort((p, q) => Math.abs(p.f - 0.5) - Math.abs(q.f - 0.5))[0];
    if (c) c.handle = { c: 0.5, len: 50 };
  }
  return walls;
}
$('applyGrid').addEventListener('click', () => {
  const n = Math.max(1, Math.min(12, Math.round(+$('cols').value || 1)));
  const m = Math.max(1, Math.min(12, Math.round(+$('rows').value || 1)));
  $('cols').value = n;
  $('rows').value = m;
  params.walls = evenGrid(n, m);
  sel = null;
  changed();
});

// Replaces the params, updates the whole UI and rebuilds synchronously
// (shared by the UI, the URL loader and window.hingedBox).
function applyParams(next) {
  params = sanitize(next);
  sel = null;
  refreshPanel();
  saveParams();
  drawDividers();
  return rebuild();
}
$('reset').addEventListener('click', () => {
  lastSize = '';
  applyParams({ ...DEFAULTS });
});

// ---------- Notices and links ----------
function showNotice(list) {
  const box = $('notice');
  if (!list.length) { box.hidden = true; return; }
  box.hidden = false;
  box.querySelector('span').textContent = 'Ignored or adjusted URL parameters: ' + list.join('; ') + '.';
}
$('noticeClose').addEventListener('click', () => { $('notice').hidden = true; });
$('copyLink').addEventListener('click', async () => {
  flush();
  const url = buildShareUrl(params, location.origin + location.pathname);
  history.replaceState(null, '', url.slice(location.origin.length));
  const btn = $('copyLink'), label = btn.textContent;
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch {
    try {
      const ta = Object.assign(document.createElement('textarea'), { value: url });
      ta.style.cssText = 'position:fixed;opacity:0';
      document.body.append(ta); ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    } catch { /* ignore */ }
  }
  btn.textContent = ok ? 'Link copied' : 'Link is in the address bar';
  setTimeout(() => { btn.textContent = label; }, 2000);
});

// ---------- Startup ----------
$('open').addEventListener('input', (e) => setOpen(+e.target.value));
$('download').addEventListener('click', () => download('box'));
$('downloadInsert').addEventListener('click', downloadInsert);
$('fit').addEventListener('click', fitView);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyTheme(); drawDividers(); });
window.addEventListener('resize', drawDividers);

buildPanel();
applyTheme();
setOpen(+$('open').value);
resize();
drawDividers();

let resolveReady, rejectReady;
const readyPromise = new Promise((res, rej) => { resolveReady = res; rejectReady = rej; });
readyPromise.catch(() => {});

Module({ wasmBinary })
  .then((m) => {
    m.setup();
    wasm = m;
    $('loading').remove();
    if (rebuild()) resolveReady(); else rejectReady(new Error(lastError || 'Geometry error'));
  })
  .catch((err) => {
    console.error(err);
    $('loading').textContent = 'Could not load the geometry engine.';
    rejectReady(err);
  });
showNotice(notices);

mountAiButton({
  container: $('ai'),
  label: 'Use with AI',
  getPrompt: () => { flush(); return boxPrompt(params, location.origin + location.pathname); },
});

// ---------- Public API: window.hingedBox ----------
// See public/llms.txt. Everything is synchronous once `ready` has resolved,
// except setParams/reset which return a Promise (they wait for `ready`).
const whenReady = (fn) => (wasm && model ? new Promise((res) => res(fn())) : readyPromise.then(fn));
function infoNow() {
  flush();
  if (!lastInfo) throw new Error('Not ready: await window.hingedBox.ready first.');
  const info = { ...lastInfo, warnings: [...lastInfo.warnings] };
  for (const n of lastNotes) info.warnings.push(n);
  if (lastError) { info.error = lastError; info.warnings.push('Last geometry build failed: ' + lastError); }
  return info;
}
function setParamsNow(partial, replace) {
  const r = mergeParams(params, partial, replace);
  lastNotes = [...r.ignored.map((k) => `Ignored unknown param "${k}"`), ...r.clamped.map((c) => `Clamped ${c}`)];
  lastSize = replace ? '' : lastSize;
  applyParams(r.params);
  return infoNow();
}
function setOpenDeg(deg) {
  const v = Math.min(180, Math.max(0, Number.isFinite(+deg) ? +deg : 0));
  setOpen(v);
  return v;
}
function stlNow(part, format) {
  flush();
  if (!model) throw new Error('Not ready: await window.hingedBox.ready first.');
  const buf = buildSTL(model, part);
  if (format === 'base64') return toBase64(buf);
  if (format && format !== 'arraybuffer') throw new Error(`Unknown format "${format}": use 'arraybuffer' or 'base64'.`);
  return buf;
}
window.hingedBox = {
  version,
  ready: readyPromise,
  getParams: () => JSON.parse(JSON.stringify(params)),
  // Merge (or replace) params, clamp them, update UI + preview, rebuild now. Resolves to getInfo().
  setParams: (partial = {}, { replace = false } = {}) => whenReady(() => setParamsNow(partial, replace)),
  reset: () => whenReady(() => { lastSize = ''; return setParamsNow({}, true); }),
  getInfo: () => infoNow(),
  schema: () => buildSchema(),
  // part: 'box' (base + lid opened 180°) | 'insert'; format: 'arraybuffer' (default) | 'base64'.
  getSTL: (part = 'box', { format = 'arraybuffer' } = {}) => stlNow(part, format),
  download: (part = 'box') => { if (part !== 'box' && part !== 'insert') throw new Error(`Unknown part "${part}"`); download(part); },
  setOpen: (deg) => setOpenDeg(deg),
  // Splits the compartment containing (xFrac, yFrac) into n columns or rows.
  splitCompartment: (xFrac, yFrac, kind = 'columns', n = 2) => whenReady(() => {
    if (kind !== 'columns' && kind !== 'rows') throw new Error("kind must be 'columns' or 'rows'");
    const rect = cellAt(params.walls, Math.min(1, Math.max(0, +xFrac)), Math.min(1, Math.max(0, +yFrac)));
    lastNotes = [];
    applyParams({ ...params, walls: splitWalls(params.walls, rect, kind === 'columns' ? 'X' : 'Y', clampN(n)) });
    return infoNow();
  }),
  // Even grid of cols x rows compartments (keeps a handle if there was one).
  setGrid: (cols, rows) => whenReady(() => {
    lastNotes = [];
    const k = (v) => Math.max(1, Math.min(12, Math.round(+v || 1)));
    applyParams({ ...params, walls: evenGrid(k(cols), k(rows)) });
    return infoNow();
  }),
};
