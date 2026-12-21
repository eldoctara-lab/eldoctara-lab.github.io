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


// the headlight pool: a warm ellipse that fades out to nothing, drawn once into a canvas and shared by
// every car on the street.
let _poolMat = null;
function headPoolMaterial() {
  if (_poolMat) return _poolMat;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g2 = c.getContext('2d');
  const grad = g2.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,238,205,0.85)');
  grad.addColorStop(0.45, 'rgba(255,226,175,0.34)');
  grad.addColorStop(1, 'rgba(255,214,150,0)');
  g2.fillStyle = grad;
  g2.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _poolMat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false,
  });
  return _poolMat;
}

export function makeFleetCar(models, index, color, opts = {}) {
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
  // a lens on its own is a bare pale slab: at a metre it filled the frame as a blank white panel
  // (that was the white rectangle at the bus stop). Each lens now sits in a dark housing that is a
  // little wider and deeper than the glass, so up close it reads as a lamp in a bezel.
  const bezelMat = new THREE.MeshStandardMaterial({ color: 0x1d2126, roughness: 0.75, metalness: 0.25 });
  const fGeo = new THREE.BoxGeometry(0.26, 0.11, 0.06);
  const rGeo = new THREE.BoxGeometry(0.22, 0.09, 0.06);
  const bfGeo = new THREE.BoxGeometry(0.38, 0.2, 0.05);
  const brGeo = new THREE.BoxGeometry(0.34, 0.18, 0.05);
  for (const sx of [-1, 1]) {
    const bf = new THREE.Mesh(bfGeo, bezelMat);
    bf.position.set(sx * (halfW - 0.26), lampY, box.min.z + 0.035);
    g.add(bf);
    const f = new THREE.Mesh(fGeo, frontMat);
    f.position.set(sx * (halfW - 0.26), lampY, box.min.z + 0.005);
    g.add(f);
    // a dark bar across the glass: a lens with one element in it still read as a blank slab up close
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.022, 0.02), bezelMat);
    bar.position.set(sx * (halfW - 0.26), lampY, box.min.z - 0.012);
    g.add(bar);
    const br = new THREE.Mesh(brGeo, bezelMat);
    br.position.set(sx * (halfW - 0.24), lampY, box.max.z - 0.035);
    g.add(br);
    const r = new THREE.Mesh(rGeo, rearMat);
    r.position.set(sx * (halfW - 0.24), lampY, box.max.z - 0.005);
    g.add(r);
  }
  // the light the headlights actually throw. A lens on its own is two bright dots sliding along a dark
  // road; a soft warm pool on the asphalt ahead of the car is what makes it read as looking down the
  // street. One shared texture and one shared material, one plane per car, additive so it never darkens
  // anything it crosses.
  if (opts.pool !== false) {
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 8.0), headPoolMaterial());
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.022 - box.min.y, box.min.z - 3.2);
    pool.renderOrder = 2;
    pool.matrixAutoUpdate = true;
    g.add(pool);
  }
  // a taxi reads as a taxi from the roof sign, not from the paint alone
  if (opts.taxi) {
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.22, 0.34),
      new THREE.MeshBasicMaterial({ color: 0xffe6a8, toneMapped: false }),
    );
    sign.position.set(0, box.max.y + 0.12, (box.min.z + box.max.z) / 2);
    g.add(sign);
  }
  // the traffic brightens these when the car brakes
  g.userData.rearMat = rearMat;
  // and the corners of the flanks, where a car's indicators sit: measured off the same box as the
  // lenses so the lamps cannot drift off a model the traffic code does not know.
  g.userData.sideLamps = { x: halfW - 0.05, y: lampY, zf: box.min.z + 0.34, zr: box.max.z - 0.34 };
  return g;
}

