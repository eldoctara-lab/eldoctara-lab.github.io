// Boot, loop, mode switching (on foot / in the car), HUD, and the capture hook used for stills and video.
import * as THREE from 'three';
import { buildWorld, setRendererForPMREM } from './world.js';
import { Car, makeParkedCar } from './car.js';
import { loadFleet, makeFleetCar } from './fleet.js';
import { Player } from './player.js';
import { CameraRig } from './camera.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { spawnPeds, makeContactShadow } from './peds.js';
import { spawnTraffic } from './traffic.js';
import { createObjective } from './objective.js';
import { clamp, damp, mulberry32, mergeGeoms, ar } from './util.js';
import { EffectComposer } from '../vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/addons/postprocessing/OutputPass.js';
import { ShaderPass } from '../vendor/addons/postprocessing/ShaderPass.js';

const params = new URLSearchParams(location.search);
const CAPTURE = params.get('capture') === '1';
const FORCE_TOUCH = params.get('touch') === '1';

const canvas = document.getElementById('view');
const loadingEl = document.getElementById('loading');

const hudEl = document.getElementById('hud');
const touchEl = document.getElementById('touch');
const promptEl = document.getElementById('prompt');
const hintEl = document.getElementById('hint');
const talkEl = document.getElementById('talk');
const speedoEl = document.getElementById('speedo');
const speedValEl = document.getElementById('speedVal');
const dialEl = document.getElementById('dialArc');
const gearEl = document.getElementById('gearTag');
const btnActionEl = document.getElementById('btnAction');
const btnHornEl = document.getElementById('btnHorn');

window.addEventListener('error', (e) => {
  loadingEl.classList.remove('gone');
  loadingEl.textContent = 'خطأ: ' + (e.message || e.error);
});

const isCoarse = FORCE_TOUCH || window.matchMedia('(pointer: coarse)').matches;
const MOBILE = isCoarse || Math.min(window.innerWidth, window.innerHeight) < 720;

const AA = params.get('aa');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: AA === '1' ? true : AA === '0' ? false : !MOBILE,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: CAPTURE,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MOBILE ? 2 : 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 900);
setRendererForPMREM(renderer);
const world = buildWorld(scene, { mobile: MOBILE });

// ---------------- post-processing ----------------
// Night lights bloom: lamps, neon shopfronts, head lamps and brake bars glow instead of reading as flat dots.
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

// A stray NaN/Inf pixel in the HDR buffer (a skinned vertex or a light blowing up for one frame)
// used to smear the whole frame white once bloom blurred it. Clamp before bloom so it can never spread.
const clampPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uMax: { value: 10.0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: [
    'uniform sampler2D tDiffuse; uniform float uMax; varying vec2 vUv;',
    'void main() {',
    '  vec3 c = texture2D(tDiffuse, vUv).rgb;',
    '  if (!(c.r <= uMax)) c.r = c.r < 0.0 ? 0.0 : 1.0;',   // NaN -> neutral, +Inf -> 1
    '  if (!(c.g <= uMax)) c.g = c.g < 0.0 ? 0.0 : 1.0;',
    '  if (!(c.b <= uMax)) c.b = c.b < 0.0 ? 0.0 : 1.0;',
    '  gl_FragColor = vec4(clamp(c, vec3(0.0), vec3(uMax)), 1.0);',
    '}',
  ].join('\n'),
});
composer.addPass(clampPass);
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.70, 0.38, 1.95);
composer.addPass(bloomPass);
const bp = params.get('bloom');
if (bp) { const [bs, br, bt] = bp.split(',').map(Number); bloomPass.strength = bs; bloomPass.radius = br; bloomPass.threshold = bt; }
composer.addPass(new OutputPass());
let bloomOn = true;
function renderFrame() {
  if (bloomOn) composer.render();
  else renderer.render(scene, camera);
}

// ---------------- actors ----------------
const player = new Player();
player.place(2.2, 47, Math.PI);
scene.add(player.group);

const car = new Car({ color: 0xa8281f });
car.place(2.6, 41, Math.PI);
scene.add(car.group);
if (params.get('nobeam') === '1') car.model.beam.visible = false;
if (params.get('beam')) car.model.beam.intensity = +params.get('beam');

const parked = [
  [-5.75, 30, 0, 0x2f3f52], [5.75, 22, Math.PI, 0x4a4a4f], [-5.75, 6, 0, 0x9aa0a6, 1],
  [5.75, -14, Math.PI, 0x25424a], [-5.75, -34, 0, 0x5c3a2e], [5.75, -96, Math.PI, 0x3a3f4a],
  [-5.75, 78, 0, 0x4b4238], [5.75, 96, Math.PI, 0x2d3b34], [-5.75, -128, 0, 0x53483f],
];
const carColliders = [];
const parkedGroups = [];
for (const [x, z, yaw, color] of parked) {
  const g = makeParkedCar(color);
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  scene.add(g);
  parkedGroups.push(g);
  carColliders.push({ minX: x - 1.15, maxX: x + 1.15, minZ: z - 2.35, maxZ: z + 2.35 });
}

// swap the boxy procedural parked cars for real car bodies once they arrive
loadFleet((models) => {
  if (!models.length) return;
  parked.forEach(([x, z, yaw, color, lit], i) => {
    // a car standing at the kerb has its lights off: no beam pool, only the traffic throws one. The one
    // outside the laundromat is the exception - somebody sits in it with the engine running talking to a
    // man at the driver's window, so its headlights are on and the pool lies under them.
    const body = makeFleetCar(models, i, color, { pool: !!lit });
    if (!body) return;
    const old = parkedGroups[i];
    if (old) scene.remove(old);
    body.position.set(x, 0, z);
    body.rotation.y = yaw;
    scene.add(body);
    if (lit) {
      // the pool on the asphalt is painted, not thrown: with nothing under it the kerb beside the car
      // stayed black. One warm point light at the nose, so the headlights actually light the road and the
      // man standing at the driver's window is lit by the car he is talking into.
      const beam = new THREE.PointLight(0xffe4b8, 7, 7.5, 2);
      beam.position.set(0, 0.55, -0.7);
      body.add(beam);
    }
  });
});

const colliders = world.colliders.concat(carColliders);

// people on the sidewalks + soft contact shadows so the car and the player sit on the road
const peds = spawnPeds(scene, { count: params.get('nopeds') === '1' ? 0 : (MOBILE ? 11 : 14), maxModels: MOBILE ? 5 : 99 });

// every shop gets a real person behind the counter, from the same body family as the crowd: the old
// capsule blob read as a mannequin and was half hidden by the counter anyway
// where the busker stands on the east pavement, so the mix can find him
const BUSKER_POS = { x: 9.55, z: -4.0 };
let buskerLevel = 0;

// state for the deli shopper; declared before the peds-ready callback so the callback can use it
const shopperActor = {
  body: null, state: 'home', t: 0, home: new THREE.Vector3(), bag: null, deli: null, trips: 0,
};
// people who cross the road at the zebra outside the barber. They only step off the kerb when the
// lane is clear, and the traffic brakes for them like it brakes for the player.
const CROSS_Z = 16;
const CROSS_FROM = -7.8;
const CROSS_TO = 7.8;
const crossers = [];
const kids = [];
let vendUser = null;
let crossStartAt = -99;

