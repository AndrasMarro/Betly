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
  table: { light: '#3b2515', dark: '#2c1a0d', edge: '#3b2515', roughness: 0.6, grain: 0.5, relief: 0.35, texels: 1024, vignetteFrom: 0.2, vignetteTo: 6.5 }, // calm: dark, little grain contrast, `relief` = strength of its normal map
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
    mapSize: 2048, // sharper = higher; 2048 is plenty once the shadow camera is fitted tightly to the arena
    liteMapSize: 1024, // the light preview mode (createView lite: true)
    touchMapSize: 1024, // phones and tablets (coarse pointer): a quarter of the texels, still clean thanks to the soft filter
    bias: -0.0004, // against shadow acne on flat surfaces (floor, block tops)
    normalBias: 0.02, // against acne on rounded surfaces and edges (about one texel); more would lift the shadow off its caster (peter panning)
    radius: 2.2, // blur of the shadow edge in texels: hides the texel steps of the map on close-ups; small = crisper
    soft: true, // PCFSoftShadowMap (smooth, bilinear filtered edges) instead of plain PCF
    margin: 1.4, // tiles of table beyond the tray that still get the tray's shadow; the shadow camera is fitted to tray + this, no more
    reach: 1.8, // how high above the field things that cast shadows can reach (blocks 1.3, boss shells 1.0, tanks, flag): the camera's top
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
 *  1-2 tiles long; the corners are cut diagonally. The shapes come from blocks.glb (bevels, joints and wear baked into its vertex colours; the inner row is
 *  the GLB's size), maple texture times a tone per block. The outer step is the same pieces scaled to `stepWidth` / `stepHeight`.
 *  Kept lower than the solid blocks (BLOCK) so the near edge does not hide the bottom row of the field. */
export const FRAME = {
  width: 0.72, height: 1.05, heightVar: 0.05, // inner row: depth (towards the field), height above the field (as modelled in blocks.glb), random lower by up to this much
  stepWidth: 0.42, stepHeight: 0.62, // outer, lower row for depth
  /** Tones the blocks are tinted with (picked at random per block): maple, beech, pale ash. */
  tones: ['#e9c48f', '#dbb07a', '#f0d3a2'],
  seed: 7,
};

/** The camera in the lobby/selection: a very slow sideways breath (tiles, radians per second). 0 = completely still. */
export const IDLE_BREATH = { amount: 0.12, speed: 0.12 };

/** Holes in the floor: real shafts cut into the mat (stencil). The edge is a sawn cut through the board: a thin dark chamfer into the shaft and,
 *  on the floor around it, a ragged darkened ring (worn, dirty end grain; `ragged` = how uneven the outer edge is, 0..1, `soil` = how dark it is, 0..1).
 *  Blocks and floor take their look from WOOD. */
export const HOLES = {
  radius: 0.4, // opening, in tiles
  depth: 0.72, // how deep the shaft goes under the mat
  rim: '#5b3a20', rimRoughness: 0.85, // the cut edge: dark brown wood, matt
  rimWidth: 0.035, rimHeight: 0.006, // how far the chamfer reaches over the opening's edge outwards, and how high it stands (almost flush with the floor)
  ring: { width: 0.2, ragged: 0.6, soil: 0.62, color: '#2a170a' }, // the darkened, uneven ring on the floor around the opening (width in tiles)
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
  /** Solid blocks: oak tinted towards walnut-brown (clearly different from the yellow-brown cartons and the pale frame), normal map strength. */
  blockTint: '#b48b6e', blockNormal: 0.6,
  /** The tray under the field: maple tinted darker, and the edge length (tiles) of one texture repeat on it. */
  trayTint: '#8a6444', trayTile: 1.5,
};

/** The solid wooden blocks ('#' in the game, cannot be destroyed): three hand-stacked variants from blocks.glb (1.3 high, footprint 0.98 of a tile, bevels and
 *  wear baked in), picked per cell and turned in quarter turns. Tanks are ~0.85 high. */
export const BLOCK = {
  shade: 0.04, // per block: darker by up to this (lightness), so rows of blocks do not look like one slab
  /** One wood per shape: `color` multiplies the oak photo texture (and the baked wear of the GLB), `rough` = roughness factor (on top of the roughness map: lower = oiled and glossier,
   *  higher = dry and matt), `normal` = grain relief. The plain shapes (a, b, c, low, step) are the frame's maple family (FRAME.tones) a step darker, so the field and its frame
   *  belong together (oak photo × these tints lands at about 70-85 % of the frame's tones); only the accents round (cherry), arch (pale maple), tri (walnut) and cross (mahogany)
   *  keep their own, muted wood. */
  tints: {
    a: { color: '#dcba88', rough: 1, normal: 0.6 },
    b: { color: '#c0a076', rough: 1, normal: 0.65 },
    c: { color: '#d0ae80', rough: 0.95, normal: 0.6 },
    low: { color: '#b69870', rough: 0.8, normal: 0.5 },
    step: { color: '#d8b886', rough: 0.85, normal: 0.6 },
    round: { color: '#b98f70', rough: 0.75, normal: 0.5 },
    arch: { color: '#e6d3a8', rough: 0.9, normal: 0.55 },
    tri: { color: '#8d7255', rough: 0.85, normal: 0.7 },
    cross: { color: '#a67f66', rough: 0.78, normal: 0.65 },
  } as Record<string, { color: string; rough: number; normal: number }>,
};

/** Which shape a solid block gets, from its four neighbours (a hash of the cell and the mission, so every view agrees). All are chances 0-1; the rest is plain a / b / c.
 *  Rows are turned to fit: ridges along the row, an arch across it, a step with its high side towards the row. */
export const BLOCK_SHAPES = {
  single: { round: 0.4, cross: 0.3 }, // a lone block: round post, cross pillar, the rest tri (ridge in a random direction)
  end: { step: 0.55, round: 0.3 }, // the last block of a row: step (high side to the row), round end post, the rest plain
  row: { arch: 0.12, tri: 0.1 }, // inside a straight row: arch (across it), tri (along it), the rest plain
  corner: 0.75, // an L-corner, T-piece or crossing with open diagonals: share drawn as cross pillar
  low: 0.3, // the inside of a filled area (all 8 neighbours solid): share drawn as low plate
};

/** The destructible blocks ('c' in the game): cardboard boxes from a baked GLB (kraft paper, packing tape over the lid seam), see
 *  scripts/blender and tanks3d/assets.ts. The GLB has four variants (single a/b 0.94 × 0.94, long 2 × 1, big 2 × 2 tiles); the variation per box is set here. */
export const CARTON = {
  width: 0.94, height: 1.2, // footprint (tiles, at most 1) and height: clearly taller than a tank (as modelled in the GLB)
  /** Strength of the paper's normal map. */
  normal: 0.9,
  /** Variation per box: random turn (radians), lightness spread, height spread (share). */
  yaw: 0.05, tint: 0.07, heightVar: 0.04,
  /** Merging: share of the possible 2×2 blocks and neighbouring pairs of crates drawn as one big / long box (the rest stay single boxes), the turn of
   *  such a big box as a share of `yaw`, and its largest shift inside its tiles (tiles). Purely visual: the game still treats every cell on its own. */
  group: 0.57, groupYaw: 0.4, groupShift: 0.02,
  /** Pieces and scraps of a burst box. */
  /** Share of the single boxes drawn as stained and as a stack of two (the rest are plain a / b boxes). */
  stained: 0.15, stack: 0.15,
  chunks: ['#c8945a', '#b98348', '#d6a56b', '#a87440', '#dcb07a'],
};

/** Boxes that survive a blast get dented, then torn (drawn only): a big blast hurts the crates within `blast` tiles, a bursting box those within `neighbour` tiles;
 *  one cell is hurt at most once per `gap` seconds (so one blast with several bursting boxes counts once); `dust` puffs shake out of it. */
export const CARTON_DAMAGE = { blast: 2.4, neighbour: 1.5, gap: 0.5, dust: 3 };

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
    big: { flash: 1.0, fire: 9, sparks: 7, smoke: 4, dots: 0, chunks: 4 }, // fire = soft additive fire puffs around the fireballs (FX.fireball), the halo comes from GLOW.blast
    small: { flash: 0.55, fire: 0, sparks: 3, smoke: 3, dots: 0, chunks: 3 }, // no confetti dots: only a few clearly readable pieces
  },
  /** Height of the smoke clouds' rise (1 = default). */
  column: 1.1,
  /** Muzzle: size of the one small flash and number of smoke puffs. */
  muzzle: { flash: 0.36, smoke: 2 },
  /** An ordinary shell bouncing off a wall is dull: a small puff of dust (count, size range in tiles, life s, opacity, colours from/to) and a few dark chips (count, colour),
   *  no sparks. The fast ones (SHELL.fast) flash with `flash` (size of the spark-core dot, tiles) and throw real sparks (SPARKS). */
  bounce: { dust: 3, dustSize: [0.08, 0.26] as const, dustLife: 0.4, dustAlpha: 0.3, dustColors: ['#a99b86', '#d8cfc0'] as const, chips: 2, chipColor: '#4a3a2c', flash: 0.4 },
  /** Rockets only: a few soft smoke puffs on top of the trail ribbon (one every `gap` seconds): start size and growth factor (tiles), opacity, lifetime (s). */
  rocketPuff: { gap: 0.3, size: 0.2, grow: 3, alpha: 0.28, life: 0.9 },
  /** Spark lines of a fast shell hitting a wall and of a boss being hit: pool size, number per burst (min/max), launch speed, extra lift, life (s) and gravity (tiles/s²),
   *  the drawn streak = this many seconds of flight, width (tiles), colour at the head and at the tail. */
  sparks: { pool: 48, count: [6, 10] as const, speed: [2.6, 5.6] as const, lift: [0.5, 2.2] as const, life: [0.22, 0.46] as const, gravity: 12, streak: 0.075, width: 0.032, head: '#ffeeb8', tail: '#ff9a2a' },
  /** 3D pieces thrown out by explosions: pool size, size in tiles and its spread (0 = all alike), colours = carton scraps. Few and big, no confetti. */
  chunks: { pool: 32, size: 0.25, vary: 0.25, colors: CARTON.chunks },
  /** Light preview mode (createView lite: true): smaller particle pools and fewer tread prints; `lumps` = fireballs per big blast. */
  lite: { glow: 160, smoke: 100, tracks: 500, chunks: 12, lumps: 2, fireballs: 8, sparks: 20 },
  /** The fire of a big blast: several swelling balls (`lumps`: offset in tiles, delay in s, size share, rise in tiles) each made of three nested layers
   *  (outer deep red-orange, inner orange-yellow, white-hot core; colours from the start to the end of their life). `life` (s) and `radius` (tiles) of the main ball,
   *  `coreLife` = share of the life the core lasts; the dark smoke ring that follows: lifetime, reach, colour, opacity.
   *  `puff` = the soft fire puffs (size range in tiles, life range in s, colours), `light` = warm point light of the blast (2 pooled lights, always in the scene). */
  fireball: {
    pool: 16, life: 0.55, radius: 1.0, coreLife: 0.5,
    outer: ['#ff6414', '#6e0e03'], inner: ['#ff9a24', '#d83a08'], core: ['#ffe8a0', '#ffa83a'],
    lumps: [{ dx: 0, dz: 0, delay: 0, k: 1, rise: 0 }, { dx: 0.55, dz: 0.15, delay: 0.05, k: 0.7, rise: 0.15 }, { dx: -0.5, dz: 0.35, delay: 0.09, k: 0.62, rise: 0.25 }, { dx: 0.08, dz: -0.55, delay: 0.14, k: 0.55, rise: 0.1 }],
    ring: { life: 0.9, radius: 1.7, color: '#241a14', opacity: 0.4 },
    puff: { size: [0.55, 0.95] as const, life: [0.45, 0.85] as const, colors: ['#ffd878', '#b8300c'] as const },
    light: { color: '#ff8a3a', intensity: 22, distance: 7, decay: 2, life: 0.9, height: 0.9 },
  },
  /** A shell that is destroyed or pops flies apart: pool (noses, casings), lifetime (s), launch speed, fall acceleration, spin (rad/s). Few particles on top (sparks). */
  frags: { noses: 8, bodies: 16, life: 1.0, speed: 2.2, gravity: 11, spin: 18, sparks: 2 },
};

