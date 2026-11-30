// Look of the tank diorama in one place: colours, materials, sizes and light. Change a value here and the
// arena is rebuilt with it the next time the game opens; nothing in the game logic reads this file.
//
// The idea: a high-quality wooden toy box in a bright, warm studio. The play field is a laminate board; around it
// runs a frame of chunky maple building blocks (every block a slightly different tone) on a darker maple tray. The tray
// stands on a dark walnut table that fades into the dark, so all attention is on the lit arena. Floor, frame, blocks and
// cartons use baked photo textures and a GLB (tanks3d/assets.ts); the table is painted procedurally. Light is PBR: a warm
// key light with clear shadows plus a studio HDR as environment, optional ambient occlusion and bloom (both off by default:
// the plain renderer is much lighter for integrated GPUs).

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
    trayHeight: 1.5, // how deep the tray under the field goes (the holes' shafts live inside it); thick = a heavy box with depth
    trayOverhang: 0.2, // how far the tray sticks out beyond the frame blocks
    trayBevel: 0.12, // rounding of the tray's edges
  },

  // ---------- light ----------
  light: {
    /** Sky/ground fill: a little extra ambient on top of the studio environment. */
    sky: '#fff0d8', ground: '#4a301c', hemisphere: 0.06,
    /** Studio environment (HDR) strength: reflections on paint and metal, soft fill everywhere. */
    envIntensity: 0.26,
    /** Key light (the only one with shadows): warm, from the front left, high up. */
    key: '#ffe6bd', keyIntensity: 3.4, keyPosition: [-12, 15, 9] as const,
    /** Cool fill from the right so shadow sides are not dead. */
    fill: '#a9c8ff', fillIntensity: 0.12, fillPosition: [11, 6, 5] as const,
    /** Warm back light from behind: draws bright edges on the far side of the frame and blocks. */
    back: '#ffb088', backIntensity: 0.35, backPosition: [3, 7, -15] as const,
    /** Overall brightness (tone mapping exposure, ACES filmic). */
    exposure: 0.95,
  },

  // ---------- shadows ----------
  shadow: {
    mapSize: 2048, // sharper = higher; 2048 is plenty for the arena and cheap on integrated GPUs
    liteMapSize: 1024, // the light preview mode (createView lite: true)
    bias: -0.0001, // against shadow acne on flat surfaces
    normalBias: 0.012, // against acne on rounded surfaces (blocks, frame); small = crisp shadow edges
    radius: 1, // blur of the shadow edge in texels (PCF); small = crisp
  },
  /** Inner shadow of the frame on the field's rim, so the field looks sunk into the box: width (tiles) and darkness (0..1). */
  rimShadow: { width: 0.7, strength: 0.6 },
  /** Light preview mode: smaller table texture (pixels). */
  lite: { tableTexels: 256 },

  // ---------- camera ----------
  /** How steeply the camera looks down (90 = straight down) and its lens. */
  cameraTilt: 55,
  cameraFov: 30,
  /** Camera fit: how much of the half screen (width, height) the arena may fill; closer to 1 = less margin around the field. */
  fit: { x: 0.992, y: 0.985 },
};

/** The frame of natural-wood building blocks around the field: a tall inner row and a lower outer step, both of blocks
 *  1-2 tiles long with a hair of space between them; the corners are cut diagonally. Maple texture times a tone per block.
 *  Kept lower than the solid blocks (BLOCK) so the near edge does not hide the bottom row of the field. */
