// The person on foot: a simple humanoid with a walk cycle that reads at a glance.
import * as THREE from 'three';
import { clamp, damp, lerp } from './util.js';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';

const SKIN = 0xc98d63;
const JACKET = 0x2b3a55;
const PANTS = 0x1c2230;
const SHOE = 0x0e1014;
const HAIR = 0x17130f;

function capsule(r, len, mat, yOffset) {
  const geo = new THREE.CapsuleGeometry(r, len, 4, 8);
  geo.translate(0, yOffset, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

export class Player {
  constructor() {
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);

    const skinMat = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.72, metalness: 0.02 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: JACKET, roughness: 0.82, metalness: 0.02 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: PANTS, roughness: 0.88, metalness: 0.02 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: SHOE, roughness: 0.6, metalness: 0.08 });
    const hairMat = new THREE.MeshStandardMaterial({ color: HAIR, roughness: 0.9 });

    // torso
    const torsoGeo = new THREE.CapsuleGeometry(0.19, 0.34, 4, 10);
    torsoGeo.scale(1.0, 1.0, 0.72);
    const torso = new THREE.Mesh(torsoGeo, jacketMat);
    torso.position.y = 1.28;
    torso.castShadow = true;
    this.body.add(torso);

    const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.1, 4, 10), pantsMat);
    hips.position.y = 1.02;
    hips.scale.set(1, 1, 0.8);
    hips.castShadow = true;
    this.body.add(hips);

    // head
    this.head = new THREE.Group();
    this.head.position.y = 1.62;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.112, 16, 12), skinMat);
    skull.scale.set(1, 1.12, 1.02);
    skull.castShadow = true;
    this.head.add(skull);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    hair.position.y = 0.012;
    this.head.add(hair);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 8), skinMat);
    neck.position.y = -0.14;
    this.head.add(neck);
    this.body.add(this.head);

    // arms
    const armGeo = new THREE.CapsuleGeometry(0.062, 0.30, 4, 8);
    armGeo.translate(0, -0.20, 0);
    const handGeo = new THREE.SphereGeometry(0.062, 8, 6);
    this.arms = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.235, 1.44, 0);
      const arm = new THREE.Mesh(armGeo, jacketMat);
      arm.castShadow = true;
      const hand = new THREE.Mesh(handGeo, skinMat);
      hand.position.y = -0.40;
      pivot.add(arm, hand);
      pivot.rotation.z = side * 0.08;
      this.body.add(pivot);
      this.arms.push({ pivot, side });
    }

    // legs with knees
    const thighGeo = new THREE.CapsuleGeometry(0.078, 0.30, 4, 8);
    thighGeo.translate(0, -0.19, 0);
    const shinGeo = new THREE.CapsuleGeometry(0.068, 0.30, 4, 8);
    shinGeo.translate(0, -0.19, 0);
    const shoeGeo = new THREE.BoxGeometry(0.12, 0.09, 0.26);
    shoeGeo.translate(0, -0.02, 0.05);
    this.legs = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.105, 0.98, 0);
      const thigh = new THREE.Mesh(thighGeo, pantsMat);
      thigh.castShadow = true;
      const knee = new THREE.Group();
      knee.position.y = -0.38;
      const shin = new THREE.Mesh(shinGeo, pantsMat);
      shin.castShadow = true;
      const shoe = new THREE.Mesh(shoeGeo, shoeMat);
      shoe.position.y = -0.38;
      shoe.castShadow = true;
      knee.add(shin, shoe);
      hip.add(thigh, knee);
      this.body.add(hip);
      this.legs.push({ hip, knee, side });
    }

    this.mixer = null;
    this.actions = {};
    this.current = null;
    this.modelReady = false;
    this.loadCharacter();

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.phase = 0;
    this.speed = 0;
    this.grounded = 0;
    this.syncTransform();
  }

  place(x, z, yaw = 0) {
    this.pos.set(x, 0, z);
    this.yaw = yaw;
    this.vel.set(0, 0, 0);
    this.speed = 0;
    this.syncTransform();
  }

  syncTransform() {
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
  }

  update(dt, moveDir, run, colliders, visible = true) {
    // moveDir is a world-space unit-ish vector from the camera-relative input
    const target = new THREE.Vector3(moveDir.x, 0, moveDir.z);
    const inputLen = Math.min(1, target.length());
    if (inputLen > 0.001) target.normalize();

    const maxSpeed = run ? 6.3 : 3.35;
    const desired = target.multiplyScalar(maxSpeed * inputLen);
    this.vel.x = damp(this.vel.x, desired.x, inputLen > 0.01 ? 11 : 14, dt);
    this.vel.z = damp(this.vel.z, desired.z, inputLen > 0.01 ? 11 : 14, dt);
    this.speed = Math.hypot(this.vel.x, this.vel.z);

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pos.x = clamp(this.pos.x, -70, 70);
    this.pos.z = clamp(this.pos.z, -190, 190);
    this.resolveCollisions(colliders);

    if (this.speed > 0.25) {
      const targetYaw = Math.atan2(this.vel.x, this.vel.z);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * (1 - Math.exp(-12 * dt));
    }

    this.animate(dt);
    this.syncTransform();
    this.group.visible = visible;
  }

  resolveCollisions(colliders) {
    const r = 0.42;
    for (const c of colliders) {
      const cx = clamp(this.pos.x, c.minX, c.maxX);
      const cz = clamp(this.pos.z, c.minZ, c.maxZ);
      const dx = this.pos.x - cx;
      const dz = this.pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        const d = Math.sqrt(d2) || 0.0001;
        this.pos.x += (dx / d) * (r - d);
        this.pos.z += (dz / d) * (r - d);
        this.vel.multiplyScalar(0.4);
      }
    }
  }

  loadCharacter() {
    // The soldier rig is the one that survives the borrowed mocap clips. Michelle's bind pose does not:
    // her bones come out inverted (head below the feet), which rendered as a stretched figure standing
    // on top of the car. Until that retarget is solved properly, the player wears the soldier body.
    this.loadSoldier(0);
  }

  loadCivilian(i) {
    const urls = ['./assets/civilian.glb', 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/models/gltf/Michelle.glb'];
    if (i >= urls.length) return;
    new GLTFLoader().load(urls[i], (g) => this.mountModel(g, true), undefined, () => this.loadCivilian(i + 1));
  }

  loadSoldier(i) {
    const urls = ['./assets/character.glb', 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/models/gltf/Soldier.glb'];
    if (i >= urls.length) return;
    new GLTFLoader().load(urls[i], (g) => this.mountModel(g, false), undefined, () => this.loadSoldier(i + 1));
  }

  // Borrows the walk/run/idle mocap clips from the Mixamo soldier rig; both share mixamorig bone names.
  borrowClips() {
    const urls = ['./assets/character.glb', 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/models/gltf/Soldier.glb'];
    const attempt = (i) => {
      if (i >= urls.length) { this.modelReady = true; return; }
      new GLTFLoader().load(urls[i], (g) => {
        this.addClips(g.animations);
        this.setAction('Idle', 0);
        this.modelReady = true;
      }, undefined, () => attempt(i + 1));
    };
    attempt(0);
  }

  addClips(clips) {
    for (const raw of clips) {
      if (!/^(idle|walk|run)$/i.test(raw.name)) continue;
      const clip = raw.clone();
      clip.tracks = clip.tracks.filter((t) => t.name.endsWith('.quaternion'));
      const a = this.mixer.clipAction(clip);
      this.actions[clip.name] = a;
      a.enabled = true;
      a.setEffectiveWeight(0);
      a.play();
    }
  }

  mountModel(gltf, isCivilian) {
    const model = gltf.scene;
    model.rotation.y = Math.PI;
    const lights = [];
    model.traverse((o) => { if (o.isLight) lights.push(o); });
    for (const l of lights) { if (l.parent) l.parent.remove(l); }
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    if (size.y > 0.01) {
      const k = 1.75 / size.y;
      if (k < 0.4 || k > 2.5) model.scale.multiplyScalar(k);
    }
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = false;
        o.frustumCulled = false;
        if (!isCivilian && o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            if (m.color) m.color.lerp(new THREE.Color(0x93a2b8), 0.6);
            m.roughness = 0.86;
            m.metalness = 0.04;
          }
        }
      }
    });
    this.modelRoot = model;
    this.group.add(model);
    this.body.visible = false;
    this.mixer = new THREE.AnimationMixer(model);
    if (isCivilian) {
      this.borrowClips();
    } else {
      this.addClips(gltf.animations);
      this.setAction('Idle', 0);
      this.modelReady = true;
    }
  }

  setAction(name, fade = 0.2) {
    const next = this.actions[name];
    if (!next || this.current === name) return;
    const prev = this.actions[this.current];
    next.reset();
    next.setEffectiveWeight(1);
    next.fadeIn(fade);
    if (prev) prev.fadeOut(fade);
    this.current = name;
  }

  animate(dt) {
    if (this.mixer) {
      const sp = this.speed;
      const name = sp < 0.35 ? 'Idle' : sp < 3.6 ? 'Walk' : 'Run';
      this.setAction(name, 0.18);
      const a = this.actions[this.current];
      if (a) {
        if (this.current === 'Walk') a.timeScale = clamp(sp / 1.55, 0.6, 1.6);
        else if (this.current === 'Run') a.timeScale = clamp(sp / 4.6, 0.8, 1.5);
        else a.timeScale = 1;
      }
      this.mixer.update(dt);
      return;
    }
    const speedNorm = clamp(this.speed / 6.3, 0, 1);
    const amt = clamp(this.speed / 2.6, 0, 1);
    this.phase += this.speed * dt * 2.05;
    const p = this.phase;
    const swing = 0.62 * amt;
    const bob = Math.abs(Math.sin(p)) * 0.05 * amt;

    for (const leg of this.legs) {
      const s = leg.side;
      const legPhase = p + (s > 0 ? 0 : Math.PI);
      leg.hip.rotation.x = Math.sin(legPhase) * swing;
      const kneeBend = Math.max(0, Math.sin(legPhase + 1.9)) * 1.05 * amt;
      leg.knee.rotation.x = kneeBend;
    }
    for (const arm of this.arms) {
      const armPhase = p + (arm.side > 0 ? Math.PI : 0);
      arm.pivot.rotation.x = Math.sin(armPhase) * swing * 0.8;
      arm.pivot.rotation.z = arm.side * (0.08 + amt * 0.05);
    }

    // idle breathing when standing
    const idle = 1 - amt;
    const breathe = Math.sin(performance.now() * 0.0016) * 0.012 * idle;
    this.body.position.y = bob + breathe;
    this.body.rotation.z = Math.sin(p) * 0.03 * amt;
    this.body.rotation.x = lerp(this.body.rotation.x, amt * 0.06 + (speedNorm > 0.7 ? 0.04 : 0), 0.12);
    this.head.rotation.x = Math.sin(p * 2) * 0.02 * amt;
  }
}