/** The shells: a slim metal grenade (brass casing, copper driving band, steel ogive nose, length 0.34 and radius 0.07 tiles; the game's hit circle is 0.1)
 *  and the rocket (slender, painted red with a white band, a steel nose and four fins). They cast their own shadow on the floor. */
export const SHELL = {
  radius: 0.055, length: 0.3, ogive: 0.45, body: '#cfa84a', band: '#a85f36', nose: '#b5bdc8', // ogive = share of the length taken by the pointed nose
  rocketRadius: 0.048, rocketLength: 0.46, rocketBody: '#e23a2e', rocketBand: '#f2f2f2', rocketNose: '#d0d4da', rocketFin: '#a4acb7', finSize: 0.08, // finSize: how far the fins reach out (tiles)
  roughness: 0.34, metalness: 0.8, rocketMetalness: 0.45, env: 1.6, // env: reflection strength (the studio light is dim, metal needs it)
  glow: '#0e0803', // almost no self light: a shell is metal, not a lamp
  /** Dark contour around every shell (inverted hull): colour and how much bigger than the grenade / the rocket (thin: only what the view from above needs). */
  outline: '#1a1008', outlineScale: 1.13, rocketOutlineScale: 1.09,
  /** Speed (arena px/s) above which a shell counts as fast (rockets): it gets a flame and a bigger halo. */
  fast: 250,
  /** The flame behind a fast shell: one tapering additive quad. Length, width (tiles), colour and strength (0..1). */
  flame: { length: 1.0, width: 0.18, color: '#ffa03a', strength: 0.9, pool: 16 },
  /** The air streak behind EVERY shell: a thin ribbon that tapers to nothing, made from the last `points` positions (one pre-allocated buffer per shell, `pool` shells at most).
   *  A new point every `spacing` tiles (fast shells: `fastSpacing`, so their trail is longer), width at the shell (tiles; rockets wider), opacity at the shell
   *  (fast ones stronger), colour (light grey smoke) and the hot colour a fast shell's trail has near the shell. */
  trail: { points: 18, spacing: 0.06, fastSpacing: 0.13, width: 0.06, rocketWidth: 0.12, alpha: 0.42, fastAlpha: 0.65, color: '#b9b3a9', hot: '#ffd9a0', pool: 24 },
  /** Height (tiles) of the shells fired by the boss: its barrel is higher. */
  bossHeight: 1.0,
  /** The boss's heavy shell (the game's SHELL_R_HEAVY = 7 px = 0.175 tiles hit circle): a fat dark-steel grenade with a brass driving band and a blunt nose, no glow.
   *  `radius`/`length`/`ogive` as above, `body`/`band`/`nose` colours, `outlineScale`. `trail` = the dark smoke ribbon behind it (width, opacity, spacing between points, colour at the
   *  shell and at the far end) and `puff` = the dark smoke puffs on top of it (one every `gap` s, size, growth, opacity, life, colours). `muzzle` = the big flash and smoke at the gun
   *  (size factor of the flash/halo, smoke puffs, fire puffs), `bounce` = a hit on a wall (flash size factor, dust puffs, size range, opacity, colours from/to, chips, sparks, scratch size factor),
   *  `frag` = size factor of the pieces it breaks into, `kick` = small camera jolt (tiles) at the muzzle and on a bounce, fading within `kickLife` s. */
  heavy: {
    radius: 0.125, length: 0.66, ogive: 0.42, body: '#343941', band: '#cfa64e', nose: '#767e8a',
    outlineScale: 1.1,
    trail: { width: 0.2, alpha: 0.72, spacing: 0.11, color: '#2d2926', far: '#6a625a' },
    puff: { gap: 0.08, size: 0.3, grow: 3.4, alpha: 0.5, life: 1.2, from: '#2a2522', to: '#7a7068' },
    muzzle: { flash: 2.1, smoke: 6, fire: 3 },
    bounce: { flash: 2.2, dust: 12, dustSize: [0.4, 0.95] as const, dustAlpha: 0.9, dustColors: ['#3d3228', '#8f8270'] as const, chips: 8, sparks: 16, scuff: 2.1 },
    frag: 1.9, kick: 0.09, kickLife: 0.22,
    /** The shell after its first hit (hp 1): `glow` = hot colour and `strength` = emissive strength (flickering by `flicker` of it at `speed` rad/s), `pulse` = extra glow of the hit that fades in `pulseLife` s,
     *  `crack` = colour of the glowing cracks on the casing, `wobble` = how far (rad) it sways sideways at `wobbleSpeed` rad/s, `puff` = factor on the smoke puff gap (smaller = denser),
     *  `smoke` = colour of its darker smoke, `embers` = glowing sparks dropped per puff, `hit` = spark lines and flash size factor at the moment of the first hit. */
    hurt: { glow: '#ff5a1c', strength: 0.55, flicker: 0.35, speed: 41, pulse: 1.4, pulseLife: 0.3, crack: '#ffa23c', wobble: 0.2, wobbleSpeed: 23, puff: 0.6, smoke: '#0a0807', embers: 1, hit: { sparks: 12, flash: 1.5 } },
  },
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
  blast: { halo: 2.4, spot: 6.0, life: 0.7, color: '#ff9a44', strength: 0.8 },
  /** the embers after a big blast: a long, weak, deep orange glow on the floor */
  afterglow: { halo: 2.2, spot: 4.6, life: 1.6, color: '#ff6a20', strength: 0.4 },
  small: { halo: 1.4, spot: 2.8, life: 0.3, color: '#ffc880', strength: 0.55 },
  /** only under a fast shell (rocket): orange. Ordinary shells do not glow at all. */
  fast: { halo: 0.55, spot: 1.2, color: '#ff9a3a', strength: 0.2 },
  /** the lamp of a mine: orange blinking, red and quicker in the last `hotAfter` seconds of the fuse */
  mine: { halo: 0.6, spot: 1.2, color: '#ff8a2a', hot: '#ff2a18', strength: 0.4, hotAfter: 7.5, pulse: 0.05 },
};

