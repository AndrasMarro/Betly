// Procedural materials for the diorama: the wooden floor boards, the solid wooden blocks and the cardboard boxes.
// Everything is painted once into canvases (colour, roughness and a normal map from a height field), so there are
// no image files to load. Colours and strengths come from theme.ts (WOOD); the caller disposes the textures.
import type * as THREE_NS from 'three';
import { WOOD, CARTON, type WoodPalette } from './theme';

type THREE = typeof THREE_NS;
type Maps = { map: THREE_NS.Texture; normal: THREE_NS.Texture; rough: THREE_NS.Texture };

// ---------- small helpers ----------
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
}
/** Smooth value noise on a tileable lattice of cell size `cell`. */
function noise2(w: number, h: number, cell: number, rnd: () => number) {
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), g = Float32Array.from({ length: gw * gh }, rnd);
  const at = (x: number, y: number) => g[((y + gh) % gh) * gw + ((x + gw) % gw)];
  return (x: number, y: number) => {
    const fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx, b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
}
const rgb = (THREE: THREE, hex: string) => {
  const c = new THREE.Color(hex).convertLinearToSRGB();
  return [c.r * 255, c.g * 255, c.b * 255];
};
function canvasTex(THREE: THREE, w: number, h: number, data: Uint8ClampedArray<ArrayBuffer>, srgb: boolean) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  cv.getContext('2d')!.putImageData(new ImageData(data, w, h), 0, 0);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** Colour, roughness and height → three textures (the normal map comes from the height by central differences). */
function bake(THREE: THREE, w: number, h: number, colour: Float32Array, rough: Float32Array, height: Float32Array, wrap: boolean): Maps {
  const c = new Uint8ClampedArray(new ArrayBuffer(w * h * 4)), r = new Uint8ClampedArray(new ArrayBuffer(w * h * 4)), n = new Uint8ClampedArray(new ArrayBuffer(w * h * 4));
  const hh = (x: number, y: number) => height[(wrap ? (y + h) % h : Math.min(h - 1, Math.max(0, y))) * w + (wrap ? (x + w) % w : Math.min(w - 1, Math.max(0, x)))];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, j = i * 4;
    c[j] = colour[i * 3]; c[j + 1] = colour[i * 3 + 1]; c[j + 2] = colour[i * 3 + 2]; c[j + 3] = 255;
    r[j] = r[j + 1] = r[j + 2] = rough[i] * 255; r[j + 3] = 255; // three reads roughness from the green channel
    const dx = hh(x - 1, y) - hh(x + 1, y), dy = hh(x, y - 1) - hh(x, y + 1), len = Math.hypot(dx, dy, 1);
    n[j] = (dx / len * 0.5 + 0.5) * 255; n[j + 1] = (-dy / len * 0.5 + 0.5) * 255; n[j + 2] = (1 / len * 0.5 + 0.5) * 255; n[j + 3] = 255;
  }
  const out = { map: canvasTex(THREE, w, h, c, true), rough: canvasTex(THREE, w, h, r, false), normal: canvasTex(THREE, w, h, n, false) };
  if (wrap) for (const t of Object.values(out)) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return out;
}
/** Natural wood at (x, y): long fibres along x, growth rings bent by two layers of noise (no regular waves) and fine
 *  pores. Returns grain 0..1 (1 = dark ring/late wood) and pore 0..1 (1 = the middle of a pore). */
function woodGrain(n1: (x: number, y: number) => number, n2: (x: number, y: number) => number, n3: (x: number, y: number) => number, x: number, y: number, rings: number) {
  const warp = (n1(x * 0.3, y * 0.8) - 0.5) * 22 + (n1(x * 0.9 + 50, y * 1.7) - 0.5) * 8;
  const v = y + warp;
  const r1 = Math.sin(v * rings + n2(x * 0.15, y * 0.5) * 5) * 0.5 + 0.5, r2 = Math.sin(v * rings * 2.3 + 1.7 + n1(x * 0.1, y * 0.3) * 6) * 0.5 + 0.5;
  const fibre = n2(x * 0.06, y * 7), p = n3(x * 0.12, y * 1.3);
  return { g: Math.min(1, Math.pow(r1, 2.5) * 0.62 + r2 * 0.12 + fibre * 0.3), pore: p > 0.8 ? (p - 0.8) / 0.2 : 0 };
}

