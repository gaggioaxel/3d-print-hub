import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import Module from 'manifold-3d';
import wasmBinary from '../../node_modules/manifold-3d/manifold.wasm';
import { DEFAULTS, LIMITS, UNITS, ENUMS, PHONES, PHONE_IDS, sanitize, derive, buildModel } from './geometry.js';
import { buildInfo, buildSchema, buildSTL, stlFileName, toBase64, mergeParams, parseUrl, resolveConfig, buildShareUrl } from './info.js';
import { version } from '../../package.json';
import { mountAiButton } from '../shared/ai-button.js';
import { phoneCasePrompt } from './prompt.js';

const STORE = 'phone-case-generator:v1';
const STORE_GHOST = 'phone-case-generator:ghost';
const $ = (id) => document.getElementById(id);
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// ---------- State ----------
// URL parameters (?model=iphone-xr&wall=1.8, #config=...) take precedence over localStorage.
const urlCfg = resolveConfig(sanitize(loadParams()), parseUrl(location.search, location.hash));
let params = urlCfg.params;
let notices = [...urlCfg.ignored, ...urlCfg.clamped.map((c) => `clamped ${c}`)];
function loadParams() {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
}
function saveParams() {
  try { localStorage.setItem(STORE, JSON.stringify(params)); } catch { /* ignore */ }
}
let showGhost = true;
try { showGhost = localStorage.getItem(STORE_GHOST) !== '0'; } catch { /* ignore */ }

