// Small helpers shared by the slice: math, geometry merging, procedural textures.
import * as THREE from 'three';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
// Frame-rate independent exponential approach.
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Merge a list of { geo, matrix } into one BufferGeometry (position/normal/uv only).
// Keeps draw calls low enough for a weak phone.
// Merge every mesh under `root` that shares a material into one mesh per material, baking each
// mesh's transform relative to `root`. A fleet car arrives as 15-26 little meshes across 5-6
// materials, and on a phone each of those is a draw call: this turns a car into 5-6 draws without
// changing a single pixel. `keep(mesh)` returns true for anything that must stay its own object
// (animated parts, hooks that toggle one mesh).
// A glTF geometry can carry interleaved vertex buffers, and mergeGeoms reads the raw backing array:
// copying an interleaved array as if it were plain positions produced a mesh with a 39 km bounding box
// and wheels that were nowhere near the car. This rebuilds any geometry as plain, de-interleaved
// arrays first, reading every attribute through its accessors.
function plainGeometry(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position;
  const n = pos.count;
  const out = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    p[i * 3] = pos.getX(i);
    p[i * 3 + 1] = pos.getY(i);
    p[i * 3 + 2] = pos.getZ(i);
  }
  out.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const na = g.attributes.normal;
  const nr = new Float32Array(n * 3);
  if (na) {
    for (let i = 0; i < n; i++) {
      nr[i * 3] = na.getX(i);
      nr[i * 3 + 1] = na.getY(i);
      nr[i * 3 + 2] = na.getZ(i);
    }
    out.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
  }
  const ua = g.attributes.uv;
  const uv = new Float32Array(n * 2);
  if (ua) {
    for (let i = 0; i < n; i++) {
      uv[i * 2] = ua.getX(i);
      uv[i * 2 + 1] = ua.getY(i);
    }
  }
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (!na) out.computeVertexNormals();
  return out;
}

export function mergeByMaterial(root, keep) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh) return;
    if (!o.geometry || !o.material || Array.isArray(o.material)) return;
    if (keep && keep(o)) return;
    // the shadow flags are part of the bucket key: merging a caster with a non-caster and taking
    // either flag for the whole mesh changes what the sun sees, which is exactly how a merged
    // building put a shadow across the road that was not there before.
    const key = o.material.uuid + (o.castShadow ? 'c' : '-') + (o.receiveShadow ? 'r' : '-');
    const list = buckets.get(key);
    if (list) list.push(o);
    else buckets.set(key, [o]);
  });
  let removed = 0;
  for (const [, list] of buckets) {
    if (list.length < 2) continue;
    const mat = list[0].material;
    const parts = [];
    let cast = false, recv = false, order = 0;
    for (const o of list) {
      const m4 = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      parts.push({ geo: plainGeometry(o.geometry), matrix: m4 });
      cast = cast || o.castShadow;
      recv = recv || o.receiveShadow;
      order = Math.max(order, o.renderOrder);
    }
    const merged = new THREE.Mesh(mergeGeoms(parts), mat);
    merged.castShadow = cast;
    merged.receiveShadow = recv;
    merged.renderOrder = order;
    merged.matrixAutoUpdate = false;
    root.add(merged);
    for (const o of list) {
      if (o.parent) o.parent.remove(o);
      removed++;
    }
  }
  return removed;
}