/** The arena floor: pale boards one tile wide running left to right, staggered joints, fine grain, barely visible seams. */
export function floorBoards(THREE: THREE, cols: number, rows: number, k = WOOD.floorTexel): Maps & { mid: string } {
  const W = cols * k, H = rows * k, rnd = rng(11);
  const n1 = noise2(W, H, 18, rnd), n2 = noise2(W, H, 6, rnd), n3 = noise2(W, H, 2, rnd);
  const light = rgb(THREE, WOOD.floorLight), dark = rgb(THREE, WOOD.floorDark), seam = rgb(THREE, WOOD.seam);
  // each row of boards gets its own joints and a slight tone of its own per board
  const joints: number[][] = [];
  for (let r = 0; r < rows; r++) {
    const js = [], off = Math.floor(rnd() * 4);
    for (let x = off - 6; x < cols + 6; x += 3 + Math.floor(rnd() * 4)) js.push(x * k);
    joints.push(js);
  }
  const colour = new Float32Array(W * H * 3), rough = new Float32Array(W * H), height = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const row = Math.floor(y / k), fy = y % k, js = joints[row];
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let b = 0;
      while (b < js.length - 1 && js[b + 1] <= x) b++;
      const fromJoint = Math.min(x - js[b], (js[b + 1] ?? 1e9) - x);
      const edge = Math.min(fy, k - 1 - fy, fromJoint);
      const seamT = Math.min(1, Math.max(0, WOOD.seamWidth - edge + 0.5)); // crisp, one pixel of anti-aliasing
      const ao = Math.max(0, 1 - (edge - WOOD.seamWidth) / 3) * WOOD.seamShade; // a soft shade beside every joint
      const board = (row * 31 + b * 17) % 7 / 7; // per-board tone
      const { g, pore } = woodGrain(n1, n2, n3, x + b * 97, y + row * 13, 0.34 + board * 0.12);
      const t = Math.min(1, g * WOOD.grain * 1.15 + board * 0.16 + pore * 0.35);
      const bevel = edge < 4 ? (4 - edge) / 4 : 0; // the board edges are slightly rounded down
      for (let c = 0; c < 3; c++) colour[i * 3 + c] = (light[c] * (1 - t) + dark[c] * t) * (1 - ao) * (1 - seamT * WOOD.seamMix) + seam[c] * seamT * WOOD.seamMix;
      rough[i] = WOOD.floorRoughness + g * 0.12 + seamT * 0.1 + pore * 0.1;
      height[i] = -seamT * WOOD.seamDepth - bevel * bevel * 0.4 + g * WOOD.relief - pore * 0.5;
    }
  }
  return { ...bake(THREE, W, H, colour, rough, height, false), mid: WOOD.floorLight };
}

/** Grain for a piece of wood (blocks, frame, tray, table), from a palette in theme.ts (WOOD.*). With `edge` > 0 the border of
 *  the tile is the bevel of the piece: a lighter, worn edge (tiles on every face of a box). `tile` = repeats seamlessly. */
