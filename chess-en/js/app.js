/* Grandmaster Chronicles - app shell: storage, i18n, worlds, board rendering */
(function () {
  'use strict';
  var C = window.Chess, AI = window.AI, S = window.Sound, Net = window.Net;

  // ---------------- storage ----------------
  var DB = {
    _c: window.__gmStore || {},
    get: function (k, d) { var v = DB._c[k]; return (v === undefined || v === null) ? d : v; },
    set: function (k, v) { DB._c[k] = v; if (window.__gmSave) { try { window.__gmSave(k, v); } catch (e) {} } }
  };

  var profile = DB.get('profile', { name: 'Dr Mohamed Hamada', avatar: '♔', wins: 0, losses: 0, draws: 0, streak: 0, best: 0, games: 0, puzzles: 0 });
  var settings = DB.get('settings', {
    lang: 'en', world: 'royal', camera: 'broadcast', sound: true,
    vol: { master: 0.85, sfx: 0.9, music: 0.45, amb: 0.35 },
    hints: true, anim: true, coords: true, autoFlip: false, gfx: 'auto'
  });
  var games = DB.get('games', []);

  // ---------------- i18n ----------------
  var STR = {
    play: ['لعب ضد الكمبيوتر', 'Play vs AI'],
    passplay: ['لاعبان على جهاز واحد', 'Pass & Play'],
    hotspot: ['هوت سبوت / LAN', 'Hotspot / LAN'],
    puzzles: ['تمارين تكتيكية', 'Tactical Puzzles'],
    replay: ['مسرح الإعادة', 'Replay Theater'],
    profile: ['الملف الشخصي', 'Profile'],
    settings: ['الإعدادات', 'Settings'],
    worlds: ['العوالم', 'Worlds'],
    tournament: ['بطولة محلية', 'Local Tournament'],
    start: ['ابدأ', 'Start'],
    back: ['رجوع', 'Back'],
    newgame: ['مباراة جديدة', 'New Game'],
    opponent: ['الخصم', 'Opponent'],
    level: ['المستوى', 'Level'],
    time: ['الوقت', 'Time'],
    side: ['اللون', 'Side'],
    world: ['العالم', 'World'],
    white: ['أبيض', 'White'], black: ['أسود', 'Black'], random: ['عشوائي', 'Random'],
    you: ['أنت', 'You'],
    thinking: ['يفكر…', 'Thinking…'],
    yourmove: ['دورك', 'Your move'],
    hint: ['تلميح', 'Hint'],
    undo: ['تراجع', 'Undo'],
    draw: ['تعادل', 'Draw'],
    resign: ['استسلام', 'Resign'],
    camera: ['كاميرا', 'Camera'],
    menu: ['قائمة', 'Menu'],
    moves: ['النقلات', 'Moves'],
    checkmate: ['كش مات', 'Checkmate'],
    check: ['كش', 'Check'],
    stalemate: ['تعادل بالجمود', 'Stalemate'],
    drawoffer: ['عرض تعادل', 'Draw offer'],
    win: ['فوز', 'Victory'], loss: ['خسارة', 'Defeat'], drawn: ['تعادل', 'Draw'],
    rematch: ['مباراة أخرى', 'Rematch'],
    analysis: ['تحليل', 'Analysis'],
    exportpgn: ['تصدير PGN', 'Export PGN'],
    mainmenu: ['القائمة الرئيسية', 'Main menu'],
    host: ['استضافة', 'Host'],
    join: ['انضمام', 'Join'],
    roomcode: ['كود الغرفة', 'Room code'],
    passcode: ['كلمة السر', 'Passcode'],
    rooms: ['الغرف القريبة', 'Nearby rooms'],
    manualip: ['IP يدوي', 'Manual IP'],
    waiting: ['في انتظار الخصم…', 'Waiting for opponent…'],
    connected: ['متصل', 'Connected'],
    disconnected: ['انقطع الاتصال', 'Disconnected'],
    guest: ['ضيف', 'Guest'],
    spectate: ['مشاهدة', 'Spectate'],
    new: ['جديد', 'New']
  };
  function T(k) { var a = STR[k]; if (!a) return k; return settings.lang === 'ar' ? a[0] : a[1]; }
  function isAR() { return settings.lang === 'ar'; }

  // ---------------- worlds ----------------
  var WORLDS = {
    royal: { id: 'royal', name: ['الرخام الملكي', 'Royal Marble & Gilded'], mat: 'marble', icon: '♛', desc: ['رخام كارارا وذهب', 'Carrara marble, brass inlay, sunbeams'] },
    egypt: { id: 'egypt', name: ['الصحراء الفرعونية', 'Egyptian Sandstone & Lapis'], mat: 'stone', icon: '𓂀', desc: ['حجر رملي ولازورد', 'Hieroglyphs, lapis and gold'] },
    cyber: { id: 'cyber', name: ['نيون سايبر', 'Cyberpunk Neon Glass'], mat: 'carbon', icon: '⚡', desc: ['كربون وزجاج نيون', 'Carbon board, neon edges, rain grid'] },
    forest: { id: 'forest', name: ['الغابة المسحورة', 'Enchanted Forest'], mat: 'wood', icon: '🌿', desc: ['خشب وطحالب وفوانيس', 'Burled walnut, moss, lanterns'] },
    obsidian: { id: 'obsidian', name: ['قدس الأوبسيديان', 'Obsidian Sanctum'], mat: 'metal', icon: '🌑', desc: ['حجر بركاني وجمر', 'Volcanic stone, crimson embers'] },
    studio: { id: 'studio', name: ['الاستوديو الصافي', 'Architectural Studio'], mat: 'glass', icon: '◻', desc: ['خرسانة وفولاذ للدراسة', 'Concrete, steel, pure clarity'] },
    ice: { id: 'ice', name: ['القمة الجليدية', 'Frozen Summit'], mat: 'ice', icon: '❄', desc: ['جليد وثلج مضغوط', 'Glacier ice, frost and blue light'] },
    jungle: { id: 'jungle', name: ['الغابة الاستوائية', 'Tropical Canopy'], mat: 'grass', icon: '☘', desc: ['أعشاب وطين وأوراق', 'Wet grass, moss and warm rain'] }
  };
  function W_(id) { return WORLDS[id] || WORLDS.royal; }
  function worldName(id) { var w = W_(id); return settings.lang === 'ar' ? w.name[0] : w.name[1]; }

  // ---------------- piece art ----------------
  var SPRITE = '<svg id="sprite" width="0" height="0" style="position:absolute;left:-9999px">' +
    '<defs>' +
    '<linearGradient id="gW" x1="0" y1="0" x2="0.4" y2="1">' +
    '<stop offset="0" stop-color="var(--pw1)"/><stop offset="0.55" stop-color="var(--pw2)"/><stop offset="1" stop-color="var(--pw1)"/></linearGradient>' +
    '<linearGradient id="gB" x1="0" y1="0" x2="0.4" y2="1">' +
    '<stop offset="0" stop-color="var(--pb1)"/><stop offset="0.5" stop-color="var(--pb2)"/><stop offset="1" stop-color="var(--pb1)"/></linearGradient>' +
    '<radialGradient id="shine" cx="0.3" cy="0.22" r="0.7">' +
    '<stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.6" stop-color="#fff" stop-opacity="0.04"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>' +
    '</defs>' +
    '<symbol id="pc-P" viewBox="0 0 100 100">' +
    '<circle cx="50" cy="30" r="13.5"/><path d="M43 41c0 6-3 9-6 15-3 6-5 12-6 18h38c-1-6-3-12-6-18-3-6-6-9-6-15z"/>' +
    '<path d="M27 74h46c3 0 4 2 4 5s-1 5-4 5H27c-3 0-4-2-4-5s1-5 4-5z"/>' +
    '<ellipse cx="41" cy="24" rx="7" ry="9" fill="url(#shine)"/></symbol>' +
    '<symbol id="pc-R" viewBox="0 0 100 100">' +
    '<path d="M28 16h11v8h7v-8h8v8h7v-8h11v22l-6 4v26l6 6v8H28v-8l6-6V42l-6-4z"/>' +
    '<path d="M24 78h52c3 0 4 2 4 5s-1 5-4 5H24c-3 0-4-2-4-5s1-5 4-5z"/>' +
    '<ellipse cx="38" cy="26" rx="8" ry="10" fill="url(#shine)"/></symbol>' +
    '<symbol id="pc-N" viewBox="0 0 100 100">' +
    '<path d="M63 23c-4-9-18-11-25-3-4 5-2 10-6 14-5 5-10 9-11 16-1 8 5 12 11 10 5-2 7-6 12-7 5-1 7 3 5 8-2 6-6 11-8 17h23c3-13 6-26 6-36 0-9-2-15-7-19z"/>' +
    '<path d="M56 14l7 5-6 6z"/>' +
    '<path d="M27 79h46c3 0 5 2 5 5s-2 5-5 5H27c-3 0-5-2-5-5s2-5 5-5z"/>' +
    '<circle cx="44" cy="30" r="2.4" fill="#000" opacity=".5"/>' +
    '<ellipse cx="41" cy="24" rx="8" ry="7" fill="url(#shine)"/></symbol>' +
    '<symbol id="pc-B" viewBox="0 0 100 100">' +
    '<circle cx="50" cy="14" r="5"/>' +
    '<path d="M50 20c9 10 17 19 17 30 0 9-8 14-17 14s-17-5-17-14c0-11 8-20 17-30z"/>' +
    '<path d="M50 30v22" stroke="var(--pb2)" stroke-width="2.4" opacity=".5"/>' +
    '<path d="M34 62h32l4 10H30z"/><path d="M28 74h44l3 5H25z"/>' +
    '<path d="M24 80h52c3 0 4 2 4 5s-1 5-4 5H24c-3 0-4-2-4-5s1-5 4-5z"/>' +
    '<ellipse cx="42" cy="34" rx="7" ry="9" fill="url(#shine)"/></symbol>' +
    '<symbol id="pc-Q" viewBox="0 0 100 100">' +
    '<path d="M22 34l8-18 12 12 8-18 8 18 12-12 8 18-6 14H28z"/>' +
    '<circle cx="50" cy="12" r="4.5"/><circle cx="30" cy="14" r="4"/><circle cx="70" cy="14" r="4"/>' +
    '<path d="M30 50h40l-4 24H34z"/>' +
    '<path d="M24 78h52c3 0 4 2 4 5s-1 5-4 5H24c-3 0-4-2-4-5s1-5 4-5z"/>' +
    '<ellipse cx="40" cy="40" rx="9" ry="8" fill="url(#shine)"/></symbol>' +
    '<symbol id="pc-K" viewBox="0 0 100 100">' +
    '<path d="M47 6h6v8h8v6h-8v8h-6v-8h-8v-6h8z"/>' +
    '<path d="M26 34c8-9 40-9 48 0l-5 14H31z"/>' +
    '<path d="M32 50h36l-3 24H35z"/>' +
    '<path d="M24 78h52c3 0 4 2 4 5s-1 5-4 5H24c-3 0-4-2-4-5s1-5 4-5z"/>' +
    '<ellipse cx="40" cy="42" rx="9" ry="7" fill="url(#shine)"/></symbol>' +
    '</svg>';

  function pieceSVG(type, color) {
    var u = type.toUpperCase();
    return '<svg viewBox="0 0 100 100"><use href="#pc-' + u + '" fill="url(#' + (color === 'w' ? 'gW' : 'gB') + ')"/>' +
      '<use href="#pc-' + u + '" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="1.6"/></svg>';
  }
  var GLYPH = { P: '♟', N: '♞', B: '♝', R: '♜', Q: '♛', K: '♚' };


  // ---------------- inline icon set (no emoji dependency) ----------------
  var ICON = {
    knight: '<path d="M7 20h10M8 17h8c0-3 1-5 1-8 0-2-1-4-3-4-1 0-2 1-2 2 0 1 1 1 1 2 0 2-2 2-3 4-1 1-1 3 0 4"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16 15c3 .3 5 2 5 5"/>',
    wifi: '<path d="M3 9c5-4 13-4 18 0"/><path d="M6.5 12.5c3.5-2.6 7.5-2.6 11 0"/><path d="M10 16c1.4-1 2.6-1 4 0"/><circle cx="12" cy="19" r="1"/>',
    puzzle: '<path d="M10 4h4v2.2a1.8 1.8 0 1 0 0 3.6V12h2.2a1.8 1.8 0 1 1 0 3.6H14V18h-4v-2.4H7.8a1.8 1.8 0 1 1 0-3.6H10V9.8a1.8 1.8 0 1 0 0-3.6z"/>',
    film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 12h18"/>',
    medal: '<circle cx="12" cy="14" r="5"/><path d="M9 9L7 3h4l1 4 1-4h4l-2 6"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.4 2.5 14.6 0 17M12 3.5c-2.5 2.4-2.5 14.6 0 17"/>',
    bulb: '<path d="M9 17h6M10 20h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5.9 1.2.9 2.1h5.2c0-.9.3-1.6.9-2.1A6 6 0 0 0 12 3z"/>',
    undo: '<path d="M4 10h9a5 5 0 1 1 0 10H8"/><path d="M8 6l-4 4 4 4"/>',
    handshake: '<path d="M3 11l4-3 3 2 2-1 2 1 3-2 4 3"/><path d="M7 8v7M17 8v7M10 13l2 3 2-3"/>',
    flag: '<path d="M6 21V4h12l-2.5 4L18 12H6"/>',
    camera: '<path d="M3 8h4l2-2h6l2 2h4v11H3z"/><circle cx="12" cy="13" r="3.4"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    flip: '<path d="M7 4v14a2 2 0 0 0 2 2h8"/><path d="M4 7l3-3 3 3"/><path d="M17 20v-3"/>',
    play: '<path d="M8 5l11 7-11 7z"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'
  };
  function ico(name, size) {
    var s2 = size || 20;
    return '<svg viewBox="0 0 24 24" width="' + s2 + '" height="' + s2 + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (ICON[name] || '') + '</svg>';
  }

  // ---------------- ui helpers ----------------
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  var toastTimer = null;
  function toast(msg, ms) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, ms || 1900);
  }
  function overlay(html, onClose) {
    var o = $('#overlay'), b = $('#overlayBox');
    b.innerHTML = '<div class="ovx" id="ovClose" role="button" aria-label="Close">&#10005;</div>' + html;
    var xb = b.querySelector('#ovClose');
    if (xb) xb.addEventListener('click', function (e) { e.stopPropagation(); closeOverlay(); });
    o.classList.add('on');
    o._close = onClose || null;
    return b;
  }
  function closeOverlay() {
    var o = $('#overlay');
    o.classList.remove('on');
    if (o._close) { var f = o._close; o._close = null; f(); }
  }
  $('#overlay').addEventListener('click', function (e) {
    if (e.target.id === 'overlay') closeOverlay();
  });
  function screen(id) {
    $$('.screen').forEach(function (s) { s.classList.toggle('on', s.id === id); });
    if (id !== 'game') { /* keep game state */ }
  }

  // ---------------- board ----------------
  var Board = {
    el: null, tiles: [], pieces: {}, flip: false, sel: -1, legal: [], lastMove: null, checkSq: -1,
    build: function () {
      var b = $('#board');
      b.querySelectorAll('.tile,.piece,.glow').forEach(function (n) { n.remove(); });
      b.appendChild(el('div', 'glow'));
      this.tiles = [];
      this.pieces = {};
      for (var r = 7; r >= 0; r--) {
        for (var f = 0; f < 8; f++) {
          var i = r * 8 + f;
          var t = el('div', 'tile ' + ((r + f) % 2 === 0 ? 'd' : 'l'));
          t.dataset.sq = i;
          t.appendChild(el('div', 'sheen'));
          if (settings.coords && (f === 0 || r === 0)) {
            var lbl = (f === 0 ? (r + 1) : '') + (r === 0 ? C.FILES[f] : '');
            if (lbl) t.appendChild(el('div', 'coord', lbl));
          }
          b.appendChild(t);
          this.tiles[i] = t;
        }
      }
    },
    place: function (i) {
      var r = C.rankOf(i), f = C.fileOf(i);
      var x = this.flip ? 7 - f : f, y = this.flip ? r : 7 - r;
      var t = this.tiles[i];
      t.style.left = (x * 12.5) + '%';
      t.style.top = (y * 12.5) + '%';
    },
    layout: function () { for (var i = 0; i < 64; i++) this.place(i); },
    render: function (st, animate) {
      var seen = {};
      for (var i = 0; i < 64; i++) {
        var p = st.b[i];
        if (!p) continue;
        var id = 'p' + i + p;
        seen[id] = true;
        var node = this.pieces[id];
        if (!node) {
          node = el('div', 'piece');
          node.dataset.sq = i;
          node.innerHTML = pieceSVG(p, C.colorOf(p));
          node.style.left = '-20%';
          node.style.top = '-20%';
          $('#board').appendChild(node);
          this.pieces[id] = node;
          // force layout then place for the fly-in
          void node.offsetWidth;
        }
        node.dataset.sq = i;
        node.dataset.p = p;
        var r = C.rankOf(i), f = C.fileOf(i);
        var x = this.flip ? 7 - f : f, y = this.flip ? r : 7 - r;
        node.style.left = (x * 12.5) + '%';
        node.style.top = (y * 12.5) + '%';
        node.classList.remove('dead');
      }
      // remove gone pieces with a fade
      for (var id2 in this.pieces) {
        if (!seen[id2]) {
          var n = this.pieces[id2];
          n.classList.add('dead');
          (function (nn) { setTimeout(function () { if (nn.parentNode) nn.parentNode.removeChild(nn); }, 340); })(n);
          delete this.pieces[id2];
        }
      }
      this.paintLast();
      this.paintCheck(st);
    },
    paintLast: function () {
      this.tiles.forEach(function (t) { t.classList.remove('last'); });
      if (this.lastMove) {
        if (this.tiles[this.lastMove.from]) this.tiles[this.lastMove.from].classList.add('last');
        if (this.tiles[this.lastMove.to]) this.tiles[this.lastMove.to].classList.add('last');
      }
    },
    paintCheck: function (st) {
      this.tiles.forEach(function (t) { t.classList.remove('check'); });
      if (st && C.inCheck(st, st.turn)) {
        var k = C.kingSquare(st, st.turn);
        if (k >= 0 && this.tiles[k]) this.tiles[k].classList.add('check');
      }
    },
    clearSel: function () {
      this.tiles.forEach(function (t) {
        t.classList.remove('sel');
        var d = t.querySelector('.dot,.ring');
        if (d) d.remove();
      });
      for (var id in this.pieces) this.pieces[id].classList.remove('sel');
      this.sel = -1;
      this.legal = [];
    },
    showSel: function (sq, moves) {
      this.clearSel();
      this.sel = sq;
      if (this.tiles[sq]) this.tiles[sq].classList.add('sel');
      var node = this.pieceAt(sq);
      if (node) node.classList.add('sel');
      for (var i = 0; i < moves.length; i++) {
        var t = this.tiles[moves[i].to];
        if (!t) continue;
        var marker = el('div', (moves[i].f === 'c' || moves[i].f === 'e') ? 'ring' : 'dot');
        t.appendChild(marker);
      }
      this.legal = moves;
    },
    pieceAt: function (sq) {
      for (var id in this.pieces) if (+this.pieces[id].dataset.sq === sq) return this.pieces[id];
      return null;
    },
    squareFromPoint: function (x, y) {
      var br = $('#board').getBoundingClientRect();
      var fx = (x - br.left) / br.width, fy = (y - br.top) / br.height;
      if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return -1;
      var cx = Math.min(7, Math.floor(fx * 8)), cy = Math.min(7, Math.floor(fy * 8));
      var f = this.flip ? 7 - cx : cx;
      var r = this.flip ? cy : 7 - cy;
      return r * 8 + f;
    },
    size: function () {
      var stage = $('#stage'), wrap = $('#boardWrap');
      if (!stage || !wrap) return;
      var w = stage.clientWidth - 30, h = stage.clientHeight - 8;
      var s = Math.max(88, Math.min(w, h));
      wrap.style.width = s + 'px';
      wrap.style.height = s + 'px';
    },
    setCamera: function (preset) {
      var b = $('#board');
      var p = {
        top: [0, 0, 1], broadcast: [24, 0, 1], dramatic: [50, -6, 1.02], tilt: [34, 8, 0.98]
      }[preset] || [24, 0, 1];
      b.style.setProperty('--rx', p[0] + 'deg');
      b.style.setProperty('--rz', p[1] + 'deg');
      b.style.setProperty('--sc', p[2]);
    }
  };

  window.__spriteHTML = SPRITE;
  window.__GM = { ico: ico, ICON: ICON, DB: DB, profile: profile, settings: settings, games: games, T: T, isAR: isAR, WORLDS: WORLDS, W_: W_, worldName: worldName, pieceSVG: pieceSVG, GLYPH: GLYPH, $: $, $$: $$, el: el, toast: toast, overlay: overlay, closeOverlay: closeOverlay, screen: screen, Board: Board, S: S, Net: Net, C: C, AI: AI };
})();

