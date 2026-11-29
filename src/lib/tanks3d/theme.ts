// Look of the tank diorama in one place: colours, materials, sizes and light. Change a value here and the
// arena is rebuilt with it the next time the game opens; nothing in the game logic reads this file.
//
// The idea: a warm toy diorama on a dark games table. The play mat is a warm apricot sand (light, so every tank
// colour reads well on it), the rim is a deep petrol teal (the complementary colour, so the edge of the
// playing field is unmistakable), with a cream skirting line and mustard-gold accents. Light is a warm key
// light with soft shadows, a cool fill from the other side and a warm back light that rims the edges.

import playroomUrl from '../../assets/tanks/playroom.glb?url';

export const ARENA = {
  // ---------- around the diorama ----------
  /** Page/background colour behind everything (also the fog colour in the distance). */
  background: '#1d130c',
  /** The games table the diorama stands on, and the softer pool of light right under it. */
  table: '#2b1b10',
  tablePool: '#54371f',
  /** Soft dark contact shadow (ambient occlusion) on the table around the base: how far it spreads beyond the base (tiles) and how dark (0..1). */
  contact: { spread: 1.6, strength: 0.6 },

  // ---------- play mat: see WOOD below ----------

  // ---------- rim and base ----------
  /** The rim around the play mat: body colour and its roughness (lower = a bit of sheen on the chamfers). */
  rim: '#1d6b74',
  rimRoughness: 0.42,
  /** Thin cream skirting line where the mat meets the rim. */
  lip: '#fff0d2',
  /** The block the arena stands on, a shade darker than the rim. */
  plinth: '#134a51',
  /** Accent colour: the band around the base and the corner posts. */
  accent: '#f2b544',
  accentRoughness: 0.32,
  accentMetal: 0.25,

  // ---------- sizes (in tiles; one tile = 40 arena pixels) ----------
  size: {
    rimWidth: 0.72, // how wide the rim is
    rimHeight: 0.62, // how high it stands above the mat
    chamfer: 0.09, // the bevel on every rim edge
    plinthHeight: 1.35, // how deep the base under the mat goes
    plinthOverhang: 0.28, // how far the base sticks out beyond the rim
    cornerRadius: 0.36, // the corner posts (the rim width / 2 sits them flush on the corners)
  },

  // ---------- light ----------
  light: {
    /** Sky/ground fill: lights everything softly from above and a little from below. */
    sky: '#fff0d8', ground: '#3b2616', hemisphere: 0.62,
    /** Key light (the only one with shadows): warm, from the front left, high up. */
    key: '#ffdcaa', keyIntensity: 3.5, keyPosition: [-9, 19, 11] as const,
    /** Cool fill from the right so shadow sides are not dead. */
    fill: '#9cc4ff', fillIntensity: 0.38, fillPosition: [11, 6, 5] as const,
    /** Warm back light from behind: draws bright edges on the far side of the rim and blocks. */
    back: '#ff9a6a', backIntensity: 1.05, backPosition: [3, 7, -15] as const,
    /** Overall brightness after tone mapping. */
    exposure: 1.0,
  },

  // ---------- shadows ----------
  shadow: {
    mapSize: 3072, // sharper = higher (4096 costs almost twice the memory of 3072)
    bias: -0.0002, // against shadow acne on flat surfaces
    normalBias: 0.022, // against acne on rounded surfaces (blocks, rim)
  },

  // ---------- camera ----------
  /** How steeply the camera looks down (90 = straight down) and its lens. */
  cameraTilt: 55,
  cameraFov: 30,
};

/** The camera in the lobby/selection: a very slow sideways breath (tiles, radians per second). 0 = completely still. */
export const IDLE_BREATH = { amount: 0.12, speed: 0.12 };

/** Holes in the floor: real shafts cut into the mat (stencil), with a bevelled wooden edge. Blocks and floor take their look from WOOD. */
export const HOLES = {
  radius: 0.4, // opening, in tiles
  depth: 0.72, // how deep the shaft goes under the mat
  rim: '#b98350', rimRoughness: 0.55, // bevelled wooden edge: a little darker than the boards
  rimWidth: 0.085, rimHeight: 0.055, // how far it reaches over the opening's edge outwards, and how high it stands
  wallTop: '#6a4426', wallBottom: '#0c0705', // shaft wall: warm wood at the top fading to near black
  ground: '#070403', // bottom of the shaft
};

