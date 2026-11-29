// The stage of the tank diorama: games table, base, rim, play mat, light and shadows. Built once per view.
// Everything visible here comes from theme.ts; the play mat is exactly COLS × ROWS tiles at y = 0, so the game
// world (and aiming, which picks on that plane) lines up with it. Obstacles, tanks and effects live elsewhere.
import type * as THREE_NS from 'three';
import { COLS, ROWS } from '../../games/tanks';
import { ARENA, WOOD } from './theme';
import { floorBoards, maskByHoles } from './materials';

type THREE = typeof THREE_NS;
type RoundedBox = typeof import('three/examples/jsm/geometries/RoundedBoxGeometry.js').RoundedBoxGeometry;

export type Arena = {
  /** Half width/depth of everything that should fit on screen (base included), and its lowest point. */
  halfW: number; halfD: number; bottom: number; top: number;
  /** A mid tone of the play mat (tread marks fade into it). */
  floorMid: THREE_NS.Color;
  /** Called by the camera fit: the table fades into the background beyond the diorama. */
  setDistance(d: number): void;
  dispose(): void;
};

/** A flat ring with rounded outer corners and a rectangular hole, extruded with bevels: rim and skirting line. */
function ring(THREE: THREE, outW: number, outD: number, inW: number, inD: number, r: number, depth: number, bevel: number) {
  const s = new THREE.Shape();
  const x0 = -outW / 2, z0 = -outD / 2, x1 = outW / 2, z1 = outD / 2;
  s.moveTo(x0 + r, z0); s.lineTo(x1 - r, z0); s.quadraticCurveTo(x1, z0, x1, z0 + r); s.lineTo(x1, z1 - r); s.quadraticCurveTo(x1, z1, x1 - r, z1);
  s.lineTo(x0 + r, z1); s.quadraticCurveTo(x0, z1, x0, z1 - r); s.lineTo(x0, z0 + r); s.quadraticCurveTo(x0, z0, x0 + r, z0);
  const h = new THREE.Path();
  h.moveTo(-inW / 2, -inD / 2); h.lineTo(-inW / 2, inD / 2); h.lineTo(inW / 2, inD / 2); h.lineTo(inW / 2, -inD / 2); h.lineTo(-inW / 2, -inD / 2);
  s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 10 });
  g.rotateX(-Math.PI / 2); // shape plane → floor plane, extrusion → up
  return g;
}