// ---------- Panel ----------
const OPTION_LABELS = {
  bumperStyle: { solid: 'Solid', hollow: 'Hollow (softer, best in TPU)' },
  backPatternMode: { through: 'Holes through the back', relief: 'Engraved (relief)' },
  sidePatternMode: { through: 'Holes through the wall', relief: 'Engraved (relief)' },
  backPattern: { none: 'None', hex: 'Hexagons', circles: 'Circles', diamonds: 'Diamonds', squares: 'Squares', triangles: 'Triangles', lines: 'Lines', waves: 'Waves' },
  sidePattern: { none: 'None', ribs: 'Ribs', slots: 'Slots', dots: 'Dots', chevrons: 'Chevrons', waves: 'Waves' },
};
// items: [key, label] = slider, { select: key, label } = dropdown, { check: key, label } = checkbox.
const GROUPS = [
  { title: 'Fit and walls', items: [['wall', 'Side wall'], ['back', 'Back thickness'], ['clearance', 'Clearance to the phone']] },
  { title: 'Screen lip', items: [['lip', 'Lip height above the glass']] },
  {
    title: 'Camera',
    items: [['cameraMargin', 'Camera opening margin'], { check: 'protectCamera', label: 'Protect the camera (thicker flat back)' }, ['cameraRecess', 'Camera recess below the back face']],
  },
  {
    title: 'Side buttons',
    choice: ['buttons', [['cutout', 'Cutouts (open slots)'], ['cover', 'Covers (thin flexible wall with a bump, TPU)']]],
    items: [['buttonMargin', 'Cutout margin']],
  },
  {
    title: 'Corner bumpers',
    items: [['bumper', 'Corner bumpers: thickness'], ['bumperAngle', 'Corner coverage (°)'], { radio: 'bumperEdge', label: 'Ends', options: [['smooth', 'Smooth'], ['sharp', 'Sharp']] }, ['bumperEdgeAngle', 'Sharp end angle to the wall (°)'], { select: 'bumperStyle', label: 'Bumper style' }, ['bumperShell', 'Hollow bumper shell']],
    hint: 'Smooth ends fade into the wall over a long ramp; sharp ends stop with a short shoulder (90° = square step), keeping the reinforcement on the corner. Hollow bumpers have a closed air pocket: softer and better at absorbing impacts, best in TPU. They fall back to solid when too thin.',
  },
  {
    title: 'Back pattern',
    items: [{ select: 'backPattern', label: 'Pattern' }, { select: 'backPatternMode', label: 'Mode' }, ['backPatternSize', 'Cell size'], ['backPatternWeb', 'Material between cells'], ['backPatternDepth', 'Relief depth'], ['patternMargin', 'Margin from edges and openings']],
  },
  {
    title: 'Side pattern',
    items: [{ select: 'sidePattern', label: 'Pattern' }, { select: 'sidePatternMode', label: 'Mode' }, ['sidePatternSize', 'Element size'], ['sidePatternSpacing', 'Spacing'], ['sidePatternDepth', 'Relief depth']],
    hint: 'Through-holes on the sides need a straight cavity wall: mostly the iPhone 12 mini. Use relief on the XR.',
  },
];
const inputs = {};
function buildPanel() {
  const sel = $('model');
  for (const id of PHONE_IDS) sel.append(Object.assign(document.createElement('option'), { value: id, textContent: PHONES[id].name }));
  sel.addEventListener('change', () => { params.model = sel.value; changed(); });
  const root = $('controls');
  for (const g of GROUPS) {
    const sec = document.createElement('section');
    const h = document.createElement('h2');
    h.textContent = g.title;
    sec.append(h);
    if (g.choice) {
      const [key, options] = g.choice;
      const box = document.createElement('div');
      box.setAttribute('role', 'radiogroup');
      box.setAttribute('aria-label', g.title);
      box.style.marginBottom = '10px';
      inputs[key] = { radios: [] };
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
    }
    for (const item of g.items) {
      if (item.radio) {
        const key = item.radio;
        const box = document.createElement('div');
        box.setAttribute('role', 'radiogroup');
        box.setAttribute('aria-label', g.title + ': ' + item.label);
        box.style.cssText = 'display:flex;gap:16px;align-items:center;margin-bottom:10px';
        box.append(Object.assign(document.createElement('span'), { textContent: item.label }));
        inputs[key] = { radios: [], field: box };
        for (const [value, label] of item.options) {
          const lab = document.createElement('label');
          lab.className = 'toggle';
          const rb = Object.assign(document.createElement('input'), { type: 'radio', name: key, value, checked: params[key] === value });
          rb.addEventListener('change', () => { if (rb.checked) { params[key] = value; changed(); } });
          lab.append(rb, label);
          box.append(lab);
          inputs[key].radios.push(rb);
        }
        sec.append(box);
        continue;
      }
      if (item.check) {
        const lab = document.createElement('label');
        lab.className = 'toggle';
        lab.style.marginBottom = '10px';
        const cb = Object.assign(document.createElement('input'), { type: 'checkbox', checked: !!params[item.check] });
        cb.addEventListener('change', () => { params[item.check] = cb.checked; changed(); });
        lab.append(cb, item.label);
        sec.append(lab);
        inputs[item.check] = { check: cb, field: lab };
        continue;
      }
      if (item.select) {
        const key = item.select;
        const f = document.createElement('div');
        f.className = 'field';
        f.innerHTML = `<label><span>${item.label}</span></label>`;
        const s2 = document.createElement('select');
        s2.setAttribute('aria-label', g.title + ': ' + item.label);
        s2.style.gridColumn = '1 / -1';
        for (const v of ENUMS[key]) s2.append(Object.assign(document.createElement('option'), { value: v, textContent: OPTION_LABELS[key]?.[v] ?? v }));
        s2.addEventListener('change', () => { params[key] = s2.value; changed(); });
        f.append(s2);
        sec.append(f);
        inputs[key] = { select: s2, field: f };
        continue;
      }
      const [key, label] = item;
      const [min, max, step] = LIMITS[key];
      const unitText = UNITS[key] === 'deg' ? '°' : 'mm';
      const f = document.createElement('div');
      f.className = 'field';
      f.dataset.key = key;
      f.innerHTML = `<label><span>${label}</span></label>`;
      const range = Object.assign(document.createElement('input'), { type: 'range', min, max, step, value: params[key] });
      range.setAttribute('aria-label', label);
      const wrap = document.createElement('div');
      wrap.className = 'num';
      const num = Object.assign(document.createElement('input'), { type: 'number', min, max, step, value: params[key] });
      num.setAttribute('aria-label', label + (unitText === 'mm' ? ' in mm' : ' in degrees'));
      const unit = document.createElement('span');
      unit.textContent = unitText;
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
    if (g.hint) sec.append(Object.assign(document.createElement('p'), { className: 'hint', textContent: g.hint }));
    root.append(sec);
  }
  refreshPanel();
}
function refreshPanel() {
  $('model').value = params.model;
  for (const [key, el] of Object.entries(inputs)) {
    if (el.radios) for (const rb of el.radios) rb.checked = rb.value === params[key];
    if (el.range) { el.range.value = params[key]; el.num.value = params[key]; }
    if (el.select) el.select.value = params[key];
    if (el.check) el.check.checked = !!params[key];
  }
  const off = (key, flag) => inputs[key].field.classList.toggle('disabled', !!flag);
  off('cameraRecess', !params.protectCamera);
  off('bumperAngle', !params.bumper); off('bumperStyle', !params.bumper); off('bumperEdge', !params.bumper);
  off('bumperEdgeAngle', !params.bumper || params.bumperEdge !== 'sharp');
  off('bumperShell', !params.bumper || params.bumperStyle !== 'hollow');
  const bp = params.backPattern === 'none';
  for (const k of ['backPatternMode', 'backPatternSize', 'backPatternWeb', 'patternMargin']) off(k, bp);
  off('backPatternDepth', bp || params.backPatternMode !== 'relief');
  const sp = params.sidePattern === 'none';
  for (const k of ['sidePatternMode', 'sidePatternSize', 'sidePatternSpacing']) off(k, sp);
  off('sidePatternDepth', sp || params.sidePatternMode !== 'relief');
  $('ghost').checked = showGhost;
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
const ghostMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1, transparent: true, opacity: 0.5, depthWrite: false });
function applyTheme() {
  scene.background = new THREE.Color(css('--viewport'));
  material.color.set(css('--model'));
  edgeMat.color.set(css('--edge'));
  ghostMat.color.set(css('--ghost'));
  makeGrid();
}
const caseGroup = new THREE.Group();
const ghostGroup = new THREE.Group();
scene.add(caseGroup, ghostGroup);
function clearGroup(group) {
  for (const c of [...group.children]) { group.remove(c); c.geometry.dispose(); }
}
function toObject(mesh, group, mat, edge) {
  clearGroup(group);
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mesh.vertProperties.filter((_, i) => i % mesh.numProp < 3)), 3));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.triVerts), 1));
  const edges = edge ? new THREE.EdgesGeometry(geo, 40) : null;
  geo = toCreasedNormals(geo, THREE.MathUtils.degToRad(32));
  group.add(new THREE.Mesh(geo, mat));
  if (edges) group.add(new THREE.LineSegments(edges, edge));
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
  const span = Math.max(d.outer.height * 0.95, d.outer.width * 1.5, 40);
  const dist = span * 2.1;
  const target = new THREE.Vector3(0, 0, d.outer.thickness * 0.4);
  controls.target.copy(target);
  camera.position.set(target.x + dist * 0.3, target.y - dist * 0.55, target.z + dist * 0.78);
  camera.near = dist / 50;
  camera.far = dist * 20;
  camera.updateProjectionMatrix();
  controls.update();
}
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

