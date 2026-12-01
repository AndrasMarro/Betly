// The baked assets of the diorama: the cardboard box (GLB from scripts/blender), the studio light (HDR) and the wood textures (PBR).
// Loaded once and shared by every view; the arena and the blocks only read them.
import type * as THREE_NS from 'three';
import cartonUrl from '../../assets/tanks/carton.glb?url';
import blocksUrl from '../../assets/tanks/blocks.glb?url';
import propsUrl from '../../assets/tanks/props.glb?url';
import hdrUrl from '../../assets/tanks/studio.hdr?url';
import floorDiff from '../../assets/tanks/tex/floor_diff.jpg?url';
import floorNor from '../../assets/tanks/tex/floor_nor.jpg?url';
import floorRough from '../../assets/tanks/tex/floor_rough.jpg?url';
import mapleDiff from '../../assets/tanks/tex/maple_diff.jpg?url';
import mapleNor from '../../assets/tanks/tex/maple_nor.jpg?url';
import mapleRough from '../../assets/tanks/tex/maple_rough.jpg?url';
import oakDiff from '../../assets/tanks/tex/oak_diff.jpg?url';
import oakNor from '../../assets/tanks/tex/oak_nor.jpg?url';
import oakRough from '../../assets/tanks/tex/oak_rough.jpg?url';
import marbleDiff from '../../assets/tanks/tex/marble_diff.jpg?url';
import marbleNor from '../../assets/tanks/tex/marble_nor.jpg?url';
import marbleRough from '../../assets/tanks/tex/marble_rough.jpg?url';

type THREE = typeof THREE_NS;
/** Nodes `carton_<name>` every carton.glb must have, and extra ones that are used when the file has them (their weight in the mix is in theme.ts: CARTON.singles / CARTON.pairs). */
export const CARTON_VARIANTS = ['a', 'b', 'long', 'big', 'dented', 'stained', 'torn', 'stack'];
export const CARTON_OPTIONAL = ['small', 'tall', 'flat', 'pair'];
/** Order of `blocks.block`: plain a b c, then round (post), arch and tri (ridge along Z), low (plate), step (high side at +X), cross (pillar). */
export const BLOCK_PIECES = ['block_a', 'block_b', 'block_c', 'block_round', 'block_arch', 'block_tri', 'block_low', 'block_step', 'block_cross'] as const;
export type WoodSet = { map: THREE_NS.Texture; normal: THREE_NS.Texture; rough: THREE_NS.Texture };
export type Assets = {
  /** The cardboard box variants (origin = middle of the base on y = 0, long side along +X): `a`, `b`, `stained`, `stack` (two boxes), `dented`, `torn` = 1×1 tile
   *  (dented and torn are what a box becomes when a blast near it does not destroy it), `long` = 2×1 (along X), `big` = 2×2. Optional extras (CARTON_OPTIONAL): `small`, `tall`, `flat` = 1×1 variants, `pair` = 2×1.
   *  Each geometry has two groups (0 = kraft carton, 1 = tape); all share `materials` in that order. Clone the materials before changing them. */
  carton: { variants: Record<string, THREE_NS.BufferGeometry>; materials: THREE_NS.MeshStandardMaterial[] };
  /** The wooden blocks (GLB blocks.glb, origin = middle of the base, colour attribute = baked wear/occlusion, multiply it): the solid-block shapes in the order of `BLOCK_PIECES` (1×1 tile; a b c = plain 1.3 high, round, arch, tri, low, step, cross) and
   *  the frame pieces (1 and 2 tiles long along X, 0.72 deep, 1.05 high; the corner has its diagonal cut towards +X, +Z). Their materials are ours to make (no textures in the file). */
  blocks: { block: THREE_NS.BufferGeometry[]; frame: { one: THREE_NS.BufferGeometry; two: THREE_NS.BufferGeometry; corner: THREE_NS.BufferGeometry } };
  /** The table props (props.glb, theme.ts: PROPS): per node `prop_<name>` its parts, each one mesh baked into the node's space (origin = on the table; position, normal, colour = the paint, no UVs) with the GLB's material (read its name,
   *  roughness and metalness; ours to replace). Empty when the file is missing or broken: the table is then simply bare. */
  props: Record<string, { geo: THREE_NS.BufferGeometry; mat: THREE_NS.MeshStandardMaterial }[]>;
  /** Studio environment, equirectangular (give it to PMREMGenerator.fromEquirectangular). */
  hdr: THREE_NS.DataTexture;
  wood: { floor: WoodSet; maple: WoodSet; oak: WoodSet };
  /** The marble of the table columns (Poly Haven marble_rock_02; same set layout as the wood: colour sRGB, normal GL, roughness grey), repeating. */
  marble: WoodSet;
};

let cache: Promise<Assets> | null = null;
// ponytail: loaded once per page and never disposed (about 2 MB of GPU memory, shared by all views); a failed load is dropped so the next view retries
export const loadAssets = (THREE: THREE): Promise<Assets> => (cache ??= load(THREE).catch((e) => { cache = null; throw e; }));

