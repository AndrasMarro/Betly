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
    mapSize: 2048, // the sharpest level and the reference for bias / normalBias below; the other levels come from QUALITY.levels (adaptive)
    liteMapSize: 1024, // the light preview mode (createView lite: true)
    bias: -0.0004, // against shadow acne on flat surfaces (floor, block tops), valid at mapSize; smaller maps scale it up (a texel covers more depth)
    normalBias: 0.02, // against acne on rounded surfaces and edges (about one texel at mapSize); scaled like bias; more would lift the shadow off its caster (peter panning)
    radius: 2.2, // blur of the shadow edge in texels at mapSize: hides the texel steps of the map on close-ups (the lower levels set their own, see QUALITY.levels)
    soft: true, // PCFSoftShadowMap (smooth, bilinear filtered edges) instead of plain PCF (QUALITY.levels can turn it off)
    margin: 1.4, // tiles of table beyond the tray that still get the tray's shadow; the shadow camera is fitted to tray + this, no more
    propMargin: 4.2, // the same while the props cast shadows (QualityLevel.propShadows): wide enough for PROPS' farthest items (gap + push + their radius); a bit less density on the field, so it is only used then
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

/** Props on the table around the tray (props.glb: marble columns, pencil, tape roll, ruler, mug, spool, clamp, spinning top, screwdriver, bolt): pure decoration OUTSIDE the tray, so nothing here touches the field or its rim.
 *  They are baked into a few merged meshes (one per material class: marble, steel, lacquer, matt), so they cost 4 draw calls however many there are. Items stand on the table, list order has no meaning, the placement is fixed (no random).
 *  `side` = which side of the tray: n (back), s (front, the camera's side: keep it low), w (left, the key light's side), e (right); `at` = tiles along that side from its middle (n/s: x, w/e: z),
 *  `gap` = tiles of table between the tray's edge and the prop's middle (stay below PROPS.maxGap or the shadow camera does not reach it), `yaw` = degrees, `s` = scale (1 = the GLB: column 1.2 / 1.8 / 2.4 high, tiles).
 *  The key light comes from the front left, so shadows fall to the back right: tall columns stand on the e and n sides (their shadow leaves the tray), the w and s sides only get low things.
 *  Seen from the camera the tray hides most of what stands right behind it: only the tops of the back columns peek over the frame, and wide or tall windows show more of the sides. */
