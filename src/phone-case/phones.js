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
      cornerRadius: 13.03, // corner extent along each edge, see outlineCorner (the corner is NOT a circular arc)
      sideProfile: 'flat', // flat aluminium sides; flat band is 5.0 mm tall (z 2.50 .. 2.50 about mid-plane)
      edgeRadius: 1.2, // legacy single-radius approximation of the side section; the real one is sectionProfile
    },
    // Plan outline of one corner, exactly as tabulated in Apple's "CORNER PROFILE (ALL FOUR CORNERS)"
    // (detail A). [u, v] = distance inward from the corner of the bounding box, along x and y. The curve
    // runs from the side edge (u = 0, v = 13.03) to the top edge (u = 13.03, v = 0) and is NOT a circular
    // arc: a circle tangent at the same two points would pass 3.82 mm from the corner on the diagonal,
    // Apple's curve passes at 2.93 mm.
    outlineCorner: [
      [0, 13.03], [0.11, 9.42], [0.94, 5.92], [2.93, 2.93], [5.92, 0.94], [9.42, 0.11], [13.03, 0],
    ],
    // Section through the side wall, exactly as tabulated in Apple's "PROFILE (ALL SIDES)" (detail B).
    // [inset, z] = how far the surface lies inside the widest plane, and the height above the BACK face.
    // Apple tabulates it about the mid-plane (z +-2.50 .. +-3.62 against insets 0.00 .. 0.95), so
    // z here = 3.695 + Apple's value. The 1.15 at each face is Apple's "1.15 ALL AROUND: HOUSING SPLINE
    // TO START OF FLAT AREA" note. Between z 1.195 and 6.195 the side is dead flat: the 5.0 mm band.
    sectionProfile: {
      widestZ: 3.695, // widest on the mid-plane: flat sides, symmetric front to back
      points: [
        [1.15, 0], [0.95, 0.075], [0.51, 0.105], [0.15, 0.335], [0.01, 0.755],
        [0, 1.195], [0, 6.195],
        [0.01, 6.635], [0.15, 7.055], [0.51, 7.285], [0.95, 7.315], [1.15, 7.39],
      ],
    },
    magsafe: true, // Apple: case back thickness max 2.1 mm
    display: {
      inset: 1.05, // cover glass 62.11 x 129.40 -> 1.05 mm from the outer edge on all four sides (exact)
      activeAreaInset: 3.27, // visible active area is 3.27 mm from the housing edge all around
    },
    // Front sensor / receiver keep-out zones on the glass plane (z = depth), opening upward at coneDeg.
    frontKeepouts: [
      { xCenter: 32.11, yCenter: 5.32, w: 33.36, h: 5.7, r: 2.85, coneDeg: 120 },
      { xCenter: 32.74, yCenter: 3.2, w: 5.31, h: 4.81, r: 1.77, coneDeg: 130 },
    ],
    camera: {
      // Raised plateau (rounded square-ish, 29.09 w x 32.28 h) with two lenses, flash and mic.
      // Apple back-view coords (from the left edge when looking at the back): plateau x 1.67 .. 30.76, y 1.67 .. 33.95.
      // Mirrored to the front frame: x0 = 64.21 - 30.76.
      x0: 33.45,
      y0: 1.67,
      w: 29.09,
      h: 32.28,
      cornerRadius: 8.8, // not dimensioned: the plateau's vector outline (sheet 1, detail D) passes 2.60 mm from its corner on the diagonal, i.e. R 8.87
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
      // Bottom view x list (sheet 2): 17.78 21.49 (bottom mic 1 holes) | 25.71 screw | 27.89 .. 36.33 port opening |
      // 38.50 screw | 42.73 .. 50.94 (4 speaker holes). Screws dia 1.50, holes dia 1.45 (detail C shows the screws
      // as the two crossed circles either side of the port, inside the keepout).
      { name: 'lightning', xCenter: 32.11, width: 13.65, zCenter: 3.69, height: 6.85, cornerRadius: 3.4,
        opening: [27.89, 36.33], openingHeight: 2.7, screws: [25.71, 38.5], screwDia: 1.5, nearestHoles: [21.49, 42.73], holeDia: 1.45 },
      // holes: centres of the round holes (dia 1.45) from the bottom-view x list; x0/x1 = old slot extent (with the screw).
      { name: 'mic-left', x0: 16.9, x1: 28.8, zCenter: 3.69, height: 1.45, holes: [17.78, 21.49], holeDia: 1.45 },
      { name: 'speaker', x0: 35.6, x1: 51.7, zCenter: 3.69, height: 1.45, holes: [42.73, 45.47, 48.2, 50.94], holeDia: 1.45 },
    ],
    notes: [
      'Top edge: nothing to open (no holes, no buttons).',
      'Front: do not cover the notch area (front camera, receiver, sensors): glass keepout 33.36 x ~5.3 mm at top centre, x 15.4 .. 48.8.',
      'Apple: case thickness on the back max 2.1 mm for MagSafe; no magnets on the back except MagSafe; case must not touch the glass.',
      'The SIM tray of the 12 mini is on the LEFT side (centre 96.67 from top), flush, can stay covered.',
      'The plan corner and the side section come from Apple\'s own tables (outlineCorner, sectionProfile): neither is a circular arc. Camera plateau corner radius and the zSize of the ring/silent switch are still approx. Button zSize: interpreted from the labels 2X 2.76 / 2.15.',
      'Button y ranges derived from centre +- half length on Apple drawing: volume half-length 5.65, silent switch 2.85, side button 8.90.',
      'Bottom grille x ranges are approximate; simplest safe cutout: one slot x 16.5 .. 52.0 at zCenter 3.69.',
    ],
    confidence: {
      body: 'high: width/height/depth, the plan corner outline and the side section are all tabulated by Apple',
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
      cornerRadius: 16.46, // corner extent along each edge, see outlineCorner (the corner is NOT a circular arc)
      sideProfile: 'rounded', // curved aluminium band; there is no flat part, the side is widest on a single line
      edgeRadius: 3.5, // legacy single-radius approximation of the side section; the real one is sectionProfile
    },
    // Plan outline of one corner, from Apple's "PROFILE (ALL FOUR CORNERS)" table (detail A).
    // [u, v] = distance inward from the corner of the bounding box, along x and y. Symmetric about the
    // diagonal, passing at 3.51 mm from the bounding-box corner (5.88 on the drawing is the receiver axis,
    // not a corner point).
    // Apple labels only [0,16.46] [0,14.07] [0.66,8.40] [3.51,3.51] (and mirror; at 14.07 the traced inset
    // is 0.002, unlabelled on the drawing, taken as 0). Those few points leave
    // room for any interpolation to sag up to ~0.1 mm inside the real curve, which would eat a third of
    // the clearance at the corners. The extra points (no label) were measured on the vector outline of the
    // same drawing (PDF page 218, detail A; scale fixed by the labelled 3.51 diagonal; the traced curve
    // passes 0.653 at u 8.40 against Apple's 0.66 label and is symmetric to 0.004 mm), and averaged with
    // their mirror image so the corner stays symmetric about the diagonal.
    outlineCorner: [
      [0, 16.46], [0, 14.07], [0.045, 12.4], [0.227, 10.4], [0.66, 8.4], [1.387, 6.5], [2.265, 5.0],
      [3.51, 3.51],
      [5.0, 2.265], [6.5, 1.387], [8.4, 0.66], [10.4, 0.227], [12.4, 0.045], [14.07, 0], [16.46, 0],
    ],
    // Section through the side wall, from Apple's "PROFILE (ALL SIDES)" table (detail F).
    // [inset, z] = how far the surface lies inside the widest plane, and the height above the BACK face.
    // Symmetric front to back with widestZ = 4.16 (mid-plane). Apple's drawing datum sits 0.215 mm below
    // the mid-plane, so z from the back face = Apple z + 3.945 (bottom face at 0, top face at 8.32).
    // 4.58 is Apple's "HOUSING SPLINE TO START OF FLAT AREA", called out for both faces.
    sectionProfile: {
      widestZ: 4.16, // widest on the mid-plane: symmetric front to back
      points: [
        [4.58, 0], [2.19, 0.415], [1.4, 0.925], [0.25, 2.645],
        [0, 4.16],
        [0.25, 5.675], [1.4, 7.395], [2.19, 7.905], [4.58, 8.32],
      ],
    },
    display: {
      inset: 2.2, // cover glass 71.32 x 146.52 -> 2.20 mm from the outer edge on all sides (exact)
      activeAreaInset: 5.57, // active area 64.58 x 139.78, 5.57 sides ...
      // ... and 5.15 from the top to the active-area cutout; 4.58 housing spline to start of flat area (front and back).
    },
    // Front sensor / receiver keep-out zone on the glass plane (z = depth), opening upward at coneDeg.
    frontKeepouts: [
      { xCenter: 37.86, yCenter: 5.88, w: 34.96, h: 7.3, r: 3.65, coneDeg: 120 },
    ],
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
      flash: { x: 63.44, y: 26.29, diameter: 4.18, coneDeg: 108 }, // keepout diameter 4.18 on the back glass, 108 deg full cone
      mic: { x: 63.44, y: 21.18, diameter: 1.5 }, // between camera and flash
      // Additional rear openings outside the turret that must share the camera cutout.
      backOpenings: [
        { name: 'flash', x: 63.44, y: 26.29, diameter: 4.18, coneDeg: 108 },
        { name: 'mic', x: 63.44, y: 21.18, diameter: 1.5 },
      ],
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
      // Apple connector keepout 13.65 x 6.85, R 3.40, body centre x 37.86, zCenter 3.75 above back face (detail N).
      // 12 ports dia 1.45: six on each side of the connector; x from the left edge (front view).
      // Left row 14.48 .. 27.21 (microphone side), right row 48.52 .. 61.24 (speaker). Screws (dia 1.50) at 31.47 and 44.26;
      // 33.59 .. 42.14 is the port opening (2.80 tall, detail N), same layout as the 12 mini.
      { name: 'lightning', xCenter: 37.86, width: 13.65, zCenter: 3.75, height: 6.85, cornerRadius: 3.4,
        opening: [33.59, 42.14], openingHeight: 2.8, screws: [31.47, 44.26], screwDia: 1.5, nearestHoles: [27.21, 48.52], holeDia: 1.45 },
      // holes: six evenly spaced per row (Apple gives the first and last centre).
      { name: 'mic-left', x0: 13.7, x1: 28.0, zCenter: 4.16, height: 1.45, holes: [14.48, 17.03, 19.57, 22.12, 24.66, 27.21], holeDia: 1.45 },
      { name: 'speaker', x0: 47.7, x1: 62.0, zCenter: 4.16, height: 1.45, holes: [48.52, 51.06, 53.61, 56.15, 58.7, 61.24], holeDia: 1.45 },
    ],
    notes: [
      'Top edge: nothing to open (no holes, no buttons).',
      'Camera is a single round turret (not a module/rounded square); x0/y0/w/h give the bounding square of the circle. Rear flash (108 deg cone) and mic sit below it and share the back opening.',
      'Front: do not cover notch sensors; Apple glass keepout 34.96 x 7.30 mm centred at (37.86, 5.88) with 120 deg cone.',
      'Apple: case thickness on the back max 5.0 mm for XR drawing; case must not touch the glass.',
      'SIM tray is on the right side, centre 104.23 from the top edge (flush); can stay covered.',
      'The plan corner and the side section come from Apple\'s own tables (outlineCorner, sectionProfile): neither is a circular arc; both are symmetric (widest 4.16 mm above the back face). Button y-ranges derived from centre +- half length (volume 5.46, side 8.55).',
      'Bottom grille x ranges are approx extensions of the port rows (zCenter 4.16); Lightning keepout sits at zCenter 3.75 (detail N).',
    ],
    confidence: {
      body: 'high: width/height/depth, the plan corner outline and the side section are all tabulated by Apple',
      display: 'high',
      camera: 'high (position, diameter, height, flash keepout cone and rear mic from Apple drawing)',
      buttons: 'medium-high (y from Apple centres/half-lengths; zSize read from labels 2.78/2.01; protrusion from labels 0.43/0.38)',
      bottom: 'high for lightning keepout (zCenter 3.75 from detail N) and hole rows (zCenter 4.16)',
    },
  },
};

export const PHONE_IDS = Object.keys(PHONES);
