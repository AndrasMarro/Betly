// The play room around the diorama: a wooden table with toys, modelled in Blender (scripts/blender/playroom.py)
// and loaded as a GLB. Purely decoration: nothing here touches the game, and the view works the same without it.
// Every prop gets a soft contact shadow, because the key light's shadow map only covers the arena itself.
import type * as THREE_NS from 'three';
import { PLAYROOM } from './theme';

type THREE = typeof THREE_NS;

export function loadPlayroom(THREE: THREE, scene: THREE_NS.Scene, tableY: number) {
  let root: THREE_NS.Object3D | null = null, gone = false;
  const extra: { dispose(): void }[] = [];
  if (PLAYROOM.enabled) {
    import('three/examples/jsm/loaders/GLTFLoader.js')
      .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(PLAYROOM.url))
      .then((gltf) => {
        root = gltf.scene;
        if (gone) return dispose();
        root.position.set(PLAYROOM.offset[0], tableY + PLAYROOM.offset[1], PLAYROOM.offset[2]);
        root.scale.setScalar(PLAYROOM.scale);
        root.rotation.y = PLAYROOM.turn;
        root.traverse((o) => {
          const m = o as THREE_NS.Mesh;
          if (!m.isMesh) return;
          m.castShadow = true; m.receiveShadow = true;
          for (const mt of [m.material].flat() as THREE_NS.MeshStandardMaterial[]) mt.envMapIntensity = 0;
        });
        shadows(root);
        scene.add(root);
      })
      .catch(() => { /* no props: the diorama still stands on its own table */ });
  }

  /** A soft dark blob under every prop that stands on the table. */
  function shadows(r: THREE_NS.Object3D) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c = cv.getContext('2d')!, g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `rgba(40,22,10,${PLAYROOM.contactShadow})`); g.addColorStop(0.55, `rgba(40,22,10,${PLAYROOM.contactShadow * 0.45})`); g.addColorStop(1, 'rgba(40,22,10,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv), geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    extra.push(tex, geo, mat);
    r.updateMatrixWorld(true);
    const box = new THREE.Box3(), size = new THREE.Vector3(), mid = new THREE.Vector3();
    for (const prop of [...r.children]) {
      if (prop.name === 'Table') continue;
      box.setFromObject(prop).getSize(size); box.getCenter(mid);
      if (box.min.y - r.position.y > 1.5) continue; // something stacked on top casts no blob on the table
      const s = new THREE.Mesh(geo, mat);
      s.position.set(mid.x, r.position.y + 0.02, mid.z);
      s.scale.set(size.x * 1.35, 1, size.z * 1.35);
      s.renderOrder = 1;
      r.attach(s); // placed in world space, kept with the room
    }
  }

  function dispose() {
    gone = true;
    if (!root) return;
    root.removeFromParent();
    root.traverse((o) => {
      const m = o as THREE_NS.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mt of [m.material].flat() as THREE_NS.MeshStandardMaterial[]) { for (const t of [mt.map, mt.normalMap, mt.roughnessMap, mt.metalnessMap]) t?.dispose(); mt.dispose(); }
    });
    extra.forEach((x) => x.dispose());
    root = null;
  }
  return { dispose };
}