/** What a destroyed cardboard box leaves on the floor for good: a sooty impact stain, flat torn pieces and small scraps. `cells` = how many
 *  boxes are remembered (the oldest marks are reused), per box: plates, scraps, plate length (tiles, min/max), scatter radius (tiles). */
export const CARTON_MARKS = {
  cells: 64, plates: 6, scraps: 5, plateSize: [0.26, 0.5] as const, scrapSize: [0.07, 0.16] as const, radius: 0.55,
  soot: { size: 1.5, strength: 0.9, color: '#0c0704' },
};

/** The dull mark an ordinary shell leaves where it bounces off a wall: a small dark scratch on the floor. `max` are remembered (the oldest are reused) until the board is wiped;
 *  length range (tiles), width as a share of the length, opacity, colour. */
export const SCUFF = { max: 40, size: [0.26, 0.4] as const, width: 0.42, opacity: 0.55, color: '#1c120a' };

/** The boss tank (kind 'boss'): its model is bigger by the game's own radius ratio (BOSS_R / TANK_R); this is the look of what happens to it.
 *  Hit: the whole model flashes white for `flash` seconds (strength 0..1), `sparks` spark lines and a light flash, and a `plate` (size in tiles: length, thickness, width) of its armour
 *  flies off from a small pool (`plates`). Its tread prints and X marker are as much bigger as the tank itself. */
