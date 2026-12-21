// A shop you can actually walk into. The street wall gets a doorway, and behind it is a real room:
// floor, ceiling, shelving with goods, a counter, hanging lamps and a shopkeeper. Everything is built
// from boxes so it costs almost nothing on a phone, and the interior is lit by one point light.
import * as THREE from 'three';
import { mergeGeoms, mulberry32, makeShopSign } from './util.js';

const T = 0.3;          // wall thickness
const DOOR_HALF = 1.1;  // 2.2 m opening: the player's collision radius is 0.42, so this is comfortable


// a barber pole: diagonal red/white/blue stripes on a cylinder. Spinning it about its own axis makes
// the stripes travel up the pole, which is the whole point of the thing.
function makePoleTex() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#efe9dd';
  g.fillRect(0, 0, 64, 128);
  const cols = ['#b8362c', '#efe9dd', '#26479a', '#efe9dd'];
  const bandW = 16;
  for (let i = -10; i < 14; i++) {
    g.fillStyle = cols[((i % 4) + 4) % 4];
    g.beginPath();
    const x0 = i * bandW;
    g.moveTo(x0, 0);
    g.lineTo(x0 + bandW, 0);
    g.lineTo(x0 + bandW + 64, 128);
    g.lineTo(x0 + 64, 128);
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}


// a small OPEN sign for the doorway: the shops are walk-in, and at night the thing that says so from
// across the road is a warm little sign hanging in the opening
function makeOpenTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#120f0c';
  g.fillRect(0, 0, 128, 64);
  g.strokeStyle = '#ffcf8a';
  g.lineWidth = 4;
  g.strokeRect(4, 4, 120, 56);
  g.fillStyle = '#ffd79a';
  g.font = 'bold 30px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('OPEN', 64, 34);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 2;
  return t;
}

let screenGlowTex = null;
const screenGlowMats = new Map();
let doorSpillMat = null;

// the barber's mirror had no env map to reflect, so it rendered as a flat dark panel. The glass now
// carries a drawn reflection of the room it stands in: warm at the top where the ceiling light is,
// the shelf line across the middle, and a cool dark falloff at the bottom.
let mirrorTex = null;
function barberMirrorTex() {
  if (mirrorTex) return mirrorTex;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g2 = c.getContext('2d');
  const grad = g2.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#8a7a66');
  grad.addColorStop(0.34, '#5d5348');
  grad.addColorStop(0.52, '#4a4239');
  grad.addColorStop(0.72, '#2a241d');
  grad.addColorStop(1, '#171310');
  g2.fillStyle = grad;
  g2.fillRect(0, 0, 64, 128);
  // the ceiling panel, reflected near the top of the glass
  const lamp = g2.createRadialGradient(32, 22, 1, 32, 22, 22);
  lamp.addColorStop(0, 'rgba(255,232,196,0.95)');
  lamp.addColorStop(0.5, 'rgba(255,214,160,0.35)');
  lamp.addColorStop(1, 'rgba(255,200,140,0)');
  g2.fillStyle = lamp;
  g2.fillRect(0, 0, 64, 64);
  // the shelf of bottles, smeared across the middle
  g2.fillStyle = 'rgba(196,206,214,0.13)';
  g2.fillRect(0, 74, 64, 5);
  for (let i = 0; i < 5; i++) {
    const bx = 6 + i * 12;
    g2.fillStyle = ['rgba(160,190,210,0.20)', 'rgba(226,212,186,0.18)', 'rgba(190,120,90,0.16)'][i % 3];
    g2.fillRect(bx, 62, 5, 14);
  }
  mirrorTex = new THREE.CanvasTexture(c);
  mirrorTex.colorSpace = THREE.SRGBColorSpace;
  return mirrorTex;
}

// one soft radial falloff, drawn once and shared by every glow quad in every shop
function radialGlowTex() {
  if (screenGlowTex) return screenGlowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g2 = c.getContext('2d');
  const grad = g2.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.3)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = grad;
  g2.fillRect(0, 0, 64, 64);
  screenGlowTex = new THREE.CanvasTexture(c);
  screenGlowTex.colorSpace = THREE.SRGBColorSpace;
  return screenGlowTex;
}

