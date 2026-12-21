// The street: dusk sky, wet asphalt, buildings with lit windows, lamps, props.
import * as THREE from 'three';
import {
  mergeGeoms, mergeByMaterial, clamp, damp, mulberry32,
  makeAsphalt, makeConcrete, makeGlow, makeFacade, PALETTES, makeShopSign, SHOP_NAME_LIST,
} from './util.js';
import { buildShop } from './shop.js';

const SUN_DIR = new THREE.Vector3(0.42, 0.16, -0.9).normalize();

export function buildWorld(scene, { mobile = false } = {}) {
  const rng = mulberry32(20261212);
  const colliders = [];
  const root = new THREE.Group();
  scene.add(root);

  // ---------------- sky ----------------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSun: { value: SUN_DIR.clone() },
      uTop: { value: new THREE.Color('#050a1a') },
      uMid: { value: new THREE.Color('#1a2a4e') },
      uHorizon: { value: new THREE.Color('#c4623a') },
      uCool: { value: new THREE.Color('#2b3a63') },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      uniform vec3 uSun, uTop, uMid, uHorizon, uCool;
      float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.25, 1.0);
        vec2 sunH = normalize(uSun.xz);
        float towardSun = clamp(dot(normalize(d.xz + 1e-5), sunH) * 0.5 + 0.5, 0.0, 1.0);
        vec3 horizon = mix(uCool, uHorizon, pow(towardSun, 2.2));
        vec3 col = mix(horizon, uMid, smoothstep(0.0, 0.30, h));
        col = mix(col, uTop, smoothstep(0.22, 0.85, h));
        float sunAmt = pow(max(dot(d, uSun), 0.0), 6.0);
        col += vec3(1.0, 0.52, 0.22) * sunAmt * 0.55;
        float disc = smoothstep(0.9975, 0.9995, dot(d, uSun));
        col += vec3(1.0, 0.86, 0.62) * disc * 1.15;
        float stars = step(0.9992, hash(floor(d * 420.0))) * smoothstep(0.10, 0.45, d.y);
        col += vec3(0.85, 0.9, 1.0) * stars * 0.55;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  // a moon over the end of the street, with a soft halo: the sky was a clean gradient and the wide
  // shots had nothing to look at above the buildings. Fixed position, no rng.
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(30, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xf8f2e0, toneMapped: false, fog: false }),
  );
  // High over the rooftops on the sunset side of the street, so it sits above the orange horizon glow
  // with the dark upper sky behind it. Down at the end of the street it was in the narrowest part of the
  // frame and vanished; the halo is a soft sprite now, because a bigger sphere read as a grey coin with
  // a hard edge.
  moon.position.set(12, 430, 24);
  moon.frustumCulled = false;
  root.add(moon);
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 128;
  haloCanvas.height = 128;
  const hctx = haloCanvas.getContext('2d');
  const grad = hctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,244,214,0.55)');
  grad.addColorStop(0.35, 'rgba(255,236,196,0.16)');
  grad.addColorStop(1, 'rgba(255,236,196,0)');
  hctx.fillStyle = grad;
  hctx.fillRect(0, 0, 128, 128);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(haloCanvas), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  }));
  halo.scale.set(240, 240, 1);
  halo.position.copy(moon.position);
  halo.frustumCulled = false;
  root.add(halo);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 20), skyMat);
  sky.frustumCulled = false;
  root.add(sky);

  scene.fog = new THREE.Fog(new THREE.Color('#2a3350'), 55, 320);

  // Environment map from the sky itself, so metal and glass have something to reflect.
  // Built once here for the first frame, then rebuilt from the finished sky (refreshEnv). If the sky
  // shader has not compiled yet when the map is captured, the map comes back white and the whole
  // street washes out - which is what the burnt screenshots were.
  function buildEnv() {
    const pmrem = new THREE.PMREMGenerator(rendererForPMREM());
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), skyMat.clone()));
    // no pmrem.dispose() here: it frees the render target the returned texture lives in
    return pmrem.fromScene(envScene, 0.02).texture;
  }
  let envTex = buildEnv();
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;
  function refreshEnv() {
    const next = buildEnv();
    const prev = envTex;
    envTex = next;
    scene.environment = next;
    if (prev) prev.dispose();
    return true;
  }

  // ---------------- lights ----------------
  const hemi = new THREE.HemisphereLight(0x7494cc, 0x2e2a26, 0.8);
  root.add(hemi);

  // cool fill from the camera side so the backs of the car and the player read at dusk
  const fill = new THREE.DirectionalLight(0xa8c0e8, 0.45);
  fill.position.set(-0.4, 0.55, 1);
  root.add(fill);

  const sun = new THREE.DirectionalLight(0xffb078, 2.6);
  sun.position.copy(SUN_DIR).multiplyScalar(120);
  sun.castShadow = true;
  const shadowSize = 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 260;
  sun.shadow.camera.left = -34;
  sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 34;
  sun.shadow.camera.bottom = -34;
  sun.shadow.bias = -0.0009;
  sun.shadow.normalBias = 0.025;
  sun.shadow.autoUpdate = true;
  sun.shadow.needsUpdate = true;
  root.add(sun);
  root.add(sun.target);

  // ---------------- ground, road, sidewalks ----------------
  const asphalt = makeAsphalt();
  const concrete = makeConcrete();

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  root.add(ground);

  const ROAD_HALF = 6.5;
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphalt, roughness: 0.52, metalness: 0.14, envMapIntensity: 0.8, color: 0xc9cdd6,
  });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2, 360), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.receiveShadow = true;
  root.add(road);

  // side street to the right at z = -52
  const sideRoad = new THREE.Mesh(new THREE.PlaneGeometry(40, 12), roadMat.clone());
  sideRoad.material.map = asphalt.clone();
  sideRoad.material.map.repeat.set(6, 2);
  sideRoad.rotation.x = -Math.PI / 2;
  sideRoad.position.set(ROAD_HALF + 20, 0.001, -52);
  sideRoad.receiveShadow = true;
  root.add(sideRoad);

  const walkMat = new THREE.MeshStandardMaterial({
    map: concrete, roughness: 0.9, metalness: 0.03, color: 0x9aa0a8, envMapIntensity: 0.35,
  });
  const walkParts = [];
  for (const side of [-1, 1]) {
    const geo = new THREE.BoxGeometry(5.2, 0.18, 360);
    const m = new THREE.Matrix4().makeTranslation(side * (ROAD_HALF + 2.6), 0.09, 0);
    walkParts.push({ geo, matrix: m });
    // curb lip
    const curb = new THREE.BoxGeometry(0.32, 0.24, 360);
    walkParts.push({ geo: curb, matrix: new THREE.Matrix4().makeTranslation(side * (ROAD_HALF + 0.16), 0.12, 0) });
  }
  const walks = new THREE.Mesh(mergeGeoms(walkParts), walkMat);
  walks.receiveShadow = true;
  root.add(walks);

  // geometric paving joints on the sidewalks (crisp at any distance, unlike a stretched texture)
  const jointMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.95, metalness: 0.02 });
  const jointParts = [];
  const jGeo = new THREE.BoxGeometry(5.0, 0.02, 0.08);
  for (const side of [-1, 1]) {
    for (let z = -178; z < 178; z += 2.2) {
      jointParts.push({ geo: jGeo, matrix: new THREE.Matrix4().makeTranslation(side * (ROAD_HALF + 2.6), 0.19, z) });
    }
    jointParts.push({
      geo: new THREE.BoxGeometry(0.08, 0.02, 356),
      matrix: new THREE.Matrix4().makeTranslation(side * (ROAD_HALF + 2.6), 0.19, 0),
    });
  }
  const joints = new THREE.Mesh(mergeGeoms(jointParts), jointMat);
  joints.receiveShadow = true;
  root.add(joints);

  // lane markings
  const paintMat = new THREE.MeshStandardMaterial({ color: 0xd9dde4, roughness: 0.7, metalness: 0, emissive: 0x2a2b2c, emissiveIntensity: 0.5 });
  const dashParts = [];
  const dashGeo = new THREE.BoxGeometry(0.14, 0.012, 2.6);
  for (let z = -170; z < 170; z += 7) {
    dashParts.push({ geo: dashGeo, matrix: new THREE.Matrix4().makeTranslation(0, 0.012, z) });
  }
  // crosswalks: at the junction, and at the two places the crowd actually crosses the road
  const stripeGeo = new THREE.BoxGeometry(0.55, 0.012, 5.4);
  for (const crossZ of [-44, 16, 44]) {
    for (let i = 0; i < 9; i++) {
      dashParts.push({ geo: stripeGeo, matrix: new THREE.Matrix4().makeTranslation(-4.6 + i * 1.15, 0.012, crossZ) });
    }
  }
  // Lane arrows. The bottom third of the frame was bare asphalt: the dashes are a hairline and the
  // crossings sit at fixed z, so between them the road had nothing on it at all. Painted arrows in
  // the lanes give the eye something at 8-30 m, and they are the one road marking that catches a
  // lamp or a headlight the way paint does.
  {
    const head = new THREE.Shape();
    head.moveTo(-0.62, 0);
    head.lineTo(0.62, 0);
    head.lineTo(0, 1.15);
    head.closePath();
    const headGeo = new THREE.ShapeGeometry(head);
    headGeo.rotateX(-Math.PI / 2);
    const shaftGeo = new THREE.BoxGeometry(0.42, 0.012, 2.7);
    // Placed by eye at the play camera (z 44 looking down the lane): the first two sit in the 6-16 m band
    // that was pure asphalt, the rest carry the lane to the junction.
    for (const [ax, az, dir] of [[2.7, 40, -1], [2.7, 32, -1], [2.7, 22, -1], [2.7, 10, -1], [2.7, -12, -1], [-2.7, 36, 1], [-2.7, 14, 1], [-2.7, -20, 1]]) {
      const m4 = new THREE.Matrix4();
      if (dir < 0) {
        m4.makeTranslation(ax, 0.014, az);
      } else {
        m4.makeRotationY(Math.PI).premultiply(new THREE.Matrix4().makeTranslation(ax, 0.014, az));
      }
      const h = headGeo.clone();
      h.applyMatrix4(m4);
      dashParts.push({ geo: h });
      const sh = shaftGeo.clone();
      sh.applyMatrix4(new THREE.Matrix4().makeTranslation(ax, 0.013, az + (dir < 0 ? 1.35 : -1.35)));
      dashParts.push({ geo: sh });
    }
  }
  const paint = new THREE.Mesh(mergeGeoms(dashParts), paintMat);
  root.add(paint);

  // A painted 30 in the near lane. Arrows alone still left the bottom of the frame with nothing to read;
  // a speed marking is the one road paint a driver's eye picks up without being told to look for it.
  {
    const nc = document.createElement('canvas');
    nc.width = 256;
    nc.height = 256;
    const nx = nc.getContext('2d');
    nx.clearRect(0, 0, 256, 256);
    // grey, not white: road paint sits a shade below the lane lines, and a clean white numeral read as a
    // sticker on the asphalt. The erosion is a fixed little pseudo-random pass (own seed, so the street
    // is the same every load) that punches blotches out of the glyphs.
    nx.fillStyle = 'rgba(196,200,206,0.95)';
    nx.font = 'bold 210px Arial, Helvetica, sans-serif';
    nx.textAlign = 'center';
    nx.textBaseline = 'middle';
    nx.fillText('30', 128, 138);
    let seed = 0x2f6b;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    nx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 90; i++) {
      const rx = rnd() * 256, ry = rnd() * 256;
      const rr = 3 + rnd() * 13;
      nx.beginPath();
      nx.arc(rx, ry, rr, 0, Math.PI * 2);
      nx.globalAlpha = 0.35 + rnd() * 0.55;
      nx.fill();
    }
    // and a pass that nibbles the edges, so no stroke keeps a clean contour
    for (let i = 0; i < 160; i++) {
      const rx = rnd() * 256, ry = rnd() * 256;
      nx.beginPath();
      nx.arc(rx, ry, 1 + rnd() * 3.2, 0, Math.PI * 2);
      nx.globalAlpha = 0.5 + rnd() * 0.5;
      nx.fill();
    }
    nx.globalAlpha = 1;
    nx.globalCompositeOperation = 'source-over';
    const numTex = new THREE.CanvasTexture(nc);
    numTex.needsUpdate = true;
    const numGeo = new THREE.PlaneGeometry(1.75, 1.75);
    numGeo.rotateX(-Math.PI / 2);
    const numMat = new THREE.MeshBasicMaterial({ map: numTex, transparent: true, depthWrite: false, opacity: 0.72 });
    const num = new THREE.Mesh(numGeo, numMat);
    num.position.set(2.7, 0.016, 35.4);
    num.renderOrder = 2;
    root.add(num);
  }

  // ---------------- the crossing has been driven over ----------------
  // A zebra of pure white with sharp edges is the one thing in the foreground that reads as generated.
  // Every crossing gets tyre tracks down it and blotches of worn paint, drawn once into a canvas and laid
  // over the stripes as one transparent quad per crossing. The blotches come from their own little
  // generator, not the street's, so the layout of the street does not move.
  const wearCanvas = document.createElement('canvas');
  wearCanvas.width = 128;
  wearCanvas.height = 128;
  {
    const wctx = wearCanvas.getContext('2d');
    let ws = 20261220;
    const wrnd = () => { ws = (ws * 1103515245 + 12345) & 0x7fffffff; return ws / 0x7fffffff; };
    // tyre tracks: four soft bands down the crossing, where the wheels actually run
    for (const tu of [0.22, 0.38, 0.62, 0.78]) {
      const g = wctx.createLinearGradient((tu - 0.06) * 128, 0, (tu + 0.06) * 128, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.62)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      wctx.fillStyle = g;
      wctx.fillRect((tu - 0.06) * 128, 0, 0.12 * 128, 128);
    }
    // worn paint: blotches and scuffs, denser towards the middle of the lane
    for (let i = 0; i < 70; i++) {
      const cx = wrnd() * 128;
      const cy = wrnd() * 128;
      const rx = 3 + wrnd() * 13;
      const ry = 2 + wrnd() * 9;
      const a = 0.10 + wrnd() * 0.3;
      wctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
      wctx.beginPath();
      wctx.ellipse(cx, cy, rx, ry, wrnd() * Math.PI, 0, Math.PI * 2);
      wctx.fill();
    }
  }
  const wearTex = new THREE.CanvasTexture(wearCanvas);
  wearTex.needsUpdate = true;
  const crossWear = new THREE.Group();
  crossWear.name = 'crossWear';
  {
    const wearMat = new THREE.MeshBasicMaterial({
      map: wearTex, color: 0x0e1014, transparent: true, opacity: 0.72,
      depthWrite: false, toneMapped: false,
    });
    for (const crossZ of [-44, 16, 44]) {
      const q = new THREE.PlaneGeometry(9.9, 5.6);
      q.rotateX(-Math.PI / 2);
      q.translate(0, 0.026, crossZ);
      const m = new THREE.Mesh(q, wearMat);
      m.renderOrder = 1;
      crossWear.add(m);
    }
    root.add(crossWear);
    window.__crossWear = () => ({ n: crossWear.children.length, show: crossWear.visible });
    window.__crossWearShow = (v) => { crossWear.visible = !!v; return crossWear.visible; };
  }

  // road patches, manhole covers and a gutter line along the curb
  const patchMat = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.62, metalness: 0.1 });
  const patchParts = [];
  for (let i = 0; i < 26; i++) {
    const pw = 0.7 + rng() * 2.2;
    const pl = 0.9 + rng() * 3.6;
    patchParts.push({
      geo: new THREE.BoxGeometry(pw, 0.014, pl),
      matrix: new THREE.Matrix4().makeTranslation((rng() - 0.5) * ROAD_HALF * 1.7, 0.008, -170 + rng() * 340),
    });
  }
  const patch = new THREE.Mesh(mergeGeoms(patchParts), patchMat);
  patch.receiveShadow = true;
  root.add(patch);

  const coverMat = new THREE.MeshStandardMaterial({ color: 0x2c3037, roughness: 0.45, metalness: 0.6 });
  const coverParts = [];
  for (let z = -150; z < 160; z += 42) {
    const disc = new THREE.CylinderGeometry(0.42, 0.42, 0.03, 16);
    coverParts.push({ geo: disc, matrix: new THREE.Matrix4().makeTranslation((z % 84 === 0 ? -1 : 1) * (1.6 + (z % 3)), 0.02, z) });
  }
  const covers = new THREE.Mesh(mergeGeoms(coverParts), coverMat);
  covers.receiveShadow = true;
  root.add(covers);

  const gutterMat = new THREE.MeshStandardMaterial({ color: 0x171a1f, roughness: 0.7, metalness: 0.08 });
  const gutterParts = [];
  for (const side of [-1, 1]) {
    gutterParts.push({
      geo: new THREE.BoxGeometry(0.5, 0.016, 360),
      matrix: new THREE.Matrix4().makeTranslation(side * (ROAD_HALF - 0.28), 0.009, 0),
    });
  }
  root.add(new THREE.Mesh(mergeGeoms(gutterParts), gutterMat));

  // ---------------- junction props: traffic lights and signs ----------------
  const tlPoleParts = [];
  const tlHeadParts = [];
  const tlLitParts = [];
  const signPoleParts = [];
  const signPlateParts = [];
  for (const side of [-1, 1]) {
    const px = side * (ROAD_HALF + 1.0);
    const tz = 18;
    tlPoleParts.push({ geo: new THREE.CylinderGeometry(0.09, 0.13, 4.6, 8), matrix: new THREE.Matrix4().makeTranslation(px, 2.3, tz) });
    tlHeadParts.push({ geo: new THREE.BoxGeometry(0.44, 1.16, 0.36), matrix: new THREE.Matrix4().makeTranslation(px, 4.9, tz) });
    // one lit lens per side: red on the near side, green across the junction
    const litColor = side < 0 ? 0xff3a22 : 0x46ff8a;
    const litY = 4.9 + (side < 0 ? 0.34 : -0.34);
    tlLitParts.push({ geo: new THREE.SphereGeometry(0.135, 12, 10), matrix: new THREE.Matrix4().makeTranslation(px, litY, tz + 0.2), color: litColor });
  }
  const tlMetal = new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.5, metalness: 0.75 });
  root.add(new THREE.Mesh(mergeGeoms(tlPoleParts), tlMetal));
  root.add(new THREE.Mesh(mergeGeoms(tlHeadParts), new THREE.MeshStandardMaterial({ color: 0x101319, roughness: 0.7, metalness: 0.3 })));
  for (const part of tlLitParts) {
    const lens = new THREE.Mesh(part.geo, new THREE.MeshStandardMaterial({
      color: part.color, emissive: part.color, emissiveIntensity: 3.4, roughness: 0.35, metalness: 0,
    }));
    lens.applyMatrix4(part.matrix);
    root.add(lens);
  }

  for (const [x, z, color] of [[-1, 30, 0x1f6fd0], [1, 24, 0xd8b528], [-1, 6, 0xcf2f3a], [1, -6, 0x2f9e63]]) {
    const px = x * (ROAD_HALF + 1.6);
    signPoleParts.push({ geo: new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), matrix: new THREE.Matrix4().makeTranslation(px, 1.3, z) });
    signPlateParts.push({ geo: new THREE.BoxGeometry(0.06, 0.62, 0.9), matrix: new THREE.Matrix4().makeTranslation(px, 2.5, z), color });
  }
  root.add(new THREE.Mesh(mergeGeoms(signPoleParts), tlMetal));
  for (const part of signPlateParts) {
    const plate = new THREE.Mesh(part.geo, new THREE.MeshStandardMaterial({
      color: part.color, roughness: 0.45, metalness: 0.1, emissive: part.color, emissiveIntensity: 0.35,
    }));
    plate.castShadow = true;
    plate.applyMatrix4(part.matrix);
    root.add(plate);
  }

  // ---------------- buildings ----------------
  const awningParts = [[], [], []];
  const acParts = [];
  const escapeParts = [];
  // balconies over the shopfronts, and the washing that hangs on some of them
  const balconyParts = [];
  const lineParts = [];
  const clothParts = [[], [], []];
  // the window behind each balcony, lit from inside: a balcony with nothing behind it is a shelf
  const balWinParts = [[], []];
  // display windows for the shops you cannot walk into, merged into a handful of meshes at the end
  const winParts = { dark: [], frame: [], goodsA: [], goodsB: [], goodsC: [], goodsD: [], lit: [], glass: [] };
  // one of these signs is going to fail like a tired neon tube, so they are kept by z
  const signMeshes = [];
  // the signs also get a reflection on the wet road: a night street is read as much from what the
  // asphalt throws back as from the signs themselves, and nothing on this road reflected anything
  const signAccents = [];
  const AW_COLORS = [0xb23a3a, 0x2f6f5e, 0x8a5a1e];
  const variants = PALETTES.map((p, i) => makeFacade(900 + i * 37, p));
  const buildingGroup = new THREE.Group();
  root.add(buildingGroup);

  const shopTex = makeShopfront();
  const shops = [];
  // Walk-in shop slots: fixed places on the pavement, matched by building centre. Adding, moving or
  // removing a shop never re-rolls the street, because the building grid is generated from its own
  // sequence and the shop decision below draws nothing from it.
  const SHOP_SLOTS = [
    { side: -1, z: 16.5, name: 'BARBER' },
    { side: 1, z: 28.0, name: 'ARCADE' },
    { side: -1, z: -17.3, name: 'DELI' },
    { side: -1, z: 1, name: 'WASH' },
  ];
  const shopTaken = new Set();
  // The two buildings that were already shops keep skipping the facade-decoration draws they always
  // skipped, so the layout stays exactly the one that shipped this morning.
  const AC_SKIP = [[-1, 16.5], [1, 28.0]];
  const acSkip = (side, zc) => AC_SKIP.some(([s, z]) => s === side && Math.abs(zc - z) < 0.5);
  let bi = 0;
  for (const side of [-1, 1]) {
    let z = -172;
    while (z < 172) {
      const w = 9 + rng() * 13;
      const d = 13 + rng() * 9;
      const h = 11 + Math.pow(rng(), 1.7) * 42;
      const zc = z + w / 2;
      // leave a gap for the side street
      if (side === 1 && zc > -62 && zc < -42) { z += w + 2; continue; }

      const x = side * (ROAD_HALF + 5.2 + d / 2);
      const variant = variants[bi % variants.length];
      const map = variant.map.clone();
      const emis = variant.emissive.clone();
      const rx = Math.max(1, Math.round(w / 10));
      const ry = Math.max(1, Math.round(h / 21));
      map.repeat.set(rx, ry); map.needsUpdate = true;
      emis.repeat.set(rx, ry); emis.needsUpdate = true;

      // Two of the buildings on the opening stretch are walk-in shops: a doorway in the street wall and a
      // real room behind it. The building above the shop is the normal facade, lifted to clear the room.
      const faceX = x - side * (d / 2 + 0.16);
      let isShop = false;
      let shopSlot = null;
      for (const slot of SHOP_SLOTS) {
        if (isShop || slot.side !== side || shopTaken.has(slot)) continue;
        if (Math.abs(zc - slot.z) < 4.6) { isShop = true; shopSlot = slot; shopTaken.add(slot); }
      }

      const mat = new THREE.MeshStandardMaterial({
        map, emissiveMap: emis, emissive: 0xffffff, emissiveIntensity: 1.0,
        roughness: 0.92, metalness: 0.02, envMapIntensity: 0.3,
      });
      // facade decoration draws happen for every building except the two original shop buildings,
      // whether or not the building becomes a shop: the street's random sequence never depends on
      // shop placement, so the grid cannot move when a shop is added
      const acs = [];
      if (!acSkip(side, zc) && Math.abs(zc) < 120) {
        for (let a = 0; a < 2; a++) {
          if (rng() < 0.45) continue;
          acs.push({ y: 5.4 + rng() * 5.5, z: zc + (rng() - 0.5) * Math.max(1, w - 3) });
        }
      }

      const bodyH = isShop ? Math.max(2, h - 3.7) : h;
      const b = new THREE.Mesh(new THREE.BoxGeometry(d, bodyH, w), mat);
      b.position.set(x, isShop ? 3.7 + bodyH / 2 : bodyH / 2, zc);
      b.receiveShadow = true;
      buildingGroup.add(b);

      if (isShop) {
        const shopName = shopSlot.name;
        const tintHex = [0xffc08a, 0xa8d8ff, 0xff9db0, 0xffe0a0][bi % 4];
        const shop = buildShop({
          side, zc, width: w, depth: d, height: h, faceX,
          signTex: makeShopSign(shopName, '#' + new THREE.Color(tintHex).getHexString(), 0),
          tint: tintHex, name: shopName,
        });
        buildingGroup.add(shop.group);
        for (const c of shop.colliders) colliders.push(c);
        shops.push(shop);
      }

      // shopfront band on the street face (walk-in shops build their own front instead)
      if (!isShop && Math.abs(zc) < 120) {
        const tints = [0xffc08a, 0xa8d8ff, 0xff9db0, 0xffe0a0, 0xa8ffcf, 0xffd0f0];
        const shopMat = new THREE.MeshStandardMaterial({
          map: shopTex.map.clone(), emissiveMap: shopTex.emissive.clone(),
          emissive: new THREE.Color(tints[bi % tints.length]),
          emissiveIntensity: 0.82, roughness: 0.6, metalness: 0.05, transparent: false,
        });
        shopMat.map.repeat.set(Math.max(1, Math.round(w / 8)), 1);
        shopMat.emissiveMap.repeat.set(Math.max(1, Math.round(w / 8)), 1);
        shopMat.map.needsUpdate = true;
        shopMat.emissiveMap.needsUpdate = true;
        const shop = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.9, w - 1.2), shopMat);
        shop.position.set(x - side * (d / 2 + 0.16), 1.95, zc);
        buildingGroup.add(shop);

        // awning over the shopfront, plus AC boxes on the facade above it
        const faceX = x - side * (d / 2 + 0.16);
        // signs get their own bright accents instead of the muted wall tint, so the row of shops reads
        // as a row of different businesses at night
        const SIGN_ACCENTS = ['#ffcf8a', '#7cf0a8', '#4fc3ff', '#ff5f7e', '#ffd166', '#c79bff'];
        const signTex = makeShopSign(SHOP_NAME_LIST[bi % SHOP_NAME_LIST.length], SIGN_ACCENTS[bi % SIGN_ACCENTS.length]);
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(Math.min(w - 2.6, 6.2), 0.78),
          new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, side: THREE.FrontSide }),
        );
        sign.position.set(faceX - side * 0.09, 4.18, zc);
        sign.name = 'shopSign';
        sign.rotation.y = -side * Math.PI / 2;
        buildingGroup.add(sign);
        signMeshes.push({ mesh: sign, z: zc, side });
        if (Math.abs(zc) < 74) signAccents.push({ z: zc, side, hex: SIGN_ACCENTS[bi % SIGN_ACCENTS.length] });
        // A blade sign hanging out over the pavement, every other building on the walkable stretch. A street
        // reads as a street when you can see a business name side-on as you walk down it, not only when you
        // are facing the frontage; the fascia signs all sit flat on the wall. Fixed to the building index and
        // its width, so nothing here draws from the street's random sequence.
        if (bi % 2 === 0 && Math.abs(zc) < 70) {
          const bw = Math.min(1.15, Math.max(0.78, w * 0.24));
          const board = new THREE.Group();
          board.name = 'bladeSign';
          for (const f of [-1, 1]) {
            const face = new THREE.Mesh(
              new THREE.PlaneGeometry(bw, 0.62),
              new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, side: THREE.FrontSide }),
            );
            face.position.z = f * 0.033;
            if (f < 0) face.rotation.y = Math.PI;
            board.add(face);
          }
          const rim = new THREE.Mesh(
            new THREE.BoxGeometry(bw + 0.08, 0.7, 0.06),
            new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.75, metalness: 0.1 }),
          );
          board.add(rim);
          const arm = new THREE.Mesh(
            new THREE.BoxGeometry(0.34, 0.05, 0.05),
            new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.8 }),
          );
          arm.position.set(side * 0.2, 0.31, 0);
          board.add(arm);
          board.position.set(faceX - side * (bw / 2 + 0.14), 3.02, zc + w * 0.3);
          buildingGroup.add(board);
        }
        const awW = Math.min(w - 2.2, 7.5);
        if (awW > 1.6) {
          awningParts[bi % 3].push({
            geo: new THREE.BoxGeometry(1.6, 0.14, awW),
            matrix: new THREE.Matrix4().makeTranslation(faceX - side * 0.7, 3.45, zc),
          });
          awningParts[bi % 3].push({
            geo: new THREE.BoxGeometry(0.08, 0.42, awW),
            matrix: new THREE.Matrix4().makeTranslation(faceX - side * 1.45, 3.24, zc),
          });
        }
        for (const ac of acs) {
          acParts.push({
            geo: new THREE.BoxGeometry(0.5, 0.5, 0.8),
            matrix: new THREE.Matrix4().makeTranslation(faceX - side * 0.3, ac.y, ac.z),
          });
        }
        // Fire escape: an iron landing on each of two floors with a railing, and a run of steps between
        // them. It fills the empty wall above the shopfronts and makes the block read as a city street
        // rather than a flat wall of windows. Placement comes from the building's own index and width,
        // never from rng, so the street layout is untouched.
        if (bi % 2 === 0 && Math.abs(zc) < 62 && h > 16) {
          const escX = faceX - side * 0.5;
          const escZ = zc + (bi % 4 === 0 ? -w * 0.18 : w * 0.16);
          for (let lv = 0; lv < 2; lv++) {
            const ly = 5.6 + lv * 3.4;
            escapeParts.push({ geo: new THREE.BoxGeometry(1.05, 0.09, 3.4), matrix: new THREE.Matrix4().makeTranslation(escX, ly, escZ) });
            for (const s2 of [-1, 1]) {
              escapeParts.push({ geo: new THREE.BoxGeometry(0.08, 0.98, 0.08), matrix: new THREE.Matrix4().makeTranslation(escX - side * 0.47, ly + 0.5, escZ + s2 * 1.62) });
            }
            escapeParts.push({ geo: new THREE.BoxGeometry(0.08, 0.08, 3.4), matrix: new THREE.Matrix4().makeTranslation(escX - side * 0.47, ly + 0.99, escZ) });
            escapeParts.push({ geo: new THREE.BoxGeometry(0.06, 0.06, 3.4), matrix: new THREE.Matrix4().makeTranslation(escX - side * 0.47, ly + 0.54, escZ) });
            if (lv === 0) {
              for (let s3 = 0; s3 < 7; s3++) {
                escapeParts.push({ geo: new THREE.BoxGeometry(0.85, 0.05, 0.42), matrix: new THREE.Matrix4().makeTranslation(escX, ly + 0.42 + s3 * 0.44, escZ + 1.3 - s3 * 0.4) });
              }
              // two stringers under the steps, so the flight rests on something instead of floating
              for (const sx2 of [-0.44, 0.44]) {
                escapeParts.push({
                  geo: new THREE.BoxGeometry(0.06, 0.14, 3.6),
                  matrix: new THREE.Matrix4().makeRotationX(0.833).setPosition(escX + sx2, ly + 1.74, escZ + 0.1),
                });
              }
            }
          }
        }

        // Balconies over the shopfronts: a slab, a railing and, on some of them, washing on a line. The
        // wall above the shops was a lit window grid with nothing in front of it, and at night a balcony
        // is a silhouette you can read from the middle of the road. Placement comes from the building
        // index and its width only, never from rng, so the street layout never moves.
        if (Math.abs(zc) < 58 && h > 13) {
          const bw = Math.min(w * 0.44, 3.4);
          const floors = Math.min(3, Math.floor((h - 5.4) / 3.4));
          for (let fl = 0; fl < floors; fl++) {
            if ((bi + fl) % 4 === 3) continue;
            const ly = 5.4 + fl * 3.4;
            const bz = zc + ((bi % 3) - 1) * w * 0.16;
            const bx = faceX - side * 0.5;
            balconyParts.push({ geo: new THREE.BoxGeometry(1.24, 0.14, bw), matrix: new THREE.Matrix4().makeTranslation(bx, ly, bz) });
            balconyParts.push({ geo: new THREE.BoxGeometry(0.06, 0.06, bw), matrix: new THREE.Matrix4().makeTranslation(bx - side * 0.46, ly + 0.52, bz) });
            for (const s2 of [-1, 1]) {
              balconyParts.push({ geo: new THREE.BoxGeometry(0.9, 0.06, 0.06), matrix: new THREE.Matrix4().makeTranslation(bx - side * 0.24, ly + 0.52, bz + s2 * bw / 2) });
            }
            for (let b2 = 0; b2 < 4; b2++) {
              balconyParts.push({ geo: new THREE.BoxGeometry(0.05, 0.52, 0.05), matrix: new THREE.Matrix4().makeTranslation(bx - side * 0.46, ly + 0.26, bz - bw / 2 + (b2 + 0.5) * bw / 4) });
            }
            // the room behind the balcony, lit or dark. A balcony with a flat wall behind it is a shelf;
            // the light coming out of the opening is what makes the railing read from the road.
            if ((bi + fl) % 5 !== 4) {
              const wgeo = new THREE.PlaneGeometry(Math.min(bw * 0.78, 2.2), 1.9);
              wgeo.rotateY(-side * Math.PI / 2);
              balWinParts[(bi + fl) % 3 === 0 ? 1 : 0].push({
                geo: wgeo,
                matrix: new THREE.Matrix4().makeTranslation(faceX - side * 0.07, ly + 1.06, bz),
              });
            }
            // washing on a line, on the balconies that are lived in
            if ((bi + fl) % 3 === 0) {
              lineParts.push({ geo: new THREE.BoxGeometry(0.03, 0.03, bw * 0.86), matrix: new THREE.Matrix4().makeTranslation(bx - side * 0.44, ly + 1.34, bz) });
              const nCloth = 2 + (bi % 2);
              for (let c2 = 0; c2 < nCloth; c2++) {
                const cz2 = bz - bw * 0.32 + c2 * (bw * 0.64 / Math.max(1, nCloth - 1));
                const cw = 0.3 + ((bi + c2) % 3) * 0.06;
                clothParts[(bi + c2) % 3].push({
                  geo: new THREE.BoxGeometry(0.02, 0.34 + ((bi + c2) % 2) * 0.16, cw),
                  matrix: new THREE.Matrix4().makeTranslation(bx - side * 0.44, ly + 1.16, cz2),
                });
              }
            }
          }
        }

        // A display window: a dark recess with goods on a lit shelf, framed and glazed, so the ground
        // floor reads as a shop with things in it instead of a flat glowing panel. Geometry comes from
        // the building's own width and index, never from rng, so the street layout is untouched.
        const winW = Math.min(w - 3.2, 3.2);
        if (Math.abs(zc) < 62 && winW > 1.6) {
          const bx = faceX - side * 0.3;
          const wy = 1.58;
          winParts.dark.push({
            geo: new THREE.BoxGeometry(0.16, 1.42, winW),
            matrix: new THREE.Matrix4().makeTranslation(bx, wy, zc),
          });
          for (const s2 of [-1, 1]) {
            winParts.frame.push({
              geo: new THREE.BoxGeometry(0.1, 1.6, 0.09),
              matrix: new THREE.Matrix4().makeTranslation(bx - side * 0.24, wy, zc + s2 * (winW / 2 + 0.03)),
            });
          }
          for (const sy of [-1, 1]) {
            winParts.frame.push({
              geo: new THREE.BoxGeometry(0.1, 0.09, winW + 0.14),
              matrix: new THREE.Matrix4().makeTranslation(bx - side * 0.24, wy + sy * 0.75, zc),
            });
          }
          // three goods on the shelf, alternating colour so no two shopfronts are the same row
          for (let g = 0; g < 3; g++) {
            const gz = zc - winW / 2 + winW * (0.22 + g * 0.28);
            // four goods palettes keyed off the building index, so walking down the street no two
            // shopfronts in a row show the same window. Index arithmetic only, no rng: the layout is
            // untouched.
            const pick = (bi + g) % 4;
            const tgt = pick === 0 ? winParts.goodsA : pick === 1 ? winParts.goodsB : pick === 2 ? winParts.goodsC : winParts.goodsD;
            tgt.push({
              geo: new THREE.BoxGeometry(0.2, 0.38, Math.min(0.5, winW / 4.0)),
              matrix: new THREE.Matrix4().makeTranslation(bx - side * 0.14, wy - 0.28, gz),
            });
          }
          winParts.lit.push({
            geo: new THREE.BoxGeometry(0.2, 0.035, winW - 0.18),
            matrix: new THREE.Matrix4().makeTranslation(bx - side * 0.14, wy - 0.12, zc),
          });
          // strip light along the top of the case, so the window glows from the street
          winParts.lit.push({
            geo: new THREE.BoxGeometry(0.16, 0.05, winW - 0.24),
            matrix: new THREE.Matrix4().makeTranslation(bx - side * 0.13, wy + 0.6, zc),
          });
          winParts.glass.push({
            geo: new THREE.BoxGeometry(0.04, 1.42, winW),
            matrix: new THREE.Matrix4().makeTranslation(bx - side * 0.2, wy, zc),
          });
        }
      }

      if (!isShop) {
        colliders.push({
          minX: x - d / 2 - 0.2, maxX: x + d / 2 + 0.2,
          minZ: zc - w / 2 - 0.2, maxZ: zc + w / 2 + 0.2,
        });
      }

      z += w + 0.8 + rng() * 2.4;
      bi++;
    }
  }

  for (let i = 0; i < awningParts.length; i++) {
    if (!awningParts[i].length) continue;
    const m = new THREE.Mesh(mergeGeoms(awningParts[i]), new THREE.MeshStandardMaterial({
      color: AW_COLORS[i], roughness: 0.9, metalness: 0.02,
    }));
    m.castShadow = true;
    m.receiveShadow = true;
    buildingGroup.add(m);
  }
  if (acParts.length) {
    const ac = new THREE.Mesh(mergeGeoms(acParts), new THREE.MeshStandardMaterial({
      color: 0x9aa0a8, roughness: 0.65, metalness: 0.35,
    }));
    ac.castShadow = true;
    buildingGroup.add(ac);
  }
  const balconyGroup = new THREE.Group();
  balconyGroup.name = 'balconies';
  if (balconyParts.length) {
    const bal = new THREE.Mesh(mergeGeoms(balconyParts), new THREE.MeshStandardMaterial({
      color: 0x9aa1aa, roughness: 0.78, metalness: 0.06, emissive: 0x39414b, emissiveIntensity: 1.15,
    }));
    bal.castShadow = true;
    balconyGroup.add(bal);
  }
  if (lineParts.length) {
    balconyGroup.add(new THREE.Mesh(mergeGeoms(lineParts), new THREE.MeshStandardMaterial({ color: 0x24272d, roughness: 0.8 })));
  }
  const BAL_WIN_COLORS = [0xffc98a, 0x9fc4ff];
  for (let wi = 0; wi < balWinParts.length; wi++) {
    if (!balWinParts[wi].length) continue;
    balconyGroup.add(new THREE.Mesh(mergeGeoms(balWinParts[wi]), new THREE.MeshBasicMaterial({
      color: BAL_WIN_COLORS[wi], toneMapped: false,
    })));
  }
  const CLOTH_COLORS = [0xd9dde4, 0x7fa8d8, 0xd08fa0];
  for (let ci = 0; ci < clothParts.length; ci++) {
    if (!clothParts[ci].length) continue;
    balconyGroup.add(new THREE.Mesh(mergeGeoms(clothParts[ci]), new THREE.MeshStandardMaterial({
      color: CLOTH_COLORS[ci], roughness: 0.95, metalness: 0, emissive: 0x1b1e24, emissiveIntensity: 1.0,
    })));
  }
  if (balconyGroup.children.length) {
    buildingGroup.add(balconyGroup);
    window.__balconies = () => ({ parts: balconyParts.length, cloths: clothParts[0].length + clothParts[1].length + clothParts[2].length, show: balconyGroup.visible });
    window.__balconiesShow = (v) => { balconyGroup.visible = !!v; return balconyGroup.visible; };
  }
  if (escapeParts.length) {
    const esc = new THREE.Mesh(mergeGeoms(escapeParts), new THREE.MeshStandardMaterial({ color: 0xa9b0b8, roughness: 0.55, metalness: 0.15, emissive: 0x2b3138, emissiveIntensity: 1.1 }));
    esc.castShadow = true;
    buildingGroup.add(esc);
  }
  // ---------------- the far end of the street ----------------
  // Looking straight down the road, the two rows of buildings ran out and the view ended in a bare band
  // of sky: the block read as a film set with nothing behind it. Two rows of towers past each end close
  // the vista - dark boxes with a sparse window texture, parked where the fog has already taken most of
  // them, so they read as distance and haze rather than as geometry you could walk up to. Fixed list,
  // no rng draws, all merged into one mesh.
  {
    const farCanvas = document.createElement('canvas');
    farCanvas.width = 64;
    farCanvas.height = 128;
    const fctx = farCanvas.getContext('2d');
    fctx.fillStyle = '#0b1120';
    fctx.fillRect(0, 0, 64, 128);
    for (let yy = 0; yy < 16; yy++) {
      for (let xx = 0; xx < 6; xx++) {
        if (((xx * 7 + yy * 11) % 5) >= 2) continue;
        fctx.fillStyle = (yy % 3 === 0) ? '#ffd9a0' : '#cfe0ff';
        fctx.globalAlpha = 0.5 + ((xx + yy) % 3) * 0.16;
        fctx.fillRect(xx * 10 + 3, yy * 8 + 2, 5, 4);
      }
    }
    fctx.globalAlpha = 1;
    const farTex = new THREE.CanvasTexture(farCanvas);
    farTex.wrapS = THREE.RepeatWrapping;
    farTex.wrapT = THREE.RepeatWrapping;
    const farParts = [];
    const ends = [
      [-218, [[-64, 22, 52], [-38, 18, 74], [-12, 26, 44], [16, 20, 66], [44, 24, 56], [70, 18, 38]]],
      [218, [[-70, 20, 46], [-44, 24, 62], [-16, 18, 78], [12, 22, 50], [40, 26, 68], [66, 18, 42]]],
    ];
    for (const [ez, list] of ends) {
      for (const [x, w, h] of list) {
        farParts.push({ geo: new THREE.BoxGeometry(w, h, 18), matrix: new THREE.Matrix4().makeTranslation(x, h / 2 - 2, ez) });
      }
    }
    const far = new THREE.Mesh(mergeGeoms(farParts), new THREE.MeshStandardMaterial({
      map: farTex, color: 0x27324a, emissive: 0xffffff, emissiveMap: farTex, emissiveIntensity: 0.35,
      roughness: 1, metalness: 0,
    }));
    far.name = 'farSkyline';
    root.add(far);
  }
  // ---------------- overhead cables across the street ----------------
  // The sky over the road was empty between the rooftops, so every wide shot toward the sunset ended
  // in a clean gradient. A handful of sagging cables strung from the east wall to the west wall fill
  // that band as silhouettes. Fixed z list and fixed attach heights, no rng draws, all merged into
  // one mesh: the street layout and the building sequence are untouched.
  {
    const faceX = ROAD_HALF + 5.2;
    const spans = [-150, -122, -96, -70, -30, -8, 14, 38, 60, 86, 112, 140];
    const cableParts = [];
    for (let i = 0; i < spans.length; i++) {
      const z = spans[i];
      const yA = 9.3 + ((i * 3) % 4) * 0.7;
      const yB = 9.3 + ((i * 5 + 2) % 4) * 0.7;
      const sag = 1.0 + ((i * 7) % 5) * 0.22;
      // three wires per span, the way a real street hangs them: a group of parallel lines reads at
      // play distance where a single 5 cm tube disappears into the sky
      for (let k = 0; k < 3; k++) {
        const dy = k * 0.34;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(faceX, yA + dy, z + k * 0.18),
          new THREE.Vector3(0, (yA + yB) / 2 - sag + dy, z + ((i % 3) - 1) * 0.5 + k * 0.18),
          new THREE.Vector3(-faceX, yB + dy, z + k * 0.18),
        ]);
        cableParts.push({ geo: new THREE.TubeGeometry(curve, 10, 0.075, 5, false) });
      }
    }
    const cables = new THREE.Mesh(mergeGeoms(cableParts), new THREE.MeshStandardMaterial({
      color: 0x14161a, roughness: 0.92, metalness: 0.05,
    }));
    cables.castShadow = false;
    cables.receiveShadow = false;
    buildingGroup.add(cables);
    if (typeof window !== 'undefined') window.__cables = cables;
  }

  // Bunting: every market street in this city hangs flags across the road for one occasion or another,
  // and this one had bare sky between the cables. Three strings on a fixed z list with fixed colours (no
  // rng draws), each a sagging cord with sixteen triangular flags, merged by colour so the whole lot
  // costs four draw calls. A small emissive term keeps the cloth readable after dusk.
  {
    const spans = [44, 30, 2, -24];
    const faceX = ROAD_HALF + 5.2;
    const cordParts = [];
    const flagParts = [[], [], []];
    const cols = [0xc0392b, 0xe8b04a, 0x2f7d7a];
    for (let i = 0; i < spans.length; i++) {
      const z = spans[i];
      const yA = 7.9 + (i % 2) * 0.35;
      const yB = 7.7 + ((i + 1) % 2) * 0.3;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(faceX, yA, z),
        new THREE.Vector3(0, (yA + yB) / 2 - 0.85, z),
        new THREE.Vector3(-faceX, yB, z),
      ]);
      cordParts.push({ geo: new THREE.TubeGeometry(curve, 12, 0.03, 4, false) });
      const N = 16;
      for (let k = 1; k < N; k++) {
        const p = curve.getPoint(k / N);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute([-0.2, 0, 0, 0.2, 0, 0, 0, -0.46, 0], 3));
        g.setIndex([0, 1, 2]);
        g.computeVertexNormals();
        flagParts[(i + k) % 3].push({ geo: g, matrix: new THREE.Matrix4().makeTranslation(p.x, p.y - 0.02, p.z) });
      }
    }
    const cord = new THREE.Mesh(mergeGeoms(cordParts), new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.9 }));
    cord.castShadow = false;
    buildingGroup.add(cord);
    const flagMeshes = [];
    for (let c = 0; c < 3; c++) {
      if (!flagParts[c].length) continue;
      const m = new THREE.Mesh(mergeGeoms(flagParts[c]), new THREE.MeshStandardMaterial({
        color: cols[c], roughness: 0.85, side: THREE.DoubleSide, emissive: cols[c], emissiveIntensity: 0.24,
      }));
      m.castShadow = false;
      buildingGroup.add(m);
      flagMeshes.push(m);
    }
    if (typeof window !== 'undefined') {
      window.__bunting = () => ({ n: flagMeshes.length * 15, show: flagMeshes.length ? flagMeshes[0].visible : false });
      window.__buntingShow = (v) => { for (const m of flagMeshes) m.visible = !!v; cord.visible = !!v; return flagMeshes.length ? flagMeshes[0].visible : false; };
    }
  }

  // the display windows: one mesh per material, so six shopfronts cost six draw calls, not sixty
  if (winParts.dark.length) {
    const add = (parts, mat, shadow) => {
      if (!parts.length) return;
      const m = new THREE.Mesh(mergeGeoms(parts), mat);
      m.castShadow = !!shadow;
      buildingGroup.add(m);
    };
    add(winParts.dark, new THREE.MeshStandardMaterial({ color: 0x3a2e22, roughness: 0.9, metalness: 0.0, emissive: 0x1a120a, emissiveIntensity: 0.7 }));
    add(winParts.frame, new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.85, metalness: 0.05 }), true);
    add(winParts.goodsA, new THREE.MeshStandardMaterial({ color: 0xe8b64a, roughness: 0.75, metalness: 0.05, emissive: 0x6a4a12, emissiveIntensity: 1.0 }));
    add(winParts.goodsB, new THREE.MeshStandardMaterial({ color: 0xcfd8e0, roughness: 0.7, metalness: 0.05, emissive: 0x4a5a66, emissiveIntensity: 1.0 }));
    add(winParts.goodsC, new THREE.MeshStandardMaterial({ color: 0xc4573f, roughness: 0.78, metalness: 0.05, emissive: 0x5a1f12, emissiveIntensity: 1.0 }));
    add(winParts.goodsD, new THREE.MeshStandardMaterial({ color: 0x6fae63, roughness: 0.8, metalness: 0.05, emissive: 0x1e4a1c, emissiveIntensity: 1.0 }));
    add(winParts.lit, new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false }));
    add(winParts.glass, new THREE.MeshStandardMaterial({
      color: 0xbfd8e8, transparent: true, opacity: 0.2, roughness: 0.2, metalness: 0.1, depthWrite: false,
    }));
  }

  // skyline silhouette so the street does not end in nothing
  const skyParts = [];
  for (let i = 0; i < 90; i++) {
    const w = 10 + rng() * 22;
    const h = 24 + rng() * 70;
    const x = (rng() < 0.5 ? -1 : 1) * (34 + rng() * 130);
    const z = -280 + rng() * 560;
    skyParts.push({ geo: new THREE.BoxGeometry(w, h, w), matrix: new THREE.Matrix4().makeTranslation(x, h / 2, z) });
  }
  const skyline = new THREE.Mesh(mergeGeoms(skyParts), new THREE.MeshStandardMaterial({ color: 0x141a27, roughness: 1, metalness: 0, fog: true }));
  root.add(skyline);

  // ---------------- the landmark that closes the street ----------------
  // Looking down the road there was nothing to end on: the buildings run out, the fog takes over and
  // the eye has no target, so the frame reads flat. One tall block across the far end with a big lit
  // sign gives the street a destination. The sign keeps its own colour through the fog (fog: false):
  // a landmark you cannot see from the camera is not a landmark.
  {
    const lm = new THREE.Group();
    lm.name = 'landmark';
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x161d2b, roughness: 0.95, metalness: 0 });
    const tower = new THREE.Mesh(new THREE.BoxGeometry(52, 44, 18), towerMat);
    tower.position.set(0, 22, -168);
    lm.add(tower);
    // two shoulders, so the block reads as a building and not as a wall across the road
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(20, 24, 14), towerMat);
      wing.position.set(sx * 32, 14, -166);
      lm.add(wing);
    }
    const sc = document.createElement('canvas');
    sc.width = 256;
    sc.height = 128;
    const sx2 = sc.getContext('2d');
    sx2.fillStyle = '#150f08';
    sx2.fillRect(0, 0, 256, 128);
    sx2.fillStyle = '#ffcf7a';
    sx2.fillRect(18, 26, 220, 26);
    sx2.fillRect(18, 66, 150, 18);
    sx2.fillRect(182, 66, 56, 18);
    sx2.fillStyle = '#ffe6b8';
    sx2.fillRect(18, 96, 96, 10);
    const stex = new THREE.CanvasTexture(sc);
    stex.colorSpace = THREE.SRGBColorSpace;
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 21),
      new THREE.MeshBasicMaterial({ map: stex, toneMapped: false, fog: false }),
    );
    panel.position.set(0, 34, -158.8);
    lm.add(panel);
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(62, 34),
      new THREE.MeshBasicMaterial({ map: makeGlow(), color: 0xffc27a, transparent: true, opacity: 0.40, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }),
    );
    halo.position.set(0, 34, -158.6);
    lm.add(halo);
    root.add(lm);
    if (typeof window !== 'undefined') window.__landmark = () => ({ n: lm.children.length, show: lm.visible });
  }

  // ---------------- street lamps ----------------
  const lampPoleParts = [];
  const lampHeadParts = [];
  const lampGlowParts = [];
  const poolParts = [];
  const poolHaloParts = [];
  const lamps = [];
  const glowTex = makeGlow();
  for (const side of [-1, 1]) {
    for (let z = -160; z <= 160; z += 26) {
      if (side === 1 && z > -62 && z < -42) continue;
      const px = side * (ROAD_HALF + 4.4);
      const headX = side * (ROAD_HALF + 1.9);
      lampPoleParts.push({ geo: new THREE.CylinderGeometry(0.09, 0.13, 7.6, 8), matrix: new THREE.Matrix4().makeTranslation(px, 3.8, z) });
      lampPoleParts.push({ geo: new THREE.BoxGeometry(Math.abs(headX - px), 0.13, 0.13), matrix: new THREE.Matrix4().makeTranslation((px + headX) / 2, 7.55, z) });
      lampHeadParts.push({ geo: new THREE.BoxGeometry(1.0, 0.2, 0.44), matrix: new THREE.Matrix4().makeTranslation(headX, 7.4, z) });
      lampGlowParts.push({ geo: new THREE.SphereGeometry(0.62, 10, 8), matrix: new THREE.Matrix4().makeTranslation(headX, 7.34, z) });
      const pool = new THREE.CircleGeometry(5.8, 22);
      pool.rotateX(-Math.PI / 2);
      poolParts.push({ geo: pool, matrix: new THREE.Matrix4().makeTranslation(headX * 1.02, 0.215, z) });
      const halo = new THREE.CircleGeometry(9.6, 18);
      halo.rotateX(-Math.PI / 2);
      poolHaloParts.push({ geo: halo, matrix: new THREE.Matrix4().makeTranslation(headX * 1.02, 0.205, z) });
      lamps.push(new THREE.Vector3(headX, 7.2, z));
    }
  }
  // Banners on the lamp posts. The block had lamps, cables and shopfronts, and above head height nothing
  // that said this is a street with businesses on it. A banner hung to face down the street is the one
  // piece of dressing the chase camera looks straight at, so it reads from the opening frame. Fixed list
  // of posts (no rng draws), two cloth colours, and a small emissive term so it still shows at night.
  const bannerParts = [];
  const bracketParts = [];
  {
    const cloth = (base, stripe, ink) => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 320;
      const x = c.getContext('2d');
      x.fillStyle = base;
      x.fillRect(0, 0, 128, 320);
      x.fillStyle = stripe;
      x.fillRect(0, 0, 128, 54);
      x.fillRect(0, 300, 128, 20);
      // lettering bars rather than real text: this is 0.86 m of cloth at 10 m, and bars read as a
      // printed banner where small type turns to mush
      x.fillStyle = ink;
      x.fillRect(22, 92, 84, 26);
      x.fillRect(30, 134, 68, 16);
      x.fillRect(30, 162, 46, 16);
      x.fillStyle = stripe;
      x.beginPath();
      x.arc(64, 232, 34, 0, Math.PI * 2);
      x.fill();
      const t = new THREE.CanvasTexture(c);
      t.anisotropy = 4;
      return t;
    };
    const texA = cloth('#1c3f5e', '#e8b04a', '#f2ede2');
    const texB = cloth('#5c1f2a', '#f0d9a8', '#f6f1e6');
    const matA = new THREE.MeshStandardMaterial({ map: texA, emissive: 0xffffff, emissiveMap: texA, emissiveIntensity: 0.78, roughness: 0.82, side: THREE.DoubleSide });
    const matB = new THREE.MeshStandardMaterial({ map: texB, emissive: 0xffffff, emissiveMap: texB, emissiveIntensity: 0.78, roughness: 0.82, side: THREE.DoubleSide });
    const spots = [[1, 44], [1, 20], [1, -32], [-1, 38], [-1, 6], [-1, -58]];
    const geo = new THREE.PlaneGeometry(1.15, 2.9);
    for (let i = 0; i < spots.length; i++) {
      const [side, z] = spots[i];
      const px = side * (ROAD_HALF + 4.4);
      // the cloth hangs on the road side of the post, facing down the street
      const bx = px - side * 2.0;
      const banner = new THREE.Mesh(geo, i % 2 ? matB : matA);
      banner.position.set(bx, 4.3, z + 0.02);
      banner.rotation.y = Math.PI;
      banner.castShadow = false;
      root.add(banner);
      // a soft halo behind the cloth: at dusk a printed banner on a dark post reads as a coloured slab
      // unless something around it says it is lit from behind
      const halo = new THREE.Mesh(
        new THREE.PlaneGeometry(1.9, 3.9),
        new THREE.MeshBasicMaterial({ map: glowTex, color: i % 2 ? 0xffd9b0 : 0xffeeda, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      );
      halo.position.set(bx - side * 0.02, 4.3, z - 0.06);
      halo.rotation.y = Math.PI;
      halo.renderOrder = 2;
      root.add(halo);
      bannerParts.push(halo);
      // the cloth throws its colour down onto the pavement: a lit banner that leaves the ground under it
      // untouched reads as a sticker on the wall, and this is the cheapest way to say it is a light
      const pool = new THREE.Mesh(
        new THREE.CircleGeometry(3.0, 20),
        new THREE.MeshBasicMaterial({ map: glowTex, color: i % 2 ? 0xffcf9e : 0xffe6c8, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      );
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(bx - side * 0.3, 0.245, z);
      pool.renderOrder = 1;
      root.add(pool);
      bannerParts.push(pool);
      bracketParts.push({ geo: new THREE.BoxGeometry(2.1, 0.06, 0.06), matrix: new THREE.Matrix4().makeTranslation(px - side * 1.02, 5.78, z) });
      bracketParts.push({ geo: new THREE.BoxGeometry(0.9, 0.04, 0.04), matrix: new THREE.Matrix4().makeTranslation(bx, 5.74, z) });
      bannerParts.push(banner);
    }
    const bracket = new THREE.Mesh(mergeGeoms(bracketParts), new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.6, metalness: 0.6 }));
    bracket.castShadow = false;
    root.add(bracket);
  }
  if (typeof window !== 'undefined') {
    window.__banners = () => ({ n: bannerParts.length, show: bannerParts.length ? bannerParts[0].visible : false });
    window.__bannersShow = (v) => { for (const b of bannerParts) b.visible = !!v; return bannerParts.length ? bannerParts[0].visible : false; };
  }

  const poleMesh = new THREE.Mesh(mergeGeoms(lampPoleParts), new THREE.MeshStandardMaterial({ color: 0x24282f, roughness: 0.55, metalness: 0.7 }));
  poleMesh.castShadow = false;
  root.add(poleMesh);
  root.add(new THREE.Mesh(mergeGeoms(lampHeadParts), new THREE.MeshBasicMaterial({ color: 0xffe3b0, toneMapped: false })));
  const glowMesh = new THREE.Mesh(
    mergeGeoms(lampGlowParts),
    new THREE.MeshBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 0.44, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  );
  glowMesh.renderOrder = 2;
  root.add(glowMesh);
  const poolMesh = new THREE.Mesh(
    mergeGeoms(poolParts),
    new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.46, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  );
  poolMesh.renderOrder = 1;
  root.add(poolMesh);
  // a much wider, dimmer halo so the lamp reads as lighting the whole stretch of pavement, not a disc
  const poolHaloMesh = new THREE.Mesh(
    mergeGeoms(poolHaloParts),
    new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  );
  poolHaloMesh.renderOrder = 0;
  root.add(poolHaloMesh);

  // ---------------- light spilling out of the shop doors ----------------
  // the walk-in shops are lit inside, so some of that light lands on the pavement in front of the
  // doorway. Two additive discs per door, the same trick as the lamp pools, so it costs no lights.
  const spillParts = [];
  const spillHaloParts = [];
  for (const s of shops) {
    if (!s.door) continue;
    const outX = -s.side; // the doorway faces the road
    const disc = new THREE.CircleGeometry(2.4, 20);
    disc.rotateX(-Math.PI / 2);
    spillParts.push({ geo: disc, matrix: new THREE.Matrix4().makeTranslation(s.door.x + outX * 1.35, 0.226, s.door.z) });
    const halo = new THREE.CircleGeometry(4.3, 16);
    halo.rotateX(-Math.PI / 2);
    spillHaloParts.push({ geo: halo, matrix: new THREE.Matrix4().makeTranslation(s.door.x + outX * 1.6, 0.222, s.door.z) });
  }
  if (spillParts.length) {
    const spillMesh = new THREE.Mesh(
      mergeGeoms(spillParts),
      new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffd2a0, transparent: true, opacity: 0.30, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    spillMesh.renderOrder = 1;
    root.add(spillMesh);
    const spillHalo = new THREE.Mesh(
      mergeGeoms(spillHaloParts),
      new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffc48a, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    spillHalo.renderOrder = 0;
    root.add(spillHalo);
  }

  // ---------------- what the signs throw back off the wet road ----------------
  // A sign 4 m up on a wet street lands on the asphalt as a streak: brightest at the kerb under it,
  // fading out into the road and along the street. Drawn as an additive quad per sign, so the whole
  // layer is a dozen flat quads with no lights and no shader work.
  const signGlowGroup = new THREE.Group();
  signGlowGroup.name = 'signGlow';
  if (signAccents.length) {
    const GW = 64, GH = 128;
    const gc = document.createElement('canvas');
    gc.width = GW; gc.height = GH;
    const gctx = gc.getContext('2d');
    const gimg = gctx.createImageData(GW, GH);
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        const u = (x + 0.5) / GW;                 // 0 at the kerb edge of the quad, 1 out in the road
        const v = Math.abs((y + 0.5) / GH - 0.5) * 2; // 0 at the sign's own z, 1 at the ends of the streak
        const across = Math.pow(1 - u, 1.7);
        const along = Math.pow(Math.max(0, 1 - v), 1.5);
        const a = Math.round(255 * across * along);
        const i = (y * GW + x) * 4;
        gimg.data[i] = 255; gimg.data[i + 1] = 255; gimg.data[i + 2] = 255; gimg.data[i + 3] = a;
      }
    }
    gctx.putImageData(gimg, 0, 0);
    const glowStreakTex = new THREE.CanvasTexture(gc);
    glowStreakTex.needsUpdate = true;
    // the same streak mirrored, for the east side of the street where the kerb is the far edge
    const glowStreakTexFlip = glowStreakTex.clone();
    glowStreakTexFlip.needsUpdate = true;
    glowStreakTexFlip.wrapS = THREE.RepeatWrapping;
    glowStreakTexFlip.repeat.x = -1;
    glowStreakTexFlip.offset.x = 1;
    for (const sa of signAccents) {
      const len = 11 + (Math.abs(sa.z) % 5);
      const wide = 4.6;
      const geo = new THREE.PlaneGeometry(wide, len);
      geo.rotateX(-Math.PI / 2);
      // the bright edge of the streak sits just inside the kerb, under the sign
      const cx = sa.side * (ROAD_HALF - wide / 2 - 0.12);
      geo.translate(cx, 0, sa.z);
      // the u axis runs from the kerb outwards, so the mirrored side needs the texture flipped
      const mat = new THREE.MeshBasicMaterial({
        // the streak is the sign's own colour, and a magenta sign poured a violet stain 15 m long
        // across the road: at full saturation, additive, on dark asphalt, it stopped reading as a
        // reflection and started reading as spilled paint. Pulled a third of the way toward the
        // street's warm light and down from 0.85 to 0.4, so the colour is still the sign's.
        map: sa.side < 0 ? glowStreakTex : glowStreakTexFlip, color: new THREE.Color(sa.hex).lerp(new THREE.Color(0xffe6c8), 0.5), transparent: true, opacity: 0.4,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.y = 0.045;
      m.renderOrder = 1;
      signGlowGroup.add(m);
    }
    root.add(signGlowGroup);
    window.__signGlow = () => ({ n: signGlowGroup.children.length, show: signGlowGroup.visible });
    window.__signGlowShow = (v) => { signGlowGroup.visible = !!v; return signGlowGroup.visible; };
  }

  // ---------------- puddles ----------------
  // Four small patches of standing water in the near band. The road already throws the signs back as long
  // streaks; a puddle is the same light landing on something with an edge, so each one is a dark water
  // body with a smaller additive patch of a nearby sign's colour inside it, pushed toward the kerb the
  // light comes from. Positions and outlines are fixed numbers, so the street is identical every load.
  {
    const PUDDLES = [
      [-3.5, 36.0, 2.5, '#ffcf8a', -1],
      [0.6, 32.0, 2.3, '#4fc3ff', 1],
      [4.3, 33.5, 1.9, '#ff5f7e', 1],
      [-1.9, 26.5, 2.2, '#7cf0a8', -1],
    ];
    const RIM = [1.0, 0.9, 1.05, 0.86, 1.02, 0.94, 0.84, 1.06, 0.92, 1.0, 0.88, 1.04, 0.9, 0.98, 0.85, 1.02];
    const puddleBody = [];
    const shapeAt = (px, pz, r, sx, sz, y) => {
      const sh = new THREE.Shape();
      const N = RIM.length;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const rr = r * RIM[i];
        const x = Math.cos(a) * rr * sx;
        const z = Math.sin(a) * rr * sz;
        if (i === 0) sh.moveTo(x, z); else sh.lineTo(x, z);
      }
      sh.closePath();
      const g = new THREE.ShapeGeometry(sh, 1);
      g.rotateX(-Math.PI / 2);
      g.translate(px, y, pz);
      return g;
    };
    // the water needs a hot core, not the soft radial the lamp pools use: a puddle is a sharp reflection
    // with a quick falloff, so the falloff curve is its own little texture.
    const PW = 96;
    const pc = document.createElement('canvas');
    pc.width = PW; pc.height = PW;
    const pctx = pc.getContext('2d');
    const pimg = pctx.createImageData(PW, PW);
    for (let y = 0; y < PW; y++) {
      for (let x = 0; x < PW; x++) {
        const dx = (x + 0.5) / PW * 2 - 1;
        const dy = (y + 0.5) / PW * 2 - 1;
        const u = Math.min(1, Math.sqrt(dx * dx + dy * dy));
        const soft = Math.pow(1 - u, 1.9);
        const core = Math.pow(Math.max(0, 1 - u * 2.4), 1.5);
        const a = Math.round(255 * Math.min(1, soft * 0.6 + core * 0.85));
        const i = (y * PW + x) * 4;
        pimg.data[i] = 255; pimg.data[i + 1] = 255; pimg.data[i + 2] = 255; pimg.data[i + 3] = a;
      }
    }
    pctx.putImageData(pimg, 0, 0);
    const puddleTex = new THREE.CanvasTexture(pc);
    puddleTex.needsUpdate = true;
    const puddleGroup = new THREE.Group();
    puddleGroup.name = 'puddles';
    for (const [px, pz, r, hex, side] of PUDDLES) {
      puddleBody.push({ geo: shapeAt(px, pz, r, 1.3, 1.0, 0.05) });
      // the reflection is stretched down the street, the way a neon sign lies in water when you look
      // along it, and it sits off-centre toward the kerb the sign is on.
      const refl = new THREE.Mesh(
        shapeAt(px + side * -0.3, pz, r, 0.8, 1.0, 0.056),
        new THREE.MeshBasicMaterial({
          map: puddleTex, color: new THREE.Color(hex).lerp(new THREE.Color(0xffe6c8), 0.05),
          transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
        })
      );
      refl.renderOrder = 2;
      puddleGroup.add(refl);
    }
    const body = new THREE.Mesh(
      mergeGeoms(puddleBody),
      new THREE.MeshBasicMaterial({ color: 0x04060a, transparent: true, opacity: 0.62, depthWrite: false })
    );
    body.renderOrder = 1;
    puddleGroup.add(body);
    root.add(puddleGroup);
    window.__puddles = () => PUDDLES.length;
    window.__puddlesShow = (v) => { puddleGroup.visible = !!v; return puddleGroup.visible; };
  }

  // a small pool of real point lights, re-homed to the nearest lamps each frame
  const lampLights = [];
  for (let i = 0; i < 4; i++) {
    const l = new THREE.PointLight(0xffb268, 0, 34, 2);
    l.castShadow = false;
    root.add(l);
    lampLights.push(l);
  }

  // ---------------- street props ----------------
  const propParts = [];
  const bushParts = [];
  const bollardGeo = new THREE.CylinderGeometry(0.09, 0.1, 0.95, 8);
  const binGeo = new THREE.CylinderGeometry(0.29, 0.25, 0.95, 12);
  const planterGeo = new THREE.BoxGeometry(1.25, 0.55, 1.25);
  for (let z = -150; z <= 150; z += 9) {
    for (const side of [-1, 1]) {
      if (rng() < 0.5) {
        propParts.push({ geo: bollardGeo, matrix: new THREE.Matrix4().makeTranslation(side * (ROAD_HALF + 0.9), 0.48, z + rng() * 4) });
      }
    }
  }
  for (let i = 0; i < 26; i++) {
    const side = rng() < 0.5 ? -1 : 1;
    const z = -150 + rng() * 300;
    const x = side * (ROAD_HALF + 3.4);
    const kind = rng();
    if (kind < 0.45) {
      propParts.push({ geo: planterGeo, matrix: new THREE.Matrix4().makeTranslation(x, 0.28, z) });
      bushParts.push({ geo: new THREE.IcosahedronGeometry(0.5, 0), matrix: new THREE.Matrix4().makeTranslation(x, 0.82, z) });
    } else if (kind < 0.75) {
      propParts.push({ geo: binGeo, matrix: new THREE.Matrix4().makeTranslation(x, 0.48, z) });
    } else {
      // hydrant
      propParts.push({ geo: new THREE.CylinderGeometry(0.14, 0.16, 0.72, 10), matrix: new THREE.Matrix4().makeTranslation(x, 0.36, z) });
      propParts.push({ geo: new THREE.SphereGeometry(0.15, 8, 6), matrix: new THREE.Matrix4().makeTranslation(x, 0.76, z) });
    }
  }
  const props = new THREE.Mesh(mergeGeoms(propParts), new THREE.MeshStandardMaterial({ color: 0x3c4149, roughness: 0.7, metalness: 0.25 }));
  props.castShadow = true;
  props.receiveShadow = true;
  root.add(props);
  const bushes = new THREE.Mesh(mergeGeoms(bushParts), new THREE.MeshStandardMaterial({ color: 0x35573c, roughness: 0.95 }));
  root.add(bushes);

  // benches along both pavements, facing the road: somewhere to sit, and an anchor for the crowd
  const benchParts = [];
  const benchSpots = [];
  const benchAt = (x, z, rot) => {
    const base = new THREE.Matrix4().makeRotationY(rot).setPosition(x, 0.19, z);
    const part = (w, h, d, ox, oy, oz) => benchParts.push({
      geo: new THREE.BoxGeometry(w, h, d),
      matrix: base.clone().multiply(new THREE.Matrix4().makeTranslation(ox, oy, oz)),
    });
    part(1.9, 0.08, 0.55, 0, 0.44, 0);      // seat
    part(1.9, 0.42, 0.07, 0, 0.70, -0.26);  // back
    part(0.09, 0.44, 0.5, -0.78, 0.22, 0);  // legs
    part(0.09, 0.44, 0.5, 0.78, 0.22, 0);
  };
  for (let i = 0; i < 8; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const bx = side * (ROAD_HALF + 2.85);
    const bz = -64 + i * 17 + rng() * 5;
    const brot = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    benchAt(bx, bz, brot);
    // same order and the same single rng() call as before, so the street does not re-roll: this only
    // records where each bench ended up so somebody can sit on it
    benchSpots.push({ x: bx, z: bz, rot: brot, seatY: 0.19 + 0.44 + 0.04 });
  }
  const benches = new THREE.Mesh(mergeGeoms(benchParts), new THREE.MeshStandardMaterial({ color: 0x2f3a33, roughness: 0.85, metalness: 0.1 }));
  benches.castShadow = true;
  benches.receiveShadow = true;
  root.add(benches);

  // newspaper boxes and a bus stop sign, small bright things at eye level that make the pavement read
  // as a street rather than a corridor
  const boxParts = [];
  const boxColors = [0x8a2f2f, 0x2f5a8a, 0x8a6a20, 0x3d6b40];
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const z = -40 + i * 15 + rng() * 4;
    boxParts.push({
      geo: new THREE.BoxGeometry(0.42, 0.85, 0.34),
      matrix: new THREE.Matrix4().makeTranslation(side * (ROAD_HALF + 2.2), 0.6, z),
      color: boxColors[i % boxColors.length],
    });
  }
  const byColour = new Map();
  for (const b of boxParts) {
    if (!byColour.has(b.color)) byColour.set(b.color, []);
    byColour.get(b.color).push({ geo: b.geo, matrix: b.matrix });
  }
  for (const [color, parts] of byColour) {
    const mesh = new THREE.Mesh(mergeGeoms(parts), new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.15 }));
    mesh.castShadow = true;
    root.add(mesh);
  }

  // a bus stop: pole, and a lit panel so it is visible at dusk
  const stopParts = [];
  for (const side of [-1, 1]) {
    const x = side * (ROAD_HALF + 2.6);
    const z = side > 0 ? 22 : -34;
    stopParts.push({ geo: new THREE.CylinderGeometry(0.06, 0.06, 2.9, 8), matrix: new THREE.Matrix4().makeTranslation(x, 1.55, z) });
    stopParts.push({ geo: new THREE.BoxGeometry(0.9, 0.55, 0.06), matrix: new THREE.Matrix4().makeTranslation(x, 2.5, z) });
  }
  const stop = new THREE.Mesh(mergeGeoms(stopParts), new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.55, metalness: 0.5 }));
  stop.castShadow = true;
  root.add(stop);

  // a bus shelter at the near stop: posts, a glass roof, a lit ad panel at the back and a bench under
  // it. No rng() calls, so the street's own sequence is untouched and nothing re-rolls.
  {
    const stopX = ROAD_HALF + 2.6;
    const stopZ = 22;
    const metal = [];
    const posts = [[stopX - 0.45, -2.1], [stopX - 0.45, 2.1], [stopX + 0.85, -2.1], [stopX + 0.85, 2.1]];
    for (const [px, pz] of posts) {
      metal.push({
        geo: new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8),
        matrix: new THREE.Matrix4().makeTranslation(px, 1.2, stopZ + pz),
      });
    }
    // the bench along the back of the shelter
    metal.push({ geo: new THREE.BoxGeometry(0.36, 0.06, 3.4), matrix: new THREE.Matrix4().makeTranslation(stopX + 0.7, 0.52, stopZ) });
    for (const lz of [-1.4, 1.4]) {
      metal.push({ geo: new THREE.BoxGeometry(0.3, 0.5, 0.06), matrix: new THREE.Matrix4().makeTranslation(stopX + 0.7, 0.26, stopZ + lz) });
    }
    const shelter = new THREE.Mesh(mergeGeoms(metal), new THREE.MeshStandardMaterial({ color: 0x3a424c, roughness: 0.5, metalness: 0.55 }));
    shelter.castShadow = true;
    root.add(shelter);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.06, 4.9),
      new THREE.MeshStandardMaterial({ color: 0x1a222b, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.55 }),
    );
    roof.position.set(stopX + 0.2, 2.42, stopZ);
    roof.rotation.z = 0.06;
    root.add(roof);

    // a lit strip under the roof: at night the shelter is dark metal and glass, and without this it
    // disappears into the pavement
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.06, 4.5),
      // 1.5 blew out under the bloom pass: at 30 m the shelter strip was a white blob with no shape.
      // 0.9 still lights the shelter but keeps its edges.
      new THREE.MeshStandardMaterial({ color: 0x2a241c, emissive: 0xfff0cf, emissiveIntensity: 0.9, roughness: 0.5 }),
    );
    strip.position.set(stopX - 0.42, 2.3, stopZ);
    root.add(strip);

    // the lit ad panel on the building side: the one thing that makes the shelter read at night.
    // It used to be a bare pale box, which read as a blank white slab from any distance. It is now a
    // dark frame carrying a poster: a drawn canvas with a warm sky, a bottle and lettering, lit from
    // inside so it still glows at dusk.
    const ad = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 1.42, 1.12),
      new THREE.MeshStandardMaterial({ color: 0x2a2f36, emissive: 0x4a3a22, emissiveIntensity: 0.5, roughness: 0.65, metalness: 0.2 }),
    );
    ad.position.set(stopX + 0.9, 1.45, stopZ + 2.15);
    root.add(ad);
    {
      const pc = document.createElement('canvas');
      pc.width = 192;
      pc.height = 256;
      const px = pc.getContext('2d');
      // sky
      const sky = px.createLinearGradient(0, 0, 0, 256);
      sky.addColorStop(0, '#1b2b3a');
      sky.addColorStop(0.55, '#c4623a');
      sky.addColorStop(1, '#f0b06a');
      px.fillStyle = sky;
      px.fillRect(0, 0, 192, 256);
      // sun disc
      px.fillStyle = '#ffd9a0';
      px.beginPath();
      px.arc(140, 96, 34, 0, Math.PI * 2);
      px.fill();
      // a bottle silhouette on the left
      px.fillStyle = '#12202a';
      px.fillRect(40, 118, 34, 96);
      px.fillRect(48, 92, 18, 28);
      px.fillRect(52, 78, 10, 16);
      px.fillStyle = '#7cf0a8';
      px.fillRect(44, 150, 26, 40);
      // lettering bars
      px.fillStyle = '#f4efe4';
      px.fillRect(96, 168, 74, 12);
      px.fillRect(96, 188, 52, 8);
      px.fillStyle = '#ffcf8a';
      px.fillRect(96, 204, 34, 8);
      // frame line
      px.strokeStyle = '#0b0d12';
      px.lineWidth = 8;
      px.strokeRect(4, 4, 184, 248);
      const posterTex = new THREE.CanvasTexture(pc);
      posterTex.anisotropy = 4;
      const poster = new THREE.Mesh(
        new THREE.PlaneGeometry(0.96, 1.26),
        new THREE.MeshStandardMaterial({
          map: posterTex, emissive: 0xffffff, emissiveMap: posterTex, emissiveIntensity: 0.62,
          roughness: 0.72, metalness: 0.0,
        }),
      );
      // the shelter sits on the east pavement, so the street is the -x side of the panel
      poster.position.set(stopX + 0.9 - 0.045, 1.45, stopZ + 2.15);
      poster.rotation.y = -Math.PI / 2;
      root.add(poster);
    }

    // a faint glass back panel and a warm roof edge: at night the posts and the dark roof alone do
    // not read as a shelter from the pavement, these two give it a shape without a real light
    const back = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 1.7, 4.4),
      new THREE.MeshStandardMaterial({ color: 0x9fb4c4, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.2, emissive: 0x8fa8bd, emissiveIntensity: 0.1 }),
    );
    back.position.set(stopX + 0.92, 1.35, stopZ);
    root.add(back);

    const edge = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.1, 4.9),
      new THREE.MeshStandardMaterial({ color: 0x5a6470, roughness: 0.45, metalness: 0.6, emissive: 0x3a2f22, emissiveIntensity: 0.45 }),
    );
    edge.position.set(stopX - 0.72, 2.36, stopZ);
    root.add(edge);
    const adFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 1.2), new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.5, metalness: 0.55 }));
    adFrame.position.set(stopX + 0.95, 1.45, stopZ + 2.15);
    root.add(adFrame);
  }

  // traffic light at the junction
  const tl = new THREE.Group();
  const tlPole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 4.4, 8), new THREE.MeshStandardMaterial({ color: 0x22262c, metalness: 0.7, roughness: 0.5 }));
  tlPole.position.y = 2.2;
  tl.add(tlPole);
  const tlHead = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.95, 0.34), new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.8 }));
  tlHead.position.y = 4.3;
  tl.add(tlHead);
  const redMat = new THREE.MeshBasicMaterial({ color: 0xff3a2e, toneMapped: false });
  const red = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), redMat);
  red.position.set(0.18, 4.6, 0);
  tl.add(red);
  const amberMat = new THREE.MeshBasicMaterial({ color: 0x2a1f10 });
  const amber = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), amberMat);
  amber.position.set(0.18, 4.3, 0);
  tl.add(amber);
  const greenMat = new THREE.MeshBasicMaterial({ color: 0x0f2a18 });
  const green = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), greenMat);
  green.position.set(0.18, 4.0, 0);
  tl.add(green);
  tl.position.set(ROAD_HALF + 0.7, 0, -45.5);
  // the lamp face points at the pavement, not away from it: you walk up to the junction and see the
  // light change in front of you. Same fixed numbers, no rng, so the layout sequence is untouched.
  tl.rotation.y = -Math.PI * 0.5;
  root.add(tl);

  // ---------------- the kerb where the player first stands ----------------
  // The pavement on the opening camera was a lit empty slab: the nearest thing on it was a bin eight metres
  // away. A hydrant, a drain grate set into the road and a few crates by the wall give the foreground
  // something to be, and none of it needs a light.
  const kerbDetail = new THREE.Group();
  kerbDetail.name = 'kerbDetail';
  {
    const hydMat = new THREE.MeshStandardMaterial({ color: 0x8f3a2c, roughness: 0.62, metalness: 0.08 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.45, metalness: 0.35 });
    const hyd = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.62, 10), hydMat);
    barrel.position.y = 0.31;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.09, 10), capMat);
    cap.position.y = 0.66;
    const bonnet = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 6), hydMat);
    bonnet.position.y = 0.70;
    bonnet.scale.y = 0.6;
    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.2, 8), capMat);
    armL.rotation.z = Math.PI / 2;
    armL.position.set(-0.17, 0.46, 0);
    const armR = armL.clone();
    armR.position.x = 0.17;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.08, 10), hydMat);
    foot.position.y = 0.04;
    hyd.add(barrel, cap, bonnet, armL, armR, foot);
    hyd.position.set(7.02, 0.25, 33.6);
    hyd.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    kerbDetail.add(hyd);

    // the drain: a grate flush with the road, right against the kerb
    const grate = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.05, 0.94),
      new THREE.MeshStandardMaterial({ color: 0x5d6266, roughness: 0.55, metalness: 0.4 }),
    );
    grate.position.set(6.14, 0.03, 32.3);
    kerbDetail.add(grate);
    const barMat = new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.7 });
    for (let i = 0; i < 5; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.06), barMat);
      bar.position.set(6.14, 0.062, 32.3 - 0.34 + i * 0.17);
      kerbDetail.add(bar);
    }

    // crates stacked by the wall, the way they sit outside every shop that takes deliveries
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.86 });
    for (const [cx, cy, cz, rot] of [[9.5, 0.44, 34.4, 0.18], [9.55, 0.44, 35.2, -0.12], [9.5, 0.95, 34.4, 0.52]]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.62), woodMat);
      crate.position.set(cx, cy, cz);
      crate.rotation.y = rot;
      crate.castShadow = true;
      kerbDetail.add(crate);
    }
  }
  root.add(kerbDetail);
  window.__kerbDetail = () => ({ n: kerbDetail.children.length, show: kerbDetail.visible });
  window.__kerbDetailShow = (v) => { kerbDetail.visible = !!v; return kerbDetail.visible; };

  // ---------------- pavement detail ----------------
  // Fixed places, no rng: the buildings' random sequence must not move when props are added.
  const detailMat = new Map();
  const addProp = (geo, x, y, z, color, rot = 0) => {
    const m = new THREE.Matrix4().makeRotationY(rot);
    m.setPosition(x, y, z);
    if (!detailMat.has(color)) detailMat.set(color, []);
    detailMat.get(color).push({ geo, matrix: m });
  };
  // a street food cart: body, counter, two wheels and a striped canopy, on the pavement by the shops
  const CART = { x: 10.55, z: 8.0 };
  addProp(new THREE.BoxGeometry(0.95, 0.8, 1.7), CART.x, 0.85, CART.z, 0x6b5a45);
  addProp(new THREE.BoxGeometry(1.14, 0.1, 1.86), CART.x, 1.3, CART.z, 0xd9a441);
  addProp(new THREE.BoxGeometry(0.06, 0.62, 1.7), CART.x - 0.5, 0.85, CART.z, 0xe0b45a);
  addProp(new THREE.CylinderGeometry(0.27, 0.27, 0.1, 12), CART.x - 0.5, 0.28, CART.z - 0.55, 0x14161a, Math.PI / 2);
  addProp(new THREE.CylinderGeometry(0.27, 0.27, 0.1, 12), CART.x - 0.5, 0.28, CART.z + 0.55, 0x14161a, Math.PI / 2);
  addProp(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 6), CART.x, 2.25, CART.z, 0x8f8f96);
  // A barber pole by the barber's door. The street already has lit signs, banners and cloth, and all
  // of them are still; what a high street has that this one did not is one small thing on the wall
  // that turns. A scrolling stripe costs one texture offset per frame.
  let barberMat = null;
  let barberPos = null;
  const barberShop = shops.find((sp) => /barber/i.test(sp.name || ''));
  if (barberShop) {
    const bc = document.createElement('canvas');
    bc.width = 32;
    bc.height = 64;
    const b2 = bc.getContext('2d');
    b2.fillStyle = '#e9e4d6';
    b2.fillRect(0, 0, 32, 64);
    b2.lineWidth = 8;
    b2.strokeStyle = '#b5232b';
    for (let i = -64; i < 128; i += 22) { b2.beginPath(); b2.moveTo(-12, i); b2.lineTo(44, i + 24); b2.stroke(); }
    b2.strokeStyle = '#22407a';
    for (let i = -75; i < 128; i += 22) { b2.beginPath(); b2.moveTo(-12, i); b2.lineTo(44, i + 24); b2.stroke(); }
    const btex = new THREE.CanvasTexture(bc);
    btex.wrapS = THREE.RepeatWrapping;
    btex.wrapT = THREE.RepeatWrapping;
    barberMat = new THREE.MeshBasicMaterial({ map: btex, color: 0xd2d2d2, toneMapped: false });
    const px2 = barberShop.side * 10.15;
    const pz2 = barberShop.zc - 1.15;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 1.18, 10), barberMat);
    pole.position.set(px2, 2.15, pz2);
    buildingGroup.add(pole);
    const capMat = new THREE.MeshBasicMaterial({ color: 0xdfe4ea, toneMapped: false });
    for (const dy of [0.63, -0.63]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.08, 10), capMat);
      cap.position.set(px2, 2.15 + dy, pz2);
      buildingGroup.add(cap);
    }
    // a bracket back to the wall, so it hangs off the shop instead of floating in the air
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.06), capMat);
    arm.position.set(px2 + barberShop.side * 0.3, 2.86, pz2);
    buildingGroup.add(arm);
    // a soft halo behind it: at dusk a striped cylinder on a dark shopfront is a grey stick unless
    // something says the stripes are lit from inside the pole.
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 1.62),
      new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffe2bc, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    halo.position.set(px2 + barberShop.side * 0.06, 2.15, pz2);
    halo.rotation.y = barberShop.side * -Math.PI / 2;
    halo.renderOrder = 2;
    buildingGroup.add(halo);
    barberPos = { x: px2, z: pz2 };
  }
  // a proper umbrella: wide skirt over a narrow top, not a floating disc
  addProp(new THREE.CylinderGeometry(0.16, 1.35, 0.5, 16), CART.x, 3.05, CART.z, 0xc0392b);
  addProp(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 6), CART.x, 3.45, CART.z, 0x8f8f96);
  // hydrant, a couple of bins and the bags left out by the shops
  addProp(new THREE.CylinderGeometry(0.14, 0.16, 0.75, 8), 7.05, 0.4, -18.5, 0x9a2f2f);
  addProp(new THREE.SphereGeometry(0.15, 8, 6), 7.05, 0.82, -18.5, 0x9a2f2f);
  addProp(new THREE.BoxGeometry(0.62, 0.95, 0.62), -10.75, 0.5, 24.5, 0x2f3a33);
  addProp(new THREE.BoxGeometry(0.55, 0.6, 0.55), 10.9, 0.32, 12.6, 0x1d1f24, 0.3);
  addProp(new THREE.SphereGeometry(0.3, 8, 6), 10.95, 0.3, 13.15, 0x24272e);
  addProp(new THREE.SphereGeometry(0.24, 8, 6), 10.6, 0.25, 13.35, 0x24272e);
  for (const [color, parts] of detailMat) {
    const mesh = new THREE.Mesh(mergeGeoms(parts), new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.12 }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  // the cart is solid: walk into it and you stop, like a car or a wall
  colliders.push({ minX: 10.0, maxX: 11.1, minZ: 7.1, maxZ: 8.9 });

  // ---------------- litter bins ----------------
  // The pavement had nothing on it at knee height except people: no bins, so the street read as swept
  // clean. Two street bins, at fixed spots by the bus stop and outside the deli, built from four parts
  // each and merged into one mesh per bin. No rng draws, no layout change.
  {
    const binSpots = [[7.75, 19.1, 0.0], [-7.75, -13.6, 0.6]];
    const bodies = [];
    const bands = [];
    const lids = [];
    for (const [bx, bz, rot] of binSpots) {
      bodies.push({
        geo: new THREE.CylinderGeometry(0.28, 0.24, 0.8, 10),
        matrix: new THREE.Matrix4().makeTranslation(bx, 0.44, bz),
      });
      bands.push({
        geo: new THREE.CylinderGeometry(0.3, 0.3, 0.07, 10),
        matrix: new THREE.Matrix4().makeTranslation(bx, 0.86, bz),
      });
      const dome = new THREE.SphereGeometry(0.29, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      dome.rotateY(rot);
      lids.push({ geo: dome, matrix: new THREE.Matrix4().makeTranslation(bx, 0.89, bz) });
      bodies.push({
        geo: new THREE.CylinderGeometry(0.26, 0.29, 0.09, 10),
        matrix: new THREE.Matrix4().makeTranslation(bx, 0.045, bz),
      });
      colliders.push({ minX: bx - 0.34, maxX: bx + 0.34, minZ: bz - 0.34, maxZ: bz + 0.34 });
    }
    const bodyMesh = new THREE.Mesh(mergeGeoms(bodies), new THREE.MeshStandardMaterial({
      color: 0x2f4a3a, roughness: 0.82, metalness: 0.12, emissive: 0x0e1712, emissiveIntensity: 0.9,
    }));
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    root.add(bodyMesh);
    const bandMesh = new THREE.Mesh(mergeGeoms(bands), new THREE.MeshStandardMaterial({
      color: 0x9aa2ab, roughness: 0.42, metalness: 0.55, emissive: 0x232a31, emissiveIntensity: 1.0,
    }));
    bandMesh.castShadow = true;
    root.add(bandMesh);
    const lidMesh = new THREE.Mesh(mergeGeoms(lids), new THREE.MeshStandardMaterial({
      color: 0x27362c, roughness: 0.75, metalness: 0.2, emissive: 0x0b120e, emissiveIntensity: 0.9,
    }));
    lidMesh.castShadow = true;
    root.add(lidMesh);
  }
  // ---------------- televisions on in the flats ----------------
  // Above the shops the facade was lit windows and nothing happening in them. Two flats now have the
  // television on: a blue pane behind a curtain that flickers the way a screen does from the street. It
  // costs two materials and no light, and it is the one thing at that height that says somebody lives up
  // there. Fixed spots, no rng draws.
  const tvWindows = [];
  // the shape of somebody standing in front of a lit pane: head and shoulders, cut out of the glass. One
  // texture, drawn once, shared by every window that has a body in it.
  let tvSilTex = null;
  const tvSilTexture = () => {
    if (tvSilTex) return tvSilTex;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 84;
    const g = c.getContext('2d');
    g.fillStyle = '#04060a';
    g.beginPath();
    g.arc(32, 24, 12.5, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(25, 34);
    g.quadraticCurveTo(32, 29, 39, 34);
    g.lineTo(47, 42);
    g.quadraticCurveTo(59, 55, 59, 84);
    g.lineTo(5, 84);
    g.quadraticCurveTo(5, 55, 17, 42);
    g.closePath();
    g.fill();
    tvSilTex = new THREE.CanvasTexture(c);
    return tvSilTex;
  };
  {
    const spots = [
      { x: 11.7, side: -1, y: 5.7, z: -3.0, phase: 0.0 },
      { x: -11.7, side: 1, y: 6.4, z: 17.5, phase: 2.3 },
    ];
    for (const sp of spots) {
      const face = sp.x + sp.side * 0.04;   // just proud of the wall, on the street side
      const yaw = sp.side < 0 ? -Math.PI / 2 : Math.PI / 2;
      const paneMat = new THREE.MeshStandardMaterial({
        color: 0x0d1728, emissive: 0x3b7ce8, emissiveIntensity: 1.25, roughness: 0.55,
      });
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 1.2), paneMat);
      pane.rotation.y = yaw;
      pane.position.set(face, sp.y, sp.z);
      root.add(pane);
      // the curtain pulled across one side, warm and dark against the blue
      const curtain = new THREE.Mesh(new THREE.PlaneGeometry(0.40, 1.2), new THREE.MeshStandardMaterial({
        color: 0x4a3730, roughness: 0.95, emissive: 0x1d1512, emissiveIntensity: 0.9,
      }));
      curtain.rotation.y = yaw;
      curtain.position.set(face + sp.side * 0.012, sp.y, sp.z + 0.26);
      root.add(curtain);
      // frame and sill, so it is a window and not a glowing rectangle
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x565c63, roughness: 0.7, metalness: 0.2, emissive: 0x1c2024, emissiveIntensity: 0.8 });
      const bars = [];
      for (const dz of [-0.5, 0.5]) {
        const m = new THREE.Matrix4().makeTranslation(face + sp.side * 0.03, sp.y, sp.z + dz);
        bars.push({ geo: new THREE.BoxGeometry(0.08, 1.34, 0.07), matrix: m });
      }
      for (const dy of [-0.63, 0.63]) {
        const m = new THREE.Matrix4().makeTranslation(face + sp.side * 0.03, sp.y + dy, sp.z);
        bars.push({ geo: new THREE.BoxGeometry(0.08, 0.07, 1.07), matrix: m });
      }
      const sillM = new THREE.Matrix4().makeTranslation(face + sp.side * 0.06, sp.y - 0.7, sp.z);
      bars.push({ geo: new THREE.BoxGeometry(0.16, 0.07, 1.12), matrix: sillM });
      const frame = new THREE.Mesh(mergeGeoms(bars), frameMat);
      frame.castShadow = false;
      root.add(frame);
      // the pane flickers but nothing ever crosses it, so the flats read as glowing rectangles rather
      // than rooms with somebody in them. A body cut out of the glass 3 cm in front of it drifts across
      // the pane now and then, and the screen dims where it stands. Two meshes, no light.
      const silMat = new THREE.MeshBasicMaterial({
        map: tvSilTexture(), transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
      });
      const sil = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.74), silMat);
      sil.rotation.y = yaw;
      sil.position.set(face + sp.side * 0.03, sp.y - 0.2, sp.z);
      sil.visible = false;
      root.add(sil);
      tvWindows.push({ mat: paneMat, phase: sp.phase, sil, silMat, homeZ: sp.z, force: null });
    }
  }

  // ---------------- a cash machine in the wall ----------------
  // The east wall between the arcade and the cart was dead flat and unlit at eye height. A cash machine
  // is set into it at (11.5, 2.0): a steel box, a lit screen with a menu on it, a keypad and a card slot.
  // The screen is the whole point - a lit panel at eye height is what makes the wall read as a place
  // somebody stops at, and it costs one texture drawn once and no light. Fixed spot, no rng draws.
  {
    const AX = 11.26, AZ = 2.0;
    const caseMat = new THREE.MeshStandardMaterial({
      color: 0x2b3037, roughness: 0.45, metalness: 0.7, emissive: 0x0c0f13, emissiveIntensity: 0.8,
    });
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.86, 0.62), caseMat);
    shell.position.set(AX + 0.13, 1.12, AZ);
    shell.castShadow = true;
    root.add(shell);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.5), caseMat);
    bezel.position.set(AX - 0.01, 1.18, AZ);
    root.add(bezel);
    // the screen: a menu drawn once, lit from behind
    const c = document.createElement('canvas');
    c.width = 128; c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = '#dce8f6'; g.fillRect(0, 0, 128, 96);
    g.fillStyle = '#1d4f8c'; g.fillRect(0, 0, 128, 20);
    g.fillStyle = '#eef4fb'; g.fillRect(6, 5, 62, 10);
    g.fillStyle = '#7f8b98';
    for (let i = 0; i < 4; i++) g.fillRect(8, 30 + i * 15, 70 + (i % 2) * 18, 8);
    g.fillStyle = '#2f7ad0'; g.fillRect(96, 28, 24, 26);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const screenMat = new THREE.MeshStandardMaterial({
      map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.95, roughness: 0.3,
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.26), screenMat);
    screen.position.set(AX - 0.045, 1.42, AZ);
    screen.rotation.y = -Math.PI / 2;
    root.add(screen);
    // keypad and card slot below it, so the thing is a machine and not a poster
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.3), caseMat);
    pad.position.set(AX - 0.035, 1.16, AZ);
    root.add(pad);
    const keyMat = new THREE.MeshStandardMaterial({
      color: 0x9aa6b3, roughness: 0.5, metalness: 0.3, emissive: 0x39424c, emissiveIntensity: 0.9,
    });
    const keys = [];
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 3; k++) {
        const km = new THREE.Matrix4().makeTranslation(AX - 0.06, 1.215 - r * 0.036, AZ - 0.09 + k * 0.09);
        keys.push({ geo: new THREE.BoxGeometry(0.012, 0.022, 0.055), matrix: km });
      }
    }
    const keyMesh = new THREE.Mesh(mergeGeoms(keys), keyMat);
    root.add(keyMesh);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.11), keyMat);
    slot.position.set(AX - 0.045, 1.31, AZ + 0.16);
    root.add(slot);
  }

  // ---------------- roadworks at the kerb ----------------
  // The road was only ever traffic: nothing on it said anybody had ever worked on it. Three cones, a
  // striped barrier board and an amber lamp that flashes slowly stand against the kerb at x 5.9, z 34-37,
  // outside every driving lane (the outermost is the scooter's at 4.5). Fixed spots, no rng draws, one
  // collider, and the flash is emissive only so it costs no light.
  let rwAmberMat = null;
  let rwAmberT = 0;
  const ROADWORKS = { x: 5.9, z: 35.4 };
  {
    const coneParts = [], bandParts = [], baseParts = [];
    const coneSpots = [[5.95, 33.6], [5.55, 34.9], [6.05, 36.2]];
    for (const [cx, cz] of coneSpots) {
      coneParts.push({
        geo: new THREE.ConeGeometry(0.15, 0.5, 8),
        matrix: new THREE.Matrix4().makeTranslation(cx, 0.31, cz),
      });
      bandParts.push({
        geo: new THREE.CylinderGeometry(0.095, 0.115, 0.09, 8),
        matrix: new THREE.Matrix4().makeTranslation(cx, 0.34, cz),
      });
      baseParts.push({
        geo: new THREE.BoxGeometry(0.34, 0.06, 0.34),
        matrix: new THREE.Matrix4().makeTranslation(cx, 0.03, cz),
      });
    }
    // the barrier board on two legs, red and white, facing the traffic
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.BoxGeometry(0.2, 0.26, 0.05);
      const m = new THREE.Matrix4().makeTranslation(5.9 - 0.5 + 0.2 * i, 0.62, 37.1);
      (i % 2 ? bandParts : coneParts).push({ geo: seg, matrix: m });
    }
    for (const lx of [-0.42, 0.42]) {
      baseParts.push({
        geo: new THREE.BoxGeometry(0.05, 0.62, 0.05),
        matrix: new THREE.Matrix4().makeTranslation(5.9 + lx, 0.31, 37.1),
      });
    }
    const coneMesh = new THREE.Mesh(mergeGeoms(coneParts), new THREE.MeshStandardMaterial({
      color: 0xd9541f, roughness: 0.72, metalness: 0.0, emissive: 0x521a06, emissiveIntensity: 0.85,
    }));
    coneMesh.castShadow = true;
    root.add(coneMesh);
    const bandMesh = new THREE.Mesh(mergeGeoms(bandParts), new THREE.MeshStandardMaterial({
      color: 0xe8e6df, roughness: 0.6, metalness: 0.0, emissive: 0x3a3934, emissiveIntensity: 0.7,
    }));
    bandMesh.castShadow = true;
    root.add(bandMesh);
    const baseMesh = new THREE.Mesh(mergeGeoms(baseParts), new THREE.MeshStandardMaterial({
      color: 0x1d1f22, roughness: 0.85, metalness: 0.1,
    }));
    baseMesh.castShadow = true;
    root.add(baseMesh);
    // the lamp: a short post with a dome on top that flashes
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.72, 6), baseMesh.material);
    post.position.set(5.9, 0.36, 35.6);
    root.add(post);
    rwAmberMat = new THREE.MeshStandardMaterial({
      color: 0xffa41e, emissive: 0xff8a00, emissiveIntensity: 0.4, roughness: 0.4,
    });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), rwAmberMat);
    lamp.position.set(5.9, 0.78, 35.6);
    root.add(lamp);
    colliders.push({ minX: 5.3, maxX: 6.4, minZ: 33.3, maxZ: 37.3 });
  }

  // ---------------- a cat by the bins ----------------
  // The pavement had props on it but nothing alive that was not a person. A grey cat sits on the flags by
  // the bin outside the bus stop, facing the road, its tail swinging slowly. Fixed spot, no rng draws, no
  // collider, one merged mesh per material, and the eyes carry a faint glow so it still reads where the
  // shopfront shadow falls.
  let catTail = null;
  let catT = 0;
  const CAT = { x: 7.75, z: 19.1, y: 1.16, yaw: -2.05 };
  {
    const CX = CAT.x, CZ = CAT.z, CYAW = CAT.yaw;
    const cat = new THREE.Group();
    cat.position.set(CX, CAT.y, CZ);
    cat.rotation.y = CYAW;
    const fur = [], pale = [], eyes = [];
    const blob = (arr, sx, sy, sz, x, y, z) => {
      const m = new THREE.Matrix4().makeScale(sx, sy, sz);
      m.setPosition(x, y, z);
      arr.push({ geo: new THREE.SphereGeometry(1, 10, 7), matrix: m });
    };
    // a sitting cat is a wedge: heavy round haunch at the back, chest up at the front, head on top
    blob(fur, 0.145, 0.135, 0.175, 0, 0.145, -0.055);
    blob(fur, 0.105, 0.135, 0.105, 0, 0.195, 0.07);
    blob(fur, 0.086, 0.079, 0.086, 0, 0.30, 0.115);
    blob(pale, 0.062, 0.072, 0.05, 0, 0.175, 0.135);
    // front legs down to the flags, and the paws they end in
    for (const lx of [-0.055, 0.055]) {
      const leg = new THREE.CylinderGeometry(0.021, 0.024, 0.16, 8);
      const lm = new THREE.Matrix4().makeTranslation(lx, 0.08, 0.115);
      fur.push({ geo: leg, matrix: lm });
      blob(fur, 0.031, 0.018, 0.042, lx, 0.016, 0.135);
    }
    // ears
    for (const ex of [-0.048, 0.048]) {
      const ear = new THREE.ConeGeometry(0.032, 0.062, 6);
      const em = new THREE.Matrix4().makeTranslation(ex, 0.368, 0.108);
      fur.push({ geo: ear, matrix: em });
    }
    // eyes: two points of light under the brow, which is what makes it read as looking at you
    for (const ex of [-0.036, 0.036]) blob(eyes, 0.014, 0.011, 0.008, ex, 0.312, 0.196);
    const furMesh = new THREE.Mesh(mergeGeoms(fur), new THREE.MeshStandardMaterial({
      color: 0x8d8b96, roughness: 0.92, metalness: 0.0, emissive: 0x4a4952, emissiveIntensity: 0.85,
    }));
    furMesh.castShadow = true;
    furMesh.receiveShadow = true;
    cat.add(furMesh);
    const paleMesh = new THREE.Mesh(mergeGeoms(pale), new THREE.MeshStandardMaterial({
      color: 0xe6e0d4, roughness: 0.9, metalness: 0.0, emissive: 0x6a655a, emissiveIntensity: 0.8,
    }));
    paleMesh.castShadow = true;
    cat.add(paleMesh);
    const eyeMesh = new THREE.Mesh(mergeGeoms(eyes), new THREE.MeshStandardMaterial({
      color: 0xd8f0a2, emissive: 0xc8e878, emissiveIntensity: 1.7, roughness: 0.35,
    }));
    cat.add(eyeMesh);
    // the tail, on its own pivot at the base so it can swing without touching the merged body
    const tailGroup = new THREE.Group();
    tailGroup.position.set(0, 0.13, -0.20);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.02, -0.06, -0.10),
      new THREE.Vector3(0.10, -0.04, -0.16),
      new THREE.Vector3(0.17, 0.04, -0.15),
    ]);
    const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 10, 0.021, 5, false), furMesh.material);
    tailMesh.castShadow = true;
    tailGroup.add(tailMesh);
    cat.add(tailGroup);
    catTail = tailGroup;
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.5),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.012;
    cat.add(shadow);
    root.add(cat);
  }

  // ---------------- a vending machine against the wall ----------------
  // The pavement had things at knee height and things over the doors, and nothing at chest height that a
  // person would walk up to and use. A drinks machine stands against the wall past the deli, its front a
  // lit grid of cans: the one bright vertical thing on that stretch of pavement at night. Fixed spot, no
  // rng draws, one mesh plus a lit face.
  {
    const VX = -11.28;          // against the wall, front facing the street
    const VZ = -22.6;
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x7d1b22, roughness: 0.55, metalness: 0.25 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.86, 1.02), bodyMat);
    body.position.set(VX, 0.93, VZ);
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.09, 1.06),
      new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.8, metalness: 0.2 }));
    plinth.position.set(VX, 0.045, VZ);
    root.add(plinth);
    // the lit face: a drawn grid of cans under a glowing header, unlit so it reads at night
    const c = document.createElement('canvas');
    c.width = 128; c.height = 160;
    const g = c.getContext('2d');
    g.fillStyle = '#0d1014'; g.fillRect(0, 0, 128, 160);
    g.fillStyle = '#e8f4ff'; g.fillRect(0, 0, 128, 22);
    g.fillStyle = '#0d1014';
    for (let i = 0; i < 4; i++) g.fillRect(8 + i * 30, 7, 22, 8);
    const cans = ['#e8552f', '#3fa9e0', '#f2c53d', '#7ed07a', '#d9d9d9', '#b46bd6'];
    for (let r = 0; r < 3; r++) {
      for (let k = 0; k < 3; k++) {
        g.fillStyle = cans[(r * 3 + k) % cans.length];
        g.fillRect(10 + k * 39, 32 + r * 34, 28, 26);
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.fillRect(10 + k * 39, 32 + r * 34, 28, 5);
      }
    }
    g.fillStyle = '#1b1f26'; g.fillRect(0, 138, 128, 22);
    g.fillStyle = '#6fd0ff'; g.fillRect(96, 142, 22, 14);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 1.36),
      new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    face.position.set(VX + 0.395, 1.12, VZ);
    face.rotation.y = Math.PI / 2;
    root.add(face);
    colliders.push({ minX: VX - 0.42, maxX: VX + 0.45, minZ: VZ - 0.55, maxZ: VZ + 0.55 });
  }

  // a warm little light under the canopy so the cart is a bright spot on the pavement
  // the cart's bulb was hot enough to blow out the counter and the canopy pole it hangs from: the
  // details around the cart were losing to it. Half the punch, a wider reach, so it lights the stand
  // without burning it.
  const cartLamp = new THREE.PointLight(0xffc07a, 4.2, 11, 2);
  cartLamp.position.set(CART.x - 0.4, 2.3, CART.z);
  root.add(cartLamp);

  // steam off the cart: five soft billboards that rise from the counter to the canopy and fade out, so
  // the cart reads as cooking rather than as a parked box. Plain pale quads, not additive: on a bright
  // daytime street an additive puff washes out to nothing.
  // one radial disc stacked into a column read as a lit panel rather than smoke, so the puff texture is
  // now a wisp: five soft blobs of falling alpha stacked up the canvas, every edge fading to nothing.
  function makeSteamTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const blobs = [
      [64, 100, 50, 0.26], [50, 74, 40, 0.24], [78, 54, 34, 0.2],
      [58, 32, 26, 0.14], [72, 16, 17, 0.09],
    ];
    for (const [bx, by, br, ba] of blobs) {
      const grad = g.createRadialGradient(bx, by, 0, bx, by, br);
      grad.addColorStop(0, 'rgba(255,252,246,' + ba + ')');
      grad.addColorStop(0.45, 'rgba(250,248,244,' + (ba * 0.4).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(246,244,240,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    }
    return new THREE.CanvasTexture(c);
  }
  // three.js sprites do not survive this render path, so the puffs are plain quads turned to face the
  // road. The cart is on the east pavement, so the quads look at -x.
  const steamTex = makeSteamTex();
  const steam = [];
  for (let i = 0; i < 5; i++) {
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: steamTex, transparent: true, opacity: 0, depthWrite: false,
        side: THREE.DoubleSide, color: 0xfff0dc, toneMapped: false,
      }),
    );
    quad.rotation.y = -Math.PI / 2;
    quad.position.set(CART.x + (i % 2 ? 0.18 : -0.14), 1.5, CART.z - 0.4 + i * 0.2);
    quad.scale.setScalar(0.5);
    root.add(quad);
    steam.push({ sp: quad, phase: i / 5, off: (i - 2) * 0.16 });
  }

  if (typeof window !== 'undefined') {
    window.__cartSteam = () => ({ n: steam.length, show: steam.length ? steam[0].sp.visible : false,
      y: steam.map((q) => +q.sp.position.y.toFixed(2)), o: steam.map((q) => +q.sp.material.opacity.toFixed(2)) });
    window.__cartSteamShow = (v) => { for (const q of steam) q.sp.visible = !!v; return steam.length ? steam[0].sp.visible : false; };
  }

  // ---------------- a produce stand outside the deli ----------------
  // The deli sold its stock through the window and nothing stood on the pavement in front of it. A
  // trestle of three crates now sits against the wall past the door - oranges, greens and reds at waist
  // height, which is the one place on this pavement with fruit colours in it. Fixed spot, no rng draws.
  {
    const SX = -10.85;
    const SZ = -20.9;
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4c2c, roughness: 0.88, metalness: 0.04 });
    const legs = [];
    const tops = [];
    tops.push({ geo: new THREE.BoxGeometry(0.62, 0.06, 1.52), matrix: new THREE.Matrix4().makeTranslation(SX, 0.82, SZ) });
    for (const dz of [-0.68, 0.68]) {
      for (const dx of [-0.24, 0.24]) {
        legs.push({ geo: new THREE.BoxGeometry(0.06, 0.82, 0.06), matrix: new THREE.Matrix4().makeTranslation(SX + dx, 0.41, SZ + dz) });
      }
      tops.push({ geo: new THREE.BoxGeometry(0.5, 0.05, 0.05), matrix: new THREE.Matrix4().makeTranslation(SX, 0.3, SZ + dz) });
    }
    const frame = new THREE.Mesh(mergeGeoms(legs.concat(tops)), woodMat);
    frame.castShadow = true;
    frame.receiveShadow = true;
    root.add(frame);
    // three crates, and the fruit heaped in them
    const crateParts = [];
    const fruit = { orange: [], green: [], red: [] };
    const crateZ = [SZ - 0.5, SZ, SZ + 0.5];
    const kinds = ['orange', 'green', 'red'];
    const fruitCol = { orange: 0xd4762c, green: 0x6f9a3e, red: 0xa8342a };
    crateZ.forEach((cz, i) => {
      crateParts.push({ geo: new THREE.BoxGeometry(0.42, 0.17, 0.42), matrix: new THREE.Matrix4().makeTranslation(SX, 0.93, cz) });
      const kind = kinds[i % 3];
      for (let n = 0; n < 6; n++) {
        const g = new THREE.SphereGeometry(0.052, 6, 5);
        fruit[kind].push({
          geo: g,
          matrix: new THREE.Matrix4().makeTranslation(
            SX - 0.12 + (n % 3) * 0.12 + (n > 2 ? 0.03 : 0), 1.03, cz - 0.12 + (n % 2) * 0.16 + (n > 3 ? 0.06 : 0),
          ),
        });
      }
    });
    const crates = new THREE.Mesh(mergeGeoms(crateParts), new THREE.MeshStandardMaterial({ color: 0x8a6a3c, roughness: 0.9, metalness: 0.03 }));
    crates.castShadow = true;
    root.add(crates);
    for (const kind of Object.keys(fruit)) {
      const m = new THREE.Mesh(mergeGeoms(fruit[kind]), new THREE.MeshStandardMaterial({
        color: fruitCol[kind], roughness: 0.72, metalness: 0.02, emissive: fruitCol[kind], emissiveIntensity: 0.12,
      }));
      m.castShadow = true;
      root.add(m);
    }
    // a little chalk price card leaning on the middle crate
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.2, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.95 }));
    card.position.set(SX - 0.22, 1.12, SZ);
    card.rotation.z = 0.12;
    root.add(card);
    colliders.push({ minX: SX - 0.35, maxX: SX + 0.35, minZ: SZ - 0.78, maxZ: SZ + 0.78 });
  }

  // ---------------- a news kiosk on the east pavement ----------------
  // The east pavement between the food cart and the bus shelter was a bare walk with nothing to walk up
  // to. A newspaper kiosk stands there now: a dark green booth with a lit window of magazines and a
  // lettered fascia over it, so that stretch has a bright thing at chest height. Fixed spot, no rng
  // draws, no new light, one collider.
  {
    const KX = 9.2;
    const KZ = 12.5;
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x27453a, roughness: 0.72, metalness: 0.12 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x151a1e, roughness: 0.6, metalness: 0.35 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.1, 1.9), bodyMat);
    body.position.set(KX, 1.05, KZ);
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 2.2), trimMat);
    roof.position.set(KX, 2.18, KZ);
    roof.castShadow = true;
    root.add(roof);
    // the window: a drawn grid of magazine covers, unlit so it reads at dusk
    const c = document.createElement('canvas');
    c.width = 160; c.height = 100;
    const g = c.getContext('2d');
    g.fillStyle = '#0b0e12'; g.fillRect(0, 0, 160, 100);
    const covers = ['#e0503c', '#3f8fd0', '#e8c23c', '#79c07a', '#c07ad0', '#dfe3e8'];
    for (let r = 0; r < 3; r++) {
      for (let k = 0; k < 5; k++) {
        const i = r * 5 + k;
        g.fillStyle = covers[i % covers.length];
        g.fillRect(6 + k * 30, 6 + r * 30, 25, 24);
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.fillRect(6 + k * 30, 6 + r * 30, 25, 5);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.95),
      new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    face.position.set(KX - 0.755, 1.42, KZ);
    face.rotation.y = -Math.PI / 2;
    root.add(face);
    // the ledge you lean on, and the fascia over the window
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 1.66), trimMat);
    ledge.position.set(KX - 0.85, 0.98, KZ);
    ledge.castShadow = true;
    root.add(ledge);
    const fc = document.createElement('canvas');
    fc.width = 192; fc.height = 40;
    const fg = fc.getContext('2d');
    fg.fillStyle = '#0d1014'; fg.fillRect(0, 0, 192, 40);
    fg.fillStyle = '#ffd9a0';
    fg.font = 'bold 26px system-ui, Helvetica, Arial, sans-serif';
    fg.textAlign = 'center'; fg.textBaseline = 'middle';
    fg.fillText('NEWS', 96, 22);
    const ftex = new THREE.CanvasTexture(fc);
    ftex.colorSpace = THREE.SRGBColorSpace;
    const fascia = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.36),
      new THREE.MeshBasicMaterial({ map: ftex, toneMapped: false }));
    fascia.position.set(KX - 0.76, 2.0, KZ);
    fascia.rotation.y = -Math.PI / 2;
    root.add(fascia);
    colliders.push({ minX: KX - 0.9, maxX: KX + 0.75, minZ: KZ - 0.95, maxZ: KZ + 0.95 });
  }

  // ---------------- washing lines across the street ----------------
  // The band above the shops was cables and lit windows and nothing human: nobody on this street looked
  // like they lived above it. Five lines of washing hang between the walls below the cables, so the
  // floors over the shops read as flats. Fixed z list and fixed garments, no rng draws, merged into one
  // mesh for the lines and one per cloth colour.
  {
    const faceX = ROAD_HALF + 5.2;
    const lines = [-20, 4, 26, 50, -44];
    const wireParts = [];
    const clothByCol = [[], [], [], [], []];
    const clothCols = [0xe8e4dc, 0x9fc4dd, 0xc4595a, 0xe0c56a, 0x8fae86];
    for (let i = 0; i < lines.length; i++) {
      const z = lines[i];
      const yTop = 7.9 + (i % 3) * 0.5;
      const sag = 0.75;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(faceX, yTop, z),
        new THREE.Vector3(0, yTop - sag, z + ((i % 2) ? 0.3 : -0.3)),
        new THREE.Vector3(-faceX, yTop, z),
      ]);
      wireParts.push({ geo: new THREE.TubeGeometry(curve, 12, 0.028, 4, false) });
      for (let k = 0; k < 7; k++) {
        const x = faceX - (0.10 + k * 0.13) * faceX * 2;
        const y = yTop - sag * (1 - Math.pow(x / faceX, 2));
        const w = 0.46 + ((i + k) % 3) * 0.1;
        const h = 0.68 + ((i * 2 + k) % 3) * 0.16;
        clothByCol[(i + k) % 5].push({
          geo: new THREE.PlaneGeometry(w, h),
          matrix: new THREE.Matrix4().makeTranslation(x, y - h / 2 - 0.03, z + (k % 2 ? 0.05 : -0.05)),
        });
      }
    }
    const wires = new THREE.Mesh(mergeGeoms(wireParts), new THREE.MeshStandardMaterial({
      color: 0x1a1c20, roughness: 0.9, metalness: 0.05,
    }));
    root.add(wires);
    for (let c = 0; c < clothByCol.length; c++) {
      if (!clothByCol[c].length) continue;
      const m = new THREE.Mesh(mergeGeoms(clothByCol[c]), new THREE.MeshStandardMaterial({
        color: clothCols[c], roughness: 0.95, metalness: 0.0,
        side: THREE.DoubleSide, emissive: clothCols[c], emissiveIntensity: 0.14,
      }));
      m.castShadow = false;
      root.add(m);
    }
  }

  // ---------------- a manhole venting in the road ----------------
  // The road was the one surface with nothing on it but the traffic: the covers sat flat and dead. The
  // cover at (1.6, -24) - the cover loop puts one there - now vents a slow plume. Five puffs, each two
  // crossed quads so it reads from either pavement, unlit pale quads like the cart's steam, rising
  // 2.5 m and fading out as they go. Fixed position, no rng draws.
  const vent = [];
  {
    const VX = 1.6;
    const VZ = -24;
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      for (const a of [0, Math.PI / 2]) {
        const quad = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({
            map: steamTex, transparent: true, opacity: 0, depthWrite: false,
            side: THREE.DoubleSide, color: 0xe9eef2, toneMapped: false,
          }),
        );
        quad.rotation.y = a;
        g.add(quad);
      }
      g.position.set(VX, 0.12, VZ);
      root.add(g);
      vent.push({ g, phase: i / 5, off: (i - 2) * 0.14, quads: g.children });
    }
  }

  // ---------------- a sign with a dying tube ----------------
  // Every sign on the street burned steady, which made the row read as a texture instead of electrics.
  // One fixed sign - the one nearest z 30, picked by index arithmetic, no rng - stutters on a 9 s
  // cycle. A tube on its way out does not dim politely: it blacks out in three short stabs, comes
  // back, then drops out for half a second. The material colour is scaled, so the whole board goes.
  let flickerSign = null;
  {
    let best = Infinity;
    for (const sm of signMeshes) {
      const d = Math.abs(sm.z - 30);
      if (d < best) { best = d; flickerSign = sm; }
    }
  }
  let flickerT = 0;
  const flickerValue = (t) => {
    const c = t % 9;
    if (c < 5.4) return 1;
    if (c < 5.55) return 0.04;
    if (c < 5.67) return 1;
    if (c < 5.82) return 0.04;
    if (c < 5.94) return 1;
    if (c < 6.09) return 0.04;
    if (c < 6.21) return 0.85;
    if (c < 6.7) return 0.03;
    if (c < 6.82) return 0.5;
    if (c < 6.95) return 0.03;
    return 1;
  };

  // ---------------- runtime ----------------
  // The junction light actually cycles: cars get the green, then the red, and the people crossing at
  // that corner walk on the red. Fixed timings, no rng, so the layout sequence is untouched.
  const SIGNAL = { period: 26, green: 16, amber: 2 };
  const signal = { t: 6, state: 'green' };
  function paintSignal(state) {
    redMat.color.setHex(state === 'red' ? 0xff3a2e : 0x2a0f0c);
    amberMat.color.setHex(state === 'amber' ? 0xffb43a : 0x2a1f10);
    greenMat.color.setHex(state === 'green' ? 0x2eff7a : 0x0f2a18);
  }
  // the lamps start on the state the light is actually in: before this, the first ten seconds of every
  // load showed a red lamp while the junction was green, and the cars drove through it.
  paintSignal(signal.state);
  function updateSignal(dt) {
    signal.t = (signal.t + dt) % SIGNAL.period;
    const next = signal.t < SIGNAL.green ? 'green' : (signal.t < SIGNAL.green + SIGNAL.amber ? 'amber' : 'red');
    if (next === signal.state) return;
    signal.state = next;
    paintSignal(next);
    paintPed(next);
  }

  // ---------------- pedestrian signal at the zebra ----------------
  // The crossing had a ticker you could hear and nothing you could look at: no head telling you when to
  // step off. A post at each kerb now carries a red man over a green man, lit from the same state the
  // junction light is in (the people walk on red), so the beeper has a face. Fixed positions, no rng.
  const pedRedMat = new THREE.MeshStandardMaterial({ color: 0x2a0f0c, emissive: 0x2a0f0c, emissiveIntensity: 1.35, roughness: 0.6 });
  const pedGreenMat = new THREE.MeshStandardMaterial({ color: 0x0f2a18, emissive: 0x0f2a18, emissiveIntensity: 1.35, roughness: 0.6 });
  function paintPed(state) {
    const walk = state === 'red';
    pedRedMat.color.setHex(walk ? 0x2a0f0c : 0xff3a2e);
    pedRedMat.emissive.setHex(walk ? 0x2a0f0c : 0xff3a2e);
    pedGreenMat.color.setHex(walk ? 0x2eff7a : 0x0f2a18);
    pedGreenMat.emissive.setHex(walk ? 0x2eff7a : 0x0f2a18);
  }
  {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.5, metalness: 0.6 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.6, metalness: 0.3 });
    for (const s of [-1, 1]) {
      const px = s * 7.15;
      const pz = 14.3;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 2.72, 8), postMat);
      post.position.set(px, 1.36, pz);
      post.castShadow = true;
      root.add(post);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.92, 0.24), headMat);
      head.position.set(px, 2.92, pz);
      head.castShadow = true;
      root.add(head);
      // the lenses run through the head on both faces, so the signal reads from either pavement
      const red = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), pedRedMat);
      red.position.set(px, 3.14, pz);
      root.add(red);
      const green = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), pedGreenMat);
      green.position.set(px, 2.7, pz);
      root.add(green);
      colliders.push({ minX: px - 0.16, maxX: px + 0.16, minZ: pz - 0.16, maxZ: pz + 0.16 });
    }
    paintPed(signal.state);
  }

  const tmp = new THREE.Vector3();
  // A single non-finite light value poisons the whole lighting sum in the shader, which showed up as
  // "the sun went out" or a fully white frame on some loads. Keep every light's numbers sane.
  const allLights = [sun, hemi, fill];
  function sanitizeLights() {
    for (const l of allLights.concat(lampLights)) {
      if (!Number.isFinite(l.intensity)) l.intensity = l === sun ? 2.6 : l === hemi ? 0.8 : l === fill ? 0.45 : 0;
      // A single frame with a negative dt used to drive a lamp's damped intensity to about -1e12.
      // One absurd light value makes the whole lighting sum blow out, which is the white frame.
      const cap = l === sun ? 6 : l === hemi ? 3 : l === fill ? 3 : 60;
      if (l.intensity > cap) l.intensity = cap;
      if (l.intensity < 0) l.intensity = 0;
      const p = l.position;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) p.set(0, 8, 0);
      if (l.isSpotLight && l.target) {
        const t = l.target.position;
        if (!Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.z)) t.set(0, 0, 12);
      }
    }
  }
  // ---------------- street bins ----------------
  // The pavement had no litter furniture at all: you could walk the whole block and never see a bin.
  // Five on fixed spots by the kerb (a fixed list, no rng draws), dark green with a black lid, so the kerb
  // line reads as a street and not as a corridor.
  const binsGroup = new THREE.Group();
  binsGroup.name = 'bins';
  {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4a7361, roughness: 0.75, emissive: 0x1c2b24 });
    const lidMat = new THREE.MeshStandardMaterial({ color: 0x2b3138, roughness: 0.6, emissive: 0x121619 });
    const bagMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.95, emissive: 0x0a0b0d });
    const bodyGeo = new THREE.CylinderGeometry(0.235, 0.205, 0.66, 12);
    const lidGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.07, 12);
    const bagGeo = new THREE.SphereGeometry(0.2, 8, 6);
    // the bin that stood at 7.15/41.5 sat in the middle of the opening frame and hid the road behind
    // it; same bin, moved along the pavement out of the camera's centre line
    const binSpots = [[7.15, 14.0], [8.65, 45.8], [-7.15, -3.0], [-7.15, 26.0], [8.85, 17.0]];
    for (let i = 0; i < binSpots.length; i++) {
      const [bx, bz] = binSpots[i];
      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 0.33;
      g.add(body);
      const lid = new THREE.Mesh(lidGeo, lidMat);
      lid.position.y = 0.695;
      g.add(lid);
      if (i === 1) { // one bin has a bag leaning against it, so the row does not read as a set of copies
        const bag = new THREE.Mesh(bagGeo, bagMat);
        bag.scale.set(1, 0.85, 1.05);
        bag.position.set(-0.42, 0.17, 0.1);
        g.add(bag);
      }
      g.position.set(bx, 0.24, bz);
      g.rotation.y = (bx + bz) * 0.5;
      binsGroup.add(g);
    }
  }
  buildingGroup.add(binsGroup);
  if (typeof window !== 'undefined') {
    window.__bins = () => ({ n: binsGroup.children.length, show: binsGroup.visible });
    window.__binsShow = (v) => { binsGroup.visible = !!v; return binsGroup.visible; };
  }

  // ---------------- birds over the street ----------------
  // The sky was a flat gradient with nothing crossing it. A loose flock crosses the block every so
  // often at roof height: dark silhouettes against the dusk, which is the one place a thin shape still
  // reads at 30 m. Positions come from a fixed table (no rng draws), so the street stays deterministic.
  const flock = new THREE.Group();
  flock.name = 'flock';
  const flockBirds = [];
  {
    const birdMat = new THREE.MeshStandardMaterial({ color: 0x22242a, roughness: 0.9, emissive: 0x0c0d10 });
    const wingGeo = new THREE.BoxGeometry(0.62, 0.05, 0.22);
    const bodyGeo = new THREE.BoxGeometry(0.16, 0.12, 0.5);
    const offsets = [[0, 0, 0], [-1.6, 0.5, 1.2], [1.7, -0.4, 1.5], [-3.1, 1.1, 2.6], [3.2, 0.8, 2.9],
      [-1.1, 1.7, 3.9], [1.3, -1.2, 4.2], [-4.6, 0.2, 4.6], [4.9, -0.7, 5.1], [-2.6, 2.0, 6.0]];
    for (let i = 0; i < offsets.length; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, birdMat);
      g.add(body);
      const wings = [];
      for (const sx of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(sx * 0.08, 0, 0);
        const w = new THREE.Mesh(wingGeo, birdMat);
        w.position.x = sx * 0.31;
        pivot.add(w);
        g.add(pivot);
        wings.push({ pivot, sx });
      }
      g.position.set(offsets[i][0], offsets[i][1], offsets[i][2]);
      flock.add(g);
      flockBirds.push({ g, wings, phase: (i * 0.7) % 6.28 });
    }
    flock.position.set(-2.0, 15.5, -70);
    root.add(flock);
  }
  if (typeof window !== 'undefined') {
    window.__flock = () => ({ n: flockBirds.length, show: flock.visible,
      x: +flock.position.x.toFixed(1), y: +flock.position.y.toFixed(1), z: +flock.position.z.toFixed(1) });
    window.__flockShow = (v) => { flock.visible = !!v; return flock.visible; };
    window.__flockTo = (z) => { flock.position.z = z; return flock.position.z; };
    window.__flockAt = (t) => { flockT = Math.max(0, Math.min(0.98, t)) * 34; return flockT; };
  }
  let flockT = 0;
  function updateFlock(dt) {
    flockT += dt;
    // a pass takes 34 s: in from the far end, across the block, out again, then a pause before the next
    const cycle = 34;
    const t = (flockT % (cycle + 14)) / cycle;
    if (t > 1) { flock.visible = false; return; }
    flock.visible = true;
    flock.position.z = -95 + t * 190;
    flock.position.x = -2.0 + Math.sin(t * 3.1) * 3.5;
    flock.position.y = 15.5 + Math.sin(t * 2.2) * 1.6;
    for (const b of flockBirds) {
      b.phase += dt * 9.0;
      const flap = Math.sin(b.phase) * 0.75;
      for (const w of b.wings) w.pivot.rotation.z = w.sx * flap;
    }
  }

  // ---------------- parked mopeds ----------------
  // Nothing on the block was parked by a person: every wheel on the street belonged to a car or the
  // delivery scooter moving down the lane. Two mopeds now stand against the kerb on fixed spots (a fixed
  // list, no rng draws), turned a little off the kerb line the way people leave them.
  const mopedGroup = new THREE.Group();
  mopedGroup.name = 'mopeds';
  {
    const paint = new THREE.MeshStandardMaterial({ color: 0x9c3b32, roughness: 0.55, metalness: 0.15, emissive: 0x1a0a09 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.95, emissive: 0x0a0b0d });
    const metal = new THREE.MeshStandardMaterial({ color: 0x8b9199, roughness: 0.42, metalness: 0.5, emissive: 0x14171a });
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x2b3138, roughness: 0.7, emissive: 0x0e1114 });
    const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.07, 14);
    const spots = [[7.0, 30.5, 0.34], [-7.05, 8.0, -2.7]];
    for (const [mx, mz, yaw] of spots) {
      const g = new THREE.Group();
      for (const wz of [0.48, -0.48]) {
        const w = new THREE.Mesh(wheelGeo, rubber);
        w.rotation.z = Math.PI / 2;
        w.position.set(0, 0.24, wz);
        g.add(w);
      }
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.34, 0.95), paint);
      body.position.set(0, 0.52, 0);
      g.add(body);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.5), rubber);
      seat.position.set(0, 0.74, -0.08);
      g.add(seat);
      const bars = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.045), metal);
      bars.position.set(0, 0.96, 0.42);
      g.add(bars);
      const fork = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.06), metal);
      fork.position.set(0, 0.7, 0.46);
      fork.rotation.x = 0.18;
      g.add(fork);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.34), boxMat);
      box.position.set(0, 0.74, -0.56);
      g.add(box);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.06),
        new THREE.MeshStandardMaterial({ color: 0xd8d2c0, emissive: 0x6a6552, roughness: 0.4 }));
      lamp.position.set(0, 0.92, 0.5);
      g.add(lamp);
      g.position.set(mx, 0.24, mz);
      g.rotation.y = yaw;
      mopedGroup.add(g);
    }
  }
  buildingGroup.add(mopedGroup);
  if (typeof window !== 'undefined') {
    window.__mopeds = () => ({ n: mopedGroup.children.length, show: mopedGroup.visible });
    window.__mopedsShow = (v) => { mopedGroup.visible = !!v; return mopedGroup.visible; };
  }

  // ---------------- pigeons ----------------
  // The pavement had nothing small and alive on it. Eight pigeons on the kerb that lift off when you get
  // close, on fixed spots taken from the building index (no rng), so the street stays deterministic.
  const pigeons = [];
  {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x9aa0ab, roughness: 0.85, emissive: 0x23262c });
    const headMat = new THREE.MeshStandardMaterial({ color: 0x5b6069, roughness: 0.8, emissive: 0x1c1f24 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xb0b6c0, roughness: 0.9, emissive: 0x282c33 });
    const spots = [[8.45, 22.5], [8.6, 21.0], [8.4, 19.6], [-8.45, 12.0], [-8.6, 10.4], [-8.4, -18.0], [8.5, 44.0], [-8.5, 36.0]];
    for (const [px, pz] of spots) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), bodyMat);
      body.scale.set(1, 0.9, 1.45);
      body.position.y = 0.1;
      g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.05, 7, 5), headMat);
      head.position.set(0, 0.19, 0.1);
      g.add(head);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.12), wingMat);
      tail.position.set(0, 0.11, -0.15);
      g.add(tail);
      const wings = [];
      for (const sx of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(sx * 0.05, 0.13, 0);
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.022, 0.11), wingMat);
        wing.position.x = sx * 0.05;
        pivot.add(wing);
        g.add(pivot);
        wings.push({ pivot, sx });
      }
      g.name = 'pigeon';
      g.scale.setScalar(2.0); // a 17 cm body is two pixels at walking distance; a chunky pigeon reads
      g.position.set(px, 0.24, pz);
      g.rotation.y = (px + pz) * 0.7;
      buildingGroup.add(g);
      pigeons.push({ g, wings, state: 'ground', t: 0, bob: (px * 3 + pz) % 6.28, vx: 0, vz: 0 });
    }
  }
  function updatePigeons(dt, focus) {
    for (const p of pigeons) {
      if (p.state === 'gone') continue;
      if (p.state === 'ground') {
        p.bob += dt * 2.2;
        p.g.position.y = 0.24 + Math.sin(p.bob) * 0.006;
        p.g.rotation.y += Math.sin(p.bob * 0.6) * dt * 0.5;
        for (const w of p.wings) w.pivot.rotation.z = -w.sx * 1.15; // folded down against the body, not a plank
        if (!focus) continue;
        const dx = p.g.position.x - focus.x;
        const dz = p.g.position.z - focus.z;
        if (dx * dx + dz * dz < 10.24) {
          p.state = 'flying';
          p.t = 0;
          const len = Math.hypot(dx, dz) || 1;
          p.vx = (dx / len) * 1.6;
          p.vz = (dz / len) * 1.6;
          p.g.rotation.y = Math.atan2(dx, dz);
        }
      } else {
        p.t += dt;
        p.g.position.y += (1.9 + p.t * 1.6) * dt;
        p.g.position.x += p.vx * dt;
        p.g.position.z += p.vz * dt;
        const flap = Math.sin(p.t * 34) * 1.15;
        for (const w of p.wings) w.pivot.rotation.z = w.sx * flap;
        if (p.t > 3.2) { p.state = 'gone'; p.g.visible = false; }
      }
    }
  }

  function update(dt, focus) {
    updatePigeons(dt, focus);
    updateFlock(dt);
    sanitizeLights();
    updateSignal(dt);
    // the barber pole: the stripe climbs, which is the whole point of it
    if (barberMat) barberMat.map.offset.y = (barberMat.map.offset.y + dt * 0.32) % 1;
    // the failing sign: three stabs and a dropout every nine seconds
    flickerT += dt;
    if (flickerSign) flickerSign.mesh.material.color.setScalar(flickerValue(flickerT));
    // the cart's steam: each billboard rises, swells and fades on its own phase
    for (const s of steam) {
      s.phase = (s.phase + dt * 0.3) % 1;
      const k = s.phase;
      // one column, counter to sky: it used to stop under the canopy, so the only part the eye ever got
      // was the part in front of a lit shopfront. Now it keeps climbing past the red canopy and dies
      // against the dark building above, which is where steam actually reads at night.
      s.sp.position.y = 1.4 + k * 3.3;
      // it leans out over the pavement as it climbs, so by the time it reaches canopy height it is in
      // front of the canopy edge and not hidden behind it from a camera at eye level.
      s.sp.position.x = CART.x - 0.1 - k * 2.3;
      s.sp.position.z = CART.z - 0.4 + s.off + k * 0.4;
      const w = 0.62 + k * 1.85;
      s.sp.scale.set(w, w, w);
      s.sp.material.opacity = Math.sin(Math.PI * Math.min(1, k * 1.06)) * 0.62;
    }
    // the manhole plume: slow, wide, leaning a little as it rises
    for (const v of vent) {
      v.phase = (v.phase + dt * 0.19) % 1;
      const k = v.phase;
      v.g.position.set(1.6 - k * 0.5, 0.12 + k * 2.5, -24 + v.off + k * 0.26);
      const w = 1.75 - k * 1.05;
      v.g.scale.set(w, w, w);
      const op = Math.sin(Math.PI * Math.min(1, k * 1.15)) * 0.22;
      for (const q of v.quads) q.material.opacity = op;
    }
    // the televisions: a bright cut, a dim cut, and the flicker of the picture between them
    if (tvWindows.length) {
      const t = catT;
      for (const w of tvWindows) {
        const a = Math.sin(t * 6.1 + w.phase);
        const b = Math.sin(t * 2.3 + w.phase * 1.7);
        const c = Math.sin(t * 13.7 + w.phase * 0.6);
        w.mat.emissiveIntensity = 1.05 + 0.5 * (0.5 + 0.5 * a) * (0.6 + 0.4 * b) + 0.16 * c;
        // somebody moving about behind the glass: a slow drift across the pane, then the room is empty
        // again. Faded in and out at the frame edges so a body never shows up on the wall beside the
        // window, and the pane dims where it stands.
        if (w.sil) {
          const period = 18 + w.phase * 2;
          const walk = 5.2 / period;
          const k = w.force != null ? w.force * walk : (((t + w.phase * 6.1) % period) / period);
          if (k < walk) {
            const u = Math.max(0, Math.min(1, k / walk));
            w.sil.visible = true;
            w.sil.position.z = w.homeZ + 0.3 - u * 0.6;
            w.silMat.opacity = Math.min(1, Math.min(u, 1 - u) / 0.22);
            w.mat.emissiveIntensity *= 1 - 0.5 * Math.sin(Math.PI * u);
          } else {
            w.sil.visible = false;
          }
        }
      }
    }
    // the roadworks lamp: a slow amber flash, the way a barrier lamp sits and blinks all night
    if (rwAmberMat) {
      rwAmberT = (rwAmberT + dt) % 2.4;
      const k = rwAmberT < 0.55 ? Math.sin((rwAmberT / 0.55) * Math.PI) : 0;
      rwAmberMat.emissiveIntensity = 0.18 + 2.4 * k * k;
    }
    // the cat's tail swings slow enough that it reads as a cat rather than a metronome
    if (catTail) {
      catT += dt;
      catTail.rotation.y = Math.sin(catT * 0.85) * 0.5;
      catTail.rotation.x = Math.sin(catT * 1.31 + 1.1) * 0.16;
    }
    // move the sun's shadow frustum with the action
    sun.target.position.set(focus.x, 0, focus.z);
    sun.position.copy(SUN_DIR).multiplyScalar(120).add(new THREE.Vector3(focus.x, 0, focus.z));

    // re-home the point lights to the nearest lamps
    const order = lamps
      .map((p) => ({ p, d: p.distanceToSquared(focus) }))
      .sort((a, b) => a.d - b.d);
    for (let i = 0; i < lampLights.length; i++) {
      const light = lampLights[i];
      const pick = order[i];
      if (!pick) { light.intensity = 0; continue; }
      light.position.copy(pick.p);
      light.position.y -= 0.35;
      const fade = clamp(1 - (Math.sqrt(pick.d) - 12) / 26, 0, 1);
      light.intensity = clamp(damp(light.intensity, 26 * fade, 6, Math.max(0, Math.min(dt, 0.1))), 0, 40);
    }
  }

  // Static scenery merge, layer by layer: only OPAQUE meshes under an unnamed group. The light on the
  // road (lamp pools, shop spill, the wet sheen) is additive and transparent, and merging that layer
  // is what dimmed the asphalt in the first attempt, so it is left alone here.
  const mergeStats = mergeByMaterial(root, (mesh) => {
    const m = mesh.material;
    if (!m || m.transparent || m.blending !== THREE.NormalBlending) return true;
    if (m.isShaderMaterial) return true;
    let n = mesh.parent;
    while (n && n !== root) {
      if (n.name) return true;
      n = n.parent;
    }
    return false;
  });
  if (typeof window !== 'undefined') window.__merged = () => mergeStats;

  return {
    root, colliders, lamps, sun, sky, update, SUN_DIR, shops, benchSpots, refreshEnv,
    signal: () => signal.state, signalZ: -44, cart: CART,
    bins: () => ({ n: binsGroup.children.length, show: binsGroup.visible,
      list: binsGroup.children.map((g) => ({ x: +g.position.x.toFixed(2), z: +g.position.z.toFixed(2) })) }),
    binsShow: (v) => { binsGroup.visible = !!v; return binsGroup.visible; },
    pigeons: () => pigeons.map((p) => ({ s: p.state, y: +p.g.position.y.toFixed(2), x: +p.g.position.x.toFixed(1), z: +p.g.position.z.toFixed(1) })),
    cat: () => ({ x: CAT.x, z: CAT.z, yaw: CAT.yaw, tail: catTail ? +catTail.rotation.y.toFixed(3) : null }),
    tvs: () => tvWindows.map((w) => ({ e: +w.mat.emissiveIntensity.toFixed(2),
      sil: w.sil && w.sil.visible ? +w.sil.position.z.toFixed(2) : null,
      op: w.sil ? +w.silMat.opacity.toFixed(2) : null })),
    tvSilSet: (i, u) => { const w = tvWindows[i]; if (w) w.force = (u === null || u === undefined) ? null : u; },
    roadworks: () => ({ x: ROADWORKS.x, z: ROADWORKS.z, flash: rwAmberMat ? +rwAmberMat.emissiveIntensity.toFixed(2) : null }),
    flicker: () => ({ z: flickerSign ? flickerSign.z : null, side: flickerSign ? flickerSign.side : null, v: +flickerValue(flickerT).toFixed(2) }),
    flickerSet: (t) => { flickerT = t; },
    barber: () => ({ on: !!barberMat, off: barberMat ? +barberMat.map.offset.y.toFixed(3) : null, x: barberPos ? +barberPos.x.toFixed(2) : null, z: barberPos ? +barberPos.z.toFixed(2) : null }),
  };
}

