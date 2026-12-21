// Traffic that actually drives: CC0 car bodies from fleet.js looping along the road in both directions.
// Bodies, paints, speeds and spacing all vary, so the street is not the same car passing twice.
import * as THREE from 'three';
import { loadFleet, makeFleetCar, makeBus, makeScooter, makeBicycle } from './fleet.js';
import { mulberry32, damp } from './util.js';

const PARKED = { x: 5.65, z: -34 };
// where the cab pulls in: the kerb-side lane in front of the shops, clear of the bus stop at z 22
const HAIL = { x: 5.35, z: 6.0 };
const PAINTS = [0x2f4258, 0x6d2f2f, 0x2f5a45, 0x5a4a2f, 0x3a3a44, 0x8a8f96, 0x1f2a3a, 0x6b6f76,
  0xb8942f, 0xc9c6bd, 0x4a6b8a, 0x7a4a6b];

export function spawnTraffic(scene, { count = 4, seed = 909 } = {}) {
  const rng = mulberry32(seed);
  const cars = [];
  loadFleet((models) => {
    if (!models.length) return;
    for (let i = 0; i < count; i++) {
      const dir = i % 2 === 0 ? -1 : 1; // -1 drives away from the start point, +1 comes at the player
      const lane = dir === -1 ? 3.0 + rng() * 0.4 : -3.0 - rng() * 0.4;
      // a different body per car: sedan, van, SUV and truck all take a turn in the lane
      const taxi = i === 1;
      const body = makeFleetCar(models, i, taxi ? 0xd8a11e : PAINTS[i % PAINTS.length], { taxi });
      if (!body) continue;
      body.rotation.y = dir === -1 ? 0 : Math.PI;
      const spread = (i + rng() * 0.6) / count;
      body.position.set(lane, 0, -150 + spread * 300);
      scene.add(body);
      cars.push({
        body,
        dir,
        lane,
        // buses and trucks should not outrun the sedans: keep a spread of speeds
        speed: 7.5 + rng() * 6.5,
      });
    }
    // a delivery scooter: something smaller and quicker than another car, and it drifts between the
    // lane centre and the kerb so the lanes are not two fixed rails
    const scooter = makeScooter();
    scooter.rotation.y = 0;
    scooter.position.set(4.0, 0, -150 + 0.28 * 300);
    scene.add(scooter);
    cars.push({ body: scooter, dir: -1, lane: 4.0, speed: 11.5, len: 1.4, weave: true, weaveT: 0 });
    // one bus on the road as well, so the traffic is not only cars. Built from boxes, so it costs
    // less than another cloned model.
    // a second scooter coming the other way, so the delivery traffic is not one rider alone in one lane
    const scooter2 = makeScooter(0x8a3f2f);
    scooter2.rotation.y = Math.PI;
    scooter2.position.set(-4.0, 0, -150 + 0.5 * 300);
    scene.add(scooter2);
    cars.push({ body: scooter2, dir: 1, lane: -4.0, speed: 10.5, len: 1.4, weave: true, weaveT: 1.7 });
    // a bicycle in the kerb-side lane, slower than the scooters and drifting a little: the street had
    // wheels that were all engine-powered
    const bike = makeBicycle();
    bike.rotation.y = 0;
    bike.position.set(4.6, 0, -150 + 0.14 * 300);
    scene.add(bike);
    cars.push({ body: bike, dir: -1, lane: 4.6, speed: 5.8, len: 1.5, weave: true, weaveT: 0.9, bike: true, spin: 0 });
    // a car left at the kerb with its hazards on: the street had traffic that never stops. Parked in the
    // outer lane against the kerb, clear of the moving lanes, so nothing drives through it.
    const parked = makeFleetCar(models, 3, 0x7f8890);
    if (parked) {
      parked.rotation.y = 0;
      parked.position.set(PARKED.x, 0, PARKED.z);
      scene.add(parked);
      const hazGeo = new THREE.BoxGeometry(0.2, 0.11, 0.06);
      const lamps = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const m = new THREE.Mesh(hazGeo, new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false }));
          m.position.set(sx * 0.72, 0.62, sz * 1.95);
          parked.add(m);
          lamps.push(m);
        }
      }
      parkedLamps = lamps;
      parkedBody = parked;
    }
    // more cars left at the kerb: a single one read as an accident rather than as a street. Five more on
    // fixed spots along both kerbs (a fixed list, no rng draws), turned a hair off the kerb line the way
    // people leave them, all outside the moving lanes so nothing drives through them.
    const parkedGroup = new THREE.Group();
    parkedGroup.name = 'parked';
    // all on the west kerb, noses toward the player: the back of a car left in shadow has nothing on it to
    // read, while a nose carries headlights and a grille
    const PARK_SPOTS = [[-5.65, 52, Math.PI], [-5.65, 30, Math.PI], [-5.65, -20, Math.PI], [-5.65, 6, Math.PI], [-5.65, -30, Math.PI]];
    for (let pi = 0; pi < PARK_SPOTS.length; pi++) {
      const [px, pz, pyaw] = PARK_SPOTS[pi];
      // light paints on purpose: the first pass used the dark colours of the moving traffic and a car left
      // at the kerb at night, seen from behind, came out as a featureless black slab
      const LIGHT_PAINTS = [0x9aa0a8, 0xc9c6bd, 0x5b7a9c, 0xa8a29a, 0x8f9a8a];
      const body = makeFleetCar(models, (pi + 5) % Math.max(1, models.length), LIGHT_PAINTS[pi % LIGHT_PAINTS.length]);
      if (!body) continue;
      body.position.set(px, 0, pz);
      body.rotation.y = pyaw + (pi % 2 === 0 ? 0.03 : -0.04);
      // a dim red on the rear lenses so the back of a parked car still reads as a car and not a wall
      if (body.userData && body.userData.rearMat) body.userData.rearMat.color.setHex(0x6a1f16);
      // and a touch of self-light on the painted panels only: a car left under the shopfront shadow showed
      // its back as one black rectangle, because nothing behind it is lit. Cloned, so the moving traffic
      // keeps its own materials.
      body.traverse(function (m) {
        if (!m.isMesh || !m.material || !m.material.color) return;
        if (m.material.color.getHex() !== LIGHT_PAINTS[pi % LIGHT_PAINTS.length]) return;
        m.material = m.material.clone();
        if (m.material.emissive) m.material.emissive.setHex(0x1c2228);
      });
      parkedGroup.add(body);
    }
    scene.add(parkedGroup);
    if (typeof window !== 'undefined') {
      window.__parked = () => ({ n: parkedGroup.children.length, show: parkedGroup.visible });
      window.__parkedShow = (v) => { parkedGroup.visible = !!v; return parkedGroup.visible; };
    }
    const bus = makeBus();
    bus.rotation.y = 0;
    bus.position.set(3.2, 0, -150 + 0.62 * 300);
    scene.add(bus);
    // it pulls in at the stop on the pavement side and waits there, so the people standing at the
    // shelter have something to wait for
    cars.push({ body: bus, dir: -1, lane: 3.2, speed: 5.6, len: 9.6, stopZ: 22, dwell: 0, stopped: false });
    // a cab that pulls in at the kerb in front of the shops and waits: the street had traffic going
    // somewhere and nothing that ever stopped for anybody. It flashes its hazards and honks once while
    // it sits there, then pulls away again.
    const hail = makeFleetCar(models, 1, 0xd8a21e, { taxi: true });
    if (hail) {
      hail.rotation.y = 0;
      hail.position.set(HAIL.x, 0, -150 + 0.14 * 300);
      scene.add(hail);
      // hazards on the four corners of the body, measured off the model rather than guessed: a lamp
      // placed by hand floated a hand's width clear of the shell and read as a loose cube in the road
      const hb = new THREE.Box3().setFromObject(hail);
      const hs = hb.getSize(new THREE.Vector3());
      const hazGeo = new THREE.BoxGeometry(0.13, 0.09, 0.05);
      const hazMat = new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false });
      const hazLamps = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const m = new THREE.Mesh(hazGeo, hazMat);
          m.position.set(sx * (hs.x / 2 - 0.1), hb.min.y + hs.y * 0.5, sz * (hs.z / 2 - 0.12));
          m.visible = false;
          hail.add(m);
          hazLamps.push(m);
        }
      }
      cars.push({
        body: hail, dir: -1, lane: HAIL.x, speed: 8.4, stopZ: HAIL.z, dwell: 0, stopped: false,
        hail: true, hazLamps, hazT: 0, dwellTime: 7.0,
      });
    }
  });

  // half extents measured once per body at spawn: the camera needs to know what it is allowed to
  // sit inside of, and doing setFromObject on eight meshes every frame is not a cost a weak phone
  // should pay. One Box3 per body, at load.
  for (const c of cars) {
    if (c.hx !== undefined) continue;
    const bb = new THREE.Box3().setFromObject(c.body);
    c.hx = (bb.max.x - bb.min.x) / 2;
    c.hz = (bb.max.z - bb.min.z) / 2;
    // how tall it is, so the camera knows whether lifting to roof height is enough or it has to go
    // over a truck. The market truck is twice the height of a car and the lens sat inside it.
    c.topY = bb.max.y;
  }

  // Headlight pools. At night a car is two bright dots and a dark shape, and the road under it stays
  // black; a warm patch of light on the tarmac in front of each one is what makes the traffic read as
  // moving light rather than as boxes sliding along. One additive quad per body, no light, no shader.
  // The beam, not a puddle: the light is strongest at the bumper and dies as it travels away, so the
  // texture is built per pixel along the length of the quad - peak just past the nose, a long fade to
  // nothing at 13 m - and narrows toward the car so the patch reads as a cone of light instead of a
  // white oval sprayed under the whole body.
  const poolTex = (() => {
    const W = 128, H = 192;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d');
    const img = x.createImageData(W, H);
    for (let py = 0; py < H; py++) {
      // py 0 is the far end of the beam (the canvas top is the quad's far edge), py H-1 is the bumper
      const t = 1 - py / (H - 1);
      const along = Math.pow(1 - t, 1.35);
      const halfW = 0.55 + 0.45 * (1 - t);
      for (let px = 0; px < W; px++) {
        const u = Math.abs(px / (W - 1) - 0.5) * 2 / halfW;
        // a smoothstep shoulder instead of a hard cut: the sides of the beam used to end on a
        // visible line where the falloff hit zero, which read as the edge of a decal.
        let across = 0;
        if (u < 1) {
          const k = Math.min(1, Math.max(0, (u - 0.28) / 0.72));
          across = 1 - k * k * (3 - 2 * k);
        }
        const a = along * across;
        const i = (py * W + px) * 4;
        img.data[i] = 255;
        img.data[i + 1] = 238;
        img.data[i + 2] = 202;
        img.data[i + 3] = Math.round(255 * a * 0.92);
      }
    }
    x.putImageData(img, 0, 0);
    return new THREE.CanvasTexture(c);
  })();
  const carPools = [];
  // Indicators. Traffic here weaves round the car left at the kerb and pulls over for a horn, and it
  // did all of that silently: a car changing its line with no lamp on reads as a bug, not as driving.
  // Four little boxes on the corners, one shared geometry and material, blinking amber, and only the
  // side the car is moving toward lights up.
  const indGeo = new THREE.BoxGeometry(0.09, 0.14, 0.22);
  const indMat = new THREE.MeshBasicMaterial({ color: 0xffa832, toneMapped: false });
  const indCars = [];
  const poolGeo = new THREE.PlaneGeometry(3.4, 13.5);
  // a car sitting at the red light has its headlights on, but they are not doing the work of a car
  // that is moving: a stopped beam is dimmer, and it comes back up as the car pulls away.
  const POOL_ON = 0.55;
  const POOL_STOPPED = 0.16;
  // The fleet models load asynchronously, so the cars do not exist yet when this module is built: the
  // pools are attached on the first update that finds them, once each.
  function addCarPools() {
    for (const c of cars) {
      if (!c.body || c.pooled) continue;
      c.pooled = true;
      const pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({
        map: poolTex, transparent: true, opacity: POOL_ON, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }));
      pool.rotation.x = -Math.PI / 2;
      // the body's local -z is its nose (a dir -1 car carries no yaw and drives toward -z, a dir +1
      // car is turned by PI), so the beam hangs off the nose, not off the boot.
      pool.position.set(0, 0.26, -6.25);
      pool.renderOrder = 1;
      c.body.add(pool);
      c.pool = pool;
      carPools.push(pool);
      const sl = c.body.userData && c.body.userData.sideLamps;
      if (sl) {
        c.ind = [];
        for (const sx of [-1, 1]) {
          for (const zz of [sl.zf, sl.zr]) {
            const m = new THREE.Mesh(indGeo, indMat);
            m.position.set(sx * sl.x, sl.y, zz);
            m.visible = false;
            m.userData.side = sx;
            c.body.add(m);
            c.ind.push(m);
          }
        }
        indCars.push(c);
      }
    }
  }
  if (typeof window !== 'undefined') {
    window.__carPools = () => ({
      n: carPools.length,
      show: carPools.length ? carPools[0].visible : false,
      dim: cars.filter((c) => c.pool && c.pool.material.opacity < POOL_ON * 0.7).length,
      opacities: cars.filter((c) => c.pool).map((c) => +c.pool.material.opacity.toFixed(2)),
    });
    window.__carPoolsShow = (v) => { for (const p of carPools) p.visible = !!v; return carPools.length ? carPools[0].visible : false; };
    window.__indicators = () => ({ n: indCars.length, on: indCars.filter((c) => c.indOn).length, lit: indCars.reduce((a, c) => a + c.ind.filter((m) => m.visible).length, 0) });
  }

  let parkedLamps = [];
  let parkedBody = null;
  let hazT = 0;
  const WRAP = 155;
  const honks = [];
  // one list of the meshes that already cast, per car, so the cull never adds a caster it did not have
  const SHADOW_RANGE = 26;
  let shadowT = 0;
  function cullCarShadows(pp) {
    const r2 = SHADOW_RANGE * SHADOW_RANGE;
    for (const c of cars) {
      const b = c.body;
      if (!b) continue;
      if (!c.castMeshes) {
        c.castMeshes = [];
        b.traverse((o) => { if ((o.isMesh || o.isSkinnedMesh) && o.castShadow) c.castMeshes.push(o); });
        c.shadowOn = true;
      }
      const dx = b.position.x - pp.x;
      const dz = b.position.z - pp.z;
      const on = dx * dx + dz * dz < r2;
      if (on !== c.shadowOn) {
        c.shadowOn = on;
        for (const m of c.castMeshes) m.castShadow = on;
      }
    }
  }

  return {
    // a car that has been stopped by somebody standing in its lane leans on the horn once
    takeHonks: () => honks.splice(0, honks.length),
    // world boxes of the moving bodies and of the parked car, for overlap checks
    boxes: () => cars.map((c) => {
      const b = new THREE.Box3().setFromObject(c.body);
      return { minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z };
    }),
    // horizontal boxes of the traffic near a point, for the camera: the lens is not allowed inside a
    // moving body any more than inside the player's own car
    nearBoxes: (x, z, r = 16) => {
      const out = [];
      for (const c of cars) {
        const bx = c.body.position.x;
        const bz = c.body.position.z;
        if (Math.abs(bx - x) > r + 6 || Math.abs(bz - z) > r + 6) continue;
        const hx = c.hx || 1.1;
        const hz = c.hz || 2.5;
        out.push({ minX: bx - hx, maxX: bx + hx, minZ: bz - hz, maxZ: bz + hz, top: c.topY || 0 });
      }
      if (parkedBody) {
        const bx = parkedBody.position.x;
        const bz = parkedBody.position.z;
        if (Math.abs(bx - x) < r + 6 && Math.abs(bz - z) < r + 6) {
          out.push({ minX: bx - (parkedBody.userData.hx || 1.1), maxX: bx + (parkedBody.userData.hx || 1.1),
            minZ: bz - (parkedBody.userData.hz || 2.5), maxZ: bz + (parkedBody.userData.hz || 2.5),
            top: parkedBody.userData.topY || 0 });
        }
      }
      return out;
    },
    parkedBox: () => {
      if (!parkedBody) return null;
      const b = new THREE.Box3().setFromObject(parkedBody);
      return { minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z };
    },
    // where every moving body is, for the debug hooks
    list: () => cars.map((c) => ({
      x: +c.body.position.x.toFixed(2), z: +c.body.position.z.toFixed(2),
      scooter: !!(c.body.userData && c.body.userData.isScooter),
    })),
    // is a traffic car sitting on this spot? used so the player's car cannot drive through one.
    // padZ/padX are the player's own half length and half width plus a hair, so the two bodies stop
    // bumper to bumper instead of one sliding a third of its length inside the other.
    hit(x, z, padZ = 2.32, padX = 1.02) {
      for (const c of cars) {
        const halfW = 1.22 + padX;
        const halfL = (c.len || 4.4) * 0.5 + padZ;
        if (Math.abs(x - c.body.position.x) < halfW && Math.abs(z - c.body.position.z) < halfL) return c;
      }
      return null;
    },
    // nothing within pad metres of this z, in either lane: used before somebody steps off the kerb
    clearAt(z, pad = 11) {
      for (const c of cars) if (Math.abs(c.body.position.z - z) < pad) return false;
      return true;
    },
    // playerPos is passed only while the player is on foot: a car brakes for somebody standing in
    // its lane instead of driving through them. opts.blockers adds more people (the crossers).
    update(dt, playerPos, opts = {}) {
      // Every car on the block was drawn into the sun's shadow map whether it was beside the player or a
      // hundred metres up the street. Checked four times a second: cars past 26 m keep driving and keep
      // their lights, they just stop casting. Their shadow at that distance is a few pixels.
      shadowT += dt;
      if (shadowT > 0.25) {
        shadowT = 0;
        addCarPools();
        if (playerPos) cullCarShadows(playerPos);
      }
      // the parked car's hazards: on and off together, the way a stopped car flashes them
      hazT += dt;
      const blink = (hazT % 1.1) < 0.55;
      for (const m of parkedLamps) m.visible = blink;
      // keep a gap: a car that catches up to one ahead slows down instead of driving through it
      for (const c of cars) {
        let gap = Infinity;
        for (const o of cars) {
          if (o === c || o.dir !== c.dir) continue;
          const d = (o.body.position.z - c.body.position.z) * c.dir;
          if (d > 0 && d < gap) gap = d;
        }
        const need = 11 + (c.len || 0) * 0.5;
        let target = gap < need ? c.speed * 0.3 : c.speed;
        // red at the junction: pull up short of the line instead of driving through it
        if (opts.stopLine !== undefined && opts.stop) {
          const ahead = (opts.stopLine - c.body.position.z) * c.dir;
          if (ahead > 2.4 && ahead < 11) target = 0;
        }
        // somebody in the lane: the player, or a pedestrian on the zebra. A car eases off early and
        // stops short of them instead of driving through.
        let held = false;
        const inLane = (bp) => {
          const ahead = (bp.z - c.body.position.z) * c.dir;
          const across = Math.abs(bp.x - c.body.position.x);
          if (ahead > 0 && ahead < 9.5 && across < 2.4) {
            if (ahead < 6) held = true;
            return true;
          }
          return false;
        };
        let blocked = false;
        if (playerPos && inLane(playerPos)) blocked = true;
        if (opts.blockers) for (let bi = 0; bi < opts.blockers.length; bi++) { if (inLane(opts.blockers[bi])) blocked = true; }
        if (blocked) target = held ? 0 : target * 0.25;
        if (held && c.current < 1.2) {
          c.held = (c.held || 0) + dt;
          if (c.held > 0.9 && !c.honked) {
            c.honked = true;
            honks.push({ x: c.body.position.x, z: c.body.position.z });
          }
        } else if (!held) {
          c.held = 0;
          c.honked = false;
        }
        // the player's car cutting across in front of this one: it brakes to a stop, sits there for
        // two seconds and then pulls away. Nobody dies and nothing breaks - the street just reacts.
        if (opts.playerCar) {
          const pc = opts.playerCar;
          const aheadP = (pc.z - c.body.position.z) * c.dir;
          const acrossP = Math.abs(pc.x - c.body.position.x);
          if (!(c.cut > 0) && aheadP > 0.8 && aheadP < 13 && acrossP < 3.4 && (c.current || 0) > 1.5) {
            c.cut = 2.0;
            if (!c.cutHonked) {
              c.cutHonked = true;
              honks.push({ x: c.body.position.x, z: c.body.position.z });
            }
          }
          if (c.cut > 0) {
            c.cut -= dt;
            target = 0;
            if (c.cut <= 0) c.cutHonked = false;
          }
          // hard stop: the player's car is a solid object, not a lane marker. Inside bumper range this
          // car holds whatever the cut timer says, so it can never creep into the player's body.
          const nearGap = (c.len || 4.4) * 0.5 + 2.45;
          if (aheadP > -0.4 && aheadP < nearGap && acrossP < 2.3) {
            target = 0;
            c.cut = Math.max(c.cut || 0, 0.35);
          }
        }
        // the bus eases into the stop, holds for a moment, then pulls away again
        if (c.stopZ !== undefined) {
          const ahead = (c.stopZ - c.body.position.z) * c.dir;
          if (c.dwell > 0) {
            c.dwell -= dt;
            target = 0;
            // doors: open over the first 0.6 s of the stop, shut again over the last 0.7 s
            const elapsed = (c.dwellMax || 3.6) - Math.max(0, c.dwell);
            c.door = Math.max(0, Math.min(1, Math.min(elapsed / 0.6, Math.max(0, c.dwell) / 0.7)));
          } else if (ahead > 0 && ahead < 13) {
            target = Math.min(target, Math.max(0, ahead * 0.85));
            if (ahead < 1.1 && (c.current || 0) < 0.6 && !c.stopped) {
              c.stopped = true;
              c.dwellMax = c.dwellTime || 3.6;
              c.dwell = c.dwellMax;
              target = 0;
            }
          }
        }
        if (c.hazLamps) {
          const waiting = (c.dwell || 0) > 0;
          if (waiting) {
            c.hazT = (c.hazT + dt) % 0.9;
            if (!c.hailed) { c.hailed = true; honks.push({ x: c.body.position.x, z: c.body.position.z }); }
          } else {
            c.hailed = false;
          }
          const on = waiting && c.hazT < 0.45;
          for (let i = 0; i < c.hazLamps.length; i++) c.hazLamps[i].visible = on;
        }
        if (c.stopZ !== undefined) {
          // the door leaves ride on the stop state, and close themselves once the bus pulls away
          if (!(c.dwell > 0)) c.door = Math.max(0, (c.door || 0) - dt * 2.2);
          const leaves = c.body.userData && c.body.userData.doorLeaves;
          if (leaves) {
            const o = c.door || 0;
            const base = c.body.userData.doorBaseZ;
            for (let i = 0; i < leaves.length; i++) leaves[i].position.z = base[i] + (i === 0 ? -1 : 1) * 0.58 * o;
          }
        }
        c.current = c.current === undefined ? target : c.current + (target - c.current) * Math.min(1, dt * 2.5);
        // the beam follows the speed: bright while the car is travelling, dim while it sits at the
        // red light, and it fades between the two instead of snapping.
        if (c.pool) {
          const want = (c.current || 0) > 1.6 ? POOL_ON : POOL_STOPPED;
          const m = c.pool.material;
          m.opacity += (want - m.opacity) * Math.min(1, dt * 2.2);
        }
        c.body.position.z += c.current * dt * c.dir;
        c.baseX = c.lane;
        if (c.weave) {
          c.weaveT += dt;
          c.baseX = c.lane + Math.sin(c.weaveT * 0.45) * 0.5;
          c.body.position.x = c.baseX;
          c.body.rotation.y = (c.dir === -1 ? 0 : Math.PI) - Math.cos(c.weaveT * 0.45) * 0.12;
        }
        // the bicycle pedals: wheels turn with the distance covered and the knees open and close
        if (c.bike) {
          const ud = c.body.userData;
          c.spin += c.current * dt * 3.0;
          if (ud.wheels) for (const w of ud.wheels) w.rotation.x = c.spin;
          if (ud.legs) {
            for (const leg of ud.legs) {
              const ph = c.spin + (leg.sx > 0 ? Math.PI : 0);
              leg.thigh.rotation.x = Math.sin(ph) * 0.5;
              leg.shin.rotation.x = Math.max(0, Math.cos(ph)) * 0.55;
              leg.thigh.position.z = leg.base.tz + Math.sin(ph) * 0.05;
              leg.shin.position.z = leg.base.sz + Math.cos(ph) * 0.07;
              leg.shin.position.y = 0.56 + Math.max(0, Math.cos(ph)) * 0.04;
            }
          }
        }
        // give the parked car a berth: anything in the kerb-side lane eases toward the centre line while it
        // passes, the way traffic does around a car left at the kerb, then drifts back
        if (c.lane > 0) {
          const dz = Math.abs(c.body.position.z - PARKED.z);
          const push = dz < 12 ? (1 - dz / 12) * 2.2 : 0;
          c.baseX = c.lane + (c.weave ? Math.sin(c.weaveT * 0.45) * 0.5 : 0) - push;
        }
        // the horn: pull over toward the centre line for a moment, then drift back
        c.yield = Math.max(0, (c.yield || 0) - dt);
        c.aside = damp(c.aside || 0, c.yield > 0 ? 1.25 : 0, 3.0, dt);
        c.body.position.x = (c.baseX === undefined ? c.lane : c.baseX) - Math.sign(c.lane || 1) * c.aside;
        // brake lights: a car pulling up for a light, a pedestrian or the gap ahead lights its rear
        // lenses brighter, which is the one thing that makes moving traffic read as traffic at night
        const braking = target < c.speed * 0.6 && c.current < c.speed * 0.92;
        const rear = c.body.userData && c.body.userData.rearMat;
        if (rear) {
          const want = braking ? 0xff5a2e : 0xff3b28;
          if (c.brakeLit !== want) {
            rear.color.setHex(want);
            c.brakeLit = want;
          }
        }
        // the indicator: the side the car is actually moving toward, blinking while it moves
        if (c.ind) {
          // how far the body is off its lane line: the weave round the parked car and the pull-over
          // for a horn both show up here, and neither is stored as a single value
          const shift = c.body.position.x - c.lane;
          const on = Math.abs(shift) > 0.22 && Math.sin(hazT * 9) > 0;
          const side = shift > 0 ? 1 : -1;
          const key = on ? side : 0;
          if (c.indOn !== key) {
            c.indOn = key;
            for (const m of c.ind) m.visible = on && m.userData.side === side;
          }
        }
        if (c.dir < 0 && c.body.position.z < -WRAP) { c.body.position.z = WRAP; c.stopped = false; c.dwell = 0; }
        if (c.dir > 0 && c.body.position.z > WRAP) { c.body.position.z = -WRAP; c.stopped = false; c.dwell = 0; }
      }
    },
    // the player leaned on the horn: whatever is directly in front in that lane gives way toward the
    // centre line for a moment, then drifts back to its lane
    hornYield(x, z, reach = 24) {
      let n = 0;
      for (const c of cars) {
        const ahead = (z - c.body.position.z) * c.dir;
        const across = Math.abs(x - c.body.position.x);
        if (ahead > 0.5 && ahead < reach && across < 3.4) { c.yield = 1.7; n++; }
      }
      return n;
    },
    // is a car close to this spot? crossing pedestrians wait at the curb rather than walking through
    near(x, z, r = 6.5) {
      return cars.some((c) => Math.abs(c.body.position.z - z) < r && Math.abs(c.body.position.x - x) < 5.5);
    },
    place(i, z) {
      const c = cars[i];
      if (!c) return null;
      c.body.position.z = z;
      return +z.toFixed(1);
    },
    count: () => cars.length,
    // test hook: put the bus at a given z, so it can be photographed at the stop on any device
    busTo(z) {
      for (const c of cars) {
        if (c.stopZ === undefined) continue;
        c.body.position.z = z;
        c.dwell = 0; c.stopped = false; c.current = 0;
        return +z.toFixed(1);
      }
      return null;
    },
    // the bus that serves the stop, so the people waiting can watch it come in
    bus() {
      for (const c of cars) {
        if (c.stopZ === undefined) continue;
        return {
          x: c.lane, z: c.body.position.z, stopZ: c.stopZ,
          speed: +(c.current || 0).toFixed(2), stopped: (c.dwell || 0) > 0,
          door: +(c.door || 0).toFixed(2),
        };
      }
      return null;
    },
    debug: () => cars.map((c) => ({ z: +c.body.position.z.toFixed(1), lane: +c.lane.toFixed(2), dir: c.dir, speed: +c.speed.toFixed(1), cur: +(c.current || 0).toFixed(2), cut: +(c.cut || 0).toFixed(2), yield: +(c.yield || 0).toFixed(2), braking: c.brakeLit === 0xff5a2e,
      hail: !!c.hail, dwell: +((c.dwell || 0)).toFixed(1), haz: c.hazLamps ? c.hazLamps[0].visible : null })),
    // how close the nearest car is, as one number and no allocation: the mix follows it every frame
    nearestDist(x, z) {
      let best = Infinity;
      for (const c of cars) {
        const dx = c.lane - x;
        const dz = c.body.position.z - z;
        const d = dx * dx + dz * dz;
        if (d < best) best = d;
      }
      return Math.sqrt(best);
    },
  };
}
// Traffic that actually drives: CC0 car bodies from fleet.js looping along the road in both directions.
// Bodies, paints, speeds and spacing all vary, so the street is not the same car passing twice.
import * as THREE from 'three';
import { loadFleet, makeFleetCar, makeBus, makeScooter, makeBicycle } from './fleet.js';
import { mulberry32, damp } from './util.js';

