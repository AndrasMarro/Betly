// The 3D toy tank: running gear, hull, turret and gun, painted per kind (theme.ts: TANK and TANK_PAINT).
// Built from shared geometry once per view; tanks of the same paint share their materials (only the phantom, which fades, and the
// tread belts, whose texture rolls, are per tank).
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
import { SPEC, TANK_R, BOSS_R, SCOUT_R, radiusOf, type Kind } from '../../games/tanks';
import { TANK, TANK_PAINT, BOSS, SCOUT, FLARE, WOUND, DOZER, type TankPaint } from './theme';
import { maskByHoles } from './materials';

type THREE = typeof THREE_NS;
type RoundedBox = typeof import('three/examples/jsm/geometries/RoundedBoxGeometry.js').RoundedBoxGeometry;

export type TankModel = {
  root: THREE_NS.Group;
  /** Body and turret angle (game convention) and the distance rolled so far in tiles (turns tracks and wheels). */
  pose(body: number, turret: number, rolled: number, dt: number): void;
  /** The gun kicks back and settles. */
  fire(): void;
  /** A hit: the whole model flashes white and fades back (only for tanks that own their materials: the boss). */
  hit(): void;
  /** Boss armour: show n of max plates (instant = no animation). (hx, hz) = world direction of the hit: the plate facing it goes. True when a plate came or went;
   *  `lastPlate` then holds where it was (world position, outward direction). Models without plates ignore this. */
  armor(n: number, max: number, instant: boolean, hx: number, hz: number): boolean;
  lastPlate: { x: number; y: number; z: number; nx: number; nz: number };
  /** A heavy shot: the muzzle rings of the boss glow and cool down again. */
  heat(): void;
  /** Boss flare lamp: 0 = dark, 1 = lit (ready); more than 1 = flaring up. The plough's work lights and lens: 0 = off (stunned), 1 = on. Other models ignore it. */
  lamp(k: number): void;
  /** The shield shimmer flares up for a moment (the boss fired its flare). Models without a shield ignore it. */
  pulse(): void;
  /** Battle damage on a tank with more than one hit point: a scorch on the turret and deck and a torn flap of plating (built on first use, shared geometry). */
  wound(on: boolean): void;
  /** Height (scene units) of the gun: where the shells fly (lower on the flat scout). */
  gunY: number;
  /** 1 = solid; the phantom fades towards 0. */
  setOpacity(a: number): void;
  dispose(): void;
};

/** Size of a model against an ordinary tank: the boss and the scout by the game's hit circles, the dozer by its own (and DOZER.scale). */
export const kindSize = (kind: string) => (kind === 'boss' ? BOSS_R / TANK_R : kind === 'scout' ? SCOUT_R / TANK_R : kind === 'dozer' ? (radiusOf({ kind: 'dozer' }) / TANK_R) * DOZER.scale : 1);

/** Where the gun's muzzle ends, measured from the tank's centre, and how high it is (scene units). */
export function gunGeometry() {
  return { muzzle: (TANK.turretRadius * 0.7 + TANK.barrelLength + 0.03) * TANK.scale, height: TANK.barrelHeight * TANK.scale };
}