export type PropItem = { name: string; side: 'n' | 's' | 'w' | 'e'; at: number; gap: number; yaw: number; s: number };
export const PROPS = {
  enabled: true,
  maxGap: 3.5,
  /** Extra table (tiles) added to every item's `gap`: moves the whole ring of props outwards into the dark, more air around the tray (the camera still catches them at the edges). */
  push: 0.8,
  /** Factor on every item's `at`: the props spread out along their side a bit more loosely. */
  spread: 1.1,
  /** Least table between the tray's edge and any part of a prop (tiles); an item that reaches closer (a long pencil turned towards the tray) is moved out. */
  clearance: 0.7,
  /** Material classes, chosen from the GLB's own materials: metalness above `metal` = steel, roughness below `gloss` = lacquer / ceramic, the rest = matt. `rough` / `metalness` replace the GLB's values per class.
   *  `byName` overrides that per GLB material: `wood_column` = marble (see `marble`), the brass nut shares the steel mesh (its colour is the GLB's vertex colour, as is the top's paint), plastic handle and painted / varnished wood of the top = lacquer. */
  classes: { metal: 0.5, gloss: 0.4, steel: { rough: 0.32, metalness: 0.9 }, lacquer: { rough: 0.28, metalness: 0 }, matt: { rough: 0.62, metalness: 0 } },
  byName: { wood_column: 'marble', nut_brass: 'steel', screwdriver_handle: 'lacquer', top_wood: 'lacquer', top_paint: 'lacquer' } as Record<string, 'marble' | 'steel' | 'lacquer' | 'matt'>,
  /** The columns' marble (assets.marble, Poly Haven marble_rock_02): diffuse x the GLB's vertex colour (its lightness, flutes darker) x `tint` x `gain` (brightness, above 1 = lighter than the picture), `rough` scales the roughness map,
   *  `normal` = relief strength (0 or `QualityLevel.stoneNormal` off = no normal map), `around` = copies of the texture around a shaft (a whole number, or the seam shows; the columns' UVs are 1 per tile, `circ` = their circumference in UV, from the GLB). */
  marble: { tint: '#e8edf3', gain: 1.6, rough: 0.55, normal: 0.2, around: 2, circ: 2.26 },
  /** Lightness spread per item (+/-): so equal props are not twins. */
  shade: 0.06,
  items: [
    // east (right): the tall ones, their shadows fall away from the tray
    { name: 'prop_column_l', side: 'e', at: -5.8, gap: 2.0, yaw: 0, s: 1 },
    { name: 'prop_column_m', side: 'e', at: 0.6, gap: 2.5, yaw: 30, s: 1 },
    { name: 'prop_column_s', side: 'e', at: 5.4, gap: 1.8, yaw: 70, s: 1 },
    { name: 'prop_tape_roll', side: 'e', at: -2.3, gap: 1.5, yaw: 15, s: 1.3 },
    { name: 'prop_pencil', side: 'e', at: 3.1, gap: 1.5, yaw: 80, s: 1.2 },
    { name: 'prop_top', side: 'e', at: 7.4, gap: 1.4, yaw: 25, s: 1.3 },
    // north (back): columns peek over the frame
    { name: 'prop_column_m', side: 'n', at: -8.5, gap: 1.8, yaw: 10, s: 1 },
    { name: 'prop_column_l', side: 'n', at: -3, gap: 2.4, yaw: 55, s: 1 },
    { name: 'prop_column_s', side: 'n', at: 2.6, gap: 1.6, yaw: 20, s: 1 },
    { name: 'prop_column_m', side: 'n', at: 7, gap: 2.2, yaw: 90, s: 1 },
    { name: 'prop_ruler', side: 'n', at: 11.5, gap: 1.2, yaw: 8, s: 1.1 },
    { name: 'prop_mug', side: 'n', at: 4.8, gap: 1.3, yaw: 200, s: 1.2 },
    { name: 'prop_spool', side: 'n', at: -6, gap: 1.2, yaw: 40, s: 1.2 },
    { name: 'prop_clamp', side: 'n', at: -0.2, gap: 1.2, yaw: 160, s: 1.1 },
    // west (left): low things, the light comes from here
    { name: 'prop_column_s', side: 'w', at: -4.5, gap: 2.5, yaw: 130, s: 1 },
    { name: 'prop_screwdriver', side: 'w', at: 0.4, gap: 1.4, yaw: 100, s: 1.2 },
    { name: 'prop_mug', side: 'w', at: 5, gap: 1.8, yaw: 120, s: 1.2 },
    { name: 'prop_bolt', side: 'w', at: -7.2, gap: 1.3, yaw: 62, s: 1.3 },
    { name: 'prop_pencil', side: 'w', at: 7.3, gap: 1.3, yaw: 95, s: 1.2 },
    // south (front): only low and flat
    { name: 'prop_ruler', side: 's', at: -5, gap: 1.6, yaw: 172, s: 1.1 },
    { name: 'prop_top', side: 's', at: 2.6, gap: 1.7, yaw: 20, s: 1.4 },
    { name: 'prop_bolt', side: 's', at: 5.8, gap: 1.6, yaw: 140, s: 1.3 },
    { name: 'prop_tape_roll', side: 's', at: 9, gap: 1.6, yaw: 0, s: 1.3 },
    { name: 'prop_spool', side: 's', at: -10.5, gap: 1.5, yaw: 75, s: 1.2 },
  ] as PropItem[],
};

/** The destructible blocks ('c' in the game): cardboard boxes from a baked GLB (kraft paper, packing tape over the lid seam), see
 *  scripts/blender and tanks3d/assets.ts. The GLB has four variants (single a/b 0.94 × 0.94, long 2 × 1, big 2 × 2 tiles); the variation per box is set here. */
