/* حرب الليزر — المحرك: كاميرا + جيرو + عالم ثلاثي الأبعاد فوق صورة الكاميرا */
"use strict";
window.LW = window.LW || {};

LW.engine = (function () {
  const T = () => window.THREE;
  let scene, camera, renderer, raycaster, clock;
  let droneLayer, fxLayer, playerLayer;
  const drones = [], fx = [], avatars = [];
  let running = false, fovBase = 70, zoom = 1;
  let yawOffset = 0;            // تصفير الاتجاه
  let touchYaw = 0, touchPitch = 0, useTouch = false;
  let lastAlpha = null, alphaUnwrapped = 0, gyroSeen = false, hasAlpha = false, fpsAcc = 0, fpsN = 0, quality = 1;
  let screenAngle = 0;
  const glowTex = {};
  let shakeT = 0, shakeAmp = 0, recoilP = 0, recoilY = 0;

  function makeGlowTexture(color) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, "#ffffff");
    grd.addColorStop(0.25, color);
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd; g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.fill();
    const tex = new (T().CanvasTexture)(c);
    tex.needsUpdate = true;
    return tex;
  }
  function glow(color) {
    if (!glowTex[color]) glowTex[color] = makeGlowTexture(color);
    return glowTex[color];
  }

  function init(canvas) {
    const THREE = T();
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearAlpha(0);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(fovBase, 1, 0.05, 120);
    camera.position.set(0, 1.45, 0);
    raycaster = new THREE.Raycaster();
    clock = new THREE.Clock();
    scene.add(new THREE.AmbientLight(0xffffff, 1.15));
    const d = new THREE.DirectionalLight(0xbfe9ff, 1.1); d.position.set(2, 4, 3); scene.add(d);
    droneLayer = new THREE.Group(); scene.add(droneLayer);
    playerLayer = new THREE.Group(); scene.add(playerLayer);
    fxLayer = new THREE.Group(); scene.add(fxLayer);
    resize();
  }

  function resize() {
    if (!renderer) return;
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = fovBase;
    camera.updateProjectionMatrix();
  }

  /* ---------- الحساسات ---------- */
  function onOrientation(e) {
    if (useTouch) return;
    if (e.alpha == null && e.beta == null) return;
    gyroSeen = true;
    if (e.alpha != null) hasAlpha = true;
    const a = (e.alpha || 0) * Math.PI / 180;
    const b = (e.beta || 0) * Math.PI / 180;
    const g = (e.gamma || 0) * Math.PI / 180;
    // لفّة الـalpha بتلف من 360 لـ0 — نفكها عشان الحركة تبقى ناعمة
    let deg = e.alpha || 0;
    if (lastAlpha != null) {
      let diff = deg - lastAlpha;
      if (diff > 180) diff -= 360;
      if (diff < -180) diff += 360;
      alphaUnwrapped += diff;
    } else alphaUnwrapped = deg;
    lastAlpha = deg;
    const alpha = hasAlpha ? ((alphaUnwrapped + yawOffset) * Math.PI / 180) : touchYaw;
    applyQuat(alpha, b, g);
  }

  function applyQuat(alpha, beta, gamma) {
    const THREE = T();
    if (!camera) return;
    const euler = new THREE.Euler(beta, alpha, -gamma, "YXZ");
    const q = new THREE.Quaternion().setFromEuler(euler);
    const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
    q.multiply(q1);
    const q0 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -screenAngle);
    q.multiply(q0);
    if (useTouch) {
      const e2 = new THREE.Euler(touchPitch, touchYaw, 0, "YXZ");
      q.copy(new THREE.Quaternion().setFromEuler(e2));
    }
    if (Math.abs(recoilP) > 0.0001 || Math.abs(recoilY) > 0.0001) {
      const er = new THREE.Euler(recoilP * Math.PI / 180, recoilY * Math.PI / 180, 0, "YXZ");
      q.multiply(new THREE.Quaternion().setFromEuler(er));
    }
    camera.quaternion.slerp(q, 0.45);
  }

  function setScreenAngle(deg) { screenAngle = (deg || 0) * Math.PI / 180; }
  function setYawOffset(deg) { yawOffset = deg || 0; }
  function getCompass() { return lastAlpha == null ? 0 : lastAlpha; }
  function hasGyro() { return gyroSeen; }
  function setTouchMode(v) { useTouch = !!v; }
  function isTouch() { return useTouch; }
  function dragLook(dx, dy, sens) {
    touchYaw -= dx * 0.0035 * (sens || 1);
    if (useTouch) touchPitch = Math.max(-1.2, Math.min(1.2, touchPitch - dy * 0.0035 * (sens || 1)));
  }
  function hasCompass() { return hasAlpha; }
  function setZoom(z) { zoom = z || 1; if (camera) { camera.fov = fovBase / zoom; camera.updateProjectionMatrix(); } }
  function setFov(f) { fovBase = f; if (camera && zoom === 1) { camera.fov = f; camera.updateProjectionMatrix(); } }

  /* ---------- الدرونات ---------- */
  const GEO = {};
  function geo(name, make) { if (!GEO[name]) GEO[name] = make(); return GEO[name]; }

  function addDrone(cfg) {
    const THREE = T();
    const g = new THREE.Group();
    const color = cfg.color || "#39f2ff";
    const size = cfg.size || 1;
    const bodyGeo = geo("body", () => new THREE.IcosahedronGeometry(0.13, 1));
    const ringGeo = geo("ring", () => new THREE.TorusGeometry(0.2, 0.012, 8, 28));
    const eyeGeo = geo("eye", () => new THREE.SphereGeometry(0.045, 10, 8));
    const armGeo = geo("arm", () => new THREE.BoxGeometry(0.34, 0.014, 0.014));
    const rotorGeo = geo("rotor", () => new THREE.CylinderGeometry(0.055, 0.055, 0.008, 12));
    const body = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ color: 0x101820, emissive: new THREE.Color(color), emissiveIntensity: 1.0, metalness: 0.6, roughness: 0.35 }));
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.85 }));
    ring.rotation.x = Math.PI / 2;
    const eye = new THREE.Mesh(eyeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    eye.position.z = 0.115;
    const armMat = new THREE.MeshStandardMaterial({ color: 0x1a2430, emissive: new THREE.Color(color), emissiveIntensity: 0.35 });
    const rotors = [];
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Mesh(armGeo, armMat);
      arm.rotation.z = Math.PI / 4 + i * Math.PI / 2;
      const rotor = new THREE.Mesh(rotorGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.55 }));
      rotor.position.set(Math.cos(Math.PI / 4 + i * Math.PI / 2) * 0.17, Math.sin(Math.PI / 4 + i * Math.PI / 2) * 0.17, 0);
      rotors.push(rotor);
      g.add(arm, rotor);
    }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(color), color: new THREE.Color(color), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.set(0.62, 0.62, 1);
    const hitGeo = geo("hit", () => new THREE.SphereGeometry(0.22, 8, 6));
    const hitMesh = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    g.add(body, ring, eye, halo, hitMesh);
    g.scale.setScalar(size);
    const d = {
      id: cfg.id || ("d" + Math.random().toString(36).slice(2, 8)),
      kind: cfg.kind || "scout", name: cfg.name || "", isBoss: !!cfg.isBoss,
      group: g, body, ring, halo, rotors, color, size,
      hp: cfg.hp, maxHp: cfg.hp, coins: cfg.coins || 0, score: cfg.score || 0,
      vel: new THREE.Vector3(), alive: true, t: Math.random() * 6,
      slow: 0, cloak: cfg.cloak || false, attack: cfg.attack || "none",
      attackCd: 1.5 + Math.random() * 2, state: "approach", hitMeshes: [hitMesh, body]
    };
    g.position.copy(cfg.pos || new THREE.Vector3(0, 1.5, -4));
    droneLayer.add(g);
    drones.push(d);
    return d;
  }

  function removeDrone(d) {
    const i = drones.indexOf(d);
    if (i >= 0) drones.splice(i, 1);
    if (d.group && d.group.parent) d.group.parent.remove(d.group);
    d.alive = false;
  }

  function clearDrones() { drones.slice().forEach(removeDrone); }

  /* ---------- اللاعبين (لعب جماعي) ---------- */
  function addAvatar(id, name, color) {
    const THREE = T();
    const g = new THREE.Group();
    const col = new THREE.Color(color || "#ff3d3d");
    const ring = new THREE.Mesh(geo("aring", () => new THREE.TorusGeometry(0.34, 0.02, 8, 32)), new THREE.MeshBasicMaterial({ color: col }));
    const inner = new THREE.Mesh(geo("adisc", () => new THREE.CircleGeometry(0.3, 24)), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, side: THREE.DoubleSide }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow("#" + col.getHexString()), color: col, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.set(1.5, 1.5, 1);
    const bodyGeo = geo("abody", () => new THREE.CylinderGeometry(0.26, 0.32, 1.1, 14, 1, true));
    const body = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ color: 0x0b1020, emissive: col, emissiveIntensity: 0.55, transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
    body.position.y = 0.55;
    g.add(ring, inner, halo, body, makeNameSprite(name, color || "#ff3d3d"));
    ring.rotation.x = -Math.PI / 2; inner.rotation.x = -Math.PI / 2;
    const aHit = new THREE.Mesh(geo("ahit", () => new THREE.CylinderGeometry(0.42, 0.42, 1.3, 10, 1, true)), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    aHit.position.y = 0.65;
    g.add(aHit);
    const a = { id, name, color: color || "#ff3d3d", group: g, hp: 100, maxHp: 100, alive: true, hitMeshes: [aHit, body], ring, halo };
    playerLayer.add(g);
    avatars.push(a);
    return a;
  }
  function removeAvatar(a) { const i = avatars.indexOf(a); if (i >= 0) avatars.splice(i, 1); if (a.group.parent) a.group.parent.remove(a.group); }
  function clearAvatars() { avatars.slice().forEach(removeAvatar); }
  function placeAvatar(a, angleDeg, dist, height) {
    const rad = angleDeg * Math.PI / 180;
    a.group.position.set(Math.sin(rad) * dist, height || 0.15, -Math.cos(rad) * dist);
  }

  /* ---------- المؤثرات ---------- */
  function beam(from, to, color) {
    const THREE = T();
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    if (len < 0.001) return;
    const g = new THREE.CylinderGeometry(0.012, 0.012, len, 6, 1, true);
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color || "#39f2ff"), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.copy(from).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    fxLayer.add(mesh);
    fx.push({ obj: mesh, life: 0.12, max: 0.12, type: "beam", mat: m, geo: g });
  }

  function sprite(pos, color, scale, life, opacity) {
    const THREE = T();
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(color), color: new THREE.Color(color), transparent: true, opacity: opacity == null ? 0.95 : opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.position.copy(pos); s.scale.setScalar(scale);
    fxLayer.add(s);
    fx.push({ obj: s, life, max: life, type: "sprite", mat: s.material });
  }

  function explosion(pos, color, scale) {
    const THREE = T();
    sprite(pos.clone(), color || "#ff8a3d", 1.8 * (scale || 1), 0.42, 1);
    sprite(pos.clone(), "#ffffff", 0.9 * (scale || 1), 0.2, 0.9);
    for (let i = 0; i < 12; i++) {
      const p = pos.clone();
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(color || "#ff8a3d"), color: new THREE.Color(color || "#ff8a3d"), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.position.copy(p); s.scale.setScalar(0.12 + Math.random() * 0.16);
      fxLayer.add(s);
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(1.6 + Math.random() * 2.2);
      fx.push({ obj: s, life: 0.45 + Math.random() * 0.25, max: 0.7, type: "debris", mat: s.material, vel: dir });
    }
  }

  function spark(pos, color) { sprite(pos.clone(), color || "#ffffff", 0.5, 0.16, 1); }

  /* ---------- التصويب ---------- */
  function centerRay() {
    raycaster.setFromCamera({ x: 0, y: 0 }, camera);
    return raycaster;
  }
  function makeNameSprite(text, color) {
    const THREE = T();
    const c = document.createElement("canvas");
    c.width = 256; c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = "rgba(0,0,0,0)"; g.fillRect(0, 0, 256, 64);
    g.font = "bold 30px Tahoma, Arial"; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = color; g.shadowBlur = 14;
    g.fillStyle = "#ffffff"; g.fillText(text, 128, 34);
    const tex = new THREE.CanvasTexture(c);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.scale.set(1.1, 0.28, 1);
    sp.position.y = 1.5;
    return sp;
  }
  function raycastDrones(ox, oy) {
    if (!drones.length) return null;
    raycaster.setFromCamera({ x: ox || 0, y: oy || 0 }, camera);
    const meshes = [];
    drones.forEach(d => { if (d.alive) d.hitMeshes.forEach(m => meshes.push({ mesh: m, drone: d })); });
    const map = new Map(meshes.map(o => [o.mesh, o.drone]));
    const hits = centerRay().intersectObjects(meshes.map(o => o.mesh), false);
    if (!hits.length) return null;
    return { drone: map.get(hits[0].object), point: hits[0].point, distance: hits[0].distance };
  }
  function raycastAvatars(ox, oy) {
    raycaster.setFromCamera({ x: ox || 0, y: oy || 0 }, camera);
    const meshes = [];
    avatars.forEach(a => { if (a.alive) a.hitMeshes.forEach(m => meshes.push({ mesh: m, av: a })); });
    const map = new Map(meshes.map(o => [o.mesh, o.av]));
    const hits = centerRay().intersectObjects(meshes.map(o => o.mesh), false);
    if (!hits.length) return null;
    return { avatar: map.get(hits[0].object), point: hits[0].point, distance: hits[0].distance };
  }
  function forward() { const v = new THREE.Vector3(0, 0, -1); return v.applyQuaternion(camera.quaternion); }
  function muzzlePoint() {
    const THREE = T();
    const v = new THREE.Vector3(0.16, -0.14, -0.35);
    return v.applyQuaternion(camera.quaternion).add(camera.position);
  }
  function cameraPos() { return camera.position.clone(); }
  function bearingTo(pos) {
    const THREE = T();
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const r = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const v = pos.clone().sub(camera.position);
    v.y = 0;
    if (v.lengthSq() < 0.0001) return { deg: 0, dist: 0 };
    return { deg: Math.atan2(v.dot(r), v.dot(f)) * 180 / Math.PI, dist: v.length() };
  }
  function shake(amp) { shakeAmp = Math.min(0.9, shakeAmp + amp); }
  function addRecoil(deg, side) {
    recoilP += deg || 0.6;
    recoilY += (Math.random() - 0.5) * (side == null ? 0.35 : side) * (deg || 0.6);
  }

  /* ---------- الحلقة ---------- */
  function render(dt) {
    if (!renderer) return;
    fpsAcc += dt; fpsN++;
    if (fpsN >= 30) {
      const avg = fpsAcc / fpsN;
      if (avg > 0.034 && quality > 0.6) { quality = 0.6; renderer.setPixelRatio(1); }
      else if (avg < 0.019 && quality < 1) { quality = 1; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); }
      fpsAcc = 0; fpsN = 0;
    }
    for (let i = drones.length - 1; i >= 0; i--) {
      const d = drones[i];
      d.t += dt;
      d.group.position.addScaledVector(d.vel, dt);
      d.ring.rotation.z += dt * 2.4;
      d.body.rotation.y += dt * 1.6;
      d.body.rotation.x += dt * 0.9;
      const pulse = 0.86 + Math.sin(d.t * 6) * 0.14;
      d.halo.scale.setScalar((d.isBoss ? 1.05 : 0.66) * Math.min(d.size, 2.6) * pulse);
      if (d.rotors) d.rotors.forEach((r, i) => { r.rotation.y += dt * 30; });
      if (d.cloak) {
        const vis = 0.35 + 0.65 * Math.abs(Math.sin(d.t * 0.9));
        d.body.material.opacity = vis; d.body.material.transparent = true;
        d.halo.material.opacity = vis * 0.8;
      }
      if (d.slow > 0) { d.slow -= dt; d.ring.material.color.setHex(0x7fe4ff); }
      else if (d.color) d.ring.material.color.set(d.color);
    }
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.life -= dt;
      const k = Math.max(0, f.life / f.max);
      if (f.mat) f.mat.opacity = k;
      if (f.type === "debris") { f.obj.position.addScaledVector(f.vel, dt); f.vel.multiplyScalar(0.94); }
      if (f.type === "sprite" || f.type === "debris") f.obj.scale.multiplyScalar(1 + dt * 1.6);
      if (f.life <= 0) {
        if (f.obj.parent) f.obj.parent.remove(f.obj);
        if (f.geo) f.geo.dispose();
        if (f.mat) f.mat.dispose();
        fx.splice(i, 1);
      }
    }
    if (Math.abs(recoilP) > 0.0001) { recoilP *= Math.pow(0.02, dt); recoilY *= Math.pow(0.02, dt); }
    if (shakeAmp > 0.001) {
      camera.position.set((Math.random() - 0.5) * shakeAmp * 0.06, 1.45 + (Math.random() - 0.5) * shakeAmp * 0.06, (Math.random() - 0.5) * shakeAmp * 0.06);
      shakeAmp *= Math.pow(0.02, dt);
    } else camera.position.set(0, 1.45, 0);
    renderer.render(scene, camera);
  }

  return {
    init, resize, render,
    onOrientation, setScreenAngle, setYawOffset, getCompass, hasGyro, hasCompass, setTouchMode, isTouch, dragLook, setZoom, setFov,
    addDrone, removeDrone, clearDrones, drones,
    addAvatar, removeAvatar, clearAvatars, avatars, placeAvatar,
    beam, explosion, spark, sprite, muzzlePoint, forward, cameraPos, bearingTo, raycastDrones, raycastAvatars, shake, addRecoil,
    get scene() { return scene; }, get camera() { return camera; }
  };
})();
