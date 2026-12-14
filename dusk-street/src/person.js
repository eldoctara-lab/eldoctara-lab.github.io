// Shared look and measurement for the people in the street.
//
// The civilian models ship with no textures and with FBX-era base colours baked in linear space, so
// skin arrives almost black (0.0107 linear) and every head reads as a dark blob. Colours are set by
// material name here instead. Heights come from the bones: a skinned mesh's bounding box is the bind
// pose, which on these rigs is about 45% taller than the person.
import * as THREE from 'three';

export const SKIN_TONES = [0xf1c9a5, 0xe0ac7e, 0xc68a5c, 0xa9683f, 0x8a5230, 0x6b3d22];
export const HAIR_COLORS = [0x1a1410, 0x241a12, 0x3a2a1c, 0x4a3728, 0x0f0d0c, 0x6b5540];
export const SHIRT_COLORS = [0x2f4a6b, 0x7a2f2f, 0x2f5a45, 0x8a7a3a, 0x4a3a5a, 0x9a9a92, 0x3a5a7a, 0xb06a3a,
  0xc9c3b2, 0x2a6b6b, 0xd4a03a, 0x8a4a2a, 0x5a6b3a, 0xa04a6a];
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
