// The 3D toy tank: running gear, hull, turret and gun, painted per kind (theme.ts: TANK and TANK_PAINT).
// Built from shared geometry once per view; every tank gets its own materials (the phantom fades on its own).
//
//   root (position + body angle)
//   ├─ tracks left/right: rubber belt with rolling lugs, road wheels with spinning hubs, sprockets, fenders, skirts
//   ├─ hull: lower tub, upper hull with sloped glacis and bevelled edges, stripes, headlights, grille, exhausts
//   └─ turret (turns around the tank's own vertical axis, i.e. the root's centre)
//        ├─ ring, octagonal body with bevelled faces, top plate, hatch with handle, optic, antenna
//        ├─ mantlet
//        └─ gun (recoils along its own axis): sleeve, barrel, muzzle ring, dark bore
// Game angles turn x towards y (screen down = +z), so a model facing +X is turned by -angle around Y.
import type * as THREE_NS from 'three';
import { SPEC, type Kind } from '../../games/tanks';
import { TANK, TANK_PAINT, type TankPaint } from './theme';
import { maskByHoles } from './materials';

type THREE = typeof THREE_NS;
type RoundedBox = typeof import('three/examples/jsm/geometries/RoundedBoxGeometry.js').RoundedBoxGeometry;

export type TankModel = {
  root: THREE_NS.Group;
  /** Body and turret angle (game convention) and the distance rolled so far in tiles (turns tracks and wheels). */
  pose(body: number, turret: number, rolled: number, dt: number): void;
  /** The gun kicks back and settles. */
  fire(): void;
  /** 1 = solid; the phantom fades towards 0. */
  setOpacity(a: number): void;
  dispose(): void;
};

/** Where the gun's muzzle ends, measured from the tank's centre, and how high it is (scene units). */
export function gunGeometry() {
  return { muzzle: (TANK.turretRadius * 0.7 + TANK.barrelLength + 0.03) * TANK.scale, height: TANK.barrelHeight * TANK.scale };
}

