/* Grandmaster Chronicles - campaign ladder (rival ladder + star ratings) and the daily event */
(function () {
  'use strict';
  var M = window.__GM;
  if (!M) return;
  var $ = M.$, el = M.el;

  var CKEY = 'campaign', EKEY = 'events';
  var CP = M.DB.get(CKEY, { stars: {}, unlocked: 0 });
  var EV = M.DB.get(EKEY, { done: {}, streak: 0, best: 0, last: '' });
  if (!CP.stars) CP.stars = {};
  if (typeof CP.unlocked !== 'number') CP.unlocked = 0;
  if (!EV.done) EV.done = {};
  CP.active = null;

  function saveCP() { try { M.DB.set(CKEY, { stars: CP.stars, unlocked: CP.unlocked }); } catch (e) {} }
  function saveEV() { try { M.DB.set(EKEY, { done: EV.done, streak: EV.streak, best: EV.best, last: EV.last }); } catch (e) {} }

  // ---------------- the ladder ----------------
  // eight chapters, three rivals each; each chapter lives in one of the eight worlds
  var CH = [
    { w: 'royal', ar: 'رويال — قاعة الرخام', en: 'Royal — The Marble Atrium' },
    { w: 'desert', ar: 'الصحراء — الغروب الذهبي', en: 'Desert — Golden Hour' },
    { w: 'wood', ar: 'الغابة — جوز مخطّط', en: 'Forest — Burled Walnut' },
    { w: 'volcano', ar: 'البركان — سَنكتم الظلام', en: 'Volcano — Obsidian Sanctum' },
    { w: 'castle', ar: 'القلعة — حجر قديم', en: 'Castle — Old Stone' },
    { w: 'jungle', ar: 'الأدغال — أرض رطبة', en: 'Jungle — Deep Canopy' },
    { w: 'ice', ar: 'الجليد — صقيع أزرق', en: 'Ice — Blue Frost' },
    { w: 'space', ar: 'الفضاء — مدار بعيد', en: 'Space — Far Orbit' }
  ];

  var RV = [
    // chapter 1 — royal
    { ar: 'سيف كاسر البيادق', en: 'Saif the Pawn-Breaker', p: 'attacker', lv: 2, base: 600000, tag: ['هجوم من أول نقلة', 'Attacks from move one'] },
    { ar: 'الكونتيسة ليلى', en: 'Countess Layla', p: 'defender', lv: 2, base: 600000, tag: ['ما بتديش حاجة ببلاش', 'Gives nothing away'] },
    { ar: 'الأرشيدوق رامي', en: 'Archduke Rami', p: 'technician', lv: 3, base: 600000, tag: ['بيلعب على النهايات', 'Grinds the endgame'] },
    // chapter 2 — desert
    { ar: 'حورس الرملي', en: 'Horus of the Sands', p: 'trickster', lv: 3, base: 600000, tag: ['فخاخ في كل ركن', 'Traps in every corner'] },
    { ar: 'نفرتيتي الحجرية', en: 'Nefertiti of Stone', p: 'defender', lv: 3, base: 300000, tag: ['بلتز — دفاع صلب', 'Blitz — solid wall'] },
    { ar: 'خونسو الذهبي', en: 'Khonsu the Gilded', p: 'attacker', lv: 4, base: 600000, tag: ['ملكة بتهاجم', 'Queen-led attack'] },
    // chapter 3 — forest
    { ar: 'الحطّاب', en: 'The Woodcutter', p: 'attacker', lv: 4, base: 600000, tag: ['تبادل سريع', 'Fast trades'] },
    { ar: 'حكيم الجذور', en: 'Sage of Roots', p: 'technician', lv: 4, base: 600000, fen: '8/8/8/3k4/8/8/8/R3K3 w - - 0 1', tag: ['نهاية رخ', 'Rook ending'] },
    { ar: 'ساحر الجذور', en: 'Rootweaver', p: 'trickster', lv: 4, base: 600000, fen: '8/8/8/4k3/8/8/4P3/4K3 w - - 0 1', tag: ['نهاية بيدق', 'Pawn ending'] },
    // chapter 4 — volcano
    { ar: 'إمبراطور الرماد', en: 'Ember Emperor', p: 'attacker', lv: 5, base: 600000, tag: ['ضغط مستمر', 'Relentless pressure'] },
    { ar: 'حارس الحمم', en: 'Warden of Lava', p: 'defender', lv: 5, base: 600000, fen: '8/8/8/3k4/8/8/8/Q3K3 w - - 0 1', tag: ['نهاية ملكة', 'Queen ending'] },
    { ar: 'التنين الأسود', en: 'The Black Dragon', p: 'grandmaster', lv: 5, base: 600000, tag: ['حسابات عميقة', 'Deep calculation'] },
    // chapter 5 — castle
    { ar: 'فارس القلعة', en: 'Knight of the Keep', p: 'technician', lv: 5, base: 300000, tag: ['بلتز — دقة عالية', 'Blitz — precise'] },
    { ar: 'الملكة الحجرية', en: 'The Stone Queen', p: 'defender', lv: 6, base: 600000, fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', tag: ['نهاية رخين', 'Double rook ending'] },
    { ar: 'سيد الأبراج', en: 'Lord of Towers', p: 'grandmaster', lv: 6, base: 600000, tag: ['بيستغل كل خطأ', 'Punishes every slip'] },
    // chapter 6 — jungle
    { ar: 'الظل الأخضر', en: 'The Green Shadow', p: 'trickster', lv: 5, base: 600000, tag: ['كمائن من تحت', 'Ambush play'] },
    { ar: 'أنثى الفهد', en: 'Panther Queen', p: 'attacker', lv: 6, base: 600000, tag: ['هجوم على الجناح', 'Flank attack'] },
    { ar: 'كبير الكهنة', en: 'The High Priest', p: 'adaptive', lv: 6, base: 600000, fen: '8/8/8/2k5/8/8/3PK3/8 w - - 0 1', tag: ['نهاية دقيقة', 'Fine endgame'] },
    // chapter 7 — ice
    { ar: 'الجليد الأبدي', en: 'Everfrost', p: 'defender', lv: 6, base: 600000, tag: ['دفاع بلا ثغرات', 'Sealed defence'] },
    { ar: 'همسة الصقيع', en: 'Frostwhisper', p: 'trickster', lv: 6, base: 300000, tag: ['بلتز — فخاخ', 'Blitz — traps'] },
    { ar: 'قيصر الشتاء', en: 'Winter Czar', p: 'grandmaster', lv: 7, base: 600000, tag: ['قوة كاملة', 'Full strength'] },
    // chapter 8 — space, final boss
    { ar: 'كابتن نيو', en: 'Captain Neo', p: 'attacker', lv: 6, base: 600000, tag: ['سرعة وضغط', 'Speed and pressure'] },
    { ar: 'سايفر-٩', en: 'Cipher-9', p: 'technician', lv: 7, base: 600000, tag: ['مايغلطش', 'Does not err'] },
    { ar: 'المرآة', en: 'The Mirror', p: 'adaptive', lv: 7, base: 900000, inc: 10000, tag: ['الزعيم الأخير', 'Final boss'] }
  ];
  RV.forEach(function (r, i) { r.i = i; r.ch = Math.floor(i / 3); r.w = CH[r.ch].w; });

  // ---------------- daily event ----------------
  var EVENT_POS = [
    { ar: 'مات الصف التامن', en: 'Back-rank finish', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1' },
    { ar: 'ملكة ضد ملك', en: 'Queen vs king', fen: '8/8/8/3k4/8/8/8/Q3K3 w - - 0 1' },
    { ar: 'بيدق بيترقّي', en: 'Promote the pawn', fen: '8/P6k/8/8/8/8/7K/8 w - - 0 1' },
    { ar: 'رخين ضد رخين', en: 'Rooks on rooks', fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1' },
    { ar: 'نهاية الرخ', en: 'Rook ending', fen: '8/8/8/3k4/8/8/8/R3K3 w - - 0 1' },
    { ar: 'ملك وبيدق', en: 'King and pawn', fen: '8/8/8/4k3/8/8/4P3/4K3 w - - 0 1' },
    { ar: 'هجوم على الملك', en: 'King hunt', fen: '6k1/5p1p/6p1/8/8/8/5PPP/3Q2K1 w - - 0 1' }
  ];

  function dkey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function dayNo() {
    var d = new Date(), s = new Date(d.getFullYear(), 0, 0);
    return Math.floor((d - s) / 86400000);
  }
  function today() { return EVENT_POS[dayNo() % EVENT_POS.length]; }
  function eventDone() { return !!EV.done[dkey()]; }

  // ---------------- progress helpers ----------------
  function starsOf(i) { return CP.stars[i] || 0; }
  function totalStars() {
    var t = 0;
    Object.keys(CP.stars).forEach(function (k) { t += CP.stars[k] || 0; });
    return t;
  }
  function unlocked(i) { return i <= CP.unlocked; }

  function starsFor(stat) {
    if (!stat || stat.winner !== 'w') return 0;
    var G = window.__game && window.__game.G;
    var frac = G && G.base ? (G.clocks.w / G.base) : 1;
    var mv = G && G.moves ? G.moves.length : 999;
    return (frac >= 0.5 && mv <= 70) ? 3 : 2;
  }

  // ---------------- starting a match ----------------
  function playRival(i) {
    var r = RV[i];
    if (!r || !unlocked(i)) { M.toast(M.isAR() ? 'اقفل الخصم اللي قبله الأول' : 'Beat the rival before this one first'); return; }
    CP.prevWorld = CP.prevWorld || M.settings.world;
    CP.active = { kind: 'stage', i: i };
    M.settings.world = r.w;
    try { window.__screens.applyWorld(); } catch (e) {}
    window.__game.startGame({
      mode: 'ai', persona: r.p, level: r.lv, base: r.base, inc: r.inc || 0,
      human: 'w', fen: r.fen || null, variant: 'standard'
    });
    M.toast((M.isAR() ? 'ضد ' : 'vs ') + (M.isAR() ? r.ar : r.en) + ' · ' + (M.isAR() ? 'المستوى ' : 'level ') + r.lv);
  }

  function playEvent() {
    if (eventDone()) { M.toast(M.isAR() ? 'خلصت حدث النهاردة — استنى بكرة' : 'Today\'s event is done — back tomorrow'); return; }
    var p = today();
    CP.prevWorld = CP.prevWorld || M.settings.world;
    CP.active = { kind: 'event', key: dkey() };
    window.__game.startGame({
      mode: 'ai', persona: 'grandmaster', level: 5, base: 300000, inc: 0,
      human: 'w', fen: p.fen, variant: 'standard'
    });
    M.toast((M.isAR() ? 'حدث اليوم: ' : 'Daily event: ') + (M.isAR() ? p.ar : p.en));
  }

  function restoreWorld() {
    if (CP.prevWorld == null) return;
    M.settings.world = CP.prevWorld;
    CP.prevWorld = null;
    try { window.__screens.applyWorld(); } catch (e) {}
  }

  // ---------------- recording results ----------------
  function onEnd(stat) {
    var a = CP.active;
    if (!a) return;
    CP.active = null;
    if (a.kind === 'stage') {
      var r = RV[a.i];
      var st = starsFor(stat);
      if (st > starsOf(a.i)) CP.stars[a.i] = st;
      if (st > 0 && a.i + 1 > CP.unlocked && a.i + 1 < RV.length) CP.unlocked = a.i + 1;
      saveCP();
      window.__cpReturn = true;
      if (st > 0) M.toast((M.isAR() ? 'كسبت ' : 'Won vs ') + (M.isAR() ? r.ar : r.en) + ' · ' + '★'.repeat(st));
    } else if (a.kind === 'event') {
      if (stat && stat.winner === 'w') {
        EV.done[a.key] = true;
        var y = new Date(); y.setDate(y.getDate() - 1);
        EV.streak = (EV.last === dkey(y) || EV.last === a.key) ? (EV.streak || 0) + 1 : 1;
        EV.last = a.key;
        EV.best = Math.max(EV.best || 0, EV.streak);
        saveEV();
        M.toast((M.isAR() ? 'حدث اليوم خلص · سلسلة ' : 'Daily event cleared · streak ') + EV.streak);
      }
      window.__cpReturn = true;
    }
  }

  var origEnd = window.__game && window.__game.endGame;
  if (origEnd) {
    window.__game.endGame = function (stat) {
      var r = origEnd.apply(this, arguments);
      try { onEnd(stat); } catch (e) { console.error('CP end: ' + e.message); }
      return r;
    };
  }

  if (!window.__cpCloseWrapped) {
    var oc = M.closeOverlay;
    M.closeOverlay = function () {
      var r = oc.apply(M, arguments);
      if (window.__cpReturn) {
        window.__cpReturn = false;
        restoreWorld();
        setTimeout(function () { try { render(); } catch (e) {} }, 220);
      }
      return r;
    };
    window.__cpCloseWrapped = true;
  }

  // ---------------- UI ----------------
  function starRow(n) {
    var s = '';
    for (var i = 0; i < 3; i++) s += '<span style="color:' + (i < n ? 'var(--accent)' : 'rgba(255,255,255,.22)') + '">★</span>';
    return s;
  }

  function render() {
    var body = window.__screens && window.__screens.page ? window.__screens.page(M.isAR() ? 'الحملة' : 'Campaign') : null;
    if (!body) return;
    var total = totalStars(), max = RV.length * 3;
    var p = today(), done = eventDone();

    var html = '<div class="glass" style="padding:14px;margin-bottom:10px">' +
      '<div class="row" style="justify-content:space-between"><b>' + (M.isAR() ? 'نجوم الحملة' : 'Campaign stars') + '</b>' +
      '<span class="small" style="direction:ltr;unicode-bidi:isolate"><b style="color:var(--accent)">' + total + '</b> / ' + max + '</span></div>' +
      '<div style="height:7px;border-radius:9px;background:rgba(255,255,255,.1);margin-top:8px;overflow:hidden">' +
      '<div style="height:100%;width:' + Math.round(total / max * 100) + '%;background:linear-gradient(90deg,var(--accent),var(--accent2))"></div></div>' +
      '<div class="small" style="margin-top:8px">' + (M.isAR() ? '8 فصول · 24 خصم · كل خصم في عالمه' : '8 chapters · 24 rivals · each in their own world') + '</div></div>';

    html += '<div class="glass" style="padding:14px;margin-bottom:12px">' +
      '<div class="row" style="justify-content:space-between"><b>' + (M.isAR() ? 'حدث اليوم' : 'Daily event') + '</b>' +
      '<span class="small">' + (M.isAR() ? 'سلسلة ' : 'streak ') + '<bdi>' + (EV.streak || 0) + '</bdi></span></div>' +
      '<div class="small" style="margin-top:6px">' + (M.isAR() ? p.ar : p.en) + ' · ' +
      (M.isAR() ? '5 دقايق ضد Grandmaster Ash' : '5 minutes vs Grandmaster Ash') + '</div>' +
      '<div class="row" style="margin-top:10px"><div class="btn ' + (done ? '' : 'gold') + '" data-cpact="event" style="flex:1">' +
      (done ? (M.isAR() ? 'خلص النهاردة ✓' : 'Cleared today ✓') : (M.isAR() ? 'العب الحدث' : 'Play the event')) + '</div></div></div>';

    CH.forEach(function (ch, ci) {
      var open = RV[ci * 3] && unlocked(ci * 3);
      html += '<div class="small" style="margin:12px 0 6px;opacity:' + (open ? '.8' : '.45') + '">' +
        (M.isAR() ? ch.ar : ch.en) + '</div>';
      for (var k = 0; k < 3; k++) {
        var i = ci * 3 + k, r = RV[i];
        var un = unlocked(i), st = starsOf(i);
        html += '<div class="card wide" data-cpact="stage" data-i="' + i + '" style="margin-bottom:7px;' +
          (un ? '' : 'opacity:.45;') + (st > 0 ? 'border-color:rgba(212,175,55,.45);' : '') + '">' +
          '<div class="ico">' + (un ? M.ico(st > 0 ? 'star' : 'play', 20) : M.ico('flag', 20)) + '</div>' +
          '<div class="txt"><b>' + (M.isAR() ? r.ar : r.en) + '</b>' +
          '<span>' + (M.isAR() ? r.tag[0] : r.tag[1]) + ' · ' + (M.isAR() ? 'مستوى ' : 'Lv ') + r.lv +
          (r.fen ? ' · ' + (M.isAR() ? 'وضع خاص' : 'set position') : '') + '</span></div>' +
          '<div style="margin-' + (M.isAR() ? 'right' : 'left') + ':auto;font-size:13px;letter-spacing:2px">' + starRow(st) + '</div></div>';
      }
    });
    body.innerHTML = html;
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-cpact]') : null;
    if (!t) return;
    var act = t.dataset.cpact;
    if (act === 'stage') { playRival(+t.dataset.i); return; }
    if (act === 'event') { playEvent(); return; }
  });

  // ---------------- home entry ----------------
  function injectHomeCard() {
    var g = $('#homeGrid');
    if (!g || g.querySelector('[data-go="campaign"]')) return;
    var card = el('div', 'card', '<div class="ico">' + M.ico('star', 24) + '</div>' +
      '<div class="txt"><b>' + (M.isAR() ? 'الحملة' : 'Campaign') + '</b><span>' +
      (M.isAR() ? '٢٤ خصم · نجوم وتقدّم' : '24 rivals · stars & progress') + '</span></div>');
    card.dataset.go = 'campaign';
    card.addEventListener('click', function () { open(); });
    g.appendChild(card);
  }

  function open() {
    if (!window.__screens || !window.__screens.page) { M.toast('pages unavailable'); return; }
    render();
  }

  function watch() {
    var home = document.getElementById('home');
    if (home) new MutationObserver(function () { if (home.classList.contains('on')) injectHomeCard(); })
      .observe(home, { attributes: true, attributeFilter: ['class'] });
    injectHomeCard();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else setTimeout(watch, 500);

  window.__campaign = {
    open: open, rivals: RV, state: function () { return CP; }, events: function () { return EV; },
    play: playRival, playEvent: playEvent, today: today, stars: starsFor,
    reset: function () { CP.stars = {}; CP.unlocked = 0; saveCP(); render(); }
  };
})();
