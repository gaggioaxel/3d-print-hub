// Placement map for the engraved picture and its line of text: the back of the case seen from behind (camera at
// the top, as when the phone lies face down), the area they can use, the picture, the text and the anchor. Click or drag to move
// the anchor; arrow keys move it 0.5 mm (Shift: 5 mm). It snaps to the centre lines, so centring is one gesture.
// Pure DOM + SVG: the map data comes from the last built model (dims.patterns.art.map), the picture from
// artLayout(), the same function the geometry uses, so what is drawn is where the grooves go.
import { artLayout } from './geometry.js';
import { ARTWORKS } from './artwork.js';

const NS = 'http://www.w3.org/2000/svg';
const SNAP = 1.5; // mm: closer than this to a centre line snaps onto it
const STEP = 0.5;

const el = (tag, attrs = {}) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};
// model frame (x right seen from the front, y up) -> map (seen from the back, SVG y down): both axes flip
const pathOf = (polys, close = true) => polys.map((pl) => pl.map(([x, y], i) => `${i ? 'L' : 'M'}${(-x).toFixed(2)} ${(-y).toFixed(2)}`).join('') + (close ? 'Z' : '')).join('');

// limits: { artX: [min, max], artY: [min, max] }; onMove(artX, artY) is called with snapped, clamped values.
export function createArtMap({ limits, onMove, onCentre }) {
  const wrap = document.createElement('div');
  wrap.className = 'artmap';
  const svg = el('svg', { role: 'application', tabindex: '0', 'aria-label': 'Picture position: click or drag to move, arrow keys to nudge' });
  const gOuter = el('path', { class: 'am-outer' });
  const gEdge = el('path', { class: 'am-edge' });
  const gKeep = el('path', { class: 'am-keep', 'fill-rule': 'evenodd' });
  const gArt = el('g', { class: 'am-art' });
  const gText = el('path', { class: 'am-line am-text' });
  const vLine = el('line', { class: 'am-guide' }), hLine = el('line', { class: 'am-guide' });
  const mark = el('g', { class: 'am-mark' });
  mark.append(el('circle', { r: '2.2' }), el('line', { x1: '-4', x2: '4', y1: '0', y2: '0' }), el('line', { x1: '0', x2: '0', y1: '-4', y2: '4' }));
  svg.append(gOuter, gEdge, gKeep, vLine, hLine, gArt, gText, mark);
  const row = document.createElement('div');
  row.className = 'am-row';
  const readout = document.createElement('span');
  const centre = Object.assign(document.createElement('button'), { type: 'button', className: 'ghost', textContent: 'Centre' });
  row.append(readout, centre);
  wrap.append(svg, row);

  let map = null, params = null, artKey = '', artCache = null;
  const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));
  const snap = (v) => (Math.abs(v) < SNAP ? 0 : Math.round(v / STEP) * STEP);

  function draw(p, mapData) {
    params = p;
    if (mapData) map = mapData;
    const art = ARTWORKS[p.backArt] ?? null;
    const hasText = !!(p.artText || p.artText2);
    wrap.classList.toggle('empty', (!art && !hasText) || !map);
    if ((!art && !hasText) || !map) return;
    const xs = map.outer.map((q) => q[0]), ys = map.outer.map((q) => q[1]);
    const pad = 2, x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
    svg.setAttribute('viewBox', `${(-x1).toFixed(2)} ${(-y1).toFixed(2)} ${(x1 - x0).toFixed(2)} ${(y1 - y0).toFixed(2)}`);
    gOuter.setAttribute('d', pathOf([map.outer]));
    gEdge.setAttribute('d', pathOf([map.edge]));
    gKeep.setAttribute('d', pathOf(map.keep));
    // the picture and the text, placed exactly as the geometry places them
    const { toMm, at, text } = artLayout(art, p, map.base);
    const key = `${p.backArt}`;
    if (key !== artKey) {
      artKey = key;
      artCache = art ? Object.entries(art.layers).map(([name, loops]) => ({ open: !!art.style?.[name]?.stroke, loops })) : [];
    }
    gArt.replaceChildren(...artCache.map(({ open, loops }) => el('path', { d: pathOf(loops.map((l) => l.map(toMm)), !open), class: open ? 'am-line' : 'am-fill', 'fill-rule': 'evenodd' })));
    gText.setAttribute('d', text ? pathOf(text.lines, false) : '');
    gText.style.strokeWidth = text ? text.groove : 0;
    mark.setAttribute('transform', `translate(${(-at[0]).toFixed(2)} ${(-at[1]).toFixed(2)})`);
    // centre lines: the middle of the back, and the middle of the free area below the camera
    const [bx, by] = map.base;
    vLine.setAttribute('x1', -bx); vLine.setAttribute('x2', -bx); vLine.setAttribute('y1', -y1); vLine.setAttribute('y2', -y0);
    hLine.setAttribute('y1', -by); hLine.setAttribute('y2', -by); hLine.setAttribute('x1', -x1); hLine.setAttribute('x2', -x0);
    vLine.classList.toggle('on', p.artX === 0);
    hLine.classList.toggle('on', p.artY === 0);
    readout.textContent = `${p.artX > 0 ? '+' : ''}${p.artX} mm across, ${p.artY > 0 ? '+' : ''}${p.artY} mm up${p.artX === 0 && p.artY === 0 ? ' (centred)' : ''}`;
  }

  // pointer -> anchor offsets from the base point, seen from the back
  const toParams = (ev) => {
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    const q = pt.matrixTransform(svg.getScreenCTM().inverse()); // map units = mm, x = -modelX, y = -modelY
    return [clamp(snap(q.x + map.base[0]), limits.artX), clamp(snap(-q.y - map.base[1]), limits.artY)];
  };
  let dragging = false;
  svg.addEventListener('pointerdown', (ev) => {
    if (!map || !params) return;
    dragging = true;
    svg.setPointerCapture(ev.pointerId);
    onMove(...toParams(ev));
  });
  svg.addEventListener('pointermove', (ev) => { if (dragging) onMove(...toParams(ev)); });
  const stop = () => { dragging = false; };
  svg.addEventListener('pointerup', stop);
  svg.addEventListener('pointercancel', stop);
  svg.addEventListener('keydown', (ev) => {
    if (!params) return;
    const d = ev.shiftKey ? 5 : STEP;
    const moves = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] }[ev.key];
    if (!moves) return;
    ev.preventDefault();
    const r = (v) => Math.round(v / STEP) * STEP;
    onMove(clamp(r(params.artX + moves[0]), limits.artX), clamp(r(params.artY + moves[1]), limits.artY));
  });
  centre.addEventListener('click', () => onCentre());
  return { el: wrap, draw };
}
