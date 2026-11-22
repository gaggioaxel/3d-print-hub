// Environment-independent helpers shared by the browser app (main.js), the prompt and the Node CLI:
// model info as plain JSON, parameter schema, STL export of a built model, and URL/config encoding.
// No DOM, no WASM loading here.
import { DEFAULTS, LIMITS, PHONES, PHONE_IDS, BUTTON_STYLES, DENSITY, sanitize, normalizeModel, normalizeButtons, derive, coverGeometry, mergeRanges, toSTL } from './geometry.js';

export const NUMERIC_KEYS = Object.keys(LIMITS);
export const KNOWN_KEYS = ['model', ...NUMERIC_KEYS, 'buttons'];
export { PHONES, PHONE_IDS, BUTTON_STYLES };
const ALIASES = { lipHeight: 'lip', button: 'buttons', phone: 'model' };

const r2 = (v) => Math.round(v * 100) / 100;
const grams = (cm3, rho) => Math.round(cm3 * rho * 10) / 10;

export const DESCRIPTIONS = {
  model: 'Phone model id',
  wall: 'Side wall thickness',
  back: 'Back plate thickness (MagSafe phones: Apple allows at most 2.1)',
  clearance: 'Gap between the phone and the case on every side (TPU: 0.2-0.3, rigid plastic: 0.4+)',
  lip: 'Height of the lip top above the glass (the lip never covers the glass; raised automatically when too low for the chamfer)',
  cameraMargin: 'Margin of the camera opening around the camera plateau',
  cameraRing: 'Camera guard ring height above the camera plateau (0 = none; only visible once it passes the case back, then the back needs supports)',
  buttons: "Side buttons: 'cutout' (open slots) or 'cover' (thin flexible wall with a bump over volume and side buttons, for TPU; the silent switch is always cut out)",
  buttonMargin: 'Margin of the cutouts around each button',
  bumper: 'Extra wall thickness at the four corners (shock absorbing bumpers)',
};

export function buildSchema() {
  const numeric = {};
  for (const [key, [min, max, step]] of Object.entries(LIMITS)) {
    numeric[key] = { type: 'number', unit: 'mm', min, max, step, default: DEFAULTS[key], description: DESCRIPTIONS[key] };
  }
  return {
    numeric,
    enum: {
      model: {
        type: 'enum', values: PHONE_IDS, names: Object.fromEntries(PHONE_IDS.map((id) => [id, PHONES[id].name])),
        default: DEFAULTS.model, description: DESCRIPTIONS.model,
      },
      buttons: { type: 'enum', values: BUTTON_STYLES, default: DEFAULTS.buttons, description: DESCRIPTIONS.buttons, urlAliases: ['covers, covered, flex (cover)', 'cut, open (cutout)'] },
    },
  };
}

// ---------- Info ----------
export function stlFileName(p) {
  return `phone-case_${p.model}.stl`;
}

