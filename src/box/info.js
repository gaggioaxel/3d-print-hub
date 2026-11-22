// Environment-independent helpers shared by the browser app (main.js) and the
// Node CLI (cli.mjs): model info as plain JSON, parameter schema, STL export
// of a built model, and URL/config encoding. No DOM, no WASM loading here.
import { DEFAULTS, LIMITS, HINGES, LATCH_STYLES, sanitize, normalizeHinge, normalizeLatchStyle, cellsOf, printLid, toSTL } from './geometry.js';

export const PLA_DENSITY = 1.24; // g/cm³
const EPS = 1e-6;
const r2 = (v) => Math.round(v * 100) / 100;
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const grams = (cm3) => Math.round(cm3 * PLA_DENSITY * 10) / 10;

export { HINGES, LATCH_STYLES };
export const BOOLEAN_KEYS = ['wave', 'latch', 'insert'];
export const NUMERIC_KEYS = Object.keys(LIMITS);
// Keys accepted by setParams (legacy divider formats are converted by sanitize).
const KNOWN_KEYS = new Set([...Object.keys(DEFAULTS), 'dividersX', 'dividersY', 'handles', 'insertHandle']);

const DESCRIPTIONS = {
  width: 'Outer width (X)',
  depth: 'Outer depth (Y), without the hinge protruding at the back',
  height: 'Outer height with the lid closed (Z)',
  thickness: 'Wall thickness',
  radius: 'Outer vertical corner radius',
  fillet: 'Edge fillet on the lid top and the base bottom',
  wave: 'Wavy (fluted) outer walls',
  waveAmp: 'Depth of the wave texture (used when wave is true)',
  wavePeriod: 'Pitch of the wave texture (used when wave is true)',
  latch: 'Snap latch on the front',
  latchStyle: "Latch style (used when latch is true): 'flap' (simple flexible flap with a hook) or 'guarded' (guide rails on the base form a channel; the lid flap runs inside it and a slit tongue with the hook snaps under a catch)",
  hinge: "Hinge type: 'print-in-place' (4 knuckle joints printed assembled, lid opened 180° in the STL) or 'snap' (4 C-clips on the base and pins on the lid; base and lid are printed separately, lid upside down, then pushed together)",
  clearance: 'Hinge and latch clearance (increase if the hinge prints fused)',
  insert: 'Generate the separate insert with compartments',
  insertWall: 'Insert wall (and divider) thickness',
  insertGap: 'Insert-to-box clearance on every side',
};

// ---------- Schema ----------
export function buildSchema() {
  const numeric = {};
  for (const [key, [min, max, step]] of Object.entries(LIMITS)) {
    numeric[key] = { type: 'number', unit: 'mm', min, max, step, default: DEFAULTS[key], description: DESCRIPTIONS[key] };
  }
  const boolean = {};
  for (const key of BOOLEAN_KEYS) boolean[key] = { type: 'boolean', default: DEFAULTS[key], description: DESCRIPTIONS[key] };
  const enums = {
    latchStyle: { type: 'enum', values: LATCH_STYLES, default: DEFAULTS.latchStyle, description: DESCRIPTIONS.latchStyle, urlAliases: ['simple (flap)', 'tongue (guarded)'] },
    hinge: { type: 'enum', values: HINGES, default: DEFAULTS.hinge, description: DESCRIPTIONS.hinge, urlAliases: ['pip (print-in-place)', 'clip (snap)'] },
  };
  return {
    numeric,
    boolean,
    enum: enums,
    walls: {
      description:
        'Insert dividers as segments with 0..1 fractions of the insert interior. Front (latch side) is y = 0, back (hinge side) is y = 1; x runs left to right. ' +
        "Default layout (walls undefined) is one central handle divider along the long side. walls: [] means a single compartment. Values are clamped; segments shorter than 1% are dropped.",
      item: {
        axis: "'X' = vertical divider at x = f spanning y from a to b; 'Y' = horizontal divider at y = f spanning x from a to b",
        f: 'position across (0.01..0.99)',
        a: 'segment start along the divider (0..1)',
        b: 'segment end along the divider (0..1)',
        handle: {
          optional: true,
          description: 'Makes the divider a thicker handle that rises flush with the box rim, with a finger slot',
          c: 'slot centre along the segment (0..1)',
          len: 'requested slot length in mm (10..300; the real slot is limited by the room available, see getInfo().dividers[].handle)',
        },
      },
      example: [
        { axis: 'X', f: 0.5, a: 0, b: 1 },
        { axis: 'Y', f: 0.5, a: 0, b: 0.5, handle: { c: 0.5, len: 40 } },
      ],
    },
    legacy: 'dividersX / dividersY (arrays of fractions) are still accepted and converted to walls.',
  };
}

