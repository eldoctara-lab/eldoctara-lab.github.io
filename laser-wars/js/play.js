/* حرب الليزر — الكاميرا والحساسات + منطق الماتش (فردي وجماعي) */
"use strict";
window.LW = window.LW || {};

LW.play = (function () {
  const E = () => window.LW.engine;
  const A = () => window.LW.audio;
  let videoEl = null, stream = null, sensorBound = false, simBg = null, simMode = false;
  let running = false, raf = 0, lastT = 0, hudTimer = 0, paused = false;
  let cfg = null;               // إعدادات الماتش الحالية
  let me = null, mode = "solo";
  let opponents = new Map();    // pvp
  let net = null;
  let arenaOffset = 0, mySlot = 0, slotCount = 1, myTeam = 0, endless = false;
  let combo = 0, comboT = 0;
  let spawnQueue = [], spawnTimer = 0, waveTimer = 0, interWave = 0;
  let waveState = "gap", gapT = 0.9;
  let bossRef = null;

  /* ---------------- الكاميرا ---------------- */
  async function startCamera(el, opts) {
    videoEl = el;
    simMode = !!(opts && opts.sim);
    if (simMode) { makeSimBg(); return { ok: true, sim: true }; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return { ok: false, err: "nogum" };
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      videoEl.srcObject = stream;
      videoEl.setAttribute("playsinline", "");
      videoEl.muted = true;
      await videoEl.play().catch(() => {});
      return { ok: true };
    } catch (e) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
        videoEl.srcObject = stream; videoEl.setAttribute("playsinline", ""); videoEl.muted = true;
        await videoEl.play().catch(() => {});
        return { ok: true, fallback: true };
      } catch (e2) {
        await new Promise((r) => setTimeout(r, 700));
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
          videoEl.srcObject = stream; videoEl.setAttribute("playsinline", ""); videoEl.muted = true;
          await videoEl.play().catch(() => {});
          return { ok: true, retry: true };
        } catch (e3) {
          return { ok: false, err: (e3 && e3.name) || (e2 && e2.name) || (e && e.name) || "error" };
        }
      }
    }
  }
  function stopCamera() {
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  }
  function cameraLive() { return !!stream && !!(videoEl && videoEl.videoWidth); }

  function makeSimBg() {
    simBg = document.createElement("canvas");
    simBg.width = 640; simBg.height = 360;
    const g = simBg.getContext("2d");
    const grd = g.createLinearGradient(0, 0, 0, 360);
    grd.addColorStop(0, "#12222e"); grd.addColorStop(0.55, "#1c2c38"); grd.addColorStop(1, "#0a1218");
    g.fillStyle = grd; g.fillRect(0, 0, 640, 360);
    // شكل أوضة بسيط عشان نتأكد إن الرسم شغال
    g.strokeStyle = "rgba(120,200,230,0.25)"; g.lineWidth = 2;
    for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(0, 240 + i * 18); g.lineTo(640, 240 + i * 18); g.stroke(); }
    g.fillStyle = "rgba(255,255,255,0.06)";
    g.fillRect(60, 120, 140, 120); g.fillRect(430, 100, 150, 140);
    const el = document.getElementById("simBg");
    if (el) { el.style.backgroundImage = "url(" + simBg.toDataURL() + ")"; el.style.display = "block"; }
  }

  /* ---------------- الحساسات ---------------- */
  async function startSensors() {
    if (sensorBound) return { gyro: E().hasGyro() };
    sensorBound = true;
    const apply = (e) => { if (!simMode) E().onOrientation(e); };
    window.addEventListener("deviceorientationabsolute", apply, true);
    window.addEventListener("deviceorientation", apply, true);
    const setAngle = () => {
      const a = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
      E().setScreenAngle(a);
    };
    setAngle();
    window.addEventListener("orientationchange", () => setTimeout(setAngle, 250));
    if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener("change", setAngle);
    if (simMode) E().setTouchMode(true);
    await new Promise(r => setTimeout(r, 600));
    if (!E().hasGyro() && !simMode) E().setTouchMode(true);
    return { gyro: E().hasGyro(), touch: E().isTouch() };
  }

  /* ---------------- أدوات ---------------- */
  function weaponStats(w, upg) {
    const u = upg || {};
    const dmgMul = 1 + (u.dmg || 0) * 0.15;
    const magMul = 1 + (u.mag || 0) * 0.20;
    const relMul = 1 - (u.reload || 0) * 0.15;
    return Object.assign({}, w, {
      dmg: w.dmg * dmgMul,
      mag: Math.round(w.mag * magMul),
      reload: Math.max(0.35, w.reload * relMul)
    });
  }

  function randSpawnPos(minD, maxD, yawDeg) {
    const THREE = window.THREE;
    const az = (yawDeg + (Math.random() - 0.5) * 190) * Math.PI / 180;
    const dist = minD + Math.random() * (maxD - minD);
    const h = 0.7 + Math.random() * 1.5;
    return new THREE.Vector3(Math.sin(az) * dist, h, -Math.cos(az) * dist);
  }

  function droneYawToPlayer(d) {
    const THREE = window.THREE;
    const p = d.group.position;
    return Math.atan2(-p.x, -p.z) * 180 / Math.PI;
  }

  function distToPlayer(d) {
    const p = d.group.position;
    return Math.sqrt(p.x * p.x + p.z * p.z);
  }

  /* ---------------- تشغيل فردي ---------------- */
  function startSolo(options) {
    mode = "solo"; cfg = options || {};
    endless = !!cfg.endless;
    running = true;
    me = {
      hp: 100, maxHp: 100, alive: true, score: 0, kills: 0, shots: 0, hits: 0,
      coins: 0, weapon: cfg.weapon, weapon2: cfg.weapon2 || null, slot: 0, ammo: 0, reloading: false,
      flash: 3, flashCd: 0,
      reloadEnd: 0, cd: 0, wave: 1, bossActive: false, boss: null, bossHp: 0, bossMax: 0, bossName: "",
      accuracyHits: 0, startT: performance.now()
    };
    me.ammo = me.weapon.mag;
    me.wave = 0;
    E().clearDrones(); E().clearAvatars();
    spawnQueue = []; spawnTimer = 0; combo = 0; comboT = 0; bossRef = null;
    waveState = "gap"; gapT = 0.9;
    A().humStart();
    loopStart();
    return me;
  }

  /* ---------------- تشغيل جماعي ---------------- */
  function startPvp(options) {
    mode = options.mode || "ffa";
    cfg = options; net = options.net;
    running = true;
    me = {
      hp: 100, maxHp: 100, alive: true, score: 0, kills: 0, deaths: 0, shots: 0, hits: 0,
      coins: 0, weapon: cfg.weapon, weapon2: cfg.weapon2 || null, slot: 0, ammo: 0, reloading: false,
      flash: 3, flashCd: 0,
      reloadEnd: 0, cd: 0, respawnAt: 0, killsTotal: 0
    };
    me.ammo = me.weapon.mag;
    E().clearDrones(); E().clearAvatars();
    opponents = new Map();
    arenaOffset = options.arenaOffset || 0;
    mySlot = options.mySlot || 0;
    myTeam = mySlot % 2;
    slotCount = options.slotCount || 2;
    const players = options.players || [];
    players.forEach(p => {
      if (p.id === options.myId) return;
      const av = E().addAvatar(p.id, p.name || "لاعب", p.color || "#ff3d3d");
      opponents.set(p.id, { id: p.id, name: p.name, color: p.color, hp: 100, alive: true, alpha: 0, slot: p.slot, team: (p.slot || 0) % 2, kills: 0, av });
    });
    layoutAvatars();
    loopStart();
    return me;
  }

  function layoutAvatars() {
    const n = Math.max(2, slotCount);
    opponents.forEach(o => {
      const arenaAngle = (o.slot || 0) * (360 / n);
      E().placeAvatar(o.av, arenaAngle + arenaOffset, 2.7, 0.1);
    });
  }

  /* ---------------- الحلقة ---------------- */
  function loopStart() {
    lastT = performance.now();
    cancelAnimationFrame(raf);
    const step = (t) => {
      if (!running) return;
      const dt = Math.min(0.05, (t - lastT) / 1000);
      lastT = t;
      update(dt);
      E().render(dt);
      hudTimer += dt;
      if (hudTimer > 0.08) { hudTimer = 0; emitHud(); }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  function update(dt) {
    if (paused) return;
    const THREE = window.THREE;
    const now = performance.now();
    if (!me) return;
    // التلقيم
    if (me.reloading && now >= me.reloadEnd) {
      me.reloading = false; me.ammo = me.weapon.mag;
      emit("reloaded", {});
    }
    me.cd = Math.max(0, me.cd - dt);
    if (me.flashCd > 0) me.flashCd = Math.max(0, me.flashCd - dt);
    if (comboT > 0) { comboT -= dt; if (comboT <= 0) combo = 0; }
    if (mode === "solo") updateSolo(dt);
    else updatePvp(dt);
  }

  function updateSolo(dt) {
    const THREE = window.THREE;
    const compass = E().getCompass();
    // حالة الموجات
    if (waveState === "gap") {
      gapT -= dt;
      if (gapT <= 0) beginWave(me.wave + 1);
    } else if (spawnQueue.length === 0 && E().drones.length === 0) {
      waveState = "gap"; gapT = 2.0;
      const bonus = 12 + me.wave * 6;
      me.coins += bonus;
      emit("feed", { text: "خلصت الموجة " + me.wave + " — +" + bonus + " عملة" });
    }
    // توليد
    if (spawnQueue.length) {
      spawnTimer -= dt;
      const alive = E().drones.length;
      if (spawnTimer <= 0 && alive < LW.WAVES.maxAlive(me.wave)) {
        spawnTimer = 1.1;
        const kind = spawnQueue.shift();
        spawnDrone(kind, compass);
      }
    }
    // ذكاء الدرونات
    E().drones.slice().forEach(d => {
      if (d.kind === "pickup") {
        d.expire = (d.expire || 9) - dt;
        d.group.position.y += Math.sin(d.t * 3) * dt * 0.15;
        if (d.expire <= 0) E().removeDrone(d);
        return;
      }
      const p = d.group.position;
      const dist = Math.sqrt(p.x * p.x + p.z * p.z);
      const dir = new THREE.Vector3(-p.x, 0, -p.z).normalize();
      const slowK = d.slow > 0 ? 0.35 : 1;
      const speed = (d.speedBase || 1) * slowK * (d.slow > 0 ? 1 : 1);
      if (dist > 2.1) {
        d.vel.set(dir.x * speed, Math.sin(d.t * 2) * 0.18, dir.z * speed);
      } else {
        const tangent = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(speed * 0.85);
        d.vel.set(tangent.x - dir.x * 0.35, Math.sin(d.t * 3) * 0.25, tangent.z - dir.z * 0.35);
      }
      // هجوم
      d.attackCd -= dt;
      if (d.attack !== "none" && d.attackCd <= 0 && dist < 7) {
        d.attackCd = d.attack === "barrage" ? 2.4 : (2.0 + Math.random() * 2.0);
        droneAttack(d, dist);
      }
    });
    if (me.boss) {
      const d = me.boss;
      if (d && d.alive) { me.bossHp = d.hp; }
      else { me.boss = null; me.bossActive = false; }
    }
    // همهمة حسب قرب أقرب درون
    let near = 99;
    E().drones.forEach(d => { near = Math.min(near, distToPlayer(d)); });
    A().humLevel(near < 12 ? (1 - near / 12) : 0);
    if (!me.alive) return;
  }

  function spawnDrone(kind, compass) {
    const THREE = window.THREE;
    const isBoss = kind.boss;
    const base = isBoss ? kind.boss : LW.DRONES[kind];
    const w = me.wave;
    const hp = Math.round(base.hp * (isBoss ? 1 : LW.WAVES.hpScale(w)));
    const pos = randSpawnPos(isBoss ? 5 : 3.2, isBoss ? 7 : 8, compass);
    const d = E().addDrone({
      kind: isBoss ? "boss" : kind, name: base.name, isBoss, hp, coins: base.coins, score: base.score,
      size: base.size, color: base.color, attack: base.attack, cloak: base.cloak, pos
    });
    d.speedBase = (base.speed || 1) * LW.WAVES.speedScale(w);
    if (isBoss) {
      me.boss = d; me.bossActive = true; me.bossHp = d.hp; me.bossMax = d.hp; me.bossName = base.name;
      A().bossIn(); E().shake(0.5);
      emit("boss", { name: base.name, hp: d.hp, maxHp: d.hp });
    }
    return d;
  }

  function droneAttack(d, dist) {
    const THREE = window.THREE;
    const from = d.group.position.clone();
    const to = E().cameraPos();
    E().beam(from, to, d.color);
    A().shoot({ color: d.color });
    const hitChance = d.attack === "barrage" ? 0.55 : 0.42;
    if (Math.random() < hitChance) damagePlayer(d.attack === "barrage" ? 9 : (d.isBoss ? 14 : 7));
    if (d.attack === "spawn") {
      for (let i = 0; i < 2; i++) {
        const pos = d.group.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5), (Math.random() - 0.5) * 2));
        const nd = E().addDrone({ kind: "scout", name: "الراصدة", hp: 24, coins: 6, score: 8, size: 0.75, color: "#39f2ff", attack: "none", pos });
        nd.speedBase = 1.6;
      }
      emit("feed", { text: "الهيدرا طلّعت درونات!" });
    }
  }

  function beginWave(w) {
    if (w > LW.WAVES.total && !endless) { endMatch(true); return; }
    me.wave = w;
    const isBossWave = w % LW.WAVES.bossEvery === 0;
    spawnQueue = [];
    if (isBossWave) {
      const boss = LW.BOSSES[Math.floor((w / LW.WAVES.bossEvery - 1)) % LW.BOSSES.length];
      spawnQueue.push({ boss });
      if (boss.pair) spawnQueue.push({ boss });
      for (let i = 0; i < 2; i++) spawnQueue.push("scout");
    } else if (w === 1) {
      // موجة تسخين: ٣ راصدات بس وسريعة الشفاء
      spawnQueue = ["scout", "scout", "scout"];
    } else {
      const n = LW.WAVES.dronesInWave(w);
      const pool = ["scout", "scout", "gunner"];
      if (w >= 3) pool.push("gunner", "shade");
      if (w >= 5) pool.push("tank");
      if (w >= 7) pool.push("hoarder", "tank");
      for (let i = 0; i < n; i++) spawnQueue.push(pool[Math.floor(Math.random() * pool.length)]);
    }
    waveState = "active";
    spawnTimer = 0.2;
    A().waveStart();
    emit("wave", { wave: w, boss: isBossWave });
  }

  /* ---------------- الضرب ---------------- */
  function fire() {
    if (!running || !me || !me.alive) return;
    if (me.reloading) return;
    if (me.cd > 0) return;
    if (me.ammo <= 0) { startReload(); A().empty(); return; }
    me.ammo--;
    me.shots++;
    me.cd = 1 / me.weapon.rate;
    A().shoot(me.weapon);
    E().addRecoil(me.weapon.recoil || 0.55, (me.weapon.recoil || 0.55) * 0.7);
    const spread = (me.weapon.spread || 1) * (me.aiming ? 0.45 : 1);
    const pellets = me.weapon.pellets || 1;
    let anyHit = false, totalDmg = 0, hitPoint = null;
    for (let i = 0; i < pellets; i++) {
      const jx = (Math.random() - 0.5) * 2 * (spread / 40) * (pellets > 1 ? 1.9 : 1);
      const jy = (Math.random() - 0.5) * 2 * (spread / 40) * (pellets > 1 ? 1.9 : 1);
      const hit = mode === "solo" ? E().raycastDrones(jx, jy) : E().raycastAvatars(jx, jy);
      const muzzle = E().muzzlePoint();
      if (hit) {
        anyHit = true; hitPoint = hit.point;
        E().beam(muzzle, hit.point, me.weapon.color);
        if (mode === "solo") applyDroneDamage(hit.drone, me.weapon.dmg, hit.point);
        else applyAvatarHit(hit.avatar, me.weapon.dmg, hit.point);
        totalDmg += me.weapon.dmg;
      } else {
        const fwd = E().forward().multiplyScalar(30).add(E().cameraPos());
        E().beam(muzzle, fwd, me.weapon.color);
      }
    }
    if (anyHit) { me.hits++; A().hit(); E().shake(0.12); }
    if (mode !== "solo" && net) net.send("shot", { w: me.weapon.id });
    emit("shot", { ammo: me.ammo, mag: me.weapon.mag, hit: anyHit, dmg: Math.round(totalDmg) });
    if (me.ammo <= 0) startReload();
  }

  function useFlash() {
    if (!me || !me.alive || mode !== "solo") return false;
    if (me.flash <= 0 || me.flashCd > 0) { emit("flashFail", {}); return false; }
    me.flash--; me.flashCd = 14;
    A().explosion();
    E().shake(0.4);
    let n = 0;
    E().drones.forEach(d => { d.slow = Math.max(d.slow, 3.2); d.attackCd = Math.max(d.attackCd, 3.2); d.stunned = 3.2; n++; });
    E().sprite(E().cameraPos(), "#ffffff", 14, 0.35, 0.9);
    emit("flash", { drones: n, left: me.flash });
    return true;
  }

  function swapWeapon() {
    if (!me || !me.weapon2) return false;
    const t = me.weapon; me.weapon = me.weapon2; me.weapon2 = t;
    me.ammo = me.weapon.mag; me.reloading = false; me.cd = 0.35; me.slot = me.slot === 0 ? 1 : 0;
    A().tap();
    emit("swap", { name: me.weapon.name, slot: me.slot });
    emitHud();
    return true;
  }

  function startReload() {
    if (!me || me.reloading) return;
    me.reloading = true;
    me.reloadEnd = performance.now() + me.weapon.reload * 1000;
    A().reload();
    emit("reload", { ms: me.weapon.reload * 1000 });
  }

  function applyDroneDamage(d, dmg, point) {
    if (!d.alive) return;
    if (d.kind === "pickup") { collectPickup(d); return; }
    d.hp -= dmg;
    E().spark(point || d.group.position, d.color);
    if (me.weapon.slow) { d.slow = me.weapon.slowTime || 2; }
    if (d.hp <= 0) killDrone(d, point);
  }

  function killDrone(d, point) {
    const pos = d.group.position.clone();
    E().explosion(pos, d.color, d.isBoss ? 3 : 1);
    A().explosion();
    combo++;
    comboT = 3.2;
    const mult = Math.min(3, 1 + Math.floor((combo - 1) / 3) * 0.5);
    const coins = Math.round(d.coins * mult);
    me.coins += coins;
    me.kills++;
    me.score += Math.round(d.score * mult);
    E().removeDrone(d);
    if (d === me.boss) { me.boss = null; me.bossActive = false; E().shake(0.7); emit("bossDown", {}); }
    emit("kill", { name: d.name, coins, combo, mult });
    if (Math.random() < 0.12) { me.hp = Math.min(me.maxHp, me.hp + 10); emit("heal", { hp: me.hp }); }
    if (Math.random() < 0.22) spawnPickup(pos);
  }

  function spawnPickup(pos) {
    const THREE = window.THREE;
    const kind = ["ammo", "health", "coins"][Math.floor(Math.random() * 3)];
    const color = kind === "health" ? "#39d98a" : kind === "ammo" ? "#39f2ff" : "#ffd166";
    const p = pos.clone(); p.y = Math.max(0.8, Math.min(1.8, p.y));
    const d = E().addDrone({
      kind: "pickup", name: "", hp: 1, coins: 0, score: 0, size: 0.7, color,
      attack: "none", pos: p
    });
    d.pickup = kind;
    d.speedBase = 0;
    d.vel.set(0, 0, 0);
    d.attackCd = 999;
    d.expire = 9;
    return d;
  }

  function collectPickup(d) {
    if (d.pickup === "health") { me.hp = Math.min(me.maxHp, me.hp + 25); emit("heal", { hp: me.hp }); emit("feed", { text: "صحة +٢٥" }); }
    else if (d.pickup === "ammo") { me.ammo = me.weapon.mag; me.reloading = false; emit("reloaded", {}); emit("feed", { text: "ذخيرة اتكملت" }); }
    else { const c = 25 + me.wave * 5; me.coins += c; emit("feed", { text: "عملات +" + c + " 🪙" }); }
    A().buy();
    E().sprite(d.group.position.clone(), d.color, 1.2, 0.3, 1);
    E().removeDrone(d);
  }

  function applyAvatarHit(av, dmg, point) {
    const o = opponents.get(av.id);
    if (!o || !o.alive) return;
    if (mode === "teams" && o.team === myTeam) return;
    o.hp = Math.max(0, o.hp - dmg);
    E().spark(point || av.group.position, av.color);
    if (net) net.send("hit", { target: av.id, dmg: Math.round(dmg) });
    if (o.hp <= 0) {
      o.alive = false;
      av.alive = false; av.group.visible = false;
      me.kills++;
      E().explosion(av.group.position.clone(), av.color, 1.4);
      A().kill();
      emit("kill", { name: o.name, coins: 0, combo: 0, mult: 1 });
      if (net) net.send("kill", { victim: av.id, by: (cfg && cfg.myId) });
      setTimeout(() => { if (running && opponents.has(av.id)) { o.hp = 100; o.alive = true; av.alive = true; av.group.visible = true; } }, 3200);
    }
  }

  function damagePlayer(dmg) {
    if (!me || !me.alive) return;
    me.hp = Math.max(0, me.hp - dmg);
    A().damage(); E().shake(0.35);
    emit("damaged", { hp: me.hp, dmg });
    if (me.hp <= 0) {
      me.alive = false;
      if (mode === "solo") { A().death(); endMatch(false); }
      else { me.deaths++; me.respawnAt = performance.now() + 3000; emit("dead", { respawn: 3000 }); }
    }
  }

  /* ---------------- جماعي ---------------- */
  function updatePvp(dt) {
    if (!me.alive && me.respawnAt && performance.now() >= me.respawnAt) {
      me.alive = true; me.hp = me.maxHp; me.ammo = me.weapon.mag; me.reloading = false; me.respawnAt = 0;
      emit("respawn", {});
    }
    if (net) net.tick(dt, { hp: me.hp, alive: me.alive, alpha: E().getCompass() });
  }

  function onNetEvent(type, data) {
    if (!running) return;
    if (type === "peer-state") {
      const o = opponents.get(data.id);
      if (!o) return;
      o.hp = data.hp; o.alive = data.alive; o.alpha = data.alpha;
      o.av.group.visible = !!data.alive;
      if (data.alive && o.av) E().placeAvatar(o.av, (o.slot || 0) * (360 / Math.max(2, slotCount)) + arenaOffset, 2.7, 0.1);
    } else if (type === "shot") {
      const o = opponents.get(data.id);
      if (o && o.alive) E().beam(o.av.group.position.clone().setY(1.3), E().cameraPos(), o.color);
    } else if (type === "hit") {
      if (data.target === (cfg && cfg.myId)) damagePlayer(data.dmg || 15);
    } else if (type === "kill") {
      if (data.victim === (cfg && cfg.myId)) {
        me.alive = false; me.deaths++; me.respawnAt = performance.now() + 3000;
        A().death(); emit("dead", { respawn: 3000 });
      }
    } else if (type === "end") {
      endMatch(true, data.scores);
    }
  }

  /* ---------------- نهاية ---------------- */
  function endMatch(win, scores) {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    A().humStop(); A().humLevel(0);
    const acc = me.shots ? Math.round((me.hits / me.shots) * 100) : 0;
    const result = {
      win: !!win, mode, wave: me.wave, kills: me.kills, deaths: me.deaths || 0, score: me.score,
      coins: me.coins, accuracy: acc, shots: me.shots, hits: me.hits, scores: scores || null
    };
    emit("end", result);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    A().humStop();
    E().clearDrones(); E().clearAvatars();
    opponents.clear();
  }

  /* ---------------- HUD ---------------- */
  let hudCb = null, evCb = null;
  function onHud(fn) { hudCb = fn; }
  function onEvent(fn) { evCb = fn; }
  function emit(type, data) { if (evCb) evCb(type, data || {}); }
  function nearestHint() {
    let best = null, bestD = 99;
    const targets = mode === "solo" ? E().drones.map(d => d.group.position) : E().avatars.filter(a => a.alive).map(a => a.group.position);
    targets.forEach(pos => {
      const b = E().bearingTo(pos);
      if (b.dist < bestD) { bestD = b.dist; best = b; }
    });
    if (!best) return null;
    return { deg: Math.round(best.deg), dist: Math.round(best.dist * 10) / 10, onScreen: Math.abs(best.deg) < 32 };
  }

  function allBlips() {
    const out = [];
    const list = mode === "solo" ? E().drones.map(d => ({ p: d.group.position, boss: d.isBoss, color: d.color }))
                                 : E().avatars.filter(a => a.alive).map(a => ({ p: a.group.position, boss: false, color: a.color }));
    list.forEach(o => {
      const b = E().bearingTo(o.p);
      out.push({ deg: Math.round(b.deg), dist: Math.round(b.dist * 10) / 10, boss: !!o.boss, color: o.color || "#ff3d3d" });
    });
    return out.slice(0, 10);
  }

  function emitHud() {
    if (!hudCb || !me) return;
    const reloadPct = me.reloading ? Math.max(0, Math.min(1, 1 - (me.reloadEnd - performance.now()) / (me.weapon.reload * 1000))) : 0;
    hudCb({
      hp: me.hp, maxHp: me.maxHp, alive: me.alive,
      ammo: me.ammo, mag: me.weapon.mag, reloading: me.reloading, reloadPct,
      weapon: me.weapon.name, weaponColor: me.weapon.color, weaponId: me.weapon.id,
      weapon2: me.weapon2 ? me.weapon2.name : null, slot: me.slot || 0,
      flash: me.flash, flashCd: Math.ceil(me.flashCd || 0),
      score: me.score, kills: me.kills, coins: me.coins, combo,
      wave: me.wave, waveTotal: LW.WAVES.total, mode,
      enemies: E().drones.length, boss: me.bossActive, bossHp: me.bossHp, bossMax: me.bossMax, bossName: me.bossName,
      opponents: Array.from(opponents.values()).map(o => ({ id: o.id, name: o.name, hp: o.hp, alive: o.alive, kills: o.kills, color: o.color })),
      respawnIn: me.respawnAt ? Math.max(0, Math.ceil((me.respawnAt - performance.now()) / 1000)) : 0,
      hint: nearestHint(),
      blips: allBlips()
    });
  }

  return {
    startCamera, stopCamera, cameraLive, startSensors, startSolo, startPvp, fire, startReload, stop,
    onHud, onEvent, onNetEvent, endMatch, weaponStats,
    pause() { paused = true; }, resume() { paused = false; }, get paused() { return paused; }, swapWeapon, useFlash,
    setAim(v) { if (me) { me.aiming = !!v; E().setZoom(v ? (me.weapon.zoom || 1) : 1); } },
    get running() { return running; },
    get state() { return me; },
    get mode() { return mode; },
    setSim(v) { simMode = !!v; },
    damagePlayer
  };
})();