// `model` is the result of buildModel(); warnings = extra messages (clamped URL params, ...).
export function buildInfo(model, warnings = []) {
  const p = model.params, d = model.dims, ph = d.ph;
  const warn = [...warnings];
  if (ph.magsafe && p.back > 2.1) {
    warn.push(`Back thickness ${p.back} mm is above the 2.1 mm Apple allows for MagSafe: wireless charging and magnets may work poorly (total gap to the phone: ${r2(p.back + d.c)} mm).`);
  }
  if (p.lip < d.lipEff - 1e-9) warn.push(`Lip height raised from ${p.lip} to ${r2(d.lipEff)} mm: the 45 degree support-free chamfer under the lip needs that much room.`);
  if (p.cameraRing > 0 && d.ringOut === 0) {
    warn.push(`The camera ring (${p.cameraRing} mm) ends inside the case back, so it has no visible effect: the camera is already recessed ${r2(d.c + d.back - ph.camera.protrusion)} mm below the back face. Use more than ${r2(d.c + d.back - ph.camera.protrusion)} mm to get a ring.`);
  }
  if (d.ringOut > 0) {
    warn.push(`The camera ring sticks out ${r2(d.ringOut)} mm beyond the case back: the case then rests on the ring, so printing back-down needs supports under the back plate. Use a ring of at most ${r2(d.c + d.back - ph.camera.protrusion)} mm to print without supports.`);
  }
  const covers = d.covers || [];
  if (covers.some((c) => c.tooThin)) warn.push('Wall is too thin for the button covers: the membrane over a button may rub on it. Increase the wall or use cutouts.');
  const vol = model.case.volume() / 1000;

  const camera = ph.camera;
  const openings = {
    camera: { x0: camera.x0, y0: camera.y0, width: camera.w, height: camera.h, margin: p.cameraMargin, ring: p.cameraRing > 0 && d.ringOut > 0 },
    buttons: p.buttons === 'cover'
      ? { style: 'cover', cutouts: ['ring-silent'], covered: ph.buttons.filter((b) => b.name !== 'ring-silent').map((b) => b.name) }
      : { style: 'cutout', cutouts: ph.buttons.map((b) => b.name), covered: [] },
    bottom: ph.bottom.map((b) => b.name),
    mergedGroups: ['left', 'right'].map((side) => mergeRanges(ph.buttons.filter((b) => b.side === side), p.buttonMargin).filter((g) => g.names.length > 1).map((g) => g.names)).flat(),
  };
  return {
    model: p.model,
    phone: {
      name: ph.name, width: ph.body.width, height: ph.body.height, depth: ph.body.depth, magsafe: !!ph.magsafe,
      confidence: ph.confidence, notes: ph.notes, sources: ph.sources,
    },
    outer: { width: d.outer.width, height: d.outer.height, thickness: d.outer.thickness, unit: 'mm' },
    wallToPhone: r2(d.sideOut),
    backToPhone: r2(d.c + d.back),
    lip: { requested: p.lip, effective: r2(d.lipEff), openingOutsideGlass: 0.2, undersideChamferDeg: 45 },
    camera: { recessBelowBackFace: r2(d.c + d.back - ph.camera.protrusion), ringProtrudesMm: r2(d.ringOut) },
    openings,
    parts: { case: { volumeCm3: r2(vol), grams: { tpu: grams(vol, DENSITY.tpu), pla: grams(vol, DENSITY.pla) } } },
    material: { recommended: 'TPU 95A', densityGcm3: DENSITY, note: 'Rigid PLA/PETG cases are hard to fit: the lip does not flex over the phone. Use TPU 95A.' },
    printing: [
      'Print with the back on the bed and the opening up: the STL is already in that orientation, no supports needed.',
      'Material: TPU 95A recommended (flexible, the lip snaps over the phone). Rigid PLA/PETG: increase the clearance and expect a hard fit.',
      'TPU tips: print slowly (20-30 mm/s), retraction minimal, 3 perimeters, 15-20% infill.',
    ],
    files: { case: stlFileName(p) },
    params: JSON.parse(JSON.stringify(p)),
    warnings: warn,
  };
}

// Binary STL: part 'case' (print pose, on the bed) or 'phone' (reference body, same frame).
export function buildSTL(model, part = 'case') {
  if (part === 'case') return toSTL([model.case.getMesh()]);
  if (part === 'phone') return toSTL([model.phone.getMesh()]);
  throw new Error(`Unknown part "${part}": use 'case' or 'phone'.`);
}

