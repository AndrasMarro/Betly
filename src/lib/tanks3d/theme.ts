// Look of the tank diorama in one place: colours, materials, sizes and light. Change a value here and the
// arena is rebuilt with it the next time the game opens; nothing in the game logic reads this file.
//
// The idea: a high-quality wooden toy box in a quiet studio. The play field is a pale, satin birch board; around
// it runs a frame of chunky natural-wood building blocks (maple/beech, every block a slightly different tone) on a
// dark solid wooden tray. The tray stands on a dark walnut table that fades into the dark, so all attention is on
// the lit arena. Light is PBR: a warm key light with soft shadows plus a dim studio environment (RoomEnvironment),
// optional ambient occlusion and bloom (both off by default: the plain renderer is much lighter for integrated GPUs).

export const ARENA = {
  // ---------- around the diorama ----------
  /** Page/background colour behind everything (also the fog colour in the distance). */
  background: '#120b07',
  /** The studio table: walnut grain (light/dark tone), texture size in pixels, and the vignette: it starts `vignetteFrom` tiles
   *  beyond the tray and is completely dark `vignetteTo` tiles beyond it (the table ends there, background colour behind it). */
  table: { light: '#4c2f1b', dark: '#33200f', edge: '#4c2f1b', roughness: 0.5, grain: 0.95, texels: 1024, vignetteFrom: 0.5, vignetteTo: 8 },
  /** Soft dark contact shadow on the table around the tray: how far it spreads beyond it (tiles) and how dark (0..1). */
  contact: { spread: 1.5, strength: 0.7 },

  // ---------- sizes (in tiles; one tile = 40 arena pixels) ----------
  size: {
    trayHeight: 1.1, // how deep the tray under the field goes (the holes' shafts live inside it)
    trayOverhang: 0.24, // how far the tray sticks out beyond the frame blocks
    trayBevel: 0.12, // rounding of the tray's edges
  },

  // ---------- light ----------
  light: {
    /** Sky/ground fill: a little extra ambient on top of the studio environment. */
    sky: '#fff0d8', ground: '#3b2616', hemisphere: 0.1,
    /** Studio environment (RoomEnvironment) strength: reflections on paint and metal, soft fill everywhere. */
    envIntensity: 0.25,
    /** Key light (the only one with shadows): warm, from the front left, high up. */
    key: '#ffe2b8', keyIntensity: 1.2, keyPosition: [-9, 19, 11] as const,
    /** Cool fill from the right so shadow sides are not dead. */
    fill: '#a9c8ff', fillIntensity: 0.12, fillPosition: [11, 6, 5] as const,
    /** Warm back light from behind: draws bright edges on the far side of the frame and blocks. */
    back: '#ffb088', backIntensity: 0.4, backPosition: [3, 7, -15] as const,
    /** Overall brightness (tone mapping exposure, ACES filmic). */
    exposure: 1.0,
  },

  // ---------- shadows ----------
  shadow: {
    mapSize: 2048, // sharper = higher; 2048 is plenty for the arena and cheap on integrated GPUs
    bias: -0.0002, // against shadow acne on flat surfaces
    normalBias: 0.022, // against acne on rounded surfaces (blocks, frame)
  },

  // ---------- camera ----------
  /** How steeply the camera looks down (90 = straight down) and its lens. */
  cameraTilt: 55,
  cameraFov: 30,
};

/** The frame of natural-wood building blocks around the field: a tall inner row and a lower outer step, both of blocks
 *  1-2 tiles long with a hair of space between them; the corners are cut diagonally. Palettes: WOOD.frame.
 *  Kept lower than the solid blocks (BLOCK) so the near edge does not hide the bottom row of the field. */
export const FRAME = {
  width: 0.72, height: 0.95, heightVar: 0.06, // inner row: depth (towards the field), height above the field, random lower by up to this much
  stepWidth: 0.4, stepHeight: 0.5, // outer, lower row for depth
  bevel: 0.055, gap: 0.03, // rounded edge of every block and the gap between neighbours
  cornerCut: 0.34, // diagonal cut of the corner blocks, as a fraction of their width
  /** Tones the blocks are tinted with (picked at random per block): maple, beech, pale ash. */
  tones: ['#e9c48f', '#d7a669', '#f0d3a2'],
  seed: 7,
};

