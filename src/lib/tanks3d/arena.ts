// The stage of the tank diorama: walnut studio table, wooden tray, frame of building blocks, play field, light and shadows.
// Built once per view. Everything visible here comes from theme.ts; the play field is exactly COLS × ROWS tiles at y = 0,
// so the game world (and aiming, which picks on that plane) lines up with it. Obstacles, tanks and effects live elsewhere.
import type * as THREE_NS from 'three';
import type { RoomEnvironment as RoomEnvClass } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { COLS, ROWS } from '../../games/tanks';
import { ARENA, FRAME, WOOD } from './theme';
import { floorBoards, maskByHoles, woodMaps } from './materials';

type THREE = typeof THREE_NS;
type RoundedBox = typeof import('three/examples/jsm/geometries/RoundedBoxGeometry.js').RoundedBoxGeometry;

export type Arena = {
  /** Half width/depth of everything that should fit on screen (tray included), and its lowest point. */
  halfW: number; halfD: number; bottom: number; top: number;
  /** Lowest point the camera fit must keep on screen (a little of the tray's depth, not its whole underside). */
  low: number;
  /** A mid tone of the play field. */
  floorMid: THREE_NS.Color;
  /** Called by the camera fit: the table fades into the background beyond the diorama. */
  setDistance(d: number): void;
  dispose(): void;
};

/** A block with a diagonally cut outer corner (towards +x, +z), bevelled all round, standing on y = 0. */
function cornerBlock(THREE: THREE, w: number, h: number, cut: number, b: number) {
  const a = w / 2 - b, c = cut - b * 0.4;
  // shape y runs towards -z (the rotation below turns it); the cut corner is at +x, +z
  const pts: [number, number][] = [[-a, a], [a, a], [a, -(a - c)], [a - c, -a], [-a, -a]];
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3 });
  g.rotateX(-Math.PI / 2); // shape plane → floor plane, extrusion → up
  g.translate(0, b, 0);
  return g;
}