export const BOSS = {
  flash: { life: 0.22, strength: 0.8 }, sparks: 9, plates: 6, plate: [0.22, 0.035, 0.15] as const,
  /** The boss's armour (game: Tank.armor of Tank.armorMax intact plates). `slots` = plates on the model (front shield, left, right; the shown number is armor/armorMax of them),
   *  `color`/`edge` = brushed dark steel and its lighter rim, `roughness`/`metalness`, `rise` = seconds a regrown plate takes to fold back in, `lift`/`slide` = how far (model units) up/out it starts,
   *  `tilt` = how far (rad) it is tipped open, `sparks` = spark lines of a plate being hit, `ring` = spark wreath when the last plate goes, `flyScale` = size of the flying plate (× BOSS.plate),
   *  `reach` = how close (tiles) a vanished shell must be to count as the hit, `kick` = camera jolt (tiles) when the last plate breaks, `flare` = brightness of the shield flash on a hit. */
  armor: {
    slots: 3, color: '#3b424c', edge: '#7e8996', roughness: 0.4, metalness: 0.8,
    rise: 0.6, lift: 0.4, slide: 0.22, tilt: 0.7,
    sparks: 14, ring: 24, flyScale: 2.2, reach: 1.5, kick: 0.1, flare: 1.4,
    /** Shield shimmer while a plate is left: pale steel-blue fresnel rim (`power` = rim sharpness, `strength` = opacity at the rim, `speed`/`wave` = slow shimmer) on an ellipsoid (`size`, model units, `y` = centre height). */
    shield: { color: '#9bbad6', power: 2.8, strength: 0.3, speed: 1.4, wave: 0.18, size: [0.74, 0.42, 0.57] as const, y: 0.36, fade: 3 },
    /** Bare hull after the last plate: light scratches (count per side group), and a thin smoke at the rear deck (gap in s, rise, size, colours, opacity, life). */
    scratch: { color: '#d3ccb8', count: 7 },
    smoke: { gap: 0.3, back: 0.5, height: 0.75, life: 2, size: [0.18, 0.75] as const, from: '#2e2b29', to: '#8d877e', alpha: 0.7 },
    /** The gun after a heavy shot: muzzle rings glow (colour, strength, seconds to cool); the first shot after `gap` s of silence is a salvo: `puffs` smoke puffs and a charge glow. */
    heat: { color: '#ff5a18', strength: 0.6, life: 1.8, gap: 1.2, puffs: 6 },
  },
};