/** The camera in the lobby/selection: a very slow sideways breath (tiles, radians per second). 0 = completely still. */
export const IDLE_BREATH = { amount: 0.12, speed: 0.12 };

/** Holes in the floor: real shafts cut into the mat (stencil), with a bevelled wooden edge. Blocks and floor take their look from WOOD. */
export const HOLES = {
  radius: 0.4, // opening, in tiles
  depth: 0.72, // how deep the shaft goes under the mat
  rim: '#e7c590', rimRoughness: 0.45, // bevelled edge in light wood
  rimWidth: 0.085, rimHeight: 0.055, // how far it reaches over the opening's edge outwards, and how high it stands
  wallTop: '#7a5230', wallBottom: '#0c0705', // shaft wall: warm wood at the top fading to near black
  ground: '#070403', // bottom of the shaft
};

// ======================================================================================================
// WOOD: the floor boards, the frame, the tray and the solid wooden blocks (cannot be destroyed). The destructible
// blocks are cardboard boxes (CARTON below). All painted procedurally in tanks3d/materials.ts: colour, roughness and a normal map each.
// ======================================================================================================
export type WoodPalette = {
  /** the two tones the grain blends between, the lighter worn edge, and how strong the grain is (0..1) */
  light: string; dark: string; edge: string; grain: number; roughness: number;
};
export const WOOD = {
  // floor: warm satin maple boards one tile wide, staggered joints; the joints are barely there
  floorLight: '#ecd3a5', floorDark: '#e0bd86', seam: '#c29a5c',
  /** 0 = no visible grain, 1 = strong grain. */
  grain: 0.45,
  /** Width of the seams between boards in texture pixels, how much of the seam colour shows (0..1), how deep it is pressed in, shade beside it. */
  seamWidth: 1, seamMix: 0.1, seamDepth: 0.7, seamShade: 0.02,
  floorRoughness: 0.5,
  /** Texture pixels per tile of the floor. */
  floorTexel: 64,
  /** Depth of grain and seams (normal map strength). */
  relief: 0.5, floorNormal: 0.8,
  // solid blocks: smooth reddish cherry-like wood (clearly different from the yellow-brown cartons), clear bevels with bright edge light
  block: { light: '#b98760', dark: '#9d7050', edge: '#dcb88f', grain: 0.9, roughness: 0.48 } as WoodPalette,
  blockEdge: 0.5, blockNormal: 0.6,
  // the frame blocks: maple/beech; each instance is tinted with FRAME.tones
  frame: { light: '#e9c48f', dark: '#d6a569', edge: '#f6dcae', grain: 0.8, roughness: 0.5 } as WoodPalette,
  // the tray under the field: darker, richer wood
  tray: { light: '#7d5231', dark: '#5b3920', edge: '#9a6b42', grain: 0.9, roughness: 0.55 } as WoodPalette,
};

/** The solid wooden blocks ('#' in the game, cannot be destroyed): two stacked blocks with a groove between them, the upper one a
 *  little smaller and turned a hair, so the block looks hand-stacked. Footprint stays within one tile. Tanks are ~0.85 high. */
export const BLOCK = {
  size: 0.98, height: 1.3, // footprint (tiles, at most 1) and total height
  split: 0.52, // share of the height taken by the lower block
  gap: 0.03, // the groove between lower and upper block
  topInset: 0.04, // the upper block is this much narrower
  twist: 0.03, // the upper block is turned by this (radians)
  bevel: 0.05, // rounded edges
  shade: 0.04, // per block: darker by up to this (lightness), so rows of blocks do not look like one slab
};

/** The destructible blocks ('c' in the game): real cardboard boxes with a sharp little bevel, corrugated kraft paper, packing tape over
 *  the lid seam (tail runs down two sides) and a fold line near the top edge of every side. Painted in tanks3d/materials.ts (cartonMaps). */
