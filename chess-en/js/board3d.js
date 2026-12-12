/* Grandmaster Chronicles - real 3D board (three.js r128) */
(function () {
  'use strict';
  var M = window.__GM;
  if (!M || !window.THREE) return;
  var T = window.THREE, C = M.C, Board = M.Board;
  var $ = M.$;

  var R = {
    ok: false, world: null, quality: 1, loading: null, cache: {},
    nodes: [], anims: [], sel: -1, legal: [], last: null, check: -1,
    az: 0, el: 0.80, dist: 19.0, tAz: 0, tEl: 0.80, tDist: 19.0,
    drag: null, pinch: null, raf: 0, hover: -1, t0: 0
  };

  var scene, camera, renderer, canvas, wrap, group, pieceGroup, hlGroup, boardMats = {}, frame, sun, envTex = null, sceneTint = null;

  // ---------- graphics budget ----------
  // auto picks a level from the device; the user can override it in Settings
  var QNUM = { low: 0.35, medium: 0.7, high: 1 };
  function detectGfx() {
    try {
      var s = M.settings || {};
      if (s.gfx && s.gfx !== 'auto') return s.gfx;
    } catch (e) {}
    var ua = navigator.userAgent || '';
    var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    var cores = navigator.hardwareConcurrency || (mobile ? 4 : 8);
    var mem = navigator.deviceMemory || (mobile ? 3 : 8);
    if (mobile && (cores <= 4 || mem <= 2)) return 'low';
    if (mobile) return 'medium';
    return 'high';
  }
  var GFX = detectGfx();
  if (GFX !== 'low' && GFX !== 'medium' && GFX !== 'high') GFX = 'high';
  R.gfx = GFX;
  R.quality = QNUM[GFX];
  R.maxDpr = GFX === 'high' ? 2 : (GFX === 'medium' ? 1.35 : 1);
  R.frameMin = GFX === 'high' ? 0 : (GFX === 'medium' ? 20 : 33);  // ms between renders
  R.dirty = true;
  R.lastTick = 0;
  R.frames = 0; R.fpsT0 = 0; R.fps = 0;
  try { document.documentElement.classList.toggle('gfx-low', GFX === 'low'); } catch (e) {}

  function webglOK() {
    try {
      var c = document.createElement('canvas');
      var g = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
      return !!g;
    } catch (e) { return false; }
  }
  if (!webglOK()) { window.__B3D_DISABLED = true; return; }
  var geoCache = {};

  function sqX(f, r) { return (f - 3.5); }
  function sqZ(f, r) { return (3.5 - r); }
  function posFor(sq) {
    var f = C.fileOf(sq), r = C.rankOf(sq);
    var x = sqX(f, r), z = sqZ(f, r);
    if (Board.flip) { x = -x; z = -z; }
    return { x: x, z: z };
  }

  // ---------- textures (4K source -> canvas downsample for phone GPU) ----------
  function loadTex(url, size, srgb) {
    var key = url + '|' + size;
    if (R.cache[key]) return Promise.resolve(R.cache[key]);
    return new Promise(function (res) {
      var img = new Image();
      img.onload = function () {
        var cv = document.createElement('canvas');
        cv.width = cv.height = size;
        var g = cv.getContext('2d');
        g.drawImage(img, 0, 0, size, size);
        var tx = new T.CanvasTexture(cv);
        tx.wrapS = tx.wrapT = T.RepeatWrapping;
        if (srgb) tx.encoding = T.sRGBEncoding;
        tx.anisotropy = 4;
        tx.needsUpdate = true;
        R.cache[key] = tx;
        res(tx);
      };
      img.onerror = function () { res(null); };
      img.src = url;
    });
  }

  var PACK = { royal: 'royal', egypt: 'desert', cyber: 'space', forest: 'wood', obsidian: 'volcano', studio: 'castle', ice: 'ice', jungle: 'jungle' };
  function curWorld() {
    try {
      if (window.G && window.G.cfg && window.G.cfg.world) return window.G.cfg.world;
      if (M.settings && M.settings.world) return M.settings.world;
    } catch (e) {}
    return 'royal';
  }
  function texBase(w) { return 'tex/' + (PACK[w] || w) + '/'; }
  function hdriBase(w) { return 'hdri/' + (PACK[w] || w) + '.jpg'; }

  function loadWorld(w) {
    if (R.world === w) return Promise.resolve();
    R.world = w;
    var b = texBase(w), sz = GFX === 'high' ? 1024 : (GFX === 'medium' ? 768 : 512);
    return Promise.all([
      loadTex(b + 'color.jpg', sz, true),
      loadTex(b + 'normal.jpg', sz, false),
      loadTex(b + 'rough.jpg', sz, false),
      loadTex(b + 'disp.jpg', sz, false)
    ]).then(function (t) {
      var color = t[0], normal = t[1], rough = t[2], disp = t[3];
      [['light', 0xffffff, 1], ['dark', 0x6b6b70, 1]].forEach(function (p) {
        var m = boardMats[p[0]] || new T.MeshStandardMaterial({});
        m.map = color;
        m.normalMap = normal;
        m.roughnessMap = rough;
        m.roughness = 1;
        m.metalness = 0.05;
        m.color = new T.Color(p[1]);
        m.envMapIntensity = 0.75;
        m.needsUpdate = true;
        boardMats[p[0]] = m;
      });
      if (frame && frame.material) {
        frame.material.map = color;
        frame.material.normalMap = normal;
        frame.material.roughnessMap = rough;
        frame.material.displacementMap = disp;
        frame.material.displacementScale = 0.06;
        frame.material.color = new T.Color(0x2a2a30);
        frame.material.needsUpdate = true;
      }
      return loadEnv(w);
    });
  }

  function loadEnv(w) {
    return new Promise(function (res) {
      var url = hdriBase(w);
      if (R.cache['env|' + w]) { applyEnv(R.cache['env|' + w]); return res(); }
      var img = new Image();
      img.onload = function () {
        var tx = new T.Texture(img);
        tx.mapping = T.EquirectangularReflectionMapping;
        tx.encoding = T.sRGBEncoding;
        var pm = new T.PMREMGenerator(renderer);
        pm.compileEquirectangularShader();
        var env = pm.fromEquirectangular(tx).texture;
        tx.dispose(); pm.dispose();
        R.cache['env|' + w] = env;
        applyEnv(env);
        res();
      };
      img.onerror = function () { res(); };
      img.src = url;
    });
  }
  function applyEnv(env) {
    R.dirty = true;
    envTex = env;
    scene.environment = env;
    scene.background = (sceneTint != null) ? new T.Color(sceneTint) : env;
    if (sceneTint != null && scene.fog) scene.fog.color.setHex(sceneTint);
    if (boardMats.light) boardMats.light.needsUpdate = true;
    if (boardMats.dark) boardMats.dark.needsUpdate = true;
  }

  // ---------- piece geometry ----------
  function lathe(profile, seg) {
    var pts = profile.map(function (p) { return new T.Vector2(p[0], p[1]); });
    return new T.LatheGeometry(pts, seg || 32);
  }

  function knightHead() {
    var s = new T.Shape();
    s.moveTo(-0.14, 0.00);
    s.lineTo(0.15, 0.00);
    s.lineTo(0.17, 0.07);
    s.bezierCurveTo(0.10, 0.13, 0.06, 0.18, 0.05, 0.24);      // chest
    s.bezierCurveTo(0.12, 0.28, 0.20, 0.34, 0.24, 0.42);      // jaw forward
    s.bezierCurveTo(0.28, 0.48, 0.28, 0.54, 0.24, 0.57);      // muzzle
    s.lineTo(0.13, 0.59);                                     // mouth line
    s.bezierCurveTo(0.16, 0.66, 0.15, 0.73, 0.11, 0.78);      // face
    s.lineTo(0.09, 0.86);                                     // ear tip
    s.bezierCurveTo(0.04, 0.88, 0.00, 0.84, -0.01, 0.79);     // ear back
    s.bezierCurveTo(-0.09, 0.72, -0.16, 0.60, -0.18, 0.47);   // mane
    s.bezierCurveTo(-0.20, 0.34, -0.20, 0.20, -0.16, 0.08);
    s.lineTo(-0.14, 0.00);
    var g = new T.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.022, bevelSegments: 2, curveSegments: 16 });
    g.translate(0, 0, -0.09);
    return g;
  }

  function buildGeo(type) {
    if (geoCache[type]) return geoCache[type];
    var parts = [];
    var base = [[0.0, 0.0], [0.32, 0.0], [0.32, 0.055], [0.28, 0.085], [0.235, 0.115], [0.215, 0.15]];
    function cone(r, h, y, n) {
      var c = new T.ConeGeometry(r, h, n || 8);
      c.translate(0, y, 0);
      return c;
    }
    function ring(r, tube, y) {
      var t = new T.TorusGeometry(r, tube, 8, 28);
      t.rotateX(Math.PI / 2);
      t.translate(0, y, 0);
      return t;
    }
    if (type === 'P') {
      parts.push(lathe(base.concat([[0.20, 0.185], [0.125, 0.235], [0.10, 0.33], [0.105, 0.44], [0.15, 0.485], [0.155, 0.515], [0.085, 0.545], [0.075, 0.575], [0.115, 0.63], [0.145, 0.70], [0.135, 0.775], [0.085, 0.85], [0.0, 0.885]], 40)));
    } else if (type === 'R') {
      parts.push(lathe(base.concat([[0.195, 0.185], [0.175, 0.30], [0.168, 0.60], [0.175, 0.70], [0.215, 0.75], [0.235, 0.80], [0.235, 0.855], [0.20, 0.87], [0.0, 0.87]], 40)));
      parts.push(ring(0.225, 0.028, 0.86));
      for (var i = 0; i < 8; i++) {
        var a = i / 8 * Math.PI * 2;
        var b = new T.BoxGeometry(0.075, 0.15, 0.055);
        b.translate(Math.cos(a) * 0.205, 0.945, Math.sin(a) * 0.205);
        parts.push(b);
      }
    } else if (type === 'N') {
      parts.push(lathe(base.concat([[0.19, 0.185], [0.165, 0.26], [0.17, 0.33], [0.155, 0.38], [0.0, 0.40]], 40)));
      var h = knightHead();
      h.translate(0, 0.30, 0);
      parts.push(h);
      var mane = new T.BoxGeometry(0.05, 0.30, 0.22);
      mane.rotateZ(0.22);
      mane.translate(-0.13, 0.62, 0);
      parts.push(mane);
    } else if (type === 'B') {
      parts.push(lathe(base.concat([[0.185, 0.185], [0.13, 0.25], [0.108, 0.44], [0.118, 0.56], [0.165, 0.615], [0.175, 0.645], [0.10, 0.68], [0.085, 0.72], [0.12, 0.79], [0.155, 0.875], [0.145, 0.945], [0.09, 1.005], [0.0, 1.03]], 40)));
      var bulb = new T.SphereGeometry(0.115, 20, 14);
      bulb.scale(1, 1.25, 1);
      bulb.translate(0, 1.10, 0);
      parts.push(bulb);
      var fin = new T.SphereGeometry(0.045, 12, 10);
      fin.translate(0, 1.235, 0);
      parts.push(fin);
    } else if (type === 'Q') {
      parts.push(lathe(base.concat([[0.205, 0.185], [0.15, 0.27], [0.122, 0.50], [0.132, 0.70], [0.19, 0.775], [0.20, 0.805], [0.125, 0.845], [0.115, 0.90], [0.175, 0.975], [0.20, 1.02], [0.155, 1.045], [0.0, 1.055]], 40)));
      for (var q = 0; q < 9; q++) {
        var aq = q / 9 * Math.PI * 2;
        var sp = cone(0.042, 0.17, 1.10, 7);
        sp.translate(Math.cos(aq) * 0.175, 0, Math.sin(aq) * 0.175);
        parts.push(sp);
        var bead = new T.SphereGeometry(0.032, 10, 8);
        bead.translate(Math.cos(aq) * 0.175, 1.19, Math.sin(aq) * 0.175);
        parts.push(bead);
      }
      var crownCore = new T.SphereGeometry(0.10, 16, 12);
      crownCore.scale(1, 1.1, 1);
      crownCore.translate(0, 1.14, 0);
      parts.push(crownCore);
    } else {
      parts.push(lathe(base.concat([[0.215, 0.185], [0.158, 0.27], [0.132, 0.52], [0.142, 0.74], [0.20, 0.815], [0.21, 0.845], [0.135, 0.885], [0.125, 0.94], [0.185, 1.015], [0.21, 1.06], [0.16, 1.085], [0.0, 1.095]], 40)));
      parts.push(ring(0.185, 0.03, 1.07));
      for (var k2 = 0; k2 < 6; k2++) {
        var ak = k2 / 6 * Math.PI * 2 + 0.4;
        var kc = cone(0.045, 0.14, 1.14, 6);
        kc.translate(Math.cos(ak) * 0.17, 0, Math.sin(ak) * 0.17);
        parts.push(kc);
      }
      var c1 = new T.BoxGeometry(0.05, 0.26, 0.05); c1.translate(0, 1.28, 0);
      var c2 = new T.BoxGeometry(0.17, 0.05, 0.05); c2.translate(0, 1.315, 0);
      parts.push(c1, c2);
    }
    var merged = mergeGeos(parts);
    geoCache[type] = merged;
    return merged;
  }

  function mergeGeos(list) {
    var total = 0, i, g;
    for (i = 0; i < list.length; i++) {
      g = list[i].index ? list[i].toNonIndexed() : list[i];
      list[i] = g;
      total += g.attributes.position.count;
    }
    var pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
    var o3 = 0, o2 = 0;
    for (i = 0; i < list.length; i++) {
      g = list[i];
      pos.set(g.attributes.position.array, o3);
      nor.set(g.attributes.normal.array, o3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, o2);
      o3 += g.attributes.position.array.length;
      o2 += (g.attributes.uv ? g.attributes.uv.array.length : (g.attributes.position.count * 2));
    }
    var out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.setAttribute('uv', new T.BufferAttribute(uv, 2));
    out.computeBoundingSphere();
    return out;
  }

  var PIECE_H = { P: 0.98, R: 1.06, N: 1.30, B: 1.16, Q: 1.30, K: 1.36 };
  var pieceMats = {};

  function pieceMat(color) {
    if (pieceMats[color]) return pieceMats[color];
    var m = new T.MeshStandardMaterial({
      color: color === 'w' ? 0xf3ead6 : 0x23242b,
      roughness: color === 'w' ? 0.34 : 0.28,
      metalness: color === 'w' ? 0.10 : 0.55,
      envMapIntensity: 1.0
    });
    pieceMats[color] = m;
    return m;
  }

  function makePiece(type, color) {
    var g = new T.Group();
    var mesh = new T.Mesh(buildGeo(type), pieceMat(color));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.scale.setScalar(PIECE_H[type] || 1);
    g.add(mesh);
    g.userData = { type: type, color: color };
    return g;
  }

  // ---------- scene ----------
  function ensure() {
    if (R.ok) return true;
    wrap = $('#boardWrap');
    if (!wrap) return false;
    try {
      canvas = document.createElement('canvas');
      canvas.id = 'gl3d';
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;z-index:3;border-radius:14px';
      wrap.appendChild(canvas);
      renderer = new T.WebGLRenderer({ canvas: canvas, antialias: GFX !== 'low', alpha: false, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, R.maxDpr));
      renderer.shadowMap.enabled = GFX !== 'low';
      renderer.shadowMap.type = GFX === 'high' ? T.PCFSoftShadowMap : T.PCFShadowMap;
      renderer.outputEncoding = T.sRGBEncoding;
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
    scene = new T.Scene();
    scene.fog = new T.FogExp2(0x0a0a12, 0.018);
    camera = new T.PerspectiveCamera(42, 1, 0.1, 120);
    group = new T.Group();
    scene.add(group);

    // frame
    var fseg = GFX === 'high' ? 40 : (GFX === 'medium' ? 20 : 8);
    frame = new T.Mesh(new T.BoxGeometry(9.4, 0.5, 9.4, fseg, 1, fseg), new T.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.7, metalness: 0.25 }));
    frame.position.y = -0.26;
    frame.receiveShadow = true;
    frame.castShadow = true;
    group.add(frame);

    // ground shadow catcher
    var ground = new T.Mesh(new T.CircleGeometry(26, 48), new T.MeshStandardMaterial({ color: 0x12131a, roughness: 0.95, metalness: 0.0 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.53;
    ground.receiveShadow = true;
    scene.add(ground);

    // tiles
    var tileGeo = new T.BoxGeometry(0.985, 0.14, 0.985);
    boardMats.light = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.05 });
    boardMats.dark = new T.MeshStandardMaterial({ color: 0x6b6b70, roughness: 0.9, metalness: 0.05 });
    for (var r = 0; r < 8; r++) {
      for (var f = 0; f < 8; f++) {
        var sq = r * 8 + f;
        var m = new T.Mesh(tileGeo, (r + f) % 2 === 0 ? boardMats.dark : boardMats.light);
        var p = posFor(sq);
        m.position.set(p.x, 0, p.z);
        m.receiveShadow = true;
        m.userData.sq = sq;
        group.add(m);
      }
    }

    pieceGroup = new T.Group(); group.add(pieceGroup);
    hlGroup = new T.Group(); group.add(hlGroup);

    sun = new T.DirectionalLight(0xfff0dc, 2.0);
    sun.position.set(6.5, 13, 7.5);
    sun.castShadow = GFX !== 'low';
    var shs = GFX === 'high' ? 2048 : 1024;
    sun.shadow.mapSize.set(shs, shs);
    sun.shadow.camera.left = -7; sun.shadow.camera.right = 7;
    sun.shadow.camera.top = 7; sun.shadow.camera.bottom = -7;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 40;
    sun.shadow.bias = -0.0012;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    scene.add(new T.HemisphereLight(0xbdd0ff, 0x14161d, 0.55));
    var rim = new T.DirectionalLight(0x9fc4ff, 0.55);
    rim.position.set(-8, 6, -7);
    scene.add(rim);

      bindInput();
      R.ok = true;
      resize();
      loop();
      return true;
    } catch (e) {
      console.warn('3D init failed: ' + (e && e.message));
      var bb = $('#board');
      if (bb) bb.style.display = '';
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
      R.ok = false;
      window.__B3D_DISABLED = true;
      return false;
    }
  }

  function resize() {
    if (!renderer || !wrap) return;
    var w = wrap.clientWidth || 300, h = wrap.clientHeight || 300;
    var dpr = Math.min(window.devicePixelRatio || 1, R.maxDpr);
    R.dirty = true;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
  }

  function placeCamera() {
    if (!camera) return;
    var ce = Math.cos(R.el), se = Math.sin(R.el);
    camera.position.set(R.dist * ce * Math.sin(R.az), R.dist * se, R.dist * ce * Math.cos(R.az));
    camera.lookAt(0, -0.25, 0);
  }

  function moving() {
    if (R.dirty || R.anims.length) return true;
    if (hlGroup && hlGroup.userData.pulse) return true;
    return Math.abs(R.tAz - R.az) > 0.001 || Math.abs(R.tEl - R.el) > 0.001 || Math.abs(R.tDist - R.dist) > 0.001;
  }

  function loop() {
    R.raf = requestAnimationFrame(loop);
    var tnow = performance.now();
    if (R.frameMin && tnow - R.lastTick < R.frameMin) return;
    // nothing changed: draw nothing and spend nothing, but keep a slow heartbeat so the
    // canvas can never be left blank by the compositor after a tab switch
    if (!moving() && tnow - (R.lastRenderAt || 0) < 1500) return;
    R.lastTick = tnow;
    R.dirty = false;
    R.az += (R.tAz - R.az) * 0.14;
    R.el += (R.tEl - R.el) * 0.14;
    R.dist += (R.tDist - R.dist) * 0.14;
    placeCamera();
    var now = performance.now();
    for (var i = R.anims.length - 1; i >= 0; i--) {
      var a = R.anims[i];
      var k = Math.min(1, (now - a.t0) / a.dur);
      var e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      a.node.position.x = a.from.x + (a.to.x - a.from.x) * e;
      a.node.position.z = a.from.z + (a.to.z - a.from.z) * e;
      a.node.position.y = Math.sin(k * Math.PI) * (a.arc || 0.55);
      if (k >= 1) { a.node.position.set(a.to.x, 0, a.to.z); R.anims.splice(i, 1); }
    }
    if (hlGroup && hlGroup.userData.pulse) {
      var s = 1 + Math.sin(now / 240) * 0.08;
      hlGroup.userData.pulse.scale.set(s, 1, s);
    }
    renderer.render(scene, camera);
    R.lastRenderAt = tnow;
    R.frames++;
    if (!R.fpsT0) R.fpsT0 = tnow;
    else if (tnow - R.fpsT0 >= 1000) { R.fps = Math.round(R.frames * 1000 / (tnow - R.fpsT0)); R.frames = 0; R.fpsT0 = tnow; }
  }

  // ---------- input ----------
  function bindInput() {
    function local(ev) {
      var b = canvas.getBoundingClientRect();
      return { x: ev.clientX - b.left, y: ev.clientY - b.top, w: b.width, h: b.height };
    }
    canvas.addEventListener('pointerdown', function (ev) {
      canvas.setPointerCapture && canvas.setPointerCapture(ev.pointerId);
      R.drag = { x: ev.clientX, y: ev.clientY, az: R.tAz, el: R.tEl, moved: 0, t: Date.now() };
      R.pinch = null;
    });
    canvas.addEventListener('pointermove', function (ev) {
      if (!R.drag) return;
      var dx = ev.clientX - R.drag.x, dy = ev.clientY - R.drag.y;
      R.drag.moved = Math.max(R.drag.moved, Math.abs(dx) + Math.abs(dy));
      // the view is fixed: dragging never spins or tilts the board
    });
    canvas.addEventListener('pointerup', function (ev) {
      var d = R.drag;
      R.drag = null;
      if (!d || d.moved > 9 || Date.now() - d.t > 700) return;
      var sq = pick(ev.clientX, ev.clientY);
      if (sq < 0) return;
      var board = $('#board');
      if (!board) return;
      var cev = new MouseEvent('click', { clientX: ev.clientX, clientY: ev.clientY, bubbles: true, cancelable: true });
      board.dispatchEvent(cev);
    });
    canvas.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      R.tDist = Math.max(8, Math.min(24, R.tDist + ev.deltaY * 0.012));
    }, { passive: false });
    canvas.addEventListener('touchstart', function (ev) {
      if (ev.touches.length === 2) {
        var a = ev.touches[0], b = ev.touches[1];
        R.pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), dist: R.tDist };
        R.drag = null;
      }
    }, { passive: true });
    canvas.addEventListener('touchmove', function (ev) {
      if (R.pinch && ev.touches.length === 2) {
        var a = ev.touches[0], b = ev.touches[1];
        var d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        R.tDist = Math.max(8, Math.min(24, R.pinch.dist * (R.pinch.d / Math.max(1, d))));
      }
    }, { passive: true });
    canvas.addEventListener('touchend', function () { R.pinch = null; });
  }

  var ray = new T.Raycaster(), ndc = new T.Vector2(), plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  function pick(cx, cy) {
    if (!renderer) return -1;
    var b = canvas.getBoundingClientRect();
    ndc.x = ((cx - b.left) / b.width) * 2 - 1;
    ndc.y = -((cy - b.top) / b.height) * 2 + 1;
    ray.setFromCamera(ndc, camera);
    var hit = new T.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return -1;
    var f = Math.round(hit.x + 3.5), r = Math.round(3.5 - hit.z);
    if (f < 0 || f > 7 || r < 0 || r > 7) return -1;
    if (Board.flip) { f = 7 - f; r = 7 - r; }
    return r * 8 + f;
  }

  // ---------- highlights ----------
  function clearHL() {
    while (hlGroup.children.length) {
      var c = hlGroup.children.pop();
      hlGroup.remove(c);
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }
    hlGroup.userData.pulse = null;
  }

  function planeFor(sq, color, y, op, size) {
    var g = new T.PlaneGeometry(size || 0.9, size || 0.9);
    var m = new T.MeshBasicMaterial({ color: color, transparent: true, opacity: op, depthWrite: false, blending: T.AdditiveBlending });
    var mesh = new T.Mesh(g, m);
    mesh.rotation.x = -Math.PI / 2;
    var p = posFor(sq);
    mesh.position.set(p.x, y || 0.09, p.z);
    hlGroup.add(mesh);
    return mesh;
  }

  function drawHL() {
    R.dirty = true;
    clearHL();
    if (R.last) { planeFor(R.last.from, 0x66d9ff, 0.09, 0.22); planeFor(R.last.to, 0x66d9ff, 0.09, 0.34); }
    if (R.sel >= 0) planeFor(R.sel, 0xffd479, 0.10, 0.5);
    for (var i = 0; i < R.legal.length; i++) {
      var m = R.legal[i];
      var isCap = m.f === 'c' || m.f === 'e';
      var pm = planeFor(m.to, isCap ? 0xff6b6b : 0x8effc1, 0.10, isCap ? 0.45 : 0.55, isCap ? 0.86 : 0.30);
      if (isCap) pm.material.blending = T.NormalBlending;
    }
    if (R.check >= 0) {
      var p = planeFor(R.check, 0xff2d55, 0.11, 0.6);
      hlGroup.userData.pulse = p;
    }
  }

  // ---------- public board API (patched in place) ----------
  var ORIG = {
    build: Board.build, layout: Board.layout, render: Board.render, paintLast: Board.paintLast,
    paintCheck: Board.paintCheck, clearSel: Board.clearSel, showSel: Board.showSel,
    pieceAt: Board.pieceAt, squareFromPoint: Board.squareFromPoint, size: Board.size, setCamera: Board.setCamera
  };

  function fallback(name, self, args) { return ORIG[name].apply(self || Board, args || []); }

  Board.size = function () {
    if (!R.ok) return fallback('size', this, arguments);
    ORIG.size.call(this);
    resize();
  };

  Board.build = function () {
    if (!ensure()) return fallback('build', this, arguments);
    var b = $('#board');
    if (b) b.style.display = 'none';
    this.tiles = [];
    this.pieces = {};
    loadWorld(curWorld());
    R.nodes.forEach(function (n) { pieceGroup.remove(n); });
    R.nodes = [];
    R.anims = [];
    drawHL();
    resize();
    placeCamera();
  };

  Board.layout = function () {
    if (!R.ok) return fallback('layout', this, arguments);
    R.nodes.forEach(function (n) {
      if (n.userData.sq >= 0) { var p = posFor(n.userData.sq); n.position.set(p.x, 0, p.z); }
    });
    group.children.forEach(function (c) {
      if (c.userData && c.userData.sq != null) { var p = posFor(c.userData.sq); c.position.set(p.x, 0, p.z); }
    });
    drawHL();
    resize();
  };

  Board.render = function (st, animate) {
    if (!R.ok) return fallback('render', this, arguments);
    var want = [];
    for (var i = 0; i < 64; i++) if (st.b[i]) want.push({ sq: i, p: st.b[i] });
    var pool = R.nodes.slice(), keep = [], add = [];
    want.forEach(function (w) {
      for (var j = 0; j < pool.length; j++) {
        var n = pool[j];
        if (n.userData.sq === w.sq && n.userData.type === w.p.toUpperCase() && n.userData.color === C.colorOf(w.p)) {
          keep.push(n); pool.splice(j, 1); return;
        }
      }
      add.push(w);
    });
    var moved = [];
    add = add.filter(function (w) {
      for (var j = 0; j < pool.length; j++) {
        var n = pool[j];
        if (n.userData.type === w.p.toUpperCase() && n.userData.color === C.colorOf(w.p)) {
          moved.push({ node: n, to: w.sq }); pool.splice(j, 1); return false;
        }
      }
      return true;
    });
    pool.forEach(function (n) {
      pieceGroup.remove(n);
      var idx = R.nodes.indexOf(n);
      if (idx >= 0) R.nodes.splice(idx, 1);
    });
    moved.forEach(function (mv) {
      var from = posFor(mv.node.userData.sq), to = posFor(mv.to);
      mv.node.userData.sq = mv.to;
      if (animate === false) { mv.node.position.set(to.x, 0, to.z); return; }
      R.anims.push({ node: mv.node, from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, t0: performance.now(), dur: 230, arc: 0.55 });
    });
    add.forEach(function (w) {
      var n = makePiece(w.p.toUpperCase(), C.colorOf(w.p));
      var p = posFor(w.sq);
      n.position.set(p.x, 0, p.z);
      n.userData.sq = w.sq;
      pieceGroup.add(n);
      R.nodes.push(n);
    });
    R.last = this.lastMove || null;
    R.check = st && C.inCheck(st, st.turn) ? C.kingSquare(st, st.turn) : -1;
    var cw = curWorld();
    if (cw !== R.world) loadWorld(cw);
    drawHL();
  };

  Board.paintLast = function () {
    if (!R.ok) return fallback('paintLast', this, arguments);
    R.last = this.lastMove || null; drawHL();
  };
  Board.paintCheck = function (st) {
    if (!R.ok) return fallback('paintCheck', this, arguments);
    R.check = st && C.inCheck(st, st.turn) ? C.kingSquare(st, st.turn) : -1; drawHL();
  };
  Board.clearSel = function () {
    if (!R.ok) return fallback('clearSel', this, arguments);
    this.sel = -1; this.legal = []; R.sel = -1; R.legal = []; drawHL();
  };
  Board.showSel = function (sq, moves) {
    if (!R.ok) return fallback('showSel', this, arguments);
    this.sel = sq; this.legal = moves; R.sel = sq; R.legal = moves || []; drawHL();
  };
  Board.pieceAt = function (sq) {
    if (!R.ok) return fallback('pieceAt', this, arguments);
    for (var i = 0; i < R.nodes.length; i++) if (R.nodes[i].userData.sq === sq) return R.nodes[i];
    return null;
  };
  Board.squareScreen = function (sq) {
    try {
      var p = posFor(sq), v = new T.Vector3(p.x, 0.06, p.z);
      v.project(camera);
      var r = canvas.getBoundingClientRect();
      return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
    } catch (e) { return null; }
  };
  Board.squareFromPoint = function (x, y) {
    if (!R.ok) return fallback('squareFromPoint', this, arguments);
    return pick(x, y);
  };
  Board.setCamera = function (preset) {
    if (!R.ok) return fallback('setCamera', this, arguments);
    var map = {
      top: [0, 1.22, 15.6], broadcast: [0, 0.80, 19.0], dramatic: [0, 0.66, 17.4], tilt: [0, 0.92, 18.2]
    };
    var p = map[preset] || map.broadcast;
    R.tAz = p[0]; R.tEl = p[1]; R.tDist = p[2];
  };

  Board.info = function () {
    if (!renderer) return { ok: false };
    var i = renderer.info;
    return {
      gfx: GFX, quality: R.quality, maxDpr: R.maxDpr,
      drawCalls: i.render.calls, triangles: i.render.triangles,
      geometries: i.memory.geometries, textures: i.memory.textures,
      programs: i.programs ? i.programs.length : null,
      shadow: GFX !== 'low', shadowMap: GFX === 'high' ? 2048 : 1024,
      canvas: { w: renderer.domElement.width, h: renderer.domElement.height },
      dpr: renderer.getPixelRatio(), fps: R.fps
    };
  };
  Board.setGfx = function (level) {
    if (level !== 'auto' && !QNUM[level]) return;
    GFX = level === 'auto' ? detectGfx() : level;
    R.gfx = GFX; R.quality = QNUM[GFX];
    R.maxDpr = GFX === 'high' ? 2 : (GFX === 'medium' ? 1.35 : 1);
    R.frameMin = GFX === 'high' ? 0 : (GFX === 'medium' ? 20 : 33);
    try { document.documentElement.classList.toggle('gfx-low', GFX === 'low'); } catch (e) {}
    if (renderer) {
      renderer.shadowMap.enabled = GFX !== 'low';
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, R.maxDpr));
      if (sun) { sun.castShadow = GFX !== 'low'; var sh = GFX === 'high' ? 2048 : 1024; sun.shadow.mapSize.set(sh, sh); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
      resize();
    }
    R.world = null;                      // re-pull the world at the new texture size
    loadWorld(curWorld());
    R.dirty = true;
  };
  Board.gfx = function () { return GFX; };
  try { document.addEventListener('visibilitychange', function () { R.dirty = true; }); } catch (e) {}
  Board.bench = function (n) {
    if (!renderer || !scene) return null;
    n = n || 40;
    var t0 = performance.now();
    for (var i = 0; i < n; i++) { R.dirty = true; renderer.render(scene, camera); }
    var ms = (performance.now() - t0) / n;
    R.dirty = true;
    return +ms.toFixed(2);
  };
  Board.deviceCaps = function () {
    return { cores: navigator.hardwareConcurrency || null, mem: navigator.deviceMemory || null, dpr: window.devicePixelRatio, mobile: /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') };
  };
  Board.setWorld3D = function (w) { return loadWorld(w); };
  Board.is3D = function () { return !!R.ok; };
  Board.setPieceStyle = function (st) {
    if (!st) return false;
    ['w', 'b'].forEach(function (c) {
      var m = pieceMats[c]; if (!m || !st[c]) return;
      if (st[c].color != null) m.color.setHex(st[c].color);
      if (st[c].roughness != null) m.roughness = st[c].roughness;
      if (st[c].metalness != null) m.metalness = st[c].metalness;
      m.needsUpdate = true;
    });
    R.dirty = true; return true;
  };
  Board.setTableStyle = function (hex) {
    if (frame && frame.material) { frame.material.color.setHex(hex); frame.material.needsUpdate = true; }
    try { if (ground && ground.material && ground.material.map == null) { ground.material.color.setHex(hex); ground.material.needsUpdate = true; } } catch (e) {}
    R.dirty = true; return true;
  };
  Board.setSceneTint = function (hex) {
    try {
      sceneTint = (hex == null) ? null : hex;
      if (scene) {
        scene.background = (sceneTint == null) ? (envTex || null) : new T.Color(sceneTint);
        if (sceneTint != null && scene.fog) scene.fog.color.setHex(sceneTint);
      }
      R.dirty = true; return true;
    } catch (e) { return false; }
  };
  Board.getSceneTint = function () { return sceneTint; };
  Board.sceneInfo = function () {
    try {
      return { bgType: scene.background ? (scene.background.type || 'tex') : 'null',
        bgHex: (scene.background && scene.background.getHexString) ? scene.background.getHexString() : null,
        env: !!envTex, tint: sceneTint, fog: scene.fog ? scene.fog.color.getHexString() : null,
        canvases: document.querySelectorAll('canvas').length, myCanvas: canvas === document.querySelector('canvas') };
    } catch (e) { return { err: String(e) }; }
  };
  window.__B3D = R;
})();
