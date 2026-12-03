/* Grandmaster Chronicles - tournaments + offline QR invites */
(function () {
  'use strict';
  var M = window.__GM;
  if (!M) return;
  var $ = M.$, el = M.el, C = M.C;

  // ================= tournament =================
  var KEY = 'tournament';
  var TR = null;

  function load() {
    try {
      var t = M.DB.get(KEY, null);
      if (t && t.players && t.players.length && t.rounds && t.rounds.length) {
        TR = t;
        // a match cut short by leaving the app is replayed, never awarded
        if (TR.active) TR.active = null;
      }
    } catch (e) {}
  }
  load();

  function personas() {
    var out = [];
    var P = M.AI.PERSONAS || {};
    Object.keys(P).forEach(function (k) { out.push({ id: k, name: P[k].name, level: 4, persona: P[k] }); });
    return out;
  }

  function save() { try { M.DB.set(KEY, TR); } catch (e) {} }

  function startTournament(size) {
    var pool = personas();
    var players = [{ id: 'you', name: M.profile.name || 'Dr Mohamed Hamada', human: true, level: 5 }];
    var lv = [3, 4, 5, 4, 6, 3, 5, 4];
    for (var i = 0; i < size - 1; i++) {
      var p = pool[i % pool.length];
      players.push({ id: 'ai' + i, name: p.name, human: false, level: lv[i % lv.length], persona: p.persona });
    }
    // shuffle AI seats so the human is not always first
    for (var j = players.length - 1; j > 1; j--) {
      var k = 1 + Math.floor(Math.random() * j);
      var tmp = players[j]; players[j] = players[k]; players[k] = tmp;
    }
    TR = { size: size, players: players, round: 0, rounds: [], champion: null, active: null, startedAt: Date.now() };
    TR.rounds.push(pairRound(players.map(function (_, ix) { return ix; })));
    save();
    render();
  }

  function pairRound(seats) {
    var ms = [];
    for (var i = 0; i < seats.length; i += 2) ms.push({ a: seats[i], b: seats[i + 1], winner: null, note: '' });
    return ms;
  }

  function nextMatch() {
    if (!TR || TR.champion != null) return null;
    // self-heal: if a cup game finished but the hook missed it, record it now
    if (TR.active && window.G && window.G.over && window.G.result) {
      try { onGameEnd(window.G.result); } catch (e) {}
      if (!TR || TR.champion != null) return null;
    }
    var r = TR.rounds[TR.round];
    for (var i = 0; i < r.length; i++) if (r[i].winner == null) return { m: r[i], i: i };
    return null;
  }

  function simulate(m) {
    var A = TR.players[m.a], B = TR.players[m.b];
    var pa = (A.level || 4) / ((A.level || 4) + (B.level || 4));
    var w = Math.random() < pa ? m.a : m.b;
    m.winner = w;
    m.note = 'AI · AI';
    return w;
  }

  function advance() {
    var r = TR.rounds[TR.round];
    var done = r.every(function (m) { return m.winner != null; });
    if (!done) return;
    var winners = r.map(function (m) { return m.winner; });
    if (winners.length === 1) {
      TR.champion = winners[0];
      save();
      render();
      return;
    }
    TR.round++;
    TR.rounds.push(pairRound(winners));
    save();
    render();
  }

  function playHumanMatch(m) {
    var A = TR.players[m.a], B = TR.players[m.b];
    var me = A.human ? A : B;
    var foe = A.human ? B : A;
    TR.active = { round: TR.round, a: m.a, b: m.b };
    save();
    window.__game.startGame({
      mode: 'ai', persona: foe.persona, level: foe.level, base: 600000, inc: 0,
      human: 'w', world: M.settings.world, variant: TR.variant || 'standard'
    });
    M.toast((M.isAR() ? 'دورك في البطولة ضد ' : 'Your match vs ') + foe.name);
  }

  function onGameEnd(stat) {
    if (!TR || !TR.active) return;
    var round = TR.rounds[TR.active.round];
    var match = null;
    for (var i = 0; i < round.length; i++) {
      if (round[i].a === TR.active.a && round[i].b === TR.active.b) { match = round[i]; break; }
    }
    TR.active = null;
    if (!match) { save(); return; }
    var A = TR.players[match.a], B = TR.players[match.b];
    var humanSeat = A.human ? 'w' : (B.human ? 'b' : null);
    var winnerSeat = stat && stat.winner;
    var winnerIdx;
    if (!winnerSeat) {
      // knockout needs a winner: higher level (the human is seeded 5) advances
      winnerIdx = A.human ? match.a : (B.human ? match.b : match.a);
      match.note = M.isAR() ? 'تعادل — التأهل بالأفضلية' : 'draw — higher seed advances';
    } else if (winnerSeat === humanSeat) {
      winnerIdx = A.human ? match.a : match.b;
      match.note = M.isAR() ? 'فوز' : 'win';
    } else {
      winnerIdx = A.human ? match.b : match.a;
      match.note = M.isAR() ? 'خسارة' : 'loss';
    }
    match.winner = winnerIdx;
    save();
    advance();
    window.__tzReturn = true;
  }

  // ---------- rendering ----------
  function nameOf(ix) { var p = TR.players[ix]; return p ? p.name : '—'; }

  function render() {
    var body = window.__screens && window.__screens.page ? window.__screens.page((M.isAR() ? 'البطولة' : 'Tournament')) : null;
    if (!body) return;
    if (!TR) {
      body.innerHTML = '<div class="glass" style="padding:16px">' +
        '<div class="small" style="margin-bottom:10px">' + (M.isAR() ? 'بطولة خروج المغلوب. تلعب ماتشاتك، والباقي بيتحسب.' : 'Single elimination. You play your matches, the rest are simulated.') + '</div>' +
        '<div class="row" style="gap:8px"><div class="btn gold" data-tz="4">' + (M.isAR() ? 'بطولة ٤ لاعبين' : '4-player cup') + '</div>' +
        '<div class="btn" data-tzact="new8">' + (M.isAR() ? 'بطولة ٨ لاعبين' : '8-player cup') + '</div></div></div>';
      body.querySelectorAll('[data-tz]').forEach(function (n) {
        n.addEventListener('click', function () { startTournament(+n.dataset.tz); });
      });
      return;
    }
    var html = '';
    if (TR.champion != null) {
      html += '<div class="glass" style="padding:16px;margin-bottom:10px;text-align:center">' +
        '<div style="font-size:34px">♛</div><h3 style="margin:4px 0">' + nameOf(TR.champion) + '</h3>' +
        '<div class="small">' + (M.isAR() ? 'بطل البطولة' : 'Cup winner') + '</div>' +
        '<div class="small" style="opacity:.55;margin-top:4px">شطرنج الدوك · Dr Mohamed Hamada</div></div>';
    }
    TR.rounds.forEach(function (round, ri) {
      html += '<div class="small" style="margin:10px 0 4px;opacity:.7">' +
        (M.isAR() ? 'دور ' : 'Round ') + (ri + 1) + (ri === TR.rounds.length - 1 && TR.champion == null ? ' · ' + (M.isAR() ? 'الحالي' : 'current') : '') + '</div>';
      round.forEach(function (m, mi) {
        var aWin = m.winner === m.a, bWin = m.winner === m.b;
        html += '<div class="card wide" style="margin-bottom:6px;opacity:' + (ri === TR.round ? 1 : 0.62) + '">' +
          '<div class="txt"><b style="' + (aWin ? 'color:var(--accent)' : '') + '">' + nameOf(m.a) + '</b>' +
          '<span style="' + (bWin ? 'color:var(--accent)' : '') + '">' + nameOf(m.b) + '</span>' +
          (m.note ? '<span class="tiny">' + m.note + '</span>' : '') + '</div></div>';
      });
    });
    if (TR.champion == null) {
      var nm = nextMatch();
      if (nm) {
        var A = TR.players[nm.m.a], B = TR.players[nm.m.b];
        var human = A.human || B.human;
        html += '<div class="small" style="margin-top:10px;opacity:.75;direction:ltr;text-align:center">' + nameOf(nm.m.a) + '  —  ' + nameOf(nm.m.b) + '</div>';
        html += '<div class="row" style="gap:8px;margin-top:6px">' +
          '<div class="btn gold" data-tzact="play" id="tzNext" style="flex:1">' +
          (human ? (M.isAR() ? 'العب الماتش' : 'Play your match') : (M.isAR() ? 'كمّل الدور (محاكاة)' : 'Advance round (simulate)')) +
          '</div></div>';
      } else {
        html += '<div class="row" style="margin-top:10px"><div class="btn gold" id="tzAdv" data-tzact="adv" style="flex:1">' + (M.isAR() ? 'الدور التالي' : 'Next round') + '</div></div>';
      }
    } else {
      html += '<div class="row" style="margin-top:10px"><div class="btn gold" id="tzNew" style="flex:1">' + (M.isAR() ? 'بطولة جديدة' : 'New cup') + '</div></div>';
    }
    body.innerHTML = html;
  }

  // delegated clicks: survives re-renders
  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-tzact]') : null;
    if (!t) return;
    var act = t.dataset.tzact;
    if (act === 'new4') { startTournament(4); return; }
    if (act === 'new8') { startTournament(8); return; }
    if (act === 'play') {
      var nm2 = nextMatch();
      if (!nm2) return;
      var A2 = TR.players[nm2.m.a], B2 = TR.players[nm2.m.b];
      if (A2.human || B2.human) playHumanMatch(nm2.m);
      else { simulate(nm2.m); save(); advance(); }
      return;
    }
    if (act === 'adv') { advance(); return; }
    if (act === 'reset') { TR = null; save(); render(); return; }
  });

  // ---------- hook into the app ----------
  var origEnd = window.__game && window.__game.endGame;
  if (origEnd) {
    window.__game.endGame = function (stat) {
      var r = origEnd.apply(this, arguments);
      try { onGameEnd(stat); } catch (e) { console.error('TZ end: ' + e.message); }
      return r;
    };
  }

  // when the player closes the result banner after a cup match, go back to the bracket
  if (!window.__tzCloseWrapped) {
    var oc = M.closeOverlay;
    M.closeOverlay = function () {
      var r = oc.apply(M, arguments);
      if (window.__tzReturn) {
        window.__tzReturn = false;
        setTimeout(function () { try { render(); } catch (e) {} }, 220);
      }
      return r;
    };
    window.__tzCloseWrapped = true;
  }

  // watch screen switches (app.js uses its own internal screen(), so observe the DOM)
  function watch() {
    var home = document.getElementById('home');
    var lobby = document.getElementById('lobbyBody');
    if (home) new MutationObserver(function () { if (home.classList.contains('on')) injectHomeCard(); })
      .observe(home, { attributes: true, attributeFilter: ['class'] });
    if (lobby) new MutationObserver(function () { injectLobbyQR(); }).observe(lobby, { childList: true });
    injectHomeCard();
    injectLobbyQR();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else setTimeout(watch, 400);

  function injectHomeCard() {
    var g = $('#homeGrid');
    if (!g || g.querySelector('[data-go="cup"]')) return;
    var card = el('div', 'card', '<div class="ico">♛</div>' +
      '<div class="txt"><b>' + (M.isAR() ? 'البطولة' : 'Tournament') + '</b><span>' +
      (M.isAR() ? 'خروج المغلوب · كأس الجهاز' : 'Knockout cup on this device') + '</span></div>');
    card.dataset.go = 'cup';
    card.addEventListener('click', function () { openCup(); });
    g.appendChild(card);
  }

  function openCup() {
    var pages = window.__screens;
    if (!pages || !pages.page) { M.toast('pages unavailable'); return; }
    render();
  }

  // ================= QR invite =================
  function qrTag(text, cell) {
    try {
      var q = window.qrcode(0, 'M');
      q.addData(text);
      q.make();
      return q.createSvgTag({ cellSize: cell || 4, margin: 8, scalable: true });
    } catch (e) { return ''; }
  }

  function invitePayload() {
    var ip = (window.Net && window.Net.localIp && window.Net.localIp()) || '0.0.0.0';
    var room = (window.Net && window.Net.room) || '';
    return 'GMCHESS|' + ip + '|8989|' + room;
  }

  function injectLobbyQR() {
    var body = $('#lobbyBody');
    if (!body || body.querySelector('#qrPanel')) return;
    var panel = el('div', 'glass', '<div class="small" id="qrHint" style="margin:0 0 8px;line-height:1.65;word-break:normal;overflow-wrap:anywhere">' +
      (M.isAR() ? 'كود الدعوة — امسحه بكاميرا الجهاز التاني' : 'Invite code — scan with the other phone') + '</div>' +
      '<div id="qrBox" style="display:flex;justify-content:center;background:#fff;border-radius:10px;padding:8px;margin:0 0 8px"></div>' +
      '<div class="small" id="qrText" style="direction:ltr;text-align:center;opacity:.7;font-size:10px;word-break:break-all;overflow-wrap:anywhere"></div>' +
      '<div class="row wrap" style="gap:8px;margin-top:10px">' +
      '<div class="btn sm" id="qrRefresh" style="flex:1 1 40%;min-width:0">' + (M.isAR() ? 'تحديث الكود' : 'Refresh') + '</div>' +
      '<div class="btn sm" id="qrScan" style="flex:1 1 40%;min-width:0">' + (M.isAR() ? 'امسح كود' : 'Scan a code') + '</div></div>');
    panel.id = 'qrPanel';
    panel.style.cssText = 'padding:14px;margin-bottom:10px;max-width:100%;box-sizing:border-box;overflow:hidden';
    body.insertBefore(panel, body.firstChild);
    refreshQR();
    panel.querySelector('#qrRefresh').addEventListener('click', refreshQR);
    panel.querySelector('#qrScan').addEventListener('click', openScanner);
  }

  function refreshQR() {
    var box = $('#qrBox'), txt = $('#qrText');
    if (!box) return;
    var payload = invitePayload();
    box.innerHTML = qrTag(payload, 4);
    var svg = box.querySelector('svg');
    if (svg) {
      svg.style.display = 'block';
      svg.style.width = '100%';
      svg.style.maxWidth = '210px';
      svg.style.height = 'auto';
    }
    if (txt) txt.textContent = payload;
  }

  function openScanner() {
    var html = '<h3>' + (M.isAR() ? 'امسح كود الدعوة' : 'Scan invite code') + '</h3>' +
      '<div style="position:relative;background:#000;border-radius:12px;overflow:hidden"><video id="qrVideo" playsinline style="width:100%;display:block"></video></div>' +
      '<div class="small" id="qrMsg" style="margin-top:8px;opacity:.7">' + (M.isAR() ? 'وجّه الكاميرا ناحية الكود' : 'Point the camera at the code') + '</div>';
    var box = M.overlay(html);
    var video = box.querySelector('#qrVideo');
    var msg = box.querySelector('#qrMsg');
    var stream = null, raf = 0, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    function stop() {
      if (raf) cancelAnimationFrame(raf);
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    }
    if (!window.__qrCloseWrapped) {
      var origClose = M.closeOverlay;
      M.closeOverlay = function () {
        if (window.__qrStop) { try { window.__qrStop(); } catch (e) {} window.__qrStop = null; }
        return origClose.apply(M, arguments);
      };
      window.__qrCloseWrapped = true;
    }
    window.__qrStop = stop;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      msg.textContent = M.isAR() ? 'الكاميرا مش متاحة على الجهاز ده' : 'Camera not available on this device';
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(function (s) {
      stream = s; video.srcObject = s; video.play();
      tick();
    }).catch(function () {
      msg.textContent = M.isAR() ? 'محتاج إذن الكاميرا' : 'Camera permission needed';
    });
    function tick() {
      raf = requestAnimationFrame(tick);
      if (!window.jsQR || video.readyState !== 4) return;
      canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0);
      var img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      var code = window.jsQR(img.data, img.width, img.height);
      if (code && code.data) {
        var parts = String(code.data).split('|');
        if (parts[0] === 'GMCHESS' && parts[1]) {
          stop();
          M.closeOverlay();
          var ipEl = $('#joinIp');
          if (ipEl) ipEl.value = parts[1];
          M.toast((M.isAR() ? 'اتصل بـ ' : 'Joining ') + parts[1]);
          if (window.Net) window.Net.join(parts[1], +(parts[2] || 8989), '', M.profile.name || 'Player');
        } else {
          msg.textContent = M.isAR() ? 'الكود مش بتاع اللعبة' : 'Not a game code';
        }
      }
    }
  }

  window.__tourney = {
    start: startTournament, state: function () { return TR; }, next: nextMatch,
    simulateNext: function () { var n = nextMatch(); if (n) { simulate(n.m); save(); advance(); } },
    open: openCup, qr: invitePayload
  };
})();
