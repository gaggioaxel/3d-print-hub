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
//
// What the case does at each feature is data too, so the geometry never looks at names:
//  - buttons: covered or cut out as the user picks, unless `alwaysOpen` says the control is always cut open:
//      alwaysOpen: 'switch'   a control that has to be flipped (ring/silent): cut switchMargin past it, clamped
//                             short of the next opening and inside the back face and the glass;
//      alwaysOpen: 'keepout'  Apple asks for a keepout free of case material: `keepout` gives its length along the
//                             side, height across the thickness, corner radius r and flareDeg (walls opening outward).
//    `label` is the name shown to people (default: name with spaces).
//  - bottom: `port: true` for the charging port (Apple's connector keepout, `opening` = the real port's x range);
//    the others are speaker/mic rows.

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
      { name: 'ring-silent', label: 'ring/silent switch', alwaysOpen: 'switch', side: 'left', y0: 20.52, y1: 26.22, zCenter: 3.69, zSize: 2.15, protrusion: 0.6 },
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
      { name: 'lightning', port: true, xCenter: 32.11, width: 13.65, zCenter: 3.69, height: 6.85, cornerRadius: 3.4,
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
      { name: 'ring-silent', label: 'ring/silent switch', alwaysOpen: 'switch', side: 'left', y0: 20.58, y1: 26.19, zCenter: 4.16, zSize: 2.01, protrusion: 0.43 },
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
      { name: 'lightning', port: true, xCenter: 37.86, width: 13.65, zCenter: 3.75, height: 6.85, cornerRadius: 3.4,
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

  'iphone-14-pro': {
    name: 'iPhone 14 Pro',
    sources: [
      'https://developer.apple.com/download/files/accessories/dimensional-drawings/iphone-14-pro.pdf (sheet 1 = PDF page 2, sheet 2 = page 3, drawing dated 2022-09-21)',
    ],
    body: {
      width: 71.45,
      height: 147.46,
      depth: 7.85,
      cornerRadius: 17.32, // corner extent along each edge, see outlineCorner (the corner is NOT a circular arc)
      sideProfile: 'flat', // flat stainless steel sides; dead flat from z 0.765 to 7.085 (Apple +-3.16 about the mid-plane)
      edgeRadius: 0.77, // legacy single-radius approximation (= where the side turns flat, as on the 12 mini); the real one is sectionProfile
    },
    // Plan outline of one corner, from Apple's "CORNER PROFILE (ALL FOUR CORNERS)" (detail A, sheet 1).
    // [u, v] = distance inward from the corner of the bounding box, along x and y. Apple labels
    // [0,17.32] [0.08,12.45] [1.00,7.68] [3.61,3.61] and their mirror images: the curve passes 3.61 mm from
    // the corner on the diagonal (a circle tangent at 17.32 would pass at 5.07). Detail A is drawn to scale:
    // the vector outline on the PDF passes all the labelled points within 0.03 mm, so the extra points
    // (no label: v 15.0, 10.0, 6.5, 5.0) were measured on it and averaged with their mirror image (the traced
    // curve is symmetric about the diagonal to 0.004 mm). They stop the interpolation sagging between the
    // widely spaced labels (17.32 -> 12.45 -> 7.68).
    outlineCorner: [
      [0, 17.32], [0.006, 15.0], [0.08, 12.45], [0.372, 10.0], [1.0, 7.68], [1.536, 6.5], [2.443, 5.0],
      [3.61, 3.61],
      [5.0, 2.443], [6.5, 1.536], [7.68, 1.0], [10.0, 0.372], [12.45, 0.08], [15.0, 0.006], [17.32, 0],
    ],
    // Section through the side wall, from Apple's "PROFILE (ALL SIDES)" (detail B, sheet 1).
    // [inset, z] = how far the surface lies inside the widest plane, and the height above the BACK face.
    // Apple tabulates it about the mid-plane: z +-2.73 / +-3.16 (inset 0), +-3.57 (0.13), +-3.81 (0.48),
    // +-3.85 (0.91), so z here = 3.925 + Apple's value (7.85 / 2). As on the 12 mini, Apple's table stops
    // 0.075 short of the faces: the faces are flat from 1.05 inward ("1.05 ALL AROUND: EXTERIOR OF HOUSING TO
    // START OF FLAT AREA ON TOP SIDE OF PRODUCT", the same 1.05 as the cover-glass inset). Apple calls that
    // out for the front; the back is taken the same (the table is the same for both faces).
    sectionProfile: {
      widestZ: 3.925, // widest on the mid-plane: flat sides, symmetric front to back
      points: [
        [1.05, 0], [0.91, 0.075], [0.48, 0.115], [0.13, 0.355], [0, 0.765],
        [0, 1.195], [0, 6.655],
        [0, 7.085], [0.13, 7.495], [0.48, 7.735], [0.91, 7.775], [1.05, 7.85],
      ],
    },
    magsafe: true, // Apple note 8: case thickness on the back 2.1 mm max
    display: {
      inset: 1.05, // cover glass 69.35 x 145.36 -> 1.05 mm from the outer edge on all four sides (exact)
      activeAreaInset: 3.19, // "3.19 ALL AROUND: EXTERIOR OF HOUSING TO DISPLAY ACTIVE AREA" (65.08 x 141.09)
    },
    // Front keep-out zones on the glass plane (z = depth), opening upward at coneDeg (detail E, sheet 2).
    frontKeepouts: [
      // Receiver / front mic slot at the top edge of the glass: 14.40 wide, y 1.00 .. 1.75, straight up (0 deg).
      { xCenter: 35.73, yCenter: 1.375, w: 14.4, h: 0.75, r: 0.375, coneDeg: 0 },
      // Front camera and forward facing sensors (Dynamic Island): stadium 19.74 x 5.12 centred 8.10 from the top, 94 deg.
      { xCenter: 35.73, yCenter: 8.1, w: 19.74, h: 5.12, r: 2.56, coneDeg: 94 },
      // Ambient light sensor: stadium of two dia 4.33 circles, x 30.74 .. 40.89, y 12.57, 120 deg.
      { xCenter: 35.815, yCenter: 12.57, w: 10.15, h: 4.33, r: 2.165, coneDeg: 120 },
      // Proximity sensor: a slanted stadium (R 2.40 at (28.15, 17.46) to R 3.02 at (30.74, 14.70)), 90 deg.
      // Stored as its bounding stadium (x 25.75 .. 33.76, y 11.68 .. 19.86): larger, never smaller.
      { xCenter: 29.755, yCenter: 15.77, w: 8.01, h: 8.18, r: 2.4, coneDeg: 90 },
    ],
    camera: {
      // Raised plateau with three lenses, flash, rear mic and LiDAR (detail D, sheet 1).
      // Apple back-view coords: plateau x 2.19 .. 44.12, y 2.19 .. 45.61 at the back glass (the top face is
      // 4.79 .. 41.52 / 4.79 .. 43.01). Mirrored to the front frame: x0 = 71.45 - 44.12.
      x0: 27.33,
      y0: 2.19,
      w: 41.93,
      h: 43.42,
      // Not dimensioned and not a circular arc: on the (to scale) vector outline the corner runs 16.49 mm along
      // each edge and crosses the diagonal at (3.61, 3.61) from the corner (a circle of R 16.49 would cross at 4.83).
      // 12.3 is the largest rounded-rectangle radius that still contains that curve (it touches it on the diagonal).
      cornerRadius: 12.3,
      protrusion: 1.85, // "BACK GLASS TO CAMERA PLATEAU" (exact)
      lensProtrusion: 4.18, // "BACK GLASS TO REAR CAMERA GLASS" (exact)
      lenses: [
        { x: 57.17, y: 14.28, diameter: 15.61 }, // rear camera 1, back view (14.28, 14.28)
        { x: 57.17, y: 33.52, diameter: 15.61 }, // rear camera 2, back view (14.28, 33.52)
        { x: 39.33, y: 23.9, diameter: 15.61 }, // rear camera 3, back view (32.12, 23.90)
      ],
      flash: { x: 39.33, y: 10.32, diameter: 6.9 }, // back view (32.12, 10.32)
      mic: { x: 33.54, y: 33.98, diameter: 1.15 }, // back view (37.91, 33.98)
    },
    buttons: [
      // Left side (x = 0). Apple gives centres from the top and half-lengths (2X 2.96 switch, 4X 5.90 volume);
      // across the thickness the switch pocket is 2.35 tall centred 3.85 from the back, the buttons 3.26 tall
      // centred 3.92 from the back. Protrusion from the front view labels (0.60 switch, 0.45 buttons).
      { name: 'ring-silent', label: 'ring/silent switch', alwaysOpen: 'switch', side: 'left', y0: 28.18, y1: 34.1, zCenter: 3.85, zSize: 2.35, protrusion: 0.6 },
      { name: 'volume-up', side: 'left', y0: 38.69, y1: 50.49, zCenter: 3.92, zSize: 3.26, protrusion: 0.45 },
      { name: 'volume-down', side: 'left', y0: 52.89, y1: 64.69, zCenter: 3.92, zSize: 3.26, protrusion: 0.45 },
      // SIM tray (left side, centre 86.24 from the top, half-length 7.97) is flush, not a control: not opened.
      // Right side (x = width): side button centre 55.54 from the top, half-length 9.15, 3.26 tall at 3.92.
      { name: 'side-power', side: 'right', y0: 46.39, y1: 64.69, zCenter: 3.92, zSize: 3.26, protrusion: 0.45 },
    ],
    bottom: [
      // Apple "recommended connector keepout" (detail C): stadium 12.59 wide x 6.85 tall, R 3.34, centred on the
      // body (x 35.73) 3.85 above the back face. Port opening x 31.35 .. 40.11, 3.01 tall; screws dia 1.50 at
      // 29.33 and 42.12. 8 holes dia 1.53: three on the left (microphone 1, labelled 19.11 .. 25.15) and five on
      // the right (speaker + microphone 2, labelled 46.31 .. 56.86), evenly spaced. The bottom view is not drawn
      // to scale (both rows are drawn with the same pitch), so the unlabelled centres are interpolated.
      { name: 'lightning', port: true, xCenter: 35.73, width: 12.59, zCenter: 3.85, height: 6.85, cornerRadius: 3.34,
        opening: [31.35, 40.11], openingHeight: 3.01, screws: [29.33, 42.12], screwDia: 1.5, nearestHoles: [25.15, 46.31], holeDia: 1.53 },
      { name: 'mic-left', x0: 18.1, x1: 26.2, zCenter: 3.85, height: 1.53, holes: [19.11, 22.13, 25.15], holeDia: 1.53 },
      { name: 'speaker', x0: 45.3, x1: 57.9, zCenter: 3.85, height: 1.53, holes: [46.31, 48.95, 51.59, 54.22, 56.86], holeDia: 1.53 },
    ],
    notes: [
      'Top edge: nothing to open (no holes, no buttons).',
      'Front: the receiver / front mic slot (14.40 x 0.75) sits right at the top edge of the glass, under the lip: with sensorRelief the hook is cut away there. Dynamic Island, ambient light and proximity keep-outs lie well inside the screen.',
      'Apple: case thickness on the back max 2.1 mm (MagSafe); no magnets on the back except MagSafe; no metal contact; case must not touch the glass.',
      'The camera stands 4.18 mm proud of the back glass (plateau 1.85): protectCamera makes the whole back about 4.3 mm thick, well beyond the 2.1 mm MagSafe limit. Apple also gives keep-out cones above the camera glass (rear camera 1: 38.23 deg, 2: 88.90 deg, 3: 127.74 deg, flash 112 / 157 deg, LiDAR 62.08 deg) that a back raised above the lenses enters near the plateau: these cones are not modelled.',
      'The SIM tray is on the LEFT side (centre 86.24 from the top), flush, can stay covered.',
      'The plan corner and the side section come from Apple\'s own tables (outlineCorner, sectionProfile): neither is a circular arc. Camera plateau corner radius: measured on the vector outline (Apple gives none). Proximity keep-out stored as its bounding stadium.',
    ],
    confidence: {
      body: 'high: width/height/depth, the plan corner outline and the side section are all tabulated by Apple',
      display: 'high',
      camera: 'high for plateau, protrusions, lenses, flash, mic; cornerRadius measured on the to-scale vector outline',
      buttons: 'high (centres, half-lengths, heights across the thickness and protrusion are all labelled)',
      bottom: 'high for the connector keepout, opening and the labelled holes; the unlabelled hole centres are interpolated',
    },
  },

  'iphone-17-pro-max': {
    name: 'iPhone 17 Pro Max',
    sources: [
      'https://developer.apple.com/download/files/accessories/dimensional-drawings/iphone-17-pro-max.pdf (sheet 1 = PDF page 2, Camera Control = page 3, keep-out cones = page 4, drawing dated 2025-09-09)',
    ],
    body: {
      width: 77.98,
      height: 163.43,
      depth: 8.75,
      cornerRadius: 19.43, // corner extent along each edge, see outlineCorner (the corner is NOT a circular arc)
      sideProfile: 'flat', // aluminium unibody; flat band on the side, rounder towards the back than towards the front
      edgeRadius: 0.75, // legacy single-radius approximation; the real one is sectionProfile
    },
    // Plan outline of one corner, from Apple's "CORNER PROFILE (ALL FOUR CORNERS)" (detail A, sheet 1).
    // [u, v] = distance inward from the corner of the bounding box. Apple labels [0,19.43] [0.04,13.90]
    // [0.92,8.46] [3.80,3.80] and their mirror images (a circle tangent at 19.43 would cross the diagonal at
    // 5.69). Detail A is drawn to scale: the vector outline on the PDF passes every labelled point within
    // 0.01 mm, so the unlabelled points (v 16.0, 12.0, 10.0, 6.5, 5.0) were measured on it and averaged with
    // their mirror image (the traced curve is symmetric about the diagonal to 0.005 mm).
    outlineCorner: [
      [0, 19.43], [0.005, 16.0], [0.04, 13.9], [0.17, 12.0], [0.497, 10.0], [0.92, 8.46], [1.79, 6.5], [2.77, 5.0],
      [3.8, 3.8],
      [5.0, 2.77], [6.5, 1.79], [8.46, 0.92], [10.0, 0.497], [12.0, 0.17], [13.9, 0.04], [16.0, 0.005], [19.43, 0],
    ],
    // Section through the side wall, from Apple's "PROFILE (ALL SIDES)" (detail B, sheet 1).
    // [inset, z] = how far the surface lies inside the widest plane, and the height above the BACK face.
    // Apple tabulates it about the mid-plane (faces at -4.38 / +4.38 against a product thickness of 8.75), so
    // z here = 4.375 + Apple's value, the two face points clamped to 0 and 8.75. NOT symmetric: the back
    // rounds off over 3.79 mm (labelled [0, -1.44] [0.17, -2.86] [0.97, -4.01] [2.35, -4.35] [3.79, -4.38]),
    // the front over 2.61 ([0.01, 1.50] [0.15, 2.99] [0.90, 4.24] [1.20, 4.29] [2.61, 4.38]; 2.61 is also
    // Apple's "EXTERIOR OF HOUSING TO START OF FLAT AREA ON TOP SIDE"). The section is drawn to scale: the
    // unlabelled points were measured on its vector outline (it passes all labelled points within 0.01 mm).
    // The side is dead flat from Apple z -1.44 to about +0.95.
    sectionProfile: {
      widestZ: 4.375, // mid-plane, inside the flat band; the buttons and ports are centred on it ("4X 4.375")
      points: [
        [3.79, 0], [2.35, 0.025], [1.481, 0.154], [0.97, 0.365], [0.56, 0.715], [0.319, 1.101], [0.17, 1.515],
        [0.081, 2.021], [0.034, 2.574],
        [0, 2.935], [0, 5.325],
        [0.01, 5.875], [0.04, 6.548], [0.079, 6.949], [0.15, 7.365], [0.253, 7.725], [0.405, 8.059], [0.644, 8.39],
        [0.9, 8.615], [1.2, 8.665], [1.752, 8.738], [2.61, 8.75],
      ],
    },
    magsafe: true, // Apple note 8: case thickness on the back 2.1 mm max
    display: {
      inset: 1.2, // cover glass 75.58 x 161.03 -> 1.20 mm from the outer edge on all four sides (exact)
      activeAreaInset: 2.56, // "2.56 ALL AROUND: EXTERIOR OF HOUSING TO DISPLAY ACTIVE AREA" (72.86 x 158.31)
    },
    // Front keep-out zones on the glass plane (z = depth), opening upward at coneDeg (detail M, sheet 3; the
    // positions were checked on the to-scale vector outline). Apple draws the cone sides at 38 deg (camera) and
    // 30 deg (sensor) from the glass, i.e. full cones of 104 and 120 deg; their bases sit 0.60 / 0.97 above the
    // glass, here they start at the glass (larger, never smaller).
    frontKeepouts: [
      // Receiver / front mic slot at the top edge of the glass: 28.85 wide, 1.15 .. 1.60 from the top, straight up.
      { xCenter: 38.99, yCenter: 1.375, w: 28.85, h: 0.45, r: 0.225, coneDeg: 0 },
      // Front camera and forward facing sensors (Dynamic Island): stadium 19.74 x 5.12, R 2.55, centred 7.91 from the top.
      { xCenter: 39.0, yCenter: 7.91, w: 19.74, h: 5.12, r: 2.55, coneDeg: 104 },
      // Ambient light sensor: stadium 5.55 x 1.40, R 0.70, centred at (24.93, 10.76).
      { xCenter: 24.93, yCenter: 10.76, w: 5.55, h: 1.4, r: 0.7, coneDeg: 120 },
    ],
    // Camera plateau: unlike the earlier Pro models it spans the whole width. In the top band of the back the
    // phone is simply 2.55 mm thicker ("BACK PLATE TO CAMERA PLATEAU"): the side band and the back rounding
    // carry on 2.55 mm further back. On the vector outline the plateau (with the fillet at its foot) ends 47.97
    // from the top; `bottom` is that, rounded up.
    plateau: { height: 2.55, bottom: 48.0 },
    camera: {
      // The dark glass window on the plateau that holds the lenses, flash, mic and LiDAR (detail D, sheet 1):
      // measured on the vector outline, x 5.02 .. 72.95 and y 5.02 .. 42.95 (symmetric across the width).
      // Its corners run 14.40 mm along each edge and cross the diagonal 2.79 mm from the corner: 9.5 is the
      // largest rounded-rectangle radius that still contains them.
      x0: 5.02,
      y0: 5.02,
      w: 67.94,
      h: 37.93,
      cornerRadius: 9.5,
      protrusion: 2.55, // "BACK PLATE TO CAMERA PLATEAU" (exact)
      lensProtrusion: 4.43, // + 1.88 "CAMERA PLATEAU TO REAR CAMERA GLASS" (exact)
      // Apple gives the back view from the left edge as seen from the back: x_front = 77.98 - x_back.
      lenses: [
        { x: 63.61, y: 14.37, diameter: 16.2 }, // rear camera 1, back view (14.37, 14.37)
        { x: 63.61, y: 33.61, diameter: 16.2 }, // rear camera 2, back view (14.37, 33.61)
        { x: 45.62, y: 23.99, diameter: 16.2 }, // rear camera 3, back view (32.36, 23.99)
      ],
      flash: { x: 13.82, y: 13.82, diameter: 6.8 }, // back view (64.16, 13.82)
      mic: { x: 13.82, y: 23.99, diameter: 1.15 }, // back view (64.16, 23.99)
      sensor: { x: 13.82, y: 34.16, diameter: 6.65 }, // LiDAR, back view (64.16, 34.16)
    },
    buttons: [
      // Left side (x = 0): centres from the top with half-lengths (2X 3.45 Action button, 4X 5.60 volume), 2.66
      // tall across the thickness, centred on the mid-plane ("4X 4.375"); all stand 0.45 proud of the side.
      { name: 'action', side: 'left', y0: 30.83, y1: 37.73, zCenter: 4.375, zSize: 2.66, protrusion: 0.45 },
      { name: 'volume-up', side: 'left', y0: 42.83, y1: 54.03, zCenter: 4.375, zSize: 2.66, protrusion: 0.45 },
      { name: 'volume-down', side: 'left', y0: 57.03, y1: 68.23, zCenter: 4.375, zSize: 2.66, protrusion: 0.45 },
      // SIM tray (left side, centre 127.60 from the top, half-length 8.05) is flush, not a control: not opened.
      // Right side (x = width): side button centre 55.53 from the top, half-length 8.85, 2.66 tall.
      { name: 'side-power', side: 'right', y0: 46.68, y1: 64.38, zCenter: 4.375, zSize: 2.66, protrusion: 0.45 },
      // Camera Control: centre 111.82, half-length 8.55, 3.13 tall, flush with the side (0.00). It is a touch and
      // pressure sensor: Apple asks for a "typical keepout" free of case material, 25.00 x 8.40 (2X 4.20) R 2.20
      // measured at the surface, its walls opening outward at 55 deg all around (sheet 2): always cut open.
      { name: 'camera-control', label: 'Camera Control', alwaysOpen: 'keepout', side: 'right', y0: 103.27, y1: 120.37, zCenter: 4.375, zSize: 3.13, protrusion: 0,
        keepout: { length: 25.0, height: 8.4, r: 2.2, flareDeg: 55 } },
    ],
    bottom: [
      // USB-C, Apple "recommended connector keepout" (detail C): stadium 12.45 wide x 6.60 tall, R 3.25, centred at
      // x 38.99 on the mid-plane. Port opening 9.00 wide, 3.12 tall; screws dia 1.50 at 32.06 and 45.91.
      { name: 'usb-c', port: true, xCenter: 38.99, width: 12.45, zCenter: 4.375, height: 6.6, cornerRadius: 3.25,
        opening: [34.49, 43.49], openingHeight: 3.12, screws: [32.06, 45.91], screwDia: 1.5, nearestHoles: [26.67, 51.3], holeDia: 1.53 },
      // 12 ports dia 1.53, all labelled. Left row: 5 speaker ports + bottom mic 2; right row: bottom mic 1 and the rest.
      { name: 'speaker', x0: 14.4, x1: 27.7, zCenter: 4.375, height: 1.53, holes: [15.41, 17.65, 19.91, 22.16, 24.42, 26.67], holeDia: 1.53 },
      { name: 'mic-right', x0: 50.3, x1: 63.6, zCenter: 4.375, height: 1.53, holes: [51.3, 53.56, 55.81, 58.07, 60.32, 62.57], holeDia: 1.53 },
    ],
    notes: [
      'Top edge: nothing to open (no holes, no buttons).',
      'Camera plateau across the whole width (2.55 mm, lens glass 4.43 mm above the back glass): the case has a matching pocket on the inside of the back and an opening for the camera window on the plateau. protectCamera makes the back about 4.5 mm thick, beyond the 2.1 mm MagSafe limit; with protectCamera off the plateau stands proud of a thin back and the case is open over it.',
      'Camera Control (right side) is always cut open to Apple\'s typical keepout, 25.00 x 8.40 mm with its sides opening at 55 deg; across the thickness the opening stops 0.4 mm short of the back face and the glass so the back and the lip run on unbroken.',
      'The Action button replaces the ring/silent switch: it is covered like the volume buttons (or cut out).',
      'Apple: case thickness on the back max 2.1 mm (MagSafe); no magnets on the back except MagSafe; no metal contact; case must not touch the glass. Rear camera / flash / LiDAR keep-out cones above the camera glass are not modelled.',
      'The SIM tray is on the LEFT side (centre 127.60 from the top), flush, can stay covered.',
      'The plan corner and the side section come from Apple\'s own tables plus points measured on the to-scale drawing: neither is a circular arc and the section is not symmetric.',
    ],
    confidence: {
      body: 'high: width/height/depth, the plan corner outline and the side section are all tabulated by Apple (extra points measured on the to-scale outline)',
      display: 'high',
      camera: 'high for protrusions, lenses, flash, mic, LiDAR; window and plateau extent measured on the to-scale vector outline (Apple gives no dimension)',
      buttons: 'high (centres, half-lengths, heights across the thickness and protrusion are all labelled; Camera Control keepout from sheet 2)',
      bottom: 'high (connector keepout, opening, screws and all 12 hole centres are labelled)',
    },
  },
};

export const PHONE_IDS = Object.keys(PHONES);

// The charging port entry of `bottom` (Lightning or USB-C).
export const isPort = (b) => !!b.port;
// Side controls that are always cut open, also with button covers (see `alwaysOpen` above).
export const isAlwaysOpen = (b) => !!b.alwaysOpen;
// Name of a feature as shown to people.
export const featureLabel = (b) => b.label ?? b.name.replace(/-/g, ' ');

// Data checks, so a mistake in a new entry fails loudly instead of building a wrong case.
for (const [id, ph] of Object.entries(PHONES)) {
  for (const b of ph.buttons) {
    if (b.alwaysOpen && !['switch', 'keepout'].includes(b.alwaysOpen)) throw new Error(`${id} ${b.name}: unknown alwaysOpen '${b.alwaysOpen}'`);
    if ((b.alwaysOpen === 'keepout') !== !!b.keepout) throw new Error(`${id} ${b.name}: alwaysOpen 'keepout' and keepout data go together`);
  }
  if (ph.bottom.filter(isPort).length > 1) throw new Error(`${id}: more than one port`);
}