peds.onReady(() => {
  const krng = mulberry32(90210);
  // staff colours, deliberately away from the red the player and half the crowd wear, so a shopkeeper
  // never merges into the person standing in the doorway
  const UNIFORMS = [0x2b4a63, 0x1f5f5a, 0x5a4a7a, 0x8a6a20];
  const recolor = (body, hex, part) => {
    body.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m && new RegExp(part, 'i').test(m.name || '')) m.color.setHex(hex);
    });
  };
  world.shops.forEach((shop, i) => {
    if (!shop.keeper) return;
    const uniform = UNIFORMS[i % UNIFORMS.length];
    const body = peds.stand(krng);
    if (body) {
      body.position.copy(shop.keeper.position);
      body.rotation.y = shop.side > 0 ? -Math.PI / 2 : Math.PI / 2;
      recolor(body, uniform, 'shirt');
      shop.keeper.visible = false;
      shop.group.add(body);
      shop.keeperBody = body;
      registerKeeper(shop, body);
    }
    // someone browsing the shelves, so a shop reads as open rather than empty
    if (shop.customer) {
      const shopper = peds.stand(krng);
      if (shopper) {
        shopper.position.set(shop.customer.x, 0, shop.customer.z);
        shopper.rotation.y = shop.customer.yaw;
        shop.group.add(shopper);
        shop.shopperBody = shopper;
      }
    }
  });

  // a customer who actually walks in off the pavement, stops at the shelves for a while, and walks back
  // out again. Fixed route, fixed speed: the same shop on every load.
  const walkShop = world.shops.find((s) => s.customer && s.name === 'DELI') || world.shops.find((s) => s.customer);
  if (walkShop) {
    const body = peds.stand(krng, { clip: 'walk' });
    if (body) {
      const side = walkShop.side;
      const shelf = walkShop.customer;
      const pts = [
        { x: walkShop.door.x - side * 2.8, z: walkShop.door.z },
        { x: walkShop.door.x, z: walkShop.door.z },
        { x: shelf.x - side * 1.0, z: shelf.z + 1.35 },
      ];
      body.position.set(pts[0].x, 0, pts[0].z);
      body.rotation.y = Math.atan2(pts[1].x - pts[0].x, pts[1].z - pts[0].z);
      walkShop.group.add(body);
      shopWalkers.push({ body, pts, route: [1, 2, 1, 0], i: 0, wait: 0.6, speed: 1.0, browse: 9, pause: 3 });
    }
  }

  // a second customer going into the barber, on his own generator and his own slower pace, so the two
  // are never in step and adding him shifts nothing else on the street
  const barberShop = world.shops.find((s) => s.name === 'BARBER' && s.customer);
  if (barberShop) {
    const wrng = mulberry32(773311);
    const body = peds.stand(wrng, { clip: 'walk' });
    if (body) {
      const side = barberShop.side;
      const shelf = barberShop.customer;
      const pts = [
        { x: barberShop.door.x - side * 2.8, z: barberShop.door.z },
        { x: barberShop.door.x, z: barberShop.door.z },
        { x: shelf.x - side * 1.0, z: shelf.z + 1.35 },
      ];
      body.position.set(pts[0].x, 0, pts[0].z);
      body.rotation.y = Math.atan2(pts[1].x - pts[0].x, pts[1].z - pts[0].z);
      barberShop.group.add(body);
      shopWalkers.push({ body, pts, route: [1, 2, 1, 0], i: 0, wait: 2.4, speed: 0.85, browse: 7, pause: 3.5 });
    }
  }

  // window shoppers: people stopped at a lit shop window with their back to the street, which reads
  // as a living pavement much better than another walker
  const WINDOWS = [
    { x: 8.6, z: 25.6, yaw: Math.PI / 2 },
    { x: 8.9, z: 34.6, yaw: Math.PI / 2 },
    { x: -8.7, z: 19.6, yaw: -Math.PI / 2 },
  ];
  for (const w of WINDOWS) {
    const looker = peds.stand(krng);
    if (!looker) break;
    looker.position.set(w.x + (krng() - 0.5) * 0.3, 0, w.z + (krng() - 0.5) * 0.8);
    looker.rotation.y = w.yaw;
    scene.add(looker);
  }

  // a busker on the east pavement: the street had people walking and people waiting, but nobody doing
  // anything. The guitar is built from a few boxes so the silhouette has a waist, an angled neck and a
  // headstock - a single rectangle read as a plank from six metres. His arm is lifted onto the neck with
  // a bone rotation, because a guitar floating in front of a body with both arms down reads as pasted on.
  const busker = peds.stand(krng);
  if (busker) {
    busker.position.set(BUSKER_POS.x, 0, BUSKER_POS.z);
    busker.rotation.y = -Math.PI / 2;
    scene.add(busker);
    peds.waitAt(busker);

    const bone = (re) => { let found = null; busker.traverse((o) => { if (!found && o.isBone && re.test(o.name || '')) found = o; }); return found; };
    const upper = bone(/upperarm.*r$/i) || bone(/upperarm/i);
    const lower = bone(/lowerarm.*r$/i) || bone(/lowerarm/i);
    const hand = bone(/fist.*r$/i) || bone(/fist/i);
    const qU = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.95);
    const qL = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -1.15);
    if (upper) upper.quaternion.multiply(qU);
    if (lower) lower.quaternion.multiply(qL);
    // the mixer rewrites these bones every frame, so the pose is re-applied after peds.update() below
    buskerArm = { upper, lower, qU, qL };
    busker.updateMatrixWorld(true);

    const guitar = new THREE.Group();
    const woodMatG = new THREE.MeshStandardMaterial({ color: 0xe0a860, roughness: 0.45, emissive: 0x8a5a20, emissiveIntensity: 1.0 });
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.7, emissive: 0x241408, emissiveIntensity: 0.5 });
    // lower bout, waist and upper bout: three boxes, so the outline is an hourglass and not a plank
    const low = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.13), woodMatG);
    low.position.y = -0.12;
    const waist = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.12), woodMatG);
    waist.position.y = 0.1;
    const up = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.12), woodMatG);
    up.position.y = 0.27;
    guitar.add(low, waist, up);
    // the neck leans away from the body, with a headstock and three pegs at the end
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.06), darkWood);
    neck.position.set(0.12, 0.64, 0.005);
    neck.rotation.z = -0.32;
    guitar.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.04), darkWood);
    head.position.set(0.22, 0.93, 0.005);
    head.rotation.z = -0.32;
    guitar.add(head);
    for (let i = 0; i < 3; i++) {
      const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 6), new THREE.MeshStandardMaterial({ color: 0xcfd6dd, roughness: 0.3, metalness: 0.8 }));
      peg.rotation.x = Math.PI / 2;
      peg.position.set(0.19 + i * 0.03, 0.9 + i * 0.03, 0.005);
      guitar.add(peg);
    }
    // where the hand ended up after the arm rotation decides where the neck goes
    const handPos = new THREE.Vector3();
    if (hand) hand.getWorldPosition(handPos); else handPos.set(0, 1.05, 0.3);
    const local = busker.worldToLocal(handPos.clone());
    guitar.position.set(local.x - 0.12, local.y - 0.4, local.z - 0.06);
    guitar.rotation.set(0.15, 0, 0.18);
    busker.add(guitar);

    // the case on the ground, bigger and with coins that catch the light
    const caseMesh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.92), new THREE.MeshStandardMaterial({ color: 0x33363e, roughness: 0.8 }));
    caseMesh.position.set(0.62, 0.07, 0.05);
    busker.add(caseMesh);
    const caseLining = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.02, 0.8), new THREE.MeshStandardMaterial({ color: 0x7a1f1f, roughness: 0.9 }));
    caseLining.position.set(0.62, 0.135, 0.05);
    busker.add(caseLining);
    const coinMat = new THREE.MeshStandardMaterial({ color: 0xffd97a, roughness: 0.25, metalness: 0.8, emissive: 0xffb347, emissiveIntensity: 0.8 });
    for (let i = 0; i < 5; i++) {
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 8), coinMat);
      coin.position.set(0.5 + (i % 3) * 0.1, 0.15, -0.2 + i * 0.12);
      busker.add(coin);
    }
    window.__buskerHand = { hand: handPos.toArray().map((v) => +v.toFixed(2)), local: local.toArray().map((v) => +v.toFixed(2)) };
  }

  // the street food vendor, behind his cart: world.js already builds the cart and its umbrella at
  // (10.55, 8.0), but nobody was standing at it. He faces the cart, back to the road, where a vendor
  // would stand.
  const vendor = peds.stand(krng);
  if (vendor) {
    vendor.position.set(9.45, 0, 8.0);
    vendor.rotation.y = Math.PI / 2;
    scene.add(vendor);
    peds.waitAt(vendor);
  }

  // people standing in pairs facing each other, talking: two bodies turned toward each other read as a
  // conversation, which is what a pavement has and a row of walkers does not. Placed after every other
  // body so the generator's draws above stay exactly where they were.
  const TALKS = [
    { x: 8.8, z: -11.5 },
    { x: -9.0, z: 12.5 },
  ];
  for (const t of TALKS) {
    const a = peds.stand(krng);
    const b = peds.stand(krng);
    if (!a || !b) break;
    a.position.set(t.x + (krng() - 0.5) * 0.25, 0, t.z - 0.62);
    a.rotation.y = 0;
    b.position.set(t.x + (krng() - 0.5) * 0.25, 0, t.z + 0.62);
    b.rotation.y = Math.PI;
    scene.add(a, b);
    peds.waitAt(a);
    peds.waitAt(b);
  }

  // people waiting at the two bus stops: the pavement needed somebody standing still on it
  const STOPS = [{ x: 6.5 + 2.6, z: 22, yaw: -Math.PI / 2 }, { x: -(6.5 + 2.6), z: -34, yaw: Math.PI / 2 }];
  for (const stop of STOPS) {
    const waiting = peds.stand(krng);
    if (!waiting) break;
    waiting.position.set(stop.x + (krng() - 0.5) * 0.5, 0, stop.z + (krng() - 0.5) * 1.2);
    waiting.rotation.y = stop.yaw;
    scene.add(waiting);
    peds.waitAt(waiting);
    // the one at the shelter is the one who gets on the bus
    if (stop.z === 22) stopWaiter = waiting;
  }
  // people standing in twos and threes with their shoulders turned to each other. The pavement already
  // had bodies on it; a crowd reads dead when nobody is ever talking to anybody. Fixed spots and the same
  // seeded rng as everything else, so the groups land in the same place on every load.
  const CHATS = [
    { x: 10.3, z: 21.0, n: 2, axis: 'z' },
    { x: -10.3, z: -33.2, n: MOBILE ? 2 : 3, axis: 'z' },
    { x: -9.0, z: 21.6, n: 2, axis: 'x', yaw: -Math.PI / 2 },
  ];
  for (const c of CHATS) {
    for (let i = 0; i < c.n; i++) {
      const talker = peds.stand(krng);
      if (!talker) break;
      const off = (i - (c.n - 1) / 2) * 0.95;
      if (c.axis === 'z') {
        // the pair stands across the pavement facing each other, one shoulder toward the street
        talker.position.set(c.x + (krng() - 0.5) * 0.25, 0, c.z + off);
        talker.rotation.y = (off > 0 ? Math.PI : 0) + (off > 0 ? 0.4 : -0.4);
      } else {
        // two people at one lit window, turned in toward each other instead of both staring at the glass
        talker.position.set(c.x + (krng() - 0.5) * 0.3, 0, c.z + off);
        talker.rotation.y = c.yaw + (off > 0 ? -0.85 : 0.85);
      }
      scene.add(talker);
    }
  }

  // the food cart needs somebody behind it, or it reads as abandoned furniture
  if (world.cart) {
    const vendor = peds.stand(krng);
    if (vendor) {
      vendor.position.set(world.cart.x, 0, world.cart.z + 1.55);
      vendor.rotation.y = -Math.PI / 2;
      scene.add(vendor);
    }
  }

  // people sitting on the benches: the street had eight benches and nobody ever used one. Deterministic
  // picks spread down both pavements, so the same three benches are taken on every load.
  if (world.benchSpots && world.benchSpots.length) {
    const TAKEN = MOBILE ? [3, 5] : [1, 3, 5];
    for (const i of TAKEN) {
      const bench = world.benchSpots[i % world.benchSpots.length];
      const sitter = peds.seat(bench, krng);
      if (!sitter) break;
      scene.add(sitter);
    }
  }

  // somebody playing at the arcade cabinets: the room had a keeper and a shelf browser but nobody in
  // front of a lit screen. Last stand() call on purpose, so every other body stays exactly where it was.
  for (const shop of world.shops) {
    if (!shop.arcadePlayer) continue;
    const gamer = peds.stand(krng);
    if (!gamer) break;
    gamer.position.set(shop.arcadePlayer.x, 0, shop.arcadePlayer.z);
    gamer.rotation.y = shop.arcadePlayer.yaw;
    // a teal shirt, away from the red the player wears, so the person at the cabinet never reads as
    // a second player standing next to him
    recolor(gamer, 0x2f7a6a, 'shirt');
    shop.group.add(gamer);
    shop.gamerBody = gamer;
  }

  // the barbershop: somebody in the chair with the barber standing behind him, so the room reads as a
  // barbershop from the doorway instead of a room with a chair in it. Last draws on the generator, so
  // every body placed above stays exactly where it was.
  const chairShop = world.shops.find((s) => s.chair);
  if (chairShop) {
    const c = chairShop.chair;
    const client = peds.seat(c, krng);
    if (client) {
      scene.add(client);
      chairShop.clientBody = client;
    }
    const barber = peds.stand(krng);
    if (barber) {
      barber.position.set(c.x - chairShop.side * 0.66, 0, c.z);
      barber.rotation.y = c.rot;
      recolor(barber, 0x24405a, 'shirt');
      chairShop.group.add(barber);
      chairShop.barberBody = barber;
      // the barber works: his arm keeps a small cutting motion on top of the idle clip, and he still
      // turns and raises a hand when the player walks in, like the shopkeepers behind the counters
      registerKeeper(chairShop, barber, { cut: true });
    }
  }

  // the shopper outside the deli: spawned last, so every rng draw above stays exactly where it was
  const shopperDeli = world.shops.find((s) => s.name === 'DELI');
  const walker = peds.stand(krng, { clip: 'walk' });
  if (shopperDeli && walker) {
    shopperActor.deli = shopperDeli;
    shopperActor.home.set(shopperDeli.door.x + 2.6, 0, shopperDeli.door.z + 3.4);
    walker.position.copy(shopperActor.home);
    walker.rotation.y = Math.PI / 2;
    scene.add(walker);
    shopperActor.body = walker;
    const bag = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.26, 0.12),
      new THREE.MeshStandardMaterial({ color: 0xe8dfc6, roughness: 0.95, metalness: 0.0 }),
    );
    bag.position.set(0.2, 0.62, 0.05);
    bag.castShadow = true;
    bag.visible = false;
    walker.add(bag);
    shopperActor.bag = bag;
    if (walker.userData.mixer) { walker.userData.mixer.setTime(0); walker.userData.mixer.timeScale = 0; }
  }

  // three people waiting on the kerb by the zebra, spawned after the shopper so the rng stays put
  for (let i = 0; i < 3; i++) {
    const body = peds.stand(krng, { clip: 'walk' });
    if (!body) break;
    body.position.set(CROSS_FROM, 0, CROSS_Z - 1.2 + i * 1.15);
    body.rotation.y = Math.PI / 2;
    scene.add(body);
    if (body.userData.mixer) { body.userData.mixer.setTime(0); body.userData.mixer.timeScale = 0; }
    crossers.push({ body, fromX: CROSS_FROM, toX: CROSS_TO, state: 'wait', t: 0, pause: 4.5 + i * 2.6, trips: 0 });
  }

  // three kids in the crowd: every body on the street is between 1.7 and 1.9 m, so a pavement of
  // adults reads as a scale model. These are ordinary bodies with the whole group scaled down, which
  // keeps the feet on the ground (the rig's own offset is inside the group) and the idle clip intact.
  // All three stand still, so no walk cycle is being played at the wrong stride length, and they are
  // spawned last so every rng draw above stays exactly where it was.
  const KIDS = [
    { x: 8.55, z: 20.6, yaw: -Math.PI / 2, scale: 0.66 },   // waiting under the shelter roof
    { x: 8.35, z: 23.4, yaw: -Math.PI / 2, scale: 0.71 },   // at the kerb by the ad panel
    { x: -9.75, z: -14.1, yaw: Math.PI / 2, scale: 0.63 },  // reading the deli's chalk board
  ];
  for (const k of KIDS) {
    const kid = peds.stand(krng);
    if (!kid) break;
    kid.scale.setScalar(k.scale);
    kid.position.set(k.x, 0, k.z);
    kid.rotation.y = k.yaw;
    scene.add(kid);
    peds.waitAt(kid);
    kids.push({ body: kid, scale: k.scale });
  }

  // somebody using the drinks machine: it stood against the wall with nobody ever at it, so it read as
  // decoration. One body from the same crowd stands square in front of the lit face, facing it, spawned
  // last so every rng draw above stays exactly where it was.
  {
    const user = peds.stand(krng);
    if (user) {
      user.position.set(-10.02, 0, -22.6);
      user.rotation.y = -Math.PI / 2;
      scene.add(user);
      vendUser = user;
    }
  }

  // a queue at the cash machine. The lit screen stood alone on a dead stretch of wall: a light at eye
  // height with nobody ever in front of it reads as decoration. One man square to the keypad with his
  // arm up on it, two waiting behind him along the wall, the last one half turned out to the street.
  // Fixed spots and the last draws on the generator, so every body placed above stays exactly where it was.
  {
    const AX = 11.2;
    const AZ = 2.0;
    const atMachine = peds.stand(krng);
    if (atMachine) {
      atMachine.position.set(AX - 0.68, 0, AZ);
      atMachine.rotation.y = Math.PI / 2;
      scene.add(atMachine);
      // pose him with the idle clip first: the reach is solved against the pose he actually holds
      if (atMachine.userData.mixer) atMachine.userData.mixer.update(0.5);
      atMachine.updateMatrixWorld(true);
      atmArm = registerAtmArm(atMachine, new THREE.Vector3(AX, 1.22, AZ));
      atmUser = atMachine;
    }
    const behind = peds.stand(krng);
    if (behind) {
      behind.position.set(AX - 0.74, 0, AZ + 1.02);
      behind.rotation.y = Math.PI / 2 - 0.44;
      scene.add(behind);
      peds.waitAt(behind);
    }
    const back = peds.stand(krng);
    if (back) {
      back.position.set(AX - 0.44, 0, AZ + 2.15);
      back.rotation.y = -0.5;
      scene.add(back);
    }
  }

  // the market front. The widest lit windows on the street are down here at z -31 and nobody ever stood
  // in front of them. Two crates stacked against the wall, one man sitting on them with his shopping
  // between his feet, a second standing over him talking, a third reading the window. Crates first so
  // the seat height is the crate, not a guess. Spawned last: every body above stays where it was.
  {
    const MX = 10.62;
    const MZ = -31.5;
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x7d5c39, roughness: 0.92, metalness: 0.0 });
    const crateEdge = new THREE.MeshStandardMaterial({ color: 0x5d4227, roughness: 0.95, metalness: 0.0 });
    const CRATE = 0.52;
    const CH = 0.44;
    const crateAt = (x, z, y, rot) => {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(CRATE, CH, CRATE), crateMat);
      box.castShadow = true;
      g.add(box);
      // a slat across each face, so it reads as a crate and not a cube
      for (const [w, h, d, oy] of [[CRATE + 0.02, 0.06, CRATE + 0.02, CH * 0.28]]) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), crateEdge);
        slat.position.y = oy;
        g.add(slat);
      }
      g.position.set(x, y + CH / 2, z);
      g.rotation.y = rot;
      return g;
    };
    // two crates side by side against the wall: he sits on one, the other is where the second bag goes
    const sitCrate = crateAt(MX, MZ, 0, 0.12);
    const sideCrate = crateAt(MX, MZ - 0.66, 0, -0.08);
    scene.add(sitCrate, sideCrate);
    const seatSpot = { x: MX, z: MZ, rot: -Math.PI / 2 + 0.18, seatY: CH + 0.02 };
    const sitter = peds.seat(seatSpot, krng);
    if (sitter) scene.add(sitter);
    // the one standing over him, turned in toward the crates
    const talker = peds.stand(krng);
    if (talker) {
      talker.position.set(MX - 0.5, 0, MZ + 1.05);
      // square on to the man on the crates, so the pair reads as a conversation and not a queue
      talker.rotation.y = Math.atan2(MX - talker.position.x, MZ - talker.position.z);
      scene.add(talker);
      peds.waitAt(talker);
    }
    // and one reading the window beside them
    const reader = peds.stand(krng);
    if (reader) {
      reader.position.set(MX + 0.04, 0, MZ + 2.25);
      reader.rotation.y = Math.PI / 2 + 0.15;
      scene.add(reader);
    }
    // his shopping, on the ground between his feet
    const bag = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.34, 0.2),
      new THREE.MeshStandardMaterial({ color: 0x9c8f70, roughness: 0.95, metalness: 0.0 }),
    );
    bag.position.set(MX - 0.46, 0.17, MZ - 0.42);
    bag.rotation.y = 0.4;
    bag.castShadow = true;
    scene.add(bag);
  }

  // somebody standing with his back to the shop wall, lit from below by his phone. Every other body on
  // this pavement is looking at the street or at nothing; a face with a cold screen under it is the one
  // thing a pavement at night always has. His right arm is posed onto the phone by the same reach solver
  // the cash machine queue uses, and the screen, the glow on his chest and the pool at his feet are
  // three additive quads off one small canvas. Spawned last: every body above stays exactly where it was.
  {
    const PX = 10.12;
    const PZ = 25.6;
    const phone = peds.stand(krng);
    if (phone) {
      phone.position.set(PX, 0, PZ);
      phone.rotation.y = -Math.PI / 2;           // back to the wall, facing the street
      scene.add(phone);
      peds.waitAt(phone);
      // the phone sits in his right hand at waist height, where a hand actually is on this rig, so the
      // cold light comes up his shirt from below and there is no floating screen to explain
      const target = new THREE.Vector3(PX - 0.13, 0.98, PZ - 0.15);
      const tex = phoneGlowTex();
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.14, 0.075),
        new THREE.MeshBasicMaterial({ color: 0xeaf6ff, toneMapped: false }),
      );
      screen.position.copy(target);
      scene.add(screen);
      const halo = (w, h, x, y, z, color, opacity) => {
        const q = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({
            map: tex, color, transparent: true, opacity,
            blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
          }),
        );
        q.position.set(x, y, z);
        scene.add(q);
        return q;
      };
      // the screen is the only cold light on this street, so it is a real light: one short-range point
      // light at the phone throws the blue up his shirt and into his face, which is what reads at 5 m,
      // and one quad puts the same light on the paving under him.
      const phoneLight = new THREE.PointLight(0xa9d3ff, 1.5, 2.6, 2);
      phoneLight.position.set(target.x - 0.02, target.y + 0.04, target.z);
      scene.add(phoneLight);
      // a tight halo on the screen itself, so the phone reads as a light and not a white sticker
      const glow = halo(0.46, 0.46, target.x - 0.04, target.y + 0.02, target.z, 0xbfe0ff, 0.75);
      glow.rotation.y = -Math.PI / 2;
      const pool = halo(1.4, 1.4, PX - 0.45, 0.2, PZ + 0.04, 0x8fc2ff, 0.2);
      pool.rotation.x = -Math.PI / 2;
    }
  }

  // the deli had a stocked case and nobody behind it: the shop read as a lit display with a customer
  // standing in front of it, which is a shop that has been left. A keeper stands between the case and
  // the shelves now, facing the door, in a pale shirt so he reads as staff and not another shopper.
  // Spawned last: every body above stays where it was.
  {
    const deli = world.shops.find((sh) => sh.name === 'DELI');
    if (deli) {
      const keeper = peds.stand(krng);
      if (keeper) {
        keeper.position.set(deli.counter.x - 1.05, 0, deli.counter.z - 0.35);
        keeper.rotation.y = Math.PI / 2;      // facing the door, with the shelves at his back
        recolor(keeper, 0xdcd8cc, 'shirt');
        scene.add(keeper);
        peds.waitAt(keeper);
      }
    }
  }

  // the arcade's counter had a cup on it and nobody behind it, while the barber has his chair and the
  // deli has its keeper. An attendant stands at the end of the counter facing the door, so all three
  // shops on the street are staffed and the room is not a row of machines left running.
  {
    const arc = world.shops.find((sh) => sh.name === 'ARCADE');
    if (arc) {
      const clerk = peds.stand(krng);
      if (clerk) {
        clerk.position.set(arc.counter.x + 1.02, 0, arc.counter.z + 0.42);
        clerk.rotation.y = -Math.PI / 2;      // facing the door, cabinets at his back
        recolor(clerk, 0x36567f, 'shirt');
        scene.add(clerk);
        peds.waitAt(clerk);
      }
    }
  }

  // the laundromat on the west pavement is a fourth walk-in shop: the machines are the room, and
  // somebody has to be behind the counter when you walk in, like every other shop on the street.
  {
    const wash = world.shops.find((sh) => sh.name === 'WASH');
    if (wash) {
      const clerk = peds.stand(krng);
      if (clerk) {
        clerk.position.set(wash.counter.x - 0.95, 0, wash.counter.z + 0.55);
        clerk.rotation.y = Math.PI / 2;       // facing the door, the machines at his back
        recolor(clerk, 0x6f8fa8, 'shirt');
        scene.add(clerk);
        peds.waitAt(clerk);
      }
    }
  }
  // the capsule keeper shop.js stands behind every counter is a stand-in for a body. Every shop on the
  // street has a real one now, and up close the stand-in reads as a bottle: the stand-ins go.
  for (const sh of world.shops) if (sh.keeper) sh.keeper.visible = false;

  // somebody out on the fire escape over the barber, both hands on the rail, watching the street. Every
  // other body in the scene is at pavement height, so one silhouette four and a half metres up is what
  // makes the building read as lived in instead of just lit. Spawned last: nothing above moves.
  {
    const DECKY = 4.49;                       // the lower deck's top face
    const OUTX = -10.12;
    const OUTZ = 16.15;
    const watcher = peds.stand(krng);
    if (watcher) {
      watcher.position.set(OUTX, DECKY, OUTZ);
      watcher.rotation.y = Math.PI / 2 + 0.2;  // square to the street, turned a little down the block
      scene.add(watcher);
      peds.waitAt(watcher);
    }
  }

  // every car at this kerb sat dark with nobody near it. The one outside the laundromat has somebody at
  // the driver's window now, turned in to it, so the pavement has a small thing happening on it rather
  // than another parked car. One more body, spawned last: nothing above moves.
  {
    const talker = peds.stand(krng);
    if (talker) {
      talker.position.set(-7.02, 0, 6.16);
      talker.rotation.y = Math.PI / 2 - 0.2;    // on the pavement, leaning in to the driver's window
      scene.add(talker);
      peds.waitAt(talker);
    }
  }
  // two people standing talking outside the arcade, on the stretch the opening camera actually looks
  // down. Every standing body on the street was either behind the player or twenty metres away, so the
  // pavement in front of him had nobody on it. Spawned last: nothing above moves.
  const talkPair = [];
  {
    const SPOTS = [
      { x: 8.50, z: 30.55, yaw: 0 },
      { x: 8.62, z: 31.70, yaw: Math.PI },
    ];
    for (const s of SPOTS) {
      const b = peds.stand(krng);
      if (!b) break;
      b.position.set(s.x, 0, s.z);
      b.rotation.y = s.yaw;
      scene.add(b);
      peds.waitAt(b);
      talkPair.push(b);
      let headBone = null;
      b.traverse((o) => { if (!headBone && o.isBone && /head/i.test(o.name) && !/head(top|wear|gear)/i.test(o.name)) headBone = o; });
      if (headBone) talkers.push({ bone: headBone, q0: headBone.quaternion.clone(), phase: talkPair.length * 1.7 });
    }
    if (talkPair.length) {
      window.__talkers = () => ({ n: talkPair.length, show: talkPair[0].visible, heads: talkers.map((t) => +t.bone.rotation.y.toFixed(3)), ph: +talkerPhase.toFixed(2), bones: talkers.map((t) => t.bone.name) });
      window.__talkersShow = (v) => { for (const b of talkPair) b.visible = !!v; return talkPair[0].visible; };
    }
  }
});

// ---------------- a security light over the deli door ----------------
// The pavement was lit by whatever the shops happened to spill and nothing ever reacted to you. A
// downlight over the deli door snaps on when somebody walks under it and clicks off again a few
// seconds after they have gone: one point light, on a fraction of the time, with a lens that lights
// up with it so the fitting itself reads.
const PIRX = -10.32;
const PIRY = 2.72;
const PIRZ = -17.3;
let pirLight = null;
let pirLens = null;
let pirT = 0;
{
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.13, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.72, metalness: 0.3 }));
  housing.position.set(PIRX + 0.12, PIRY, PIRZ);
  housing.castShadow = true;
  scene.add(housing);
  pirLens = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.1, 0.2),
    new THREE.MeshBasicMaterial({ color: 0xfff1d4, toneMapped: false }));
  pirLens.position.set(PIRX - 0.02, PIRY - 0.03, PIRZ);
  pirLens.visible = false;
  scene.add(pirLens);
  pirLight = new THREE.PointLight(0xffe2b4, 0, 6.6, 2);
  pirLight.position.set(PIRX - 0.16, PIRY - 0.08, PIRZ);
  scene.add(pirLight);
}