export const CARTON = {
  width: 0.94, height: 1.2, // footprint (tiles, at most 1) and height: clearly taller than a tank (as modelled in the GLB)
  /** Strength of the paper's normal map. */
  normal: 0.9,
  /** Variation per box: random turn (radians) of a single box, lightness spread, height spread (share). */
  yaw: 0.1, tint: 0.07, heightVar: 0.07,
  /** How far a piece may sit off the middle of its cell(s) and how far it is turned when it covers more than one cell (tiles / share of `yaw`). A box is 0.94 wide in a cell of 1, so single boxes can only move a hair. */
  shift: 0.025, groupShift: 0.02, groupYaw: 0.5,
  /** Pieces and scraps of a burst box. */
  chunks: ['#c8945a', '#b98348', '#d6a56b', '#a87440', '#dcb07a'],

  // ---------- the mix: purely visual (the game still treats every cell on its own); a hash of the mission and the cell decides, so every view and every round of a mission looks the same ----------
  // To add a box from carton.glb: give its node `carton_<name>` (and list it in CARTON_VARIANTS / CARTON_OPTIONAL in assets.ts), then give it a weight here. Names missing from the GLB are skipped.
  /** A free cell on its own (or what is left of a group): weights of the 1×1 variants (0 = not used). `stained` = a stained box, `stack` = two boxes stacked, `tall` = a high one (1.4), `pair` = two small boxes in one cell (0.75 high).
   *  `small` (0.4 high) and `flat` (0.3) stay at 0 here: they only ever sit ON another box (`topper`); on their own, shells flying at about 0.65 would pass over a box nobody could see them clear. */
  singles: { a: 3.4, b: 3.4, stained: 1.2, stack: 1, tall: 2, pair: 2.4, small: 0, flat: 0 } as Record<string, number>,
  /** A small box on top of a box (looks like a stack: a 1-box with a small one on it): per base box the chance that it carries one (names not listed never do; dented and torn count as the box they were,
   *  so a blast does not hand out new tops), `pieces` = weights of what sits on it (from the GLB: small = a 0.55 box, flat = a low 0.94 one; names it lacks are skipped). The top is turned by up to `yaw` radians
   *  and slid around on the lid as far as it stays within `overhang` tiles of the box's edge (a flat one hardly moves: it is as big as the lid). All of it is only drawn: cells, hits and shells see the box alone. */
  topper: { chance: { a: 0.42, b: 0.42, stained: 0.3, long: 0.3 } as Record<string, number>, pieces: { small: 3, flat: 1.5 } as Record<string, number>, yaw: 0.7, overhang: 0.03 },
  /** Two free neighbouring cells drawn as one piece: weights of the 2×1 variants (the long side lies along the pair). */
  pairs: { long: 1 } as Record<string, number>,
  /** Share of free neighbouring pairs that become one piece (otherwise two singles), and share of free 2×2 areas that get one of the `blocks` layouts (otherwise they fall back to pairs and singles). */
  pair: 0.42, block: 0.7,
  /** Layouts of a free 2×2 area, picked by weight and turned by a quarter turn chosen by the hash. A piece = what it is (`big` = the 2×2 box, `pair` / `single` = drawn from the tables above, any other name = that variant) and the cells it covers (x, y in 0..1). */
  blocks: [
    { w: 2, pieces: [{ m: 'big', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] }] }, // one big box
    { w: 3, pieces: [{ m: 'pair', cells: [[0, 0], [1, 0]] }, { m: 'pair', cells: [[0, 1], [1, 1]] }] }, // two long boxes side by side
    { w: 3, pieces: [{ m: 'pair', cells: [[0, 0], [1, 0]] }, { m: 'single', cells: [[0, 1]] }, { m: 'single', cells: [[1, 1]] }] }, // one long box, two singles
    { w: 3, pieces: [{ m: 'single', cells: [[0, 0]] }, { m: 'single', cells: [[1, 0]] }, { m: 'pair', cells: [[0, 1], [1, 1]] }] }, // the same, long box on the other side
    { w: 2, pieces: [{ m: 'single', cells: [[0, 0]] }, { m: 'single', cells: [[1, 0]] }, { m: 'single', cells: [[0, 1]] }, { m: 'single', cells: [[1, 1]] }] }, // four singles
  ] as { w: number; pieces: { m: string; cells: number[][] }[] }[],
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