/** The boss's flare (game: Tank.flare / flareCd, radius FLARE_R): a protective pulse that destroys every hostile shell inside the radius. The look is plain hot white, never coloured.
 *  Trigger: a dome and a floor ring expand to FLARE_R (`pool` pulses at once, `life` s in all, `expand` = share of it until full size, `color`), `dome` = height as a share of the radius,
 *  rim sharpness (`power`) and brightness, `ring` = ring width (share of the radius) and peak opacity, `flash` = size factor of the halo flash at the boss, `sparks` = glowing sparks thrown out
 *  (count, speed range tiles/s, life range s, size), `catch` = sparks of a shell destroyed inside the pulse. `lamp` = the ready indicator on the boss's turret: lit when the flare is ready
 *  and from `warm` seconds before that (fading in), blinking slowly at `pulse` rad/s; `strength` = glow of the lamp, `halo` / `haloAlpha` = its soft halo (tiles, opacity), `at` = place on the turret roof (model units: x, z), `glass` / `glassRough` = colour and roughness of the unlit lamp glass. */
export const FLARE = {
  pool: 3, life: 0.5, expand: 0.55, color: '#fff4d6',
  dome: { height: 0.4, power: 2.4, strength: 0.9 }, ring: { width: 0.07, opacity: 0.85 },
  flash: 1.5, sparks: { count: 26, speed: [3.2, 7] as const, life: [0.35, 0.7] as const, size: 0.1 }, catch: { count: 5, flash: 0.9 },
  lamp: { color: '#fff1c8', strength: 1.5, warm: 1.4, pulse: 3.2, halo: 0.34, haloAlpha: 0.5, at: [0.07, 0] as const, glass: '#3a3a36', glassRough: 0.25 },
};