// A delivery scooter, built from boxes like the bus: deck, front shield, seat, two wheels and a rider
// leaning on the bars with a lit box on the back. Cheap, and it gives the lanes something smaller and
// quicker than another car.
// a bicycle: the block had wheels on scooters and cars, but nobody riding a bike. Thin tubes vanish at
// play distance in this art style, so the frame is 7 cm stock and the wheels are a torus with a 10 cm
// tube: chunky, but it reads as a bike at 4 m instead of as a wire.
export function makeBicycle(color = 0x9c4a3a) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.9 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x7c848c, roughness: 0.45, metalness: 0.5 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xb07d55, roughness: 0.8 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x35455a, roughness: 0.9 });

  const wheels = [];
  const wGeo = new THREE.TorusGeometry(0.33, 0.055, 6, 16);
  const hGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.06, 8);
  for (const wz of [-0.52, 0.52]) {
    const w = new THREE.Mesh(wGeo, dark);
    w.rotation.y = Math.PI / 2;
    w.position.set(0, 0.33, wz);
    g.add(w);
    const h = new THREE.Mesh(hGeo, hubMat);
    h.rotation.z = Math.PI / 2;
    h.position.set(0, 0.33, wz);
    g.add(h);
    wheels.push(w);
  }
  // frame: top tube, down tube, seat tube and fork, all 7 cm stock
  const tube = (len, x, y, z, rx, ry = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, len), paint);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.rotation.y = ry;
    g.add(m);
    return m;
  };
  tube(0.86, 0, 0.76, 0.02, 0.06);          // top tube
  tube(0.8, 0, 0.52, -0.02, -0.55);          // down tube
  tube(0.5, 0, 0.6, 0.28, 0.35);             // seat tube
  tube(0.62, 0, 0.68, -0.44, -0.22);         // fork
  const bars = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.055, 0.055), dark);
  bars.position.set(0, 0.98, -0.5);
  g.add(bars);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.26), dark);
  seat.position.set(0, 0.92, 0.3);
  g.add(seat);
  // the rider, leaning over the bars
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.24), cloth);
  torso.position.set(0, 1.22, -0.06);
  torso.rotation.x = 0.42;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), skin);
  head.position.set(0, 1.5, -0.24);
  g.add(head);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.5), cloth);
    arm.position.set(sx * 0.16, 1.16, -0.34);
    arm.rotation.x = -0.72;
    g.add(arm);
  }
  // legs pedal: thigh and shin are separate so the knee can open and close
  const legs = [];
  for (const sx of [-1, 1]) {
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.13), dark);
    thigh.position.set(sx * 0.11, 0.86, 0.12);
    g.add(thigh);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.32, 0.11), dark);
    shin.position.set(sx * 0.11, 0.56, 0.06);
    g.add(shin);
    legs.push({ thigh, shin, sx, base: { tz: 0.12, sz: 0.06 } });
  }
  g.userData.wheels = wheels;
  g.userData.legs = legs;
  g.userData.bike = true;
  return g;
}

export function makeScooter(color = 0x2f6f8a) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.25 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.9 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xb07d55, roughness: 0.8 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x2a3a4a, roughness: 0.9 });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.15, 1.06), paint);
  deck.position.set(0, 0.54, 0.05);
  g.add(deck);
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.56, 0.15), paint);
  shield.position.set(0, 0.78, -0.5);
  shield.rotation.x = -0.18;
  g.add(shield);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.5), dark);
  seat.position.set(0, 0.7, 0.32);
  g.add(seat);
  const bars = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.06), dark);
  bars.position.set(0, 0.98, -0.54);
  g.add(bars);
  // slim wheels with a bright hub so they read as wheels and not black discs
  const hub = new THREE.MeshStandardMaterial({ color: 0x7c848c, roughness: 0.45, metalness: 0.5 });
  const wGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.1, 14);
  const hGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.12, 10);
  for (const wz of [-0.52, 0.52]) {
    const w = new THREE.Mesh(wGeo, dark);
    w.rotation.z = Math.PI / 2;
    w.position.set(0, 0.21, wz);
    g.add(w);
    const h = new THREE.Mesh(hGeo, hub);
    h.rotation.z = Math.PI / 2;
    h.position.set(0, 0.21, wz);
    g.add(h);
  }
  // a small headlight, kept dim so it never blooms on the dark road
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.04),
    new THREE.MeshBasicMaterial({ color: 0xffe6b0, toneMapped: false }));
  lamp.position.set(0, 0.9, -0.6);
  g.add(lamp);
  // the rider
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.56, 0.27), cloth);
  torso.position.set(0, 1.05, 0.1);
  torso.rotation.x = 0.24;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), skin);
  head.position.set(0, 1.42, 0.0);
  g.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.148, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), dark);
  helmet.position.set(0, 1.44, 0.0);
  g.add(helmet);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.095, 0.56), cloth);
    arm.position.set(sx * 0.19, 1.08, -0.26);
    arm.rotation.x = -0.5;
    g.add(arm);
    // thigh along the seat, shin down to the deck: two pieces so the rider reads as sitting
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.14, 0.42), dark);
    thigh.position.set(sx * 0.13, 0.72, 0.02);
    thigh.rotation.x = -0.05;
    g.add(thigh);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.13), dark);
    shin.position.set(sx * 0.13, 0.5, 0.2);
    shin.rotation.x = 0.3;
    g.add(shin);
  }
  // the delivery box on the back, with its own little tail light
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.34, 0.34), new THREE.MeshStandardMaterial({ color: 0xc4a06a, roughness: 0.85 }));
  box.position.set(0, 0.88, 0.62);
  g.add(box);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.04), new THREE.MeshBasicMaterial({ color: 0xff3b28, toneMapped: false }));
  tail.position.set(0, 0.76, 0.86);
  g.add(tail);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.isScooter = true;
  g.userData.rearMat = tail.material;
  return g;
}

