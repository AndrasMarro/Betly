// The 3D view of the tank game: a wooden toy-box diorama on a dark studio table, drawn with three.js (PBR, optional post processing).
// It only READS the game world (games/tanks.ts) every frame; physics, AI and missions never depend on it.
// Arena pixels (800 × 560) map to scene units of one tile (40 px): x → X, y → Z, height is Y.
// Effects (muzzle flash, sparks, explosions, smoke, shell trails) come from what changes between two frames.
import type * as THREE_NS from 'three';
import { T, COLS, ROWS, AW, AH, SPEC, KIND_OF, newWorld, type World, type Kind } from '../games/tanks';
import { buildArena } from './tanks3d/arena';
import { ARENA, HOLES, TANK, TANK_PAINT, IDLE_BREATH, WOOD, TRACKS, FX, POST } from './tanks3d/theme';
import { woodMaps, cork, treadPrint, maskByHoles } from './tanks3d/materials';
import { tankKit, gunGeometry, type TankModel } from './tanks3d/tank';

type THREE = typeof THREE_NS;
export type RenderOpts = {
  /** Id of the second player's tank (drawn orange). */
  p2Id?: number;
  /** The cross hair in arena pixels, drawn on the floor with a dotted line from `from` (the player's tank). */
  aim?: { x: number; y: number; from?: { x: number; y: number; turret: number } } | null;
  /** Film mode for the guide: frame a band of `w` arena pixels around (x, y) instead of the whole arena. */
  focus?: { x: number; y: number; w: number } | null;
  /** Light pulse for the lobby (slow camera drift). */
  idle?: boolean;
};
export type View3D = {
  render(w: World, o?: RenderOpts): void;
  /** Screen point → arena pixels, always inside the arena. */
  pick(clientX: number, clientY: number): { x: number; y: number };
  /** Arena pixels per screen pixel at the middle of the arena (for pointer lock movement). */
  unitsPerPx(): number;
  dispose(): void;
};

const SX = (x: number) => x / T - COLS / 2;
const SZ = (y: number) => y / T - ROWS / 2;
const FOAM = WOOD.cork;

