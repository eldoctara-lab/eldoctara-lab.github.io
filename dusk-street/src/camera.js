// Third-person camera: orbit on foot, spring chase in the car.
import * as THREE from 'three';
import { clamp, damp, lerp } from './util.js';

// 2D segment/AABB entry test in the ground plane, padded by `pad`
function segmentHit(ox, oz, dx, dz, c, pad = 0.25) {
  let tmin = 0;
  let tmax = 1;
  const axes = [[ox, dx, c.minX - pad, c.maxX + pad], [oz, dz, c.minZ - pad, c.maxZ + pad]];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-6) {
      if (o < lo || o > hi) return Infinity;
      continue;
    }
    let t1 = (lo - o) / d;
    let t2 = (hi - o) / d;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}

// Keep the lens out of the car bodywork. Walking up to the car and pressing ENTER put the camera 4.3 m
// behind a man standing at the driver's door, which is inside the car: the first frame of the drive was
// the inside of a red roof filling the screen. Anything inside the car's footprint is pushed out through
// the nearest face, so the camera slides around the body instead of cutting through it.
function pushOutOfCar(p, car, pad = 0.4) {
  if (!car || !car.pos) return;
  const dx = p.x - car.pos.x;
  const dz = p.z - car.pos.z;
  if (dx * dx + dz * dz > 36) return;                 // only anywhere near the car
  if (p.y > 2.1) return;                              // above the roof is fine
  const cy = Math.cos(car.yaw), sy = Math.sin(car.yaw);
  let lx = dx * cy - dz * sy;
  let lz = dx * sy + dz * cy;
  const hx = 1.12 + pad;
  const hz = 2.5 + pad;
  if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) return;
  const px = hx - Math.abs(lx);
  const pz = hz - Math.abs(lz);
  if (px < pz) lx = (lx < 0 ? -1 : 1) * hx;
  else lz = (lz < 0 ? -1 : 1) * hz;
  p.x = car.pos.x + lx * cy + lz * sy;
  p.z = car.pos.z - lx * sy + lz * cy;
}

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'foot';
    this.yaw = Math.PI;
    this.pitch = -0.10;
    this.userYaw = 0;
    this.userPitch = 0;
    this.lookIdle = 99;
    this.pos = new THREE.Vector3(0, 2.4, 8);
    this.look = new THREE.Vector3(0, 1.4, 0);
    this.fov = 60;
    this.roll = 0;
    this.initialised = false;
    this.tmpDir = new THREE.Vector3();
    this.tmpPos = new THREE.Vector3();
    this.blend = 0;
    this.blendFrom = new THREE.Vector3();
  }

  addLook(dx, dy) {
    this.userYaw = clamp(this.userYaw - dx * 0.0034, -2.6, 2.6);
    this.userPitch = clamp(this.userPitch - dy * 0.0026, -0.7, 0.5);
    this.lookIdle = 0;
  }

  setMode(mode) {
    const prev = this.mode;
    this.mode = mode;
    this.userYaw = 0;
    this.userPitch = 0;
    this.lookIdle = 99;
    // getting in: hold the lens where it is for half a second and let it swing round behind the car
    // instead of snapping there, so the cut from walking to driving is one move rather than a jump
    this.blend = mode === 'car' && prev !== 'car' ? 0.5 : 0;
    if (this.blend > 0) this.blendFrom.copy(this.pos);
  }

  update(dt, { player, car, colliders, walls, indoor, vehicles }) {
    this.lookIdle += dt;
    if (this.mode === 'car' && this.lookIdle > 2.4) {
      this.userYaw = damp(this.userYaw, 0, 1.5, dt);
      this.userPitch = damp(this.userPitch, 0, 1.5, dt);
    }

    let target = new THREE.Vector3();
    let dist;
    let lambda = 9;
    let baseYaw = this.yaw;
    let basePitch = this.pitch;

    if (this.mode === 'car') {
      const speed = Math.abs(car.speed);
      baseYaw = car.yaw;
      // the faster the car, the higher the lens rides: at speed a low, close chase view fills the frame
      // with the car's own roof instead of the street
      basePitch = -0.09 - clamp(speed * 0.005, 0, 0.10);
      target.copy(car.pos).add(new THREE.Vector3(0, 1.0, 0));
      target.addScaledVector(car.forward, 1.7 + speed * 0.15);
      dist = 8.4 + speed * 0.22;
      // a hard launch used to leave the chase camera inside the car for a moment: the follow stiffens
      // with speed so the camera keeps up when the car pulls away
      lambda = 8.5 + clamp(speed, 0, 30) * 0.55;
    } else {
      // indoors the camera has to come in close: a 4 m room cannot hold a 4 m boom, and the wall test
      // was pulling it all the way back to the doorway, so you looked at the shop through the door
      // indoors the look point sits above the player's head: it drops the character into the lower
      // third of the frame and shows the room, instead of filling the middle with the back of a head
      target.copy(player.pos).add(new THREE.Vector3(0, indoor ? 1.62 : 1.42, 0));
      dist = indoor ? 2.9 : 4.35;
      lambda = indoor ? 16 : 13;
      // indoors the camera looks down over the player's shoulder: the head drops into the lower third
      // and the counter, the keeper and the shelves stay visible above it
      if (indoor) basePitch -= 0.2;
      // drift the camera behind the player once they have been walking a moment
      if (this.lookIdle > 1.2 && player.speed > 0.7) {
        let d = player.yaw - this.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.yaw += d * (1 - Math.exp(-2.0 * dt));
      }
    }

    // the stored yaw/pitch are the foot-mode base; user look is added on top and never fed back
    const viewYaw = baseYaw + this.userYaw;
    const viewPitch = clamp(basePitch + this.userPitch, -1.2, 0.9);
    this.viewYaw = viewYaw;
    this.viewPitch = viewPitch;
    const dir = this.tmpDir.set(
      Math.sin(viewYaw) * Math.cos(viewPitch),
      Math.sin(viewPitch),
      Math.cos(viewYaw) * Math.cos(viewPitch)
    ).normalize();

    const desired = this.tmpPos.copy(target).addScaledVector(dir, -dist);
    if (desired.y < 0.45) desired.y = 0.45;
    // indoors, slide the camera off the player's centre line: shoulder height in a narrow room means
    // the back of the player's head covers half the shop. Only when that spot is clear of walls, or the
    // camera ends up jammed in a door jamb with a wall across half the screen.
    if (indoor && this.mode !== 'car') {
      // try both shoulders and a shorter step before giving up: in a narrow room the first side is
      // often the wall, and falling straight back to the centre line put the player's head over the shop
      const clear = (o) => {
        const ox = desired.x + Math.cos(viewYaw) * o;
        const oz = desired.z - Math.sin(viewYaw) * o;
        return !(walls || colliders || []).some((c) => ox > c.minX - 0.35 && ox < c.maxX + 0.35
          && oz > c.minZ - 0.35 && oz < c.maxZ + 0.35);
      };
      for (const o of [0.78, -0.78, 0.5, -0.5]) {
        if (!clear(o)) continue;
        desired.x += Math.cos(viewYaw) * o;
        desired.z -= Math.sin(viewYaw) * o;
        break;
      }
    }

    // Keep walls from being cut through. Testing only the camera's own position was not enough: standing
    // inside a shop put the wall between the camera and the player and you saw straight through it.
    const blockers = walls || colliders;
    if (blockers && blockers.length) {
      const steps = 5;
      for (let i = 0; i < steps; i++) {
        let inside = false;
        for (const c of blockers) {
          if (desired.x > c.minX - 0.4 && desired.x < c.maxX + 0.4 && desired.z > c.minZ - 0.4 && desired.z < c.maxZ + 0.4) {
            inside = true;
            break;
          }
        }
        if (!inside) break;
        desired.lerp(target, 0.28);
      }
      const ox = target.x;
      const oz = target.z;
      const dx = desired.x - ox;
      const dz = desired.z - oz;
      let hit = Infinity;
      for (const c of blockers) {
        const t = segmentHit(ox, oz, dx, dz, c, 0.3);
        if (t < hit) hit = t;
      }
      if (Number.isFinite(hit) && hit < 1) {
        const t = Math.max(0.15, hit - 0.06);
        desired.set(ox + dx * t, target.y + (desired.y - target.y) * t, oz + dz * t);
      }
    }

    if (!this.initialised) {
      this.pos.copy(desired);
      this.look.copy(target);
      this.initialised = true;
    }

    this.pos.x = damp(this.pos.x, desired.x, lambda, dt);
    this.pos.y = damp(this.pos.y, desired.y, lambda, dt);
    this.pos.z = damp(this.pos.z, desired.z, lambda, dt);
    this.look.x = damp(this.look.x, target.x, lambda * 1.35, dt);
    this.look.y = damp(this.look.y, target.y, lambda * 1.35, dt);
    this.look.z = damp(this.look.z, target.z, lambda * 1.35, dt);

    // the get-in move is the damped chase itself (about half a second at lambda 8.5); what it needed was
    // a floor under the path, so the push-out keeps every frame of that swing outside the bodywork
    if (this.blend > 0) this.blend = Math.max(0, this.blend - dt);
    pushOutOfCar(this.pos, car);

    // a hard pull away used to drag the lens into the bodywork: whatever the frame rate, the chase
    // camera is never allowed closer than the boom length to the car itself
    if (this.mode === 'car') {
      const bx = this.pos.x - car.pos.x;
      const bz = this.pos.z - car.pos.z;
      const back = Math.hypot(bx, bz);
      const MINBACK = 6.4;
      if (back > 0.05 && back < MINBACK) {
        const k = (MINBACK - back) / back;
        this.pos.x += bx * k;
        this.pos.z += bz * k;
        if (this.pos.y < 2.3) this.pos.y = 2.3;
      }
    }

    // traffic in the way: at 6.2 s of the demo a bus overtook and the boom sat inside it for a quarter
    // of a second, so a frame of the clip was a sheet of bus panel. If the line from the car to the lens
    // crosses a moving body, the boom pulls in to just short of it and lifts a little, the way a chase
    // camera does, instead of the lens ending up inside the bodywork.
    if (this.mode === 'car' && vehicles && vehicles.length) {
      const ox = car.pos.x;
      const oz = car.pos.z;
      const dx = this.pos.x - ox;
      const dz = this.pos.z - oz;
      let t = 1;
      let topY = 0;
      for (let i = 0; i < vehicles.length; i++) {
        const h = segmentHit(ox, oz, dx, dz, vehicles[i], 0.55);
        if (h < t) { t = h; topY = vehicles[i].top || 0; }
      }
      if (t < 1) {
        // never pull in so far that the car's own roof fills the frame: a quarter of the boom is close
        // enough to read as "camera in the car", which is exactly what this clip must not show
        const k = Math.max(0.82, t - 0.05);
        this.pos.x = ox + dx * k;
        this.pos.z = oz + dz * k;
        // roof height is fine for a car; a truck is taller than that, so the lens has to clear its
        // roof or it ends up inside the box looking at the back of a panel
        const lift = Math.max(2.35 - (2.35 - this.pos.y) * k, topY + 0.45);
        if (lift > this.pos.y) this.pos.y = lift;
        if (this.pos.y < 2.0) this.pos.y = 2.0;
      }
    }
    this.camera.position.copy(this.pos);

    // a little shake at speed, a little lean in the corners
    const speed = this.mode === 'car' ? Math.abs(car.speed) : 0;
    if (speed > 22) {
      const s = (speed - 22) * 0.00035;
      this.camera.position.x += Math.sin(performance.now() * 0.045) * s;
      this.camera.position.y += Math.sin(performance.now() * 0.061) * s * 0.8;
    }

    this.camera.lookAt(this.look);

    const targetRoll = this.mode === 'car' ? clamp(-car.latAccel * 0.0022, -0.05, 0.05) : 0;
    this.roll = damp(this.roll, targetRoll, 6, dt);
    if (Math.abs(this.roll) > 0.0005) this.camera.rotateZ(this.roll);

    // indoors a wide lens does the job the boom cannot: the rooms are 7 m deep, so the camera
    // sits about 2 m behind the player and a 60 degree lens fills the frame with the back of a head
    const targetFov = this.mode === 'car' ? 62 + clamp(speed, 0, 44) * 0.30 : (indoor ? 74 : 60);
    this.fov = damp(this.fov, targetFov, 4, dt);
    if (Math.abs(this.camera.fov - this.fov) > 0.02) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