/** The boss ramming a tank (game event 'ram'; the boss loses an hp, the victim is hit): seen as the boss losing hp with another tank right at it. A hard flash at the contact,
 *  `sparks` spark lines flung sideways, `dust` puffs of floor dust (size range in tiles, opacity, colours from/to), a short camera jolt `kick` (tiles) and a `touch` margin (arena px) added to both hit circles
 *  to decide that a tank was at the boss. */
export const RAM = { flash: 1.5, sparks: 10, dust: 7, dustSize: [0.15, 0.5] as const, dustAlpha: 0.4, dustColors: ['#8a7860', '#d8cdbd'] as const, kick: 0.12, touch: 4 };

/** What a tank with more than one hit point (sapper, ...) shows once it has lost some (game: Tank.hp < hpMax): a dark scorch on the deck, a torn flap of plating sticking up, and a
 *  thin plume of smoke every `gap` s (grey, size range, rise speed, life s, opacity), a spark now and then (`embers`, chance per puff). A fresh hit throws `sparks` spark lines, `puffs` puffs of
 *  smoke and a flash of `flash` size. `scorch` = patch size (model units: length, width) and `spots` = where the patches lie (`on` turret or hull deck, `at` x / z in model units, `lift` above that surface, `turn` rad around the vertical, `scale`); `flap` = plating (length, thickness, width) with its `metal` look (roughness, metalness), where it sits on the rear deck (x, z), `lift` above the deck, `turn` (rad), `lean` (rad, leaning forwards/back) and how steeply it is bent up (`tilt`, rad). */