export function woodMaps(THREE: THREE, P: WoodPalette, o: { size?: number; seed?: number; rings?: number; edge?: number; tile?: boolean } = {}): Maps {
  const s = o.size ?? 128, rnd = rng(o.seed ?? 23), n1 = noise2(s, s, 16, rnd), n2 = noise2(s, s, 4, rnd), n3 = noise2(s, s, 2, rnd);
  const light = rgb(THREE, P.light), dark = rgb(THREE, P.dark), edgeC = rgb(THREE, P.edge), edge = o.edge ?? 0, bw = Math.round(s * 0.07);
  const colour = new Float32Array(s * s * 3), rough = new Float32Array(s * s), height = new Float32Array(s * s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const i = y * s + x, { g, pore } = woodGrain(n1, n2, n3, x, y, o.rings ?? 0.4), t = Math.min(1, g * P.grain + pore * 0.35);
    const e = Math.min(x, y, s - 1 - x, s - 1 - y), bev = edge && e < bw ? (1 - e / bw) ** 2 * edge : 0;
    for (let c = 0; c < 3; c++) { const base = light[c] * (1 - t) + dark[c] * t; colour[i * 3 + c] = base + (edgeC[c] - base) * bev; }
    rough[i] = P.roughness + g * 0.1 + pore * 0.1 - bev * 0.12;
    height[i] = g * WOOD.relief * 1.6 - pore * 0.8;
  }
  return bake(THREE, s, s, colour, rough, height, o.tile ?? true);
}

/** The textures of one cardboard box: the lid (tape over the seam), and the sides (`tape` = the two sides the tape tail runs down; the other
 *  two carry a printed arrow). Faces of a box geometry each map 0..1, so the side textures are as tall as the box is (no stretching). */
