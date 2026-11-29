// Look of the tank diorama in one place: colours, materials, sizes and light. Change a value here and the
// arena is rebuilt with it the next time the game opens; nothing in the game logic reads this file.
//
// The idea: a high-quality wooden toy box in a quiet studio. The play field is a pale, satin birch board; around
// it runs a frame of chunky natural-wood building blocks (maple/beech, every block a slightly different tone) on a
// dark solid wooden tray. The tray stands on a dark walnut table that fades into the dark, so all attention is on
// the lit arena. Light is PBR: a warm key light with soft shadows plus a dim studio environment (RoomEnvironment),
// ambient occlusion and a restrained bloom for muzzle fire and explosions (POST).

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
    mapSize: 3072, // sharper = higher (4096 costs almost twice the memory of 3072)
    bias: -0.0002, // against shadow acne on flat surfaces
    normalBias: 0.022, // against acne on rounded surfaces (blocks, frame)
  },

  // ---------- camera ----------
  /** How steeply the camera looks down (90 = straight down) and its lens. */
  cameraTilt: 55,
  cameraFov: 30,
};

/** The frame of natural-wood building blocks around the field: a tall inner row and a lower outer step, both of blocks
 *  1-2 tiles long with a hair of space between them; the corners are cut diagonally. Palettes: WOOD.frame. */
export const FRAME = {
  width: 0.72, height: 0.76, heightVar: 0.07, // inner row: depth (towards the field), height above the field, random lower by up to this much
  stepWidth: 0.4, stepHeight: 0.4, // outer, lower row for depth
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
// WOOD & CORK: the floor boards, the frame, the tray, the solid wooden blocks (cannot be destroyed) and the cork
// blocks (can be shot to pieces). All painted procedurally in tanks3d/materials.ts: colour, roughness and a normal map each.
// ======================================================================================================
export type WoodPalette = {
  /** the two tones the grain blends between, the lighter worn edge, and how strong the grain is (0..1) */
  light: string; dark: string; edge: string; grain: number; roughness: number;
};
export const WOOD = {
  // floor: pale satin birch boards one tile wide, staggered joints; the joints are barely there
  floorLight: '#f5e6c8', floorDark: '#edd4a8', seam: '#cfa970',
  /** 0 = no visible grain, 1 = strong grain. */
  grain: 0.45,
  /** Width of the seams between boards in texture pixels, how much of the seam colour shows (0..1), how deep it is pressed in, shade beside it. */
  seamWidth: 1, seamMix: 0.1, seamDepth: 0.7, seamShade: 0.02,
  floorRoughness: 0.5,
  /** Texture pixels per tile of the floor. */
  floorTexel: 64,
  /** Depth of grain and seams (normal map strength). */
  relief: 0.5, floorNormal: 0.8,
  // solid blocks: smooth natural wood in mid tones, clear bevels with bright edge light
  block: { light: '#d8a46a', dark: '#c48d55', edge: '#f1cc98', grain: 0.9, roughness: 0.48 } as WoodPalette,
  blockEdge: 0.5, blockNormal: 0.6,
  // the frame blocks: maple/beech; each instance is tinted with FRAME.tones
  frame: { light: '#e9c48f', dark: '#d6a569', edge: '#f6dcae', grain: 0.8, roughness: 0.5 } as WoodPalette,
  // the tray under the field: darker, richer wood
  tray: { light: '#7d5231', dark: '#5b3920', edge: '#9a6b42', grain: 0.9, roughness: 0.55 } as WoodPalette,
  // cork / pressboard blocks: dark, porous, many pits, deep normal map, rough
  cork: '#8a5a34', corkDark: '#3b2112', corkLight: '#b98354', corkRelief: 3.2, corkRoughness: 0.95,
};

/** Shots and explosions: size of explosions, number of particles, trail length (1 = default), smoke ribbons
 *  behind shells and the flat shock wave over the floor. Lower `amount` on weak devices. */
export const FX = {
  explosion: 1.2, amount: 1, trail: 1, trailSmoke: true, shockwave: true,
  /** Big explosions: number of delayed re-ignitions, their spacing (s), wood/cork pieces that fly and fall (non-additive dots), height of the smoke column. */
  afterBlasts: 3, afterGap: 0.11, splinters: 30, column: 1.1,
  /** Rocket flame core length scale. */
  rocketCore: 1.0,
  /** Small 3D chunks of wood and cork thrown out by explosions (pool size, number per big/small blast, size in tiles) and the colours they take. */
  chunks: { pool: 160, big: 32, small: 9, size: 0.16, colors: ['#e9c48f', '#d7a669', '#c48d55', '#8a5a34', '#6b4326', '#b98354'] },
  /** Shell glow core (bloom lights it): size in tiles and its colour. */
  shellCore: { size: 0.3, color: '#fff2c8' },
};

/** Tread prints on the floor: seconds until gone, darkness (0..1) and its tint per colour channel (more blue
 *  taken away than red = a warm brown print). Gentle: a slightly darkened trace that fades slowly. */
export const TRACKS = { fade: 22, strength: 0.2, tint: [0.7, 1, 1.4] as const };

/** Post processing (three's EffectComposer): ambient occlusion for contact shadows under blocks and tanks, a restrained bloom
 *  that only catches really bright things (muzzle fire, shell cores, explosions) and the final tone mapping. Switch `enabled`
 *  off for the plain renderer; the tank pictures in the enemy list never use it. */
export const POST = {
  enabled: true, ao: true, bloom: true,
  /** Highest pixel ratio of the composer (1.5 saves a lot of work on 2x screens). */
  pixelRatio: 1.5,
  /** Ambient occlusion: render size (1 = full, 0.5 = half), reach in tiles, how much it darkens (1 = as computed), samples. */
  aoScale: 0.5, aoRadius: 0.55, aoIntensity: 0.9, aoSamples: 12,
  /** Phones and tablets skip the occlusion pass (costly on mobile GPUs); the soft decals under tanks stay. */
  aoOffOnTouch: true,
  /** Bloom: strength, radius, threshold (linear brightness above which things glow; the lit floor stays below it). */
  bloomStrength: 0.4, bloomRadius: 0.55, bloomThreshold: 1.05,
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