/** `lite`: the light preview (pictures, guide films): the boss gets its plates but no shield shimmer. */
export function tankKit(THREE: THREE, RoundedBoxGeometry: RoundedBox, mergeGeometries: typeof import('three/examples/jsm/utils/BufferGeometryUtils.js').mergeGeometries, lite = false) {
  const owned: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X) => (owned.push(x), x);
  const K = TANK, R = K.turretRadius, xs = K.hullLength / 2, gz = K.trackGap / 2, top = K.hullTop;
  const axisX = (g: THREE_NS.BufferGeometry) => g.rotateZ(-Math.PI / 2); // cylinder along +X
  const axisZ = (g: THREE_NS.BufferGeometry) => g.rotateX(Math.PI / 2); // cylinder along Z (wheels)
  const M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), V3 = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), AZ = new THREE.Vector3(0, 0, 1); // scratch for the wheel update

  // ---------- shared geometry ----------
  const G = {
    belt: keep(new RoundedBoxGeometry(K.trackLength, K.trackHeight, K.trackWidth, 3, Math.min(K.trackHeight, K.trackWidth) * 0.45)),
    beltSlim: keep(new RoundedBoxGeometry(K.trackLength, K.trackHeight, K.trackWidth * SCOUT.belt, 3, K.trackWidth * SCOUT.belt * 0.45)), // the scout's narrow belts
    tire: keep(axisZ(new THREE.CylinderGeometry(K.wheelRadius, K.wheelRadius, 0.05, 18))),
    hub: keep(axisZ(new THREE.CylinderGeometry(K.wheelRadius * 0.62, K.wheelRadius * 0.62, 0.058, 6))),
    bolt: keep(axisZ(new THREE.CylinderGeometry(0.012, 0.012, 0.064, 6))),
    sprocket: keep(axisZ(new THREE.CylinderGeometry(K.wheelRadius * 1.25, K.wheelRadius * 1.25, 0.06, 10))),
    fender: keep(new RoundedBoxGeometry(K.trackLength * 0.97, 0.03, K.trackWidth + 0.04, 2, 0.012)),
    fenderSlim: keep(new RoundedBoxGeometry(K.trackLength * 0.97, 0.03, K.trackWidth * SCOUT.belt + 0.04, 2, 0.012)),
    skirt: keep(new RoundedBoxGeometry(K.trackLength * 0.76, 0.085, 0.03, 2, 0.012)),
    tub: keep(new THREE.BoxGeometry(K.trackLength * 0.86, 0.14, K.trackGap - K.trackWidth + 0.02)),
    hull: keep(hullGeometry(THREE, K.hullLength, K.hullWidth, K.hullTop)),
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
    thinBarrel: keep(axisX(new THREE.CylinderGeometry(K.barrelRadius * SCOUT.barrel, K.barrelRadius * SCOUT.barrel * 1.06, K.barrelLength, 14))),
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
    // the boss: armour plates, bumpers, and a short thick gun with a fume extractor and a muzzle brake
    bossSkirt: keep(new RoundedBoxGeometry(K.trackLength * 0.62, 0.17, 0.045, 2, 0.015)),
    bossDeck: keep(new RoundedBoxGeometry(0.26, 0.04, 0.15, 2, 0.015)),
    bossBumper: keep(new RoundedBoxGeometry(0.05, 0.1, K.hullWidth * 0.94, 2, 0.015)),
    bossCheek: keep(new RoundedBoxGeometry(0.2, 0.2, 0.09, 2, 0.03)),
    bossBustle: keep(new RoundedBoxGeometry(0.2, 0.19, 0.4, 2, 0.04)),
    bossMantlet: keep(new RoundedBoxGeometry(0.18, 0.21, 0.36, 2, 0.04)),
    bossBarrel: keep(axisX(new THREE.CylinderGeometry(K.barrelRadius * 1.65, K.barrelRadius * 1.75, 0.3, 20))),
    bossExtractor: keep(axisX(new THREE.CylinderGeometry(K.barrelRadius * 2.2, K.barrelRadius * 2.2, 0.07, 20))),
    bossMuzzle: keep(axisX(new THREE.CylinderGeometry(K.barrelRadius * 2.25, K.barrelRadius * 2.25, 0.1, 20))),
    bossBore: keep(new THREE.CircleGeometry(K.barrelRadius * 1.2, 16)).rotateY(Math.PI / 2),
    // the boss's armour plates (bevelled slabs) and the shield dome (a unit sphere, stretched over the hull)
    armorFront: keep(new RoundedBoxGeometry(0.3, 0.035, 0.36, 3, 0.012)),
    armorSide: keep(new RoundedBoxGeometry(0.5, 0.19, 0.035, 3, 0.012)),
    dome: keep(new THREE.SphereGeometry(1, 32, 18)),
    // the boss's flare lamp (a small glass dome on a ring) and the battle damage of a tank that lost hit points (scorch patch, torn flap)
    flareLamp: keep(new THREE.SphereGeometry(0.036, 12, 8)),
    lampBase: keep(new THREE.CylinderGeometry(0.048, 0.056, 0.02, 14)),
    scorch: keep(new THREE.PlaneGeometry(...WOUND.scorch.size).rotateX(-Math.PI / 2)),
    flap: keep(new RoundedBoxGeometry(...WOUND.flap.size, 1, WOUND.flap.size[1] * 0.35)),
  };
  // soot patch (alpha = a ragged dark blotch) and the plating of the torn flap: made once, when the first damaged tank needs them
  let woundMats: { scorch: THREE_NS.MeshBasicMaterial; flap: THREE_NS.MeshStandardMaterial } | null = null;
  const woundKit = () => woundMats ??= {
    scorch: keep(new THREE.MeshBasicMaterial({
      color: WOUND.scorch.color, transparent: true, opacity: WOUND.scorch.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      alphaMap: keep(tex(THREE, 64, 48, (c) => {
        c.fillStyle = '#000'; c.fillRect(0, 0, 64, 48);
        const g = c.createRadialGradient(32, 24, 0, 32, 24, 30); g.addColorStop(0, '#fff'); g.addColorStop(0.55, 'rgba(255,255,255,.6)'); g.addColorStop(1, '#000');
        c.fillStyle = g; c.fillRect(0, 0, 64, 48);
        let sd = 5; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < 14; i++) { const x = 8 + rnd() * 48, y = 6 + rnd() * 36, r = 3 + rnd() * 6, h = c.createRadialGradient(x, y, 0, x, y, r); h.addColorStop(0, 'rgba(255,255,255,.55)'); h.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = h; c.fillRect(0, 0, 64, 48); }
      }, false)),
    })),
    flap: keep(new THREE.MeshStandardMaterial({ color: WOUND.flap.color, roughness: WOUND.flap.roughness, metalness: WOUND.flap.metalness })),
  };
  // brushed steel for the plates: fine light/dark streaks along the long side and a lighter rim (made once, when the first boss is built)
  let armorTex: THREE_NS.CanvasTexture | null = null;
  const armorMap = () => armorTex ??= keep(tex(THREE, 128, 64, (c) => {
    c.fillStyle = BOSS.armor.color; c.fillRect(0, 0, 128, 64);
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let y = 0; y < 64; y++) { c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,' + (0.02 + rnd() * 0.07) + ')' : 'rgba(0,0,0,' + (0.04 + rnd() * 0.1) + ')'; c.fillRect(0, y, 128, 1); }
    c.strokeStyle = BOSS.armor.edge; c.lineWidth = 6; c.strokeRect(0, 0, 128, 64);
  }));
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
  hazardTex.wrapS = hazardTex.wrapT = THREE.RepeatWrapping; // (the dozer's blade repeats the stripes across it)

  // the dozer's own parts, built when the first one is made: heavy belts and fenders, the broad hull, the curved blade (face with warning stripes, body, bands, ribs), push arms, rams, stacks
  let dozerGeo: ReturnType<typeof makeDozerGeo> | null = null;
  function makeDozerGeo() {
    const D = DOZER, P = D.parts, B = D.blade, nu = 28, nv = 8, hw = B.width / 2;
    const prof = (t: number) => [B.reach - B.curl * 4 * t * (1 - t), 0.04 + t * B.height]; // the blade's section: the cutting edge and the top lip reach forward, the face between them is hollowed back
    const pt = (u: number, t: number, off: number): [number, number, number] => { const z = u * hw, p = prof(t); return [p[0] + B.bend * z * z + off, p[1], z]; }; // u in -1..1 across, t in 0..1 up
    const mesh = (pos: number[], uv?: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv ?? new Array((pos.length / 3) * 2).fill(0), 2));
      g.computeVertexNormals();
      return keep(g);
    };
    type P3 = [number, number, number];
    /** Quads with a hint of where they face (x, y, z): one that comes out the wrong way round is turned over. */
    const quads = (list: [P3, P3, P3, P3, P3][]) => list.flatMap(([a, b, c, d, h]) => {
      const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
      return n[0] * h[0] + n[1] * h[1] + n[2] * h[2] >= 0 ? [...a, ...b, ...c, ...a, ...c, ...d] : [...a, ...d, ...c, ...a, ...c, ...b];
    });
    const X: P3 = [1, 0, 0], NX: P3 = [-1, 0, 0], Y: P3 = [0, 1, 0], NY: P3 = [0, -1, 0], Z: P3 = [0, 0, 1], NZ: P3 = [0, 0, -1];
    const off = B.thick, lift = 0.016;
    // face: a grid facing +x; uv = stripes (from the position: B.stripes across, square cells)
    const face: number[] = [], faceUv: number[] = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const u0 = -1 + (2 * i) / nu, u1 = -1 + (2 * (i + 1)) / nu, t0 = j / nv, t1 = (j + 1) / nv;
      face.push(...quads([[pt(u0, t0, 0), pt(u1, t0, 0), pt(u1, t1, 0), pt(u0, t1, 0), X]]));
    }
    for (let i = 0; i < face.length; i += 3) faceUv.push(((face[i + 2] / hw + 1) / 2) * (B.stripes / 4), ((face[i + 1] - 0.04) / (B.width / B.stripes)));
    // body: the back, the top and bottom edge, the two ends
    const strips: [P3, P3, P3, P3, P3][] = [];
    for (let i = 0; i < nu; i++) {
      const u0 = -1 + (2 * i) / nu, u1 = -1 + (2 * (i + 1)) / nu;
      for (let j = 0; j < nv; j++) { const t0 = j / nv, t1 = (j + 1) / nv; strips.push([pt(u0, t0, -off), pt(u1, t0, -off), pt(u1, t1, -off), pt(u0, t1, -off), NX]); }
      strips.push([pt(u0, 1, 0), pt(u0, 1, -off), pt(u1, 1, -off), pt(u1, 1, 0), Y]);
      strips.push([pt(u0, 0, 0), pt(u1, 0, 0), pt(u1, 0, -off), pt(u0, 0, -off), NY]);
    }
    for (let j = 0; j < nv; j++) {
      const t0 = j / nv, t1 = (j + 1) / nv;
      strips.push([pt(1, t0, 0), pt(1, t1, 0), pt(1, t1, -off), pt(1, t0, -off), Z]);
      strips.push([pt(-1, t0, 0), pt(-1, t1, 0), pt(-1, t1, -off), pt(-1, t0, -off), NZ]);
    }
    // raised pieces on the face: a band across the whole width between t0 and t1 (cutting edge, top lip) and vertical ribs between u0 and u1
    const raised: [P3, P3, P3, P3, P3][] = [];
    const band = (t0: number, t1: number) => { for (let i = 0; i < nu; i++) { const u0 = -1 + (2 * i) / nu, u1 = -1 + (2 * (i + 1)) / nu; raised.push([pt(u0, t0, lift), pt(u1, t0, lift), pt(u1, t1, lift), pt(u0, t1, lift), X], [pt(u0, t1, 0), pt(u0, t1, lift), pt(u1, t1, lift), pt(u1, t1, 0), Y], [pt(u0, t0, 0), pt(u0, t0, lift), pt(u1, t0, lift), pt(u1, t0, 0), NY]); } };
    band(0, 0.12); band(0.9, 1);
    const rib = (u0: number, u1: number) => {
      for (let j = 0; j < nv; j++) {
        const t0 = j / nv, t1 = (j + 1) / nv;
        raised.push([pt(u0, t0, lift), pt(u1, t0, lift), pt(u1, t1, lift), pt(u0, t1, lift), X], [pt(u1, t0, 0), pt(u1, t1, 0), pt(u1, t1, lift), pt(u1, t0, lift), Z], [pt(u0, t0, 0), pt(u0, t1, 0), pt(u0, t1, lift), pt(u0, t0, lift), NZ]);
      }
      raised.push([pt(u0, 1, 0), pt(u0, 1, lift), pt(u1, 1, lift), pt(u1, 1, 0), Y]);
    };
    for (let k = 0; k < B.ribs; k++) { const c = -1 + (2 * k + 1) / B.ribs; rib(c - 0.045, c + 0.045); }
    return {
      belt: keep(new RoundedBoxGeometry(K.trackLength * 1.06, K.trackHeight, D.belt, 3, D.belt * 0.45)),
      fender: keep(new RoundedBoxGeometry(K.trackLength * 1.02, P.fender.thick, D.belt + P.fender.wider, 2, 0.012)),
      plate: keep(new RoundedBoxGeometry(...P.skirt.plate, 2, 0.012)),
      tub: keep(new THREE.BoxGeometry(K.trackLength * 0.86, P.tub.height, D.gap - D.belt + P.tub.wider)),
      hull: keep(hullGeometry(THREE, D.hull.length, D.hull.width, D.hull.top)),
      face: mesh(face, faceUv), body: mesh(quads(strips)), trim: mesh(quads(raised)),
      arm: keep(new RoundedBoxGeometry(...P.arm.size, 2, 0.02)),
      ram: keep(axisX(new THREE.CylinderGeometry(P.ram.r, P.ram.r, P.ram.len, 12))), rod: keep(axisX(new THREE.CylinderGeometry(P.ram.rodR, P.ram.rodR, P.ram.rodLen, 8))),
      bracket: keep(new RoundedBoxGeometry(...P.bracket.size, 1, 0.015)),
      stack: keep(new THREE.CylinderGeometry(P.stack.r[0], P.stack.r[1], P.stack.len, 12)), cap: keep(new THREE.CylinderGeometry(...P.stack.cap, 12)),
      guard: keep(new RoundedBoxGeometry(...P.guard.size, 2, 0.02)), // armoured visor over the engine deck behind the turret
    };
  }

  // ---------- materials: one set per paint, shared by every tank wearing it (clear coat only on the lacquered parts) ----------
  type Pal = { mats: THREE_NS.Material[]; body: THREE_NS.Material; bodyFacets: THREE_NS.Material; shade: THREE_NS.Material; shadeFacets: THREE_NS.Material; trim: THREE_NS.Material; hazard: THREE_NS.Material; rubber: THREE_NS.Material; barrel: THREE_NS.Material; steel: THREE_NS.Material; gun: THREE_NS.Material; dark: THREE_NS.Material; lamp: THREE_NS.Material; lens: THREE_NS.Material; skirt: THREE_NS.Material; accent: THREE_NS.Material };
  function palette(paint: TankPaint): Pal {
    const mats: THREE_NS.Material[] = [];
    const mat = <M extends THREE_NS.Material>(m: M) => (mats.push(m), m);
    const P = K.paint;
    const plastic = (color: string, flat = false) => mat(new THREE.MeshPhysicalMaterial({ color, roughness: P.roughness, metalness: P.metalness, clearcoat: P.clearcoat, clearcoatRoughness: P.clearcoatRoughness, flatShading: flat }));
    const body = plastic(paint.body);
    const lensColor = paint.deco === 'spikes' || paint.deco === 'boss' ? '#ff3355' : paint.deco === 'ghost' ? '#b79bff' : K.lens;
    return {
      mats, body, bodyFacets: plastic(paint.body, true), shade: plastic(paint.shade), shadeFacets: plastic(paint.shade, true), trim: plastic(paint.trim),
      hazard: paint.deco === 'boss' || paint.deco === 'plough' ? mat(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.45 })) : body, // warning stripes (boss bumpers)
      rubber: mat(new THREE.MeshStandardMaterial({ color: K.rubber.color, roughness: K.rubber.roughness })),
      barrel: mat(new THREE.MeshStandardMaterial({ color: K.barrel.color, roughness: K.barrel.roughness, metalness: K.barrel.metalness })),
      steel: mat(new THREE.MeshStandardMaterial({ color: K.steel.color, roughness: K.steel.roughness, metalness: K.steel.metalness, flatShading: true })),
      gun: mat(new THREE.MeshStandardMaterial({ color: K.gunMetal.color, roughness: K.gunMetal.roughness, metalness: K.gunMetal.metalness })),
      dark: mat(new THREE.MeshBasicMaterial({ color: '#0b0c10' })),
      lamp: mat(new THREE.MeshStandardMaterial({ color: K.light, emissive: K.light, emissiveIntensity: 0.55, roughness: 0.3 })),
      lens: mat(new THREE.MeshStandardMaterial({ color: lensColor, emissive: lensColor, emissiveIntensity: 0.8, roughness: 0.2 })),
      skirt: paint.deco === 'hazard' ? mat(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.45 })) : body,
      accent: paint.deco === 'beacon' ? mat(new THREE.MeshStandardMaterial({ color: '#ffb020', emissive: '#ff9a00', emissiveIntensity: 0.9, roughness: 0.3 }))
        : paint.deco === 'crown' ? mat(new THREE.MeshStandardMaterial({ color: paint.trim, roughness: 0.28, metalness: 0.55, side: THREE.DoubleSide })) : body, // the beacon lamp / the crown's gold
    };
  }
  const palettes = new Map<string, Pal>();
  // contact shadow: multiplies the floor dark where the tank stands (alpha map = the blurred shape)
  const newShadow = () => maskByHoles(THREE, new THREE.MeshBasicMaterial({ color: '#000', alphaMap: shadowTex, transparent: true, opacity: K.shadow.strength, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  const sharedShadow = newShadow();

  /** `paintKey`: a key of TANK_PAINT (hull colour); without it the colour of the kind is used. `skin`: a human playing as `kind` (Tank.as): the paint stays the lacquer (body, shade, trim),
   *  the attachments (bumpers, plough blade, crown, scope ...) are those of the kind's own paint. */
  function make(kind: string, paintKey?: string, skin = false): TankModel {
    const spec = (SPEC as Record<string, (typeof SPEC)[Kind] | undefined>)[kind], key = paintKey && TANK_PAINT[paintKey] ? paintKey : kind;
    const paint: TankPaint = { ...(TANK_PAINT[key] ?? TANK_PAINT.patrol), ...(skin && TANK_PAINT[kind] ? { deco: TANK_PAINT[kind].deco } : {}) };
    const palKey = skin ? `${key}/${paint.deco}` : key; // (the palette depends on the decoration: lens glow, warning stripes, gold)
    // the phantom fades and the boss flashes, so they need materials of their own; everybody else shares the set of their paint
    const boss = kind === 'boss', scout = kind === 'scout', dozer = kind === 'dozer', own = !!spec?.stealth || boss;
    const DZ = DOZER, dz = dozer ? (dozerGeo ??= makeDozerGeo()) : null;
    const gz = dozer ? DZ.gap / 2 : K.trackGap / 2, top = dozer ? DZ.hull.top : K.hullTop; // (this tank's track centre and deck height: the dozer is broader and taller)
    const hx = (dozer ? DZ.hull.length : K.hullLength) / 2, hw = dozer ? DZ.hull.width : K.hullWidth; // half length and width of its hull
    let pal = own ? undefined : palettes.get(palKey);
    if (!pal) { pal = palette(paint); if (!own) palettes.set(palKey, pal); }
    const mats: THREE_NS.Material[] = own ? [...pal.mats] : []; // what this tank owns (and fades)
    let lampMat: THREE_NS.MeshStandardMaterial | null = null; // the boss's flare lamp (own material, driven by lamp())
    const { body, bodyFacets, shade, shadeFacets, trim, hazard, rubber, steel, gun, dark } = pal, barrelMat = pal.barrel, skirtMat = pal.skirt;
    // the plough's work lights and optic lens are its own materials, so lamp(0) can switch them off while it is stunned (everybody else shares the paint's set)
    const lights: { m: THREE_NS.MeshStandardMaterial; i: number }[] = [];
    const ownLight = (m: THREE_NS.Material) => { const c = (m as THREE_NS.MeshStandardMaterial).clone(); lights.push({ m: c, i: c.emissiveIntensity }); mats.push(c); return c; };
    const lamp = dozer ? ownLight(pal.lamp) : pal.lamp, lens = dozer ? ownLight(pal.lens) : pal.lens;
    const tread = treadTex.clone(); tread.needsUpdate = true;
    const belt = new THREE.MeshStandardMaterial({ map: tread, roughness: K.rubber.roughness });
    mats.push(belt);

    const root = new THREE.Group();
    root.scale.setScalar(K.scale * kindSize(kind)); // the boss is as much bigger and the scout as much smaller as the game's hit circle
    if (scout) root.scale.y *= SCOUT.flat; // and the scout sits low
    const shadowMat = own ? newShadow() : sharedShadow;
    const decal = new THREE.Mesh(shadowGeo, shadowMat);
    decal.position.y = 0.006; decal.renderOrder = 2;
    if (dozer) decal.scale.set(1.12, 1, 1.2);
    root.add(decal);
    const meshes: THREE_NS.Mesh[] = []; // built one by one, then merged per material at the end (see "merge" below): few draw calls
    const add = (geo: THREE_NS.BufferGeometry, m: THREE_NS.Material, x: number, y: number, z: number, parent: THREE_NS.Object3D = root) => {
      const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); meshes.push(mesh); return mesh;
    };

    // ---------- running gear ----------
    // the tyres are round and stay put; hubs, sprockets and their bolts turn, so they are instanced (three draws for all of them) and turned together
    type Spin = { x: number; y: number; z: number; ox: number }; // centre and the offset of a bolt from the axle
    const hubs: Spin[] = [], sprockets: Spin[] = [], bolts: Spin[] = [];
    const th = K.trackHeight, tw = scout ? K.trackWidth * SCOUT.belt : dozer ? DZ.belt : K.trackWidth;
    for (const side of [-1, 1]) {
      const z = side * gz, out = side * (gz + tw / 2 + 0.004);
      add(dz ? dz.belt : scout ? G.beltSlim : G.belt, belt, 0, th / 2 + 0.004, z);
      for (let i = 0; i < K.wheels; i++) {
        const x = -K.trackLength * 0.32 + (i * K.trackLength * 0.64) / Math.max(1, K.wheels - 1), y = K.wheelRadius + 0.03;
        add(G.tire, rubber, x, y, out);
        hubs.push({ x, y, z: out + side * 0.002, ox: 0 }); bolts.push({ x, y, z: out + side * 0.004, ox: K.wheelRadius * 0.32 });
      }
      for (const end of [-1, 1]) {
        const x = end * K.trackLength * 0.44, y = th * 0.56;
        sprockets.push({ x, y, z: out, ox: 0 }); bolts.push({ x, y, z: out + side * 0.004, ox: K.wheelRadius * 0.5 });
      }
      add(dz ? dz.fender : scout ? G.fenderSlim : G.fender, shade, 0, th + 0.025, z);
      if (dz) { // the heavy skirt: armour plates along each belt, bolted on, the lower part of the wheels shows beneath
        const SK = DZ.parts.skirt;
        for (let i = 0; i < SK.count; i++) {
          const px = SK.x0 + i * SK.step, pz = side * (gz + tw / 2 + SK.out);
          add(dz.plate, shade, px, th + SK.y, pz);
          for (const rx of SK.rivets) { const r = add(G.rivet, steel, px + rx, th + SK.y, pz + side * SK.rivetOut); r.castShadow = false; if (side < 0) r.rotation.y = Math.PI; }
        }
      } else add(G.skirt, skirtMat, -0.02, th - 0.015, side * (gz + tw / 2 + 0.03));
    }
    const spinMeshes = ([[G.hub, steel, hubs], [G.sprocket, steel, sprockets], [G.bolt, gun, bolts]] as const).map(([geo, m, list]) => {
      const im = new THREE.InstancedMesh(geo, m, list.length); im.frustumCulled = false; im.receiveShadow = true; root.add(im);
      return { im, list };
    });
    let spin = 0;
    const turnWheels = () => {
      const c = Math.cos(spin), sn = Math.sin(spin);
      Q4.setFromAxisAngle(AZ, spin);
      for (let k = 0; k < spinMeshes.length; k++) {
        const { im, list } = spinMeshes[k];
        for (let i = 0; i < list.length; i++) im.setMatrixAt(i, M4.compose(V3.set(list[i].x + list[i].ox * c, list[i].y + list[i].ox * sn, list[i].z), Q4, ONE));
        im.instanceMatrix.needsUpdate = true;
      }
    };
    turnWheels();

    // ---------- hull ----------
    add(dz ? dz.tub : G.tub, shade, 0, 0.17, 0);
    add(dz ? dz.hull : G.hull, body, 0, 0, 0);
    for (const side of [-1, 1]) {
      add(G.stripe, trim, -0.03, top - 0.05, side * (hw / 2 + 0.004));
      if (dozer) { add(G.lamp, lamp, hx * 0.55, top + 0.03, side * hw * 0.34); continue; } // work lights on the front of the deck (the glacis is behind the blade)
      add(G.lamp, lamp, xs * 0.79, K.trackHeight + 0.085, side * K.hullWidth * 0.32).rotation.z = 1.25; // flat on the glacis
      add(G.exhaust, gun, -xs - 0.015, 0.33, side * 0.15);
    }
    // rivets and panel lines on both hull sides
    for (const side of [-1, 1]) {
      const zf = side * (hw / 2 + 0.002);
      for (const x of [-0.34, -0.22, -0.1, 0.02, 0.14]) { const r = add(G.rivet, steel, x, 0.29, zf); r.castShadow = false; if (side < 0) r.rotation.y = Math.PI; }
      for (const x of [-0.28, -0.16, -0.04, 0.08]) add(G.panel, shade, x, 0.325, zf).castShadow = false;
    }
    for (let i = 0; i < 3; i++) add(G.slat, shade, -hx * 0.62 + i * 0.065, top + 0.009, 0);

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
    add(boss || dozer ? G.bossMantlet : G.mantlet, shade, R * 0.92, gy, 0, turret);
    const gunGroup = new THREE.Group(); gunGroup.position.y = gy; turret.add(gunGroup);
    // the boss's muzzle rings glow after a heavy shot (own material, driven by heat())
    const AR = BOSS.armor, hot = boss ? new THREE.MeshStandardMaterial({ color: K.gunMetal.color, roughness: K.gunMetal.roughness, metalness: K.gunMetal.metalness, emissive: AR.heat.color, emissiveIntensity: 0 }) : null;
    if (hot) mats.push(hot);
    const rocket = !!spec?.rocket && kind !== 'sniper';
    const barrel = boss ? G.bossBarrel : scout ? G.thinBarrel : kind === 'sniper' ? G.longBarrel : rocket || dozer ? G.fatBarrel : G.barrel;
    const bl = boss ? 0.3 : dozer ? K.barrelLength * 0.85 : kind === 'sniper' ? K.barrelLength * 1.18 : rocket ? K.barrelLength * 0.85 : K.barrelLength; // (the boss' thick gun ends where its shells start: 0.8 tiles out)
    if (!boss) add(G.sleeve, gun, R * 0.92 + 0.1, 0, 0, gunGroup);
    add(barrel, barrelMat, start + bl / 2, 0, 0, gunGroup);
    add(boss ? G.bossMuzzle : G.muzzle, hot ?? gun, start + bl - (boss ? 0.03 : 0), 0, 0, gunGroup);
    if (boss) add(G.bossExtractor, hot ?? gun, start + bl * 0.45, 0, 0, gunGroup);
    add(boss ? G.bossBore : G.bore, dark, start + bl + (boss ? 0.021 : 0.031), 0, 0, gunGroup).castShadow = false;

    // ---------- decoration per kind ----------
    const d = paint.deco;
    if (d === 'star') add(G.star, trim, 0.1, topY + 0.03, -0.02, turret);
    if (d === 'target') { add(G.torus, trim, 0.06, topY + 0.03, 0, turret); add(G.dot, trim, 0.06, topY + 0.03, 0, turret); }
    if (d === 'patch') for (const [x, z] of [[-0.25, 0.22], [0.2, -0.24], [-0.05, -0.27]]) add(G.patch, shade, x, top + 0.008, z).rotation.y = x * 3;
    if (d === 'beacon') add(G.beacon, pal.accent, 0.08, topY + 0.06, 0.1, turret);
    if (d === 'pods') for (const side of [-1, 1]) {
      const pod = add(G.pod, shade, 0.02, gy + 0.02, side * (R + 0.06), turret);
      for (const [py, pz] of [[0.025, 0.025], [0.025, -0.025], [-0.025, 0.025], [-0.025, -0.025]]) add(G.podHole, dark, 0.101, py, pz, pod).castShadow = false;
    }
    if (d === 'stripes') for (const z of [-0.09, 0.09]) add(G.racing, trim, -0.01, top + 0.006, z);
    if (d === 'scope') { const s = add(G.scope, gun, 0.06, topY + 0.07, R * 0.5, turret); add(G.lens, lens, 0.13, 0, 0, s); }
    if (d === 'crown') {
      const gold = pal.accent;
      const crown = add(G.crown, gold, 0.09, topY + 0.04, -0.02, turret);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + Math.PI / 2; add(G.crownTip, gold, Math.cos(a) * 0.066, 0.045, Math.sin(a) * 0.066, crown); }
      const flag = add(G.flag, gold, -R * 0.62 - 0.08, topY + 0.28, -R * 0.42, turret);
      flag.castShadow = false;
    }
    if (d === 'ghost') for (const z of [-0.07, 0.07]) add(G.lens, lens, R * 0.86, gy + 0.06, z, turret);
    if (d === 'boss') {
      for (const side of [-1, 1]) {
        add(G.bossSkirt, shade, -0.15, 0.175, side * (gz + tw / 2 + 0.055)); // armour over the rear running gear
        add(G.bossDeck, body, -0.34, top + 0.014, side * 0.2); // extra plates on the rear deck
        add(G.bossCheek, bodyFacets, R * 0.42, 0.045 + 0.12, side * R * 0.98, turret).rotation.y = -side * 0.45; // turret cheeks
      }
      add(G.bossBumper, hazard, xs + 0.02, 0.32, 0); add(G.bossBumper, hazard, -xs - 0.03, 0.3, 0); // warning stripes front and rear
      add(G.bossBustle, shade, -R * 1.0, 0.045 + 0.11, 0, turret);
      if (boss) { // the flare lamp on the turret roof: dark glass that glows pale when the flare is ready
        lampMat = new THREE.MeshStandardMaterial({ color: FLARE.lamp.glass, emissive: FLARE.lamp.color, emissiveIntensity: 0, roughness: FLARE.lamp.glassRough });
        mats.push(lampMat);
        add(G.lampBase, gun, FLARE.lamp.at[0], topY + 0.03, FLARE.lamp.at[1], turret);
        add(G.flareLamp, lampMat, FLARE.lamp.at[0], topY + 0.045, FLARE.lamp.at[1], turret);
      }
    }
    if (d === 'plough' && dz) { // the blade with its arms and rams, two stacks, armour on the turret and the deck
      add(dz.face, hazard, 0, 0, 0); // yellow/black warning stripes
      add(dz.body, gun, 0, 0, 0); add(dz.trim, gun, 0, 0, 0); // the steel back and edges, the cutting edge, the top lip and the ribs
      const P = DZ.parts;
      for (const side of [-1, 1]) {
        add(dz.arm, gun, P.arm.at[0], P.arm.at[1], side * (hw / 2 - P.arm.inset)); // push arms from the hull to the blade
        add(dz.bracket, shade, P.bracket.at[0], P.bracket.at[1], side * P.bracket.at[2]);
        add(dz.ram, steel, P.ram.at[0], P.ram.at[1], side * P.ram.at[2]).rotation.z = P.ram.tilt; add(dz.rod, steel, P.ram.rod[0], P.ram.rod[1], side * P.ram.at[2]).rotation.z = P.ram.tilt; // hydraulic rams
        add(dz.stack, gun, P.stack.at[0], top + P.stack.rise, side * P.stack.at[1]); add(dz.cap, steel, P.stack.at[0], top + P.stack.capRise, side * P.stack.at[1]); // exhaust stacks
        add(G.bossCheek, bodyFacets, R * 0.42, 0.045 + 0.12, side * R * 0.98, turret).rotation.y = -side * 0.45; // turret cheeks
        add(G.bossDeck, body, P.deck.x, top + P.deck.rise, side * P.deck.z); // plates on the engine deck
      }
      add(dz.guard, shade, P.guard.at, top + P.guard.rise, 0); // visor over the engine
      add(G.bossBustle, shade, -R * 1.0, 0.045 + 0.11, 0, turret);
    }
    if (d === 'dart') { // wedge nose, two leaning whip antennas with bright tips and two racing stripes
      add(G.spike, shade, xs + 0.02, 0.3, 0).scale.set(...SCOUT.wedge);
      for (const side of [-1, 1]) {
        const ax = -xs * 0.7, az = side * K.hullWidth * 0.34, len = 0.34 * SCOUT.antenna, mast = add(G.mast, gun, ax, top + len * 0.48, az);
        mast.scale.y = SCOUT.antenna; mast.rotation.z = SCOUT.lean;
        add(G.tip, trim, ax - Math.sin(SCOUT.lean) * len * 0.5, top + len * 0.48 + Math.cos(SCOUT.lean) * len * 0.5, az).scale.setScalar(0.8);
      }
      for (const z of [-0.12, 0.12]) add(G.racing, trim, -0.01, top + 0.006, z);
    }
    if (d === 'spikes') for (const side of [-1, 1]) {
      add(G.stripe, trim, -0.03, top - 0.09, side * (K.hullWidth / 2 + 0.006));
      for (const x of [-0.08, 0.08]) add(G.spike, gun, K.trackLength / 2 + 0.02, th * 0.75, side * gz + x * 0.5);
    }

    // ---------- merge: every static part with the same material and shadow flag in one group becomes one mesh ----------
    // (a tank was ~70 meshes, now ~25; the turret and the gun stay separate groups because they move)
    const dyn: THREE_NS.Object3D[] = [root, turret, gunGroup];
    root.updateMatrixWorld(true);
    const buckets = new Map<string, { g: THREE_NS.Object3D; m: THREE_NS.Material; cast: boolean; geos: THREE_NS.BufferGeometry[] }>();
    for (const m of meshes) {
      let g: THREE_NS.Object3D | null = m.parent;
      while (g && !dyn.includes(g)) g = g.parent;
      const mat = m.material as THREE_NS.Material, k = `${g!.id}|${mat.uuid}|${m.castShadow}`;
      let b = buckets.get(k);
      if (!b) buckets.set(k, (b = { g: g!, m: mat, cast: m.castShadow, geos: [] }));
      const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); // the merge needs all indexed or none
      b.geos.push(geo.applyMatrix4(M4.copy(g!.matrixWorld).invert().multiply(m.matrixWorld)));
    }
    for (const m of meshes) m.removeFromParent();
    meshes.length = 0;
    const merged: THREE_NS.BufferGeometry[] = [];
    for (const b of buckets.values()) {
      const geo = mergeGeometries(b.geos)!;
      b.geos.forEach((x) => x.dispose());
      merged.push(geo);
      const mesh = new THREE.Mesh(geo, b.m); mesh.castShadow = b.cast; mesh.receiveShadow = true; b.g.add(mesh); meshes.push(mesh);
    }

    const casters = meshes.filter((m) => m.castShadow); // the phantom stops casting while it is faded out

    // ---------- boss armour: loose plates (front shield, left, right; not merged, they come and go), a shield shimmer while any is left, scratches when none is ----------
    type Plate = { m: THREE_NS.Mesh; x: number; y: number; z: number; rz: number; nx: number; nz: number; on: boolean; t: number };
    const plates: Plate[] = [], lastPlate = { x: 0, y: 0, z: 0, nx: 0, nz: 0 };
    let shield: THREE_NS.Mesh | null = null, shieldMat: THREE_NS.ShaderMaterial | null = null, scratches: THREE_NS.Mesh | null = null;
    let shieldK = 0, shieldGoal = 0, flare = 0, heatK = 0;
    if (boss) {
      const plateMat = new THREE.MeshStandardMaterial({ map: armorMap(), roughness: AR.roughness, metalness: AR.metalness });
      mats.push(plateMat);
      for (const [geo, x, y, z, rz, nx, nz] of [[G.armorFront, 0.325, 0.4, 0, -0.33, 1, 0], [G.armorSide, 0.1, 0.385, -0.36, 0, 0, -1], [G.armorSide, 0.1, 0.385, 0.36, 0, 0, 1]] as const) {
        const m = new THREE.Mesh(geo, plateMat); m.castShadow = m.receiveShadow = true; m.position.set(x, y, z); m.rotation.z = rz; root.add(m);
        plates.push({ m, x, y, z, rz, nx, nz, on: true, t: 1 });
      }
      // scratches on the bare hull: thin light streaks on the glacis and both flanks
      const sg: THREE_NS.BufferGeometry[] = [], q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'ZYX'), one = new THREE.Vector3(1, 1, 1);
      let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < AR.scratch.count; i++) {
        const len = 0.07 + rnd() * 0.1, side = i % 3; // 0 = glacis, 1/2 = flanks
        const g = new THREE.BoxGeometry(len, side ? 0.008 : 0.004, side ? 0.014 : 0.005);
        if (side) g.applyMatrix4(M4.compose(V3.set(-0.2 + rnd() * 0.5, 0.31 + rnd() * 0.08, (side === 1 ? -1 : 1) * 0.334), q.setFromEuler(e.set(0, 0, (rnd() - 0.5) * 0.6)), one));
        else { const x = 0.28 + rnd() * 0.1; g.applyMatrix4(M4.compose(V3.set(x, 0.31 + (0.44 - x) * 0.33 + 0.036, (rnd() - 0.5) * 0.28), q.setFromEuler(e.set(0, (rnd() - 0.5) * 1.2, -0.33)), one)); }
        sg.push(g);
      }
      const sgeo = mergeGeometries(sg)!; sg.forEach((g) => g.dispose()); merged.push(sgeo);
      scratches = new THREE.Mesh(sgeo, new THREE.MeshStandardMaterial({ color: AR.scratch.color, roughness: 0.5, metalness: 0.3 }));
      mats.push(scratches.material as THREE_NS.Material); scratches.visible = false; root.add(scratches);
      if (!lite) {
        const S = AR.shield;
        shieldMat = new THREE.ShaderMaterial({
          uniforms: { uColor: { value: new THREE.Color(S.color) }, uK: { value: 0 }, uTime: { value: 0 } },
          vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vY = position.y; gl_Position = projectionMatrix * mv; }',
          fragmentShader: `uniform vec3 uColor; uniform float uK; uniform float uTime; varying vec3 vN; varying vec3 vV; varying float vY;
            void main() { float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), ${S.power.toFixed(2)}); float sh = ${(1 - S.wave).toFixed(3)} + ${S.wave.toFixed(3)} * sin(uTime * ${S.speed.toFixed(2)} * 3.0 + vY * 9.0);
              gl_FragColor = vec4(uColor, f * sh * uK);
              #include <colorspace_fragment>
            }`,
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        });
        shield = new THREE.Mesh(G.dome, shieldMat); shield.scale.set(...S.size); shield.position.y = S.y; shield.renderOrder = 4; shieldK = shieldGoal = 1; root.add(shield); // (full armour until the game says otherwise)
      }
    }
    const placePlate = (p: Plate) => { // t = 0..1: folds in from above and outside, tipped open
      const k = (1 - p.t) ** 3, front = p.nx > 0;
      p.m.visible = p.on && p.t > 0;
      p.m.position.set(p.x + p.nx * k * AR.slide, p.y + k * AR.lift, p.z + p.nz * k * AR.slide);
      p.m.rotation.z = p.rz - (front ? k * AR.tilt : 0);
      p.m.rotation.x = front ? 0 : p.nz * k * AR.tilt;
    };
    /** The plate facing world direction (hx, hz) among those that are `on` (or all when none is). Scratch: no allocation. */
    const facing = (on: boolean, hx: number, hz: number) => {
      const a = -root.rotation.y, lx = hx * Math.cos(a) + hz * Math.sin(a), lz = -hx * Math.sin(a) + hz * Math.cos(a), known = hx !== 0 || hz !== 0;
      let best = -1, bs = -9;
      for (let i = 0; i < plates.length; i++) {
        if (plates[i].on !== on) continue;
        const sc = known ? plates[i].nx * lx + plates[i].nz * lz : i; // unknown direction: the last one
        if (sc > bs) { bs = sc; best = i; }
      }
      return best;
    };
    const noteAt = (p: Plate) => { // where a plate is (world) and which way it faces
      root.updateWorldMatrix(true, false);
      V3.set(p.x, p.y, p.z); root.localToWorld(V3);
      const a = -root.rotation.y, c = Math.cos(a), sn = Math.sin(a);
      lastPlate.x = V3.x; lastPlate.y = V3.y; lastPlate.z = V3.z; lastPlate.nx = p.nx * c - p.nz * sn; lastPlate.nz = p.nx * sn + p.nz * c;
    };

    // ---------- hit flash (own materials only): all emissive colours lerp to white and back ----------
    const white = new THREE.Color(1, 1, 1);
    const glowing = own ? (mats.filter((m) => 'emissive' in m && m !== hot && m !== lampMat) as THREE_NS.MeshStandardMaterial[]).map((m) => ({ m, c: m.emissive.clone(), i: m.emissiveIntensity })) : [];
    let flashK = 0;
    const paintFlash = () => { for (const g of glowing) { g.m.emissive.copy(g.c).lerp(white, flashK); g.m.emissiveIntensity = g.i + (BOSS.flash.strength - g.i) * flashK; } };

    // ---------- moving ----------
    let kick = 0, lastRolled = 0;
    const woundBits: THREE_NS.Mesh[] = []; // scorch patches and flap of a damaged tank (see wound())
    return {
      root,
      pose(bodyA, turretA, rolled, dt) {
        root.rotation.y = -bodyA;
        turret.rotation.y = -(turretA - bodyA);
        tread.offset.x = -((rolled * 3) / K.trackLength) % 1; // the tread texture repeats 3 times along the belt
        const turn = (rolled - lastRolled) / K.wheelRadius;
        lastRolled = rolled;
        if (turn) { spin -= turn; turnWheels(); }
        kick = Math.max(0, kick - dt * 6);
        gunGroup.position.x = -K.recoil * (kick * kick * (3 - 2 * kick)); // smooth return
        if (flashK > 0 && dt > 0) { flashK = Math.max(0, flashK - dt / BOSS.flash.life); paintFlash(); }
        if (!boss || dt <= 0) return;
        for (const p of plates) if (p.on && p.t < 1) { p.t = Math.min(1, p.t + dt / AR.rise); placePlate(p); }
        if (heatK > 0) { heatK = Math.max(0, heatK - dt / AR.heat.life); hot!.emissiveIntensity = AR.heat.strength * heatK * heatK; }
        if (shield) {
          shieldK += Math.max(-1, Math.min(1, shieldGoal - shieldK)) * Math.min(1, dt * AR.shield.fade); flare = Math.max(0, flare - dt * 3);
          const u = shieldMat!.uniforms; u.uK.value = Math.min(1.5, shieldK * AR.shield.strength * (1 + flare * AR.flare * 2)); u.uTime.value += dt;
          shield.visible = u.uK.value > 0.004;
        }
      },
      lastPlate,
      gunY: K.barrelHeight * root.scale.y,
      armor(n, max, instant, hx, hz) {
        if (!plates.length) return false;
        const want = Math.max(0, Math.min(plates.length, Math.round((n / Math.max(1, max)) * plates.length)));
        let have = 0, changed = false;
        for (const p of plates) if (p.on) have++;
        while (have > want) { const i = facing(true, hx, hz), p = plates[i]; noteAt(p); p.on = false; p.t = 0; placePlate(p); have--; changed = true; flare = 1; }
        while (have < want) { const i = facing(false, 0, 0), p = plates[i]; p.on = true; p.t = instant ? 1 : 0; placePlate(p); noteAt(p); have++; changed = true; }
        if (!changed && have) noteAt(plates[facing(true, hx, hz)]);
        shieldGoal = have ? 0.55 + (0.45 * have) / plates.length : 0; if (instant) shieldK = shieldGoal;
        if (scratches) scratches.visible = !have;
        return changed;
      },
      heat() { heatK = 1; if (hot) hot.emissiveIntensity = AR.heat.strength; },
      lamp(k) { if (lampMat) lampMat.emissiveIntensity = FLARE.lamp.strength * k; for (const l of lights) l.m.emissiveIntensity = l.i * k; },
      pulse() { flare = 1; },
      wound(on) {
        if (on && !woundBits.length) { // first damage: a scorch on the turret roof and on the rear deck, and a torn flap bent up from the deck (shared geometry and materials, nothing to dispose)
          const W = woundKit();
          const bit = (geo: THREE_NS.BufferGeometry, mat: THREE_NS.Material, parent: THREE_NS.Object3D, x: number, y: number, z: number, ry: number, k: number) => {
            const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.scale.setScalar(k); parent.add(m); woundBits.push(m); return m;
          };
          for (const sp of WOUND.scorch.spots) bit(G.scorch, W.scorch, sp.on === 'turret' ? turret : root, sp.at[0], (sp.on === 'turret' ? 0.045 + K.turretHeight : top) + sp.lift, sp.at[1], sp.turn, sp.scale).renderOrder = 2;
          const FL = WOUND.flap, f = bit(G.flap, W.flap, root, FL.at[0], top + FL.lift, FL.at[1], FL.turn, 1);
          f.rotation.set(FL.lean, FL.turn, FL.tilt); f.castShadow = true;
        }
        for (const m of woundBits) m.visible = on;
      },
      fire() { kick = 1; },
      hit() { if (!glowing.length) return; flashK = 1; paintFlash(); },
      setOpacity(a) {
        const see = a >= 0.999;
        for (const m of mats) {
          if (m.transparent === see) { m.transparent = !see; m.needsUpdate = true; } // three only swaps the opaque shader on needsUpdate
          m.opacity = a; m.depthWrite = see;
        }
        for (const m of casters) m.castShadow = a > 0.5;
        shadowMat.opacity = K.shadow.strength * a;
      },
      dispose() { mats.forEach((m) => m.dispose()); shieldMat?.dispose(); merged.forEach((g) => g.dispose()); spinMeshes.forEach((s) => s.im.dispose()); if (own) shadowMat.dispose(); tread.dispose(); },
    };
  }
  return { make, dispose: () => { for (const p of palettes.values()) p.mats.forEach((m) => m.dispose()); sharedShadow.dispose(); owned.forEach((o) => o.dispose()); } };
}

/** Upper hull seen from the side (sloped glacis in front, short slope at the back), extruded across with bevels. */
function hullGeometry(THREE: THREE, length: number, width: number, top: number) {
  const K = TANK, xs = length / 2, bev = 0.03, base = K.trackHeight + 0.01;
  const s = new THREE.Shape();
  s.moveTo(-xs + bev, base);
  s.lineTo(xs - 0.03 - bev, base);
  s.lineTo(xs - bev, base + 0.05);
  s.lineTo(xs * 0.42, top - bev);
  s.lineTo(-xs * 0.84, top - bev);
  s.lineTo(-xs + bev, top - 0.08);
  s.lineTo(-xs + bev, base);
  const depth = width - 2 * bev;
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
