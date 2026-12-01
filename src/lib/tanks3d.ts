// The 3D view of the tank game: a wooden toy-box diorama on a dark studio table, drawn with three.js (PBR, optional post processing).
// It only READS the game world (games/tanks.ts) every frame; physics, AI and missions never depend on it.
// Arena pixels (cols × rows tiles of 40 px, 800 × 560 by default; small and large worlds are bigger or smaller) map to scene units of one tile: x → X, y → Z, height is Y.
// Effects (muzzle flash, sparks, explosions, smoke) come from what changes between two frames.
import type * as THREE_NS from 'three';
import { T, COLS, ROWS, SIZES, TANK_R, BOSS_R, SCOUT_R, SPEC, KIND_OF, FLARE_R, BLOCK_HP, BLOCK_STAGE, SCOUT_AIM_T, newWorld, shellPath, radiusOf, skinOf, wallWear, type World, type Kind } from '../games/tanks';
import { buildArena, type Arena } from './tanks3d/arena';
import { ARENA, HOLES, TANK, TANK_PAINT, IDLE_BREATH, WOOD, BLOCK, BLOCK_SHAPES, CARTON, CARTON_MARKS, SHELL, TRACKS, FX, GLOW, POST, AIM, MARKS, DECALS, SCUFF, BOSS, PICTURE, CARTON_DAMAGE, LOBBY, SCOUT, FLARE, RAM, WOUND, QUALITY, DOZER, GHOST, STUN, WINDUP, WALLS } from './tanks3d/theme';
import { treadPrint, maskByHoles, paintDecals } from './tanks3d/materials';
import { loadAssets, BLOCK_PIECES } from './tanks3d/assets';
import { tankKit, gunGeometry, kindSize, type TankModel } from './tanks3d/tank';

type THREE = typeof THREE_NS;
export type RenderOpts = {
  /** Id of the second player's tank (drawn orange) when its `paint` is not set. */
  p2Id?: number;
  /** The cross hair in arena pixels, drawn on the floor with a line of dots from `from` (the player's tank; the line takes that tank's paint colour). */
  aim?: { x: number; y: number; from?: { x: number; y: number; turret: number } } | null;
  /** Film mode for the guide: frame a band of `w` arena pixels around (x, y) instead of the whole arena. */
  focus?: { x: number; y: number; w: number } | null;
  /** Light pulse for the lobby (slow camera drift). */
  idle?: boolean;
  /** Stand still: effects, animations and the internal clock stop (particles, fire, shock waves, pieces, gun recoil, reticle, flag, pulses, blinking), no camera shake and no idle breath. The scene is still drawn (and resized). */
  freeze?: boolean;
  /** Id of the tank the local player drives. A phantom (skin) is never fully invisible to its own driver (theme.ts: GHOST.own). Without it the tank at the origin of `aim.from` counts as yours. */
  meId?: number;
};
export type View3D = {
  render(w: World, o?: RenderOpts): void;
  /** Screen point → arena pixels, always inside the arena. */
  pick(clientX: number, clientY: number): { x: number; y: number };
  /** Arena pixels per screen pixel at the middle of the arena (for pointer lock movement). */
  unitsPerPx(): number;
  /** Clears every running effect and mark (particles, fire, pieces, tread prints, scorch, crosses, ...) as if a new round began. render() does this by itself
   *  when `w.mission` changes or `w.t` jumps back; call it for anything else that restarts a round. */
  reset(): void;
  /** The current quality level (theme.ts: QUALITY): `level` = index (0 = best), `name`, the measured `fps` (0 until the first window is full), `fixed` = set by ?q= (no adaptation), `pixelRatio` in use. The same object every time. */
  quality(): { level: number; name: string; fps: number; fixed: boolean; pixelRatio: number };
  /** What the last frame cost: draw calls, triangles and the geometries / textures alive (three's renderer.info). The same object every time. */
  stats(): { calls: number; triangles: number; geometries: number; textures: number };
  dispose(): void;
};

const BS = BOSS_R / TANK_R; // the boss is this much bigger than an ordinary tank (model, tread prints, cross)
const SR = SCOUT_R / TANK_R; // and the scout this much smaller
const beltOf = (bk: number) => (bk > 1 ? bk * TRACKS.bossWide : bk < 1 ? bk * SCOUT.belt : 1); // width of the tread prints: the boss's are wide, the scout's narrow
const sizeOf = kindSize; // (boss, scout and dozer have their own size)

let lib: Promise<{
  THREE: THREE;
  RoundedBoxGeometry: typeof import('three/examples/jsm/geometries/RoundedBoxGeometry.js').RoundedBoxGeometry;
  mergeGeometries: typeof import('three/examples/jsm/utils/BufferGeometryUtils.js').mergeGeometries;
}> | null = null;
const load = () => (lib ??= Promise.all([
  import('three'), import('three/examples/jsm/geometries/RoundedBoxGeometry.js'), import('three/examples/jsm/utils/BufferGeometryUtils.js'),
]).then(([THREE, rb, bgu]) => ({ THREE, RoundedBoxGeometry: rb.RoundedBoxGeometry, mergeGeometries: bgu.mergeGeometries })));
// the post processing passes are only fetched when ambient occlusion or bloom is switched on (theme.ts: POST)
const loadPost = () => Promise.all([
  import('three/examples/jsm/postprocessing/EffectComposer.js'), import('three/examples/jsm/postprocessing/RenderPass.js'), import('three/examples/jsm/postprocessing/GTAOPass.js'),
  import('three/examples/jsm/postprocessing/UnrealBloomPass.js'), import('three/examples/jsm/postprocessing/OutputPass.js'),
]);

/** Canvas textures made once: the play mat, tread links, mine stripes, a soft dot for particles, a scorch mark. */
function canvasTex(THREE: THREE, w: number, h: number, paint: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  paint(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** `post: false` renders plainly, without the composer (ambient occlusion, bloom): used for the small tank pictures.
 *  `lite: true` is the light preview mode (guide films, tank pictures): pixel ratio 1, smaller shadow map and textures, no composer, small particle pools.
 *  `picture: true` (tankPictures): the arena is hidden, the tank stands on a plain light backdrop with its soft shadow.
 *  (The studio environment is still built once per view: a PMREM texture belongs to its GL context and cannot be shared between views.
 *  The loaded models and textures are shared, see tanks3d/assets.ts.) */
export async function createView(host: HTMLElement, opts: { post?: boolean; lite?: boolean; picture?: boolean } = {}): Promise<View3D> {
  const [{ THREE, RoundedBoxGeometry, mergeGeometries }, assets] = await Promise.all([load(), import('three').then(loadAssets)]);
  const lite = !!opts.lite;
  // the size of the world on show (tiles); render() notices a world of another size and rebuilds what depends on it (see syncSize). Instanced meshes and cell arrays are made for the biggest size.
  let cols = COLS, rows = ROWS;
  const MAXN = Math.max(COLS * ROWS, ...Object.values(SIZES).map(([c, r]) => c * r));
  const SX = (x: number) => x / T - cols / 2, SZ = (y: number) => y / T - rows / 2;
  const post = POST.enabled && opts.post !== false && !lite;
  // the composer is only built when a pass is really on; otherwise the scene goes straight to the (anti-aliased) canvas
  const useAo = post && POST.ao && !(POST.aoOffOnTouch && matchMedia('(pointer: coarse)').matches), useBloom = post && POST.bloom;
  const useComposer = useAo || useBloom;
  const renderer = new THREE.WebGLRenderer({ antialias: !useComposer, stencil: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); // the quality level sets the real one (see "adaptive quality" below)
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const cv = renderer.domElement;
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
  host.appendChild(cv);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(ARENA.cameraFov, 1, 0.5, 260);
  const disposables: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X) => (disposables.push(x), x);

  // ---------- the stage: table, base, rim, play mat, light and shadows (tanks3d/arena.ts) ----------
  // (built for the normal size first; render() builds it again when the world is another size, see syncSize)
  let arena: Arena;
  const buildStage = () => {
    const before = new Set(scene.children);
    arena = buildArena(THREE, RoundedBoxGeometry, mergeGeometries, assets, scene, renderer, cols, rows, lite);
    if (opts.picture) { // only the light stays; the table, tray and frame make way for a plain backdrop that catches the shadow
      for (const c of scene.children) if (!before.has(c) && ((c as THREE_NS.Mesh).isMesh || c.type === 'Group')) c.visible = false;
      scene.fog = null; scene.background = new THREE.Color(PICTURE.background);
    }
  };
  buildStage();
  if (opts.picture) {
    const back = new THREE.Mesh(keep(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2)), keep(new THREE.MeshStandardMaterial({ color: PICTURE.background, roughness: 1 })));
    back.position.y = -0.003; back.receiveShadow = true; scene.add(back);
  }

  // ---------- optional post processing: scene → ambient occlusion → bloom → tone mapping and colour space (OutputPass) ----------
  // the target needs a stencil buffer (hole cutters) and is multisampled, since the canvas itself is no longer anti-aliased
  const passes: { dispose(): void; setSize(w: number, h: number): void }[] = [];
  let composer: import('three/examples/jsm/postprocessing/EffectComposer.js').EffectComposer | null = null, aoPass: import('three/examples/jsm/postprocessing/GTAOPass.js').GTAOPass | null = null;
  const bloomOn = useBloom;
  if (useComposer) {
    const [ec, rp, ao, ub, op] = await loadPost();
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true, depthBuffer: true });
    composer = new ec.EffectComposer(renderer, rt);
    composer.addPass(new rp.RenderPass(scene, camera));
    if (useAo) {
      aoPass = new ao.GTAOPass(scene, camera, 1, 1);
      aoPass.updateGtaoMaterial({ radius: POST.aoRadius, distanceExponent: 1, thickness: 1, scale: 1, samples: POST.aoSamples, distanceFallOff: 1, screenSpaceRadius: false });
      aoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, radiusExponent: 1, rings: 2, samples: POST.aoSamples });
      aoPass.blendIntensity = POST.aoIntensity;
      composer.addPass(aoPass);
    }
    if (bloomOn) composer.addPass(new ub.UnrealBloomPass(new THREE.Vector2(1, 1), POST.bloomStrength, POST.bloomRadius, POST.bloomThreshold));
    composer.addPass(new op.OutputPass());
    passes.push(...composer.passes);
  }

  // ---------- walls, cartons and holes: instanced, rebuilt when the grid changes ----------
  // solid blocks are three stacked-wood variants from blocks.glb (assets.ts), the ones that can be shot apart are cardboard boxes (carton.glb, tanks3d/materials.ts)
  // the carton's geometry and the wood textures are shared by all views (tanks3d/assets.ts): only our materials are disposed.
  // The carton's colour comes from its texture (material colour white) times a near-white tint per instance; the tape keeps its own colour.
  const wood = assets.wood.oak;
  // one wood per shape (BLOCK.tints): the same oak photo and the baked wear, a different tint, gloss and grain depth each
  const wallMats = BLOCK_PIECES.map((n) => {
    const t = BLOCK.tints[n.slice(6)] ?? { color: WOOD.blockTint, rough: 1, normal: WOOD.blockNormal };
    return keep(new THREE.MeshStandardMaterial({ vertexColors: true, color: t.color, map: wood.map, roughnessMap: wood.rough, normalMap: wood.normal, normalScale: new THREE.Vector2(t.normal, t.normal), roughness: t.rough, shadowSide: THREE.FrontSide })); // FrontSide in the shadow pass: the shafts of the pillars are thin shells, drawn from behind they only cast a hollow outline of a shadow
  });
  // cracks: the block material draws them itself (a 3D cell pattern in object space, so every shape gets them) where the instance's `aWear` stage (0 = intact, 1..3) says so
  const CRK = WALLS.crack, crkCol = new THREE.Color(CRK.color), crkRim = new THREE.Color(CRK.rim), f3 = (n: number) => n.toFixed(4);
  const crackShader = (sh: { vertexShader: string; fragmentShader: string }) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aWear; varying float vWear; varying vec3 vCr;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWear = aWear; vCr = position * ${f3(CRK.scale)} + instanceMatrix[3].xyz * 5.1;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying float vWear; varying vec3 vCr;