export const FRAME = {
  width: 0.72, height: 1.05, heightVar: 0.05, // inner row: depth (towards the field), height above the field, random lower by up to this much
  stepWidth: 0.42, stepHeight: 0.62, // outer, lower row for depth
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
// WOOD: the floor, the tray and the solid wooden blocks (cannot be destroyed). The destructible blocks are cardboard
// boxes (CARTON below). Floor, frame, tray and blocks use photo textures (tanks3d/assets.ts); only the table is painted
// procedurally in tanks3d/materials.ts (colour, roughness and a normal map each).
// ======================================================================================================
export type WoodPalette = {
  /** the two tones the grain blends between, the lighter worn edge, and how strong the grain is (0..1) */
  light: string; dark: string; edge: string; grain: number; roughness: number;
};
export const WOOD = {
  /** Floor: a mid tone of the laminate (used for the camera/ground tint) and the dark slab hidden under it. */
  floorMid: '#a98058', floorDark: '#a56c34',
  /** Depth of the grain on the procedural table (normal map strength) and of the floor's normal map. */
  relief: 0.5, floorNormal: 0.8,
  /** Floor planks per texture height (the photo shows 8 planks); with it one plank is about one tile wide. */
  floorPlanks: 8,
  /** Solid blocks: oak tinted towards cherry (clearly different from the yellow-brown cartons), normal map strength. */
  blockTint: '#c48a6c', blockNormal: 0.6,
  /** The tray under the field: maple tinted darker, and the edge length (tiles) of one texture repeat on it. */
  trayTint: '#9a6a48', trayTile: 1.5,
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

/** The destructible blocks ('c' in the game): cardboard boxes from a baked GLB (kraft paper, packing tape over the lid seam), see
 *  scripts/blender and tanks3d/assets.ts. The GLB measures 0.94 × 1.2 tiles; the variation per box is set here. */
export const CARTON = {
  width: 0.94, height: 1.2, // footprint (tiles, at most 1) and height: clearly taller than a tank (as modelled in the GLB)
  /** Strength of the paper's normal map. */
  normal: 0.9,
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
    big: { flash: 1.0, fire: 0, sparks: 7, smoke: 4, dots: 0, chunks: 5 }, // the fireball and the halo come from FX.fireball / GLOW.blast
    small: { flash: 0.55, fire: 0, sparks: 4, smoke: 3, dots: 3, chunks: 4 },
  },
  /** Height of the smoke clouds' rise (1 = default). */
  column: 1.1,
  /** Muzzle: size of the one small flash and number of smoke puffs. */
  muzzle: { flash: 0.36, smoke: 2 },
  /** A shell bouncing: size of the flash and number of sparks. */
  bounce: { flash: 0.4, sparks: 3 },
  /** Rockets only: one tiny smoke dot every `gap` seconds (shells leave no trail). */
  rocketPuff: { gap: 0.14, size: 0.12 },
  /** 3D pieces thrown out by explosions (pool size, size in tiles, colours = carton scraps). */
  chunks: { pool: 48, size: 0.17, colors: CARTON.chunks },
  /** Light preview mode (createView lite: true): smaller particle pools and fewer tread prints. */
  lite: { glow: 160, smoke: 100, tracks: 500, chunks: 16 },
  /** The fireball of a big blast: pool, lifetime (s), reach (tiles) and colour at the start / middle / end; the dark smoke ring that follows it: lifetime, reach, colour, opacity. */
  fireball: { pool: 4, life: 0.4, radius: 1.05, colors: ['#fff6c0', '#ffa426', '#c22a0a'], ring: { life: 0.9, radius: 1.7, color: '#241a14', opacity: 0.4 } },
  /** A shell that is destroyed or pops flies apart: pool (noses, casings), lifetime (s), launch speed, fall acceleration, spin (rad/s). Few particles on top (sparks). */
  frags: { noses: 8, bodies: 16, life: 1.0, speed: 2.2, gravity: 11, spin: 18, sparks: 2 },
};

/** The shells: a toy grenade (brass body, dark band, pointed nose) and the rocket (red with white band and nose); sizes in tiles, roughly
 *  x2 the old pill so they read at a glance. They cast their own shadow on the floor. */
export const SHELL = {
  radius: 0.12, length: 0.4, body: '#ffd24a', band: '#2a1c10', nose: '#fff0b0',
  rocketRadius: 0.1, rocketLength: 0.56, rocketBody: '#ff3a2e', rocketBand: '#ffffff', rocketNose: '#ffffff',
  roughness: 0.35, metalness: 0.2, glow: '#7a4a00', // self light so they stay bright in shade against the darker floor
  /** Dark contour around every shell (inverted hull): colour and how much bigger than the shell. */
  outline: '#150c06', outlineScale: 1.22,
  /** Speed (arena px/s) above which a shell counts as fast (rockets): it gets a flame and a bigger halo. */
  fast: 250,
  /** The flame behind a fast shell: length, width (tiles), colour and strength (0..1). */
  flame: { length: 1.35, width: 0.36, color: '#ffa03a', strength: 1.0, pool: 16 },
};

/** Fake bloom and dynamic light without post processing: soft additive halo sprites and flat warm light spots on the floor, from small
 *  pools (no lights are added, so no shader recompiles). Each entry: halo size and floor spot size (tiles), lifetime (s), colour and
 *  strength of the spot (0..1). */
export const GLOW = {
  pools: { halos: 96, spots: 72 },
  muzzle: { halo: 1.1, spot: 2.6, life: 0.14, color: '#ffcf7a', strength: 0.85 },
  bounce: { halo: 0.8, spot: 1.7, life: 0.14, color: '#fff1c0', strength: 0.75 },
  pop: { halo: 1.1, spot: 2.2, life: 0.18, color: '#ffb85a', strength: 0.8 },
  /** the explosion core: halo grows to `halo` tiles, floor flash `spot` tiles; `small` = a carton bursting */
  blast: { halo: 3.4, spot: 6.0, life: 0.6, color: '#ffb060', strength: 1.0 },
  small: { halo: 1.4, spot: 2.8, life: 0.3, color: '#ffc880', strength: 0.55 },
  /** under every shell (dim) and under a fast one (stronger, orange) */
  shell: { halo: 0.5, spot: 1.0, color: '#ffd27a', strength: 0.2 },
  fast: { halo: 1.1, spot: 1.9, color: '#ff9a3a', strength: 0.5 },
  /** the lamp of a mine: orange blinking, red and quicker in the last `hotAfter` seconds of the fuse */
  mine: { halo: 0.6, spot: 1.2, color: '#ff8a2a', hot: '#ff2a18', strength: 0.4, hotAfter: 7.5, pulse: 0.05 },
};

/** What a destroyed cardboard box leaves on the floor for good: a sooty impact stain, flat torn pieces and small scraps. `cells` = how many
 *  boxes are remembered (the oldest marks are reused), per box: plates, scraps, plate length (tiles, min/max), scatter radius (tiles). */
export const CARTON_MARKS = {
  cells: 64, plates: 6, scraps: 5, plateSize: [0.26, 0.5] as const, scrapSize: [0.07, 0.16] as const, radius: 0.55,
  soot: { size: 1.5, strength: 0.9, color: '#0c0704' },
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