// ---------- Rebuild ----------
let wasm = null;
let model = null;
let timer = 0;
let lastModelId = '';
let lastInfo = null;
let lastError = null;
let lastNotes = []; // clamping notices of the last setParams call
function changed() {
  refreshPanel();
  saveParams();
  clearTimeout(timer);
  $('busy').classList.add('on');
  timer = setTimeout(rebuild, 90);
}
// Runs a pending debounced rebuild right now.
function flush() {
  if (timer) rebuild();
}
const fmt = (v) => (Math.round(v * 10) / 10).toString();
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
  if (model) { model.case.delete(); model.phone.delete(); model.phoneBody.delete(); }
  model = next;
  toObject(model.case.getMesh(), caseGroup, material, edgeMat);
  toObject(model.phone.getMesh(), ghostGroup, ghostMat, null);
  ghostGroup.visible = showGhost;
  lastInfo = buildInfo(model);
  const d = model.dims;
  const g = lastInfo.parts.case.grams;
  $('stats').innerHTML = [
    ['Phone', `${d.ph.name}<br>${fmt(d.W)} × ${fmt(d.H)} × ${fmt(d.D)} mm`],
    ['Case outside', `${fmt(d.outer.width)} × ${fmt(d.outer.height)} × ${fmt(d.outer.thickness)} mm`],
    ['Material', `${fmt(lastInfo.parts.case.volumeCm3)} cm³<br>TPU ~${Math.round(g.tpu)} g · PLA ~${Math.round(g.pla)} g`],
    ['Fit', `wall ${fmt(d.sideOut)} mm, back ${fmt(d.c + d.back)} mm to the phone`],
    ['Back', `${fmt(d.back)} mm effective${d.backRaised ? ` (raised from ${fmt(d.backRequested)})` : ''}`],
    ['Camera', lastInfo.camera.summary],
    ...(lastInfo.patterns.back || lastInfo.patterns.sides ? [['Patterns', [lastInfo.patterns.back && `back ${lastInfo.patterns.back.pattern}: ${lastInfo.patterns.back.cells} cells`, lastInfo.patterns.sides && `sides ${lastInfo.patterns.sides.pattern}: ${lastInfo.patterns.sides.elements} elements`, `~${fmt(lastInfo.patterns.estimatedMaterialSaved.cm3 * 1.21)} g saved (TPU)`].filter(Boolean).join('<br>')]] : []),
    ...(lastInfo.bumpers ? [['Bumpers', `${lastInfo.bumpers.thickness} mm, ${lastInfo.bumpers.coverageDeg}°, ${lastInfo.bumpers.style}, ${lastInfo.bumpers.edge === 'sharp' ? `sharp ends ${lastInfo.bumpers.edgeAngleDeg}°` : 'smooth ends'}`]] : []),
    ['Compute', `${Math.round(performance.now() - t0)} ms`],
  ].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  $('phoneNote').textContent = `Case outside ${fmt(d.outer.width)} × ${fmt(d.outer.height)} × ${fmt(d.outer.thickness)} mm, ~${Math.round(g.tpu)} g in TPU.`;
  showWarnings();
  if (params.model !== lastModelId) { fitView(); lastModelId = params.model; }
  $('busy').classList.remove('on');
  $('busy').textContent = 'Computing…';
  $('download').disabled = false;
  window.dispatchEvent(new CustomEvent('phonecase:change', { detail: lastInfo }));
  return true;
}
function showWarnings() {
  const box = $('warnings');
  const list = lastInfo ? lastInfo.warnings : [];
  box.hidden = !list.length;
  box.replaceChildren();
  if (!list.length) return;
  const ul = document.createElement('ul');
  for (const w of list) ul.append(Object.assign(document.createElement('li'), { textContent: w }));
  box.append(ul);
}
function saveFile(stl, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([stl], { type: 'model/stl' }));
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function download() {
  flush();
  if (!model) return;
  saveFile(buildSTL(model, 'case'), stlFileName(model.params));
}