vec3 crHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
if (vWear > 0.5) {
  vec3 q = vCr + 0.14 * sin(vCr.zxy * 6.3 + vCr.yzx * 2.1);
  vec3 ip = floor(q), fp = q - ip;
  float f1 = 9.0, f2 = 9.0, g1 = 0.0, g2 = 0.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 b = vec3(float(i), float(j), float(k)), h = crHash(ip + b), r = b + h - fp;
    float d = dot(r, r);
    if (d < f1) { f2 = f1; g2 = g1; f1 = d; g1 = h.x; } else if (d < f2) { f2 = d; g2 = h.x; }
  }
  float edge = sqrt(f2) - sqrt(f1);
  float lim = vWear < 1.5 ? ${f3(CRK.edge[0])} : vWear < 2.5 ? ${f3(CRK.edge[1])} : ${f3(CRK.edge[2])};
  float on = step(fract((g1 + g2) * 9.173), lim);
  float line = (1.0 - smoothstep(${f3(CRK.width * 0.35)}, ${f3(CRK.width)}, edge)) * on;
  float rim = (1.0 - smoothstep(${f3(CRK.width)}, ${f3(CRK.width * 2.8)}, edge)) * on * step(1.5, vWear);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.3 + vec3(${[crkRim.r, crkRim.g, crkRim.b].map((c) => f3(c * 0.12)).join(',')}), rim * ${f3(CRK.rimK)});
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${[crkCol.r, crkCol.g, crkCol.b].map(f3).join(',')}), line * ${f3(CRK.strength)});
}`);
  };
  for (const m of wallMats) m.onBeforeCompile = crackShader;
  const cartonMats = assets.carton.materials.map((m) => { const c = keep(m.clone()); c.normalScale.set(CARTON.normal, CARTON.normal); return c; });
  const mSide = cartonMats[0];
  // (a geometry of our own per block mesh: it carries the per-instance crack stage `aWear`)
  const blockMesh = (g: THREE_NS.BufferGeometry, i: number) => {
    const gc = keep(g.clone()); gc.setAttribute('aWear', new THREE.InstancedBufferAttribute(new Float32Array(MAXN), 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.InstancedMesh(gc, wallMats[i], MAXN); m.castShadow = m.receiveShadow = true; return m;
  };
  const blocks = assets.blocks.block.map(blockMesh);
  const wearA = blocks.map((m) => m.geometry.getAttribute('aWear') as THREE_NS.InstancedBufferAttribute); // one instanced mesh per shape, in the order of BLOCK_PIECES (a b c round arch tri low step cross)
  const [B_A, , , B_ROUND, B_ARCH, B_TRI, B_LOW, B_STEP, B_CROSS] = blocks.map((_, i) => i); // (a b c are picked as B_A + 0..2)
  // the cardboard boxes: one instanced mesh per variant the GLB has (1×1 a, b, stained, stack, dented, torn and the optional small, tall, flat; 2×1 long, pair; 2×2 big), all with the same two materials (groups: carton, tape)
  const boxMesh = (g: THREE_NS.BufferGeometry, n: number) => { const m = new THREE.InstancedMesh(g, cartonMats, n); m.castShadow = m.receiveShadow = true; return m; };
  const boxNames = Object.keys(assets.carton.variants), boxes = boxNames.map((n) => boxMesh(assets.carton.variants[n], MAXN));
  const boxAt: Record<string, number> = Object.fromEntries(boxNames.map((n, i) => [n, i]));
  /** A name from a weight table (CARTON.singles / pairs), by r in 0..1; names the GLB does not have are skipped. */
  const draw = (table: Record<string, number>, r: number) => {
    let total = 0; for (const n in table) if (n in boxAt) total += table[n];
    r *= total;
    let last = 'a'; for (const n in table) if (n in boxAt) { last = n; if ((r -= table[n]) < 0) break; }
    return last;
  };
  const boxBox = boxNames.map((n) => { const g = assets.carton.variants[n]; g.computeBoundingBox(); return g.boundingBox!; }); // (height and half sizes of every variant: what a top box sits on)
  const topWeights = Object.keys(CARTON.topper.pieces).some((n) => CARTON.topper.pieces[n] > 0 && n in boxAt);
  // holes: a real shaft. An invisible "cutter" disc writes stencil 1 over the opening; the mat, its slab and the base
  // skip those pixels (maskByHoles), so the eye looks down a wooden shaft: wall (dark towards the bottom), floor, and a
  // bevelled wooden edge around it.
  const HR = HOLES.radius, HD = HOLES.depth, HN = MAXN;
  const cutterGeo = keep(new THREE.CircleGeometry(HR, 40).rotateX(-Math.PI / 2));
  const cutter = new THREE.InstancedMesh(cutterGeo, keep(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp })), HN);
  cutter.renderOrder = -10;
  const wallTex = keep(canvasTex(THREE, 64, 128, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, HOLES.wallTop); g.addColorStop(0.45, '#2a190d'); g.addColorStop(1, HOLES.wallBottom);
    c.fillStyle = g; c.fillRect(0, 0, 64, 128);
    for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.1})`; c.fillRect(Math.random() * 64, Math.random() * 128, 1 + Math.random() * 3, 6 + Math.random() * 30); }
    const ao = c.createLinearGradient(0, 0, 0, 20); ao.addColorStop(0, 'rgba(0,0,0,.45)'); ao.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = ao; c.fillRect(0, 0, 64, 20); // dark just under the edge
  }));
  const shaftWall = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(HR, HR, HD, 40, 1, true).translate(0, -HD / 2 + 0.01, 0)), keep(new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.95, side: THREE.BackSide })), HN);
  const shaftGround = new THREE.InstancedMesh(keep(new THREE.CircleGeometry(HR, 40).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ color: HOLES.ground })), HN);
  // edge: a lathe (outer wall, bevel, flat top, inner bevel) - listed from the outside so the faces point outwards
  const rw = HOLES.rimWidth, rh = HOLES.rimHeight, rb = rh * 0.55;
  const rimProfile = [[HR + rw, -0.02], [HR + rw, rh - rb], [HR + rw - rb, rh], [HR + 0.012 + rb, rh], [HR + 0.012, rh - rb], [HR + 0.012, -0.02]].map(([x, y]) => new THREE.Vector2(x, y));
  const holeRims = new THREE.InstancedMesh(keep(new THREE.LatheGeometry(rimProfile, 40)), keep(new THREE.MeshStandardMaterial({ color: HOLES.rim, roughness: HOLES.rimRoughness })), HN);
  holeRims.castShadow = true; holeRims.receiveShadow = true; shaftWall.receiveShadow = true;
  // the dirty, uneven ring on the floor around the opening: darkened end grain with a jagged outer edge (a texture painted once, every hole is turned a little differently)
  const HRG = HOLES.ring, ringR = HR + HRG.width;
  const holeRingTex = keep(canvasTex(THREE, 128, 128, (c) => {
    const img = c.createImageData(128, 128), col = new THREE.Color(HRG.color), phase = [0, 1, 2, 3].map(() => Math.random() * 6.28), spike = Float32Array.from({ length: 360 }, () => Math.random());
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const dx = (x + 0.5) / 64 - 1, dy = (y + 0.5) / 64 - 1, r = Math.hypot(dx, dy) * ringR, a = Math.atan2(dy, dx), j = (y * 128 + x) * 4;
      const n = 0.5 + 0.2 * Math.sin(a * 3 + phase[0]) + 0.15 * Math.sin(a * 7 + phase[1]) + 0.1 * Math.sin(a * 13 + phase[2]) + 0.25 * (spike[Math.floor(((a + Math.PI) / 6.2832) * 359.99)] - 0.5), // the outer edge: some waves and splinters
        edge = HR + HRG.width * (1 - HRG.ragged * 0.6 + HRG.ragged * 0.6 * Math.min(1, Math.max(0, n))), u = r <= HR ? 0 : (r - HR) / (edge - HR);
      const fine = 0.8 + 0.2 * Math.sin(a * 41 + phase[3] + r * 20); // fine grain streaks across the ring
      const al = r >= edge ? 0 : HRG.soil * (1 - u) ** 1.4 * fine;
      img.data[j] = Math.round(col.r * 255); img.data[j + 1] = Math.round(col.g * 255); img.data[j + 2] = Math.round(col.b * 255); img.data[j + 3] = Math.round(al * 255);
    }
    c.putImageData(img, 0, 0);
  }));
  const holeRing = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(ringR * 2, ringR * 2).rotateX(-Math.PI / 2)), keep(maskByHoles(THREE, new THREE.MeshBasicMaterial({ map: holeRingTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))), HN);
  holeRing.renderOrder = 1;
  for (const m of [cutter, shaftWall, shaftGround, holeRims, holeRing]) m.frustumCulled = false;
  scene.add(cutter, ...blocks, ...boxes, shaftWall, shaftGround, holeRims, holeRing);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), S2 = new THREE.Vector3(), C = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const gridSeen = new Uint8Array(MAXN); let gridMission = -1, gridDirty = true; // the cells of the grid last built (compared every frame without allocating), and a request to build it again
  const taken = new Uint8Array(MAXN), prevBox = new Uint8Array(MAXN), goneAt = new Map<number, number>(); // boxes of the last grid; cells whose box just burst (and until when)
  // damage is only drawn (the game still sees every crate alike): per cell 0 whole, 1 dented, 2 torn; `split`: this crate may no longer be part of a long / big box; `dmgAt`: when it was last hurt
  const dmg = new Uint8Array(MAXN), split = new Uint8Array(MAXN), dmgAt = new Float32Array(MAXN).fill(-9);
  // the boss's wear on walls (World.blockHp), see watchWalls: per cell the level drawn (block: crack stage 0..3, crate: 0 intact, 1 pressed, 2 torn), the wear (0..1) of the last frame, and the walls of the last grid
  const wearSeen = new Uint8Array(MAXN), wearLast = new Float32Array(MAXN), prevWall = new Uint8Array(MAXN), goneWood = new Map<number, number>();
  let anyWear = false, wallsKnown = false, frozen = false, pressAt = -9;
  // crates under pressure squash while the boss pushes: where their instance is (mesh, index) and how it was placed (SQ_MAX at once; more just do not squash)
  const SQ_MAX = 32, sqCell = new Int32Array(SQ_MAX), sqMesh = new Int32Array(SQ_MAX), sqInst = new Int32Array(SQ_MAX), sqPos = new Float32Array(SQ_MAX * 4), sqLast = new Float32Array(SQ_MAX), sqShake = new Uint8Array(SQ_MAX);
  let sqN = 0;
  function buildGrid(w: World) {
    let same = !gridDirty && gridMission === w.mission;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const c = w.grid[y][x].charCodeAt(0); if (gridSeen[y * cols + x] !== c) { same = false; gridSeen[y * cols + x] = c; } }
    if (same) return;
    gridDirty = false; gridMission = w.mission;
    // a box that was there and is gone has burst: leave its marks on the floor (the first look at a world only remembers the boxes)
    for (let i = 0; i < cols * rows; i++) {
      const isBox = w.grid[Math.floor(i / cols)][i % cols] === 'c' ? 1 : 0;
      if (prevBox[i] && !isBox) { leaveMarks(i % cols, Math.floor(i / cols)); goneAt.set(i, clock + 1.5); }
      prevBox[i] = isBox;
      const isWall = w.grid[Math.floor(i / cols)][i % cols] === '#' ? 1 : 0;
      if (prevWall[i] && !isWall && !frozen) { woodBurst(i % cols, Math.floor(i / cols)); goneWood.set(i, clock + 1.5); } // a tin block that was there and is gone has broken
      prevWall[i] = isWall;
    }
    sqN = 0;
    // cartons (CARTON): a free 2×2 area gets one of the layouts (a big box, long boxes, long + singles, four singles), a free pair of cells may become one long piece, the rest are singles;
    // everything is picked by a hash of the mission and the cell, so it looks the same every time. The cells themselves never change: only the look.
    const hash = (x: number, y: number, k: number) => (Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663) ^ Math.imul(w.mission + 1, 83492791) ^ Math.imul(k + 1, 2654435761)) >>> 0, pick = (x: number, y: number, k: number) => (hash(x, y, k) % 1000) / 1000;
    const isBox = (x: number, y: number) => x < cols && y < rows && w.grid[y][x] === 'c' && !taken[y * cols + x];
    const isC = (x: number, y: number) => isBox(x, y) && !dmg[y * cols + x] && !split[y * cols + x] && !wearSeen[y * cols + x]; // may be part of a group
    taken.fill(0);
    const cnt = new Array(boxes.length).fill(0); // per box mesh, in the order of `boxes`
    /** One piece covering the given cells (absolute [x, y]): in the middle of them, turned along them, a hair off. */
    const place = (name: string, cells: number[][]) => {
      const [x, y] = cells[0], k = boxAt[name], n = cnt[k]++, cn = cells.length;
      let cx = 0, cz = 0;
      for (const c of cells) { taken[c[1] * cols + c[0]] = 1; cx += c[0]; cz += c[1]; }
      cx = cx / cn - cols / 2 + 0.5; cz = cz / cn - rows / 2 + 0.5;
      const r = pick(x, y, 5) - 0.5, half = Math.floor(pick(x, y, 1) * 2) * Math.PI, shift = cn > 1 ? CARTON.groupShift : CARTON.shift;
      const yaw = cn === 1 ? Math.floor(pick(x, y, 1) * 4) * (Math.PI / 2) + r * 2 * CARTON.yaw : half + (cn === 2 && cells[0][0] === cells[1][0] ? Math.PI / 2 : 0) + r * 2 * CARTON.yaw * CARTON.groupYaw;
      const bx = cx + (pick(x, y, 6) - 0.5) * 2 * shift, bz = cz + (pick(x, y, 7) - 0.5) * 2 * shift, sy = 1 + (pick(x, y, 18) - 0.5) * 2 * CARTON.heightVar;
      boxes[k].setMatrixAt(n, M.compose(V.set(bx, 0, bz), Q.setFromAxisAngle(UP, yaw), S2.set(1, sy, 1)));
      boxes[k].setColorAt(n, C.setRGB(1, 1, 1).offsetHSL(((x + 2 * y) % 3 - 1) * 0.008, 0, ((x * 3 + y * 7) % 5 - 2) * (CARTON.tint / 4)));
      const pressed = cn === 1 && wearSeen[y * cols + x] > 0;
      if (pressed && sqN < SQ_MAX) { sqCell[sqN] = y * cols + x; sqMesh[sqN] = k; sqInst[sqN] = n; sqPos[sqN * 4] = bx; sqPos[sqN * 4 + 1] = bz; sqPos[sqN * 4 + 2] = yaw; sqPos[sqN * 4 + 3] = sy; sqLast[sqN] = -1; sqShake[sqN++] = 0; }
      // a small box on the lid (CARTON.topper): a hurt box counts as the box it was (the same hash as its draw), so a blast never adds a top
      const was = name === 'dented' || name === 'torn' ? draw(CARTON.singles, pick(x, y, 9)) : name, chance = CARTON.topper.chance[was];
      if (topWeights && chance && !pressed && pick(x, y, 21) < chance) { // (a crate the boss presses on has shaken its top off)
        const tn = draw(CARTON.topper.pieces, pick(x, y, 22)), tk = boxAt[tn], bb = boxBox[k], tb = boxBox[tk], th = Math.max(tb.max.x, tb.max.z);
        let ta = (pick(x, y, 23) - 0.5) * 2 * CARTON.topper.yaw;
        const ext = (a: number) => th * (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a))), lim = Math.min(bb.max.x, bb.max.z) + CARTON.topper.overhang;
        for (let i = 0; i < 4 && ext(ta) > lim; i++) ta *= 0.5; // as big as the lid (flat): hardly turned
        const sx = Math.max(0, bb.max.x + CARTON.topper.overhang - ext(ta)), sz = Math.max(0, bb.max.z + CARTON.topper.overhang - ext(ta));
        const ox = (pick(x, y, 24) - 0.5) * 2 * sx, oz = (pick(x, y, 25) - 0.5) * 2 * sz, c = Math.cos(yaw), sn = Math.sin(yaw), tn2 = cnt[tk]++;
        boxes[tk].setMatrixAt(tn2, M.compose(V.set(bx + ox * c + oz * sn, bb.max.y * sy, bz - ox * sn + oz * c), Q.setFromAxisAngle(UP, yaw + ta), S1));
        boxes[tk].setColorAt(tn2, C.setRGB(1, 1, 1).offsetHSL(((x * 2 + y) % 3 - 1) * 0.008, 0, ((x + y * 5) % 5 - 2) * (CARTON.tint / 4)));
      }
    };
    const blockW = CARTON.blocks.reduce((a, b) => a + b.w, 0);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (!isBox(x, y)) continue;
      const i = y * cols + x;
      if (dmg[i] || wearSeen[i]) place(Math.max(dmg[i], wearSeen[i]) > 1 ? 'torn' : 'dented', [[x, y]]); // hurt (blast or the boss's pressure): always a single box, dented or torn
      else if (split[i]) place(draw(CARTON.singles, pick(x, y, 9)), [[x, y]]);
      else if (isC(x + 1, y) && isC(x, y + 1) && isC(x + 1, y + 1) && pick(x, y, 2) < CARTON.block) {
        let r = pick(x, y, 14) * blockW, lay = CARTON.blocks[0];
        for (const b of CARTON.blocks) { lay = b; if ((r -= b.w) < 0) break; }
        const rot = hash(x, y, 16) & 3;
        for (const pc of lay.pieces) {
          const cells = pc.cells.map(([a, b]) => { const [u, v] = rot === 0 ? [a, b] : rot === 1 ? [1 - b, a] : rot === 2 ? [1 - a, 1 - b] : [b, 1 - a]; return [x + u, y + v]; });
          const [cx, cy] = cells[0];
          place(pc.m === 'pair' ? draw(CARTON.pairs, pick(cx, cy, 15)) : pc.m === 'single' ? draw(CARTON.singles, pick(cx, cy, 9)) : pc.m in boxAt ? pc.m : 'big', cells);
        }
      }
      else if (isC(x + 1, y) && pick(x, y, 3) < CARTON.pair) place(draw(CARTON.pairs, pick(x, y, 15)), [[x, y], [x + 1, y]]);
      else if (isC(x, y + 1) && pick(x, y, 4) < CARTON.pair) place(draw(CARTON.pairs, pick(x, y, 15)), [[x, y], [x, y + 1]]);
      else place(draw(CARTON.singles, pick(x, y, 9)), [[x, y]]);
    }
    const nb = new Array(blocks.length).fill(0); let nh = 0; // nb: solid blocks per shape
    const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows && w.grid[y][x] === '#';
    const BS = BLOCK_SHAPES, DX = [1, 0, -1, 0], DY = [0, -1, 0, 1]; // directions E N W S: index i = quarter turns that bring local +X onto it
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const c = w.grid[y][x], px = x - cols / 2 + 0.5, pz = y - rows / 2 + 0.5, h = (x * 7 + y * 13) % 5; // h: a cheap per-cell variation, the same every time
      if (c === '#') {
        // the shape from the neighbours (a hash of the cell and the mission), turned to fit the row; local axes: ridge / arch along Z, step high at +X
        const nbr = [0, 1, 2, 3].filter((d) => solid(x + DX[d], y + DY[d])), r = pick(x, y, 12), flip = (hash(x, y, 11) & 1) * Math.PI;
        let v = B_A + (hash(x, y, 10) % 3), turn = (hash(x, y, 11) % 4) * (Math.PI / 2); // plain: a variant and a quarter turn
        if (nbr.length === 0) {
          if (r < BS.single.round) v = B_ROUND; else if (r < BS.single.round + BS.single.cross) v = B_CROSS; else { v = B_TRI; turn = (hash(x, y, 13) & 1) * (Math.PI / 2) + flip; }
        } else if (nbr.length === 1) {
          if (r < BS.end.step) { v = B_STEP; turn = nbr[0] * (Math.PI / 2); } else if (r < BS.end.step + BS.end.round) v = B_ROUND;
        } else {
          const diag = (dx: number, dy: number) => solid(x + dx, y + dy), full = diag(1, 1) && diag(-1, 1) && diag(1, -1) && diag(-1, -1);
          if (nbr.length === 2 && nbr[0] % 2 === nbr[1] % 2) { // straight row (horizontal: E/W, vertical: N/S)
            const along = nbr[0] % 2 === 0 ? Math.PI / 2 : 0; // turn that puts the Z axis along the row
            if (r < BS.row.arch) { v = B_ARCH; turn = along + Math.PI / 2 + flip; } else if (r < BS.row.arch + BS.row.tri) { v = B_TRI; turn = along + flip; }
          } else if (nbr.length === 4) {
            if (full) { if (r < BS.low) v = B_LOW; } else if (r < BS.corner) v = B_CROSS;
          } else { // an L-corner (2) or a T-piece (3): a pillar unless the diagonals between the arms are filled in (then it is the edge of an area)
            const arm = (d: number, e: number) => diag(DX[d] + DX[e], DY[d] + DY[e]); // the diagonal between two arms
            const stem = nbr.length === 3 ? [0, 1, 2, 3].find((d) => !nbr.includes(d))! : -1; // T: the missing arm; its opposite is the stem
            const filled = nbr.length === 2 ? arm(nbr[0], nbr[1]) : arm((stem + 2) % 4, (stem + 1) % 4) && arm((stem + 2) % 4, (stem + 3) % 4);
            if (!filled && r < BS.corner) v = B_CROSS;
          }
        }
        blocks[v].setMatrixAt(nb[v], M.compose(V.set(px, 0, pz), Q.setFromAxisAngle(UP, turn), S1));
        // a whisper of colour variation so rows of blocks do not look like one slab; a worn block is darker and carries its crack stage
        const st = wearSeen[y * cols + x];
        wearA[v].array[nb[v]] = st;
        blocks[v].setColorAt(nb[v]++, C.setRGB(1, 1, 1).offsetHSL(0, 0, h * -BLOCK.shade / 4 - st * WALLS.crack.dark));
      } else if (c === 'o') {
        cutter.setMatrixAt(nh, M.compose(V.set(px, 0.01, pz), Q.identity(), S1));
        shaftWall.setMatrixAt(nh, M.compose(V.set(px, 0, pz), Q.identity(), S1));
        shaftGround.setMatrixAt(nh, M.compose(V.set(px, 0.01 - HD, pz), Q.identity(), S1));
        holeRims.setMatrixAt(nh, M.compose(V.set(px, 0, pz), Q.identity(), S1));
        holeRing.setMatrixAt(nh++, M.compose(V.set(px, 0.005, pz), Q.setFromAxisAngle(UP, h * 1.3 + x), S1));
      }
    }
    blocks.forEach((m, i) => { m.count = nb[i]; m.visible = nb[i] > 0; wearA[i].needsUpdate = true; }); // (an empty instanced mesh is not drawn at all)
    boxes.forEach((m, i) => { m.count = cnt[i]; m.visible = cnt[i] > 0; });
    cutter.count = shaftWall.count = shaftGround.count = holeRims.count = holeRing.count = nh;
    for (const m of [...blocks, ...boxes, cutter, shaftWall, shaftGround, holeRims, holeRing]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  /** A blast or a bursting box near a crate that survives it: it gets one level worse (dented, then torn), at most once per `CARTON_DAMAGE.gap` seconds; its neighbours stop being part of one long / big box.
   *  (gx, gy) = where it went off in tiles (cell coordinates), `radius` in tiles. */
  function hurtBoxes(w: World, gx: number, gy: number, radius: number) {
    let any = false;
    for (let y = Math.max(0, Math.floor(gy - radius)); y <= Math.min(rows - 1, Math.floor(gy + radius)); y++) for (let x = Math.max(0, Math.floor(gx - radius)); x <= Math.min(cols - 1, Math.floor(gx + radius)); x++) {
      const i = y * cols + x;
      if (w.grid[y][x] !== 'c' || dmg[i] >= 2 || clock - dmgAt[i] < CARTON_DAMAGE.gap || Math.hypot(x + 0.5 - gx, y + 0.5 - gy) > radius) continue;
      dmg[i]++; dmgAt[i] = clock; any = true;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && y + dy >= 0 && x + dx < cols && y + dy < rows) split[(y + dy) * cols + x + dx] = 1;
      const px = x - cols / 2 + 0.5, pz = y - rows / 2 + 0.5; // a puff of dust shakes out of it
      for (let k = 0; k < CARTON_DAMAGE.dust; k++) smoke.spawn(px + spread(0.6), 0.5 + R() * 0.6, pz + spread(0.6), spread(0.5), 0.3 + R() * 0.4, spread(0.5), 0.5 + R() * 0.3, 0.2, 0.5, '#8a7860', '#d8cdbd', 0.4, -0.2, 2);
    }
    if (any) gridDirty = true;
  }

  /** The boss's wear on walls (World.blockHp, filled by the game; a guest gets it with the snapshots): follows the level of every worn cell (a block's crack stage, a crate's pressed / torn),
   *  asks for a new grid when one changes, and shows what happens: a new crack stage = splinters (`fx` only: not for what was already there when the world appeared), a wall that gets worse = the camera jolts a little
   *  and dust puffs out of it. Does nothing (no per-cell work) while no wall is worn. */
  function watchWalls(w: World, fx: boolean) {
    const bh = w.blockHp;
    if (!bh && !anyWear) return;
    anyWear = false;
    let pushed = false, pi = 0;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x, c = w.grid[y][x], hp = bh && (c === '#' || c === 'c') ? bh[i] : undefined;
      let lvl = 0, wear = 0;
      if (hp !== undefined) {
        wear = wallWear(w, x, y); anyWear = true;
        lvl = c === '#' ? Math.min(3, Math.floor((wear * BLOCK_HP) / BLOCK_STAGE + 1e-6)) : wear >= WALLS.carton.torn ? 2 : 1;
      }
      if (wear > wearLast[i] + 1e-6) { pushed = true; pi = i; }
      wearLast[i] = wear;
      if (lvl === wearSeen[i]) continue;
      if (fx && c === '#' && lvl > wearSeen[i]) crackPuff(x, y);
      wearSeen[i] = lvl; gridDirty = true;
      if (c === 'c' && lvl) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && y + dy >= 0 && x + dx < cols && y + dy < rows) split[(y + dy) * cols + x + dx] = 1; // it is a box of its own now
    }
    if (!pushed || !fx) return;
    kick = Math.max(kick, WALLS.press.kick);
    if (clock - pressAt < WALLS.press.gap) return;
    pressAt = clock;
    const px = (pi % cols) - cols / 2 + 0.5, pz = Math.floor(pi / cols) - rows / 2 + 0.5, B = WALLS.break;
    for (let k = 0; k < WALLS.press.dust; k++) smoke.spawn(px + spread(0.8), 0.3 + R() * 0.6, pz + spread(0.8), spread(0.5), 0.2 + R() * 0.3, spread(0.5), 0.5 + R() * 0.3, 0.15, 0.45, B.dustColors[0], B.dustColors[1], B.dustAlpha * 0.7, -0.1, 2);
  }
  /** A tin block gets a new crack: a few dark splinters fly off it, a puff of dust, a short flash and a small jolt. (gx, gy) = the cell. */
  function crackPuff(gx: number, gy: number) {
    const px = gx - cols / 2 + 0.5, pz = gy - rows / 2 + 0.5, CH = WALLS.chip, B = WALLS.break;
    flash(px, 0.6, pz, F.small, 0.5);
    for (let i = 0, n = many(CH.chips); i < n; i++) { const a = R() * 6.28, s = 0.8 + R() * 1.4, c = WALLS.wood[i % WALLS.wood.length]; smoke.spawn(px + Math.cos(a) * 0.45, 0.5 + R() * 0.7, pz + Math.sin(a) * 0.45, Math.cos(a) * s, 1 + R() * 1.6, Math.sin(a) * s, 0.35 + R() * 0.3, 0.09, 0.05, c, c, 0.95, 9, 0.5); }
    for (let i = 0; i < CH.dust; i++) smoke.spawn(px + spread(0.8), 0.4 + R() * 0.7, pz + spread(0.8), spread(0.6), 0.2 + R() * 0.4, spread(0.6), 0.6 + R() * 0.3, 0.2, 0.65, B.dustColors[0], B.dustColors[1], B.dustAlpha, -0.1, 2);
    kick = Math.max(kick, CH.kick);
  }
  /** A tin block gives way (it was '#' and is '.' now; the game also leaves wood scraps): flat chunks of wood, splinters, a cloud of dust, a flash and a jolt. (gx, gy) = the cell. */
  function woodBurst(gx: number, gy: number) {
    const x = gx - cols / 2 + 0.5, z = gy - rows / 2 + 0.5, B = WALLS.break;
    flash(x, 0.5, z, F.small, B.flash);
    throwChunks(x, z, many(B.chunks), B.speed, woodCol);
    for (let i = 0, n = many(B.splinters); i < n; i++) { const a = R() * 6.28, s = 1.4 + R() * 3, c = WALLS.wood[i % WALLS.wood.length]; smoke.spawn(x, 0.5, z, Math.cos(a) * s, 2 + R() * 3.5, Math.sin(a) * s, 0.7 + R() * 0.5, 0.07 + R() * 0.05, 0.05, c, c, 1, 9.5, 0.5); }
    for (let i = 0, n = many(B.dust); i < n; i++) smoke.spawn(x + spread(0.7), 0.3 + R() * 0.6, z + spread(0.7), spread(1), 0.6 + R() * 1, spread(1), 1 + R() * 0.8, B.dustSize[0], between(B.dustSize), B.dustColors[0], B.dustColors[1], B.dustAlpha, -0.2, 1.5);
    kick = Math.max(kick, B.kick);
  }
  /** Crates the boss presses on squash (lower and a bit wider) and shake while the wear grows: only their own instance is rewritten, and only while something changes. */
  function squashCrates(w: World) {
    for (let i = 0; i < sqN; i++) {
      const cell = sqCell[i], gx = cell % cols, gy = (cell - gx) / cols;
      if (w.grid[gy][gx] !== 'c') continue;
      const wear = wallWear(w, gx, gy);
      if (wear === sqLast[i] && !sqShake[i]) continue;
      const pushing = wear > sqLast[i], k = Math.min(1, wear), sh = pushing && !frozen ? Math.sin(clock * 70 + i * 2.3) * WALLS.carton.shake * k : 0, f = 1 + WALLS.carton.bulge * k, m = boxes[sqMesh[i]];
      sqLast[i] = wear; sqShake[i] = pushing ? 1 : 0;
      m.setMatrixAt(sqInst[i], M.compose(V.set(sqPos[i * 4] + sh, 0, sqPos[i * 4 + 1] + sh * 0.7), Q.setFromAxisAngle(UP, sqPos[i * 4 + 2]), S2.set(f, sqPos[i * 4 + 3] * (1 - WALLS.carton.press * k), f)));
      m.instanceMatrix.needsUpdate = true;
    }
  }

  // ---------- floor marks: tread marks, scorch marks, scraps ----------
  // tread prints: a lug pattern pressed into the wood. Subtractive blending darkens whatever floor lies below,
  // and a print fades by turning its instance colour towards black (= no change).
  const TRACK_MAX = lite ? FX.lite.tracks : 3200;
  let trackCap = TRACK_MAX; // the quality level may allow fewer
  // one print = a strip of the belt, laid between two neighbouring points of that belt (length and width in the instance scale, so the plane is 1 long)
  const trackGeoMark = keep(new THREE.PlaneGeometry(1, TANK.trackWidth * TANK.scale * 0.95));
  const tracks = new THREE.InstancedMesh(trackGeoMark, keep(maskByHoles(THREE, new THREE.MeshBasicMaterial({ map: keep(treadPrint(THREE)), blending: THREE.SubtractiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }))), TRACK_MAX);
  tracks.count = 0; tracks.renderOrder = 1;
  const trackOff = (TANK.trackGap / 2) * TANK.scale;
  // the game leaves prints only while driving; turning on the spot leaves a few here as well (renderer only): `pa` = the body angle of the print before
  const spins: { x: number; y: number; a: number; pa: number; t: number; bk: number }[] = [], spinAt = new Map<number, { x: number; y: number; a: number; t: number }>();
  // scratch for the drive prints (nothing is allocated per frame): per mark the two belt points (left x, z, right x, z), the mark before it in the same drive (-1 = none),
  // whether another one follows, and its scale
  const TM = 1024, trPt = new Float32Array(TM * 4), trPrev = new Int16Array(TM), trNext = new Uint8Array(TM), trScale = new Float32Array(TM);
  let nTr = 0;
  /** One strip from belt point a to b (scene units), `wk` = width scale, `k` = darkness. */
  function emitTrack(ax: number, az: number, bx: number, bz: number, wk: number, k: number) {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.02 || len > 0.8 || nTr >= trackCap) return;
    Q.setFromAxisAngle(UP, -Math.atan2(bz - az, bx - ax)).multiply(flat);
    tracks.setMatrixAt(nTr, M.compose(V.set((ax + bx) / 2, 0.004, (az + bz) / 2), Q, S2.set(len, wk, 1)));
    tracks.setColorAt(nTr++, C.setRGB(k * TRACKS.tint[0], k * TRACKS.tint[1], k * TRACKS.tint[2]));
  }
  const scorchTex = keep(canvasTex(THREE, 64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(30,22,14,.75)'); g.addColorStop(0.6, 'rgba(30,22,14,.35)'); g.addColorStop(1, 'rgba(30,22,14,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }));
  const scorch = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1)), keep(maskByHoles(THREE, new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false }))), 80);
  scorch.count = 0; scorch.renderOrder = 1;
  Object.assign(scorch.material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const scraps = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 0.35, 0.7)), keep(new THREE.MeshStandardMaterial({ roughness: 0.6 })), 520);
  scraps.count = 0; scraps.castShadow = true;
  scene.add(tracks, scorch, scraps);
  const scrapColor = (k: string) => (k === 'crate' ? CARTON.chunks[0] : k === 'wood' ? WALLS.scrap : TANK_PAINT[k]?.body ?? '#888');

  // ---------- tanks (tanks3d/tank.ts) ----------
  const kit = tankKit(THREE, RoundedBoxGeometry, mergeGeometries, lite);
  const gun = gunGeometry();
  // armor/max: boss plates last seen; pend: plates were lost this frame (hit side = nearest shell that vanished: hx, hz, hd); smoke: seconds to the next puff of the bare hull; shot: clock of the last heavy shot
  type Obj = { model: TankModel; kind: string; paint: string; puff: number; alpha: number; hp?: number; big: boolean; k: number; born: number; sx: number; sy: number; armor?: number; max: number; pend: boolean; hx: number; hz: number; hd: number; smoke: number; shot: number; flare: number; flareUntil: number; wound: boolean; stunK: number; stunned: boolean; pitch: number; lit: number };
  const tanks = new Map<number, Obj>();
  let nPend = 0; // bosses with `pend` this frame
  function dropTank(id: number) {
    const t = tanks.get(id);
    if (!t) return;
    scene.remove(t.model.root); t.model.dispose();
    tanks.delete(id);
  }

  // ---------- shells, mines, flag ----------
  // a slim metal grenade and a rocket: lathe bodies (axis +X after the turn) with a colour per ring of vertices, so one geometry and one material do each
  function projectile(R: number, L: number, ring: [number, number, number][], cols: string[]) { // ring: [radius factor, position 0..1 along the body, colour index]
    const pts = ring.map(([r, f]) => new THREE.Vector2(r * R, (f - 0.5) * L));
    const g = new THREE.LatheGeometry(pts, 20), col = new Float32Array(g.attributes.position.count * 3), cc = cols.map((c) => new THREE.Color(c));
    for (let i = 0; i < col.length / 3; i++) { const c = cc[ring[i % ring.length][2]]; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g.rotateZ(-Math.PI / 2);
  }
  /** The pointed nose (tangent ogive) as ring entries from `f0` (where it starts, 0..1) to the tip: radius factors from the ogive's circle. */
  function ogive(R: number, L: number, f0: number, colour: number, steps = 7): [number, number, number][] {
    const Lo = L * (1 - f0), rho = (R * R + Lo * Lo) / (2 * R);
    return Array.from({ length: steps }, (_, i) => { const x = (Lo * (i + 1)) / steps; return [Math.max(0, (Math.sqrt(Math.max(0, rho * rho - x * x)) + R - rho) / R), f0 + (1 - f0) * ((i + 1) / steps), colour] as [number, number, number]; });
  }
  const e = 0.004; // a hair of length between two colours, so the lathe has no zero-length step
  const og = 1 - SHELL.ogive;
  // grenade: brass casing with a flat base, copper driving band, steel ogive nose
  const shellGeo = keep(projectile(SHELL.radius, SHELL.length, [[0, 0, 0], [0.74, 0, 0], [0.92, 0.03, 0], [1, 0.07, 0], [1, 0.36, 0], [1.07, 0.36 + e, 1], [1.07, 0.46, 1], [1, 0.46 + e, 2], [1, og, 2], ...ogive(SHELL.radius, SHELL.length, og, 2)], [SHELL.body, SHELL.band, SHELL.nose]));
  // the boss's heavy shell: fat dark-steel grenade, brass band at the base and near the nose, blunt steel nose
  const HV = SHELL.heavy, hog = 1 - HV.ogive;
  const heavyGeo = keep(projectile(HV.radius, HV.length, [[0, 0, 0], [0.76, 0, 0], [0.94, 0.02, 0], [1, 0.045, 0], [1, 0.08, 0], [1.07, 0.08 + e, 1], [1.07, 0.17, 1], [1, 0.17 + e, 0], [1, 0.52, 0], [1.04, 0.52 + e, 1], [1.04, 0.56, 1], [1, 0.56 + e, 2], [1, hog, 2], ...ogive(HV.radius, HV.length, hog, 2, 9)], [HV.body, HV.band, HV.nose]));
  // rocket: slender red body, white band, steel nozzle and nose, four fins (thin swept plates, merged into the same geometry)
  const rocketGeo = keep((() => {
    const R = SHELL.rocketRadius, L = SHELL.rocketLength, F = SHELL.finSize, og2 = 0.56, x0 = -L / 2;
    const body = projectile(R, L, [[0, 0, 2], [0.6, 0, 2], [0.74, 0.05, 2], [0.74, 0.09, 2], [1, 0.09 + e, 0], [1, 0.36, 0], [1.04, 0.36 + e, 1], [1.04, 0.44, 1], [1, 0.44 + e, 0], [1, og2, 0], ...ogive(R, L, og2, 0).map((r, i, all) => (i >= all.length - 2 ? [r[0], r[1], 2] : r) as [number, number, number])], [SHELL.rocketBody, SHELL.rocketBand, SHELL.rocketNose]); // red nose cone, steel tip
    const fin = new THREE.Shape([[x0 + 0.17, R * 0.8], [x0 + 0.04, R + F], [x0 - 0.02, R + F], [x0 - 0.02, R * 0.8]].map(([x, y]) => new THREE.Vector2(x, y)));
    const fc = new THREE.Color(SHELL.rocketFin), parts = [body.toNonIndexed()];
    for (let k = 0; k < 4; k++) {
      const g = new THREE.ExtrudeGeometry(fin, { depth: 0.014, bevelEnabled: false }).translate(0, 0, -0.007).rotateX((k * Math.PI) / 2);
      g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: g.attributes.position.count * 3 }, (_, i) => [fc.r, fc.g, fc.b][i % 3]), 3));
      parts.push(g);
    }
    const merged = mergeGeometries(parts)!;
    parts.forEach((g) => g.dispose());
    return merged;
  })());
  const metal = (metalness: number) => { const m = keep(new THREE.MeshStandardMaterial({ vertexColors: true, emissive: SHELL.glow, roughness: SHELL.roughness, metalness })); m.envMap = scene.environment; m.envMapIntensity = SHELL.env; return m; };
  const shellMat = metal(SHELL.metalness), rocketMat = metal(SHELL.rocketMetalness);
  // dark contour: the same shape a little bigger, only its back faces drawn (inverted hull), so a shell never melts into the floor
  const outlineMat = keep(new THREE.MeshBasicMaterial({ color: SHELL.outline, side: THREE.BackSide, fog: false }));
  // the heavy shell after its first hit (hp 1): same steel but glowing hot from inside (strength flickers, see the shell loop) and a few glowing cracks across the casing
  const HU = HV.hurt, hurtMat = keep(shellMat.clone()), hurtGlow = new THREE.Color(HU.glow);
  hurtMat.emissive.copy(hurtGlow); hurtMat.emissiveIntensity = HU.strength;
  const crackMat = keep(new THREE.MeshBasicMaterial({ color: HU.crack, fog: false }));
  const crackGeo = keep((() => { // three zigzag lines of thin slabs around the casing, between the two brass bands (the shell lies along +X, the lathe's axis)
    const parts: THREE_NS.BufferGeometry[] = [];
    for (let k = 0; k < 3; k++) for (let i = 0; i < 5; i++) {
      parts.push(new THREE.BoxGeometry(0.045 + 0.015 * (i % 2), 0.01, 0.011).rotateY((i % 2 ? 1 : -1) * 0.8 + k * 0.2).translate(-0.12 * HV.length + i * 0.077 * HV.length * 0.5, HV.radius * 1.012, 0).rotateX(k * 2.1 + 0.5 + (i % 2) * 0.09));
    }
    const g = mergeGeometries(parts)!; parts.forEach((p) => p.dispose()); return g;
  })());
  type Shell3 = { m: THREE_NS.Mesh; vx: number; vy: number; puff: number; fast: boolean; rocket: boolean; heavy: boolean; y: number; trail: Trail | null; hp: number; hit: number; crack: THREE_NS.Mesh | null };
  const shells = new Map<number, Shell3>();
  // mine: steel housing, yellow/black warning band, dome with trigger prongs, red fuse cap and a lamp; geometry and materials are shared by all mines
  const mineTex = keep(canvasTex(THREE, 128, 16, (c) => { c.fillStyle = '#f5d90a'; c.fillRect(0, 0, 128, 16); c.fillStyle = '#1f1d2b'; for (let x = -16; x < 128; x += 16) { c.beginPath(); c.moveTo(x, 16); c.lineTo(x + 8, 16); c.lineTo(x + 16, 0); c.lineTo(x + 8, 0); c.fill(); } }));
  mineTex.wrapS = THREE.RepeatWrapping; mineTex.repeat.set(2, 1);
  const mineParts = {
    housing: keep(new THREE.CylinderGeometry(0.27, 0.3, 0.08, 32).translate(0, 0.04, 0)),
    band: keep(new THREE.CylinderGeometry(0.28, 0.28, 0.07, 32).translate(0, 0.115, 0)),
    dome: keep(new THREE.SphereGeometry(0.2, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1).translate(0, 0.15, 0)),
    cap: keep(new THREE.CylinderGeometry(0.07, 0.085, 0.06, 16).translate(0, 0.28, 0)),
    prongs: keep(mergeGeometries([0, 1, 2, 3].map((i) => { const a = (i * Math.PI) / 2 + Math.PI / 4; return new THREE.ConeGeometry(0.03, 0.1, 8).rotateZ(-0.7).translate(0.17, 0.25, 0).rotateY(a); }))!),
    lamp: keep(new THREE.SphereGeometry(0.055, 14, 10)),
  };
  const steel = keep(new THREE.MeshStandardMaterial({ color: '#4a5059', roughness: 0.45, metalness: 0.6 }));
  const mineMats = {
    steel, band: keep(new THREE.MeshStandardMaterial({ map: mineTex, roughness: 0.5 })),
    dome: keep(new THREE.MeshStandardMaterial({ color: '#6a7480', roughness: 0.35, metalness: 0.7 })),
    cap: keep(new THREE.MeshStandardMaterial({ color: '#b3301f', roughness: 0.4 })),
    // three shared lamp states instead of a material per mine: off, lit (orange), lit and hot (red)
    off: keep(new THREE.MeshStandardMaterial({ color: '#4a1410', emissive: '#ff2a18', emissiveIntensity: 0.12 })),
    on: keep(new THREE.MeshStandardMaterial({ color: '#ffb060', emissive: GLOW.mine.color, emissiveIntensity: 3.2 })),
    hot: keep(new THREE.MeshStandardMaterial({ color: '#ff6050', emissive: GLOW.mine.hot, emissiveIntensity: 4 })),
  };
  const mines: { g: THREE_NS.Group; lamp: THREE_NS.Mesh }[] = [];
  function mineObj(i: number) {
    if (mines[i]) return mines[i];
    const g = new THREE.Group(), add = (geo: THREE_NS.BufferGeometry, mat: THREE_NS.Material, cast = false) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; g.add(m); return m; };
    add(mineParts.housing, mineMats.steel, true); add(mineParts.band, mineMats.band, true); add(mineParts.dome, mineMats.dome, true); add(mineParts.cap, mineMats.cap); add(mineParts.prongs, mineMats.steel);
    const lamp = add(mineParts.lamp, mineMats.off); lamp.position.y = 0.34;
    scene.add(g);
    return (mines[i] = { g, lamp });
  }
  const flag = new THREE.Group();
  {
    const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 8)), keep(new THREE.MeshStandardMaterial({ color: '#f6f1e7' })));
    pole.position.y = 0.45; pole.castShadow = true;
    const cloth = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.42, 0.26, 6, 1)), keep(new THREE.MeshStandardMaterial({ color: '#e5484d', side: THREE.DoubleSide })));
    cloth.position.set(0.22, 0.75, 0); cloth.castShadow = true; cloth.name = 'cloth';
    const glow = new THREE.Mesh(keep(new THREE.RingGeometry(0.42, 0.55, 40)), keep(new THREE.MeshBasicMaterial({ color: '#ffd34d', transparent: true, opacity: 0.6 })));
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.02; glow.name = 'glow';
    flag.add(pole, cloth, glow); flag.visible = false; scene.add(flag);
  }

  // ---------- particles: one additive system (fire, sparks, flashes) and one normal (smoke, chips); small pools, a few particles per effect ----------
  const dotTex = keep(canvasTex(THREE, 64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }));
  const scaleU = { value: 600 }, gainU = { value: 1 }, noGain = { value: 1 };
  // one shader for all point sprites (particles, halos): size in tiles, fades by the texture's alpha; the point size is capped to what the GPU draws
  const gl = renderer.getContext(), maxPx = { value: Math.min(512, (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array)[1] || 64) };
  function pointMat(map: THREE_NS.Texture, gain: { value: number }, additive: boolean) {
    return keep(new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, scale: scaleU, gain, maxPx },
      vertexShader: 'attribute float size; attribute float alpha; attribute vec3 color; varying float vA; varying vec3 vC; uniform float scale; uniform float maxPx; void main(){ vA = alpha; vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(size * scale / -mv.z, maxPx); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D map;\nuniform float gain;\nvarying float vA;\nvarying vec3 vC;\nvoid main() {\n  float a = texture2D(map, gl_PointCoord).a * vA;\n  if (a < 0.01) discard;\n  gl_FragColor = vec4(vC * gain, a);\n  #include <tonemapping_fragment>\n  #include <colorspace_fragment>\n}',
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
  }
  const colorOf = new Map<string, THREE_NS.Color>(); // parsed once: a CSS colour string is not parsed again for every particle
  const parsed = (c: string) => { let k = colorOf.get(c); if (!k) colorOf.set(c, (k = new THREE.Color(c))); return k; };
  function particles(n: number, additive: boolean) {
    const geo = keep(new THREE.BufferGeometry());
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
    const posA = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), colA = new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage);
    const sizeA = new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage), alphaA = new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posA); geo.setAttribute('color', colA); geo.setAttribute('size', sizeA); geo.setAttribute('alpha', alphaA);
    const mat = pointMat(dotTex, additive ? gainU : noGain, additive);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = additive ? 6 : 5;
    scene.add(pts);
    const tw = new Float32Array(n), vel = new Float32Array(n * 3), life = new Float32Array(n), max = new Float32Array(n), s0 = new Float32Array(n), s1 = new Float32Array(n), a0 = new Float32Array(n), grav = new Float32Array(n), drag = new Float32Array(n);
    const c0 = new Float32Array(n * 3), c1 = new Float32Array(n * 3);
    let head = 0, live = false, cap = n; // live: something may still be visible (nothing to update or upload otherwise); cap: new particles use only the first `cap` slots (quality level)
    return {
      /** Share of the pool new particles may use (the rest finishes what it was doing). */
      budget(k: number) { cap = Math.max(8, Math.min(n, Math.round(n * k))); if (head >= cap) head = 0; },
      spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, lifeS: number, size0: number, size1: number, from: string, to: string, al = 1, g = 0, dr = 0, twinkle = 0) {
        const i = head; head = (head + 1) % cap; live = true;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
        life[i] = max[i] = lifeS; s0[i] = size0; s1[i] = size1; a0[i] = al; grav[i] = g; drag[i] = dr; tw[i] = twinkle;
        const k0 = parsed(from), k1 = parsed(to);
        c0[i * 3] = k0.r; c0[i * 3 + 1] = k0.g; c0[i * 3 + 2] = k0.b; c1[i * 3] = k1.r; c1[i * 3 + 1] = k1.g; c1[i * 3 + 2] = k1.b;
      },
      /** Removes everything at once (a new round). */
      clear() { life.fill(0); alpha.fill(0); alphaA.needsUpdate = true; live = false; },
      update(dt: number) {
        if (!live) return;
        let any = false;
        for (let i = 0; i < n; i++) {
          if (life[i] <= 0) { if (alpha[i]) alpha[i] = 0; continue; }
          any = true;
          life[i] -= dt;
          const k = Math.max(0, 1 - life[i] / max[i]), f = Math.max(0, 1 - drag[i] * dt);
          vel[i * 3] *= f; vel[i * 3 + 2] *= f; vel[i * 3 + 1] = vel[i * 3 + 1] * f - grav[i] * dt;
          pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] = Math.max(0.02, pos[i * 3 + 1] + vel[i * 3 + 1] * dt); pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          size[i] = s0[i] + (s1[i] - s0[i]) * k;
          alpha[i] = a0[i] * (life[i] > 0 ? Math.min(1, (1 - k) * 1.6) : 0) * (1 - tw[i] + tw[i] * (0.5 + 0.5 * Math.sin(life[i] * 90 + i * 2.7))); // sparks twinkle
          for (let j = 0; j < 3; j++) col[i * 3 + j] = c0[i * 3 + j] + (c1[i * 3 + j] - c0[i * 3 + j]) * k;
        }
        live = any;
        posA.needsUpdate = colA.needsUpdate = sizeA.needsUpdate = alphaA.needsUpdate = true; // (the last pass also uploads the zeroed alphas)
      },
    };
  }
  const glow = particles(lite ? FX.lite.glow : FX.pools.glow, true), smoke = particles(lite ? FX.lite.smoke : FX.pools.smoke, false);
  const R = Math.random, spread = (s: number) => (R() - 0.5) * s;
  let partShare = 1; // the quality level's share of the particles of every effect
  const many = (k: number) => (k > 0 ? Math.max(1, Math.round(k * FX.amount * partShare)) : 0);
  // shock waves: flat glowing rings that race out over the floor (a few, reused)
  const waveGeo = keep(new THREE.RingGeometry(0.95, 1, 64).rotateX(-Math.PI / 2));
  renderer.localClippingEnabled = true;
  const fieldClip = [new THREE.Plane(new THREE.Vector3(1, 0, 0), cols / 2), new THREE.Plane(new THREE.Vector3(-1, 0, 0), cols / 2), new THREE.Plane(new THREE.Vector3(0, 0, 1), rows / 2), new THREE.Plane(new THREE.Vector3(0, 0, -1), rows / 2)]; // waves stay on the field
  const waves = Array.from({ length: 6 }, () => {
    const m = new THREE.Mesh(waveGeo, keep(new THREE.MeshBasicMaterial({ color: '#ffd08a', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, clippingPlanes: fieldClip })));
    m.renderOrder = 4; m.visible = false; scene.add(m);
    return { m, t: 1, len: 0.45, r: 2 };
  });
  let nextWave = 0;
  function wave(x: number, z: number, r: number, len: number) {
    if (!FX.shockwave) return;
    const w = waves[nextWave++ % waves.length];
    w.m.position.set(x, 0.03, z); w.t = 0; w.len = len; w.r = r; w.m.visible = true;
  }
  function clearWaves() { for (const w of waves) w.m.visible = false; }
  function updateWaves(dt: number) {
    for (const w of waves) {
      if (!w.m.visible) continue;
      w.t += dt / w.len;
      if (w.t >= 1) { w.m.visible = false; continue; }
      const e = 1 - (1 - w.t) ** 3;
      w.m.scale.setScalar(0.2 + e * w.r);
      (w.m.material as THREE_NS.MeshBasicMaterial).opacity = FX.wave.opacity * (1 - w.t) ** 2;
    }
  }
  // chunks of cardboard: a small pool of tumbling flat pieces (renderer only, no collisions with the game)
  const CK = FX.chunks, CKN = lite ? FX.lite.chunks : CK.pool, ckCol = CK.colors.map((c) => new THREE.Color(c)), woodCol = WALLS.wood.map((c) => new THREE.Color(c));
  const chunkMesh = new THREE.InstancedMesh(keep(new RoundedBoxGeometry(1, 0.28, 0.8, 1, 0.08)), keep(new THREE.MeshStandardMaterial({ roughness: 0.85 })), CKN);
  chunkMesh.castShadow = chunkMesh.receiveShadow = true; chunkMesh.frustumCulled = false;
  const chunks = Array.from({ length: CKN }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, s: 0 }));
  const E = new THREE.Euler(), hide = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < CKN; i++) { chunkMesh.setMatrixAt(i, hide); chunkMesh.setColorAt(i, C.setRGB(1, 1, 1)); }
  scene.add(chunkMesh);
  let nextChunk = 0, chunksLive = 0;
  function throwChunks(x: number, z: number, n: number, speed: number, pal = ckCol) {
    for (let k = 0; k < n; k++) {
      const i = nextChunk; nextChunk = (nextChunk + 1) % CKN;
      const c = chunks[i], a = R() * 6.283, v = (0.5 + R()) * speed;
      c.life = 1.6 + R() * 1.2; c.s = CK.size * (1 - CK.vary + R() * CK.vary * 2);
      c.x = x + spread(0.3); c.y = 0.3 + R() * 0.3; c.z = z + spread(0.3);
      c.vx = Math.cos(a) * v; c.vy = 2 + R() * 3.5; c.vz = Math.sin(a) * v;
      c.rx = R() * 6; c.ry = R() * 6; c.rz = R() * 6; c.wx = spread(16); c.wy = spread(16); c.wz = spread(16);
      chunkMesh.setColorAt(i, C.copy(pal[Math.floor(R() * pal.length)]).multiplyScalar(0.8 + R() * 0.3));
      chunksLive++;
    }
    if (chunkMesh.instanceColor) chunkMesh.instanceColor.needsUpdate = true;
  }
  function clearChunks() { for (let i = 0; i < CKN; i++) { chunks[i].life = 0; chunkMesh.setMatrixAt(i, hide); } chunksLive = 0; chunkMesh.instanceMatrix.needsUpdate = true; }
  function updateChunks(dt: number) {
    if (!chunksLive) return;
    let live = 0;
    for (let i = 0; i < CKN; i++) {
      const c = chunks[i];
      if (c.life <= 0) continue;
      c.life -= dt;
      if (c.life <= 0) { chunkMesh.setMatrixAt(i, hide); continue; }
      live++;
      c.vy -= 11 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      c.rx += c.wx * dt; c.ry += c.wy * dt; c.rz += c.wz * dt;
      if (c.y < c.s * 0.2) { // lands: bounces a little, slides and stops tumbling
        c.y = c.s * 0.2; c.vy = c.vy < -1 ? -c.vy * 0.3 : 0; c.vx *= 0.7; c.vz *= 0.7; c.wx *= 0.5; c.wy *= 0.5; c.wz *= 0.5;
      }
      const sc = c.s * Math.min(1, c.life / 0.5); // shrinks away at the end
      chunkMesh.setMatrixAt(i, M.compose(V.set(c.x, c.y, c.z), Q.setFromEuler(E.set(c.rx, c.ry, c.rz)), S2.set(sc, sc, sc)));
    }
    chunksLive = live;
    chunkMesh.instanceMatrix.needsUpdate = true;
  }
  // ---------- fake bloom: halos (soft additive points) and warm light spots on the floor; small pools, rewritten every frame, no lights added ----------
  const QI = new THREE.Quaternion();
  const haloTex = keep(canvasTex(THREE, 64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,.55)'); g.addColorStop(0.55, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }));
  /** A fixed set of point sprites rewritten by the caller (halos, aim dots): arrays to fill, then `flush(n)` draws the first n. */
  function pointSet(n: number, map: THREE_NS.Texture, additive: boolean, order: number) {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
    const geo = keep(new THREE.BufferGeometry());
    const A = ([['position', pos, 3], ['color', col, 3], ['size', size, 1], ['alpha', alpha, 1]] as const).map(([name, arr, k]) => { const a = new THREE.BufferAttribute(arr, k).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; });
    const pts = new THREE.Points(geo, pointMat(map, noGain, additive));
    pts.frustumCulled = false; pts.renderOrder = order; scene.add(pts);
    return { pos, col, size, alpha, pts, flush(count: number) { geo.setDrawRange(0, count); for (const a of A) a.needsUpdate = true; } };
  }
  const halos = (() => {
    const n = GLOW.pools.halos, ps = pointSet(n, haloTex, true, 7), { pos, col, size, alpha } = ps;
    let k = 0, shown = 0;
    return {
      add(x: number, y: number, z: number, s: number, c: THREE_NS.Color, a: number) {
        if (k >= n) return;
        pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z; col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; size[k] = s; alpha[k++] = a;
      },
      flush() { if (k || shown) ps.flush(k); shown = k; k = 0; },
    };
  })();
  const spotTex = keep(canvasTex(THREE, 64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.55)'); g.addColorStop(0.65, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }));
  const SPOTS = GLOW.pools.spots;
  const spotMesh = keep(new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), keep(maskByHoles(THREE, new THREE.MeshBasicMaterial({ map: spotTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }))), SPOTS));
  spotMesh.frustumCulled = false; spotMesh.renderOrder = 3; spotMesh.count = 0; spotMesh.setColorAt(0, C.setRGB(0, 0, 0)); scene.add(spotMesh);
  let nSpot = 0, shownSpots = 0;
  function spot(x: number, z: number, size: number, c: THREE_NS.Color, a: number) {
    if (nSpot >= SPOTS) return;
    spotMesh.setMatrixAt(nSpot, M.compose(V.set(x, 0.014, z), QI, S2.set(size, 1, size)));
    spotMesh.setColorAt(nSpot++, C.setRGB(c.r * a, c.g * a, c.b * a));
  }
  function flushSpots() {
    if (nSpot || shownSpots) { spotMesh.count = nSpot; spotMesh.instanceMatrix.needsUpdate = true; spotMesh.instanceColor!.needsUpdate = true; }
    shownSpots = nSpot; nSpot = 0;
  }
  // a short flash = halo in the air + light spot on the floor, both decaying; a pool of 40
  type FlashCfg = { halo: number; spot: number; life: number; color: THREE_NS.Color; strength: number };
  const fc = (g: { halo: number; spot: number; life: number; color: string; strength: number }): FlashCfg => ({ ...g, color: new THREE.Color(g.color) });
  const F = { muzzle: fc(GLOW.muzzle), bounce: fc(GLOW.bounce), pop: fc(GLOW.pop), blast: fc(GLOW.blast), small: fc(GLOW.small), after: fc(GLOW.afterglow) };
  const flashes = Array.from({ length: 40 }, () => ({ t: 1, x: 0, y: 0, z: 0, f: F.pop, k: 1 }));
  let nextFlash = 0;
  function flash(x: number, y: number, z: number, f: FlashCfg, k = 1) {
    const o = flashes[nextFlash]; nextFlash = (nextFlash + 1) % flashes.length;
    o.t = 0; o.x = x; o.y = y; o.z = z; o.f = f; o.k = k;
  }
  function updateFlashes(dt: number) {
    for (const o of flashes) {
      if (o.t >= 1) continue;
      o.t += dt / o.f.life;
      if (o.t >= 1) continue;
      const a = (1 - o.t) ** 2;
      halos.add(o.x, o.y, o.z, o.f.halo * o.k * (0.7 + 0.5 * o.t), o.f.color, 0.9 * a);
      spot(o.x, o.z, o.f.spot * o.k * (0.6 + 0.6 * o.t), o.f.color, o.f.strength * a);
    }
  }
  const lampCol = { fast: new THREE.Color(GLOW.fast.color), mine: new THREE.Color(GLOW.mine.color), hot: new THREE.Color(GLOW.mine.hot) };

  // ---------- the boss's flare (FLARE): a dome and a floor ring swell to FLARE_R, hot white, and glowing sparks fly out; a shell destroyed inside gives a small spark ----------
  const FLR = FLARE, flareR = FLARE_R / T; // radius in tiles
  const flareDomeGeo = keep(new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2));
  const flareRingGeo = keep(new THREE.RingGeometry(1 - FLR.ring.width, 1, 64).rotateX(-Math.PI / 2));
  const flareColor = new THREE.Color(FLR.color), flareLampColor = new THREE.Color(FLR.lamp.color);
  const flares = Array.from({ length: FLR.pool }, () => {
    const dome = new THREE.Mesh(flareDomeGeo, keep(new THREE.ShaderMaterial({
      uniforms: { uColor: { value: flareColor }, uK: { value: 0 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform vec3 uColor; uniform float uK; varying vec3 vN; varying vec3 vV;
        void main() { float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), ${FLR.dome.power.toFixed(2)}); gl_FragColor = vec4(uColor, (0.1 + f) * uK);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    })));
    const ring = new THREE.Mesh(flareRingGeo, keep(new THREE.MeshBasicMaterial({ color: FLR.color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, clippingPlanes: fieldClip })));
    dome.renderOrder = 7; ring.renderOrder = 4; dome.visible = ring.visible = false; dome.frustumCulled = ring.frustumCulled = false; scene.add(dome, ring);
    return { dome, ring, age: -1 };
  });
  let nextFlare = 0, anyFlare = false; // anyFlare: some boss has its flare on this frame (shells vanishing near it were shot down by it)
  function flareBurst(x: number, z: number) {
    const f = flares[nextFlare++ % flares.length];
    f.age = 0; f.dome.position.set(x, 0, z); f.ring.position.set(x, 0.035, z); f.dome.visible = f.ring.visible = true;
    flash(x, 0.7, z, F.bounce, FLR.flash);
    glow.spawn(x, 0.6, z, 0, 0, 0, 0.14, 1.2, 2.4, '#ffffff', FLR.color, 1);
    const S = FLR.sparks;
    for (let i = 0, n = many(S.count); i < n; i++) { const a = R() * 6.283, s = between(S.speed), c = Math.cos(a), sn = Math.sin(a); glow.spawn(x + c * 0.5, 0.3 + R() * 0.6, z + sn * 0.5, c * s, 0.5 + R() * 2, sn * s, between(S.life), S.size, 0.02, '#ffffff', '#ffe2a0', 1, 4, 1.8, 0.7); }
  }
  /** A hostile shell destroyed inside the pulse: a bright pinpoint and a few pale sparks. */
  function flareCatch(x: number, y: number, z: number) {
    flash(x, y, z, F.pop, FLR.catch.flash);
    for (let i = 0, n = many(FLR.catch.count); i < n; i++) { const a = R() * 6.283, s = 1.5 + R() * 2.5; glow.spawn(x, y, z, Math.cos(a) * s, 0.4 + R() * 1.2, Math.sin(a) * s, 0.2 + R() * 0.2, 0.09, 0.02, '#ffffff', '#ffe2a0', 1, 5, 2, 0.7); }
  }
  function clearFlares() { for (const f of flares) { f.age = -1; f.dome.visible = f.ring.visible = false; } }
  function updateFlares(dt: number) {
    for (const f of flares) {
      if (f.age < 0) continue;
      f.age += dt;
      const k = f.age / FLR.life;
      if (k >= 1) { f.age = -1; f.dome.visible = f.ring.visible = false; continue; }
      const u = Math.min(1, k / FLR.expand), r = flareR * (1 - (1 - u) ** 3), fade = (1 - k) ** 1.5;
      f.dome.scale.set(r, r * FLR.dome.height, r); (f.dome.material as THREE_NS.ShaderMaterial).uniforms.uK.value = FLR.dome.strength * fade;
      f.ring.scale.setScalar(r); (f.ring.material as THREE_NS.MeshBasicMaterial).opacity = FLR.ring.opacity * fade;
    }
  }

  // ---------- fireballs: a big blast is several swelling, jagged balls with slightly shifted timing; each is three nested layers (deep red-orange shell,
  // orange-yellow middle, white-hot core), the first one also leaves a dark smoke ring on the floor and drives one of two pooled warm lights ----------
  const FB = FX.fireball, LI = FB.light, col3 = (l: readonly string[]) => l.map((c) => new THREE.Color(c));
  const fbCol = { outer: col3(FB.outer), inner: col3(FB.inner), core: col3(FB.core) };
  let lumpsN = lite ? FX.lite.lumps : FB.lumps.length; // how many fireballs a big blast makes (the quality level may lower it)
  const ballGeo = keep((() => {
    const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position; // a lumpy shape: the push depends on the position only, so shared corners stay together
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.07 * Math.sin(x * 6.1 + y * 4.3) * Math.cos(z * 5.7 + x * 2.3); p.setXYZ(i, x * k, y * k, z * k); }
    return g;
  })());
  const ringGeo = keep(new THREE.TorusGeometry(1, 0.11, 8, 48).rotateX(Math.PI / 2));
  // two warm point lights without shadows, always in the scene (a constant light count means no shader recompiles); intensity 0 while free. Not in the light preview.
  const blastLights = lite ? [] : [0, 1].map(() => { const l = new THREE.PointLight(LI.color, 0, LI.distance, LI.decay); scene.add(l); return { l, owner: null as object | null }; });
  let nextLight = 0;
  type Ball = { on: boolean; age: number; x: number; z: number; k: number; rise: number; main: boolean; light: (typeof blastLights)[number] | null; outer: THREE_NS.Mesh; inner: THREE_NS.Mesh; core: THREE_NS.Mesh; ring: THREE_NS.Mesh };
  const balls: Ball[] = Array.from({ length: lite ? FX.lite.fireballs : FB.pool }, () => {
    const fire = () => keep(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    const add = (geo: THREE_NS.BufferGeometry, mat: THREE_NS.MeshBasicMaterial, order: number) => { const m = new THREE.Mesh(geo, mat); m.visible = false; m.renderOrder = order; m.frustumCulled = false; scene.add(m); return m; };
    return {
      on: false, age: 0, x: 0, z: 0, k: 1, rise: 0, main: false, light: null,
      outer: add(ballGeo, fire(), 8), inner: add(ballGeo, fire(), 8), core: add(ballGeo, fire(), 8),
      ring: add(ringGeo, keep(new THREE.MeshBasicMaterial({ color: FB.ring.color, transparent: true, depthWrite: false, fog: false, clippingPlanes: fieldClip })), 4),
    };
  });
  let nextBall = 0;
  function fireball(x: number, z: number, k: number) {
    for (let i = 0; i < lumpsN; i++) {
      const l = FB.lumps[i], b = balls[nextBall]; nextBall = (nextBall + 1) % balls.length;
      b.on = true; b.age = -l.delay; b.x = x + l.dx * k; b.z = z + l.dz * k; b.k = k * l.k; b.rise = l.rise; b.main = i === 0; b.light = null;
      b.outer.visible = b.inner.visible = b.core.visible = b.ring.visible = false;
      if (b.main && blastLights.length && blastLights[0].l.visible) { b.light = blastLights[nextLight++ % blastLights.length]; b.light.owner = b; b.light.l.position.set(x, LI.height, z); }
    }
  }
  function clearBalls() {
    for (const b of balls) { b.on = false; b.light = null; b.outer.visible = b.inner.visible = b.core.visible = b.ring.visible = false; }
    for (const L of blastLights) { L.l.intensity = 0; L.owner = null; }
  }
  function updateBalls(dt: number) {
    for (const b of balls) {
      if (!b.on) continue;
      b.age += dt;
      if (b.age < 0) continue; // waiting for its turn
      const k = b.age / FB.life, kr = b.age / FB.ring.life, kc = k / FB.coreLife;
      if (b.light?.owner === b) { const kl = b.age / LI.life; b.light.l.intensity = kl < 1 ? LI.intensity * (1 - kl) ** 2 : 0; if (kl >= 1) b.light = null; }
      b.ring.visible = b.main && kr < 1;
      b.outer.visible = b.inner.visible = k < 1; b.core.visible = kc < 1;
      if (k >= 1 && !b.ring.visible) { b.on = false; continue; }
      if (b.ring.visible) {
        const re = 1 - (1 - kr) ** 2, R2 = FB.ring.radius * b.k * re;
        b.ring.scale.set(R2, R2 * 0.55, R2); b.ring.position.set(b.x, 0.1 + 0.2 * re, b.z);
        (b.ring.material as THREE_NS.MeshBasicMaterial).opacity = FB.ring.opacity * (1 - kr) ** 1.3 * Math.min(1, kr * 10);
      }
      if (k >= 1) continue;
      const e = 1 - (1 - k) ** 3, R = FB.radius * b.k * (0.25 + 0.75 * e), y = 0.25 + 0.3 * e + b.rise * e;
      const om = b.outer.material as THREE_NS.MeshBasicMaterial, im = b.inner.material as THREE_NS.MeshBasicMaterial, cm = b.core.material as THREE_NS.MeshBasicMaterial;
      b.outer.scale.set(R, R * 0.85, R); b.outer.position.set(b.x, y, b.z);
      b.inner.scale.set(R * 0.64, R * 0.55, R * 0.64); b.inner.position.set(b.x, y + 0.03, b.z);
      om.color.lerpColors(fbCol.outer[0], fbCol.outer[1], k); om.opacity = 0.75 * (1 - k) ** 1.5;
      im.color.lerpColors(fbCol.inner[0], fbCol.inner[1], k); im.opacity = 0.75 * (1 - k) ** 2;
      if (kc < 1) { b.core.scale.set(R * 0.3, R * 0.27, R * 0.3); b.core.position.set(b.x, y + 0.05, b.z); cm.color.lerpColors(fbCol.core[0], fbCol.core[1], kc); cm.opacity = 0.8 * (1 - kc) ** 1.4; }
    }
  }

  // ---------- shell pieces: when a shell is destroyed it flies apart (nose, casing, a bit of tube), a few tumbling meshes from a pool ----------
  const FR = FX.frags;
  function tumbler(geo: THREE_NS.BufferGeometry, n: number) {
    const tm = keep(new THREE.MeshStandardMaterial({ roughness: SHELL.roughness, metalness: SHELL.metalness, emissive: SHELL.glow })); tm.envMap = scene.environment; tm.envMapIntensity = SHELL.env;
    const mesh = keep(new THREE.InstancedMesh(keep(geo), tm, n));
    mesh.frustumCulled = false; mesh.castShadow = true;
    const p = Array.from({ length: n }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, s: 1, r: 0.05 }));
    for (let i = 0; i < n; i++) { mesh.setMatrixAt(i, hide); mesh.setColorAt(i, C.setRGB(1, 1, 1)); }
    scene.add(mesh);
    let head = 0, live = false;
    return {
      spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number, col: THREE_NS.Color) {
        const i = head; head = (head + 1) % n; live = true;
        const q = p[i];
        q.life = FR.life * (0.8 + R() * 0.4); q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.s = s; q.r = SHELL.radius * s * 0.8;
        q.rx = R() * 6; q.ry = R() * 6; q.rz = R() * 6; q.wx = spread(FR.spin * 2); q.wy = spread(FR.spin * 2); q.wz = spread(FR.spin * 2);
        mesh.setColorAt(i, col); mesh.instanceColor!.needsUpdate = true;
      },
      clear() { for (let i = 0; i < n; i++) { p[i].life = 0; mesh.setMatrixAt(i, hide); } mesh.instanceMatrix.needsUpdate = true; live = false; },
      update(dt: number) {
        if (!live) return;
        let any = false;
        for (let i = 0; i < n; i++) {
          const q = p[i];
          if (q.life <= 0) continue;
          q.life -= dt;
          if (q.life <= 0) { mesh.setMatrixAt(i, hide); continue; }
          any = true;
          q.vy -= FR.gravity * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
          q.rx += q.wx * dt; q.ry += q.wy * dt; q.rz += q.wz * dt;
          if (q.y < q.r) { q.y = q.r; q.vy = q.vy < -1 ? -q.vy * 0.35 : 0; q.vx *= 0.6; q.vz *= 0.6; q.wx *= 0.5; q.wy *= 0.5; q.wz *= 0.5; }
          const sc = q.s * Math.min(1, q.life / 0.3);
          mesh.setMatrixAt(i, M.compose(V.set(q.x, q.y, q.z), Q.setFromEuler(E.set(q.rx, q.ry, q.rz)), S2.set(sc, sc, sc)));
        }
        live = any;
        mesh.instanceMatrix.needsUpdate = true;
      },
    };
  }
  const fragNose = tumbler(new THREE.ConeGeometry(SHELL.radius, SHELL.length * 0.35, 12), FR.noses), fragBody = tumbler(new THREE.CylinderGeometry(SHELL.radius, SHELL.radius, SHELL.length * 0.5, 12), FR.bodies);
  const fragPlate = tumbler(new THREE.BoxGeometry(...BOSS.plate), BOSS.plates), plateCol = new THREE.Color(TANK_PAINT.boss.shade).multiplyScalar(1.6);
  /** A hit on a tank with hit points (the boss): a white flash on the model (done by the caller), a light flash, spark lines and a plate of its armour flying off. */
  function bossHit(x: number, z: number, plate = true) {
    flash(x, 0.7, z, F.bounce, 1.6);
    for (let i = 0; i < BOSS.sparks; i++) { const a = R() * 6.28, s = between(SP.speed); sparkEmit(x + Math.cos(a) * 0.3, 0.5 + R() * 0.7, z + Math.sin(a) * 0.3, Math.cos(a) * s, between(SP.lift) + 1, Math.sin(a) * s); }
    if (!plate) return; // a boss with armour plates loses those instead (armorHit)
    const a = R() * 6.28;
    fragPlate.spawn(x + Math.cos(a) * 0.3, 0.9, z + Math.sin(a) * 0.3, Math.cos(a) * 2.2 + spread(1), 3 + R() * 2.5, Math.sin(a) * 2.2 + spread(1), 1, plateCol);
  }
  // ---------- the boss's armour (BOSS.armor): a plate breaks off on the side that was hit; the last one goes with a wreath of sparks and a jolt; a regrown one folds back in ----------
  /** A practice target of the lobby is back: a ring of dust puffs and a faint flash on its spot (the target itself grows in, see `born`). */
  function lobbyPop(x: number, z: number, k: number) {
    flash(x, 0.3, z, F.small, 0.8 * k);
    for (let i = 0; i < LOBBY.puffs; i++) { const a = (i / LOBBY.puffs) * 6.283 + R(), s = 0.5 + R() * 0.5; smoke.spawn(x + Math.cos(a) * 0.3 * k, 0.1, z + Math.sin(a) * 0.3 * k, Math.cos(a) * s, 0.2 + R() * 0.3, Math.sin(a) * s, 0.5 + R() * 0.3, 0.2, 0.55, LOBBY.dust[0], LOBBY.dust[1], 0.5, -0.1, 2); }
  }
  const AR = BOSS.armor, armorCol = new THREE.Color(AR.color).multiplyScalar(0.55);
  function armorHit(ob: Obj) {
    const m = ob.model, bx = m.root.position.x, bz = m.root.position.z;
    m.armor(ob.armor!, ob.max, false, ob.hd < 9 ? ob.hx : 0, ob.hd < 9 ? ob.hz : 0);
    const p = m.lastPlate;
    flash(p.x, p.y, p.z, F.bounce, 1.7);
    glow.spawn(p.x, p.y, p.z, 0, 0, 0, 0.1, 0.45, 0.9, '#ffffff', '#ffd27a', 1);
    for (let i = 0, n = many(AR.sparks); i < n; i++) { // a rain of sparks, thrown out and up from the plate
      const sp = between(SP.speed), k = 0.4 + R() * 0.8;
      sparkEmit(p.x + spread(0.12), p.y + spread(0.1), p.z + spread(0.12), p.nx * sp * k + spread(sp * 0.4), between(SP.lift) + 1, p.nz * sp * k + spread(sp * 0.4));
    }
    fragPlate.spawn(p.x, p.y, p.z, p.nx * 2.4 + spread(1), 3 + R() * 2, p.nz * 2.4 + spread(1), AR.flyScale, armorCol);
    if (ob.armor) return;
    flash(bx, 0.6, bz, F.blast, 0.9); // the last plate: a wreath of sparks, dust and a jolt of the camera
    for (let i = 0, n = many(AR.ring); i < n; i++) {
      const a = (i / n) * 6.283 + R() * 0.2, sp = between(SP.speed) * 0.9, c = Math.cos(a), sn = Math.sin(a);
      sparkEmit(bx + c * 0.45, 0.45 + R() * 0.3, bz + sn * 0.45, c * sp, between(SP.lift) + 0.5, sn * sp);
      if (i % 3 === 0) smoke.spawn(bx + c * 0.5, 0.4, bz + sn * 0.5, c * 0.9, 0.3, sn * 0.9, 0.9, 0.2, 0.7, AR.smoke.to, '#cfc6b8', 0.5, -0.1, 1.5);
    }
    kick = Math.max(kick, AR.kick);
  }
  function armorUp(ob: Obj) {
    ob.model.armor(ob.armor!, ob.max, false, 0, 0);
    const p = ob.model.lastPlate;
    flash(p.x, p.y, p.z, F.bounce, 0.7);
    for (let i = 0; i < 3; i++) sparkEmit(p.x + spread(0.1), p.y, p.z + spread(0.1), spread(1.2), 1.5 + R(), spread(1.2));
  }
  /** A heavy shot: the muzzle rings glow; the first one after a pause (the start of a salvo) also charges up with a glow and a few puffs of smoke. */
  function bossShot(ob: Obj, x: number, y: number, z: number, ux: number, uz: number) {
    ob.model.heat();
    if (clock - ob.shot > AR.heat.gap) {
      glow.spawn(x + ux * 0.1, y, z + uz * 0.1, ux * 0.3, 0, uz * 0.3, 0.4, 0.4, 0.05, '#ffb060', '#ff5a10', 0.85);
      for (let i = 0, n = many(AR.heat.puffs); i < n; i++) smoke.spawn(x + ux * 0.25 + spread(0.1), y + 0.05, z + uz * 0.25 + spread(0.1), ux * (0.4 + R() * 0.5) + spread(0.3), 0.4 + R() * 0.4, uz * (0.4 + R() * 0.5) + spread(0.3), 1.1 + R() * 0.6, 0.22, 0.9, HV.puff.from, HV.puff.to, 0.5, -0.1, 1.5);
    }
    ob.shot = clock;
  }
  const fragCol = { nose: new THREE.Color(SHELL.nose), body: new THREE.Color(SHELL.body), rNose: new THREE.Color(SHELL.rocketNose), rBody: new THREE.Color(SHELL.rocketBody), hNose: new THREE.Color(HV.nose), hBody: new THREE.Color(HV.body), hBand: new THREE.Color(HV.band) };
  function shellBreak(x: number, y: number, z: number, vx: number, vy: number, rocket: boolean, heavy: boolean) {
    const k = heavy ? HV.frag : rocket ? SHELL.rocketRadius / SHELL.radius : 1, sp = FR.speed * (heavy ? 1.3 : 1), ax = (vx / T) * 0.25, az = (vy / T) * 0.25;
    fragNose.spawn(x, y, z, ax + spread(sp), 1.6 + R() * 2.4, az + spread(sp), k, heavy ? fragCol.hNose : rocket ? fragCol.rNose : fragCol.nose);
    fragBody.spawn(x, y, z, ax + spread(sp), 1.2 + R() * 2.4, az + spread(sp), k, heavy ? fragCol.hBody : rocket ? fragCol.rBody : fragCol.body);
    fragBody.spawn(x, y, z, ax + spread(sp), 1.2 + R() * 2.4, az + spread(sp), k * 0.65, heavy ? fragCol.hBand : rocket ? fragCol.rBody : fragCol.body);
    if (heavy) { // a heavy shell going off: a flash and a puff of dark smoke
      flash(x, y, z, F.pop, 1.8);
      for (let i = 0; i < 4; i++) smoke.spawn(x + spread(0.2), y * 0.7, z + spread(0.2), spread(1.2), 0.3 + R() * 0.5, spread(1.2), 0.7 + R() * 0.4, 0.25, 0.8, HV.puff.from, HV.puff.to, 0.55, -0.2, 2);
    }
  }

  // ---------- the flame behind a fast shell: one stretched additive quad, a clean tapering jet (wide and white-hot at the shell, narrow and red at the tail) ----------
  const flameTex = keep(canvasTex(THREE, 128, 32, (c) => {
    const img = c.createImageData(128, 32);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 128; x++) {
      const fx = (x + 0.5) / 128, fy = Math.abs(((y + 0.5) / 32) * 2 - 1), half = 0.1 + 0.9 * fx ** 0.8; // half: how wide the jet is here (share of the quad width)
      const edge = Math.max(0, 1 - (fy / half) ** 2) ** 1.5, a = Math.min(1, fx ** 1.1 * 1.25) * edge, m = Math.min(1, fx ** 1.1 + (fy < half * 0.4 ? 0.35 : 0)), j = (y * 128 + x) * 4;
      img.data[j] = 255; img.data[j + 1] = 70 + 185 * m; img.data[j + 2] = 10 + 215 * m * m * m; img.data[j + 3] = a * 255;
    }
    c.putImageData(img, 0, 0);
  }));
  const FL = SHELL.flame;
  const flames = keep(new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(-0.5, 0, 0)), keep(new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, color: FL.color })), FL.pool));
  flames.frustumCulled = false; flames.renderOrder = 6; flames.count = 0; flames.setColorAt(0, C.setRGB(0, 0, 0)); scene.add(flames);
  let nFlame = 0, shownFlames = 0;

  // ---------- the air streak behind every shell: a thin ribbon that tapers to nothing, from the shell's last `points` positions ----------
  // All ribbons share one geometry; every shell owns one pre-allocated slot of it (and a small buffer of its last positions), nothing is allocated per frame.
  // The ribbon lies flat at the shell's height; light grey smoke, near a fast shell hot and brighter.
  const TR = SHELL.trail, TN = TR.points;
  type Trail = { slot: number; hist: Float32Array; n: number }; // hist: x, z of the last positions, newest first
  const trailPos = new Float32Array(TR.pool * TN * 6), trailCol = new Float32Array(TR.pool * TN * 8), trailIdx = new Uint16Array(TR.pool * (TN - 1) * 6), trailTmp = new Float32Array(TN * 2);
  for (let sl = 0; sl < TR.pool; sl++) for (let i = 0; i < TN - 1; i++) trailIdx.set([(sl * TN + i) * 2, (sl * TN + i) * 2 + 1, (sl * TN + i) * 2 + 2, (sl * TN + i) * 2 + 1, (sl * TN + i) * 2 + 3, (sl * TN + i) * 2 + 2], (sl * (TN - 1) + i) * 6);
  const trailGeo = keep(new THREE.BufferGeometry()), trailPosA = new THREE.BufferAttribute(trailPos, 3).setUsage(THREE.DynamicDrawUsage), trailColA = new THREE.BufferAttribute(trailCol, 4).setUsage(THREE.DynamicDrawUsage);
  trailGeo.setAttribute('position', trailPosA); trailGeo.setAttribute('color', trailColA); trailGeo.setIndex(new THREE.BufferAttribute(trailIdx, 1));
  const trailMesh = new THREE.Mesh(trailGeo, keep(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide })));
  trailMesh.frustumCulled = false; trailMesh.renderOrder = 5; scene.add(trailMesh);
  const freeTrails: Trail[] = Array.from({ length: TR.pool }, (_, slot) => ({ slot, hist: new Float32Array((TN - 1) * 2), n: 0 }));
  const trailBase = new THREE.Color(TR.color), trailHot = new THREE.Color(TR.hot), trailHeavy = new THREE.Color(HV.trail.color), trailHeavyFar = new THREE.Color(HV.trail.far);
  let trailDirty = false;
  const takeTrail = () => { const t = freeTrails.pop() ?? null; if (t) t.n = 0; return t; };
  function dropTrail(t: Trail) { trailCol.fill(0, t.slot * TN * 8, (t.slot + 1) * TN * 8); trailDirty = true; freeTrails.push(t); } // alpha 0: the ribbon is gone at once
  /** (hx, hz): the shell's base, (ux, uz): its direction; a new point is stored once it has moved `spacing` tiles. */
  function writeTrail(t: Trail, hx: number, hz: number, y: number, ux: number, uz: number, fast: boolean, rocket: boolean, heavy: boolean) {
    const h = t.hist, tmp = trailTmp;
    if (!t.n || Math.hypot(hx - h[0], hz - h[1]) > (heavy ? HV.trail.spacing : fast ? TR.fastSpacing : TR.spacing)) { h.copyWithin(2, 0, (TN - 2) * 2); h[0] = hx; h[1] = hz; if (t.n < TN - 1) t.n++; }
    const cnt = t.n + 1, W = (heavy ? HV.trail.width : rocket ? TR.rocketWidth : TR.width) / 2, A = heavy ? HV.trail.alpha : fast ? TR.fastAlpha : TR.alpha, c0 = heavy ? trailHeavy : trailBase, c1 = heavy ? trailHeavyFar : trailHot; // heavy: dark near the shell, grey far behind
    tmp[0] = hx; tmp[1] = hz;
    for (let k = 0; k < t.n * 2; k++) tmp[2 + k] = h[k];
    let tx = ux, tz = uz;
    for (let i = 0; i < TN; i++) {
      const j = i < cnt ? i : cnt - 1, u = cnt > 1 ? j / (cnt - 1) : 1, vis = i < cnt && cnt > 1;
      const a = j > 0 ? j - 1 : 0, b = j < cnt - 1 ? j + 1 : cnt - 1, dx = tmp[a * 2] - tmp[b * 2], dz = tmp[a * 2 + 1] - tmp[b * 2 + 1], l = Math.hypot(dx, dz);
      if (l > 1e-5) { tx = dx / l; tz = dz / l; }
      const w = vis ? W * (1 - u) : 0, al = vis ? A * (1 - u) ** 1.3 : 0, hot = heavy ? u : fast ? Math.max(0, 1 - u * 3) : 0, o = (t.slot * TN + i) * 6, c = (t.slot * TN + i) * 8;
      const px = tmp[j * 2], pz = tmp[j * 2 + 1], r = c0.r + (c1.r - c0.r) * hot, g = c0.g + (c1.g - c0.g) * hot, bl = c0.b + (c1.b - c0.b) * hot;
      trailPos[o] = px - tz * w; trailPos[o + 1] = y; trailPos[o + 2] = pz + tx * w; trailPos[o + 3] = px + tz * w; trailPos[o + 4] = y; trailPos[o + 5] = pz - tx * w;
      trailCol[c] = trailCol[c + 4] = r; trailCol[c + 1] = trailCol[c + 5] = g; trailCol[c + 2] = trailCol[c + 6] = bl; trailCol[c + 3] = trailCol[c + 7] = al;
    }
  }

  // ---------- spark lines: short, bright streaks with gravity (a fast shell on a wall, a hit boss). A pool of quads, each tapering from a bright head to a dark tail, facing the camera ----------
  const SP = FX.sparks, SPN = lite ? FX.lite.sparks : SP.pool;
  const spPos = new Float32Array(SPN * 12), spCol = new Float32Array(SPN * 16), spIdx = new Uint16Array(SPN * 6);
  for (let i = 0; i < SPN; i++) spIdx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
  const spGeo = keep(new THREE.BufferGeometry()), spPosA = new THREE.BufferAttribute(spPos, 3).setUsage(THREE.DynamicDrawUsage), spColA = new THREE.BufferAttribute(spCol, 4).setUsage(THREE.DynamicDrawUsage);
  spGeo.setAttribute('position', spPosA); spGeo.setAttribute('color', spColA); spGeo.setIndex(new THREE.BufferAttribute(spIdx, 1));
  const spMesh = new THREE.Mesh(spGeo, keep(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide })));
  spMesh.frustumCulled = false; spMesh.renderOrder = 6; scene.add(spMesh);
  const spS = Array.from({ length: SPN }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1 })), spHead = new THREE.Color(SP.head), spTail = new THREE.Color(SP.tail);
  let spNext = 0, spLive = false;
  function sparkEmit(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    const q = spS[spNext]; spNext = (spNext + 1) % SPN;
    q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.life = q.max = between(SP.life); spLive = true;
  }
  function clearSparks() { for (const q of spS) q.life = 0; spCol.fill(0); spPos.fill(0); spPosA.needsUpdate = spColA.needsUpdate = true; spLive = false; }
  function updateSparks(dt: number) {
    if (!spLive) return;
    let any = false;
    for (let i = 0; i < SPN; i++) {
      const q = spS[i], o = i * 12, c = i * 16;
      if (q.life <= 0) { if (spCol[c + 3] !== 0) { spCol[c + 3] = spCol[c + 7] = spCol[c + 11] = spCol[c + 15] = 0; } continue; }
      q.life -= dt;
      if (q.life <= 0) { spCol[c + 3] = spCol[c + 7] = spCol[c + 11] = spCol[c + 15] = 0; continue; }
      any = true;
      q.vy -= SP.gravity * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < 0.02) { q.y = 0.02; q.vy = q.vy < -0.5 ? -q.vy * 0.3 : 0; q.vx *= 0.6; q.vz *= 0.6; }
      const sp = Math.hypot(q.vx, q.vy, q.vz) || 1, len = sp * SP.streak, k = q.life / q.max;
      let sx = q.vy * dir.z - q.vz * dir.y, sy = q.vz * dir.x - q.vx * dir.z, sz = q.vx * dir.y - q.vy * dir.x; // across the streak, seen from the camera
      const sl = Math.hypot(sx, sy, sz) || 1, w = (SP.width * (0.55 + 0.45 * k)) / 2 / sl; sx *= w; sy *= w; sz *= w;
      const tx = q.x - (q.vx / sp) * len, ty = Math.max(0.01, q.y - (q.vy / sp) * len), tz = q.z - (q.vz / sp) * len;
      spPos[o] = q.x + sx; spPos[o + 1] = q.y + sy; spPos[o + 2] = q.z + sz; spPos[o + 3] = q.x - sx; spPos[o + 4] = q.y - sy; spPos[o + 5] = q.z - sz;
      spPos[o + 6] = spPos[o + 9] = tx; spPos[o + 7] = spPos[o + 10] = ty; spPos[o + 8] = spPos[o + 11] = tz;
      const a = Math.min(1, k * 2.2), m = 1 - k; // the head cools from white to orange
      const r = spHead.r + (spTail.r - spHead.r) * m, g = spHead.g + (spTail.g - spHead.g) * m, b = spHead.b + (spTail.b - spHead.b) * m;
      spCol[c] = spCol[c + 4] = r; spCol[c + 1] = spCol[c + 5] = g; spCol[c + 2] = spCol[c + 6] = b; spCol[c + 3] = spCol[c + 7] = a;
      spCol[c + 8] = spCol[c + 12] = spTail.r; spCol[c + 9] = spCol[c + 13] = spTail.g; spCol[c + 10] = spCol[c + 14] = spTail.b; spCol[c + 11] = spCol[c + 15] = 0;
    }
    spLive = any;
    spPosA.needsUpdate = spColA.needsUpdate = true; // (the last pass also uploads the zeroed alphas)
  }

  // ---------- what a burst cardboard box leaves for good: a sooty stain, flat torn pieces and small scraps (ring buffers, reset with a new world) ----------
  const CM = CARTON_MARKS;
  const sootTex = keep(canvasTex(THREE, 128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 62); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, d = 14 + Math.random() * 40, r = 3 + Math.random() * 9, h = c.createRadialGradient(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 0, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r); h.addColorStop(0, 'rgba(255,255,255,.7)'); h.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = h; c.fillRect(0, 0, 128, 128); }
    c.globalCompositeOperation = 'source-in'; c.fillStyle = CM.soot.color; c.fillRect(0, 0, 128, 128); // white shape → soot colour, alpha kept
  }));
  const soot = keep(new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), keep(maskByHoles(THREE, new THREE.MeshBasicMaterial({ map: sootTex, transparent: true, opacity: CM.soot.strength, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))), CM.cells * 2));
  const plates = keep(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 0.022, 1)), mSide, CM.cells * CM.plates));
  const bits = keep(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 0.02, 1)), keep(new THREE.MeshStandardMaterial({ roughness: 0.9 })), CM.cells * CM.scraps));
  for (const m of [soot, plates, bits]) { m.frustumCulled = false; m.count = 0; m.receiveShadow = true; scene.add(m); }
  soot.renderOrder = 1; plates.castShadow = bits.castShadow = true;
  let markN = 0;
  const between = (r: readonly [number, number]) => r[0] + R() * (r[1] - r[0]);
  function leaveMarks(gx: number, gy: number) {
    const cx = gx - cols / 2 + 0.5, cz = gy - rows / 2 + 0.5, slot = markN++ % CM.cells;
    for (let j = 0; j < 2; j++) { // the big stain in the middle and a smaller, offset one
      const sz = CM.soot.size * (j ? 0.6 : 1);
      soot.setMatrixAt(slot * 2 + j, M.compose(V.set(cx + j * spread(0.5), 0.012 + j * 0.0005, cz + j * spread(0.5)), Q.setFromAxisAngle(UP, R() * 6.28), S2.set(sz, 1, sz * (0.8 + R() * 0.3))));
    }
    const piece = (mesh: THREE_NS.InstancedMesh, idx: number, size: readonly [number, number], y: number, tint: number) => {
      const a = R() * 6.28, d = CM.radius * Math.sqrt(R()), l = between(size);
      mesh.setMatrixAt(idx, M.compose(V.set(cx + Math.cos(a) * d, y, cz + Math.sin(a) * d), Q.setFromEuler(E.set(spread(0.3), R() * 6.28, spread(0.3))), S2.set(l, 1, l * (0.55 + R() * 0.35))));
      mesh.setColorAt(idx, tint ? C.setRGB(1, 1, 1).multiplyScalar(0.7 + R() * 0.4) : C.copy(ckCol[Math.floor(R() * ckCol.length)]).multiplyScalar(0.7 + R() * 0.3));
    };
    for (let i = 0; i < CM.plates; i++) piece(plates, slot * CM.plates + i, CM.plateSize, 0.014 + i * 0.004, 1);
    for (let i = 0; i < CM.scraps; i++) piece(bits, slot * CM.scraps + i, CM.scrapSize, 0.014 + i * 0.003, 0);
    const n = Math.min(markN, CM.cells);
    soot.count = n * 2; plates.count = n * CM.plates; bits.count = n * CM.scraps;
    for (const m of [soot, plates, bits]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  function resetMarks() { markN = 0; soot.count = plates.count = bits.count = 0; }

  // ---------- scuffs: the small dark scratch an ordinary shell leaves on the floor where it bounced off a wall (ring buffer, cleared by the board wipe) ----------
  const scuffTex = keep(canvasTex(THREE, 64, 32, (c) => {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const g = c.createRadialGradient(40, 16, 0, 40, 16, 15); g.addColorStop(0, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 32); // the smudge where it hit
    for (let i = 0; i < 6; i++) { const y = rnd(9, 23), x0 = rnd(4, 24), l = c.createLinearGradient(x0, 0, 60, 0); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(1, `rgba(255,255,255,${rnd(0.45, 0.9)})`); c.strokeStyle = l; c.lineWidth = rnd(0.8, 2); c.beginPath(); c.moveTo(x0, y); c.lineTo(rnd(44, 62), y + rnd(-2, 2)); c.stroke(); }
    c.globalCompositeOperation = 'source-in'; c.fillStyle = SCUFF.color; c.fillRect(0, 0, 64, 32);
  }));
  const scuffMesh = keep(new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), keep(maskByHoles(THREE, new THREE.MeshBasicMaterial({ map: scuffTex, transparent: true, opacity: SCUFF.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))), SCUFF.max));
  scuffMesh.frustumCulled = false; scuffMesh.count = 0; scuffMesh.renderOrder = 1; scene.add(scuffMesh);
  let scuffN = 0;
  function scuffAt(x: number, z: number, a: number, k = 1) {
    const slot = scuffN++ % SCUFF.max, l = between(SCUFF.size) * k;
    scuffMesh.setMatrixAt(slot, M.compose(V.set(x, 0.013 + (slot % 5) * 0.0002, z), Q.setFromAxisAngle(UP, -a + spread(0.5)), S2.set(l, 1, l * SCUFF.width)));
    scuffMesh.count = Math.min(scuffN, SCUFF.max); scuffMesh.instanceMatrix.needsUpdate = true;
  }

  /** Explosions: a big blast (tank, mine) = halo + floor flash, fireball with a smoke ring, shock wave, a few sparks, smoke and pieces;
   *  a bursting carton = small flash, dust, sparks, dots and pieces; a popping shell = just a flash and two sparks (the shell itself flies apart). */
  const carton = () => CK.colors[Math.floor(R() * CK.colors.length)];
  function pop(x: number, z: number) {
    flash(x, gun.height, z, F.pop);
    for (let i = 0; i < FR.sparks; i++) { const a = R() * 6.28, s = 2 + R() * 3; glow.spawn(x, gun.height, z, Math.cos(a) * s, 0.5 + R() * 1.5, Math.sin(a) * s, 0.16 + R() * 0.15, 0.12, 0.02, '#ffffff', '#ffb22a', 1, 7, 2.2, 0.8); }
  }
  function burst(x: number, z: number, big: boolean, isCarton: boolean) {
    if (!big && !isCarton) return pop(x, z);
    const S = FX.explosion, B = big ? FX.blast.big : FX.blast.small;
    if (big) { fireball(x, z, S); flash(x, 0.5, z, F.blast, S); flash(x, 0.3, z, F.after, S); } else flash(x, 0.4, z, F.small, S);
    for (let i = 0; i < many(B.fire); i++) { // soft fire puffs around and above the balls
      const a = R() * 6.28, d = Math.sqrt(R()) * 0.55 * S, sz = between(FX.fireball.puff.size) * S, c = Math.cos(a), sn = Math.sin(a);
      glow.spawn(x + c * d, 0.3 + R() * 0.5, z + sn * d, c * (0.3 + R() * 0.8), 0.5 + R() * 1.4, sn * (0.3 + R() * 0.8), between(FX.fireball.puff.life), sz * 0.5, sz, FX.fireball.puff.colors[0], FX.fireball.puff.colors[1], 0.3, -0.4, 1.6);
    }
    for (let i = 0; i < many(B.sparks); i++) { const a = R() * 6.28, s = (2 + R() * 3.5) * S; glow.spawn(x, 0.4, z, Math.cos(a) * s, 2 + R() * 3, Math.sin(a) * s, 0.4 + R() * 0.35, 0.13 + R() * 0.07, 0.04, '#fffbe0', '#ff7a2a', 1, 9, 1.2, 0.6); }
    for (let i = 0; i < many(B.dots); i++) { const a = R() * 6.28, s = (1.4 + R() * 3) * S, c = carton(); smoke.spawn(x, 0.4, z, Math.cos(a) * s, 2.5 + R() * 3.5, Math.sin(a) * s, 0.8 + R() * 0.6, 0.1 + R() * 0.07, 0.08, c, c, 1, 9.5, 0.5); }
    throwChunks(x, z, many(B.chunks), (big ? 3.2 : 2) * S);
    // smoke: dark for a tank or mine, light dust for a carton
    for (let i = 0; i < many(B.smoke); i++) smoke.spawn(x + spread(0.5), 0.35 + R() * 0.3, z + spread(0.5), spread(0.7), (1 + R() * 1.4) * FX.column, spread(0.7), 1 + R() * 0.9, (0.4 + R() * 0.25) * S, (1.2 + R() * 0.6) * S, big ? '#4a3a2e' : '#8a7860', big ? '#9a8d7d' : '#d8cdbd', big ? 0.45 : 0.5, -0.3, 1.5);
    wave(x, z, (big ? FX.wave.big : FX.wave.small) * S, big ? 0.45 : 0.32);
  }
  /** A shell bounces off a wall. An ordinary one is dull: a small puff of dust, a few dark chips and a scratch left on the floor, no sparks.
   *  A fast one (rocket) flashes and throws real sparks (streaks with gravity, see sparkEmit). */
  function bounce(x: number, y: number, z: number, a: number, fast: boolean, heavy = false) {
    const ux = Math.cos(a), uz = Math.sin(a), B = FX.bounce;
    if (heavy) { // a heavy shell hits a wall hard: a big flash, a burst of sparks, a thick cloud of dust and chips, a deep scratch and a small jolt of the camera
      const H2 = HV.bounce;
      flash(x, y, z, F.bounce, H2.flash);
      glow.spawn(x, y, z, 0, 0, 0, 0.12, B.flash * 1.8, B.flash * 2.6, '#ffffff', '#ffc060', 1);
      for (let i = 0; i < many(H2.sparks); i++) { const s = between(SP.speed) * 1.25, k = 0.3 + R() * 0.7; sparkEmit(x, y, z, ux * s * k + spread(s * 0.6), between(SP.lift) * 1.2, uz * s * k + spread(s * 0.6)); }
      for (let i = 0; i < H2.dust; i++) { // away from the wall (along the way out), fanned out sideways, so the wall does not hide it
        const al = 0.3 + R() * 1.1, sd = spread(2.2);
        smoke.spawn(x + ux * 0.18 + spread(0.1), y * 0.7, z + uz * 0.18 + spread(0.1), ux * al - uz * sd, 0.3 + R() * 0.5, uz * al + ux * sd, 0.5 + R() * 0.4, H2.dustSize[0], between(H2.dustSize), H2.dustColors[0], H2.dustColors[1], H2.dustAlpha, -0.2, 2.6);
      }
      for (let i = 0; i < H2.chips; i++) smoke.spawn(x + ux * 0.15, y * 0.8, z + uz * 0.15, ux * (0.8 + R() * 1.4) + spread(2.4), 1 + R() * 1.6, uz * (0.8 + R() * 1.4) + spread(2.4), 0.35 + R() * 0.3, 0.06, 0.04, B.chipColor, B.chipColor, 0.95, 9, 0.5);
      scuffAt(x - ux * 0.05, z - uz * 0.05, a, H2.scuff);
      kick = HV.kick;
      return;
    }
    if (fast) {
      flash(x, y, z, F.bounce);
      glow.spawn(x, y, z, 0, 0, 0, 0.09, B.flash, B.flash * 1.4, '#ffffff', '#ffd27a', 1);
      for (let i = 0, n = many(SP.count[0] + Math.floor(R() * (SP.count[1] - SP.count[0] + 1))); i < n; i++) {
        const s = between(SP.speed), k = 0.3 + R() * 0.7; // mostly along the way out, scattered sideways and up
        sparkEmit(x, y, z, ux * s * k + spread(s * 0.5), between(SP.lift), uz * s * k + spread(s * 0.5));
      }
      return;
    }
    for (let i = 0; i < B.dust; i++) smoke.spawn(x + spread(0.05), y * 0.8, z + spread(0.05), ux * 0.5 + spread(0.5), 0.2 + R() * 0.3, uz * 0.5 + spread(0.5), B.dustLife * (0.7 + R() * 0.6), B.dustSize[0], between(B.dustSize), B.dustColors[0], B.dustColors[1], B.dustAlpha, -0.2, 3);
    for (let i = 0; i < B.chips; i++) smoke.spawn(x, y * 0.8, z, ux * 1.2 + spread(1.6), 0.8 + R() * 1.2, uz * 1.2 + spread(1.6), 0.3 + R() * 0.25, 0.045, 0.03, B.chipColor, B.chipColor, 0.9, 9, 0.6);
    scuffAt(x - ux * 0.05, z - uz * 0.05, a);
  }
  /** A heavy shell takes its first hit: a bright flash, spark lines flying off it and a puff of dark smoke. */
  function shellHurt(x: number, y: number, z: number, ux: number, uz: number) {
    flash(x, y, z, F.bounce, HU.hit.flash);
    glow.spawn(x, y, z, 0, 0, 0, 0.1, FX.bounce.flash * 1.6, FX.bounce.flash * 2.4, '#ffffff', '#ffc060', 1);
    for (let i = 0; i < many(HU.hit.sparks); i++) { const s = between(SP.speed) * 1.1, a = R() * 6.28; sparkEmit(x, y, z, Math.cos(a) * s - ux * s * 0.2, between(SP.lift) + 0.5, Math.sin(a) * s - uz * s * 0.2); }
    for (let i = 0; i < 3; i++) smoke.spawn(x + spread(0.08), y, z + spread(0.08), spread(0.5), 0.3 + R() * 0.4, spread(0.5), 0.5 + R() * 0.3, 0.2, 0.7, HU.smoke, HV.puff.to, 0.7, -0.1, 1.8);
  }
  /** A tank with more hit points (sapper, ...) takes a hit and survives: a flash, spark lines and a few puffs of dark smoke at the tank (the dent itself stays on the model, see TankModel.wound). */
  function tankDent(x: number, z: number, y: number) {
    flash(x, y, z, F.bounce, WOUND.flash);
    for (let i = 0; i < many(WOUND.sparks); i++) { const a = R() * 6.28, s = between(SP.speed) * 0.8; sparkEmit(x + Math.cos(a) * 0.2, y, z + Math.sin(a) * 0.2, Math.cos(a) * s, between(SP.lift) + 0.6, Math.sin(a) * s); }
    for (let i = 0; i < WOUND.puffs; i++) smoke.spawn(x + spread(0.3), y, z + spread(0.3), spread(0.6), 0.4 + R() * 0.5, spread(0.6), 0.6 + R() * 0.4, 0.15, 0.6, WOUND.smoke.from, WOUND.smoke.to, 0.65, -0.1, 1.8);
  }
  /** The boss rams a tank: a hard flash where they touch, spark lines flung sideways (across the line between them), a ring of floor dust and a short jolt of the camera. (ux, uz) = from the boss towards the other tank. */
  function ramHit(x: number, z: number, ux: number, uz: number) {
    flash(x, 0.45, z, F.bounce, RAM.flash);
    glow.spawn(x, 0.45, z, 0, 0, 0, 0.12, 0.8, 1.6, '#ffffff', '#ffc060', 1);
    for (let i = 0; i < many(RAM.sparks); i++) { const s = between(SP.speed) * 1.1, side = R() < 0.5 ? 1 : -1, k = 0.3 + R() * 0.7; sparkEmit(x + spread(0.2), 0.3 + R() * 0.3, z + spread(0.2), -uz * side * s * k + ux * spread(s * 0.5), between(SP.lift), ux * side * s * k + uz * spread(s * 0.5)); }
    for (let i = 0; i < RAM.dust; i++) { const a = R() * 6.283, s = 0.6 + R() * 1.1; smoke.spawn(x + Math.cos(a) * 0.3, 0.12, z + Math.sin(a) * 0.3, Math.cos(a) * s, 0.2 + R() * 0.4, Math.sin(a) * s, 0.5 + R() * 0.4, RAM.dustSize[0], RAM.dustSize[0] + R() * (RAM.dustSize[1] - RAM.dustSize[0]), RAM.dustColors[0], RAM.dustColors[1], RAM.dustAlpha, -0.1, 2.4); }
    kick = Math.max(kick, RAM.kick);
  }
  function muzzle(x: number, y: number, z: number, a: number, heavy = false) {
    const ux = Math.cos(a), uz = Math.sin(a);
    if (heavy) { // the boss's gun: a big flash with a few fire puffs thrown forward and a cloud of dark smoke
      flash(x + ux * 0.2, y, z + uz * 0.2, F.muzzle, HV.muzzle.flash);
      glow.spawn(x + ux * 0.1, y, z + uz * 0.1, ux * 0.8, 0, uz * 0.8, 0.11, FX.muzzle.flash * HV.muzzle.flash, FX.muzzle.flash * HV.muzzle.flash * 1.6, '#fffbe6', '#ff9a30', 1);
      for (let i = 0; i < HV.muzzle.fire; i++) glow.spawn(x + ux * 0.15, y, z + uz * 0.15, ux * (2.2 + R() * 1.6) + spread(0.7), 0.1 + R() * 0.3, uz * (2.2 + R() * 1.6) + spread(0.7), 0.14 + R() * 0.1, 0.3, 0.12, '#ffd27a', '#ff6a1a', 0.9, 0, 3.5);
      for (let i = 0; i < HV.muzzle.smoke; i++) smoke.spawn(x + ux * 0.2, y - 0.02, z + uz * 0.2, ux * (0.8 + R() * 0.8) + spread(0.7), 0.3 + R() * 0.3, uz * (0.8 + R() * 0.8) + spread(0.7), 0.8 + R() * 0.5, 0.3, 1.0, HV.puff.from, HV.puff.to, 0.6, -0.1, 1.8);
      kick = HV.kick;
      return;
    }
    flash(x + ux * 0.1, y, z + uz * 0.1, F.muzzle);
    glow.spawn(x, y, z, ux * 0.5, 0, uz * 0.5, 0.08, FX.muzzle.flash, FX.muzzle.flash * 1.5, '#fffbe6', '#ffb347', 1);
    for (let i = 0; i < FX.muzzle.smoke; i++) smoke.spawn(x + ux * 0.1, y - 0.02, z + uz * 0.1, ux * 0.6 + spread(0.4), 0.35, uz * 0.6 + spread(0.4), 0.5 + R() * 0.3, 0.2, 0.6, '#cfc6b8', '#efe8dc', 0.5, -0.15, 2.4);
  }
  const seenBooms = new Map<string, number>();

  // ---------- the dozer (DOZER): a shell swallowed by its shield, a mine it defused, its run-up ----------
  const DZ = DOZER, wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  /** The game lets a shell that hits a dozer's shield vanish in a small boom (event 'clang'); that boom, right at the front of a dozer, becomes sparks and a ringing flash instead of the plain pop. True when it was one. (bx, by) in arena px. */
  function dozerClang(w: World, bx: number, by: number) {
    for (const t of w.tanks) {
      if (!t.alive || skinOf(t) !== 'dozer') continue;
      const dx = bx - t.x, dy = by - t.y, d = Math.hypot(dx, dy);
      if (d > radiusOf(t) + 14 || Math.abs(wrapA(Math.atan2(dy, dx) - t.body)) > DZ.clang.cone) continue;
      const x = SX(bx), z = SZ(by), nx = dx / (d || 1), nz = dy / (d || 1), y = DZ.clang.y * kindSize('dozer');
      flash(x, y, z, F.bounce, DZ.clang.flash);
      glow.spawn(x, y, z, 0, 0, 0, 0.1, 0.4, 0.8, DZ.clang.glow[0], DZ.clang.glow[1], 1);
      for (let i = 0, n = many(DZ.clang.sparks); i < n; i++) { const s = between(SP.speed), k = 0.3 + R() * 0.7; sparkEmit(x, y + spread(0.2), z, nx * s * k + spread(s * 0.8), between(SP.lift) + 0.4, nz * s * k + spread(s * 0.8)); }
      for (let i = 0; i < DZ.clang.chips; i++) smoke.spawn(x, y, z, nx * 1.2 + spread(1.6), 0.8 + R() * 1.2, nz * 1.2 + spread(1.6), 0.3 + R() * 0.25, 0.045, 0.03, DZ.clang.chip, DZ.clang.chip, 0.9, 9, 0.6);
      return true;
    }
    return false;
  }
  /** A mine was rolled over by a dozer and is gone without a bang: a small puff of dust and a few sparks. */
  function dozerDefuse(x: number, z: number) {
    const D = DZ.defuse;
    flash(x, 0.2, z, F.small, D.flash);
    for (let i = 0; i < D.dust; i++) { const a = R() * 6.283, s = 0.4 + R() * 0.9; smoke.spawn(x + Math.cos(a) * 0.15, 0.1, z + Math.sin(a) * 0.15, Math.cos(a) * s, 0.3 + R() * 0.4, Math.sin(a) * s, 0.5 + R() * 0.4, 0.2, 0.6, D.dustColors[0], D.dustColors[1], 0.7, -0.1, 2.2); }
    for (let i = 0, n = many(D.sparks); i < n; i++) { const a = R() * 6.283, s = 0.8 + R() * 1.6; sparkEmit(x, 0.15, z, Math.cos(a) * s, 1.4 + R() * 1.8, Math.sin(a) * s); }
  }
  const prevMine = new Float32Array(48); let nPrevMine = 0; // where the mines stood in the last frame (x, y in arena px): a mine that is gone without a blast beside a dozer was defused
  function watchMines(w: World, report: boolean) {
    for (let i = 0; i < nPrevMine && report; i++) {
      const px = prevMine[i * 2], py = prevMine[i * 2 + 1];
      let there = false, boom = false;
      for (const m of w.mines) if (Math.abs(m.x - px) < 1 && Math.abs(m.y - py) < 1) { there = true; break; }
      if (there) continue;
      for (const b of w.booms) if (b.big && Math.abs(b.x - px) < 16 && Math.abs(b.y - py) < 16) { boom = true; break; }
      if (boom) continue;
      for (const t of w.tanks) if (t.alive && skinOf(t) === 'dozer' && Math.hypot(t.x - px, t.y - py) < DZ.defuse.reach) { dozerDefuse(SX(px), SZ(py)); break; }
    }
    nPrevMine = Math.min(w.mines.length, prevMine.length / 2);
    for (let i = 0; i < nPrevMine; i++) { prevMine[i * 2] = w.mines[i].x; prevMine[i * 2 + 1] = w.mines[i].y; }
  }
  /** The run-up: puffs of dark smoke from the two stacks (alternating) and floor dust behind the belts, every DOZER.sprint.gap seconds. */
  function dozerSprint(ob: Obj, body: number, x: number, z: number) {
    const S = DZ.sprint, sc = ob.model.root.scale.x, bc = Math.cos(body), bs = Math.sin(body), side = ((clock * 11) | 0) & 1 ? 1 : -1;
    ob.puff = S.gap;
    const px = (lx: number, lz: number) => x + (lx * bc - lz * bs) * sc, pz = (lx: number, lz: number) => z + (lx * bs + lz * bc) * sc;
    const [sx, sz] = DZ.parts.stack.at, [bx, bz] = S.belt;
    smoke.spawn(px(sx, side * sz), (DZ.hull.top + DZ.parts.stack.capRise) * sc, pz(sx, side * sz), spread(0.15) - bc * 0.3, 0.7 + R() * 0.5, spread(0.15) - bs * 0.3, 0.6 + R() * 0.3, S.smokeSize[0], S.smokeSize[1], S.smoke[0], S.smoke[1], 0.6, -0.1, 1.4);
    for (let i = 0; i < S.dust; i++) smoke.spawn(px(bx, (i ? 1 : -1) * bz), 0.08, pz(bx, (i ? 1 : -1) * bz), -bc * (0.6 + R() * 0.8) + spread(0.4), 0.2 + R() * 0.3, -bs * (0.6 + R() * 0.8) + spread(0.4), 0.45 + R() * 0.3, 0.1, 0.4, S.floor[0], S.floor[1], 0.35, -0.1, 2.2);
  }

  // ---------- paint colours of the markers, per paint key (made once) ----------
  const white = new THREE.Color(1, 1, 1), MK = MARKS, XM = MK.cross;
  const paintCols = new Map<string, { body: THREE_NS.Color; dark: THREE_NS.Color; rim: THREE_NS.Color; cross: THREE_NS.Color }>();
  function paintOf(key: string) {
    let p = paintCols.get(key);
    if (!p) { const tp = TANK_PAINT[key] ?? TANK_PAINT.patrol; paintCols.set(key, (p = { body: new THREE.Color(tp.body), dark: new THREE.Color(tp.shade).multiplyScalar(0.45), rim: new THREE.Color(tp.body).lerp(white, MK.ring.lighten), cross: new THREE.Color(tp.body).multiplyScalar(XM.darken) })); }
    return p;
  }

  // ---------- aim: a small clean ring with ticks on the floor and evenly spaced dots from the barrel to it (each with a dark shadow dot for contrast) ----------
  const AM = AIM, RG = AM.ring, reticle = new THREE.Group(), reticleMat = keep(new THREE.MeshBasicMaterial({ color: '#2f6bff', transparent: true, opacity: 0.95, depthTest: false }));
  {
    const dark = keep(new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.28, depthTest: false }));
    const part = (geo: THREE_NS.BufferGeometry, mat: THREE_NS.Material, order: number, x = 0, z = 0, rot = 0) => { const m = new THREE.Mesh(keep(geo), mat); m.position.set(x, 0, z); m.rotation.y = rot; m.renderOrder = order; reticle.add(m); };
    part(new THREE.RingGeometry(RG.inner - 0.018, RG.outer + 0.018, 48).rotateX(-Math.PI / 2), dark, 9);
    part(new THREE.RingGeometry(RG.inner, RG.outer, 48).rotateX(-Math.PI / 2), reticleMat, 10);
    part(new THREE.CircleGeometry(0.026, 12).rotateX(-Math.PI / 2), reticleMat, 10);
    const tick = new THREE.PlaneGeometry(RG.tick, RG.width).rotateX(-Math.PI / 2), rm = RG.outer + RG.gap + RG.tick / 2;
    for (let k = 0; k < 4; k++) part(tick.clone(), reticleMat, 10, Math.cos((k * Math.PI) / 2) * rm, Math.sin((k * Math.PI) / 2) * rm, -(k * Math.PI) / 2);
    tick.dispose();
    reticle.visible = false; scene.add(reticle);
  }
  const aimDots = pointSet(AM.max * 2, dotTex, false, 9); // per dot: a dark one underneath (even index) and the coloured one (odd)
  aimDots.pts.visible = false;
  let reticleKey = '', nDotsKept = 0;
  // small rings where the predicted shell bounces (one per bounce, fewer and weaker than the cross hair)
  const bounceMat = keep(new THREE.MeshBasicMaterial({ color: '#2f6bff', transparent: true, opacity: AM.bounce.ringOpacity, depthTest: false }));
  const bounceRings = Array.from({ length: AM.bounce.max }, () => { const m = new THREE.Mesh(keep(new THREE.RingGeometry(AM.bounce.ring[0], AM.bounce.ring[1], 32).rotateX(-Math.PI / 2)), bounceMat); m.renderOrder = 10; m.visible = false; scene.add(m); return m; });

  // ---------- markers: contrast ring under human tanks, chevron above them (co-op/versus), crosses where tanks died ----------
  const ringTex = keep(canvasTex(THREE, 128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64), ins = MK.ring.inside;
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.58, 'rgba(0,0,0,0)'); g.addColorStop(0.8, `rgba(0,0,0,${ins})`); g.addColorStop(0.9, `rgba(0,0,0,${ins})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    c.strokeStyle = 'rgba(255,255,255,.96)'; c.lineWidth = MK.ring.line; c.beginPath(); c.arc(64, 64, 57, 0, 6.3); c.stroke(); // the bright rim, tinted by the paint
  }));
  const rings = keep(new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(MK.ring.size, MK.ring.size).rotateX(-Math.PI / 2)), keep(maskByHoles(THREE, new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, opacity: MK.ring.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))), MK.ring.max));
  rings.frustumCulled = false; rings.count = 0; rings.renderOrder = 2; rings.setColorAt(0, C.setRGB(0, 0, 0)); scene.add(rings);
  const chevGeo = keep(new THREE.ConeGeometry(1, 1.5, 3).rotateX(Math.PI)); // a triangular pyramid, tip down
  const chev = keep(new THREE.InstancedMesh(chevGeo, keep(new THREE.MeshBasicMaterial({ depthTest: false, fog: false })), MK.ring.max));
  const chevOut = keep(new THREE.InstancedMesh(chevGeo, keep(new THREE.MeshBasicMaterial({ color: '#120a05', side: THREE.BackSide, depthTest: false, fog: false })), MK.ring.max));
  for (const m of [chev, chevOut]) { m.frustumCulled = false; m.count = 0; m.setColorAt(0, C.setRGB(1, 1, 1)); scene.add(m); }
  chev.renderOrder = 11; chevOut.renderOrder = 10;
  const chevQ = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 6);
  // the cross of a destroyed tank: two painted bars (a bar texture with a rough edge, white so the paint colour shows), over scorch and soot, under holes' masks
  const crossTex = keep(canvasTex(THREE, 256, 64, (c) => {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    c.fillStyle = 'rgba(255,255,255,.97)'; c.beginPath(); c.roundRect(6, 12, 244, 40, 9); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.16)'; for (let i = 0; i < 16; i++) { c.lineWidth = rnd(1, 3); c.beginPath(); const y = rnd(14, 50); c.moveTo(rnd(6, 60), y); c.lineTo(rnd(180, 250), y + rnd(-1.5, 1.5)); c.stroke(); } // brush streaks
    c.globalCompositeOperation = 'destination-out'; // torn, uneven edges and a few dry spots
    for (let i = 0; i < 46; i++) { c.fillStyle = `rgba(0,0,0,${rnd(0.4, 1)})`; c.beginPath(); c.arc(rnd(4, 252), Math.random() < 0.5 ? rnd(10, 15) : rnd(49, 54), rnd(1, 3.2), 0, 6.3); c.fill(); }
    for (let i = 0; i < 24; i++) { c.fillStyle = `rgba(0,0,0,${rnd(0.2, 0.6)})`; c.beginPath(); c.arc(rnd(10, 246), rnd(16, 48), rnd(0.8, 2.2), 0, 6.3); c.fill(); }
  }));
  const crosses = keep(new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(XM.length, XM.width).rotateX(-Math.PI / 2)), keep(maskByHoles(THREE, new THREE.MeshBasicMaterial({ map: crossTex, transparent: true, opacity: XM.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))), XM.max * 2));
  crosses.frustumCulled = false; crosses.count = 0; crosses.renderOrder = 2; crosses.setColorAt(0, C.setRGB(0, 0, 0)); scene.add(crosses);
  let crossN = 0;
  const seenT = new Map<number, { x: number; z: number; paint: string; k: number }>(); // where every living tank stood last (a tank that is gone leaves its cross there)
  function crossAt(x: number, z: number, key: string, id: number, k: number) {
    const slot = crossN++ % XM.max, col = paintOf(key).cross, a0 = ((id * 0.37) % 1) * 0.5 - 0.25;
    for (let j = 0; j < 2; j++) {
      crosses.setMatrixAt(slot * 2 + j, M.compose(V.set(x, 0.018 + j * 0.001, z), Q.setFromAxisAngle(UP, a0 + (j ? Math.PI / 4 : -Math.PI / 4)), S2.set(k, 1, k)));
      crosses.setColorAt(slot * 2 + j, col);
    }
    crosses.count = Math.min(crossN, XM.max) * 2; crosses.instanceMatrix.needsUpdate = true; crosses.instanceColor!.needsUpdate = true;
  }

  // ---------- the stunned plough (STUN): yellow stars circle above its turret, and the scout's announced shot (WINDUP): a laser line on the floor along the barrel to the first wall ----------
  const starTex = keep(canvasTex(THREE, 64, 64, (c) => { c.fillStyle = '#fff'; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 12 : 29; c.lineTo(32 + Math.cos(a) * r, 34 + Math.sin(a) * r); } c.closePath(); c.fill(); }));
  const stars = pointSet(STUN.pool, starTex, false, 9), starFill = new THREE.Color(STUN.color), starLine = new THREE.Color(STUN.outline); // two sprites per star: a dark, bigger one under the yellow one
  let nStar = 0, shownStars = 0;
  function starAt(x: number, y: number, z: number, size: number, a: number) {
    if (nStar + 2 > STUN.pool) return;
    halos.add(x, y, z, STUN.halo * size / STUN.size, starFill, 0.55 * a);
    for (let h = 0; h < 2; h++) {
      const i = nStar++, c = h ? starFill : starLine;
      stars.pos[i * 3] = x; stars.pos[i * 3 + 1] = y; stars.pos[i * 3 + 2] = z; stars.col[i * 3] = c.r; stars.col[i * 3 + 1] = c.g; stars.col[i * 3 + 2] = c.b; stars.size[i] = size * (h ? 1 : 1.22); stars.alpha[i] = h ? a : a * 0.85;
    }
  }
  /** The plough has just been stunned (game: Tank.stun goes from 0 up): a ringing flash, spark lines, a ring of floor dust and a small jolt. (x, z) = its place, `sc` = its model's scale. */
  function stunHit(x: number, z: number, sc: number) {
    const H = STUN.hit, y = 0.6 * sc;
    flash(x, y, z, F.bounce, H.flash);
    for (let i = 0, n = many(H.sparks); i < n; i++) { const a = R() * 6.283, s = between(SP.speed) * 0.9; sparkEmit(x + Math.cos(a) * 0.3, y + R() * 0.3, z + Math.sin(a) * 0.3, Math.cos(a) * s, between(SP.lift) + 0.6, Math.sin(a) * s); }
    for (let i = 0; i < H.dust; i++) { const a = (i / H.dust) * 6.283 + R() * 0.5, s = 0.6 + R() * 0.9; smoke.spawn(x + Math.cos(a) * 0.4, 0.1, z + Math.sin(a) * 0.4, Math.cos(a) * s, 0.2 + R() * 0.4, Math.sin(a) * s, 0.5 + R() * 0.4, H.dustSize[0], between(H.dustSize), H.dustColors[0], H.dustColors[1], 0.5, -0.1, 2.4); }
    kick = Math.max(kick, H.kick);
  }
  /** While stunned: the stars on their orbit and now and then a spark off the deck. `k` = how much of the effect is in (0..1), `sc` = the model's scale. */
  function stunStars(x: number, z: number, sc: number, k: number, dt: number) {
    for (let j = 0; j < STUN.stars; j++) {
      const a = clock * STUN.speed + (j * 6.2832) / STUN.stars;
      starAt(x + Math.cos(a) * STUN.radius * sc, STUN.height * sc + Math.sin(clock * STUN.speed * 1.7 + j * 2.1) * STUN.bob, z + Math.sin(a) * STUN.radius * sc, STUN.size * (0.8 + 0.2 * k), k);
    }
    if (dt > 0 && R() < STUN.sparks * dt * k) { const a = R() * 6.283, s = 0.8 + R() * 1.4; glow.spawn(x + Math.cos(a) * 0.3 * sc, 0.7 * sc, z + Math.sin(a) * 0.3 * sc, Math.cos(a) * s, 1 + R() * 1.4, Math.sin(a) * s, 0.3 + R() * 0.25, 0.07, 0.02, STUN.sparkColors[0], STUN.sparkColors[1], 1, 6, 1.2, 0.7); }
  }
  const beamTex = keep(canvasTex(THREE, 128, 32, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 32); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.38, 'rgba(255,255,255,.55)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(0.62, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 32);
  }));
  const beams = keep(new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0)), keep(maskByHoles(THREE, new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }))), WINDUP.pool));
  beams.frustumCulled = false; beams.renderOrder = 3; beams.count = 0; beams.setColorAt(0, C.setRGB(0, 0, 0)); scene.add(beams);
  const beamCol = new THREE.Color(WINDUP.color);
  let nBeam = 0, shownBeams = 0;
  const mixR = (r: readonly [number, number], u: number) => r[0] + (r[1] - r[0]) * u;
  /** A scout that announces its shot (Tank.windup left, of SCOUT_AIM_T): the line from its muzzle along the barrel to the first wall or crate (the ray walks the grid, nothing is allocated), a glow at the muzzle and a spot where it ends. */
  function windupBeam(w: World, t: World['tanks'][number], k: number, mx: number, mz: number, u: number) {
    if (nBeam >= WINDUP.pool) return;
    const ca = Math.cos(t.turret), sa = Math.sin(t.turret), far = Math.hypot(w.cols, w.rows) * T;
    let d = 0;
    for (; d < far; d += WINDUP.step) { const c = w.grid[Math.floor((t.y + sa * d) / T)]?.[Math.floor((t.x + ca * d) / T)]; if (c === undefined || c === '#' || c === 'c') break; }
    const len = Math.max(0, d / T - Math.hypot(mx - SX(t.x), mz - SZ(t.y)));
    const a = mixR(WINDUP.alpha, u) * (0.7 + 0.3 * Math.sin(clock * mixR(WINDUP.blink, u) * 6.283)), ex = mx + ca * len, ez = mz + sa * len;
    beams.setMatrixAt(nBeam, M.compose(V.set(mx, WINDUP.height, mz), Q.setFromAxisAngle(UP, -t.turret), S2.set(len, 1, mixR(WINDUP.width, u))));
    beams.setColorAt(nBeam++, C.setRGB(beamCol.r * a, beamCol.g * a, beamCol.b * a));
    halos.add(mx, gun.height * k, mz, mixR(WINDUP.halo, u), beamCol, WINDUP.haloAlpha * (0.5 + 0.5 * u));
    spot(ex, ez, WINDUP.spot * (0.6 + 0.6 * u), beamCol, WINDUP.spotStrength * a);
  }

  // ---------- floor decals: worn stickers, stencil arrows and a ruler, painted once per mission (not in the tank pictures) ----------
  let decalsDirty = true;
  const makeDecals = () => {
    const px = lite ? DECALS.litePx : DECALS.px, cv = document.createElement('canvas'), ctx = (cv.width = cols * px, cv.height = rows * px, cv.getContext('2d')!);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const geo = new THREE.PlaneGeometry(cols, rows).rotateX(-Math.PI / 2), mat = maskByHoles(THREE, new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.003; mesh.renderOrder = -1; mesh.receiveShadow = true; scene.add(mesh);
    return { paint(w: World) { paintDecals(ctx, w.grid, w.mission, px); tex.needsUpdate = true; }, drop() { scene.remove(mesh); geo.dispose(); mat.dispose(); tex.dispose(); } };
  };
  let decals = opts.post === false ? null : makeDecals(); // (made again for another size)

  /** A new round: every running effect and mark goes (particles, fire, pieces, flashes, shock waves, flames, tread prints, scorch, crosses, shells, spins). */
  function wipe() {
    glow.clear(); smoke.clear(); clearWaves(); clearFlares(); clearChunks(); clearBalls(); fragNose.clear(); fragBody.clear();
    for (const o2 of flashes) o2.t = 1;
    fragPlate.clear(); clearSparks(); scuffN = 0; scuffMesh.count = 0;
    nFlame = 0; flames.count = 0;
    resetMarks(); scorch.count = 0; scraps.count = 0; tracks.count = 0; spins.length = 0; spinAt.clear();
    crossN = 0; crosses.count = 0; seenT.clear();
    seenBooms.clear(); goneAt.clear(); goneWood.clear(); nPrevMine = 0; gridDirty = true; prevBox.fill(0); prevWall.fill(0); dmg.fill(0); split.fill(0); dmgAt.fill(-9);
    wearSeen.fill(0); wearLast.fill(0); anyWear = false; wallsKnown = false; sqN = 0; nStar = 0; nBeam = 0;
    for (const o2 of shells.values()) { scene.remove(o2.m); if (o2.trail) dropTrail(o2.trail); }
    shells.clear();
    decalsDirty = true;
  }

  // ---------- camera: frame the arena (or a band of it) for any screen shape ----------
  let W = 1, H = 1, fitKey = '', baseDist = 30;
  const target = new THREE.Vector3(), el = (ARENA.cameraTilt * Math.PI) / 180, dir = new THREE.Vector3(0, Math.sin(el), Math.cos(el));
  const corners = (f: RenderOpts['focus']) => {
    // the whole diorama: base included, so its front face gives the scene depth
    const hw = f ? f.w / T / 2 : arena.halfW, hd = f ? (f.w / T) * (H / W) / 2 : arena.halfD;
    const cx = f ? SX(f.x) : 0, cz = f ? SZ(f.y) : 0;
    const out: THREE_NS.Vector3[] = [];
    for (const x of [cx - hw, cx + hw]) for (const z of [cz - hd, cz + hd]) for (const y of f ? [0] : [arena.low, arena.top]) out.push(new THREE.Vector3(x, y, z));
    return { out, cx, cz };
  };
  function fit(f: RenderOpts['focus']) {
    const key = `${W}x${H}:${f ? [Math.round(f.x), Math.round(f.y), f.w].join(',') : 'all'}`;
    if (key === fitKey) return;
    fitKey = key;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    const { out, cx, cz } = corners(f);
    target.set(cx, f ? 0 : arena.bottom * 0.35, cz + (f ? 0 : 0.25));
    // find the smallest distance at which every corner is on screen (with a little margin)
    let lo = 4, hi = 120;
    for (let i = 0; i < 28; i++) {
      const d = (lo + hi) / 2;
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target); camera.updateMatrixWorld();
      const ok = out.every((p) => { const v = p.clone().project(camera); return Math.abs(v.x) < ARENA.fit.x && Math.abs(v.y) < ARENA.fit.y; });
      if (ok) hi = d; else lo = d;
    }
    baseDist = hi;
    arena.setDistance(baseDist);
    camera.position.copy(target).addScaledVector(dir, baseDist);
    camera.lookAt(target);
    scaleU.value = (H * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }
  function size() {
    const w = Math.max(50, host.clientWidth), h = Math.max(50, host.clientHeight);
    if (w === W && h === H) return;
    W = w; H = h;
    renderer.setSize(W, H, false);
    if (composer) {
      composer.setSize(W, H);
      const pr = renderer.getPixelRatio();
      aoPass?.setSize(Math.round(W * pr * POST.aoScale), Math.round(H * pr * POST.aoScale)); // occlusion at lower resolution is plenty
    }
    fitKey = '';
  }
  const ro = new ResizeObserver(size);
  ro.observe(host);

  // ---------- adaptive quality (theme.ts: QUALITY): the frame rate over a sliding window decides; no hardware queries, no pixel readback ----------
  const QL = QUALITY.levels, QF = QUALITY.fps, lastLevel = QL.length - 1;
  const asked = new RegExp(`[?&]${QUALITY.param}=(\\w+)`).exec(`${location.search}&${location.hash}`)?.[1];
  const forced = QL.findIndex((l) => l.name === asked);
  const fixed = lite || forced >= 0; // light previews and pictures keep their own settings; ?q= fixes the level
  let curL: (typeof QL)[number] | null = null, level = 0, qPost = true, shadowEvery = 1, shadowTick = 0;
  const qi = { level: -1, name: 'lite', fps: 0, fixed, pixelRatio: 1 };
  function applyLevel(n: number) {
    const L = QL[n], pr = Math.min(L.pixelRatio, devicePixelRatio || 1);
    level = n; qPost = L.post; partShare = L.particles; shadowEvery = L.shadowEvery; shadowTick = 0;
    renderer.setPixelRatio(pr); composer?.setPixelRatio(pr);
    curL = L; arena.setShadow(L.shadowMap, L.shadowSoft, L.shadowRadius, L.propShadows); arena.setStone(L.stoneNormal);
    renderer.shadowMap.autoUpdate = shadowEvery < 2; renderer.shadowMap.needsUpdate = true; // (with a longer interval the map is redrawn by hand, see render)
    glow.budget(L.particles); smoke.budget(L.particles);
    trackCap = Math.max(50, Math.round(TRACK_MAX * L.tracks)); lumpsN = Math.min(L.lumps, FB.lumps.length);
    for (const b of blastLights) b.l.visible = L.blastLights;
    qi.level = n; qi.name = L.name; qi.pixelRatio = pr;
    W = 0; // size() builds the canvas anew at this pixel ratio (and fit() the point scale)
  }
  if (!lite) {
    let stored = NaN;
    try { stored = parseInt(localStorage.getItem(QUALITY.store) ?? ''); } catch { /* storage blocked: start from the guess */ }
    let n = forced >= 0 ? forced : stored >= 0 && stored <= lastLevel ? stored : matchMedia('(pointer: coarse)').matches ? QUALITY.start.coarse : 0;
    if (forced < 0 && !(stored >= 0)) { const pr = Math.min(QL[n].pixelRatio, devicePixelRatio || 1); if (host.clientWidth * host.clientHeight * pr * pr > QUALITY.start.bigPixels) n++; } // a very big canvas starts a level lower
    applyLevel(Math.min(n, lastLevel));
  }
  const ring = new Float32Array(QF.window); // the last frame times (s), a ring buffer with a running sum
  let rN = 0, rI = 0, rSum = 0, tCheck = 0, tBelow = 0, tAbove = 0, tStep = performance.now() / 1000, tUp = -1e9, tDown = -1e9, lockUntil = 0, lock = QF.lock;
  function stepTo(n: number, now: number) {
    if (n < level) { if (now - tDown > 2 * lock) lock = QF.lock; tUp = now; } else { if (now - tUp < lock) lock = Math.min(QF.lockMax, lock * 2); tDown = now; } // a step up taken back quickly: longer lock next time
    lockUntil = now + lock; tStep = now; tBelow = tAbove = rN = rI = 0; rSum = 0; ring.fill(0);
    applyLevel(n);
    try { localStorage.setItem(QUALITY.store, String(n)); } catch { /* ignore */ }
  }
  /** One frame time (s, real time) in; may step the level. */
  function watch(raw: number, now: number) {
    if (fixed || raw > QF.ignore || now - tStep < QF.settle) return;
    rSum += raw - ring[rI]; ring[rI] = raw; rI = (rI + 1) % ring.length; if (rN < ring.length) rN++;
    tCheck += raw;
    if (tCheck < QF.check || rSum < QF.span) return;
    const dtc = tCheck; tCheck = 0;
    qi.fps = rN / rSum;
    if (qi.fps < QF.down) { tAbove = 0; if ((tBelow += dtc) >= QF.downFor && level < lastLevel) stepTo(level + 1, now); }
    else if (qi.fps >= QF.up) { tBelow = 0; if ((tAbove += dtc) >= QF.upFor && level > 0 && now >= lockUntil) stepTo(level - 1, now); }
    else tBelow = tAbove = 0;
  }
  size();

  // ---------- picking: screen → floor → arena pixels, clamped ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05), hit = new THREE.Vector3();
  const clampX = (x: number) => Math.max(4, Math.min(cols * T - 4, x)), clampY = (y: number) => Math.max(4, Math.min(rows * T - 4, y));
  function pick(clientX: number, clientY: number) {
    const r = cv.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(plane, hit)) return { x: (cols * T) / 2, y: (rows * T) / 2 };
    return { x: clampX((hit.x + cols / 2) * T), y: clampY((hit.z + rows / 2) * T) };
  }
  function unitsPerPx() {
    // arena pixels covered by one screen pixel at the middle of the arena
    const a = new THREE.Vector3(-1, 0, 0).project(camera), b = new THREE.Vector3(1, 0, 0).project(camera);
    const px = Math.abs(b.x - a.x) * W / 2; // two tiles on screen
    return px > 0 ? (2 * T) / px : 1;
  }

  // ---------- one frame ----------
  // the game's tread marks know no tank: one laid right under the boss is drawn bigger (decided when first seen; an old mark of a rebuilt world stays small)
  const bigMark = new WeakMap<object, number>();
  /** 0 = not known (an old mark of a rebuilt world; its drive decides). */
  function markScale(m: { x: number; y: number; t: number }, w: World) {
    let k = bigMark.get(m);
    if (k === undefined) {
      if (w.t - m.t > 0.2) return 0;
      k = 1;
      for (const t of w.tanks) { const sk = skinOf(t); if ((sk === 'boss' || sk === 'scout') && t.alive && Math.hypot(t.x - m.x, t.y - m.y) < (sk === 'boss' ? BOSS_R : SCOUT_R)) { k = sizeOf(sk); break; } }
      bigMark.set(m, k);
    }
    return k;
  }
  const st = { calls: 0, triangles: 0, geometries: 0, textures: 0 }; // what the last frame cost (View3D.stats)
  let kick = 0; // the small camera jolt of a heavy shell (tiles, fades by itself)
  let last = performance.now(), clock = 0, lastWorldT = -1, started = false, lastMission = -1, lastT = 0;
  const alive = new Set<number>(), live = new Set<number>(); // reused every frame
  const paintKeyOf = (t: World['tanks'][number], p2: number) => t.paint ?? (t.id === p2 ? 'player2' : t.kind);
  /** A world of another size than the one shown: the stage (tray, frame, field, table, props, shadow camera), the floor decals and the clip planes are built again for it, the camera fits anew,
   *  and the round starts over (marks and cell memory belong to the old size). Does nothing while the size is the same. */
  function syncSize(w: World) {
    if (w.cols === cols && w.rows === rows) return;
    cols = w.cols; rows = w.rows;
    arena.dispose(); buildStage();
    if (curL) { arena.setShadow(curL.shadowMap, curL.shadowSoft, curL.shadowRadius, curL.propShadows); arena.setStone(curL.stoneNormal); }
    renderer.shadowMap.needsUpdate = true;
    fieldClip[0].constant = fieldClip[1].constant = cols / 2; fieldClip[2].constant = fieldClip[3].constant = rows / 2;
    if (decals) { decals.drop(); decals = makeDecals(); }
    gridSeen.fill(0); gridMission = -1; gridDirty = true;
    started = false; fitKey = '';
  }
  function render(w: World, o: RenderOpts = {}) {
    const now = performance.now(), raw = (now - last) / 1000, real = Math.min(0.05, raw), dt = o.freeze ? 0 : real; // dt: the time the effects and animations move by
    watch(raw, now / 1000);
    last = now; clock += dt; // frozen: the clock stands still too, so nothing keeps turning, pulsing or blinking
    syncSize(w);
    size();
    fit(o.focus ?? null);
    // camera: still in the lobby (only a barely visible breath), shaking only while the world actually runs
    // (during the countdown, a pause or between missions the world stands still and so does its last shake)
    camera.position.copy(target).addScaledVector(dir, baseDist);
    if (o.idle && !o.freeze) camera.position.x += Math.sin(clock * IDLE_BREATH.speed) * IDLE_BREATH.amount;
    const running = w.t !== lastWorldT;
    lastWorldT = w.t;
    if (dt > 0) kick = Math.max(0, kick - (HV.kick / HV.kickLife) * dt);
    if (((w.shake > 0 && running) || kick > 0) && !o.freeze) { const k = (running ? w.shake * 0.35 : 0) + kick; camera.position.x += spread(k); camera.position.y += spread(k); camera.position.z += spread(k); }
    camera.lookAt(target);

    // a new round: the first world, another mission, or the game time jumping back (a retry). Not by object identity: a guest builds a new World every frame.
    if (!started || w.mission !== lastMission || w.t < lastT - 0.25) { started = true; wipe(); }
    lastMission = w.mission; lastT = w.t;
    if (decalsDirty) { decalsDirty = false; decals?.paint(w); }
    frozen = !!o.freeze;
    watchWalls(w, wallsKnown && !frozen && dt > 0); wallsKnown = true;
    buildGrid(w);
    squashCrates(w);
    // tanks
    alive.clear(); anyFlare = false;
    const p2 = o.p2Id ?? -1;
    let humans = 0, versus = false;
    for (const t of w.tanks) {
      if (!t.alive) continue;
      alive.add(t.id);
      const key = paintKeyOf(t, p2), sk = skinOf(t); // the model depends on the kind (a secret skin shows the model of its kind, see skinOf) and the paint
      let obj = tanks.get(t.id);
      if (obj && (obj.kind !== sk || obj.paint !== key)) { dropTank(t.id); obj = undefined; }
      if (!obj) { obj = { model: kit.make(sk, key, !!t.as), kind: sk, paint: key, puff: 0, alpha: 1, big: sk === 'boss', k: sizeOf(sk), born: w.lobby ? 0 : 1, sx: 1, sy: 1, max: 0, pend: false, hx: 0, hz: 0, hd: 9, smoke: 0, shot: -9, flare: 0, flareUntil: -9, wound: false, stunK: 0, stunned: false, pitch: 0, lit: 1 }; tanks.set(t.id, obj); scene.add(obj.model.root); obj.sx = obj.model.root.scale.x; obj.sy = obj.model.root.scale.y; if (!obj.born) lobbyPop(SX(t.x), SZ(t.y), obj.k); }
      if (obj.born < 1) { // lobby target that is back: it pops up out of a puff of dust (grows from LOBBY.from with a small overshoot)
        obj.born = dt > 0 ? Math.min(1, obj.born + dt / LOBBY.pop) : obj.born;
        const e = obj.born - 1, f = obj.born >= 1 ? 1 : LOBBY.from + (1 - LOBBY.from) * (1 + 2.2 * e * e * e + 1.2 * e * e);
        obj.model.root.scale.set(obj.sx * f, obj.sy * f, obj.sx * f);
      }
      let sn = seenT.get(t.id);
      if (!sn) seenT.set(t.id, (sn = { x: 0, z: 0, paint: key, k: 1 }));
      sn.x = SX(t.x); sn.z = SZ(t.y); sn.paint = key; sn.k = obj.k;
      let rammed = false;
      if (t.hp !== undefined) { // hit points: a drop is a hit (not while frozen: nothing may start then)
        if (obj.hp !== undefined && t.hp < obj.hp && !o.freeze) {
          obj.model.hit();
          if (sk !== 'boss') tankDent(sn.x, sn.z, 0.5 * obj.model.root.scale.y);
          else {
            // a boss that lost hp but no armour with another tank right at it was ramming (the game's 'ram'): knock, dust, sparks and a jolt instead of the plate of a shot
            const armorDrop = !!t.armorMax && obj.armor !== undefined && (t.armor ?? t.armorMax) < obj.armor;
            if (!armorDrop) for (const v of w.tanks) if (v !== t && Math.hypot(v.x - t.x, v.y - t.y) < radiusOf(t) + radiusOf(v) + RAM.touch) {
              const dx = SX(v.x) - sn.x, dz = SZ(v.y) - sn.z, d = Math.hypot(dx, dz) || 1, kk = radiusOf(t) / (radiusOf(t) + radiusOf(v));
              ramHit(sn.x + dx * kk, sn.z + dz * kk, dx / d, dz / d); rammed = true; break;
            }
            if (!rammed) bossHit(sn.x, sn.z, !t.armorMax);
          }
        }
        obj.hp = t.hp;
        const hurt = sk !== 'boss' && t.hpMax !== undefined && t.hp < t.hpMax; // lost hit points: scorch and torn plating on the model, a thin plume of smoke
        if (hurt !== obj.wound) { obj.wound = hurt; obj.model.wound(hurt); }
        if (hurt && !lite && dt > 0 && (obj.smoke -= dt) <= 0) {
          const WS = WOUND.smoke, sc = obj.model.root.scale.x, bc = Math.cos(t.body), bs = Math.sin(t.body), lx = -0.3 * sc;
          obj.smoke = WS.gap * (0.5 + t.hp / t.hpMax!) * (0.7 + R() * 0.6);
          smoke.spawn(sn.x + lx * bc + spread(0.05), (TANK.hullTop + 0.04) * obj.model.root.scale.y, sn.z + lx * bs + spread(0.05), spread(0.12), WS.rise * (0.8 + R() * 0.4), spread(0.12), WS.life * (0.8 + R() * 0.4), WS.size[0], between(WS.size), WS.from, WS.to, WS.alpha, -0.1, 1.2);
          if (R() < WOUND.embers) glow.spawn(sn.x + lx * bc, (TANK.hullTop + 0.05) * obj.model.root.scale.y, sn.z + lx * bs, spread(0.5), 0.5 + R() * 0.7, spread(0.5), 0.3 + R() * 0.2, 0.06, 0.02, '#ffd27a', '#ff4a10', 1, 3, 1);
        }
      }
      if (sk === 'dozer' && t.sprint && dt > 0 && !lite && (obj.puff -= dt) <= 0) dozerSprint(obj, t.body, sn.x, sn.z); // its run-up: dark smoke from the stacks, dust from the belts
      if (t.armorMax) { // boss plates: a drop is a hit (resolved after the shells, which tell the side), a gain a plate growing back; the guest sees the same in its snapshots
        const a = t.armor ?? t.armorMax;
        obj.max = t.armorMax;
        if (obj.armor === undefined || o.freeze) obj.model.armor(a, t.armorMax, true, 0, 0);
        else if (a < obj.armor) { if (!obj.pend) { obj.pend = true; obj.hd = 9; nPend++; } }
        else if (a > obj.armor) { obj.armor = a; armorUp(obj); }
        obj.armor = a;
        if (!a && !lite && dt > 0 && (obj.smoke -= dt) <= 0) { // bare hull: a thin smoke from the rear deck
          const S = AR.smoke, bc = Math.cos(t.body), bs = Math.sin(t.body);
          obj.smoke = S.gap * (0.7 + R() * 0.6);
          smoke.spawn(sn.x - bc * S.back + spread(0.08), S.height, sn.z - bs * S.back + spread(0.08), spread(0.1), 0.55 + R() * 0.4, spread(0.1), S.life * (0.8 + R() * 0.4), S.size[0], between(S.size), S.from, S.to, S.alpha, -0.1, 1.2);
        }
      }
      if (sk === 'boss' && t.flareCd !== undefined) { // the flare: a new pulse the moment it starts; the lamp on the turret shows when the next one is ready (glows up shortly before, blinks slowly while ready)
        const fl = t.flare ?? 0, FLM = FLARE.lamp, cd = t.flareCd, sc = obj.model.root.scale.x;
        if (fl > 0 && obj.flare <= 0 && !o.freeze) { flareBurst(sn.x, sn.z); obj.model.pulse(); }
        if (fl > 0) { anyFlare = true; obj.flareUntil = clock + 0.15; }
        obj.flare = fl;
        const k = fl > 0 ? 1.8 : cd <= 0 ? 0.75 + 0.25 * Math.sin(clock * FLM.pulse) : 0.4 * Math.max(0, 1 - cd / FLM.warm); // (dark during the rest, then a faint glow that builds up)
        obj.model.lamp(k);
        if (k > 0.01) {
          const ca = Math.cos(t.turret), sa = Math.sin(t.turret);
          halos.add(sn.x + (FLM.at[0] * ca - FLM.at[1] * sa) * sc, (TANK.hullTop + 0.045 + TANK.turretHeight + 0.06) * sc, sn.z + (FLM.at[0] * sa + FLM.at[1] * ca) * sc, FLM.halo * sc, flareLampColor, FLM.haloAlpha * Math.min(1, k));
        }
      }
      if (t.pid) humans++;
      if (t.side !== undefined) versus = true;
      obj.model.root.position.set(SX(t.x), 0, SZ(t.y));
      // stunned (the plough): a short impulse when it starts, then it sways and shakes, its lights are out (now and then they flicker) and stars circle over the turret
      const stunNow = (t.stun ?? 0) > 0, sc = obj.model.root.scale.x;
      if (stunNow && !obj.stunned && !o.freeze) stunHit(sn.x, sn.z, sc);
      obj.stunned = stunNow;
      obj.stunK = dt > 0 ? Math.max(0, Math.min(1, obj.stunK + ((stunNow ? 1 : -1) * dt) / STUN.fade)) : stunNow ? 1 : 0;
      const shake = obj.stunK > 0 ? obj.stunK * Math.sin(clock * STUN.shakeSpeed + t.id) * STUN.shake : 0, pitch = obj.stunK > 0 ? obj.stunK * Math.sin(clock * STUN.wobbleSpeed + t.id) * STUN.wobble : 0;
      obj.model.pose(t.body + shake, t.turret + shake, t.key / 3.2, dt); // key grows by 0.08 per arena pixel = 3.2 per tile
      if (pitch !== obj.pitch) { obj.model.root.rotation.z = obj.pitch = pitch; }
      if (obj.stunK > 0) stunStars(sn.x, sn.z, sc, obj.stunK, dt);
      if (sk === 'dozer') { const lk = stunNow ? (Math.sin(clock * STUN.flicker + t.id) > STUN.flickerAt ? STUN.flickerK : 0) : 1; if (lk !== obj.lit) { obj.lit = lk; obj.model.lamp(lk); } }
      // the scout announces its shot: a laser line along the barrel to the wall (it stands still meanwhile)
      if (t.windup !== undefined) {
        const m = gun.muzzle * obj.k, ca = Math.cos(t.turret), sa = Math.sin(t.turret);
        windupBeam(w, t, obj.k, sn.x + ca * m, sn.z + sa * m, Math.max(0, Math.min(1, 1 - t.windup / SCOUT_AIM_T)));
      }
      // the phantom (the AI's, or a human's skin) fades with `seen`; only its tread marks give it away (not in the tank pictures: there it stands solid). Your own never goes fully out.
      const mine = o.meId === t.id || (!!t.pid && !!o.aim?.from && Math.abs(t.x - o.aim.from.x) < 4 && Math.abs(t.y - o.aim.from.y) < 4);
      const a = !opts.picture && SPEC[sk]?.stealth ? Math.max(mine ? GHOST.own : GHOST.min, t.seen * 0.92) : 1;
      if (a !== obj.alpha) { obj.model.setOpacity(a); obj.alpha = a; }
    }
    beams.count = nBeam; if (nBeam || shownBeams) { beams.instanceMatrix.needsUpdate = true; beams.instanceColor!.needsUpdate = true; } shownBeams = nBeam; nBeam = 0;
    if (nStar || shownStars) stars.flush(nStar); shownStars = nStar; nStar = 0;
    for (const id of tanks.keys()) if (!alive.has(id)) dropTank(id); // (deleting while walking a Map is fine)
    for (const [id, sn] of seenT) if (!alive.has(id)) { if (!w.lobby) crossAt(sn.x, sn.z, sn.paint, id, sn.k); seenT.delete(id); } // destroyed (host: alive = false, guest: gone from the snapshot)
    // human tanks: a contrast ring in their paint (pulsing), in co-op and versus also a chevron above
    {
      let nr = 0;
      const coop = humans > 1 || versus;
      for (const t of w.tanks) {
        if (!t.alive || !t.pid || nr >= MK.ring.max) continue;
        const pc = paintOf(paintKeyOf(t, p2)), x = SX(t.x), z = SZ(t.y), wave = 0.5 + 0.5 * Math.sin(clock * MK.ring.speed + t.id), pulse = 1 + MK.ring.pulse * wave;
        rings.setMatrixAt(nr, M.compose(V.set(x, 0.005, z), QI, S2.set(pulse, 1, pulse)));
        rings.setColorAt(nr, C.copy(pc.rim).multiplyScalar(0.8 + 0.2 * wave));
        if (coop) {
          const y = MK.chevron.height + MK.chevron.bob * Math.sin(clock * MK.chevron.speed + t.id), sc = MK.chevron.size;
          chev.setMatrixAt(nr, M.compose(V.set(x, y, z), chevQ, S2.setScalar(sc))); chev.setColorAt(nr, pc.body);
          chevOut.setMatrixAt(nr, M.compose(V.set(x, y, z), chevQ, S2.setScalar(sc * 1.35))); chevOut.setColorAt(nr, white);
        }
        nr++;
      }
      rings.count = nr; chev.count = chevOut.count = coop ? nr : 0;
      rings.instanceMatrix.needsUpdate = true; rings.instanceColor!.needsUpdate = true;
      if (coop && nr) { chev.instanceMatrix.needsUpdate = chevOut.instanceMatrix.needsUpdate = chev.instanceColor!.needsUpdate = chevOut.instanceColor!.needsUpdate = true; }
    }

    // shells: new ones flash at the muzzle, a turned-around velocity means a bounce; every shell leaves an air streak, fast ones (rockets) a flame and a glow.
    // The list is synced every frame, also while frozen (a round that ends clears it: meshes, streaks, flames and lights go at once); only the movement stands still.
    live.clear(); nFlame = 0; let hurtK = 0;
    for (const s of w.shells) {
      live.add(s.id);
      let o2 = shells.get(s.id);
      const x = SX(s.x), z = SZ(s.y), ang = Math.atan2(s.vy, s.vx), fast = Math.hypot(s.vx, s.vy) > SHELL.fast, ux = Math.cos(ang), uz = Math.sin(ang);
      if (!o2) {
        const heavy = s.heavy ?? !!tanks.get(s.owner)?.big, y = tanks.get(s.owner)?.big ? SHELL.bossHeight : tanks.get(s.owner)?.model.gunY ?? gun.height; // (an older snapshot has no `heavy`: the boss's shells are the heavy ones)
        const geo = heavy ? heavyGeo : s.rocket ? rocketGeo : shellGeo;
        const m = new THREE.Mesh(geo, s.rocket ? rocketMat : shellMat), ol = new THREE.Mesh(geo, outlineMat);
        ol.scale.setScalar(heavy ? HV.outlineScale : s.rocket ? SHELL.rocketOutlineScale : SHELL.outlineScale); m.add(ol);
        o2 = { m, vx: s.vx, vy: s.vy, puff: 0, fast, rocket: s.rocket, heavy, y, trail: takeTrail(), hp: s.hp ?? 2, hit: 0, crack: null };
        if (heavy) { o2.crack = new THREE.Mesh(crackGeo, crackMat); o2.crack.visible = false; m.add(o2.crack); }
        m.castShadow = true; scene.add(m); shells.set(s.id, o2);
        muzzle(x, y, z, ang, heavy);
        const own = tanks.get(s.owner);
        own?.model.fire();
        if (heavy && own) bossShot(own, x, y, z, ux, uz);
      } else if (Math.sign(o2.vx) !== Math.sign(s.vx) || Math.sign(o2.vy) !== Math.sign(s.vy)) bounce(x, o2.y, z, ang, fast, o2.heavy);
      o2.vx = s.vx; o2.vy = s.vy;
      o2.m.position.set(x, o2.y, z);
      o2.m.rotation.y = -ang;
      if (o2.heavy) { // the first hit (hp 2 -> 1) tears it: a flash of sparks, then it glows hot, shows cracks, sways and smokes darker
        const hurt = s.hp !== undefined && s.hp <= 1;
        if (hurt && o2.hp > 1) { if (!o.freeze) shellHurt(x, o2.y, z, ux, uz); o2.hit = 1; o2.m.material = hurtMat; o2.crack!.visible = true; }
        o2.hp = s.hp ?? o2.hp;
        if (hurt) {
          o2.hit = Math.max(0, o2.hit - dt / HU.pulseLife);
          o2.m.rotation.y = -ang + HU.wobble * Math.sin(clock * HU.wobbleSpeed + s.id * 1.9);
          hurtK = Math.max(hurtK, HU.strength * (1 + HU.flicker * Math.sin(clock * HU.speed + s.id) * Math.sin(clock * HU.speed * 0.37)) + HU.pulse * o2.hit);
        }
      }
      const half = (o2.heavy ? HV.length : s.rocket ? SHELL.rocketLength : SHELL.length) * 0.5;
      if (o2.trail) writeTrail(o2.trail, x - ux * half * 0.9, z - uz * half * 0.9, o2.y, ux, uz, fast, s.rocket, o2.heavy);
      if (fast) { // only the fast ones glow
        halos.add(x, o2.y, z, GLOW.fast.halo, lampCol.fast, 0.7);
        spot(x, z, GLOW.fast.spot, lampCol.fast, GLOW.fast.strength);
        if (nFlame < FL.pool) {
          const len = half - 0.04, fl = 0.85 + 0.3 * Math.sin(clock * 55 + s.id * 1.7);
          flames.setMatrixAt(nFlame, M.compose(V.set(x - ux * len, o2.y, z - uz * len), Q.setFromAxisAngle(UP, -ang), S2.set(FL.length * fl, 1, FL.width)));
          flames.setColorAt(nFlame++, C.setRGB(FL.strength, FL.strength, FL.strength));
        }
      }
      // heavy shells drag a thick dark smoke trail (puffs on top of the ribbon); rockets drop a soft smoke dot every now and then
      if (o2.heavy && dt > 0 && (o2.puff += dt) >= HV.puff.gap * (o2.hp <= 1 ? HU.puff : 1)) {
        o2.puff = 0;
        if (o2.hp <= 1) { // hurt: thicker, blacker smoke and glowing embers dropping off
          smoke.spawn(x - ux * 0.35 + spread(0.05), o2.y - 0.05, z - uz * 0.35 + spread(0.05), spread(0.16), 0.1, spread(0.16), HV.puff.life * 1.2, HV.puff.size * 1.1, HV.puff.size * HV.puff.grow * 1.2, HU.smoke, HV.puff.to, Math.min(1, HV.puff.alpha * 1.5), -0.08, 1.4);
          for (let i = 0; i < HU.embers; i++) glow.spawn(x - ux * 0.3, o2.y, z - uz * 0.3, -ux * 0.6 + spread(0.6), 0.3 + R() * 0.6, -uz * 0.6 + spread(0.6), 0.25 + R() * 0.2, 0.06, 0.02, '#ffd27a', '#ff4a10', 1, 3, 1);
        } else smoke.spawn(x - ux * 0.35 + spread(0.04), o2.y - 0.05, z - uz * 0.35 + spread(0.04), spread(0.12), 0.08, spread(0.12), HV.puff.life, HV.puff.size, HV.puff.size * HV.puff.grow, HV.puff.from, HV.puff.to, HV.puff.alpha, -0.08, 1.4);
      }
      if (s.rocket && dt > 0 && (o2.puff += dt) >= FX.rocketPuff.gap) {
        o2.puff = 0;
        smoke.spawn(x - ux * 0.3, o2.y, z - uz * 0.3, 0, 0.1, 0, FX.rocketPuff.life, FX.rocketPuff.size, FX.rocketPuff.size * FX.rocketPuff.grow, '#9a9086', '#e2dacd', FX.rocketPuff.alpha, -0.05, 1.2);
      }
    }
    hurtMat.emissiveIntensity = hurtK; // (the one shared glow of the hurt shells; 0 = none left)
    if (nFlame || shownFlames) { flames.count = nFlame; flames.instanceMatrix.needsUpdate = true; flames.instanceColor!.needsUpdate = true; }
    shownFlames = nFlame;
    // a shell that is gone (hit, popped, shot down) flies apart and its streak with it; when frozen (a round ended) it just vanishes
    for (const [id, o2] of shells) if (!live.has(id)) {
      if (nPend) for (const ob of tanks.values()) if (ob.pend) { // the vanished shell nearest to a boss that lost a plate was the hit: it says on which side
        const dx = o2.m.position.x - ob.model.root.position.x, dz = o2.m.position.z - ob.model.root.position.z, d = Math.hypot(dx, dz);
        if (d < AR.reach && d < ob.hd) { ob.hd = d; ob.hx = dx; ob.hz = dz; }
      }
      if (anyFlare && !o.freeze) for (const ob of tanks.values()) if (ob.flareUntil >= clock && Math.hypot(o2.m.position.x - ob.model.root.position.x, o2.m.position.z - ob.model.root.position.z) < flareR * 1.1) { flareCatch(o2.m.position.x, o2.m.position.y, o2.m.position.z); break; } // shot down by a boss's flare
      if (!o.freeze) shellBreak(o2.m.position.x, o2.m.position.y, o2.m.position.z, o2.vx, o2.vy, o2.rocket, o2.heavy); if (o2.trail) dropTrail(o2.trail); scene.remove(o2.m); shells.delete(id);
    }
    if (nPend) { for (const ob of tanks.values()) if (ob.pend) { ob.pend = false; armorHit(ob); } nPend = 0; }
    if (freeTrails.length < TR.pool || trailDirty) { trailPosA.needsUpdate = trailColA.needsUpdate = true; trailDirty = false; }

    // mines: the lamp blinks (a hot, quicker and redder blink in the last seconds of the fuse), with halo and floor spot
    for (let i = 0; i < w.mines.length; i++) {
      const m = w.mines[i], mo = mineObj(i), GM = GLOW.mine;
      mo.g.visible = true;
      mo.g.position.set(SX(m.x), 0, SZ(m.y));
      const armed = m.t > 0.6, hot = m.t > GM.hotAfter, on = armed && (hot ? Math.sin(m.t * (22 + (m.t - GM.hotAfter) * 8)) > 0 : Math.sin(m.t * 6) > 0.4);
      mo.lamp.material = on ? (hot ? mineMats.hot : mineMats.on) : mineMats.off;
      const pulse = 1 + GM.pulse * Math.sin(m.t * (hot ? 30 : 8));
      mo.g.scale.set(1, pulse, 1); mo.lamp.scale.setScalar(on ? 1.2 : 1);
      const c = hot ? lampCol.hot : lampCol.mine;
      halos.add(SX(m.x), 0.34, SZ(m.y), on ? GM.halo * pulse : GM.halo * 0.35, c, on ? 0.9 : armed ? 0.14 : 0.08);
      if (on) spot(SX(m.x), SZ(m.y), GM.spot * (hot ? 1.3 : 1) * pulse, c, GM.strength);
    }
    for (let i = w.mines.length; i < mines.length; i++) mines[i].g.visible = false;
    watchMines(w, !o.freeze);

    // explosions: start the particles once per boom
    for (const b of w.booms) {
      if (b.t > 0.15) continue;
      const k = `${Math.round(b.x)}:${Math.round(b.y)}:${b.big ? 1 : 0}`;
      if (seenBooms.has(k)) continue;
      seenBooms.set(k, clock + 1);
      const cell = Math.floor(b.y / T) * cols + Math.floor(b.x / T), cartonBurst = !b.big && goneAt.has(cell);
      if (!b.big && goneWood.has(cell)) continue; // a broken tin block: woodBurst did it
      if (!b.big && !cartonBurst && !o.freeze && dozerClang(w, b.x, b.y)) continue; // a shell swallowed by a dozer's shield: sparks, not a pop
      burst(SX(b.x), SZ(b.y), b.big, cartonBurst);
      if (b.big) hurtBoxes(w, b.x / T, b.y / T, CARTON_DAMAGE.blast); else if (cartonBurst) hurtBoxes(w, b.x / T, b.y / T, CARTON_DAMAGE.neighbour);
    }
    for (const [k, until] of seenBooms) if (until < clock) seenBooms.delete(k);
    for (const [k, until] of goneAt) if (until < clock) goneAt.delete(k);
    for (const [k, until] of goneWood) if (until < clock) goneWood.delete(k);

    // tread prints fade into the wood. The marks of one drive (same tank: the nearest unclaimed earlier mark within `link`) are joined belt by belt: every print is the strip
    // between two neighbouring belt points, so it follows the real path, and strips never overlap or leave gaps (the dark print is not stacked up in curves)
    for (const t of w.tanks) {
      if (!t.alive) continue;
      const s0 = spinAt.get(t.id);
      if (!s0 || Math.hypot(t.x - s0.x, t.y - s0.y) > 2.5) spinAt.set(t.id, { x: t.x, y: t.y, a: t.body, t: w.t });
      else if (w.t - s0.t > TRACKS.spinWait && Math.abs(Math.atan2(Math.sin(t.body - s0.a), Math.cos(t.body - s0.a))) > TRACKS.spinTurn) { // hardly moved for a moment, but turning: on the spot
        spins.push({ x: t.x, y: t.y, a: t.body, pa: s0.a, t: w.t, bk: tanks.get(t.id)?.k ?? 1 }); s0.a = t.body;
        if (spins.length > 420) spins.shift();
      }
    }
    nTr = 0;
    {
      const marks = w.tracks, off0 = Math.max(0, marks.length - TM), nm = marks.length - off0, link2 = TRACKS.link * T;
      for (let j = 0; j < nm; j++) { // pass 1: belt points, and the link to the mark before
        const m = marks[off0 + j], ux = Math.cos(m.a), uz = Math.sin(m.a), x = SX(m.x), z = SZ(m.y);
        let prev = -1, best = link2 * link2;
        for (let i = j - 1; i >= 0 && i >= j - 24; i--) {
          const m2 = marks[off0 + i], d = (m.x - m2.x) ** 2 + (m.y - m2.y) ** 2;
          if (d < best && !trNext[i] && m.t - m2.t < TRACKS.linkAge) { best = d; prev = i; }
        }
        trPrev[j] = prev; trNext[j] = 0;
        if (prev >= 0) trNext[prev] = 1;
        const ms = markScale(m, w), bk = ms || (prev >= 0 ? trScale[prev] : 1), off = trackOff * bk;
        trScale[j] = bk;
        trPt[j * 4] = x + uz * off; trPt[j * 4 + 1] = z - ux * off; trPt[j * 4 + 2] = x - uz * off; trPt[j * 4 + 3] = z + ux * off;
      }
      for (let j = nm - 1; j >= 0; j--) { // pass 2 (newest first: a small budget keeps the fresh prints)
        const m = marks[off0 + j], age = (w.t - m.t) / TRACKS.fade;
        if (age >= 1 || age < 0) continue;
        const k = TRACKS.strength * (1 - age) ** 1.4, bk = trScale[j], wk = beltOf(bk), p = trPrev[j];
        if (p >= 0) { // each belt joins the nearer belt point of the mark before (so a tank that reverses does not cross its own prints)
          for (let side = 0; side < 2; side++) {
            const bx = trPt[j * 4 + side * 2], bz = trPt[j * 4 + side * 2 + 1];
            const dl = (bx - trPt[p * 4]) ** 2 + (bz - trPt[p * 4 + 1]) ** 2, dr = (bx - trPt[p * 4 + 2]) ** 2 + (bz - trPt[p * 4 + 3]) ** 2, q = dl <= dr ? 0 : 2;
            emitTrack(trPt[p * 4 + q], trPt[p * 4 + q + 1], bx, bz, wk, k);
          }
        } else if (!trNext[j]) { // a mark on its own: one short strip along the body
          const ux = Math.cos(m.a), uz = Math.sin(m.a), h = TRACKS.len / 2;
          for (let side = 0; side < 2; side++) { const bx = trPt[j * 4 + side * 2], bz = trPt[j * 4 + side * 2 + 1]; emitTrack(bx - ux * h, bz - uz * h, bx + ux * h, bz + uz * h, wk, k); }
        }
      }
    }
    for (const m of spins) { // turning on the spot: a short arc per belt between the two body angles, weaker
      const age = (w.t - m.t) / TRACKS.fade;
      if (age >= 1 || age < 0) continue;
      const k = TRACKS.strength * TRACKS.spin * (1 - age) ** 1.4, x = SX(m.x), z = SZ(m.y), ca = Math.cos(m.a), sa = Math.sin(m.a), cp = Math.cos(m.pa), sp = Math.sin(m.pa), off = trackOff * m.bk;
      for (let side = -1; side <= 1; side += 2) emitTrack(x - sp * off * side, z + cp * off * side, x - sa * off * side, z + ca * off * side, beltOf(m.bk), k);
    }
    tracks.count = nTr; tracks.instanceMatrix.needsUpdate = true; if (tracks.instanceColor) tracks.instanceColor.needsUpdate = true;
    // scorch and scraps: only redo when their number changes
    if (scorch.count !== Math.min(80, w.scorch.length) || scraps.count !== Math.min(520, w.debris.length)) {
      const sc = w.scorch.slice(-80);
      sc.forEach((s, i) => scorch.setMatrixAt(i, M.compose(V.set(SX(s.x), 0.01 + i * 0.0001, SZ(s.y)), flat, new THREE.Vector3((s.r / T) * 2.2, (s.r / T) * 2.2, 1))));
      scorch.count = sc.length; scorch.instanceMatrix.needsUpdate = true;
      const db = w.debris.slice(-520);
      db.forEach((d, i) => {
        const s = (d.s / T) * 1.1;
        scraps.setMatrixAt(i, M.compose(V.set(SX(d.x), 0.02, SZ(d.y)), Q.setFromAxisAngle(UP, d.a), new THREE.Vector3(s, s, s)));
        scraps.setColorAt(i, C.set(scrapColor(d.k)).offsetHSL(0, 0, ((i * 37) % 7) * -0.02));
      });
      scraps.count = db.length; scraps.instanceMatrix.needsUpdate = true; if (scraps.instanceColor) scraps.instanceColor.needsUpdate = true;
    }

    // tutorial flag
    flag.visible = !!w.flag;
    if (w.flag) {
      flag.position.set(SX(w.flag.x), 0, SZ(w.flag.y));
      const cloth = flag.getObjectByName('cloth')!, ring = flag.getObjectByName('glow')!;
      cloth.rotation.y = Math.sin(clock * 3) * 0.25;
      ring.scale.setScalar(1 + Math.sin(clock * 3) * 0.08);
    }

    // aim: the ring at the cross hair and, from the muzzle, dots at an even distance along the predicted flight of the shell (shellPath: the same bounces as the game),
    // anchored at the muzzle so they do not crawl: full strength up to the cross hair, weaker and smaller beyond it and after a bounce, a small ring at every bounce
    reticle.visible = !!o.aim; let nDots = o.aim?.from ? nDotsKept : 0;
    if (o.aim) {
      const ax = SX(o.aim.x), az = SZ(o.aim.y);
      reticle.position.set(ax, 0.03, az);
      reticle.rotation.y = clock * 0.4;
      let key = 'player';
      if (o.aim.from && !(o.freeze && nDotsKept)) { // (frozen: the world stands still, keep what was computed)
        const f = o.aim.from;
        let own: World['tanks'][number] | null = null;
        for (const t of w.tanks) if (t.alive && t.pid && Math.abs(t.x - f.x) < 4 && Math.abs(t.y - f.y) < 4) { own = t; key = paintKeyOf(t, p2); break; } // the human tank at the barrel's origin
        const pc = paintOf(key), { pos, col, size, alpha } = aimDots;
        nDots = 0;
        for (const r of bounceRings) r.visible = false;
        const path = shellPath(w, f.x + Math.cos(f.turret) * 24, f.y + Math.sin(f.turret) * 24, f.turret, SPEC.player.bounce, 900, own ? own.id : -1);
        let total = 0, cur = Math.hypot(ax - SX(path[0].x), az - SZ(path[0].y)); // cur: where the cross hair lies along the first stretch
        for (let k = 1; k < path.length; k++) total += Math.hypot(path[k].x - path[k - 1].x, path[k].y - path[k - 1].y) / T;
        if (path.length > 2) { const l0 = Math.hypot(path[1].x - path[0].x, path[1].y - path[0].y) / T; if (cur > l0) cur = l0 + 1; } // the cross hair is past the first bounce: the first stretch is all strong
        for (let k = 1; k < path.length - 1 && k <= bounceRings.length; k++) { const r = bounceRings[k - 1]; r.position.set(SX(path[k].x), 0.03, SZ(path[k].y)); r.visible = true; }
        let seg = 0, acc = 0, segLen = Math.hypot(path[1].x - path[0].x, path[1].y - path[0].y) / T;
        for (let d = 0; d < AM.max; d++) {
          const dist = (d + 0.6) * AM.spacing;
          if (dist > total) break;
          while (dist > acc + segLen && seg < path.length - 2) { acc += segLen; seg++; segLen = Math.hypot(path[seg + 1].x - path[seg].x, path[seg + 1].y - path[seg].y) / T; }
          const strong = seg === 0 && dist <= cur;
          if (seg === 0 && !strong && dist < cur + RG.outer + RG.gap + AM.spacing * 0.3) continue; // not through the ring
          if (seg === 0 && strong && cur - dist < RG.outer + RG.gap) continue; // (the ring stands at the cross hair)
          const u = segLen > 0 ? (dist - acc) / segLen : 0, a0 = path[seg], a1 = path[seg + 1];
          const k = strong ? 1 : AM.bounce.alpha, sc0 = (0.65 + 0.35 * Math.min(1, (d + 1) / AM.fadeIn)) * (strong ? 1 : AM.bounce.size);
          const a = AM.alpha * k * Math.min(1, (d + 1) / AM.fadeIn) * Math.max(0.12, Math.min(1, (total - dist) / (AM.spacing * AM.fadeOut)));
          for (let h = 0; h < 2; h++) {
            const i = nDots * 2 + h, c = h ? pc.body : pc.dark;
            pos[i * 3] = SX(a0.x + (a1.x - a0.x) * u); pos[i * 3 + 1] = 0.06; pos[i * 3 + 2] = SZ(a0.y + (a1.y - a0.y) * u);
            col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
            size[i] = AM.dot * sc0 * (h ? 1 : 1.55); alpha[i] = h ? a : a * 0.35;
          }
          nDots++;
        }
        aimDots.flush(nDots * 2); nDotsKept = nDots;
        if (key !== reticleKey) { reticleKey = key; reticleMat.color.copy(pc.body); bounceMat.color.copy(pc.body); }
      }
    } else { nDotsKept = 0; for (const r of bounceRings) r.visible = false; }
    if (o.aim && !o.aim.from) for (const r of bounceRings) r.visible = false;
    aimDots.pts.visible = nDots > 0;

    if (dt > 0) { glow.update(dt); smoke.update(dt); updateWaves(dt); updateFlares(dt); updateChunks(dt); updateBalls(dt); fragNose.update(dt); fragBody.update(dt); fragPlate.update(dt); updateSparks(dt); } // (frozen: all of it stands)
    updateFlashes(dt);
    halos.flush(); flushSpots();
    gainU.value = bloomOn && qPost ? POST.glowGain : 1;
    if (shadowEvery > 1 && ++shadowTick >= shadowEvery) { shadowTick = 0; renderer.shadowMap.needsUpdate = true; }
    if (composer && qPost) composer.render(dt); else renderer.render(scene, camera);
    const ri = renderer.info.render; st.calls = ri.calls; st.triangles = ri.triangles; st.geometries = renderer.info.memory.geometries; st.textures = renderer.info.memory.textures;
  }

  function dispose() {
    ro.disconnect();
    for (const id of [...tanks.keys()]) dropTank(id);
    kit.dispose();
    disposables.forEach((d) => d.dispose());
    decals?.drop();
    arena.dispose();
    passes.forEach((p) => p.dispose());
    composer?.dispose();
    chunkMesh.dispose();
    for (const m of blastLights) scene.remove(m.l);
    blocks.forEach((m) => m.dispose()); boxes.forEach((m) => m.dispose()); cutter.dispose(); shaftWall.dispose(); shaftGround.dispose(); holeRims.dispose(); holeRing.dispose(); tracks.dispose(); scorch.dispose(); scraps.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    cv.remove();
  }
  return { render, pick, unitsPerPx, reset() { started = false; wipe(); }, quality: () => qi, stats: () => st, dispose };
}

/** Pictures of every tank kind for the enemy list, rendered once with the same models and light: the tank in a three-quarter pose on a plain light backdrop with a soft
 *  shadow, filling about three quarters of the picture (the boss is framed bigger so it fits the same way). The pictures are square, `2 × px` pixels wide (sharp when shown at `px`). */
export async function tankPictures(kinds: Kind[], px = 128): Promise<Record<string, string>> {
  const size = Math.round(px * 2);
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-9999px;top:0;width:${size}px;height:${size}px`;
  document.body.appendChild(host);
  const out: Record<string, string> = {};
  try {
    const view = await createView(host, { post: false, lite: true, picture: true });
    for (const k of kinds) {
      const letter = Object.entries(KIND_OF).find(([, v]) => v === k)?.[0] ?? 'b';
      const w = newWorld(0, [], [], Math.random, Array.from({ length: ROWS }, (_, y) => (y === 6 ? '.........' + letter + '..........' : '....................')));
      for (const t of w.tanks) { t.kind = k; t.body = PICTURE.body; t.turret = PICTURE.body + PICTURE.turret; t.seen = 1; }
      view.render(w, { focus: { x: 9.5 * T, y: (6.5 - PICTURE.lift) * T, w: T * PICTURE.span * sizeOf(k) * (PICTURE.wide[k] ?? 1) } });
      out[k] = (host.querySelector('canvas') as HTMLCanvasElement).toDataURL('image/png');
    }
    view.dispose();
  } catch { /* no WebGL: the list falls back to drawings */ }
  host.remove();
  return out;
}
