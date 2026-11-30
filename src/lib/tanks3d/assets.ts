// The baked assets of the diorama: the cardboard box (GLB from scripts/blender), the studio light (HDR) and the wood textures (PBR).
// Loaded once and shared by every view; the arena and the blocks only read them.
import type * as THREE_NS from 'three';
import cartonUrl from '../../assets/tanks/carton.glb?url';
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

type THREE = typeof THREE_NS;
export type CartonVariant = 'a' | 'b' | 'long' | 'big';
export type WoodSet = { map: THREE_NS.Texture; normal: THREE_NS.Texture; rough: THREE_NS.Texture };
export type Assets = {
  /** The cardboard box variants (origin = middle of the base on y = 0, long side along +X): `a`, `b` = 1×1 tile, `long` = 2×1 (along X), `big` = 2×2.
   *  Each geometry has two groups (0 = kraft carton, 1 = tape); all share `materials` in that order. Clone the materials before changing them. */
  carton: { variants: Record<CartonVariant, THREE_NS.BufferGeometry>; materials: THREE_NS.MeshStandardMaterial[] };
  /** Studio environment, equirectangular (give it to PMREMGenerator.fromEquirectangular). */
  hdr: THREE_NS.DataTexture;
  wood: { floor: WoodSet; maple: WoodSet; oak: WoodSet };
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
  const [gltf, hdr, floor, maple, oak] = await Promise.all([
    new GLTFLoader().loadAsync(cartonUrl),
    new RGBELoader().loadAsync(hdrUrl),
    wood(floorDiff, floorNor, floorRough), wood(mapleDiff, mapleNor, mapleRough), wood(oakDiff, oakNor, oakRough),
  ]);
  hdr.mapping = THREE.EquirectangularReflectionMapping;

  gltf.scene.updateMatrixWorld(true);
  // every variant is a root node with two meshes (material `carton`, material `tape`); one merged geometry with two groups per variant
  const variants = {} as Record<CartonVariant, THREE_NS.BufferGeometry>;
  let materials: THREE_NS.MeshStandardMaterial[] = [];
  for (const v of ['a', 'b', 'long', 'big'] as const) {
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
  }
  return { carton: { variants, materials }, hdr, wood: { floor, maple, oak } };
}