async function load(THREE: THREE): Promise<Assets> {
  const [{ GLTFLoader }, { RGBELoader }, { mergeGeometries }] = await Promise.all([
    import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/loaders/RGBELoader.js'), import('three/examples/jsm/utils/BufferGeometryUtils.js'),
  ]);
  const tex = new THREE.TextureLoader();
  const wood = async (diff: string, nor: string, rough: string): Promise<WoodSet> => {
    const [map, normal, r] = await Promise.all([diff, nor, rough].map((u) => tex.loadAsync(u)));
    map.colorSpace = THREE.SRGBColorSpace;
    for (const t of [map, normal, r]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
    return { map, normal, rough: r };
  };
  const [gltf, blocksGltf, propsGltf, hdr, floor, maple, oak, marble] = await Promise.all([
    new GLTFLoader().loadAsync(cartonUrl), new GLTFLoader().loadAsync(blocksUrl), new GLTFLoader().loadAsync(propsUrl).catch((e) => { console.warn(e); return null; }),
    new RGBELoader().loadAsync(hdrUrl),
    wood(floorDiff, floorNor, floorRough), wood(mapleDiff, mapleNor, mapleRough), wood(oakDiff, oakNor, oakRough), wood(marbleDiff, marbleNor, marbleRough),
  ]);
  hdr.mapping = THREE.EquirectangularReflectionMapping;

  gltf.scene.updateMatrixWorld(true);
  const variants: Record<string, THREE_NS.BufferGeometry> = {};
  let materials: THREE_NS.MeshStandardMaterial[] = [];
  const variant = (v: string) => {
    const root = gltf.scene.getObjectByName(`carton_${v}`);
    if (!root) throw new Error(`carton.glb: node "carton_${v}" missing`);
    const parts: { geo: THREE_NS.BufferGeometry; mat: THREE_NS.MeshStandardMaterial }[] = [];
    root.traverse((o) => {
      const m = o as THREE_NS.Mesh;
      if (m.isMesh) parts.push({ geo: m.geometry.clone().applyMatrix4(m.matrixWorld), mat: m.material as THREE_NS.MeshStandardMaterial });
    });
    const part = (name: string) => parts.find((p) => p.mat.name === name) ?? (() => { throw new Error(`carton.glb: material "${name}" missing in carton_${v}`); })();
    const [body, tape] = [part('carton'), part('tape')];
    // the tape may have no UVs; merging needs the same attributes on both
    for (const { geo } of [body, tape]) if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2));
    const geometry = mergeGeometries([body.geo, tape.geo], true);
    if (!geometry) throw new Error(`carton.glb: meshes of carton_${v} cannot be merged`);
    body.geo.dispose(); tape.geo.dispose();
    variants[v] = geometry;
    if (!materials.length) materials = [body.mat, tape.mat]; // the same two materials in every variant
  };
  // every variant is a root node with two meshes (material `carton`, material `tape`); one merged geometry with two groups per variant
  for (const v of CARTON_VARIANTS) variant(v);
  for (const v of CARTON_OPTIONAL) if (gltf.scene.getObjectByName(`carton_${v}`)) try { variant(v); } catch (e) { console.warn(e); } // a broken extra only costs that variant
  // blocks.glb: one mesh per node (position, normal, uv, colour), baked into the node's own space
  blocksGltf.scene.updateMatrixWorld(true);
  const piece = (name: string) => {
    const m = blocksGltf.scene.getObjectByName(name) as THREE_NS.Mesh | undefined;
    if (!m?.isMesh) throw new Error(`blocks.glb: mesh "${name}" missing`);
    if (!m.geometry.getAttribute('color')) throw new Error(`blocks.glb: "${name}" has no colour attribute`);
    return m.geometry.clone().applyMatrix4(m.matrixWorld);
  };
  // the extra solid shapes are optional: an older file without them falls back to block_a (the same geometry again)
  const extra = (name: string) => { try { return piece(name); } catch { return null; } };
  const plain = ['block_a', 'block_b', 'block_c'].map(piece);
  const blocks = { block: [...plain, ...BLOCK_PIECES.slice(3).map((n) => extra(n) ?? plain[0])], frame: { one: piece('frame_1'), two: piece('frame_2'), corner: piece('frame_corner') } };
  // props.glb: every `prop_*` node, its meshes baked with the node's world matrix (colour attribute kept, it is the paint)
  const props: Assets['props'] = {};
  propsGltf?.scene.updateMatrixWorld(true);
  propsGltf?.scene.traverse((o) => {
    const m = o as THREE_NS.Mesh;
    if (!m.isMesh || !m.geometry.getAttribute('color')) return;
    let root: THREE_NS.Object3D = m;
    while (root.parent && root.parent !== propsGltf!.scene) root = root.parent;
    (props[root.name] ??= []).push({ geo: m.geometry.clone().applyMatrix4(m.matrixWorld), mat: m.material as THREE_NS.MeshStandardMaterial });
  });
  return { carton: { variants, materials }, blocks, props, hdr, wood: { floor, maple, oak }, marble };
}
