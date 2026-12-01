// The stage of the tank diorama: walnut studio table, wooden tray, frame of building blocks, play field, light and shadows.
// Built once per view and again whenever the world's size changes (cols × rows tiles). Everything visible here comes from theme.ts; the play field is exactly cols × rows tiles at y = 0,
// so the game world (and aiming, which picks on that plane) lines up with it. Obstacles, tanks and effects live elsewhere.
import type * as THREE_NS from 'three';
import { COLS as NORMAL_COLS, ROWS as NORMAL_ROWS } from '../../games/tanks';
import { ARENA, FRAME, WOOD, PROPS } from './theme';
import { maskByHoles, woodMaps } from './materials';
import type { Assets, WoodSet } from './assets';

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
  /** Shadow quality (see QUALITY.levels): map size, soft filter, blur in texels, and whether the table props cast shadows (the shadow camera then reaches out to them, see ARENA.shadow.propMargin).
   *  Bias and normal bias follow the map size. Switching the filter recompiles the materials once. */
  setShadow(size: number, soft: boolean, radius: number, propShadows?: boolean): void;
  /** Whether the marble columns use their normal map (QualityLevel.stoneNormal). */
  setStone(normal: boolean): void;
  dispose(): void;
};

/** The frame pieces of blocks.glb are 0.72 deep and 1.05 high; the rows are scaled from that to FRAME.width/height and FRAME.stepWidth/stepHeight. */
const GLB_FRAME = { depth: 0.72, height: 1.05 };

type Merge = typeof import('three/examples/jsm/utils/BufferGeometryUtils.js').mergeGeometries;

