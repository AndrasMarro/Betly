// The 3D view of the tank game: a bright toy diorama on a table, drawn with three.js.
// It only READS the game world (games/tanks.ts) every frame; physics, AI and missions never depend on it.
// Arena pixels (800 × 560) map to scene units of one tile (40 px): x → X, y → Z, height is Y.
// Effects (muzzle flash, sparks, explosions, smoke, shell trails) come from what changes between two frames.
import type * as THREE_NS from 'three';
import { T, COLS, ROWS, AW, AH, SPEC, KIND_OF, newWorld, type World, type Kind } from '../games/tanks';
import { PAINT } from './tankDraw';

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
const FLOOR = '#e6d5b3', WALL = '#8ea2c6', RIM = '#f6f1e7', FOAM = '#f08a6e', TABLE = '#1e2740';

let lib: Promise<{ THREE: THREE; RoundedBoxGeometry: typeof import('three/examples/jsm/geometries/RoundedBoxGeometry.js').RoundedBoxGeometry }> | null = null;
const load = () => (lib ??= Promise.all([import('three'), import('three/examples/jsm/geometries/RoundedBoxGeometry.js')]).then(([THREE, rb]) => ({ THREE, RoundedBoxGeometry: rb.RoundedBoxGeometry })));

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
function matTexture(THREE: THREE) {
  const k = 48; // pixels per tile
  return canvasTex(THREE, COLS * k, ROWS * k, (c) => {
    c.fillStyle = FLOOR; c.fillRect(0, 0, COLS * k, ROWS * k);
    // fine woven grain of a play mat
    const img = c.getImageData(0, 0, COLS * k, ROWS * k), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 10 + (((i >> 2) % 3) - 1) * 2; d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.8; }
    c.putImageData(img, 0, 0);
    // printed tile grid, every 4th line a little stronger
    for (let x = 0; x <= COLS; x++) { c.fillStyle = x % 4 ? 'rgba(120,95,60,.13)' : 'rgba(120,95,60,.24)'; c.fillRect(x * k - 1, 0, 2, ROWS * k); }
    for (let y = 0; y <= ROWS; y++) { c.fillStyle = y % 4 ? 'rgba(120,95,60,.13)' : 'rgba(120,95,60,.24)'; c.fillRect(0, y * k - 1, COLS * k, 2); }
    for (let x = 0; x <= COLS; x += 4) for (let y = 0; y <= ROWS; y += 4) { c.fillStyle = 'rgba(120,95,60,.3)'; c.beginPath(); c.arc(x * k, y * k, 4, 0, 7); c.fill(); }
  });
}

