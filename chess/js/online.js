/* Grandmaster Chronicles - online play between two phones anywhere.
   Transport: MQTT over WebSocket on free public brokers (no account, no server of our own).
   The game itself keeps the LAN protocol: the host is authoritative, the client asks for state. */
(function () {
  'use strict';
  var M = window.__GM;
  if (!M || !window.Net) return;
  var $ = M.$, el = M.el, Net = window.Net;

  var BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://test.mosquitto.org:8081/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];
  var O = {
    role: null, code: '', cli: null, broker: -1, connected: false, peer: false,
    started: false, lastErr: '', tries: 0, log: [],
    txBytes: 0, txMsgs: 0, rxBytes: 0, rxMsgs: 0, lastPong: 0, lag: 0, reconnects: 0
  };

  function note(s) { O.log.push(s); if (O.log.length > 30) O.log.shift(); }
  function tH(code) { return 'gmchess/v2/' + code + '/h'; }
  function tC(code) { return 'gmchess/v2/' + code + '/c'; }
  function rid(n) {
    var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    for (var i = 0; i < n; i++) s += a[Math.floor(Math.random() * a.length)];
    return s;
  }

  // ---------- transport ----------
  function stop() {
    if (O.cli) { try { O.cli.end(true); } catch (e) {} }
    O.cli = null; O.connected = false; O.peer = false; O.everConnected = false;
  }

  function connect(bi, onReady) {
    stop();
    if (!window.mqtt) { O.lastErr = 'mqtt missing'; render(); return; }
    O.broker = bi; O.tries = 0;
    var url = BROKERS[bi];
    var cli = window.mqtt.connect(url, {
      clientId: 'gm_' + rid(10),
      clean: true, keepalive: 30, reconnectPeriod: 3000, connectTimeout: 9000, protocolVersion: 4
    });
    O.cli = cli;
    cli.on('connect', function () {
      var again = O.everConnected;
      O.everConnected = true;
      O.connected = true; O.lastErr = '';
      cli.subscribe(O.role === 'host' ? tC(O.code) : tH(O.code), { qos: 0 });
      note('connected ' + url);
      if (again) {
        // came back after a drop: re-announce and pull the current position
        O.reconnects++;
        if (O.role === 'client') {
          publish({ t: '_hello', role: 'client', name: M.profile.name });
          publish({ t: 'hello', name: M.profile.name || 'Player', pass: '', role: 'player', v: 1 });
          publish({ t: 'sync' });
        } else {
          publish({ t: '_hello', role: 'host', name: M.profile.name });
          setTimeout(function () { Net.emit('other', { t: 'sync' }); }, 200);
        }
        if (M.toast) M.toast(M.isAR() ? 'رجعنا للاتصال ✓' : 'Reconnected ✓');
      } else if (onReady) onReady();
      refresh();
    });
    cli.on('message', function (topic, payload) {
      var m = null;
      O.rxMsgs++; O.rxBytes += payload.length;
      try { m = JSON.parse(payload.toString()); } catch (e) { return; }
      if (!m || !m.t) return;
      if (m.t === '_hello') { O.peer = true; refresh(); return; }
      if (m.t === '_bye') { O.peer = false; refresh(); return; }
      route(m);
    });
    cli.on('error', function (e) { O.lastErr = (e && e.message) || 'error'; note('err ' + O.lastErr); });
    cli.on('close', function () { O.connected = false; refresh(); });
    // if this broker does not come up, move to the next one
    setTimeout(function () {
      if (!O.connected) {
        O.tries++;
        if (O.tries <= BROKERS.length) connect((bi + 1) % BROKERS.length, onReady);
        else { O.lastErr = M.isAR() ? 'مش قادرين نوصل للسيرفر' : 'cannot reach the relay'; refresh(); }
      }
    }, 9500);
  }

  var KNOWN = { pong: 1, hello: 1, welcome: 1, denied: 1, state: 1, move: 1, chat: 1, clock: 1, drawoffer: 1, drawaccept: 1, resign: 1, takeback: 1, takebackreq: 1, rematch: 1, illegal: 1, bye: 1 };
  function route(m) {
    if (m.t === 'ping') { if (O.role === 'host') publish({ t: 'pong', ts: m.ts }); return; }
    if (m.t === 'pong') { O.lastPong = Date.now(); O.lag = O.lastPong - (m.ts || O.lastPong); return; }
    if (m.t === 'hello' || m.t === 'welcome') O.peer = true;
    if (m.t === 'bye') O.peer = false;
    if (KNOWN[m.t]) Net.emit(m.t, m);
    else Net.emit('other', m);
    refresh();
  }

  function publish(obj) {
    if (!O.cli || !O.connected) return;
    var topic = O.role === 'host' ? tH(O.code) : tC(O.code);
    var body = JSON.stringify(obj);
    O.txMsgs++; O.txBytes += body.length;
    try { O.cli.publish(topic, body, { qos: 0, retain: false }); } catch (e) {}
  }

  // every outbound game message goes through the relay while an online room is open
  var origSend = Net.send;
  Net.send = function (obj) {
    if (!O.role) return origSend.apply(Net, arguments);
    publish(obj);
  };

  // ---------- rooms ----------
  function hostRoom() {
    O.role = 'host'; O.code = rid(8); O.started = false; O.peer = false;
    Net.role = 'host'; Net.seat = 'w'; Net.room = O.code; Net.pass = '';
    Net.connected = true; Net.joined = true;
    connect(0, function () { publish({ t: '_hello', role: 'host', name: M.profile.name }); });
    render();
  }

  function joinRoom(code) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (code.length < 6) { M.toast(M.isAR() ? 'الكود قصير' : 'Code too short'); return; }
    O.role = 'client'; O.code = code; O.started = false; O.peer = false;
    Net.role = 'client'; Net.seat = null; Net.room = code; Net.pass = '';
    connect(0, function () {
      publish({ t: '_hello', role: 'client', name: M.profile.name });
      Net.connected = true;
      Net.send({ t: 'hello', name: M.profile.name || 'Player', pass: '', role: 'player', v: 1 });
      startClientGame();
    });
    render();
  }

  function startHostGame() {
    if (O.role !== 'host' || !O.connected) return;
    O.started = true;
    window.__game.startGame({ mode: 'net', base: 600000, inc: 0 });
    setTimeout(function () { Net.emit('other', { t: 'sync' }); }, 400);   // push the position out
  }

  function startClientGame() {
    if (O.role !== 'client') return;
    O.started = true;
    window.__game.startGame({ mode: 'net', base: 600000, inc: 0 });     // this also asks the host for state
  }

  function leave() {
    if (O.cli && O.connected) publish({ t: '_bye' });
    stop();
    O.role = null; O.code = ''; O.started = false;
    Net.role = null; Net.connected = false; Net.joined = false;
  }

  // ---------- UI ----------
  function statusText() {
    if (!O.role) return M.isAR() ? 'مفيش غرفة' : 'No room';
    if (!O.connected) return O.lastErr ? (M.isAR() ? 'بنحاول نتصل… ' : 'connecting… ') + O.lastErr : (M.isAR() ? 'بنحاول نتصل…' : 'connecting…');
    if (O.role === 'host') return O.peer ? (M.isAR() ? 'الخصم متصل ✓' : 'opponent connected ✓') : (M.isAR() ? 'مستني الخصم يدخل الكود' : 'waiting for the opponent');
    return O.peer ? (M.isAR() ? 'متصل بالغرفة ✓' : 'joined ✓') : (M.isAR() ? 'بنحاول ندخل الغرفة' : 'trying to join');
  }

  // repaint only while the online page itself is visible, so an incoming move never
  // yanks the player off the board
  function refresh() {
    var on = document.querySelector('.screen.on');
    var t = document.getElementById('pageTitle');
    if (!on || on.id !== 'page' || !t) return;
    if (!/أونلاين|Online/.test(t.textContent)) return;
    render();
  }

  function render() {
    if (!window.__screens || !window.__screens.page) return;
    var body = window.__screens.page(M.isAR() ? 'لعب أونلاين' : 'Play online');
    if (!body) return;
    var ar = M.isAR();
    var html = '<div class="glass" style="padding:14px;margin-bottom:12px">' +
      '<div class="small" style="margin-bottom:8px">' + (ar ? 'لاعبين في مكانين مختلفين عن طريق كود الغرفة. مفيش حساب ولا تسجيل.' : 'Two players anywhere, by room code. No account, no sign-up.') + '</div>' +
      '<div class="row" style="justify-content:space-between"><b>' + (ar ? 'الحالة' : 'Status') + '</b><span class="small" id="olStatus">' + statusText() + '</span></div>' +
      (O.code ? '<div class="row" style="justify-content:space-between;margin-top:8px"><b>' + (ar ? 'كود الغرفة' : 'Room code') + '</b>' +
        '<span id="olCode" style="direction:ltr;font-size:20px;letter-spacing:3px;font-weight:700">' + O.code + '</span></div>' : '') +
      '</div>';

    if (!O.role) {
      html += '<div class="field"><label>' + (ar ? 'كود الغرفة عند صاحبك' : 'Your friend\'s room code') + '</label>' +
        '<input id="olJoin" inputmode="latin" autocapitalize="characters" placeholder="ABCD2345" style="direction:ltr;text-transform:uppercase"></div>' +
        '<div class="row" style="gap:8px;margin-bottom:12px"><div class="btn gold" id="olDoJoin" style="flex:1">' + (ar ? 'دخول الغرفة' : 'Join room') + '</div></div>' +
        '<div class="row"><div class="btn" id="olNew" style="flex:1">' + (ar ? 'اعمل غرفة جديدة' : 'Create a room') + '</div></div>';
    } else if (O.role === 'host') {
      html += '<div class="row" style="gap:8px;margin-bottom:10px">' +
        '<div class="btn" id="olCopy" style="flex:1">' + (ar ? 'انسخ الكود' : 'Copy code') + '</div>' +
        '<div class="btn" id="olLeave" style="flex:1">' + (ar ? 'اقفل الغرفة' : 'Close room') + '</div></div>' +
        '<div class="row"><div class="btn gold" id="olStart" style="flex:1">' + (O.started ? (ar ? 'رجع للطاولة' : 'Back to board') : (ar ? 'ابدأ المباراة' : 'Start the match')) + '</div></div>';
    } else {
      html += '<div class="row" style="gap:8px"><div class="btn" id="olLeave" style="flex:1">' + (ar ? 'اقفل الغرفة' : 'Leave room') + '</div>' +
        '<div class="btn gold" id="olStart" style="flex:1">' + (ar ? 'رجع للطاولة' : 'Back to board') + '</div></div>';
    }
    html += '<div class="small" style="margin-top:14px;opacity:.55">' + (ar ?
      'الماتش بيمشي عن طريق سيرفر عام مجاني (MQTT). الكود هو السر الوحيد، فمتشاركوش مع حد مش بتلعب معاه.' :
      'Moves are relayed through a free public MQTT broker. The room code is the only secret, so do not share it with anyone you are not playing.') + '</div>';
    body.innerHTML = html;

    var q = function (id) { return body.querySelector(id); };
    if (q('#olNew')) q('#olNew').addEventListener('click', hostRoom);
    if (q('#olDoJoin')) q('#olDoJoin').addEventListener('click', function () { joinRoom(q('#olJoin').value); });
    if (q('#olCopy')) q('#olCopy').addEventListener('click', function () {
      try { navigator.clipboard.writeText(O.code); } catch (e) {}
      M.toast(M.isAR() ? 'الكود اتنسخ' : 'Code copied');
    });
    if (q('#olStart')) q('#olStart').addEventListener('click', function () {
      if (O.role === 'host') { if (!O.started) startHostGame(); else window.__game.startGame({ mode: 'net', base: 600000, inc: 0 }); }
      else { if (!O.started) startClientGame(); else window.__game.startGame({ mode: 'net', base: 600000, inc: 0 }); }
    });
    if (q('#olLeave')) q('#olLeave').addEventListener('click', function () { leave(); render(); });
  }

  // ---------- home entry ----------
  function injectHomeCard() {
    var g = $('#homeGrid');
    if (!g || g.querySelector('[data-go="online"]')) return;
    var card = el('div', 'card', '<div class="ico">' + M.ico('globe', 24) + '</div>' +
      '<div class="txt"><b>' + (M.isAR() ? 'أونلاين' : 'Online') + '</b><span>' +
      (M.isAR() ? 'كود غرفة · أي مكان' : 'Room code · anywhere') + '</span></div>');
    card.dataset.go = 'online';
    card.addEventListener('click', function () { render(); });
    g.appendChild(card);
  }

  function watch() {
    var home = document.getElementById('home');
    if (home) new MutationObserver(function () { if (home.classList.contains('on')) injectHomeCard(); })
      .observe(home, { attributes: true, attributeFilter: ['class'] });
    injectHomeCard();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else setTimeout(watch, 600);

  // every 5 s while in a match: ping, and warn (never freeze) if the relay goes quiet
  setInterval(function () {
    if (!O.role || !O.started || !O.connected) return;
    if (O.role === 'client') publish({ t: 'ping', ts: Date.now() });
    if (O.role === 'host' && !O.lastPong) O.lastPong = Date.now();
    if (O.role === 'client' && O.lastPong && Date.now() - O.lastPong > 16000) {
      if (M.toast) M.toast(M.isAR() ? 'الاتصال ضعيف — بنحاول نرجع' : 'Weak link — trying to recover');
      publish({ t: 'sync' });
      O.lastPong = Date.now();
    }
  }, 5000);

  window.__online = {
    host: hostRoom, join: joinRoom, state: function () { return O; }, render: render,
    leave: leave, startHost: startHostGame, startClient: startClientGame, brokers: BROKERS,
    traffic: function () { return { txBytes: O.txBytes, txMsgs: O.txMsgs, rxBytes: O.rxBytes, rxMsgs: O.rxMsgs, lag: O.lag, reconnects: O.reconnects }; },
    resetTraffic: function () { O.txBytes = 0; O.txMsgs = 0; O.rxBytes = 0; O.rxMsgs = 0; }
  };
})();
