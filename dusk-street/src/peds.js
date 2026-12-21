// People on the sidewalks. Every body type carries its own walk clip, and heights are measured from the
// model's own bounds, so different rigs (the Mixamo soldier, the Quaternius civilians) all end up the
// same height standing on the same pavement. Borrowing one rig's clips onto another is what broke
// Michelle (her bind pose inverted), so nothing is retargeted here any more.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { clone as cloneSkeleton } from '../vendor/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from '../vendor/addons/libs/meshopt_decoder.module.js';
import { mulberry32 } from './util.js';
import { stylePerson, mergePerson, measurePerson, pick, SKIN_TONES, HAIR_COLORS, SHIRT_COLORS, PANTS_COLORS } from './person.js';

// One family of bodies for the whole street, including the player: the realistic Mixamo soldier next to
// these low-poly people read as two different games in one shot. These rigs face +Z, the game's forward.
const MODELS = [
  './assets/peds/casual-male.glb',
  './assets/peds/casual2-male.glb',
  './assets/peds/casual-bald.glb',
  './assets/peds/casual-female.glb',
  './assets/peds/casual3-female.glb',
  './assets/peds/worker.glb',
  './assets/peds/suit.glb',
  './assets/peds/punk.glb',
  './assets/peds/punk2.glb',
];

const CROSS_Z = [-44, 16, 44];

// Body-level props: a carrier bag in one hand or a backpack on the back, so the crowd walking toward you
// is not the same silhouette three times over. Picked by index, never by rng, so the draw sequence, and
// with it every body, colour, lane and speed, stays exactly as it shipped.
const BAG_GEO = new THREE.BoxGeometry(0.24, 0.34, 0.09);
const BAG_STRAP_GEO = new THREE.BoxGeometry(0.035, 0.32, 0.022);
const BAG_MATS = [0x6b3a3a, 0x2c3440, 0x8a6a48, 0xb9b3a4].map((c) => new THREE.MeshStandardMaterial({
  color: c, roughness: 0.95, metalness: 0.0,
}));
// The backpack is a rounded capsule, not a box: a flat quad on the back reads as a hole in the body,
// not as a bag. Dark grey rather than black, flattened front to back, with a pocket, a top flap and two
// straps over the shoulders, so it reads as something hanging on the back from a few metres away.
const PACK_GEO = new THREE.CapsuleGeometry(0.14, 0.16, 4, 10);
const PACK_MAT = new THREE.MeshStandardMaterial({ color: 0x3d4550, roughness: 0.9, metalness: 0.03 });
const POCKET_GEO = new THREE.BoxGeometry(0.16, 0.12, 0.055);
const POCKET_MAT = new THREE.MeshStandardMaterial({ color: 0x4c5561, roughness: 0.92, metalness: 0.02 });
const STRAP_GEO = new THREE.BoxGeometry(0.05, 0.17, 0.042);
const STRAP_MAT = new THREE.MeshStandardMaterial({ color: 0x20262d, roughness: 0.92, metalness: 0.02 });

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

function pickWalk(animations) {
  const walk = animations.find((a) => /(^|[|_ ])walk$/i.test(a.name)) || animations.find((a) => /walk/i.test(a.name) && !/carry/i.test(a.name));
  if (!walk) return null;
  const clip = walk.clone();
  clip.tracks = clip.tracks.filter((t) => t.name.endsWith('.quaternion'));
  return clip.tracks.length ? clip : null;
}

// standing people breathe: every body ships an Idle clip, so a shopkeeper or a person waiting for the bus
// is animated instead of frozen in the rest pose
function pickIdle(animations) {
  const idle = (animations || []).find((a) => /(^|[|_ ])idle$/i.test(a.name));
  if (!idle) return null;
  const clip = idle.clone();
  clip.tracks = clip.tracks.filter((t) => t.name.endsWith('.quaternion'));
  return clip.tracks.length ? clip : null;
}

// sitting down is its own clip on every body and it ends settled in the seat. Unlike the walk and idle
// clips this one keeps its position tracks: the hips drop, and that drop is the whole point of it.
function pickSit(animations) {
  const sit = (animations || []).find((a) => /(^|[|_ ])sit(_?down|ting)?$/i.test(a.name));
  return sit ? sit.clone() : null;
}

function findHips(body) {
  let found = null;
  body.traverse((o) => { if (!found && o.isBone && /hips/i.test(o.name)) found = o; });
  return found;
}