export function buildArena(THREE: THREE, RoundedBoxGeometry: RoundedBox, scene: THREE_NS.Scene, renderer: THREE_NS.WebGLRenderer): Arena {
  const owned: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X) => (owned.push(x), x);
  const sz = ARENA.size, L = ARENA.light;
  const std = (color: string, roughness: number, metalness = 0) => keep(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  const add = (geo: THREE_NS.BufferGeometry, mat: THREE_NS.Material, cast = true, receive = true) => {
    const m = new THREE.Mesh(keep(geo), mat); m.castShadow = cast; m.receiveShadow = receive; scene.add(m); return m;
  };

  // ---------- renderer and surroundings ----------
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; // keeps toy colours saturated (ACES washes them out)
  renderer.toneMappingExposure = L.exposure;
  scene.background = new THREE.Color(ARENA.background);
  const fog = new THREE.Fog(ARENA.background, 30, 80);
  scene.fog = fog;

  // ---------- the base the arena stands on ----------
  const outerW = COLS + 2 * sz.rimWidth, outerD = ROWS + 2 * sz.rimWidth;
  const baseW = outerW + 2 * sz.plinthOverhang, baseD = outerD + 2 * sz.plinthOverhang;
  const baseTop = -0.04, baseBottom = baseTop - sz.plinthHeight;
  // plinth, mat and slab below are masked by the hole cutters (see maskByHoles) so the shafts can be seen through them
  const plinth = add(new RoundedBoxGeometry(baseW, sz.plinthHeight, baseD, 4, 0.16), maskByHoles(THREE, std(ARENA.plinth, 0.6)));
  plinth.position.y = baseTop - sz.plinthHeight / 2;
  // an accent band low on the base
  const band = add(new RoundedBoxGeometry(baseW + 0.1, 0.16, baseD + 0.1, 3, 0.07), std(ARENA.accent, ARENA.accentRoughness, ARENA.accentMetal));
  band.position.y = baseBottom + 0.3;
  // a foot a little wider than the base, so it stands on the table instead of floating on it
  const foot = add(new RoundedBoxGeometry(baseW + 0.3, 0.14, baseD + 0.3, 3, 0.06), std(ARENA.plinth, 0.7));
  foot.position.y = baseBottom + 0.07;

  // ---------- the games table with a soft pool of light under the diorama ----------
  const pool = document.createElement('canvas');
  pool.width = pool.height = 512;
  {
    const c = pool.getContext('2d')!, g = c.createRadialGradient(256, 256, 0, 256, 256, 256);
    g.addColorStop(0, ARENA.tablePool); g.addColorStop(0.35, ARENA.table); g.addColorStop(1, ARENA.background);
    c.fillStyle = g; c.fillRect(0, 0, 512, 512);
  }
  const poolTex = keep(new THREE.CanvasTexture(pool));
  poolTex.colorSpace = THREE.SRGBColorSpace;
  // soft dark contact shadow (ambient occlusion) on the table all around the base
  {
    const sp = ARENA.contact.spread, pw = baseW + 2 * sp, pd = baseD + 2 * sp, N = 256, cs = document.createElement('canvas');
    cs.width = cs.height = N;
    const c = cs.getContext('2d')!, iw = (baseW / pw) * N, id = (baseD / pd) * N;
    c.shadowColor = `rgba(8,3,0,${ARENA.contact.strength})`; c.shadowBlur = N * 0.07; c.shadowOffsetX = N * 2;
    c.fillRect((N - iw) / 2 - N * 2, (N - id) / 2, iw, id); // drawn off canvas: only its blurred shadow lands inside
    const aoTex = keep(new THREE.CanvasTexture(cs));
    aoTex.colorSpace = THREE.SRGBColorSpace;
    const ao = new THREE.Mesh(keep(new THREE.PlaneGeometry(pw, pd)), keep(new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
    ao.rotation.x = -Math.PI / 2; ao.position.y = baseBottom + 0.004; ao.renderOrder = 1;
    scene.add(ao);
  }
  const table = add(new THREE.PlaneGeometry(130, 130), keep(new THREE.MeshStandardMaterial({ map: poolTex, roughness: 0.95 })), false, true);
  table.rotation.x = -Math.PI / 2;
  table.position.y = baseBottom - 0.005;

  // ---------- play mat ----------
  const { map, normal, rough } = floorBoards(THREE, COLS, ROWS);
  keep(map); keep(normal); keep(rough);
  const mat = keep(maskByHoles(THREE, new THREE.MeshStandardMaterial({ map, normalMap: normal, roughnessMap: rough, normalScale: new THREE.Vector2(WOOD.floorNormal, WOOD.floorNormal), roughness: 1 })));
  const floor = add(new THREE.PlaneGeometry(COLS, ROWS), mat, false, true);
  floor.rotation.x = -Math.PI / 2;
  // a thin slab under the mat so its edge never shows a gap against the rim
  const under = add(new THREE.BoxGeometry(COLS + 0.2, 0.06, ROWS + 0.2), maskByHoles(THREE, std(WOOD.floorDark, 0.9)), false, true);
  under.position.y = -0.031;

  // ---------- rim: one bevelled frame, flush with the mat on the inside ----------
  // ExtrudeGeometry grows the outline by the bevel and shrinks the hole by it, so both are pre-compensated
  const ch = sz.chamfer;
  const rim = add(ring(THREE, outerW - 2 * ch, outerD - 2 * ch, COLS + 2 * ch, ROWS + 2 * ch, 0.32, sz.rimHeight - 2 * ch, ch), keep(new THREE.MeshStandardMaterial({ color: ARENA.rim, roughness: ARENA.rimRoughness })));
  rim.position.y = ch - 0.06; // its bottom sits just inside the base
  // cream skirting line where the mat meets the rim
  const lip = add(ring(THREE, COLS + 0.06, ROWS + 0.06, COLS - 0.14, ROWS - 0.14, 0.02, 0.05, 0.02), std(ARENA.lip, 0.5), false, true);
  lip.position.y = 0.02;
  // corner posts: a column, a chamfered cap and a ring, as separate pieces so every edge stays crisp
  const r = sz.cornerRadius, ph = sz.rimHeight + 0.1;
  const column = keep(new THREE.CylinderGeometry(r, r, ph, 40));
  const cap = keep(new THREE.CylinderGeometry(r * 0.62, r, 0.12, 40));
  const knob = keep(new THREE.SphereGeometry(r * 0.38, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2));
  const collar = keep(new THREE.TorusGeometry(r * 1.02, 0.035, 10, 40));
  collar.rotateX(Math.PI / 2);
  const postMat = std(ARENA.accent, ARENA.accentRoughness, ARENA.accentMetal), collarMat = std(ARENA.lip, 0.5);
  for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(sx * (COLS / 2 + sz.rimWidth / 2), -0.06, sz2 * (ROWS / 2 + sz.rimWidth / 2));
    const parts: [THREE_NS.BufferGeometry, THREE_NS.Material, number][] = [[column, postMat, ph / 2], [cap, postMat, ph + 0.06], [knob, postMat, ph + 0.12], [collar, collarMat, ph - 0.015]];
    for (const [geo, m, y] of parts) { const mesh = new THREE.Mesh(geo, m); mesh.position.y = y; mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); }
    scene.add(g);
  }

  // ---------- light ----------
  scene.add(new THREE.HemisphereLight(L.sky, L.ground, L.hemisphere));
  const key = new THREE.DirectionalLight(L.key, L.keyIntensity);
  key.position.set(...L.keyPosition);
  key.castShadow = true;
  const S = ARENA.shadow, reach = Math.max(baseW, baseD) / 2 + 1.5;
  key.shadow.mapSize.set(S.mapSize, S.mapSize);
  Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 4, far: key.position.length() + reach * 2 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = S.bias;
  key.shadow.normalBias = S.normalBias;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(L.fill, L.fillIntensity);
  fill.position.set(...L.fillPosition);
  const back = new THREE.DirectionalLight(L.back, L.backIntensity);
  back.position.set(...L.backPosition);
  scene.add(fill, back);

  const floorMid = new THREE.Color(WOOD.floorLight).lerp(new THREE.Color(WOOD.floorDark), 0.35);
  return {
    halfW: baseW / 2 + 0.15, halfD: baseD / 2 + 0.15, bottom: baseBottom, top: sz.rimHeight + 0.25, floorMid,
    setDistance(d: number) { fog.near = d * 1.25; fog.far = d * 2.8; },
    dispose() { owned.forEach((o) => o.dispose()); key.shadow.map?.dispose(); },
  };
}