export const CARTON = {
  width: 0.94, height: 1.2, bevel: 0.03, // footprint (tiles, at most 1) and height: clearly taller than a tank
  /** Kraft paper: two tones the fibre noise blends between, the lighter paper edge at the bevels and the dark fold lines/print. */
  light: '#c8945a', dark: '#b98348', edge: '#dcb07a', crease: '#8c5f34', ink: '#6e4b28',
  /** Corrugation: colour modulation (0..1), flute width in texture pixels, and relief of the flutes and the paper fibres (normal map). */
  flute: 0.07, fluteWidth: 12, fluteRelief: 1.1, fibreRelief: 0.5,
  roughness: 0.9, normal: 0.9,
  /** Packing tape: colour, edge line, shine (low roughness), width as a share of the lid, length of the tail down the sides as a share of the side height. */
  tape: '#dcbd8e', tapeEdge: '#b08a56', tapeRoughness: 0.3, tapeWidth: 0.24, tapeTail: 0.17,
  /** Fold line (lid flap) distance from the top edge of a side, as a share of the side's height. */
  creaseAt: 0.075,
  /** Variation per box: random turn (radians), lightness spread, height spread (share). */
  yaw: 0.05, tint: 0.07, heightVar: 0.04,
  /** Pieces and scraps of a burst box. */
  chunks: ['#c8945a', '#b98348', '#d6a56b', '#a87440', '#dcb07a'],
};

/** Shots and explosions: kept to a few crisp elements (cheap on weak GPUs). Lower `amount` for even less. */
export const FX = {
  explosion: 1.2, amount: 1, shockwave: true,
  /** The flat shock wave ring: reach in tiles for a big and a small blast, and its peak brightness (0..1). */
  wave: { big: 1.9, small: 1.0, opacity: 0.32 },
  /** Particle pool sizes (glow = additive fire/sparks/flashes, smoke = normal blended puffs and dots). The oldest is reused when full. */
  pools: { glow: 500, smoke: 300 },
  /** One blast: size (tiles) of the short bright flash, small fire puffs, sparks, smoke clouds, flying dots, thrown 3D pieces.
   *  `big` = a tank or mine, `small` = a carton bursting. */
  blast: {
    big: { flash: 1.0, fire: 3, sparks: 10, smoke: 6, dots: 4, chunks: 8 },
    small: { flash: 0.55, fire: 0, sparks: 5, smoke: 3, dots: 2, chunks: 6 },
  },
  /** Height of the smoke clouds' rise (1 = default). */
  column: 1.1,
  /** Muzzle: size of the one small flash and number of smoke puffs. */
  muzzle: { flash: 0.42, smoke: 2 },
  /** A shell bouncing: size of the flash and number of sparks. */
  bounce: { flash: 0.5, sparks: 4 },
  /** Rockets only: one tiny smoke dot every `gap` seconds (shells leave no trail). */
  rocketPuff: { gap: 0.14, size: 0.12 },
  /** 3D pieces thrown out by explosions (pool size, size in tiles, colours = carton scraps). */
  chunks: { pool: 48, size: 0.17, colors: CARTON.chunks },
};

/** The shells: a toy grenade (brass body, dark band, pointed nose) and the rocket (red with white band and nose); sizes in tiles, roughly
 *  x2 the old pill so they read at a glance. They cast their own shadow on the floor. */
export const SHELL = {
  radius: 0.1, length: 0.34, body: '#e8b23c', band: '#3a2a1c', nose: '#f6d27a',
  rocketRadius: 0.088, rocketLength: 0.5, rocketBody: '#d8342b', rocketBand: '#ffffff', rocketNose: '#ffffff',
  roughness: 0.35, metalness: 0.2, glow: '#5a3500', // a little self light so they stay bright in shade
};

/** Tread prints on the floor: seconds until gone, darkness (0..1) and its tint per colour channel (more blue
 *  taken away than red = a warm brown print). Gentle: a slightly darkened trace that fades slowly. */
export const TRACKS = { fade: 22, strength: 0.2, tint: [0.7, 1, 1.4] as const };

/** Post processing (three's EffectComposer): optional ambient occlusion and bloom. With both off (the default) no composer is built at all
 *  and the scene is drawn straight to the canvas with hardware anti-aliasing, which is the cheapest path; the tank pictures in the enemy
 *  list never use it either. */
export const POST = {
  enabled: true, ao: false, bloom: false,
  /** Highest pixel ratio of the canvas (1.5 saves a lot of fill rate on 2x screens). */
  pixelRatio: 1.5,
  /** Ambient occlusion: render size (1 = full, 0.5 = half), reach in tiles, how much it darkens (1 = as computed), samples. */
  aoScale: 0.5, aoRadius: 0.55, aoIntensity: 0.9, aoSamples: 12,
  /** Phones and tablets skip the occlusion pass (costly on mobile GPUs); the soft decals under tanks stay. */
  aoOffOnTouch: true,
  /** Bloom: strength, radius, threshold (linear brightness above which things glow; the lit floor stays below it). */
  bloomStrength: 0.25, bloomRadius: 0.4, bloomThreshold: 1.05,
  /** Additive particles (fire, sparks) are multiplied by this so they climb above the threshold; only applied while bloom runs. */
  glowGain: 1.25,
};