/** Phantom look (the AI phantom and a human with the phantom skin): it fades with Tank.seen. `min` = least opacity of any other phantom (only its tread marks give it away),
 *  `own` = least opacity of the phantom you drive yourself (the view's `meId`, or the tank at the cross hair's origin), so you never lose sight of your own tank. */
export const GHOST = { min: 0.03, own: 0.32 };

/** A stunned plough (Tank.stun > 0, game event 'stun'): `stars` yellow stars circle above its turret (`radius` model units, `height` above the floor in model units, `speed` rad/s, `size` tiles, `halo` = glow around each star (tiles), `bob` = how far they bob,
 *  `color` / `outline` = star and its dark outline, `pool` = most star sprites on screen), the model sways (`wobble` = pitch rad at `wobbleSpeed`, `shake` = yaw rad at `shakeSpeed`), the work lights and lens are off
 *  (`flicker` rad/s: now and then they flicker back on at `flickerK` while the sine is above `flickerAt`) and `sparks` per second jump off its deck. The effect blends in and out over `fade` s.
 *  The moment the stun starts: a light flash, `hit.sparks` spark lines, `hit.dust` puffs of floor dust and a small camera jolt `hit.kick` (tiles). */
export const STUN = {
  fade: 0.18, pool: 32, stars: 3, radius: 0.34, height: 1.0, speed: 5.2, size: 0.34, halo: 0.45, bob: 0.04, color: '#ffe14a', outline: '#3b2a00',
  wobble: 0.05, wobbleSpeed: 15, shake: 0.045, shakeSpeed: 33, flicker: 23, flickerAt: 0.82, flickerK: 0.4, sparks: 8, sparkColors: ['#fffbe0', '#ffb22a'] as const,
  hit: { flash: 1.3, sparks: 10, dust: 6, dustSize: [0.15, 0.5] as const, dustColors: ['#8a7860', '#d8cdbd'] as const, kick: 0.08 },
};

/** The scout announcing its shot (Tank.windup, game event 'aim', it stands still for SCOUT_AIM_T s): a laser line on the floor from the muzzle along the turret to the first wall, thin and weak at first and
 *  growing to `width` tiles / full `alpha`, blinking faster and faster (`blink` Hz from .. to); `height` above the floor; a glow at the muzzle (`halo` tiles) and a spot where it ends (`spot` tiles); `pool` = most lines at once. */
export const WINDUP = {
  pool: 8, color: '#ff3a2c', height: 0.06, width: [0.12, 0.3] as const, alpha: [0.7, 1.6] as const, blink: [9, 26] as const, halo: [0.8, 1.9] as const, haloAlpha: 0.95, spot: 0.9, spotStrength: 0.9, step: 3,
};

/** Blocks and crates the boss wears down (World.blockHp, events 'crack', 'blockbreak', 'crush').
 *  `crack` = cracks in the wood of a tin block ('#'), drawn by the block material itself (a cell pattern in object space, so every shape gets them): `scale` cells per tile, `width` of a line (share of a cell),
 *  `edge` = how many of the cell edges are a crack at stage 1, 2 and 3 (the share grows), `color` of the gap, `strength` of its darkness, `rim` / `rimK` = pale splinters along the lines (from stage 2),
 *  `dark` = how much darker (lightness) the whole block gets per stage.
 *  `chip` = a new crack stage: `chips` dark splinters flung out, `dust` puffs, `kick` = camera jolt (tiles); `press` = the boss pressing on a wall: a jolt `kick` while the wear grows, a puff of `dust` at most every `gap` s.
 *  `break` = the block gives way: flat `chunks` of wood (thrown at `speed`), `splinters` dots, `dust` puffs (size range, opacity, colours from/to; the dust of a crack stage and of pressing uses the same colours), a flash, a jolt `kick`; `wood` = colours of chunks and splinters, `scrap` = the colour of the wood scraps on the floor (debris kind 'wood').
 *  `carton` = a crate under the boss's pressure: it squashes by `press` of its height and bulges by `bulge` (share) while the wear (0..1) grows, shakes by `shake` tiles while it is pressed, shows the torn box from `torn` wear on. */