// ---------- Info ----------
function hingeInfo(d) {
  const common = {
    type: d.hinge,
    joints: d.joints,
    jointLength: r2(d.jointL),
    jointPositionsX: d.jx.map((x) => r2(x + d.jointL / 2)), // joint centres
    length: r2(d.L),
    pinDiameter: r2(d.rp * 2),
    axis: { y: r2(d.ya), z: r2(d.za) },
  };
  if (d.hinge === 'snap') {
    return { ...common, clipOuterDiameter: r2(d.clip.Rc * 2), clipWidth: r2(d.segB), armWidth: r2(d.segA), mouthWidth: r2(d.clip.mouth), interference: r2(d.clip.interference) };
  }
  return { ...common, knuckles: d.joints * 3, knuckleDiameter: r2(d.Rk * 2), slotLength: r2(d.slot.len) };
}
function printInstructions(d) {
  if (d.hinge === 'snap') {
    return [
      "The 'box' STL holds two separate parts side by side: the base (upright) and the lid (printed upside down, top face on the bed). No supports needed.",
      'After printing, push the lid pins into the base clips (the pins snap into the clips). If it is too tight or the clips break, raise the clearance.',
    ];
  }
  return [
    "The 'box' STL holds base and lid in print pose: lid opened 180° and lying flat next to the base, hinge assembled. No supports needed.",
    'After printing, flex the lid firmly the first time to free the hinge. If it prints fused, raise the clearance.',
  ];
}
// `model` is the result of buildModel(); `params` defaults to model.params.
export function buildInfo(model, warnings = []) {
  const p = model.params, d = model.dims, I = d.ins;
  const warn = [...warnings];
  if (d.joints < d.jointsWanted) warn.push(`Hinge has ${d.joints} joints instead of ${d.jointsWanted}: the straight part of the back edge is too short (${r2(Math.max(0, d.W - 2 * d.R))} mm).`);
  if (d.segScale < 1) warn.push(`Hinge segments were shortened to ${r2(d.segScale * 100)}% to fit the box width.`);
  const vBox = (model.base.volume() + model.lid.volume()) / 1000;
  const vBase = model.base.volume() / 1000;
  const vLid = model.lid.volume() / 1000;
  const vIns = model.insert ? model.insert.volume() / 1000 : 0;

  const info = {
    outer: { width: d.W, depth: d.D, height: d.H, unit: 'mm' },
    boxInside: { width: r2(d.Wi), depth: r2(d.Di), height: r2(d.H - 2 * d.t) },
    seamHeight: r2(d.Hb),
    insert: null,
    compartments: [],
    dividers: [],
    hinge: hingeInfo(d),
    printing: printInstructions(d),
    latch: p.latch
      ? {
          style: p.latchStyle,
          width: r2(d.fw),
          ...(d.guard ? { tongueWidth: r2(d.guard.tw), slitWidth: r2(d.guard.sw), railWidth: r2(d.guard.rw), railProtrusion: r2(d.guard.prot), tongueLength: r2(d.guard.tongueLen) } : {}),
        }
      : null,
    parts: {
      box: { volumeCm3: r2(vBox), grams: grams(vBox), baseVolumeCm3: r2(vBase), lidVolumeCm3: r2(vLid) },
      insert: model.insert ? { volumeCm3: r2(vIns), grams: grams(vIns) } : null,
    },
    material: { name: 'PLA', densityGcm3: PLA_DENSITY },
    files: stlFileNames(p, d),
    params: JSON.parse(JSON.stringify(p)),
    warnings: warn,
  };

  if (!model.insert) {
    warn.push('Insert is disabled: no insert part and no compartments.');
    return info;
  }

  info.insert = {
    width: r2(I.W), depth: r2(I.D), height: r2(I.H),
    interior: { width: r2(I.inW), depth: r2(I.inD) },
    compartmentDepth: r2(I.inH),
    wall: r2(I.wall), floor: r2(I.floor),
  };

  // Thickness of the divider that bounds a compartment at fraction f.
  const thAt = (axis, f, mid) => {
    const i = p.walls.findIndex((w) => w.axis === axis && Math.abs(w.f - f) < EPS && w.a - EPS <= mid && mid <= w.b + EPS);
    return i >= 0 && I.walls[i] ? I.walls[i].th : d.divT;
  };
  const cells = cellsOf(p.walls).sort((m, n) => m.y0 - n.y0 || m.x0 - n.x0);
  info.compartments = cells.map((c, index) => {
    const mx = (c.x0 + c.x1) / 2, my = (c.y0 + c.y1) / 2;
    const lo = c.x0 > EPS ? thAt('X', c.x0, my) / 2 : 0, hi = c.x1 < 1 - EPS ? thAt('X', c.x1, my) / 2 : 0;
    const fo = c.y0 > EPS ? thAt('Y', c.y0, mx) / 2 : 0, bk = c.y1 < 1 - EPS ? thAt('Y', c.y1, mx) / 2 : 0;
    return {
      index,
      width: r2((c.x1 - c.x0) * I.inW - lo - hi),
      depth: r2((c.y1 - c.y0) * I.inD - fo - bk),
      height: r2(I.inH),
      fractions: { x0: r4(c.x0), x1: r4(c.x1), y0: r4(c.y0), y1: r4(c.y1) },
      // mm from the centre of the insert interior (x right, y towards the hinge)
      mm: {
        x0: r2(-I.inW / 2 + c.x0 * I.inW), x1: r2(-I.inW / 2 + c.x1 * I.inW),
        y0: r2(-I.inD / 2 + c.y0 * I.inD), y1: r2(-I.inD / 2 + c.y1 * I.inD),
        centerX: r2(-I.inW / 2 + mx * I.inW), centerY: r2(-I.inD / 2 + my * I.inD),
      },
    };
  });

  info.dividers = I.walls.map((w, index) => {
    const out = {
      index,
      axis: w.axis,
      orientation: w.axis === 'X' ? 'vertical' : 'horizontal',
      f: w.f, a: w.a, b: w.b,
      positionMm: r2(w.pos), // from the interior centre, across the divider
      lengthMm: r2(w.s1 - w.s0),
      thicknessMm: r2(w.th),
      handle: null,
    };
    if (w.handle) {
      const h = { requestedLengthMm: w.handle.len, c: w.handle.c, roomMm: r2(w.room), minSlotMm: r2(w.slotMin || 0), hasSlot: w.slotL > 0, topZ: r2(w.top) };
      if (w.slotL > 0) {
        const c0 = w.slotC - w.s0;
        Object.assign(h, {
          slotLengthMm: r2(w.slotL), slotHeightMm: r2(w.slotH),
          slotStartMm: r2(c0 - w.slotL / 2), slotEndMm: r2(c0 + w.slotL / 2), // from the segment start
          slotCenterMm: r2(c0), slotCenterFraction: r4(c0 / (w.s1 - w.s0)),
        });
      } else {
        h.slot = 'no room';
        warn.push(`Divider ${index} (${w.axis}, f=${r2(w.f)}) is a handle but has no room for a finger slot (box too low or segment too short): it stays raised without a slot.`);
      }
      out.handle = h;
    }
    return out;
  });
  if (!info.dividers.some((w) => w.handle)) info.warnings.push('No handle divider: the insert has no finger slot to lift it out.');
  return info;
}

