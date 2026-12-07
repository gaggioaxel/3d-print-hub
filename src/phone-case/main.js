import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import Module from 'manifold-3d';
import wasmBinary from '../../node_modules/manifold-3d/manifold.wasm';
import { DEFAULTS, LIMITS, UNITS, ENUMS, BOOLS, PHONES, PHONE_IDS, sanitize, derive, buildModel, autoArtRotate } from './geometry.js';
import { createArtMap } from './artmap.js';
import { normalizeText, TEXT_MAX } from './font.js';
import { buildInfo, buildSchema, buildSTL, buildDownload, toBase64, mergeParams, parseUrl, resolveConfig, buildShareUrl } from './info.js';
import { version } from '../../package.json';
import { mountAiButton, AI_ICON } from '../shared/ai-button.js';
import { phoneCasePrompt } from './prompt.js';
import {
  VIEWS, normalizeViewName, normalizeFlank, sliceManifold, groupPolygonsWithHoles,
  cutRange, sectionCameraConfig, poly2DTo3D, snapToContours2D,
} from './section.js';
import { hotspots } from './hotspots.js';
import { ARTWORKS } from './artwork.js';
import { measureModel, measureCorner, measureRing } from './measure.js';

const STORE = 'phone-case-generator:v1';
const STORE_GHOST = 'phone-case-generator:ghost';
const STORE_PHONE_MODE = 'phone-case-generator:phoneMode';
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
let phoneMode = 'ghost';
try {
  const saved = localStorage.getItem(STORE_PHONE_MODE);
  if (saved === 'ghost' || saved === 'solid' || saved === 'hidden') {
    phoneMode = saved;
  } else {
    const legacy = localStorage.getItem(STORE_GHOST);
    if (legacy === '0') phoneMode = 'hidden';
    else if (legacy === '1') phoneMode = 'ghost';
    if (legacy !== null) localStorage.setItem(STORE_PHONE_MODE, phoneMode);
  }
} catch { /* ignore */ }

let currentView = '3d';
let currentFlank = 'right';
let currentCut = 0;
let activeSectionCfg = null;
let activeCapContours = []; // 2D [[u, v], ...] contours of visible caps for snapping
let freePts = []; // [{ u, v }] in cut-plane 2D coords
let hoverPt = null; // { u, v, px, py, snapped } | null

