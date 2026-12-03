/* Grandmaster Chronicles - hotspot / LAN multiplayer client */
(function (root) {
  'use strict';
  var B = root.Android || null;
  var N = {
    available: !!B,
    role: null, seat: null, room: '', pass: '', name: 'Player',
    connected: false, joined: false,
    rooms: {}, last: null, handlers: {},
    _timer: null, _discTimer: null, _pingTimer: null,
    ping: 0, _lastPingSent: 0
  };

  function on(t, fn) { (N.handlers[t] = N.handlers[t] || []).push(fn); }
  function emit(t, d) {
    var hs = N.handlers[t] || [];
    for (var i = 0; i < hs.length; i++) { try { hs[i](d); } catch (e) { if (root.console) console.warn(e); } }
  }
  function sendRaw(obj) { if (!B) return; try { B.send(JSON.stringify(obj)); } catch (e) {} }

  N.on = on;
  N.emit = emit;
  N.localIp = function () { return B ? B.localIp() : '127.0.0.1'; };

  N.host = function (opts) {
    if (!B) { emit('error', { m: 'no bridge' }); return false; }
    N.role = 'host'; N.seat = 'w'; N.room = opts.room || 'ROOM'; N.pass = opts.pass || ''; N.name = opts.name || 'Host';
    N.joined = true; N.connected = true;
    B.host(N.room, N.pass, N.name);
    startPoll(); startPing();
    emit('hosting', { room: N.room, ip: B.localIp() });
    return true;
  };

  N.join = function (ip, port, pass, name) {
    if (!B) { emit('error', { m: 'no bridge' }); return false; }
    N.role = 'client'; N.seat = null; N.pass = pass || ''; N.name = name || 'Player';
    N.last = { ip: ip, port: port || 8989 };
    N.joined = false; N.connected = false;
    B.join(ip, N.last.port, N.pass, N.name);
    startPoll();
    return true;
  };

  N.stop = function () {
    if (B) { try { B.stopNet(); B.discoverStop(); } catch (e) {} }
    N.role = null; N.seat = null; N.connected = false; N.joined = false; N.rooms = {};
    stopPoll(); stopPing();
  };

  N.send = function (obj) {
    if (!B) return;
    sendRaw(obj);
  };

  N.discover = function (cb) {
    if (!B) return;
    N.rooms = {};
    B.discoverStart();
    if (N._discTimer) clearInterval(N._discTimer);
    N._discTimer = setInterval(function () { if (cb) cb(N.rooms); }, 500);
  };
  N.stopDiscover = function () {
    if (B) { try { B.discoverStop(); } catch (e) {} }
    if (N._discTimer) { clearInterval(N._discTimer); N._discTimer = null; }
  };

  function startPoll() {
    stopPoll();
    N._timer = setInterval(function () {
      var raw;
      try { raw = B.poll(); } catch (e) { return; }
      if (!raw || raw === '[]') return;
      var arr;
      try { arr = JSON.parse(raw); } catch (e) { return; }
      for (var i = 0; i < arr.length; i++) {
        var m = arr[i];
        if (!m || !m.t) continue;
        if (m.t === '_sys') { sysMsg(m); continue; }
        if (m.t === '_peer') { emit('peer', m); continue; }
        if (m.t === '_room') { onRoom(m.data); continue; }
        handle(m, false);
      }
    }, 90);
  }
  function stopPoll() { if (N._timer) { clearInterval(N._timer); N._timer = null; } }
  function startPing() {
    stopPing();
    N._pingTimer = setInterval(function () {
      N._lastPingSent = Date.now();
      if (N.role === 'client' && N.connected) sendRaw({ t: 'ping' });
    }, 4000);
  }
  function stopPing() { if (N._pingTimer) { clearInterval(N._pingTimer); N._pingTimer = null; } }

  function onRoom(d) {
    if (!d) return;
    var ip = d.seen_ip || d.ip;
    var key = ip + ':' + (d.port || 8989);
    if (!N.rooms[key]) {
      N.rooms[key] = { ip: ip, port: d.port || 8989, room: d.room, name: d.name, locked: !!d.locked, seen: Date.now() };
      emit('room', N.rooms[key]);
    } else {
      var r = N.rooms[key];
      r.seen = Date.now(); r.locked = !!d.locked; r.name = d.name;
    }
  }

  function sysMsg(m) {
    (N.syslog = N.syslog || []).push(m.m + '|role=' + N.role);
    if (m.m === 'connected') {
      N.connected = true;
      emit('connected', { addr: m.addr });
      if (N.role === 'client') {
        sendRaw({ t: 'hello', name: N.name, pass: N.pass, role: 'player', v: 1 });
      }
    } else if (m.m === 'lost' || m.m === 'joinfail') {
      N.connected = false; N.joined = false;
      emit('lost', m);
    } else if (m.m === 'hostfail') {
      emit('error', { m: m.e || 'host failed' });
    } else if (m.m === 'hosting') {
      N.connected = true;
      emit('hosting', { port: m.port, ip: B ? B.localIp() : '' });
    }
  }

  function handle(m, localEcho) {
    switch (m.t) {
      case 'pong':
        if (N._lastPingSent) { N.ping = Date.now() - N._lastPingSent; emit('ping', N.ping); }
        break;
      case 'hello': emit('hello', m); break;
      case 'welcome': N.joined = true; N.seat = m.you || 'watch'; emit('welcome', m); break;
      case 'denied': emit('denied', m); break;
      case 'state': emit('state', m); break;
      case 'move': case 'chat': case 'drawoffer': case 'drawaccept': case 'resign':
      case 'takeback': case 'takebackreq': case 'rematch': case 'illegal': case 'bye':
        emit(m.t, m); break;
      default: emit('other', m);
    }
  }

  root.Net = N;
})(typeof window !== 'undefined' ? window : globalThis);