// ---------- STL ----------
export function stlFileNames(p, d) {
  const base = `hinged-box_${d.W}x${d.D}x${d.H}`;
  return { box: `${base}.stl`, insert: p.insert ? `${base}_insert.stl` : null };
}

// part: 'box' (print pose: print-in-place = base + lid opened 180°; snap = base and
// the upside-down lid side by side) or 'insert' (on the bed).
export function buildSTL(model, part = 'box') {
  if (part === 'insert') {
    if (!model.insert) throw new Error('The insert is disabled (params.insert = false).');
    const m = model.insert.translate([0, 0, -model.dims.ins.z0]);
    const stl = toSTL([m.getMesh()]);
    m.delete();
    return stl;
  }
  if (part !== 'box') throw new Error(`Unknown part "${part}": use 'box' or 'insert'.`);
  const open = printLid(model);
  const stl = toSTL([model.base.getMesh(), open.getMesh()]);
  open.delete();
  return stl;
}

export function toBase64(buf) {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

// ---------- Params, URL and config ----------
const TRUE = new Set(['1', 'true', 'yes', 'on', '']);
const FALSE = new Set(['0', 'false', 'no', 'off']);

// Keeps known keys only; returns { params, ignored }.
export function pickKnown(obj) {
  const params = {}, ignored = [];
  for (const [k, v] of Object.entries(obj && typeof obj === 'object' ? obj : {})) (KNOWN_KEYS.has(k) ? (params[k] = v) : ignored.push(k));
  return { params, ignored };
}

// Merge (or replace) a partial config; returns { params (sanitized), ignored, clamped }.
export function mergeParams(current, partial = {}, replace = false) {
  const { params: inc, ignored } = pickKnown(partial);
  const legacy = ['dividersX', 'dividersY', 'handles', 'insertHandle'].some((k) => k in inc);
  const next = replace ? { ...DEFAULTS, ...inc } : { ...current, ...inc };
  if (legacy && !('walls' in inc)) delete next.walls;
  const params = sanitize(next);
  const clamped = [];
  for (const k of NUMERIC_KEYS) {
    if (k in inc && !(Number(inc[k]) === params[k])) clamped.push(`${k}: ${JSON.stringify(inc[k])} -> ${params[k]} (allowed ${LIMITS[k][0]}..${LIMITS[k][1]})`);
  }
  if ('hinge' in inc && normalizeHinge(inc.hinge) == null) clamped.push(`hinge: ${JSON.stringify(inc.hinge)} -> ${params.hinge} (allowed ${HINGES.join(', ')})`);
  if ('latchStyle' in inc && normalizeLatchStyle(inc.latchStyle) == null) clamped.push(`latchStyle: ${JSON.stringify(inc.latchStyle)} -> ${params.latchStyle} (allowed ${LATCH_STYLES.join(', ')})`);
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

// Reads a `config` value: base64url JSON, or plain (URL-encoded) JSON.
function readConfig(text) {
  const t = String(text).trim();
  return t.startsWith('{') ? JSON.parse(t) : decodeConfig(t);
}

const clampInt = (v, a, b) => Math.min(b, Math.max(a, Math.round(v)));
// "3,2,1" -> [3, 2, 1] (each 1..12, at most 12 items); null when nothing valid.
function parseCounts(text) {
  const out = String(text).split(/[,;x]/).map((s) => s.trim()).filter(Boolean).map(Number).filter(Number.isFinite).map((n) => clampInt(n, 1, 12));
  return out.length ? out.slice(0, 12) : null;
}

// Parses a URL: `config` (hash #config=... or ?config=..., base64url JSON or
// URL-encoded JSON), then individual query params (?width=120&wave=0), then
// the compact layout params rows=3,2,1 / cols=2,3 and handle=1|none.
// Returns { params, layout, ignored } (ignored: human-readable notices).
export function parseUrl(search = '', hash = '') {
  const q = new URLSearchParams(String(search).replace(/^\?/, ''));
  const h = new URLSearchParams(String(hash).replace(/^#/, ''));
  const params = {}, ignored = [];
  let layout = null;
  const cfg = h.get('config') ?? q.get('config');
  if (cfg) {
    try {
      const { params: c, ignored: ig } = pickKnown(readConfig(cfg));
      Object.assign(params, c);
      ig.forEach((k) => ignored.push(`config key "${k}" is unknown`));
    } catch { ignored.push('config could not be decoded (expected base64url or URL-encoded JSON)'); }
  }
  const layoutKeys = ['rows', 'cols', 'grid', 'handle', 'config'];
  let handleText = null;
  for (const src of [h, q]) {
    for (const [k, v] of src) {
      if (NUMERIC_KEYS.includes(k)) {
        if (v.trim() !== '' && Number.isFinite(Number(v))) params[k] = Number(v);
        else ignored.push(`${k}=${v} is not a number`);
      } else if (BOOLEAN_KEYS.includes(k)) {
        const s = v.trim().toLowerCase();
        if (TRUE.has(s)) params[k] = true; else if (FALSE.has(s)) params[k] = false;
        else ignored.push(`${k}=${v} is not a boolean (use 0/1)`);
      } else if (k === 'hinge') {
        const hv = normalizeHinge(v);
        if (hv) params.hinge = hv; else ignored.push(`hinge=${v} is not valid (use print-in-place or snap)`);
      } else if (k === 'latchStyle' || k === 'latch_style') {
        const lv = normalizeLatchStyle(v);
        if (lv) params.latchStyle = lv; else ignored.push(`latchStyle=${v} is not valid (use flap or guarded)`);
      } else if (k === 'rows' || k === 'cols') {
        const counts = parseCounts(v);
        if (!counts) ignored.push(`${k}=${v} is not a list of numbers like 3,2,1`);
        else if (layout) ignored.push(`${k} ignored: ${layout.kind} already set`);
        else layout = { kind: k, counts };
      } else if (k === 'grid') {
        const counts = parseCounts(v);
        if (!counts || counts.length !== 2) ignored.push(`grid=${v} is not like 3x2 (columns x rows)`);
        else if (layout) ignored.push(`grid ignored: ${layout.kind} already set`);
        else layout = { kind: 'grid', counts };
      } else if (k === 'handle') handleText = v.trim().toLowerCase();
      else if (!layoutKeys.includes(k)) ignored.push(`unknown parameter "${k}"`);
    }
  }
  if (layout && handleText != null) {
    if (handleText === 'none' || handleText === '0' || handleText === '') layout.handle = 'none';
    else {
      const idx = handleText.split(/[,;]/).map(Number).filter((n) => Number.isInteger(n) && n >= 1);
      if (idx.length) layout.handle = idx; else ignored.push(`handle=${handleText} ignored (use a number, a list, or none)`);
    }
  } else if (handleText != null) ignored.push('handle ignored: it needs rows, cols or grid');
  return { params, layout, ignored };
}
export function paramsFromUrl(search = '', hash = '') { return parseUrl(search, hash).params; }

// ---------- Compact layouts: rows=3,2,1 / cols=2,3 / grid=3x2 ----------
const HN = 0.5, HLEN = 50;
// rows: counts from BACK (hinge, y = 1) to FRONT; each row has n equal columns.
// cols: counts from LEFT to RIGHT; each column has n equal rows.
// grid: [columns, rows] with full-length dividers both ways. Its full-length
// dividers are numbered row boundaries first (back to front), then column
// boundaries (left to right).
function layoutStructure(kind, counts) {
  if (kind === 'grid') {
    const [c, r] = counts, ys = [], xs = [];
    for (let i = 1; i < r; i++) ys.push({ axis: 'Y', f: 1 - i / r, a: 0, b: 1 });
    for (let i = 1; i < c; i++) xs.push({ axis: 'X', f: i / c, a: 0, b: 1 });
    return { walls: [...xs, ...ys], fulls: [...ys, ...xs], fullAxis: null };
  }
  const m = counts.length, walls = [], fulls = [];
  const fullAxis = kind === 'rows' ? 'Y' : 'X', inAxis = kind === 'rows' ? 'X' : 'Y';
  const pos = (i) => (kind === 'rows' ? 1 - i / m : i / m); // boundary i (0..m)
  for (let i = 1; i < m; i++) { const w = { axis: fullAxis, f: pos(i), a: 0, b: 1 }; walls.push(w); fulls.push(w); }
  counts.forEach((n, i) => {
    const lo = Math.min(pos(i), pos(i + 1)), hi = Math.max(pos(i), pos(i + 1));
    for (let j = 1; j < n; j++) walls.push({ axis: inAxis, f: j / n, a: lo, b: hi });
  });
  return { walls, fulls, fullAxis };
}
// Default handle: the full-length divider nearest the middle, preferring the
// ones along the long side of the box (as the app does). 1-based indices.
function defaultHandle(fulls, fullAxis, p) {
  const longAxis = p.width >= p.depth ? 'Y' : 'X';
  const cand = fulls.map((w, i) => ({ w, i })).filter((c) => c.w.f >= 0.2 && c.w.f <= 0.8);
  if (!cand.length) return [];
  const long = cand.filter((c) => c.w.axis === longAxis);
  const pref = long.length ? long : cand;
  pref.sort((m, n) => Math.abs(m.w.f - 0.5) - Math.abs(n.w.f - 0.5));
  return [pref[0].i + 1];
}
export function layoutWalls(layout, p) {
  const { walls, fulls, fullAxis } = layoutStructure(layout.kind, layout.counts);
  const idx = layout.handle === 'none' ? [] : Array.isArray(layout.handle) ? layout.handle : defaultHandle(fulls, fullAxis, p);
  for (const n of idx) if (fulls[n - 1]) fulls[n - 1].handle = { c: HN, len: HLEN };
  return walls;
}

const key = (w) => `${w.axis}${w.f.toFixed(3)}${w.a.toFixed(3)}${w.b.toFixed(3)}`;
function sameWalls(x, y, ignoreHandle) {
  if (x.length !== y.length) return false;
  const sx = [...x].sort((m, n) => (key(m) < key(n) ? -1 : 1)), sy = [...y].sort((m, n) => (key(m) < key(n) ? -1 : 1));
  return sx.every((w, i) => {
    const v = sy[i];
    if (key(w) !== key(v)) return false;
    return ignoreHandle || (!!w.handle === !!v.handle && (!w.handle || (Math.abs(w.handle.c - v.handle.c) < 1e-3 && Math.abs(w.handle.len - v.handle.len) < 1e-3)));
  });
}

// Inverse of layoutWalls: { kind, counts, handle? } or null when the layout
// is not an even rows/cols grid with default handles.
export function layoutOf(p) {
  for (const kind of ['rows', 'cols']) {
    const fullAxis = kind === 'rows' ? 'Y' : 'X', inAxis = kind === 'rows' ? 'X' : 'Y';
    const fulls = p.walls.filter((w) => w.axis === fullAxis && w.a < 1e-3 && w.b > 1 - 1e-3).sort((a, b) => (kind === 'rows' ? b.f - a.f : a.f - b.f));
    const m = fulls.length + 1;
    if (m > 12) continue;
    const counts = [];
    for (let i = 0; i < m; i++) {
      const lo = kind === 'rows' ? 1 - (i + 1) / m : i / m, hi = kind === 'rows' ? 1 - i / m : (i + 1) / m;
      counts.push(1 + p.walls.filter((w) => w.axis === inAxis && Math.abs(w.a - lo) < 1e-3 && Math.abs(w.b - hi) < 1e-3).length);
    }
    if (counts.some((n) => n > 12)) continue;
    const layout = { kind, counts };
    const st = layoutStructure(kind, counts);
    if (!sameWalls(st.walls, p.walls, true)) continue;
    const idx = fulls.map((w, i) => (w.handle ? i + 1 : 0)).filter(Boolean);
    if (p.walls.some((w) => w.handle && !fulls.includes(w))) continue;
    if (fulls.some((w) => w.handle && (Math.abs(w.handle.c - HN) > 1e-3 || Math.abs(w.handle.len - HLEN) > 1e-3))) continue;
    const def = defaultHandle(st.fulls, st.fullAxis, p);
    if (idx.join() !== def.join()) layout.handle = idx.length ? idx : 'none';
    return layout;
  }
  // Even grid with full-length dividers both ways.
  if (p.walls.length && p.walls.every((w) => w.a < 1e-3 && w.b > 1 - 1e-3)) {
    const ys = p.walls.filter((w) => w.axis === 'Y').sort((a, b) => b.f - a.f);
    const xs = p.walls.filter((w) => w.axis === 'X').sort((a, b) => a.f - b.f);
    const c = xs.length + 1, r = ys.length + 1;
    const st = layoutStructure('grid', [c, r]);
    if (c <= 12 && r <= 12 && sameWalls(st.walls, p.walls, true)) {
      const fulls = [...ys, ...xs];
      if (fulls.some((w) => w.handle && (Math.abs(w.handle.c - HN) > 1e-3 || Math.abs(w.handle.len - HLEN) > 1e-3))) return null;
      const layout = { kind: 'grid', counts: [c, r] };
      const idx = fulls.map((w, i) => (w.handle ? i + 1 : 0)).filter(Boolean);
      const def = defaultHandle(st.fulls, st.fullAxis, p);
      if (idx.join() !== def.join()) layout.handle = idx.length ? idx : 'none';
      return layout;
    }
  }
  return null;
}

// Final params for a URL/CLI request: current + partial, then the compact layout.
export function resolveConfig(current, parsed, replace = false) {
  const m = mergeParams(current, parsed.params, replace);
  let params = m.params;
  if (parsed.layout) params = sanitize({ ...params, walls: layoutWalls(parsed.layout, params) });
  return { params, ignored: [...parsed.ignored, ...m.ignored.map((k) => `unknown key "${k}"`)], clamped: m.clamped };
}

// Shareable URL for the given params: short readable query form when the
// layout is a rows/cols grid, #config=<base64url JSON> otherwise.
export function buildShareUrl(p, base) {
  const q = [];
  for (const k of [...NUMERIC_KEYS, ...BOOLEAN_KEYS]) {
    if (p[k] === DEFAULTS[k]) continue;
    q.push(`${k}=${typeof p[k] === 'boolean' ? (p[k] ? 1 : 0) : p[k]}`);
  }
  if (p.hinge !== DEFAULTS.hinge) q.push(`hinge=${p.hinge}`);
  if (p.latchStyle !== DEFAULTS.latchStyle) q.push(`latchStyle=${p.latchStyle}`);
  const dflt = sanitize({ ...p, walls: undefined }).walls;
  if (!sameWalls(dflt, p.walls, false)) {
    const l = layoutOf(p);
    if (!l) return `${base}#config=${encodeConfig(diffFromDefaults(p))}`;
    q.push(`${l.kind}=${l.counts.join(l.kind === 'grid' ? 'x' : ',')}`);
    if (l.handle) q.push(`handle=${Array.isArray(l.handle) ? l.handle.join(',') : l.handle}`);
  }
  return q.length ? `${base}?${q.join('&')}` : base;
}

// Param keys that differ from the defaults (compact config for links).
export function diffFromDefaults(p) {
  const out = {};
  for (const k of [...NUMERIC_KEYS, ...BOOLEAN_KEYS]) if (p[k] !== DEFAULTS[k]) out[k] = p[k];
  if (p.hinge !== DEFAULTS.hinge) out.hinge = p.hinge;
  if (p.latchStyle !== DEFAULTS.latchStyle) out.latchStyle = p.latchStyle;
  out.walls = p.walls;
  return out;
}
