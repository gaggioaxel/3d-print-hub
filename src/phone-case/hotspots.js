// Dots on the 3D model: where they are, which settings they open and from where to look at them.
// Pure data (no DOM, no three.js). Model frame: X right, Y up, Z towards the screen, bed at z = 0.
import { featureLabel } from './phones.js';

export function hotspots(d) {
  const { W, H, D, sideOut: so, zShift: zs } = d, p = d.p, cam = d.ph.camera;
  const mid = zs + D / 2, out = so + (p.bumper || 0);
  const camX = cam.x0 + cam.w / 2 - W / 2, camY = H / 2 - (cam.y0 + cam.h / 2);
  const c0 = d.ph.outlineCorner.reduce((m, q) => (Math.abs(q[0] - q[1]) < Math.abs(m[0] - m[1]) ? q : m))[0];
  const list = [];
  for (const [sx, sy, name] of [[1, 1, 'top right'], [-1, 1, 'top left'], [-1, -1, 'bottom left'], [1, -1, 'bottom right']]) {
    list.push({ group: 'Corner bumpers', label: `Corner bumper, ${name}`, at: [sx * (W / 2 - c0 + out * Math.SQRT1_2), sy * (H / 2 - c0 + out * Math.SQRT1_2), mid], n: [sx, sy, 0], eye: [sx, sy, 0.9], dist: 75 });
  }
  for (const b of d.ph.buttons) {
    const sx = b.side === 'left' ? -1 : 1;
    list.push({ group: 'Side buttons', label: `Side button: ${featureLabel(b)}`, at: [sx * (W / 2 + so), H / 2 - (b.y0 + b.y1) / 2, zs + b.zCenter], n: [sx, 0, 0], eye: [sx, -0.25, 0.45], dist: 75 });
  }
  const port = d.ph.bottom.find((b) => b.port);
  if (port) list.push({ group: 'Bottom opening', label: 'Bottom opening', at: [port.xCenter - W / 2, -H / 2 - so, zs + port.zCenter], n: [0, -1, 0], eye: [0.15, -1, 0.35], dist: 70 });
  const back = { n: [0, 0, -1], eye: [0, 0.15, -1] };
  list.push({ group: 'Camera', label: 'Camera', at: [camX, camY, 0], ...back, dist: 110 });
  list.push({ group: 'Back pattern', label: 'Back pattern', at: [0, H * 0.06, 0], ...back, dist: 300 });
  list.push({ group: 'Back picture and text (engraved)', label: 'Back picture', at: [0, -H * 0.22, 0], ...back, dist: 300 });
  list.push({ group: 'Side pattern', label: 'Side pattern', at: [W / 2 + so, -H * 0.22, mid], n: [1, 0, 0], eye: [1, -0.2, 0.35], dist: 150 });
  list.push({ group: 'Fit and walls', label: 'Fit and walls', at: [-W / 2 - so, -H * 0.22, mid], n: [-1, 0, 0], eye: [-1, -0.2, 0.6], dist: 120 });
  list.push({ group: 'Screen lip', label: 'Screen hook', at: [0, -H / 2 - so / 2, zs + d.zTop], n: [0, -0.4, 1], eye: [0.25, -0.9, 0.8], dist: 80 });
  return list;
}