// A city bus, built from boxes: a long low-poly body with a lit window band, a destination sign and
// six wheels. Cheaper than a downloaded model and it keeps the same flat-shaded look as the street.
export function makeBus(color = 0xb9b3a4) {
  const g = new THREE.Group();
  const W = 2.45;
  const L = 9.6;
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.18 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x8f3a34, roughness: 0.6, metalness: 0.2 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x2a2e35, roughness: 0.85 });
  // the windows carry their own warm light, so the bus reads as a lit room going past at dusk. The band
  // was a flat dark blue with no light in it and the bus read as a sealed grey slab from behind; it now
  // carries a drawn interior: warm light inside, mullions between the panes, and the heads and shoulders
  // of five passengers sitting along it. One 1024 x 96 canvas, drawn once, no texture per window.
  const winCanvas = document.createElement('canvas');
  winCanvas.width = 1024;
  winCanvas.height = 96;
  {
    const c = winCanvas.getContext('2d');
    const grad = c.createLinearGradient(0, 0, 0, 96);
    grad.addColorStop(0, '#3a2c1c');
    grad.addColorStop(0.35, '#8a6a3e');
    grad.addColorStop(0.62, '#b08a52');
    grad.addColorStop(1, '#2a2016');
    c.fillStyle = grad;
    c.fillRect(0, 0, 1024, 96);
    // the aisle lights: a thin bright line along the top of the glass
    c.fillStyle = 'rgba(255, 226, 170, 0.55)';
    c.fillRect(0, 6, 1024, 4);
    // passengers: a head and a shoulder line, dark against the lit cabin, at uneven spacing
    const seats = [60, 148, 262, 330, 470, 540, 664, 730, 860, 930];
    for (let i = 0; i < seats.length; i++) {
      const x = seats[i];
      const headY = i % 3 === 0 ? 40 : 46;
      c.fillStyle = '#14120f';
      c.beginPath();
      c.arc(x, headY, 13, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(x - 22, 96);
      c.quadraticCurveTo(x, headY + 16, x + 22, 96);
      c.closePath();
      c.fill();
      // a shoulder that catches the cabin light, so the silhouette is not a black blob
      c.fillStyle = 'rgba(190, 160, 110, 0.18)';
      c.beginPath();
      c.moveTo(x - 22, 96);
      c.quadraticCurveTo(x - 6, headY + 20, x - 2, 96);
      c.closePath();
      c.fill();
    }
    // mullions between the panes
    c.fillStyle = '#0e1216';
    for (let x = 0; x <= 1024; x += 128) c.fillRect(x - 3, 0, 6, 96);
    // a soft reflection raking across the glass
    c.strokeStyle = 'rgba(210, 225, 240, 0.10)';
    c.lineWidth = 12;
    c.beginPath();
    c.moveTo(180, 96);
    c.lineTo(300, 0);
    c.moveTo(700, 96);
    c.lineTo(820, 0);
    c.stroke();
  }
  const winTex = new THREE.CanvasTexture(winCanvas);
  winTex.colorSpace = THREE.SRGBColorSpace;
  winTex.anisotropy = 4;
  const glassMat = new THREE.MeshStandardMaterial({
    map: winTex, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 0.48,
    roughness: 0.35, metalness: 0.1, envMapIntensity: 0.2,
  });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.95 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(W, 2.0, L), bodyMat);
  body.position.y = 1.45;
  g.add(body);
  // window band down both sides, kept inside the body so it never rides over the roof
  const band = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.78, L - 0.9), glassMat);
  band.position.y = 2.02;
  g.add(band);
  // the windscreen gets its own darker glass: the side band reflects the sky and turned into a
  // cream panel across the front of the bus
  const frontGlass = new THREE.MeshStandardMaterial({ color: 0x141d24, roughness: 0.55, metalness: 0.0, emissive: 0x18242c, emissiveIntensity: 0.35, envMapIntensity: 0.15 });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(W - 0.16, 1.02, 0.06), trimMat);
  frame.position.set(0, 2.0, -L / 2 - 0.02);
  g.add(frame);
  const windscreen = new THREE.Mesh(new THREE.BoxGeometry(W - 0.34, 0.88, 0.05), frontGlass);
  windscreen.position.set(0, 2.0, -L / 2 - 0.05);
  g.add(windscreen);
  // the driver, a dark head and shoulders behind the glass: a bus with nobody at the wheel at night
  // reads as a runaway prop
  const driverMat = new THREE.MeshBasicMaterial({ color: 0x0d0f11, toneMapped: false });
  const driverHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), driverMat);
  driverHead.position.set(-0.52, 2.06, -L / 2 - 0.075);
  g.add(driverHead);
  const driverBody = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.03), driverMat);
  driverBody.position.set(-0.52, 1.74, -L / 2 - 0.075);
  g.add(driverBody);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.24, 0.18), trimMat);
  bumper.position.set(0, 0.62, -L / 2 - 0.04);
  g.add(bumper);
  // a red waistline and a dark skirt, the two lines that make a box read as a bus
  // both bands run a touch past the body at each end: coplanar faces with the body front z-fought into
  // a comb of orange lines across the nose
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(W + 0.03, 0.22, L + 0.04), stripeMat);
  stripe.position.y = 1.24;
  g.add(stripe);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(W + 0.03, 0.34, L + 0.04), trimMat);
  skirt.position.y = 0.72;
  g.add(skirt);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.16, L - 0.2), bodyMat);
  roof.position.y = 2.53;
  g.add(roof);
  // destination sign over the windscreen
  const signBox = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.26, 0.06), trimMat);
  signBox.position.set(0, 2.6, -L / 2 - 0.03);
  g.add(signBox);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.14, 0.03), new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false }));
  sign.position.set(0, 2.6, -L / 2 - 0.07);
  g.add(sign);
  // lamps
  const lampY = 0.95;
  const busRearMat = new THREE.MeshBasicMaterial({ color: 0xff3b28, toneMapped: false });
  const busBezelMat = new THREE.MeshStandardMaterial({ color: 0x1d2126, roughness: 0.75, metalness: 0.25 });
  for (const sx of [-1, 1]) {
    const bf = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.26, 0.05), busBezelMat);
    bf.position.set(sx * (W / 2 - 0.3), lampY, -L / 2 - 0.02);
    g.add(bf);
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.06), new THREE.MeshBasicMaterial({ color: 0xfff0cc, toneMapped: false }));
    f.position.set(sx * (W / 2 - 0.3), lampY, -L / 2 - 0.05);
    g.add(f);
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.05), busBezelMat);
    br.position.set(sx * (W / 2 - 0.28), lampY, L / 2 + 0.02);
    g.add(br);
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.06), busRearMat);
    r.position.set(sx * (W / 2 - 0.28), lampY, L / 2 + 0.05);
    g.add(r);
  }
  // the back of the bus is what the player sees most of, because the bus pulls away ahead of him. It was
  // a plain cream slab. A lit rear window with two heads in it and a route panel over it, both drawn on
  // one small canvas, so the bus reads from behind as a bus with people in it.
  {
    const back = document.createElement('canvas');
    back.width = 256;
    back.height = 128;
    const c = back.getContext('2d');
    const grad = c.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#3a2c1c');
    grad.addColorStop(0.4, '#96744a');
    grad.addColorStop(0.7, '#b8925a');
    grad.addColorStop(1, '#2a2016');
    c.fillStyle = grad;
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = 'rgba(255, 226, 170, 0.5)';
    c.fillRect(0, 10, 256, 5);
    for (const [x, hy] of [[74, 58], [176, 64]]) {
      c.fillStyle = '#14120f';
      c.beginPath();
      c.arc(x, hy, 15, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(x - 26, 128);
      c.quadraticCurveTo(x, hy + 18, x + 26, 128);
      c.closePath();
      c.fill();
    }
    c.fillStyle = '#0e1216';
    c.fillRect(122, 0, 8, 128);
    const backTex = new THREE.CanvasTexture(back);
    backTex.colorSpace = THREE.SRGBColorSpace;
    const backGlass = new THREE.MeshStandardMaterial({
      map: backTex, emissive: 0xffffff, emissiveMap: backTex, emissiveIntensity: 0.6,
      roughness: 0.4, metalness: 0.1, envMapIntensity: 0.15,
    });
    const rearWin = new THREE.Mesh(new THREE.BoxGeometry(W - 0.5, 0.74, 0.06), backGlass);
    rearWin.position.set(0, 2.0, L / 2 + 0.035);
    g.add(rearWin);
    // the route panel over it, warm and unlit-textured so it stays readable at night
    const panel = document.createElement('canvas');
    panel.width = 128;
    panel.height = 32;
    const pc = panel.getContext('2d');
    pc.fillStyle = '#161a1e';
    pc.fillRect(0, 0, 128, 32);
    pc.fillStyle = '#ffcf87';
    pc.fillRect(6, 7, 26, 18);
    pc.fillStyle = '#161a1e';
    pc.font = 'bold 15px sans-serif';
    pc.fillText('12', 11, 22);
    pc.fillStyle = '#ffcf87';
    pc.font = 'bold 12px sans-serif';
    pc.fillText('MARKET', 40, 21);
    const panelTex = new THREE.CanvasTexture(panel);
    panelTex.colorSpace = THREE.SRGBColorSpace;
    const panelMat = new THREE.MeshStandardMaterial({
      map: panelTex, emissive: 0xffffff, emissiveMap: panelTex, emissiveIntensity: 0.5, roughness: 0.6,
    });
    const routePanel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.05), panelMat);
    routePanel.position.set(0, 2.56, L / 2 + 0.04);
    g.add(routePanel);
  }

  // six wheels: front, middle and back axles
  const wGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.3, 12);
  for (const wz of [-L / 2 + 1.5, 0.4, L / 2 - 1.5]) {
    for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(wGeo, wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(sx * (W / 2 - 0.12), 0.46, wz);
      g.add(w);
    }
  }
  // the passenger door on the pavement side: two leaves that slide apart at the stop, over a dim warm
  // recess, so the opening reads at night instead of the bus looking sealed
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x212a31, roughness: 0.5, metalness: 0.1, emissive: 0x1a232a, emissiveIntensity: 0.25 });
  const recess = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.84, 1.24), new THREE.MeshBasicMaterial({ color: 0x8a6338, toneMapped: false }));
  recess.position.set(W / 2 + 0.02, 1.32, -1.88);
  g.add(recess);
  const doorLeaves = [];
  for (const s of [-1, 1]) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.8, 0.62), doorMat);
    leaf.position.set(W / 2 + 0.06, 1.3, -1.88 + s * 0.31);
    g.add(leaf);
    doorLeaves.push(leaf);
  }
  g.userData.doorLeaves = doorLeaves;
  g.userData.doorBaseZ = doorLeaves.map((l) => l.position.z);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.isBus = true;
  g.userData.rearMat = busRearMat;
  return g;
}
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


