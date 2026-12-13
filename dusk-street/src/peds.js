// People on the sidewalks: clones of the rigged civilian playing the borrowed walk clip,
// plus a cheap soft contact shadow that keeps cars and people grounded without extra shadow maps.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { clone as cloneSkeleton } from '../vendor/addons/utils/SkeletonUtils.js';
import { mulberry32 } from './util.js';

const LANES = [
  { x: -9.0, dir: 1 },
  { x: -7.6, dir: -1 },
  { x: 7.6, dir: 1 },
  { x: 9.0, dir: -1 },
];

const TINTS = [0xffffff, 0xcfd8e6, 0xf0c9a8, 0xa9c4b0, 0xe8dcc0, 0xb9b3d6];

export function makeContactShadow(w, h = w, opacity = 0.5) {
  const size = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.85)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.42)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity, depthWrite: false, color: 0x000000, toneMapped: false,
  });
  const group = new THREE.Group();
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.renderOrder = 2;
  group.add(plane);
  return group;
}

export function spawnPeds(scene, { count = 6, seed = 424242 } = {}) {
  const rng = mulberry32(seed);
  const peds = [];
  let template = null;
  let walkClip = null;

  const addOne = () => {
    if (!template || peds.length >= count) return;
    const lane = LANES[peds.length % LANES.length];
    const group = new THREE.Group();
    const body = cloneSkeleton(template);
    const tint = TINTS[peds.length % TINTS.length];
    body.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      o.material = mats.map((m) => {
        const c = m.clone();
        c.color = new THREE.Color(tint);
        return c;
      });
      if (o.material.length === 1) o.material = o.material[0];
    });
    const box = new THREE.Box3().setFromObject(body);
    const h = box.getSize(new THREE.Vector3()).y;
    if (h > 0.01) body.scale.multiplyScalar(1.75 / h);
    const scale = 0.94 + rng() * 0.12;
    body.scale.multiplyScalar(scale);
    group.add(body);
    const shadow = makeContactShadow(1.5 * scale, 1.5 * scale, 0.42);
    shadow.position.y = 0.02;
    group.add(shadow);

    const mixer = new THREE.AnimationMixer(body);
    if (walkClip) {
      const a = mixer.clipAction(walkClip);
      a.play();
      a.timeScale = 0.85 + rng() * 0.35;
      a.time = rng() * 2;
    }
    const z = -110 + rng() * 220;
    group.position.set(lane.x, 0.18, z);
    group.rotation.y = lane.dir > 0 ? 0 : Math.PI;
    scene.add(group);
    peds.push({ group, mixer, speed: 1.15 + rng() * 0.65, dir: lane.dir, lane });
  };

  const loadTemplate = (i) => {
    const urls = ['./assets/civilian.glb', 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/models/gltf/Michelle.glb'];
    const clips = ['./assets/character.glb', 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/models/gltf/Soldier.glb'];
    if (i >= urls.length) return;
    new GLTFLoader().load(urls[i], (g) => {
      template = g.scene;
      template.rotation.y = Math.PI;
      const lights = [];
      template.traverse((o) => { if (o.isLight) lights.push(o); });
      for (const l of lights) if (l.parent) l.parent.remove(l);
      new GLTFLoader().load(clips[i], (cg) => {
        const raw = cg.animations.find((c) => /^walk$/i.test(c.name)) || cg.animations[0];
        if (raw) {
          walkClip = raw.clone();
          walkClip.tracks = walkClip.tracks.filter((t) => t.name.endsWith('.quaternion'));
        }
        for (let n = 0; n < count; n++) addOne();
      }, undefined, () => {
        for (let n = 0; n < count; n++) addOne();
      });
    }, undefined, () => loadTemplate(i + 1));
  };
  loadTemplate(0);

  return {
    update(dt) {
      for (const p of peds) {
        p.mixer.update(dt);
        const step = p.speed * dt * p.dir;
        p.group.position.z += step;
        if (p.group.position.z > 130) p.group.position.z = -130;
        if (p.group.position.z < -130) p.group.position.z = 130;
      }
    },
    count: () => peds.length,
    debug: () => peds.map((p) => ({ x: +p.group.position.x.toFixed(1), z: +p.group.position.z.toFixed(1), dir: p.dir })),
  };
}
