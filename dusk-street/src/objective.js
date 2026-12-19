// A small objective you can actually finish: pick up the parcel on the pavement, carry it to the
// drop-off further down the street, and then take the second job the shop hands you. Everything is
// drawn in the scene plus one HUD panel, so a single screenshot shows the marker, the distance and
// the state.
import * as THREE from 'three';
import { ar } from './util.js';

const PICKUP = new THREE.Vector3(8.2, 0, 30);
const DROP = new THREE.Vector3(8.2, 0, -6);
const REACH = 2.4;

// The waypoint beam was a flat gold tube: at a 0.12 opacity both walls still stacked to a solid slab,
// so from the driver's seat it read as a glass pillar standing in the road instead of light. It gets a
// vertical alpha ramp now (nothing at the top, most of it just above the ground) and a slight taper, so
// it fades into the air the way a shaft of light does.
function makeBeamTex() {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0.015)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.085)');
  grad.addColorStop(0.85, 'rgba(255,255,255,0.26)');
  grad.addColorStop(0.95, 'rgba(255,255,255,0.30)');
  grad.addColorStop(1, 'rgba(255,255,255,0.12)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 8, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function makeMarker(color) {
  const group = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.20, 0.40, 3.4, 20, 1, true),
    new THREE.MeshBasicMaterial({ color, map: makeBeamTex(), transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false }),
  );
  beam.position.y = 1.7;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.075, 8, 44),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  // the pool of light on the pavement: additive, so it brightens the asphalt without drawing a disc
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 36),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.20,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.03;
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.22, 0),
    new THREE.MeshBasicMaterial({ color: 0xffc861 }),
  );
  core.position.y = 1.05;
  // the ring and its pool scale together as the player closes in, so the marker grows a little on the
  // ground instead of only getting bigger because it is nearer
  const ground = new THREE.Group();
  // the pavement is 0.24 m above the road, so a ring drawn at y = 0 is buried inside the flags: the
  // circle sits on top of them now, which is also why the old ring was never visible
  ground.position.y = 0.25;
  ground.add(pool, ring);
  group.add(beam, ground, core);
  group.userData = { beam, ring, pool, ground, core };
  return group;
}