// the headlight pool: a warm ellipse that fades out to nothing, drawn once into a canvas and shared by
// every car on the street.
let _poolMat = null;
function headPoolMaterial() {
  if (_poolMat) return _poolMat;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g2 = c.getContext('2d');
  const grad = g2.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,238,205,0.85)');
  grad.addColorStop(0.45, 'rgba(255,226,175,0.34)');
  grad.addColorStop(1, 'rgba(255,214,150,0)');
  g2.fillStyle = grad;
  g2.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _poolMat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false,
  });
  return _poolMat;
}

export function makeFleetCar(models, index, color, opts = {}) {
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
  // a lens on its own is a bare pale slab: at a metre it filled the frame as a blank white panel
  // (that was the white rectangle at the bus stop). Each lens now sits in a dark housing that is a
  // little wider and deeper than the glass, so up close it reads as a lamp in a bezel.
  const bezelMat = new THREE.MeshStandardMaterial({ color: 0x1d2126, roughness: 0.75, metalness: 0.25 });
  const fGeo = new THREE.BoxGeometry(0.26, 0.11, 0.06);
  const rGeo = new THREE.BoxGeometry(0.22, 0.09, 0.06);
  const bfGeo = new THREE.BoxGeometry(0.38, 0.2, 0.05);
  const brGeo = new THREE.BoxGeometry(0.34, 0.18, 0.05);
  for (const sx of [-1, 1]) {
    const bf = new THREE.Mesh(bfGeo, bezelMat);
    bf.position.set(sx * (halfW - 0.26), lampY, box.min.z + 0.035);
    g.add(bf);
    const f = new THREE.Mesh(fGeo, frontMat);
    f.position.set(sx * (halfW - 0.26), lampY, box.min.z + 0.005);
    g.add(f);
    // a dark bar across the glass: a lens with one element in it still read as a blank slab up close
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.022, 0.02), bezelMat);
    bar.position.set(sx * (halfW - 0.26), lampY, box.min.z - 0.012);
    g.add(bar);
    const br = new THREE.Mesh(brGeo, bezelMat);
    br.position.set(sx * (halfW - 0.24), lampY, box.max.z - 0.035);
    g.add(br);
    const r = new THREE.Mesh(rGeo, rearMat);
    r.position.set(sx * (halfW - 0.24), lampY, box.max.z - 0.005);
    g.add(r);
  }
  // the light the headlights actually throw. A lens on its own is two bright dots sliding along a dark
  // road; a soft warm pool on the asphalt ahead of the car is what makes it read as looking down the
  // street. One shared texture and one shared material, one plane per car, additive so it never darkens
  // anything it crosses.
  if (opts.pool !== false) {
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 8.0), headPoolMaterial());
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.022 - box.min.y, box.min.z - 3.2);
    pool.renderOrder = 2;
    pool.matrixAutoUpdate = true;
    g.add(pool);
  }
  // a taxi reads as a taxi from the roof sign, not from the paint alone
  if (opts.taxi) {
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.22, 0.34),
      new THREE.MeshBasicMaterial({ color: 0xffe6a8, toneMapped: false }),
    );
    sign.position.set(0, box.max.y + 0.12, (box.min.z + box.max.z) / 2);
    g.add(sign);
  }
  // the traffic brightens these when the car brakes
  g.userData.rearMat = rearMat;
  return g;
}