// ---------------- cold light spilling from the ATM ----------------
let atmLight = null;
{
  atmLight = new THREE.PointLight(0xcfe4ff, 8.5, 4.6, 2);
  atmLight.position.set(11.0, 1.72, 2.0);
  scene.add(atmLight);
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g2 = c.getContext('2d');
  const rg = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,255,255,0.85)');
  rg.addColorStop(0.55, 'rgba(255,255,255,0.28)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = rg; g2.fillRect(0, 0, 64, 64);
  const atmTex = new THREE.CanvasTexture(c);
  atmTex.colorSpace = THREE.SRGBColorSpace;
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.0),
    new THREE.MeshBasicMaterial({ map: atmTex, color: 0xa9c8ff, transparent: true,
      opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  q.rotation.x = -Math.PI / 2;
  q.position.set(10.2, 0.021, 2.0);
  scene.add(q);
}
window.__atmLight = (v) => { if (atmLight) atmLight.intensity = v; return atmLight ? atmLight.intensity : -1; };

// ---------------- steam off a manhole ----------------
// The road was lit pools and nothing rising off it. A manhole in the near lane leaks steam: five soft
// quads of an irregular wisp, additive and unlit, each climbing, narrowing as it goes and drifting off
// sideways on its own clock. Every edge of the texture fades to nothing, so it reads as smoke and not as
// a lit panel standing in the road. Fixed spot, no rng draws.
const steamPuffs = [];
{
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g2 = c.getContext('2d');
  // an irregular wisp: a few soft blobs stacked up the canvas, each one fading to nothing at its edge
  const blobs = [
    [64, 100, 50, 0.55], [50, 74, 40, 0.5], [78, 54, 34, 0.42],
    [58, 32, 26, 0.3], [72, 16, 17, 0.2],
  ];
  for (const [bx, by, br, ba] of blobs) {
    const rg = g2.createRadialGradient(bx, by, 0, bx, by, br);
    rg.addColorStop(0, 'rgba(255,255,255,' + ba + ')');
    rg.addColorStop(0.45, 'rgba(255,255,255,' + (ba * 0.4).toFixed(3) + ')');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g2.fillStyle = rg;
    g2.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const SX = 4.9, SZ = -8.2;
  const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.02, 16),
    new THREE.MeshStandardMaterial({ color: 0x2a2b2d, roughness: 0.85, metalness: 0.4 }));
  cover.position.set(SX, 0.012, SZ);
  scene.add(cover);
  for (let i = 0; i < 5; i++) {
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xa9b0b5, transparent: true, opacity: 0,
      depthWrite: false, toneMapped: false });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    q.position.set(SX, 0.1, SZ);
    scene.add(q);
    steamPuffs.push({ q, mat, t: i * 0.86, life: 4.3, bx: SX, bz: SZ });
  }
}
window.__steam = () => steamPuffs.map((p) => ({ y: +p.q.position.y.toFixed(2), o: +p.mat.opacity.toFixed(3) }));

// ---------------- the exhaust off the kerb car ----------------
// The car outside the laundromat stands there with somebody at the driver's window and its engine
// running, and nothing came out of the back of it. Three short wisps off the tail pipe - lower and
// fainter than the manhole steam, gone in two seconds - so the car reads as running and not as parked
// and dead. Same faded-edge wisp texture, fixed spot, no rng draws.
const exhaustPuffs = [];
{
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g2 = c.getContext('2d');
  const blobs = [[32, 50, 25, 0.55], [26, 36, 19, 0.45], [38, 24, 14, 0.3]];
  for (const [bx, by, br, ba] of blobs) {
    const rg = g2.createRadialGradient(bx, by, 0, bx, by, br);
    rg.addColorStop(0, 'rgba(255,255,255,' + ba + ')');
    rg.addColorStop(0.45, 'rgba(255,255,255,' + (ba * 0.35).toFixed(3) + ')');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g2.fillStyle = rg;
    g2.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const EX = -5.42, EY = 0.26, EZ = 8.28;     // the tail pipe, low and to the right at the back of the car
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xb4b9bd, transparent: true, opacity: 0,
      depthWrite: false, toneMapped: false });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    q.position.set(EX, EY, EZ);
    scene.add(q);
    exhaustPuffs.push({ q, mat, t: i * 0.66, life: 2.2 });
  }
}
window.__exhaust = () => exhaustPuffs.map((p) => ({ y: +p.q.position.y.toFixed(2), z: +p.q.position.z.toFixed(2), o: +p.mat.opacity.toFixed(3) }));

// ---------------- steam off the food cart ----------------
// The cart on the east pavement has a canopy, a bulb and a griddle, and nothing came off it: a food cart
// that is not steaming at night reads as a closed stall. Four slow warm wisps, wider and gentler than the
// manhole steam, because this one is being cooked on rather than vented. Fixed spot, no rng draws.
const cartPuffs = [];
{
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g2 = c.getContext('2d');
  const blobs = [[32, 52, 26, 0.95], [26, 34, 20, 0.8], [40, 18, 15, 0.5]];
  for (const [bx, by, br, ba] of blobs) {
    const rg = g2.createRadialGradient(bx, by, 0, bx, by, br);
    rg.addColorStop(0, 'rgba(255,255,255,' + ba + ')');
    rg.addColorStop(0.45, 'rgba(255,255,255,' + (ba * 0.38).toFixed(3) + ')');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g2.fillStyle = rg;
    g2.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const CX = world.cart.x - 0.45, CY = 1.34, CZ = world.cart.z + 0.15;
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xfff2d6, transparent: true, opacity: 0,
      depthWrite: false, toneMapped: false });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    q.position.set(CX, CY, CZ);
    scene.add(q);
    cartPuffs.push({ q, mat, t: i * 0.73, life: 4.4, bx: CX, bz: CZ });
  }
}
window.__cartSteam = () => ({ n: cartPuffs.length, show: cartPuffs.length ? cartPuffs[0].q.visible : false,
  y: cartPuffs.map((p) => +p.q.position.y.toFixed(2)), o: cartPuffs.map((p) => +p.mat.opacity.toFixed(3)) });
window.__cartSteamShow = (v) => { for (const p of cartPuffs) p.q.visible = !!v; return cartPuffs.length ? cartPuffs[0].q.visible : false; };

// ---------------- a payphone on the west pavement ----------------
// The wall between the deli and the barber was flat for ten metres at night: no door, no window, nothing
// at eye height. A phone booth now stands against it at (-10.05, -8.0) with its light on, so there is one
// warm box on that stretch and a pool of light on the slabs in front of it. Fixed spot, no rng draws.
{
  const BX = -10.05, BZ = -8.0;
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1f2f3a, roughness: 0.55, metalness: 0.35 });
  // the glass is a flat tint rather than a lit surface: a standard material caught the booth's own light
  // and turned the panes milky, which hid the phone inside
  const glassMat = new THREE.MeshBasicMaterial({
    color: 0x2b3a44, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide,
  });
  const booth = new THREE.Group();
  booth.position.set(BX, 0, BZ);
  // four corner posts and the roof slab
  for (const dx of [-0.44, 0.44]) {
    for (const dz of [-0.48, 0.48]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.3, 0.07), frameMat);
      post.position.set(dx, 1.15, dz);
      post.castShadow = true;
      booth.add(post);
    }
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.1, 1.06), frameMat);
  roof.position.set(0, 2.32, 0);
  roof.castShadow = true;
  booth.add(roof);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.08, 1.06), frameMat);
  plinth.position.set(0, 0.06, 0);
  booth.add(plinth);
  // the glazing: two panes at the front with a gap for the door, one each side and one at the back
  for (const [w, h, d, px, py, pz] of [
    [0.02, 1.9, 0.92, 0.46, 1.2, 0],
    [0.02, 1.9, 0.92, -0.46, 1.2, 0],
    [0.92, 1.9, 0.02, 0, 1.2, -0.47],
  ]) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassMat);
    pane.position.set(px, py, pz);
    booth.add(pane);
  }
  // the sign over the door and the light inside it
  const signMat = new THREE.MeshBasicMaterial({ color: 0xffe9c2, toneMapped: false });
  const sc = document.createElement('canvas'); sc.width = 128; sc.height = 40;
  const sg = sc.getContext('2d');
  sg.fillStyle = '#1b2830'; sg.fillRect(0, 0, 128, 40);
  sg.fillStyle = '#ffe9c2'; sg.font = 'bold 26px sans-serif'; sg.textAlign = 'center'; sg.textBaseline = 'middle';
  sg.fillText('PHONE', 64, 21);
  const signTex = new THREE.CanvasTexture(sc);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const signFace = new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false });
  const signBody = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.26, 0.46),
    [signFace, signFace, frameMat, frameMat, signFace, signFace]);
  signBody.position.set(0, 2.5, 0);
  booth.add(signBody);
  const tube = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), signMat);
  tube.position.set(0, 2.24, 0);
  booth.add(tube);
  const boothLight = new THREE.PointLight(0xffe3b8, 5.5, 4.2, 2);
  boothLight.position.set(0, 2.1, 0);
  booth.add(boothLight);
  // the phone itself: a body on the back wall, a handset on its cord and a keypad
  const phoneMat = new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.5, metalness: 0.4 });
  const phone = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.3), phoneMat);
  phone.position.set(-0.38, 1.32, 0);
  booth.add(phone);
  const handset = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.26, 0.09), phoneMat);
  handset.position.set(-0.3, 1.34, 0.12);
  handset.rotation.x = 0.18;
  booth.add(handset);
  scene.add(booth);
}
window.__booth = () => ({ at: [-10.05, -8.0] });

// ---------------- the blank end wall behind the payphone ----------------
// The wall the payphone stands against had nothing on it: one flat box face, which read as a placeholder
// slab in the middle of the frame. It is a service wall now - mottled plaster, a downpipe, a blocked
// window and a vent - all on the face at z -7.5, no rng draws.
{
  const WZ = -7.5, WTOP = 6.6;
  // the sliver of this wall that is ever on screen is only about two metres wide, so the skin is a patch
  // sized to that sliver rather than a sheet across the whole face
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g2 = c.getContext('2d');
  const hsh = (n) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
  g2.fillStyle = '#4b4038'; g2.fillRect(0, 0, 128, 128);          // mortar
  let n = 0;
  for (let row = 0; row < 9; row++) {
    const off = row % 2 ? 16 : 0;
    for (let col = -1; col < 5; col++) {
      const x = col * 32 + off, y = row * 14;
      const t = hsh(n++);
      const r = 104 + Math.floor(t * 34), gg = 70 + Math.floor(t * 24), bb = 56 + Math.floor(t * 20);
      g2.fillStyle = 'rgb(' + r + ',' + gg + ',' + bb + ')';
      g2.fillRect(x + 1, y + 1, 30, 12);
      if (t > 0.72) { g2.fillStyle = 'rgba(30,24,20,0.18)'; g2.fillRect(x + 1, y + 1, 30, 12); }
    }
  }
  // soot gathering low down, where the street throws it
  const soot = g2.createLinearGradient(0, 128, 0, 76);
  soot.addColorStop(0, 'rgba(28,24,20,0.42)');
  soot.addColorStop(1, 'rgba(28,24,20,0)');
  g2.fillStyle = soot; g2.fillRect(0, 76, 128, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.6, 4.8);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 4.8),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0.0,
      emissive: 0x2a241e, emissiveIntensity: 0.8 }));
  wall.position.set(-12.1, 2.4, WZ + 0.13);
  scene.add(wall);
  // the downpipe: two brackets and a run of pipe down to the pavement
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x4a4b46, roughness: 0.7, metalness: 0.3 });
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, WTOP - 0.2, 8), pipeMat);
  pipe.position.set(-11.28, (WTOP - 0.2) / 2, WZ + 0.24);
  scene.add(pipe);
  for (const by of [1.1, 3.4, 5.5]) {
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.1), pipeMat);
    br.position.set(-11.28, by, WZ + 0.19);
    scene.add(br);
  }
  // a window somebody bricked up: the recess, then the bricks across it
  const recess = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.5, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x2b2620, roughness: 0.95 }));
  recess.position.set(-12.5, 2.15, WZ + 0.14);
  scene.add(recess);
  const brickMat = new THREE.MeshStandardMaterial({ color: 0x7d5a48, roughness: 0.92 });
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 5; col++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.05), brickMat);
      b.position.set(-13.05 + col * 0.26 + (row % 2 ? 0.06 : 0), 1.49 + row * 0.19, WZ + 0.17);
      scene.add(b);
    }
  }
  // and a vent grille at head height
  const vent = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x35383a, roughness: 0.6, metalness: 0.5 }));
  vent.position.set(-11.9, 1.35, WZ + 0.2);
  scene.add(vent);
}

// ---------------- the fire escape over the barber ----------------
// The shopfronts are lit and the floors above them are a flat brick wall with windows punched in it.
// A steel fire escape on the barber's building gives the eye something to climb: two decks, a run of
// stairs between them, railings, and a bulb in a wire cage over the lower deck. All boxes merged into
// one mesh, so it is one draw call, and nothing here touches the seeded layout.
{
  const WALLX = -10.6, Z0 = 14.4, Z1 = 18.4, ZC = (Z0 + Z1) / 2, OUT = WALLX + 0.95;
  const parts = [];
  const put = (w, h, d, x, y, z) => parts.push({
    geo: new THREE.BoxGeometry(w, h, d),
    matrix: new THREE.Matrix4().makeTranslation(x, y, z),
  });
  for (const py of [4.45, 7.15]) {
    put(0.95, 0.07, Z1 - Z0, WALLX + 0.475, py, ZC);                       // deck
    put(0.06, 0.05, Z1 - Z0, OUT, py + 1.02, ZC);                          // top rail, outer edge
    put(0.05, 0.05, Z1 - Z0, OUT, py + 0.52, ZC);                          // mid rail
    for (let i = 0; i <= 6; i++) put(0.05, 1.02, 0.05, OUT, py + 0.51, Z0 + i * (Z1 - Z0) / 6);
    for (const ez of [Z0, Z1]) {                                            // the two ends
      put(0.95, 0.05, 0.05, WALLX + 0.475, py + 1.02, ez);
      put(0.05, 1.02, 0.05, WALLX + 0.9, py + 0.51, ez);
    }
    for (const bz of [Z0 + 0.6, ZC, Z1 - 0.6]) {                            // brackets under the deck
      put(0.88, 0.07, 0.07, WALLX + 0.44, py - 0.1, bz);
      put(0.62, 0.06, 0.06, WALLX + 0.3, py - 0.42, bz);
    }
  }
  // the stair from the lower deck up to the upper one, on the near end
  for (let st = 0; st < 13; st++) {
    const t = st / 12;
    put(0.62, 0.05, 0.3, WALLX + 0.42, 4.62 + t * 2.5, Z0 + 0.35 + t * 1.75);
  }
  put(0.06, 0.06, 2.0, WALLX + 0.13, 5.35, Z0 + 1.15);                      // stair handrail at the wall
  put(0.06, 0.06, 2.0, WALLX + 0.72, 5.95, Z0 + 1.15);
  const steel = new THREE.MeshStandardMaterial({ color: 0x3c4046, roughness: 0.72, metalness: 0.45 });
  const escape = new THREE.Mesh(mergeGeoms(parts), steel);
  escape.castShadow = true;
  scene.add(escape);
  // a bulb in a wire cage over the lower deck: without it the whole thing is a dark shape on a dark
  // wall at night, which is the one thing it cannot be
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false }));
  bulb.position.set(WALLX + 0.7, 6.05, ZC);
  scene.add(bulb);
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 6, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.8, metalness: 0.4, side: THREE.DoubleSide }));
  cage.position.set(WALLX + 0.7, 6.02, ZC);
  scene.add(cage);
  const glow = new THREE.PointLight(0xffcf96, 2.4, 5.5, 2);
  glow.position.set(WALLX + 0.72, 5.95, ZC);
  scene.add(glow);
  // and a lit window behind the upper deck, so the steel reads against something
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3),
    new THREE.MeshBasicMaterial({ color: 0xf3c98a, toneMapped: false }));
  win.position.set(WALLX + 0.02, 6.6, ZC + 1.4);
  win.rotation.y = Math.PI / 2;
  scene.add(win);
}

// ---------------- a dog tied up outside the deli ----------------
// The pavement had people, a cat by the bins and nothing that was waiting for anybody. A dog sits
// outside the deli with its leash on the wall, tail going, head turning to follow whoever walks past.
// Boxes, like the rest of the street, and two pivots that cost nothing to turn.
let dogTail = null;
let dogHead = null;
const DOG_X = -9.98;
const DOG_Z = -19.3;
let barkCool = 0;
let barks = 0;
let ringCool = 26;
let rings = 0;
const BOOTH_AT = { x: -10.05, z: -8.0 };
{
  const DOGX = DOG_X;
  const DOGZ = DOG_Z;
  const dog = new THREE.Group();
  dog.position.set(DOGX, 0, DOGZ);
  const coat = new THREE.MeshStandardMaterial({ color: 0xa87c50, roughness: 0.88, emissive: 0x261a10, emissiveIntensity: 0.4 });
  const patch = new THREE.MeshStandardMaterial({ color: 0x5f3f26, roughness: 0.92, emissive: 0x140d07, emissiveIntensity: 0.4 });
  const noseMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.6 });
  const box = (w, h, d, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    dog.add(m);
    return m;
  };
  // haunches down and chest up: a dog sitting, not one standing on four pins
  box(0.26, 0.26, 0.30, -0.16, 0.17, 0, patch);
  box(0.30, 0.30, 0.26, 0.04, 0.33, 0, coat);
  // a dark saddle over the back: one pale colour from head to tail read as a lump, not a dog
  box(0.26, 0.07, 0.24, -0.02, 0.49, 0, patch);
  box(0.07, 0.30, 0.07, 0.14, 0.15, 0.09, coat);
  box(0.07, 0.30, 0.07, 0.14, 0.15, -0.09, coat);
  const headPivot = new THREE.Group();
  headPivot.position.set(0.20, 0.52, 0);
  dog.add(headPivot);
  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.21, 0.21), coat);
  headMesh.position.set(0.04, 0.04, 0);
  headMesh.castShadow = true;
  headPivot.add(headMesh);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.12), patch);
  snout.position.set(0.17, -0.01, 0);
  headPivot.add(snout);
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.07), noseMat);
  tip.position.set(0.25, 0.01, 0);
  headPivot.add(tip);
  for (const sz of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.11, 0.06), patch);
    ear.position.set(0.0, 0.13, sz * 0.07);
    headPivot.add(ear);
  }
  // the collar, and the leash running up to a ring on the wall behind it
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.20),
    new THREE.MeshStandardMaterial({ color: 0x8c2f2a, roughness: 0.7, emissive: 0x2a0b09, emissiveIntensity: 0.5 }));
  collar.position.set(0.10, 0.44, 0);
  dog.add(collar);
  const leashCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.12, 0.45, 0),
    new THREE.Vector3(-0.24, 0.62, 0.02),
    new THREE.Vector3(-0.66, 1.02, 0.0),
  ]);
  const leash = new THREE.Mesh(new THREE.TubeGeometry(leashCurve, 10, 0.011, 4, false),
    new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.9 }));
  dog.add(leash);
  // the tail hangs off its own pivot, so it can wag
  const tailPivot = new THREE.Group();
  tailPivot.position.set(-0.26, 0.30, 0);
  dog.add(tailPivot);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.26), coat);
  tail.position.set(-0.10, 0, 0);
  tailPivot.add(tail);
  scene.add(dog);
  dogTail = tailPivot;
  dogHead = headPivot;
}