export const WOUND = {
  scorch: {
    size: [0.4, 0.3] as const, opacity: 0.9, color: '#080504',
    spots: [
      { on: 'turret', at: [0.02, 0.03] as const, lift: 0.034, turn: 0.5, scale: 0.8 },
      { on: 'deck', at: [-0.35, 0.1] as const, lift: 0.014, turn: -0.3, scale: 0.7 },
    ] as readonly { on: 'turret' | 'deck'; at: readonly [number, number]; lift: number; turn: number; scale: number }[],
  },
  flap: { size: [0.2, 0.014, 0.13] as const, at: [-0.3, 0.19] as const, lift: 0.03, turn: 0.5, lean: 0.35, tilt: 0.7, color: '#6a7079', roughness: 0.45, metalness: 0.7 },
  smoke: { gap: 0.12, size: [0.16, 0.75] as const, rise: 0.9, life: 1.4, alpha: 0.7, from: '#1e1c1b', to: '#7e776e' },
  embers: 0.3, sparks: 12, puffs: 5, flash: 1.3,
};

/** The enemy list pictures (tankPictures): `span` = tiles of floor in view across the picture (smaller = the tank fills more; ~0.75 of the width),
 *  body angle of the pose and the turret's extra turn (game angles: a bit towards the viewer shows the front and a flank), `background` = the plain light backdrop the tank stands on,
 *  `lift` = how far (tiles) the view moves up the floor so the tank, which rises above its feet, sits in the middle. The boss is framed `span` times its size ratio. */
export const PICTURE = { span: 1.75, body: 0.62, turret: 0.2, background: '#d8d3ca', lift: 0.3 };

/** Tread prints on the floor: seconds until gone, darkness (0..1) and its tint per colour channel (more blue
 *  taken away than red = a warm brown print). Gentle: a slightly darkened trace that fades slowly.
 *  Each print is a strip laid exactly between two neighbouring track points of one belt (no gaps, no overlap, so curves stay clean):
 *  `link` = largest distance in tiles at which two marks count as one drive, `linkAge` = largest time between them (s), `len` = length (tiles) of a mark
 *  that stands alone. `spin` = strength of the prints left by turning on the spot (share of `strength`), `spinTurn` = turn (rad) between two such prints,
 *  `spinWait` = how long (s) a tank must hardly have moved before it counts as turning on the spot, `bossWide` = extra width of the boss's belts (on top of its size). */
export const TRACKS = { fade: 22, strength: 0.2, tint: [0.7, 1, 1.4] as const, link: 0.36, linkAge: 0.8, len: 0.225, spin: 0.55, spinTurn: 0.2, spinWait: 0.12, bossWide: 1.12 };

/** A practice target that comes back in the lobby: it grows in over `pop` seconds from `from` of its size, out of `puffs` dust puffs (colours from/to). */
export const LOBBY = { pop: 0.35, from: 0.5, puffs: 6, dust: ['#a99b86', '#e2d9c8'] as const };

/** The aim help: clean dots on the floor from the barrel to the cross hair (in the colour of the player's paint), evenly spaced and anchored at the barrel,
 *  fading in at the start and out before the ring. `spacing`/`dot` in tiles, `alpha` peak opacity, `fade` = dots fading in / out, `max` = longest line in dots.
 *  `ring` = the small clean ring and ticks at the cross hair (inner and outer radius, tick length and width, gap between ring and ticks). */
export const AIM = {
  spacing: 0.3, dot: 0.11, alpha: 0.85, fadeIn: 3, fadeOut: 2, max: 80,
  ring: { inner: 0.15, outer: 0.185, tick: 0.2, width: 0.03, gap: 0.07 },
  /** The predicted bounce: dots beyond the cross hair and after a bounce are this share as strong / this much smaller; the small ring at each bounce
   *  (inner and outer radius, opacity) and how many bounces are shown at most. */
  bounce: { alpha: 0.55, size: 0.75, ring: [0.09, 0.125] as const, ringOpacity: 0.7, max: 3 },
};

/** Markers: the quiet ring under every human tank (size in tiles, pulse share and speed, how much the paint colour is lightened for the rim, opacity of the dark inside,
 *  overall opacity, line width in texture pixels of 128), the small chevron above it in co-op/versus (size, height, bob), and the cross where a tank was destroyed
 *  (most remembered, bar length and width in tiles, darkening of the paint colour, opacity). */
export const MARKS = {
  ring: { size: 1.4, pulse: 0.012, speed: 2.2, lighten: 0.3, inside: 0.05, opacity: 0.32, line: 2.2, max: 8 },
  chevron: { size: 0.1, height: 1.15, bob: 0.03, speed: 3 },
  cross: { max: 24, length: 0.85, width: 0.17, darken: 0.75, opacity: 0.92 },
};

