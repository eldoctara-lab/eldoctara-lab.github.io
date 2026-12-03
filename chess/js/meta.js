/* meta.js — economy (points), store (piece sets + table finishes), ranks,
   achievements, daily/weekly rewards, cloud-save scaffolding. */
(function () {
  'use strict';
  var M = window.__GM; if (!M) return;
  var DB = M.DB, $ = M.$, toast = M.toast;

  var PIECES = [
    { id: 'classic', n: ['كلاسيكي', 'Classic'], p: 0, d: ['القطع الأصلية', 'Original set'],
      st: { w: { color: 0xf3ead6, roughness: 0.34, metalness: 0.10 }, b: { color: 0x23242b, roughness: 0.28, metalness: 0.55 } } },
    { id: 'marble', n: ['رخام', 'Marble'], p: 400, d: ['لمعة ناعمة كالرخام', 'Soft marble sheen'],
      st: { w: { color: 0xfbfaf6, roughness: 0.12, metalness: 0.05 }, b: { color: 0x34383f, roughness: 0.16, metalness: 0.12 } } },
    { id: 'gold', n: ['ذهبي ملكي', 'Royal Gold'], p: 600, d: ['ذهب مصقول', 'Polished gold'],
      st: { w: { color: 0xf7d98a, roughness: 0.18, metalness: 0.85 }, b: { color: 0x1b1b20, roughness: 0.22, metalness: 0.72 } } },
    { id: 'ebony', n: ['أبنوس وعاج', 'Ebony & Ivory'], p: 800, d: ['تباين كلاسيكي فخم', 'Classic high contrast'],
      st: { w: { color: 0xe8d9b8, roughness: 0.55, metalness: 0.04 }, b: { color: 0x0d0d10, roughness: 0.42, metalness: 0.18 } } },
    { id: 'ruby', n: ['ياقوت أسطوري', 'Legendary Ruby'], p: 1500, d: ['إصدار أسطوري', 'Legendary edition'],
      st: { w: { color: 0xffe6d8, roughness: 0.20, metalness: 0.55 }, b: { color: 0x8e1f3f, roughness: 0.20, metalness: 0.62 } } }
  ];
  var TABLES = [
    { id: 'classic', n: ['كلاسيك', 'Classic'], p: 0, c: 0x2a2a30, d: ['إطار رمادي داكن', 'Dark grey frame'] },
    { id: 'wood', n: ['خشب الجوز', 'Walnut Wood'], p: 300, c: 0x5a3b22, d: ['خشب دافئ', 'Warm wood'] },
    { id: 'night', n: ['أزرق ليلي', 'Midnight Blue'], p: 500, c: 0x1d2b3a, d: ['أزرق هادئ', 'Calm deep blue'] },
    { id: 'wine', n: ['نبيذي', 'Wine Red'], p: 500, c: 0x3d1f1f, d: ['أحمر غامق', 'Deep red'] },
    { id: 'jade', n: ['يَشْم أخضر', 'Jade'], p: 900, c: 0x1f4a3d, d: ['أخضر شرقي', 'Eastern green'] }
  ];
  var RANKS = [
    [1, 'مبتدئ', 'Beginner'], [3, 'لاعب واعد', 'Rising Player'], [5, 'محترف', 'Pro'],
    [7, 'خبير', 'Expert'], [9, 'أستاذ', 'Master'], [12, 'أستاذ دولي', 'International Master'],
    [16, 'جراند ماستر', 'Grandmaster'], [21, 'أسطورة', 'Legend']
  ];
  var ACH = [
    { id: 'w1', n: ['أول فوز', 'First win'], p: 50, f: function (pr) { return (pr.wins || 0) >= 1; } },
    { id: 'w5', n: ['٥ انتصارات', '5 wins'], p: 100, f: function (pr) { return (pr.wins || 0) >= 5; } },
    { id: 'w25', n: ['٢٥ انتصار', '25 wins'], p: 300, f: function (pr) { return (pr.wins || 0) >= 25; } },
    { id: 'g10', n: ['١٠ مباريات', '10 games'], p: 100, f: function (pr) { return (pr.games || 0) >= 10; } },
    { id: 's3', n: ['سلسلة ٣', '3 in a row'], p: 150, f: function (pr, mt) { return Math.max(pr.streak || 0, pr.best || 0, mt.streakBest || 0) >= 3; } },
    { id: 's5', n: ['سلسلة ٥', '5 in a row'], p: 250, f: function (pr, mt) { return Math.max(pr.best || 0, mt.streakBest || 0) >= 5; } },
    { id: 'p10', n: ['١٠ تمارين', '10 puzzles'], p: 150, f: function (pr) { return (pr.puzzles || 0) >= 10; } },
    { id: 'human', n: ['فوز على إنسان', 'Beat a human'], p: 200, f: function (pr, mt) { return (mt.winsHuman || 0) >= 1; } },
    { id: 'online', n: ['لاعب أونلاين', 'Played online'], p: 100, f: function (pr, mt) { return !!mt.modes.net; } },
    { id: 'rich', n: ['١٠٠٠ نقطة', '1000 points earned'], p: 250, f: function (pr, mt) { return (mt.totalEarned || 0) >= 1000; } },
    { id: 'daily7', n: ['٧ أيام متتالية', '7-day streak'], p: 200, f: function (pr, mt) { return (mt.dayStreak || 0) >= 7; } }
  ];

  var DEF = {
    pts: 0, xp: 0, totalEarned: 0, streakBest: 0, dayKey: '', dayStreak: 0,
    weekKey: '', weekWins: 0, weekClaimed: '', owned: { pieces: ['classic'], tables: ['classic'] },
    equip: { pieces: 'classic', table: 'classic' }, ach: {}, winsHuman: 0, winsBot: 0, modes: {}, log: []
  };
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  var stored = DB.get('meta', null) || {};
  var meta = clone(DEF);
  Object.keys(stored).forEach(function (k) { if (stored[k] != null) meta[k] = stored[k]; });
  if (!meta.owned || !meta.owned.pieces) meta.owned = { pieces: ['classic'], tables: ['classic'] };
  if (!meta.equip) meta.equip = { pieces: 'classic', table: 'classic' };
  M.meta = meta;
  function save() { try { DB.set('meta', meta); } catch (e) {} }

  function lvl() { return 1 + Math.floor(Math.sqrt(Math.max(0, meta.xp) / 60)); }
  function rank() { var r = RANKS[0], L = lvl(); RANKS.forEach(function (x) { if (L >= x[0]) r = x; }); return r; }
  function rankName() { var r = rank(); return M.isAR() ? r[1] : r[2]; }
  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }

  function applyLooks() {
    var B = (M.Board && M.Board.setPieceStyle) ? M.Board : window.__B3D;
    if (!B || !B.setPieceStyle) return;
    var ps = find(PIECES, meta.equip.pieces) || PIECES[0];
    var tb = find(TABLES, meta.equip.table) || TABLES[0];
    try { B.setPieceStyle(ps.st); B.setTableStyle(tb.c); } catch (e) {}
  }

  function todayKey(d) { d = d || new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function weekKey(d) {
    d = d || new Date(); var t = new Date(d.getTime()); t.setHours(0, 0, 0, 0);
    t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
    var w1 = new Date(t.getFullYear(), 0, 4);
    var n = 1 + Math.round(((t - w1) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7);
    return t.getFullYear() + 'W' + n;
  }
  var WEEK_GOAL = 5, WEEK_REWARD = 300;

  function checkAch(silent) {
    var got = [];
    ACH.forEach(function (a) {
      if (meta.ach[a.id]) return;
      var ok = false; try { ok = a.f(M.profile || {}, meta); } catch (e) {}
      if (ok) { meta.ach[a.id] = todayKey(); meta.pts += a.p; meta.totalEarned += a.p; got.push(a); }
    });
    if (got.length) { save(); chip(); }
    if (got.length && !silent) toast('★ ' + got.map(function (a) { return M.isAR() ? a.n[0] : a.n[1]; }).join(' · ') + '  +' + got.reduce(function (s, a) { return s + a.p; }, 0));
    return got;
  }

  function award() {
    var g = window.__game && window.__game.G;
    if (!g || !g.over || !g.result || g._metaAwarded) return null;
    g._metaAwarded = true;
    var res = g.result, mode = g.mode, seat = mode === 'net' ? g.netSeat : g.human;
    var win = !!res.winner && res.winner === seat, draw = !res.winner, pts = 0, why = '';
    if (mode === 'puzzle') { pts = win ? 25 : 5; why = win ? 'حل صحيح' : 'محاولة'; }
    else if (mode === 'net') {
      pts = win ? 150 : (draw ? 50 : 30); why = win ? 'فوز على لاعب حقيقي' : (draw ? 'تعادل' : 'خسارة');
      meta.modes.net = 1; if (win) meta.winsHuman = (meta.winsHuman || 0) + 1;
    } else if (mode === 'pass') { pts = win ? 60 : (draw ? 20 : 12); why = 'لاعبان على جهاز واحد'; }
    else { pts = win ? 40 : (draw ? 15 : 8); why = 'ضد الكمبيوتر'; if (win) meta.winsBot = (meta.winsBot || 0) + 1; }
    var bonus = 0;
    if (win && mode !== 'puzzle') {
      var st = Math.max(M.profile.streak || 0, 1);
      bonus = Math.round(pts * Math.min(0.5, Math.max(0, st - 1) * 0.1));
      if (bonus) why += ' · سلسلة ×' + (1 + bonus / pts).toFixed(1);
    }
    // daily bonus
    var today = todayKey(), daily = 0;
    if (meta.dayKey !== today) {
      var y = new Date(); y.setDate(y.getDate() - 1);
      meta.dayStreak = meta.dayKey === todayKey(y) ? (meta.dayStreak || 0) + 1 : 1;
      meta.dayKey = today; daily = 20; why += ' · مكافأة اليوم';
    }
    var wk = weekKey();
    if (meta.weekKey !== wk) { meta.weekKey = wk; meta.weekWins = 0; meta.weekClaimed = ''; }
    if (win && mode !== 'puzzle') meta.weekWins = (meta.weekWins || 0) + 1;
    var total = pts + bonus + daily;
    meta.pts += total; meta.xp += total; meta.totalEarned = (meta.totalEarned || 0) + total;
    meta.streakBest = Math.max(meta.streakBest || 0, M.profile.streak || 0, M.profile.best || 0);
    meta.log.push({ d: today, p: total, w: why });
    if (meta.log.length > 40) meta.log = meta.log.slice(-40);
    save(); chip(); checkAch();
    setTimeout(function () {
      try {
        var ob = document.getElementById('overlayBox'), ov = document.getElementById('overlay');
        if (ob && ov && ov.classList.contains('on')) ob.insertAdjacentHTML('afterbegin', '<div style="color:#e7c877;font-weight:700;font-size:15px;margin-bottom:6px">★ +' + total + ' ' + (M.isAR() ? 'نقطة' : 'pts') + '</div>');
      } catch (e) {}
      toast('+' + total + ' نقطة · ' + why, 3200);
    }, 700);
    return total;
  }

  // ---- hook game end (both local endGame and network applyState) ----
  function hook() {
    var gm = window.__game; if (!gm || gm.__metaHooked) return;
    gm.__metaHooked = true;
    ['endGame', 'applyState'].forEach(function (k) {
      var f = gm[k]; if (typeof f !== 'function') return;
      gm[k] = function () { var r = f.apply(this, arguments); try { setTimeout(award, 60); } catch (e) {} return r; };
    });
  }

  // ---- UI ----
  function page(title, html) {
    $('#pageTitle').textContent = title;
    $('#pageBody').innerHTML = html;
    M.screen('page');
    return $('#pageBody');
  }
  function chip() {
    var host = document.getElementById('metaChip');
    if (!host) {
      var ref = document.getElementById('chipProfile');
      if (!ref || !ref.parentNode) return;
      host = document.createElement('div');
      host.id = 'metaChip';
      host.className = 'chip';
      host.style.cssText = 'color:#e7c877;font-weight:700;white-space:nowrap';
      ref.parentNode.insertBefore(host, ref);
    }
    host.textContent = '★ ' + (meta.pts | 0) + ' · ' + rankName() + ' · L' + lvl();
  }
  function btn(label, attr, cls) { return '<div class="btn ' + (cls || '') + '" ' + attr + ' style="padding:8px 14px;font-size:13px">' + label + '</div>'; }

  function storePage() {
    var h = '<div class="glass" style="padding:12px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center">' +
      '<div><b style="font-size:18px">★ ' + (meta.pts | 0) + '</b> <span class="small">' + (M.isAR() ? 'نقطة' : 'points') + '</span></div>' +
      '<div class="small">' + rankName() + ' · L' + lvl() + '</div></div>';
    h += '<div class="small" style="margin:10px 4px 6px">' + (M.isAR() ? 'أطقم القطع' : 'Piece sets') + '</div>';
    PIECES.forEach(function (it) {
      var own = meta.owned.pieces.indexOf(it.id) >= 0, eq = meta.equip.pieces === it.id;
      h += '<div class="glass" style="padding:10px;margin-bottom:8px;display:flex;align-items:center;gap:10px">' +
        '<div style="font-size:22px;width:30px;text-align:center">♞</div>' +
        '<div style="flex:1"><b>' + (M.isAR() ? it.n[0] : it.n[1]) + '</b><div class="small">' + (M.isAR() ? it.d[0] : it.d[1]) + '</div></div>' +
        (eq ? '<div class="small" style="color:#7fd18b">' + (M.isAR() ? 'مُفعّل' : 'In use') + '</div>'
          : own ? btn(M.isAR() ? 'استخدام' : 'Use', 'data-meq="pieces:' + it.id + '"', 'ghost')
            : btn('★ ' + it.p, 'data-mbuy="pieces:' + it.id + '"', '')) + '</div>';
    });
    h += '<div class="small" style="margin:10px 4px 6px">' + (M.isAR() ? 'أشكال الطاولة' : 'Table finishes') + '</div>';
    TABLES.forEach(function (it) {
      var own = meta.owned.tables.indexOf(it.id) >= 0, eq = meta.equip.table === it.id;
      h += '<div class="glass" style="padding:10px;margin-bottom:8px;display:flex;align-items:center;gap:10px">' +
        '<div style="width:26px;height:26px;border-radius:8px;background:#' + ('000000' + it.c.toString(16)).slice(-6) + ';border:1px solid #444"></div>' +
        '<div style="flex:1"><b>' + (M.isAR() ? it.n[0] : it.n[1]) + '</b><div class="small">' + (M.isAR() ? it.d[0] : it.d[1]) + '</div></div>' +
        (eq ? '<div class="small" style="color:#7fd18b">' + (M.isAR() ? 'مُفعّل' : 'In use') + '</div>'
          : own ? btn(M.isAR() ? 'استخدام' : 'Use', 'data-meq="tables:' + it.id + '"', 'ghost')
            : btn('★ ' + it.p, 'data-mbuy="tables:' + it.id + '"', '')) + '</div>';
    });
    h += '<div class="small" style="margin-top:12px;line-height:1.7">' + (M.isAR()
      ? 'تكوّن النقاط من المباريات: فوز على لاعب حقيقي ١٥٠، على الكمبيوتر ٤٠، تعادل وخسارة أقل، وسلسلة الانتصارات تزيد المكاسب لحد ٥٠٪.' : 'Points come from games: 150 for a win over a human, 40 over the computer, less for draws and losses; win streaks add up to +50%.') + '</div>';
    page(M.isAR() ? 'المتجر' : 'Store', h);
    applyLooks();
  }

  function achPage() {
    var L = lvl(), r = rank(), h = '';
    h += '<div class="glass" style="padding:12px;margin-bottom:10px;text-align:center">' +
      '<div style="font-size:20px;font-weight:700">' + rankName() + ' · L' + L + '</div>' +
      '<div class="small">' + (M.isAR() ? 'المستوى' : 'Level') + ' ' + L + ' · ' + (meta.xp | 0) + ' XP</div>' +
      '<div style="height:8px;background:#222;border-radius:6px;margin-top:8px;overflow:hidden"><div style="height:100%;width:' + Math.min(100, Math.round(100 * (meta.xp % 60) / 60)) + '%;background:linear-gradient(90deg,#c8a44a,#f0d489)"></div></div></div>';
    // weekly challenge
    var done = meta.weekWins >= WEEK_GOAL;
    h += '<div class="glass" style="padding:12px;margin-bottom:10px">' +
      '<b>' + (M.isAR() ? 'تحدي الأسبوع' : 'Weekly challenge') + '</b>' +
      '<div class="small">' + (M.isAR() ? 'اكسب ' + WEEK_GOAL + ' مباريات هذا الأسبوع' : 'Win ' + WEEK_GOAL + ' games this week') + ' — ' + (meta.weekWins | 0) + '/' + WEEK_GOAL + '</div>' +
      '<div style="margin-top:8px">' + (meta.weekClaimed === weekKey() ? '<span class="small" style="color:#7fd18b">' + (M.isAR() ? 'تم الاستلام ✓' : 'Claimed ✓') + '</span>'
        : done ? btn((M.isAR() ? 'استلم ' : 'Claim ') + '★' + WEEK_REWARD, 'data-mclaim="1"', '') : '<span class="small">★' + WEEK_REWARD + '</span>') + '</div></div>';
    h += '<div class="small" style="margin:8px 4px">' + (M.isAR() ? 'الإنجازات' : 'Achievements') + ' · ' + Object.keys(meta.ach).length + '/' + ACH.length + '</div>';
    ACH.forEach(function (a) {
      var ok = !!meta.ach[a.id];
      h += '<div class="glass" style="padding:9px;margin-bottom:6px;display:flex;align-items:center;gap:10px;opacity:' + (ok ? 1 : .62) + '">' +
        '<div style="font-size:16px;color:' + (ok ? '#e7c877' : '#6b6b75') + '">' + (ok ? '★' : '○') + '</div>' +
        '<div style="flex:1"><b>' + (M.isAR() ? a.n[0] : a.n[1]) + '</b></div><div class="small">★' + a.p + '</div></div>';
    });
    h += '<div class="small" style="margin:10px 4px 6px">' + (M.isAR() ? 'النسخ الاحتياطي والاسترجاع' : 'Backup & restore') + '</div>';
    h += '<div class="glass" style="padding:10px">' +
      '<div class="small" style="line-height:1.6">' + (M.isAR() ? 'النقاط والمقتنيات محفوظة على الجهاز. كود النسخة ينقلها لجهاز تاني.' : 'Points and items are saved on this device. A save code moves them to another device.') + '</div>' +
      '<div style="display:flex;gap:8px;margin-top:8px">' + btn(M.isAR() ? 'نسخة' : 'Export', 'data-mexp="1"', 'ghost') + btn(M.isAR() ? 'استرجاع' : 'Import', 'data-mimp="1"', 'ghost') + '</div>' +
      '<textarea id="metaCode" class="inp" style="width:100%;height:64px;margin-top:8px;font-size:11px" placeholder="' + (M.isAR() ? 'الكود هنا' : 'code here') + '"></textarea>' +
      '<div class="small" style="margin-top:6px;line-height:1.6">' + (M.isAR() ? 'تسجيل الدخول بجوجل والحفظ السحابي بيحتاج مفتاح Firebase من صاحب اللعبة، فالحفظ دلوقتي على الجهاز + كود النسخة.' : 'Google sign-in and cloud sync need a Firebase key from the owner, so saving is local plus a save code for now.') + '</div></div>';
    page(M.isAR() ? 'الإنجازات والترتيب' : 'Achievements & rank', h);
  }

  function exportCode() {
    var data = { v: 1, profile: { name: M.profile.name, avatar: M.profile.avatar, wins: M.profile.wins, losses: M.profile.losses, draws: M.profile.draws, puzzles: M.profile.puzzles, streak: M.profile.streak, best: M.profile.best }, meta: meta };
    try { return btoa(unescape(encodeURIComponent(JSON.stringify(data)))); } catch (e) { return ''; }
  }
  function importCode(code) {
    try {
      var data = JSON.parse(decodeURIComponent(escape(atob((code || '').trim()))));
      if (!data || !data.meta) return false;
      Object.keys(data.meta).forEach(function (k) { meta[k] = data.meta[k]; });
      if (data.profile) Object.keys(data.profile).forEach(function (k) { if (data.profile[k] != null) M.profile[k] = data.profile[k]; });
      save(); DB.set('profile', M.profile); chip(); applyLooks(); return true;
    } catch (e) { return false; }
  }

  document.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    var buy = t.closest('[data-mbuy]'), eq = t.closest('[data-meq]'), cl = t.closest('[data-mclaim]');
    var ex = t.closest('[data-mexp]'), im = t.closest('[data-mimp]');
    if (buy) {
      var parts = buy.dataset.mbuy.split(':'), kind = parts[0], id = parts[1];
      var it = find(kind === 'pieces' ? PIECES : TABLES, id); if (!it) return;
      if (meta.owned[kind].indexOf(id) >= 0) return;
      if (meta.pts < it.p) { toast(M.isAR() ? 'نقاطك مش كفاية — كسب مباريات الأول' : 'Not enough points — win some games first', 2400); return; }
      meta.pts -= it.p; meta.owned[kind].push(id); meta.equip[kind === 'tables' ? 'table' : 'pieces'] = id; save(); chip();
      toast('✓ ' + (M.isAR() ? it.n[0] : it.n[1]), 1800); storePage();
    } else if (eq) {
      var p2 = eq.dataset.meq.split(':'), slot = p2[0] === 'tables' ? 'table' : 'pieces';
      meta.equip[slot] = p2[1]; save(); applyLooks(); storePage();
    } else if (cl) {
      if (meta.weekClaimed === weekKey()) return;
      if ((meta.weekWins || 0) < WEEK_GOAL) return;
      meta.weekClaimed = weekKey(); meta.pts += WEEK_REWARD; meta.totalEarned += WEEK_REWARD; save(); chip();
      toast('★ +' + WEEK_REWARD, 2000); achPage();
    } else if (ex) {
      var ta = document.getElementById('metaCode'); if (ta) { ta.value = exportCode(); ta.select && ta.select(); toast(M.isAR() ? 'اتنسخ الكود' : 'Code ready', 1600); }
    } else if (im) {
      var ta2 = document.getElementById('metaCode');
      if (ta2 && importCode(ta2.value)) { toast(M.isAR() ? 'تم الاسترجاع ✓' : 'Restored ✓', 2000); achPage(); }
      else toast(M.isAR() ? 'الكود غير صالح' : 'Invalid code', 2000);
    }
  });

  // home cards + chip, injected whenever the home grid is rebuilt
  function injectHome() {
    var g = document.getElementById('homeGrid'); if (!g) return;
    if (g.querySelector('[data-meta]')) return;
    var ar = M.isAR();
    var mk = function (id, glyph, t, s) {
      return '<div class="card" data-meta="' + id + '"><div class="ico" style="font-size:20px">' + glyph + '</div>' +
        '<div class="txt"><b>' + t + '</b><span>' + s + '</span></div></div>';
    };
    g.insertAdjacentHTML('beforeend',
      mk('store', '♛', ar ? 'المتجر' : 'Store', ar ? 'أطقم قطع وأشكال طاولة' : 'Piece sets & table finishes') +
      mk('ach', '★', ar ? 'الإنجازات' : 'Achievements', ar ? 'ترتيبك وتحدي الأسبوع' : 'Rank & weekly challenge'));
    g.querySelectorAll('[data-meta]').forEach(function (c) {
      c.addEventListener('click', function () {
        if (c.dataset.meta === 'store') storePage(); else achPage();
      });
    });
  }
  function boot() {
    hook(); chip(); applyLooks();
    var g = document.getElementById('homeGrid');
    if (g) {
      injectHome();
      try { new MutationObserver(function () { injectHome(); chip(); }).observe(g, { childList: true }); } catch (e) {}
    }
    checkAch(true);
    setInterval(function () { chip(); applyLooks(); }, 4000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 900); });
  else setTimeout(boot, 900);

  window.__meta = { page: storePage, achPage, award: award, meta: meta, exportCode: exportCode, importCode: importCode, applyLooks: applyLooks, rank: rankName, level: lvl };
})();