const PARKED = { x: 5.65, z: -34 };
// where the cab pulls in: the kerb-side lane in front of the shops, clear of the bus stop at z 22
const HAIL = { x: 5.35, z: 6.0 };
const PAINTS = [0x2f4258, 0x6d2f2f, 0x2f5a45, 0x5a4a2f, 0x3a3a44, 0x8a8f96, 0x1f2a3a, 0x6b6f76,
  0xb8942f, 0xc9c6bd, 0x4a6b8a, 0x7a4a6b];

export function spawnTraffic(scene, { count = 4, seed = 909 } = {}) {
  const rng = mulberry32(seed);
  const cars = [];
  loadFleet((models) => {
    if (!models.length) return;
    for (let i = 0; i < count; i++) {
      const dir = i % 2 === 0 ? -1 : 1; // -1 drives away from the start point, +1 comes at the player
      const lane = dir === -1 ? 3.0 + rng() * 0.4 : -3.0 - rng() * 0.4;
      // a different body per car: sedan, van, SUV and truck all take a turn in the lane
      const taxi = i === 1;
      const body = makeFleetCar(models, i, taxi ? 0xd8a11e : PAINTS[i % PAINTS.length], { taxi });
      if (!body) continue;
      body.rotation.y = dir === -1 ? 0 : Math.PI;
      const spread = (i + rng() * 0.6) / count;
      body.position.set(lane, 0, -150 + spread * 300);
      scene.add(body);
      cars.push({
        body,
        dir,
        lane,
        // buses and trucks should not outrun the sedans: keep a spread of speeds
        speed: 7.5 + rng() * 6.5,
      });
    }
    // a delivery scooter: something smaller and quicker than another car, and it drifts between the
    // lane centre and the kerb so the lanes are not two fixed rails
    const scooter = makeScooter();
    scooter.rotation.y = 0;
    scooter.position.set(4.0, 0, -150 + 0.28 * 300);
    scene.add(scooter);
    cars.push({ body: scooter, dir: -1, lane: 4.0, speed: 11.5, len: 1.4, weave: true, weaveT: 0 });
    // one bus on the road as well, so the traffic is not only cars. Built from boxes, so it costs
    // less than another cloned model.
    // a second scooter coming the other way, so the delivery traffic is not one rider alone in one lane
    const scooter2 = makeScooter(0x8a3f2f);
    scooter2.rotation.y = Math.PI;
    scooter2.position.set(-4.0, 0, -150 + 0.5 * 300);
    scene.add(scooter2);
    cars.push({ body: scooter2, dir: 1, lane: -4.0, speed: 10.5, len: 1.4, weave: true, weaveT: 1.7 });
    // a bicycle in the kerb-side lane, slower than the scooters and drifting a little: the street had
    // wheels that were all engine-powered
    const bike = makeBicycle();
    bike.rotation.y = 0;
    bike.position.set(4.6, 0, -150 + 0.14 * 300);
    scene.add(bike);
    cars.push({ body: bike, dir: -1, lane: 4.6, speed: 5.8, len: 1.5, weave: true, weaveT: 0.9, bike: true, spin: 0 });
    // a car left at the kerb with its hazards on: the street had traffic that never stops. Parked in the
    // outer lane against the kerb, clear of the moving lanes, so nothing drives through it.
    const parked = makeFleetCar(models, 3, 0x7f8890);
    if (parked) {
      parked.rotation.y = 0;
      parked.position.set(PARKED.x, 0, PARKED.z);
      scene.add(parked);
      const hazGeo = new THREE.BoxGeometry(0.2, 0.11, 0.06);
      const lamps = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const m = new THREE.Mesh(hazGeo, new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false }));
          m.position.set(sx * 0.72, 0.62, sz * 1.95);
          parked.add(m);
          lamps.push(m);
        }
      }
      parkedLamps = lamps;
      parkedBody = parked;
    }
    // more cars left at the kerb: a single one read as an accident rather than as a street. Five more on
    // fixed spots along both kerbs (a fixed list, no rng draws), turned a hair off the kerb line the way
    // people leave them, all outside the moving lanes so nothing drives through them.
    const parkedGroup = new THREE.Group();
    parkedGroup.name = 'parked';
    // all on the west kerb, noses toward the player: the back of a car left in shadow has nothing on it to
    // read, while a nose carries headlights and a grille
    const PARK_SPOTS = [[-5.65, 52, Math.PI], [-5.65, 30, Math.PI], [-5.65, -20, Math.PI], [-5.65, 6, Math.PI], [-5.65, -30, Math.PI]];
    for (let pi = 0; pi < PARK_SPOTS.length; pi++) {
      const [px, pz, pyaw] = PARK_SPOTS[pi];
      // light paints on purpose: the first pass used the dark colours of the moving traffic and a car left
      // at the kerb at night, seen from behind, came out as a featureless black slab
      const LIGHT_PAINTS = [0x9aa0a8, 0xc9c6bd, 0x5b7a9c, 0xa8a29a, 0x8f9a8a];
      const body = makeFleetCar(models, (pi + 5) % Math.max(1, models.length), LIGHT_PAINTS[pi % LIGHT_PAINTS.length]);
      if (!body) continue;
      body.position.set(px, 0, pz);
      body.rotation.y = pyaw + (pi % 2 === 0 ? 0.03 : -0.04);
      // a dim red on the rear lenses so the back of a parked car still reads as a car and not a wall
      if (body.userData && body.userData.rearMat) body.userData.rearMat.color.setHex(0x6a1f16);
      // and a touch of self-light on the painted panels only: a car left under the shopfront shadow showed
      // its back as one black rectangle, because nothing behind it is lit. Cloned, so the moving traffic
      // keeps its own materials.
      body.traverse(function (m) {
        if (!m.isMesh || !m.material || !m.material.color) return;
        if (m.material.color.getHex() !== LIGHT_PAINTS[pi % LIGHT_PAINTS.length]) return;
        m.material = m.material.clone();
        if (m.material.emissive) m.material.emissive.setHex(0x1c2228);
      });
      parkedGroup.add(body);
    }
    scene.add(parkedGroup);
    if (typeof window !== 'undefined') {
      window.__parked = () => ({ n: parkedGroup.children.length, show: parkedGroup.visible });
      window.__parkedShow = (v) => { parkedGroup.visible = !!v; return parkedGroup.visible; };
    }
    const bus = makeBus();
    bus.rotation.y = 0;
    bus.position.set(3.2, 0, -150 + 0.62 * 300);
    scene.add(bus);
    // it pulls in at the stop on the pavement side and waits there, so the people standing at the
    // shelter have something to wait for
    cars.push({ body: bus, dir: -1, lane: 3.2, speed: 5.6, len: 9.6, stopZ: 22, dwell: 0, stopped: false });
    // a cab that pulls in at the kerb in front of the shops and waits: the street had traffic going
    // somewhere and nothing that ever stopped for anybody. It flashes its hazards and honks once while
    // it sits there, then pulls away again.
    const hail = makeFleetCar(models, 1, 0xd8a21e, { taxi: true });
    if (hail) {
      hail.rotation.y = 0;
      hail.position.set(HAIL.x, 0, -150 + 0.14 * 300);
      scene.add(hail);
      // hazards on the four corners of the body, measured off the model rather than guessed: a lamp
      // placed by hand floated a hand's width clear of the shell and read as a loose cube in the road
      const hb = new THREE.Box3().setFromObject(hail);
      const hs = hb.getSize(new THREE.Vector3());
      const hazGeo = new THREE.BoxGeometry(0.13, 0.09, 0.05);
      const hazMat = new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false });
      const hazLamps = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const m = new THREE.Mesh(hazGeo, hazMat);
          m.position.set(sx * (hs.x / 2 - 0.1), hb.min.y + hs.y * 0.5, sz * (hs.z / 2 - 0.12));
          m.visible = false;
          hail.add(m);
          hazLamps.push(m);
        }
      }
      cars.push({
        body: hail, dir: -1, lane: HAIL.x, speed: 8.4, stopZ: HAIL.z, dwell: 0, stopped: false,
        hail: true, hazLamps, hazT: 0, dwellTime: 7.0,
      });
    }
  });

  // half extents measured once per body at spawn: the camera needs to know what it is allowed to
  // sit inside of, and doing setFromObject on eight meshes every frame is not a cost a weak phone
  // should pay. One Box3 per body, at load.
  for (const c of cars) {
    if (c.hx !== undefined) continue;
    const bb = new THREE.Box3().setFromObject(c.body);
    c.hx = (bb.max.x - bb.min.x) / 2;
    c.hz = (bb.max.z - bb.min.z) / 2;
    // how tall it is, so the camera knows whether lifting to roof height is enough or it has to go
    // over a truck. The market truck is twice the height of a car and the lens sat inside it.
    c.topY = bb.max.y;
  }

  // Headlight pools. At night a car is two bright dots and a dark shape, and the road under it stays
  // black; a warm patch of light on the tarmac in front of each one is what makes the traffic read as
  // moving light rather than as boxes sliding along. One additive quad per body, no light, no shader.
  // The beam, not a puddle: the light is strongest at the bumper and dies as it travels away, so the
  // texture is built per pixel along the length of the quad - peak just past the nose, a long fade to
  // nothing at 13 m - and narrows toward the car so the patch reads as a cone of light instead of a
  // white oval sprayed under the whole body.
  const poolTex = (() => {
    const W = 128, H = 192;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d');
    const img = x.createImageData(W, H);
    for (let py = 0; py < H; py++) {
      // py 0 is the far end of the beam (the canvas top is the quad's far edge), py H-1 is the bumper
      const t = 1 - py / (H - 1);
      const along = Math.pow(1 - t, 1.35);
      const halfW = 0.55 + 0.45 * (1 - t);
      for (let px = 0; px < W; px++) {
        const u = Math.abs(px / (W - 1) - 0.5) * 2 / halfW;
        // a smoothstep shoulder instead of a hard cut: the sides of the beam used to end on a
        // visible line where the falloff hit zero, which read as the edge of a decal.
        let across = 0;
        if (u < 1) {
          const k = Math.min(1, Math.max(0, (u - 0.28) / 0.72));
          across = 1 - k * k * (3 - 2 * k);
        }
        const a = along * across;
        const i = (py * W + px) * 4;
        img.data[i] = 255;
        img.data[i + 1] = 238;
        img.data[i + 2] = 202;
        img.data[i + 3] = Math.round(255 * a * 0.92);
      }
    }
    x.putImageData(img, 0, 0);
    return new THREE.CanvasTexture(c);
  })();
  const carPools = [];
  // Indicators. Traffic here weaves round the car left at the kerb and pulls over for a horn, and it
  // did all of that silently: a car changing its line with no lamp on reads as a bug, not as driving.
  // Four little boxes on the corners, one shared geometry and material, blinking amber, and only the
  // side the car is moving toward lights up.
  const indGeo = new THREE.BoxGeometry(0.09, 0.14, 0.22);
  const indMat = new THREE.MeshBasicMaterial({ color: 0xffa832, toneMapped: false });
  const indCars = [];
  const poolGeo = new THREE.PlaneGeometry(3.4, 13.5);
  // a car sitting at the red light has its headlights on, but they are not doing the work of a car
  // that is moving: a stopped beam is dimmer, and it comes back up as the car pulls away.
  const POOL_ON = 0.55;
  const POOL_STOPPED = 0.16;
  // The fleet models load asynchronously, so the cars do not exist yet when this module is built: the
  // pools are attached on the first update that finds them, once each.
  function addCarPools() {
    for (const c of cars) {
      if (!c.body || c.pooled) continue;
      c.pooled = true;
      const pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({
        map: poolTex, transparent: true, opacity: POOL_ON, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }));
      pool.rotation.x = -Math.PI / 2;
      // the body's local -z is its nose (a dir -1 car carries no yaw and drives toward -z, a dir +1
      // car is turned by PI), so the beam hangs off the nose, not off the boot.
      pool.position.set(0, 0.26, -6.25);
      pool.renderOrder = 1;
      c.body.add(pool);
      c.pool = pool;
      carPools.push(pool);
      const sl = c.body.userData && c.body.userData.sideLamps;
      if (sl) {
        c.ind = [];
        for (const sx of [-1, 1]) {
          for (const zz of [sl.zf, sl.zr]) {
            const m = new THREE.Mesh(indGeo, indMat);
            m.position.set(sx * sl.x, sl.y, zz);
            m.visible = false;
            m.userData.side = sx;
            c.body.add(m);
            c.ind.push(m);
          }
        }
        indCars.push(c);
      }
    }
  }
  if (typeof window !== 'undefined') {
    window.__carPools = () => ({
      n: carPools.length,
      show: carPools.length ? carPools[0].visible : false,
      dim: cars.filter((c) => c.pool && c.pool.material.opacity < POOL_ON * 0.7).length,
      opacities: cars.filter((c) => c.pool).map((c) => +c.pool.material.opacity.toFixed(2)),
    });
    window.__carPoolsShow = (v) => { for (const p of carPools) p.visible = !!v; return carPools.length ? carPools[0].visible : false; };
    window.__indicators = () => ({ n: indCars.length, on: indCars.filter((c) => c.indOn).length, lit: indCars.reduce((a, c) => a + c.ind.filter((m) => m.visible).length, 0) });
  }

  let parkedLamps = [];
  let parkedBody = null;
  let hazT = 0;
  const WRAP = 155;
  const honks = [];
  // one list of the meshes that already cast, per car, so the cull never adds a caster it did not have
  const SHADOW_RANGE = 26;
  let shadowT = 0;
  function cullCarShadows(pp) {
    const r2 = SHADOW_RANGE * SHADOW_RANGE;
    for (const c of cars) {
      const b = c.body;
      if (!b) continue;
      if (!c.castMeshes) {
        c.castMeshes = [];
        b.traverse((o) => { if ((o.isMesh || o.isSkinnedMesh) && o.castShadow) c.castMeshes.push(o); });
        c.shadowOn = true;
      }
      const dx = b.position.x - pp.x;
      const dz = b.position.z - pp.z;
      const on = dx * dx + dz * dz < r2;
      if (on !== c.shadowOn) {
        c.shadowOn = on;
        for (const m of c.castMeshes) m.castShadow = on;
      }
    }
  }

  return {
    // a car that has been stopped by somebody standing in its lane leans on the horn once
    takeHonks: () => honks.splice(0, honks.length),
    // world boxes of the moving bodies and of the parked car, for overlap checks
    boxes: () => cars.map((c) => {
      const b = new THREE.Box3().setFromObject(c.body);
      return { minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z };
    }),
    // horizontal boxes of the traffic near a point, for the camera: the lens is not allowed inside a
    // moving body any more than inside the player's own car
    nearBoxes: (x, z, r = 16) => {
      const out = [];
      for (const c of cars) {
        const bx = c.body.position.x;
        const bz = c.body.position.z;
        if (Math.abs(bx - x) > r + 6 || Math.abs(bz - z) > r + 6) continue;
        const hx = c.hx || 1.1;
        const hz = c.hz || 2.5;
        out.push({ minX: bx - hx, maxX: bx + hx, minZ: bz - hz, maxZ: bz + hz, top: c.topY || 0 });
      }
      if (parkedBody) {
        const bx = parkedBody.position.x;
        const bz = parkedBody.position.z;
        if (Math.abs(bx - x) < r + 6 && Math.abs(bz - z) < r + 6) {
          out.push({ minX: bx - (parkedBody.userData.hx || 1.1), maxX: bx + (parkedBody.userData.hx || 1.1),
            minZ: bz - (parkedBody.userData.hz || 2.5), maxZ: bz + (parkedBody.userData.hz || 2.5),
            top: parkedBody.userData.topY || 0 });
        }
      }
      return out;
    },
    parkedBox: () => {
      if (!parkedBody) return null;
      const b = new THREE.Box3().setFromObject(parkedBody);
      return { minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z };
    },
    // where every moving body is, for the debug hooks
    list: () => cars.map((c) => ({
      x: +c.body.position.x.toFixed(2), z: +c.body.position.z.toFixed(2),
      scooter: !!(c.body.userData && c.body.userData.isScooter),
    })),
    // is a traffic car sitting on this spot? used so the player's car cannot drive through one.
    // padZ/padX are the player's own half length and half width plus a hair, so the two bodies stop
    // bumper to bumper instead of one sliding a third of its length inside the other.
    hit(x, z, padZ = 2.32, padX = 1.02) {
      for (const c of cars) {
        const halfW = 1.22 + padX;
        const halfL = (c.len || 4.4) * 0.5 + padZ;
        if (Math.abs(x - c.body.position.x) < halfW && Math.abs(z - c.body.position.z) < halfL) return c;
      }
      return null;
    },
    // nothing within pad metres of this z, in either lane: used before somebody steps off the kerb
    clearAt(z, pad = 11) {
      for (const c of cars) if (Math.abs(c.body.position.z - z) < pad) return false;
      return true;
    },
    // playerPos is passed only while the player is on foot: a car brakes for somebody standing in
    // its lane instead of driving through them. opts.blockers adds more people (the crossers).
    update(dt, playerPos, opts = {}) {
      // Every car on the block was drawn into the sun's shadow map whether it was beside the player or a
      // hundred metres up the street. Checked four times a second: cars past 26 m keep driving and keep
      // their lights, they just stop casting. Their shadow at that distance is a few pixels.
      shadowT += dt;
      if (shadowT > 0.25) {
        shadowT = 0;
        addCarPools();
        if (playerPos) cullCarShadows(playerPos);
      }
      // the parked car's hazards: on and off together, the way a stopped car flashes them
      hazT += dt;
      const blink = (hazT % 1.1) < 0.55;
      for (const m of parkedLamps) m.visible = blink;
      // keep a gap: a car that catches up to one ahead slows down instead of driving through it
      for (const c of cars) {
        let gap = Infinity;
        for (const o of cars) {
          if (o === c || o.dir !== c.dir) continue;
          const d = (o.body.position.z - c.body.position.z) * c.dir;
          if (d > 0 && d < gap) gap = d;
        }
        const need = 11 + (c.len || 0) * 0.5;
        let target = gap < need ? c.speed * 0.3 : c.speed;
        // red at the junction: pull up short of the line instead of driving through it
        if (opts.stopLine !== undefined && opts.stop) {
          const ahead = (opts.stopLine - c.body.position.z) * c.dir;
          if (ahead > 2.4 && ahead < 11) target = 0;
        }
        // somebody in the lane: the player, or a pedestrian on the zebra. A car eases off early and
        // stops short of them instead of driving through.
        let held = false;
        const inLane = (bp) => {
          const ahead = (bp.z - c.body.position.z) * c.dir;
          const across = Math.abs(bp.x - c.body.position.x);
          if (ahead > 0 && ahead < 9.5 && across < 2.4) {
            if (ahead < 6) held = true;
            return true;
          }
          return false;
        };
        let blocked = false;
        if (playerPos && inLane(playerPos)) blocked = true;
        if (opts.blockers) for (let bi = 0; bi < opts.blockers.length; bi++) { if (inLane(opts.blockers[bi])) blocked = true; }
        if (blocked) target = held ? 0 : target * 0.25;
        if (held && c.current < 1.2) {
          c.held = (c.held || 0) + dt;
          if (c.held > 0.9 && !c.honked) {
            c.honked = true;
            honks.push({ x: c.body.position.x, z: c.body.position.z });
          }
        } else if (!held) {
          c.held = 0;
          c.honked = false;
        }
        // the player's car cutting across in front of this one: it brakes to a stop, sits there for
        // two seconds and then pulls away. Nobody dies and nothing breaks - the street just reacts.
        if (opts.playerCar) {
          const pc = opts.playerCar;
          const aheadP = (pc.z - c.body.position.z) * c.dir;
          const acrossP = Math.abs(pc.x - c.body.position.x);
          if (!(c.cut > 0) && aheadP > 0.8 && aheadP < 13 && acrossP < 3.4 && (c.current || 0) > 1.5) {
            c.cut = 2.0;
            if (!c.cutHonked) {
              c.cutHonked = true;
              honks.push({ x: c.body.position.x, z: c.body.position.z });
            }
          }
          if (c.cut > 0) {
            c.cut -= dt;
            target = 0;
            if (c.cut <= 0) c.cutHonked = false;
          }
          // hard stop: the player's car is a solid object, not a lane marker. Inside bumper range this
          // car holds whatever the cut timer says, so it can never creep into the player's body.
          const nearGap = (c.len || 4.4) * 0.5 + 2.45;
          if (aheadP > -0.4 && aheadP < nearGap && acrossP < 2.3) {
            target = 0;
            c.cut = Math.max(c.cut || 0, 0.35);
          }
        }
        // the bus eases into the stop, holds for a moment, then pulls away again
        if (c.stopZ !== undefined) {
          const ahead = (c.stopZ - c.body.position.z) * c.dir;
          if (c.dwell > 0) {
            c.dwell -= dt;
            target = 0;
            // doors: open over the first 0.6 s of the stop, shut again over the last 0.7 s
            const elapsed = (c.dwellMax || 3.6) - Math.max(0, c.dwell);
            c.door = Math.max(0, Math.min(1, Math.min(elapsed / 0.6, Math.max(0, c.dwell) / 0.7)));
          } else if (ahead > 0 && ahead < 13) {
            target = Math.min(target, Math.max(0, ahead * 0.85));
            if (ahead < 1.1 && (c.current || 0) < 0.6 && !c.stopped) {
              c.stopped = true;
              c.dwellMax = c.dwellTime || 3.6;
              c.dwell = c.dwellMax;
              target = 0;
            }
          }
        }
        if (c.hazLamps) {
          const waiting = (c.dwell || 0) > 0;
          if (waiting) {
            c.hazT = (c.hazT + dt) % 0.9;
            if (!c.hailed) { c.hailed = true; honks.push({ x: c.body.position.x, z: c.body.position.z }); }
          } else {
            c.hailed = false;
          }
          const on = waiting && c.hazT < 0.45;
          for (let i = 0; i < c.hazLamps.length; i++) c.hazLamps[i].visible = on;
        }
        if (c.stopZ !== undefined) {
          // the door leaves ride on the stop state, and close themselves once the bus pulls away
          if (!(c.dwell > 0)) c.door = Math.max(0, (c.door || 0) - dt * 2.2);
          const leaves = c.body.userData && c.body.userData.doorLeaves;
          if (leaves) {
            const o = c.door || 0;
            const base = c.body.userData.doorBaseZ;
            for (let i = 0; i < leaves.length; i++) leaves[i].position.z = base[i] + (i === 0 ? -1 : 1) * 0.58 * o;
          }
        }
        c.current = c.current === undefined ? target : c.current + (target - c.current) * Math.min(1, dt * 2.5);
        // the beam follows the speed: bright while the car is travelling, dim while it sits at the
        // red light, and it fades between the two instead of snapping.
        if (c.pool) {
          const want = (c.current || 0) > 1.6 ? POOL_ON : POOL_STOPPED;
          const m = c.pool.material;
          m.opacity += (want - m.opacity) * Math.min(1, dt * 2.2);
        }
        c.body.position.z += c.current * dt * c.dir;
        c.baseX = c.lane;
        if (c.weave) {
          c.weaveT += dt;
          c.baseX = c.lane + Math.sin(c.weaveT * 0.45) * 0.5;
          c.body.position.x = c.baseX;
          c.body.rotation.y = (c.dir === -1 ? 0 : Math.PI) - Math.cos(c.weaveT * 0.45) * 0.12;
        }
        // the bicycle pedals: wheels turn with the distance covered and the knees open and close
        if (c.bike) {
          const ud = c.body.userData;
          c.spin += c.current * dt * 3.0;
          if (ud.wheels) for (const w of ud.wheels) w.rotation.x = c.spin;
          if (ud.legs) {
            for (const leg of ud.legs) {
              const ph = c.spin + (leg.sx > 0 ? Math.PI : 0);
              leg.thigh.rotation.x = Math.sin(ph) * 0.5;
              leg.shin.rotation.x = Math.max(0, Math.cos(ph)) * 0.55;
              leg.thigh.position.z = leg.base.tz + Math.sin(ph) * 0.05;
              leg.shin.position.z = leg.base.sz + Math.cos(ph) * 0.07;
              leg.shin.position.y = 0.56 + Math.max(0, Math.cos(ph)) * 0.04;
            }
          }
        }
        // give the parked car a berth: anything in the kerb-side lane eases toward the centre line while it
        // passes, the way traffic does around a car left at the kerb, then drifts back
        if (c.lane > 0) {
          const dz = Math.abs(c.body.position.z - PARKED.z);
          const push = dz < 12 ? (1 - dz / 12) * 2.2 : 0;
          c.baseX = c.lane + (c.weave ? Math.sin(c.weaveT * 0.45) * 0.5 : 0) - push;
        }
        // the horn: pull over toward the centre line for a moment, then drift back
        c.yield = Math.max(0, (c.yield || 0) - dt);
        c.aside = damp(c.aside || 0, c.yield > 0 ? 1.25 : 0, 3.0, dt);
        c.body.position.x = (c.baseX === undefined ? c.lane : c.baseX) - Math.sign(c.lane || 1) * c.aside;
        // brake lights: a car pulling up for a light, a pedestrian or the gap ahead lights its rear
        // lenses brighter, which is the one thing that makes moving traffic read as traffic at night
        const braking = target < c.speed * 0.6 && c.current < c.speed * 0.92;
        const rear = c.body.userData && c.body.userData.rearMat;
        if (rear) {
          const want = braking ? 0xff5a2e : 0xff3b28;
          if (c.brakeLit !== want) {
            rear.color.setHex(want);
            c.brakeLit = want;
          }
        }
        // the indicator: the side the car is actually moving toward, blinking while it moves
        if (c.ind) {
          // how far the body is off its lane line: the weave round the parked car and the pull-over
          // for a horn both show up here, and neither is stored as a single value
          const shift = c.body.position.x - c.lane;
          const on = Math.abs(shift) > 0.22 && Math.sin(hazT * 9) > 0;
          const side = shift > 0 ? 1 : -1;
          const key = on ? side : 0;
          if (c.indOn !== key) {
            c.indOn = key;
            for (const m of c.ind) m.visible = on && m.userData.side === side;
          }
        }
        if (c.dir < 0 && c.body.position.z < -WRAP) { c.body.position.z = WRAP; c.stopped = false; c.dwell = 0; }
        if (c.dir > 0 && c.body.position.z > WRAP) { c.body.position.z = -WRAP; c.stopped = false; c.dwell = 0; }
      }
    },
    // the player leaned on the horn: whatever is directly in front in that lane gives way toward the
    // centre line for a moment, then drifts back to its lane
    hornYield(x, z, reach = 24) {
      let n = 0;
      for (const c of cars) {
        const ahead = (z - c.body.position.z) * c.dir;
        const across = Math.abs(x - c.body.position.x);
        if (ahead > 0.5 && ahead < reach && across < 3.4) { c.yield = 1.7; n++; }
      }
      return n;
    },
    // is a car close to this spot? crossing pedestrians wait at the curb rather than walking through
    near(x, z, r = 6.5) {
      return cars.some((c) => Math.abs(c.body.position.z - z) < r && Math.abs(c.body.position.x - x) < 5.5);
    },
    place(i, z) {
      const c = cars[i];
      if (!c) return null;
      c.body.position.z = z;
      return +z.toFixed(1);
    },
    count: () => cars.length,
    // test hook: put the bus at a given z, so it can be photographed at the stop on any device
    busTo(z) {
      for (const c of cars) {
        if (c.stopZ === undefined) continue;
        c.body.position.z = z;
        c.dwell = 0; c.stopped = false; c.current = 0;
        return +z.toFixed(1);
      }
      return null;
    },
    // the bus that serves the stop, so the people waiting can watch it come in
    bus() {
      for (const c of cars) {
        if (c.stopZ === undefined) continue;
        return {
          x: c.lane, z: c.body.position.z, stopZ: c.stopZ,
          speed: +(c.current || 0).toFixed(2), stopped: (c.dwell || 0) > 0,
          door: +(c.door || 0).toFixed(2),
        };
      }
      return null;
    },
    debug: () => cars.map((c) => ({ z: +c.body.position.z.toFixed(1), lane: +c.lane.toFixed(2), dir: c.dir, speed: +c.speed.toFixed(1), cur: +(c.current || 0).toFixed(2), cut: +(c.cut || 0).toFixed(2), yield: +(c.yield || 0).toFixed(2), braking: c.brakeLit === 0xff5a2e,
      hail: !!c.hail, dwell: +((c.dwell || 0)).toFixed(1), haz: c.hazLamps ? c.hazLamps[0].visible : null })),
    // how close the nearest car is, as one number and no allocation: the mix follows it every frame
    nearestDist(x, z) {
      let best = Infinity;
      for (const c of cars) {
        const dx = c.lane - x;
        const dz = c.body.position.z - z;
        const d = dx * dx + dz * dz;
        if (d < best) best = d;
      }
      return Math.sqrt(best);
    },
  };
}
// Traffic that actually drives: CC0 car bodies from fleet.js looping along the road in both directions.
// Bodies, paints, speeds and spacing all vary, so the street is not the same car passing twice.
import * as THREE from 'three';
import { loadFleet, makeFleetCar, makeBus, makeScooter, makeBicycle } from './fleet.js';
import { mulberry32, damp } from './util.js';

