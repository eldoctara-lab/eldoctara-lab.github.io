// Traffic that actually drives: a few CC0 car bodies looping along the road in both directions,
// so the street is not a still photo. They share the parked-car models from fleet.js.
import { loadFleet, makeFleetCar } from './fleet.js';

const PAINTS = [0x2f4258, 0x6d2f2f, 0x2f5a45, 0x5a4a2f, 0x3a3a44];

export function spawnTraffic(scene, { count = 3 } = {}) {
  const cars = [];
  loadFleet((models) => {
    if (!models.length) return;
    for (let i = 0; i < count; i++) {
      const dir = i % 2 === 0 ? -1 : 1; // -1 drives away from the start point, +1 comes at the player
      const lane = dir === -1 ? 3.1 : -3.1;
      const body = makeFleetCar(models, i + 1, PAINTS[i % PAINTS.length]);
      if (!body) continue;
      body.rotation.y = dir === -1 ? 0 : Math.PI;
      body.position.set(lane, 0, -110 + i * 85);
      scene.add(body);
      cars.push({ body, dir, speed: 8.5 + i * 2.2, lane });
    }
  });

  return {
    update(dt) {
      for (const c of cars) {
        c.body.position.z += c.speed * dt * c.dir;
        if (c.dir < 0 && c.body.position.z < -150) c.body.position.z = 150;
        if (c.dir > 0 && c.body.position.z > 150) c.body.position.z = -150;
      }
    },
    place(i, z) { const c = cars[i]; if (!c) return null; c.body.position.z = z; return +z.toFixed(1); },
    count: () => cars.length,
    debug: () => cars.map((c) => ({ z: +c.body.position.z.toFixed(1), lane: c.lane, dir: c.dir })),
  };
}