/* ================= game engine flow ================= */
(function () {
  'use strict';
  var M = window.__GM, C = M.C, AI = M.AI, S = M.S, Net = M.Net, Board = M.Board;
  var $ = M.$, el = M.el, toast = M.toast;

  var G = {
    st: null, startFen: C.START_FEN, mode: 'ai', human: 'w', persona: null, level: 3,
    moves: [], sans: [], clocks: { w: 600000, b: 600000 }, inc: 0, base: 600000,
    running: false, over: false, result: null, lastMove: null, thinking: false,
    seat: 'w', netSeat: 'w', hostSeat: 'w', peers: {}, names: { w: 'You', b: 'Opponent' },
    evals: [], startedAt: 0, puzzle: null, hintMove: null, tickTimer: null, history: []
  };
  window.G = G;

  function fmtClock(ms) {
    if (ms == null) return '--:--';
    if (ms < 0) ms = 0;
    var s = Math.ceil(ms / 1000);
    var m = Math.floor(s / 60);
    var r = s % 60;
    if (m >= 60) return Math.floor(m / 60) + ':' + ('0' + (m % 60)).slice(-2) + ':' + ('0' + r).slice(-2);
    return m + ':' + ('0' + r).slice(-2);
  }

  function updateHUD() {
    var topColor = Board.flip ? 'w' : 'b';
    var botColor = Board.flip ? 'b' : 'w';
    var topName = G.mode === 'net' ? (G.names[topColor] || '—') : (G.mode === 'puzzle' ? 'Puzzle' : (G.persona ? G.persona.name : 'Opponent'));
    var botName = G.mode === 'net' ? (G.names[botColor] || '—') : (M.profile.name || 'You');
    $('#nmTop').textContent = topName;
    $('#nmBot').textContent = botName;
    $('#avTop').textContent = G.mode === 'ai' ? (G.persona ? G.persona.icon : '♚') : (G.mode === 'net' ? '⇄' : '♟');
    $('#avBot').textContent = M.profile.avatar || '♔';
    $('#clkTop').textContent = G.base ? fmtClock(G.clocks[topColor]) : '∞';
    $('#clkBot').textContent = G.base ? fmtClock(G.clocks[botColor]) : '∞';
    $('#clkTop').classList.toggle('low', G.base > 0 && G.clocks[topColor] < 30000);
    $('#clkBot').classList.toggle('low', G.base > 0 && G.clocks[botColor] < 30000);
    var turnTop = G.st.turn === topColor;
    $('#pcTop').classList.toggle('turn', turnTop && !G.over);
    $('#pcBot').classList.toggle('turn', !turnTop && !G.over);
    // captured
    $('#capTop').textContent = capturedBy(topColor);
    $('#capBot').textContent = capturedBy(botColor);
    var e = AI.quickEval(G.st);
    var pct = Math.max(4, Math.min(96, 50 + 50 * (2 / (1 + Math.exp(-e / 320)) - 1)));
    if (Board.flip) pct = 100 - pct;
    $('#evalBar').querySelector('i').style.height = pct + '%';
    if (G.mode === 'puzzle') { $('#nmTop').textContent = 'Puzzle ' + (G.puzzle ? G.puzzle.id : ''); }
  }

  function capturedBy(color) {
    var want = C.opp(color), out = '';
    var counts = {};
    var start = G.startFen || C.START_FEN;
    var st0 = C.newState(start);
    for (var i = 0; i < 64; i++) {
      var p = st0.b[i];
      if (p && C.colorOf(p) === want) counts[p.toUpperCase()] = (counts[p.toUpperCase()] || 0) + 1;
    }
    for (var j = 0; j < 64; j++) {
      var q = G.st.b[j];
      if (q && C.colorOf(q) === want) counts[q.toUpperCase()]--;
    }
    ['Q', 'R', 'B', 'N', 'P'].forEach(function (t) {
      for (var k = 0; k < (counts[t] || 0); k++) out += M.GLYPH[t];
    });
    return out;
  }

  function renderMoves() {
    var ml = $('#moveList');
    if (!ml.classList.contains('on')) return;
    var html = '';
    for (var i = 0; i < G.sans.length; i += 2) {
      html += '<div class="mrow"><span class="n">' + (i / 2 + 1) + '.</span><span class="mv' + (i === G.sans.length - 1 ? ' last' : '') + '">' + G.sans[i] + '</span><span class="mv' + (i + 1 === G.sans.length - 1 ? ' last' : '') + '">' + (G.sans[i + 1] || '') + '</span></div>';
    }
    ml.innerHTML = html || '<div class="small">—</div>';
    ml.scrollTop = ml.scrollHeight;
  }

  function paint() {
    Board.render(G.st, true);
    updateHUD();
    renderMoves();
    updateActionBar();
  }

  function updateActionBar() {
    var bar = $('#actionBar');
    var items = [
      { id: 'hint', i: 'bulb', t: M.T('hint') },
      { id: 'undo', i: 'undo', t: M.T('undo') },
      { id: 'draw', i: 'handshake', t: M.T('draw') },
      { id: 'resign', i: 'flag', t: M.T('resign') },
      { id: 'camera', i: 'camera', t: M.T('camera') },
      { id: 'menu', i: 'menu', t: M.T('menu') }
    ];
    if (G.mode === 'pass') items.splice(4, 0, { id: 'flip', i: 'flip', t: M.isAR() ? 'اقلب' : 'Flip' });
    bar.innerHTML = items.map(function (x) {
      return '<div class="abtn" data-act="' + x.id + '"><i>' + M.ico(x.i, 18) + '</i>' + x.t + '</div>';
    }).join('');
  }

  // ---------- moves ----------
  function materialForWorld() { return M.W_(M.settings.world).mat; }

  function variantResult(st, mover) {
    if (G.variant === 'koth') {
      var k = C.kingSquare(st, mover);
      if (k >= 0) {
        var f = C.fileOf(k), r = C.rankOf(k);
        if ((f === 3 || f === 4) && (r === 3 || r === 4)) return { over: true, reason: 'koth', winner: mover, check: false };
      }
    } else if (G.variant === 'threecheck') {
      var opp = mover === 'w' ? 'b' : 'w';
      if (C.inCheck(st, opp)) {
        G.checks[mover] = (G.checks[mover] || 0) + 1;
        if (G.checks[mover] >= 3) return { over: true, reason: 'threecheck', winner: mover, check: true };
      }
    }
    return null;
  }

  function applyMove(m, fromNet) {
    var st = G.st;
    var sanStr = C.san(st, m);
    var mover = st.turn;
    var u = C.makeMove(st, m);
    G.history.push(u);
    G.moves.push(C.moveToUCI(m));
    G.sans.push(sanStr);
    if (!G.keys) G.keys = [];
    G.keys.push(C.posKey(st));
    G.lastMove = { from: m.from, to: m.to };
    Board.lastMove = G.lastMove;
    // clocks
    if (G.base > 0 && G.running) { G.clocks[mover] += G.inc; }
    // sound
    var isCap = !!u.cap || m.f === 'e';
    var mat = materialForWorld();
    var file = C.fileOf(m.to), depth = 1 - C.rankOf(m.to) / 7;
    if (isCap) { S.capture(mat, file, depth); if (navigator.vibrate) navigator.vibrate(18); }
    else S.move(mat, file, depth, C.colorOf(u.piece) === 'w' ? 1 : 0.94);
    if (m.f === 'k' || m.f === 'q') S.move(mat, 4, 0.5, 1.2);
    try {
      if (M.fx) { if (isCap) M.fx.capture(m.to); else M.fx.move(m.from, m.to); }
    } catch (e) {}
    Board.clearSel();
    paint();
    var stat = C.status(st, positionKeys());
    var vst = variantResult(st, mover);
    if (vst) stat = vst;
    if (stat.check) { S.check(); if (navigator.vibrate) navigator.vibrate([12, 40, 12]); }
    if (stat.over) { endGame(stat); return; }
    if (G.mode === 'ai' && !G.over && st.turn !== G.human) scheduleAI();
    if (G.mode === 'puzzle') checkPuzzle(m);
    if (G.mode === 'net' && Net.role === 'host' && !fromNet) broadcastState();
    if (G.mode === 'net' && Net.role === 'client') Net.send({ t: 'move', uci: C.moveToUCI(m), ply: G.moves.length - 1 });
  }

  function positionKeys() {
    if (!G.keys) G.keys = [C.posKey(G.st)];
    return G.keys;
  }

  function tryMove(from, to, promo) {
    if (G.over || G.thinking) return false;
    if (G.mode === 'net') {
      var myTurn = G.st.turn === G.netSeat;
      if (!myTurn) { toast(M.isAR() ? 'ليس دورك' : 'Not your turn'); return false; }
    }
    if (G.mode === 'ai' && G.st.turn !== G.human) return false;
    if (G.mode === 'puzzle' && G.st.turn !== G.human) return false;
    var m = C.findMove(G.st, from, to, promo);
    if (!m) return false;
    if (m.promo && !promo) { askPromotion(from, to); return false; }
    applyMove(m);
    return true;
  }

  function askPromotion(from, to) {
    var color = G.st.turn;
    var html = '<h3>' + (M.isAR() ? 'ترقية البيدق' : 'Promote') + '</h3><p>' + (M.isAR() ? 'اختر القطعة' : 'Choose a piece') + '</p><div class="row" style="justify-content:center;gap:8px">';
    ['q', 'r', 'b', 'n'].forEach(function (p) {
      html += '<div class="btn" style="width:56px;height:56px;font-size:26px;padding:6px" data-promo="' + p + '">' + M.GLYPH[p.toUpperCase()] + '</div>';
    });
    html += '</div>';
    var box = M.overlay(html);
    box.querySelectorAll('[data-promo]').forEach(function (b) {
      b.addEventListener('click', function () {
        M.closeOverlay();
        var m = C.findMove(G.st, from, to, b.dataset.promo);
        if (m) applyMove(m);
      });
    });
  }

  // ---------- ai ----------
  function scheduleAI() {
    if (G.thinking) return;
    G.thinking = true;
    updateThinking(true);
    setTimeout(function () {
      var prm = G.persona || AI.PERSONAS.technician;
      var level = G.level || 3;
      var depth = Math.max(1, Math.min(5, (prm.depth || 3) + Math.floor((level - 3) / 2)));
      var timeMs = Math.min(2600, (prm.timeMs || 700) * (0.55 + level * 0.16));
      var r;
      try { r = AI.think(G.st, { persona: prm, depth: depth, timeMs: timeMs, randomness: 0.06, blunderChance: prm.blunderChance * (level < 3 ? 1.6 : 1), randomWindow: prm.randomWindow }); }
      catch (e) { r = { move: null }; }
      G.thinking = false;
      updateThinking(false);
      if (!r.move) {
        var ms = C.legalMoves(G.st);
        if (ms.length) r.move = ms[Math.floor(Math.random() * ms.length)];
        else return;
      }
      if (G.over) return;
      applyMove(r.move);
    }, 220);
  }

  function updateThinking(on) {
    var b = $('#pcTop');
    if (on) { $('#nmTop').dataset.base = $('#nmTop').textContent; $('#nmTop').textContent = M.T('thinking'); }
    else if ($('#nmTop').dataset.base) { $('#nmTop').textContent = $('#nmTop').dataset.base; delete $('#nmTop').dataset.base; }
  }

  // ---------- clocks ----------
  function startClock() {
    G.running = true;
    G.startedAt = Date.now();
    if (G.tickTimer) clearInterval(G.tickTimer);
    var last = Date.now();
    G.tickTimer = setInterval(function () {
      if (!G.running || G.over) return;
      var t = Date.now();
      var dt = t - last;
      last = t;
      if (G.base > 0) {
        G.clocks[G.st.turn] -= dt;
        var c = G.clocks[G.st.turn];
        if (c <= 0) { G.clocks[G.st.turn] = 0; updateHUD(); endGame({ over: true, reason: 'timeout', winner: C.opp(G.st.turn) }); return; }
        if (c < 20000) S.tick(true); else if (c < 60000 && Math.floor(c / 1000) !== Math.floor((c + dt) / 1000)) S.tick(false);
      }
      updateHUD();
      if (G.mode === 'net' && Net.role === 'host') Net.send({ t: 'clock', w: Math.round(G.clocks.w), b: Math.round(G.clocks.b) });
    }, 250);
  }
  function stopClock() { G.running = false; if (G.tickTimer) { clearInterval(G.tickTimer); G.tickTimer = null; } }

  // ---------- end ----------
  function endGame(stat) {
    if (G.over) return;
    try { if (window.__gmMatchEnded) window.__gmMatchEnded(); } catch (e) {}
    G.over = true;
    G.running = false;
    stopClock();
    var winner = stat.winner || null;
    G.result = { reason: stat.reason, winner: winner, moves: G.moves.slice(), sans: G.sans.slice(), fen: C.toFEN(G.st) };
    var isWin = winner && winner === G.human && (G.mode === 'ai' || G.mode === 'puzzle');
    var isLoss = winner && winner !== G.human && (G.mode === 'ai' || G.mode === 'puzzle');
    if (G.mode === 'ai' || G.mode === 'pass' || G.mode === 'puzzle') {
      M.profile.games = (M.profile.games || 0) + 1;
      if (G.mode === 'puzzle') { if (stat.winner === G.human) { M.profile.puzzles = (M.profile.puzzles || 0) + 1; } }
      else if (isWin) { M.profile.wins++; M.profile.streak = Math.max(0, (M.profile.streak || 0) + 1); }
      else if (isLoss) { M.profile.losses++; M.profile.streak = 0; }
      else { M.profile.draws++; }
      M.profile.best = Math.max(M.profile.best || 0, M.profile.streak || 0);
      M.DB.set('profile', M.profile);
    }
    S.checkmate(isWin || (!isLoss && winner));
    if (G.mode === 'net' && Net.role === 'host') broadcastState();
    showResult(stat, isWin, isLoss);
    saveGame(stat);
  }

  function reasonText(r) {
    var ar = M.isAR();
    var map = {
      checkmate: ['كش مات', 'Checkmate'], stalemate: ['جمود — تعادل', 'Stalemate'],
      fifty: ['قاعدة الـ50 نقلة', 'Fifty-move rule'], repetition: ['تكرار ثلاث مرات', 'Threefold repetition'],
      material: ['قطع غير كافية', 'Insufficient material'], timeout: ['انتهى الوقت', 'Time out'],
      resign: ['استسلام', 'Resignation'], draw: ['تعادل بالاتفاق', 'Draw agreed'], takeback: ['', ''],
      koth: ['احتلال المركز', 'King of the Hill'], threecheck: ['ثلاث كشات', 'Three checks'],
      atomic: ['انفجار الملك', 'King blown up']
    };
    var m = map[r] || [r, r];
    return ar ? m[0] : m[1];
  }

  function showResult(stat, isWin, isLoss) {
    /* interstitial already requested at endGame */
    var title, sub;
    if (G.mode === 'puzzle') {
      title = stat.winner === G.human ? (M.isAR() ? 'تم الحل' : 'Solved') : (M.isAR() ? 'جرّب تاني' : 'Try again');
      sub = reasonText(stat.reason);
    } else if (!stat.winner) { title = M.T('drawn'); sub = reasonText(stat.reason); }
    else { title = isWin ? M.T('win') : M.T('loss'); sub = reasonText(stat.reason); }
    if (G.mode === 'pass') {
      title = stat.winner ? ((stat.winner === 'w' ? (M.isAR() ? 'الأبيض فاز' : 'White wins') : (M.isAR() ? 'الأسود فاز' : 'Black wins'))) : M.T('drawn');
    }
    var html = '<div style="font-size:44px;margin-bottom:6px">' + (stat.winner === G.human ? '♛' : (stat.winner ? '♟' : '½')) + '</div>' +
      '<h3>' + title + '</h3><p>' + sub + '</p>' +
      '<div class="small" style="opacity:.6;margin:-4px 0 8px">Grandmaster Chess · Dr Mohamed Hamada</div>' +
      '<div class="row" style="gap:8px;justify-content:center;flex-wrap:wrap">' +
      '<div class="btn sm" data-r="review">' + M.T('analysis') + '</div>' +
      (G.mode === 'net' ? '<div class="btn sm" data-r="rematch">' + M.T('rematch') + '</div>' : '<div class="btn sm" data-r="rematch">' + M.T('rematch') + '</div>') +
      '<div class="btn sm" data-r="pgn">' + M.T('exportpgn') + '</div>' +
      '<div class="btn sm gold" data-r="home">' + M.T('mainmenu') + '</div></div>';
    var box = M.overlay(html);
    box.querySelectorAll('[data-r]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.dataset.r;
        M.closeOverlay();
        if (a === 'home') { leaveGame(); }
        else if (a === 'review') { window.__reviewGame(G.result); }
        else if (a === 'pgn') { window.__exportPGN(G.result); }
        else if (a === 'rematch') {
          if (G.mode === 'net') { Net.send({ t: 'rematch' }); toast(M.isAR() ? 'طلب إعادة…' : 'Rematch requested'); }
          else { restart(); }
        }
      });
    });
  }

  function restart() {
    var cfg = G.cfg || {};
    startGame(cfg);
  }

  function saveGame(stat) {
    var rec = {
      id: 'g' + Date.now(), ts: Date.now(), mode: G.mode,
      world: M.settings.world, persona: G.persona ? G.persona.id : null,
      moves: G.moves.slice(), sans: G.sans.slice(), startFen: G.startFen,
      result: { reason: stat.reason, winner: stat.winner },
      names: { w: G.names.w, b: G.names.b }
    };
    var gs = M.DB.get('games', []);
    gs.unshift(rec);
    if (gs.length > 40) gs = gs.slice(0, 40);
    M.DB.set('games', gs);
    M.games = gs;
  }

  // ---------- game start ----------
  function startGame(cfg) {
    G.cfg = cfg;
    G.mode = cfg.mode || 'ai';
    G.persona = cfg.persona || null;
    G.level = cfg.level || 3;
    G.base = cfg.base == null ? 600000 : cfg.base;
    G.inc = cfg.inc || 0;
    G.clocks = { w: G.base, b: G.base };
    G.moves = []; G.sans = []; G.history = []; G.lastMove = null; G.over = false; G.thinking = false;
    G.result = null; G.keys = []; G.hintMove = null; G.__adFired = false;
    G.variant = cfg.variant || 'standard';
    G.checks = { w: 0, b: 0 };
    try { C.setRules({ atomic: G.variant === 'atomic' }); } catch (e) {}
    G.startFen = cfg.fen || C.START_FEN;
    if (G.variant === '960' && !cfg.fen) { G.st = C.newState960(); G.startFen = C.toFEN(G.st); }
    else { G.st = C.newState(G.startFen); }
    G.keys = [C.posKey(G.st)];
    G.human = cfg.human || 'w';
    G.puzzle = cfg.puzzle || null;
    G.names = { w: M.profile.name || 'You', b: G.persona ? G.persona.name : (M.isAR() ? 'الخصم' : 'Opponent') };
    if (G.mode === 'pass') G.names = { w: (M.isAR() ? 'لاعب 1' : 'Player 1'), b: (M.isAR() ? 'لاعب 2' : 'Player 2') };
    if (G.mode === 'net') G.human = G.netSeat;
    Board.flip = (G.mode === 'net' ? G.netSeat === 'b' : G.human === 'b');
    Board.lastMove = null;
    Board.clearSel();
    Board.build();
    Board.layout();
    M.screen('game');
    Board.size();
    Board.setCamera(M.settings.camera);
    $('#moveList').classList.add('on');
    paint();
    // ambient + music
    if (M.atmos) M.atmos.start(M.settings.world);
    if (M.settings.sound) { S.resume(); S.ambience(M.settings.world); if (window.__playTrack) window.__playTrack(M.settings.world); else S.music(M.settings.world); }
    if (G.base > 0) startClock(); else G.running = true;
    if (G.mode === 'ai' && G.st.turn !== G.human) scheduleAI();
    if (G.mode === 'net' && Net.role === 'client') broadcastRequest();
  }

  function broadcastRequest() { if (Net.role === 'client') Net.send({ t: 'sync' }); }

  function leaveGame() {
    stopClock();
    Net.stop();
    G.over = true;
    S.stopMusic(); S.stopAmb();
    window.__goHome();
  }

  // ---------- multiplayer ----------
  function stateMsg() {
    return {
      t: 'state', fen: C.toFEN(G.st), moves: G.moves.slice(), sans: G.sans.slice(),
      clocks: { w: Math.round(G.clocks.w), b: Math.round(G.clocks.b) },
      over: G.over, result: G.result ? { reason: G.result.reason, winner: G.result.winner } : null,
      names: G.names, last: G.lastMove, base: G.base, inc: G.inc
    };
  }
  function broadcastState() { if (Net.role === 'host') Net.send(stateMsg()); }

  function applyState(m) {
    // rebuild from fen + moves for exactness
    G.st = C.newState(m.fen);
    G.moves = m.moves || [];
    G.sans = m.sans || [];
    G.lastMove = m.last || null;
    Board.lastMove = G.lastMove;
    G.clocks = { w: m.clocks.w, b: m.clocks.b };
    G.names = m.names || G.names;
    G.base = m.base;
    if (m.over && !G.over) {
      G.over = true; G.result = m.result;
      stopClock();
      paint();
      var stt = { reason: m.result.reason, winner: m.result.winner };
      S.checkmate(m.result.winner === G.human);
      showResult(stt, m.result.winner === G.human, m.result.winner && m.result.winner !== G.human);
      return;
    }
    if (!G.over && !G.running) startClock();
    Board.clearSel();
    paint();
    if (G.over) G.over = false;
  }

  function seatFor(name) {
    if (!G.names.b || G.names.b === 'Opponent') G.names.b = name;
    return 'b';
  }

  Net.on('hello', function (m) {
    if (Net.role !== 'host') return;
    if (m.pass !== (Net.pass || '') && Net.pass) { Net.send({ t: 'denied', reason: 'pass' }); return; }
    var seat = seatFor(m.name || 'Guest');
    G.names[seat] = m.name || 'Guest';
    G.remote = { name: m.name, seat: seat };
    Net.send({ t: 'welcome', you: seat, room: Net.room, host: G.names.w });
    Net.send(stateMsg());
    paint();
    toast(M.isAR() ? 'انضم ' + (m.name || 'ضيف') : (m.name || 'Guest') + ' joined');
    S.connect(true);
  });
  Net.on('welcome', function (m) {
    G.netSeat = m.you || 'watch';
    G.human = G.netSeat;
    Board.flip = G.netSeat === 'b';
    Board.build(); Board.layout();
    paint();
    toast(G.netSeat === 'watch' ? (M.isAR() ? 'وضع المشاهدة' : 'Spectating') : (M.isAR() ? 'متصل — أنت ' + (G.netSeat === 'w' ? 'الأبيض' : 'الأسود') : 'Connected — you are ' + (G.netSeat === 'w' ? 'White' : 'Black')));
  });
  Net.on('state', function (m) { if (Net.role === 'client') applyState(m); });
  Net.on('move', function (m) {
    if (Net.role !== 'host' || !m.uci) return;
    if (G.over) return;
    if (m.ply != null && m.ply !== G.moves.length) { Net.send(stateMsg()); return; }
    var mv = C.uciToMove(G.st, m.uci);
    if (!mv) { Net.send({ t: 'illegal', uci: m.uci }); Net.send(stateMsg()); return; }
    if (G.st.turn === G.netSeat) { Net.send(stateMsg()); return; } // host's own turn
    applyMove(mv, true);
  });
  Net.on('other', function (m) {
    if (m && m.t === 'sync' && Net.role === 'host') Net.send(stateMsg());
  });
  Net.on('clock', function (m) { if (Net.role === 'client') { G.clocks.w = m.w; G.clocks.b = m.b; updateHUD(); } });
  Net.on('lost', function () {
    S.connect(false);
    toast(M.isAR() ? 'انقطع الاتصال — بنحاول نرجع' : 'Connection lost — reconnecting');
    if (Net.role === 'client' && Net.last) {
      setTimeout(function () {
        if (!Net.connected && Net.last) Net.join(Net.last.ip, Net.last.port, Net.pass, Net.name);
      }, 1200);
    }
  });
  Net.on('denied', function (m) { S.connect(false); toast(M.isAR() ? 'كلمة السر غلط' : 'Wrong passcode'); });
  Net.on('resign', function (m) {
    if (G.over) return;
    if (Net.role === 'host') {
      endGame({ over: true, reason: 'resign', winner: G.netSeat === 'w' ? 'b' : 'w' });
      broadcastState();
    } else {
      endGame({ over: true, reason: 'resign', winner: C.opp(G.netSeat) });
    }
  });
  Net.on('drawoffer', function () {
    if (G.over) return;
    var box = M.overlay('<h3>' + (M.isAR() ? 'عرض تعادل' : 'Draw offered') + '</h3><p>' + (M.isAR() ? 'الخصم يعرض تعادل' : 'Your opponent offers a draw') + '</p><div class="row" style="gap:8px;justify-content:center"><div class="btn sm" data-d="no">' + (M.isAR() ? 'رفض' : 'Decline') + '</div><div class="btn sm gold" data-d="yes">' + (M.isAR() ? 'قبول' : 'Accept') + '</div></div>');
    box.querySelectorAll('[data-d]').forEach(function (b) {
      b.addEventListener('click', function () {
        M.closeOverlay();
        if (b.dataset.d === 'yes') { Net.send({ t: 'drawaccept' }); endGame({ over: true, reason: 'draw', winner: null }); }
      });
    });
  });
  Net.on('drawaccept', function () { if (!G.over) endGame({ over: true, reason: 'draw', winner: null }); });
  Net.on('rematch', function () {
    if (Net.role === 'host') { startGame({ mode: 'net' }); Net.send(stateMsg()); broadcastState(); }
    else { startGame({ mode: 'net' }); }
  });
  Net.on('peer', function (m) {
    if (m.m === 'disconnected' && Net.role === 'host') toast(M.isAR() ? 'خرج لاعب' : 'A player left');
  });

  window.__game = {
    G: G, startGame: startGame, tryMove: tryMove, applyMove: applyMove, paint: paint,
    updateHUD: updateHUD, endGame: endGame, leaveGame: leaveGame, restart: restart,
    broadcastState: broadcastState, applyState: applyState, stateMsg: stateMsg,
    fmtClock: fmtClock, reasonText: reasonText, startClock: startClock, stopClock: stopClock
  };
})();