// ---------- Panel ----------
const OPTION_LABELS = {
  bumperStyle: { solid: 'Solid (no cushioning)', hollow: 'Hollow: air chamber (absorbs impacts)' },
  backPatternMode: { through: 'Holes through the back', relief: 'Engraved (relief)' },
  sidePatternMode: { through: 'Holes through the wall', relief: 'Engraved (relief)' },
  backArt: { none: 'None', portrait: 'Portrait (spiky hair)', dog: 'Dog in a bucket hat', griffin: 'Griffin (Genoa)', eyesweb: 'eyesweb logo' },
  backPattern: { none: 'None', hex: 'Hexagons', circles: 'Circles', diamonds: 'Diamonds', squares: 'Squares', triangles: 'Triangles', lines: 'Lines', waves: 'Waves' },
  sidePattern: { none: 'None', ribs: 'Ribs', slots: 'Slots', dots: 'Dots', chevrons: 'Chevrons', waves: 'Waves' },
};
// items: [key, label] = slider, { select: key, label } = dropdown, { check: key, label } = checkbox.
const GROUPS = [
  { title: 'Fit and walls', items: [['wall', 'Side wall'], ['back', 'Back thickness'], ['clearance', 'Clearance to the phone']] },
  {
    title: 'Screen lip',
    items: [
      ['lip', 'Lip height above the glass'],
      ['topRound', 'Rounding of the top edges'],
      ...(LIMITS.lipOverlap ? [['lipOverlap', 'Hook: overlap on the glass']] : []),
      ['hookAngle', 'Hook shape: 45 = ramp, 90 = square L (°)'],
      ...(LIMITS.screenGap ? [['screenGap', 'Room above the glass (screen protector)']] : []),
      ...(BOOLS.includes('sensorRelief') || 'sensorRelief' in DEFAULTS ? [{ check: 'sensorRelief', label: 'Keep the front sensors clear' }] : []),
    ],
  },
  {
    title: 'Camera',
    items: [['cameraMargin', 'Camera opening margin'], { check: 'protectCamera', label: 'Protect the camera (thicker flat back)' }, { check: 'cameraRing', label: 'Separate camera ring (thin back, 2 parts)' }, ['cameraRecess', 'Camera recess below the back face / ring face']],
  },
  {
    title: 'Side buttons',
    choice: ['buttons', [['cover', 'Covers: the case rests on the button, press through it (TPU)'], ['cutout', 'Cutouts (open slots)']]],
    items: [['buttonGap', 'Air over the button'], ['buttonMargin', 'Cutout margin']],
    hint: 'Covers: the wall rests on the volume, side and Action buttons and you press them through it (TPU); cutouts leave open slots. The silent switch and Camera Control are always open: they have their own settings.',
  },
  {
    title: 'Silent switch',
    items: [['switchMargin', 'Opening past the switch']],
    hint: 'Always cut open, also with covers: you have to flip it. The opening reaches this far past the switch, along the side and across the thickness; make it larger to reach the switch with a fingertip. It stops 1 mm before the volume button and does not cut into the back or the screen lip.',
  },
  {
    title: 'Camera Control',
    items: [{ radio: 'controlOpening', label: 'Opening', options: [['window', 'With print posts'], ['bridge', 'Plain bridge'], ['notch', 'Open to the screen']] }, ['controlPosts', 'Print posts (cut away after)'], ['controlMargin', 'Extra room past Apple\'s keepout']],
    hint: 'A touch and pressure sensor, not a button: Apple asks for a keepout free of case material (25 x 8.4 mm at the phone, ends opening outward at 55°), so it is always cut open, whatever the buttons mode. With print posts: a closed window, the back and the screen hook run on over it; its top is a 25 mm bridge that TPU cannot print in the air, so thin posts hold it up while printing: snip them off flush afterwards. Plain bridge: the same window with nothing under its top (slicer supports, or a rigid material). Open to the screen: the opening runs out through the screen edge, nothing to bridge, but the hook stops there. Extra room makes it easier to reach with a thumb; it stops 0.4 mm inside the back, and along the side 1 mm before the next button.',
  },
  {
    title: 'Bottom opening',
    items: [['portPillars', 'Posts beside the port: width'], ['portClearance', 'Room between port and posts'], { radio: 'grille', label: 'Speaker / mic', options: [['holes', 'One hole each'], ['slot', 'Long slot']] }],
    hint: 'Two posts close the bottom opening on each side of the port, tying the back to the lip. They may cover the screws; the room between them is for the cable plug. They narrow by themselves to keep the microphone and speaker holes clear. 0 = open slot. Speaker and microphone: one arched opening per hole with thin posts in between, so nothing sags when printing (the posts can be cut away afterwards); the long slot has a 12-16 mm bridge on top.',
  },
  {
    title: 'Corner bumpers',
    items: [['bumper', 'Corner bumpers: thickness'], ['bumperAngle', 'Corner coverage (°)'], { radio: 'bumperEdge', label: 'Ends', options: [['smooth', 'Smooth'], ['sharp', 'Sharp']] }, ['bumperEdgeAngle', 'Sharp end angle to the wall (°)'], { select: 'bumperStyle', label: 'Bumper style' }, ['bumperShell', 'Hollow bumper shell'], { action: 'corner', label: 'Show the air chambers (cut view)' }],
    hint: 'Smooth ends fade into the wall over a long ramp; sharp ends stop with a short shoulder (90° = square step), keeping the reinforcement on the corner. Each bumper is a sealed air chamber with thin walls: the air cushions the impact. The notes warn you when one has to be built solid.',
  },
  {
    title: 'Back picture and text (engraved)',
    items: [{ select: 'backArt', label: 'Picture' }, { text: 'artText', label: 'Text under the picture' }, { text: 'artText2', label: 'Second line' }, { artMap: true }, ['artRotate', 'Rotation (°)'], ['artWidth', 'Width'], ['artX', 'Shift right / left'], ['artY', 'Shift up / down'], ['textSize', 'Letter height'], ['textGap', 'Gap between picture and text'], ['artDepth', 'Groove depth']],
    hint: 'The map shows the back as seen from behind: click or drag to place the picture and its text (they snap to the centre lines; arrow keys nudge them). Rotation is counter-clockwise as seen from the back; picking a picture sets its own size and turn (the dog stands head-up). The text is engraved in capitals, level and centred under the picture, or on its own without one. Everything is engraved as 0.5 to 1.2 mm grooves, so it prints back-down with no supports. It replaces the back pattern.',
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
let artMap = null; // placement map of the engraved picture (artmap.js)
function buildPanel() {
  const sel = $('model');
  for (const id of PHONE_IDS) sel.append(Object.assign(document.createElement('option'), { value: id, textContent: PHONES[id].name }));
  sel.addEventListener('change', () => { params.model = sel.value; changed(); });
  const root = $('controls');
  for (const g of GROUPS) {
    const sec = document.createElement('section');
    sec.dataset.group = g.title;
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
      if (item.text) {
        const key = item.text;
        const f = document.createElement('div');
        f.className = 'field';
        f.innerHTML = `<label><span>${item.label}</span><small>as typed, up to ${TEXT_MAX}</small></label>`;
        const t = Object.assign(document.createElement('input'), { type: 'text', value: params[key] ?? '', maxLength: TEXT_MAX + 8, placeholder: 'none', spellcheck: false, autocomplete: 'off' });
        t.setAttribute('aria-label', g.title + ': ' + item.label);
        t.style.gridColumn = '1 / -1';
        t.addEventListener('input', () => { params[key] = normalizeText(t.value); changed(); });
        t.addEventListener('change', () => { t.value = params[key]; });
        f.append(t);
        sec.append(f);
        inputs[key] = { text: t, field: f };
        continue;
      }
      if (item.artMap) {
        const move = (x, y) => { params.artX = x; params.artY = y; artMap.draw(params); changed(); };
        artMap = createArtMap({ limits: { artX: LIMITS.artX, artY: LIMITS.artY }, onMove: move, onCentre: () => move(0, 0) });
        sec.append(artMap.el);
        inputs.artMap = { field: artMap.el };
        continue;
      }
      if (item.action) {
        const b = Object.assign(document.createElement('button'), { type: 'button', textContent: item.label });
        b.style.cssText = 'width:100%;margin:0 0 10px';
        b.dataset.view = item.action;
        b.addEventListener('click', () => setView(item.action, { flank: openSpot != null && spots[openSpot].n[0] < 0 ? 'left' : currentFlank }));
        sec.append(b);
        continue;
      }
      if (item.radio) {
        const key = item.radio;
        const box = document.createElement('div');
        box.setAttribute('role', 'radiogroup');
        box.setAttribute('aria-label', g.title + ': ' + item.label);
        box.style.cssText = `display:flex;flex-wrap:wrap;gap:6px ${item.options.length > 3 ? 12 : 16}px;align-items:center;margin-bottom:10px`;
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
        cb.addEventListener('change', () => {
          params[item.check] = cb.checked;
          if (item.check === 'cameraRing' && cb.checked && PHONES[params.model]?.plateau) params.protectCamera = false; // the ring replaces the thick back
          if (item.check === 'protectCamera' && cb.checked) params.cameraRing = false;
          changed();
        });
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
        s2.addEventListener('change', () => {
          params[key] = s2.value;
          // a picture may suggest its own size (the dog, upright, fills the back best at 72 mm)
          if (key === 'backArt' && ARTWORKS[s2.value]?.width) params.artWidth = ARTWORKS[s2.value].width;
          if (key === 'backArt') params.artRotate = autoArtRotate(s2.value);
          changed();
        });
        f.append(s2);
        sec.append(f);
        inputs[key] = { select: s2, field: f };
        continue;
      }
      const [key, label] = item;
      const [min, max, step] = LIMITS[key];
      const unitText = UNITS[key] === 'deg' ? '°' : UNITS[key] === 'count' ? '' : 'mm';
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
    if (el.text && document.activeElement !== el.text) el.text.value = params[key] ?? ''; // not while typing
  }
  const off = (key, flag) => inputs[key]?.field?.classList.toggle('disabled', !!flag);
  const ringOn = !!(params.cameraRing && PHONES[params.model]?.plateau);
  off('cameraRecess', !params.protectCamera && !ringOn);
  off('cameraRing', !PHONES[params.model]?.plateau);
  off('buttonGap', params.buttons !== 'cover'); off('buttonMargin', params.buttons === 'cover');
  off('bumperAngle', !params.bumper); off('bumperStyle', !params.bumper); off('bumperEdge', !params.bumper);
  off('bumperEdgeAngle', !params.bumper || params.bumperEdge !== 'sharp');
  off('controlPosts', params.controlOpening !== 'window');
  off('bumperShell', !params.bumper || params.bumperStyle !== 'hollow');
  const art = params.backArt === 'none';
  const noText = !params.artText && !params.artText2;
  for (const k of ['artWidth', 'artRotate']) off(k, art);
  for (const k of ['artX', 'artY', 'artDepth', 'artMap']) off(k, art && noText);
  off('textSize', noText); off('textGap', noText || art);
  const bp = params.backPattern === 'none';
  for (const k of ['backPatternMode', 'backPatternSize', 'backPatternWeb']) off(k, bp);
  off('patternMargin', bp && art && noText); // also the picture's distance from the camera and the edge
  off('backPatternDepth', bp || params.backPatternMode !== 'relief');
  const sp = params.sidePattern === 'none';
  for (const k of ['sidePatternMode', 'sidePatternSize', 'sidePatternSpacing']) off(k, sp);
  off('sidePatternDepth', sp || params.sidePatternMode !== 'relief');
  refreshPhoneModeUI();
}
function refreshPhoneModeUI() {
  for (const btn of $('phoneMode').querySelectorAll('button[data-mode]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === phoneMode));
  }
}

// ---------- Self-hiding drawers ----------
// The settings panel and the measurements fold onto their title and slide off the left edge a moment after
// the pointer leaves them, or straight away when the model is grabbed; a tab with their name brings them back.
const DRAWER_IDLE_MS = 1800;
function makeDrawer(box, tab) {
  let idle = 0, step = 0;
  const tucked = () => box.classList.contains('tucked');
  const busy = () => {
    const a = document.activeElement;
    return box.matches(':hover') || (box.contains(a) && a.matches('select, input, textarea'));
  };
  const setTucked = (on) => {
    box.classList.toggle('tucked', on);
    tab.classList.toggle('shown', on);
    tab.setAttribute('aria-expanded', String(!on));
  };
  function hide(force = false) {
    clearTimeout(idle); clearTimeout(step);
    if (tucked() || (!force && busy())) return;
    box.classList.add('folded');
    step = setTimeout(() => setTucked(true), 280);
  }
  function show() {
    clearTimeout(idle); clearTimeout(step);
    const was = tucked();
    setTucked(false);
    step = setTimeout(() => box.classList.remove('folded'), was ? 260 : 0);
  }
  function hideLater(ms = DRAWER_IDLE_MS) {
    clearTimeout(idle);
    idle = setTimeout(() => hide(), ms);
  }
  box.addEventListener('pointerenter', () => { clearTimeout(idle); if (box.classList.contains('folded')) show(); });
  box.addEventListener('pointerleave', () => hideLater());
  box.addEventListener('focusin', () => { clearTimeout(idle); show(); });
  tab.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { show(); hideLater(2600); } });
  tab.addEventListener('click', () => { show(); hideLater(4000); });
  return { show, hide, hideLater };
}
const panelDrawer = makeDrawer($('panel'), $('asideTab'));
const measureDrawer = makeDrawer($('measureDrawer'), $('measureTab'));
$('view').addEventListener('pointerdown', () => { panelDrawer.hide(true); measureDrawer.hide(true); });
panelDrawer.hideLater(4000);
measureDrawer.hide(true); // starts as a tab; a section view opens it

// ---------- 3D scene ----------
const canvas = $('view');
const dimSvg = $('dimOverlay');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
const perspCamera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
perspCamera.up.set(0, 0, 1);
const orthoCamera = new THREE.OrthographicCamera(-50, 50, 50, -50, 1, 5000);
orthoCamera.up.set(0, 0, 1);
let activeCamera = perspCamera;
let orthoBaseHalfH = 20;
let orthoBaseHalfW = 20;
let viewW = 1;
let viewH = 1;

const perspControls = new OrbitControls(perspCamera, canvas);
perspControls.enableDamping = true;
perspControls.dampingFactor = 0.12;

const orthoControls = new OrbitControls(orthoCamera, canvas);
orthoControls.enableDamping = true;
orthoControls.dampingFactor = 0.14;
orthoControls.enableRotate = false;
orthoControls.enablePan = true;
orthoControls.enableZoom = true;
orthoControls.screenSpacePanning = true;
orthoControls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
orthoControls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
orthoControls.enabled = false;
let activeControls = perspControls;

scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8478, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.7);
sun.position.set(-1.2, -2, 3);
scene.add(sun);
const under = new THREE.DirectionalLight(0xffffff, 1.5);
under.position.set(-2.5, 1.5, -1.6);
scene.add(under);
const fill = new THREE.DirectionalLight(0xffffff, 0.5);
fill.position.set(2, 1.5, 1);
scene.add(fill);
let grid = null;
function makeGrid() {
  if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
  grid = new THREE.GridHelper(600, 60, css('--grid-a'), css('--grid-b'));
  grid.rotation.x = Math.PI / 2;
  grid.position.z = -0.05;
  grid.visible = currentView === '3d';
  scene.add(grid);
}

const material = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.0 });
const edgeMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.35 });
const ghostMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1, transparent: true, opacity: 0.5, depthWrite: false });
const solidPhoneMat = new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0.12 });
const phoneEdgeMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.28 });
const ringMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.0 }); // the camera ring, a second part
// Cover and ring in Ghost mode (3D view only): see of each one through the other.
const caseGhostMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.0, transparent: true, opacity: 0.28, depthWrite: false });
const ringGhostMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.0, transparent: true, opacity: 0.35, depthWrite: false });
const clippedMaterials = [material, edgeMat, ghostMat, solidPhoneMat, phoneEdgeMat, caseGhostMat, ringMat, ringGhostMat];

const caseCapMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const caseCapEdgeMat = new THREE.LineBasicMaterial();
const phoneCapSolidMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const phoneCapGhostMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.65, depthWrite: false });
const phoneCapEdgeMat = new THREE.LineBasicMaterial();
const ringCapMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const ringCapEdgeMat = new THREE.LineBasicMaterial();

let overlayVersion = 0;
let lastOverlayKey = '';

function applyTheme() {
  scene.background = new THREE.Color(css('--viewport'));
  material.color.set(css('--model'));
  edgeMat.color.set(css('--edge'));
  ghostMat.color.set(css('--ghost'));
  solidPhoneMat.color.set(css('--phone-solid'));
  ringMat.color.set(css('--model')).offsetHSL(0.07, -0.1, 0.08);
  caseGhostMat.color.set(css('--model'));
  ringCapMat.color.copy(ringMat.color).offsetHSL(0, 0, -0.08);
  ringCapEdgeMat.color.copy(ringMat.color).offsetHSL(0, 0, -0.3);
  ringGhostMat.color.copy(ringMat.color);
  phoneEdgeMat.color.set(css('--phone-edge'));
  caseCapMat.color.set(css('--cap-case'));
  caseCapEdgeMat.color.set(css('--cap-case-edge'));
  phoneCapSolidMat.color.set(css('--cap-phone'));
  phoneCapGhostMat.color.set(css('--cap-phone'));
  phoneCapEdgeMat.color.set(css('--cap-phone-edge'));
  makeGrid();
  overlayVersion++;
}

const caseGroup = new THREE.Group();
const phoneGroup = new THREE.Group();
const capGroup = new THREE.Group();
const ringGroup = new THREE.Group(); // camera ring: moved along z by the ring slider
let ringT = 0, ringPlaying = false, ringPhase = 0, ringLast = 0; // see setRingPosition()
scene.add(caseGroup, phoneGroup, capGroup, ringGroup);
let phoneMeshObj = null;
let phoneEdgesObj = null;
let caseObj = null, ringObj = null; // { meshObj, edgeObj } of the cover and the camera ring
let caseMode = 'solid', ringMode = 'solid'; // 'solid' | 'ghost' | 'hidden', see setPartMode()
let ringMeasured = null; // measureRing() of the current model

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
  const meshObj = new THREE.Mesh(geo, mat);
  group.add(meshObj);
  let edgeObj = null;
  if (edges) {
    edgeObj = new THREE.LineSegments(edges, edge);
    group.add(edgeObj);
  }
  return { meshObj, edgeObj };
}

function applyPhoneModeToScene() {
  phoneGroup.visible = phoneMode !== 'hidden' && (ringT < 0.001 || currentView !== '3d'); // the ring goes in before the phone
  if (phoneMeshObj) phoneMeshObj.material = phoneMode === 'solid' ? solidPhoneMat : ghostMat;
  if (phoneEdgesObj) phoneEdgesObj.visible = phoneMode === 'solid';
  applyPartModes();
}
// Cover / ring visibility in the 3D view (the section views measure the cover: always solid; the ring can be hidden).
function applyPartModes() {
  const in3d = currentView === '3d';
  const cm = in3d ? caseMode : 'solid', rm = in3d || ringMode === 'hidden' ? ringMode : 'solid';
  caseGroup.visible = cm !== 'hidden';
  if (caseObj) { caseObj.meshObj.material = cm === 'ghost' ? caseGhostMat : material; if (caseObj.edgeObj) caseObj.edgeObj.visible = cm === 'solid'; }
  if (ringObj) { ringObj.meshObj.material = rm === 'ghost' ? ringGhostMat : ringMat; if (ringObj.edgeObj) ringObj.edgeObj.visible = rm === 'solid'; }
  if (rm === 'hidden') ringGroup.visible = false;
  // a ghost in front of a solid part draws after it
  caseGroup.renderOrder = cm === 'ghost' ? 2 : 0;
  ringGroup.renderOrder = rm === 'ghost' ? 2 : 0;
  for (const o of [caseObj, ringObj]) if (o) { o.meshObj.renderOrder = o === caseObj ? caseGroup.renderOrder : ringGroup.renderOrder; }
  $('caseModeRow').hidden = !in3d;
  $('ringModeRow').hidden = !model?.ring;
  for (const [id, mode] of [['caseMode', caseMode], ['ringMode', ringMode]]) {
    for (const btn of $(id).querySelectorAll('button[data-mode]')) btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode));
  }
}
function setPartMode(part, mode) {
  const p = String(part ?? '').trim().toLowerCase(), m = String(mode ?? '').trim().toLowerCase();
  if (!['solid', 'ghost', 'hidden'].includes(m)) throw new Error(`Unknown mode "${mode}": use 'solid', 'ghost' or 'hidden'.`);
  if (p === 'phone') return setPhoneMode(m);
  if (p === 'case' || p === 'cover') caseMode = m;
  else if (p === 'ring') ringMode = m;
  else throw new Error(`Unknown part "${part}": use 'case', 'ring' or 'phone'.`);
  applyPhoneModeToScene();
  if (currentView !== '3d') rebuildSectionCaps();
  return m;
}

function updateOrthoFrustum() {
  const aspect = viewW / Math.max(1, viewH);
  const halfH = Math.max(orthoBaseHalfH, orthoBaseHalfW / Math.max(0.2, aspect));
  orthoCamera.left = -halfH * aspect;
  orthoCamera.right = halfH * aspect;
  orthoCamera.top = halfH;
  orthoCamera.bottom = -halfH;
  orthoCamera.updateProjectionMatrix();
}

function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  viewW = Math.max(1, r.width);
  viewH = Math.max(1, r.height);
  renderer.setSize(viewW, viewH, false);
  perspCamera.aspect = viewW / viewH;
  perspCamera.updateProjectionMatrix();
  updateOrthoFrustum();
  overlayVersion++;
}
new ResizeObserver(resize).observe(canvas.parentElement);

