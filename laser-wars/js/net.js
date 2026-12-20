/* حرب الليزر — اللعب الجماعي على الواي فاي/الهوت سبوت من غير إنترنت (WebRTC) */
"use strict";
window.LW = window.LW || {};

LW.net = (function () {
  let role = null, myId = null, myName = "";
  let peers = new Map();      // guestId -> {pc, dc, name, slot, color}
  let hostDc = null, hostPc = null, hostId = null;
  let players = [];           // [{id,name,slot,color}]
  let mode = "ffa";
  let listeners = {};
  let stateTimer = 0, pairingPc = null, pairingDc = null;
  const COLORS = ["#ff3d3d", "#39f2ff", "#ffd166", "#b06bff", "#39d98a", "#ff8a3d"];

  function on(type, fn) { (listeners[type] = listeners[type] || []).push(fn); }
  function emit(type, data) { (listeners[type] || []).forEach(fn => { try { fn(data); } catch (e) {} }); }
  function rid() { return "p" + Math.random().toString(36).slice(2, 9); }

  /* ---------- تشفير/فك كود التوصيل ---------- */
  function extract(sdp) {
    const o = { uf: "", p: "", fp: "", s: "actpass", c: [] };
    sdp.split(/\r?\n/).forEach(l => {
      if (l.startsWith("a=ice-ufrag:")) o.uf = l.slice(12);
      else if (l.startsWith("a=ice-pwd:")) o.p = l.slice(10);
      else if (l.startsWith("a=fingerprint:")) o.fp = l.slice(14);
      else if (l.startsWith("a=setup:")) o.s = l.slice(8);
      else if (l.startsWith("a=candidate:")) {
        const c = l.slice(12);
        if (/ typ host /.test(c) || / typ srflx /.test(c)) o.c.push(c);
      }
    });
    return o;
  }

  function build(kind, o) {
    const L = [
      "v=0",
      "o=- 8611233056432021894 2 IN IP4 127.0.0.1",
      "s=-",
      "t=0 0",
      "a=group:BUNDLE 0",
      "a=extmap-allow-mixed",
      "a=msid-semantic: WMS",
      "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
      "c=IN IP4 0.0.0.0",
      "a=ice-ufrag:" + o.uf,
      "a=ice-pwd:" + o.p,
      "a=ice-options:trickle",
      "a=fingerprint:" + o.fp,
      "a=setup:" + o.s,
      "a=mid:0",
      "a=sctp-port:5000",
      "a=max-message-size:262144"
    ];
    o.c.forEach(c => L.push("a=candidate:" + c));
    return L.join("\r\n") + "\r\n";
  }

  function encode(kind, obj) {
    const payload = JSON.stringify(Object.assign({ v: 1, k: kind }, obj));
    return "LW" + b64urlEncode(payload);
  }
  function decode(code) {
    const s = String(code || "").trim().replace(/\s+/g, "");
    if (!s.startsWith("LW")) throw new Error("كود غلط");
    return JSON.parse(b64urlDecode(s.slice(2)));
  }
  function b64urlEncode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    bytes.forEach(b => bin += String.fromCharCode(b));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64urlDecode(s) {
    const b = s.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b + "===".slice((b.length + 3) % 4));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function waitIce(pc, ms) {
    return new Promise(resolve => {
      if (pc.iceGatheringState === "complete") return resolve();
      let done = false;
      const fin = () => { if (!done) { done = true; resolve(); } };
      pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") fin(); });
      pc.addEventListener("icecandidate", (e) => { if (!e.candidate) fin(); });
      setTimeout(fin, ms || 2500);
    });
  }

  /* ---------- المضيف ---------- */
  async function hostRoom(name, m) {
    role = "host"; myName = name || "المضيف"; myId = rid(); hostId = myId;
    mode = m || "ffa";
    players = [{ id: myId, name: myName, slot: 0, color: COLORS[0], host: true }];
    return { id: myId, players };
  }

  // المضيف بيعمل كود يوريه للضيف
  async function makeInviteCode() {
    if (role !== "host") throw new Error("مش مضيف");
    const pc = new RTCPeerConnection({ iceServers: [] });
    const dc = pc.createDataChannel("lw", { ordered: true });
    pairingPc = pc; pairingDc = dc;
    dc.onopen = () => onGuestChannel(dc);
    dc.onmessage = (e) => handleMessage(dc, e.data);
    pc.onconnectionstatechange = () => {
      if (["failed", "closed", "disconnected"].includes(pc.connectionState)) {
        emit("peer-lost", {});
      }
    };
    const off = await pc.createOffer();
    await pc.setLocalDescription(off);
    await waitIce(pc);
    const o = extract(pc.localDescription.sdp);
    return encode("offer", o);
  }

  async function acceptAnswerCode(code) {
    const o = decode(code);
    if (o.k !== "answer") throw new Error("الكود ده مش رد");
    if (!pairingPc) throw new Error("مفيش انتظار");
    await pairingPc.setRemoteDescription({ type: "answer", sdp: build("answer", o) });
    return true;
  }

  function onGuestChannel(dc) {
    const guestId = rid();
    const slot = players.length;
    const p = { id: guestId, name: "لاعب", slot, color: COLORS[slot % COLORS.length] };
    players.push(p);
    peers.set(guestId, { pc: pairingPc, dc, name: p.name, slot, color: p.color, id: guestId });
    dc._lwId = guestId;
    pairingPc = null; pairingDc = null;
    broadcast("lobby", { players, mode });
    emit("lobby", { players, mode });
    return guestId;
  }

  /* ---------- الضيف ---------- */
  async function joinRoom(name) {
    role = "guest"; myName = name || "لاعب"; myId = rid();
    players = [];
    return { id: myId };
  }

  async function answerInvite(code) {
    const o = decode(code);
    if (o.k !== "offer") throw new Error("الكود ده مش دعوة");
    const pc = new RTCPeerConnection({ iceServers: [] });
    hostPc = pc;
    pc.ondatachannel = (e) => {
      hostDc = e.channel;
      hostDc.onopen = () => {
        sendToHost("hello", { name: myName, id: myId });
        emit("connected", {});
      };
      hostDc.onmessage = (ev) => handleMessage(hostDc, ev.data);
    };
    await pc.setRemoteDescription({ type: "offer", sdp: build("offer", o) });
    const ans = await pc.createAnswer();
    await pc.setLocalDescription(ans);
    await waitIce(pc);
    const a = extract(pc.localDescription.sdp);
    a.s = "active";
    return encode("answer", a);
  }

  /* ---------- الرسايل ---------- */
  function handleMessage(dc, raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || !msg.t) return;
    if (role === "host") {
      const fromId = dc._lwId;
      if (msg.t === "hello") {
        const peer = peers.get(fromId);
        const realId = (msg.d && msg.d.id) || fromId;
        if (peer) {
          peer.name = (msg.d && msg.d.name) || "لاعب";
          const pl = players.find(p => p.id === fromId);
          if (pl) {
            pl.name = peer.name;
            if (realId && realId !== fromId) {
              pl.id = realId;
              peers.delete(fromId);
              peer.id = realId;
              dc._lwId = realId;
              peers.set(realId, peer);
            }
          }
        }
        broadcast("lobby", { players, mode });
        emit("lobby", { players, mode });
        return;
      }
      // relay للباقي
      relay(fromId, msg);
      emit(msg.t, Object.assign({ id: fromId }, msg.d || {}));
      return;
    }
    // الضيف
    if (msg.t === "lobby") { players = (msg.d && msg.d.players) || []; mode = (msg.d && msg.d.mode) || mode; emit("lobby", { players, mode }); return; }
    emit(msg.t, Object.assign({ id: msg.id }, msg.d || {}));
  }

  function relay(fromId, msg) {
    peers.forEach((peer, id) => {
      if (id === fromId) return;
      trySend(peer.dc, { t: msg.t, id: fromId, d: msg.d });
    });
  }

  function trySend(dc, obj) {
    if (dc && dc.readyState === "open") { try { dc.send(JSON.stringify(obj)); } catch (e) {} }
  }

  function broadcast(type, data) {
    peers.forEach(peer => trySend(peer.dc, { t: type, d: data }));
  }

  function send(type, data) {
    if (role === "host") {
      if (type === "state") { broadcast("peer-state", data); return; }
      broadcast(type, data);
    } else sendToHost(type, data);
  }

  function sendToHost(type, data) {
    trySend(hostDc, { t: type, d: data });
  }

  function tick(dt, state) {
    stateTimer += dt;
    if (stateTimer < 0.1) return;
    stateTimer = 0;
    const payload = { id: myId, hp: state.hp, alive: state.alive, alpha: state.alpha };
    if (role === "host") {
      broadcast("peer-state", payload);
    } else {
      sendToHost("state", payload);
    }
  }

  function startMatch(data) { broadcast("start", data); }

  function close() {
    peers.forEach(p => { try { p.dc && p.dc.close(); p.pc && p.pc.close(); } catch (e) {} });
    peers.clear();
    try { hostDc && hostDc.close(); } catch (e) {}
    try { hostPc && hostPc.close(); } catch (e) {}
    try { pairingPc && pairingPc.close(); } catch (e) {}
    hostDc = null; hostPc = null; pairingPc = null; role = null; players = [];
  }

  return {
    on, hostRoom, joinRoom, makeInviteCode, acceptAnswerCode, answerInvite,
    send, sendToHost, broadcast, startMatch, tick, close, encode, decode,
    get role() { return role; }, get id() { return myId; }, get players() { return players; },
    get mode() { return mode; }, setMode(m) { mode = m; },
    get connected() { return role === "host" ? peers.size > 0 : !!(hostDc && hostDc.readyState === "open"); },
    get peerCount() { return peers.size; },
    COLORS
  };
})();