/** Quiet decals painted on the floor once per mission (seeded by the mission number): worn stickers, stencil arrows and a ruler scale along a free edge.
 *  `px` = canvas pixels per tile (lite: `litePx`), `opacity` range, how many of each, and the colours. Never under blocks, crates or holes. */
export const DECALS = {
  px: 48, litePx: 24, opacity: [0.36, 0.58] as const, stickers: 3, arrows: 3, ruler: true, wear: 22, // wear = scuffs per decal
  colors: { star: '#b3382c', care: '#2f5d8a', stamp: '#2f7d52', arrow: '#2a2420', ruler: '#3a2a1c', paper: '#f3e6c8' },
};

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

/** The scout's model (kind 'scout'): `flat` = how much lower than an ordinary tank (scale of the height, on top of its size ratio SCOUT_R / TANK_R), `belt` = width of its belts
 *  (share of an ordinary belt), `barrel` = thickness of its gun (share), `antenna` = length of its two whip antennas (share of the standard mast), `lean` = how far they lean back (rad),
 *  `wedge` = nose wedge (length, height, width as a share of the standard spike). */
export const SCOUT = { flat: 0.86, belt: 0.62, barrel: 0.72, antenna: 1.5, lean: 0.35, wedge: [4.6, 1.5, 6.2] as const };

/** The colours players (and versus bots) can drive in, in order of preference: clearly apart from each other. Keys of TANK_PAINT. */
export const PLAYER_PAINTS = ['player', 'player2', 'player3', 'player4', 'player5', 'player6'] as const;

export type TankPaint = {
  /** main body, darker second tone (lower hull, mantlet), bright trim (stripes, hatch, antenna tip), and decoration */
  body: string; shade: string; trim: string; deco: 'star' | 'target' | 'patch' | 'beacon' | 'pods' | 'hazard' | 'stripes' | 'scope' | 'crown' | 'ghost' | 'spikes' | 'boss' | 'dart';
};
/** Saturated lacquer colours: friend and foe apart at a glance, and every one stands out against the pale birch floor. */
export const TANK_PAINT: Record<string, TankPaint> = {
  player: { body: '#0d6bff', shade: '#0a3fc0', trim: '#eaf2ff', deco: 'star' },
  player2: { body: '#ff8a1c', shade: '#cc5f05', trim: '#fff4e0', deco: 'star' },
  player3: { body: '#1fb24a', shade: '#127a31', trim: '#eaffe8', deco: 'star' },
  player4: { body: '#ff3f9a', shade: '#c21868', trim: '#fff0f7', deco: 'star' },
  player5: { body: '#ffd21a', shade: '#c79d00', trim: '#2a2618', deco: 'star' },
  player6: { body: '#eef1f5', shade: '#a9b1bc', trim: '#20242c', deco: 'star' },
  dummy: { body: '#ff5c9a', shade: '#c92f6c', trim: '#fff1f5', deco: 'target' },
  rust: { body: '#a9501f', shade: '#702f10', trim: '#ffd7a3', deco: 'patch' },
  patrol: { body: '#5f7691', shade: '#3d4f66', trim: '#ffcf33', deco: 'beacon' },
  arrow: { body: '#00b8b0', shade: '#007f7a', trim: '#e6fffd', deco: 'pods' },
  sapper: { body: '#ffc200', shade: '#c28f00', trim: '#22232a', deco: 'hazard' },
  hunter: { body: '#e8142e', shade: '#a30c20', trim: '#ffffff', deco: 'stripes' },
  sniper: { body: '#2fb83a', shade: '#1c8226', trim: '#e9ffd9', deco: 'scope' },
  commander: { body: '#8f3dff', shade: '#5f1ad0', trim: '#ffd34d', deco: 'crown' },
  phantom: { body: '#cfc6ff', shade: '#9a8fe0', trim: '#7a55ff', deco: 'ghost' },
  /** The scout: acid lime (between sapper yellow and sniper green, but this bright and this small nobody mixes them up) with dark racing trim, wedge nose and whip antennas. */
  scout: { body: '#b4e61c', shade: '#6f9a0c', trim: '#1b2107', deco: 'dart' },
  shadow: { body: '#2a2a33', shade: '#16161c', trim: '#ff3355', deco: 'spikes' },
  /** Dark gunmetal-olive with yellow/black warning trim: heavy armour, thick gun. */
  boss: { body: '#4f5848', shade: '#2b3028', trim: '#ffc81a', deco: 'boss' },
};