export function toBase64(buf) {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

// ---------- Params, URL and config ----------
// Keeps known keys only (aliases mapped); returns { params, ignored }.
export function pickKnown(obj) {
  const params = {}, ignored = [];
  for (const [k0, v] of Object.entries(obj && typeof obj === 'object' ? obj : {})) {
    const k = ALIASES[k0] ?? k0;
    if (KNOWN_KEYS.includes(k)) params[k] = v; else ignored.push(k0);
  }
  return { params, ignored };
}

// Merge (or replace) a partial config; returns { params (sanitized), ignored, clamped }.
export function mergeParams(current, partial = {}, replace = false) {
  const { params: inc, ignored } = pickKnown(partial);
  const next = replace ? { ...DEFAULTS, ...inc } : { ...current, ...inc };
  const params = sanitize(next);
  const clamped = [];
  for (const k of NUMERIC_KEYS) {
    if (k in inc && Number(inc[k]) !== params[k]) clamped.push(`${k}: ${JSON.stringify(inc[k])} -> ${params[k]} (allowed ${LIMITS[k][0]}..${LIMITS[k][1]})`);
  }
  if ('model' in inc && normalizeModel(inc.model) == null) clamped.push(`model: ${JSON.stringify(inc.model)} -> ${params.model} (allowed ${PHONE_IDS.join(', ')})`);
  if ('buttons' in inc && normalizeButtons(inc.buttons) == null) clamped.push(`buttons: ${JSON.stringify(inc.buttons)} -> ${params.buttons} (allowed ${BUTTON_STYLES.join(', ')})`);
  return { params, ignored, clamped };
}

export function encodeConfig(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeConfig(text) {
  const b64 = String(text).trim().replace(/-/g, '+').replace(/_/g, '/');
  const s = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0))));
}
const readConfig = (text) => {
  const t = String(text).trim();
  return t.startsWith('{') ? JSON.parse(t) : decodeConfig(t);
};

// Parses a URL: `config` (hash #config=... or ?config=..., base64url JSON or URL-encoded JSON), then
// individual query params (?model=iphone-xr&wall=1.8&buttons=cover). Returns { params, ignored }.
// Invalid values are listed in `ignored` (human-readable), out-of-range ones are clamped later by mergeParams.
export function parseUrl(search = '', hash = '') {
  const q = new URLSearchParams(String(search).replace(/^\?/, ''));
  const h = new URLSearchParams(String(hash).replace(/^#/, ''));
  const params = {}, ignored = [];
  const cfg = h.get('config') ?? q.get('config');
  if (cfg) {
    try {
      const { params: c, ignored: ig } = pickKnown(readConfig(cfg));
      Object.assign(params, c);
      ig.forEach((k) => ignored.push(`config key "${k}" is unknown`));
    } catch { ignored.push('config could not be decoded (expected base64url or URL-encoded JSON)'); }
  }
  for (const src of [h, q]) {
    for (const [k0, v] of src) {
      const k = ALIASES[k0] ?? k0;
      if (k0 === 'config') continue;
      if (k === 'model') {
        const m = normalizeModel(v);
        if (m) params.model = m; else ignored.push(`model=${v} is not a known phone (use ${PHONE_IDS.join(', ')})`);
      } else if (k === 'buttons') {
        const b = normalizeButtons(v);
        if (b) params.buttons = b; else ignored.push(`buttons=${v} is not valid (use cutout or cover)`);
      } else if (NUMERIC_KEYS.includes(k)) {
        if (v.trim() !== '' && Number.isFinite(Number(v))) params[k] = Number(v);
        else ignored.push(`${k0}=${v} is not a number`);
      } else ignored.push(`unknown parameter "${k0}"`);
    }
  }
  return { params, ignored };
}

// Final params for a URL/CLI request: current + partial.
export function resolveConfig(current, parsed, replace = false) {
  const m = mergeParams(current, parsed.params, replace);
  return { params: m.params, ignored: [...parsed.ignored, ...m.ignored.map((k) => `unknown key "${k}"`)], clamped: m.clamped };
}

// Param keys that differ from the defaults (compact config for links).
export function diffFromDefaults(p) {
  const out = {};
  for (const k of KNOWN_KEYS) if (p[k] !== DEFAULTS[k]) out[k] = p[k];
  return out;
}

// Shareable URL: short readable query form (model always, then the changed params only).
export function buildShareUrl(p, base) {
  const diff = diffFromDefaults(p);
  const q = [];
  q.push(`model=${p.model}`);
  for (const k of [...NUMERIC_KEYS, 'buttons']) if (k in diff) q.push(`${k}=${diff[k]}`);
  return `${base}?${q.join('&')}`;
}

export { derive, coverGeometry };
