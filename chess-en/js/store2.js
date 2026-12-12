/* store2.js — large catalog with live 3D preview before buying. */
(function () {
  'use strict';
  var M = window.__GM; if (!M || !window.__meta) return;
  var meta = window.__meta.meta, DB = M.DB, $ = M.$, toast = M.toast;
  function T(a, b) { return M.isAR() ? a : b; }

  var PIECES = [
    { id: 'classic', n: ['كلاسيكي', 'Classic'], p: 0, d: ['القطع الأصلية', 'Original set'], st: { w: { color: 0xf3ead6, roughness: 0.34, metalness: 0.10 }, b: { color: 0x23242b, roughness: 0.28, metalness: 0.55 } } },
    { id: 'marble', n: ['رخام', 'Marble'], p: 400, d: ['لمعة ناعمة', 'Soft marble'], st: { w: { color: 0xfbfaf6, roughness: 0.12, metalness: 0.05 }, b: { color: 0x34383f, roughness: 0.16, metalness: 0.12 } } },
    { id: 'gold', n: ['ذهبي ملكي', 'Royal Gold'], p: 600, d: ['ذهب مصقول', 'Polished gold'], st: { w: { color: 0xf7d98a, roughness: 0.18, metalness: 0.85 }, b: { color: 0x1b1b20, roughness: 0.22, metalness: 0.72 } } },
    { id: 'ebony', n: ['أبنوس وعاج', 'Ebony & Ivory'], p: 800, d: ['تباين فخم', 'High contrast'], st: { w: { color: 0xe8d9b8, roughness: 0.55, metalness: 0.04 }, b: { color: 0x0d0d10, roughness: 0.42, metalness: 0.18 } } },
    { id: 'ruby', n: ['ياقوت أسطوري', 'Legendary Ruby'], p: 1500, d: ['إصدار أسطوري', 'Legendary'], st: { w: { color: 0xffe6d8, roughness: 0.20, metalness: 0.55 }, b: { color: 0x8e1f3f, roughness: 0.20, metalness: 0.62 } } },
    { id: 'emerald', n: ['زمرد', 'Emerald'], p: 1200, d: ['أخضر عميق', 'Deep green'], st: { w: { color: 0xe9f5e6, roughness: 0.16, metalness: 0.35 }, b: { color: 0x1c5c46, roughness: 0.18, metalness: 0.55 } } },
    { id: 'sapphire', n: ['ياقوت أزرق', 'Sapphire'], p: 1200, d: ['أزرق ملكي', 'Royal blue'], st: { w: { color: 0xe6eeff, roughness: 0.15, metalness: 0.4 }, b: { color: 0x1b3a72, roughness: 0.16, metalness: 0.6 } } },
    { id: 'neon', n: ['نيون سايبر', 'Cyber Neon'], p: 2000, d: ['أسطوري متوهج', 'Legendary glow'], st: { w: { color: 0x9dfbff, roughness: 0.05, metalness: 0.95 }, b: { color: 0x101820, roughness: 0.08, metalness: 0.9 } } }
  ];
  var TABLES = [
    { id: 'classic', n: ['كلاسيك', 'Classic'], p: 0, c: 0x2a2a30, d: ['إطار داكن', 'Dark frame'] },
    { id: 'wood', n: ['خشب الجوز', 'Walnut'], p: 300, c: 0x5a3b22, d: ['خشب دافئ', 'Warm wood'] },
    { id: 'night', n: ['أزرق ليلي', 'Midnight'], p: 500, c: 0x1d2b3a, d: ['أزرق هادئ', 'Calm blue'] },
    { id: 'wine', n: ['نبيذي', 'Wine'], p: 500, c: 0x3d1f1f, d: ['أحمر غامق', 'Deep red'] },
    { id: 'jade', n: ['يَشْم', 'Jade'], p: 900, c: 0x1f4a3d, d: ['أخضر شرقي', 'Eastern green'] },
    { id: 'royal', n: ['أرجواني ملكي', 'Royal Purple'], p: 1100, c: 0x3a2456, d: ['بنفسجي فخم', 'Regal purple'] },
    { id: 'sand', n: ['رملي', 'Desert Sand'], p: 700, c: 0x6b5334, d: ['صحراوي', 'Desert tone'] },
    { id: 'obsidian', n: ['سبج أسطوري', 'Legendary Obsidian'], p: 1800, c: 0x0d0f14, d: ['أسود لامع', 'Glossy black'] }
  ];
  var SCENES = [
    { id: 'none', n: ['افتراضي', 'Default'], p: 0, c: null, d: ['خلفية العالم', 'World backdrop'] },
    { id: 'dusk', n: ['غروب', 'Dusk'], p: 600, c: 0x2a1b2e, d: ['بنفسجي غروب', 'Sunset purple'] },
    { id: 'ocean', n: ['محيط', 'Ocean'], p: 600, c: 0x0e2233, d: ['أزرق محيط', 'Deep sea'] },
    { id: 'forest', n: ['غابة', 'Forest'], p: 800, c: 0x10241a, d: ['أخضر غابة', 'Forest night'] },
    { id: 'inferno', n: ['جحيم أسطوري', 'Legendary Inferno'], p: 2000, c: 0x2b0d0d, d: ['أحمر ناري', 'Fiery red'] }
  ];
  var FRAMES = [
    { id: 'none', n: ['بدون إطار', 'No frame'], p: 0, c: '#3a3a44', d: ['بسيط', 'Plain'] },
    { id: 'gold', n: ['إطار ذهبي', 'Gold frame'], p: 400, c: '#e7c877', d: ['لمعة ذهب', 'Gold shine'] },
    { id: 'silver', n: ['إطار فضي', 'Silver frame'], p: 300, c: '#c9d2dd', d: ['فضي', 'Silver'] },
    { id: 'ruby', n: ['إطار ياقوت', 'Ruby frame'], p: 700, c: '#d24a5f', d: ['أحمر', 'Red'] },
    { id: 'emerald', n: ['إطار زمرد', 'Emerald frame'], p: 700, c: '#3fbf87', d: ['أخضر', 'Green'] },
    { id: 'mythic', n: ['إطار أسطوري', 'Legendary frame'], p: 1600, c: '#a86bff', d: ['أسطوري', 'Legendary'] }
  ];
  var TITLES = [
    { id: 'none', n: ['بدون لقب', 'No title'], p: 0, t: '', d: ['بسيط', 'Plain'] },
    { id: 'rookie', n: ['مبتدئ طموح', 'Eager Rookie'], p: 200, t: 'مبتدئ طموح', d: ['لقب بداية', 'Starter title'] },
    { id: 'hunter', n: ['صياد الملكات', 'Queen Hunter'], p: 500, t: 'صياد الملكات', d: ['لقب هجومي', 'Aggressive'] },
    { id: 'tactician', n: ['سيد التكتيك', 'Tactician'], p: 900, t: 'سيد التكتيك', d: ['تكتيك', 'Tactics'] },
    { id: 'master', n: ['أستاذ', 'Master'], p: 1400, t: 'أستاذ', d: ['خبرة', 'Experience'] },
    { id: 'legend', n: ['أسطورة الشطرنج', 'Chess Legend'], p: 2500, t: 'أسطورة الشطرنج', d: ['أعلى لقب', 'Top title'] }
  ];
  var MOVEFX = [
    { id: 'none', n: ['بدون مؤثر', 'No effect'], p: 0, d: ['الحركة العادية', 'Plain move'], e: 'none' },
    { id: 'gold', n: ['أثر ذهبي', 'Golden Trail'], p: 300, d: ['خط ذهب خلف القطعة', 'Gold streak'], e: 'gold' },
    { id: 'ice', n: ['أثر جليدي', 'Frost Trail'], p: 500, d: ['أزرق بارد', 'Cold blue'], e: 'ice' },
    { id: 'fire', n: ['أثر ناري', 'Ember Trail'], p: 600, d: ['شرر برتقالي', 'Orange sparks'], e: 'fire' },
    { id: 'neon', n: ['نبضة نيون', 'Neon Pulse'], p: 900, d: ['سايبر توهج', 'Cyber glow'], e: 'neon' },
    { id: 'aurora', n: ['شفق أسطوري', 'Legendary Aurora'], p: 1800, d: ['أسطوري بنفسجي', 'Legendary violet'], e: 'aurora' }
  ];
  var CAPFX = [
    { id: 'none', n: ['بدون مؤثر', 'No effect'], p: 0, d: ['الأكل العادي', 'Plain capture'], e: 'none' },
    { id: 'sparks', n: ['شرر', 'Sparks'], p: 300, d: ['شرر ذهبي عند الأكل', 'Gold sparks'], e: 'sparks' },
    { id: 'shatter', n: ['تحطيم', 'Shatter'], p: 500, d: ['حطام جليدي', 'Ice shards'], e: 'shatter' },
    { id: 'ember', n: ['انفجار جمر', 'Ember Blast'], p: 700, d: ['نار واهتزاز', 'Fire and shake'], e: 'ember' },
    { id: 'shock', n: ['موجة صدمة', 'Shockwave'], p: 1000, d: ['دائرة صدمة', 'Pulse ring'], e: 'shock' },
    { id: 'nova', n: ['نوفا أسطورية', 'Legendary Nova'], p: 2200, d: ['أقوى انفجار', 'Biggest blast'], e: 'nova' }
  ];
  var CATS = [
    { key: 'pieces', slot: 'pieces', list: PIECES, t: ['أطقم القطع', 'Piece sets'] },
    { key: 'tables', slot: 'table', list: TABLES, t: ['أشكال الطاولة', 'Table finishes'] },
    { key: 'scenes', slot: 'scene', list: SCENES, t: ['خلفيات اللوحة', 'Board backgrounds'] },
    { key: 'frames', slot: 'frame', list: FRAMES, t: ['إطارات الصورة', 'Avatar frames'] },
    { key: 'titles', slot: 'title', list: TITLES, t: ['الألقاب', 'Titles'] },
    { key: 'movefx', slot: 'movefx', list: MOVEFX, t: ['مؤثرات الحركة', 'Move effects'] },
    { key: 'capfx', slot: 'capfx', list: CAPFX, t: ['مؤثرات الأكل', 'Capture animations'] }
  ];
  function ensure() {
    meta.owned = meta.owned || {}; meta.equip = meta.equip || {};
    CATS.forEach(function (c) {
      if (!meta.owned[c.key]) meta.owned[c.key] = (c.key === 'movefx' || c.key === 'capfx') ? ['none'] : [];
      if (c.key === 'movefx' || c.key === 'capfx') {
        if (!meta.equip[c.slot]) meta.equip[c.slot] = 'none';
      } else if (!meta.equip[c.slot]) meta.equip[c.slot] = c.list[0].id;
    });
    DB.set('meta', meta);
  }
  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return list[0]; }
  function sceneCss(c) {
    var st = document.getElementById('stage'); if (!st) return;
    if (c == null) { st.style.background = ''; st.style.boxShadow = ''; return; }
    var h = '#' + ('000000' + c.toString(16)).slice(-6);
    st.style.background = 'radial-gradient(120% 90% at 50% 0%, ' + h + ' 0%, #0a0d16 78%)';
    st.style.boxShadow = 'inset 0 0 90px -20px ' + h;
  }
  function applyAll() {
    var B = M.Board || {};
    var ps = find(PIECES, meta.equip.pieces), tb = find(TABLES, meta.equip.table), sc = find(SCENES, meta.equip.scene);
    try { if (B.setPieceStyle) B.setPieceStyle(ps.st); } catch (e) {}
    try { if (B.setTableStyle) B.setTableStyle(tb.c); } catch (e) {}
    try { if (B.setSceneTint) B.setSceneTint(sc.c); } catch (e) {}
    sceneCss(sc.c);
  }
  function applyOne(slot, item) {
    var B = M.Board || {};
    if (slot === 'pieces' && B.setPieceStyle) B.setPieceStyle(item.st);
    else if (slot === 'table' && B.setTableStyle) B.setTableStyle(item.c);
    else if (slot === 'scene') { if (B.setSceneTint) B.setSceneTint(item.c); sceneCss(item.c); }
  }
  function hex(c) { return '#' + ('000000' + c.toString(16)).slice(-6); }
  function priceTag(p) { return p ? '★ ' + p : T('مجاني', 'Free'); }
  function row(cat, it) {
    var owned = meta.owned[cat.key].indexOf(it.id) >= 0, eq = meta.equip[cat.slot] === it.id;
    var chip = cat.key === 'tables' ? '<div style="width:26px;height:26px;border-radius:8px;background:' + hex(it.c) + ';border:1px solid #444"></div>'
      : cat.key === 'scenes' ? '<div style="width:26px;height:26px;border-radius:8px;background:' + (it.c == null ? '#15151d' : hex(it.c)) + ';border:1px solid #444"></div>'
        : cat.key === 'frames' ? '<div style="width:26px;height:26px;border-radius:50%;border:3px solid ' + it.c + '"></div>'
          : cat.key === 'titles' ? '<div style="font-size:16px;width:26px;text-align:center">❝</div>'
            : (cat.key === 'movefx' || cat.key === 'capfx')
              ? '<div style="width:26px;height:26px;border-radius:50%;background:radial-gradient(circle,' + (window.__GM.fx ? 'rgb(' + ((cat.key === 'movefx' ? window.__GM.fx.MOVE[it.e] : window.__GM.fx.CAP[it.e]) || { c: [232, 194, 116] }).c.join(',') + ')' : '#e8c274') + ',transparent 70%)"></div>'
              : '<div style="font-size:20px;width:26px;text-align:center;color:' + hex(it.st.w.color) + ';text-shadow:0 0 1px #000,0 1px 2px #000">♞</div>';
    var act = eq ? '<div class="small" style="color:#7fd18b">' + T('مُفعّل', 'In use') + '</div>'
      : '<div class="btn ghost" style="padding:6px 10px;font-size:12px" data-prev="' + cat.key + ':' + it.id + '">' + T('معاينة', 'Preview') + '</div>';
    return '<div class="glass" style="padding:9px;margin-bottom:7px;display:flex;align-items:center;gap:10px">' + chip +
      '<div style="flex:1"><b>' + (M.isAR() ? it.n[0] : it.n[1]) + '</b><div class="small">' + (M.isAR() ? it.d[0] : it.d[1]) + '</div></div>' +
      '<div class="small" style="margin-right:4px">' + (owned ? (eq ? '' : T('مِلكك', 'Owned')) : priceTag(it.p)) + '</div>' + act + '</div>';
  }
  function storePage() {
    stopDemo();
    ensure();
    var h = '<div class="glass" style="padding:12px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center">' +
      '<div><b style="font-size:18px">★ ' + (meta.pts | 0) + '</b> <span class="small">' + T('نقطة', 'points') + '</span></div>' +
      '<div class="small">' + window.__meta.rank() + ' · L' + window.__meta.level() + '</div></div>';
    CATS.forEach(function (c) {
      h += '<div class="small" style="margin:10px 4px 6px">' + (M.isAR() ? c.t[0] : c.t[1]) + ' · ' + c.list.length + '</div>';
      c.list.forEach(function (it) { h += row(c, it); });
    });
    h += '<div class="small" style="margin-top:12px;line-height:1.7">' + T('كل حاجة بتتشاف على اللوحة قبل الشراء. النقاط بتيجي من المباريات.', 'Everything can be previewed on the board before buying. Points come from games.') + '</div>';
    $('#pageTitle').textContent = T('المتجر', 'Store');
    $('#pageBody').innerHTML = h;
    M.screen('page');
    applyAll();
  }
  function bar(kind, id, saved) {
    var cat = null; CATS.forEach(function (c) { if (c.key === kind) cat = c; });
    var it = find(cat.list, id), owned = meta.owned[kind].indexOf(id) >= 0;
    var old = document.getElementById('prevBar'); if (old) old.remove();
    var d = document.createElement('div');
    d.id = 'prevBar';
    d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:9999;padding:12px 14px;background:rgba(10,10,14,.96);border-top:1px solid #2c2c36;display:flex;align-items:center;gap:10px';
    d.innerHTML = '<div style="flex:1"><b>' + (M.isAR() ? it.n[0] : it.n[1]) + '</b><div class="small">' + (owned ? T('عندك بالفعل', 'You own this') : priceTag(it.p)) + '</div></div>' +
      (owned ? '<div class="btn" id="prevEq">' + T('استخدام', 'Use') + '</div>'
        : '<div class="btn" id="prevBuy">' + T('شراء', 'Buy') + ' ★' + it.p + '</div>') +
      '<div class="btn ghost" id="prevClose">' + T('رجوع', 'Back') + '</div>';
    document.body.appendChild(d);
    function back() {
      stopDemo();
      Object.keys(saved).forEach(function (k) { meta.equip[k] = saved[k]; });
      DB.set('meta', meta); applyAll(); d.remove();
      try { window.__game.leaveGame(); } catch (e) {}
      storePage();
    }
    document.getElementById('prevClose').addEventListener('click', back);
    var buy = document.getElementById('prevBuy');
    if (buy) buy.addEventListener('click', function () {
      if ((meta.pts | 0) < it.p) { toast(T('نقاطك مش كفاية', 'Not enough points'), 2200); return; }
      meta.pts -= it.p; meta.owned[kind].push(id); meta.equip[cat.slot] = id; DB.set('meta', meta);
      stopDemo();
      toast('✓ ' + (M.isAR() ? it.n[0] : it.n[1]), 1800); d.remove();
      try { window.__game.leaveGame(); } catch (e) {}
      storePage();
    });
    var eqb = document.getElementById('prevEq');
    if (eqb) eqb.addEventListener('click', function () {
      stopDemo();
      meta.equip[cat.slot] = id; DB.set('meta', meta); applyAll(); d.remove();
      try { window.__game.leaveGame(); } catch (e) {}
      storePage();
    });
  }
  function simplePreview(cat, it) {
    var owned = meta.owned[cat.key].indexOf(it.id) >= 0;
    $('#pageTitle').textContent = M.isAR() ? it.n[0] : it.n[1];
    $('#pageBody').innerHTML = '<div class="glass" style="padding:20px;text-align:center">' +
      '<div style="width:86px;height:86px;margin:0 auto;border-radius:50%;border:4px solid ' + (cat.key === 'frames' ? it.c : '#3a3a44') + ';display:flex;align-items:center;justify-content:center;font-size:40px">' + (M.profile.avatar || '♔') + '</div>' +
      '<div style="margin-top:10px;font-size:17px;font-weight:700">' + (M.profile.name || 'Player') + '</div>' +
      '<div class="small">' + (cat.key === 'titles' ? (it.t || T('بدون لقب', 'No title')) : (M.isAR() ? it.n[0] : it.n[1])) + '</div>' +
      '<div style="margin-top:14px">' + (owned ? '<div class="btn" id="prevEq2">' + T('استخدام', 'Use') + '</div>' : '<div class="btn" id="prevBuy2">' + T('شراء', 'Buy') + ' ★' + it.p + '</div>') + '</div>' +
      '<div class="btn ghost" id="prevClose2" style="margin-top:8px">' + T('رجوع', 'Back') + '</div></div>';
    M.screen('page');
    document.getElementById('prevClose2').addEventListener('click', storePage);
    var b2 = document.getElementById('prevBuy2');
    if (b2) b2.addEventListener('click', function () {
      if ((meta.pts | 0) < it.p) { toast(T('نقاطك مش كفاية', 'Not enough points'), 2200); return; }
      meta.pts -= it.p; meta.owned[cat.key].push(it.id); meta.equip[cat.slot] = it.id; DB.set('meta', meta); storePage();
    });
    var e2 = document.getElementById('prevEq2');
    if (e2) e2.addEventListener('click', function () { meta.equip[cat.slot] = it.id; DB.set('meta', meta); storePage(); });
  }
  var demo = null;
  function stopDemo() { if (demo) { clearInterval(demo); demo = null; } try { if (window.__GM.fx) window.__GM.fx.clear(); } catch (e) {} }
  function preview(kind, id) {
    var cat = null; CATS.forEach(function (c) { if (c.key === kind) cat = c; });
    if (!cat) return;
    var it = find(cat.list, id), saved = JSON.parse(JSON.stringify(meta.equip));
    if (cat.key === 'frames' || cat.key === 'titles') return simplePreview(cat, it);
    if (cat.key === 'movefx' || cat.key === 'capfx') {
      meta.equip[cat.slot] = it.id; DB.set('meta', meta);
      try { window.__game.startGame({ mode: 'pass', base: 0, inc: 0, human: 'w' }); } catch (e) {}
      stopDemo();
      demo = setInterval(function () {
        try {
          if (cat.key === 'movefx') window.__GM.fx.move(12, 28, it.e);
          else window.__GM.fx.capture(28, it.e);
        } catch (e) {}
      }, 1100);
      setTimeout(function () { bar(kind, id, saved); }, 700);
      return;
    }
    try { window.__game.startGame({ mode: 'pass', base: 0, inc: 0, human: 'w' }); } catch (e) {}
    applyOne(cat.slot, it);
    setTimeout(function () { applyOne(cat.slot, it); bar(kind, id, saved); }, 900);
  }
  document.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    if (t.closest('[data-meta="store"]')) { e.preventDefault(); e.stopPropagation(); storePage(); return; }
    var pv = t.closest('[data-prev]');
    if (pv) { e.preventDefault(); e.stopPropagation(); var p2 = pv.dataset.prev.split(':'); preview(p2[0], p2[1]); }
  }, true);
  ensure(); applyAll();
  window.__store2 = { page: storePage, preview: preview, applyAll: applyAll, cats: CATS };
})();