export function buildArena(THREE: THREE, RoundedBoxGeometry: RoundedBox, mergeGeometries: Merge, assets: Assets, scene: THREE_NS.Scene, renderer: THREE_NS.WebGLRenderer, cols: number, rows: number, lite = false): Arena {
  const owned: { dispose(): void }[] = [], placed: THREE_NS.Object3D[] = [];
  const put = (...o: THREE_NS.Object3D[]) => { scene.add(...o); placed.push(...o); }; // everything we put in the scene goes again with dispose()
  const keep = <X extends { dispose(): void }>(x: X) => (owned.push(x), x);
  const sz = ARENA.size, L = ARENA.light, F = FRAME;
  const std = (color: string, roughness: number, metalness = 0) => keep(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  const add = (geo: THREE_NS.BufferGeometry, mat: THREE_NS.Material, cast = true, receive = true) => {
    const m = new THREE.Mesh(keep(geo), mat); m.castShadow = cast; m.receiveShadow = receive; put(m); return m;
  };
  // the textures in `assets` are shared by all views: only the material is ours
  const woodMat = (maps: WoodSet, normal: number, color: THREE_NS.ColorRepresentation = 0xffffff) =>
    keep(new THREE.MeshStandardMaterial({ color, map: maps.map, normalMap: maps.normal, roughnessMap: maps.rough, normalScale: new THREE.Vector2(normal, normal), roughness: 1 }));

  // ---------- renderer, environment and surroundings ----------
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = ARENA.shadow.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = L.exposure;
  scene.background = new THREE.Color(ARENA.background);
  const fog = new THREE.Fog(ARENA.background, 30, 80);
  scene.fog = fog;
  { // a photo studio as image based light: soft reflections on lacquer and metal, gentle fill everywhere
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = keep(pmrem.fromEquirectangular(assets.hdr)).texture;
    scene.environmentIntensity = L.envIntensity;
    pmrem.dispose();
  }

  // ---------- sizes ----------
  const W = F.width, S = F.stepWidth;
  const frameW = cols + 2 * (W + S), frameD = rows + 2 * (W + S);
  const trayW = frameW + 2 * sz.trayOverhang, trayD = frameD + 2 * sz.trayOverhang;
  const trayTop = -0.04, trayBottom = trayTop - sz.trayHeight;

  // ---------- the tray the arena stands on ----------
  // tray, field and slab below are masked by the hole cutters (see maskByHoles) so the shafts can be seen through them
  // maple, cloned so it can repeat on its own (the clones share the image); darker by tint
  const trayMaps = Object.fromEntries(Object.entries(assets.wood.maple).map(([k, t]) => {
    const c = keep(t.clone());
    c.repeat.set(trayW / WOOD.trayTile, sz.trayHeight / WOOD.trayTile);
    c.needsUpdate = true; // a clone is not uploaded until told so
    return [k, c];
  })) as WoodSet;
  const trayMat = maskByHoles(THREE, woodMat(trayMaps, 0.8, WOOD.trayTint));
  const tray = add(new RoundedBoxGeometry(trayW, sz.trayHeight, trayD, 4, sz.trayBevel), trayMat);
  tray.position.y = trayTop - sz.trayHeight / 2;

  // ---------- the studio table: walnut grain, dark vignette, soft contact shadow under the tray ----------
  const T = ARENA.table, reach = T.vignetteTo;
  const tw = trayW + 2 * reach, td = trayD + 2 * reach;
  const tableMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, normalScale: new THREE.Vector2(T.relief, T.relief) }));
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
    put(vig);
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
    put(ao);
  }

  // ---------- play field: laminate planks, about one tile wide ----------
  const fl = Object.fromEntries(Object.entries(assets.wood.floor).map(([k, t]) => { // clones: the repeat depends on the size, and views of other sizes share the loaded images
    const c = keep(t.clone());
    c.repeat.set(cols / WOOD.floorPlanks, rows / WOOD.floorPlanks);
    c.needsUpdate = true;
    return [k, c];
  })) as WoodSet;
  const mat = maskByHoles(THREE, woodMat(fl, WOOD.floorNormal));
  const floor = add(new THREE.PlaneGeometry(cols, rows), mat, false, true);
  floor.rotation.x = -Math.PI / 2;
  { // the frame's inner shadow: the field's rim is darkened, so the field looks sunk into the box
    const k = 16, w = cols * k, h = rows * k, rs = ARENA.rimShadow, cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const c = cv.getContext('2d')!, img = c.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.min(x + 0.5, y + 0.5, w - x - 0.5, h - y - 0.5) / k, a = Math.max(0, 1 - d / rs.width), j = (y * w + x) * 4;
      img.data[j] = 14; img.data[j + 1] = 7; img.data[j + 2] = 2; img.data[j + 3] = a * a * rs.strength * 255;
    }
    c.putImageData(img, 0, 0);
    const tex = keep(new THREE.CanvasTexture(cv));
    tex.colorSpace = THREE.SRGBColorSpace;
    const rim = new THREE.Mesh(keep(new THREE.PlaneGeometry(cols, rows)), keep(maskByHoles(THREE, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }))));
    rim.rotation.x = -Math.PI / 2; rim.position.y = 0.003; rim.renderOrder = 1;
    put(rim);
  }
  // a thin slab under the field so its edge never shows a gap against the frame
  const under = add(new THREE.BoxGeometry(cols + 0.2, 0.06, rows + 0.2), maskByHoles(THREE, std(WOOD.floorDark, 0.9)), false, true);
  under.position.y = -0.042; // its top 0.012 below the field: closer and the two fight over the depth at the far side of the field (seen at the min level)

  // ---------- frame: chunky natural-wood blocks, 1-2 tiles long, in two rows (tall inner, low outer step) ----------
  {
    let seed = F.seed;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const tones = F.tones.map((c) => new THREE.Color(c));
    const frameMat = woodMat(assets.wood.maple, 0.8);
    frameMat.vertexColors = true; // the baked wear and occlusion of the GLB multiplies the maple and the tone of each block
    type Piece = { x: number; z: number; ry: number; sx: number; sy: number };
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3(), C = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
    /** `hs`, `ds`: the row's height and depth as a share of the GLB piece. The geometry is shared (assets.ts), only the instances are ours. */
    const place = (geo: THREE_NS.BufferGeometry, pieces: Piece[], hs: number, ds: number) => {
      if (!pieces.length) return;
      const im = keep(new THREE.InstancedMesh(geo, frameMat, pieces.length));
      im.castShadow = im.receiveShadow = true;
      pieces.forEach((p, i) => {
        im.setMatrixAt(i, M.compose(V.set(p.x, trayTop, p.z), Q.setFromAxisAngle(UP, p.ry), Sc.set(p.sx, p.sy * hs, ds)));
        const t = tones[Math.floor(rnd() * tones.length)]; // a tone per block, nudged a little so no two are alike
        im.setColorAt(i, C.copy(t).multiplyScalar(0.94 + rnd() * 0.12));
      });
      put(im);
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
      const hs = height / GLB_FRAME.height, ds = width / GLB_FRAME.depth;
      place(assets.blocks.frame.one, row.len1, hs, ds); place(assets.blocks.frame.two, row.len2, hs, ds);
      place(assets.blocks.frame.corner, corners.map((c) => ({ ...c, sx: ds })), hs, ds); // (the corner is as wide as it is deep)
    };
    const corner = (x: number, z: number): Piece => ({ x, z, ry: x > 0 ? (z > 0 ? 0 : Math.PI / 2) : z > 0 ? -Math.PI / 2 : Math.PI, sx: 1, sy: 1 - rnd() * F.heightVar });
    const cr = (cx: number, cz: number) => [corner(cx, cz), corner(-cx, cz), corner(cx, -cz), corner(-cx, -cz)];
    // inner row hugs the field, the step surrounds it
    makeRow(W, F.height, cols, rows, cols / 2 + W / 2, rows / 2 + W / 2, cr(cols / 2 + W / 2, rows / 2 + W / 2));
    makeRow(S, F.stepHeight, cols + 2 * W, rows + 2 * W, cols / 2 + W + S / 2, rows / 2 + W + S / 2, cr(cols / 2 + W + S / 2, rows / 2 + W + S / 2));
  }

  // ---------- table props (theme.ts: PROPS): marble columns, pencils, a mug, a top ... on the table around the tray, baked into one merged mesh per material class (4 draw calls); none in the light previews ----------
  const propMeshes: THREE_NS.Mesh[] = [];
  let marbleMat: THREE_NS.MeshStandardMaterial | null = null;
  if (PROPS.enabled && !lite) {
    const P = PROPS, tableY = table.position.y, classes: Record<string, THREE_NS.BufferGeometry[]> = { marble: [], steel: [], lacquer: [], matt: [] };
    const kx = frameW / (NORMAL_COLS + 2 * (W + S)), kz = frameD / (NORMAL_ROWS + 2 * (W + S)); // the items are placed for the normal arena: along a side they spread with the tray's length
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), box = new THREE.Box3();
    const hash = (i: number, k: number) => (Math.imul(i + 1, 2654435761) ^ Math.imul(k + 1, 40503)) >>> 0, rnd = (i: number, k: number) => (hash(i, k) % 10000) / 10000; // fixed: item number and a salt
    P.items.forEach((it, i) => {
      const parts = assets.props[it.name];
      if (!parts) return;
      const edge = it.side === 'n' || it.side === 's' ? trayD / 2 : trayW / 2, sign = it.side === 'n' || it.side === 'w' ? -1 : 1, alongX = it.side === 'n' || it.side === 's';
      const at = it.at * P.spread * (alongX ? kx : kz), gap = it.gap + P.push, yaw = (it.yaw * Math.PI) / 180, shade = 1 + (rnd(i, 1) - 0.5) * 2 * P.shade, off = rnd(i, 2) * 8;
      const place = (d: number) => M.compose(alongX ? V.set(at, tableY, sign * (edge + d)) : V.set(sign * (edge + d), tableY, at), Q.setFromAxisAngle(UP, yaw), Sc.setScalar(it.s));
      const baked = parts.map((pt) => {
        const g = pt.geo.clone(), cls = P.byName[pt.mat.name] ?? (pt.mat.metalness > P.classes.metal ? 'steel' : pt.mat.roughness < P.classes.gloss ? 'lacquer' : 'matt');
        const col = g.getAttribute('color');
        if (cls === 'marble') { // UVs from the GLB (1 per tile, seamless around the shaft): scaled by the texture's repeat below, every column starts elsewhere in the picture
          const uv = g.getAttribute('uv');
          for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getX(v) + off, uv.getY(v) + off * 0.37);
        }
        for (let v = 0; v < col.count; v++) col.setXYZ(v, col.getX(v) * shade, col.getY(v) * shade, col.getZ(v) * shade); // (the paint is in the GLB's colours)
        return { g, cls };
      });
      // keep clear of the tray: if the baked parts reach closer than `clearance` to its edge (a long pencil turned towards it), the item moves out
      place(gap); box.makeEmpty();
      for (const b of baked) { b.g.computeBoundingBox(); box.union(b.g.boundingBox!.clone().applyMatrix4(M)); }
      const near = alongX ? (sign < 0 ? -box.max.z : box.min.z) : sign < 0 ? -box.max.x : box.min.x; // distance of the nearest point from the middle of the field, along the side's axis
      place(Math.max(gap, gap + edge + P.clearance - near));
      for (const b of baked) classes[b.cls].push(b.g.applyMatrix4(M));
    });
    const mm = P.marble, ms = assets.marble, rep = mm.around / mm.circ; // texels square: the same repeat along the shaft
    for (const t of [ms.map, ms.normal, ms.rough]) t.repeat.set(rep, rep);
    marbleMat = keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(mm.tint).multiplyScalar(mm.gain), map: ms.map, roughnessMap: ms.rough, roughness: mm.rough, shadowSide: THREE.FrontSide }));
    marbleMat.normalMap = ms.normal; marbleMat.normalScale.set(mm.normal, mm.normal);
    const mats: Record<string, THREE_NS.MeshStandardMaterial> = {
      marble: marbleMat,
      steel: std('#ffffff', P.classes.steel.rough, P.classes.steel.metalness), lacquer: std('#ffffff', P.classes.lacquer.rough, P.classes.lacquer.metalness), matt: std('#ffffff', P.classes.matt.rough, P.classes.matt.metalness),
    };
    for (const k in classes) {
      if (!classes[k].length) continue;
      const merged = mergeGeometries(classes[k], false);
      classes[k].forEach((g) => g.dispose());
      if (!merged) continue;
      mats[k].vertexColors = true;
      const m = new THREE.Mesh(keep(merged), mats[k]);
      m.castShadow = m.receiveShadow = true; propMeshes.push(m); put(m);
    }
  }

  // ---------- light ----------
  put(new THREE.HemisphereLight(L.sky, L.ground, L.hemisphere));
  const key = new THREE.DirectionalLight(L.key, L.keyIntensity);
  key.position.set(...L.keyPosition);
  key.castShadow = true;
  const Sh = ARENA.shadow;
  const ms = lite ? Sh.liteMapSize : Sh.mapSize;
  key.shadow.mapSize.set(ms, ms);
  key.shadow.radius = Sh.radius;
  const setBias = (size: number) => { const k = Sh.mapSize / size; key.shadow.bias = Sh.bias * k; key.shadow.normalBias = Sh.normalBias * k; }; // a texel of a smaller map covers more: the offsets grow with it
  /** Fit the shadow camera to the arena: the box (tray + `margin` of table, from the table up to the highest caster) projected into the light's view, nothing wasted. */
  const fitShadow = (margin: number) => {
    const cam = key.shadow.camera, hx = trayW / 2 + margin, hz = trayD / 2 + margin, P = new THREE.Vector3();
    cam.position.copy(key.position); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      P.set(i & 1 ? hx : -hx, i & 2 ? Sh.reach : trayBottom, i & 4 ? hz : -hz).applyMatrix4(cam.matrixWorldInverse);
      x0 = Math.min(x0, P.x); x1 = Math.max(x1, P.x); y0 = Math.min(y0, P.y); y1 = Math.max(y1, P.y); z0 = Math.min(z0, P.z); z1 = Math.max(z1, P.z);
    }
    Object.assign(cam, { left: x0, right: x1, bottom: y0, top: y1, near: Math.max(0.1, -z1 - 0.5), far: -z0 + 0.5 });
    cam.updateProjectionMatrix();
  };
  let propCast = propMeshes.length > 0; // (the quality level decides, see setShadow)
  fitShadow(propCast ? Sh.propMargin : Sh.margin);
  setBias(ms);
  put(key, key.target);
  const fill = new THREE.DirectionalLight(L.fill, L.fillIntensity);
  fill.position.set(...L.fillPosition);
  const back = new THREE.DirectionalLight(L.back, L.backIntensity);
  back.position.set(...L.backPosition);
  put(fill, back);

  const floorMid = new THREE.Color(WOOD.floorMid);
  return {
    halfW: trayW / 2 - 0.02, halfD: trayD / 2 - 0.02, bottom: trayBottom, low: -0.7, top: F.height + 0.2, floorMid,
    setDistance(d: number) { fog.near = d * 1.25; fog.far = d * 2.8; },
    setShadow(size, soft, radius, propShadows = true) {
      const sh = key.shadow;
      if (propMeshes.length && propShadows !== propCast) { propCast = propShadows; for (const m of propMeshes) m.castShadow = propCast; fitShadow(propCast ? Sh.propMargin : Sh.margin); }
      if (sh.mapSize.x !== size) { sh.mapSize.set(size, size); sh.map?.dispose(); sh.map = null; } // (three builds the new map on the next frame)
      sh.radius = radius; setBias(size);
      const type = soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
      if (renderer.shadowMap.type !== type) { // the filter is compiled into every shader that receives shadows
        renderer.shadowMap.type = type;
        scene.traverse((o) => { const m = (o as THREE_NS.Mesh).material as THREE_NS.Material | THREE_NS.Material[] | undefined; if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true; });
      }
    },
    setStone(normal) {
      if (!marbleMat || !!marbleMat.normalMap === normal) return;
      marbleMat.normalMap = normal ? assets.marble.normal : null; marbleMat.needsUpdate = true; // (the shader gains or loses the normal map code)
    },
    dispose() { for (const o of placed) scene.remove(o); owned.forEach((o) => o.dispose()); key.shadow.map?.dispose(); },
  };
}