// one soft radial falloff for the phone's light, drawn once
let phoneGlowTexCache = null;
function phoneGlowTex() {
  if (phoneGlowTexCache) return phoneGlowTexCache;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g2 = c.getContext('2d');
  const grad = g2.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.32)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = grad;
  g2.fillRect(0, 0, 64, 64);
  phoneGlowTexCache = new THREE.CanvasTexture(c);
  phoneGlowTexCache.colorSpace = THREE.SRGBColorSpace;
  return phoneGlowTexCache;
}
// ---------------- a shopper who actually goes in ----------------
// One body on the pavement outside the deli waits, then walks in through the door, stands at the counter
// like a customer for a few seconds, and comes back out with a bag. Waypoints and a walk clip, the same
// shape as the bus boarder, so it is cheap.
function shopperWalkTo(dt, tx, tz, speed) {
  const b = shopperActor.body;
  const dx = tx - b.position.x;
  const dz = tz - b.position.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.42) return true;
  const step = Math.min(d, speed * dt);
  b.position.x += (dx / d) * step;
  b.position.z += (dz / d) * step;
  b.rotation.y = Math.atan2(dx, dz);
  return false;
}

function updateShopper(dt) {
  const b = shopperActor.body;
  if (!b) return;
  const deli = shopperActor.deli;
  if (!deli) return;
  const mixer = b.userData.mixer;
  const moving = shopperActor.state === 'toDoor' || shopperActor.state === 'toCounter'
    || shopperActor.state === 'backDoor' || shopperActor.state === 'backHome';
  if (mixer) mixer.timeScale = moving ? 0.95 : 0;
  const doorX = deli.door.x;
  const doorZ = deli.door.z;
  const standX = deli.counter.x + 1.35;
  const standZ = deli.counter.z + 1.05;
  if (shopperActor.state === 'home') {
    shopperActor.t += dt;
    b.rotation.y = Math.PI / 2;
    if (shopperActor.t > 19) { shopperActor.state = 'toDoor'; shopperActor.t = 0; }
  } else if (shopperActor.state === 'toDoor') {
    if (shopperWalkTo(dt, doorX, doorZ, 1.45)) shopperActor.state = 'toCounter';
  } else if (shopperActor.state === 'toCounter') {
    if (shopperWalkTo(dt, standX, standZ, 1.35)) {
      shopperActor.state = 'served';
      shopperActor.t = 0;
      b.rotation.y = Math.atan2(deli.counter.x - b.position.x, deli.counter.z - b.position.z);
      if (mixer) { mixer.setTime(0); mixer.timeScale = 0; }
      shopperActor.bag.visible = true;
    }
  } else if (shopperActor.state === 'served') {
    shopperActor.t += dt;
    if (shopperActor.t > 4.2) { shopperActor.state = 'backDoor'; shopperActor.t = 0; }
  } else if (shopperActor.state === 'backDoor') {
    if (shopperWalkTo(dt, doorX, doorZ, 1.4)) shopperActor.state = 'backHome';
  } else if (shopperActor.state === 'backHome') {
    if (shopperWalkTo(dt, shopperActor.home.x, shopperActor.home.z, 1.5)) {
      shopperActor.state = 'home';
      shopperActor.t = 0;
      shopperActor.trips += 1;
      b.rotation.y = Math.PI / 2;
      shopperActor.bag.visible = false;
      if (mixer) { mixer.setTime(0); mixer.timeScale = 0; }
    }
  }
}

function updateCrossers(dt) {
  for (const cr of crossers) {
    const b = cr.body;
    const mixer = b.userData.mixer;
    if (cr.state === 'wait') {
      if (mixer) mixer.timeScale = 0;
      cr.t += dt;
      b.rotation.y = cr.toX > b.position.x ? Math.PI / 2 : -Math.PI / 2;
      // one at a time: three people stepping off the kerb in a perfect line reads as a glitch
      if (cr.t > cr.pause && simTime - crossStartAt > 1.15 && traffic.clearAt(CROSS_Z, 11)) {
        cr.state = 'cross';
        cr.t = 0;
        crossStartAt = simTime;
      }
    } else {
      if (mixer) mixer.timeScale = 0.95;
      const dx = cr.toX - b.position.x;
      const d = Math.abs(dx);
      if (d < 0.45) {
        cr.state = 'wait';
        cr.t = 0;
        cr.pause = 6 + (cr.trips % 3) * 2.2;
        cr.trips += 1;
        const swap = cr.fromX;
        cr.fromX = cr.toX;
        cr.toX = swap;
        if (mixer) { mixer.setTime(0); mixer.timeScale = 0; }
      } else {
        const step = Math.min(d, 1.55 * dt);
        b.position.x += Math.sign(dx) * step;
        b.rotation.y = dx > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
    }
  }
}

// only the ones actually on the road need the cars to see them
function crosserBlockers() {
  const out = [];
  for (const cr of crossers) {
    if (Math.abs(cr.body.position.x) < 6.9) out.push({ x: cr.body.position.x, z: cr.body.position.z });
  }
  return out;
}

// the parcel's drop-off is the counter of the walk-in shop on the right, so the objective teaches the
// player that shops open
const dropShop = world.shops.find((s) => s.side > 0) || world.shops[0] || null;
// ---------------- the second job ----------------
// once the parcel is handed over the deli gives you another run: a crate from the deli counter down to
// the barber. The crate rides in the player's arms while he carries it, and sits on the barber's
// counter after he hands it over, so the job leaves something behind in the room.
const deliShop = world.shops.find((s) => s.name === 'DELI') || null;
const barberShop = world.shops.find((s) => s.name === 'BARBER') || null;
const carried = new THREE.Group();
{
  const cardboard = new THREE.MeshStandardMaterial({ color: 0xc9a068, roughness: 0.85, metalness: 0.0 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.4, 0.44), cardboard);
  const strap = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.07, 0.1),
    new THREE.MeshStandardMaterial({ color: 0xe4d6a6, roughness: 0.85, metalness: 0.0 }),
  );
  box.castShadow = true;
  carried.add(box, strap);
  // under the right arm and a little forward, so the parcel reads from the chase camera and not only
  // from the front: carried dead centre it was hidden by the body from behind, which made the job look
  // like it had lost its parcel
  carried.position.set(0.38, 1.04, 0.14);
  carried.rotation.y = -0.26;
  carried.visible = false;
  player.group.add(carried);
}
let crateOnCounter = null;
function handOverCrate() {
  carried.visible = false;
  if (crateOnCounter || !barberShop) return;
  const g = carried.clone(true);
  g.visible = true;
  // the far end of the counter, clear of the goods already standing on it, so the crate reads as a
  // crate and not as one more coloured box
  g.position.set(barberShop.counter.x, 1.46, barberShop.counter.z - 1.5);
  g.rotation.y = 0.34;
  scene.add(g);
  crateOnCounter = g;
}
// one run you can finish in a minute: the parcel is on the pavement by the crossing, the drop is a
// hundred metres down the street at the last shop, and you have to take it there in the car. Walking
// it would take longer than the job is worth, which is the point of a car.
const objective = createObjective(scene, document.getElementById('hud') || document.body, {
  dropAt: { x: 5.2, z: -72 },
  dropLabel: 'وصّله لآخر الشارع',
  needCar: true,
  // the second run: the barber hands you a bag and the street is already going dark. It is the same
  // chain, the same street and the same car - only the clock is new, and it is on the card.
  job2: barberShop ? {
    pickup: { x: barberShop.counter.x, z: barberShop.counter.z },
    drop: { x: 5.2, z: -55 },
    pickupLabel: 'خد الشنطة من الحلاق',
    dropLabel: 'وصّل الشنطة قبل ما تضلم',
    reward: 60,
    seconds: 90,
    introLine: 'خد الشنطة يا معلم قبل ما الدنيا تضلم',
    doneLine: 'تسلم إيدك يا معلم، الشارع كله شاهد عليك',
  } : null,
  onStage: (key) => {
    // in his hands only between the two markers: not while it is still lying on the pavement, and not
    // after it has been handed over
    carried.visible = key === 'drop' || key === 'crate';
    // the bag on the barber's counter is the same parcel: it goes into his hands, not both places
    if (crateOnCounter) crateOnCounter.visible = key !== 'crate';
  },
});
const traffic = spawnTraffic(scene, { count: params.get('nopeds') === '1' ? 0 : (MOBILE ? 4 : 7) });
const shadowPlayer = makeContactShadow(1.5, 1.5, 0.45);
const shadowCar = makeContactShadow(3.4, 6.2, 0.5);
if (params.get('nofx') !== '1') scene.add(shadowPlayer, shadowCar);
// ---------------- the light goes down ----------------
// the street starts at dusk, the way it always has, and over two minutes it slides into night and
// back: the sun drops out, the sky loses its orange, the fog goes blue-black, and every window, lamp
// and shop sign that was already emissive is left holding the street on its own.
const hemiLight = world.root.children.find((o) => o.isHemisphereLight) || null;
const fillLight = world.root.children.find((o) => o.isDirectionalLight && o !== world.sun) || null;
const skyU = world.sky && world.sky.material ? world.sky.material.uniforms : null;
const NIGHT = {
  top: new THREE.Color('#02040c'),
  mid: new THREE.Color('#080d1c'),
  horizon: new THREE.Color('#1d2440'),
  cool: new THREE.Color('#0a1024'),
  fog: new THREE.Color('#0a0e1a'),
  sunColor: new THREE.Color('#5f6fa8'),
  hemiSky: new THREE.Color('#26334f'),
  hemiGround: new THREE.Color('#0e0d12'),
};
const DUSK = {
  top: new THREE.Color('#050a1a'),
  mid: new THREE.Color('#1a2a4e'),
  horizon: new THREE.Color('#c4623a'),
  cool: new THREE.Color('#2b3a63'),
  fog: new THREE.Color('#2a3350'),
  sunColor: new THREE.Color('#ffb078'),
  hemiSky: new THREE.Color('#7494cc'),
  hemiGround: new THREE.Color('#2e2a26'),
};
const DAY_SECONDS = 120;   // dusk -> night -> dusk, so a player sees both in one sitting
let nightK = 0;
function setNight(k) {
  nightK = k;
  const m = (a, b) => a + (b - a) * k;
  if (world.sun) {
    world.sun.intensity = m(2.6, 0.22);
    world.sun.color.copy(DUSK.sunColor).lerp(NIGHT.sunColor, k);
  }
  if (hemiLight) {
    hemiLight.intensity = m(0.8, 0.26);
    hemiLight.color.copy(DUSK.hemiSky).lerp(NIGHT.hemiSky, k);
    hemiLight.groundColor.copy(DUSK.hemiGround).lerp(NIGHT.hemiGround, k);
  }
  if (fillLight) fillLight.intensity = m(0.45, 0.16);
  if (skyU) {
    skyU.uTop.value.copy(DUSK.top).lerp(NIGHT.top, k);
    skyU.uMid.value.copy(DUSK.mid).lerp(NIGHT.mid, k);
    skyU.uHorizon.value.copy(DUSK.horizon).lerp(NIGHT.horizon, k);
    skyU.uCool.value.copy(DUSK.cool).lerp(NIGHT.cool, k);
  }
  if (scene.fog) {
    scene.fog.color.copy(DUSK.fog).lerp(NIGHT.fog, k);
    scene.fog.near = m(55, 38);
    scene.fog.far = m(320, 250);
  }
  renderer.toneMappingExposure = m(1.06, 1.0);
}
const cameraRig = new CameraRig(camera);
cameraRig.yaw = Math.PI;
cameraRig.pitch = -0.10;

const input = new Input({
  canvas,
  stick: document.getElementById('stick'),
  nub: document.getElementById('stickNub'),
  look: document.getElementById('lookZone'),
  btnAction: document.getElementById('btnAction'),
  btnRun: document.getElementById('btnRun'),
  btnBrake: document.getElementById('btnBrake'),
  btnHorn: document.getElementById('btnHorn'),
});
const sound = new Sound();

if (isCoarse) {
  touchEl.classList.add('live');
  hintEl.textContent = 'الشمال للحركة، واسحب على اليمين تبص حواليك';
} else {
  hintEl.textContent = 'الشمال للحركة، واسحب على اليمين تبص حواليك';
}

// ---------------- state ----------------
let mode = 'foot';
let actionCooldown = 0;
let wasInside = false;
let hornTimer = 5;
let honkCount = 0;
let lastHornAt = -1;
let hornLooks = 0;
let hornYields = 0;
let running = false;
let simTime = 0;
let hintTimer = 0;
const clock = { last: 0 };
const moveVec = new THREE.Vector3();

function nearCar() {
  const dx = player.pos.x - car.pos.x;
  const dz = player.pos.z - car.pos.z;
  return Math.hypot(dx, dz) < 4.0;
}

function enterCar() {
  mode = 'car';
  car.occupied = true;
  player.group.visible = false;
  cameraRig.setMode('car');
  sound.door();
}

function exitCar() {
  mode = 'foot';
  car.occupied = false;
  const door = car.doorPosition();
  player.place(door.x, door.z, car.yaw);
  player.group.visible = true;
  cameraRig.setMode('foot');
  cameraRig.yaw = car.yaw;
  cameraRig.pitch = -0.10;
  sound.door();
}

function carAabb() {
  const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
  const hx = Math.abs(c) * 1.0 + Math.abs(s) * 2.3;
  const hz = Math.abs(s) * 1.0 + Math.abs(c) * 2.3;
  return { minX: car.pos.x - hx, maxX: car.pos.x + hx, minZ: car.pos.z - hz, maxZ: car.pos.z + hz };
}

// ---------------- signs that are not quite healthy ----------------
// every shop sign on the street hums a little, and one in five is a failing tube that stutters for a
// couple of frames every few seconds. It is driven from simTime alone, so it costs nothing and never
// touches the seeded layout.
const openSigns = [];
world.root.traverse((o) => { if (o.name === 'openSign') openSigns.push(o); });
const arcadeScreens = [];
world.root.traverse((o) => { if (o.isMesh && o.name === 'arcadeScreen') arcadeScreens.push(o); });

// The arcade screens were flat rectangles of colour: from the doorway they read as lit panels, and at
// arm's length in the room they read as nothing at all. Each screen colour now carries a small pixel
// scene drawn once into a canvas - invaders, a maze, a road, a wall of bricks - and the brightness
// breathing main.js already does multiplies through it, so the machines look like they are running.
function arcadeGameTex(kind) {
  const c = document.createElement('canvas');
  c.width = 96; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#07070c'; g.fillRect(0, 0, 96, 96);
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  if (kind === 0) {                       // invaders: three rows, a ship, a score line
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 6; i++) {
        const on = (r * 7 + i * 3) % 5 !== 0;
        if (on) px(10 + i * 13, 16 + r * 15, 9, 8, r === 0 ? '#9dff7a' : '#4ce07a');
      }
    }
    px(40, 76, 16, 5, '#c8ffd8'); px(44, 71, 8, 5, '#c8ffd8');
    for (let i = 0; i < 5; i++) px(12 + i * 16, 8, 6, 3, '#2f7f4a');
    for (let i = 0; i < 3; i++) px(62 + i * 8, 88, 5, 3, '#2f7f4a');
  } else if (kind === 1) {                // a maze with dots and one blob
    for (let r = 0; r < 6; r++) {
      for (let i = 0; i < 6; i++) {
        if ((r * 5 + i * 7) % 4 < 2) px(8 + i * 14, 14 + r * 13, 12, 3, '#2b6bd8');
      }
    }
    for (let i = 0; i < 14; i++) px(12 + (i * 23) % 70, 20 + (i * 37) % 58, 3, 3, '#ffe08a');
    px(44, 52, 10, 10, '#ffe08a'); px(40, 56, 4, 4, '#ffe08a'); px(54, 56, 4, 4, '#ffe08a');
  } else if (kind === 2) {                // a road running away from you
    g.fillStyle = '#141420'; g.beginPath();
    g.moveTo(20, 96); g.lineTo(76, 96); g.lineTo(56, 16); g.lineTo(40, 16); g.closePath(); g.fill();
    for (let i = 0; i < 6; i++) px(47, 88 - i * 12, 2 + i, 6, '#e8e8f0');
    px(34, 62, 12, 16, '#c8342f'); px(37, 66, 6, 5, '#f0d0c0');
    px(50, 34, 9, 12, '#c8c8d8');
  } else {                                // a wall of bricks and a paddle
    const cols = ['#ff5a7a', '#ffb03a', '#ffe94a', '#57e06a'];
    for (let r = 0; r < 4; r++) {
      for (let i = 0; i < 5; i++) px(8 + i * 17, 12 + r * 11, 15, 8, cols[(r + i) % 4]);
    }
    px(34, 82, 28, 5, '#dfe8ff'); px(47, 60, 5, 5, '#ffffff');
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}
{
  const games = new Map();
  let gi = 0;
  for (const m of arcadeScreens) {
    const key = m.material.color.getHex();
    if (!games.has(key)) games.set(key, arcadeGameTex(gi++ % 4));
    m.material.map = games.get(key);
    m.material.needsUpdate = true;
  }
}
const barberPoles = [];
world.root.traverse((o) => { if (o.isMesh && o.name === 'barberPole') barberPoles.push(o); });
const flickerSigns = [];
world.root.traverse((o) => { if (o.isMesh && o.name === 'shopSign') flickerSigns.push(o); });
const signTubes = flickerSigns.map((m, i) => ({ m, phase: i * 1.73, bad: i % 5 === 2 }));
function updateSigns(t) {
  for (let i = 0; i < signTubes.length; i++) {
    const s = signTubes[i];
    let b = 0.95 + 0.05 * Math.sin(t * 3.1 + s.phase);
    if (s.bad) {
      const k = (t * 0.41 + s.phase * 0.31) % 1;
      if (k < 0.035) b *= 0.22;
      else if (k < 0.06) b *= 0.62;
    }
    s.m.material.color.setScalar(b);
  }
}