// A delivery scooter, built from boxes like the bus: deck, front shield, seat, two wheels and a rider
// leaning on the bars with a lit box on the back. Cheap, and it gives the lanes something smaller and
// quicker than another car.
// a bicycle: the block had wheels on scooters and cars, but nobody riding a bike. Thin tubes vanish at
// play distance in this art style, so the frame is 7 cm stock and the wheels are a torus with a 10 cm
// tube: chunky, but it reads as a bike at 4 m instead of as a wire.
export function makeBicycle(color = 0x9c4a3a) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.9 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x7c848c, roughness: 0.45, metalness: 0.5 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xb07d55, roughness: 0.8 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x35455a, roughness: 0.9 });

  const wheels = [];
  const wGeo = new THREE.TorusGeometry(0.33, 0.055, 6, 16);
  const hGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.06, 8);
  for (const wz of [-0.52, 0.52]) {
    const w = new THREE.Mesh(wGeo, dark);
    w.rotation.y = Math.PI / 2;
    w.position.set(0, 0.33, wz);
    g.add(w);
    const h = new THREE.Mesh(hGeo, hubMat);
    h.rotation.z = Math.PI / 2;
    h.position.set(0, 0.33, wz);
    g.add(h);
    wheels.push(w);
  }
  // frame: top tube, down tube, seat tube and fork, all 7 cm stock
  const tube = (len, x, y, z, rx, ry = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, len), paint);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.rotation.y = ry;
    g.add(m);
    return m;
  };
  tube(0.86, 0, 0.76, 0.02, 0.06);          // top tube
  tube(0.8, 0, 0.52, -0.02, -0.55);          // down tube
  tube(0.5, 0, 0.6, 0.28, 0.35);             // seat tube
  tube(0.62, 0, 0.68, -0.44, -0.22);         // fork
  const bars = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.055, 0.055), dark);
  bars.position.set(0, 0.98, -0.5);
  g.add(bars);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.26), dark);
  seat.position.set(0, 0.92, 0.3);
  g.add(seat);
  // the rider, leaning over the bars
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.24), cloth);
  torso.position.set(0, 1.22, -0.06);
  torso.rotation.x = 0.42;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), skin);
  head.position.set(0, 1.5, -0.24);
  g.add(head);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.5), cloth);
    arm.position.set(sx * 0.16, 1.16, -0.34);
    arm.rotation.x = -0.72;
    g.add(arm);
  }
  // legs pedal: thigh and shin are separate so the knee can open and close
  const legs = [];
  for (const sx of [-1, 1]) {
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.13), dark);
    thigh.position.set(sx * 0.11, 0.86, 0.12);
    g.add(thigh);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.32, 0.11), dark);
    shin.position.set(sx * 0.11, 0.56, 0.06);
    g.add(shin);
    legs.push({ thigh, shin, sx, base: { tz: 0.12, sz: 0.06 } });
  }
  g.userData.wheels = wheels;
  g.userData.legs = legs;
  g.userData.bike = true;
  return g;
}

