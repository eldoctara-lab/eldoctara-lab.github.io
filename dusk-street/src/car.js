// The car: a low-poly coupe built from an extruded profile, plus arcade driving physics.
import * as THREE from 'three';
import { clamp, lerp, damp } from './util.js';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/libs/meshopt_decoder.module.js';

const WHEEL_R = 0.34;

function profileGeometry(points, width, bevel = 0.05) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
    curveSegments: 3,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// Swaps the hand-built body for the CC0 Kenney sedan once it loads.
function loadSedan(model) {
  const urls = ['./assets/sedan.glb', 'https://models.codelove.in/library/car-kit/sedan.glb'];
  const attempt = (i) => {
    if (i >= urls.length) return;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(urls[i], (gltf) => {
      const root = gltf.scene;
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const k = 4.35 / Math.max(size.z, size.x, 0.001);
      root.scale.setScalar(k);
      const box2 = new THREE.Box3().setFromObject(root);
      root.position.y -= box2.min.y;
      root.position.x -= (box2.min.x + box2.max.x) / 2;
      root.position.z -= (box2.min.z + box2.max.z) / 2;
      root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

      // The kit ships one matte atlas material for the whole car. Give the body a real paint layer so the
      // sky and the street lamps reflect in it; wheels keep the flat material so the rubber stays matte.
      const paintCache = new Map();
      root.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const onWheel = /wheel/i.test(o.name) || (o.parent && /wheel/i.test(o.parent.name || ''));
        if (onWheel || !o.material.map) return;
        const key = o.material.map.uuid;
        if (!paintCache.has(key)) {
          paintCache.set(key, new THREE.MeshPhysicalMaterial({
            map: o.material.map,
            color: 0xffffff,
            metalness: 0.42,
            roughness: 0.36,
            clearcoat: 0.55,
            clearcoatRoughness: 0.22,
            envMapIntensity: 0.95,
          }));
        }
        o.material = paintCache.get(key);
      });

      const wheels = [];
      const wheelNodes = [];
      root.traverse((o) => { if (/^wheel/i.test(o.name)) wheelNodes.push(o); });
      for (const node of wheelNodes) {
        const parent = node.parent;
        const pivot = new THREE.Group();
        pivot.position.copy(node.position);
        parent.add(pivot);
        node.position.set(0, 0, 0);
        pivot.add(node);
        wheels.push({ pivot, spin: node, front: /front/i.test(node.name) });
      }

      model.group.add(root);
      model.proceduralBody.visible = false;
      for (const w of model.proceduralWheels) w.pivot.visible = false;
      model.body = root;
      model.wheels = wheels;
      model.sedan = root;
    }, undefined, (err) => { console.warn('sedan load failed', urls[i], err && err.message ? err.message : String(err)); attempt(i + 1); });
  };
  attempt(0);
}