// one line each, in the street's own voice. The person is picked by where they stand in the crowd, so
// the man at the bus stop says the same thing every time and the street has faces rather than a random
// quote machine.
const TALK_LINES = [
  'إيه يا باشا، الدنيا زحمة النهاردة!',
  'الشارع ده مش بيهدى غير بعد نص الليل.',
  'خد بالك من العربيات، بيجروا هنا.',
  'أنا واقف مستني الأتوبيس من نص ساعة.',
  'عايز حاجة من البقالة؟ أنا داخل حالًا.',
  'الجو حلو الليلة، مش كده؟',
  'المحل ده أحسن قهوة في الشارع كله.',
  'سلامتك، خلي بالك من نفسك.',
  'الأتوبيس بيتأخر كل يوم بنفس الحكاية.',
  'أنا ساكن في الحارة اللي ورا، على طول هنا.',
  'الشغل خلص والدنيا لسه صاحية.',
  'لو عايز تاكل حاجة، الجزار ده نضيف.',
  'العربية دي واقفة من الصبح، صاحبها فين؟',
  'بلاش تقف في نص الشارع، ده خطر.',
  'أنا بستنى صاحبي، قال جاي حالًا.',
  'الدنيا بردت الليلة، خد جاكتة.',
  'إحنا هنا بنقعد على القهوة لحد الفجر.',
  'الحلاق ده بيعرف يقص، بس غالي.',
  'شفت العربية اللي عدت دي؟ بسرعة جنون.',
  'أنا رايح مشوار وراجع، سلام.',
  'خد بالك، المطبات هنا وحشة.',
  'الشارع ده فيه كل حاجة، مش محتاج تنزل وسط البلد.',
  'صباح الخير، إنت جديد هنا؟',
  'ربنا يسهّل، الشغل بقى صعب.',
];
let talkTimer = 0;
let talkCount = 0;
const talkLast = {};
function talkToNearest() {
  if (!peds.nearPerson) return null;
  const who = peds.nearPerson(player.pos.x, player.pos.z, 2.4);
  if (!who) return null;
  peds.turnTo(who.i, player.pos.x, player.pos.z);
  // one line per person, and never the same one twice running: the line is picked from where they
  // stand, and if that lands on what they just said it moves on to the next one
  let pick = who.i % TALK_LINES.length;
  if (talkLast[who.i] === pick) pick = (pick + 1) % TALK_LINES.length;
  talkLast[who.i] = pick;
  talkEl.textContent = TALK_LINES[pick];
  talkEl.classList.add('show');
  talkTimer = 3.6;
  talkCount += 1;
  return who;
}
window.__talk = () => ({ lines: TALK_LINES.length, shown: talkCount, up: talkTimer > 0, text: talkEl.textContent });
window.__talkTo = () => talkToNearest();
window.__place = (x, z) => { player.place(x, z, Math.PI); cameraRig.initialised = false; return [x, z]; };
window.__crowd = () => peds.crowd();

// shadow casters are culled to the bodies near the player (see peds.shadowCull); this only exists so a
// capture can turn that off and shoot the same pixels with every caster back on
let shadowCullOn = true;

function simulate(dt, c) {
  simTime += dt;
  // the light: dusk at t=0, full night at half the cycle, back to dusk at the end of it
  const cyc = (simTime % DAY_SECONDS) / DAY_SECONDS;
  setNight(0.5 - 0.5 * Math.cos(cyc * Math.PI * 2));
  if (c.lookDx || c.lookDy) cameraRig.addLook(c.lookDx, c.lookDy);

  actionCooldown = Math.max(0, actionCooldown - dt);
  if (c.action && actionCooldown <= 0) {
    if (mode === 'car') { exitCar(); actionCooldown = 0.6; }
    else if (nearCar()) { enterCar(); actionCooldown = 0.6; }
    else { talkToNearest(); actionCooldown = 0.45; }
  }

  if (mode === 'car') {
    const prevX = car.pos.x;
    const prevZ = car.pos.z;
    const prevSpeed = car.speed;
    // if a traffic car already overlaps us where we stand, we are not bumping into it - we are
    // parked on it. Only a move that takes us INTO a traffic car counts as a hit, otherwise the
    // parked car could never pull away from a lane that traffic keeps passing through.
    const wasHit = traffic.hit(prevX, prevZ);
    car.update(dt, {
      throttle: c.throttle, brake: c.brake, steer: c.steer, handbrake: c.handbrake,
    }, colliders);
    // a traffic car is not scenery: bumping into one stops you dead, with the nose dipping, and the
    // car you hit keeps going. No damage, no blood, no game over - the street just pushes back.
    if (!wasHit && traffic.hit(car.pos.x, car.pos.z)) {
      car.pos.set(prevX, 0, prevZ);
      car.syncTransform();
      car.speed = Math.abs(prevSpeed) > 2 ? -prevSpeed * 0.12 : 0;
      if (Math.abs(prevSpeed) > 3) car.bumpV += Math.min(0.8, Math.abs(prevSpeed) * 0.05);
    }
    player.pos.set(car.pos.x, 0, car.pos.z);
    player.vel.set(0, 0, 0);
    player.speed = 0;
  } else {
    const y = cameraRig.viewYaw !== undefined ? cameraRig.viewYaw : cameraRig.yaw;
    const fx = Math.sin(y), fz = Math.cos(y);
    const rx = -Math.cos(y), rz = Math.sin(y);
    moveVec.set(fx * c.forward + rx * c.strafe, 0, fz * c.forward + rz * c.strafe);
    const local = colliders.concat([carAabb()]);
    player.update(dt, moveVec, c.run, local, true);
    car.update(dt, { throttle: 0, brake: 0, steer: 0, handbrake: false }, colliders);
  }

  // the horn: only from inside the car, and the street answers - people nearby turn and step back,
  // the car in front of you pulls toward the centre line for a moment
  if (c.horn && mode === 'car') {
    sound.playerHorn();
    honkCount++;
    lastHornAt = simTime;
    hornLooks += peds.honkAt(car.pos.x, car.pos.z, 14);
    hornYields += traffic.hornYield(car.pos.x, car.pos.z);
  }

  peds.update(dt, {
    noShadowCull: !shadowCullOn,
    carNear: (x, z, r) => traffic.near(x, z, r),
    car: mode === 'car' ? { x: car.pos.x, z: car.pos.z, yaw: car.yaw, speed: car.speed } : null,
    playerPos: player.pos,
    signal: world.signal(),
    signalZ: world.signalZ,
    bus: traffic.bus(),
  });
  updateKeepers(dt);
  updateShopWalker(dt);
  traffic.update(dt, mode === 'car' ? null : player.pos, {
    stopLine: world.signalZ, stop: world.signal() === 'red', blockers: crosserBlockers(),
    playerCar: mode === 'car' ? { x: car.pos.x, z: car.pos.z, speed: car.speed } : null,
  });
  updateBoarder(dt);
  updateShopper(dt);
  updateCrossers(dt);
  for (const h of traffic.takeHonks()) {
    const d = Math.hypot(h.x - player.pos.x, h.z - player.pos.z);
    honkCount++;
    sound.horn(clamp(1 - d / 45, 0.45, 1));
    // people on the pavement stop and look at the car that honked
    peds.honkAt(h.x, h.z, 9);
  }
  objective.update(dt, mode === 'car' ? car.pos : player.pos, simTime, mode === 'car');
  updateSigns(simTime);
  for (let i = 0; i < barberPoles.length; i++) barberPoles[i].rotation.y += dt * 1.9;
  // the steam off the manhole: each puff climbs, narrows and drifts off sideways on its own clock
  for (let i = 0; i < steamPuffs.length; i++) {
    const p = steamPuffs[i];
    p.t += dt;
    const u = (p.t % p.life) / p.life;
    p.q.position.y = 0.1 + u * 1.75;
    p.q.position.x = p.bx + u * u * 0.9 + Math.sin(p.t * 0.6 + i * 1.7) * 0.12;
    p.q.position.z = p.bz + u * 0.22 + Math.cos(p.t * 0.45 + i) * 0.08;
    const w = 1.55 - u * 1.05;
    const h = 1.15 + u * 0.55;
    p.q.scale.set(w, h, 1);
    p.mat.opacity = Math.sin(Math.PI * u) * 0.42;
    p.q.quaternion.copy(camera.quaternion);
    p.q.rotateZ(p.t * 0.22 + i);
  }
  // the steam off the cart: slower and wider than the manhole, and warm, because the griddle is hot
  for (let i = 0; i < cartPuffs.length; i++) {
    const p = cartPuffs[i];
    p.t += dt;
    const u = (p.t % p.life) / p.life;
    p.q.position.y = 1.3 + u * 2.45;
    p.q.position.x = p.bx + Math.sin(p.t * 0.7 + i * 1.3) * 0.12 - u * 0.3;
    p.q.position.z = p.bz + Math.cos(p.t * 0.5 + i) * 0.1;
    const w = 1.35 - u * 0.5;
    const h = 1.1 + u * 0.7;
    p.q.scale.set(w, h, 1);
    p.mat.opacity = Math.sin(Math.PI * u) * 0.72;
    // lit from below: the griddle bulb is under the plume, so the bottom of it is warm and bright and
    // the top cools off - a plume that is one flat colour reads as a grey smudge instead of steam
    p.mat.color.setRGB(1, 0.95 - u * 0.22, 0.84 - u * 0.3);
    p.q.quaternion.copy(camera.quaternion);
    p.q.rotateZ(p.t * 0.18 + i);
  }
  // the exhaust off the kerb car: three short wisps that climb a little and drift back off the bumper
  for (let i = 0; i < exhaustPuffs.length; i++) {
    const p = exhaustPuffs[i];
    p.t += dt;
    const u = (p.t % p.life) / p.life;
    p.q.position.y = 0.28 + u * 0.78;
    p.q.position.z = 8.28 + u * 0.45 + Math.sin(p.t * 1.1 + i) * 0.03;
    p.q.position.x = -5.42 + Math.sin(p.t * 0.8 + i * 2.1) * 0.035;
    const w = 0.26 + u * 0.42;
    p.q.scale.set(w, w * 1.3, 1);
    p.mat.opacity = Math.sin(Math.PI * u) * 0.62;
    p.q.quaternion.copy(camera.quaternion);
    p.q.rotateZ(p.t * 0.3 + i);
  }
  // the deli's security light: on while somebody is under it, then off again
  if (pirLight) {
    const pd = Math.hypot(player.pos.x - PIRX, player.pos.z - PIRZ);
    if (pd < 4.6) pirT = 6.5;
    else pirT = Math.max(0, pirT - dt);
    const want = pirT > 0 ? 26 : 0;
    pirLight.intensity = clamp(damp(pirLight.intensity, want, pirT > 0 ? 24 : 4.5, Math.min(dt, 0.1)), 0, 40);
    if (pirLens) pirLens.visible = pirLight.intensity > 1.4;
  }
  // the dog outside the deli: tail going, head turning to follow the pavement
  if (dogTail) {
    dogTail.rotation.y = Math.sin(simTime * 7.4) * 0.45;
    dogHead.rotation.y = Math.sin(simTime * 0.53) * 0.32;
  }
  // the dog barks at whoever comes up to it, then settles again
  if (barkCool > 0) barkCool -= dt;
  {
    const dd = Math.hypot(player.pos.x - DOG_X, player.pos.z - DOG_Z);
    if (dd < 2.7 && barkCool <= 0) {
      barkCool = 6;
      barks++;
      sound.bark(clamp(1 - dd / 4.5, 0.35, 1));
    }
  }
  // the payphone rings on its own clock and nobody picks it up: the booth is the only thing on that
  // stretch of pavement, so a bell going off now and then is what makes it read as a phone and not a box
  if (ringCool > 0) ringCool -= dt;
  if (ringCool <= 0) {
    const rd = Math.hypot(player.pos.x - BOOTH_AT.x, player.pos.z - BOOTH_AT.z);
    rings++;
    ringCool = 22 + (rings % 3) * 6;
    if (rd < 18) sound.ring(clamp(1 - rd / 21, 0.18, 1));
  }
  // the OPEN signs hang on a cord and swing a little in the draught from the doorway
  for (let i = 0; i < openSigns.length; i++) openSigns[i].rotation.x = 0.10 * Math.sin(simTime * 1.6 + i * 2.1);
  // attract mode on the arcade cabinets: each screen group breathes on its own beat
  for (let i = 0; i < arcadeScreens.length; i++) {
    const m = arcadeScreens[i];
    const ph = m.userData.phase || 0;
    const b = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(simTime * 2.4 + ph));
    m.material.color.setHex(m.userData.baseColor).multiplyScalar(b);
  }
  // one moving thing per room on top of the arcade's own attract-mode screens: the DELI ceiling fan
  // turns and the BARBER television flickers
  for (const s of world.shops) {
    const mv = s.motion;
    if (!mv) continue;
    if (mv.fan) mv.fan.rotation.y += dt * 3.4;
    // the laundromat's drums turn: the lit disc stays put and the bundle of washing goes round with it,
    // so a row of machines reads as running rather than as five pale circles on a wall
    if (mv.drums) for (let i = 0; i < mv.drums.length; i++) mv.drums[i].rotation.z += dt * (1.5 + (i % 3) * 0.35);
    if (mv.tv) {
      // the screen's content: four blocks that slide and change colour, so the television is showing
      // something rather than glowing a flat colour
      const blocks = mv.tv.userData.content || [];
      const f = 0.55 + 0.45 * Math.sin(simTime * 9.0);
      mv.tv.material.color.setHex(0x2a4a66).multiplyScalar(0.7 + 0.5 * f);
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        b.position.x = mv.tv.position.x - 0.28 + ((i * 0.19 + simTime * 0.16) % 0.76);
        b.position.y = mv.tv.position.y + Math.sin(simTime * 2.2 + i) * 0.09;
        b.material.color.setHex([0xd8e8f0, 0xe8c46a, 0x7fd0a0, 0xd88a9a][(i + Math.floor(simTime * 2)) % 4]);
      }
    }
  }
  shadowPlayer.position.set(player.pos.x, 0.02, player.pos.z);
  shadowCar.position.set(car.pos.x, 0.02, car.pos.z);
  shadowCar.rotation.y = car.yaw;

  const focus = mode === 'car' ? car.pos : player.pos;
  const inside = world.shops.some((s) => focus.x > s.inside.minX && focus.x < s.inside.maxX
    && focus.z > s.inside.minZ && focus.z < s.inside.maxZ);
  if (inside && !wasInside) sound.chime();
  wasInside = inside;

  // the keeper turns to face you as you come through the door, and drifts back to watching the street
  // when you leave. The head already glances at people nearby; this is the body following it round.
  for (const s of world.shops) {
    const body = s.keeperBody;
    if (!body) continue;
    const base = s.side > 0 ? -Math.PI / 2 : Math.PI / 2;
    const you = focus.x > s.inside.minX && focus.x < s.inside.maxX
      && focus.z > s.inside.minZ && focus.z < s.inside.maxZ;
    let target = base;
    if (you) {
      const dx = focus.x - body.position.x;
      const dz = focus.z - body.position.z;
      let rel = Math.atan2(dx, dz) - base;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      target = base + clamp(rel, -1.15, 1.15);
    }
    body.rotation.y = damp(body.rotation.y, target, 3.5, dt);
  }

  // an occasional horn from the nearest car, so the street is not a silent film
  hornTimer -= dt;
  if (hornTimer <= 0) {
    hornTimer = 7 + Math.random() * 9;
    let best = Infinity;
    for (const t of traffic.debug()) {
      const d = Math.hypot(t.lane - focus.x, t.z - focus.z);
      if (d < best) best = d;
    }
    if (best < 60) sound.horn(clamp(1 - best / 60, 0, 1) * 0.9);
  }

  world.update(dt, focus);
  cameraRig.update(dt, { player, car, colliders, walls: world.colliders, indoor: inside,
    vehicles: cameraRig.mode === 'car' ? traffic.nearBoxes(cameraRig.pos.x, cameraRig.pos.z, 18) : null });
  // the mix follows the street: the nearest car gives the passing roar, the nearest body the murmur
  const carProx = clamp(1 - traffic.nearestDist(focus.x, focus.z) / 26, 0, 1);
  const pedProx = clamp(1 - peds.nearestDist(focus.x, focus.z) / 7, 0, 1);
  // the scooter has its own whine, and it comes up only as one closes on you
  let scootD = Infinity;
  for (const t of traffic.list()) {
    if (!t.scooter) continue;
    const d = Math.hypot(t.x - focus.x, t.z - focus.z);
    if (d < scootD) scootD = d;
  }
  const scootProx = clamp(1 - scootD / 24, 0, 1);
  // the busker is a fixed spot on the pavement, so his guitar comes up as you walk toward the corner
  const buskerProx = clamp(1 - Math.hypot(focus.x - BUSKER_POS.x, focus.z - BUSKER_POS.z) / 22, 0, 1);
  // the manhole at z -24 vents steam: it hisses when you are within earshot of it
  const ventProx = clamp(1 - Math.hypot(focus.x - 1.6, focus.z + 24) / 14, 0, 1);
  buskerLevel = buskerProx;
  // the zebra crossing beeps while the light holds the cars and the player is near it
  const crossProx = world.signal() === 'red'
    ? clamp(1 - Math.hypot(focus.x - 0, focus.z - world.signalZ) / 16, 0, 1)
    : 0;
  // which shop the player is in, or standing right outside: each room has its own sound
  let shopKind = '';
  let shopNear = 0;
  for (const s of world.shops) {
    const scx = (s.inside.minX + s.inside.maxX) / 2;
    const scz = (s.inside.minZ + s.inside.maxZ) / 2;
    const n = clamp(1 - Math.hypot(focus.x - scx, focus.z - scz) / 9, 0, 1);
    if (n > shopNear) { shopNear = n; shopKind = s.name; }
  }
  // music leaking out of the deli door onto the pavement: it is loudest at the doorway and gone by the
  // kerb, which is how a shop radio actually behaves
  let deliProx = 0;
  for (const s of world.shops) {
    if (s.name !== 'DELI' || !s.door) continue;
    deliProx = clamp(1 - Math.hypot(focus.x - s.door.x, focus.z - s.door.z) / 11, 0, 1);
  }
  sound.update(dt, {
    mode,
    speed: mode === 'car' ? car.speed : player.speed,
    throttle: c.throttle,
    brake: c.brake,
    handbrake: c.handbrake,
    walking: mode === 'foot' && player.speed > 0.4,
    onGround: true,
    inside,
    nearCar: carProx,
    nearPed: pedProx,
    nearScooter: scootProx,
    nearBusker: buskerProx,
    nearCrossing: crossProx,
    nearVent: ventProx,
    shopKind,
    shopNear,
    nearDeli: deliProx,
    nearStop: crossProx,
    signalRed: world.signal() === 'red',
  });
  updateHud(dt);
}

