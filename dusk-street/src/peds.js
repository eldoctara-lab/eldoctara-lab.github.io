// People on the sidewalks. Mixamo rigs only: they are the ones that actually draw in this renderer.
// Variety comes from three different bodies (Michelle, Xbot, the vanguard soldier), a per-person
// colour tint, a height scale, two different walk clips and different walk speeds.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { clone as cloneSkeleton } from '../vendor/addons/utils/SkeletonUtils.js';
import { mulberry32 } from './util.js';

// Only rigs that stand up straight with the borrowed clips are used. Xbot is Z-up (it rendered lying
// on the pavement) and Michelle's bind pose inverts under the soldier's clips (head below feet), so
// both are out until their retarget is fixed. Variety comes from tint, height, walk speed and phase.
const MODELS = ['./assets/character.glb'];
const CLIP_SRC = './assets/character.glb';

const LANES = [
  { x: -9.0, dir: 1 },
  { x: -7.6, dir: -1 },
  { x: 7.6, dir: 1 },
  { x: 9.0, dir: -1 },
];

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

function stripLights(root) {
  const lights = [];
  root.traverse((o) => { if (o.isLight) lights.push(o); });
  for (const l of lights) if (l.parent) l.parent.remove(l);
}

export function spawnPeds(scene, { count = 6, seed = 424242 } = {}) {
  const rng = mulberry32(seed);
  const peds = [];
  const templates = [];
  const clips = [];
  let done = 0;
  const total = MODELS.length + 1;
  const step = () => { done += 1; if (done >= total) fill(); };

  MODELS.forEach((url) => {
    new GLTFLoader().load(url, (g) => {
      stripLights(g.scene);
      g.scene.rotation.y = Math.PI;
      // Measure each template once from its own bones. Mixamo exports differ in internal units
      // (Xbot carries a 0.01 scale on the rig, Michelle does not), and a Box3 over a skinned mesh
      // reports the unskinned geometry, so the bones are the only honest ruler here.
      const probe = new THREE.Group();
      probe.add(g.scene);
      probe.updateMatrixWorld(true);
      let head = -Infinity;
      let foot = Infinity;
      const v = new THREE.Vector3();
      g.scene.traverse((o) => {
        if (!o.isBone) return;
        o.getWorldPosition(v);
        if (/Head$/i.test(o.name)) head = Math.max(head, v.y);
        if (/Foot$/i.test(o.name)) foot = Math.min(foot, v.y);
      });
      const h = head > foot && Number.isFinite(foot) ? (head - foot) * 1.12 : 1.72;
      templates.push({
        name: url.split('/').pop().replace('.glb', ''), root: g.scene,
        unit: 1.72 / h, minY: Number.isFinite(foot) ? foot : 0,
      });
      step();
    }, undefined, () => step());
  });

  new GLTFLoader().load(CLIP_SRC, (g) => {
    const wanted = ['Walk', 'Idle', 'Run'];
    for (const raw of g.animations) {
      const hit = wanted.find((w) => new RegExp('^' + w + '$', 'i').test(raw.name));
      if (!hit) continue;
      const clip = raw.clone();
      clip.tracks = clip.tracks.filter((t) => t.name.endsWith('.quaternion'));
      if (clip.tracks.length) clips.push({ name: hit, clip });
    }
    step();
  }, undefined, () => step());

  function fill() {
    if (!templates.length || !clips.length) return;
    const walk = clips.find((c) => c.name === 'Walk') || clips[0];
    for (let i = 0; i < count; i++) {
      const lane = LANES[i % LANES.length];
      const tpl = templates[i % templates.length];
      const group = new THREE.Group();
      const body = cloneSkeleton(tpl.root);

      // one tint per person, light enough that the texture still reads as clothing
      const tint = new THREE.Color().setHSL(rng(), 0.12 + rng() * 0.22, 0.72 + rng() * 0.22);
      body.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const cloned = mats.map((m) => {
          const c = m.clone();
          c.color = tint.clone();
          return c;
        });
        o.material = Array.isArray(o.material) ? cloned : cloned[0];
      });

      // Mixamo glTF exports stand on y=0 at scale 1, so the height comes from a plain uniform scale
      // around the feet. Measuring a bounding box here was what made earlier versions giant: a skinned
      // mesh reports its unskinned geometry, so the normaliser divided by almost zero.
      const height = 0.93 + rng() * 0.16;
      const unit = tpl.unit || 1;
      body.scale.setScalar(unit * height);
      body.position.y = -tpl.minY * unit * height;
      group.add(body);

      // start most of the crowd within sight of the player's start so the street looks lived in,
      // and put one person right beside the opening camera so the street reads as busy at a glance
      // Start the crowd down the street from the opening camera: the sidewalk is off to the side of a
      // camera looking straight down the road, so people have to be 15-40 m ahead to be in the shot.
      const z = 36 - i * 6 + rng() * 4;
      group.position.set(lane.x, 0, z);
      group.rotation.y = lane.dir > 0 ? 0 : Math.PI;
      scene.add(group);

      const shadow = makeContactShadow(1.35, 1.35, 0.4);
      shadow.position.y = 0.02;
      group.add(shadow);

      const mixer = new THREE.AnimationMixer(body);
      const action = mixer.clipAction(walk.clip);
      action.play();
      action.timeScale = 0.95 + rng() * 0.4;
      action.time = rng() * walk.clip.duration;

      peds.push({
        group, body, mixer, action, tpl: tpl.name, height: +(1.72 * height).toFixed(2),
        speed: 1.0 + rng() * 0.85, dir: lane.dir, lane,
      });
    }
  }

  return {
    update(dt) {
      for (const p of peds) {
        p.mixer.update(dt);
        p.group.position.z += p.speed * dt * p.dir;
        if (p.group.position.z > 140) p.group.position.z = -140;
        if (p.group.position.z < -140) p.group.position.z = 140;
      }
    },
    count: () => peds.length,
    debug: () => peds.map((p) => ({
      tpl: p.tpl, h: p.height, x: +p.group.position.x.toFixed(1), z: +p.group.position.z.toFixed(1),
      dir: p.dir, running: p.action.isRunning(),
    })),
    // test hooks: put a person in front of the player's car, and read their feet so a still frame
    // can prove the legs are actually striding
    near(i = 0, dx = 1.8, dz = -6) {
      const p = peds[i];
      if (!p) return 'none';
      p.group.position.set(dx, 0, dz);
      return 'ok';
    },
    advance(i = 0, dt = 0.25) {
      const p = peds[i];
      if (!p) return 'none';
      p.mixer.update(dt);
      return this.feet(i);
    },
    info(i = 0) {
      const p = peds[i];
      if (!p) return 'none';
      const out = { group: p.group.position.toArray().map((n) => +n.toFixed(2)), bodyScale: +p.body.scale.x.toFixed(3), bodyPos: p.body.position.toArray().map((n) => +n.toFixed(2)), meshes: [] };
      p.body.traverse((o) => {
        if (!o.isMesh || out.meshes.length > 2) return;
        const v = new THREE.Vector3();
        o.getWorldPosition(v);
        out.meshes.push({
          name: o.name, visible: o.visible, world: v.toArray().map((n) => +n.toFixed(2)),
          scale: +o.getWorldScale(new THREE.Vector3()).x.toFixed(3),
          mat: o.material && o.material.type, opacity: o.material && o.material.opacity,
          transparent: o.material && o.material.transparent, side: o.material && o.material.side,
          radius: o.geometry && o.geometry.boundingSphere ? +o.geometry.boundingSphere.radius.toFixed(2) : null,
        });
      });
      return out;
    },
    feet(i = 0) {
      const p = peds[i];
      if (!p) return 'none';
      const out = {};
      p.body.traverse((o) => {
        if (/foot$/i.test(o.name)) {
          const v = new THREE.Vector3();
          o.getWorldPosition(v);
          out[o.name.replace(/^.*?([^:]*)$/, '$1')] = +(v.y - p.group.position.y).toFixed(3);
        }
      });
      return out;
    },
  };
}