// Replaces the params, updates the whole UI and rebuilds synchronously
// (shared by the UI, the URL loader and window.phoneCase).
function applyParams(next) {
  params = sanitize(next);
  refreshPanel();
  saveParams();
  return rebuild();
}
$('reset').addEventListener('click', () => {
  lastModelId = '';
  applyParams({ ...DEFAULTS });
});
$('ghost').addEventListener('change', (e) => setGhost(e.target.checked));
function setGhost(on) {
  showGhost = !!on;
  ghostGroup.visible = showGhost;
  $('ghost').checked = showGhost;
  try { localStorage.setItem(STORE_GHOST, showGhost ? '1' : '0'); } catch { /* ignore */ }
}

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
$('download').addEventListener('click', download);
$('fit').addEventListener('click', fitView);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

buildPanel();
applyTheme();
resize();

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
  getPrompt: () => { flush(); return phoneCasePrompt(params, location.origin + location.pathname); },
});

// ---------- Public API: window.phoneCase ----------
// See public/llms.txt. Everything is synchronous once `ready` has resolved,
// except setParams/reset which return a Promise (they wait for `ready`).
const whenReady = (fn) => (wasm && model ? new Promise((res) => res(fn())) : readyPromise.then(fn));
function infoNow() {
  flush();
  if (!lastInfo) throw new Error('Not ready: await window.phoneCase.ready first.');
  const info = { ...lastInfo, warnings: [...lastInfo.warnings] };
  for (const n of lastNotes) info.warnings.push(n);
  if (lastError) { info.error = lastError; info.warnings.push('Last geometry build failed: ' + lastError); }
  return info;
}
function setParamsNow(partial, replace) {
  const r = mergeParams(params, partial, replace);
  lastNotes = [...r.ignored.map((k) => `Ignored unknown param "${k}"`), ...r.clamped.map((c) => `Clamped ${c}`)];
  if (replace || r.params.model !== params.model) lastModelId = '';
  applyParams(r.params);
  return infoNow();
}
function stlNow(part, format) {
  flush();
  if (!model) throw new Error('Not ready: await window.phoneCase.ready first.');
  const buf = buildSTL(model, part);
  if (format === 'base64') return toBase64(buf);
  if (format && format !== 'arraybuffer') throw new Error(`Unknown format "${format}": use 'arraybuffer' or 'base64'.`);
  return buf;
}
window.phoneCase = {
  version,
  ready: readyPromise,
  getParams: () => JSON.parse(JSON.stringify(params)),
  // Merge (or replace) params, clamp them, update UI + preview, rebuild now. Resolves to getInfo().
  setParams: (partial = {}, { replace = false } = {}) => whenReady(() => setParamsNow(partial, replace)),
  reset: () => whenReady(() => setParamsNow({}, true)),
  getInfo: () => infoNow(),
  schema: () => buildSchema(),
  // part: 'case' (print pose, on the bed) | 'phone' (reference body); format: 'arraybuffer' (default) | 'base64'.
  getSTL: (part = 'case', opts = {}) => (typeof part === 'object' ? stlNow('case', part?.format ?? 'arraybuffer') : stlNow(part, opts?.format ?? 'arraybuffer')),
  download: () => download(),
  setGhost: (on) => setGhost(on),
};