let hudAcc = 0;
function updateHud(dt) {
  hudAcc += dt;
  const driving = mode === 'car';
  speedoEl.classList.toggle('show', driving);
  if (driving) {
    const kmh = car.speedKmh;
    speedValEl.textContent = ar(Math.round(kmh));
    const C = 326.7;
    dialEl.style.strokeDashoffset = String(C * (1 - clamp(kmh / 120, 0, 1)));
    gearEl.textContent = car.speed < -0.6 ? 'R' : car.speed > 0.6 ? 'D' : 'N';
  }
  const nearPerson = !driving && !nearCar() ? peds.nearPerson(player.pos.x, player.pos.z, 2.4) : null;
  // the E badge is a keyboard affordance: on a touch device the buttons carry the same word, and the
  // chip only landed on top of the mission card
  const showPrompt = !isCoarse && ((!driving && nearCar()) || (driving && Math.abs(car.speed) < 1.2) || !!nearPerson);
  promptEl.classList.toggle('show', showPrompt);
  if (showPrompt) {
    promptEl.innerHTML = driving ? '<b>E</b> <span>انزل</span>'
      : nearPerson ? '<b>E</b> <span>كلّمه</span>' : '<b>E</b> <span>اركب</span>';
  }
  if (talkTimer > 0) {
    talkTimer = Math.max(0, talkTimer - dt);
    if (talkTimer === 0) talkEl.classList.remove('show');
  }
  if (btnHornEl) {
    const want = driving ? '' : 'none';
    if (btnHornEl.style.display !== want) btnHornEl.style.display = want;
  }
  const actionLabel = driving ? 'انزل' : nearPerson ? 'كلّمه' : 'اركب';
  if (btnActionEl.textContent !== actionLabel) btnActionEl.textContent = actionLabel;
  if (hintTimer < 5) {
    hintTimer += dt;
    hintEl.classList.add('show');
  } else {
    hintEl.classList.remove('show');
  }
}

// ---------------- demo timeline (used for the capture video) ----------------
function wrapPi(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// holds the car in a lane heading down the street, like a driver would
function laneKeep(targetX, weight = 1) {
  const headingErr = wrapPi(car.yaw - Math.PI);
  const lateral = targetX - car.pos.x;
  return clamp((-0.75 * headingErr - 0.11 * lateral) * weight, -0.4, 0.4);
}

function demoControls(t) {
  const c = {
    forward: 0, strafe: 0, steer: 0, throttle: 0, brake: 0,
    handbrake: false, run: false, lookDx: 0, lookDy: 0, action: false,
  };
  if (t < 1.6) {
    c.lookDx = -1.4 * Math.sin((t / 1.6) * Math.PI * 0.8);
  } else if (t < 4.2) {
    const k = (t - 1.6) / 2.6;
    c.forward = 1;
    c.strafe = 0.42;
    c.lookDx = 0.25 * (1 - k);
  } else if (t < 4.45) {
    c.action = true;
  } else if (t < 9.0) {
    c.throttle = 0.35 + (t - 4.6) * 0.08;
    c.steer = laneKeep(2.0);
  } else if (t < 12.6) {
    c.throttle = 1;
    // a proper lane change in the middle of the run, so the indicators have something to say and the
    // camera swings with the car while they blink, instead of the only turn being the last second
    c.steer = (t > 9.6 && t < 10.6) ? 0.30 : laneKeep(2.0) + Math.sin((t - 9.0) * 0.85) * 0.06;
  } else if (t < 13.4) {
    c.throttle = 0;
    c.brake = 0.8;
    c.steer = 0.3;
  } else if (t < 14.1) {
    c.handbrake = true;
    c.steer = 0.35;
  } else if (t < 16.4) {
    c.brake = 1;
    c.steer = laneKeep(2.0, 0.5);
  } else if (t < 16.9) {
    c.action = true;
  } else if (t < 21.0) {
    c.lookDx = 2.2;
  } else if (t < 25.5) {
    c.forward = 0.95;
    c.strafe = -0.4;
  } else if (t < 28.2) {
    c.forward = 0.6;
    c.strafe = -0.2;
    c.lookDx = -0.8;
  } else {
    c.forward = 0.3;
  }
  return c;
}

function resetSim() {
  simTime = 0;
  mode = 'foot';
  actionCooldown = 0;
  hintTimer = 0;
  player.place(2.2, 47, Math.PI);
  player.group.visible = true;
  car.place(2.6, 41, Math.PI);
  car.occupied = false;
  cameraRig.setMode('foot');
  cameraRig.yaw = Math.PI;
  cameraRig.pitch = -0.10;
  cameraRig.initialised = false;
}

// ---------------- shopkeepers greet you ----------------
// The keeper behind each counter turns to the player and raises a hand for a few seconds when he walks in,
// then goes back to facing the door. The arm is driven on top of the idle clip: peds.update() runs the
// mixers first, this runs after it and adds the wave to whatever pose the clip wrote this frame.
const keepers = [];
// the two talking outside the arcade: their heads turn now and then, so a group standing still is not
// two statues. Bone only, no mixer work, so it costs nothing.
const talkers = [];
let talkerPhase = 0;
const _tq = new THREE.Quaternion();
const _tyAxis = new THREE.Vector3(0, 1, 0);
let buskerArm = null;
let atmArm = null;
let atmUser = null;

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// the man at the cash machine has his arm up on the keypad. Every body in the crowd is a different rig
// with a different rest pose, so the reach is solved rather than written down: try each arm axis both
// ways at a few angles, and keep the one that puts the hand nearest the pad. Solved once, on the pose the
// idle clip is actually holding, then re-applied on top of the clip every frame.
function registerAtmArm(body, target) {
  const pickBone = (re) => { let found = null; body.traverse((o) => { if (!found && o.isBone && re.test(o.name || '')) found = o; }); return found; };
  const upper = pickBone(/upperarm.*r$/i) || pickBone(/upperarm/i);
  const lower = pickBone(/lowerarm.*r$/i) || pickBone(/lowerarm/i);
  const hand = pickBone(/hand.*r$/i) || pickBone(/fist.*r$/i) || lower;
  if (!upper || !hand) return null;
  const V = hand.position.constructor;
  const Q = upper.quaternion.constructor;
  const q0 = upper.quaternion.clone();
  const q1 = lower ? lower.quaternion.clone() : null;
  const probe = new V();
  const reach = () => {
    body.updateMatrixWorld(true);
    hand.getWorldPosition(probe);
    return probe.distanceTo(target);
  };
  const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  let bestU = { d: Infinity, axis: AXES[0], sign: 1, angle: 0 };
  for (const ax of AXES) {
    for (const sgn of [1, -1]) {
      for (const ang of [0.6, 0.9, 1.2, 1.5]) {
        upper.quaternion.copy(q0).multiply(new Q().setFromAxisAngle(new V(ax[0], ax[1], ax[2]), sgn * ang));
        const d = reach();
        if (d < bestU.d) bestU = { d, axis: ax, sign: sgn, angle: ang };
      }
    }
  }
  const qU = new Q().setFromAxisAngle(new V(bestU.axis[0], bestU.axis[1], bestU.axis[2]), bestU.sign * bestU.angle);
  upper.quaternion.copy(q0).multiply(qU);
  let bestL = { d: bestU.d, axis: AXES[0], sign: 1, angle: 0 };
  if (lower && q1) {
    for (const ax of AXES) {
      for (const sgn of [1, -1]) {
        for (const ang of [0.5, 0.8, 1.1, 1.4]) {
          lower.quaternion.copy(q1).multiply(new Q().setFromAxisAngle(new V(ax[0], ax[1], ax[2]), sgn * ang));
          const d = reach();
          if (d < bestL.d) bestL = { d, axis: ax, sign: sgn, angle: ang };
        }
      }
    }
    lower.quaternion.copy(q1);
  }
  const qL = new Q().setFromAxisAngle(new V(bestL.axis[0], bestL.axis[1], bestL.axis[2]), bestL.sign * bestL.angle);
  const axisL = new V(bestL.axis[0], bestL.axis[1], bestL.axis[2]);
  // hold the solved pose instead of adding it to whatever the idle clip is doing this frame: the clip
  // moves the shoulder, and a delta on a moving shoulder put the hand 80 cm off the pad a second later.
  const upperFixed = q0.clone().multiply(qU);
  const lowerFixed = lower && q1 ? q1.clone().multiply(qL) : null;
  upper.quaternion.copy(q0);
  body.updateMatrixWorld(true);
  return {
    upper, lower, hand, upperFixed, lowerFixed, axisL, signL: bestL.sign, t: 0,
    reach: +bestL.d.toFixed(2),
  };
}

function registerKeeper(shop, body, opts = {}) {
  // glTF node names lose their dots on the way in (UpperArm.R arrives as UpperArmR), so match loosely
  const pick = (re) => { let found = null; body.traverse((o) => { if (!found && re.test(o.name || '')) found = o; }); return found; };
  const upper = pick(/upperarm.*r$/i) || pick(/upperarm/i);
  const lower = pick(/lowerarm.*r$/i) || pick(/lowerarm/i);
  const rec = {
    shop, body, baseYaw: body.rotation.y, waveT: 0, amt: 0, cut: !!opts.cut,
    upper, lower, axis: new THREE.Vector3(0, 0, 1), sign: 1,
  };
  if (upper) {
    // Which local axis swings the arm out and up? The rigs are one family but not identical, so measure
    // it: try each axis both ways and keep the pose that carries the elbow furthest from the body's
    // centre line while lifting it. Lifting alone buried the arm against the chest and read as nothing.
    const q0 = upper.quaternion.clone();
    const probe = new THREE.Vector3();
    const local = new THREE.Vector3();
    const delta = new THREE.Quaternion();
    let best = -Infinity;
    for (const ax of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
      for (const sgn of [1, -1]) {
        delta.setFromAxisAngle(new THREE.Vector3(ax[0], ax[1], ax[2]), sgn * 1.15);
        upper.quaternion.copy(q0).multiply(delta);
        body.updateMatrixWorld(true);
        (lower || upper).getWorldPosition(probe);
        local.copy(probe);
        body.worldToLocal(local);
        const score = Math.abs(local.x) + 0.3 * local.y;
        if (score > best) { best = score; rec.axis.set(ax[0], ax[1], ax[2]); rec.sign = sgn; }
      }
    }
    upper.quaternion.copy(q0);
    body.updateMatrixWorld(true);
  }
  keepers.push(rec);
}

const _kq = new THREE.Quaternion();
function updateKeepers(dt) {
  const step = Math.max(0, Math.min(dt, 0.1));
  // the busker's arm, on top of his idle clip, so the hand stays on the guitar neck
  if (buskerArm) {
    if (buskerArm.upper) buskerArm.upper.quaternion.multiply(buskerArm.qU);
    if (buskerArm.lower) buskerArm.lower.quaternion.multiply(buskerArm.qL);
  }
  // the man at the cash machine: arm up on the keypad, and the forearm keeps a small tapping motion so
  // he is doing something rather than holding a pose
  if (atmArm) {
    atmArm.t += step;
    const tap = Math.sin(atmArm.t * 7.5) * 0.11;
    if (atmArm.upper) atmArm.upper.quaternion.copy(atmArm.upperFixed);
    if (atmArm.lower && atmArm.lowerFixed) {
      atmArm.lower.quaternion.copy(atmArm.lowerFixed);
      _kq.setFromAxisAngle(atmArm.axisL, atmArm.signL * tap);
      atmArm.lower.quaternion.multiply(_kq);
    }
  }
  if (talkers.length) {
    talkerPhase += step;
    for (const t of talkers) {
      // a slow look up and down the street, the way two people talking keep checking who is coming
      const a = 0.20 * Math.sin(talkerPhase * 0.9 + t.phase) + 0.08 * Math.sin(talkerPhase * 2.3 + t.phase * 2);
      t.bone.quaternion.copy(t.q0);
      _tq.setFromAxisAngle(_tyAxis, a);
      t.bone.quaternion.multiply(_tq);
    }
  }
  for (const k of keepers) {
    const s = k.shop.inside;
    const px = player.pos.x;
    const pz = player.pos.z;
    const inside = px > s.minX && px < s.maxX && pz > s.minZ && pz < s.maxZ;
    if (inside && k.waveT <= 0 && !k.wasInside) k.waveT = 3.2;
    if (!inside) k.waveT = 0;
    k.wasInside = inside;
    if (k.waveT > 0) k.waveT -= step;
    // face the customer while he is in the room, the door when he is not
    const dx = px - k.body.position.x;
    const dz = pz - k.body.position.z;
    const want = inside ? Math.atan2(dx, dz) : k.baseYaw;
    k.body.rotation.y = damp(k.body.rotation.y, k.body.rotation.y + wrapAngle(want - k.body.rotation.y), 4.5, step);
    k.amt = damp(k.amt, k.waveT > 0 ? 1 : 0, 3.2, step);
    if (k.upper) {
      // arm out to the side, then the forearm flaps: a raised arm on its own reads as a stuck pose
      // a barber keeps cutting while he waits: a small motion that never stops, on top of the wave
      const idle = k.cut ? 0.26 + 0.07 * Math.sin(simTime * 4.6) : 0;
      _kq.setFromAxisAngle(k.axis, k.sign * (1.12 * k.amt + idle));
      k.upper.quaternion.multiply(_kq);
      if (k.lower) {
        const fore = k.amt * (0.42 + 0.38 * Math.sin(simTime * 9)) + (k.cut ? 0.2 + 0.12 * Math.sin(simTime * 4.6 + 0.7) : 0);
        _kq.setFromAxisAngle(k.axis, k.sign * fore);
        k.lower.quaternion.multiply(_kq);
      }
    }
  }
}

// ---------------- the bus stop ----------------
// The bus already pulls in and holds. Now the doors open while it stands there and the person waiting at
// the shelter walks to the door and gets on; he is back at the stop a few seconds after it pulls away.
let stopWaiter = null;
const boarder = { state: 'wait', t: 0, home: null, boarded: 0, wasStopped: false };
function updateBoarder(dt) {
  if (!stopWaiter) return;
  if (!boarder.home) boarder.home = stopWaiter.position.clone();
  const b = traffic.bus();
  if (!b) return;
  // air brakes: once when it settles at the stop, once when it lets go, quieter the further you are
  if (!!b.stopped !== boarder.wasStopped) {
    boarder.wasStopped = !!b.stopped;
    const d = Math.hypot(b.x - player.pos.x, b.z - player.pos.z);
    sound.airBrake(clamp(1 - d / 45, 0, 1));
  }
  if (boarder.state === 'wait') {
    if (b.stopped && b.door > 0.45) boarder.state = 'walk';
  } else if (boarder.state === 'walk') {
    // the door sits behind the front axle, on the pavement side of the bus
    const tx = b.x + 1.55;
    const tz = b.z - 1.88;
    const dx = tx - stopWaiter.position.x;
    const dz = tz - stopWaiter.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.5) {
      stopWaiter.visible = false;
      boarder.state = 'in';
      boarder.boarded++;
      boarder.t = 0;
    } else {
      const step = Math.min(d, 2.4 * dt);
      stopWaiter.position.x += (dx / d) * step;
      stopWaiter.position.z += (dz / d) * step;
      stopWaiter.rotation.y = Math.atan2(dx, dz);
    }
  } else if (boarder.state === 'in') {
    boarder.t += dt;
    if (boarder.t > 3.0) { boarder.state = 'away'; boarder.t = 0; }
  } else if (boarder.state === 'away') {
    boarder.t += dt;
    if (boarder.t > 9) {
      stopWaiter.position.copy(boarder.home);
      stopWaiter.rotation.y = -Math.PI / 2;
      stopWaiter.visible = true;
      boarder.state = 'wait';
    }
  }
}

const shopWalkers = [];
function updateShopWalker(dt) {
  for (const w of shopWalkers) {
    if (w.wait > 0) { w.wait -= dt; continue; }
    const tgt = w.pts[w.route[w.i]];
    const dx = tgt.x - w.body.position.x;
    const dz = tgt.z - w.body.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.14) {
      const reachedShelf = w.route[w.i] === w.pts.length - 1;
      const reachedPavement = w.route[w.i] === 0;
      w.i++;
      if (w.i >= w.route.length) w.i = 0;
      w.wait = reachedShelf ? w.browse : (reachedPavement ? w.pause : 0);
      continue;
    }
    const step = Math.min(d, w.speed * dt);
    w.body.position.x += (dx / d) * step;
    w.body.position.z += (dz / d) * step;
    w.body.rotation.y = Math.atan2(dx, dz);
  }
}

const FIXED = 1 / 30;
function stepFixed() {
  const c = CAPTURE ? (forcedInput ? forcedInput(simTime) : demoControls(simTime + FIXED)) : input.poll(mode);
  simulate(FIXED, c);
}

// ---------------- screens, settings, flow ----------------
const el = (id) => document.getElementById(id);
const menuEl = el('menu'), settingsEl = el('settings'), creditsEl = el('credits');
const loadEl = el('loading'), loadFill = el('loadFill'), loadStep = el('loadStep');
const rotateEl = el('rotate'), pauseEl = el('pause');

const DEFAULTS = { quality: 'medium', shadows: 'on', look: 5, sound: 'on' };
const settings = Object.assign({}, DEFAULTS);
try { Object.assign(settings, JSON.parse(localStorage.getItem('dusk-street-settings') || '{}')); } catch (err) { /* storage blocked */ }
function saveSettings() { try { localStorage.setItem('dusk-street-settings', JSON.stringify(settings)); } catch (err) { /* ignore */ } }

let lookScale = 0.0034;
let shadowRes = 1024;

