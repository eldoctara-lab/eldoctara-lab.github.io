// A small objective you can actually finish: pick up the parcel on the pavement, then carry it to the
// drop-off further down the street. Everything is drawn in the scene plus one HUD panel, so a single
// screenshot shows the marker, the distance and the state.
import * as THREE from 'three';

const PICKUP = new THREE.Vector3(8.2, 0, 30);
const DROP = new THREE.Vector3(8.2, 0, -6);
const REACH = 2.4;

function makeMarker(color) {
  const group = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, 5.5, 20, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }),
  );
  beam.position.y = 2.75;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.85, 0.07, 8, 40),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.22, 0),
    new THREE.MeshBasicMaterial({ color: 0xffc861 }),
  );
  core.position.y = 1.05;
  group.add(beam, ring, core);
  group.userData = { beam, ring, core };
  return group;
}

export function createObjective(scene, hudRoot, opts = {}) {
  const panel = document.createElement('div');
  panel.id = 'objective';
  panel.style.cssText = [
    'position:absolute', 'left:18px', 'top:18px', 'padding:10px 14px', 'border-radius:10px',
    'background:rgba(8,10,16,0.62)', 'border:1px solid rgba(255,214,120,0.45)',
    'color:#f4e7c8', 'font:600 14px/1.35 system-ui,sans-serif', 'letter-spacing:.02em',
    'text-shadow:0 1px 2px rgba(0,0,0,.8)', 'pointer-events:none', 'z-index:5',
    'max-width:250px', 'opacity:0', 'transition:opacity .4s',
  ].join(';');
  panel.innerHTML = '<div id="objTitle" style="font-size:11px;letter-spacing:.14em;opacity:.75">OBJECTIVE</div>'
    + '<div id="objText">Collect the parcel</div>'
    + '<div id="objDist" style="font-size:12px;opacity:.7">--</div>';
  hudRoot.appendChild(panel);

  const drop = opts.dropAt ? new THREE.Vector3(opts.dropAt.x, 0, opts.dropAt.z) : DROP;
  const marker = makeMarker(0xffc94d);
  scene.add(marker);

  const state = { stage: 'pickup', dist: 0, done: false };
  const target = () => (state.stage === 'pickup' ? PICKUP : drop);

  function setText(title, text, dist) {
    panel.querySelector('#objTitle').textContent = title;
    panel.querySelector('#objText').textContent = text;
    panel.querySelector('#objDist').textContent = dist;
  }

  function advance() {
    if (state.stage === 'pickup') {
      state.stage = 'drop';
      marker.children[0].material.color.set(0x62d0ff);
      marker.children[1].material.color.set(0x62d0ff);
      setText('OBJECTIVE', opts.dropLabel || 'Deliver the parcel', '');
    } else {
      state.done = true;
      state.stage = 'done';
      marker.visible = false;
      panel.style.borderColor = 'rgba(120,240,150,0.7)';
      setText('OBJECTIVE COMPLETE', 'Parcel delivered', '');
    }
  }

  return {
    update(dt, playerPos, time = 0) {
      panel.style.opacity = '1';
      const t = target();
      marker.position.set(t.x, 0, t.z);
      marker.visible = !state.done;
      const pulse = 1 + Math.sin(time * 3.2) * 0.08;
      marker.userData.ring.scale.setScalar(pulse);
      marker.userData.core.rotation.y += dt * 1.6;
      marker.userData.core.position.y = 1.05 + Math.sin(time * 2.1) * 0.12;
      if (state.done) return;
      state.dist = Math.hypot(playerPos.x - t.x, playerPos.z - t.z);
      if (state.dist < REACH) { advance(); return; }
      panel.querySelector('#objDist').textContent = Math.round(state.dist) + ' m';
    },
    // test hooks: warp the marker to the player so a screenshot can show the pickup happening
    debug: () => ({ stage: state.stage, dist: Math.round(state.dist), done: state.done }),
    warpToPlayer(playerPos) {
      const t = target();
      t.set(playerPos.x, 0, playerPos.z);
      return 'ok';
    },
  };
}