export async function createView(host: HTMLElement): Promise<View3D> {
  const { THREE, RoundedBoxGeometry } = await load();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const cv = renderer.domElement;
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
  host.appendChild(cv);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(TABLE);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
  const disposables: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X) => (disposables.push(x), x);

  // ---------- light: soft sky fill plus one warm sun with soft shadows ----------
  scene.add(new THREE.HemisphereLight(0xfff8ee, 0x5c5244, 0.85));
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.1);
  sun.position.set(-7, 16, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 10, bottom: -10, near: 1, far: 40 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbcd2ff, 0.45);
  fill.position.set(8, 6, -6);
  scene.add(fill);

  // ---------- the table, the tray rim and the play mat ----------
  const tableMat = keep(new THREE.MeshStandardMaterial({ color: TABLE, roughness: 0.9 }));
  const table = new THREE.Mesh(keep(new THREE.PlaneGeometry(120, 120)), tableMat);
  table.rotation.x = -Math.PI / 2; table.position.y = -0.36; table.receiveShadow = true;
  scene.add(table);
  const matTex = keep(matTexture(THREE));
  const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(COLS, ROWS)), keep(new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.85 })));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(floor);
  const rimMat = keep(new THREE.MeshStandardMaterial({ color: RIM, roughness: 0.45 }));
  for (const [w, d, x, z] of [[COLS + 1.2, 0.6, 0, -ROWS / 2 - 0.3], [COLS + 1.2, 0.6, 0, ROWS / 2 + 0.3], [0.6, ROWS, -COLS / 2 - 0.3, 0], [0.6, ROWS, COLS / 2 + 0.3, 0]] as const) {
    const m = new THREE.Mesh(keep(new RoundedBoxGeometry(w, 0.75, d, 3, 0.14)), rimMat);
    m.position.set(x, 0.0, z); m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
  }

  // ---------- walls, foam blocks and holes: instanced, rebuilt when the grid changes ----------
  const wallGeo = keep(new RoundedBoxGeometry(0.98, 0.9, 0.98, 4, 0.13));
  const foamGeo = keep(new RoundedBoxGeometry(0.86, 0.62, 0.86, 3, 0.18));
  const foamTex = keep(canvasTex(THREE, 64, 64, (c) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, 64, 64);
    c.fillStyle = 'rgba(0,0,0,.16)'; for (let i = 0; i < 40; i++) { c.beginPath(); c.arc(Math.random() * 64, Math.random() * 64, 1 + Math.random() * 2.2, 0, 7); c.fill(); }
  }));
  const wallMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0 })); // the colour comes per block
  const foamMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, map: foamTex, roughness: 0.9 }));
  const walls = new THREE.InstancedMesh(wallGeo, wallMat, COLS * ROWS);
  const foams = new THREE.InstancedMesh(foamGeo, foamMat, COLS * ROWS);
  walls.castShadow = walls.receiveShadow = foams.castShadow = foams.receiveShadow = true;
  const holeGeo = keep(new THREE.CircleGeometry(0.4, 32)), rimGeo = keep(new THREE.TorusGeometry(0.42, 0.06, 10, 36));
  const holeTex = keep(canvasTex(THREE, 64, 64, (c) => { const g = c.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, '#050608'); g.addColorStop(0.75, '#1a1d24'); g.addColorStop(1, '#3a3a40'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }));
  const holes = new THREE.InstancedMesh(holeGeo, keep(new THREE.MeshBasicMaterial({ map: holeTex })), COLS * ROWS);
  const holeRims = new THREE.InstancedMesh(rimGeo, keep(new THREE.MeshStandardMaterial({ color: '#cbb894', roughness: 0.5 })), COLS * ROWS);
  holeRims.castShadow = true;
  scene.add(walls, foams, holes, holeRims);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), C = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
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
        walls.setColorAt(nw++, C.set(WALL).offsetHSL(0, 0, ((x * 7 + y * 13) % 5) * -0.015));
      } else if (c === 'c') {
        foams.setMatrixAt(nf, M.compose(V.set(px, 0.31, pz), Q.setFromAxisAngle(UP, ((x * 3 + y) % 4) * 0.04 - 0.06), S1));
        foams.setColorAt(nf++, C.set(FOAM).offsetHSL(((x + y) % 3) * 0.01, 0, 0));
      } else if (c === 'o') {
        holes.setMatrixAt(nh, M.compose(V.set(px, 0.006, pz), flat, S1));
        holeRims.setMatrixAt(nh++, M.compose(V.set(px, 0.015, pz), flat, S1));
      }
    }
    walls.count = nw; foams.count = nf; holes.count = holeRims.count = nh;
    for (const m of [walls, foams, holes, holeRims]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  // ---------- floor marks: tread marks, scorch marks, scraps ----------
  const trackGeoMark = keep(new THREE.PlaneGeometry(0.15, 0.09));
  const tracks = new THREE.InstancedMesh(trackGeoMark, keep(new THREE.MeshBasicMaterial({ color: 0xffffff })), 1800);
  tracks.count = 0;
  const floorC = new THREE.Color(FLOOR), markC = new THREE.Color('#9a8256');
  const scorchTex = keep(canvasTex(THREE, 64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(30,22,14,.75)'); g.addColorStop(0.6, 'rgba(30,22,14,.35)'); g.addColorStop(1, 'rgba(30,22,14,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }));
  const scorch = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false })), 80);
  scorch.count = 0; scorch.renderOrder = 1;
  Object.assign(scorch.material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const scraps = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 0.35, 0.7)), keep(new THREE.MeshStandardMaterial({ roughness: 0.6 })), 520);
  scraps.count = 0; scraps.castShadow = true;
  scene.add(tracks, scorch, scraps);
  const scrapColor = (k: string) => (k === 'crate' ? FOAM : PAINT[k as Kind]?.body ?? '#888');

  // ---------- tanks ----------
  const hullGeo = keep(new RoundedBoxGeometry(0.8, 0.24, 0.54, 3, 0.07));
  const deckGeo = keep(new RoundedBoxGeometry(0.62, 0.06, 0.4, 2, 0.03));
  const trackGeo = keep(new RoundedBoxGeometry(0.9, 0.2, 0.17, 3, 0.07));
  const turretGeo = keep(new THREE.CylinderGeometry(0.2, 0.24, 0.15, 28));
  const domeGeo = keep(new THREE.SphereGeometry(0.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2));
  const barrelGeo = keep(new THREE.CylinderGeometry(0.05, 0.055, 0.46, 14));
  const fatBarrelGeo = keep(new THREE.CylinderGeometry(0.075, 0.08, 0.44, 16));
  const muzzleGeo = keep(new THREE.CylinderGeometry(0.068, 0.068, 0.07, 14));
  const hatchGeo = keep(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 18));
  const stripeGeo = keep(new THREE.BoxGeometry(0.62, 0.012, 0.07));
  barrelGeo.rotateZ(-Math.PI / 2); fatBarrelGeo.rotateZ(-Math.PI / 2); muzzleGeo.rotateZ(-Math.PI / 2);
  barrelGeo.translate(0.36, 0, 0); fatBarrelGeo.translate(0.35, 0, 0); muzzleGeo.translate(0.58, 0, 0);
  const treadTex = keep(canvasTex(THREE, 64, 16, (c) => {
    c.fillStyle = '#2b2d33'; c.fillRect(0, 0, 64, 16);
    c.fillStyle = '#4a4d56'; for (let x = 0; x < 64; x += 8) c.fillRect(x, 0, 4, 16);
    c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(0, 0, 64, 3);
  }));
  treadTex.wrapS = THREE.RepeatWrapping; treadTex.repeat.set(3, 1);
  type TankObj = { g: THREE_NS.Group; turret: THREE_NS.Group; mats: THREE_NS.MeshStandardMaterial[]; treads: THREE_NS.Texture[]; kind: string; seen: boolean };
  const tanks = new Map<number, TankObj>();
  function makeTank(kind: Kind, p2: boolean): TankObj {
    const pt = PAINT[p2 ? 'player2' : kind];
    const std = (color: string, r = 0.5, m = 0.05) => new THREE.MeshStandardMaterial({ color, roughness: r, metalness: m });
    const body = std(pt.body, 0.42), dark = std(pt.dark, 0.55), trim = std(pt.trim, 0.4), steel = std('#3b3f47', 0.45, 0.35);
    const tread = treadTex.clone(); tread.needsUpdate = true;
    const treadMat = new THREE.MeshStandardMaterial({ map: tread, roughness: 0.8 });
    const g = new THREE.Group();
    const add = (geo: THREE_NS.BufferGeometry, mat: THREE_NS.Material, x: number, y: number, z: number, parent: THREE_NS.Object3D = g) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
    };
    add(trackGeo, treadMat, 0, 0.1, 0.32); add(trackGeo, treadMat, 0, 0.1, -0.32);
    add(hullGeo, body, 0, 0.24, 0);
    add(deckGeo, dark, -0.03, 0.38, 0);
    add(stripeGeo, trim, 0, 0.365, 0.21); add(stripeGeo, trim, 0, 0.365, -0.21);
    const turret = new THREE.Group(); turret.position.y = 0.41; g.add(turret);
    add(turretGeo, body, 0, 0.02, 0, turret);
    add(domeGeo, body, 0, 0.09, 0, turret);
    add(SPEC[kind]?.rocket ? fatBarrelGeo : barrelGeo, steel, 0, 0.06, 0, turret);
    add(muzzleGeo, dark, kind === 'sniper' ? 0.04 : 0, 0.06, 0, turret);
    add(hatchGeo, trim, -0.06, 0.29, 0, turret);
    return { g, turret, mats: [body, dark, trim, steel, treadMat], treads: [tread], kind: kind + (p2 ? '2' : ''), seen: true };
  }
  function dropTank(id: number) {
    const t = tanks.get(id);
    if (!t) return;
    scene.remove(t.g);
    t.mats.forEach((m) => m.dispose()); t.treads.forEach((x) => x.dispose());
    tanks.delete(id);
  }

  // ---------- shells, mines, flag ----------
  const shellGeo = keep(new THREE.CapsuleGeometry(0.075, 0.14, 4, 10)); shellGeo.rotateZ(Math.PI / 2);
  const rocketGeo = keep(new THREE.CapsuleGeometry(0.07, 0.24, 4, 10)); rocketGeo.rotateZ(Math.PI / 2);
  const shellMat = keep(new THREE.MeshStandardMaterial({ color: '#fff4c2', emissive: '#ffcf5a', emissiveIntensity: 1.4, roughness: 0.3 }));
  const rocketMat = keep(new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ff7a2a', emissiveIntensity: 0.9, roughness: 0.3 }));
  const shells = new Map<number, { m: THREE_NS.Mesh; vx: number; vy: number; seen: number }>();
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
  const scaleU = { value: 600 };
  function particles(n: number, additive: boolean) {
    const geo = keep(new THREE.BufferGeometry());
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = keep(new THREE.ShaderMaterial({
      uniforms: { map: { value: dotTex }, scale: scaleU },
      vertexShader: 'attribute float size; attribute float alpha; attribute vec3 color; varying float vA; varying vec3 vC; uniform float scale; void main(){ vA = alpha; vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D map;\nvarying float vA;\nvarying vec3 vC;\nvoid main() {\n  float a = texture2D(map, gl_PointCoord).a * vA;\n  if (a < 0.01) discard;\n  gl_FragColor = vec4(vC, a);\n  #include <colorspace_fragment>\n}',
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = additive ? 6 : 5;
    scene.add(pts);
    const vel = new Float32Array(n * 3), life = new Float32Array(n), max = new Float32Array(n), s0 = new Float32Array(n), s1 = new Float32Array(n), a0 = new Float32Array(n), grav = new Float32Array(n), drag = new Float32Array(n);
    const c0 = new Float32Array(n * 3), c1 = new Float32Array(n * 3);
    let head = 0;
    const tmp0 = new THREE.Color(), tmp1 = new THREE.Color();
    return {
      spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, lifeS: number, size0: number, size1: number, from: string, to: string, al = 1, g = 0, dr = 0) {
        const i = head; head = (head + 1) % n;
        pos.set([x, y, z], i * 3); vel.set([vx, vy, vz], i * 3);
        life[i] = max[i] = lifeS; s0[i] = size0; s1[i] = size1; a0[i] = al; grav[i] = g; drag[i] = dr;
        tmp0.set(from); tmp1.set(to);
        c0.set([tmp0.r, tmp0.g, tmp0.b], i * 3); c1.set([tmp1.r, tmp1.g, tmp1.b], i * 3);
      },
      update(dt: number) {
        for (let i = 0; i < n; i++) {
          if (life[i] <= 0) { if (alpha[i]) alpha[i] = 0; continue; }
          life[i] -= dt;
          const k = Math.max(0, 1 - life[i] / max[i]), f = Math.max(0, 1 - drag[i] * dt);
          vel[i * 3] *= f; vel[i * 3 + 2] *= f; vel[i * 3 + 1] = vel[i * 3 + 1] * f - grav[i] * dt;
          pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] = Math.max(0.02, pos[i * 3 + 1] + vel[i * 3 + 1] * dt); pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          size[i] = s0[i] + (s1[i] - s0[i]) * k;
          alpha[i] = a0[i] * (life[i] > 0 ? Math.min(1, (1 - k) * 1.6) : 0);
          for (let j = 0; j < 3; j++) col[i * 3 + j] = c0[i * 3 + j] + (c1[i * 3 + j] - c0[i * 3 + j]) * k;
        }
        for (const a of ['position', 'color', 'size', 'alpha']) geo.getAttribute(a).needsUpdate = true;
      },
    };
  }
  const glow = particles(900, true), smoke = particles(600, false);
  const R = Math.random, spread = (s: number) => (R() - 0.5) * s;
  function burst(x: number, z: number, big: boolean) {
    if (big) {
      glow.spawn(x, 0.4, z, 0, 0.5, 0, 0.22, 2.8, 4.2, '#fffbe6', '#ff9a3c', 1);
      for (let i = 0; i < 36; i++) { const a = R() * 6.28, s = 1 + R() * 3.4; glow.spawn(x, 0.3, z, Math.cos(a) * s, 1.2 + R() * 3, Math.sin(a) * s, 0.35 + R() * 0.45, 0.55 + R() * 0.5, 0.15, R() < 0.3 ? '#fff6c8' : '#ffb347', '#d9381e', 1, 4, 2.2); }
      for (let i = 0; i < 16; i++) smoke.spawn(x + spread(0.8), 0.3, z + spread(0.8), spread(1.4), 0.8 + R() * 0.9, spread(1.4), 1.2 + R() * 1.1, 0.6, 2.2 + R(), '#5a5048', '#b9ad9c', 0.75, -0.25, 1.6);
      for (let i = 0; i < 14; i++) { const a = R() * 6.28, s = 1.5 + R() * 3; smoke.spawn(x, 0.35, z, Math.cos(a) * s, 2 + R() * 2.5, Math.sin(a) * s, 0.8 + R() * 0.5, 0.22, 0.18, '#2a2a2e', '#4a4640', 1, 9, 0.6); }
    } else {
      for (let i = 0; i < 10; i++) { const a = R() * 6.28, s = 0.6 + R() * 1.6; glow.spawn(x, 0.25, z, Math.cos(a) * s, 0.6 + R() * 1.4, Math.sin(a) * s, 0.2 + R() * 0.2, 0.28, 0.06, '#fff2b0', '#ff7a2a', 1, 5, 2); }
      for (let i = 0; i < 4; i++) smoke.spawn(x + spread(0.2), 0.25, z + spread(0.2), spread(0.5), 0.5, spread(0.5), 0.7, 0.3, 0.9, '#8a8076', '#d6ccbc', 0.6, -0.2, 1.8);
    }
  }
  function sparks(x: number, z: number) {
    for (let i = 0; i < 9; i++) { const a = R() * 6.28, s = 1 + R() * 2.2; glow.spawn(x, 0.28, z, Math.cos(a) * s, 0.5 + R() * 1.2, Math.sin(a) * s, 0.16 + R() * 0.14, 0.22, 0.05, '#ffffff', '#ffd34d', 1, 4, 3); }
  }
  function muzzle(x: number, z: number, a: number) {
    const ux = Math.cos(a), uz = Math.sin(a);
    glow.spawn(x, 0.47, z, ux * 0.5, 0, uz * 0.5, 0.09, 0.75, 1.1, '#fffbe6', '#ffb347', 1);
    for (let i = 0; i < 6; i++) { const s = 1.4 + R() * 2; glow.spawn(x, 0.47, z, (ux + spread(0.8)) * s, spread(0.6), (uz + spread(0.8)) * s, 0.12 + R() * 0.08, 0.2, 0.05, '#fff2b0', '#ff7a2a', 1, 0, 6); }
    for (let i = 0; i < 3; i++) smoke.spawn(x + ux * 0.1, 0.45, z + uz * 0.1, ux * 0.6 + spread(0.4), 0.35, uz * 0.6 + spread(0.4), 0.6 + R() * 0.3, 0.22, 0.75, '#cfc6b8', '#efe8dc', 0.55, -0.15, 2.4);
  }
  const seenBooms = new Map<string, number>();

  // ---------- camera: frame the arena (or a band of it) for any screen shape ----------
  let W = 1, H = 1, fitKey = '', baseDist = 30;
  const target = new THREE.Vector3(), el = (58 * Math.PI) / 180, dir = new THREE.Vector3(0, Math.sin(el), Math.cos(el));
  const corners = (f: RenderOpts['focus']) => {
    const hw = f ? f.w / T / 2 : COLS / 2 + 0.7, hd = f ? (f.w / T) * (H / W) / 2 : ROWS / 2 + 0.7;
    const cx = f ? SX(f.x) : 0, cz = f ? SZ(f.y) : 0;
    const out: THREE_NS.Vector3[] = [];
    for (const x of [cx - hw, cx + hw]) for (const z of [cz - hd, cz + hd]) for (const y of [0, f ? 0 : 0.8]) out.push(new THREE.Vector3(x, y, z));
    return { out, cx, cz };
  };
  function fit(f: RenderOpts['focus']) {
    const key = `${W}x${H}:${f ? [Math.round(f.x), Math.round(f.y), f.w].join(',') : 'all'}`;
    if (key === fitKey) return;
    fitKey = key;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    const { out, cx, cz } = corners(f);
    target.set(cx, 0, cz + (f ? 0 : 0.35));
    // find the smallest distance at which every corner is on screen (with a little margin)
    let lo = 4, hi = 120;
    for (let i = 0; i < 28; i++) {
      const d = (lo + hi) / 2;
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target); camera.updateMatrixWorld();
      const ok = out.every((p) => { const v = p.clone().project(camera); return Math.abs(v.x) < 0.965 && Math.abs(v.y) < 0.95; });
      if (ok) hi = d; else lo = d;
    }
    baseDist = hi;
    camera.position.copy(target).addScaledVector(dir, baseDist);
    camera.lookAt(target);
    scaleU.value = (H * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }
  function size() {
    const w = Math.max(50, host.clientWidth), h = Math.max(50, host.clientHeight);
    if (w === W && h === H) return;
    W = w; H = h;
    renderer.setSize(W, H, false);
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
  let last = performance.now(), clock = 0;
  function render(w: World, o: RenderOpts = {}) {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
    last = now; clock += dt;
    size();
    fit(o.focus ?? null);
    // camera shake and a slow drift in the lobby
    camera.position.copy(target).addScaledVector(dir, baseDist);
    if (o.idle) camera.position.x += Math.sin(clock * 0.25) * 0.8;
    if (w.shake > 0) { const k = w.shake * 0.35; camera.position.x += spread(k); camera.position.y += spread(k); camera.position.z += spread(k); }
    camera.lookAt(target);

    buildGrid(w);
    // tanks
    const alive = new Set<number>();
    for (const t of w.tanks) {
      if (!t.alive) continue;
      alive.add(t.id);
      const p2 = t.id === o.p2Id;
      let obj = tanks.get(t.id);
      if (obj && obj.kind !== t.kind + (p2 ? '2' : '')) { dropTank(t.id); obj = undefined; }
      if (!obj) { obj = makeTank(t.kind, p2); tanks.set(t.id, obj); scene.add(obj.g); }
      obj.g.position.set(SX(t.x), 0, SZ(t.y));
      obj.g.scale.setScalar(1.12);
      obj.g.rotation.y = -t.body;
      obj.turret.rotation.y = -(t.turret - t.body);
      obj.treads[0].offset.x = -(t.key * 0.55) % 1;
      // the phantom fades away; only its tread marks give it away
      const a = t.team === 'e' && SPEC[t.kind]?.stealth ? Math.max(0.03, t.seen * 0.92) : 1;
      const stealthy = a < 0.999;
      if (stealthy || !obj.seen) for (const m of obj.mats) { m.transparent = stealthy; m.opacity = a; m.depthWrite = !stealthy; }
      obj.seen = !stealthy;
      obj.g.traverse((c) => { if ((c as THREE_NS.Mesh).isMesh) (c as THREE_NS.Mesh).castShadow = a > 0.5; });
    }
    for (const id of [...tanks.keys()]) if (!alive.has(id)) dropTank(id);

    // shells: new ones flash at the muzzle, a turned-around velocity means a bounce
    const live = new Set<number>();
    for (const s of w.shells) {
      live.add(s.id);
      let o2 = shells.get(s.id);
      const x = SX(s.x), z = SZ(s.y);
      if (!o2) {
        o2 = { m: new THREE.Mesh(s.rocket ? rocketGeo : shellGeo, s.rocket ? rocketMat : shellMat), vx: s.vx, vy: s.vy, seen: 0 };
        o2.m.castShadow = true; scene.add(o2.m); shells.set(s.id, o2);
        muzzle(x, z, Math.atan2(s.vy, s.vx));
      } else if (Math.sign(o2.vx) !== Math.sign(s.vx) || Math.sign(o2.vy) !== Math.sign(s.vy)) sparks(x, z);
      o2.vx = s.vx; o2.vy = s.vy;
      o2.m.position.set(x, 0.3, z);
      o2.m.rotation.y = -Math.atan2(s.vy, s.vx);
      // glowing trail
      glow.spawn(x, 0.3, z, 0, 0, 0, s.rocket ? 0.32 : 0.2, s.rocket ? 0.34 : 0.22, 0.04, s.team === 'p' ? '#cfe0ff' : '#ffd7b0', s.team === 'p' ? '#3d7bff' : '#ff5a2a', 0.9);
      if (s.rocket) smoke.spawn(x, 0.3, z, spread(0.2), 0.15, spread(0.2), 0.6, 0.12, 0.45, '#d8d0c4', '#f2ede4', 0.4, -0.1, 1);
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

    // tread marks fade into the mat over 14 s
    let n = 0;
    for (const m of w.tracks) {
      const age = (w.t - m.t) / 14;
      if (age >= 1 || n > 1796) continue;
      const ux = Math.cos(m.a), uz = Math.sin(m.a);
      for (const side of [-1, 1]) {
        Q.setFromAxisAngle(UP, -m.a).multiply(flat);
        tracks.setMatrixAt(n, M.compose(V.set(SX(m.x) - uz * 0.32 * side, 0.004, SZ(m.y) + ux * 0.32 * side), Q, S1));
        tracks.setColorAt(n++, C.copy(markC).lerp(floorC, 0.25 + age * 0.75));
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
        const f = o.aim.from, bx = SX(f.x) + Math.cos(f.turret) * 0.62, bz = SZ(f.y) + Math.sin(f.turret) * 0.62;
        const p = aimGeo.getAttribute('position') as THREE_NS.BufferAttribute;
        p.setXYZ(0, bx, 0.47, bz); p.setXYZ(1, ax, 0.04, az); p.needsUpdate = true;
        aimGeo.computeBoundingSphere();
        aimLine.computeLineDistances();
      } else aimLine.visible = false;
    }

    glow.update(dt); smoke.update(dt);
    renderer.render(scene, camera);
  }

  function dispose() {
    ro.disconnect();
    for (const id of [...tanks.keys()]) dropTank(id);
    for (const m of mines) m.lamp.dispose();
    disposables.forEach((d) => d.dispose());
    walls.dispose(); foams.dispose(); holes.dispose(); holeRims.dispose(); tracks.dispose(); scorch.dispose(); scraps.dispose();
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
    const view = await createView(host);
    for (const k of kinds) {
      const letter = Object.entries(KIND_OF).find(([, v]) => v === k)?.[0] ?? 'b';
      const w = newWorld(0, [], [], Math.random, Array.from({ length: ROWS }, (_, y) => (y === 6 ? '.........' + letter + '..........' : '....................')));
      for (const t of w.tanks) { t.body = -0.45; t.turret = -0.85; t.seen = 1; }
      view.render(w, { focus: { x: 9.5 * T, y: 6.5 * T, w: T * 1.8 } });
      out[k] = (host.querySelector('canvas') as HTMLCanvasElement).toDataURL('image/png');
    }
    view.dispose();
  } catch { /* no WebGL: the list falls back to drawings */ }
  host.remove();
  return out;
}
