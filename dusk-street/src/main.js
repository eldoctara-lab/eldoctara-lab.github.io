// Boot, loop, mode switching (on foot / in the car), HUD, and the capture hook used for stills and video.
import * as THREE from 'three';
import { buildWorld, setRendererForPMREM } from './world.js';
import { Car, makeParkedCar } from './car.js';
import { Player } from './player.js';
import { CameraRig } from './camera.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { clamp, damp } from './util.js';
import { EffectComposer } from '../vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/addons/postprocessing/OutputPass.js';

const params = new URLSearchParams(location.search);
const CAPTURE = params.get('capture') === '1';
const FORCE_TOUCH = params.get('touch') === '1';

const canvas = document.getElementById('view');
const loadingEl = document.getElementById('loading');

const hudEl = document.getElementById('hud');
const touchEl = document.getElementById('touch');
const promptEl = document.getElementById('prompt');
const hintEl = document.getElementById('hint');
const speedoEl = document.getElementById('speedo');
const speedValEl = document.getElementById('speedVal');
const dialEl = document.getElementById('dialArc');
const gearEl = document.getElementById('gearTag');

window.addEventListener('error', (e) => {
  loadingEl.classList.remove('gone');
  loadingEl.textContent = 'Error: ' + (e.message || e.error);
});

const isCoarse = FORCE_TOUCH || window.matchMedia('(pointer: coarse)').matches;
const MOBILE = isCoarse || Math.min(window.innerWidth, window.innerHeight) < 720;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !MOBILE,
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
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.85, 0.40, 1.80);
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
  [-5.75, 30, 0, 0x2f3f52], [5.75, 22, Math.PI, 0x4a4a4f], [-5.75, 6, 0, 0x6b6f76],
  [5.75, -14, Math.PI, 0x25424a], [-5.75, -34, 0, 0x5c3a2e], [5.75, -96, Math.PI, 0x3a3f4a],
  [-5.75, 78, 0, 0x4b4238], [5.75, 96, Math.PI, 0x2d3b34], [-5.75, -128, 0, 0x53483f],
];
const carColliders = [];
for (const [x, z, yaw, color] of parked) {
  const g = makeParkedCar(color);
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  scene.add(g);
  carColliders.push({ minX: x - 1.15, maxX: x + 1.15, minZ: z - 2.35, maxZ: z + 2.35 });
}

const colliders = world.colliders.concat(carColliders);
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
});
const sound = new Sound();

if (isCoarse) {
  touchEl.classList.add('live');
  hintEl.textContent = 'Left stick to move · drag the right side to look';
} else {
  hintEl.textContent = 'W A S D to move · drag to look · E to get in';
}

// ---------------- state ----------------
let mode = 'foot';
let actionCooldown = 0;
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

function simulate(dt, c) {
  simTime += dt;
  if (c.lookDx || c.lookDy) cameraRig.addLook(c.lookDx, c.lookDy);

  actionCooldown = Math.max(0, actionCooldown - dt);
  if (c.action && actionCooldown <= 0) {
    if (mode === 'car') { exitCar(); actionCooldown = 0.6; }
    else if (nearCar()) { enterCar(); actionCooldown = 0.6; }
  }

  if (mode === 'car') {
    car.update(dt, {
      throttle: c.throttle, brake: c.brake, steer: c.steer, handbrake: c.handbrake,
    }, colliders);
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

  const focus = mode === 'car' ? car.pos : player.pos;
  world.update(dt, focus);
  cameraRig.update(dt, { player, car, colliders });
  sound.update(dt, {
    mode,
    speed: mode === 'car' ? car.speed : player.speed,
    throttle: c.throttle,
    brake: c.brake,
    handbrake: c.handbrake,
    walking: mode === 'foot' && player.speed > 0.4,
    onGround: true,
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
    speedValEl.textContent = String(Math.round(kmh));
    const C = 326.7;
    dialEl.style.strokeDashoffset = String(C * (1 - clamp(kmh / 120, 0, 1)));
    gearEl.textContent = car.speed < -0.6 ? 'R' : car.speed > 0.6 ? 'D' : 'N';
  }
  const showPrompt = (!driving && nearCar()) || (driving && Math.abs(car.speed) < 1.2);
  promptEl.classList.toggle('show', showPrompt);
  if (showPrompt) {
    promptEl.innerHTML = driving ? '<b>E</b> <span>Get out</span>' : '<b>E</b> <span>Get in</span>';
  }
  if (hintTimer < 9) {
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
    c.steer = laneKeep(2.0) + Math.sin((t - 9.0) * 0.85) * 0.06;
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

const FIXED = 1 / 30;
function stepFixed() {
  const c = CAPTURE ? demoControls(simTime + FIXED) : input.poll(mode);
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

function applySettings() {
  const q = settings.quality;
  const cap = window.devicePixelRatio || 1;
  renderer.setPixelRatio(q === 'low' ? 1 : q === 'medium' ? Math.min(cap, 1.5) : Math.min(cap, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  bloomOn = q !== 'low';
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
  const shadows = settings.shadows === 'on' && q !== 'low';
  renderer.shadowMap.enabled = shadows;
  if (world.sun) {
    world.sun.castShadow = shadows;
    // shadow resolution follows the quality preset; resizing needs the old shadow map thrown away
    const want = q === 'high' ? 2048 : q === 'medium' ? 1024 : 512;
    if (world.sun.shadow.mapSize.x !== want) {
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

function frame(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - clock.last) / 1000 || 0.016);
  clock.last = now;
  simulate(dt, input.poll(mode));
  renderFrame();
  requestAnimationFrame(frame);
}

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
    out.push(canvas.toDataURL('image/jpeg', 0.9));
  }
  return out;
};
window.__shotAt = (t) => {
  resetSim();
  const dt = 1 / 30;
  while (simTime < t - 1e-6) simulate(dt, demoControls(simTime + dt));
  renderFrame();
  return canvas.toDataURL('image/png');
};
window.__state = () => ({ mode, state, simTime, carSpeed: car.speed, carPos: car.pos.toArray(), playerPos: player.pos.toArray(), camPos: camera.position.toArray() });
window.__dbg = () => ({ t: simTime, yaw: cameraRig.yaw, viewYaw: cameraRig.viewYaw, userYaw: cameraRig.userYaw, pos: player.pos.toArray().map((n) => +n.toFixed(2)), vel: player.vel.toArray().map((n) => +n.toFixed(2)), mv: moveVec.toArray().map((n) => +n.toFixed(2)), mode });
window.__step = (n = 1) => { for (let i = 0; i < n; i++) simulate(1 / 30, demoControls(simTime + 1 / 30)); return window.__dbg(); };
window.__modelReady = () => player.modelReady === true;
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

// ---------------- boot ----------------
applySettings();
cameraRig.update(0.016, { player, car, colliders });
renderFrame();

let loadP = 0;
const loadTimer = setInterval(() => {
  loadP = Math.min(1, loadP + 0.22);
  if (loadFill) loadFill.style.width = (loadP * 100).toFixed(0) + '%';
  if (loadStep) loadStep.textContent = loadP < 0.45 ? 'Building the street…' : loadP < 0.8 ? 'Lighting the lamps…' : 'Ready.';
  if (loadP >= 1) {
    clearInterval(loadTimer);
    show(loadEl, false);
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