function applySettings() {
  const q = settings.quality;
  const cap = window.devicePixelRatio || 1;
  renderer.setPixelRatio(q === 'low' ? 1 : q === 'medium' ? Math.min(cap, 1.5) : Math.min(cap, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  bloomOn = q !== 'low';
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
  const shadows = params.get('noshadow') !== '1' && settings.shadows === 'on' && q !== 'low';
  renderer.shadowMap.enabled = shadows;
  if (world.sun) {
    world.sun.castShadow = shadows;
    // shadow resolution follows the quality preset; resizing needs the old shadow map thrown away
    const want = q === 'high' ? 2048 : q === 'medium' ? 1024 : 512;
    // only touch the shadow map when the preset actually changes: reallocating it mid-boot could leave
    // one frame (or a whole session) with a black shadow map, which reads as "the sun went out".
    if (want !== shadowRes) {
      shadowRes = want;
      world.sun.shadow.mapSize.set(want, want);
      if (world.sun.shadow.map) { world.sun.shadow.map.dispose(); world.sun.shadow.map = null; }
    }
  }
  lookScale = 0.0034 * (0.6 + settings.look * 0.12);
  if (sound.ready) sound.master.gain.value = settings.sound === 'on' ? 0.55 : 0;
  syncSegs();
}

function syncSegs() {
  for (const [id, key] of [['segQuality', 'quality'], ['segShadows', 'shadows'], ['segSound', 'sound']]) {
    const box = el(id);
    if (!box) continue;
    for (const b of box.querySelectorAll('button')) {
      b.classList.toggle('sel', b.dataset.value === String(settings[key]));
    }
  }
  const lr = el('lookRange');
  if (lr) lr.value = settings.look;
}

function show(elm, on) { if (elm) elm.classList.toggle('on', !!on); }

let state = 'loading';
function setState(next) {
  state = next;
  show(menuEl, next === 'menu');
  show(pauseEl, next === 'paused');
  hudEl.classList.toggle('live', next === 'playing');
  touchEl.classList.toggle('live', next === 'playing' && isCoarse);
  if (next === 'playing') {
    if (!running) { running = true; clock.last = performance.now(); requestAnimationFrame(frame); }
    if (!CAPTURE) sound.start();
  } else {
    running = false;
  }
}

function startGame() {
  if (checkOrientation()) return;
  resetSim();
  setState('playing');
}

function quitToMenu() {
  running = false;
  setState('menu');
}

function checkOrientation() {
  const portrait = window.innerHeight > window.innerWidth;
  const need = isCoarse && portrait;
  show(rotateEl, need);
  if (need && state === 'playing') setState('paused');
  return need;
}

if (el('playBtn')) el('playBtn').addEventListener('click', startGame);
if (el('settingsBtn')) el('settingsBtn').addEventListener('click', () => show(settingsEl, true));
if (el('creditsBtn')) el('creditsBtn').addEventListener('click', () => show(creditsEl, true));
if (el('settingsClose')) el('settingsClose').addEventListener('click', () => { show(settingsEl, false); saveSettings(); });
if (el('creditsClose')) el('creditsClose').addEventListener('click', () => show(creditsEl, false));
if (el('pauseBtn')) el('pauseBtn').addEventListener('click', () => { if (state === 'playing') setState('paused'); });
if (el('resumeBtn')) el('resumeBtn').addEventListener('click', () => setState('playing'));
if (el('pauseSettingsBtn')) el('pauseSettingsBtn').addEventListener('click', () => show(settingsEl, true));
if (el('quitBtn')) el('quitBtn').addEventListener('click', quitToMenu);

for (const [id, key] of [['segQuality', 'quality'], ['segShadows', 'shadows'], ['segSound', 'sound']]) {
  const box = el(id);
  if (!box) continue;
  box.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    settings[key] = b.dataset.value;
    applySettings(); saveSettings();
  });
}
const lrEl = el('lookRange');
if (lrEl) lrEl.addEventListener('input', () => { settings.look = +lrEl.value; applySettings(); saveSettings(); });

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  checkOrientation();
});

// ---------------- adaptive quality --------------
// The medium preset (1.5x pixel ratio, bloom, 1024 shadows) is the default on every device, which is
// right on a desktop and a gamble on a weak phone: the same street can be 60 fps on one handset and a
// slideshow on another. Sample real frame times and step the preset down once or twice if the device
// cannot hold it, never back up. Judged against the best frame this device has produced, so a phone
// that is simply vsynced at 30 Hz is not punished for it (its median and its best are the same).
const perf = { buf: [], best: Infinity, drops: 0, skip: 90, median: 0 };
function perfSample(ms) {
  if (!(ms > 0)) return;
  if (perf.skip > 0) { perf.skip--; return; }   // warm-up: shader compiles and the first uploads are not the phone's steady state
  perf.buf.push(ms);
  if (ms < perf.best) perf.best = ms;
  if (perf.buf.length < 90) return;
  const s = perf.buf.slice().sort((a, b) => a - b);
  perf.median = s[s.length >> 1];
  perf.buf.length = 0;
  const floor = Math.max(8, perf.best);
  if (perf.drops < 2 && perf.median > 24 && perf.median > floor * 1.55 && settings.quality !== 'low') {
    settings.quality = settings.quality === 'high' ? 'medium' : 'low';
    perf.drops++;
    applySettings();   // session only: the preset the player saved is left alone
  }
}
// one draw-call count for the whole frame (scene, shadow pass and every post pass), not just the last pass
renderer.info.autoReset = false;

function frame(now) {
  if (!running) return;
  // never let a negative or absurd frame delta through: a negative dt makes damp() explode (a lamp
  // light hit -1e12 that way and blew the whole frame out to white)
  const raw = now - clock.last;
  const dt = Math.max(0.001, Math.min(0.05, (now - clock.last) / 1000 || 0.016));
  clock.last = now;
  renderer.info.reset();
  simulate(dt, input.poll(mode));
  renderFrame();
  if (!CAPTURE) perfSample(raw);
  requestAnimationFrame(frame);
}
window.__shadowCull = () => ({ bodies: peds.shadowCasters(), range: 24 });
window.__shadowCullShow = (on) => {
  shadowCullOn = !!on;
  if (!shadowCullOn) peds.shadowRestore();
  return { on: shadowCullOn, bodies: peds.shadowCasters() };
};
window.__perf = () => ({
  preset: settings.quality,
  median: +perf.median.toFixed(1),
  best: perf.best === Infinity ? null : +perf.best.toFixed(1),
  samples: perf.buf.length,
  drops: perf.drops,
  calls: renderer.info.render.calls,
  tris: renderer.info.render.triangles,
  pr: renderer.getPixelRatio(),
  bloom: bloomOn,
  shadows: renderer.shadowMap.enabled,
});
window.__perfFeed = (ms, n = 1) => { for (let i = 0; i < n; i++) perfSample(ms); return window.__perf(); };
window.__perfReset = () => { perf.buf.length = 0; perf.best = Infinity; perf.drops = 0; perf.skip = 0; perf.median = 0; return window.__perf(); };

// ---------------- capture hooks ----------------
window.__ready = true;
window.__resetSim = () => { resetSim(); };
window.__capture = (startT, count, fps = 30) => {
  const dt = 1 / fps;
  while (simTime < startT - 1e-6) simulate(dt, demoControls(simTime + dt));
  const out = [];
  for (let i = 0; i < count; i++) {
    simulate(dt, demoControls(simTime + dt));
    renderFrame();
    renderFrame();
    out.push(canvas.toDataURL('image/jpeg', 0.9));
  }
  return out;
};
window.__shotAt = (t) => {
  resetSim();
  const dt = 1 / 30;
  while (simTime < t - 1e-6) simulate(dt, demoControls(simTime + dt));
  // two renders: the first fills freshly allocated composer/shadow targets, the second is the frame
  renderer.shadowMap.needsUpdate = true;
  renderFrame();
  renderFrame();
  return canvas.toDataURL('image/png');
};
// grab real frames from the live input path: the canvas has no preserveDrawingBuffer, so the only
// way to get a picture of a real touch is to step the sim and render in the same task as toDataURL
window.__grab = (count = 1, dt = 0.1) => {
  const out = [];
  for (let i = 0; i < count; i++) {
    simulate(dt, input.poll(mode));
    renderFrame();
    renderFrame();
    out.push(canvas.toDataURL('image/jpeg', 0.86));
  }
  return out;
};
window.__advance = (secs) => {
  const t0 = simTime;
  let n = 0;
  while (simTime - t0 < secs - 1e-9 && n < 40000) {
    simulate(1 / 30, forcedInput ? forcedInput(simTime + 1 / 30) : demoControls(simTime + 1 / 30));
    n++;
  }
  return +simTime.toFixed(2);
};
window.__clipFrame = (t, cam) => {
  const dt = 1 / 30;
  while (simTime < t - 1e-6) simulate(dt, forcedInput ? forcedInput(simTime + dt) : demoControls(simTime + dt));
  const prevP = camera.position.clone();
  const prevQ = camera.quaternion.clone();
  const prevFov = camera.fov;
  if (cam) {
    camera.position.set(cam[0], cam[1], cam[2]);
    camera.fov = cam[6] || 50;
    camera.updateProjectionMatrix();
    camera.lookAt(cam[3], cam[4], cam[5]);
  }
  renderer.shadowMap.needsUpdate = true;
  renderFrame();
  renderFrame();
  const url = canvas.toDataURL('image/jpeg', 0.9);
  if (cam) {
    camera.position.copy(prevP);
    camera.quaternion.copy(prevQ);
    camera.fov = prevFov;
    camera.updateProjectionMatrix();
  }
  return url;
};
window.__state = () => ({ mode, state, simTime, carSpeed: car.speed, carPos: car.pos.toArray(), playerPos: player.pos.toArray(), camPos: camera.position.toArray() });
window.__carLights = () => ({ ind: car.indicator, hold: +car.indicatorHold.toFixed(2), t: +car.blinkT.toFixed(2),
  lit: car.indicatorLamps.filter((l) => l.mesh.visible).map((l) => (l.side > 0 ? 'r' : 'l')) });
window.__blink = (side = 1) => { car.indicator = side; car.indicatorHold = 4; return window.__carLights(); };
window.__dbg = () => ({ t: simTime, yaw: cameraRig.yaw, viewYaw: cameraRig.viewYaw, userYaw: cameraRig.userYaw, pos: player.pos.toArray().map((n) => +n.toFixed(2)), vel: player.vel.toArray().map((n) => +n.toFixed(2)), mv: moveVec.toArray().map((n) => +n.toFixed(2)), mode });
window.__step = (n = 1) => { for (let i = 0; i < n; i++) simulate(1 / 30, demoControls(simTime + 1 / 30)); return window.__dbg(); };
// advance the simulation from the LIVE control state (the same input.poll the render loop uses), so a
// screenshot can show what a real stick/button press does without waiting on the frame rate
window.__tick = (n = 1) => {
  for (let i = 0; i < n; i++) simulate(1 / 30, input.poll(mode));
  return { mode, pos: [Math.round(player.group.position.x * 100) / 100, Math.round(player.group.position.z * 100) / 100], speed: Math.round((player.speed || 0) * 100) / 100 };
};
window.__modelReady = () => player.modelReady === true && (peds.count() > 0 || performance.now() > 12000);
window.__hunt = () => {
  const read = () => {
    const c = document.getElementById('view');
    const t = document.createElement('canvas'); t.width = 48; t.height = 24;
    const x = t.getContext('2d'); x.drawImage(c, 0, 0, 48, 24);
    const d = x.getImageData(0, 0, 48, 24).data; let s = 0;
    for (let i = 0; i < d.length; i += 4) s += d[i];
    return Math.round(s / (d.length / 4));
  };
  const out = {};
  clampPass.enabled = false; renderFrame();
  out.clampedOff = read();
  const hemi = world.root.children.find((o) => o.isHemisphereLight);
  const pts = []; const spots = [];
  scene.traverse((o) => { if (o.isPointLight) pts.push(o); if (o.isSpotLight) spots.push(o); });
  world.sun.visible = false; renderFrame(); out.noSun = read(); world.sun.visible = true;
  if (hemi) hemi.visible = false; renderFrame(); out.noHemi = read(); if (hemi) hemi.visible = true;
  const env = scene.environment; scene.environment = null; renderFrame(); out.noEnv = read(); scene.environment = env;
  for (const l of pts) l.visible = false; renderFrame(); out.noPoints = read(); for (const l of pts) l.visible = true;
  for (const l of spots) l.visible = false; renderFrame(); out.noSpots = read(); for (const l of spots) l.visible = true;
  renderFrame(); out.restored = read();
  clampPass.enabled = true; renderFrame(); out.clampOn = read();
  out.intensities = { sun: world.sun.intensity, pts: pts.map((l) => +l.intensity.toFixed(1)), spots: spots.map((l) => +l.intensity.toFixed(1)) };
  return out;
};
window.__comp = () => {
  const read = () => {
    const c = document.getElementById('view');
    const t = document.createElement('canvas'); t.width = 48; t.height = 24;
    const x = t.getContext('2d'); x.drawImage(c, 0, 0, 48, 24);
    const d = x.getImageData(0, 0, 48, 24).data; let s = 0;
    for (let i = 0; i < d.length; i += 4) s += d[i];
    return Math.round(s / (d.length / 4));
  };
  const a = read();
  bloomPass.enabled = false; renderFrame(); const noBloom = read(); bloomPass.enabled = true;
  clampPass.enabled = false; renderFrame(); const noClamp = read(); clampPass.enabled = true;
  composer.setSize(window.innerWidth, window.innerHeight); renderFrame(); const resized = read();
  renderFrame(); const again = read();
  return { a, noBloom, noClamp, resized, again, pr: composer._pixelRatio, w: composer._width, h: composer._height };
};
let freeCam = null;
window.__cam = (px, py, pz, tx, ty, tz, fov = 55) => {
  freeCam = { p: new THREE.Vector3(px, py, pz), t: new THREE.Vector3(tx, ty, tz), fov };
  return 'ok';
};
window.__carryShot = (dx = 1.7, dy = 0.12, dz = 1.1, fov = 42) => {
  const v = new THREE.Vector3();
  carried.getWorldPosition(v);
  freeCam = { p: new THREE.Vector3(v.x + dx, v.y + dy, v.z + dz), t: v.clone(), fov };
  return window.__camShot();
};
window.__camShot = () => {
  if (!freeCam) return 'no-cam';
  const prevFov = camera.fov;
  camera.position.copy(freeCam.p);
  camera.fov = freeCam.fov;
  camera.updateProjectionMatrix();
  camera.lookAt(freeCam.t);
  const prevBloom = bloomPass.enabled;
  bloomPass.enabled = false;
  renderFrame();
  const url = document.getElementById('view').toDataURL('image/png');
  bloomPass.enabled = prevBloom;
  return url;
};
window.__direct = () => {
  const read = () => {
    const c = document.getElementById('view');
    const t = document.createElement('canvas'); t.width = 48; t.height = 24;
    const x = t.getContext('2d'); x.drawImage(c, 0, 0, 48, 24);
    const d = x.getImageData(0, 0, 48, 24).data; let s = 0;
    for (let i = 0; i < d.length; i += 4) s += d[i];
    return Math.round(s / (d.length / 4));
  };
  const before = read();
  renderer.render(scene, camera);
  const direct = read();
  renderFrame();
  const after = read();
  return { before, direct, after, toneMapping: renderer.toneMapping, outputCS: renderer.outputColorSpace };
};
window.__refreshMats = () => {
  let n = 0;
  scene.traverse((o) => {
    if (!o.material) return;
    for (const m of [].concat(o.material)) { if (m) { m.needsUpdate = true; n++; } }
  });
  renderFrame();
  return n;
};
window.__lights = () => {
  const l = [];
  scene.traverse((o) => { if (o.isLight) l.push(o.type + ':' + (o.visible ? 'v' : 'h')); });
  return l;
};
window.__diag = () => {
  const read = () => {
    const c = document.getElementById('view');
    const t = document.createElement('canvas'); t.width = 48; t.height = 24;
    const x = t.getContext('2d'); x.drawImage(c, 0, 0, 48, 24);
    const d = x.getImageData(0, 0, 48, 24).data; let s = 0;
    for (let i = 0; i < d.length; i += 4) s += d[i];
    return Math.round(s / (d.length / 4));
  };
  const hemi = world.root.children.find((o) => o.isHemisphereLight);
  const base = read();
  world.sun.visible = false; renderFrame(); const noSun = read(); world.sun.visible = true;
  if (hemi) { hemi.visible = false; renderFrame(); } const noHemi = read(); if (hemi) hemi.visible = true;
  const env = scene.environment; scene.environment = null; renderFrame(); const noEnv = read(); scene.environment = env;
  renderFrame();
  return { base, noSun, noHemi, noEnv, sunInScene: !!world.sun.parent, sunVis: world.sun.visible, hemi: !!hemi };
};
window.__fixSize = () => {
  applySettings();
  renderFrame();
  return { w: window.innerWidth, h: window.innerHeight, pr: renderer.getPixelRatio() };
};
window.__gfx = () => ({
  shadows: renderer.shadowMap.enabled,
  sunCast: world.sun.castShadow,
  sunIntensity: world.sun.intensity,
  sunPos: world.sun.position.toArray().map((n) => +n.toFixed(1)),
  shadowSize: world.sun.shadow.mapSize.toArray(),
  hasShadowMap: !!world.sun.shadow.map,
  exposure: renderer.toneMappingExposure,
  bloom: [bloomPass.strength, bloomPass.radius, bloomPass.threshold],
  env: !!scene.environment,
  passes: composer.passes.length,
});
window.__traffic = () => traffic.debug();
window.__hit = (x, z, pad = 1.1) => !!traffic.hit(x, z, pad);
window.__honkCount = () => honkCount;
window.__hornState = () => ({ at: +lastHornAt.toFixed(2), looks: hornLooks, yields: hornYields, audio: !!sound.ready, honks: honkCount });
// what the mix is actually putting out: RMS and peak of the master bus over a short window
let audioAnalyser = null;
window.__audioRms = (ms = 300) => {
  window.__audioLast = { ready: false };
  if (!sound.ready) return false;
  if (!audioAnalyser) {
    audioAnalyser = sound.ctx.createAnalyser();
    audioAnalyser.fftSize = 2048;
    sound.master.connect(audioAnalyser);
  }
  const buf = new Float32Array(audioAnalyser.fftSize);
  let peak = 0, sum = 0, n = 0;
  const iv = setInterval(() => {
    audioAnalyser.getFloatTimeDomainData(buf);
    for (let i = 0; i < buf.length; i++) {
      const v = buf[i];
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
      sum += v * v;
      n++;
    }
  }, 16);
  setTimeout(() => {
    clearInterval(iv);
    window.__audioLast = { ready: true, state: sound.ctx.state, rms: +Math.sqrt(sum / Math.max(1, n)).toFixed(4), peak: +peak.toFixed(4) };
  }, ms);
  return true;
};
// what each layer of the mix is putting out, and a probe that drives the same sound.update() the game
// runs for a moment and then measures the master bus. A headless browser does not run the render loop,
// so this is how the mix gets measured on the live page.
window.__mix = () => (sound.ready ? {
  ambience: +sound.ambience.gain.gain.value.toFixed(3),
  passing: +sound.passing.gain.gain.value.toFixed(3),
  crowd: +sound.crowd.gain.gain.value.toFixed(3),
  scooter: +(sound.scooter ? sound.scooter.whine.gain.value : 0).toFixed(3),
  busker: +(sound.busker ? sound.busker.gain.gain.value : 0).toFixed(3),
  ticker: +(sound.ticker ? sound.ticker.gain.gain.value : 0).toFixed(3),
  vent: +(sound.vent ? sound.vent.gain.gain.value : 0).toFixed(3),
  arcade: +(sound.shop ? sound.shop.arcade.gain.value : 0).toFixed(3),
  fridge: +(sound.shop ? sound.shop.fridge.gain.value : 0).toFixed(3),
  radio: +(sound.shop ? sound.shop.radio.gain.value : 0).toFixed(3),
  wash: +(sound.shop ? sound.shop.wash.gain.value : 0).toFixed(3),
  carMusic: +(sound.carMusic ? sound.carMusic.gain.gain.value : 0).toFixed(3),
  shopTune: +(sound.shopTune ? sound.shopTune.gain.gain.value : 0).toFixed(3),
  trafficIdle: +(sound.trafficIdle ? sound.trafficIdle.gain.gain.value : 0).toFixed(3),
  engine: +sound.engine.gain.gain.value.toFixed(3),
  wind: +sound.wind.gain.gain.value.toFixed(3),
} : false);
window.__carMusic = () => (sound.carMusic ? { level: +sound.carMusic.gain.gain.value.toFixed(3),
  step: sound.carMusic.step, scale: sound.carMusic.scale } : false);
