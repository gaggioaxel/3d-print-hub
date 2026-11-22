// Physical specs of supported phones for the case generator.
// Units: mm. Frame: seen from the FRONT, upright; x from left edge, y from top edge, z from back face.
// Sources and confidence are listed per model; values marked "approx" are estimates.
//
// Both models were taken from Apple's own dimensional drawings (Accessory Design Guidelines for Apple
// Devices). Dimensions on the drawings were converted from Apple's views into the frame above:
//  - the drawings show the rear camera as seen from the BACK, so back-view x was mirrored: x_front = width - x_back;
//  - y for every feature is the distance from the top outer edge (same in both views);
//  - z is measured from the back face (z = depth / 2 for features Apple centres on the mid-plane).
// "zCenter"/"zSize" of buttons: across the thickness. "protrusion": how far the control sticks out of the side.

export const PHONES = {
  'iphone-12-mini': {
    name: 'iPhone 12 mini',
    sources: [
      'https://developer.apple.com/download/files/accessories/dimensional-drawings/iphone-12-mini.pdf',
      'https://developer.apple.com/accessories/Accessory-Design-Guidelines.pdf (Device Dimensional Drawings)',
    ],
    body: {
      width: 64.21,
      height: 131.5,
      depth: 7.39,
      cornerRadius: 9, // approx: plan-view corner radius is not dimensioned on the drawing; estimated from the outline
      sideProfile: 'flat', // flat aluminium sides; flat band is 5.0 mm tall (z 2.50 .. 2.50 about mid-plane)
      edgeRadius: 1.2, // approx: Apple detail B: edge rounding runs from +-2.50 (flat) to +-3.62 (face) about the mid-plane
    },
    magsafe: true, // Apple: case back thickness max 2.1 mm
    display: {
      inset: 1.05, // cover glass 62.11 x 129.40 -> 1.05 mm from the outer edge on all four sides (exact)
      activeAreaInset: 3.27, // visible active area is 3.27 mm from the housing edge all around
    },
    camera: {
      // Raised plateau (rounded square-ish, 29.09 w x 32.28 h) with two lenses, flash and mic.
      // Apple back-view coords (from the left edge when looking at the back): plateau x 1.67 .. 30.76, y 1.67 .. 33.95.
      // Mirrored to the front frame: x0 = 64.21 - 30.76.
      x0: 33.45,
      y0: 1.67,
      w: 29.09,
      h: 32.28,
      cornerRadius: 7, // approx (not dimensioned): read from the drawing outline
      protrusion: 0.73, // back glass -> top of plateau (exact); lens glass sits 1.51 above the back glass
      lensProtrusion: 1.51,
      lenses: [
        { x: 53.54, y: 10.67, diameter: 12.1 }, // front-frame x = 64.21 - 10.67
        { x: 53.54, y: 24.95, diameter: 12.1 },
      ],
      flash: { x: 42.0, y: 17.81, diameter: 5.66 }, // x = 64.21 - 22.21
      mic: { x: 42.0, y: 10.22, diameter: 2.4 },
    },
    buttons: [
      // Left side (x = 0). y0/y1 from the top edge.
      // Apple gives centres (23.37, 36.68, 50.68 from the top) and half-lengths (2.85 switch, 5.65 volume).
      { name: 'ring-silent', side: 'left', y0: 20.52, y1: 26.22, zCenter: 3.69, zSize: 2.15, protrusion: 0.6 },
      { name: 'volume-up', side: 'left', y0: 31.03, y1: 42.33, zCenter: 3.69, zSize: 2.76, protrusion: 0.45 },
      { name: 'volume-down', side: 'left', y0: 45.03, y1: 56.33, zCenter: 3.69, zSize: 2.76, protrusion: 0.45 },
      // SIM tray (left side, centre 96.67 from the top) is flush, not a control: not opened.
      // Right side (x = width): side button centre 43.68 from the top, half-length 8.90.
      { name: 'side-power', side: 'right', y0: 34.78, y1: 52.58, zCenter: 3.69, zSize: 2.76, protrusion: 0.45 },
    ],
    bottom: [
      // Apple "recommended connector keepout": stadium 13.65 wide x 6.85 tall, R 3.40, centred on the body (x 32.11, z 3.69).
      // The real port opening is about 7.5 x 2.7 mm; use the keepout for the case cutout.
      { name: 'lightning', xCenter: 32.11, width: 13.65, zCenter: 3.69, height: 6.85, cornerRadius: 3.4 },
      // Holes (approx extents, 1.45 mm dia ports; screws 1.50 dia). Positions from the drawing's x list:
      // 17.78 21.49 25.71 27.89 | 36.33 38.50 42.73 50.94. Mirrored layout is not perfectly symmetric.
      { name: 'mic-left', x0: 16.9, x1: 28.8, zCenter: 3.69, height: 1.45 }, // approx: mic holes + screw left of the port
      { name: 'speaker', x0: 35.6, x1: 51.7, zCenter: 3.69, height: 1.45 }, // approx: speaker holes + screw right of the port
    ],
    notes: [
      'Top edge: nothing to open (no holes, no buttons).',
      'Front: do not cover the notch area (front camera, receiver, sensors): glass keepout 33.36 x ~5.3 mm at top centre, x 15.4 .. 48.8.',
      'Apple: case thickness on the back max 2.1 mm for MagSafe; no magnets on the back except MagSafe; case must not touch the glass.',
      'The SIM tray of the 12 mini is on the LEFT side (centre 96.67 from top), flush, can stay covered.',
      'Corner radius, camera plateau corner radius and zSize of the ring/silent switch are approx (see confidence). Button zSize: interpreted from the labels 2X 2.76 / 2.15.',
      'Button y ranges derived from centre +- half length on Apple drawing: volume half-length 5.65, silent switch 2.85, side button 8.90.',
      'Bottom grille x ranges are approximate; simplest safe cutout: one slot x 16.5 .. 52.0 at zCenter 3.69.',
    ],
    confidence: {
      body: 'high (width/height/depth exact from Apple); cornerRadius approx',
      display: 'high',
      camera: 'high for rectangle, protrusion, lenses, flash; cornerRadius approx',
      buttons: 'medium-high (y positions from Apple centres/half-lengths; zSize partly interpreted; protrusion from drawing labels)',
      bottom: 'high for lightning keepout; medium for grille extents',
    },
  },

  'iphone-xr': {
    name: 'iPhone XR',
    sources: [
      'https://web.archive.org/web/20211202174234if_/https://developer.apple.com/accessories/Accessory-Design-Guidelines.pdf (section 44.23 iPhone XR, page 218, 2021-09-28 edition)',
      'https://www.dimensions.com/element/apple-iphone-xr (cross-check: 150.9 x 75.7 x 8.3 mm)',
    ],
    body: {
      width: 75.72,
      height: 150.91,
      depth: 8.32,
      cornerRadius: 11, // approx: plan-view corner radius not dimensioned; estimated from the back-view outline
      sideProfile: 'rounded', // curved aluminium band; flat part of the side is very short
      edgeRadius: 3.5, // approx: Apple detail A/F: curvature spans ~4.4 mm per face, so about 3.5-4 mm of the 4.16 half-thickness
    },
    display: {
      inset: 2.2, // cover glass 71.32 x 146.52 -> 2.20 mm from the outer edge on all sides (exact)
      activeAreaInset: 5.57, // active area 64.58 x 139.78, 5.57 sides ...
      // ... and 5.15 from the top to the active-area cutout; 4.58 housing spline to start of flat area (front and back).
    },
    camera: {
      // Single round camera turret, diameter 10.93 mm; NOT a rounded square.
      // Apple back view: centre 12.28 from the left edge and 12.28 from the top edge.
      // Mirrored to the front frame: x = 75.72 - 12.28 = 63.44.
      shape: 'round',
      x0: 57.975, // bounding square of the circle, x = 63.44 - 5.465
      y0: 6.815, // y = 12.28 - 5.465
      w: 10.93,
      h: 10.93,
      cornerRadius: 5.465, // = w/2 (circle)
      protrusion: 1.56, // rear camera turret height above the back glass (exact); Apple keepout cone is 1.66 above the housing
      center: { x: 63.44, y: 12.28 },
      flash: { x: 63.44, y: 26.29, diameter: 4.0 }, // outside the camera ring, on the back glass
      mic: { x: 63.44, y: 21.18, diameter: 1.5 }, // between camera and flash
    },
    buttons: [
      // Left side (x = 0): ring/silent switch starts 20.58 from the top (length ~5.6), volume centres 36.09 / 49.20 from the top (half length 5.46).
      { name: 'ring-silent', side: 'left', y0: 20.58, y1: 26.19, zCenter: 4.16, zSize: 2.01, protrusion: 0.43 },
      { name: 'volume-up', side: 'left', y0: 30.63, y1: 41.55, zCenter: 4.16, zSize: 2.78, protrusion: 0.38 },
      { name: 'volume-down', side: 'left', y0: 43.74, y1: 54.66, zCenter: 4.16, zSize: 2.78, protrusion: 0.38 },
      // Right side (x = width): side button centre 42.65 from the top, half length 8.55.
      { name: 'side-power', side: 'right', y0: 34.1, y1: 51.2, zCenter: 4.16, zSize: 2.78, protrusion: 0.38 },
    ],
    bottom: [
      // Apple connector keepout 13.65 x 6.85, R 3.40, body centre x 37.86.
      // Drawing also shows a 3.75 mm dimension next to the 4.16 mid-plane: the port may sit ~0.4 mm off mid-plane; the 6.85 keepout covers that.
      { name: 'lightning', xCenter: 37.86, width: 13.65, zCenter: 4.16, height: 6.85, cornerRadius: 3.4 },
      // 12 ports dia 1.45: six on each side of the connector; x from the left edge (front view).
      // Left row 14.48 .. 27.21 (microphone side), right row 48.52 .. 61.24 (speaker). Screws (dia 1.50) at 31.47 and 44.26; small mic hole 33.59 / 42.14.
      { name: 'mic-left', x0: 13.7, x1: 28.0, zCenter: 4.16, height: 1.45 },
      { name: 'speaker', x0: 47.7, x1: 62.0, zCenter: 4.16, height: 1.45 },
    ],
    notes: [
      'Top edge: nothing to open (no holes, no buttons).',
      'Camera is a single round turret (not a module/rounded square); x0/y0/w/h give the bounding square of the circle.',
      'Front: do not cover notch sensors; Apple glass keepout ~35.96 mm wide at top centre (x ~ 19.9 .. 55.8), 5.15 mm deep.',
      'Apple: case thickness on the back max 5.0 mm for XR drawing; case must not touch the glass.',
      'SIM tray is on the right side, centre 104.23 from the top edge (flush); can stay covered.',
      'Plan corner radius and side edgeRadius are approx; button y-ranges derived from centre +- half length (volume 5.46, side 8.55).',
      'Bottom grille x ranges are approx extensions of the port rows; simplest safe cutout: one slot x 13 .. 62.7 at zCenter 4.16.',
    ],
    confidence: {
      body: 'high (width/height/depth exact from Apple, matches dimensions.com); cornerRadius and edgeRadius approx',
      display: 'high',
      camera: 'high (position, diameter, height from Apple drawing)',
      buttons: 'medium-high (y from Apple centres/half-lengths; zSize read from labels 2.78/2.01; protrusion from labels 0.43/0.38)',
      bottom: 'high for lightning keepout and hole rows; z centre (4.16 vs 3.75) ambiguous',
    },
  },
};

export const PHONE_IDS = Object.keys(PHONES);