/* ================= screens ================= */
(function () {
  'use strict';
  var M = window.__GM, C = M.C, AI = M.AI, S = M.S, Net = M.Net, Board = M.Board;
  var $ = M.$, $$ = M.$$, el = M.el, toast = M.toast;
  var G = window.G;

  function applyWorld() {
    document.body.dataset.world = M.settings.world;
    var c = $('#chipWorld');
    if (c) c.textContent = M.worldName(M.settings.world);
  }
  function applyLang() {
    document.documentElement.lang = M.settings.lang;
    document.documentElement.dir = M.isAR() ? 'rtl' : 'ltr';
  }

  // ---------- home ----------
  var HOME = [
    { id: 'play', ico: 'knight', t: ['لعب ضد الكمبيوتر', 'Play vs AI'], s: ['6 خصوم بشخصيات مختلفة', '6 personalities, 8 levels'], wide: true, primary: true },
    { id: 'passplay', ico: 'users', t: ['لاعبان على جهاز', 'Pass & Play'], s: ['نفس الجهاز', 'One device'] },
    { id: 'puzzles', ico: 'puzzle', t: ['تمارين', 'Puzzles'], s: ['تكتيك ونهايات', 'Tactics & endgames'] },
    { id: 'replay', ico: 'film', t: ['الإعادة', 'Replay'], s: ['راجع مبارياتك', 'Your games'] },
    { id: 'profile', ico: 'medal', t: ['ملفي', 'Profile'], s: ['إحصائيات', 'Stats'] },
    { id: 'settings', ico: 'gear', t: ['إعدادات', 'Settings'], s: ['صوت وكاميرا', 'Audio & camera'] },
    { id: 'worlds', ico: 'globe', t: ['العوالم', 'Worlds'], s: ['8 عوالم', '8 worlds'] }
  ];
  function buildHome() {
    var g = $('#homeGrid');
    g.innerHTML = HOME.map(function (x) {
      var name = M.isAR() ? x.t[0] : x.t[1], sub = M.isAR() ? x.s[0] : x.s[1];
      return '<div class="card' + (x.wide ? ' wide' : '') + (x.primary ? ' primary' : '') + '" data-go="' + x.id + '">' +
        '<div class="ico">' + M.ico(x.ico, 24) + '</div><div class="txt"><b>' + name + '</b><span>' + sub + '</span></div></div>';
    }).join('');
    g.querySelectorAll('[data-go]').forEach(function (c) {
      c.addEventListener('click', function () { S.resume(); S.ui(); go(c.dataset.go); });
    });
    var p = M.profile;
    $('#chipProfile').textContent = (p.avatar || '♔') + ' ' + (p.name || 'Player') + ' · ' + (p.wins || 0) + 'W ' + (p.losses || 0) + 'L ' + (p.draws || 0) + 'D';
    $('#homeFoot').textContent = M.isAR() ? 'شطرنج الدوك · Dr Mohamed Hamada · بدون إنترنت ولا حساب' : 'Grandmaster Chess · Dr Mohamed Hamada · no internet, no account';
  }
  window.__goHome = function () {
    applyWorld(); buildHome(); M.screen('home');
  };

  function go(id) {
    if (id === 'play') return setupAI();
    if (id === 'passplay') return setupPass();
    if (id === 'campaign') { if (window.__campaign) return window.__campaign.open(); return; }
    if (id === 'learn') { if (window.__learn) return window.__learn.open(); return; }
    if (id === 'store') { if (window.__store2) return window.__store2.page(); return; }
    if (id === 'puzzles') return window.__pages.puzzlesPage();
    if (id === 'replay') return window.__pages.replayPage();
    if (id === 'profile') return profilePage();
    if (id === 'settings') return settingsPage();
    if (id === 'worlds') return worldsPage();
  }

  // ---------- setup ----------
  var TIMEOPTS = [
    { id: '1+0', base: 60000, inc: 0 }, { id: '3+2', base: 180000, inc: 2000 },
    { id: '5+0', base: 300000, inc: 0 }, { id: '10+0', base: 600000, inc: 0 },
    { id: '15+10', base: 900000, inc: 10000 }, { id: '∞', base: 0, inc: 0 }
  ];
  var VARIANTS = [
    { id: 'standard', ar: 'كلاسيك', en: 'Classic' },
    { id: '960', ar: 'فيشر 960', en: 'Fischer 960' },
    { id: 'koth', ar: 'احتلال المركز', en: 'King of the Hill' },
    { id: 'threecheck', ar: '3 كش', en: 'Three-check' },
    { id: 'atomic', ar: 'ذرّي', en: 'Atomic' }
  ];
  var setupSel = { persona: 'grandmaster', level: 4, time: '10+0', side: 'w', world: null, variant: 'standard' };

  function setupAI() {
    setupSel.world = M.settings.world;
    var body = $('#setupBody');
    var html = '<div class="field"><label>' + M.T('opponent') + '</label>';
    Object.keys(AI.PERSONAS).forEach(function (k) {
      var p = AI.PERSONAS[k];
      html += '<div class="persona' + (setupSel.persona === k ? ' on' : '') + '" data-p="' + k + '">' +
        '<div class="av">' + p.icon + '</div><div><div class="nm">' + p.name + '</div><div class="bl">' + p.blurb + '</div></div></div>';
    });
    html += '</div>';
    html += '<div class="field"><label>' + M.T('level') + ' <span class="gold" id="lvlVal">' + setupSel.level + '</span></label><div class="seg" id="lvlSeg">';
    for (var i = 1; i <= 8; i++) html += '<div class="opt' + (setupSel.level === i ? ' on' : '') + '" data-l="' + i + '">' + i + '</div>';
    html += '</div></div>';
    html += '<div class="field"><label>' + M.T('time') + '</label><div class="seg" id="timeSeg">' +
      TIMEOPTS.map(function (t) { return '<div class="opt' + (setupSel.time === t.id ? ' on' : '') + '" data-t="' + t.id + '">' + t.id + '</div>'; }).join('') + '</div></div>';
    html += '<div class="field"><label>' + M.T('side') + '</label><div class="seg" id="sideSeg">' +
      ['w', 'b', 'r'].map(function (s) { return '<div class="opt' + (setupSel.side === s ? ' on' : '') + '" data-s="' + s + '">' + (s === 'w' ? M.T('white') : s === 'b' ? M.T('black') : M.T('random')) + '</div>'; }).join('') + '</div></div>';
    html += '<div class="field"><label>' + (M.isAR() ? 'وضعية مخصصة (FEN) — اختياري' : 'Custom position (FEN) — optional') + '</label>' +
      '<input class="inp" id="fenInp" placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" style="font-size:11px;direction:ltr;letter-spacing:0"></div>';
    html += '<div class="field"><label>' + (M.isAR() ? 'نوع المباراة' : 'Variant') + '</label><div class="seg" id="varSeg">' +
      VARIANTS.map(function (v) { return '<div class="opt' + (setupSel.variant === v.id ? ' on' : '') + '" data-v="' + v.id + '">' + (M.isAR() ? v.ar : v.en) + '</div>'; }).join('') + '</div></div>';
    html += '<div class="field"><label>' + M.T('world') + '</label><div class="seg" id="worldSeg">' +
      Object.keys(M.WORLDS).map(function (k) { return '<div class="opt' + (setupSel.world === k ? ' on' : '') + '" data-w="' + k + '">' + M.WORLDS[k].icon + ' ' + (M.isAR() ? M.WORLDS[k].name[0] : M.WORLDS[k].name[1]).split(' ')[0] + '</div>'; }).join('') + '</div></div>';
    body.innerHTML = html;
    body.querySelectorAll('[data-v]').forEach(function (n) { n.addEventListener('click', function () {
      setupSel.variant = n.dataset.v;
      body.querySelectorAll('[data-v]').forEach(function (x) { x.classList.toggle('on', x.dataset.v === setupSel.variant); });
      S.ui();
    }); });
    body.querySelectorAll('[data-p]').forEach(function (n) { n.addEventListener('click', function () {
      setupSel.persona = n.dataset.p;
      body.querySelectorAll('[data-p]').forEach(function (x) { x.classList.toggle('on', x.dataset.p === setupSel.persona); });
      S.ui();
    }); });
    body.querySelectorAll('[data-l]').forEach(function (n) { n.addEventListener('click', function () {
      setupSel.level = +n.dataset.l; $('#lvlVal').textContent = setupSel.level;
      body.querySelectorAll('[data-l]').forEach(function (x) { x.classList.toggle('on', +x.dataset.l === setupSel.level); });
      S.ui();
    }); });
    body.querySelectorAll('[data-t]').forEach(function (n) { n.addEventListener('click', function () {
      setupSel.time = n.dataset.t;
      body.querySelectorAll('[data-t]').forEach(function (x) { x.classList.toggle('on', x.dataset.t === setupSel.time); });
      S.ui();
    }); });
    body.querySelectorAll('[data-s]').forEach(function (n) { n.addEventListener('click', function () {
      setupSel.side = n.dataset.s;
      body.querySelectorAll('[data-s]').forEach(function (x) { x.classList.toggle('on', x.dataset.s === setupSel.side); });
      S.ui();
    }); });
    body.querySelectorAll('[data-w]').forEach(function (n) { n.addEventListener('click', function () {
      setupSel.world = n.dataset.w; M.settings.world = n.dataset.w; M.DB.set('settings', M.settings); applyWorld();
      if (M.atmos) M.atmos.start(n.dataset.w);
      body.querySelectorAll('[data-w]').forEach(function (x) { x.classList.toggle('on', x.dataset.w === setupSel.world); });
      S.ui();
    }); });
    $('#setupTitle').textContent = M.T('newgame');
    $('#setupStart').onclick = function () {
      var t = TIMEOPTS.filter(function (x) { return x.id === setupSel.time; })[0] || TIMEOPTS[3];
      var side = setupSel.side === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : setupSel.side;
      var fen = ($('#fenInp') && $('#fenInp').value.trim()) || null;
      if (fen) {
        try { var test = C.newState(fen); if (!C.legalMoves(test).length && !C.inCheck(test, test.turn)) fen = null; }
        catch (e) { fen = null; toast(M.isAR() ? 'FEN غير صالح' : 'Invalid FEN'); }
      }
      window.__game.startGame({
        mode: 'ai', persona: AI.PERSONAS[setupSel.persona], level: setupSel.level,
        base: t.base, inc: t.inc, human: side, world: setupSel.world, fen: fen, variant: setupSel.variant
      });
    };
    M.screen('setup');
  }

  function setupPass() {
    var body = $('#setupBody');
    var html = '<div class="field"><label>' + M.T('time') + '</label><div class="seg" id="timeSeg">' +
      TIMEOPTS.map(function (t) { return '<div class="opt' + (setupSel.time === t.id ? ' on' : '') + '" data-t="' + t.id + '">' + t.id + '</div>'; }).join('') + '</div></div>';
    html += '<div class="field"><label>' + M.T('world') + '</label><div class="seg" id="worldSeg">' +
      Object.keys(M.WORLDS).map(function (k) { return '<div class="opt' + (M.settings.world === k ? ' on' : '') + '" data-w="' + k + '">' + M.WORLDS[k].icon + '</div>'; }).join('') + '</div></div>';
    html += '<div class="small">' + (M.isAR() ? 'الجهاز بين اللاعبين — الشاشة مش بتلف تلقائي، بس اللوحة بتقلب لما تدوس على الزرار.' : 'One device passed between players. Tap the flip button to turn the board.') + '</div>';
    body.innerHTML = html;
    body.querySelectorAll('[data-t]').forEach(function (n) { n.addEventListener('click', function () {
      setupSel.time = n.dataset.t;
      body.querySelectorAll('[data-t]').forEach(function (x) { x.classList.toggle('on', x.dataset.t === setupSel.time); });
      S.ui();
    }); });
    body.querySelectorAll('[data-w]').forEach(function (n) { n.addEventListener('click', function () {
      M.settings.world = n.dataset.w; M.DB.set('settings', M.settings); applyWorld();
      body.querySelectorAll('[data-w]').forEach(function (x) { x.classList.toggle('on', x.dataset.w === M.settings.world); });
    }); });
    $('#setupTitle').textContent = M.T('passplay');
    $('#setupStart').onclick = function () {
      var t = TIMEOPTS.filter(function (x) { return x.id === setupSel.time; })[0] || TIMEOPTS[3];
      window.__game.startGame({ mode: 'pass', base: t.base, inc: t.inc, human: 'w' });
    };
    M.screen('setup');
  }

  // ---------- lobby ----------
  function lobby() {
    var body = $('#lobbyBody');
    var code = (Math.random().toString(36).slice(2, 6)).toUpperCase();
    body.innerHTML =
      '<div class="glass" style="padding:14px;margin-bottom:10px">' +
      '<div class="small" style="margin-bottom:6px">' + M.T('host') + '</div>' +
      '<div class="code" id="roomCode">' + code + '</div>' +
      '<div class="row" style="gap:8px"><input class="inp" id="hostPass" placeholder="' + M.T('passcode') + ' (opt)" maxlength="8">' +
      '<div class="btn gold" id="doHost" style="flex:0 0 auto">' + M.T('host') + '</div></div>' +
      '<div class="small" id="hostInfo" style="margin-top:8px"></div></div>' +
      '<div class="glass" style="padding:14px">' +
      '<div class="small" style="margin-bottom:6px">' + M.T('join') + '</div>' +
      '<div class="rooms" id="roomList"><div class="small" style="opacity:.6">' + (M.isAR() ? 'بندور على غرف على نفس الشبكة…' : 'Scanning this network…') + '</div></div>' +
      '<div class="row" style="gap:8px;margin-top:10px"><input class="inp" id="joinIp" placeholder="192.168.43.1" inputmode="decimal">' +
      '<input class="inp" id="joinPass" placeholder="' + M.T('passcode') + '" maxlength="8" style="max-width:110px">' +
      '<div class="btn" id="doJoin" style="flex:0 0 auto">' + M.T('join') + '</div></div>' +
      '<div class="small" style="margin-top:8px;opacity:.6">' + (M.isAR() ? 'الطريقة: شغّل الهوت سبوت على جهاز، والباقي يتصل بنفس الشبكة. مفيش إنترنت خالص.' : 'Turn on the hotspot on one phone, others join that Wi-Fi. No internet at all.') + '</div></div>';
    M.screen('lobby');

    var list = $('#roomList');
    Net.discover(function (rooms) {
      var keys = Object.keys(rooms).filter(function (k) { return Date.now() - rooms[k].seen < 6000; });
      if (!keys.length) return;
      list.innerHTML = keys.map(function (k) {
        var r = rooms[k];
        return '<div class="roomrow" data-ip="' + r.ip + '" data-port="' + r.port + '" data-locked="' + (r.locked ? 1 : 0) + '">' +
          '<div class="dotled"></div><div style="flex:1"><b style="font-size:13px">' + r.room + '</b>' +
          '<div class="tiny">' + r.name + ' · ' + r.ip + (r.locked ? ' 🔒' : '') + '</div></div>' +
          '<div class="btn sm">' + M.T('join') + '</div></div>';
      }).join('');
      list.querySelectorAll('[data-ip]').forEach(function (n) {
        n.addEventListener('click', function () {
          var pass = $('#joinPass').value || '';
          Net.stopDiscover();
          Net.join(n.dataset.ip, +n.dataset.port, pass, M.profile.name || 'Player');
          toast(M.isAR() ? 'بنحاول نتصل…' : 'Connecting…');
          window.__game.startGame({ mode: 'net', base: 600000, inc: 0 });
        });
      });
    });

    $('#doHost').addEventListener('click', function () {
      var pass = $('#hostPass').value || '';
      Net.stopDiscover();
      Net.host({ room: code, pass: pass, name: M.profile.name || 'Host' });
      $('#hostInfo').innerHTML = (M.isAR() ? 'شغّال على ' : 'Hosting on ') + '<b>' + Net.localIp() + ':8989</b><br>' +
        (M.isAR() ? 'الكود: ' : 'Code: ') + '<b>' + code + '</b>' + (pass ? ' · 🔒' : '');
      window.__game.startGame({ mode: 'net', base: 600000, inc: 0 });
      setTimeout(function () { toast(M.isAR() ? 'الغرفة شغالة — استنى الخصم' : 'Room live — waiting'); }, 400);
    });
    $('#doJoin').addEventListener('click', function () {
      var ip = $('#joinIp').value.trim();
      if (!ip) { toast(M.isAR() ? 'اكتب IP' : 'Enter the IP'); return; }
      Net.stopDiscover();
      Net.join(ip, 8989, $('#joinPass').value || '', M.profile.name || 'Player');
      toast(M.isAR() ? 'بنحاول نتصل…' : 'Connecting…');
      window.__game.startGame({ mode: 'net', base: 600000, inc: 0 });
    });
  }

  // ---------- pages ----------
  function page(title, html) {
    $('#pageTitle').textContent = title;
    $('#pageBody').innerHTML = html;
    M.screen('page');
    return $('#pageBody');
  }

  function worldsPage() {
    var body = page(M.T('worlds'), '<div class="small" style="margin-bottom:8px">' + (M.isAR() ? 'كل عالم بيغيّر الرخام والصوت والإضاءة.' : 'Each world changes board material, light and sound.') + '</div>' +
      Object.keys(M.WORLDS).map(function (k) {
        var w = M.WORLDS[k];
        return '<div class="card wide' + (M.settings.world === k ? ' primary' : '') + '" data-w="' + k + '" style="margin-bottom:8px">' +
          '<div class="ico">' + w.icon + '</div><div class="txt"><b>' + (M.isAR() ? w.name[0] : w.name[1]) + '</b><span>' + (M.isAR() ? w.desc[0] : w.desc[1]) + '</span></div></div>';
      }).join(''));
    body.querySelectorAll('[data-w]').forEach(function (n) {
      n.addEventListener('click', function () {
        M.settings.world = n.dataset.w; M.DB.set('settings', M.settings);
        applyWorld(); S.ambience(n.dataset.w); if (window.__playTrack) window.__playTrack(n.dataset.w); else S.music(n.dataset.w); S.ui();
        body.querySelectorAll('[data-w]').forEach(function (x) { x.classList.toggle('primary', x.dataset.w === M.settings.world); });
      });
    });
  }

  function profilePage() {
    var p = M.profile;
    var total = (p.wins || 0) + (p.losses || 0) + (p.draws || 0);
    var wr = total ? Math.round(100 * (p.wins || 0) / total) : 0;
    var body = page(M.T('profile'),
      '<div class="glass" style="padding:14px;text-align:center;margin-bottom:10px">' +
      '<div style="font-size:44px" id="profAv">' + (p.avatar || '♔') + '</div>' +
      '<div style="font-size:18px;font-weight:700;margin-top:4px">' + (p.name || 'Player') + '</div>' +
      '<div class="small">' + (M.isAR() ? 'على الجهاز ده فقط' : 'This device only') + '</div></div>' +
      '<div class="statgrid"><div class="stat"><b>' + total + '</b><span>' + (M.isAR() ? 'مباريات' : 'Games') + '</span></div>' +
      '<div class="stat"><b>' + wr + '%</b><span>' + (M.isAR() ? 'فوز' : 'Win rate') + '</span></div>' +
      '<div class="stat"><b>' + (p.streak || 0) + '</b><span>' + (M.isAR() ? 'سلسلة' : 'Streak') + '</span></div>' +
      '<div class="stat"><b>' + (p.wins || 0) + '</b><span>' + (M.isAR() ? 'فوز' : 'Wins') + '</span></div>' +
      '<div class="stat"><b>' + (p.losses || 0) + '</b><span>' + (M.isAR() ? 'خسارة' : 'Losses') + '</span></div>' +
      '<div class="stat"><b>' + (p.puzzles || 0) + '</b><span>' + (M.isAR() ? 'تمارين' : 'Puzzles') + '</span></div></div>' +
      '<div class="field" style="margin-top:14px"><label>' + (M.isAR() ? 'الاسم' : 'Name') + '</label><input class="inp" id="profName" value="' + (p.name || '') + '" maxlength="18"></div>' +
      '<div class="field"><label>' + (M.isAR() ? 'الشكل' : 'Avatar') + '</label><div class="seg" id="avSeg">' +
      ['♔', '♕', '♖', '♗', '♘', '♙', '★', '⚙'].map(function (a) { return '<div class="opt' + (p.avatar === a ? ' on' : '') + '" data-av="' + a + '">' + a + '</div>'; }).join('') + '</div></div>' +
      '<div class="btn ghost" id="resetProf" style="margin-top:8px">' + (M.isAR() ? 'تصفير الإحصائيات' : 'Reset stats') + '</div>');
    body.querySelector('#profName').addEventListener('input', function (e) { M.profile.name = e.target.value; M.DB.set('profile', M.profile); });
    body.querySelectorAll('[data-av]').forEach(function (n) { n.addEventListener('click', function () {
      M.profile.avatar = n.dataset.av; M.DB.set('profile', M.profile);
      body.querySelectorAll('[data-av]').forEach(function (x) { x.classList.toggle('on', x.dataset.av === M.profile.avatar); });
      $('#profAv').textContent = M.profile.avatar; S.ui();
    }); });
    body.querySelector('#resetProf').addEventListener('click', function () {
      M.profile.wins = M.profile.losses = M.profile.draws = M.profile.streak = M.profile.puzzles = 0;
      M.DB.set('profile', M.profile); profilePage(); toast('✓');
    });
  }

  var CREDITS = '<div class="field" style="margin-top:14px"><label>' + (M.isAR() ? 'عن اللعبة والحقوق' : 'About & credits') + '</label>' +
    '<div class="small" style="line-height:1.7">' +
    '<b>Grandmaster Chess</b> — Dr Mohamed Hamada<br>' +
    (M.isAR() ? 'محرك شطرنج ومحرك ذكاء مكتوبان من الصفر · لوحة ثلاثية الأبعاد بـ three.js (MIT)<br>' : 'Chess engine and AI written from scratch · 3D board with three.js (MIT)<br>') +
    (M.isAR() ? 'خرائط PBR رباعية الدقة من ambientCG (CC0) · سماء HDRI من Poly Haven (CC0)<br>' : '4K PBR texture sets by ambientCG (CC0) · HDRIs by Poly Haven (CC0)<br>') +
    (M.isAR() ? 'موسيقى كلاسيكية بترخيص CC0 من Wikimedia Commons — قائمة كاملة في credits.json داخل الحزمة' : 'CC0 classical recordings from Wikimedia Commons — full list in credits.json inside the package') +
    '</div></div>';
  function settingsPage() {
    var s = M.settings;
    var body = page(M.T('settings'),
      '' +
      '<div class="field"><label>' + (M.isAR() ? 'الكاميرا' : 'Camera') + '</label><div class="seg" id="camSeg">' +
      [['top', M.isAR() ? 'من فوق' : 'Top'], ['broadcast', M.isAR() ? 'بث' : 'Broadcast'], ['dramatic', M.isAR() ? 'دراماتيك' : 'Dramatic'], ['tilt', M.isAR() ? 'مايل' : 'Tilt']]
        .map(function (c) { return '<div class="opt' + (s.camera === c[0] ? ' on' : '') + '" data-cam="' + c[0] + '">' + c[1] + '</div>'; }).join('') + '</div></div>' +
      '<div class="field"><label>' + (M.isAR() ? 'مستوى الصوت العام' : 'Master volume') + '</label><input class="slider" type="range" min="0" max="100" value="' + Math.round(s.vol.master * 100) + '" data-vol="master"></div>' +
      '<div class="field"><label>' + (M.isAR() ? 'المؤثرات' : 'Effects') + '</label><input class="slider" type="range" min="0" max="100" value="' + Math.round(s.vol.sfx * 100) + '" data-vol="sfx"></div>' +
      '<div class="field"><label>' + (M.isAR() ? 'الموسيقى' : 'Music') + '</label><input class="slider" type="range" min="0" max="100" value="' + Math.round(s.vol.music * 100) + '" data-vol="music"></div>' +
      '<div class="field"><label>' + (M.isAR() ? 'الأجواء' : 'Ambience') + '</label><input class="slider" type="range" min="0" max="100" value="' + Math.round(s.vol.amb * 100) + '" data-vol="amb"></div>' +
      '<div class="field"><label>' + (M.isAR() ? 'الرسومات' : 'Graphics') + '</label><div class="seg">' +
      [['auto', M.isAR() ? 'تلقائي' : 'Auto'], ['high', M.isAR() ? 'عالي' : 'High'], ['medium', M.isAR() ? 'متوسط' : 'Medium'], ['low', M.isAR() ? 'منخفض' : 'Low']]
        .map(function (g) { return '<div class="opt' + ((s.gfx || 'auto') === g[0] ? ' on' : '') + '" data-gfx="' + g[0] + '">' + g[1] + '</div>'; }).join('') + '</div>' +
      '<div class="small" style="margin-top:6px">' + (M.isAR() ? 'منخفض = أسرع وأخف على البطارية' : 'Low = fastest, easiest on the battery') + '</div></div>' +
      '<div class="field"><div class="row" style="justify-content:space-between"><span class="small">' + (M.isAR() ? 'تلميحات' : 'Hints') + '</span><div class="seg" style="flex:0 0 auto"><div class="opt' + (s.hints ? ' on' : '') + '" data-tog="hints">' + (M.isAR() ? 'مفعل' : 'On') + '</div></div></div></div>' +
      '<div class="field"><div class="row" style="justify-content:space-between"><span class="small">' + (M.isAR() ? 'الإحداثيات' : 'Coordinates') + '</span><div class="seg" style="flex:0 0 auto"><div class="opt' + (s.coords ? ' on' : '') + '" data-tog="coords">' + (M.isAR() ? 'مفعل' : 'On') + '</div></div></div></div>' +
      '<div class="small" style="margin-top:14px;opacity:.5">Grandmaster Chess · Dr Mohamed Hamada · v1.0 · ' + (M.isAR() ? 'كل شيء أوفلاين' : 'fully offline, no account needed') + '</div>' + CREDITS);
    body.querySelectorAll('[data-lang]').forEach(function (n) { n.addEventListener('click', function () {
      s.lang = n.dataset.lang; M.DB.set('settings', s); applyLang(); settingsPage(); buildHome();
    }); });
    body.querySelectorAll('[data-gfx]').forEach(function (n) { n.addEventListener('click', function () {
      s.gfx = n.dataset.gfx; M.DB.set('settings', s);
      if (Board.setGfx) Board.setGfx(s.gfx);
      if (M.atmos) M.atmos.start(s.world);
      body.querySelectorAll('[data-gfx]').forEach(function (x) { x.classList.toggle('on', x.dataset.gfx === s.gfx); });
    }); });
    body.querySelectorAll('[data-cam]').forEach(function (n) { n.addEventListener('click', function () {
      s.camera = n.dataset.cam; M.DB.set('settings', s); Board.setCamera(s.camera); S.ui();
      body.querySelectorAll('[data-cam]').forEach(function (x) { x.classList.toggle('on', x.dataset.cam === s.camera); });
    }); });
    body.querySelectorAll('[data-vol]').forEach(function (n) { n.addEventListener('input', function () {
      s.vol[n.dataset.vol] = (+n.value) / 100; S.setVols(s.vol); M.DB.set('settings', s);
    }); });
    body.querySelectorAll('[data-tog]').forEach(function (n) { n.addEventListener('click', function () {
      var k = n.dataset.tog; s[k] = !s[k]; M.DB.set('settings', s); n.classList.toggle('on', s[k]);
      if (k === 'coords') { Board.build(); Board.layout(); if (G.st) Board.render(G.st); }
    }); });
  }

  // ---------- adaptive quality ----------
  // on a real phone, if the board cannot hold a usable frame rate, step the level down once
  var slowStreak = 0, stepped = false;
  setInterval(function () {
    if (stepped) return;
    var s2 = M.settings;
    if ((s2.gfx || 'auto') !== 'auto') return;
    if (!/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')) return;
    if (!Board.info || !Board.is3D || !Board.is3D()) return;
    var scr = document.querySelector('.screen.on');
    if (!scr || scr.id !== 'game') return;
    var i = Board.info();
    if (!i || !i.fps) return;
    slowStreak = i.fps < 38 ? slowStreak + 1 : 0;
    if (slowStreak >= 3) {
      stepped = true;
      var cur = Board.gfx ? Board.gfx() : 'medium';
      var next = cur === 'high' ? 'medium' : 'low';
      s2.gfxAuto = next;
      M.DB.set('settings', s2);
      if (Board.setGfx) Board.setGfx(next);
      if (M.atmos) M.atmos.start(s2.world);
      if (M.toast) M.toast(M.isAR() ? 'خفّضنا الرسومات تلقائيًا' : 'Graphics lowered automatically');
    }
  }, 1000);

  window.__screens = { go: go, buildHome: buildHome, applyWorld: applyWorld, applyLang: applyLang, page: page, setupAI: setupAI, setupPass: setupPass, lobby: lobby };
})();

/* ================= interaction, boot, puzzles, replay, analysis ================= */
(function () {
  'use strict';
  var M = window.__GM, C = M.C, AI = M.AI, S = M.S, Net = M.Net, Board = M.Board;
  var $ = M.$, $$ = M.$$, el = M.el, toast = M.toast;
  var G = window.G;

  // ---------- board tap ----------
  function boardTap(ev) {
    if (!G.st || G.over) return;
    if (G.mode === 'replay') return;
    var t = ev.changedTouches ? ev.changedTouches[0] : ev;
    var sq = Board.squareFromPoint(t.clientX, t.clientY);
    if (sq < 0) return;
    var p = G.st.b[sq];
    var mine = p && C.colorOf(p) === G.st.turn;
    if (G.mode === 'ai' && G.st.turn !== G.human) return;
    if (G.mode === 'net' && G.st.turn !== G.netSeat) return;
    if (G.mode === 'puzzle' && G.st.turn !== G.human) return;
    if (Board.sel >= 0) {
      var mv = Board.legal.filter(function (m) { return m.to === sq; });
      if (mv.length) { window.__game.tryMove(Board.sel, sq); return; }
    }
    if (mine) {
      var ms = C.legalMoves(G.st).filter(function (m) { return m.from === sq; });
      Board.showSel(sq, ms);
      S.hover();
    } else {
      Board.clearSel();
    }
  }
  $('#board').addEventListener('click', boardTap);
  $('#board').addEventListener('touchstart', function (e) { e.preventDefault(); boardTap(e); }, { passive: false });

  // ---------- action bar ----------
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!b) return;
    var a = b.dataset.act;
    if (a === 'hint') doHint();
    else if (a === 'undo') doUndo();
    else if (a === 'draw') doDraw();
    else if (a === 'resign') doResign();
    else if (a === 'camera') cycleCamera();
    else if (a === 'menu') gameMenu();
    else if (a === 'flip') { Board.flip = !Board.flip; Board.layout(); Board.render(G.st); window.__game.updateHUD(); }
    else if (a === 'moves') $('#moveList').classList.toggle('on');
  });

  function doHint() {
    if (G.over || G.thinking) return;
    if (!M.settings.hints) { toast(M.isAR() ? 'التلميحات مقفولة' : 'Hints are off'); return; }
    toast(M.isAR() ? 'بندور على أحسن نقلة…' : 'Looking for the best move…');
    setTimeout(function () {
      var r = AI.think(G.st, { depth: 4, timeMs: 700, persona: AI.PERSONAS.grandmaster });
      if (r.move) {
        Board.clearSel();
        Board.showSel(r.move.from, [{ from: r.move.from, to: r.move.to, f: 'n' }]);
        toast(C.san(G.st, r.move));
        S.ui('win');
      }
    }, 60);
  }

  function doUndo() {
    if (G.mode === 'net') { Net.send({ t: 'takebackreq' }); toast(M.isAR() ? 'طلبنا تراجع' : 'Takeback requested'); return; }
    if (!G.moves.length) return;
    var back = (G.mode === 'ai' && G.moves.length >= 2) ? 2 : 1;
    if (G.mode === 'puzzle') back = 1;
    if (G.over) { G.over = false; }
    rebuild(G.moves.slice(0, G.moves.length - back));
    S.ui('back');
  }

  function rebuild(moves) {
    var st = C.newState(G.startFen);
    var sans = [];
    for (var i = 0; i < moves.length; i++) {
      var m = C.uciToMove(st, moves[i]);
      if (!m) break;
      sans.push(C.san(st, m));
      C.makeMove(st, m);
    }
    G.st = st; G.moves = moves.slice(0, sans.length); G.sans = sans;
    G.lastMove = moves.length ? { from: C.sqIndex(moves[moves.length - 1].slice(0, 2)), to: C.sqIndex(moves[moves.length - 1].slice(2, 4)) } : null;
    Board.lastMove = G.lastMove;
    G.keys = [C.posKey(st)];
    Board.clearSel();
    window.__game.paint();
  }

  function doDraw() {
    if (G.over) return;
    if (G.mode === 'net') { Net.send({ t: 'drawoffer' }); toast(M.isAR() ? 'عرضنا تعادل' : 'Draw offered'); return; }
    if (G.mode === 'ai') {
      var e = AI.quickEval(G.st);
      var mine = G.human === 'w' ? e : -e;
      if (mine < -120) { window.__game.endGame({ over: true, reason: 'draw', winner: null }); }
      else toast(M.isAR() ? 'الخصم رفض التعادل' : 'Opponent declined');
      return;
    }
    window.__game.endGame({ over: true, reason: 'draw', winner: null });
  }

  function doResign() {
    if (G.over) return;
    var box = M.overlay('<h3>' + (M.isAR() ? 'استسلام؟' : 'Resign?') + '</h3><p>' + (M.isAR() ? 'المباراة هتتحسب خسارة' : 'This counts as a loss') + '</p><div class="row" style="gap:8px;justify-content:center"><div class="btn sm" data-x="no">' + (M.isAR() ? 'لا' : 'No') + '</div><div class="btn sm danger" data-x="yes">' + (M.isAR() ? 'أيوه' : 'Yes') + '</div></div>');
    box.querySelectorAll('[data-x]').forEach(function (b) {
      b.addEventListener('click', function () {
        M.closeOverlay();
        if (b.dataset.x !== 'yes') return;
        if (G.mode === 'net') { Net.send({ t: 'resign' }); window.__game.endGame({ over: true, reason: 'resign', winner: C.opp(G.netSeat) }); }
        else window.__game.endGame({ over: true, reason: 'resign', winner: C.opp(G.human) });
      });
    });
  }

  function cycleCamera() {
    var order = ['broadcast', 'dramatic', 'top', 'tilt'];
    var i = order.indexOf(M.settings.camera);
    M.settings.camera = order[(i + 1) % order.length];
    M.DB.set('settings', M.settings);
    Board.setCamera(M.settings.camera);
    toast(M.isAR() ? 'كاميرا: ' + M.settings.camera : 'Camera: ' + M.settings.camera);
    S.ui();
  }

  function gameMenu() {
    var html = '<h3>' + M.T('menu') + '</h3><p class="small">' + (G.mode === 'net' ? (Net.role === 'host' ? 'Host' : 'Client') + ' · ' + (Net.ping ? Net.ping + 'ms' : '—') : '') + '</p>' +
      '<div class="row" style="gap:8px;flex-wrap:wrap;justify-content:center">' +
      '<div class="btn sm" data-m="moves">' + M.T('moves') + '</div>' +
      '<div class="btn sm" data-m="flip">' + (M.isAR() ? 'اقلب اللوحة' : 'Flip board') + '</div>' +
      '<div class="btn sm" data-m="cam">' + M.T('camera') + '</div>' +
      '<div class="btn sm" data-m="pgn">' + M.T('exportpgn') + '</div>' +
      '<div class="btn sm danger" data-m="exit">' + (M.isAR() ? 'خروج' : 'Leave') + '</div>' +
      '</div>';
    var box = M.overlay(html);
    box.querySelectorAll('[data-m]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.dataset.m;
        M.closeOverlay();
        if (a === 'moves') $('#moveList').classList.toggle('on');
        else if (a === 'flip') { Board.flip = !Board.flip; Board.layout(); Board.render(G.st); }
        else if (a === 'cam') cycleCamera();
        else if (a === 'pgn') exportPGN();
        else if (a === 'exit') window.__game.leaveGame();
      });
    });
  }

  // ---------- PGN ----------
  function pgnOf(rec) {
    var st = C.newState(rec.startFen || C.START_FEN);
    var body = '';
    var n = st.full;
    var line = [];
    for (var i = 0; i < rec.moves.length; i++) {
      var m = C.uciToMove(st, rec.moves[i]);
      if (!m) break;
      var sanStr = C.san(st, m);
      if (st.turn === 'w') line.push(n + '.');
      line.push(sanStr);
      if (st.turn === 'b') n++;
      C.makeMove(st, m);
    }
    body = line.join(' ');
    var res = rec.result ? (rec.result.winner === 'w' ? '1-0' : rec.result.winner === 'b' ? '0-1' : '1/2-1/2') : '*';
    var d = new Date(rec.ts || Date.now());
    return '[Event "Grandmaster Chronicles"]\n[Site "Local / Offline"]\n[Date "' + d.getFullYear() + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + ('0' + d.getDate()).slice(-2) + '"]\n' +
      '[White "' + ((rec.names && rec.names.w) || 'White') + '"]\n[Black "' + ((rec.names && rec.names.b) || 'Black') + '"]\n' +
      '[Result "' + res + '"]\n[World "' + (rec.world || M.settings.world) + '"]\n\n' + body + ' ' + res + '\n';
  }
  function exportPGN() {
    var rec = G.result ? { moves: G.moves, startFen: G.startFen, result: G.result, names: G.names, ts: Date.now(), world: M.settings.world } :
      { moves: G.moves, startFen: G.startFen, result: { winner: null }, names: G.names, ts: Date.now(), world: M.settings.world };
    var txt = pgnOf(rec);
    if (window.Android && Android.share) { Android.share('Grandmaster Chronicles PGN', txt); return; }
    try { if (navigator.share) { navigator.share({ title: 'Grandmaster Chronicles PGN', text: txt }); return; } } catch (e) {}
    try { if (navigator.clipboard) { navigator.clipboard.writeText(txt); toast(T('اتنسخ ✓','Copied ✓')); return; } } catch (e) {}
    var box = M.overlay('<h3>PGN</h3><p class="small" style="max-height:220px;overflow:auto;text-align:left;direction:ltr;white-space:pre-wrap">' + txt.replace(/</g, '&lt;') + '</p><div class="btn sm gold" data-c="1">Copy</div>');
    box.querySelector('[data-c]').addEventListener('click', function () {
      try {
        var ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); ta.remove(); toast('✓');
      } catch (e) { toast('—'); }
      M.closeOverlay();
    });
  }
  window.__exportPGN = function (res) { G.result = res; exportPGN(); };

  // ---------- puzzles ----------
  var PUZZLES = [
    { id: 1, fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', sol: ['a1a8'], t: ['مات في نقلة', 'Mate in 1'], tip: ['الرخ على الصف التامن', 'Rook to the eighth'] },
    { id: 2, fen: '6k1/5ppp/8/8/8/8/5PPP/Q5K1 w - - 0 1', sol: ['a1a8'], t: ['مات بالملكة', 'Queen mate'], tip: ['نفس فكرة الصف التامن', 'Same back-rank idea'] },
    { id: 3, fen: '2r3k1/5ppp/8/8/8/8/5PPP/2R3K1 w - - 0 1', sol: ['c1c8'], t: ['تبادل الرخ', 'Rook trade'], tip: ['خد الرخ', 'Take the rook'] },
    { id: 4, fen: '8/P6k/8/8/8/8/7K/8 w - - 0 1', sol: ['a7a8q'], t: ['ترقية بيدق', 'Promotion'], tip: ['رقّي البيدق', 'Promote the pawn'] },
    { id: 5, fen: '6k1/5p1p/6p1/8/8/8/5PPP/3Q2K1 w - - 0 1', sol: ['d1f3'], t: ['هجوم على الملك', 'King hunt'], tip: ['الملكة على f3', 'Queen to f3'] },
    { id: 6, fen: '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1', sol: ['e3d3'], t: ['نهاية بيدق', 'Pawn ending'], tip: ['الملك ياخد المعارضة', 'King takes the opposition'] }
  ];
  function puzzlesPage() {
    var body = window.__screens.page(M.T('puzzles'),
      '<div class="small" style="margin-bottom:10px">' + (M.isAR() ? 'اضغط على تمرين. الحل بنقلة واحدة أو نقتلين.' : 'Tap a puzzle. Solutions are 1-2 moves.') + '</div>' +
      PUZZLES.map(function (p, i) {
        return '<div class="card wide" data-pz="' + i + '" style="margin-bottom:8px"><div class="ico">' + M.ico('puzzle', 22) + '</div>' +
          '<div class="txt"><b>' + (M.isAR() ? p.t[0] : p.t[1]) + '</b><span>' + (M.isAR() ? p.tip[0] : p.tip[1]) + '</span></div></div>';
      }).join(''));
    body.querySelectorAll('[data-pz]').forEach(function (n) {
      n.addEventListener('click', function () {
        var p = PUZZLES[+n.dataset.pz];
        window.__game.startGame({ mode: 'puzzle', base: 0, human: 'w', fen: p.fen, puzzle: p });
      });
    });
  }

  function checkPuzzle(m) {
    var p = G.puzzle;
    if (!p) return;
    var played = C.moveToUCI(m);
    if (p.sol.length && played !== p.sol[0]) {
      toast(M.isAR() ? 'مش الحل الصح — جرّب تاني' : 'Not the solution — try again');
      setTimeout(function () { doUndo(); }, 500);
      return;
    }
    setTimeout(function () {
      var stat = C.status(G.st, [C.posKey(G.st)]);
      if (stat.over && stat.winner === 'w') { window.__game.endGame({ over: true, reason: 'checkmate', winner: 'w' }); }
      else if (p.sol.length <= 1) { toast(M.isAR() ? 'صح! ' : 'Correct! '); window.__game.endGame({ over: true, reason: 'checkmate', winner: 'w' }); }
      else toast(M.isAR() ? 'كمّل…' : 'Keep going…');
    }, 260);
  }

  // ---------- replay ----------
  // ---------- PGN import ----------
  function parsePGN(txt) {
    var fenM = txt.match(/\[FEN\s+"([^"]+)"/i);
    var fen = fenM ? fenM[1] : C.START_FEN;
    var nameW = (txt.match(/\[White\s+"([^"]*)"/i) || [])[1] || 'White';
    var nameB = (txt.match(/\[Black\s+"([^"]*)"/i) || [])[1] || 'Black';
    var body = txt.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ')
      .replace(/\d+\.(\.\.)?/g, ' ').replace(/\$\d+/g, ' ').replace(/[!?]+/g, '');
    var toks = body.split(/\s+/).filter(Boolean);
    var st = C.newState(fen), sans = [], ucis = [];
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i];
      if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)) break;
      var ms = C.legalMoves(st), found = null;
      for (var j = 0; j < ms.length; j++) {
        var san = C.san(st, ms[j]).replace(/[+#]/g, '');
        if (san === t.replace(/[+#]/g, '')) { found = ms[j]; break; }
      }
      if (!found) return { error: t, at: i };
      sans.push(C.san(st, found)); ucis.push(C.moveToUCI(found)); C.makeMove(st, found);
    }
    return { startFen: fen, moves: ucis, sans: sans, names: { w: nameW, b: nameB } };
  }

  function importPGN() {
    var html = '<h3>' + (M.isAR() ? 'استيراد PGN' : 'Import PGN') + '</h3>' +
      '<p class="small">' + (M.isAR() ? 'الصق نص PGN من أي مصدر' : 'Paste PGN text from any source') + '</p>' +
      '<textarea id="pgnIn" class="inp" style="width:100%;height:150px;direction:ltr;font-size:11px;letter-spacing:0" placeholder="[Event \"Casual\"] 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6"></textarea>' +
      '<div class="row" style="margin-top:8px;gap:8px"><div class="btn gold" id="pgnGo">' + (M.isAR() ? 'استيراد وإعادة' : 'Import & replay') + '</div></div>';
    var box = M.overlay(html);
    box.querySelector('#pgnGo').addEventListener('click', function () {
      var txt = box.querySelector('#pgnIn').value || '';
      var res = parsePGN(txt);
      if (res.error) { M.toast((M.isAR() ? 'نقلة غير مفهومة: ' : 'Unreadable move: ') + res.error); return; }
      if (!res.moves.length) { M.toast(M.isAR() ? 'ملف فاضي' : 'Empty PGN'); return; }
      var rec = { id: 'pgn' + Date.now(), ts: Date.now(), mode: 'replay', world: M.settings.world, moves: res.moves, sans: res.sans, startFen: res.startFen, result: { reason: 'import', winner: null }, names: res.names };
      var gs2 = M.DB.get('games', []); gs2.unshift(rec); if (gs2.length > 40) gs2 = gs2.slice(0, 40);
      M.DB.set('games', gs2); M.games = gs2;
      M.closeOverlay();
      replayGame(rec);
    });
  }
  window.__importPGN = importPGN;

  function replayPage() {
    var gs = M.DB.get('games', []);
    var head = '<div class="row" style="gap:8px;margin-bottom:10px"><div class="btn sm gold" id="pgnOpen">' +
      (M.isAR() ? 'استيراد PGN' : 'Import PGN') + '</div></div>';
    if (!gs.length) {
      window.__screens.page(M.T('replay'), head + '<div class="small">' + (M.isAR() ? 'مفيش مباريات محفوظة لسه.' : 'No saved games yet.') + '</div>');
      var b0 = document.querySelector('#pgnOpen');
      if (b0) b0.addEventListener('click', importPGN);
      return;
    }
    var body = window.__screens.page(M.T('replay'), head + gs.map(function (g, i) {
      var d = new Date(g.ts);
      var r = g.result ? (g.result.winner === 'w' ? '1-0' : g.result.winner === 'b' ? '0-1' : '½-½') : '*';
      return '<div class="card wide" data-g="' + i + '" style="margin-bottom:8px"><div class="ico">' + M.ico('film', 22) + '</div>' +
        '<div class="txt"><b>' + (g.names ? (g.names.w + ' — ' + g.names.b) : 'Game') + ' · ' + r + '</b>' +
        '<span>' + d.toLocaleDateString() + ' · ' + (g.sans ? g.sans.length : 0) + ' moves · ' + (M.WORLDS[g.world] ? M.worldName(g.world) : '') + '</span></div></div>';
    }).join(''));
    body.querySelectorAll('[data-g]').forEach(function (n) {
      n.addEventListener('click', function () { replayGame(gs[+n.dataset.g]); });
    });
    var po = document.querySelector('#pgnOpen');
    if (po) po.addEventListener('click', importPGN);
  }

  function replayGame(rec) {
    M.screen('game');
    G.mode = 'replay';
    G.startFen = rec.startFen || C.START_FEN;
    G.st = C.newState(G.startFen);
    G.moves = []; G.sans = [];
    G.over = false; G.base = 0; G.thinking = false;
    G.human = 'w';
    G.names = rec.names || { w: 'White', b: 'Black' };
    G.persona = null;
    Board.flip = false; Board.build(); Board.layout(); Board.clearSel();
    window.__game.paint();
    $('#actionBar').innerHTML =
      '<div class="abtn" data-rp="first"><i>⏮</i></div>' +
      '<div class="abtn" data-rp="prev"><i>◀</i></div>' +
      '<div class="abtn" data-rp="next"><i>▶</i></div>' +
      '<div class="abtn" data-rp="last"><i>⏭</i></div>' +
      '<div class="abtn" data-rp="exit"><i>✕</i></div>';
    var ptr = 0;
    function show(n) {
      ptr = Math.max(0, Math.min(rec.moves.length, n));
      rebuild(rec.moves.slice(0, ptr));
      G.mode = 'replay';
      $('#moveList').classList.add('on');
      window.__game.paint();
      $('#actionBar').innerHTML =
        '<div class="abtn" data-rp="first"><i>⏮</i></div>' +
        '<div class="abtn" data-rp="prev"><i>◀</i></div>' +
        '<div class="abtn" data-rp="next"><i>▶</i></div>' +
        '<div class="abtn" data-rp="last"><i>⏭</i></div>' +
        '<div class="abtn" data-rp="exit"><i>✕</i></div>';
    }
    document.addEventListener('click', function rpHandler(e) {
      var b = e.target.closest ? e.target.closest('[data-rp]') : null;
      if (!b) return;
      var a = b.dataset.rp;
      if (a === 'exit') { document.removeEventListener('click', rpHandler); window.__game.leaveGame(); return; }
      if (a === 'first') show(0);
      if (a === 'prev') show(ptr - 1);
      if (a === 'next') show(ptr + 1);
      if (a === 'last') show(rec.moves.length);
      S.ui();
    });
    show(0);
  }

  // ---------- analysis ----------
  window.__reviewGame = function (res) {
    var body = window.__screens.page(M.T('analysis'), '<div class="small" id="anProg">' + (M.isAR() ? 'بنحلل النقلات…' : 'Analyzing moves…') + '</div><div class="anlist" id="anList"></div>');
    var st = C.newState(G.startFen);
    var moves = (res && res.moves) || G.moves.slice();
    var rows = [];
    var i = 0;
    var counts = { brilliant: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
    function step() {
      if (i >= moves.length) {
        var total = moves.length || 1;
        var acc = Math.round(100 * (counts.best + counts.brilliant + counts.excellent + counts.good * 0.8 + counts.inaccuracy * 0.5) / total);
        $('#anProg').innerHTML = (M.isAR() ? 'دقة اللعب: ' : 'Accuracy: ') + '<b class="gold">' + acc + '%</b>' +
          '<div class="row wrap" style="gap:6px;margin-top:8px">' + Object.keys(counts).map(function (k) {
            return '<span class="pill"><span class="badge b-' + k + '" style="width:8px;height:8px;border-radius:2px;display:inline-block"></span>' + counts[k] + ' ' + k + '</span>';
          }).join('') + '</div>';
        return;
      }
      var m = C.uciToMove(st, moves[i]);
      if (!m) { i = moves.length; step(); return; }
      var sanStr = C.san(st, m);
      var best = AI.think(st, { depth: 3, timeMs: 90, book: false });
      var mover = st.turn;
      var u = C.makeMove(st, m);
      var reply = AI.think(st, { depth: 3, timeMs: 90, book: false });
      var playedScore = -(reply.score || 0);
      var loss = Math.max(0, (best.score || 0) - playedScore);
      var isBest = best.move && C.moveToUCI(best.move) === moves[i];
      var sacrifice = !u.cap && playedScore > 150;
      var cls = AI.classify(loss, isBest, sacrifice);
      if (counts[cls] == null) cls = 'good';
      counts[cls]++;
      C.unmakeMove(st, u);
      rows.push({ n: i + 1, san: sanStr, cls: cls, loss: Math.round(loss), best: best.move ? C.moveToUCI(best.move) : '' });
      var list = $('#anList');
      list.innerHTML = rows.map(function (r) {
        return '<div class="anrow"><span class="badge b-' + r.cls + '"></span><b style="width:34px">' + Math.ceil(r.n / 2) + (r.n % 2 ? '.' : '…') + '</b>' +
          '<span style="width:64px;direction:ltr">' + r.san + '</span><span class="small" style="flex:1">' + r.cls + (r.loss > 40 ? ' (−' + r.loss + ')' : '') + '</span></div>';
      }).join('');
      C.makeMove(st, m);
      i++;
      setTimeout(step, 8);
    }
    step();
  };

  window.__pages = { puzzlesPage: puzzlesPage, replayPage: replayPage };

  // ---------- boot ----------
  function boot() {
    document.body.insertAdjacentHTML('beforeend', window.__spriteHTML || '');
    window.__screens.applyLang();
    window.__screens.applyWorld();
    window.__screens.buildHome();
    S.setVols(M.settings.vol);
    S.mute(!M.settings.sound);
    Board.build(); Board.layout();
    Board.setCamera(M.settings.camera);
    if (window.ResizeObserver) {
      try {
        var stEl = $('#stage');
        if (stEl) new ResizeObserver(function () { Board.size(); }).observe(stEl);
        var gEl = $('#game');
        if (gEl) new ResizeObserver(function () { Board.size(); }).observe(gEl);
      } catch (e) {}
    }
    // back buttons
    $$('[data-back]').forEach(function (b) {
      b.addEventListener('click', function () { S.ui('back'); window.__goHome(); });
    });
    setTimeout(function () { M.screen('home'); if (window.__gmReady) { try { window.__gmReady(); } catch (e) {} } }, 1900);
    // unlock audio on first touch
    document.addEventListener('touchstart', function once() {
      S.resume();
      if (M.settings.sound) { S.ambience(M.settings.world); }
      document.removeEventListener('touchstart', once);
    }, { passive: true });
    document.addEventListener('click', function once2() {
      S.resume();
      document.removeEventListener('click', once2);
    });
  }
  window.addEventListener('resize', function () { Board.size(); });
  window.addEventListener('orientationchange', function () { setTimeout(function () { Board.size(); }, 250); });
  window.__androidBack = function () {
    var o = $('#overlay');
    if (o.classList.contains('on')) { M.closeOverlay(); return; }
    if ($('#game').classList.contains('on')) { gameMenu(); return; }
    window.__goHome();
  };
  boot();
})();

/* ================= atmosphere particles ================= */
(function () {
  'use strict';
  var M = window.__GM;
  var cv = document.getElementById('fx'), ctx = cv.getContext('2d');
  var parts = [], world = 'royal', raf = null, w = 0, h = 0;
  var CFG = {
    royal: { n: 26, color: '232,194,116', size: 1.6, speed: 0.22, drift: 0.3, alpha: 0.5, mode: 'dust' },
    egypt: { n: 30, color: '240,201,106', size: 1.8, speed: 0.16, drift: 0.5, alpha: 0.45, mode: 'dust' },
    cyber: { n: 40, color: '57,230,255', size: 1.3, speed: 1.9, drift: 0.1, alpha: 0.55, mode: 'rain' },
    forest: { n: 28, color: '159,217,138', size: 2.0, speed: 0.2, drift: 0.7, alpha: 0.45, mode: 'dust' },
    obsidian: { n: 34, color: '255,90,95', size: 1.7, speed: -0.45, drift: 0.35, alpha: 0.5, mode: 'ember' },
    studio: { n: 12, color: '255,255,255', size: 1.2, speed: 0.1, drift: 0.2, alpha: 0.22, mode: 'dust' }
  };
  function resize() {
    var r = cv.parentNode.getBoundingClientRect();
    w = cv.width = Math.max(1, Math.floor(r.width));
    h = cv.height = Math.max(1, Math.floor(r.height));
  }
  function spawn(c) {
    return {
      x: Math.random() * w, y: Math.random() * h,
      r: c.size * (0.6 + Math.random() * 0.9),
      vy: c.speed * (0.6 + Math.random() * 0.9),
      vx: (Math.random() - 0.5) * c.drift,
      a: c.alpha * (0.5 + Math.random() * 0.8),
      ph: Math.random() * 6.28
    };
  }
  // one small sprite per colour, drawn with drawImage: no per-particle gradients
  var sprites = {};
  function sprite(color) {
    if (sprites[color]) return sprites[color];
    var c = document.createElement('canvas');
    c.width = c.height = 64;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(' + color + ',1)');
    gr.addColorStop(0.45, 'rgba(' + color + ',0.55)');
    gr.addColorStop(1, 'rgba(' + color + ',0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(32, 32, 32, 0, 6.284); g.fill();
    sprites[color] = c;
    return c;
  }
  var lastTick = 0, lastClock = 0;
  function level() {
    try { if (M.Board && M.Board.gfx) return M.Board.gfx(); } catch (e) {}
    return 'high';
  }
  function tick(t) {
    raf = requestAnimationFrame(tick);
    var now = t || performance.now();
    if (now - lastTick < 32) return;          // 30 fps ceiling for ambience
    lastTick = now;
    var c = CFG[world] || CFG.royal;
    var sp = sprite(c.color);
    var drift = Math.sin((lastClock = now) / 2600) * 0.12;
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      p.x += p.vx + drift;
      p.y += p.vy;
      if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; }
      if (p.y > h + 10) { p.y = -10; p.x = Math.random() * w; }
      if (p.x < -10) p.x = w + 10;
      if (p.x > w + 10) p.x = -10;
      var r = p.r * 4;
      ctx.globalAlpha = p.a;
      ctx.drawImage(sp, p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }
  function start(worldId) {
    world = worldId || 'royal';
    var lv = level();
    if (lv === 'low') { parts = []; if (raf) { cancelAnimationFrame(raf); raf = null; } var k = document.getElementById('fx'); if (k) k.style.display = 'none'; return; }
    var kx = document.getElementById('fx'); if (kx) kx.style.display = '';
    resize();
    var c = CFG[world] || CFG.royal;
    var n = lv === 'medium' ? Math.round(c.n * 0.6) : c.n;
    parts = [];
    for (var i = 0; i < n; i++) parts.push(spawn(c));
    if (!raf) { lastTick = 0; tick(); }
  }
  window.addEventListener('resize', resize);
  M.atmos = { start: start, stop: function () { if (raf) { cancelAnimationFrame(raf); raf = null; } } };
})();