export function cartonMaps(THREE: THREE, s = 192) {
  const sideH = Math.round((s * CARTON.height) / CARTON.width);
  return { top: cartonFace(THREE, s, s, 'top', 5), side: cartonFace(THREE, s, sideH, 'side', 9), tape: cartonFace(THREE, s, sideH, 'tape', 13) };
}
function cartonFace(THREE: THREE, w: number, h: number, kind: 'top' | 'side' | 'tape', seed: number): Maps {
  const C = CARTON, rnd = rng(seed), n1 = noise2(w, h, 24, rnd), n2 = noise2(w, h, 6, rnd), n3 = noise2(w, h, 2, rnd), nj = noise2(w, h, 3, rnd);
  const light = rgb(THREE, C.light), dark = rgb(THREE, C.dark), edgeC = rgb(THREE, C.edge), crease = rgb(THREE, C.crease), tape = rgb(THREE, C.tape), tapeEdge = rgb(THREE, C.tapeEdge), ink = rgb(THREE, C.ink);
  // a printed "this side up" mark on the plain sides: two arrows and a small bar, drawn once as a mask
  let print: Uint8ClampedArray | null = null;
  if (kind === 'side') {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#fff'; c.strokeStyle = '#fff'; c.lineWidth = w * 0.016;
    for (const ax of [0.36, 0.5]) { const x = w * ax, y = h * 0.66, a = w * 0.05; c.beginPath(); c.moveTo(x, y - a * 1.6); c.lineTo(x + a, y - a * 0.2); c.lineTo(x - a, y - a * 0.2); c.fill(); c.fillRect(x - a * 0.35, y - a * 0.3, a * 0.7, a * 2); }
    c.strokeRect(w * 0.28, h * 0.58, w * 0.30, h * 0.14);
    c.fillRect(w * 0.64, h * 0.62, w * 0.06, h * 0.06); c.fillRect(w * 0.64, h * 0.625 + h * 0.06, w * 0.14, h * 0.012);
    print = c.getImageData(0, 0, w, h).data;
  }
  const bw = Math.round(w * 0.04), tapeHalf = (C.tapeWidth * w) / 2, tailEnd = C.tapeTail * h, yc = C.creaseAt * h;
  const colour = new Float32Array(w * h * 3), rough = new Float32Array(w * h), height = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const t = Math.min(1, n1(x, y) * 0.55 + n2(x, y) * 0.45), fibre = n3(x, y), jit = nj(x * 0.3, y * 2.2); // jit: long fibres
    // corrugation: flutes run across the face, warped a little so they are not ruler straight
    const phase = ((x + (n1(x * 0.5, y * 0.5) - 0.5) * 3) * Math.PI * 2) / C.fluteWidth, flute = 0.5 + 0.5 * Math.sin(phase);
    const e = Math.min(x, y, w - 1 - x, h - 1 - y), bev = e < bw ? (1 - e / bw) ** 2 : 0; // paper edge at the bevels
    let k = 1 + (flute - 0.5) * C.flute + (fibre - 0.5) * 0.12 + (jit - 0.5) * 0.06 - (fibre > 0.86 ? 0.08 : 0), r = C.roughness + (fibre - 0.5) * 0.08, ht = flute * C.fluteRelief + (fibre - 0.5) * C.fibreRelief * 2;
    const col = [0, 0, 0];
    for (let c = 0; c < 3; c++) { const base = light[c] * (1 - t) + dark[c] * t; col[c] = (base + (edgeC[c] - base) * bev * 0.8) * k; }
    // fold line of the lid flap, a shade under it
    if (kind !== 'top') {
      const d = Math.abs(y - yc);
      if (d < 1.3) { for (let c = 0; c < 3; c++) col[c] = col[c] * 0.45 + crease[c] * 0.55; ht -= 2.2; }
      else if (d < 5 && y > yc) { for (let c = 0; c < 3; c++) col[c] *= 1 - 0.1 * (1 - (d - 1.3) / 3.7); }
    }
    // packing tape: over the lid seam, and its tail down the two taped sides
    const inTape = Math.abs(x - w / 2 + (nj(y * 0.4, 3) - 0.5) * 1.2) < tapeHalf && (kind === 'top' || (kind === 'tape' && y < tailEnd + (n2(x, 7) - 0.5) * 5));
    if (inTape) {
      const edge = tapeHalf - Math.abs(x - w / 2), shine = 0.5 + 0.5 * Math.sin((x / w) * 9 + n2(x, y) * 3); // a soft streak of light along the tape
      const end = kind === 'tape' ? tailEnd - y : 99, line = edge < 1.4 || end < 1.4 ? 1 : 0;
      for (let c = 0; c < 3; c++) col[c] = (tape[c] * (0.94 + shine * 0.08) + (light[c] - tape[c]) * 0.1 * fibre) * (1 - line * 0.1) + tapeEdge[c] * line * 0.35;
      if (kind === 'top' && Math.abs(x - w / 2) < 0.9) for (let c = 0; c < 3; c++) col[c] *= 0.82; // the lid seam seen through the tape
      r = C.tapeRoughness + fibre * 0.08; ht = 2.4 + (line ? -0.8 : 0) + shine * 0.2 - bev * 1.5;
    }
    if (print && print[i * 4 + 3] > 40 && !inTape) { const a = print[i * 4 + 3] / 255 * 0.7; for (let c = 0; c < 3; c++) col[c] = col[c] * (1 - a) + ink[c] * a; }
    for (let c = 0; c < 3; c++) colour[i * 3 + c] = col[c];
    rough[i] = r; height[i] = ht - bev * 1.2;
  }
  return bake(THREE, w, h, colour, rough, height, false);
}

/** Lets a material draw only OUTSIDE the holes: the hole cutters (tanks3d.ts) write stencil 1 into their opening,
 *  and anything masked this way is skipped there, so the shaft underneath is visible. Never writes stencil itself. */
export function maskByHoles<M extends THREE_NS.Material>(THREE: THREE, m: M): M {
  m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.NotEqualStencilFunc;
  m.stencilFail = m.stencilZFail = m.stencilZPass = THREE.KeepStencilOp;
  return m;
}

/** Tread print mask for the floor: white where a lug presses in. Drawn with subtractive blending, so the floor is
 *  darkened by mask × instance colour and a black instance colour leaves no trace (that is how prints fade). */
export function treadPrint(THREE: THREE) {
  const w = 64, h = 32, data = new Uint8ClampedArray(new ArrayBuffer(w * h * 4));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = (y * w + x) * 4, lug = x % 16 < 9 ? 1 : 0.35, side = Math.min(y, h - 1 - y) < 3 ? 0.4 : 1;
    const v = 255 * lug * side;
    data[j] = data[j + 1] = data[j + 2] = v; data[j + 3] = 255;
  }
  const t = canvasTex(THREE, w, h, data, false);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