// ======================================================================================================
// TANKS: shape, size, materials and the paint of every tank. One tile = 1 unit; the game's hit circle is
// 0.75 units across, so with `scale` above ~1.1 a tank's nose starts to touch blocks it drives into.
// ======================================================================================================
export const TANK = {
  /** Overall size of every tank (1 = the measures below). */
  scale: 1.1,
  // ---------- running gear (left and right) ----------
  trackLength: 0.98, trackWidth: 0.21, trackHeight: 0.25, trackGap: 0.64, // trackGap = distance between the two track centres
  wheelRadius: 0.075, wheels: 4,
  // ---------- hull ----------
  hullLength: 0.94, hullWidth: 0.66, hullTop: 0.42, // hullTop = height of the deck
  // ---------- turret (turns around its own centre, which is the tank's centre) ----------
  turretRadius: 0.28, turretHeight: 0.3, turretFaces: 8, // faces: 8 = octagonal with bevelled sides
  // ---------- gun ----------
  barrelLength: 0.38, barrelRadius: 0.064, barrelHeight: 0.6, // height = where shells fly; the muzzle ends near 0.6 from the centre, where shells start
  recoil: 0.09, // how far the barrel kicks back on a shot
  // ---------- materials ----------
  /** Lacquered toy paint: satin base under a glossy clear coat. */
  paint: { roughness: 0.4, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.15 },
  rubber: { color: '#1b1c21', roughness: 0.92 },
  steel: { color: '#9aa2b0', roughness: 0.4, metalness: 0.6 },
  gunMetal: { color: '#4a505c', roughness: 0.34, metalness: 0.75 },
  /** The gun barrel: bare metal that mirrors the studio environment. */
  barrel: { color: '#b4bcc9', roughness: 0.3, metalness: 0.8 },
  /** Soft contact shadow under every tank: darkness (0..1) and its size (tiles, length × width of the tank's footprint). */
  shadow: { strength: 0.55, length: 1.5, width: 1.25 },
  light: '#fff3c4', // headlights
  lens: '#58e3ff', // optics
};

export type TankPaint = {
  /** main body, darker second tone (lower hull, mantlet), bright trim (stripes, hatch, antenna tip), and decoration */
  body: string; shade: string; trim: string; deco: 'star' | 'target' | 'patch' | 'beacon' | 'pods' | 'hazard' | 'stripes' | 'scope' | 'crown' | 'ghost' | 'spikes';
};
/** Saturated lacquer colours: friend and foe apart at a glance, and every one stands out against the pale birch floor. */
export const TANK_PAINT: Record<string, TankPaint> = {
  player: { body: '#0d6bff', shade: '#0a3fc0', trim: '#eaf2ff', deco: 'star' },
  player2: { body: '#ff8a1c', shade: '#cc5f05', trim: '#fff4e0', deco: 'star' },
  dummy: { body: '#ff5c9a', shade: '#c92f6c', trim: '#fff1f5', deco: 'target' },
  rust: { body: '#a9501f', shade: '#702f10', trim: '#ffd7a3', deco: 'patch' },
  patrol: { body: '#5f7691', shade: '#3d4f66', trim: '#ffcf33', deco: 'beacon' },
  arrow: { body: '#00b8b0', shade: '#007f7a', trim: '#e6fffd', deco: 'pods' },
  sapper: { body: '#ffc200', shade: '#c28f00', trim: '#22232a', deco: 'hazard' },
  hunter: { body: '#e8142e', shade: '#a30c20', trim: '#ffffff', deco: 'stripes' },
  sniper: { body: '#2fb83a', shade: '#1c8226', trim: '#e9ffd9', deco: 'scope' },
  commander: { body: '#8f3dff', shade: '#5f1ad0', trim: '#ffd34d', deco: 'crown' },
  phantom: { body: '#cfc6ff', shade: '#9a8fe0', trim: '#7a55ff', deco: 'ghost' },
  shadow: { body: '#2a2a33', shade: '#16161c', trim: '#ff3355', deco: 'spikes' },
};