const PARKED = { x: 5.65, z: -34 };
// where the cab pulls in: the kerb-side lane in front of the shops, clear of the bus stop at z 22
const HAIL = { x: 5.35, z: 6.0 };
const PAINTS = [0x2f4258, 0x6d2f2f, 0x2f5a45, 0x5a4a2f, 0x3a3a44, 0x8a8f96, 0x1f2a3a, 0x6b6f76,
  0xb8942f, 0xc9c6bd, 0x4a6b8a, 0x7a4a6b];

export function spawnTraffic(scene, { count = 4, seed = 909 } = {}) {
  const rng = mulberry32(seed);
  const cars = [];
  loadFleet((models) => {
    if (!models.length) return;
    for (let i = 0; i < count; i++) {
      const dir = i % 2 === 0 ? -1 : 1; // -1 drives away from the start point, +1 comes at the player
      const lane = dir === -1 ? 3.0 + rng() * 0.4 : -3.0 - rng() * 0.4;
      // a different body per car: sedan, van, SUV and truck all take a turn in the lane
      const taxi = i === 1;
      const body = makeFleetCar(models, i, taxi ? 0xd8a11e : PAINTS[i % PAINTS.length], { taxi });
      if (!body) continue;
      body.rotation.y = dir === -1 ? 0 : Math.PI;
      const spread = (i + rng() * 0.6) / count;
      body.position.set(lane, 0, -150 + spread * 300);
      scene.add(body);
      cars.push({
        body,
        dir,
        lane,
        // buses and trucks should not outrun the sedans: keep a spread of speeds
        speed: 7.5 + rng() * 6.5,
      });
    }
    // a delivery scooter: something smaller and quicker than another car, and it drifts between the
    // lane centre and the kerb so the lanes are not two fixed rails
    const scooter = makeScooter();
    scooter.rotation.y = 0;
    scooter.position.set(4.0, 0, -150 + 0.28 * 300);
    scene.add(scooter);
    cars.push({ body: scooter, dir: -1, lane: 4.0, speed: 11.5, len: 1.4, weave: true, weaveT: 0 });
    // one bus on the road as well, so the traffic is not only cars. Built from boxes, so it costs
    // less than another cloned model.
    // a second scooter coming the other way, so the delivery traffic is not one rider alone in one lane
    const scooter2 = makeScooter(0x8a3f2f);
    scooter2.rotation.y = Math.PI;
    scooter2.position.set(-4.0, 0, -150 + 0.5 * 300);
    scene.add(scooter2);
    cars.push({ body: scooter2, dir: 1, lane: -4.0, speed: 10.5, len: 1.4, weave: true, weaveT: 1.7 });
    // a bicycle in the kerb-side lane, slower than the scooters and drifting a little: the street had
    // wheels that were all engine-powered
    const bike = makeBicycle();
    bike.rotation.y = 0;
    bike.position.set(4.6, 0, -150 + 0.14 * 300);
    scene.add(bike);
    cars.push({ body: bike, dir: -1, lane: 4.6, speed: 5.8, len: 1.5, weave: true, weaveT: 0.9, bike: true, spin: 0 });
    // a car left at the kerb with its hazards on: the street had traffic that never stops. Parked in the
    // outer lane against the kerb, clear of the moving lanes, so nothing drives through it.
    const parked = makeFleetCar(models, 3, 0x7f8890);
    if (parked) {
      parked.rotation.y = 0;
      parked.position.set(PARKED.x, 0, PARKED.z);
      scene.add(parked);
      const hazGeo = new THREE.BoxGeometry(0.2, 0.11, 0.06);
      const lamps = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const m = new THREE.Mesh(hazGeo, new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false }));
          m.position.set(sx * 0.72, 0.62, sz * 1.95);
          parked.add(m);
          lamps.push(m);
        }
      }
      parkedLamps = lamps;
      parkedBody = parked;
    }
    // more cars left at the kerb: a single one read as an accident rather than as a street. Five more on
    // fixed spots along both kerbs (a fixed list, no rng draws), turned a hair off the kerb line the way
    // people leave them, all outside the moving lanes so nothing drives through them.
    const parkedGroup = new THREE.Group();
    parkedGroup.name = 'parked';
    // all on the west kerb, noses toward the player: the back of a car left in shadow has nothing on it to
    // read, while a nose carries headlights and a grille
    const PARK_SPOTS = [[-5.65, 52, Math.PI], [-5.65, 30, Math.PI], [-5.65, -20, Math.PI], [-5.65, 6, Math.PI], [-5.65, -30, Math.PI]];
    for (let pi = 0; pi < PARK_SPOTS.length; pi++) {
      const [px, pz, pyaw] = PARK_SPOTS[pi];
      // light paints on purpose: the first pass used the dark colours of the moving traffic and a car left
      // at the kerb at night, seen from behind, came out as a featureless black slab
      const LIGHT_PAINTS = [0x9aa0a8, 0xc9c6bd, 0x5b7a9c, 0xa8a29a, 0x8f9a8a];
      const body = makeFleetCar(models, (pi + 5) % Math.max(1, models.length), LIGHT_PAINTS[pi % LIGHT_PAINTS.length]);
      if (!body) continue;
      body.position.set(px, 0, pz);
      body.rotation.y = pyaw + (pi % 2 === 0 ? 0.03 : -0.04);
      // a dim red on the rear lenses so the back of a parked car still reads as a car and not a wall
      if (body.userData && body.userData.rearMat) body.userData.rearMat.color.setHex(0x6a1f16);
      // and a touch of self-light on the painted panels only: a car left under the shopfront shadow showed
      // its back as one black rectangle, because nothing behind it is lit. Cloned, so the moving traffic
      // keeps its own materials.
      body.traverse(function (m) {
        if (!m.isMesh || !m.material || !m.material.color) return;
        if (m.material.color.getHex() !== LIGHT_PAINTS[pi % LIGHT_PAINTS.length]) return;
        m.material = m.material.clone();
        if (m.material.emissive) m.material.emissive.setHex(0x1c2228);
      });
      parkedGroup.add(body);
    }
    scene.add(parkedGroup);
    if (typeof window !== 'undefined') {
      window.__parked = () => ({ n: parkedGroup.children.length, show: parkedGroup.visible });
      window.__parkedShow = (v) => { parkedGroup.visible = !!v; return parkedGroup.visible; };
    }
    const bus = makeBus();
    bus.rotation.y = 0;
    bus.position.set(3.2, 0, -150 + 0.62 * 300);
    scene.add(bus);
    // it pulls in at the stop on the pavement side and waits there, so the people standing at the
    // shelter have something to wait for
    cars.push({ body: bus, dir: -1, lane: 3.2, speed: 5.6, len: 9.6, stopZ: 22, dwell: 0, stopped: false });
    // a cab that pulls in at the kerb in front of the shops and waits: the street had traffic going
    // somewhere and nothing that ever stopped for anybody. It flashes its hazards and honks once while
    // it sits there, then pulls away again.
    const hail = makeFleetCar(models, 1, 0xd8a21e, { taxi: true });
    if (hail) {
      hail.rotation.y = 0;
      hail.position.set(HAIL.x, 0, -150 + 0.14 * 300);
      scene.add(hail);
      // hazards on the four corners of the body, measured off the model rather than guessed: a lamp
      // placed by hand floated a hand's width clear of the shell and read as a loose cube in the road
      const hb = new THREE.Box3().setFromObject(hail);
      const hs = hb.getSize(new THREE.Vector3());
      const hazGeo = new THREE.BoxGeometry(0.13, 0.09, 0.05);
      const hazMat = new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false });
      const hazLamps = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const m = new THREE.Mesh(hazGeo, hazMat);
          m.position.set(sx * (hs.x / 2 - 0.1), hb.min.y + hs.y * 0.5, sz * (hs.z / 2 - 0.12));
          m.visible = false;
          hail.add(m);
          hazLamps.push(m);
        }
      }
      cars.push({
        body: hail, dir: -1, lane: HAIL.x, speed: 8.4, stopZ: HAIL.z, dwell: 0, stopped: false,
        hail: true, hazLamps, hazT: 0, dwellTime: 7.0,
      });
    }
  });

  // half extents measured once per body at spawn: the camera needs to know what it is allowed to
  // sit inside of, and doing setFromObject on eight meshes every frame is not a cost a weak phone
  // should pay. One Box3 per body, at load.
  for (const c of cars) {
    if (c.hx !== undefined) continue;
    const bb = new THREE.Box3().setFromObject(c.body);
    c.hx = (bb.max.x - bb.min.x) / 2;
    c.hz = (bb.max.z - bb.min.z) / 2;
    // how tall it is, so the camera knows whether lifting to roof height is enough or it has to go
    // over a truck. The market truck is twice the height of a car and the lens sat inside it.
    c.topY = bb.max.y;
  }

  // Headlight pools. At night a car is two bright dots and a dark shape, and the road under it stays
  // black; a warm patch of light on the tarmac in front of each one is what makes the traffic read as
  // moving light rather than as boxes sliding along. One additive quad per body, no light, no shader.
  // The beam, not a puddle: the light is strongest at the bumper and dies as it travels away, so the
  // texture is built per pixel along the length of the quad - peak just past the nose, a long fade to
  // nothing at 13 m - and narrows toward the car so the patch reads as a cone of light instead of a
  // white oval sprayed under the whole body.
  const poolTex = (() => {
    const W = 128, H = 192;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d');
    const img = x.createImageData(W, H);
    for (let py = 0; py < H; py++) {
      // py 0 is the far end of the beam (the canvas top is the quad's far edge), py H-1 is the bumper
      const t = 1 - py / (H - 1);
      const along = Math.pow(1 - t, 1.35);
      const halfW = 0.55 + 0.45 * (1 - t);
      for (let px = 0; px < W; px++) {
        const u = Math.abs(px / (W - 1) - 0.5) * 2 / halfW;
        // a smoothstep shoulder instead of a hard cut: the sides of the beam used to end on a
        // visible line where the falloff hit zero, which read as the edge of a decal.
        let across = 0;
        if (u < 1) {
          const k = Math.min(1, Math.max(0, (u - 0.28) / 0.72));
          across = 1 - k * k * (3 - 2 * k);
        }
        const a = along * across;
        const i = (py * W + px) * 4;
        img.data[i] = 255;
        img.data[i + 1] = 238;
        img.data[i + 2] = 202;
        img.data[i + 3] = Math.round(255 * a * 0.92);
      }
    }
    x.putImageData(img, 0, 0);
    return new THREE.CanvasTexture(c);
  })();
  const carPools = [];
  const poolGeo = new THREE.PlaneGeometry(3.4, 13.5);
  // a car sitting at the red light has its headlights on, but they are not doing the work of a car
  // that is moving: a stopped beam is dimmer, and it comes back up as the car pulls away.
  const POOL_ON = 0.55;
  const POOL_STOPPED = 0.16;
  // The fleet models load asynchronously, so the cars do not exist yet when this module is built: the
  // pools are attached on the first update that finds them, once each.
  function addCarPools() {
    for (const c of cars) {
      if (!c.body || c.pooled) continue;
      c.pooled = true;
      const pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({
        map: poolTex, transparent: true, opacity: POOL_ON, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }));
      pool.rotation.x = -Math.PI / 2;
      // the body's local -z is its nose (a dir -1 car carries no yaw and drives toward -z, a dir +1
      // car is turned by PI), so the beam hangs off the nose, not off the boot.
      pool.position.set(0, 0.26, -6.25);
      pool.renderOrder = 1;
      c.body.add(pool);
      c.pool = pool;
      carPools.push(pool);
    }
  }
  if (typeof window !== 'undefined') {
    window.__carPools = () => ({
      n: carPools.length,
      show: carPools.length ? carPools[0].visible : false,
      dim: cars.filter((c) => c.pool && c.pool.material.opacity < POOL_ON * 0.7).length,
      opacities: cars.filter((c) => c.pool).map((c) => +c.pool.material.opacity.toFixed(2)),
    });
    window.__carPoolsShow = (v) => { for (const p of carPools) p.visible = !!v; return carPools.length ? carPools[0].visible : false; };
  }

  let parkedLamps = [];
  let parkedBody = null;
  let hazT = 0;
  const WRAP = 155;
  const honks = [];
  // one list of the meshes that already cast, per car, so the cull never adds a caster it did not have
  const SHADOW_RANGE = 26;
  let shadowT = 0;
  function cullCarShadows(pp) {
    const r2 = SHADOW_RANGE * SHADOW_RANGE;
    for (const c of cars) {
      const b = c.body;
      if (!b) continue;
      if (!c.castMeshes) {
        c.castMeshes = [];
        b.traverse((o) => { if ((o.isMesh || o.isSkinnedMesh) && o.castShadow) c.castMeshes.push(o); });
        c.shadowOn = true;
      }
      const dx = b.position.x - pp.x;
      const dz = b.position.z - pp.z;
      const on = dx * dx + dz * dz < r2;
      if (on !== c.shadowOn) {
        c.shadowOn = on;
        for (const m of c.castMeshes) m.castShadow = on;
      }
    }
  }

  return {
    // a car that has been stopped by somebody standing in its lane leans on the horn once
    takeHonks: () => honks.splice(0, honks.length),
    // world boxes of the moving bodies and of the parked car, for overlap checks
    boxes: () => cars.map((c) => {
      const b = new THREE.Box3().setFromObject(c.body);
      return { minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z };
    }),
    // horizontal boxes of the traffic near a point, for the camera: the lens is not allowed inside a
    // moving body any more than inside the player's own car
    nearBoxes: (x, z, r = 16) => {
      const out = [];
      for (const c of cars) {
        const bx = c.body.position.x;
        const bz = c.body.position.z;
        if (Math.abs(bx - x) > r + 6 || Math.abs(bz - z) > r + 6) continue;
        const hx = c.hx || 1.1;
        const hz = c.hz || 2.5;
        out.push({ minX: bx - hx, maxX: bx + hx, minZ: bz - hz, maxZ: bz + hz, top: c.topY || 0 });
      }
      if (parkedBody) {
        const bx = parkedBody.position.x;
        const bz = parkedBody.position.z;
        if (Math.abs(bx - x) < r + 6 && Math.abs(bz - z) < r + 6) {
          out.push({ minX: bx - (parkedBody.userData.hx || 1.1), maxX: bx + (parkedBody.userData.hx || 1.1),
            minZ: bz - (parkedBody.userData.hz || 2.5), maxZ: bz + (parkedBody.userData.hz || 2.5),
            top: parkedBody.userData.topY || 0 });
        }
      }
      return out;
    },
    parkedBox: () => {
      if (!parkedBody) return null;
      const b = new THREE.Box3().setFromObject(parkedBody);
      return { minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z };
    },
    // where every moving body is, for the debug hooks
    list: () => cars.map((c) => ({
      x: +c.body.position.x.toFixed(2), z: +c.body.position.z.toFixed(2),
      scooter: !!(c.body.userData && c.body.userData.isScooter),
    })),
    // is a traffic car sitting on this spot? used so the player's car cannot drive through one.
    // padZ/padX are the player's own half length and half width plus a hair, so the two bodies stop
    // bumper to bumper instead of one sliding a third of its length inside the other.
    hit(x, z, padZ = 2.32, padX = 1.02) {
      for (const c of cars) {
        const halfW = 1.22 + padX;
        const halfL = (c.len || 4.4) * 0.5 + padZ;
        if (Math.abs(x - c.body.position.x) < halfW && Math.abs(z - c.body.position.z) < halfL) return c;
      }
      return null;
    },
    // nothing within pad metres of this z, in either lane: used before somebody steps off the kerb
    clearAt(z, pad = 11) {
      for (const c of cars) if (Math.abs(c.body.position.z - z) < pad) return false;
      return true;
    },
    // playerPos is passed only while the player is on foot: a car brakes for somebody standing in
    // its lane instead of driving through them. opts.blockers adds more people (the crossers).
    update(dt, playerPos, opts = {}) {
      // Every car on the block was drawn into the sun's shadow map whether it was beside the player or a
      // hundred metres up the street. Checked four times a second: cars past 26 m keep driving and keep
      // their lights, they just stop casting. Their shadow at that distance is a few pixels.
      shadowT += dt;
      if (shadowT > 0.25) {
        shadowT = 0;
        addCarPools();
        if (playerPos) cullCarShadows(playerPos);
      }
      // the parked car's hazards: on and off together, the way a stopped car flashes them
      hazT += dt;
      const blink = (hazT % 1.1) < 0.55;
      for (const m of parkedLamps) m.visible = blink;
      // keep a gap: a car that catches up to one ahead slows down instead of driving through it
      for (const c of cars) {
        let gap = Infinity;
        for (const o of cars) {
          if (o === c || o.dir !== c.dir) continue;
          const d = (o.body.position.z - c.body.position.z) * c.dir;
          if (d > 0 && d < gap) gap = d;
        }
        const need = 11 + (c.len || 0) * 0.5;
        let target = gap < need ? c.speed * 0.3 : c.speed;
        // red at the junction: pull up short of the line instead of driving through it
        if (opts.stopLine !== undefined && opts.stop) {
          const ahead = (opts.stopLine - c.body.position.z) * c.dir;
          if (ahead > 2.4 && ahead < 11) target = 0;
        }
        // somebody in the lane: the player, or a pedestrian on the zebra. A car eases off early and
        // stops short of them instead of driving through.
        let held = false;
        const inLane = (bp) => {
          const ahead = (bp.z - c.body.position.z) * c.dir;
          const across = Math.abs(bp.x - c.body.position.x);
          if (ahead > 0 && ahead < 9.5 && across < 2.4) {
            if (ahead < 6) held = true;
            return true;
          }
          return false;
        };
        let blocked = false;
        if (playerPos && inLane(playerPos)) blocked = true;
        if (opts.blockers) for (let bi = 0; bi < opts.blockers.length; bi++) { if (inLane(opts.blockers[bi])) blocked = true; }
        if (blocked) target = held ? 0 : target * 0.25;
        if (held && c.current < 1.2) {
          c.held = (c.held || 0) + dt;
          if (c.held > 0.9 && !c.honked) {
            c.honked = true;
            honks.push({ x: c.body.position.x, z: c.body.position.z });
          }
        } else if (!held) {
          c.held = 0;
          c.honked = false;
        }
        // the player's car cutting across in front of this one: it brakes to a stop, sits there for
        // two seconds and then pulls away. Nobody dies and nothing breaks - the street just reacts.
        if (opts.playerCar) {
          const pc = opts.playerCar;
          const aheadP = (pc.z - c.body.position.z) * c.dir;
          const acrossP = Math.abs(pc.x - c.body.position.x);
          if (!(c.cut > 0) && aheadP > 0.8 && aheadP < 13 && acrossP < 3.4 && (c.current || 0) > 1.5) {
            c.cut = 2.0;
            if (!c.cutHonked) {
              c.cutHonked = true;
              honks.push({ x: c.body.position.x, z: c.body.position.z });
            }
          }
          if (c.cut > 0) {
            c.cut -= dt;
            target = 0;
            if (c.cut <= 0) c.cutHonked = false;
          }
          // hard stop: the player's car is a solid object, not a lane marker. Inside bumper range this
          // car holds whatever the cut timer says, so it can never creep into the player's body.
          const nearGap = (c.len || 4.4) * 0.5 + 2.45;
          if (aheadP > -0.4 && aheadP < nearGap && acrossP < 2.3) {
            target = 0;
            c.cut = Math.max(c.cut || 0, 0.35);
          }
        }
        // the bus eases into the stop, holds for a moment, then pulls away again
        if (c.stopZ !== undefined) {
          const ahead = (c.stopZ - c.body.position.z) * c.dir;
          if (c.dwell > 0) {
            c.dwell -= dt;
            target = 0;
            // doors: open over the first 0.6 s of the stop, shut again over the last 0.7 s
            const elapsed = (c.dwellMax || 3.6) - Math.max(0, c.dwell);
            c.door = Math.max(0, Math.min(1, Math.min(elapsed / 0.6, Math.max(0, c.dwell) / 0.7)));
          } else if (ahead > 0 && ahead < 13) {
            target = Math.min(target, Math.max(0, ahead * 0.85));
            if (ahead < 1.1 && (c.current || 0) < 0.6 && !c.stopped) {
              c.stopped = true;
              c.dwellMax = c.dwellTime || 3.6;
              c.dwell = c.dwellMax;
              target = 0;
            }
          }
        }
        if (c.hazLamps) {
          const waiting = (c.dwell || 0) > 0;
          if (waiting) {
            c.hazT = (c.hazT + dt) % 0.9;
            if (!c.hailed) { c.hailed = true; honks.push({ x: c.body.position.x, z: c.body.position.z }); }
          } else {
            c.hailed = false;
          }
          const on = waiting && c.hazT < 0.45;
          for (let i = 0; i < c.hazLamps.length; i++) c.hazLamps[i].visible = on;
        }
        if (c.stopZ !== undefined) {
          // the door leaves ride on the stop state, and close themselves once the bus pulls away
          if (!(c.dwell > 0)) c.door = Math.max(0, (c.door || 0) - dt * 2.2);
          const leaves = c.body.userData && c.body.userData.doorLeaves;
          if (leaves) {
            const o = c.door || 0;
            const base = c.body.userData.doorBaseZ;
            for (let i = 0; i < leaves.length; i++) leaves[i].position.z = base[i] + (i === 0 ? -1 : 1) * 0.58 * o;
          }
        }
        c.current = c.current === undefined ? target : c.current + (target - c.current) * Math.min(1, dt * 2.5);
        // the beam follows the speed: bright while the car is travelling, dim while it sits at the
        // red light, and it fades between the two instead of snapping.
        if (c.pool) {
          const want = (c.current || 0) > 1.6 ? POOL_ON : POOL_STOPPED;
          const m = c.pool.material;
          m.opacity += (want - m.opacity) * Math.min(1, dt * 2.2);
        }
        c.body.position.z += c.current * dt * c.dir;
        c.baseX = c.lane;
        if (c.weave) {
          c.weaveT += dt;
          c.baseX = c.lane + Math.sin(c.weaveT * 0.45) * 0.5;
          c.body.position.x = c.baseX;
          c.body.rotation.y = (c.dir === -1 ? 0 : Math.PI) - Math.cos(c.weaveT * 0.45) * 0.12;
        }
        // the bicycle pedals: wheels turn with the distance covered and the knees open and close
        if (c.bike) {
          const ud = c.body.userData;
          c.spin += c.current * dt * 3.0;
          if (ud.wheels) for (const w of ud.wheels) w.rotation.x = c.spin;
          if (ud.legs) {
            for (const leg of ud.legs) {
              const ph = c.spin + (leg.sx > 0 ? Math.PI : 0);
              leg.thigh.rotation.x = Math.sin(ph) * 0.5;
              leg.shin.rotation.x = Math.max(0, Math.cos(ph)) * 0.55;
              leg.thigh.position.z = leg.base.tz + Math.sin(ph) * 0.05;
              leg.shin.position.z = leg.base.sz + Math.cos(ph) * 0.07;
              leg.shin.position.y = 0.56 + Math.max(0, Math.cos(ph)) * 0.04;
            }
          }
        }
        // give the parked car a berth: anything in the kerb-side lane eases toward the centre line while it
        // passes, the way traffic does around a car left at the kerb, then drifts back
        if (c.lane > 0) {
          const dz = Math.abs(c.body.position.z - PARKED.z);
          const push = dz < 12 ? (1 - dz / 12) * 2.2 : 0;
          c.baseX = c.lane + (c.weave ? Math.sin(c.weaveT * 0.45) * 0.5 : 0) - push;
        }
        // the horn: pull over toward the centre line for a moment, then drift back
        c.yield = Math.max(0, (c.yield || 0) - dt);
        c.aside = damp(c.aside || 0, c.yield > 0 ? 1.25 : 0, 3.0, dt);
        c.body.position.x = (c.baseX === undefined ? c.lane : c.baseX) - Math.sign(c.lane || 1) * c.aside;
        // brake lights: a car pulling up for a light, a pedestrian or the gap ahead lights its rear
        // lenses brighter, which is the one thing that makes moving traffic read as traffic at night
        const braking = target < c.speed * 0.6 && c.current < c.speed * 0.92;
        const rear = c.body.userData && c.body.userData.rearMat;
        if (rear) {
          const want = braking ? 0xff5a2e : 0xff3b28;
          if (c.brakeLit !== want) {
            rear.color.setHex(want);
            c.brakeLit = want;
          }
        }
        if (c.dir < 0 && c.body.position.z < -WRAP) { c.body.position.z = WRAP; c.stopped = false; c.dwell = 0; }
        if (c.dir > 0 && c.body.position.z > WRAP) { c.body.position.z = -WRAP; c.stopped = false; c.dwell = 0; }
      }
    },
    // the player leaned on the horn: whatever is directly in front in that lane gives way toward the
    // centre line for a moment, then drifts back to its lane
    hornYield(x, z, reach = 24) {
      let n = 0;
      for (const c of cars) {
        const ahead = (z - c.body.position.z) * c.dir;
        const across = Math.abs(x - c.body.position.x);
        if (ahead > 0.5 && ahead < reach && across < 3.4) { c.yield = 1.7; n++; }
      }
      return n;
    },
    // is a car close to this spot? crossing pedestrians wait at the curb rather than walking through
    near(x, z, r = 6.5) {
      return cars.some((c) => Math.abs(c.body.position.z - z) < r && Math.abs(c.body.position.x - x) < 5.5);
    },
    place(i, z) {
      const c = cars[i];
      if (!c) return null;
      c.body.position.z = z;
      return +z.toFixed(1);
    },
    count: () => cars.length,
    // test hook: put the bus at a given z, so it can be photographed at the stop on any device
    busTo(z) {
      for (const c of cars) {
        if (c.stopZ === undefined) continue;
        c.body.position.z = z;
        c.dwell = 0; c.stopped = false; c.current = 0;
        return +z.toFixed(1);
      }
      return null;
    },
    // the bus that serves the stop, so the people waiting can watch it come in
    bus() {
      for (const c of cars) {
        if (c.stopZ === undefined) continue;
        return {
          x: c.lane, z: c.body.position.z, stopZ: c.stopZ,
          speed: +(c.current || 0).toFixed(2), stopped: (c.dwell || 0) > 0,
          door: +(c.door || 0).toFixed(2),
        };
      }
      return null;
    },
    debug: () => cars.map((c) => ({ z: +c.body.position.z.toFixed(1), lane: +c.lane.toFixed(2), dir: c.dir, speed: +c.speed.toFixed(1), cur: +(c.current || 0).toFixed(2), cut: +(c.cut || 0).toFixed(2), yield: +(c.yield || 0).toFixed(2), braking: c.brakeLit === 0xff5a2e,
      hail: !!c.hail, dwell: +((c.dwell || 0)).toFixed(1), haz: c.hazLamps ? c.hazLamps[0].visible : null })),
    // how close the nearest car is, as one number and no allocation: the mix follows it every frame
    nearestDist(x, z) {
      let best = Infinity;
      for (const c of cars) {
        const dx = c.lane - x;
        const dz = c.body.position.z - z;
        const d = dx * dx + dz * dz;
        if (d < best) best = d;
      }
      return Math.sqrt(best);
    },
  };
}