// ======================================================================================================
// WOOD & CORK: the floor boards, the solid wooden blocks (cannot be destroyed) and the cork blocks (can be shot
// to pieces). All painted procedurally in tanks3d/materials.ts: colour, roughness and a normal map each.
// ======================================================================================================
export const WOOD = {
  // floor: warm honey boards one tile wide, staggered joints
  floorLight: '#f2cf98', floorDark: '#dcaa6c', seam: '#5a3418',
  /** 0 = no visible grain, 1 = strong grain. */
  grain: 0.85,
  /** Width of the dark seams between boards in texture pixels (48 per tile). */
  seamWidth: 1.5,
  floorRoughness: 0.62,
  /** Depth of grain and seams (normal map strength). */
  relief: 0.5, floorNormal: 1.1,
  // solid blocks: deeper reddish wood so they stand off the floor
  blockLight: '#bf7640', blockDark: '#82441f', blockRoughness: 0.5,
  /** Lighter bevel along the edges of the wooden blocks (0 = none) and its tint. */
  blockEdge: 0.35, blockEdgeColor: '#e6a468',
  // cork blocks: light tan, full of dark pits; clearly not wood
  cork: '#d4995a', corkDark: '#5e3519', corkLight: '#f6dca6', corkRelief: 2.2,
};

/** Tread prints on the floor: seconds until gone, darkness (0..1) and its tint per colour channel (more blue
 *  taken away than red = a warm brown print). */
/** Shots and explosions: size of explosions, number of particles, trail length (1 = default), smoke ribbons
 *  behind shells and the flat shock wave over the floor. Lower `amount` on weak devices. */
export const FX = {
  explosion: 1.15, amount: 1, trail: 1, trailSmoke: true, shockwave: true,
  /** Big explosions: number of delayed re-ignitions, their spacing (s), dark splinters that fly and fall (non-additive), height of the smoke column. */
  afterBlasts: 3, afterGap: 0.11, splinters: 26, column: 1.0,
  /** Rocket flame core length scale and the dark smoke that shells leave (0 = none). */
  rocketCore: 1.0,
};

export const TRACKS = { fade: 16, strength: 0.4, tint: [0.75, 1, 1.3] as const };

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
  /** Painted toy plastic: a little gloss and a clear coat for bright highlights. */
  paint: { roughness: 0.42, metalness: 0, clearcoat: 0.18, clearcoatRoughness: 0.2 },
  rubber: { color: '#2b2d35', roughness: 0.86 },
  steel: { color: '#8c94a3', roughness: 0.42, metalness: 0.45 },
  gunMetal: { color: '#3c414c', roughness: 0.4, metalness: 0.5 },
  light: '#fff3c4', // headlights
  lens: '#58e3ff', // optics
};

export type TankPaint = {
  /** main body, darker second tone (lower hull, mantlet), bright trim (stripes, hatch, antenna tip), and decoration */
  body: string; shade: string; trim: string; deco: 'star' | 'target' | 'patch' | 'beacon' | 'pods' | 'hazard' | 'stripes' | 'scope' | 'crown' | 'ghost' | 'spikes';
};
/** Bright toy colours: friend and foe apart at a glance. */
export const TANK_PAINT: Record<string, TankPaint> = {
  player: { body: '#2f6bff', shade: '#1c44c4', trim: '#eaf2ff', deco: 'star' },
  player2: { body: '#ff8a1c', shade: '#cc5f05', trim: '#fff4e0', deco: 'star' },
  dummy: { body: '#f6f0e4', shade: '#d6c9ae', trim: '#ef3e42', deco: 'target' },
  rust: { body: '#c8703a', shade: '#8f4a22', trim: '#ffd7a3', deco: 'patch' },
  patrol: { body: '#aeb8c6', shade: '#7c8798', trim: '#ffcf33', deco: 'beacon' },
  arrow: { body: '#14c4c0', shade: '#0b8a87', trim: '#e6fffd', deco: 'pods' },
  sapper: { body: '#ffc81a', shade: '#c99300', trim: '#22232a', deco: 'hazard' },
  hunter: { body: '#ff3b30', shade: '#c4211a', trim: '#ffffff', deco: 'stripes' },
  sniper: { body: '#3dbf45', shade: '#25862c', trim: '#e9ffd9', deco: 'scope' },
  commander: { body: '#9b4dff', shade: '#6a26d1', trim: '#ffd34d', deco: 'crown' },
  phantom: { body: '#f4f6ff', shade: '#c7cdf0', trim: '#a98bff', deco: 'ghost' },
  shadow: { body: '#2a2a33', shade: '#16161c', trim: '#ff3355', deco: 'spikes' },
};

// ======================================================================================================
// PLAY ROOM: the wooden table with toys around the diorama, modelled in Blender. Rebuild it with
//   python3 scripts/blender/playroom.py   (needs `pip install bpy`, or: blender --background --python ...)
// That writes src/assets/tanks/playroom.glb (loaded here) and scripts/blender/playroom.blend (open it in Blender).
// ======================================================================================================
export const PLAYROOM = {
  /** false = only the plain table from ARENA. */
  enabled: true,
  url: playroomUrl,
  /** Size, turn (radians) and shift [x, up, z] of the whole room; 1 = modelled in tiles like the game. */
  scale: 1,
  turn: 0,
  offset: [0, 0, 0] as const,
  /** Darkness of the soft shadows under the toys (0..1). */
  contactShadow: 0.42,
};