export function createCarModel({ color = 0xb8342a } = {}) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const paint = new THREE.MeshStandardMaterial({ color, metalness: 0.72, roughness: 0.26, envMapIntensity: 1.35 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a0e15, metalness: 0.9, roughness: 0.08, envMapIntensity: 1.7 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x111318, metalness: 0.35, roughness: 0.7 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xcfd6e0, metalness: 1, roughness: 0.18, envMapIntensity: 1.5 });

  const hull = new THREE.Mesh(
    profileGeometry([
      [2.02, 0.30], [2.16, 0.54], [2.10, 0.80], [1.70, 0.90], [0.60, 0.96],
      [-0.70, 0.98], [-1.70, 0.94], [-2.06, 0.80], [-2.12, 0.52], [-2.00, 0.30],
    ], 1.84, 0.07),
    paint
  );
  hull.castShadow = true;
  hull.receiveShadow = true;
  body.add(hull);

  const cabin = new THREE.Mesh(
    profileGeometry([
      [0.62, 0.92], [0.10, 1.33], [-0.72, 1.35], [-1.44, 0.94],
    ], 1.56, 0.05),
    glass
  );
  cabin.castShadow = true;
  body.add(cabin);

  // roof panel in body colour so the glass reads as windows
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.07, 0.92), paint);
  roof.position.set(0, 1.36, -0.34);
  roof.castShadow = true;
  body.add(roof);

  // A/B pillars
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.1), paint);
    pillar.position.set(side * 0.76, 1.14, 0.34);
    pillar.rotation.x = -0.55;
    body.add(pillar);
    const pillar2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.12), paint);
    pillar2.position.set(side * 0.76, 1.14, -1.2);
    pillar2.rotation.x = 0.5;
    body.add(pillar2);
    // mirror
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.1), trim);
    mirror.position.set(side * 0.98, 1.0, 0.5);
    body.add(mirror);
  }

  // bumpers / grille / lights
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 0.06), trim);
  grille.position.set(0, 0.62, 2.11);
  body.add(grille);

  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6, toneMapped: false });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x3a0a08, emissive: 0xff2a12, emissiveIntensity: 1.4, roughness: 0.4 });
  for (const side of [-1, 1]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.05), headMat);
    head.position.set(side * 0.58, 0.76, 2.13);
    body.add(head);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.13, 0.06), tailMat);
    tail.position.set(side * 0.56, 0.82, -2.12);
    body.add(tail);
  }

  // rear bumper, plate and side skirts give the body some structure
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.24, 0.14), trim);
  bumper.position.set(0, 0.46, -2.14);
  body.add(bumper);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.03), new THREE.MeshStandardMaterial({ color: 0xd9dde4, roughness: 0.6, metalness: 0.1 }));
  plate.position.set(0, 0.66, -2.16);
  body.add(plate);
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 2.5), trim);
    skirt.position.set(side * 0.92, 0.36, -0.1);
    body.add(skirt);
  }

  // wheels
  const tireGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.26, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.205, 0.205, 0.265, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.28, 8);
  hubGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.92, metalness: 0.02 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x9aa4b1, metalness: 0.95, roughness: 0.28, envMapIntensity: 1.2 });

  const wheels = [];
  for (const [x, z, front] of [[-0.82, 1.32, true], [0.82, 1.32, true], [-0.82, -1.34, false], [0.82, -1.34, false]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, WHEEL_R, z);
    const spin = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    const hub = new THREE.Mesh(hubGeo, chrome);
    spin.add(tire, rim, hub);
    pivot.add(spin);
    group.add(pivot);
    wheels.push({ pivot, spin, front });
  }

  // headlight beam
  const beam = new THREE.SpotLight(0xffe3b4, 95, 48, 0.42, 0.8, 1.7);
  beam.position.set(0, 0.72, 2.9);
  beam.target.position.set(0, 0.0, 16);
  beam.castShadow = false;
  // Parent the beam to the car group, not the procedural body: the body is hidden once the sedan model
  // loads, and a light under a hidden object stops lighting anything.
  group.add(beam);
  group.add(beam.target);

  // tail lamps are lit all the time, not only under braking: at dusk a car with dark lenses behind you
  // reads as switched off, and this is the face of the car the driver looks at for the whole drive
  const brakeMat = new THREE.MeshBasicMaterial({ color: 0xc4170a, toneMapped: false });
  for (const sx of [-0.62, 0.62]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.15, 0.05), brakeMat);
    bar.position.set(sx, 0.84, -2.2);
    group.add(bar);
  }
  const headLampMat = new THREE.MeshBasicMaterial({ color: 0xfff2d0, toneMapped: false });
  for (const sx of [-0.62, 0.62]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.04), headLampMat);
    lamp.position.set(sx, 0.72, 2.16);
    group.add(lamp);
  }

  const model = { group, body, wheels, tailMat, beam, paint, proceduralBody: body, proceduralWheels: wheels, brakeMat };
  loadSedan(model);
  return model;
}