export function makeScooter(color = 0x2f6f8a) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.25 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.9 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xb07d55, roughness: 0.8 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x2a3a4a, roughness: 0.9 });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.15, 1.06), paint);
  deck.position.set(0, 0.54, 0.05);
  g.add(deck);
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.56, 0.15), paint);
  shield.position.set(0, 0.78, -0.5);
  shield.rotation.x = -0.18;
  g.add(shield);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.5), dark);
  seat.position.set(0, 0.7, 0.32);
  g.add(seat);
  const bars = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.06), dark);
  bars.position.set(0, 0.98, -0.54);
  g.add(bars);
  // slim wheels with a bright hub so they read as wheels and not black discs
  const hub = new THREE.MeshStandardMaterial({ color: 0x7c848c, roughness: 0.45, metalness: 0.5 });
  const wGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.1, 14);
  const hGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.12, 10);
  for (const wz of [-0.52, 0.52]) {
    const w = new THREE.Mesh(wGeo, dark);
    w.rotation.z = Math.PI / 2;
    w.position.set(0, 0.21, wz);
    g.add(w);
    const h = new THREE.Mesh(hGeo, hub);
    h.rotation.z = Math.PI / 2;
    h.position.set(0, 0.21, wz);
    g.add(h);
  }
  // a small headlight, kept dim so it never blooms on the dark road
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.04),
    new THREE.MeshBasicMaterial({ color: 0xffe6b0, toneMapped: false }));
  lamp.position.set(0, 0.9, -0.6);
  g.add(lamp);
  // the rider
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.56, 0.27), cloth);
  torso.position.set(0, 1.05, 0.1);
  torso.rotation.x = 0.24;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), skin);
  head.position.set(0, 1.42, 0.0);
  g.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.148, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), dark);
  helmet.position.set(0, 1.44, 0.0);
  g.add(helmet);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.095, 0.56), cloth);
    arm.position.set(sx * 0.19, 1.08, -0.26);
    arm.rotation.x = -0.5;
    g.add(arm);
    // thigh along the seat, shin down to the deck: two pieces so the rider reads as sitting
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.14, 0.42), dark);
    thigh.position.set(sx * 0.13, 0.72, 0.02);
    thigh.rotation.x = -0.05;
    g.add(thigh);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.13), dark);
    shin.position.set(sx * 0.13, 0.5, 0.2);
    shin.rotation.x = 0.3;
    g.add(shin);
  }
  // the delivery box on the back, with its own little tail light
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.34, 0.34), new THREE.MeshStandardMaterial({ color: 0xc4a06a, roughness: 0.85 }));
  box.position.set(0, 0.88, 0.62);
  g.add(box);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.04), new THREE.MeshBasicMaterial({ color: 0xff3b28, toneMapped: false }));
  tail.position.set(0, 0.76, 0.86);
  g.add(tail);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.isScooter = true;
  g.userData.rearMat = tail.material;
  return g;
}