export function mergeGeoms(parts) {
  const arrays = { position: [], normal: [], uv: [] };
  let total = 0;
  for (const part of parts) {
    let g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (part.matrix) g.applyMatrix4(part.matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    for (const key of Object.keys(arrays)) {
      arrays[key].push(g.attributes[key].array);
    }
    total += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  for (const key of Object.keys(arrays)) {
    const itemSize = key === 'uv' ? 2 : 3;
    const merged = new Float32Array(total * itemSize);
    let offset = 0;
    for (const arr of arrays[key]) {
      merged.set(arr, offset);
      offset += arr.length;
    }
    out.setAttribute(key, new THREE.BufferAttribute(merged, itemSize));
  }
  out.computeBoundingSphere();
  return out;
}

function canvas2d(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function toTexture(canvas, { srgb = true, repeat = null, aniso = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (repeat) tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}


const SHOP_NAMES = ['BAKERY', 'PHARMACY', 'MARKET', 'COFFEE', 'DINER', 'PIZZA', 'BOOKS',
  'LAUNDRY', '24 HOURS', 'TACOS', 'BARBER', 'DELI', 'PAWN', 'ARCADE', 'NOODLES', 'GRILL',
  'SHOES', 'FLORIST', 'CINEMA', 'GYM', 'TOYS', 'SUSHI', 'TAILOR', 'HOTEL'];
export const SHOP_NAME_LIST = SHOP_NAMES;

// Three sign layouts, picked from the shop's own name so a shop always keeps the same sign and the
// buildings' random sequence is never touched. Walk-in shops pass 0 and keep the plain box they had.
export function makeShopSign(text, accent = '#ffcf8a', variant = null) {
  const w = 512, h = 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const v = variant === null
    ? [...text].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 3
    : variant;
  const font = (size) => `bold ${size}px system-ui, Helvetica, Arial, sans-serif`;
  if (v === 1) {
    // a solid bar down the left with the name running beside it
    ctx.fillStyle = '#0b0d12';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 74, h);
    ctx.fillStyle = '#0b0d12';
    ctx.fillRect(24, 40, 26, 48);
    ctx.fillStyle = accent;
    ctx.font = font(58);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 96, h / 2 + 3);
  } else if (v === 2) {
    // lit board: the accent is the background and the name is cut out of it
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#0b0d12';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#0b0d12';
    ctx.font = font(60);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 3);
  } else {
    ctx.fillStyle = '#0b0d12';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(9, 9, w - 18, h - 18);
    ctx.fillStyle = accent;
    ctx.font = font(60);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function makeAsphalt() {
  const size = 256;
  const c = canvas2d(size);
  const ctx = c.getContext('2d');
  const rng = mulberry32(7);
  ctx.fillStyle = '#23262d';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const x = rng() * size, y = rng() * size;
    const v = 30 + rng() * 42;
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},${0.25 + rng() * 0.5})`;
    ctx.fillRect(x, y, 1 + rng() * 2, 1 + rng() * 2);
  }
  // faint tar streaks
  for (let i = 0; i < 12; i++) {
    ctx.strokeStyle = `rgba(8,9,12,${0.2 + rng() * 0.3})`;
    ctx.lineWidth = 1 + rng() * 3;
    ctx.beginPath();
    const x = rng() * size;
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rng() - 0.5) * 40, size * 0.3, x + (rng() - 0.5) * 40, size * 0.7, x, size);
    ctx.stroke();
  }
  return toTexture(c, { repeat: [3, 44] });
}

export function makeConcrete() {
  const size = 256;
  const c = canvas2d(size);
  const ctx = c.getContext('2d');
  const rng = mulberry32(21);
  ctx.fillStyle = '#464a52';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 5000; i++) {
    const v = 56 + rng() * 40;
    ctx.fillStyle = `rgba(${v},${v + 1},${v + 4},${0.16 + rng() * 0.35})`;
    ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 1 + rng() * 2);
  }
  // paver joints both ways so the sidewalk reads as slabs, not a smooth strip
  ctx.strokeStyle = 'rgba(18,20,24,0.62)';
  ctx.lineWidth = 2.5;
  for (let i = 1; i < 4; i++) {
    const y = (size / 4) * i;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(18,20,24,0.5)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 2; i++) {
    const x = (size / 2) * i;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke();
  }
  // damp stains and gum marks
  for (let i = 0; i < 26; i++) {
    const r = 4 + rng() * 22;
    const g = ctx.createRadialGradient(rng() * size, rng() * size, 0, rng() * size, rng() * size, r);
    g.addColorStop(0, 'rgba(26,28,33,0.35)');
    g.addColorStop(1, 'rgba(26,28,33,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return toTexture(c, { repeat: [2, 40] });
}

export function makeGlow() {
  const size = 128;
  const c = canvas2d(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,236,196,0.72)');
  g.addColorStop(0.55, 'rgba(255,196,120,0.22)');
  g.addColorStop(1, 'rgba(255,180,90,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeSoftBlob() {
  const size = 128;
  const c = canvas2d(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.72)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.3)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// One facade variant: returns { map, emissive } drawn from the same window layout.
export function makeFacade(seed, palette) {
  const S = 256;
  const albedo = canvas2d(S);
  const emis = canvas2d(S);
  const a = albedo.getContext('2d');
  const e = emis.getContext('2d');
  const rng = mulberry32(seed);

  a.fillStyle = palette.base;
  a.fillRect(0, 0, S, S);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, S, S);

  // masonry / panel noise
  if (palette.brick) {
    for (let y = 0; y < S; y += 8) {
      for (let x = (y / 8) % 2 ? 0 : 10; x < S; x += 20) {
        const v = rng();
        a.fillStyle = `rgba(${palette.brick[0] + v * 26},${palette.brick[1] + v * 18},${palette.brick[2] + v * 14},0.5)`;
        a.fillRect(x, y, 18, 6);
      }
    }
  } else {
    for (let i = 0; i < 2600; i++) {
      const v = rng();
      a.fillStyle = `rgba(255,255,255,${v * 0.045})`;
      a.fillRect(rng() * S, rng() * S, 2, 2);
    }
  }

  const floors = palette.floors || 8;
  const cols = palette.cols || 6;
  const floorH = S / floors;
  const cellW = S / cols;
  const winW = cellW * 0.56;
  const winH = floorH * 0.52;
  const litChance = palette.lit ?? 0.45;

  for (let f = 0; f < floors; f++) {
    const isShop = f === floors - 1;
    // slab line
    a.fillStyle = 'rgba(0,0,0,0.28)';
    a.fillRect(0, (f + 1) * floorH - 3, S, 3);
    for (let cix = 0; cix < cols; cix++) {
      const x = cix * cellW + (cellW - winW) / 2;
      const y = f * floorH + (floorH - winH) / 2;
      if (isShop) {
        // storefront: wide glass, warm interior
        const gx = cix * cellW + 3;
        const gw = cellW - 6;
        a.fillStyle = 'rgba(255,225,180,0.10)';
        a.fillRect(gx, f * floorH + 4, gw, floorH - 10);
        const lit = rng() < 0.72;
        if (lit) {
          const warm = rng() < 0.7;
          e.fillStyle = warm ? 'rgba(255,206,138,0.95)' : 'rgba(150,225,255,0.85)';
          e.fillRect(gx, f * floorH + 6, gw, floorH - 16);
        }
        a.strokeStyle = 'rgba(12,14,18,0.9)';
        a.lineWidth = 2;
        a.strokeRect(gx, f * floorH + 4, gw, floorH - 10);
        continue;
      }
      // window frame
      a.fillStyle = 'rgba(10,12,16,0.85)';
      a.fillRect(x - 1.5, y - 1.5, winW + 3, winH + 3);
      const lit = rng() < litChance;
      if (lit) {
        const warm = rng();
        const col = warm < 0.62
          ? `rgba(${255},${196 + warm * 40},${120 + warm * 60},0.96)`
          : warm < 0.85 ? 'rgba(190,225,255,0.9)' : 'rgba(255,240,210,0.9)';
        e.fillStyle = col;
        e.fillRect(x, y, winW, winH);
        // blinds / curtain band
        if (rng() < 0.35) {
          e.fillStyle = 'rgba(0,0,0,0.45)';
          e.fillRect(x, y + winH * (0.2 + rng() * 0.4), winW, winH * 0.22);
        }
        a.fillStyle = 'rgba(255,220,170,0.28)';
        a.fillRect(x, y, winW, winH);
      } else {
        a.fillStyle = 'rgba(16,20,28,0.92)';
        a.fillRect(x, y, winW, winH);
        // faint reflection
        a.fillStyle = 'rgba(120,160,210,0.10)';
        a.fillRect(x, y, winW * 0.45, winH);
      }
      // mullion
      a.fillStyle = 'rgba(10,12,16,0.75)';
      a.fillRect(x + winW / 2 - 0.8, y, 1.6, winH);
    }
  }

  return {
    map: toTexture(albedo, { repeat: [1, 1] }),
    emissive: toTexture(emis, { repeat: [1, 1] }),
  };
}

export const PALETTES = [
  { base: '#3b3a3f', brick: [92, 62, 52], floors: 9, cols: 6, lit: 0.42 },
  { base: '#2f333c', brick: null, floors: 12, cols: 7, lit: 0.5 },
  { base: '#454039', brick: [110, 78, 60], floors: 7, cols: 5, lit: 0.36 },
  { base: '#262a33', brick: null, floors: 14, cols: 8, lit: 0.55 },
  { base: '#3a3f48', brick: [80, 80, 88], floors: 10, cols: 6, lit: 0.45 },
  { base: '#413a36', brick: [120, 84, 64], floors: 6, cols: 5, lit: 0.32 },
];

// Arabic-Indic digits: the HUD is in Egyptian Arabic, so the numbers are too. ٠١٢٣٤٥٦٧٨٩
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
export function ar(n) {
  return String(n).replace(/[0-9]/g, (d) => AR_DIGITS[+d]);
}