function findHead(body) {
  let exact = null;
  let loose = null;
  body.traverse((o) => {
    if (!o.isBone) return;
    if (/^head$/i.test(o.name)) exact = exact || o;
    else if (!loose && /head/i.test(o.name)) loose = o;
  });
  return exact || loose;
}

const UP = new THREE.Vector3(0, 1, 0);
const lookYaw = new WeakMap();
const qParent = new THREE.Quaternion();
const qWorld = new THREE.Quaternion();
const qInv = new THREE.Quaternion();

// a glance at the player. The mixer rewrites the head bone every frame, so this is applied on top of
// the animated pose: rotate about the parent's own up axis, eased in and out, and clamped so nobody
// stares. Costs a few quaternion multiplies for people who are close enough to matter.
function lookAtPlayer(bone, group, playerPos, dt, maxYaw) {
  if (!bone || !bone.parent || !playerPos) return;
  const dx = playerPos.x - group.position.x;
  const dz = playerPos.z - group.position.z;
  const dist = Math.hypot(dx, dz);
  let target = 0;
  if (dist > 0.5 && dist < 6.5) {
    let rel = Math.atan2(dx, dz) - group.rotation.y;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    // only people the player is actually beside or in front of: a glance, not a head on a swivel
    if (Math.abs(rel) < 1.9) {
      const near = Math.min(1, (6.5 - dist) / 3.5);
      target = Math.max(-maxYaw, Math.min(maxYaw, rel)) * near;
    }
  }
  const state = lookYaw.get(bone) || { yaw: 0 };
  state.yaw += (target - state.yaw) * (1 - Math.exp(-5 * dt));
  lookYaw.set(bone, state);
  if (Math.abs(state.yaw) < 0.004) return;
  bone.parent.getWorldQuaternion(qParent);
  qWorld.setFromAxisAngle(UP, state.yaw);
  qInv.copy(qParent).invert();
  bone.quaternion.premultiply(qInv.multiply(qWorld).multiply(qParent));
}