// A city bus, built from boxes: a long low-poly body with a lit window band, a destination sign and
// six wheels. Cheaper than a downloaded model and it keeps the same flat-shaded look as the street.
export function makeBus(color = 0xb9b3a4) {
  const g = new THREE.Group();
  const W = 2.45;
  const L = 9.6;
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.18 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x8f3a34, roughness: 0.6, metalness: 0.2 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x2a2e35, roughness: 0.85 });
  // the windows carry their own warm light, so the bus reads as a lit room going past at dusk. The band
  // was a flat dark blue with no light in it and the bus read as a sealed grey slab from behind; it now
  // carries a drawn interior: warm light inside, mullions between the panes, and the heads and shoulders
  // of five passengers sitting along it. One 1024 x 96 canvas, drawn once, no texture per window.
  const winCanvas = document.createElement('canvas');
  winCanvas.width = 1024;
  winCanvas.height = 96;
  {
    const c = winCanvas.getContext('2d');
    const grad = c.createLinearGradient(0, 0, 0, 96);
    grad.addColorStop(0, '#3a2c1c');
    grad.addColorStop(0.35, '#8a6a3e');
    grad.addColorStop(0.62, '#b08a52');
    grad.addColorStop(1, '#2a2016');
    c.fillStyle = grad;
    c.fillRect(0, 0, 1024, 96);
    // the aisle lights: a thin bright line along the top of the glass
    c.fillStyle = 'rgba(255, 226, 170, 0.55)';
    c.fillRect(0, 6, 1024, 4);
    // passengers: a head and a shoulder line, dark against the lit cabin, at uneven spacing
    const seats = [60, 148, 262, 330, 470, 540, 664, 730, 860, 930];
    for (let i = 0; i < seats.length; i++) {
      const x = seats[i];
      const headY = i % 3 === 0 ? 40 : 46;
      c.fillStyle = '#14120f';
      c.beginPath();
      c.arc(x, headY, 13, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(x - 22, 96);
      c.quadraticCurveTo(x, headY + 16, x + 22, 96);
      c.closePath();
      c.fill();
      // a shoulder that catches the cabin light, so the silhouette is not a black blob
      c.fillStyle = 'rgba(190, 160, 110, 0.18)';
      c.beginPath();
      c.moveTo(x - 22, 96);
      c.quadraticCurveTo(x - 6, headY + 20, x - 2, 96);
      c.closePath();
      c.fill();
    }
    // mullions between the panes
    c.fillStyle = '#0e1216';
    for (let x = 0; x <= 1024; x += 128) c.fillRect(x - 3, 0, 6, 96);
    // a soft reflection raking across the glass
    c.strokeStyle = 'rgba(210, 225, 240, 0.10)';
    c.lineWidth = 12;
    c.beginPath();
    c.moveTo(180, 96);
    c.lineTo(300, 0);
    c.moveTo(700, 96);
    c.lineTo(820, 0);
    c.stroke();
  }
  const winTex = new THREE.CanvasTexture(winCanvas);
  winTex.colorSpace = THREE.SRGBColorSpace;
  winTex.anisotropy = 4;
  const glassMat = new THREE.MeshStandardMaterial({
    map: winTex, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 0.48,
    roughness: 0.35, metalness: 0.1, envMapIntensity: 0.2,
  });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.95 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(W, 2.0, L), bodyMat);
  body.position.y = 1.45;
  g.add(body);
  // window band down both sides, kept inside the body so it never rides over the roof
  const band = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.78, L - 0.9), glassMat);
  band.position.y = 2.02;
  g.add(band);
  // the windscreen gets its own darker glass: the side band reflects the sky and turned into a
  // cream panel across the front of the bus
  const frontGlass = new THREE.MeshStandardMaterial({ color: 0x141d24, roughness: 0.55, metalness: 0.0, emissive: 0x18242c, emissiveIntensity: 0.35, envMapIntensity: 0.15 });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(W - 0.16, 1.02, 0.06), trimMat);
  frame.position.set(0, 2.0, -L / 2 - 0.02);
  g.add(frame);
  const windscreen = new THREE.Mesh(new THREE.BoxGeometry(W - 0.34, 0.88, 0.05), frontGlass);
  windscreen.position.set(0, 2.0, -L / 2 - 0.05);
  g.add(windscreen);
  // the driver, a dark head and shoulders behind the glass: a bus with nobody at the wheel at night
  // reads as a runaway prop
  const driverMat = new THREE.MeshBasicMaterial({ color: 0x0d0f11, toneMapped: false });
  const driverHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), driverMat);
  driverHead.position.set(-0.52, 2.06, -L / 2 - 0.075);
  g.add(driverHead);
  const driverBody = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.03), driverMat);
  driverBody.position.set(-0.52, 1.74, -L / 2 - 0.075);
  g.add(driverBody);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.24, 0.18), trimMat);
  bumper.position.set(0, 0.62, -L / 2 - 0.04);
  g.add(bumper);
  // a red waistline and a dark skirt, the two lines that make a box read as a bus
  // both bands run a touch past the body at each end: coplanar faces with the body front z-fought into
  // a comb of orange lines across the nose
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(W + 0.03, 0.22, L + 0.04), stripeMat);
  stripe.position.y = 1.24;
  g.add(stripe);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(W + 0.03, 0.34, L + 0.04), trimMat);
  skirt.position.y = 0.72;
  g.add(skirt);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.16, L - 0.2), bodyMat);
  roof.position.y = 2.53;
  g.add(roof);
  // destination sign over the windscreen
  const signBox = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.26, 0.06), trimMat);
  signBox.position.set(0, 2.6, -L / 2 - 0.03);
  g.add(signBox);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.14, 0.03), new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false }));
  sign.position.set(0, 2.6, -L / 2 - 0.07);
  g.add(sign);
  // lamps
  const lampY = 0.95;
  const busRearMat = new THREE.MeshBasicMaterial({ color: 0xff3b28, toneMapped: false });
  const busBezelMat = new THREE.MeshStandardMaterial({ color: 0x1d2126, roughness: 0.75, metalness: 0.25 });
  for (const sx of [-1, 1]) {
    const bf = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.26, 0.05), busBezelMat);
    bf.position.set(sx * (W / 2 - 0.3), lampY, -L / 2 - 0.02);
    g.add(bf);
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.06), new THREE.MeshBasicMaterial({ color: 0xfff0cc, toneMapped: false }));
    f.position.set(sx * (W / 2 - 0.3), lampY, -L / 2 - 0.05);
    g.add(f);
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.05), busBezelMat);
    br.position.set(sx * (W / 2 - 0.28), lampY, L / 2 + 0.02);
    g.add(br);
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.06), busRearMat);
    r.position.set(sx * (W / 2 - 0.28), lampY, L / 2 + 0.05);
    g.add(r);
  }
  // the back of the bus is what the player sees most of, because the bus pulls away ahead of him. It was
  // a plain cream slab. A lit rear window with two heads in it and a route panel over it, both drawn on
  // one small canvas, so the bus reads from behind as a bus with people in it.
  {
    const back = document.createElement('canvas');
    back.width = 256;
    back.height = 128;
    const c = back.getContext('2d');
    const grad = c.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#3a2c1c');
    grad.addColorStop(0.4, '#96744a');
    grad.addColorStop(0.7, '#b8925a');
    grad.addColorStop(1, '#2a2016');
    c.fillStyle = grad;
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = 'rgba(255, 226, 170, 0.5)';
    c.fillRect(0, 10, 256, 5);
    for (const [x, hy] of [[74, 58], [176, 64]]) {
      c.fillStyle = '#14120f';
      c.beginPath();
      c.arc(x, hy, 15, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(x - 26, 128);
      c.quadraticCurveTo(x, hy + 18, x + 26, 128);
      c.closePath();
      c.fill();
    }
    c.fillStyle = '#0e1216';
    c.fillRect(122, 0, 8, 128);
    const backTex = new THREE.CanvasTexture(back);
    backTex.colorSpace = THREE.SRGBColorSpace;
    const backGlass = new THREE.MeshStandardMaterial({
      map: backTex, emissive: 0xffffff, emissiveMap: backTex, emissiveIntensity: 0.6,
      roughness: 0.4, metalness: 0.1, envMapIntensity: 0.15,
    });
    const rearWin = new THREE.Mesh(new THREE.BoxGeometry(W - 0.5, 0.74, 0.06), backGlass);
    rearWin.position.set(0, 2.0, L / 2 + 0.035);
    g.add(rearWin);
    // the route panel over it, warm and unlit-textured so it stays readable at night
    const panel = document.createElement('canvas');
    panel.width = 128;
    panel.height = 32;
    const pc = panel.getContext('2d');
    pc.fillStyle = '#161a1e';
    pc.fillRect(0, 0, 128, 32);
    pc.fillStyle = '#ffcf87';
    pc.fillRect(6, 7, 26, 18);
    pc.fillStyle = '#161a1e';
    pc.font = 'bold 15px sans-serif';
    pc.fillText('12', 11, 22);
    pc.fillStyle = '#ffcf87';
    pc.font = 'bold 12px sans-serif';
    pc.fillText('MARKET', 40, 21);
    const panelTex = new THREE.CanvasTexture(panel);
    panelTex.colorSpace = THREE.SRGBColorSpace;
    const panelMat = new THREE.MeshStandardMaterial({
      map: panelTex, emissive: 0xffffff, emissiveMap: panelTex, emissiveIntensity: 0.5, roughness: 0.6,
    });
    const routePanel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.05), panelMat);
    routePanel.position.set(0, 2.56, L / 2 + 0.04);
    g.add(routePanel);
  }

  // six wheels: front, middle and back axles
  const wGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.3, 12);
  for (const wz of [-L / 2 + 1.5, 0.4, L / 2 - 1.5]) {
    for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(wGeo, wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(sx * (W / 2 - 0.12), 0.46, wz);
      g.add(w);
    }
  }
  // the passenger door on the pavement side: two leaves that slide apart at the stop, over a dim warm
  // recess, so the opening reads at night instead of the bus looking sealed
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x212a31, roughness: 0.5, metalness: 0.1, emissive: 0x1a232a, emissiveIntensity: 0.25 });
  const recess = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.84, 1.24), new THREE.MeshBasicMaterial({ color: 0x8a6338, toneMapped: false }));
  recess.position.set(W / 2 + 0.02, 1.32, -1.88);
  g.add(recess);
  const doorLeaves = [];
  for (const s of [-1, 1]) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.8, 0.62), doorMat);
    leaf.position.set(W / 2 + 0.06, 1.3, -1.88 + s * 0.31);
    g.add(leaf);
    doorLeaves.push(leaf);
  }
  g.userData.doorLeaves = doorLeaves;
  g.userData.doorBaseZ = doorLeaves.map((l) => l.position.z);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.isBus = true;
  g.userData.rearMat = busRearMat;
  return g;
}
