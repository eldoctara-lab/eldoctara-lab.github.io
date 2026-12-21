// Shared look and measurement for the people in the street.
//
// The civilian models ship with no textures and with FBX-era base colours baked in linear space, so
// skin arrives almost black (0.0107 linear) and every head reads as a dark blob. Colours are set by
// material name here instead. Heights come from the bones: a skinned mesh's bounding box is the bind
// pose, which on these rigs is about 45% taller than the person.
import * as THREE from 'three';

export const SKIN_TONES = [0xf1c9a5, 0xe0ac7e, 0xc68a5c, 0xa9683f, 0x8a5230, 0x6b3d22];
export const HAIR_COLORS = [0x1a1410, 0x241a12, 0x3a2a1c, 0x4a3728, 0x0f0d0c, 0x6b5540];
// a Cairo street's clothes, not a colour wheel: navy, white, beige, grey and earth, with the odd
// burgundy or blue. The saturated mustard, teal and pink that used to sit here read as plastic at
// 5 m, so they are gone.
export const SHIRT_COLORS = [0x2f4a6b, 0x7a2f2f, 0x2f5a45, 0x8a7a3a, 0x4a3a5a, 0x9a9a92, 0x3a5a7a, 0xb06a3a,
  0xc9c3b2, 0xe4e2d9, 0x1e2a44, 0x8a4a2a, 0x5a6b3a, 0xa89578];
export const PANTS_COLORS = [0x23262c, 0x2c3440, 0x3a3630, 0x1e2a2a, 0x44403a, 0x5a5248, 0x2a3a52];

// the face material ships as a near-white panel, which reads as a grey mask on a dark head; the face
// should be the person's own skin, a touch lighter
function lighten(hex, t = 0.18) {
  return new THREE.Color(hex).lerp(new THREE.Color(0xffffff), t).getHex();
}

export function pick(list, rng) {
  return list[Math.floor(rng() * list.length) % list.length];
}

export function stylePerson(root, { shirt, pants, skin, hair, face } = {}) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const out = mats.map((m) => {
      const c = m.clone();
      const n = (m.name || '').toLowerCase();
      if (c.color) {
        if (n.includes('skin')) c.color.setHex(skin !== undefined ? skin : 0xc68a5c);
        else if (n.includes('face')) c.color.setHex(face !== undefined ? face : lighten(skin !== undefined ? skin : 0xc68a5c));
        else if (n.includes('hair')) c.color.setHex(hair !== undefined ? hair : 0x1a1410);
        else if (n.includes('shirt') && shirt !== undefined) c.color.setHex(shirt);
        else if (n.includes('pants') && pants !== undefined) c.color.setHex(pants);
        else if (n.includes('belt')) c.color.setHex(0x2a2118);
      }
      c.roughness = Math.min(1, (c.roughness ?? 0.6) + 0.12);
      c.metalness = 0;
      return c;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
}

// Returns the uniform scale that makes this rig TARGET_HEIGHT tall, and the foot height so the model
// can be dropped onto the ground.
export const TARGET_HEIGHT = 1.78;

export function measurePerson(root) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let head = -Infinity;
  let foot = Infinity;
  root.traverse((o) => {
    if (!o.isBone) return;
    o.getWorldPosition(v);
    if (/head/i.test(o.name)) head = Math.max(head, v.y);
    if (/foot|toe/i.test(o.name)) foot = Math.min(foot, v.y);
  });
  if (!(head > foot) || !Number.isFinite(head) || !Number.isFinite(foot)) {
    return { scale: 1, foot: 0, height: TARGET_HEIGHT };
  }
  const h = (head - foot) * 1.12;
  return { scale: TARGET_HEIGHT / h, foot, height: TARGET_HEIGHT };
}

// One person arrived as nine skinned meshes (shirt, skin, pants, belt, face, hair...) and every one of
// them is a draw call: 396 draws for 44 people, more than a sixth of the whole frame. The parts share
// one skeleton and carry no textures - the colours are set per material by name - so they can be
// merged into ONE skinned mesh with those colours baked into vertex colours. Animation is untouched:
// the clips drive bones, not meshes.
export function mergePerson(root) {
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((o) => {
    if (o.isSkinnedMesh) meshes.push(o);
  });
  if (meshes.length < 2) return 0;
  // the parts do not share one Skeleton object, but they do share the same bone objects: the rig
  // ships a skeleton per primitive. Compare the bones, not the Skeleton, or nothing merges.
  const skel = meshes[0].skeleton;
  const sameBones = (a, b) => a.length === b.length && a.every((bone, i) => bone === b[i]);
  if (!meshes.every((m) => m.skeleton && sameBones(m.skeleton.bones, skel.bones))) return 0;
  const bind = meshes[0].bindMatrix.clone();
  const bindInv = new THREE.Matrix4().copy(bind).invert();
  const pos = [], nrm = [], si = [], sw = [], col = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  const white = new THREE.Color(0xffffff);
  for (const mesh of meshes) {
    const g = mesh.geometry;
    const aPos = g.attributes.position;
    const aNrm = g.attributes.normal;
    const aSi = g.attributes.skinIndex;
    const aSw = g.attributes.skinWeight;
    if (!aPos || !aSi || !aSw) return 0;
    const index = g.index ? g.index.array : null;
    const count = index ? index.length : aPos.count;
    m4.copy(bindInv).multiply(mesh.bindMatrix);
    const c = mesh.material && mesh.material.color ? mesh.material.color : white;
    for (let i = 0; i < count; i++) {
      const k = index ? index[i] : i;
      v.fromBufferAttribute(aPos, k).applyMatrix4(m4);
      pos.push(v.x, v.y, v.z);
      if (aNrm) {
        n.fromBufferAttribute(aNrm, k).transformDirection(m4).normalize();
        nrm.push(n.x, n.y, n.z);
      } else {
        nrm.push(0, 1, 0);
      }
      si.push(aSi.getX(k), aSi.getY(k), aSi.getZ(k), aSi.getW(k));
      sw.push(aSw.getX(k), aSw.getY(k), aSw.getZ(k), aSw.getW(k));
      col.push(c.r, c.g, c.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
  const merged = new THREE.SkinnedMesh(geo, mat);
  merged.name = 'body_merged';
  merged.frustumCulled = false;
  merged.castShadow = true;
  merged.receiveShadow = true;
  merged.bind(skel, bind);
  const parent = meshes[0].parent || root;
  for (const mesh of meshes) {
    if (mesh.parent) mesh.parent.remove(mesh);
  }
  parent.add(merged);
  return meshes.length - 1;
}