export function spawnPeds(scene, { count = 6, seed = 424242, maxModels = 99 } = {}) {
  const rng = mulberry32(seed);
  const peds = [];
  let mergedParts = 0;
  const idlers = [];
  // the queue at a bus stop: they stand facing the road, and when the bus comes in they turn to watch it
  const waiters = [];
  const sitters = [];
  const seatedGroups = [];
  const templates = [];
  const readyFns = [];
  let ready = false;
  let done = 0;
  const step = () => { done += 1; if (done >= MODELS.length) fill(); };

  MODELS.forEach((url, index) => {
    // a phone only downloads the first few bodies: the rest are variety, not function, and the
    // street still reads as a crowd with five
    if (index >= maxModels) { step(); return; }
    // the Quaternius people are EXT_meshopt_compression; without the decoder they load as nothing
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(url, (g) => {
      try {
        stripLights(g.scene);
        g.scene.rotation.y = 0;
        // the model's own bounds are the only honest ruler across rigs: bones are named differently
        // and skinned geometry reports its bind-pose box, which is what we want here
        const { scale, foot } = measurePerson(g.scene);
        const walk = pickWalk(g.animations || []);
        templates[index] = {
          name: url.split('/').pop().replace('.glb', ''),
          root: g.scene,
          unit: scale,
          minY: foot,
          walk,
          idle: pickIdle(g.animations || []),
          sit: pickSit(g.animations || []),
        };
      } catch (err) {
        console.warn('ped template failed', url, err && err.message);
      }
      step();
    }, undefined, () => step());
  });

  function fill() {
    ready = true;
    const usable = templates.filter((t) => t && t.walk);
    if (!usable.length) return;
    for (let i = 0; i < count; i++) {
      // every fifth person crosses the road instead of walking along it: a street where nobody ever
      // steps off the pavement reads like a diorama
      const crossing = i % 5 === 3;
      const lane = LANES[i % LANES.length];
      const tpl = usable[i % usable.length];
      const group = new THREE.Group();
      const body = cloneSkeleton(tpl.root);

      body.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.frustumCulled = false;
      });
      stylePerson(body, {
        shirt: pick(SHIRT_COLORS, rng),
        pants: pick(PANTS_COLORS, rng),
        skin: pick(SKIN_TONES, rng),
        hair: pick(HAIR_COLORS, rng),
      });
      mergedParts += mergePerson(body);

      const height = 0.94 + rng() * 0.14;
      const k = tpl.unit * height;
      // build, not just height: index-derived so the rng stream, and with it every body, colour, lane
      // and speed that already shipped, stays byte-identical. A crowd of one width reads as clones.
      const girth = 0.92 + ((i * 7) % 5) * 0.04;
      body.scale.set(k * girth, k, k * girth);
      body.position.y = -tpl.minY * k;
      group.add(body);

      // start the crowd down the street from the opening camera: the sidewalk sits off to the side of a
      // camera looking straight down the road, so people have to be 15-40 m ahead to be in the shot
      const z = 34 - i * 3.2 + rng() * 2;
      // the three painted crosswalks, not the middle of the road
      const crossZ = CROSS_Z[i % CROSS_Z.length];
      const crossDir = i % 2 === 0 ? 1 : -1;
      group.position.set(crossing ? -lane.x : lane.x, 0, crossing ? crossZ : z);
      group.rotation.y = crossing ? (crossDir > 0 ? Math.PI / 2 : -Math.PI / 2) : (lane.dir > 0 ? 0 : Math.PI);
      scene.add(group);

      const shadow = makeContactShadow(1.35, 1.35, 0.4);
      shadow.position.y = 0.02;
      group.add(shadow);

      const mixer = new THREE.AnimationMixer(body);
      const action = mixer.clipAction(tpl.walk);
      action.play();
      const speed = 1.0 + rng() * 0.85;
      // keep the stride in step with the ground speed so nobody moonwalks
      action.timeScale = (0.85 + rng() * 0.3) * (speed / 1.4);
      action.time = rng() * tpl.walk.duration;

      peds.push({
        group, body, mixer, action, head: findHead(body), tpl: tpl.name, height: +(1.72 * height).toFixed(2),
        speed, dir: crossing ? crossDir : lane.dir, lane, crossing,
        baseX: group.position.x, side: 0,
      });
      // the prop rides the group, not a hand bone: bone-attached props have failed to show on this
      // render path before, a child of the root always shows. One in three people carries something.
      const n = peds.length - 1;
      if (n % 3 === 1) {
        // a flat tote on a strap, not a cube in the hand: a box at knee height reads as a box, and
        // the strap is what tells the eye it is something carried
        const bagMat = BAG_MATS[Math.floor(n / 3) % BAG_MATS.length];
        const bag = new THREE.Mesh(BAG_GEO, bagMat);
        bag.name = 'propBag';
        bag.position.set(0.3, 0.6, 0.05);
        bag.castShadow = true;
        group.add(bag);
        const bagStrap = new THREE.Mesh(BAG_STRAP_GEO, bagMat);
        bagStrap.name = 'propBagStrap';
        bagStrap.position.set(0.3, 0.9, 0.05);
        bagStrap.rotation.z = -0.12;
        group.add(bagStrap);
      } else if (n % 3 === 2) {
        // a rig scaled by the body's own height, so the pack sits on the shoulders of a short ped and a
        // tall one alike instead of floating at one fixed height
        const rig = new THREE.Group();
        rig.name = 'propPack';
        rig.scale.setScalar(height);
        group.add(rig);
        const pack = new THREE.Mesh(PACK_GEO, PACK_MAT);
        pack.position.set(0, 1.19, -0.36);
        pack.scale.set(1, 1, 1);
        pack.castShadow = true;
        rig.add(pack);
        const pocket = new THREE.Mesh(POCKET_GEO, POCKET_MAT);
        pocket.position.set(0, 1.12, -0.49);
        pocket.castShadow = true;
        rig.add(pocket);
        for (const sx of [-1, 1]) {
          const strap = new THREE.Mesh(STRAP_GEO, STRAP_MAT);
          strap.position.set(sx * 0.105, 1.4, -0.14);
          strap.rotation.x = 0.5;
          strap.castShadow = true;
          rig.add(strap);
        }
      }
    }
    for (const fn of readyFns) { try { fn(); } catch (e) { console.warn('peds ready cb', e && e.message); } }
  }

  // a still person from the same family: shopkeepers, stall holders, anyone who stands. Same bodies,
  // same colours and same height ruler as the crowd, so the inside of a shop belongs to the street.
  function stand(rng, opts = {}) {
    const usable = templates.filter((t) => t);
    if (!usable.length) return null;
    const tpl = usable[Math.floor(rng() * usable.length) % usable.length];
    const group = new THREE.Group();
    const body = cloneSkeleton(tpl.root);
    body.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.frustumCulled = false;
    });
    stylePerson(body, {
      shirt: pick(SHIRT_COLORS, rng),
      pants: pick(PANTS_COLORS, rng),
      skin: pick(SKIN_TONES, rng),
      hair: pick(HAIR_COLORS, rng),
    });
      mergedParts += mergePerson(body);
    const height = 0.95 + rng() * 0.09;
    const k = tpl.unit * height;
    body.scale.setScalar(k);
    body.position.y = -tpl.minY * k;
    group.add(body);
    const shadow = makeContactShadow(1.2, 1.2, 0.4);
    shadow.position.y = 0.02;
    group.add(shadow);
    // a body that is going to walk uses the walk clip instead of the idle one
    const clip = (opts.clip === 'walk' && tpl.walk) ? tpl.walk : (tpl.idle || tpl.walk);
    if (clip) {
      const mixer = new THREE.AnimationMixer(body);
      const action = mixer.clipAction(clip);
      action.play();
      action.timeScale = 0.85 + rng() * 0.3;
      action.time = rng() * clip.duration;
      idlers.push({ mixer, group, head: findHead(body) });
      group.userData.mixer = mixer;
    }
    return group;
  }

  // somebody sitting on a bench. Each rig drops its hips by a different amount inside the clip, so the
  // body is placed by where its hips actually land rather than by its feet: pose the clip, read the
  // hips, then put the group where that point sits on the seat.
  function seat(bench, rng) {
    const usable = templates.filter((t) => t && t.sit);
    if (!usable.length) return null;
    const tpl = usable[Math.floor(rng() * usable.length) % usable.length];
    const group = new THREE.Group();
    const body = cloneSkeleton(tpl.root);
    body.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.frustumCulled = false;
    });
    stylePerson(body, {
      shirt: pick(SHIRT_COLORS, rng),
      pants: pick(PANTS_COLORS, rng),
      skin: pick(SKIN_TONES, rng),
      hair: pick(HAIR_COLORS, rng),
    });
      mergedParts += mergePerson(body);
    const height = 0.95 + rng() * 0.09;
    const k = tpl.unit * height;
    body.scale.setScalar(k);
    body.position.y = -tpl.minY * k;
    group.add(body);
    const shadow = makeContactShadow(1.0, 1.0, 0.32);
    shadow.position.y = 0.02;
    group.add(shadow);

    const mixer = new THREE.AnimationMixer(body);
    const action = mixer.clipAction(tpl.sit);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    action.time = tpl.sit.duration * 0.97;
    action.paused = true;
    mixer.update(0.0001);

    group.position.set(0, 0, 0);
    group.rotation.y = 0;
    group.updateMatrixWorld(true);
    const hip = findHips(body);
    const hp = hip ? hip.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 0.45 * k, 0);

    const rot = bench.rot || 0;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    // sit a little deeper into the seat, away from the road, so the legs stay clear of the walking lane
    const tx = bench.x - sin * 0.1;
    const tz = bench.z - cos * 0.1;
    const seatY = (bench.seatY || 0.67) + 0.09;
    group.rotation.y = rot;
    group.position.set(tx - (hp.x * cos + hp.z * sin), seatY - hp.y, tz - (-hp.x * sin + hp.z * cos));
    group.updateMatrixWorld(true);

    sitters.push({
      mixer, action, group, head: findHead(body),
      base: tpl.sit.duration * 0.93, amp: tpl.sit.duration * 0.05,
      phase: rng() * Math.PI * 2, t: 0,
    });
    group.userData.sitting = true;
    group.userData.hipY = +seatY.toFixed(2);
    group.userData.hipWorldY = hip ? +hip.getWorldPosition(new THREE.Vector3()).y.toFixed(2) : null;
    seatedGroups.push(group);
    return group;
  }

  let lastTicked = 0;
  let dashCount = 0;
  let bumpCount = 0;
  // far from the camera a walking skeleton costs the same as one right in front of it. Anything past
  // this distance keeps moving but stops animating, which is what makes a bigger crowd affordable.
  const ANIM_RANGE = 45;
  function inRange(x, z, pp) {
    if (!pp) return true;
    const dx = x - pp.x;
    const dz = z - pp.z;
    return dx * dx + dz * dz < ANIM_RANGE * ANIM_RANGE;
  }

  // The crowd is the biggest single cost in a frame: every body is a handful of skinned meshes and each
  // one is drawn a second time into the sun's shadow map, whether it is standing on top of the player or
  // thirty metres up the block. Only bodies close enough for their shadow to read keep a shadow.
  const SHADOW_RANGE = 24;
  const shadowBodies = [];
  let shadowT = 0;
  function collectShadowBodies() {
    shadowBodies.length = 0;
    for (const list of [peds, idlers, sitters, waiters]) {
      for (const e of list) {
        const g = e && (e.group || e);
        if (!g || !g.traverse) continue;
        const meshes = [];
        g.traverse((o) => { if ((o.isMesh || o.isSkinnedMesh) && o.castShadow) meshes.push(o); });
        if (meshes.length) shadowBodies.push({ group: g, meshes, on: true });
      }
    }
  }
  function shadowCull(pp, force) {
    if (!pp) return;
    if (force || shadowBodies.length !== peds.length + idlers.length + sitters.length + waiters.length) collectShadowBodies();
    const px = pp.x;
    const pz = pp.z;
    const r2 = SHADOW_RANGE * SHADOW_RANGE;
    for (const b of shadowBodies) {
      const dx = b.group.position.x - px;
      const dz = b.group.position.z - pz;
      const on = dx * dx + dz * dz < r2;
      if (on !== b.on) {
        b.on = on;
        for (const m of b.meshes) m.castShadow = on;
      }
    }
  }

  return {
    stand,
    seat,
    // register somebody as waiting at a stop, so the bus gets their attention
    waitAt(group) {
      if (group) waiters.push({ group, base: group.rotation.y, turn: 0 });
      return group;
    },
    ready: () => ready,
    shadowCull: (pp, force) => shadowCull(pp, force),
    shadowCasters: () => shadowBodies.reduce((n, b) => n + (b.on ? 1 : 0), 0),
    shadowRestore: () => { for (const b of shadowBodies) { if (!b.on) { b.on = true; for (const m of b.meshes) m.castShadow = true; } } },
    onReady(fn) { if (ready) { try { fn(); } catch (e) { console.warn('peds ready cb', e && e.message); } } else readyFns.push(fn); },
    update(dt, opts = {}) {
      let ticked = 0;
      // four times a second is enough for a shadow that appears at 24 m, and cheap
      shadowT += dt;
      if (opts.playerPos && shadowT > 0.25 && !opts.noShadowCull) { shadowT = 0; shadowCull(opts.playerPos); }
      // the bus: everybody waiting at a stop turns toward it as it comes in, and turns back when it goes
      const bus = opts.bus;
      for (const w of waiters) {
        let want = 0;
        if (bus) {
          const dz = Math.abs(bus.z - w.group.position.z);
          const near = Math.max(0, 1 - Math.max(0, dz - 4) / 14);
          if (near > 0.01) {
            let rel = Math.atan2(bus.x - w.group.position.x, bus.z - w.group.position.z) - w.base;
            while (rel > Math.PI) rel -= Math.PI * 2;
            while (rel < -Math.PI) rel += Math.PI * 2;
            want = Math.max(-0.85, Math.min(0.85, rel)) * near;
          }
        }
        w.turn += (want - w.turn) * (1 - Math.exp(-3.2 * dt));
        w.group.rotation.y = w.base + w.turn;
      }
      for (const it of idlers) {
        if (!inRange(it.group.position.x, it.group.position.z, opts.playerPos)) continue;
        it.mixer.update(dt);
        lookAtPlayer(it.head, it.group, opts.playerPos, dt, 0.7);
        ticked++;
      }
      for (const s of sitters) {
        if (!inRange(s.group.position.x, s.group.position.z, opts.playerPos)) continue;
        // the clip is held paused at its settled end pose, and the time drifts a few percent back and
        // forth inside that tail: a seated person shifts their weight instead of freezing like a statue
        s.t += dt;
        s.action.time = s.base + Math.sin(s.t * 0.5 + s.phase) * s.amp;
        s.mixer.update(dt);
        lookAtPlayer(s.head, s.group, opts.playerPos, dt, 0.7);
        ticked++;
      }
      for (const p of peds) {
        if (inRange(p.group.position.x, p.group.position.z, opts.playerPos)) {
          p.mixer.update(dt);
          lookAtPlayer(p.head, p.group, opts.playerPos, dt, 0.45);
          ticked++;
        }
        if (p.flinch) {
          // a horn nearby: they stop for a beat and turn to look at the car, then go back to walking
          p.flinch.t -= dt;
          const k = 1 - Math.exp(-9 * dt);
          const want = p.flinch.t > 0.3 ? p.flinch.yaw : p.flinch.base;
          let rel = want - p.group.rotation.y;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          p.group.rotation.y += rel * k;
          if (p.flinch.t <= 0 && Math.abs(rel) < 0.06) {
            p.group.rotation.y = p.flinch.base;
            p.flinch = null;
          }
          continue;
        }
        // a car bearing down on somebody: they break and get out of its path toward the nearest kerb,
        // then carry on. Only while it is actually moving at them, so a parked car does not empty the
        // pavement, and with a cooldown so one pass does not send the same person running twice.
        const cv = opts.car;
        if (p.dashCool > 0) p.dashCool = Math.max(0, p.dashCool - dt);
        if (!p.dash && cv && cv.speed > 1.6 && !(p.dashCool > 0)) {
          const ddx = p.group.position.x - cv.x;
          const ddz = p.group.position.z - cv.z;
          const dd = Math.hypot(ddx, ddz);
          if (dd < 7.5 && dd > 0.01) {
            const ahead = (ddx * Math.sin(cv.yaw) + ddz * Math.cos(cv.yaw)) / dd;
            if (ahead > 0.45) {
              p.dash = { t: 1.1, dir: p.group.position.x >= 0 ? 1 : -1 };
              p.dashCool = 2.2;
              dashCount++;
            }
          }
        }
        if (p.dash) {
          p.dash.t -= dt;
          const want = Math.atan2(cv.x - p.group.position.x, cv.z - p.group.position.z);
          let rel = want - p.group.rotation.y;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          p.group.rotation.y += rel * (1 - Math.exp(-10 * dt));
          if (p.crossing) {
            p.group.position.x = Math.max(-10.2, Math.min(10.2, p.group.position.x + 3.4 * dt * p.dash.dir));
          } else {
            p.baseX = Math.max(-10.2, Math.min(10.2, p.baseX + 3.4 * dt * p.dash.dir));
            p.group.position.x = p.baseX + p.side;
          }
          if (p.dash.t <= 0) {
            p.group.rotation.y = p.crossing ? (p.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (p.dir > 0 ? 0 : Math.PI);
            p.dash = null;
          }
          continue;
        }
        if (p.crossing) {
          // step off the curb only into a gap: waiting anywhere on the pavement stalled them for most
          // of the time, so the wait is only at the edge of the road itself
          const atCurb = Math.abs(p.group.position.x) < 8.0;
          // the crossing at the junction has a light, and there they walk on the red for cars and wait
          // on the green; the other two crossings have no signal and are still gap-by-gap
          const lit = opts.signalZ !== undefined && Math.abs(p.group.position.z - opts.signalZ) < 3.5;
          if (atCurb && lit && opts.signal && opts.signal !== 'red') continue;
          if (atCurb && !lit && opts.carNear && opts.carNear(p.group.position.x, p.group.position.z, 5.0)) continue;
          // hurry across the road itself, so nobody is still in the lane when the cars get their green
          p.group.position.x += p.speed * (Math.abs(p.group.position.x) > 8.0 ? 1.05 : 1.6) * dt * p.dir;
          if (p.group.position.x > 10.5) { p.group.position.x = 10.5; p.dir = -p.dir; p.group.rotation.y = Math.PI / 2; }
          if (p.group.position.x < -10.5) { p.group.position.x = -10.5; p.dir = -p.dir; p.group.rotation.y = -Math.PI / 2; }
          continue;
        }
        // the player walking right into somebody: he stops, turns to him and puts a hand up for a beat,
        // then goes back to walking. The sideways shuffle below still runs when he is only close by.
        const toPlayer = opts.playerPos
          ? Math.hypot(p.group.position.x - opts.playerPos.x, p.group.position.z - opts.playerPos.z)
          : Infinity;
        if (!p.bump && toPlayer < 0.95 && (p.bumpCool || 0) <= 0) {
          p.bump = {
            t: 0.95,
            base: p.group.rotation.y,
            yaw: Math.atan2(opts.playerPos.x - p.group.position.x, opts.playerPos.z - p.group.position.z),
          };
          p.bumpCool = 2.6;
          bumpCount++;
        }
        if (p.bumpCool > 0) p.bumpCool = Math.max(0, p.bumpCool - dt);
        if (p.bump) {
          p.bump.t -= dt;
          const k = 1 - Math.exp(-9 * dt);
          const goal = p.bump.t > 0.4 ? p.bump.yaw : p.bump.base;
          let rel = goal - p.group.rotation.y;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          p.group.rotation.y += rel * k;
          if (p.bump.t <= 0) {
            p.group.rotation.y = p.bump.base;
            p.bump = null;
          }
          continue;
        }
        // the player walking into somebody: they step aside a little instead of being walked through.
        // The offset is a damped sideways shift that springs back to the lane once he is past.
        let want = 0;
        const pp = opts.playerPos;
        if (pp) {
          const dx = p.group.position.x - pp.x;
          const dz = p.group.position.z - pp.z;
          const d = Math.hypot(dx, dz);
          if (d < 1.5) want = (dx >= 0 ? 1 : -1) * 0.55 * (1 - d / 1.5);
        }
        p.side += (want - p.side) * Math.min(1, dt * 4);
        p.group.position.x = p.baseX + p.side;
        p.group.position.z += p.speed * dt * p.dir;
        if (p.group.position.z > 140) p.group.position.z = -140;
        if (p.group.position.z < -140) p.group.position.z = 140;
      }
      lastTicked = ticked;
    },
    count: () => peds.length,
    crowd: () => peds.concat(idlers, sitters).map((p, i) => ({ i, x: +p.group.position.x.toFixed(2), z: +p.group.position.z.toFixed(2) })),
    // the nearest person within reach, for the talk button: walkers, the ones standing about and the
    // ones sitting, all of them, because a street where only some people answer is worse than none
    nearPerson(x, z, r = 2.4) {
      const all = peds.concat(idlers, sitters);
      let best = null;
      let bd = r * r;
      for (let i = 0; i < all.length; i++) {
        const g = all[i] && all[i].group;
        if (!g) continue;
        const dx = g.position.x - x;
        const dz = g.position.z - z;
        const d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = { i, x: +g.position.x.toFixed(2), z: +g.position.z.toFixed(2) }; }
      }
      return best;
    },
    // turn that person to the player for a moment: the same hold a horn uses, so they stop and look
    turnTo(i, x, z) {
      const all = peds.concat(idlers, sitters);
      const p = all[i];
      if (!p || !p.group) return false;
      const yaw = Math.atan2(x - p.group.position.x, z - p.group.position.z);
      if (p.flinch !== undefined) p.flinch = { t: 2.6, base: p.group.rotation.y, yaw };
      else p.group.rotation.y = yaw;
      return true;
    },
    // test hook: how many skeletons were actually animated on the last update
    stats: () => ({ ticked: lastTicked, total: peds.length + idlers.length + sitters.length, crowd: peds.length, merged: mergedParts }),
    // test hook: how far a bus-stop waiter has turned to watch the bus
    waits: () => waiters.map((w) => +w.turn.toFixed(3)),
    // a horn: everyone walking within reach stops and turns toward the car for a moment
    honkAt(x, z, radius = 9) {
      let n = 0;
      for (const p of peds) {
        if (p.crossing || p.flinch) continue;
        const dx = x - p.group.position.x;
        const dz = z - p.group.position.z;
        if (Math.hypot(dx, dz) > radius) continue;
        p.flinch = { yaw: Math.atan2(dx, dz), base: p.group.rotation.y, t: 0.85 };
        n++;
      }
      return n;
    },
    // test hook: who is currently stopped and turned toward a horn
    flinchState: () => peds.map((p, i) => (p.flinch
      ? { i, t: +p.flinch.t.toFixed(2), turned: +(p.group.rotation.y - p.flinch.base).toFixed(3) }
      : null)).filter(Boolean),
    // test hook: how many people have jumped out of the car's path, and who is moving right now
    dashes: () => dashCount,
    dashState: () => peds.map((p, i) => (p.dash ? { i, t: +p.dash.t.toFixed(2), x: +p.group.position.x.toFixed(2) } : null)).filter(Boolean),
    // test hook: how many times the player has walked into somebody, and who is reacting right now
    bumps: () => bumpCount,
    bumpState: () => peds.map((p, i) => (p.bump
      ? { i, t: +p.bump.t.toFixed(2), turned: +(p.group.rotation.y - p.bump.base).toFixed(3) }
      : null)).filter(Boolean),
    // test hook: how far a walker has shifted sideways out of his lane
    aside: (i = 0) => (peds[i] ? +peds[i].side.toFixed(3) : null),
    // test hook: how far a walker's head is turned relative to the way the body faces
    headYaw(i = 0) {
      const p = peds[i];
      if (!p || !p.head) return null;
      const q = new THREE.Quaternion();
      p.head.getWorldQuaternion(q);
      const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
      let rel = e.y - p.group.rotation.y;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      return { rel: +rel.toFixed(3) };
    },
    // test hook: where each seated body ended up, and where its hips really are in the world
    seated: () => seatedGroups.map((g) => ({
      x: +g.position.x.toFixed(2), y: +g.position.y.toFixed(2), z: +g.position.z.toFixed(2),
      rot: +g.rotation.y.toFixed(2), seatY: g.userData.hipY, hipWorldY: g.userData.hipWorldY,
    })),
    // how close the nearest walking body is, for the crowd murmur
    nearestDist(x, z) {
      let best = Infinity;
      for (const p of peds) {
        const dx = p.group.position.x - x;
        const dz = p.group.position.z - z;
        const d = dx * dx + dz * dz;
        if (d < best) best = d;
      }
      return Math.sqrt(best);
    },
    debug: () => peds.map((p) => ({
      tpl: p.tpl, h: p.height, x: +p.group.position.x.toFixed(1), z: +p.group.position.z.toFixed(1),
      dir: p.dir, crossing: !!p.crossing, running: p.action.isRunning(),
    })),
    // test hooks
    near(i = 0, dx = 1.8, dz = -6) {
      const p = peds[i];
      if (!p) return 'none';
      p.group.position.set(dx, 0, dz);
      return 'ok';
    },
    // one of every body type in a row, facing the camera, for a visual check of height and orientation
    line(z = 42, gap = 2.6, x0 = -6.5) {
      peds.forEach((p, i) => {
        p.group.position.set(x0 + i * gap, 0, z);
        p.group.rotation.y = Math.PI;
      });
      return peds.map((p) => ({ tpl: p.tpl, h: p.height, x: +p.group.position.x.toFixed(1) }));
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
      const out = { tpl: p.tpl, group: p.group.position.toArray().map((n) => +n.toFixed(2)), bodyScale: +p.body.scale.x.toFixed(3), bodyPos: p.body.position.toArray().map((n) => +n.toFixed(2)), meshes: [] };
      const box = new THREE.Box3().setFromObject(p.group);
      out.box = { size: box.getSize(new THREE.Vector3()).toArray().map((n) => +n.toFixed(2)), min: box.min.toArray().map((n) => +n.toFixed(2)) };
      const bv = new THREE.Vector3();
      let headY = null; let footY = null;
      p.body.traverse((o) => {
        if (!o.isBone) return;
        o.getWorldPosition(bv);
        if (/head/i.test(o.name)) headY = Math.max(headY === null ? -1e9 : headY, bv.y);
        if (/foot|toe/i.test(o.name)) footY = Math.min(footY === null ? 1e9 : footY, bv.y);
      });
      out.headY = headY === null ? null : +headY.toFixed(2);
      out.footY = footY === null ? null : +footY.toFixed(2);
      p.body.traverse((o) => {
        if (!o.isMesh || out.meshes.length > 3) return;
        const v = new THREE.Vector3();
        o.getWorldPosition(v);
        out.meshes.push({ name: o.name, visible: o.visible, world: v.toArray().map((n) => +n.toFixed(2)), mat: o.material && o.material.type });
      });
      return out;
    },
    feet(i = 0) {
      const p = peds[i];
      if (!p) return 'none';
      const out = {};
      p.body.traverse((o) => {
        if (/foot/i.test(o.name)) {
          const v = new THREE.Vector3();
          o.getWorldPosition(v);
          out[o.name] = +(v.y - p.group.position.y).toFixed(3);
        }
      });
      return out;
    },
  };
}