export function createObjective(scene, hudRoot, opts = {}) {
  // the card is a HUD line, not a panel: two rows, capped at a fifth of the screen, so it never eats
  // the road the way the old six-row card did on a 360 wide phone
  const panel = document.createElement('div');
  panel.id = 'objective';
  panel.style.cssText = [
    'position:absolute', 'left:12px', 'top:50px', 'padding:5px 6px', 'border-radius:9px',
    'background:rgba(8,10,16,0.6)', 'border:1px solid rgba(255,214,120,0.4)',
    'color:#f4e7c8', 'font:600 12px/1.45 system-ui,sans-serif', 'letter-spacing:.02em',
    'text-shadow:0 1px 2px rgba(0,0,0,.8)', 'pointer-events:none', 'z-index:5',
    'max-width:min(85vw,320px)', 'max-height:22vh', 'overflow:hidden', 'opacity:0',
    'direction:rtl', 'text-align:right',
    'display:flex', 'flex-direction:column', 'gap:2px',
  ].join(';');
  panel.innerHTML = '<div id="objTitle" style="position:absolute;top:-9px;right:8px;font-size:9px;letter-spacing:.05em;opacity:.8;background:rgba(8,10,16,0.85);padding:1px 6px;border-radius:6px;display:none">المطلوب</div>'
    + '<div id="objText" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">لمّ الطرد</div>'
    + '<div id="objStats" style="font-size:10.5px;line-height:1.35;opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:6px;padding-top:4px;border-top:1px solid rgba(255,214,120,0.16)">--</div>';
  hudRoot.appendChild(panel);
  const titleEl = panel.querySelector('#objTitle');
  const textEl = panel.querySelector('#objText');
  const statsEl = panel.querySelector('#objStats');
  let titleTimer = 0;

  // the payout: a money counter that lives in the corner for the whole run, and a short card that
  // says the job is done and what it paid. The player should never have to guess whether the parcel
  // counted.
  // the balance used to float in the top right corner, where on a 360 wide phone it sat on top of the
  // action button. It lives on the card now: one place for the money, nothing to collide with.
  let reward = Number.isFinite(opts.reward) ? opts.reward : 40;
  let money = 0;
  let shown = 0;
  // what the job pays and what you have, on the same line as the distance: one row, always the same
  // height, so the card never grows while you drive
  const paintStats = (distText) => {
    const d = distText === undefined ? (statsEl.dataset.dist || '') : distText;
    statsEl.dataset.dist = d;
    statsEl.innerHTML = (d ? d + '<span style="opacity:.45"> · </span>' : '')
      + 'المكافأة <span id="payVal">' + ar(reward) + '</span> ج.م'
      + '<span style="opacity:.45"> · </span><span id="balVal" style="color:#d8f5d0">رصيدك ' + ar(Math.round(shown)) + ' ج.م</span>';
  };
  const setReward = (v) => { reward = v; paintStats(); };
  paintStats('');

  // the countdown lives on its own chip at the top centre: a number you can read at a glance and a bar
  // that empties, turning red and pulsing under fifteen seconds
  const timerChip = document.createElement('div');
  timerChip.id = 'm2timer';
  timerChip.style.cssText = [
    'position:absolute', 'left:50%', 'top:8px', 'transform:translateX(-50%)',
    'padding:4px 10px 5px', 'border-radius:10px', 'background:rgba(8,10,16,0.72)',
    'border:1px solid rgba(255,210,122,0.55)', 'color:#ffd27a',
    'font:800 18px/1 system-ui,sans-serif', 'text-shadow:0 1px 3px rgba(0,0,0,.9)',
    'pointer-events:none', 'z-index:7', 'display:none', 'text-align:center', 'min-width:64px',
    'direction:rtl',
  ].join(';');
  timerChip.innerHTML = '<div id="m2num">٩٠</div>'
    + '<div style="margin-top:4px;height:3px;border-radius:2px;background:rgba(255,255,255,0.16);overflow:hidden">'
    + '<i id="m2bar" style="display:block;height:100%;width:100%;background:#ffd27a;border-radius:2px"></i></div>';
  hudRoot.appendChild(timerChip);
  const hintEl = document.getElementById('hint');
  const timerNum = timerChip.querySelector('#m2num');
  const timerBar = timerChip.querySelector('#m2bar');

  const toast = document.createElement('div');
  toast.id = 'jobDone';
  // a line of speech is a subtitle, not a panel: one small row at the bottom of the screen. As a big
  // card in the middle it covered the road while the player was driving, which is the one place it
  // must never be.
  toast.style.cssText = [
    'position:absolute', 'left:50%', 'bottom:max(3%,10px)', 'transform:translate(-50%,8px)',
    'padding:6px 13px', 'border-radius:10px', 'background:rgba(8,10,16,0.66)',
    'border:1px solid rgba(255,255,255,0.16)', 'color:#f4ecda',
    'font:600 12.5px/1.3 system-ui,sans-serif', 'text-shadow:0 1px 2px rgba(0,0,0,.85)',
    'pointer-events:none', 'z-index:6', 'opacity:0', 'transition:transform .2s',
    'direction:rtl', 'white-space:nowrap', 'max-width:75vw', 'overflow:hidden', 'text-overflow:ellipsis',
  ].join(';');
  hudRoot.appendChild(toast);
  let toastTimer = 0;
  let curPos = null;
  let sayFrom = null;
  let sayPending = false;
  let sayGrace = 0;
  function say(text, secs = 3) {
    if (!text) return;
    toast.textContent = text;
    toast.style.opacity = '1';
    toast.style.transform = 'translate(-50%,0)';
    toastTimer = secs;
    // the anchor is taken on the next update, not now: right after a teleport the cached position is
    // a frame behind and the line would vanish the moment it appeared
    sayPending = true;
    sayGrace = 0.4;
  }
  function payOut() {
    money += reward;
    toast.textContent = '✓ تم التوصيل  +' + ar(reward) + ' ج.م';
    toast.style.opacity = '1';
    toast.style.transform = 'translate(-50%,0)';
    toastTimer = 4.5;
    if (opts.onPayout) opts.onPayout(money);
  }
  function paintMoney() { paintStats(); }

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
  const timerEl = timerChip;
  const m2 = opts.job2 || null;
  const m2Seconds = m2 && Number.isFinite(m2.seconds) ? m2.seconds : 90;
  const m2Reward = m2 && Number.isFinite(m2.reward) ? m2.reward : 60;
  let m2Left = 0;
  let m2On = false;
  let m2Late = false;
  const step = () => steps[Math.min(state.index, steps.length - 1)];
  const target = () => step().at;

  // the stage title ("شغلانة جديدة") is a two second flash, not a permanent row: the mission line is
  // the one that has to stay readable while you drive
  function setText(title, text, dist) {
    if (titleEl.textContent !== title) {
      titleEl.textContent = title;
      titleEl.style.display = 'block';
      titleTimer = 2;
    }
    textEl.textContent = text;
    if (dist !== undefined) paintStats(dist);
  }

  function paint(s) {
    marker.userData.beam.material.color.set(s.color);
    marker.userData.ring.material.color.set(s.color);
    marker.userData.pool.material.color.set(s.color);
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
      if (k === 'crateDrop') { m2On = true; m2Left = m2Seconds; timerEl.style.display = 'block'; timerChip.style.borderColor = 'rgba(255,210,122,0.55)'; timerNum.style.color = '#ffd27a'; timerBar.style.background = '#ffd27a'; }
    }
  }

  paint(steps[0]);
  announce(steps[0].key);

  return {
    update(dt, playerPos, time = 0, inCar = false) {
      panel.style.opacity = '1';
      curPos = playerPos;
      if (sayPending) { sayFrom = { x: playerPos.x, z: playerPos.z }; sayPending = false; }
      // a line of speech goes away the moment you move: nothing sits over the road while you drive
      if (sayGrace > 0) sayGrace = Math.max(0, sayGrace - dt);
      if (sayGrace === 0 && sayFrom && toastTimer > 0 && Math.hypot(playerPos.x - sayFrom.x, playerPos.z - sayFrom.z) > 0.6) {
        toastTimer = 0;
        toast.style.opacity = '0';
        toast.style.transform = 'translate(-50%,8px)';
        sayFrom = null;
      }
      // the counter climbs to the new total instead of snapping, so the payout is something you see
      if (shown !== money) {
        shown = Math.abs(money - shown) < 1 ? money : shown + (money - shown) * Math.min(1, dt * 4);
        paintMoney();
      }
      if (titleTimer > 0) {
        titleTimer = Math.max(0, titleTimer - dt);
        if (titleTimer === 0) titleEl.style.display = 'none';
      }
      // the tutorial line and the countdown both want the top of the screen: while the clock runs,
      // the clock wins
      if (hintEl) hintEl.style.display = (m2On || m2Late) ? 'none' : '';
      if (m2On && !state.done) {
        m2Left = Math.max(0, m2Left - dt);
        const secs = Math.ceil(m2Left);
        const label = ar(secs);
        if (timerNum.textContent !== label) timerNum.textContent = label;
        timerBar.style.width = Math.max(0, (m2Left / m2Seconds) * 100).toFixed(1) + '%';
        // under fifteen seconds the chip goes red and pulses, so the pressure is felt and not read
        if (secs <= 15) {
          const k = 1 + Math.sin(time * 7) * 0.07;
          timerChip.style.transform = 'translateX(-50%) scale(' + k.toFixed(3) + ')';
          timerChip.style.borderColor = 'rgba(255,107,107,0.85)';
          timerNum.style.color = '#ff6b6b';
          timerBar.style.background = '#ff6b6b';
        }
        if (m2Left === 0) {
          m2On = false;
          m2Late = true;
          setReward(Math.max(15, Math.round(m2Reward * 0.4)));
          timerEl.style.display = 'none';
          timerChip.style.transform = 'translateX(-50%)';
          say('الوقت خلص — المكافأة نقصت، كمّل', 4);
        }
      }
      if (toastTimer > 0) {
        toastTimer = Math.max(0, toastTimer - dt);
        if (toastTimer === 0) { toast.style.opacity = '0'; toast.style.transform = 'translate(-50%,8px)'; }
      }
      const t = target();
      marker.position.set(t.x, 0, t.z);
      marker.visible = !state.done;
      // the ground marker breathes once every four seconds and opens up as the player closes in, so it
      // reads from the far end of the street without shouting once you are standing on it
      const near = Math.max(0, Math.min(1, 1 - Math.hypot(playerPos.x - t.x, playerPos.z - t.z) / 16));
      const pulse = 1 + Math.sin(time * 1.55) * 0.05 + near * 0.28;
      marker.userData.ground.scale.setScalar(pulse);
      marker.userData.pool.material.opacity = 0.19 + Math.sin(time * 1.55 + 1.2) * 0.045;
      marker.userData.core.rotation.y += dt * 1.6;
      marker.userData.core.position.y = 1.05 + Math.sin(time * 2.1) * 0.12;
      if (state.done) return;
      state.dist = Math.hypot(playerPos.x - t.x, playerPos.z - t.z);
      if (state.dist < REACH) {
        // the drop is across the street: you have to be in the car with it, not walk it over
        if (needCar && !inCar && step().key !== 'pickup' && step().key !== 'crate') {
          setText(step().title, 'اركب العربية ووصّله', '');
          return;
        }
        advance();
        return;
      }
      paintStats(ar(Math.round(state.dist)) + ' متر');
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