export function tankKit(THREE: THREE, RoundedBoxGeometry: RoundedBox) {
  const owned: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X) => (owned.push(x), x);
  const K = TANK, R = K.turretRadius, xs = K.hullLength / 2, gz = K.trackGap / 2, top = K.hullTop;
  const axisX = (g: THREE_NS.BufferGeometry) => g.rotateZ(-Math.PI / 2); // cylinder along +X
  const axisZ = (g: THREE_NS.BufferGeometry) => g.rotateX(Math.PI / 2); // cylinder along Z (wheels)

  // ---------- shared geometry ----------
  const G = {
    belt: keep(new RoundedBoxGeometry(K.trackLength, K.trackHeight, K.trackWidth, 3, Math.min(K.trackHeight, K.trackWidth) * 0.45)),
    tire: keep(axisZ(new THREE.CylinderGeometry(K.wheelRadius, K.wheelRadius, 0.05, 18))),
    hub: keep(axisZ(new THREE.CylinderGeometry(K.wheelRadius * 0.62, K.wheelRadius * 0.62, 0.058, 6))),
    bolt: keep(axisZ(new THREE.CylinderGeometry(0.012, 0.012, 0.064, 6))),
    sprocket: keep(axisZ(new THREE.CylinderGeometry(K.wheelRadius * 1.25, K.wheelRadius * 1.25, 0.06, 10))),
    fender: keep(new RoundedBoxGeometry(K.trackLength * 0.97, 0.03, K.trackWidth + 0.04, 2, 0.012)),
    skirt: keep(new RoundedBoxGeometry(K.trackLength * 0.76, 0.085, 0.03, 2, 0.012)),
    tub: keep(new THREE.BoxGeometry(K.trackLength * 0.86, 0.14, K.trackGap - K.trackWidth + 0.02)),
    hull: keep(hullGeometry(THREE)),
    stripe: keep(new THREE.BoxGeometry(xs * 1.3, 0.028, 0.012)),
    slat: keep(new THREE.BoxGeometry(0.035, 0.016, K.hullWidth * 0.5)),
    lamp: keep(axisX(new THREE.CylinderGeometry(0.034, 0.038, 0.03, 14))),
    exhaust: keep(axisX(new THREE.CylinderGeometry(0.028, 0.028, 0.07, 10))),
    ring: keep(new THREE.CylinderGeometry(R * 0.9, R * 0.96, 0.05, 28)),
    // straight faceted sides with a chamfer all round the roof
    turret: keep(new THREE.LatheGeometry([[0, 0], [R, 0], [R * 0.97, K.turretHeight * 0.78], [R * 0.8, K.turretHeight], [0, K.turretHeight]].map(([x, y]) => new THREE.Vector2(x, y)), K.turretFaces, Math.PI / K.turretFaces)),
    plate: keep(new THREE.CylinderGeometry(R * 0.5, R * 0.56, 0.03, K.turretFaces)),
    hatch: keep(new THREE.CylinderGeometry(0.085, 0.092, 0.035, 20)),
    handle: keep(new RoundedBoxGeometry(0.075, 0.022, 0.022, 1, 0.008)),
    optic: keep(new RoundedBoxGeometry(0.085, 0.07, 0.075, 2, 0.015)),
    lens: keep(axisX(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 14))),
    mast: keep(new THREE.CylinderGeometry(0.007, 0.01, 0.34, 6)),
    tip: keep(new THREE.SphereGeometry(0.024, 12, 8)),
    mantlet: keep(new RoundedBoxGeometry(0.16, 0.15, 0.23, 2, 0.04)),
    sleeve: keep(axisX(new THREE.CylinderGeometry(K.barrelRadius * 1.4, K.barrelRadius * 1.4, 0.1, 18))),
    barrel: keep(axisX(new THREE.CylinderGeometry(K.barrelRadius, K.barrelRadius * 1.06, K.barrelLength, 18))),
    fatBarrel: keep(axisX(new THREE.CylinderGeometry(K.barrelRadius * 1.3, K.barrelRadius * 1.36, K.barrelLength * 0.85, 18))),
    longBarrel: keep(axisX(new THREE.CylinderGeometry(K.barrelRadius * 0.82, K.barrelRadius * 0.9, K.barrelLength * 1.18, 16))),
    muzzle: keep(axisX(new THREE.CylinderGeometry(K.barrelRadius * 1.32, K.barrelRadius * 1.32, 0.06, 18))),
    bore: keep(new THREE.CircleGeometry(K.barrelRadius * 0.62, 14)).rotateY(Math.PI / 2),
    // small detail: domed rivets (pointing +z) and thin panel lines
    rivet: keep(new THREE.SphereGeometry(0.016, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2)),
    panel: keep(new THREE.BoxGeometry(0.008, 0.1, 0.004)),
    // decorations
    star: keep(starGeometry(THREE)),
    torus: keep(new THREE.TorusGeometry(0.11, 0.016, 8, 32).rotateX(Math.PI / 2)),
    dot: keep(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 16)),
    patch: keep(new RoundedBoxGeometry(0.12, 0.012, 0.09, 1, 0.005)),
    beacon: keep(new THREE.CylinderGeometry(0.045, 0.05, 0.07, 14)),
    pod: keep(new RoundedBoxGeometry(0.2, 0.11, 0.1, 2, 0.025)),
    podHole: keep(new THREE.CircleGeometry(0.022, 10)).rotateY(Math.PI / 2),
    racing: keep(new THREE.BoxGeometry(xs * 1.6, 0.008, 0.05)),
    scope: keep(axisX(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 12))),
    flag: keep(new THREE.PlaneGeometry(0.16, 0.1)),
    crown: keep(new THREE.CylinderGeometry(0.07, 0.06, 0.05, 5, 1, true)),
    crownTip: keep(new THREE.ConeGeometry(0.018, 0.045, 6)),
    spike: keep(axisX(new THREE.ConeGeometry(0.03, 0.08, 8))),
  };
  // soft contact shadow under a tank: a blurred rounded rectangle that follows it (a decal on the floor)
  const shadowTex = keep(tex(THREE, 64, 64, (c) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, 64, 64);
    c.fillStyle = 'rgba(255,255,255,.13)'; // nested rectangles add up to a soft edge
    for (let i = 0; i < 14; i++) c.fillRect(8 + i * 1.7, 9 + i * 1.7, 48 - i * 3.4, 46 - i * 3.4);
  }, false));
  const shadowGeo = keep(new THREE.PlaneGeometry(K.shadow.length, K.shadow.width).rotateX(-Math.PI / 2));
  // rubber with lugs for the belts (each tank rolls its own copy)
  const treadTex = keep(tex(THREE, 64, 16, (c) => {
    c.fillStyle = '#26282f'; c.fillRect(0, 0, 64, 16);
    c.fillStyle = '#41444e'; for (let x = 0; x < 64; x += 8) c.fillRect(x, 0, 4, 16);
    c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(0, 0, 64, 3);
  }));
  treadTex.wrapS = THREE.RepeatWrapping; treadTex.repeat.set(3, 1);
  const hazardTex = keep(tex(THREE, 64, 16, (c) => {
    c.fillStyle = '#ffc81a'; c.fillRect(0, 0, 64, 16); c.fillStyle = '#22232a';
    for (let x = -16; x < 80; x += 16) { c.beginPath(); c.moveTo(x, 16); c.lineTo(x + 8, 16); c.lineTo(x + 16, 0); c.lineTo(x + 8, 0); c.fill(); }
  }));

  function make(kind: Kind, p2 = false): TankModel {
    const paint: TankPaint = TANK_PAINT[p2 ? 'player2' : kind] ?? TANK_PAINT.patrol;
    const mats: THREE_NS.Material[] = [];
    const mat = <M extends THREE_NS.Material>(m: M) => (mats.push(m), m);
    const P = K.paint;
    const plastic = (color: string, flat = false) => mat(new THREE.MeshPhysicalMaterial({ color, roughness: P.roughness, metalness: P.metalness, clearcoat: P.clearcoat, clearcoatRoughness: P.clearcoatRoughness, flatShading: flat }));
    const body = plastic(paint.body), bodyFacets = plastic(paint.body, true), shade = plastic(paint.shade), shadeFacets = plastic(paint.shade, true), trim = plastic(paint.trim);
    const rubber = mat(new THREE.MeshStandardMaterial({ color: K.rubber.color, roughness: K.rubber.roughness }));
    const barrelMat = mat(new THREE.MeshStandardMaterial({ color: K.barrel.color, roughness: K.barrel.roughness, metalness: K.barrel.metalness }));
    const steel = mat(new THREE.MeshStandardMaterial({ color: K.steel.color, roughness: K.steel.roughness, metalness: K.steel.metalness, flatShading: true }));
    const gun = mat(new THREE.MeshStandardMaterial({ color: K.gunMetal.color, roughness: K.gunMetal.roughness, metalness: K.gunMetal.metalness }));
    const dark = mat(new THREE.MeshBasicMaterial({ color: '#0b0c10' }));
    const lamp = mat(new THREE.MeshStandardMaterial({ color: K.light, emissive: K.light, emissiveIntensity: 0.55, roughness: 0.3 }));
    const lensColor = paint.deco === 'spikes' ? '#ff3355' : paint.deco === 'ghost' ? '#b79bff' : K.lens;
    const lens = mat(new THREE.MeshStandardMaterial({ color: lensColor, emissive: lensColor, emissiveIntensity: 0.8, roughness: 0.2 }));
    const tread = treadTex.clone(); tread.needsUpdate = true;
    const belt = mat(new THREE.MeshStandardMaterial({ map: tread, roughness: K.rubber.roughness }));
    const skirtMat = paint.deco === 'hazard' ? mat(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.45 })) : body;

    const root = new THREE.Group();
    root.scale.setScalar(K.scale);
    // contact shadow: multiplies the floor dark where the tank stands (alpha map = the blurred shape)
    const shadowMat = maskByHoles(THREE, new THREE.MeshBasicMaterial({ color: '#000', alphaMap: shadowTex, transparent: true, opacity: K.shadow.strength, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    const decal = new THREE.Mesh(shadowGeo, shadowMat);
    decal.position.y = 0.006; decal.renderOrder = 2;
    root.add(decal);
    const meshes: THREE_NS.Mesh[] = [];
    const add = (geo: THREE_NS.BufferGeometry, m: THREE_NS.Material, x: number, y: number, z: number, parent: THREE_NS.Object3D = root) => {
      const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); meshes.push(mesh); return mesh;
    };

    // ---------- running gear ----------
    const spinners: THREE_NS.Object3D[] = [];
    const th = K.trackHeight, tw = K.trackWidth;
    for (const side of [-1, 1]) {
      const z = side * gz, out = side * (gz + tw / 2 + 0.004);
      add(G.belt, belt, 0, th / 2 + 0.004, z);
      for (let i = 0; i < K.wheels; i++) {
        const x = -K.trackLength * 0.32 + (i * K.trackLength * 0.64) / Math.max(1, K.wheels - 1);
        const wheel = new THREE.Group(); wheel.position.set(x, K.wheelRadius + 0.03, out); root.add(wheel); spinners.push(wheel);
        add(G.tire, rubber, 0, 0, 0, wheel); add(G.hub, steel, 0, 0, side * 0.002, wheel); add(G.bolt, gun, K.wheelRadius * 0.32, 0, side * 0.004, wheel);
      }
      for (const end of [-1, 1]) {
        const s = new THREE.Group(); s.position.set(end * K.trackLength * 0.44, th * 0.56, out); root.add(s); spinners.push(s);
        add(G.sprocket, steel, 0, 0, 0, s); add(G.bolt, gun, K.wheelRadius * 0.5, 0, side * 0.004, s);
      }
      add(G.fender, shade, 0, th + 0.025, z);
      add(G.skirt, skirtMat, -0.02, th - 0.015, side * (gz + tw / 2 + 0.03));
    }

    // ---------- hull ----------
    add(G.tub, shade, 0, 0.17, 0);
    add(G.hull, body, 0, 0, 0);
    for (const side of [-1, 1]) {
      add(G.stripe, trim, -0.03, top - 0.05, side * (K.hullWidth / 2 + 0.004));
      add(G.lamp, lamp, xs * 0.79, K.trackHeight + 0.085, side * K.hullWidth * 0.32).rotation.z = 1.25; // flat on the glacis
      add(G.exhaust, gun, -xs - 0.015, 0.33, side * 0.15);
    }
    // rivets and panel lines on both hull sides
    for (const side of [-1, 1]) {
      const zf = side * (K.hullWidth / 2 + 0.002);
      for (const x of [-0.34, -0.22, -0.1, 0.02, 0.14]) { const r = add(G.rivet, steel, x, 0.29, zf); r.castShadow = false; if (side < 0) r.rotation.y = Math.PI; }
      for (const x of [-0.28, -0.16, -0.04, 0.08]) add(G.panel, shade, x, 0.325, zf).castShadow = false;
    }
    for (let i = 0; i < 3; i++) add(G.slat, shade, -xs * 0.62 + i * 0.065, top + 0.009, 0);

    // ---------- turret ----------
    const turret = new THREE.Group(); turret.position.y = top; root.add(turret);
    const H = K.turretHeight, topY = 0.045 + H;
    add(G.ring, gun, 0, 0.022, 0, turret);
    add(G.turret, bodyFacets, 0, 0.045, 0, turret);
    for (let k = 0; k < K.turretFaces; k++) { // rivets on the turret flats (not the gun side, a quarter turn = k 2)
      if (k === K.turretFaces / 4) continue;
      const a = (k * Math.PI * 2) / K.turretFaces, r = add(G.rivet, steel, Math.sin(a) * R * 0.9, 0.045 + H * 0.4, Math.cos(a) * R * 0.9, turret);
      r.rotation.y = a; r.castShadow = false;
    }
    add(G.plate, shadeFacets, 0, topY + 0.012, 0, turret).rotation.y = Math.PI / K.turretFaces;
    const hatch = add(G.hatch, trim, -0.1, topY + 0.03, 0.06, turret);
    add(G.handle, gun, 0, 0.026, 0, hatch);
    const optic = add(G.optic, gun, R * 0.42, topY + 0.045, -R * 0.52, turret);
    add(G.lens, lens, 0.045, 0.005, 0, optic);
    add(G.mast, gun, -R * 0.62, topY + 0.15, -R * 0.42, turret);
    add(G.tip, trim, -R * 0.62, topY + 0.33, -R * 0.42, turret);
    const gy = K.barrelHeight - top, start = R * 0.7; // the barrel starts inside the mantlet
    add(G.mantlet, shade, R * 0.92, gy, 0, turret);
    const gunGroup = new THREE.Group(); gunGroup.position.y = gy; turret.add(gunGroup);
    const rocket = !!SPEC[kind]?.rocket && kind !== 'sniper';
    const barrel = kind === 'sniper' ? G.longBarrel : rocket ? G.fatBarrel : G.barrel;
    const bl = kind === 'sniper' ? K.barrelLength * 1.18 : rocket ? K.barrelLength * 0.85 : K.barrelLength;
    add(G.sleeve, gun, R * 0.92 + 0.1, 0, 0, gunGroup);
    add(barrel, barrelMat, start + bl / 2, 0, 0, gunGroup);
    add(G.muzzle, gun, start + bl, 0, 0, gunGroup);
    add(G.bore, dark, start + bl + 0.031, 0, 0, gunGroup).castShadow = false;

    // ---------- decoration per kind ----------
    const d = paint.deco;
    if (d === 'star') add(G.star, trim, 0.1, topY + 0.03, -0.02, turret);
    if (d === 'target') { add(G.torus, trim, 0.06, topY + 0.03, 0, turret); add(G.dot, trim, 0.06, topY + 0.03, 0, turret); }
    if (d === 'patch') for (const [x, z] of [[-0.25, 0.22], [0.2, -0.24], [-0.05, -0.27]]) add(G.patch, shade, x, top + 0.008, z).rotation.y = x * 3;
    if (d === 'beacon') add(G.beacon, mat(new THREE.MeshStandardMaterial({ color: '#ffb020', emissive: '#ff9a00', emissiveIntensity: 0.9, roughness: 0.3 })), 0.08, topY + 0.06, 0.1, turret);
    if (d === 'pods') for (const side of [-1, 1]) {
      const pod = add(G.pod, shade, 0.02, gy + 0.02, side * (R + 0.06), turret);
      for (const [py, pz] of [[0.025, 0.025], [0.025, -0.025], [-0.025, 0.025], [-0.025, -0.025]]) add(G.podHole, dark, 0.101, py, pz, pod).castShadow = false;
    }
    if (d === 'stripes') for (const z of [-0.09, 0.09]) add(G.racing, trim, -0.01, top + 0.006, z);
    if (d === 'scope') { const s = add(G.scope, gun, 0.06, topY + 0.07, R * 0.5, turret); add(G.lens, lens, 0.13, 0, 0, s); }
    if (d === 'crown') {
      const gold = mat(new THREE.MeshStandardMaterial({ color: paint.trim, roughness: 0.28, metalness: 0.55, side: THREE.DoubleSide }));
      const crown = add(G.crown, gold, 0.09, topY + 0.04, -0.02, turret);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + Math.PI / 2; add(G.crownTip, gold, Math.cos(a) * 0.066, 0.045, Math.sin(a) * 0.066, crown); }
      const flag = add(G.flag, gold, -R * 0.62 - 0.08, topY + 0.28, -R * 0.42, turret);
      flag.castShadow = false;
    }
    if (d === 'ghost') for (const z of [-0.07, 0.07]) add(G.lens, lens, R * 0.86, gy + 0.06, z, turret);
    if (d === 'spikes') for (const side of [-1, 1]) {
      add(G.stripe, trim, -0.03, top - 0.09, side * (K.hullWidth / 2 + 0.006));
      for (const x of [-0.08, 0.08]) add(G.spike, gun, K.trackLength / 2 + 0.02, th * 0.75, side * gz + x * 0.5);
    }

    // ---------- moving ----------
    let kick = 0, lastRolled = 0;
    return {
      root,
      pose(bodyA, turretA, rolled, dt) {
        root.rotation.y = -bodyA;
        turret.rotation.y = -(turretA - bodyA);
        tread.offset.x = -((rolled * 3) / K.trackLength) % 1; // the tread texture repeats 3 times along the belt
        const turn = (rolled - lastRolled) / K.wheelRadius;
        lastRolled = rolled;
        if (turn) for (const s of spinners) s.rotation.z -= turn;
        kick = Math.max(0, kick - dt * 6);
        gunGroup.position.x = -K.recoil * (kick * kick * (3 - 2 * kick)); // smooth return
      },
      fire() { kick = 1; },
      setOpacity(a) {
        const see = a >= 0.999;
        for (const m of mats) {
          if (m.transparent === see) { m.transparent = !see; m.needsUpdate = true; } // three only swaps the opaque shader on needsUpdate
          m.opacity = a; m.depthWrite = see;
        }
        for (const m of meshes) m.castShadow = a > 0.5;
        shadowMat.opacity = K.shadow.strength * a;
      },
      dispose() { mats.forEach((m) => m.dispose()); shadowMat.dispose(); tread.dispose(); },
    };
  }
  return { make, dispose: () => owned.forEach((o) => o.dispose()) };
}

/** Upper hull seen from the side (sloped glacis in front, short slope at the back), extruded across with bevels. */
function hullGeometry(THREE: THREE) {
  const K = TANK, xs = K.hullLength / 2, top = K.hullTop, bev = 0.03, base = K.trackHeight + 0.01;
  const s = new THREE.Shape();
  s.moveTo(-xs + bev, base);
  s.lineTo(xs - 0.03 - bev, base);
  s.lineTo(xs - bev, base + 0.05);
  s.lineTo(xs * 0.42, top - bev);
  s.lineTo(-xs * 0.84, top - bev);
  s.lineTo(-xs + bev, top - 0.08);
  s.lineTo(-xs + bev, base);
  const depth = K.hullWidth - 2 * bev;
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 3 });
  g.translate(0, 0, -depth / 2);
  return g;
}
function starGeometry(THREE: THREE) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.035 : 0.085;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); // lie flat, pointing forward
  g.rotateY(-Math.PI / 2);
  return g;
}
function tex(THREE: THREE, w: number, h: number, paint: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  paint(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
