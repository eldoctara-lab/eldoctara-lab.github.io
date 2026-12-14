// Parked traffic: real CC0 Kenney car bodies (sedan, van, SUV, truck) so the street is not
// nine copies of one box. Models are loaded once and cloned per parking spot with a paint colour.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/addons/libs/meshopt_decoder.module.js';

const FILES = ['sedan', 'van', 'suv', 'truck'];

function normalize(root) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const k = 4.35 / Math.max(size.z, size.x, 0.001);
  root.scale.setScalar(k);
  const b2 = new THREE.Box3().setFromObject(root);
  root.position.y -= b2.min.y;
  root.position.x -= (b2.min.x + b2.max.x) / 2;
  root.position.z -= (b2.min.z + b2.max.z) / 2;
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return root;
}

export function loadFleet(onReady) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const models = [];
  let pending = FILES.length;
  const done = () => {
    if (--pending > 0) return;
    onReady(models.filter(Boolean));
  };
  FILES.forEach((name, i) => {
    loader.load(`./assets/${name}.glb`, (gltf) => {
      try {
        models[i] = normalize(gltf.scene);
      } catch (e) {
        console.warn('fleet model failed', name, e && e.message);
      }
      done();
    }, undefined, () => done());
  });
}

export function makeFleetCar(models, index, color) {
  const src = models[index % models.length];
  if (!src) return null;
  const g = src.clone(true);
  g.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const onWheel = /wheel/i.test(o.name) || (o.parent && /wheel/i.test(o.parent.name || ''));
    if (onWheel || !o.material.map) return;
    o.material = new THREE.MeshPhysicalMaterial({
      map: o.material.map,
      color: new THREE.Color(color),
      metalness: 0.42,
      roughness: 0.36,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.95,
    });
  });
  // lamps: the street is at dusk, and a car with no lights reads as a prop. Front lenses face the
  // model's own -z (that is the direction the lane code drives it), rear lenses are red.
  const box = new THREE.Box3().setFromObject(g);
  const size = box.getSize(new THREE.Vector3());
  const halfW = size.x / 2;
  const lampY = box.min.y + size.y * 0.44;
  const frontMat = new THREE.MeshBasicMaterial({ color: 0xfff0cc, toneMapped: false });
  const rearMat = new THREE.MeshBasicMaterial({ color: 0xff3b28, toneMapped: false });
  const fGeo = new THREE.BoxGeometry(0.3, 0.14, 0.06);
  const rGeo = new THREE.BoxGeometry(0.26, 0.12, 0.06);
  for (const sx of [-1, 1]) {
    const f = new THREE.Mesh(fGeo, frontMat);
    f.position.set(sx * (halfW - 0.26), lampY, box.min.z + 0.02);
    g.add(f);
    const r = new THREE.Mesh(rGeo, rearMat);
    r.position.set(sx * (halfW - 0.24), lampY, box.max.z - 0.02);
    g.add(r);
  }
  return g;
}