export function buildShop(opts) {
  const { side, zc, width, depth, height, faceX, signTex, tint, name } = opts;
  const rng = mulberry32(Math.floor(Math.abs(zc) * 37 + (side > 0 ? 11 : 3)));
  const group = new THREE.Group();
  const colliders = [];

  const halfW = (width - 1.2) / 2;
  const inX = faceX + side * Math.min(6.4, depth * 0.45);
  const floorY = 0.18;
  const ceilY = 3.7;
  const span = Math.abs(inX - faceX);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8a7663, roughness: 0.9, metalness: 0.02 });
  const wallInnerMat = new THREE.MeshStandardMaterial({ color: 0xb9a58c, roughness: 0.92, metalness: 0.02 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x3c2a1e, roughness: 0.72, metalness: 0.04 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.95 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5a3d28, roughness: 0.7, metalness: 0.05 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.5, metalness: 0.7 });
  // The laundromat is lit cold: a white tiled room with five white machines under a warm bulb read as
  // a shop with the wrong light in it, and the cold spill is what makes that room read from the road.
  const coolRoom = /wash/i.test(name || '');

  // ---------- shell ----------
  // the building above the shop is built by world.js with the street's own facade material
  // floor and ceiling
  const floor = new THREE.Mesh(new THREE.BoxGeometry(span, 0.12, halfW * 2), floorMat);
  floor.position.set(faceX + side * span / 2, floorY - 0.06, zc);
  floor.receiveShadow = true;
  group.add(floor);
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(span, 0.12, halfW * 2), ceilMat);
  ceil.position.set(faceX + side * span / 2, ceilY, zc);
  group.add(ceil);

  // back wall + side walls
  const back = new THREE.Mesh(new THREE.BoxGeometry(T, ceilY - floorY, halfW * 2), wallInnerMat);
  back.position.set(inX + side * T / 2, (ceilY + floorY) / 2, zc);
  back.receiveShadow = true;
  group.add(back);
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(span, ceilY - floorY, T), wallInnerMat);
    w.position.set(faceX + side * span / 2, (ceilY + floorY) / 2, zc + s * halfW);
    w.receiveShadow = true;
    group.add(w);
    colliders.push({
      minX: Math.min(faceX, inX) - 0.1, maxX: Math.max(faceX, inX) + 0.1,
      minZ: zc + s * halfW - 0.25, maxZ: zc + s * halfW + 0.25,
    });
  }
  colliders.push({
    minX: Math.min(inX, inX + side * T) - 0.1, maxX: Math.max(inX, inX + side * T) + 0.1,
    minZ: zc - halfW, maxZ: zc + halfW,
  });

  // ---------- front wall with a doorway ----------
  const doorH = 2.55;
  const panelLen = halfW - DOOR_HALF;
  // Each side of the door is a wall with a tall window opening cut in it - a kick panel below, a narrow
  // band above and a pillar at each end - with the shop's display sitting in the opening. A recess
  // buried inside a solid panel is invisible from the pavement, which is what the first attempt did.
  const winBottom = 0.55;
  const winTop = 2.45;
  for (const s of [-1, 1]) {
    const pz = zc + s * (DOOR_HALF + panelLen / 2);
    const kick = new THREE.Mesh(new THREE.BoxGeometry(T, winBottom, panelLen), wallMat);
    kick.position.set(faceX, floorY + winBottom / 2, pz);
    kick.castShadow = true;
    kick.receiveShadow = true;
    group.add(kick);
    const band = new THREE.Mesh(new THREE.BoxGeometry(T, doorH - winTop, panelLen), wallMat);
    band.position.set(faceX, floorY + winTop + (doorH - winTop) / 2, pz);
    band.castShadow = true;
    band.receiveShadow = true;
    group.add(band);
    for (const e of [-1, 1]) {
      const pillarW = 0.16;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(T, winTop - winBottom, pillarW), wallMat);
      pillar.position.set(faceX, floorY + (winBottom + winTop) / 2, pz + e * (panelLen / 2 - pillarW / 2));
      pillar.castShadow = true;
      group.add(pillar);
    }
    colliders.push({
      minX: faceX - T / 2 - 0.05, maxX: faceX + T / 2 + 0.05,
      minZ: zc + s * DOOR_HALF, maxZ: zc + s * (DOOR_HALF + panelLen),
    });
  }
  // header above the door, and the glass either side of it
  const header = new THREE.Mesh(new THREE.BoxGeometry(T, ceilY - floorY - doorH, halfW * 2), wallMat);
  header.position.set(faceX, floorY + doorH + (ceilY - floorY - doorH) / 2, zc);
  group.add(header);

  // a sign hanging out over the pavement: the row of shopfronts was flat boards set into the wall, so
  // from the pavement the shops had nothing standing proud of them. Each shop now carries its own name
  // on a lit strip that hangs off a bracket, past the awning's front edge (the awning ends 1.5 m out at
  // 3.38 m, so a sign tucked under it was hidden from the street). The panel sits at 2.95 m, well above
  // head height, and carries the shop's own accent as its background so it matches its board.
  {
    const out = -side;                       // away from the wall, toward the street
    const accent = '#' + new THREE.Color(tint === undefined ? 0xffcf8a : tint).getHexString();
    const hangTex = makeShopSign(name || 'shop', accent, 2);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.05, 0.05), metalMat);
    arm.position.set(faceX + out * 1.25, 3.22, zc);
    group.add(arm);
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.55, 0.05),
      new THREE.MeshStandardMaterial({
        map: hangTex, emissiveMap: hangTex, emissive: 0xffffff, emissiveIntensity: 0.85,
        color: 0xffffff, roughness: 0.55, metalness: 0.1,
      }),
    );
    panel.position.set(faceX + out * 1.95, 2.95, zc);
    panel.castShadow = true;
    group.add(panel);
  }

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1016, roughness: 0.14, metalness: 0.45, transparent: true, opacity: 0.22,
    envMapIntensity: 1.3, emissive: new THREE.Color(tint).multiplyScalar(0.4), emissiveIntensity: 0.18,
  });
  for (const s of [-1, 1]) {
    const pz = zc + s * (DOOR_HALF + panelLen / 2);
    const openW = panelLen - 0.32;
    const g = new THREE.Mesh(new THREE.BoxGeometry(0.05, winTop - winBottom - 0.1, openW), glassMat);
    g.position.set(faceX - side * (T / 2 + 0.02), floorY + (winBottom + winTop) / 2, pz);
    group.add(g);

    // the display in the opening: a warm lit back panel so the goods are not dark-on-dark, a shelf at
    // 1.25 m, and four goods big enough to read from 4-5 m on the pavement
    const back = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, winTop - winBottom, openW),
      new THREE.MeshStandardMaterial({ color: 0x7a5636, roughness: 0.85, emissive: 0x4a2f18, emissiveIntensity: 0.9 }),
    );
    back.position.set(faceX + side * 0.34, floorY + (winBottom + winTop) / 2, pz);
    group.add(back);
    const winShelfY = floorY + 1.25;
    const winShelf = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, openW), woodMat);
    winShelf.position.set(faceX + side * 0.16, winShelfY, pz);
    group.add(winShelf);
    const winLit = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.05, openW * 0.94),
      new THREE.MeshBasicMaterial({ color: 0xffe6bc, toneMapped: false }),
    );
    winLit.position.set(faceX + side * 0.2, floorY + winTop - 0.12, pz);
    group.add(winLit);
    // The window display is what you see from the pavement. The arcade's cyan/magenta/green were
    // full saturation with the same emissive colour, four equal blocks touching each other, so from
    // 10 m the window read as a colour test chart. Muted, different heights and widths, and a gap
    // between them so the shelf shows through.
    const palette = /deli/i.test(name || '')
      ? [0xe8b64a, 0xc4573f, 0x6fae63]
      : /arcade/i.test(name || '')
        ? [0x2f7fa8, 0xa04a86, 0x5f9a58]
        : /wash/i.test(name || '')
          ? [0x4f8fa8, 0xe8f0f4, 0x2f5f7f]
          : [0xcfd8e0, 0xa8b4c0, 0xd8b0c0];
    for (let i = 0; i < 6; i++) {
      const gw = openW / 4.6;
      const col = palette[i % 3];
      const iw = 0.1 + (i % 3) * 0.05;
      const ih = 0.15 + ((i * 2) % 3) * 0.07;
      const item = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, ih, iw),
        // no emissive at all: a shelf of flat self-lit panels reads as UI whatever colour it is.
        // The shop's own room light (roomLight, below) is what lights these, so they shade like
        // everything else on the shelf.
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.78, metalness: 0.04 }),
      );
      item.position.set(faceX + side * 0.14, winShelfY + 0.19, pz - openW / 2 + gw * 0.7 + i * gw * 0.72);
      item.castShadow = true;
      group.add(item);
    }
  }
  // door frame
  for (const s of [-1, 1]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(T + 0.1, doorH + 0.08, 0.12), metalMat);
    jamb.position.set(faceX, floorY + doorH / 2, zc + s * DOOR_HALF);
    group.add(jamb);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(T + 0.1, 0.12, DOOR_HALF * 2), metalMat);
  lintel.position.set(faceX, floorY + doorH, zc);
  group.add(lintel);

  // sign over the door
  if (signTex) {
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(halfW * 1.5, 5.4), 0.66),
      new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, side: THREE.FrontSide }),
    );
    sign.position.set(faceX - side * 0.19, floorY + doorH + 0.55, zc);
    sign.name = 'shopSign';
    sign.rotation.y = -side * Math.PI / 2;
    group.add(sign);
  }

  // ---------- barber pole ----------
  // The barber shop had a sign and nothing else on the wall; a spinning pole is the one thing that
  // reads as a barber from across the road at night. Three small meshes and no light.
  if (/barber/i.test(name || '')) {
    const tex = makePoleTex();
    const pole = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 1.0, 14, 1, true),
      new THREE.MeshStandardMaterial({
        map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.62,
        roughness: 0.55, metalness: 0.05,
      }),
    );
    body.name = 'barberPole';
    const capMat = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.42, metalness: 0.7 });
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.1, 14), capMat);
    capTop.position.y = 0.55;
    const capBot = capTop.clone();
    capBot.position.y = -0.55;
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.09, 0.09), capMat);
    bracket.position.x = side * 0.15;
    pole.add(body, capTop, capBot, bracket);
    pole.position.set(
      faceX - side * 0.3,
      floorY + 2.35,
      zc + (DOOR_HALF + 0.62) * (side > 0 ? 1 : -1),
    );
    group.add(pole);
  }

  // a little OPEN sign hanging in the opening, on a short cord, swinging gently
  {
    const tex = makeOpenTex();
    const pivot = new THREE.Group();
    pivot.name = 'openSign';
    pivot.position.set(faceX - side * 0.04, floorY + doorH - 0.04, zc);
    const cord = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.18, 0.015), metalMat);
    cord.position.y = -0.09;
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(0.82, 0.4),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false }),
    );
    board.position.y = -0.38;
    board.rotation.y = -side * Math.PI / 2;
    pivot.add(cord, board);
    group.add(pivot);
  }

  // ---------- awning ----------
  // The rest of the street already has awnings over its shopfronts; the three shops you can walk into
  // were the bare ones. Canopy in the shop's own tint, a short skirt on its outer edge, and a lit strip
  // along the wall under it. Three boxes per shop, so it stays cheap on a phone.
  const AW_COLORS = { BARBER: 0x8f2f33, ARCADE: 0x3b3a8f, DELI: 0x2f6f4a, WASH: 0x2f6f7f };
  const awCol = new THREE.Color(AW_COLORS[name] || tint);
  const awW = Math.min(halfW * 2 * 0.92, 7.6);
  const awOut = 1.5;                       // how far it reaches over the pavement
  const awY = floorY + doorH + 0.24;        // sits just under the sign, well clear of the doorway
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(awOut + 0.14, 0.1, awW),
    new THREE.MeshStandardMaterial({
      color: awCol, emissive: awCol, emissiveIntensity: 0.35,
      roughness: 0.88, metalness: 0.02,
    }),
  );
  canopy.position.set(faceX - side * (awOut / 2 - 0.06), awY, zc);
  canopy.rotation.z = side * 0.15;          // slopes down towards the street
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  group.add(canopy);

  const valance = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.44, awW),
    new THREE.MeshStandardMaterial({
      color: awCol.clone().multiplyScalar(0.62), emissive: awCol, emissiveIntensity: 0.2,
      roughness: 0.9, metalness: 0.02,
    }),
  );
  valance.position.set(faceX - side * awOut, awY - Math.sin(0.15) * awOut / 2 - 0.21, zc);
  valance.castShadow = true;
  group.add(valance);

  const awStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.05, awW * 0.94),
    new THREE.MeshStandardMaterial({
      color: 0x241d16, emissive: new THREE.Color(tint), emissiveIntensity: 1.6, roughness: 0.5, metalness: 0.0,
    }),
  );
  awStrip.position.set(faceX - side * 0.26, awY - 0.09, zc);
  group.add(awStrip);

  // ---------- inside: counter, shelves, goods, lamps ----------
  const counterX = faceX + side * span * 0.62;
  const counter = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.02, 3.0), woodMat);
  counter.position.set(counterX, floorY + 0.51, zc);
  counter.castShadow = true;
  counter.receiveShadow = true;
  group.add(counter);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 3.2), new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.92, metalness: 0.0 }));
  top.position.set(counterX, floorY + 1.06, zc);
  top.castShadow = true;
  group.add(top);

  const goodsColors = [0xb8863c, 0x7f3232, 0x335f78, 0x4f7540, 0xa8a496, 0x74507f];
  // what is on the counter: a till with its screen turned to the customer, and a few things for sale,
  // so the shop reads as a shop and not as a lit room with a desk in it
  const counterY = floorY + 1.10;
  const till = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.4), metalMat);
  till.position.set(counterX + side * 0.16, counterY + 0.14, zc - 0.95);
  till.castShadow = true;
  group.add(till);
  const tillScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.2, 0.32),
    new THREE.MeshStandardMaterial({ color: 0x14202a, roughness: 0.4, metalness: 0.15, emissive: 0x123a44, emissiveIntensity: 0.7 }),
  );
  tillScreen.position.set(counterX - side * 0.075, counterY + 0.16, zc - 0.95);
  group.add(tillScreen);
  // what is on the counter depends on the shop: stock in the deli, tools in the barber, a cup of
  // tokens in the arcade. Four coloured grocery boxes in every room made the three shops look alike.
  if (/deli/i.test(name || '')) {
    for (let i = 0; i < 4; i++) {
      const gw = 0.14 + rng() * 0.12;
      const gh = 0.1 + rng() * 0.13;
      const item = new THREE.Mesh(
        new THREE.BoxGeometry(gw, gh, gw * (0.8 + rng() * 0.5)),
        new THREE.MeshStandardMaterial({ color: goodsColors[(i * 2 + 1) % goodsColors.length], roughness: 0.7, metalness: 0.05 }),
      );
      item.position.set(counterX + side * (0.02 + rng() * 0.22), counterY + gh / 2, zc + 0.3 + i * 0.42 + (rng() - 0.5) * 0.12);
      item.castShadow = true;
      group.add(item);
    }
  } else if (/barber/i.test(name || '')) {
    const scissorMat = new THREE.MeshStandardMaterial({ color: 0xc8ced6, roughness: 0.3, metalness: 0.85 });
    for (const dz of [0.2, 0.42]) {
      for (const sgn of [-1, 1]) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.26), scissorMat);
        blade.position.set(counterX + side * 0.05 + sgn * 0.03, counterY + 0.01, zc + dz);
        blade.rotation.y = sgn * 0.12;
        group.add(blade);
      }
    }
    const comb = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.22), new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.7 }));
    comb.position.set(counterX + side * 0.22, counterY + 0.01, zc + 0.62);
    group.add(comb);
  } else {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.07, 0.16, 10),
      new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.85 }),
    );
    cup.position.set(counterX + side * 0.1, counterY + 0.08, zc + 0.5);
    cup.castShadow = true;
    group.add(cup);
    for (let i = 0; i < 3; i++) {
      const tok = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 0.012, 8),
        new THREE.MeshStandardMaterial({ color: 0xc8a24a, roughness: 0.4, metalness: 0.6 }),
      );
      tok.position.set(counterX + side * 0.02 + i * 0.06, counterY + 0.01, zc + 0.34 + i * 0.05);
      group.add(tok);
    }
  }
  colliders.push({
    minX: Math.min(counterX - 0.6, counterX + 0.6), maxX: Math.max(counterX - 0.6, counterX + 0.6),
    minZ: zc - 1.6, maxZ: zc + 1.6,
  });

  // ---------- the back wall: each shop gets its own, so the three rooms are not the same room ----------
  if (/deli/i.test(name || '')) {
    // the deli keeps the shelving: three tiers of stock on the back wall
    // shelving on the back wall, filled with coloured goods
    const shelfParts = [];
    const goodsParts = [];
    for (let level = 0; level < 3; level++) {
      const y = floorY + 0.9 + level * 0.85;
      shelfParts.push({
        geo: new THREE.BoxGeometry(0.5, 0.07, halfW * 1.5),
        matrix: new THREE.Matrix4().makeTranslation(inX - side * 0.3, y, zc),
      });
      for (let k = 0; k < 9; k++) {
        const gz = zc - halfW * 0.7 + (k / 8) * halfW * 1.4 + (rng() - 0.5) * 0.12;
        const gw = 0.12 + rng() * 0.16;
        const gh = 0.16 + rng() * 0.22;
        goodsParts.push({
          geo: new THREE.BoxGeometry(0.22 + rng() * 0.1, gh, gw),
          matrix: new THREE.Matrix4().makeTranslation(inX - side * 0.3, y + gh / 2 + 0.04, gz),
          color: goodsColors[Math.floor(rng() * goodsColors.length)],
        });
      }
    }
    // nine boxes spread across a whole wall read as scattered specks from the doorway, so each tier
    // gets a second row tucked into the gaps between the first. The offsets come from a fixed hash of
    // the index, not rng, so the street layout and everything spawned after the shops stay put.
    const shelfHash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
    for (let level = 0; level < 3; level++) {
      const y = floorY + 0.9 + level * 0.85;
      for (let k = 0; k < 13; k++) {
        const h1 = shelfHash(level * 31 + k);
        const h2 = shelfHash(level * 57 + k * 3 + 7);
        const h3 = shelfHash(level * 11 + k * 5 + 3);
        const gz = zc - halfW * 0.7 + ((k + 0.5) / 13) * halfW * 1.4 + (h1 - 0.5) * 0.1;
        const gw = 0.13 + h2 * 0.14;
        const gh = 0.17 + h3 * 0.2;
        goodsParts.push({
          geo: new THREE.BoxGeometry(0.24, gh, gw),
          matrix: new THREE.Matrix4().makeTranslation(inX - side * 0.3, y + gh / 2 + 0.04, gz),
          color: goodsColors[Math.floor(h1 * goodsColors.length)],
        });
      }
    }
    group.add(new THREE.Mesh(mergeGeoms(shelfParts), new THREE.MeshStandardMaterial({ color: 0x46301f, roughness: 0.9, metalness: 0.03 })));
    const goodsGroup = new THREE.Group();
    const byColor = new Map();
    for (const g of goodsParts) {
      if (!byColor.has(g.color)) byColor.set(g.color, []);
      byColor.get(g.color).push({ geo: g.geo, matrix: g.matrix });
    }
    for (const [color, parts] of byColor) {
      goodsGroup.add(new THREE.Mesh(mergeGeoms(parts), new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05 })));
    }
    group.add(goodsGroup);
  } else if (/barber/i.test(name || '')) {
    // the barber gets a long mirror over a wooden shelf, and framed pictures instead of stock
    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 1.5, halfW * 1.3),
      new THREE.MeshBasicMaterial({ map: barberMirrorTex(), color: 0x9c9184 }),
    );
    mirror.position.set(inX - side * 0.1, floorY + 1.85, zc);
    group.add(mirror);
    // the vanity strip over the glass, and the wash it throws up the wall behind it
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.07, halfW * 1.22),
      new THREE.MeshBasicMaterial({ color: 0xffe4bb, toneMapped: false }),
    );
    strip.position.set(inX - side * 0.2, floorY + 2.74, zc);
    group.add(strip);
    // the light the strip drops down the face of the glass, so the mirror reads as lit from above
    const wash = new THREE.Mesh(
      new THREE.PlaneGeometry(halfW * 1.18, 1.0),
      new THREE.MeshBasicMaterial({
        map: radialGlowTex(), color: 0xffd7a0, transparent: true, opacity: 0.42,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }),
    );
    wash.position.set(inX - side * 0.15, floorY + 2.24, zc);
    wash.rotation.y = -side * Math.PI / 2;
    wash.renderOrder = 2;
    group.add(wash);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.66, halfW * 1.42), woodMat);
    frame.position.set(inX - side * 0.04, floorY + 1.85, zc);
    group.add(frame);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, halfW * 1.3), woodMat);
    shelf.position.set(inX - side * 0.24, floorY + 1.0, zc);
    shelf.castShadow = true;
    group.add(shelf);
    for (let i = 0; i < 3; i++) {
      const posterCol = [0x6a3f2a, 0x2f4a6a, 0x5a2f3f][i % 3];
      const poster = new THREE.Mesh(
        new THREE.PlaneGeometry(0.62, 0.86),
        new THREE.MeshStandardMaterial({ color: posterCol, roughness: 0.9, emissive: posterCol, emissiveIntensity: 0.25 }),
      );
      poster.position.set(inX - side * 0.08, floorY + 2.2, zc - halfW * 0.62 + i * (halfW * 0.62));
      poster.rotation.y = -side * Math.PI / 2;
      group.add(poster);
      const posterFrame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.98, 0.74), woodMat);
      posterFrame.position.set(inX - side * 0.05, floorY + 2.2, zc - halfW * 0.62 + i * (halfW * 0.62));
      group.add(posterFrame);
    }
  } else if (/wash/i.test(name || '')) {
    // the laundromat: a tiled back wall with a strip light over the machines and a shelf of detergent
    // boxes, so the fourth room is not the deli with different boxes in it
    const tilePanel = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 2.5, halfW * 1.74),
      new THREE.MeshStandardMaterial({ color: 0xc4d8e2, roughness: 0.5, metalness: 0.06 }),
    );
    tilePanel.position.set(inX - side * 0.05, floorY + 1.35, zc);
    group.add(tilePanel);
    const groutParts = [];
    for (let r = 1; r < 7; r++) {
      groutParts.push({
        geo: new THREE.BoxGeometry(0.02, 0.02, halfW * 1.74),
        matrix: new THREE.Matrix4().makeTranslation(inX - side * 0.09, floorY + 0.22 + r * 0.33, zc),
      });
    }
    group.add(new THREE.Mesh(mergeGeoms(groutParts), new THREE.MeshStandardMaterial({ color: 0x93aab6, roughness: 0.85 })));
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.07, halfW * 1.5),
      new THREE.MeshBasicMaterial({ color: 0xdff0ff, toneMapped: false }),
    );
    strip.position.set(inX - side * 0.22, floorY + 2.62, zc);
    group.add(strip);
    const shelfParts = [];
    const soapCols = [0xe8e0c8, 0x5fa8d8, 0xd85f7a, 0x6fbf8a, 0xe8b64a, 0xa88fd8];
    shelfParts.push({
      geo: new THREE.BoxGeometry(0.3, 0.05, halfW * 1.2),
      matrix: new THREE.Matrix4().makeTranslation(inX - side * 0.22, floorY + 1.92, zc),
    });
    group.add(new THREE.Mesh(mergeGeoms(shelfParts), new THREE.MeshStandardMaterial({ color: 0x8f9aa4, roughness: 0.6, metalness: 0.3 })));
    for (let b = 0; b < 6; b++) {
      const bh = 0.24 + (b % 3) * 0.05;
      const soap = new THREE.Mesh(
        new THREE.BoxGeometry(0.17, bh, 0.16 + (b % 2) * 0.05),
        new THREE.MeshStandardMaterial({ color: soapCols[b % soapCols.length], roughness: 0.82 }),
      );
      soap.position.set(inX - side * 0.22, floorY + 1.945 + bh / 2, zc - halfW * 0.5 + b * (halfW * 0.2));
      group.add(soap);
    }
  } else {
    // the arcade: a dark back wall with a lit marquee over the cabinets, no shelves at all
    const backPanel = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 2.4, halfW * 1.7),
      new THREE.MeshStandardMaterial({ color: 0x15171d, roughness: 0.85, metalness: 0.1 }),
    );
    backPanel.position.set(inX - side * 0.08, floorY + 1.3, zc);
    group.add(backPanel);
    const marqueeCols = [0xff5f7e, 0x4fc3ff, 0x7cf0a8, 0xffd166];
    for (let i = 0; i < 4; i++) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.12, halfW * 0.36),
        new THREE.MeshBasicMaterial({ color: marqueeCols[i], toneMapped: false }),
      );
      bar.position.set(inX - side * 0.14, floorY + 2.5, zc - halfW * 0.6 + i * (halfW * 0.4));
      group.add(bar);
    }
    for (let i = 0; i < 3; i++) {
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(0.7, 1.0),
        new THREE.MeshStandardMaterial({ color: 0x1f2a44, roughness: 0.8, emissive: 0x2a3f66, emissiveIntensity: 0.5 }),
      );
      panel.position.set(inX - side * 0.12, floorY + 1.6, zc - halfW * 0.55 + i * (halfW * 0.55));
      panel.rotation.y = -side * Math.PI / 2;
      group.add(panel);
    }
  }

  // hanging lamps: emissive shades, and one real light so the room reads as lit
  const lampParts = [];
  for (const dz of [-halfW * 0.45, halfW * 0.45]) {
    lampParts.push({
      geo: new THREE.CylinderGeometry(0.26, 0.34, 0.18, 12),
      matrix: new THREE.Matrix4().makeTranslation(counterX - side * 0.6, ceilY - 0.5, zc + dz),
    });
  }
  group.add(new THREE.Mesh(mergeGeoms(lampParts), new THREE.MeshBasicMaterial({ color: coolRoom ? 0xdfe8f2 : 0xf0c890, toneMapped: false })));
  const roomLight = new THREE.PointLight(coolRoom ? 0xdfe8f2 : 0xffd0a0, 6.4, 12, 2);
  roomLight.position.set(counterX - side * 0.4, ceilY - 0.7, zc);
  group.add(roomLight);
  // flat ceiling panels: unlit geometry, so they read as fittings even where no light reaches
  const panelParts = [];
  for (const dz of [-halfW * 0.6, 0, halfW * 0.6]) {
    panelParts.push({
      geo: new THREE.BoxGeometry(0.95, 0.05, 0.45),
      matrix: new THREE.Matrix4().makeTranslation(counterX - side * 0.5, ceilY - 0.09, zc + dz),
    });
  }
  group.add(new THREE.Mesh(mergeGeoms(panelParts), new THREE.MeshBasicMaterial({ color: 0xd8c8a8, toneMapped: false })));

  // light spilling out of the doorway onto the pavement, so the shop reads as open from the street
  const spill = new THREE.PointLight(coolRoom ? 0xbfe0ff : 0xffc98a, coolRoom ? 9 : 7, 10, 2);
  spill.position.set(faceX - side * 0.6, 2.1, zc);
  group.add(spill);
  // a warm band on the threshold only: a full slab read as a glowing white mat in the doorway
  const threshold = new THREE.Mesh(
    new THREE.BoxGeometry(0.35, 0.02, DOOR_HALF * 1.9),
    new THREE.MeshBasicMaterial({ color: coolRoom ? 0x4a5f72 : 0x6a4a2a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  threshold.position.set(faceX - side * 0.2, floorY + 0.03, zc);
  group.add(threshold);

  // a floor mat and a plant, so the room is not a bare box
  const mat = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.03, 2.4),
    new THREE.MeshStandardMaterial({ color: 0x6a3b2e, roughness: 0.95 }),
  );
  mat.position.set(faceX + side * span * 0.32, floorY + 0.015, zc);
  group.add(mat);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.42, 10), new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 0.9 }));
  pot.position.set(inX - side * 0.9, floorY + 0.21, zc + halfW * 0.72);
  group.add(pot);
  if (!/arcade/i.test(name || '')) {
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), new THREE.MeshStandardMaterial({ color: 0x3d6b40, roughness: 0.95 }));
    bush.position.set(inX - side * 0.9, floorY + 0.66, zc + halfW * 0.72);
    group.add(bush);
  }

  // Fittings, so two shops are not the same room twice: a barber gets a chair and a mirror, an arcade
  // gets lit cabinets. All boxes, merged into one mesh per material.
  const fitParts = [];
  const chairParts = [];
  const litParts = [];
  const arcadeScreens = [];
  const drums = [];
  const put = (arr, w, h, d, x, y, z) => arr.push({ geo: new THREE.BoxGeometry(w, h, d), matrix: new THREE.Matrix4().makeTranslation(x, y, z) });
  // the light the arcade's screens throw on the floor. The room had six lit cabinets and a black floor
  // under them, so it read as a dark box with coloured rectangles stuck to the walls. One soft radial
  // canvas, one additive material per screen colour, one quad per cabinet: no lights, and it puts the
  // colour of the screen on the boards in front of it.
  const floorGlow = (x, z, y, color) => {
    let mat = screenGlowMats.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        map: radialGlowTex(), color, transparent: true, opacity: 0.8,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      screenGlowMats.set(color, mat);
    }
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3), mat);
    q.rotation.x = -Math.PI / 2;
    q.position.set(x, y + 0.02, z);
    q.renderOrder = 2;
    group.add(q);
  };
  // An open door with the room lit behind it throws its light out onto the pavement. Same soft radial
  // canvas, one warm material for every shop, a quad laid flat just outside the threshold: from the
  // road the block now reads as three lit doorways instead of three dark holes in a wall.
  if (!doorSpillMat) {
    doorSpillMat = new THREE.MeshBasicMaterial({
      map: radialGlowTex(), color: 0xffc98a, transparent: true, opacity: 0.34,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
  }
  {
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.8), doorSpillMat);
    spill.rotation.x = -Math.PI / 2;
    spill.position.set(faceX - side * (T / 2 + 1.6), 0.205, zc);
    spill.renderOrder = 2;
    group.add(spill);
  }
  const roomZ = zc - halfW * 0.45;
  let chair = null;
  if (/barber/i.test(name || '')) {
    // chair to one side of the room, facing the back wall, with the mirror in front of it
    const chairX = faceX + side * span * 0.46;
    const chairZ = zc + halfW * 0.55;
    // the chair gets its own leather colour: merged into the dark grey fittings it disappeared and the
    // barbershop read as a room with two people standing in it
    put(chairParts, 0.58, 0.12, 0.58, chairX, floorY + 0.62, chairZ);
    put(chairParts, 0.1, 0.68, 0.58, chairX + side * 0.24, floorY + 0.99, chairZ);
    put(fitParts, 0.12, 0.6, 0.12, chairX, floorY + 0.3, chairZ);
    put(fitParts, 0.5, 0.06, 0.5, chairX, floorY + 0.03, chairZ);
    put(litParts, 0.06, 1.15, 0.9, inX - side * 0.08, floorY + 1.55, chairZ);
    // under the mirror: a shelf with the bottles on it, and a stack of towels on the chair arm. The
    // room had a chair and a lit panel; the bits a barber actually works with were missing.
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.05, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.85 }),
    );
    shelf.position.set(inX - side * 0.2, floorY + 0.98, chairZ);
    group.add(shelf);
    const bottleCols = [0x7fb2c8, 0xe8dcc0, 0xb85c3a, 0x3f6b52, 0xd9c48a];
    for (let b = 0; b < 5; b++) {
      const bh = 0.16 + (b % 3) * 0.04;
      const bottle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.05, bh, 8),
        new THREE.MeshStandardMaterial({ color: bottleCols[b], roughness: 0.35, metalness: 0.1 }),
      );
      bottle.position.set(inX - side * 0.2, floorY + 1.005 + bh / 2, chairZ - 0.42 + b * 0.21);
      bottle.castShadow = true;
      group.add(bottle);
    }
    const towelCols = [0xf0ece0, 0x9fc0d8, 0xf0ece0];
    for (let t = 0; t < 3; t++) {
      const towel = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.055, 0.22),
        new THREE.MeshStandardMaterial({ color: towelCols[t], roughness: 0.95 }),
      );
      towel.position.set(chairX - side * 0.34, floorY + 0.72 + t * 0.058, chairZ + 0.28);
      towel.castShadow = true;
      group.add(towel);
    }
    // where a customer sits and which way they face (the mirror), so somebody can actually be in it
    chair = { x: chairX, z: chairZ, rot: side > 0 ? Math.PI / 2 : -Math.PI / 2, seatY: floorY + 0.67 };
  } else if (/arcade/i.test(name || '')) {
    // An arcade needs lit cabinets, not two grey boxes. Four in a row along the side wall, screens
    // turned into the room, each with its own screen colour and a marquee above it; plus two facing
    // the door so the lit screens are the first thing you see coming off the pavement.
    // Not a colour-test chart: four identical neon rectangles in a row read as UI, not as cabinets.
    // Each screen now has its own size, the four colours are pulled down toward the room's warm light,
    // and the cabinets stand further apart so there is wall between them.
    const screenColors = [0x2f8fb8, 0xb04a86, 0x4f9a58, 0xc08a2a];
    const marqueeColors = [0xc08a2a, 0x2f8fb8, 0xb04a86, 0x4f9a58];
    const screenSizes = [[0.05, 0.52, 0.48], [0.05, 0.42, 0.40], [0.05, 0.58, 0.46], [0.05, 0.46, 0.52]];
    for (let i = 0; i < 4; i++) {
      // along the dark back wall, screens turned into the room: the row of lit cabinets is the first
      // thing you see walking in
      const cabX = inX - side * 0.5;
      const cabZ = zc - halfW * 0.66 + i * (halfW * 0.46);
      put(fitParts, 0.58, 1.72, 0.64, cabX, floorY + 0.86, cabZ);
      arcadeScreens.push({
        geo: new THREE.BoxGeometry(...screenSizes[i % 4]),
        matrix: new THREE.Matrix4().makeTranslation(cabX - side * 0.31, floorY + 1.40, cabZ),
        color: screenColors[i % 4],
      });
      arcadeScreens.push({
        geo: new THREE.BoxGeometry(0.05, 0.15, 0.52),
        matrix: new THREE.Matrix4().makeTranslation(cabX - side * 0.31, floorY + 1.98, cabZ),
        color: marqueeColors[i % 4],
      });
      colliders.push({ minX: cabX - 0.32, maxX: cabX + 0.32, minZ: cabZ - 0.35, maxZ: cabZ + 0.35 });
      floorGlow(cabX - side * 0.62, cabZ, floorY, screenColors[i % 4]);
    }
    for (let j = 0; j < 2; j++) {
      const cabX = counterX + side * 1.5;
      const cabZ = zc + (j === 0 ? -2.9 : 2.9);
      put(fitParts, 0.58, 1.72, 0.64, cabX, floorY + 0.86, cabZ);
      arcadeScreens.push({
        geo: new THREE.BoxGeometry(...screenSizes[(j + 1) % 4]),
        matrix: new THREE.Matrix4().makeTranslation(cabX - side * 0.31, floorY + 1.40, cabZ),
        color: screenColors[(j + 1) % 4],
      });
      arcadeScreens.push({
        geo: new THREE.BoxGeometry(0.05, 0.15, 0.52),
        matrix: new THREE.Matrix4().makeTranslation(cabX - side * 0.31, floorY + 1.98, cabZ),
        color: marqueeColors[(j + 1) % 4],
      });
      colliders.push({ minX: cabX - 0.32, maxX: cabX + 0.32, minZ: cabZ - 0.35, maxZ: cabZ + 0.35 });
      floorGlow(cabX - side * 0.62, cabZ, floorY, screenColors[(j + 1) % 4]);
    }
  } else if (/deli/i.test(name || '')) {
    // A deli needs a display case, not two grey boxes: a wooden counter with a glass top, two shelves
    // of cheese and cold cuts with a lit strip under each, a scale on the top slab and sausages on a
    // rail above. Fixed offsets and no rng, so the goods never move between loads. It sits toward the
    // back corner so the walk from the door to the serving counter stays clear.
    const cw = 0.95;
    const cd = 2.6;
    const caseX = faceX + side * 0.95;
    const caseZ = zc - 0.9 - cd / 2;
    const woodCase = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.85 });
    const cbase = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.4, cd), woodCase);
    cbase.position.set(caseX, floorY + 0.2, caseZ);
    cbase.castShadow = true; cbase.receiveShadow = true;
    group.add(cbase);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.08, 0.07, cd + 0.08), woodCase);
    slab.position.set(caseX, floorY + 0.435, caseZ);
    slab.receiveShadow = true;
    group.add(slab);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.06, 0.56, cd - 0.06),
      new THREE.MeshStandardMaterial({ color: 0x9ec6d6, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.08 }));
    glass.material.depthWrite = false;
    glass.position.set(caseX, floorY + 0.75, caseZ);
    group.add(glass);
    // four thin posts at the corners, so the glass has a frame and does not read as a white slab
    const postMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.45, metalness: 0.5 });
    for (const pz of [-cd / 2 + 0.04, cd / 2 - 0.04]) {
      for (const px of [-cw / 2 + 0.04, cw / 2 - 0.04]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.05), postMat);
        post.position.set(caseX + px, floorY + 0.76, caseZ + pz);
        group.add(post);
      }
    }
    const ctop = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.04, 0.05, cd + 0.04), woodCase);
    ctop.position.set(caseX, floorY + 1.04, caseZ);
    group.add(ctop);
    const deliColors = [0xe0c060, 0xb04a3a, 0xd08a7a, 0x9c8a4a];
    for (let lvl = 0; lvl < 2; lvl++) {
      const sy = floorY + 0.6 + lvl * 0.3;
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.12, 0.03, cd - 0.14),
        new THREE.MeshStandardMaterial({ color: 0xcfd6da, roughness: 0.4, metalness: 0.3 }));
      shelf.position.set(caseX, sy, caseZ);
      group.add(shelf);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, cd - 0.2),
        new THREE.MeshBasicMaterial({ color: 0xffe9c0, toneMapped: false }));
      strip.position.set(caseX + side * (cw / 2 - 0.06), sy + 0.05, caseZ);
      group.add(strip);
      for (let g = 0; g < 4; g++) {
        const col = deliColors[(lvl * 4 + g) % deliColors.length];
        const item = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.3),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.75, emissive: new THREE.Color(col).multiplyScalar(0.22) }));
        item.position.set(caseX + (g % 2 ? 0.16 : -0.16), sy + 0.1, caseZ - cd / 2 + 0.35 + g * ((cd - 0.7) / 3));
        group.add(item);
      }
    }
    // the scale on the top slab, with a small lit dial facing the aisle
    const scaleBody = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x2f353b, roughness: 0.5, metalness: 0.4 }));
    scaleBody.position.set(caseX, floorY + 1.155, caseZ - cd * 0.28);
    group.add(scaleBody);
    const dial = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xd8f0ff, toneMapped: false }));
    dial.position.set(caseX + side * 0.16, floorY + 1.18, caseZ - cd * 0.28);
    group.add(dial);
    // sausages on a rail above the case
    const railParts = [];
    put(railParts, 0.03, 0.03, cd * 0.8, caseX, floorY + 2.25, caseZ);
    group.add(new THREE.Mesh(mergeGeoms(railParts), new THREE.MeshStandardMaterial({ color: 0x8a929a, roughness: 0.4, metalness: 0.6 })));
    for (let k = 0; k < 4; k++) {
      const sau = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.44, 8),
        new THREE.MeshStandardMaterial({ color: 0x8d3f2f, roughness: 0.8 }));
      sau.position.set(caseX, floorY + 2.0, caseZ - cd * 0.3 + k * (cd * 0.6 / 3));
      group.add(sau);
    }
    colliders.push({ minX: caseX - cw / 2 - 0.08, maxX: caseX + cw / 2 + 0.08, minZ: caseZ - cd / 2 - 0.08, maxZ: caseZ + cd / 2 + 0.08 });
  } else if (/wash/i.test(name || '')) {
    // A laundromat needs washing machines, not two grey boxes: five front-loaders along the back wall
    // with their round doors turned into the room, a bench along the side wall with a basket on it.
    // Each door is a dark ring with a lit drum behind it and a bundle of washing in front of the drum,
    // and the drums turn, so the row reads as machines that are running from the pavement.
    const drumCols = [0xcfe8f4, 0xe8dcc0, 0xd4ecd8];
    // Along the side wall, not across the back one: the counter stands between the door and the back
    // wall, so a row there was hidden behind it and the room read as an empty shop with a counter in
    // it. Down the side wall the row is what you walk past, and every door faces into the room.
    const mZ = zc + halfW - 0.45;
    const washBodies = [];
    for (let i = 0; i < 5; i++) {
      const mX = faceX + side * 1.15 + side * i * 1.2;
      // the machine itself is white enamel, not the dark grey of the fittings: merged into fitParts it
      // came out as a row of black boxes and nothing in the room read as a washing machine
      washBodies.push({ geo: new THREE.BoxGeometry(0.86, 0.94, 0.78), matrix: new THREE.Matrix4().makeTranslation(mX, floorY + 0.59, mZ) });
      washBodies.push({ geo: new THREE.BoxGeometry(0.8, 0.12, 0.72), matrix: new THREE.Matrix4().makeTranslation(mX, floorY + 0.06, mZ) });
      put(fitParts, 0.8, 0.16, 0.06, mX, floorY + 0.97, mZ - 0.4);
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.26, 0.26, 0.07, 18),
        new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.45, metalness: 0.45 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(mX, floorY + 0.6, mZ - 0.4);
      group.add(ring);
      const drumPivot = new THREE.Group();
      drumPivot.position.set(mX, floorY + 0.6, mZ - 0.42);
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.21, 0.21, 0.04, 16),
        new THREE.MeshBasicMaterial({ color: drumCols[i % 3], toneMapped: false }),
      );
      disc.rotation.x = Math.PI / 2;
      drumPivot.add(disc);
      const bundle = new THREE.Mesh(
        new THREE.BoxGeometry(0.13, 0.09, 0.02),
        new THREE.MeshStandardMaterial({ color: 0x7d8894, roughness: 0.95 }),
      );
      bundle.position.set(0.09, 0.0, -0.035);
      drumPivot.add(bundle);
      group.add(drumPivot);
      drums.push(drumPivot);
      put(litParts, 0.6, 0.05, 0.12, mX, floorY + 1.12, mZ - 0.36);
    }
    const bodies = new THREE.Mesh(mergeGeoms(washBodies), new THREE.MeshStandardMaterial({ color: 0xdfe5e8, roughness: 0.42, metalness: 0.16 }));
    bodies.castShadow = true;
    group.add(bodies);
    colliders.push({
      minX: Math.min(faceX + side * 0.7, faceX + side * 6.5), maxX: Math.max(faceX + side * 0.7, faceX + side * 6.5),
      minZ: mZ - 0.5, maxZ: mZ + 0.45,
    });
    // a bench against the back wall, with a plastic basket of washing left on it
    const benchX = inX - side * 0.42;
    const benchZ = zc - halfW * 0.5;
    put(fitParts, 0.42, 0.06, 1.5, benchX, floorY + 0.44, benchZ);
    put(fitParts, 0.36, 0.44, 0.08, benchX, floorY + 0.22, benchZ - 0.66);
    put(fitParts, 0.36, 0.44, 0.08, benchX, floorY + 0.22, benchZ + 0.66);
    const basket = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.26, 0.44),
      new THREE.MeshStandardMaterial({ color: 0x3f7f9f, roughness: 0.85 }),
    );
    basket.position.set(benchX, floorY + 0.6, benchZ);
    basket.castShadow = true;
    group.add(basket);
  } else {
    put(fitParts, 0.9, 0.9, 0.6, inX - side * 0.6, floorY + 0.45, roomZ);
    put(fitParts, 0.7, 0.5, 0.5, inX - side * 0.6, floorY + 1.15, roomZ);
  }
  if (chairParts.length) {
    const chairMesh = new THREE.Mesh(mergeGeoms(chairParts), new THREE.MeshStandardMaterial({ color: 0x6e2b2b, roughness: 0.5, metalness: 0.12 }));
    chairMesh.castShadow = true;
    group.add(chairMesh);
  }
  if (fitParts.length) {
    const fittings = new THREE.Mesh(mergeGeoms(fitParts), new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.55, metalness: 0.35 }));
    fittings.castShadow = true;
    group.add(fittings);
  }
  if (litParts.length) {
    const lit = new THREE.Mesh(mergeGeoms(litParts), new THREE.MeshBasicMaterial({ color: 0xbcd6e6, toneMapped: false }));
    group.add(lit);
  }
  if (arcadeScreens.length) {
    const arcadeByColor = new Map();
    for (const s of arcadeScreens) {
      if (!arcadeByColor.has(s.color)) arcadeByColor.set(s.color, []);
      arcadeByColor.get(s.color).push({ geo: s.geo, matrix: s.matrix });
    }
    let si = 0;
    for (const [color, parts] of arcadeByColor) {
      const m = new THREE.Mesh(mergeGeoms(parts), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
      // the cabinets are on, so their screens breathe a little; main.js drives the brightness
      m.name = 'arcadeScreen';
      m.userData.baseColor = color;
      m.userData.phase = si * 1.37;
      si += 1;
      group.add(m);
    }
  }

  // A lit drink cooler on the side wall and a price board over the counter: the two things that make a
  // room read as a shop from the doorway. Fixed offsets and no rng, so every shop keeps the goods it
  // already had and two shops still do not look the same.
  const coolParts = [];
  const coolLit = [];
  const bottleParts = [];
  const coolX = faceX + side * span * 0.44;
  const wallZ = zc - halfW + 0.03;
  put(coolParts, 1.1, 0.06, 0.06, coolX, floorY + 1.93, wallZ + 0.03);          // top
  put(coolParts, 1.1, 1.9, 0.06, coolX, floorY + 0.97, wallZ);                  // back
  for (const sx of [-0.55, 0.55]) put(coolParts, 0.06, 1.9, 0.56, coolX + sx, floorY + 0.97, wallZ + 0.31);
  put(coolParts, 1.0, 0.1, 0.52, coolX, floorY + 0.06, wallZ + 0.31);           // plinth
  put(coolLit, 1.0, 1.78, 0.03, coolX, floorY + 1.02, wallZ + 0.1);             // lit back panel
  for (let lvl = 0; lvl < 3; lvl++) {
    const y = floorY + 0.5 + lvl * 0.5;
    put(coolParts, 1.0, 0.04, 0.46, coolX, y, wallZ + 0.32);                    // shelf
    for (let b = 0; b < 5; b++) {
      const bx = coolX - 0.4 + b * 0.2;
      const col = goodsColors[(lvl * 5 + b * 2) % goodsColors.length];
      bottleParts.push({
        geo: new THREE.BoxGeometry(0.12, 0.26, 0.12),
        matrix: new THREE.Matrix4().makeTranslation(bx, y + 0.16, wallZ + 0.33),
        color: col,
      });
    }
  }
  const coolMat = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.45, metalness: 0.55 });
  const coolMesh = new THREE.Mesh(mergeGeoms(coolParts), coolMat);
  coolMesh.castShadow = true;
  group.add(coolMesh);
  group.add(new THREE.Mesh(mergeGeoms(coolLit), new THREE.MeshBasicMaterial({ color: 0x9fd6e8, toneMapped: false })));
  const bottlesByColor = new Map();
  for (const b of bottleParts) {
    if (!bottlesByColor.has(b.color)) bottlesByColor.set(b.color, []);
    bottlesByColor.get(b.color).push({ geo: b.geo, matrix: b.matrix });
  }
  for (const [color, parts] of bottlesByColor) {
    group.add(new THREE.Mesh(mergeGeoms(parts), new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, emissive: new THREE.Color(color).multiplyScalar(0.25) })));
  }
  colliders.push({ minX: coolX - 0.62, maxX: coolX + 0.62, minZ: zc - halfW - 0.05, maxZ: wallZ + 0.62 });

  // price board over the counter: a dark panel with a few lit lines, so the back wall is not empty
  const boardParts = [];
  const boardLit = [];
  put(boardParts, 0.07, 0.62, halfW * 1.15, inX - side * 0.14, floorY + 2.98, zc);
  for (let i = 0; i < 4; i++) {
    const lineLen = halfW * (0.5 + (i % 3) * 0.16);
    put(boardLit, 0.02, 0.07, lineLen, inX - side * 0.18, floorY + 2.78 + i * 0.13, zc - halfW * 0.1);
  }
  group.add(new THREE.Mesh(mergeGeoms(boardParts), new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.7 })));
  group.add(new THREE.Mesh(mergeGeoms(boardLit), new THREE.MeshBasicMaterial({ color: 0xffd79a, toneMapped: false })));

  // a couple of crates by the door, stacked
  const crateParts = [];
  put(crateParts, 0.56, 0.42, 0.56, faceX + side * 0.62, floorY + 0.21, zc - halfW * 0.78);
  put(crateParts, 0.5, 0.38, 0.5, faceX + side * 0.66, floorY + 0.6, zc - halfW * 0.8);
  put(crateParts, 0.44, 0.34, 0.44, faceX + side * 1.02, floorY + 0.17, zc - halfW * 0.72);
  const crates = new THREE.Mesh(mergeGeoms(crateParts), new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.88 }));
  crates.castShadow = true;
  group.add(crates);
  colliders.push({ minX: faceX + side * 0.3, maxX: faceX + side * 1.3, minZ: zc - halfW * 0.95, maxZ: zc - halfW * 0.55 });

  // the shopkeeper, behind the counter, facing the door
  const keeper = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xb07d55, roughness: 0.8 });
  const shirt = new THREE.MeshStandardMaterial({ color: tint ? new THREE.Color(tint).lerp(new THREE.Color(0xcfd8e6), 0.35) : 0x6f8299, roughness: 0.9 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.42, 4, 10), shirt);
  torso.position.y = 1.15;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), skin);
  head.position.y = 1.56;
  const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.5, 4, 8), new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 0.95 }));
  legs.position.y = 0.6;
  keeper.add(torso, head, legs);
  keeper.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  // off to one end of the counter: standing dead centre put the keeper straight behind the player's
  // head in the doorway view, so nobody could see them from the street
  keeper.position.set(counterX + side * 0.85, floorY, zc + halfW * 0.34);
  // the capsule stand-in is hidden for the laundromat: main.js gives that room a real body, and the
  // stand-in behind the counter read as a white bottle at arm's length
  if (/wash/i.test(name || '')) keeper.visible = false;
  group.add(keeper);

  // ---------- something moving in every room ----------
  // A shop you can walk into should not be a still life. One moving thing per room, chosen to fit it:
  // a ceiling fan over the DELI, a sweeping clock hand and a flickering television in the BARBER, and a
  // chase light over the ARCADE cabinets. A handful of boxes each, named so main.js can drive them.
  const motion = { fan: null, tv: null, drums };
  const roomX = (faceX + inX) / 2;
  if (/deli/i.test(name || '')) {
    const fan = new THREE.Group();
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 10), metalMat);
    fan.add(hub);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x7f858c, roughness: 0.95, metalness: 0.0, flatShading: false });
    for (let b = 0; b < 3; b++) {
      const holder = new THREE.Group();
      holder.rotation.y = (b / 3) * Math.PI * 2;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.03, 0.26), bladeMat);
      blade.position.x = 0.78;
      holder.add(blade);
      fan.add(holder);
    }
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 6), metalMat);
    rod.position.y = 0.3;
    fan.add(rod);
    fan.position.set(roomX, ceilY - 0.78, zc + halfW * 0.1);
    fan.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    fan.name = 'deliFan';
    group.add(fan);
    motion.fan = fan;
  }
  if (/barber/i.test(name || '')) {
    // a television on the side wall, raised above the shelving so nothing cuts across it, with a few
    // bright blocks on the screen that move from simTime - a flat colour read as a blue panel
    const tvBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.66, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x1d2126, roughness: 0.75, metalness: 0.15 }),
    );
    tvBody.position.set(roomX, floorY + 2.98, zc - halfW + 0.12);
    tvBody.castShadow = true;
    group.add(tvBody);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.8, 0.54),
      new THREE.MeshBasicMaterial({ color: 0x2a4a66, toneMapped: false }),
    );
    screen.position.set(roomX, floorY + 2.98, zc - halfW + 0.21);
    group.add(screen);
    const tvContent = [];
    for (let i = 0; i < 4; i++) {
      const blk = new THREE.Mesh(
        new THREE.PlaneGeometry(0.16, 0.1 + (i % 2) * 0.06),
        new THREE.MeshBasicMaterial({ color: 0xd8e8f0, toneMapped: false }),
      );
      blk.position.set(roomX - 0.28 + i * 0.19, floorY + 2.98, zc - halfW + 0.22);
      group.add(blk);
      tvContent.push(blk);
    }
    screen.userData.content = tvContent;
    motion.tv = screen;
  }


  // ---------------- an A-board on the pavement ----------------
  // The walk-in shops had a doorway and a lit window and nothing on the pavement in front of them.
  // Each one now stands a chalk A-board beside its door, on the street side, fixed offsets from the
  // facade so nothing is drawn from rng and no shop moves.
  {
    const boardZ = zc + 1.9;
    const boardX = faceX - side * 1.15;
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.88, metalness: 0.03 });
    const board = new THREE.Group();
    // chalk writing, drawn once per shop: pale strokes on a dark slate, so it reads as a sign at 3 m
    const cc = document.createElement('canvas');
    cc.width = 64; cc.height = 96;
    const cx = cc.getContext('2d');
    cx.fillStyle = '#22262a';
    cx.fillRect(0, 0, 64, 96);
    const lines = [
      [9, 15, 44, 4], [9, 26, 30, 2], [9, 34, 38, 2], [9, 42, 24, 2],
      [9, 50, 34, 2], [9, 58, 44, 2], [9, 66, 20, 2], [14, 76, 36, 3], [14, 84, 26, 2],
    ];
    cx.strokeStyle = '#ece8dc';
    for (const [x0, y0, len, lw] of lines) {
      cx.lineWidth = lw;
      cx.beginPath();
      cx.moveTo(x0, y0);
      cx.lineTo(x0 + len, y0 + ((y0 % 5) - 2));
      cx.stroke();
    }
    const chalkTex = new THREE.CanvasTexture(cc);
    chalkTex.anisotropy = 4;
    const faceMat = new THREE.MeshStandardMaterial({
      map: chalkTex, roughness: 0.92, metalness: 0.0, emissive: 0x2a2c2e, emissiveIntensity: 1.0,
    });
    for (const s2 of [-1, 1]) {
      const leaf = new THREE.Group();
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.92, 0.58), frameMat);
      back.position.y = 0.46;
      back.castShadow = true;
      leaf.add(back);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.78), faceMat);
      face.position.set(s2 * 0.031, 0.47, 0);
      face.rotation.y = s2 > 0 ? Math.PI / 2 : -Math.PI / 2;
      leaf.add(face);
      leaf.position.x = s2 * 0.17;
      leaf.rotation.z = -s2 * 0.32;
      board.add(leaf);
    }
    board.position.set(boardX, floorY, boardZ);
    board.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    group.add(board);
    colliders.push({
      minX: boardX - 0.34, maxX: boardX + 0.34,
      minZ: boardZ - 0.38, maxZ: boardZ + 0.38,
    });
  }


  return {
    group,
    colliders,
    keeper,
    motion,
    // where a customer stands to browse the shelves, and which way they face
    customer: { x: inX - side * 1.55, z: zc - halfW * 0.5, yaw: side > 0 ? Math.PI / 2 : -Math.PI / 2 },
    // the arcade also gets somebody standing at a cabinet, facing its screen
    arcadePlayer: /arcade/i.test(name || '')
      ? { x: faceX + side * span * 0.34 + side * 0.84, z: zc + halfW * 0.62 - 0.95, yaw: 0 }
      : null,
    chair,
    tint,
    side,
    zc,
    door: { x: faceX - side * 0.9, z: zc },
    counter: { x: counterX, z: zc },
    inside: {
      minX: Math.min(faceX, inX) - 0.4, maxX: Math.max(faceX, inX) + 0.4,
      minZ: zc - halfW, maxZ: zc + halfW,
    },
    name: name || 'shop',
  };
}