// PMREM needs a renderer; main.js hands one over before building the world.
let _renderer = null;
export function setRendererForPMREM(r) { _renderer = r; }
function rendererForPMREM() { return _renderer; }

function makeShopfront() {
  const S = 256;
  const albedo = document.createElement('canvas');
  albedo.width = albedo.height = S;
  const emis = document.createElement('canvas');
  emis.width = emis.height = S;
  const a = albedo.getContext('2d');
  const e = emis.getContext('2d');
  const rng = mulberry32(4242);
  a.fillStyle = '#191c22';
  a.fillRect(0, 0, S, S);
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);

  // sign band on top
  const signH = 52;
  a.fillStyle = '#101318';
  a.fillRect(0, 0, S, signH);
  const signColors = ['#ff8a3d', '#4fc3ff', '#ff5f7e', '#ffd166', '#7cf0a8'];
  const sc = signColors[Math.floor(rng() * signColors.length)];
  e.fillStyle = sc;
  e.globalAlpha = 0.85;
  e.fillRect(14, 12, S - 28, signH - 26);
  e.globalAlpha = 1;
  a.fillStyle = sc;
  a.globalAlpha = 0.35;
  a.fillRect(14, 12, S - 28, signH - 26);
  a.globalAlpha = 1;

  // glazing
  const glassTop = signH + 10;
  const glassH = S - glassTop - 18;
  a.fillStyle = '#0b0e13';
  a.fillRect(10, glassTop, S - 20, glassH);
  const grad = e.createLinearGradient(0, glassTop, 0, glassTop + glassH);
  grad.addColorStop(0, 'rgba(255,214,160,0.95)');
  grad.addColorStop(0.55, 'rgba(255,186,120,0.72)');
  grad.addColorStop(1, 'rgba(255,150,90,0.35)');
  e.fillStyle = grad;
  e.fillRect(12, glassTop + 2, S - 24, glassH - 4);
  // mullions
  e.fillStyle = 'rgba(0,0,0,0.85)';
  a.fillStyle = 'rgba(0,0,0,0.85)';
  for (let x = 12 + 62; x < S - 12; x += 62) {
    e.fillRect(x, glassTop, 5, glassH);
    a.fillRect(x, glassTop, 5, glassH);
  }
  // silhouettes of shelves inside
  e.fillStyle = 'rgba(0,0,0,0.45)';
  for (let i = 0; i < 14; i++) {
    e.fillRect(16 + rng() * (S - 40), glassTop + 40 + rng() * (glassH - 60), 10 + rng() * 22, 4 + rng() * 10);
  }

  const mk = (c, srgb = true) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  return { map: mk(albedo), emissive: mk(emis) };
}
