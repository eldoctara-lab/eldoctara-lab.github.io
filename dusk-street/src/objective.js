// A small objective you can actually finish: pick up the parcel on the pavement, carry it to the
// drop-off further down the street, and then take the second job the shop hands you. Everything is
// drawn in the scene plus one HUD panel, so a single screenshot shows the marker, the distance and
// the state.
import * as THREE from 'three';
import { ar } from './util.js';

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
    'max-width:250px', 'opacity:0', 'transition:opacity .4s', 'direction:rtl', 'text-align:right',
    'display:flex', 'flex-direction:column', 'gap:4px',
  ].join(';');
  panel.innerHTML = '<div id="objTitle" style="font-size:11px;letter-spacing:.06em;opacity:.75">المطلوب</div>'
    + '<div id="objText">لمّ الطرد</div>'
    + '<div style="display:flex;align-items:baseline;gap:10px;justify-content:flex-end">'
    + '<div id="objDist" style="font-size:12px;opacity:.7">--</div>'
    + '<div id="objTimer" style="font-size:14px;font-weight:800;color:#ffd27a;display:none">--</div>'
    + '</div>';
  hudRoot.appendChild(panel);

  // the payout: a money counter that lives in the corner for the whole run, and a short card that
  // says the job is done and what it paid. The player should never have to guess whether the parcel
  // counted.
  // the balance used to float in the top right corner, where on a 360 wide phone it sat on top of the
  // action button. It lives on the card now: one place for the money, nothing to collide with.
  let reward = Number.isFinite(opts.reward) ? opts.reward : 40;
  let money = 0;
  let shown = 0;
  // what the job pays, on the card from the start: the player should know before walking to it
  const payLine = document.createElement('div');
  payLine.style.cssText = 'font-size:11px;opacity:.62;margin-top:3px;padding-top:4px;border-top:1px solid rgba(255,214,120,0.18)';
  payLine.innerHTML = 'المكافأة <span id="payVal">' + ar(reward) + '</span> ج.م'
    + '<span style="opacity:.45"> · </span><span id="balVal" style="color:#d8f5d0">رصيدك ' + ar(0) + ' ج.م</span>';
  panel.appendChild(payLine);
  const payValEl = payLine.querySelector('#payVal');
  const balValEl = payLine.querySelector('#balVal');
  const setReward = (v) => { reward = v; payValEl.textContent = ar(v); };

  const toast = document.createElement('div');
  toast.id = 'jobDone';
  toast.style.cssText = [
    'position:absolute', 'left:50%', 'top:42%', 'transform:translate(-50%,-8px)',
    'padding:10px 18px', 'border-radius:12px', 'background:rgba(10,26,16,0.82)',
    'border:1px solid rgba(120,240,150,0.65)', 'color:#e8ffe4',
    'font:700 16px/1.3 system-ui,sans-serif', 'text-shadow:0 1px 3px rgba(0,0,0,.9)',
    'pointer-events:none', 'z-index:6', 'opacity:0', 'transition:opacity .35s, transform .35s',
    'direction:rtl', 'white-space:nowrap',
  ].join(';');
  hudRoot.appendChild(toast);
  let toastTimer = 0;
  function say(text, secs = 4) {
    if (!text) return;
    toast.textContent = text;
    toast.style.opacity = '1';
    toast.style.transform = 'translate(-50%,0)';
    toastTimer = secs;
  }
  function payOut() {
    money += reward;
    toast.textContent = '✓ تم التوصيل  +' + ar(reward) + ' ج.م';
    toast.style.opacity = '1';
    toast.style.transform = 'translate(-50%,0)';
    toastTimer = 4.5;
    if (opts.onPayout) opts.onPayout(money);
  }
  function paintMoney() {
    const v = 'رصيدك ' + ar(Math.round(shown)) + ' ج.م';
    if (balValEl.textContent !== v) balValEl.textContent = v;
  }

  const drop = opts.dropAt ? new THREE.Vector3(opts.dropAt.x, 0, opts.dropAt.z) : DROP;
  const needCar = opts.needCar === true;
  // the job chain: collect the parcel, hand it over at the counter, and then the shop gives you a
  // second run - a crate from the deli counter down to the barber. Each step is the same reach test,
  // so the whole chain reads the same way as the first parcel did.
  const steps = [
    { key: 'pickup', at: PICKUP.clone(), title: 'المطلوب', text: 'لمّ الطرد', color: 0xffc94d },
    { key: 'drop', at: drop, title: 'المطلوب', text: opts.dropLabel || 'وصّل الطرد', color: 0x62d0ff },
  ];
  if (opts.job2 && opts.job2.pickup && opts.job2.drop) {
    steps.push({
      key: 'crate', at: new THREE.Vector3(opts.job2.pickup.x, 0, opts.job2.pickup.z),
      title: 'شغلانة جديدة', text: opts.job2.pickupLabel || 'شيل الصندوق', color: 0xffb347,
    });
    steps.push({
      key: 'crateDrop', at: new THREE.Vector3(opts.job2.drop.x, 0, opts.job2.drop.z),
      title: 'شغلانة جديدة', text: opts.job2.dropLabel || 'وصّله آخر الشارع', color: 0xffb347,
    });
  }

  const marker = makeMarker(0xffc94d);
  scene.add(marker);

  const state = { index: 0, dist: 0, done: false };
  // the second run is against the light: once the bag is in your hand the clock starts and the card
  // shows the seconds left, so the pressure is on the screen and not just in your head
  const timerEl = panel.querySelector('#objTimer');
  const m2 = opts.job2 || null;
  const m2Seconds = m2 && Number.isFinite(m2.seconds) ? m2.seconds : 90;
  const m2Reward = m2 && Number.isFinite(m2.reward) ? m2.reward : 60;
  let m2Left = 0;
  let m2On = false;
  let m2Late = false;
  const step = () => steps[Math.min(state.index, steps.length - 1)];
  const target = () => step().at;

  function setText(title, text, dist) {
    panel.querySelector('#objTitle').textContent = title;
    panel.querySelector('#objText').textContent = text;
    panel.querySelector('#objDist').textContent = dist;
  }

  function paint(s) {
    marker.userData.beam.material.color.set(s.color);
    marker.userData.ring.material.color.set(s.color);
    setText(s.title, s.text, '');
  }

  function announce(key) {
    if (opts.onStage) opts.onStage(key, state.index);
  }

  function advance() {
    state.index += 1;
    if (state.index >= steps.length) {
      state.done = true;
      marker.visible = false;
      panel.style.borderColor = 'rgba(120,240,150,0.7)';
      panel.querySelector('#objTitle').textContent = 'تم';
      setText('✓', opts.doneLabel || 'تم التوصيل', '');
      if (m2On) { m2On = false; timerEl.style.display = 'none'; }
      payOut();
      if (m2 && m2.doneLine) say(m2.doneLine, 4.5);
      announce('done');
      return;
    }
    paint(step());
    announce(step().key);
    const k = step().key;
    if (m2) {
      if (k === 'crate') { setReward(m2Reward); say(m2.introLine, 4.5); }
      if (k === 'crateDrop') { m2On = true; m2Left = m2Seconds; timerEl.style.display = 'block'; }
    }
  }

  paint(steps[0]);
  announce(steps[0].key);

  return {
    update(dt, playerPos, time = 0, inCar = false) {
      panel.style.opacity = '1';
      // the counter climbs to the new total instead of snapping, so the payout is something you see
      if (shown !== money) {
        shown = Math.abs(money - shown) < 1 ? money : shown + (money - shown) * Math.min(1, dt * 4);
        paintMoney();
      }
      if (m2On && !state.done) {
        m2Left = Math.max(0, m2Left - dt);
        timerEl.textContent = ar(Math.ceil(m2Left)) + ' ثانية';
        if (m2Left === 0) {
          m2On = false;
          m2Late = true;
          setReward(Math.max(15, Math.round(m2Reward * 0.4)));
          timerEl.style.display = 'none';
          say('الوقت خلص — المكافأة نقصت، كمّل', 4);
        }
      }
      if (toastTimer > 0) {
        toastTimer = Math.max(0, toastTimer - dt);
        if (toastTimer === 0) { toast.style.opacity = '0'; toast.style.transform = 'translate(-50%,-8px)'; }
      }
      const t = target();
      marker.position.set(t.x, 0, t.z);
      marker.visible = !state.done;
      const pulse = 1 + Math.sin(time * 3.2) * 0.08;
      marker.userData.ring.scale.setScalar(pulse);
      marker.userData.core.rotation.y += dt * 1.6;
      marker.userData.core.position.y = 1.05 + Math.sin(time * 2.1) * 0.12;
      if (state.done) return;
      state.dist = Math.hypot(playerPos.x - t.x, playerPos.z - t.z);
      if (state.dist < REACH) {
        // the drop is across the street: you have to be in the car with it, not walk it over
        if (needCar && !inCar && step().key !== 'pickup' && step().key !== 'crate') {
          setText(step().title, 'اركب العربية ووصّله', '');
          panel.querySelector('#objDist').textContent = '';
          return;
        }
        advance();
        return;
      }
      panel.querySelector('#objDist').textContent = ar(Math.round(state.dist)) + ' متر';
    },
    // test hooks: warp the marker to the player so a screenshot can show the pickup happening
    debug: () => ({
      stage: state.done ? 'done' : step().key,
      step: state.index,
      steps: steps.length,
      dist: Math.round(state.dist),
      done: state.done,
      money,
      reward,
      late: m2Late,
      secondsLeft: Math.ceil(m2Left),
    }),
    warpToPlayer(playerPos) {
      const t = target();
      t.set(playerPos.x, 0, playerPos.z);
      return 'ok';
    },
  };
}
