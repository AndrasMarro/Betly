// Look of the tank diorama in one place: colours, materials, sizes and light. Change a value here and the
// arena is rebuilt with it the next time the game opens; nothing in the game logic reads this file.
//
// The idea: a warm toy diorama on a dark games table. The play mat is a warm apricot sand (light, so every tank
// colour reads well on it), the rim is a deep petrol teal (the complementary colour, so the edge of the
// playing field is unmistakable), with a cream skirting line and mustard-gold accents. Light is a warm key
// light with soft shadows, a cool fill from the other side and a warm back light that rims the edges.

export const ARENA = {
  // ---------- around the diorama ----------
  /** Page/background colour behind everything (also the fog colour in the distance). */
  background: '#1a1220',
  /** The games table the diorama stands on, and the softer pool of light right under it. */
  table: '#24182c',
  tablePool: '#47304f',

  // ---------- play mat ----------
  /** Two warm sand tones that alternate per tile (keep them close: a calm checker, not a chessboard). */
  floorA: '#f4dcae',
  floorB: '#efd09c',
  /** Colour of the pressed seams between tiles and of the fine grain. */
  floorSeam: '#c79559',
  /** 0 = mirror, 1 = completely matt. A play mat is matt. */
  floorRoughness: 0.86,
  /** How deep the seams and grain look (normal map strength). */
  floorRelief: 0.75,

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
    sky: '#fff3df', ground: '#3a2a42', hemisphere: 0.7,
    /** Key light (the only one with shadows): warm, from the front left, high up. */
    key: '#ffe5c0', keyIntensity: 3.3, keyPosition: [-9, 19, 11] as const,
    /** Cool fill from the right so shadow sides are not dead. */
    fill: '#a8d2ff', fillIntensity: 0.5, fillPosition: [11, 6, 5] as const,
    /** Warm back light from behind: draws bright edges on the far side of the rim and blocks. */
    back: '#ff9f78', backIntensity: 1.15, backPosition: [3, 7, -15] as const,
    /** Overall brightness after tone mapping. */
    exposure: 1.05,
  },

  // ---------- shadows ----------
  shadow: {
    mapSize: 2048, // sharper = higher (4096 costs four times the memory)
    bias: -0.00025, // against shadow acne on flat surfaces
    normalBias: 0.03, // against acne on rounded surfaces (blocks, rim)
  },

  // ---------- camera ----------
  /** How steeply the camera looks down (90 = straight down) and its lens. */
  cameraTilt: 55,
  cameraFov: 30,
};

/** The obstacles keep their colours for now (later steps): slate-blue blocks, coral foam blocks, hole rims. */
export const BLOCKS = { wall: '#8ea2c6', foam: '#f08a6e', holeRim: '#e9d3a7' };
