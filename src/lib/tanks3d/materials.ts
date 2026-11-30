// Procedural materials for the diorama: the walnut table (everything else uses baked textures, see assets.ts) and a few helpers.
// Painted once into canvases (colour, roughness and a normal map from a height field). Colours and strengths come
// from theme.ts; the caller disposes the textures.
import type * as THREE_NS from 'three';
import { WOOD, DECALS, type WoodPalette } from './theme';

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

/** Paints the floor decals of one mission into a canvas covering the field (`px` pixels per tile; canvas top = far edge): worn stickers (star, a "fragile" glass,
 *  an approval stamp), stencil arrows and a ruler scale along a free side edge. Seeded by `seed` (the mission), placed only where the cell and its eight neighbours
 *  are free ('.' in the grid), so never under blocks, crates, holes or spawn points. Colours and amounts: theme.ts DECALS. */
export function paintDecals(c: CanvasRenderingContext2D, grid: string[][], seed: number, px: number) {
  const rows = grid.length, cols = grid[0].length, D = DECALS, K = D.colors, rnd = rng(seed * 7919 + 13), r2 = (a: number, b: number) => a + rnd() * (b - a);
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  const free = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows && grid[y][x] === '.';
  const used = new Uint8Array(cols * rows);
  const spot = () => {
    for (let i = 0; i < 160; i++) {
      const x = 1 + Math.floor(rnd() * (cols - 2)), y = 1 + Math.floor(rnd() * (rows - 2));
      let ok = true;
      for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1; dx++) if (!free(x + dx, y + dy) || used[(y + dy) * cols + x + dx]) { ok = false; break; }
      if (!ok) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) used[(y + dy) * cols + x + dx] = 1;
      return { x: x + 0.5 + r2(-0.12, 0.12), y: y + 0.5 + r2(-0.12, 0.12) };
    }
    return null;
  };
  const scuff = (w: number, h: number) => { // worn spots and scratches: erase a little of what was just painted
    c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 1;
    for (let i = 0; i < D.wear; i++) {
      c.fillStyle = `rgba(0,0,0,${r2(0.35, 0.9)})`;
      const x = r2(-w / 2, w / 2), y = r2(-h / 2, h / 2);
      if (i % 4 === 0) { c.save(); c.translate(x, y); c.rotate(r2(0, 3)); c.fillRect(0, 0, r2(0.1, 0.3) * px, 0.012 * px + 0.4); c.restore(); } else { c.beginPath(); c.arc(x, y, r2(0.012, 0.045) * px, 0, 6.3); c.fill(); }
    }
    c.globalCompositeOperation = 'source-over';
  };
  // everything below is drawn in tiles (scaled), the scuffs in pixels
  const decal = (at: { x: number; y: number }, rot: number, size: number, draw: () => void) => {
    c.save(); c.translate(at.x * px, at.y * px); c.rotate(rot);
    c.save(); c.globalAlpha = r2(D.opacity[0], D.opacity[1]); c.scale(px, px); draw(); c.restore();
    scuff(size * px, size * px);
    c.restore();
  };
  const poly = (pts: number[][]) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
  const sticker = [
    () => { // a star on a round sticker
      c.fillStyle = K.star; c.beginPath(); c.arc(0, 0, 0.42, 0, 6.3); c.fill();
      c.strokeStyle = K.paper; c.lineWidth = 0.025; c.beginPath(); c.arc(0, 0, 0.36, 0, 6.3); c.stroke();
      c.fillStyle = K.paper; poly(Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.1 : 0.26; return [Math.cos(a) * r, Math.sin(a) * r]; })); c.fill();
    },
    () => { // "fragile": a glass with a crack on a square label
      c.fillStyle = K.paper; c.strokeStyle = K.care; c.lineWidth = 0.045; c.beginPath(); c.roundRect(-0.36, -0.36, 0.72, 0.72, 0.08); c.fill(); c.stroke();
      c.fillStyle = K.care; poly([[-0.17, -0.24], [0.17, -0.24], [0.09, 0], [0.02, 0.05], [0.02, 0.19], [0.12, 0.23], [0.12, 0.29], [-0.12, 0.29], [-0.12, 0.23], [-0.02, 0.19], [-0.02, 0.05], [-0.09, 0]]); c.fill();
      c.strokeStyle = K.paper; c.lineWidth = 0.03; c.beginPath(); c.moveTo(-0.08, -0.24); c.lineTo(0, -0.14); c.lineTo(-0.04, -0.08); c.lineTo(0.05, 0); c.stroke();
    },
    () => { // an approval stamp: double ring and a tick
      c.strokeStyle = K.stamp; c.lineWidth = 0.045; c.beginPath(); c.arc(0, 0, 0.4, 0, 6.3); c.stroke();
      c.lineWidth = 0.02; c.beginPath(); c.arc(0, 0, 0.32, 0, 6.3); c.stroke();
      c.lineWidth = 0.075; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(-0.17, 0.01); c.lineTo(-0.04, 0.14); c.lineTo(0.19, -0.14); c.stroke();
    },
  ];
  for (let i = 0; i < D.stickers; i++) { const at = spot(); if (at) decal(at, r2(-0.5, 0.5), 0.9, sticker[i % sticker.length]); }
  for (let i = 0; i < D.arrows; i++) { // a stencilled arrow: the gaps are where the stencil's bridges were
    const at = spot();
    if (at) decal(at, Math.floor(rnd() * 4) * (Math.PI / 2) + r2(-0.08, 0.08), 1, () => {
      c.fillStyle = K.arrow; poly([[-0.46, -0.1], [0.1, -0.1], [0.1, -0.23], [0.48, 0], [0.1, 0.23], [0.1, 0.1], [-0.46, 0.1]]); c.fill();
      c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; c.fillRect(-0.18, -0.3, 0.035, 0.6); c.fillRect(0.19, -0.3, 0.035, 0.6); c.globalCompositeOperation = 'source-over';
    });
  }
  if (D.ruler) { // the longest free stretch along the right or left edge (the left one lies in the frame's shadow, the near and far ones hide behind the frame), up to ten tiles; ticks point into the field
    let best = { len: 0, at: 0, col: 0 };
    for (const col of [cols - 1, 0]) for (let y = 0, run = 0; y <= rows; y++) {
      if (y < rows && grid[y][col] === '.') run++; else { if (run > best.len) best = { len: run, at: y - run, col }; run = 0; }
    }
    if (best.len >= 6) {
      const n = Math.min(10, best.len - 1), right = best.col > 0, start = (best.at + 0.5 + (best.len - 1 - n) / 2) * px;
      c.save(); c.translate((right ? cols - 0.12 : 0.12) * px, right ? start + n * px : start); c.rotate(right ? -Math.PI / 2 : Math.PI / 2); // local x runs along the edge
      c.globalAlpha = r2(D.opacity[0], D.opacity[1]); c.strokeStyle = c.fillStyle = K.ruler; c.lineWidth = Math.max(1, px * 0.025);
      c.beginPath(); c.moveTo(0, 0); c.lineTo(n * px, 0); c.stroke();
      c.font = `${Math.round(px * 0.17)}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'bottom';
      for (let k = 0; k <= n * 10; k++) {
        const len = k % 10 === 0 ? 0.2 : k % 5 === 0 ? 0.13 : 0.07;
        c.beginPath(); c.moveTo((k / 10) * px, 0); c.lineTo((k / 10) * px, -len * px); c.stroke();
        if (k % 10 === 0) c.fillText(String(k / 10), (k / 10) * px, -0.22 * px);
      }
      c.globalAlpha = 1; c.translate((n * px) / 2, -0.15 * px); scuff(n * px, 0.3 * px);
      c.restore();
    }
  }
}