let lib: Promise<{
  THREE: THREE;
  RoundedBoxGeometry: typeof import('three/examples/jsm/geometries/RoundedBoxGeometry.js').RoundedBoxGeometry;
  RoomEnvironment: typeof import('three/examples/jsm/environments/RoomEnvironment.js').RoomEnvironment;
  EffectComposer: typeof import('three/examples/jsm/postprocessing/EffectComposer.js').EffectComposer;
  RenderPass: typeof import('three/examples/jsm/postprocessing/RenderPass.js').RenderPass;
  GTAOPass: typeof import('three/examples/jsm/postprocessing/GTAOPass.js').GTAOPass;
  UnrealBloomPass: typeof import('three/examples/jsm/postprocessing/UnrealBloomPass.js').UnrealBloomPass;
  OutputPass: typeof import('three/examples/jsm/postprocessing/OutputPass.js').OutputPass;
}> | null = null;
const load = () => (lib ??= Promise.all([
  import('three'), import('three/examples/jsm/geometries/RoundedBoxGeometry.js'), import('three/examples/jsm/environments/RoomEnvironment.js'),
  import('three/examples/jsm/postprocessing/EffectComposer.js'), import('three/examples/jsm/postprocessing/RenderPass.js'), import('three/examples/jsm/postprocessing/GTAOPass.js'),
  import('three/examples/jsm/postprocessing/UnrealBloomPass.js'), import('three/examples/jsm/postprocessing/OutputPass.js'),
]).then(([THREE, rb, env, ec, rp, ao, ub, op]) => ({
  THREE, RoundedBoxGeometry: rb.RoundedBoxGeometry, RoomEnvironment: env.RoomEnvironment, EffectComposer: ec.EffectComposer, RenderPass: rp.RenderPass,
  GTAOPass: ao.GTAOPass, UnrealBloomPass: ub.UnrealBloomPass, OutputPass: op.OutputPass,
})));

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
/** `post: false` renders plainly, without the composer (ambient occlusion, bloom): used for the small tank pictures. */
export async function createView(host: HTMLElement, opts: { post?: boolean } = {}): Promise<View3D> {
  const { THREE, RoundedBoxGeometry, RoomEnvironment, EffectComposer, RenderPass, GTAOPass, UnrealBloomPass, OutputPass } = await load();
  const post = POST.enabled && opts.post !== false;
  const renderer = new THREE.WebGLRenderer({ antialias: !post, stencil: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(post ? POST.pixelRatio : 2, devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const cv = renderer.domElement;
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
  host.appendChild(cv);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(ARENA.cameraFov, 1, 0.5, 260);
  const disposables: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X) => (disposables.push(x), x);

  // ---------- the stage: table, base, rim, play mat, light and shadows (tanks3d/arena.ts) ----------
  const arena = buildArena(THREE, RoundedBoxGeometry, RoomEnvironment, scene, renderer);

  // ---------- post processing: scene → ambient occlusion → bloom → tone mapping and colour space (OutputPass) ----------
  // the target needs a stencil buffer (hole cutters) and is multisampled, since the canvas itself is no longer anti-aliased
  const passes: { dispose(): void; setSize(w: number, h: number): void }[] = [];
  let composer: InstanceType<typeof EffectComposer> | null = null, aoPass: InstanceType<typeof GTAOPass> | null = null;
  const bloomOn = post && POST.bloom;
  if (post) {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true, depthBuffer: true });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    if (POST.ao && !(POST.aoOffOnTouch && matchMedia('(pointer: coarse)').matches)) {
      aoPass = new GTAOPass(scene, camera, 1, 1);
      aoPass.updateGtaoMaterial({ radius: POST.aoRadius, distanceExponent: 1, thickness: 1, scale: 1, samples: POST.aoSamples, distanceFallOff: 1, screenSpaceRadius: false });
      aoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, radiusExponent: 1, rings: 2, samples: POST.aoSamples });
      aoPass.blendIntensity = POST.aoIntensity;
      composer.addPass(aoPass);
    }
    if (bloomOn) composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), POST.bloomStrength, POST.bloomRadius, POST.bloomThreshold));
    composer.addPass(new OutputPass());
    passes.push(...composer.passes);
  }

  // ---------- walls, foam blocks and holes: instanced, rebuilt when the grid changes ----------
  // solid blocks are wooden toy blocks, the ones that can be shot apart are cork (tanks3d/materials.ts)
  const wallGeo = keep(new RoundedBoxGeometry(0.98, 0.9, 0.98, 3, 0.06));
  const foamGeo = keep(new RoundedBoxGeometry(0.86, 0.62, 0.86, 3, 0.12));
  const blockMaps = woodMaps(THREE, WOOD.block, { size: 256, seed: 23, edge: WOOD.blockEdge }), corkMaps = cork(THREE, 192);
  for (const t of [...Object.values(blockMaps), ...Object.values(corkMaps)]) keep(t);
  // material colour stays white: the colour comes from the texture times a near-white tint per block
  const wallMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, map: blockMaps.map, roughnessMap: blockMaps.rough, normalMap: blockMaps.normal, normalScale: new THREE.Vector2(WOOD.blockNormal, WOOD.blockNormal), roughness: 1 }));
  const foamMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, map: corkMaps.map, roughnessMap: corkMaps.rough, normalMap: corkMaps.normal, normalScale: new THREE.Vector2(1.6, 1.6), roughness: 1 }));
  const walls = new THREE.InstancedMesh(wallGeo, wallMat, COLS * ROWS);
  const foams = new THREE.InstancedMesh(foamGeo, foamMat, COLS * ROWS);
  walls.castShadow = walls.receiveShadow = foams.castShadow = foams.receiveShadow = true;
  // holes: a real shaft. An invisible "cutter" disc writes stencil 1 over the opening; the mat, its slab and the base
  // skip those pixels (maskByHoles), so the eye looks down a wooden shaft: wall (dark towards the bottom), floor, and a
  // bevelled wooden edge around it.
  const HR = HOLES.radius, HD = HOLES.depth, HN = COLS * ROWS;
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
  for (const m of [cutter, shaftWall, shaftGround, holeRims]) m.frustumCulled = false;
  scene.add(cutter, walls, foams, shaftWall, shaftGround, holeRims);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), S2 = new THREE.Vector3(), C = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  let gridKey = '';
  function buildGrid(w: World) {
    const key = w.grid.map((r) => r.join('')).join('');
    if (key === gridKey) return;
    gridKey = key;
    let nw = 0, nf = 0, nh = 0;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const c = w.grid[y][x], px = x - COLS / 2 + 0.5, pz = y - ROWS / 2 + 0.5;
      if (c === '#') {
        walls.setMatrixAt(nw, M.compose(V.set(px, 0.45, pz), Q.identity(), S1));
        // a whisper of colour variation so rows of blocks do not look like one slab
        walls.setColorAt(nw++, C.setRGB(1, 1, 1).offsetHSL(0, 0, ((x * 7 + y * 13) % 5) * -0.04));
      } else if (c === 'c') {
        foams.setMatrixAt(nf, M.compose(V.set(px, 0.31, pz), Q.setFromAxisAngle(UP, ((x * 3 + y) % 4) * 0.04 - 0.06), S1));
        foams.setColorAt(nf++, C.setRGB(1, 1, 1).offsetHSL(0, 0, ((x + y) % 3) * -0.03));
      } else if (c === 'o') {
        cutter.setMatrixAt(nh, M.compose(V.set(px, 0.01, pz), Q.identity(), S1));
        shaftWall.setMatrixAt(nh, M.compose(V.set(px, 0, pz), Q.identity(), S1));
        shaftGround.setMatrixAt(nh, M.compose(V.set(px, 0.01 - HD, pz), Q.identity(), S1));
        holeRims.setMatrixAt(nh++, M.compose(V.set(px, 0, pz), Q.identity(), S1));
      }
    }
    walls.count = nw; foams.count = nf; cutter.count = shaftWall.count = shaftGround.count = holeRims.count = nh;
    for (const m of [walls, foams, cutter, shaftWall, shaftGround, holeRims]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  // ---------- floor marks: tread marks, scorch marks, scraps ----------
  // tread prints: a lug pattern pressed into the wood. Subtractive blending darkens whatever floor lies below,
  // and a print fades by turning its instance colour towards black (= no change).
  const TRACK_MAX = 3200;
  const trackGeoMark = keep(new THREE.PlaneGeometry(0.27, TANK.trackWidth * TANK.scale * 0.95));
  const tracks = new THREE.InstancedMesh(trackGeoMark, keep(maskByHoles(THREE, new THREE.MeshBasicMaterial({ map: keep(treadPrint(THREE)), blending: THREE.SubtractiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }))), TRACK_MAX);
  tracks.count = 0; tracks.renderOrder = 1;
  const trackOff = (TANK.trackGap / 2) * TANK.scale;
  // the game leaves prints only while driving; turning on the spot leaves a few here as well (renderer only)
  const spins: { x: number; y: number; a: number; t: number }[] = [], spinAt = new Map<number, { x: number; y: number; a: number }>();
  const scorchTex = keep(canvasTex(THREE, 64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(30,22,14,.75)'); g.addColorStop(0.6, 'rgba(30,22,14,.35)'); g.addColorStop(1, 'rgba(30,22,14,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }));
  const scorch = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1)), keep(maskByHoles(THREE, new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false }))), 80);
  scorch.count = 0; scorch.renderOrder = 1;
  Object.assign(scorch.material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const scraps = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 0.35, 0.7)), keep(new THREE.MeshStandardMaterial({ roughness: 0.6 })), 520);
  scraps.count = 0; scraps.castShadow = true;
  scene.add(tracks, scorch, scraps);
  const scrapColor = (k: string) => (k === 'crate' ? FOAM : TANK_PAINT[k]?.body ?? '#888');

  // ---------- tanks (tanks3d/tank.ts) ----------
  const kit = tankKit(THREE, RoundedBoxGeometry);
  const gun = gunGeometry();
  const tanks = new Map<number, { model: TankModel; kind: string; alpha: number }>();
  function dropTank(id: number) {
    const t = tanks.get(id);
    if (!t) return;
    scene.remove(t.model.root); t.model.dispose();
    tanks.delete(id);
  }

  // ---------- shells, mines, flag ----------
  const shellGeo = keep(new THREE.CapsuleGeometry(0.075, 0.14, 4, 10)); shellGeo.rotateZ(Math.PI / 2);
  const rocketGeo = keep(new THREE.CapsuleGeometry(0.07, 0.24, 4, 10)); rocketGeo.rotateZ(Math.PI / 2);
  const shellMat = keep(new THREE.MeshStandardMaterial({ color: '#fff4c2', emissive: '#ffcf5a', emissiveIntensity: 3, roughness: 0.3 }));
  const rocketMat = keep(new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ff7a2a', emissiveIntensity: 2.2, roughness: 0.3 }));
  const shells = new Map<number, { m: THREE_NS.Mesh; vx: number; vy: number; seen: number; px: number; pz: number }>();
  const mineTex = keep(canvasTex(THREE, 128, 16, (c) => { c.fillStyle = '#f5d90a'; c.fillRect(0, 0, 128, 16); c.fillStyle = '#1f1d2b'; for (let x = -16; x < 128; x += 16) { c.beginPath(); c.moveTo(x, 16); c.lineTo(x + 8, 16); c.lineTo(x + 16, 0); c.lineTo(x + 8, 0); c.fill(); } }));
  const mineGeo = keep(new THREE.CylinderGeometry(0.22, 0.24, 0.09, 28));
  const mineMat = keep(new THREE.MeshStandardMaterial({ map: mineTex, roughness: 0.5 }));
  const lampGeo = keep(new THREE.SphereGeometry(0.06, 12, 8));
  const mines: { g: THREE_NS.Group; lamp: THREE_NS.MeshStandardMaterial }[] = [];
  function mineObj(i: number) {
    if (mines[i]) return mines[i];
    const g = new THREE.Group(), lamp = new THREE.MeshStandardMaterial({ color: '#7a1a1a', emissive: '#ff2020', emissiveIntensity: 0 });
    const puck = new THREE.Mesh(mineGeo, mineMat); puck.position.y = 0.045; puck.castShadow = true; g.add(puck);
    const l = new THREE.Mesh(lampGeo, lamp); l.position.y = 0.1; g.add(l);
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

  // ---------- aim: a ring on the floor and a dotted line from the barrel ----------
  const reticle = new THREE.Group();
  {
    const ring = new THREE.Mesh(keep(new THREE.RingGeometry(0.18, 0.24, 40)), keep(new THREE.MeshBasicMaterial({ color: '#2f6bff', transparent: true, opacity: 0.95, depthTest: false })));
    ring.rotation.x = -Math.PI / 2;
    const cross = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.62, 0.05)), keep(new THREE.MeshBasicMaterial({ color: '#2f6bff', transparent: true, opacity: 0.9, depthTest: false })));
    cross.rotation.x = -Math.PI / 2;
    const cross2 = cross.clone(); cross2.rotation.z = Math.PI / 2;
    const dot = new THREE.Mesh(keep(new THREE.CircleGeometry(0.04, 12)), cross.material);
    dot.rotation.x = -Math.PI / 2;
    reticle.add(ring, cross, cross2, dot); reticle.renderOrder = 10; reticle.visible = false;
    for (const c of reticle.children) c.renderOrder = 10;
    scene.add(reticle);
  }
  const aimGeo = keep(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]));
  const aimLine = new THREE.Line(aimGeo, keep(new THREE.LineDashedMaterial({ color: '#2f6bff', dashSize: 0.12, gapSize: 0.12, transparent: true, opacity: 0.75, depthTest: false })));
  aimLine.renderOrder = 9; aimLine.visible = false; scene.add(aimLine);

  // ---------- particles: one additive system (fire, sparks, flashes) and one normal (smoke, chips) ----------
  const dotTex = keep(canvasTex(THREE, 64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }));
  const scaleU = { value: 600 }, gainU = { value: 1 }, noGain = { value: 1 };
  function particles(n: number, additive: boolean) {
    const geo = keep(new THREE.BufferGeometry());
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = keep(new THREE.ShaderMaterial({
      uniforms: { map: { value: dotTex }, scale: scaleU, gain: additive ? gainU : noGain },
      vertexShader: 'attribute float size; attribute float alpha; attribute vec3 color; varying float vA; varying vec3 vC; uniform float scale; void main(){ vA = alpha; vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D map;\nuniform float gain;\nvarying float vA;\nvarying vec3 vC;\nvoid main() {\n  float a = texture2D(map, gl_PointCoord).a * vA;\n  if (a < 0.01) discard;\n  gl_FragColor = vec4(vC * gain, a);\n  #include <colorspace_fragment>\n}',
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = additive ? 6 : 5;
    scene.add(pts);
    const tw = new Float32Array(n), vel = new Float32Array(n * 3), life = new Float32Array(n), max = new Float32Array(n), s0 = new Float32Array(n), s1 = new Float32Array(n), a0 = new Float32Array(n), grav = new Float32Array(n), drag = new Float32Array(n);
    const c0 = new Float32Array(n * 3), c1 = new Float32Array(n * 3);
    let head = 0;
    const tmp0 = new THREE.Color(), tmp1 = new THREE.Color();
    return {
      spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, lifeS: number, size0: number, size1: number, from: string, to: string, al = 1, g = 0, dr = 0, twinkle = 0) {
        const i = head; head = (head + 1) % n;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
        life[i] = max[i] = lifeS; s0[i] = size0; s1[i] = size1; a0[i] = al; grav[i] = g; drag[i] = dr; tw[i] = twinkle;
        tmp0.set(from); tmp1.set(to);
        c0[i * 3] = tmp0.r; c0[i * 3 + 1] = tmp0.g; c0[i * 3 + 2] = tmp0.b; c1[i * 3] = tmp1.r; c1[i * 3 + 1] = tmp1.g; c1[i * 3 + 2] = tmp1.b;
      },
      update(dt: number) {
        for (let i = 0; i < n; i++) {
          if (life[i] <= 0) { if (alpha[i]) alpha[i] = 0; continue; }
          life[i] -= dt;
          const k = Math.max(0, 1 - life[i] / max[i]), f = Math.max(0, 1 - drag[i] * dt);
          vel[i * 3] *= f; vel[i * 3 + 2] *= f; vel[i * 3 + 1] = vel[i * 3 + 1] * f - grav[i] * dt;
          pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] = Math.max(0.02, pos[i * 3 + 1] + vel[i * 3 + 1] * dt); pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          size[i] = s0[i] + (s1[i] - s0[i]) * k;
          alpha[i] = a0[i] * (life[i] > 0 ? Math.min(1, (1 - k) * 1.6) : 0) * (1 - tw[i] + tw[i] * (0.5 + 0.5 * Math.sin(life[i] * 90 + i * 2.7))); // sparks twinkle
          for (let j = 0; j < 3; j++) col[i * 3 + j] = c0[i * 3 + j] + (c1[i * 3 + j] - c0[i * 3 + j]) * k;
        }
        for (const a of ['position', 'color', 'size', 'alpha']) geo.getAttribute(a).needsUpdate = true;
      },
    };
  }
  const glow = particles(2600, true), smoke = particles(1700, false);
  const R = Math.random, spread = (s: number) => (R() - 0.5) * s;
  const many = (k: number) => Math.round(k * FX.amount);
  // shock waves: flat glowing rings that race out over the floor (a few, reused)
  const waveGeo = keep(new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2));
  renderer.localClippingEnabled = true;
  const fieldClip = [new THREE.Plane(new THREE.Vector3(1, 0, 0), COLS / 2), new THREE.Plane(new THREE.Vector3(-1, 0, 0), COLS / 2), new THREE.Plane(new THREE.Vector3(0, 0, 1), ROWS / 2), new THREE.Plane(new THREE.Vector3(0, 0, -1), ROWS / 2)]; // waves stay on the field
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
  function updateWaves(dt: number) {
    for (const w of waves) {
      if (!w.m.visible) continue;
      w.t += dt / w.len;
      if (w.t >= 1) { w.m.visible = false; continue; }
      const e = 1 - (1 - w.t) ** 3;
      w.m.scale.setScalar(0.2 + e * w.r);
      (w.m.material as THREE_NS.MeshBasicMaterial).opacity = 0.55 * (1 - w.t) ** 2;
    }
  }
  // chunks of wood and cork: a small pool of tumbling 3D pieces (renderer only, no collisions with the game)
  const CK = FX.chunks, ckCol = CK.colors.map((c) => new THREE.Color(c));
  const chunkMesh = new THREE.InstancedMesh(keep(new RoundedBoxGeometry(1, 0.55, 0.75, 1, 0.14)), keep(new THREE.MeshStandardMaterial({ roughness: 0.75 })), CK.pool);
  chunkMesh.castShadow = chunkMesh.receiveShadow = true; chunkMesh.frustumCulled = false;
  const chunks = Array.from({ length: CK.pool }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, s: 0 }));
  const E = new THREE.Euler(), hide = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < CK.pool; i++) { chunkMesh.setMatrixAt(i, hide); chunkMesh.setColorAt(i, C.setRGB(1, 1, 1)); }
  scene.add(chunkMesh);
  let nextChunk = 0, chunksLive = 0;
  function throwChunks(x: number, z: number, n: number, speed: number) {
    for (let k = 0; k < n; k++) {
      const i = nextChunk; nextChunk = (nextChunk + 1) % CK.pool;
      const c = chunks[i], a = R() * 6.283, v = (0.5 + R()) * speed;
      c.life = 1.6 + R() * 1.2; c.s = CK.size * (0.6 + R() * 0.9);
      c.x = x + spread(0.3); c.y = 0.3 + R() * 0.3; c.z = z + spread(0.3);
      c.vx = Math.cos(a) * v; c.vy = 2 + R() * 3.5; c.vz = Math.sin(a) * v;
      c.rx = R() * 6; c.ry = R() * 6; c.rz = R() * 6; c.wx = spread(16); c.wy = spread(16); c.wz = spread(16);
      chunkMesh.setColorAt(i, C.copy(ckCol[Math.floor(R() * ckCol.length)]).multiplyScalar(0.55 + R() * 0.4));
      chunksLive++;
    }
    if (chunkMesh.instanceColor) chunkMesh.instanceColor.needsUpdate = true;
  }
  function updateChunks(dt: number) {
    if (!chunksLive) return;
    let live = 0;
    for (let i = 0; i < CK.pool; i++) {
      const c = chunks[i];
      if (c.life <= 0) continue;
      c.life -= dt;
      if (c.life <= 0) { chunkMesh.setMatrixAt(i, hide); continue; }
      live++;
      c.vy -= 11 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      c.rx += c.wx * dt; c.ry += c.wy * dt; c.rz += c.wz * dt;
      if (c.y < c.s * 0.35) { // lands: bounces a little, slides and stops tumbling
        c.y = c.s * 0.35; c.vy = c.vy < -1 ? -c.vy * 0.35 : 0; c.vx *= 0.7; c.vz *= 0.7; c.wx *= 0.55; c.wy *= 0.55; c.wz *= 0.55;
      }
      const sc = c.s * Math.min(1, c.life / 0.5); // shrinks away at the end
      chunkMesh.setMatrixAt(i, M.compose(V.set(c.x, c.y, c.z), Q.setFromEuler(E.set(c.rx, c.ry, c.rz)), S2.set(sc, sc, sc)));
    }
    chunksLive = live;
    chunkMesh.instanceMatrix.needsUpdate = true;
  }
  /** Explosions: white-hot core, a rolling ball of fire, flying sparks, wood and cork chunks and dots that fall, dust ring,
   *  a billowing column of smoke and two shock waves. Big ones then re-ignite a few times (see `queue` below). */
  const wood = () => CK.colors[Math.floor(R() * CK.colors.length)];
  function burst(x: number, z: number, big: boolean) {
    const S = FX.explosion;
    if (big) {
      glow.spawn(x, 0.45, z, 0, 0.5, 0, 0.09, 1.5 * S, 2.3 * S, '#fff6dc', '#ffd890', 0.8); // core
      for (let i = 0; i < 9; i++) glow.spawn(x + spread(0.6), 0.4 + R() * 0.5, z + spread(0.6), spread(0.9), 0.7 + R() * 1.0, spread(0.9), 0.4 + R() * 0.35, (1.4 + R() * 1.0) * S, (2.4 + R() * 0.9) * S, '#ffb347', '#d8330f', 0.5); // fireball
      for (let i = 0; i < many(26); i++) { const a = R() * 6.28, s = (0.6 + R() * 1.6) * S; glow.spawn(x + spread(0.4), 0.35 + R() * 0.4, z + spread(0.4), Math.cos(a) * s, 0.8 + R() * 1.8, Math.sin(a) * s, 0.45 + R() * 0.45, (0.9 + R() * 0.7) * S, 0.25, R() < 0.4 ? '#fff1b8' : '#ffa53a', '#c8301a', 0.9, 1.5, 2.5); }
      for (let i = 0; i < many(46); i++) { const a = R() * 6.28, s = (2 + R() * 4.5) * S; glow.spawn(x, 0.4, z, Math.cos(a) * s, 2 + R() * 3.5, Math.sin(a) * s, 0.5 + R() * 0.6, 0.14 + R() * 0.1, 0.04, '#fffbe0', '#ff7a2a', 1, 9, 1.2, 0.6); } // sparks
      for (let i = 0; i < many(FX.splinters); i++) { const a = R() * 6.28, s = (1.4 + R() * 3.4) * S, c = wood(); smoke.spawn(x, 0.4, z, Math.cos(a) * s, 2.5 + R() * 4, Math.sin(a) * s, 0.9 + R() * 0.8, 0.1 + R() * 0.09, 0.08, c, c, 1, 9.5, 0.5); } // wood and cork dots
      throwChunks(x, z, many(CK.big), 3.2 * S);
      for (let i = 0; i < many(14); i++) { const a = R() * 6.28, s = 2 + R() * 1.8; smoke.spawn(x + Math.cos(a) * 0.3, 0.12, z + Math.sin(a) * 0.3, Math.cos(a) * s, 0.05, Math.sin(a) * s, 0.7 + R() * 0.4, 0.4, 1.4 * S, '#8a6f54', '#cdbba4', 0.4, 0, 2.6); } // dust ring
      for (let i = 0; i < many(40); i++) smoke.spawn(x + spread(0.7), 0.5 + R() * 0.3, z + spread(0.7), spread(0.7), (1.6 + R() * 1.8) * FX.column, spread(0.7), 1.5 + R() * 1.5, (0.8 + R() * 0.5) * S, (2.4 + R() * 1.1) * S, '#2b2420', '#9a8d7d', 0.75, -0.4, 1.4); // smoke column
      wave(x, z, 2.8 * S, 0.5); wave(x, z, 1.6 * S, 0.3);
      for (let i = 0; i < FX.afterBlasts; i++) if (queue.length < 24) queue.push({ at: clock + (i + 1) * FX.afterGap + R() * 0.05, x: x + spread(1.1), z: z + spread(1.1), s: 1 - i * 0.15 });
    } else {
      glow.spawn(x, 0.4, z, 0, 0.3, 0, 0.14, 1.4 * S, 2 * S, '#ffffff', '#ffb347', 1);
      for (let i = 0; i < many(18); i++) { const a = R() * 6.28, s = (0.8 + R() * 2.2) * S; glow.spawn(x, 0.35, z, Math.cos(a) * s, 0.8 + R() * 1.6, Math.sin(a) * s, 0.25 + R() * 0.25, 0.26 + R() * 0.16, 0.05, '#fff2b0', '#ff6a1a', 1, 6, 2, 0.5); }
      for (let i = 0; i < many(8); i++) { const a = R() * 6.28, s = 1 + R() * 2, c = wood(); smoke.spawn(x, 0.3, z, Math.cos(a) * s, 1.5 + R() * 2, Math.sin(a) * s, 0.6 + R() * 0.4, 0.09 + R() * 0.07, 0.07, c, c, 1, 9.5, 0.5); }
      throwChunks(x, z, many(CK.small), 2 * S);
      for (let i = 0; i < many(11); i++) smoke.spawn(x + spread(0.4), 0.3, z + spread(0.4), spread(0.8), 0.6 + R() * 0.5, spread(0.8), 0.8 + R() * 0.5, 0.35, 1.3 * S, '#5a5048', '#cfc4b4', 0.6, -0.2, 1.8);
      wave(x, z, 1.3 * S, 0.35);
    }
  }
  /** A delayed re-ignition of a big explosion: a smaller fireball with sparks and a puff, no new shock wave. */
  const queue: { at: number; x: number; z: number; s: number }[] = [];
  function reignite(x: number, z: number, k: number) {
    const S = FX.explosion * k;
    glow.spawn(x, 0.4, z, 0, 0.6, 0, 0.1, 1.0 * S, 1.5 * S, '#fff6dc', '#ffc061', 0.8);
    glow.spawn(x, 0.45, z, 0, 0.9, 0, 0.3 + R() * 0.15, 1.0 * S, 1.7 * S, '#ffb347', '#d8330f', 0.6);
    for (let i = 0; i < many(12); i++) { const a = R() * 6.28, s = (1 + R() * 2.5) * S; glow.spawn(x, 0.4, z, Math.cos(a) * s, 1.5 + R() * 2.5, Math.sin(a) * s, 0.35 + R() * 0.3, 0.16 + R() * 0.1, 0.04, '#fffbe0', '#ff7a2a', 1, 9, 1.2); }
    for (let i = 0; i < 4; i++) smoke.spawn(x + spread(0.4), 0.5, z + spread(0.4), spread(0.6), 1.2 + R() * 1.2, spread(0.6), 1 + R() * 0.8, 0.5 * S, 1.8 * S, '#2b2420', '#8a7e70', 0.7, -0.35, 1.5);
    for (let i = 0; i < 4; i++) { const a = R() * 6.28, s = 1 + R() * 2.5, c = wood(); smoke.spawn(x, 0.4, z, Math.cos(a) * s, 2 + R() * 3, Math.sin(a) * s, 0.7 + R() * 0.5, 0.11, 0.09, c, c, 1, 9.5, 0.5); }
    throwChunks(x, z, 3, 2 * S);
  }
  function updateQueue() {
    for (let i = queue.length - 1; i >= 0; i--) {
      const q = queue[i];
      if (q.at > clock) continue;
      reignite(q.x, q.z, q.s);
      queue[i] = queue[queue.length - 1]; queue.pop();
    }
  }
  /** A shell bounces: a crisp white flash at the wall, a spray of fast twinkling sparks, a few slow embers and a puff. */
  function sparks(x: number, z: number) {
    const y = gun.height;
    glow.spawn(x, y, z, 0, 0, 0, 0.07, 1.5, 1.9, '#ffffff', '#fff3c0', 1);
    glow.spawn(x, y, z, 0, 0, 0, 0.14, 0.9, 1.5, '#fff0b0', '#ff9a2a', 0.9);
    for (let i = 0; i < many(30); i++) { const a = R() * 6.28, s = 2 + R() * 5.5; glow.spawn(x, y, z, Math.cos(a) * s, 0.5 + R() * 2.2, Math.sin(a) * s, 0.16 + R() * 0.26, 0.12 + R() * 0.08, 0.02, '#ffffff', '#ffb22a', 1, 7, 2.2, 0.8); }
    for (let i = 0; i < many(6); i++) { const a = R() * 6.28, s = 0.6 + R() * 1.2; glow.spawn(x, y, z, Math.cos(a) * s, 0.8 + R() * 1.2, Math.sin(a) * s, 0.4 + R() * 0.3, 0.09, 0.03, '#ffd27a', '#c8301a', 0.9, 3, 1.5, 0.7); }
    for (let i = 0; i < 3; i++) smoke.spawn(x + spread(0.15), y, z + spread(0.15), spread(0.4), 0.3, spread(0.4), 0.55, 0.2, 0.6, '#d8cfc2', '#f3eee6', 0.4, -0.1, 2);
  }
  function muzzle(x: number, z: number, a: number) {
    const ux = Math.cos(a), uz = Math.sin(a);
    const y = gun.height;
    glow.spawn(x, y, z, ux * 0.5, 0, uz * 0.5, 0.09, 0.75, 1.1, '#fffbe6', '#ffb347', 1);
    for (let i = 0; i < 6; i++) { const s = 1.4 + R() * 2; glow.spawn(x, y, z, (ux + spread(0.8)) * s, spread(0.6), (uz + spread(0.8)) * s, 0.12 + R() * 0.08, 0.2, 0.05, '#fff2b0', '#ff7a2a', 1, 0, 6); }
    for (let i = 0; i < 3; i++) smoke.spawn(x + ux * 0.1, y - 0.02, z + uz * 0.1, ux * 0.6 + spread(0.4), 0.35, uz * 0.6 + spread(0.4), 0.6 + R() * 0.3, 0.22, 0.75, '#cfc6b8', '#efe8dc', 0.55, -0.15, 2.4);
  }
  const seenBooms = new Map<string, number>();

  // ---------- camera: frame the arena (or a band of it) for any screen shape ----------
  let W = 1, H = 1, fitKey = '', baseDist = 30;
  const target = new THREE.Vector3(), el = (ARENA.cameraTilt * Math.PI) / 180, dir = new THREE.Vector3(0, Math.sin(el), Math.cos(el));
  const corners = (f: RenderOpts['focus']) => {
    // the whole diorama: base included, so its front face gives the scene depth
    const hw = f ? f.w / T / 2 : arena.halfW, hd = f ? (f.w / T) * (H / W) / 2 : arena.halfD;
    const cx = f ? SX(f.x) : 0, cz = f ? SZ(f.y) : 0;
    const out: THREE_NS.Vector3[] = [];
    for (const x of [cx - hw, cx + hw]) for (const z of [cz - hd, cz + hd]) for (const y of f ? [0] : [arena.bottom, arena.top]) out.push(new THREE.Vector3(x, y, z));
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
      const ok = out.every((p) => { const v = p.clone().project(camera); return Math.abs(v.x) < 0.975 && Math.abs(v.y) < 0.96; });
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
  size();

  // ---------- picking: screen → floor → arena pixels, clamped ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05), hit = new THREE.Vector3();
  const clampX = (x: number) => Math.max(4, Math.min(AW - 4, x)), clampY = (y: number) => Math.max(4, Math.min(AH - 4, y));
  function pick(clientX: number, clientY: number) {
    const r = cv.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(plane, hit)) return { x: AW / 2, y: AH / 2 };
    return { x: clampX((hit.x + COLS / 2) * T), y: clampY((hit.z + ROWS / 2) * T) };
  }
  function unitsPerPx() {
    // arena pixels covered by one screen pixel at the middle of the arena
    const a = new THREE.Vector3(-1, 0, 0).project(camera), b = new THREE.Vector3(1, 0, 0).project(camera);
    const px = Math.abs(b.x - a.x) * W / 2; // two tiles on screen
    return px > 0 ? (2 * T) / px : 1;
  }

  // ---------- one frame ----------
  let last = performance.now(), clock = 0, lastWorldT = -1;
  function render(w: World, o: RenderOpts = {}) {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
    last = now; clock += dt;
    size();
    fit(o.focus ?? null);
    // camera: still in the lobby (only a barely visible breath), shaking only while the world actually runs
    // (during the countdown, a pause or between missions the world stands still and so does its last shake)
    camera.position.copy(target).addScaledVector(dir, baseDist);
    if (o.idle) camera.position.x += Math.sin(clock * IDLE_BREATH.speed) * IDLE_BREATH.amount;
    const running = w.t !== lastWorldT;
    lastWorldT = w.t;
    if (w.shake > 0 && running) { const k = w.shake * 0.35; camera.position.x += spread(k); camera.position.y += spread(k); camera.position.z += spread(k); }
    camera.lookAt(target);

    buildGrid(w);
    // tanks
    const alive = new Set<number>();
    for (const t of w.tanks) {
      if (!t.alive) continue;
      alive.add(t.id);
      const p2 = t.id === o.p2Id;
      const kind = t.kind + (p2 ? '2' : '');
      let obj = tanks.get(t.id);
      if (obj && obj.kind !== kind) { dropTank(t.id); obj = undefined; }
      if (!obj) { obj = { model: kit.make(t.kind, p2), kind, alpha: 1 }; tanks.set(t.id, obj); scene.add(obj.model.root); }
      obj.model.root.position.set(SX(t.x), 0, SZ(t.y));
      obj.model.pose(t.body, t.turret, t.key / 3.2, dt); // key grows by 0.08 per arena pixel = 3.2 per tile
      // the phantom fades away; only its tread marks give it away
      const a = t.team === 'e' && SPEC[t.kind]?.stealth ? Math.max(0.03, t.seen * 0.92) : 1;
      if (a !== obj.alpha) { obj.model.setOpacity(a); obj.alpha = a; }
    }
    for (const id of [...tanks.keys()]) if (!alive.has(id)) dropTank(id);

    // shells: new ones flash at the muzzle, a turned-around velocity means a bounce
    const live = new Set<number>();
    for (const s of w.shells) {
      live.add(s.id);
      let o2 = shells.get(s.id);
      const x = SX(s.x), z = SZ(s.y);
      if (!o2) {
        o2 = { m: new THREE.Mesh(s.rocket ? rocketGeo : shellGeo, s.rocket ? rocketMat : shellMat), vx: s.vx, vy: s.vy, seen: 0, px: x, pz: z };
        o2.m.castShadow = true; scene.add(o2.m); shells.set(s.id, o2);
        muzzle(x, z, Math.atan2(s.vy, s.vx));
        tanks.get(s.owner)?.model.fire();
      } else if (Math.sign(o2.vx) !== Math.sign(s.vx) || Math.sign(o2.vy) !== Math.sign(s.vy)) sparks(x, z);
      o2.vx = s.vx; o2.vy = s.vy;
      o2.m.position.set(x, gun.height, z);
      o2.m.rotation.y = -Math.atan2(s.vy, s.vx);
      // trail: points every ~0.1 tile along the path since the last frame, so it is one connected streak: a small bright core
      // (the bloom lights it), a short glow in the team colour and a thin condensation ribbon that lingers (rockets: a hotter
      // flame core and a lot more smoke)
      const dx = x - o2.px, dz = z - o2.pz, steps = Math.min(8, Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.1)));
      glow.spawn(x, gun.height, z, 0, 0, 0, 0.07, FX.shellCore.size, FX.shellCore.size * 0.6, FX.shellCore.color, FX.shellCore.color, 1);
      for (let k = 1; k <= steps; k++) {
        const f = k / steps, tx = o2.px + dx * f, tz = o2.pz + dz * f;
        glow.spawn(tx, gun.height, tz, 0, 0, 0, (s.rocket ? 0.3 : 0.18) * FX.trail, s.rocket ? 0.3 : 0.17, 0.04, s.team === 'p' ? '#e4eeff' : '#fff0d8', s.team === 'p' ? '#3d7bff' : '#ff5a2a', 0.65);
        if (s.rocket) glow.spawn(tx, gun.height, tz, 0, 0, 0, 0.2 * FX.rocketCore, 0.3 * FX.rocketCore, 0.04, '#fff8d0', '#ff8a1c', 1); // fire core
        if (FX.trailSmoke && (s.rocket || k % 2 === 0)) smoke.spawn(tx + spread(0.03), gun.height, tz + spread(0.03), spread(0.1), 0.1, spread(0.1), (s.rocket ? 1.3 : 1.0) * FX.trail, s.rocket ? 0.14 : 0.07, s.rocket ? 0.6 : 0.3, s.rocket ? '#8c8277' : '#f1ede6', s.rocket ? '#e2dacd' : '#fbf8f2', s.rocket ? 0.55 : 0.32, -0.06, 1.2);
      }
      o2.px = x; o2.pz = z;
    }
    for (const [id, o2] of shells) if (!live.has(id)) { scene.remove(o2.m); shells.delete(id); }

    // mines with a blinking lamp, faster before they go off
    w.mines.forEach((m, i) => {
      const mo = mineObj(i);
      mo.g.visible = true;
      mo.g.position.set(SX(m.x), 0, SZ(m.y));
      const on = m.t > 7.5 ? Math.sin(m.t * 22) > 0 : Math.sin(m.t * 6) > 0.4;
      mo.lamp.emissiveIntensity = on ? 3 : 0.1;
    });
    for (let i = w.mines.length; i < mines.length; i++) mines[i].g.visible = false;

    // explosions: start the particles once per boom
    for (const b of w.booms) {
      if (b.t > 0.15) continue;
      const k = `${Math.round(b.x)}:${Math.round(b.y)}:${b.big ? 1 : 0}`;
      if (seenBooms.has(k)) continue;
      seenBooms.set(k, clock + 1);
      burst(SX(b.x), SZ(b.y), b.big);
    }
    for (const [k, until] of seenBooms) if (until < clock) seenBooms.delete(k);

    // tread prints fade into the wood
    if (spins.length && spins[spins.length - 1].t > w.t) { spins.length = 0; spinAt.clear(); } // a new world
    for (const t of w.tanks) {
      if (!t.alive) continue;
      const s0 = spinAt.get(t.id);
      if (!s0 || Math.hypot(t.x - s0.x, t.y - s0.y) > 6) spinAt.set(t.id, { x: t.x, y: t.y, a: t.body });
      else if (Math.abs(Math.atan2(Math.sin(t.body - s0.a), Math.cos(t.body - s0.a))) > 0.22) {
        spins.push({ x: t.x, y: t.y, a: t.body, t: w.t }); s0.a = t.body;
        if (spins.length > 420) spins.shift();
      }
    }
    let n = 0;
    for (const list of [w.tracks, spins]) for (const m of list) {
      const age = (w.t - m.t) / TRACKS.fade;
      if (age >= 1 || age < 0 || n > TRACK_MAX - 2) continue;
      const ux = Math.cos(m.a), uz = Math.sin(m.a), k = TRACKS.strength * (1 - age) ** 1.4;
      Q.setFromAxisAngle(UP, -m.a).multiply(flat);
      for (const side of [-1, 1]) {
        tracks.setMatrixAt(n, M.compose(V.set(SX(m.x) - uz * trackOff * side, 0.004, SZ(m.y) + ux * trackOff * side), Q, S1));
        tracks.setColorAt(n++, C.setRGB(k * TRACKS.tint[0], k * TRACKS.tint[1], k * TRACKS.tint[2]));
      }
    }
    tracks.count = n; tracks.instanceMatrix.needsUpdate = true; if (tracks.instanceColor) tracks.instanceColor.needsUpdate = true;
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

    // aim
    reticle.visible = aimLine.visible = !!o.aim;
    if (o.aim) {
      const ax = SX(o.aim.x), az = SZ(o.aim.y);
      reticle.position.set(ax, 0.03, az);
      reticle.rotation.y = clock * 0.6;
      if (o.aim.from) {
        const f = o.aim.from, bx = SX(f.x) + Math.cos(f.turret) * gun.muzzle, bz = SZ(f.y) + Math.sin(f.turret) * gun.muzzle;
        const p = aimGeo.getAttribute('position') as THREE_NS.BufferAttribute;
        p.setXYZ(0, bx, gun.height, bz); p.setXYZ(1, ax, 0.04, az); p.needsUpdate = true;
        aimGeo.computeBoundingSphere();
        aimLine.computeLineDistances();
      } else aimLine.visible = false;
    }

    updateQueue();
    glow.update(dt); smoke.update(dt); updateWaves(dt); updateChunks(dt);
    gainU.value = bloomOn ? POST.glowGain : 1;
    if (composer) composer.render(dt); else renderer.render(scene, camera);
  }

  function dispose() {
    ro.disconnect();
    for (const id of [...tanks.keys()]) dropTank(id);
    kit.dispose();
    for (const m of mines) m.lamp.dispose();
    disposables.forEach((d) => d.dispose());
    arena.dispose();
    passes.forEach((p) => p.dispose());
    composer?.dispose();
    chunkMesh.dispose();
    walls.dispose(); foams.dispose(); cutter.dispose(); shaftWall.dispose(); shaftGround.dispose(); holeRims.dispose(); tracks.dispose(); scorch.dispose(); scraps.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    cv.remove();
  }
  return { render, pick, unitsPerPx, dispose };
}

/** Pictures of every tank kind for the enemy list, rendered once with the same models and light. */
export async function tankPictures(kinds: Kind[], px = 128): Promise<Record<string, string>> {
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-9999px;top:0;width:${px * 2}px;height:${px * 2}px`;
  document.body.appendChild(host);
  const out: Record<string, string> = {};
  try {
    const view = await createView(host, { post: false });
    for (const k of kinds) {
      const letter = Object.entries(KIND_OF).find(([, v]) => v === k)?.[0] ?? 'b';
      const w = newWorld(0, [], [], Math.random, Array.from({ length: ROWS }, (_, y) => (y === 6 ? '.........' + letter + '..........' : '....................')));
      for (const t of w.tanks) { t.body = -0.45; t.turret = -0.85; t.seen = 1; }
      view.render(w, { focus: { x: 9.5 * T, y: 6.3 * T, w: T * 2.1 } });
      out[k] = (host.querySelector('canvas') as HTMLCanvasElement).toDataURL('image/png');
    }
    view.dispose();
  } catch { /* no WebGL: the list falls back to drawings */ }
  host.remove();
  return out;
}