export const WALLS = {
  crack: { scale: 1.7, width: 0.075, edge: [0.16, 0.36, 0.62] as const, color: '#150b05', strength: 0.92, rim: '#ffe3b0', rimK: 0.55, dark: 0.035 },
  chip: { chips: 7, dust: 3, kick: 0.05 },
  press: { kick: 0.035, gap: 0.16, dust: 2 },
  break: { chunks: 7, speed: 2.6, splinters: 14, dust: 9, dustSize: [0.25, 0.8] as const, dustAlpha: 0.7, dustColors: ['#7a6446', '#d8cdbd'] as const, flash: 1.1, kick: 0.1 },
  wood: ['#d8b886', '#c0a076', '#b98f70', '#e6d3a8'] as readonly string[], scrap: '#c8a46e',
  carton: { press: 0.32, bulge: 0.07, shake: 0.014, torn: 0.55 },
};

/** The enemy list pictures (tankPictures): `span` = tiles of floor in view across the picture (smaller = the tank fills more; ~0.75 of the width),
 *  body angle of the pose and the turret's extra turn (game angles: a bit towards the viewer shows the front and a flank), `background` = the plain light backdrop the tank stands on,
 *  `lift` = how far (tiles) the view moves up the floor so the tank, which rises above its feet, sits in the middle. The boss is framed `span` times its size ratio. */
export const PICTURE = { span: 1.75, body: 0.62, turret: 0.2, background: '#d8d3ca', lift: 0.3, wide: { dozer: 1.3 } as Record<string, number> }; // wide: extra framing for kinds that reach far out (the dozer's blade)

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
  /** Ambient occlusion: render size (1 = full, 0.5 = half), reach in tiles, how much it darkens (1 = as computed), samples. */
  aoScale: 0.5, aoRadius: 0.55, aoIntensity: 0.9, aoSamples: 12,
  /** Phones and tablets skip the occlusion pass (costly on mobile GPUs); the soft decals under tanks stay. */
  aoOffOnTouch: true,
  /** Bloom: strength, radius, threshold (linear brightness above which things glow; the lit floor stays below it). */
  bloomStrength: 0.25, bloomRadius: 0.4, bloomThreshold: 1.05,
  /** Additive particles (fire, sparks) are multiplied by this so they climb above the threshold; only applied while bloom runs. */
  glowGain: 1.25,
};

/** Adaptive quality: the renderer measures its own frame rate over a sliding window and steps through `levels` (0 = best). It never asks the browser what the machine is
 *  (hardwareConcurrency / deviceMemory are faked by privacy browsers such as Brave) and never reads pixels back; only the frame times count.
 *  Level fields: `pixelRatio` = highest canvas pixel ratio (fill rate is the main cost: 1.5 → 1 is 2.2× fewer pixels), `shadowMap` = shadow map size, `shadowSoft` = PCFSoft (else plain PCF),
 *  `shadowRadius` = blur of the shadow edge in texels, `shadowEvery` = the shadow map is redrawn every n-th frame (2 = tanks' shadows trail a frame behind), `post` = post processing (only
 *  matters when POST.ao / POST.bloom is on), `particles` = share of the particles of every effect, `tracks` = share of the tread prints, `lumps` = fireballs per big blast (at most
 *  FX.fireball.lumps), `blastLights` = the two warm point lights of explosions (every lit material pays for them), `propShadows` = the table props cast shadows (off: they are still drawn, and the shadow map covers only the tray, denser), `stoneNormal` = the marble columns keep their normal map (off: smooth, one texture fewer per pixel). Pictures and light previews (lite) always run at their fixed settings. */