export class Car {
  constructor(opts = {}) {
    const model = createCarModel(opts);
    this.model = model;
    this.group = model.group;
    this.pos = new THREE.Vector3(0, 0, 0);
    this.yaw = 0;
    this.speed = 0;
    this.steer = 0;
    this.slip = 0;
    this.wheelSpin = 0;
    this.latAccel = 0;
    this.longAccel = 0;
    this.roll = 0;
    this.pitch = 0;
    this.bump = 0;
    this.bumpV = 0;
    this.occupied = false;
    this.forward = new THREE.Vector3(0, 0, 1);
    this.right = new THREE.Vector3(-1, 0, 0);
    // indicators: four amber lamps on the corners of the body, off until you steer. A car that turns
    // without them is a slab sliding sideways; the blink is the one thing at night that says which way
    // it is going before the body has moved.
    this.blinkT = 0;
    this.indicator = 0;      // 0 none, 1 left, -1 right
    this.indicatorHold = 0;
    this.indicatorLamps = [];
    this.lampsPlaced = false;
    const amberMat = new THREE.MeshBasicMaterial({ color: 0xffa321, toneMapped: false });
    for (const sx of [-1, 1]) {
      for (const sz of [1, -1]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.05), amberMat);
        lamp.position.set(sx * 0.72, 0.66, sz * 2.12);
        lamp.visible = false;
        this.group.add(lamp);
        this.indicatorLamps.push({ mesh: lamp, side: sx });
      }
    }
    this.syncTransform();
  }

  place(x, z, yaw) {
    this.pos.set(x, 0, z);
    this.yaw = yaw;
    this.speed = 0;
    this.syncTransform();
  }

  syncTransform() {
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
  }

  get speedKmh() { return Math.abs(this.speed) * 3.6; }

  update(dt, input, colliders) {
    const throttle = clamp(input.throttle, -1, 1);
    const brake = clamp(input.brake, 0, 1);
    const steerInput = clamp(input.steer, -1, 1);
    const handbrake = !!input.handbrake;

    const prevSpeed = this.speed;
    const maxSpeed = 52;

    let accel = 0;
    if (throttle > 0.02) {
      accel += throttle * 11.5 * (1 - Math.abs(this.speed) / maxSpeed);
    } else if (throttle < -0.02) {
      if (this.speed > 0.6) accel += throttle * 17;           // brake
      else accel += throttle * 5.0 * (1 - Math.abs(this.speed) / 13); // reverse
    }
    if (brake > 0.02 && Math.abs(this.speed) > 0.15) {
      accel -= Math.sign(this.speed) * brake * 20;
    }
    // rolling resistance + drag
    accel -= this.speed * 0.09 + Math.sign(this.speed) * this.speed * this.speed * 0.0032;
    if (handbrake) accel -= Math.sign(this.speed) * 9;

    this.speed += accel * dt;
    if (throttle === 0 && Math.abs(this.speed) < 0.08) this.speed = 0;
    if (this.speed > maxSpeed) this.speed = maxSpeed;
    if (this.speed < -12) this.speed = -12;

    // steering: less lock the faster you go
    const speedAbs = Math.abs(this.speed);
    const maxSteer = lerp(0.58, 0.13, clamp(speedAbs / 32, 0, 1));
    this.steer = damp(this.steer, steerInput * maxSteer, 9, dt);

    const grip = handbrake ? 0.42 : 1;
    const yawRate = (this.speed / 2.66) * Math.tan(this.steer) * 0.92 * grip;
    this.yaw += yawRate * dt;

    // a touch of lateral slide so fast corners feel like a car, not a train
    const targetSlip = yawRate * this.speed * (handbrake ? 0.16 : 0.055);
    this.slip = damp(this.slip, targetSlip, handbrake ? 3.2 : 6.5, dt);

    this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.right.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));

    this.pos.addScaledVector(this.forward, this.speed * dt);
    this.pos.addScaledVector(this.right, this.slip * dt);
    if (Math.abs(this.speed) < 0.3 && throttle === 0) this.slip = 0;
    this.pos.x = clamp(this.pos.x, -70, 70);
    this.pos.z = clamp(this.pos.z, -190, 190);

    this.resolveCollisions(colliders);

    // body attitude
    this.latAccel = yawRate * this.speed;
    this.longAccel = (this.speed - prevSpeed) / Math.max(dt, 1e-4);
    this.roll = damp(this.roll, clamp(this.latAccel * 0.0075, -0.10, 0.10), 8, dt);
    this.pitch = damp(this.pitch, clamp(-this.longAccel * 0.0032, -0.06, 0.06), 7, dt);

    // suspension bump on impacts
    this.bumpV += -this.bump * 90 * dt - this.bumpV * 9 * dt;
    this.bump += this.bumpV * dt;

    this.wheelSpin += (this.speed / WHEEL_R) * dt;

    this.syncTransform();
    this.model.body.rotation.z = this.roll;
    this.model.body.rotation.x = this.pitch;
    this.model.body.position.y = this.bump;
    for (const w of this.model.wheels) {
      w.spin.rotation.x = this.wheelSpin;
      if (w.front) w.pivot.rotation.y = this.steer * 1.15;
    }
    const braking = brake > 0.05 || handbrake || (throttle < -0.02 && this.speed > 0.6);
    this.model.tailMat.emissiveIntensity = braking ? 4.2 : 1.1;
    if (this.model.brakeMat) this.model.brakeMat.color.setHex(braking ? 0xff4a24 : 0xc4170a);

    // the indicators: steering picks a side, and the side stays on for a second after you straighten up
    // so a completed lane change still reads. 2.2 blinks a second, half a cycle on.
    if (steerInput > 0.25) { this.indicator = -1; this.indicatorHold = 1.1; }
    else if (steerInput < -0.25) { this.indicator = 1; this.indicatorHold = 1.1; }
    else if (this.indicatorHold > 0) this.indicatorHold = Math.max(0, this.indicatorHold - dt);
    else this.indicator = 0;
    if (this.indicator !== 0) this.blinkT += dt;
    else this.blinkT = 0;
    const on = this.indicator !== 0 && (this.blinkT % 0.45) < 0.225;
    // the lamps sit on the corners of whatever body is actually there: the sedan model is wider and
    // longer than the procedural box, so the first pass put all four inside the bodywork
    if (!this.lampsPlaced && this.model.body) {
      const box = new THREE.Box3().setFromObject(this.model.body);
      const size = box.getSize(new THREE.Vector3());
      const halfW = size.x * 0.5 * 0.97;
      const halfL = size.z * 0.5 * 0.97;
      const ly = box.min.y + size.y * 0.52;
      for (const l of this.indicatorLamps) {
        l.mesh.position.set(Math.sign(l.mesh.position.x) * halfW, ly, Math.sign(l.mesh.position.z) * halfL);
      }
      this.lampsPlaced = true;
    }
    for (const l of this.indicatorLamps) l.mesh.visible = on && Math.sign(l.side) === this.indicator;
  }

  resolveCollisions(colliders) {
    const r = 1.0;
    for (const c of colliders) {
      const cx = clamp(this.pos.x, c.minX, c.maxX);
      const cz = clamp(this.pos.z, c.minZ, c.maxZ);
      const dx = this.pos.x - cx;
      const dz = this.pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        const d = Math.sqrt(d2);
        let nx, nz;
        if (d < 1e-4) {
          // centre inside the box: push out along the shallowest axis
          const toLeft = this.pos.x - c.minX, toRight = c.maxX - this.pos.x;
          const toBack = this.pos.z - c.minZ, toFront = c.maxZ - this.pos.z;
          const m = Math.min(toLeft, toRight, toBack, toFront);
          nx = m === toLeft ? -1 : m === toRight ? 1 : 0;
          nz = m === toBack ? -1 : m === toFront ? 1 : 0;
          this.pos.x += nx * (m + r);
          this.pos.z += nz * (m + r);
        } else {
          nx = dx / d; nz = dz / d;
          const push = r - d;
          this.pos.x += nx * push;
          this.pos.z += nz * push;
        }
        const impact = Math.abs(this.speed);
        this.speed *= 0.35;
        this.slip *= 0.3;
        if (impact > 3) this.bumpV += Math.min(0.9, impact * 0.03);
      }
    }
  }

  // world position of the driver door, for getting out
  doorPosition(out = new THREE.Vector3()) {
    out.copy(this.pos).addScaledVector(this.right, 1.78);
    out.y = 0;
    return out;
  }
}

export function makeParkedCar(color) {
  const m = createCarModel({ color });
  m.beam.visible = false;
  m.tailMat.emissiveIntensity = 0.25;
  return m.group;
}