export function buildArena(THREE: THREE, RoundedBoxGeometry: RoundedBox, RoomEnvironment: typeof RoomEnvClass, scene: THREE_NS.Scene, renderer: THREE_NS.WebGLRenderer, lite = false): Arena {
  const owned: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X) => (owned.push(x), x);
  const sz = ARENA.size, L = ARENA.light, F = FRAME;
  const std = (color: string, roughness: number, metalness = 0) => keep(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  const add = (geo: THREE_NS.BufferGeometry, mat: THREE_NS.Material, cast = true, receive = true) => {
    const m = new THREE.Mesh(keep(geo), mat); m.castShadow = cast; m.receiveShadow = receive; scene.add(m); return m;
  };
  const woodMat = (maps: ReturnType<typeof woodMaps>, normal: number) => {
    keep(maps.map); keep(maps.normal); keep(maps.rough);
    return keep(new THREE.MeshStandardMaterial({ color: 0xffffff, map: maps.map, normalMap: maps.normal, roughnessMap: maps.rough, normalScale: new THREE.Vector2(normal, normal), roughness: 1 }));
  };

  // ---------- renderer, environment and surroundings ----------
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // crisper edges than the soft variant
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = L.exposure;
  scene.background = new THREE.Color(ARENA.background);
  const fog = new THREE.Fog(ARENA.background, 30, 80);
  scene.fog = fog;
  { // a dim studio as image based light: soft reflections on lacquer and metal, gentle fill everywhere
    const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
    const envRT = keep(pmrem.fromScene(room, 0.04));
    scene.environment = envRT.texture;
    scene.environmentIntensity = L.envIntensity;
    room.dispose(); pmrem.dispose();
  }

  // ---------- sizes ----------
  const W = F.width, S = F.stepWidth;
  const frameW = COLS + 2 * (W + S), frameD = ROWS + 2 * (W + S);
  const trayW = frameW + 2 * sz.trayOverhang, trayD = frameD + 2 * sz.trayOverhang;
  const trayTop = -0.04, trayBottom = trayTop - sz.trayHeight;

  // ---------- the tray the arena stands on ----------
  // tray, field and slab below are masked by the hole cutters (see maskByHoles) so the shafts can be seen through them
  const trayMat = maskByHoles(THREE, woodMat(woodMaps(THREE, WOOD.tray, { size: 256, seed: 41, rings: 0.3, edge: 0.5 }), 0.8));
  const tray = add(new RoundedBoxGeometry(trayW, sz.trayHeight, trayD, 4, sz.trayBevel), trayMat);
  tray.position.y = trayTop - sz.trayHeight / 2;

  // ---------- the studio table: walnut grain, dark vignette, soft contact shadow under the tray ----------
  const T = ARENA.table, reach = T.vignetteTo;
  const tw = trayW + 2 * reach, td = trayD + 2 * reach;
  const tableMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, normalScale: new THREE.Vector2(0.7, 0.7) }));
  {
    const maps = woodMaps(THREE, { ...T, roughness: T.roughness }, { size: lite ? ARENA.lite.tableTexels : T.texels, seed: 3, rings: 0.45, tile: false });
    tableMat.map = keep(maps.map); tableMat.normalMap = keep(maps.normal); tableMat.roughnessMap = keep(maps.rough);
    tableMat.map.wrapS = tableMat.map.wrapT = THREE.ClampToEdgeWrapping;
  }
  const table = add(new THREE.PlaneGeometry(tw, td), tableMat, false, true);
  table.rotation.x = -Math.PI / 2;
  table.position.y = trayBottom - 0.005;
  { // vignette: background colour, transparent next to the tray and opaque `reach` tiles away (distance to the tray's outline)
    const N = 256, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const c = cv.getContext('2d')!, img = c.createImageData(N, N), bg = new THREE.Color(ARENA.background).convertLinearToSRGB();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = Math.max(0, Math.abs(((x + 0.5) / N - 0.5) * tw) - trayW / 2), dz = Math.max(0, Math.abs(((y + 0.5) / N - 0.5) * td) - trayD / 2);
      const t = Math.min(1, Math.max(0, (Math.hypot(dx, dz) - T.vignetteFrom) / (reach - T.vignetteFrom))), a = t * t * (3 - 2 * t);
      const j = (y * N + x) * 4;
      img.data[j] = bg.r * 255; img.data[j + 1] = bg.g * 255; img.data[j + 2] = bg.b * 255; img.data[j + 3] = a * 255;
    }
    c.putImageData(img, 0, 0);
    const tex = keep(new THREE.CanvasTexture(cv));
    tex.colorSpace = THREE.SRGBColorSpace;
    const vig = new THREE.Mesh(keep(new THREE.PlaneGeometry(tw, td)), keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false })));
    vig.rotation.x = -Math.PI / 2; vig.position.y = table.position.y + 0.004; vig.renderOrder = 2;
    scene.add(vig);
  }
  { // soft dark contact shadow (ambient occlusion) on the table all around the tray
    const sp = ARENA.contact.spread, pw = trayW + 2 * sp, pd = trayD + 2 * sp, N = 256, cs = document.createElement('canvas');
    cs.width = cs.height = N;
    const c = cs.getContext('2d')!, iw = (trayW / pw) * N, id = (trayD / pd) * N;
    c.shadowColor = `rgba(4,2,0,${ARENA.contact.strength})`; c.shadowBlur = N * 0.07; c.shadowOffsetX = N * 2;
    c.fillRect((N - iw) / 2 - N * 2, (N - id) / 2, iw, id); // drawn off canvas: only its blurred shadow lands inside
    const aoTex = keep(new THREE.CanvasTexture(cs));
    aoTex.colorSpace = THREE.SRGBColorSpace;
    const ao = new THREE.Mesh(keep(new THREE.PlaneGeometry(pw, pd)), keep(new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
    ao.rotation.x = -Math.PI / 2; ao.position.y = trayBottom + 0.004; ao.renderOrder = 1;
    scene.add(ao);
  }

  // ---------- play field: pale birch, barely visible joints ----------
  const { map, normal, rough } = floorBoards(THREE, COLS, ROWS, lite ? ARENA.lite.floorTexel : undefined);
  keep(map); keep(normal); keep(rough);
  const mat = keep(maskByHoles(THREE, new THREE.MeshStandardMaterial({ map, normalMap: normal, roughnessMap: rough, normalScale: new THREE.Vector2(WOOD.floorNormal, WOOD.floorNormal), roughness: 1 })));
  const floor = add(new THREE.PlaneGeometry(COLS, ROWS), mat, false, true);
  floor.rotation.x = -Math.PI / 2;
  { // the frame's inner shadow: the field's rim is darkened, so the field looks sunk into the box
    const k = 16, w = COLS * k, h = ROWS * k, rs = ARENA.rimShadow, cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const c = cv.getContext('2d')!, img = c.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.min(x + 0.5, y + 0.5, w - x - 0.5, h - y - 0.5) / k, a = Math.max(0, 1 - d / rs.width), j = (y * w + x) * 4;
      img.data[j] = 14; img.data[j + 1] = 7; img.data[j + 2] = 2; img.data[j + 3] = a * a * rs.strength * 255;
    }
    c.putImageData(img, 0, 0);
    const tex = keep(new THREE.CanvasTexture(cv));
    tex.colorSpace = THREE.SRGBColorSpace;
    const rim = new THREE.Mesh(keep(new THREE.PlaneGeometry(COLS, ROWS)), keep(maskByHoles(THREE, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }))));
    rim.rotation.x = -Math.PI / 2; rim.position.y = 0.003; rim.renderOrder = 1;
    scene.add(rim);
  }
  // a thin slab under the field so its edge never shows a gap against the frame
  const under = add(new THREE.BoxGeometry(COLS + 0.2, 0.06, ROWS + 0.2), maskByHoles(THREE, std(WOOD.floorDark, 0.9)), false, true);
  under.position.y = -0.031;

  // ---------- frame: chunky natural-wood blocks, 1-2 tiles long, in two rows (tall inner, low outer step) ----------
  {
    let seed = F.seed;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const base = new THREE.Color(WOOD.frame.light).lerp(new THREE.Color(WOOD.frame.dark), 0.4);
    const tones = F.tones.map((c) => new THREE.Color(c));
    const frameMat = woodMat(woodMaps(THREE, WOOD.frame, { size: 256, seed: 17, rings: 0.32, edge: WOOD.blockEdge }), 0.8);
    type Piece = { x: number; z: number; ry: number; sx: number; sy: number };
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3(), C = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
    const place = (geo: THREE_NS.BufferGeometry, pieces: Piece[]) => {
      if (!pieces.length) return;
      const im = keep(new THREE.InstancedMesh(keep(geo), frameMat, pieces.length));
      im.castShadow = im.receiveShadow = true;
      pieces.forEach((p, i) => {
        im.setMatrixAt(i, M.compose(V.set(p.x, trayTop, p.z), Q.setFromAxisAngle(UP, p.ry), Sc.set(p.sx, p.sy, 1)));
        const t = tones[Math.floor(rnd() * tones.length)]; // a tone per block, nudged a little so no two are alike
        im.setColorAt(i, C.setRGB(t.r / base.r, t.g / base.g, t.b / base.b).multiplyScalar(0.94 + rnd() * 0.12));
      });
      scene.add(im);
    };
    /** A side of the frame: pieces 1 or 2 tiles long (whole numbers summing up, stretched to fit `total`). Along x for north/south, z for east/west. */
    const side = (total: number, centre: number, alongX: boolean, sign: number, row: { len1: Piece[]; len2: Piece[] }) => {
      const n = Math.round(total), k = total / n;
      let pos = -total / 2;
      for (let left = n; left > 0;) {
        const len = left >= 2 && rnd() < 0.5 ? 2 : 1;
        left -= len;
        const c = pos + (len * k) / 2; pos += len * k;
        const p: Piece = alongX ? { x: c, z: sign * centre, ry: 0, sx: k, sy: 1 - rnd() * F.heightVar } : { x: sign * centre, z: c, ry: Math.PI / 2, sx: k, sy: 1 - rnd() * F.heightVar };
        (len === 1 ? row.len1 : row.len2).push(p);
      }
    };
    const makeRow = (width: number, height: number, innerW: number, innerD: number, centreX: number, centreZ: number, corners: Piece[]) => {
      const row = { len1: [] as Piece[], len2: [] as Piece[] };
      side(innerW, centreZ, true, -1, row); side(innerW, centreZ, true, 1, row);
      side(innerD, centreX, false, -1, row); side(innerD, centreX, false, 1, row);
      const box = (len: number) => new RoundedBoxGeometry(len - F.gap, height, width, 3, F.bevel).translate(0, height / 2, 0);
      place(box(1), row.len1); place(box(2), row.len2);
      place(cornerBlock(THREE, width, height, width * F.cornerCut, F.bevel), corners);
    };
    const corner = (x: number, z: number): Piece => ({ x, z, ry: x > 0 ? (z > 0 ? 0 : Math.PI / 2) : z > 0 ? -Math.PI / 2 : Math.PI, sx: 1, sy: 1 - rnd() * F.heightVar });
    const cr = (cx: number, cz: number) => [corner(cx, cz), corner(-cx, cz), corner(cx, -cz), corner(-cx, -cz)];
    // inner row hugs the field, the step surrounds it
    makeRow(W, F.height, COLS, ROWS, COLS / 2 + W / 2, ROWS / 2 + W / 2, cr(COLS / 2 + W / 2, ROWS / 2 + W / 2));
    makeRow(S, F.stepHeight, COLS + 2 * W, ROWS + 2 * W, COLS / 2 + W + S / 2, ROWS / 2 + W + S / 2, cr(COLS / 2 + W + S / 2, ROWS / 2 + W + S / 2));
  }

  // ---------- light ----------
  scene.add(new THREE.HemisphereLight(L.sky, L.ground, L.hemisphere));
  const key = new THREE.DirectionalLight(L.key, L.keyIntensity);
  key.position.set(...L.keyPosition);
  key.castShadow = true;
  const Sh = ARENA.shadow, sreach = Math.max(trayW, trayD) / 2 + 1.5;
  const ms = lite ? Sh.liteMapSize : Sh.mapSize;
  key.shadow.mapSize.set(ms, ms);
  key.shadow.radius = Sh.radius;
  Object.assign(key.shadow.camera, { left: -sreach, right: sreach, top: sreach, bottom: -sreach, near: 4, far: key.position.length() + sreach * 2 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = Sh.bias;
  key.shadow.normalBias = Sh.normalBias;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(L.fill, L.fillIntensity);
  fill.position.set(...L.fillPosition);
  const back = new THREE.DirectionalLight(L.back, L.backIntensity);
  back.position.set(...L.backPosition);
  scene.add(fill, back);

  const floorMid = new THREE.Color(WOOD.floorLight).lerp(new THREE.Color(WOOD.floorDark), 0.35);
  return {
    halfW: trayW / 2 - 0.02, halfD: trayD / 2 - 0.02, bottom: trayBottom, low: -0.7, top: F.height + 0.2, floorMid,
    setDistance(d: number) { fog.near = d * 1.25; fog.far = d * 2.8; },
    dispose() { owned.forEach((o) => o.dispose()); key.shadow.map?.dispose(); },
  };
}
