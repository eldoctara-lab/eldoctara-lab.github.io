/* fx.js — move trails and capture animations (visual only, drawn over the board). */
(function () {
  'use strict';
  var M = window.__GM; if (!M) return;
  var cv = null, ctx = null, raf = null, parts = [], trails = [], rings = [], t0 = 0;

  var MOVE = {
    none:    { c: [232, 194, 116], n: 0,  w: 0,    ring: 0 },
    gold:    { c: [246, 212, 120], n: 16, w: 1.0,  ring: 1 },
    ice:     { c: [150, 220, 255], n: 18, w: 1.1,  ring: 1 },
    fire:    { c: [255, 140, 70],  n: 22, w: 1.2,  ring: 1 },
    neon:    { c: [90, 240, 255],  n: 20, w: 1.3,  ring: 1 },
    aurora:  { c: [180, 140, 255], n: 26, w: 1.5,  ring: 1 }
  };
  var CAP = {
    none:    { c: [232, 194, 116], n: 0,  r: 0,   shake: 0 },
    sparks:  { c: [255, 226, 150], n: 18, r: 1.0, shake: 0 },
    shatter: { c: [200, 230, 255], n: 22, r: 1.2, shake: 0 },
    ember:   { c: [255, 120, 60],  n: 26, r: 1.3, shake: 1 },
    shock:   { c: [160, 230, 255], n: 20, r: 1.6, shake: 1 },
    nova:    { c: [210, 170, 255], n: 34, r: 2.0, shake: 1 }
  };
  function eq(kind, id) {
    var meta = window.__meta && window.__meta.meta; if (!meta || !meta.equip) return null;
    var v = meta.equip[kind]; return v || null;
  }
  function ensure() {
    if (cv) return true;
    var stage = document.getElementById('stage'); if (!stage) return false;
    cv = document.createElement('canvas');
    cv.id = 'gfxOverlay';
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3';
    stage.appendChild(cv);
    ctx = cv.getContext('2d');
    resize();
    return true;
  }
  function resize() {
    if (!cv) return;
    var r = cv.parentNode.getBoundingClientRect();
    cv.width = Math.max(1, Math.floor(r.width * (window.devicePixelRatio || 1)));
    cv.height = Math.max(1, Math.floor(r.height * (window.devicePixelRatio || 1)));
    ctx.setTransform(window.devicePixelRatio || 1, 0, 0, window.devicePixelRatio || 1, 0, 0);
  }
  window.addEventListener('resize', function () { resize(); });

  function pt(sq) {
    if (!sq && sq !== 0) return null;
    try {
      if (M.Board && M.Board.squareScreen) return M.Board.squareScreen(sq);
    } catch (e) {}
    // 2D fallback: read the DOM board
    var b = document.getElementById('board'); if (!b) return null;
    var r = b.getBoundingClientRect(), f = sq & 7, rk = sq >> 3;
    return { x: r.left + (f + 0.5) * r.width / 8, y: r.top + (rk + 0.5) * r.height / 8 };
  }
  function sprite(rgb) {
    var key = rgb.join(',');
    if (sprite.c[key]) return sprite.c[key];
    var c = document.createElement('canvas'); c.width = c.height = 48;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
    gr.addColorStop(0, 'rgba(' + key + ',1)');
    gr.addColorStop(0.4, 'rgba(' + key + ',.6)');
    gr.addColorStop(1, 'rgba(' + key + ',0)');
    g.fillStyle = gr; g.beginPath(); g.arc(24, 24, 24, 0, 6.284); g.fill();
    sprite.c[key] = c; return c;
  }
  sprite.c = {};

  function loop(t) {
    raf = requestAnimationFrame(loop);
    var now = t || performance.now();
    if (now - t0 < 28) return;
    t0 = now;
    if (!ctx) return;
    var r = cv.parentNode.getBoundingClientRect();
    ctx.clearRect(0, 0, r.width, r.height);
    var i, p;
    for (i = trails.length - 1; i >= 0; i--) {
      var tr = trails[i]; tr.life -= 0.045;
      if (tr.life <= 0) { trails.splice(i, 1); continue; }
      ctx.globalAlpha = Math.max(0, tr.life) * 0.55;
      ctx.strokeStyle = 'rgba(' + tr.c.join(',') + ',1)';
      ctx.lineWidth = tr.w; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(tr.a.x - r.left, tr.a.y - r.top); ctx.lineTo(tr.b.x - r.left, tr.b.y - r.top); ctx.stroke();
    }
    for (i = rings.length - 1; i >= 0; i--) {
      var g = rings[i]; g.life -= 0.05;
      if (g.life <= 0) { rings.splice(i, 1); continue; }
      var k = 1 - g.life;
      ctx.globalAlpha = Math.max(0, g.life) * 0.8;
      ctx.strokeStyle = 'rgba(' + g.c.join(',') + ',1)';
      ctx.lineWidth = 2 * g.life + 0.8;
      ctx.beginPath(); ctx.arc(g.x - r.left, g.y - r.top, 6 + k * 46 * g.s, 0, 6.284); ctx.stroke();
    }
    for (i = parts.length - 1; i >= 0; i--) {
      p = parts[i]; p.life -= 0.03; p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.vx *= 0.985;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      var sz = p.r * (0.7 + (1 - p.life) * 0.9);
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.drawImage(p.s, p.x - r.left - sz, p.y - r.top - sz, sz * 2, sz * 2);
    }
    ctx.globalAlpha = 1;
    if (!trails.length && !rings.length && !parts.length && raf) { cancelAnimationFrame(raf); raf = null; }
  }
  function kick() { if (!raf) { t0 = 0; raf = requestAnimationFrame(loop); } }

  function move(from, to, kind, quiet) {
    if (!ensure()) return false;
    var cfg = MOVE[kind || eq('movefx') || 'gold'] || MOVE.gold;
    if (!cfg.n) return false;
    var a = pt(from), b = pt(to); if (!a || !b) return false;
    trails.push({ a: a, b: b, c: cfg.c, life: 1, w: 2.4 * cfg.w });
    rings.push({ x: b.x, y: b.y, c: cfg.c, life: 1, s: 0.7 });
    for (var i = 0; i < (quiet ? Math.round(cfg.n * 0.5) : cfg.n); i++) {
      var t = Math.random();
      parts.push({
        x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
        vx: (Math.random() - 0.5) * 2.2, vy: (Math.random() - 0.5) * 2.2 - 0.4,
        r: 2 + Math.random() * 3.5, life: 1, s: sprite(cfg.c)
      });
    }
    kick(); return true;
  }
  function capture(sq, kind) {
    if (!ensure()) return false;
    var cfg = CAP[kind || eq('capfx') || 'sparks'] || CAP.sparks;
    if (!cfg.n) return false;
    var p = pt(sq); if (!p) return false;
    rings.push({ x: p.x, y: p.y, c: cfg.c, life: 1, s: cfg.r });
    rings.push({ x: p.x, y: p.y, c: [255, 255, 255], life: 0.7, s: cfg.r * 0.6 });
    for (var i = 0; i < cfg.n; i++) {
      var ang = Math.random() * 6.284, sp = 1.4 + Math.random() * 3.4 * cfg.r;
      parts.push({
        x: p.x, y: p.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 1.2,
        r: 2.5 + Math.random() * 4.5, life: 1, s: sprite(cfg.c)
      });
    }
    if (cfg.shake && navigator.vibrate) navigator.vibrate(22);
    kick(); return true;
  }
  function clear() { trails.length = 0; rings.length = 0; parts.length = 0; if (ctx) { var r = cv.parentNode.getBoundingClientRect(); ctx.clearRect(0, 0, r.width, r.height); } }

  M.fx = { move: move, capture: capture, clear: clear, MOVE: MOVE, CAP: CAP };
})();