// (shadowRadius with shadowSoft off: the plain filter takes 3×3 taps `radius` texels apart, so 1 = a smooth edge, more = a dither pattern, and the low maps show it)
export type QualityLevel = { name: string; pixelRatio: number; shadowMap: number; shadowSoft: boolean; shadowRadius: number; shadowEvery: number; post: boolean; particles: number; tracks: number; lumps: number; blastLights: boolean; propShadows: boolean; stoneNormal: boolean };
export const QUALITY = {
  levels: [
    { name: 'high', pixelRatio: 1.5, shadowMap: 2048, shadowSoft: true, shadowRadius: 2.2, shadowEvery: 1, post: true, particles: 1, tracks: 1, lumps: 4, blastLights: true, propShadows: true, stoneNormal: true },
    { name: 'mid', pixelRatio: 1.25, shadowMap: 1024, shadowSoft: true, shadowRadius: 2, shadowEvery: 1, post: true, particles: 0.75, tracks: 0.75, lumps: 3, blastLights: true, propShadows: true, stoneNormal: true },
    { name: 'low', pixelRatio: 1, shadowMap: 1024, shadowSoft: false, shadowRadius: 1, shadowEvery: 1, post: false, particles: 0.5, tracks: 0.5, lumps: 2, blastLights: true, propShadows: true, stoneNormal: true },
    { name: 'min', pixelRatio: 0.75, shadowMap: 512, shadowSoft: false, shadowRadius: 1, shadowEvery: 2, post: false, particles: 0.3, tracks: 0.3, lumps: 1, blastLights: false, propShadows: false, stoneNormal: false },
  ] as QualityLevel[],
  /** Frame rate watch: the average over the last `window` frames (frames longer than `ignore` s, a hidden tab or a pause, are skipped; it counts once it covers `span` s) is judged every `check` s.
   *  Below `down` fps for `downFor` s: one level down. At or above `up` fps for `upFor` s: one level up, but not within `lock` s of the last step; a step up that has to be taken back
   *  within `lock` s doubles that lock (up to `lockMax`), so the level does not flicker between two steps. After a step `settle` s of frames are not counted (new shaders compile, buffers resize). */
  fps: { window: 90, span: 1.5, ignore: 1, check: 0.5, down: 48, up: 57, downFor: 3, upFor: 15, settle: 1.5, lock: 20, lockMax: 240 },
  /** First level: a coarse pointer (phone, tablet) starts at level index `coarse`, any screen whose canvas would have more than `bigPixels` device pixels starts one level lower. */
  start: { coarse: 1, bigPixels: 3.2e6 },
  /** The level the machine settled at is remembered in localStorage under this key and used as the next start; `?q=high|mid|low|min` in the address fixes the level (no adaptation). */
  store: 'betly.tanks.quality', param: 'q',
};

/** The dozer (kind 'dozer', the plough tank): a heavy, wide hull on broad belts under heavy side skirts, a big curved blade (moldboard with ribs, push arms, rams and a warning-striped face) in front,
 *  a squat turret with a thick short gun and two exhaust stacks. `scale` = size on top of the game's hit circle (radiusOf / TANK_R). Hull `length`, `width`, `top` (height of the deck), the belts `gap` (distance
 *  between the centres) and `belt` (width) are model units like TANK's. Blade: `width`, `height`, how far its cutting edge reaches ahead of the hull (`reach`), `bend` = how far the wings curve forwards
 *  (x += bend * z²), `curl` = how far the top leans back (model units), `thick`, `stripes` = how many yellow/black stripes across it, `ribs` = vertical ribs on its face.
 *  Effects, all derived from the game's state: a shell swallowed by the shield (a small boom in front of a dozer) = `clang` sparks (`cone` = half angle, rad, of what counts as in front; `sparks`, spark colour from TANK paint,
 *  `flash` size, `chips` = dark metal chips); a mine that disappears next to a dozer without a blast = `defuse` puff (`dust` puffs, `sparks`, `reach` = px around the dozer); while it sprints (Tank.sprint)
 *  its stacks puff dark smoke every `gap` s and its belts kick up `dust` floor dust. */