// ---------- Dots on the model ----------
// Clicking a dot flies the camera to that part and opens its settings next to it.
let spots = [], openSpot = null, flight = null;
function buildDots() {
  const box = $('dots');
  const next = hotspots(model.dims);
  if (next.length !== spots.length || next.some((q, i) => q.label !== spots[i].label)) {
    box.replaceChildren();
    openSpot = null;
    spots = next.map((q, i) => {
      if (q.zone) return { ...q, el: null };
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'dot' });
      b.setAttribute('aria-label', q.label);
      b.append(Object.assign(document.createElement('span'), { textContent: q.label }));
      b.addEventListener('click', () => openPart(i));
      box.append(b);
      return { ...q, el: b };
    });
    closePart(false);
  } else spots = next.map((q, i) => ({ ...q, el: spots[i].el }));
  buildZones();
}
function openPart(i) {
  if (currentView !== '3d') setView('3d');
  const q = spots[i];
  openSpot = i;
  for (const sec of $('controls').children) sec.classList.toggle('open', (q.groups || [q.group]).includes(sec.dataset.group));
  spots.forEach((o, k) => o.el?.classList.toggle('on', k === i));
  $('card').hidden = false;
  $('card').scrollTop = 0;
  document.body.classList.add('card-open');
  const t = new THREE.Vector3(...q.at), e = new THREE.Vector3(...q.eye).normalize();
  const narrow = Math.max(1, 1.1 / Math.max(0.3, viewW / viewH));
  flyTo(t, t.clone().addScaledVector(e, q.dist * narrow));
}
// In a section view the card shows the settings that view is about, so they can be tuned while watching the cut.
const SECTION_GROUP = { corner: 'Corner bumpers', hook: 'Screen lip', wall: 'Fit and walls', back: 'Fit and walls' };
let sectionCard = false;
function openGroup(title) {
  openSpot = null;
  for (const sec of $('controls').children) sec.classList.toggle('open', sec.dataset.group === title);
  for (const o of spots) o.el?.classList.remove('on');
  $('card').hidden = false;
  $('card').scrollTop = 0;
  document.body.classList.add('card-open');
  sectionCard = true;
}
function closePart(refit = true) {
  sectionCard = false;
  openSpot = null;
  $('card').hidden = true;
  document.body.classList.remove('card-open');
  for (const o of spots) o.el?.classList.remove('on');
  if (refit) fitView(true);
}
function flyTo(target, position) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  perspCamera.near = 2;
  perspCamera.far = 6000;
  perspCamera.updateProjectionMatrix();
  flight = { t0: performance.now(), ms: still ? 1 : 450, a: perspControls.target.clone(), b: target, dir: perspCamera.position.clone().sub(perspControls.target), dir1: position.clone().sub(target) };
}
function stepFlight() {
  if (!flight) return;
  const x = Math.min(1, (performance.now() - flight.t0) / flight.ms), k = x * x * (3 - 2 * x);
  const s0 = new THREE.Spherical().setFromVector3(flight.dir.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
  const s1 = new THREE.Spherical().setFromVector3(flight.dir1.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
  let dth = s1.theta - s0.theta;
  if (dth > Math.PI) dth -= 2 * Math.PI;
  if (dth < -Math.PI) dth += 2 * Math.PI;
  const s = new THREE.Spherical(s0.radius + k * (s1.radius - s0.radius), s0.phi + k * (s1.phi - s0.phi), s0.theta + k * dth);
  const v = new THREE.Vector3().setFromSpherical(s).applyAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  perspControls.target.lerpVectors(flight.a, flight.b, k);
  perspCamera.position.copy(perspControls.target).add(v);
  if (x >= 1) flight = null;
}
function placeDots() {
  const on = currentView === '3d' && !!model;
  $('dots').hidden = !on;
  if (!on) return;
  const eye = new THREE.Vector3();
  for (const q of spots) {
    if (!q.el) continue;
    eye.copy(perspCamera.position).sub(tmpVec.set(...q.at));
    q.el.classList.toggle('behind', eye.x * q.n[0] + eye.y * q.n[1] + eye.z * q.n[2] < 0);
    const depth = tmpVec.set(...q.at).applyMatrix4(perspCamera.matrixWorldInverse).z;
    const [x, y] = project3DToPx(q.at);
    q.el.style.display = depth < 0 ? '' : 'none';
    q.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
}
$('cardClose').addEventListener('click', () => closePart(currentView === '3d'));

// ---------- Click zones ----------
// The parts that come from Apple's drawings (side controls, bottom openings, camera window) are clickable patches
// shaped like the part, glowing softly; hover lights one up and names it, a click opens its settings.
const zoneGroup = new THREE.Group();
zoneGroup.renderOrder = 4;
scene.add(zoneGroup);
const ZONE_COLOR = new THREE.Color(0xfff1b8);
let zones = [], zoneHover = -1;
const zoneTip = Object.assign(document.createElement('div'), { className: 'zone-tip' });
zoneTip.hidden = true;
canvas.parentElement.append(zoneTip);
function roundedRectShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  r = Math.max(0.01, Math.min(r, w / 2 - 0.005, h / 2 - 0.005));
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
// Local axes of each face: x along u, y along v, z out of the case (right-handed).
const ZONE_FACES = {
  right: { ex: [0, 1, 0], ey: [0, 0, 1], ez: [1, 0, 0], pos: (z, uc, vc) => [z.depth[0], uc, vc] },
  left: { ex: [0, -1, 0], ey: [0, 0, 1], ez: [-1, 0, 0], pos: (z, uc, vc) => [-z.depth[0], uc, vc] },
  bottom: { ex: [1, 0, 0], ey: [0, 0, 1], ez: [0, -1, 0], pos: (z, uc, vc) => [uc, -z.depth[0], vc] },
  top: { ex: [1, 0, 0], ey: [0, 0, -1], ez: [0, 1, 0], pos: (z, uc, vc) => [uc, z.depth[0], vc] },
  back: { ex: [1, 0, 0], ey: [0, -1, 0], ez: [0, 0, -1], pos: (z, uc, vc) => [uc, vc, -z.depth[0]] },
};
// A band along the outline (corner bumpers): quads between consecutive points, from `inner` to just outside the
// bumper, v0..v1 high, closed at both ends.
function pathGeometry(z, grow) {
  const pos = [], idx = [], n = z.pts.length, v0 = z.v0 - grow, v1 = z.v1 + grow;
  for (const [x, y, nx, ny, w] of z.pts) {
    const ri = z.inner, ro = z.base + z.bumper * w + z.pad + grow * 0.6;
    pos.push(x + nx * ri, y + ny * ri, v0, x + nx * ro, y + ny * ro, v0, x + nx * ro, y + ny * ro, v1, x + nx * ri, y + ny * ri, v1);
  }
  const segs = z.closed ? n : n - 1;
  for (let i = 0; i < segs; i++) for (let k = 0; k < 4; k++) {
    const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), j = ((i + 1) % n) * 4 - i * 4; // j: offset to the next point
    idx.push(a, b, b + j, a, b + j, a + j);
  }
  const L = (n - 1) * 4;
  if (!z.closed) idx.push(0, 1, 2, 0, 2, 3, L, L + 2, L + 1, L, L + 3, L + 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return geo;
}
function zonePiece(z, grow, opacity) {
  if (z.face === 'path') {
    const mat = new THREE.MeshBasicMaterial({ color: ZONE_COLOR, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const m = new THREE.Mesh(pathGeometry(z, grow), mat);
    m.renderOrder = 4;
    return m;
  }
  const w = z.u1 - z.u0 + 2 * grow, h = z.v1 - z.v0 + 2 * grow;
  const shape = roundedRectShape(w, h, z.r + grow);
  if (z.frame) { // only a rim of that width glows; the middle stays clear
    const f = z.frame + grow, hole = roundedRectShape(Math.max(0.1, w - 2 * f), Math.max(0.1, h - 2 * f), Math.max(0.05, z.r + grow - f));
    shape.holes.push(new THREE.Path(hole.getPoints(12).reverse()));
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: z.depth[1] - z.depth[0] + grow * 0.3, bevelEnabled: false, curveSegments: 10 });
  const mat = new THREE.MeshBasicMaterial({ color: ZONE_COLOR, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const m = new THREE.Mesh(geo, mat);
  const f = ZONE_FACES[z.face];
  m.matrixAutoUpdate = false;
  m.matrix.makeBasis(new THREE.Vector3(...f.ex), new THREE.Vector3(...f.ey), new THREE.Vector3(...f.ez)).setPosition(...f.pos(z, (z.u0 + z.u1) / 2, (z.v0 + z.v1) / 2));
  m.renderOrder = 4;
  return m;
}
function buildZones() {
  for (const o of zoneGroup.children) { o.geometry.dispose(); o.material.dispose(); }
  zoneGroup.clear();
  zones = [];
  spots.forEach((q, i) => {
    if (!q.zone) return;
    const list = Array.isArray(q.zone) ? q.zone : [q.zone];
    const cores = list.map((z) => zonePiece(z, 0, 0.3)), halos = list.map((z) => zonePiece(z, 0.35, 0.06));
    // the clickable area: the glowing pieces, or a separate invisible one (the back glows only on its edge)
    const hits = q.hit ? [zonePiece(q.hit, 0, 0)] : cores;
    if (q.hit) { hits[0].material.colorWrite = false; hits[0].renderOrder = 0; }
    for (const h of hits) h.userData.zone = zones.length;
    zoneGroup.add(...halos, ...cores, ...(q.hit ? hits : []));
    zones.push({ spot: i, cores, halos, hits, soft: list.map((z) => (z.soft ? 0.55 : 1)) });
  });
  zoneHover = -1;
}
// Everything pulses softly; the one under the pointer lights up; the part whose settings are open goes dark, so
// the glow never covers what is being changed.
function stepZones() {
  zoneGroup.visible = currentView === '3d' && !!model;
  if (!zoneGroup.visible) return;
  const t = performance.now() / 1000, pulse = 0.5 + 0.5 * Math.sin(t * 2.6);
  zones.forEach((zn, k) => {
    const on = zn.spot === openSpot, hot = k === zoneHover && !on;
    zn.cores.forEach((m, j) => { m.material.opacity = on ? 0 : (hot ? 0.7 : 0.14 + 0.16 * pulse) * zn.soft[j]; });
    zn.halos.forEach((m, j) => { m.material.opacity = on ? 0 : (hot ? 0.25 : 0.02 + 0.05 * pulse) * zn.soft[j]; });
  });
}
const zoneRay = new THREE.Raycaster();
function zoneAt(clientX, clientY) {
  if (currentView !== '3d' || !zones.length) return -1;
  const rect = canvas.getBoundingClientRect();
  zoneRay.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1), perspCamera);
  const hits = zoneRay.intersectObjects(zones.flatMap((zn) => zn.hits), false);
  if (!hits.length) return -1;
  const solids = [];
  if (caseGroup.visible && caseObj && caseMode === 'solid') solids.push(caseObj.meshObj);
  if (ringGroup.visible && ringObj && ringMode === 'solid') solids.push(ringObj.meshObj);
  const wall = solids.length ? zoneRay.intersectObjects(solids, false)[0] : null;
  if (wall && wall.distance < hits[0].distance - 0.05) return -1; // the patch is behind the case
  return hits[0].object.userData.zone;
}
let zoneDown = null;
canvas.addEventListener('pointerdown', (e) => { zoneDown = currentView === '3d' && e.button === 0 ? [e.clientX, e.clientY] : null; });
canvas.addEventListener('pointermove', (e) => {
  if (e.buttons) return;
  const k = zoneAt(e.clientX, e.clientY);
  zoneHover = k;
  canvas.style.cursor = k >= 0 ? 'pointer' : '';
  zoneTip.hidden = k < 0;
  if (k >= 0) {
    const rect = canvas.parentElement.getBoundingClientRect();
    zoneTip.textContent = spots[zones[k].spot].label;
    zoneTip.style.transform = `translate(${(e.clientX - rect.left).toFixed(0)}px, ${(e.clientY - rect.top - 14).toFixed(0)}px)`;
  }
});
canvas.addEventListener('pointerleave', () => { zoneHover = -1; zoneTip.hidden = true; canvas.style.cursor = ''; });
canvas.addEventListener('pointerup', (e) => {
  if (!zoneDown || e.button !== 0) return;
  const moved = Math.hypot(e.clientX - zoneDown[0], e.clientY - zoneDown[1]);
  zoneDown = null;
  if (moved > 5) return;
  const k = zoneAt(e.clientX, e.clientY);
  if (k >= 0) { zoneTip.hidden = true; openPart(zones[k].spot); }
});

function fitView(smooth = false) {
  if (currentView !== '3d') {
    applySectionCamera(true);
    return;
  }
  const d = derive(params);
  const span = Math.max(d.outer.height * 0.95, d.outer.width * 1.5, 40);
  const dist = span * 2.1;
  const target = new THREE.Vector3(0, 0, d.outer.thickness * 0.4);
  if (smooth === true) {
    flyTo(target, new THREE.Vector3(target.x + dist * 0.3, target.y - dist * 0.55, target.z + dist * 0.78));
    return;
  }
  flight = null;
  perspControls.target.copy(target);
  perspCamera.position.set(target.x + dist * 0.3, target.y - dist * 0.55, target.z + dist * 0.78);
  perspCamera.near = dist / 50;
  perspCamera.far = dist * 20;
  perspCamera.updateProjectionMatrix();
  perspControls.update();
}

// ---------- Section slicing, caps, and calliper overlay ----------
function addCapPolygons(polygons, axis, cut, offset, fillMat, lineMat) {
  if (!polygons.length) return;
  const [ox, oy, oz] = offset;
  const grouped = groupPolygonsWithHoles(polygons);
  const shapes = [];
  for (const { outer, holes } of grouped) {
    const sh = new THREE.Shape(outer.map(([u, v]) => new THREE.Vector2(u, v)));
    for (const h of holes) sh.holes.push(new THREE.Path(h.map(([u, v]) => new THREE.Vector2(u, v))));
    shapes.push(sh);
  }
  if (shapes.length) {
    const geo = new THREE.ShapeGeometry(shapes);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i);
      const v = pos.getY(i);
      const [x, y, z] = poly2DTo3D(u, v, axis, cut);
      pos.setXYZ(i, x + ox, y + oy, z + oz);
    }
    pos.needsUpdate = true;
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, fillMat);
    m.renderOrder = 2;
    capGroup.add(m);
  }
  // Crisp outlines on the cut face, slightly closer to the camera than the fill cap.
  for (const poly of polygons) {
    if (poly.length < 3) continue;
    const pts = new Float32Array(poly.length * 3);
    for (let i = 0; i < poly.length; i++) {
      const [x, y, z] = poly2DTo3D(poly[i][0], poly[i][1], axis, cut);
      pts[i * 3] = x + ox * 2;
      pts[i * 3 + 1] = y + oy * 2;
      pts[i * 3 + 2] = z + oz * 2;
    }
    const lgeo = new THREE.BufferGeometry();
    lgeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const loop = new THREE.LineLoop(lgeo, lineMat);
    loop.renderOrder = 3;
    capGroup.add(loop);
  }
}

function setClippingPlane(spec) {
  const planes = spec ? [new THREE.Plane(new THREE.Vector3(...spec.normal), spec.constant)] : [];
  for (const mat of clippedMaterials) mat.clippingPlanes = planes;
}

function updateSectionUI() {
  const isSec = currentView !== '3d';
  for (const btn of $('viewGroup').querySelectorAll('button[data-view]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.view === currentView));
  }
  for (const btn of $('flankGroup').querySelectorAll('button[data-flank]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.flank === currentFlank));
  }
  $('sectionOpts').hidden = !isSec;
  document.body.classList.toggle('section', isSec);
  if (isSec && openSpot != null) closePart(false);
  for (const b of $('controls').querySelectorAll('button[data-view]')) b.hidden = b.dataset.view === currentView;
  if (isSec && model) {
    const axis = VIEWS[currentView].axis;
    const rng = cutRange(model.dims, axis);
    const sl = $('cutSlider');
    sl.min = rng.min;
    sl.max = rng.max;
    sl.step = rng.step;
    sl.value = currentCut;
    $('cutLabel').textContent = axis === 'x' ? 'Cut X' : axis === 'z' ? 'Height' : 'Cut Y';
    $('cutVal').textContent = `${currentCut.toFixed(1)} mm`;
    for (const btn of $('flankGroup').querySelectorAll('button[data-flank]')) {
      btn.textContent = (axis === 'z' ? 'top ' : 'from ') + btn.dataset.flank;
    }
  }
  updateFreeReadout();
}

function updateFreeReadout() {
  const distEl = $('freeDist');
  const clearBtn = $('clearMeasure');
  if (freePts.length === 2) {
    const du = freePts[1].u - freePts[0].u;
    const dv = freePts[1].v - freePts[0].v;
    const dist = Math.hypot(du, dv);
    const vName = activeSectionCfg && activeSectionCfg.axis === 'z' ? 'Δy' : 'Δz';
    distEl.textContent = `${dist.toFixed(2)} mm (Δu ${Math.abs(du).toFixed(2)}, ${vName} ${Math.abs(dv).toFixed(2)})`;
    clearBtn.hidden = false;
  } else if (freePts.length === 1) {
    distEl.textContent = 'Click 2nd point…';
    clearBtn.hidden = false;
  } else {
    distEl.textContent = 'Click 2 pts';
    clearBtn.hidden = true;
  }
}

function clearFreeMeasure() {
  freePts = [];
  hoverPt = null;
  updateFreeReadout();
  overlayVersion++;
}

function rebuildSectionCaps() {
  clearGroup(capGroup);
  activeCapContours = [];
  if (currentView === '3d' || !model || !activeSectionCfg) return;
  const { axis, cut, capOffset } = activeSectionCfg;
  const casePolys = sliceManifold(model.case, axis, cut);
  addCapPolygons(casePolys, axis, cut, capOffset, caseCapMat, caseCapEdgeMat);
  for (const p of casePolys) activeCapContours.push(p);
  // the camera ring, fitted
  if (model.ring && ringMode !== 'hidden') {
    const ringPolys = sliceManifold(model.ring, axis, cut);
    addCapPolygons(ringPolys, axis, cut, capOffset, ringCapMat, ringCapEdgeMat);
    for (const p of ringPolys) activeCapContours.push(p);
  }

  if (phoneMode !== 'hidden') {
    const phonePolys = sliceManifold(model.phone, axis, cut);
    const fillMat = phoneMode === 'solid' ? phoneCapSolidMat : phoneCapGhostMat;
    // Slight secondary offset keeps case and phone caps cleanly separated on coplanar lines.
    const pOff = [capOffset[0] * 0.8, capOffset[1] * 0.8, capOffset[2] * 0.8];
    addCapPolygons(phonePolys, axis, cut, pOff, fillMat, phoneCapEdgeMat);
    for (const p of phonePolys) activeCapContours.push(p);
  }
  overlayVersion++;
}

function applySectionCamera(resetFraming) {
  if (currentView === '3d') {
    activeSectionCfg = null;
    setClippingPlane(null);
    clearGroup(capGroup);
    activeCapContours = [];
    activeCamera = perspCamera;
    orthoControls.enabled = false;
    perspControls.enabled = true;
    activeControls = perspControls;
    if (grid) grid.visible = true;
    dimSvg.replaceChildren();
    lastOverlayKey = '';
    updateSectionUI();
    return;
  }
  if (!model) { updateSectionUI(); return; }
  const axis = VIEWS[currentView].axis;
  const rng = cutRange(model.dims, axis);
  currentCut = Math.min(rng.max, Math.max(rng.min, currentCut));
  const cfg = sectionCameraConfig(currentView, model.dims, { flank: currentFlank, cut: currentCut });
  activeSectionCfg = cfg;
  setClippingPlane(cfg.clipPlane);
  if (grid) grid.visible = false;

  if (resetFraming) {
    orthoBaseHalfH = cfg.halfHeight;
    orthoBaseHalfW = cfg.halfWidth;
    orthoCamera.zoom = 1;
    orthoCamera.near = cfg.near;
    orthoCamera.far = cfg.far;
    orthoCamera.position.set(...cfg.position);
    orthoCamera.up.set(...cfg.up);
    orthoControls.target.set(...cfg.target);
    updateOrthoFrustum();
    orthoControls.update();
    // With the settings card open beside a section, frame the cut in the room left of the card.
    const card = $('card');
    if (!card.hidden && !matchMedia('(max-width: 760px)').matches) {
      const px = (card.getBoundingClientRect().width + 14) / 2;
      const perPx = (orthoCamera.right - orthoCamera.left) / orthoCamera.zoom / viewW;
      orthoCamera.updateMatrixWorld();
      const right = new THREE.Vector3().setFromMatrixColumn(orthoCamera.matrixWorld, 0).multiplyScalar(px * perPx);
      orthoControls.target.add(right);
      orthoCamera.position.add(right);
      orthoControls.update();
    }
  } else {
    // Keep user pan/zoom when sliding cut or rebuilding params; only shift along cut axis.
    if (axis === 'z') {
      const dz = currentCut - orthoControls.target.z;
      orthoControls.target.z += dz;
      orthoCamera.position.z += dz;
    } else if (axis === 'y') {
      const dy = currentCut - orthoControls.target.y;
      orthoControls.target.y += dy;
      orthoCamera.position.y += dy;
    } else {
      const dx = currentCut - orthoControls.target.x;
      orthoControls.target.x += dx;
      orthoCamera.position.x += dx;
    }
    orthoControls.update();
  }

  activeCamera = orthoCamera;
  perspControls.enabled = false;
  orthoControls.enabled = true;
  activeControls = orthoControls;

  rebuildSectionCaps();
  updateSectionUI();
}

// ---------- Measurements & Calliper panel ----------
let lastMeasurements = null;
const fmt2 = (v) => (v == null || !Number.isFinite(v) ? 'n/a' : v.toFixed(2));
const fmtDiff = (d) => (d == null || !Number.isFinite(d) ? '—' : (d >= 0 ? '+' : '') + d.toFixed(2));

function nominalForModel(d) {
  if (!d) return {};
  const lipOvlp = d.lipOverlap != null ? d.lipOverlap : (d.inset != null && d.sOpen != null ? -(d.inset + d.sOpen) : null);
  const hGap = d.hookGap != null ? d.hookGap : (d.screenGap != null ? d.screenGap : null);
  return {
    phoneThickness: d.D,
    backThickness: d.back,
    wallThickness: d.wall,
    hookOverlap: lipOvlp,
    hookGap: hGap,
    clearanceSide: d.c,
  };
}

function updateMeasurements() {
  if (!model) return null;
  if (currentView === 'corner') {
    lastMeasurements = measureCorner(model, { z: currentCut, side: currentFlank });
    renderCaliperPanel();
    overlayVersion++;
    return lastMeasurements;
  }
  const yMeas = currentView !== '3d' && VIEWS[currentView].axis === 'y' ? currentCut : 0;
  lastMeasurements = measureModel(model, { y: yMeas, side: currentFlank });
  renderCaliperPanel();
  overlayVersion++;
  return lastMeasurements;
}

function renderCaliperPanel() {
  const gridEl = $('caliperGrid');
  const warnEl = $('caliperWarn');
  const metaEl = $('caliperMeta');
  if (!model || !lastMeasurements) {
    gridEl.replaceChildren();
    warnEl.hidden = true;
    metaEl.textContent = '';
    return;
  }
  const m = lastMeasurements;
  const nom = nominalForModel(model.dims);
  const yMeas = currentView !== '3d' && VIEWS[currentView].axis === 'y' ? currentCut : 0;
  metaEl.textContent = `y=${yMeas.toFixed(1)} · ${currentFlank === 'left' ? 'L' : 'R'}`;
  const dm = model.dims, geo = dm.bumper && dm.bumper.geom;
  if (currentView === 'corner') metaEl.textContent = `z=${currentCut.toFixed(1)} · top ${currentFlank} · ${m.chambers} of 4 chambers`;

  const rows = currentView === 'corner' ? [
    ['Corner wall', m.cornerWall, dm.sideOut + (dm.p.bumper || 0) - dm.c],
    ['Inner skin', m.innerSkin, geo ? geo.shell : null],
    ['Air chamber', m.airChamber, geo ? geo.sOut - geo.sIn : null],
    ['Outer skin', m.outerSkin, geo ? geo.shell : null],
  ] : [
    ['Phone thickness', m.phoneThickness, nom.phoneThickness],
    ['Back thickness', m.backThickness, nom.backThickness],
    ['Wall thickness', m.wallThickness, nom.wallThickness],
    ['Hook overlap', m.hookOverlap, nom.hookOverlap],
    ['Gap under hook', m.hookGap, nom.hookGap],
    ['Side clearance', m.clearanceSide, nom.clearanceSide],
    ...(ringMeasured ? [
      ['Ring out of back', ringMeasured.ringOut, dm.ring ? dm.ring.standsOut : null],
      ['Lens to ring face', ringMeasured.lensOverRingFace, dm.p.cameraRecess],
      ['Lens to table', ringMeasured.lensToTable, null],
    ] : []),
  ];

  const html = [
    '<span class="ch">Metric</span><span class="ch r">Mesh</span><span class="ch r">Nom</span><span class="ch r">Δ</span>',
  ];
  for (const [label, val, nv] of rows) {
    const valStr = val == null ? 'n/a' : `${val.toFixed(2)} mm`;
    const nomStr = nv == null ? '—' : nv.toFixed(2);
    const diff = val != null && nv != null ? val - nv : null;
    const isWarn = diff != null && Math.abs(diff) > 0.05;
    html.push(
      `<span class="cl">${label}</span>`,
      `<span class="cv">${valStr}</span>`,
      `<span class="cn">${nomStr}</span>`,
      `<span class="cd${isWarn ? ' warn' : ''}">${fmtDiff(diff)}</span>`
    );
  }
  gridEl.innerHTML = html.join('');
  if (m.warnings && m.warnings.length) {
    warnEl.hidden = false;
    warnEl.textContent = m.warnings.join(' ');
  } else {
    warnEl.hidden = true;
    warnEl.textContent = '';
  }
}

// ---------- SVG dimension lines + free 2-click calliper ----------
const SVG_NS = 'http://www.w3.org/2000/svg';
const tmpVec = new THREE.Vector3();
function project3DToPx(pt) {
  tmpVec.set(pt[0], pt[1], pt[2]).project(activeCamera);
  return [(tmpVec.x * 0.5 + 0.5) * viewW, (-tmpVec.y * 0.5 + 0.5) * viewH];
}
function project2DToPx(u, v) {
  if (!activeSectionCfg) return [0, 0];
  return project3DToPx(poly2DTo3D(u, v, activeSectionCfg.axis, activeSectionCfg.cut));
}
function svgEl(tag, attrs = {}, text = null) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text != null) el.textContent = text;
  return el;
}

const DIM_SPECS = {
  phoneThickness: { label: 'Phone', offset: [44, 0] },
  backThickness: { label: 'Back', offset: [-48, 0] },
  clearanceBack: { label: 'Gap', offset: [44, 14] },
  wallThickness: { label: 'Wall', offset: [0, -24] },
  clearanceSide: { label: 'Clear', offset: [0, 24] },
  hookOverlap: { label: 'Overlap', offset: [0, -22] },
  hookGap: { label: 'Gap', offset: [-46, 0] },
  hookThickness: { label: 'Hook 0.2 in', offset: [44, 0] },
  innerSkin: { label: 'Skin', offset: [-58, 16] },
  airChamber: { label: 'Air', offset: [-62, -2] },
  outerSkin: { label: 'Skin', offset: [-58, -20] },
  cornerWall: { label: 'Corner', offset: [70, 22] },
};

function visibleMetricsForView(viewName) {
  if (viewName === 'back') return ['phoneThickness', 'backThickness', 'clearanceBack'];
  if (viewName === 'wall') return ['wallThickness', 'clearanceSide'];
  if (viewName === 'hook') return ['hookOverlap', 'hookGap', 'hookThickness'];
  if (viewName === 'corner') return ['innerSkin', 'airChamber', 'outerSkin', 'cornerWall'];
  if (viewName === 'profile' && Math.abs(currentCut) < 4) return ['phoneThickness', 'backThickness'];
  return [];
}

function drawDimLine(parent, aPx, bPx, text, color, labelOffset, isFree = false) {
  const [ax, ay] = aPx;
  const [bx, by] = bPx;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  const ux = len > 1e-3 ? dx / len : 1;
  const uy = len > 1e-3 ? dy / len : 0;
  // Perpendicular unit vector for ticks.
  const nx = -uy;
  const ny = ux;
  const tick = 5.5;

  const g = svgEl('g');
  g.append(
    svgEl('line', { x1: ax, y1: ay, x2: bx, y2: by, stroke: color, 'stroke-width': isFree ? 1.8 : 1.5 }),
    svgEl('line', { x1: ax - nx * tick, y1: ay - ny * tick, x2: ax + nx * tick, y2: ay + ny * tick, stroke: color, 'stroke-width': 1.5 }),
    svgEl('line', { x1: bx - nx * tick, y1: by - ny * tick, x2: bx + nx * tick, y2: by + ny * tick, stroke: color, 'stroke-width': 1.5 })
  );
  if (isFree) {
    g.append(
      svgEl('circle', { cx: ax, cy: ay, r: 3.5, fill: color }),
      svgEl('circle', { cx: bx, cy: by, r: 3.5, fill: color })
    );
  }

  const mx = (ax + bx) * 0.5;
  const my = (ay + by) * 0.5;
  const lx = mx + labelOffset[0];
  const ly = my + labelOffset[1];
  if (Math.hypot(lx - mx, ly - my) > 10) {
    g.append(svgEl('line', {
      x1: mx, y1: my, x2: lx, y2: ly,
      stroke: color, 'stroke-width': 1, 'stroke-dasharray': '2,2', opacity: 0.7,
    }));
  }
  const padX = 5;
  const boxW = Math.max(40, text.length * 6.8 + padX * 2);
  const boxH = 18;
  g.append(
    svgEl('rect', { x: lx - boxW / 2, y: ly - boxH / 2, width: boxW, height: boxH, class: 'dim-label-bg' }),
    svgEl('text', {
      x: lx, y: ly + 3.8, 'text-anchor': 'middle',
      class: isFree ? 'dim-free-text' : 'dim-label-text',
    }, text)
  );
  parent.append(g);
}

function renderDimOverlay() {
  if (currentView === '3d' || !activeSectionCfg) return;
  const key = [
    overlayVersion, viewW, viewH,
    orthoCamera.position.x.toFixed(3), orthoCamera.position.y.toFixed(3), orthoCamera.position.z.toFixed(3),
    orthoControls.target.x.toFixed(3), orthoControls.target.y.toFixed(3), orthoControls.target.z.toFixed(3),
    orthoCamera.zoom.toFixed(4),
    hoverPt ? `${hoverPt.px.toFixed(1)},${hoverPt.py.toFixed(1)},${hoverPt.snapped}` : 'nohover',
    freePts.length,
  ].join('|');
  if (key === lastOverlayKey) return;
  lastOverlayKey = key;

  dimSvg.replaceChildren();
  const dimColor = css('--dim-line') || '#1e293b';
  const freeColor = css('--dim-free') || '#0f766e';

  // 1. Automatic mesh-measured dimension lines for this section view.
  if (lastMeasurements && lastMeasurements.segments) {
    const flankFlip = currentFlank === 'left' ? -1 : 1;
    for (const name of visibleMetricsForView(currentView)) {
      const seg = lastMeasurements.segments[name];
      if (!seg || seg.value == null) continue;
      const aPx = project3DToPx(seg.a);
      const bPx = project3DToPx(seg.b);
      const spec = DIM_SPECS[name] || { label: name, offset: [0, -20] };
      const off = name === 'hookGap' || name === 'hookThickness' || currentView === 'corner'
        ? [spec.offset[0] * flankFlip, spec.offset[1]]
        : spec.offset;
      drawDimLine(dimSvg, aPx, bPx, `${spec.label} ${seg.value.toFixed(2)} mm`, dimColor, off, false);
    }
  }

  // 2. Free two-click calliper points, live preview, and snap marker.
  if (freePts.length === 1) {
    const p0 = project2DToPx(freePts[0].u, freePts[0].v);
    dimSvg.append(svgEl('circle', { cx: p0[0], cy: p0[1], r: 4, fill: freeColor }));
    if (hoverPt) {
      const p1 = project2DToPx(hoverPt.u, hoverPt.v);
      const dist = Math.hypot(hoverPt.u - freePts[0].u, hoverPt.v - freePts[0].v);
      dimSvg.append(svgEl('line', {
        x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1],
        stroke: freeColor, 'stroke-width': 1.4, 'stroke-dasharray': '4,3',
      }));
      const mx = (p0[0] + p1[0]) * 0.5;
      const my = (p0[1] + p1[1]) * 0.5 - 14;
      const txt = `${dist.toFixed(2)} mm`;
      const bw = txt.length * 7 + 10;
      dimSvg.append(
        svgEl('rect', { x: mx - bw / 2, y: my - 9, width: bw, height: 18, class: 'dim-label-bg' }),
        svgEl('text', { x: mx, y: my + 3.8, 'text-anchor': 'middle', class: 'dim-free-text' }, txt)
      );
    }
  } else if (freePts.length === 2) {
    const p0 = project2DToPx(freePts[0].u, freePts[0].v);
    const p1 = project2DToPx(freePts[1].u, freePts[1].v);
    const dist = Math.hypot(freePts[1].u - freePts[0].u, freePts[1].v - freePts[0].v);
    drawDimLine(dimSvg, p0, p1, `${dist.toFixed(2)} mm`, freeColor, [0, -22], true);
  }

  if (hoverPt && hoverPt.snapped) {
    const [sx, sy] = project2DToPx(hoverPt.u, hoverPt.v);
    if (hoverPt.snapped === 'vertex') {
      dimSvg.append(svgEl('rect', {
        x: sx - 4.5, y: sy - 4.5, width: 9, height: 9,
        fill: 'none', stroke: freeColor, 'stroke-width': 1.8,
      }));
    } else {
      dimSvg.append(svgEl('circle', {
        cx: sx, cy: sy, r: 4.5,
        fill: 'none', stroke: freeColor, 'stroke-width': 1.8,
      }));
    }
  }
}