window.__carMusicShow = (v) => { if (!sound.carMusic) return false; sound.carMusic.scale = v ? 1 : 0; return sound.carMusic.scale; };
window.__trafficIdle = () => (sound.trafficIdle ? { level: +sound.trafficIdle.gain.gain.value.toFixed(4),
  scale: sound.trafficIdle.scale } : false);
window.__trafficIdleShow = (v) => { if (!sound.trafficIdle) return false; sound.trafficIdle.scale = v ? 1 : 0; return sound.trafficIdle.scale; };
window.__shopTuneShow = (v) => { if (!sound.shopTune) return false; sound.shopTune.mute = !v; return !sound.shopTune.mute; };
window.__audioProbe = (what = 'still', ms = 900) => new Promise((resolve) => {
  if (!sound.ready) return resolve(false);
  const STATES = {
    idle: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: false, nearCar: 0, nearPed: 0, nearScooter: 0 },
    scooter: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: false, nearCar: 0, nearPed: 0, nearScooter: 1 },
    crossing: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: false, nearCar: 0, nearPed: 0, nearScooter: 0, nearCrossing: 1 },
    queue: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: false, nearCar: 0, nearPed: 0, nearScooter: 0, nearCrossing: 1, nearStop: 1, signalRed: true },
    queueGreen: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: false, nearCar: 0, nearPed: 0, nearScooter: 0, nearCrossing: 1, nearStop: 1, signalRed: false },
    busker: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: false, nearCar: 0, nearPed: 0, nearScooter: 0, nearBusker: 1 },
    still: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: false, nearCar: 0.9, nearPed: 0.6 },
    vent: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: false, nearCar: 0.9, nearPed: 0.6, nearVent: 1 },
    walk: { mode: 'foot', speed: 3.2, throttle: 0, brake: 0, handbrake: false, walking: true, onGround: true, inside: false, nearCar: 0.9, nearPed: 0.6 },
    inside: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: true, nearCar: 0.2, nearPed: 0 },
    car: { mode: 'car', speed: 18, throttle: 1, brake: 0, handbrake: false, walking: false, onGround: true, inside: false, nearCar: 0.5, nearPed: 0 },
    arcade: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: true, nearCar: 0.1, nearPed: 0, shopKind: 'ARCADE', shopNear: 1 },
    wash: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: true, nearCar: 0.1, nearPed: 0, shopKind: 'WASH', shopNear: 1 },
    deli: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: true, nearCar: 0.1, nearPed: 0, shopKind: 'DELI', shopNear: 1 },
    deliDoor: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: false, nearCar: 0.2, nearPed: 0.2, nearDeli: 1 },
    barber: { mode: 'foot', speed: 0, throttle: 0, brake: 0, handbrake: false, walking: false, onGround: true, inside: true, nearCar: 0.1, nearPed: 0, shopKind: 'BARBER', shopNear: 1 },
  };
  const st = STATES[what] || STATES.still;
  if (what === 'horn') sound.horn(1);
  if (what === 'chime') sound.chime();
  if (what === 'airbrake') sound.airBrake(1);
  if (what === 'bark') sound.bark(1);
  if (what === 'ring') sound.ring(1);
  const iv = setInterval(() => sound.update(1 / 30, st), 33);
  if (!audioAnalyser) {
    audioAnalyser = sound.ctx.createAnalyser();
    audioAnalyser.fftSize = 2048;
    sound.master.connect(audioAnalyser);
  }
  const an = audioAnalyser;
  const buf = new Float32Array(an.fftSize);
  let peak = 0, sum = 0, n = 0;
  const lead = Math.min(400, ms * 0.4);
  setTimeout(() => {
    const siv = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      for (let i = 0; i < buf.length; i++) {
        const v = buf[i];
        const a = v < 0 ? -v : v;
        if (a > peak) peak = a;
        sum += v * v;
        n++;
      }
    }, 16);
    setTimeout(() => {
      clearInterval(iv);
      clearInterval(siv);
      resolve({ what, rms: +Math.sqrt(sum / Math.max(1, n)).toFixed(4), peak: +peak.toFixed(4), mix: window.__mix() });
    }, Math.max(50, ms - lead));
  }, lead);
});
window.__greeters = () => keepers.map((k) => ({
  name: k.shop.name,
  x: +k.body.position.x.toFixed(2), z: +k.body.position.z.toFixed(2),
  yaw: +k.body.rotation.y.toFixed(2), wave: +k.amt.toFixed(2), t: +k.waveT.toFixed(2),
  arm: k.upper ? k.upper.quaternion.toArray().map((n) => +n.toFixed(3)) : null,
  hasLower: !!k.lower,
  axis: k.axis.toArray().join('/') + 'x' + k.sign,
  elbowY: k.lower ? +k.lower.getWorldPosition(new THREE.Vector3()).y.toFixed(3) : null,
  elbowX: k.lower ? +k.lower.getWorldPosition(new THREE.Vector3()).x.toFixed(3) : null,
}));
window.__objective = () => objective.debug();
window.__buskerLevel = () => +buskerLevel.toFixed(3);
window.__tvs = () => (world && world.tvs ? world.tvs() : null);
window.__bark = () => sound.bark(1);
window.__barks = () => barks;
window.__ring = () => { sound.ring(1); rings++; };
window.__rings = () => rings;
window.__pir = () => ({ on: +(pirLight ? pirLight.intensity : -1).toFixed(2), t: +pirT.toFixed(2), d: +(Math.hypot(player.pos.x - PIRX, player.pos.z - PIRZ)).toFixed(2) });
window.__tvSilSet = (i, u) => { if (world && world.tvSilSet) world.tvSilSet(i, u); return world.tvs(); };
window.__roadworks = () => (world && world.roadworks ? world.roadworks() : null);
window.__cat = () => (world && world.cat ? world.cat() : null);
window.__atm = () => (atmUser ? {
  x: +atmUser.position.x.toFixed(2), z: +atmUser.position.z.toFixed(2), yaw: +atmUser.rotation.y.toFixed(2),
  arm: !!atmArm,
  hand: atmArm && atmArm.hand ? atmArm.hand.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(2)) : null,
  solved: atmArm ? atmArm.reach : null,
  t: atmArm ? +atmArm.t.toFixed(2) : null,
} : null);
window.__vendUser = () => (vendUser ? { x: +vendUser.position.x.toFixed(2), z: +vendUser.position.z.toFixed(2), yaw: +vendUser.rotation.y.toFixed(2) } : null);
window.__kids = () => kids.map((k) => ({ x: +k.body.position.x.toFixed(2), z: +k.body.position.z.toFixed(2), scale: k.scale, h: +(1.78 * k.scale).toFixed(2) }));
window.__crossers = () => crossers.map((c) => ({ state: c.state, x: +c.body.position.x.toFixed(2),
  z: +c.body.position.z.toFixed(2), trips: c.trips }));
window.__shopper = () => (shopperActor.body ? { state: shopperActor.state, t: +shopperActor.t.toFixed(1),
  pos: [+shopperActor.body.position.x.toFixed(2), +shopperActor.body.position.z.toFixed(2)],
  bag: shopperActor.bag.visible, trips: shopperActor.trips } : null);
window.__vehicles = () => traffic.list();
window.__vehicleBoxes = () => traffic.boxes();
window.__parkedBox = () => traffic.parkedBox();
window.__openSigns = () => ({ count: openSigns.length,
  swing: openSigns.length ? +openSigns[0].rotation.x.toFixed(3) : null });
window.__arcade = () => ({ screens: arcadeScreens.length,
  sample: arcadeScreens.slice(0, 3).map((m) => +m.material.color.r.toFixed(3)) });
window.__pole = () => ({ count: barberPoles.length,
  spin: barberPoles.length ? +barberPoles[0].rotation.y.toFixed(2) : null });
window.__signs = () => ({ count: signTubes.length, bad: signTubes.filter((s) => s.bad).length,
  sample: signTubes.slice(0, 4).map((s) => +s.m.material.color.r.toFixed(3)) });
window.__crate = () => ({ carried: carried.visible, onCounter: !!crateOnCounter,
  at: crateOnCounter ? [+crateOnCounter.position.x.toFixed(2), +crateOnCounter.position.y.toFixed(2), +crateOnCounter.position.z.toFixed(2)] : null,
  shops: { deli: deliShop ? deliShop.counter : null, barber: barberShop ? barberShop.counter : null } });
window.__objWarp = () => objective.warpToPlayer(mode === 'car' ? car.pos : player.pos);
window.__carPlace = (x, z, yaw = Math.PI) => {
  car.place(x, z, yaw);
  if (mode !== 'car') enterCar();
  return window.__objective();
};
window.__trafficBring = (i = 0, dz = -12) => traffic.place(i, car.group.position.z + dz);
window.__trafficPlace = (i, z) => traffic.place(i, z);
window.__peds = () => ({ count: peds.count(), list: peds.debug() });
window.__dashes = () => ({ n: peds.dashes(), live: peds.dashState() });
window.__pedStats = () => peds.stats();
window.__sitters = () => peds.seated();
window.__headYaw = (i = 0) => peds.headYaw(i);
window.__aside = (i = 0) => peds.aside(i);
window.__signal = () => ({ state: world.signal(), z: world.signalZ });
let forcedInput = null;
window.__forceInput = (fn) => { forcedInput = fn || null; return !!forcedInput; };
window.__night = (k) => { setNight(k); return +nightK.toFixed(2); };
window.__nightNow = () => +nightK.toFixed(2);
window.__flicker = () => world.flicker();
window.__flickerSet = (t) => world.flickerSet(t);
window.__bus = () => traffic.bus();
window.__busStop = () => {
  const b = traffic.bus();
  return { phase: boarder.state, boarded: boarder.boarded, door: b ? b.door : null, z: b ? b.z : null, stopped: b ? b.stopped : null };
};
window.__busTo = (z = 22) => traffic.busTo(z);
window.__waits = () => peds.waits();
window.__walker = () => (shopWalkers[0] ? { x: +shopWalkers[0].body.position.x.toFixed(2), z: +shopWalkers[0].body.position.z.toFixed(2), i: shopWalkers[0].i, wait: +shopWalkers[0].wait.toFixed(2) } : null);
window.__walkers = () => shopWalkers.map((w) => ({ x: +w.body.position.x.toFixed(2), z: +w.body.position.z.toFixed(2), i: w.i, wait: +w.wait.toFixed(2) }));
window.__honkAt = (x, z, r = 9) => peds.honkAt(x, z, r);
window.__flinch = () => peds.flinchState();
// test hook: stand the player in front of a seated person, off to one side, looking straight at them
window.__seatLook = (i = 0, dist = 2.8, side = 1.4) => {
  const s = peds.seated()[i];
  if (!s) return 'none';
  const fx = Math.sin(s.rot);
  const fz = Math.cos(s.rot);
  const px = s.x + fx * dist + Math.cos(s.rot) * side;
  const pz = s.z + fz * dist - Math.sin(s.rot) * side;
  const yaw = Math.atan2(s.x - px, s.z - pz);
  player.place(px, pz, yaw);
  cameraRig.yaw = yaw;
  cameraRig.userYaw = 0;
  return { px: +px.toFixed(2), pz: +pz.toFixed(2), yaw: +yaw.toFixed(2), sitter: s };
};
window.__benches = () => (world.benchSpots || []).map((b) => ({ x: +b.x.toFixed(2), z: +b.z.toFixed(2), rot: +b.rot.toFixed(2), seatY: b.seatY }));
window.__pedNear = (i = 0, dx = 1.8, dz = -6) => peds.near(i, dx, dz);
window.__pedLine = (z = 42) => peds.line(z);
window.__pedFeet = (i = 0) => peds.feet(i);
window.__pedInfo = (i = 0) => peds.info(i);
window.__pedAdvance = (i = 0, dt = 0.25) => peds.advance(i, dt);
window.__carInfo = () => ({ proceduralVisible: car.model.proceduralBody ? car.model.proceduralBody.visible : null, wheels: car.model.wheels ? car.model.wheels.length : 0, sedan: !!car.model.sedan, children: car.group.children.length });
window.__modelInfo = () => {
  if (!player.modelRoot) return { none: true };
  const box = new THREE.Box3().setFromObject(player.modelRoot);
  const size = box.getSize(new THREE.Vector3());
  let meshes = 0; let visible = 0;
  player.modelRoot.traverse((o) => { if (o.isMesh) { meshes++; if (o.visible) visible++; } });
  return { size: size.toArray().map((n) => +n.toFixed(2)), meshes, visible, pos: player.modelRoot.position.toArray(), scale: player.modelRoot.scale.toArray(), mixer: !!player.mixer, actions: Object.keys(player.actions), current: player.current };
};
window.__menu = () => ({ state, quality: settings.quality, shadows: settings.shadows, look: settings.look });
window.__scene = scene;
// name whatever is under a pixel of a given camera: the only reliable way to identify a mesh in this
// scene, where most geometry is merged and bounding spheres are far too coarse to search by position
window.__pickFrom = (px, py, p) => {
  const cam = new THREE.PerspectiveCamera(p.fov || 55, window.innerWidth / window.innerHeight, 0.05, 1200);
  cam.position.set(p.pos[0], p.pos[1], p.pos[2]);
  cam.lookAt(new THREE.Vector3(p.target[0], p.target[1], p.target[2]));
  cam.updateMatrixWorld(true);
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2((px / window.innerWidth) * 2 - 1, -(py / window.innerHeight) * 2 + 1), cam);
  const all = rc.intersectObjects(scene.children, true);
  window.__lastHit = all.length ? all[0].object : null;
  return all.slice(0, 3).map((h) => ({
    name: h.object.name || h.object.type,
    parent: (h.object.parent && (h.object.parent.name || h.object.parent.type)) || '',
    dist: +h.distance.toFixed(2),
    at: [+h.point.x.toFixed(2), +h.point.y.toFixed(2), +h.point.z.toFixed(2)],
    mat: (h.object.material && h.object.material.type) || '',
    color: h.object.material && h.object.material.color ? h.object.material.color.getHexString() : '',
    map: !!(h.object.material && h.object.material.map),
    geo: h.object.geometry ? h.object.geometry.type : '',
  }));
};
window.__player = player;
window.__rig = cameraRig;
window.__pedsObj = peds;
window.__carObj = car;
window.__barber = () => world.barber();
window.__shops = () => world.shops.map((s) => ({ name: s.name, side: s.side, zc: +s.zc.toFixed(1), door: s.door, counter: s.counter, inside: s.inside, chair: s.chair || null }));
window.__keepers = () => world.shops.map((s) => (s.keeperBody ? +s.keeperBody.rotation.y.toFixed(2) : null));
window.__pinfo = () => {
  const out = { ready: player.modelReady, current: player.current, actions: Object.keys(player.actions || {}), group: player.group.position.toArray().map((n) => +n.toFixed(2)) };
  const m = player.modelRoot;
  if (!m) { out.none = true; return out; }
  out.scale = m.scale.toArray().map((n) => +n.toFixed(3));
  out.rot = m.rotation.toArray().slice(0, 3).map((n) => +n.toFixed(2));
  out.meshes = [];
  const v = new THREE.Vector3();
  m.traverse((o) => {
    if (!o.isMesh) return;
    const b = new THREE.Box3().setFromObject(o);
    const sz = b.getSize(new THREE.Vector3());
    o.getWorldPosition(v);
    out.meshes.push({ n: o.name, skinned: !!o.isSkinnedMesh, size: sz.toArray().map((x) => +x.toFixed(2)), world: v.toArray().map((x) => +x.toFixed(1)) });
  });
  let bones = 0; let hy = -1e9; let fy = 1e9;
  m.traverse((o) => {
    if (!o.isBone) return;
    bones++;
    o.getWorldPosition(v);
    if (/Head$/i.test(o.name)) hy = Math.max(hy, v.y);
    if (/Foot$/i.test(o.name)) fy = Math.min(fy, v.y);
  });
  out.bones = bones; out.headY = +hy.toFixed(2); out.footY = +fy.toFixed(2);
  return out;
};

window.__camera = camera;
window.__audit = (minH = 2.6) => {
  const out = [];
  const box = new THREE.Box3();
  scene.traverse((o) => {
    if (!(o.isMesh || o.isSkinnedMesh) || !o.visible) return;
    box.setFromObject(o);
    const s = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    if (!Number.isFinite(s.y) || s.y < minH) return;
    out.push({ name: o.name || o.type, skinned: !!o.isSkinnedMesh, size: s.toArray().map((n) => +n.toFixed(2)), center: c.toArray().map((n) => +n.toFixed(1)), visible: o.visible });
  });
  return out.slice(0, 40);
};
window.__pick = (nx = 0, ny = 0) => {
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2(nx, ny), camera);
  return rc.intersectObjects(scene.children, true).slice(0, 8).map((h) => ({
    name: h.object.name || h.object.type, dist: +h.distance.toFixed(2),
    pt: h.point.toArray().map((n) => +n.toFixed(2)), skinned: !!h.object.isSkinnedMesh,
  }));
};


// ---------------- boot ----------------
applySettings();
cameraRig.update(0.016, { player, car, colliders });
renderFrame();

// Rebuild the sky environment map once the street has actually drawn: a map captured before the sky
// shader compiles comes back white and washes out every surface in the scene.
let envRefreshed = false;
function refreshEnvOnce() {
  if (envRefreshed) return;
  envRefreshed = true;
  try { world.refreshEnv(); } catch (err) { /* keep the first map */ }
}
window.__refreshEnv = () => { envRefreshed = false; refreshEnvOnce(); return true; };

let loadP = 0;
const loadTimer = setInterval(() => {
  loadP = Math.min(1, loadP + 0.22);
  if (loadFill) loadFill.style.width = (loadP * 100).toFixed(0) + '%';
  if (loadStep) loadStep.textContent = loadP < 0.45 ? 'بيتبني الشارع…' : loadP < 0.8 ? 'بينوّر النور…' : 'جاهز.';
  if (loadP >= 1) {
    clearInterval(loadTimer);
    show(loadEl, false);
    renderFrame();
    refreshEnvOnce();
    if (CAPTURE) { setState('playing'); resetSim(); }
    else { setState('menu'); checkOrientation(); if (params.get('panel') === 'settings') show(settingsEl, true); }
  }
}, 180);

if (CAPTURE) {
  show(loadEl, false);
  resetSim();
  setState('playing');
  renderFrame();
}