export const DOZER = {
  scale: 1,
  hull: { length: 0.9, width: 0.74, top: 0.46 }, gap: 0.68, belt: 0.25,
  blade: { width: 1.06, height: 0.48, reach: 0.58, bend: 0.22, curl: 0.12, thick: 0.045, stripes: 5, ribs: 4 },
  clang: { cone: 1.25, sparks: 9, flash: 1.2, chips: 3, y: 0.45, glow: ['#ffffff', '#ffd27a'] as const, chip: '#2a2622' },
  defuse: { dust: 6, sparks: 8, reach: 44, flash: 0.9, dustColors: ['#8a7860', '#d8cdbd'] as const },
  sprint: { gap: 0.07, smokeSize: [0.1, 0.45] as const, dust: 2, smoke: ['#1e1c1b', '#7e776e'] as const, floor: ['#a99b86', '#e2d9c8'] as const, belt: [-0.5, 0.34] as const },
  /** Add-on parts of the model, all in model units (x ahead, y up, z sideways; `side` = mirrored left/right). `clang.y` = height of the ringing flash (x kindSize); `sprint.belt` = where the belt dust starts (x, |z|).
   *  skirt: `count` armour plates (`plate` w, h, d) from `x0` every `step`, at height `y` (from the belt's top) and `out` from the belt, two rivets at `rivets` (x) standing `rivetOut` proud. fender: `thick`, `wider` than the belt.
   *  tub: lower hull `height`, `wider` than the gap. arm (push arm `size`, `at` x, y, `inset` from the hull's half width), bracket (`size`, `at` x, y, |z|), ram (hydraulic: `at` x, y, |z|, `rod` x, y, `tilt` rad, `r`/`len` of
   *  cylinder and rod), stack (`at` x, |z|, `rise` above the deck, `capRise`, `r` = [top, bottom], `len`, `cap` = [r top, r bottom, h]), guard (visor over the engine: `size`, `at` x, rise above the deck), deck (plate on the engine deck: x, rise, |z|). */
  parts: {
    skirt: { count: 5, x0: -0.4, step: 0.2, y: -0.045, out: 0.024, plate: [0.19, 0.17, 0.034] as const, rivets: [-0.065, 0.065] as const, rivetOut: 0.017 },
    fender: { thick: 0.03, wider: 0.05 },
    tub: { height: 0.14, wider: 0.02 },
    arm: { size: [0.4, 0.075, 0.085] as const, at: [0.36, 0.21] as const, inset: 0.02 },
    bracket: { size: [0.07, 0.08, 0.07] as const, at: [0.5, 0.44, 0.18] as const },
    ram: { at: [0.32, 0.385, 0.18] as const, rod: [0.43, 0.42] as const, tilt: 0.3, r: 0.03, len: 0.15, rodR: 0.016, rodLen: 0.16 },
    stack: { at: [-0.36, 0.2] as const, rise: 0.14, capRise: 0.3, r: [0.03, 0.036] as const, len: 0.3, cap: [0.044, 0.034, 0.03] as const },
    guard: { size: [0.16, 0.05, 0.36] as const, at: -0.33, rise: 0.03 },
    deck: { x: -0.2, rise: 0.014, z: 0.27 },
  },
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
  body: string; shade: string; trim: string; deco: 'star' | 'target' | 'patch' | 'beacon' | 'pods' | 'hazard' | 'stripes' | 'scope' | 'crown' | 'ghost' | 'spikes' | 'boss' | 'dart' | 'plough';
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
  /** The dozer: deep construction orange (apart from the player's bright orange by its darker, redder tone and from the sapper's yellow), dark hazard-yellow trim; its blade wears yellow/black warning stripes. */
  dozer: { body: '#f06a0c', shade: '#9a3a05', trim: '#ffcc1a', deco: 'plough' },
  shadow: { body: '#2a2a33', shade: '#16161c', trim: '#ff3355', deco: 'spikes' },
  /** Dark gunmetal-olive with yellow/black warning trim: heavy armour, thick gun. */
  boss: { body: '#4f5848', shade: '#2b3028', trim: '#ffc81a', deco: 'boss' },
};