// ---------- Free 2-click calliper pointer handling (section views only) ----------
const raycaster = new THREE.Raycaster();
const ndcVec = new THREE.Vector2();
const hitVec = new THREE.Vector3();
const mathPlane = new THREE.Plane();

function screenToCutPlane(clientX, clientY) {
  if (currentView === '3d' || !activeSectionCfg) return null;
  const rect = canvas.getBoundingClientRect();
  const mx = clientX - rect.left;
  const my = clientY - rect.top;
  const snap = snapToContours2D([mx, my], activeCapContours, project2DToPx, 8);
  if (snap) return snap;

  ndcVec.set((mx / rect.width) * 2 - 1, -(my / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndcVec, orthoCamera);
  const ax = activeSectionCfg.axis;
  if (ax === 'x') mathPlane.set(new THREE.Vector3(1, 0, 0), -activeSectionCfg.cut);
  else if (ax === 'z') mathPlane.set(new THREE.Vector3(0, 0, 1), -activeSectionCfg.cut);
  else mathPlane.set(new THREE.Vector3(0, 1, 0), -activeSectionCfg.cut);
  if (!raycaster.ray.intersectPlane(mathPlane, hitVec)) return null;
  const u = ax === 'x' ? hitVec.y : hitVec.x;
  const v = ax === 'z' ? hitVec.y : hitVec.z;
  return { u, v, px: mx, py: my, snapped: null };
}

let ptrDownPos = null;
canvas.addEventListener('pointerdown', (e) => {
  if (currentView === '3d' || e.button !== 0) { ptrDownPos = null; return; }
  ptrDownPos = [e.clientX, e.clientY];
});
canvas.addEventListener('pointermove', (e) => {
  if (currentView === '3d') return;
  hoverPt = screenToCutPlane(e.clientX, e.clientY);
});
canvas.addEventListener('pointerleave', () => {
  if (hoverPt) { hoverPt = null; overlayVersion++; }
});
canvas.addEventListener('pointerup', (e) => {
  if (currentView === '3d' || !ptrDownPos || e.button !== 0) return;
  const distPx = Math.hypot(e.clientX - ptrDownPos[0], e.clientY - ptrDownPos[1]);
  ptrDownPos = null;
  if (distPx > 5) return; // Pan gesture, not a click
  const pt = screenToCutPlane(e.clientX, e.clientY);
  if (!pt) return;
  if (freePts.length >= 2) freePts = [{ u: pt.u, v: pt.v }];
  else freePts.push({ u: pt.u, v: pt.v });
  updateFreeReadout();
  overlayVersion++;
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && freePts.length) clearFreeMeasure();
  else if (e.key === 'Escape' && openSpot !== null) closePart();
});

renderer.setAnimationLoop(() => {
  stepFlight();
  stepRingAnimation();
  activeControls.update();
  renderer.render(scene, activeCamera);
  if (currentView === '3d' && grid) grid.visible = perspCamera.position.z > 0;
  placeDots();
  stepZones();
  if (currentView !== '3d') renderDimOverlay();
});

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
  artMap?.draw(params);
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
  if (model) { model.case.delete(); model.phone.delete(); model.phoneBody.delete(); model.ring?.delete(); }
  model = next;
  caseObj = toObject(model.case.getMesh(), caseGroup, material, edgeMat);
  if (model.ring) ringObj = toObject(model.ring.getMesh(), ringGroup, ringMat, edgeMat); else { clearGroup(ringGroup); ringObj = null; }
  applyRing();
  const phObj = toObject(model.phone.getMesh(), phoneGroup, phoneMode === 'solid' ? solidPhoneMat : ghostMat, phoneEdgeMat);
  phoneMeshObj = phObj.meshObj;
  phoneEdgesObj = phObj.edgeObj;
  applyPhoneModeToScene();
  lastInfo = buildInfo(model);
  ringMeasured = model.ring ? measureRing(model) : null; // ~0.2 s: once per build, and only with a ring
  if (lastInfo.cameraRing) lastInfo.cameraRing.measured = ringMeasured;
  const d = model.dims;
  const g = lastInfo.parts.case.grams;
  $('stats').innerHTML = [
    ['Phone', `${d.ph.name}<br>${fmt(d.W)} × ${fmt(d.H)} × ${fmt(d.D)} mm`],
    ['Case outside', `${fmt(d.outer.width)} × ${fmt(d.outer.height)} × ${fmt(d.outer.thickness)} mm`],
    ['Material', `${fmt(lastInfo.parts.case.volumeCm3)} cm³<br>TPU ~${Math.round(g.tpu)} g · PLA ~${Math.round(g.pla)} g`],
    ...(lastInfo.cameraRing ? [['Camera ring', `${fmt(lastInfo.cameraRing.size[0])} × ${fmt(lastInfo.cameraRing.size[1])} mm, ${fmt(lastInfo.cameraRing.plateThickness)} mm plate, ${fmt(lastInfo.cameraRing.standsOut)} mm out of the back<br>TPU ~${fmt(lastInfo.parts.ring.grams.tpu)} g, second STL`]] : []),
    ['Fit', `wall ${fmt(d.sideOut)} mm, back ${fmt(d.c + d.back)} mm to the phone`],
    ['Back', `${fmt(d.back)} mm effective${d.backRaised ? ` (raised from ${fmt(d.backRequested)})` : ''}`],
    ['Camera', lastInfo.camera.summary],
    ...(lastInfo.patterns.back || lastInfo.patterns.sides ? [['Patterns', [lastInfo.patterns.back && `back ${lastInfo.patterns.back.pattern}: ${lastInfo.patterns.back.cells} cells`, lastInfo.patterns.sides && `sides ${lastInfo.patterns.sides.pattern}: ${lastInfo.patterns.sides.elements} elements`, `~${fmt(lastInfo.patterns.estimatedMaterialSaved.cm3 * 1.21)} g saved (TPU)`].filter(Boolean).join('<br>')]] : []),
    ...(lastInfo.bumpers ? [['Bumpers', `${lastInfo.bumpers.thickness} mm, ${lastInfo.bumpers.coverageDeg}°, ${lastInfo.bumpers.style}, ${lastInfo.bumpers.edge === 'sharp' ? `sharp ends ${lastInfo.bumpers.edgeAngleDeg}°` : 'smooth ends'}`]] : []),
    ['Compute', `${Math.round(performance.now() - t0)} ms`],
  ].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  $('phoneNote').textContent = `Case outside ${fmt(d.outer.width)} × ${fmt(d.outer.height)} × ${fmt(d.outer.thickness)} mm, ~${Math.round(g.tpu)} g in TPU.`;
  showWarnings();

  buildDots();
  artMap?.draw(params, d.patterns.art?.map);
  const modelChanged = params.model !== lastModelId;
  if (modelChanged) {
    lastModelId = params.model;
    if (currentView === '3d') fitView();
    else applySectionCamera(true);
  } else if (currentView !== '3d') {
    applySectionCamera(false);
  }
  updateMeasurements();

  $('busy').classList.remove('on');
  $('busy').textContent = 'Computing…';
  $('download').disabled = false;
  $('downloadLabel').textContent = model.ring ? 'Download STLs (zip)' : 'Download STL';
  $('download').title = model.ring ? 'One zip with the case and the camera ring' : '';
  window.dispatchEvent(new CustomEvent('phonecase:change', { detail: lastInfo }));
  return true;
}
function showWarnings() {
  const box = $('warnings');
  const list = lastInfo ? lastInfo.warnings : [];
  box.hidden = !list.length;
  $('moreSum').textContent = list.length ? `Sizes, notes and ${list.length} warning${list.length > 1 ? 's' : ''}` : 'Sizes, notes and material';
  box.replaceChildren();
  if (!list.length) return;
  const ul = document.createElement('ul');
  for (const w of list) ul.append(Object.assign(document.createElement('li'), { textContent: w }));
  box.append(ul);
}
function saveFile(data, name, type = 'model/stl') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function download() {
  flush();
  if (!model) return;
  const f = buildDownload(model);
  saveFile(f.data, f.name, f.type);
}
function downloadPhone() {
  flush();
  if (!model) return;
  saveFile(buildSTL(model, 'phone'), `phone_${model.params.model}.stl`);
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

function setPhoneMode(mode) {
  const norm = String(mode ?? '').trim().toLowerCase();
  if (norm !== 'ghost' && norm !== 'solid' && norm !== 'hidden') {
    throw new Error(`Unknown phone mode "${mode}": use 'ghost', 'solid', or 'hidden'.`);
  }
  phoneMode = norm;
  applyPhoneModeToScene();
  refreshPhoneModeUI();
  if (currentView !== '3d') rebuildSectionCaps();
  try { localStorage.setItem(STORE_PHONE_MODE, phoneMode); } catch { /* ignore */ }
  return phoneMode;
}
function setGhost(on) {
  return setPhoneMode(on ? 'ghost' : 'hidden');
}

function setView(name, opts = {}) {
  const norm = normalizeViewName(name);
  if (!norm) throw new Error(`Unknown view "${name}": use '3d', 'profile', 'back', 'wall', 'hook' or 'corner'.`);
  const prevView = currentView;
  const prevAxis = VIEWS[prevView].axis;
  const nextAxis = VIEWS[norm].axis;

  if (opts && opts.flank !== undefined) {
    const fl = normalizeFlank(opts.flank);
    if (!fl) throw new Error(`Unknown flank "${opts.flank}": use 'left' or 'right'.`);
    currentFlank = fl;
  }
  if (opts && opts.cut !== undefined && Number.isFinite(Number(opts.cut))) {
    currentCut = Number(opts.cut);
  } else if (nextAxis && nextAxis !== prevAxis) {
    currentCut = nextAxis === 'z' && model ? cutRange(model.dims, 'z').defaultCut : 0;
  }
  currentView = norm;
  clearFreeMeasure();
  if (norm !== '3d') setRingPlaying(false);
  applyRing();
  if (norm !== prevView) {
    if (SECTION_GROUP[norm]) openGroup(SECTION_GROUP[norm]);
    else if (sectionCard) closePart(false);
    if (norm !== '3d') { measureDrawer.show(); measureDrawer.hideLater(4000); }
  }
  applySectionCamera(true);
  updateMeasurements();
  return { view: currentView, flank: currentFlank, cut: currentCut };
}

$('phoneMode').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-mode]');
  if (btn) setPhoneMode(btn.dataset.mode);
});
$('visToggle').addEventListener('click', () => {
  const open = $('visPanel').hidden;
  $('visPanel').hidden = !open;
  $('visToggle').setAttribute('aria-expanded', String(open));
});
for (const part of ['case', 'ring']) $(`${part}Mode`).addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-mode]');
  if (btn) setPartMode(part, btn.dataset.mode);
});
$('viewGroup').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-view]');
  if (btn) setView(btn.dataset.view);
});
$('flankGroup').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-flank]');
  if (!btn || btn.dataset.flank === currentFlank) return;
  currentFlank = btn.dataset.flank;
  clearFreeMeasure();
  applySectionCamera(true);
  updateMeasurements();
});
$('cutSlider').addEventListener('input', (e) => {
  currentCut = Number(e.target.value);
  clearFreeMeasure();
  applySectionCamera(false);
  updateMeasurements();
});
$('clearMeasure').addEventListener('click', clearFreeMeasure);
$('caliperToggle').addEventListener('click', () => {
  const box = $('caliper');
  const collapsed = box.classList.toggle('collapsed');
  const btn = $('caliperToggle');
  btn.textContent = collapsed ? '+' : '−';
  btn.setAttribute('aria-expanded', String(!collapsed));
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
$('download').addEventListener('click', download);

// ---------- Camera ring: in / out ----------
// 0 = fitted, 1 = lifted out through the front of the case: the way it goes in (from the inside, before the
// phone, which is hidden while the ring is out). The slider sets it, Animate plays it in and out.
function ringTravel() {
  return model ? model.dims.outer.thickness + 14 : 30;
}
function applyRing() {
  ringGroup.position.z = currentView === '3d' ? ringT * ringTravel() : 0; // section views: fitted
  ringGroup.visible = !!model?.ring;
  $('ringRow').hidden = !model?.ring || currentView !== '3d';
  $('ringSlider').value = String(Math.round(ringT * 100));
  $('ringVal').textContent = ringT < 0.005 ? 'fitted' : `${Math.round(ringT * ringTravel())} mm out`;
  applyPhoneModeToScene();
}
function setRingPosition(t) {
  ringT = Math.min(1, Math.max(0, Number(t) || 0));
  applyRing();
  return ringT;
}
function setRingPlaying(on) {
  ringPlaying = !!on && !!model?.ring;
  ringPhase = Math.acos(1 - 2 * ringT) / Math.PI; // carry on from where it is
  ringLast = performance.now();
  $('ringPlay').setAttribute('aria-pressed', String(ringPlaying));
  $('ringPlay').textContent = ringPlaying ? '❚❚ Pause' : '▶ Animate';
  return ringPlaying;
}
function stepRingAnimation() {
  if (!ringPlaying) return;
  const now = performance.now();
  ringPhase = (ringPhase + (now - ringLast) / 3600) % 2; // 3.6 s out, 3.6 s back in
  ringLast = now;
  setRingPosition((1 - Math.cos(Math.PI * ringPhase)) / 2);
}
$('ringSlider').addEventListener('input', (e) => { setRingPlaying(false); setRingPosition(Number(e.target.value) / 100); });
$('ringPlay').addEventListener('click', () => setRingPlaying(!ringPlaying));
$('fit').addEventListener('click', () => closePart());
canvas.addEventListener('pointerdown', () => { flight = null; });
canvas.addEventListener('wheel', () => { flight = null; }, { passive: true });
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

$('aiTab').insertAdjacentHTML('afterbegin', AI_ICON);
mountAiButton({
  button: $('aiTab'),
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
function measurementsNow(opts) {
  flush();
  if (!model) throw new Error('Not ready: await window.phoneCase.ready first.');
  if (opts && typeof opts === 'object') return measureModel(model, opts);
  return lastMeasurements || updateMeasurements();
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
  // camera ring (cameraRing): 0 = fitted .. 1 = lifted out through the front; play = animate in and out
  setRingPosition: (t) => setRingPosition(t),
  playRing: (on = true) => setRingPlaying(on),
  getSTL: (part = 'case', opts = {}) => (typeof part === 'object' ? stlNow('case', part?.format ?? 'arraybuffer') : stlNow(part, opts?.format ?? 'arraybuffer')),
  download: () => download(),
  downloadPhone: () => downloadPhone(),
  setGhost: (on) => setGhost(on),
  setPhoneMode: (mode) => setPhoneMode(mode),
  setPartMode: (part, mode) => setPartMode(part, mode),
  setView: (name, opts = {}) => setView(name, opts),
  getMeasurements: (opts) => measurementsNow(opts),
};
