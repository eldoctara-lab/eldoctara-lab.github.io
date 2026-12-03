/* Grandmaster Chronicles - spatial audio engine (synthesized, offline) */
(function (root) {
  'use strict';
  var A = {
    ctx: null, master: null, sfx: null, music: null, amb: null,
    vol: { master: 0.85, sfx: 0.9, music: 0.45, amb: 0.35 },
    muted: false, ready: false, started: false,
    musicNode: null, ambNode: null, currentMusic: null, currentAmb: null, timer: null
  };

  function now() { return A.ctx ? A.ctx.currentTime : 0; }

  function init() {
    if (A.ctx) return A.ctx;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    A.ctx = new AC();
    A.master = A.ctx.createGain();
    A.master.gain.value = A.muted ? 0 : A.vol.master;
    var comp = A.ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 22; comp.ratio.value = 3.2;
    A.master.connect(comp); comp.connect(A.ctx.destination);
    A.sfx = A.ctx.createGain(); A.sfx.gain.value = A.vol.sfx; A.sfx.connect(A.master);
    A.music = A.ctx.createGain(); A.music.gain.value = A.vol.music; A.music.connect(A.master);
    A.amb = A.ctx.createGain(); A.amb.gain.value = A.vol.amb; A.amb.connect(A.master);
    A.ready = true;
    return A.ctx;
  }

  function resume() {
    init();
    if (A.ctx && A.ctx.state === 'suspended') A.ctx.resume();
  }

  function setVols(v) {
    if (v) { for (var k in v) if (A.vol[k] != null) A.vol[k] = v[k]; }
    if (!A.ctx) return;
    A.sfx.gain.value = A.vol.sfx;
    A.music.gain.value = A.vol.music;
    A.amb.gain.value = A.vol.amb;
    A.master.gain.value = A.muted ? 0 : A.vol.master;
  }

  function mute(on) {
    A.muted = !!on;
    if (A.master) A.master.gain.value = A.muted ? 0 : A.vol.master;
  }

  // stereo position from board file (-1 left .. 1 right) and depth (0..1)
  function spatial(file, depth) {
    var ctx = init();
    if (!ctx) return null;
    var p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) p.pan.value = Math.max(-1, Math.min(1, (file - 3.5) / 3.5 * 0.85));
    var g = ctx.createGain();
    g.gain.value = depth == null ? 1 : (1 - depth * 0.35);
    if (p) { g.connect(p); p.connect(A.sfx); return g; }
    g.connect(A.sfx);
    return g;
  }

  function noiseBuf(dur) {
    var ctx = init();
    var n = Math.floor(ctx.sampleRate * dur);
    var b = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  function burst(dest, t, freq, q, dur, gain, type) {
    var ctx = A.ctx;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf(Math.max(dur + 0.05, 0.12));
    var f = ctx.createBiquadFilter();
    f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t); src.stop(t + dur + 0.06);
  }

  function tone(dest, t, f0, f1, dur, gain, type) {
    var ctx = A.ctx;
    var o = ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // material voice profiles
  var MAT = {
    marble: { f: 1400, q: 5, dur: 0.16, thump: 150, g: 0.32, metal: 0.1 },
    stone: { f: 900, q: 3, dur: 0.22, thump: 95, g: 0.36, metal: 0.05 },
    wood: { f: 620, q: 4, dur: 0.14, thump: 120, g: 0.34, metal: 0.02 },
    glass: { f: 2600, q: 9, dur: 0.2, thump: 210, g: 0.24, metal: 0.4 },
    metal: { f: 2100, q: 12, dur: 0.28, thump: 180, g: 0.26, metal: 0.55 },
    carbon: { f: 420, q: 6, dur: 0.12, thump: 80, g: 0.3, metal: 0.15 }
  };

  function move(material, file, depth, weight) {
    if (!A.ready && !init()) return;
    var m = MAT[material] || MAT.marble;
    var dest = spatial(file, depth);
    var t = now() + 0.01;
    var w = weight == null ? 1 : weight;
    burst(dest, t, m.f, m.q, m.dur, m.g * w);
    tone(dest, t, m.thump, m.thump * 0.55, m.dur * 1.4, 0.16 * w, 'sine');
    if (m.metal > 0.2) tone(dest, t + 0.005, m.f * 1.7, m.f * 1.6, m.dur * 1.1, 0.05 * m.metal, 'triangle');
  }

  function capture(material, file, depth) {
    if (!A.ready && !init()) return;
    var m = MAT[material] || MAT.marble;
    var dest = spatial(file, depth);
    var t = now() + 0.01;
    burst(dest, t, m.f * 0.8, 2, m.dur * 1.5, 0.44);
    burst(dest, t + 0.02, m.f * 2.2, 7, m.dur * 0.9, 0.2);
    tone(dest, t, m.thump * 1.1, m.thump * 0.4, m.dur * 2, 0.22, 'sine');
    tone(dest, t + 0.03, m.f * 1.4, m.f * 1.2, 0.5, 0.06, 'triangle');
  }

  function check() {
    if (!A.ready && !init()) return;
    var t = now() + 0.02;
    var g = A.sfx;
    tone(g, t, 880, 880, 0.5, 0.16, 'triangle');
    tone(g, t + 0.09, 1320, 1320, 0.55, 0.13, 'triangle');
    tone(g, t + 0.02, 110, 90, 0.7, 0.12, 'sine');
  }

  function checkmate(win) {
    if (!A.ready && !init()) return;
    var t = now() + 0.05, g = A.sfx;
    var notes = win ? [523, 659, 784, 1047, 1319] : [440, 392, 330, 262, 196];
    for (var i = 0; i < notes.length; i++) {
      tone(g, t + i * 0.14, notes[i], notes[i], 1.5, 0.14, 'triangle');
      tone(g, t + i * 0.14, notes[i] / 2, notes[i] / 2, 1.8, 0.07, 'sine');
    }
    burst(g, t, 300, 1, 1.2, 0.1, 'lowpass');
  }

  function tick(urgent) {
    if (!A.ready && !init()) return;
    var t = now() + 0.005;
    tone(A.sfx, t, urgent ? 1500 : 900, urgent ? 1200 : 780, 0.05, urgent ? 0.1 : 0.05, 'square');
  }

  function ui(kind) {
    if (!A.ready && !init()) return;
    var t = now() + 0.005, g = A.sfx;
    if (kind === 'back') tone(g, t, 520, 320, 0.12, 0.1, 'sine');
    else if (kind === 'error') { tone(g, t, 200, 140, 0.2, 0.13, 'square'); }
    else if (kind === 'win') { tone(g, t, 660, 990, 0.2, 0.1, 'triangle'); }
    else tone(g, t, 720, 980, 0.09, 0.08, 'sine');
  }

  function connect(ok) {
    if (!A.ready && !init()) return;
    var t = now() + 0.01, g = A.sfx;
    if (ok) { tone(g, t, 480, 720, 0.12, 0.1, 'sine'); tone(g, t + 0.1, 720, 1080, 0.18, 0.09, 'sine'); }
    else { tone(g, t, 520, 300, 0.22, 0.11, 'sawtooth'); tone(g, t + 0.12, 300, 180, 0.25, 0.1, 'sawtooth'); }
  }

  function hover() { if (!A.ready) return; tone(A.sfx, now() + 0.002, 1200, 1400, 0.03, 0.02, 'sine'); }

  // ---------- ambience + music ----------
  function stopAmb() {
    if (A.ambNode) { try { A.ambNode.stop(); } catch (e) {} A.ambNode = null; }
  }

  function ambience(world) {
    init();
    if (!A.ctx) return;
    stopAmb();
    var ctx = A.ctx, t = ctx.currentTime;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf(4); src.loop = true;
    var f = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    f.type = 'bandpass';
    var cfg = {
      royal: { f: 700, q: 0.6, g: 0.05, lfo: 0.07 },
      egypt: { f: 420, q: 0.7, g: 0.06, lfo: 0.05 },
      cyber: { f: 1800, q: 0.9, g: 0.045, lfo: 0.3 },
      forest: { f: 950, q: 0.5, g: 0.05, lfo: 0.12 },
      obsidian: { f: 300, q: 0.8, g: 0.06, lfo: 0.04 },
      studio: { f: 1200, q: 0.3, g: 0.02, lfo: 0.02 }
    }[world] || { f: 700, q: 0.6, g: 0.05, lfo: 0.08 };
    f.frequency.value = cfg.f; f.Q.value = cfg.q;
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(cfg.g, t + 2.5);
    lfo.frequency.value = cfg.lfo; lg.gain.value = cfg.f * 0.25;
    lfo.connect(lg); lg.connect(f.frequency);
    src.connect(f); f.connect(g); g.connect(A.amb);
    src.start(t); lfo.start(t);
    A.ambNode = { stop: function () { try { g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6); src.stop(ctx.currentTime + 0.8); lfo.stop(ctx.currentTime + 0.8); } catch (e) {} } };
  }

  var SCALES = {
    royal: [0, 2, 4, 5, 7, 9, 11],
    egypt: [0, 1, 4, 5, 7, 8, 11],
    cyber: [0, 2, 3, 7, 10],
    forest: [0, 2, 4, 7, 9],
    obsidian: [0, 1, 3, 5, 7, 8, 10],
    studio: [0, 2, 4, 7, 11]
  };
  var ROOTS = { royal: 220, egypt: 196, cyber: 174.6, forest: 261.6, obsidian: 164.8, studio: 246.9 };
  var TEMPO = { royal: 3.4, egypt: 4.2, cyber: 2.6, forest: 3.8, obsidian: 4.6, studio: 3.0 };

  function stopMusic() {
    if (A.timer) { clearTimeout(A.timer); A.timer = null; }
    A.currentMusic = null;
  }

  // generative soundtrack: slow chord pads + sparse melodic arpeggios

  // ---------- real recorded tracks (CC0 files bundled in assets/music) ----------
  var trackEl = null, trackFile = null;
  function stopTrack() {
    if (trackEl) { try { trackEl.pause(); } catch (e) {} trackEl = null; }
    trackFile = null;
  }
  function track(file, vol) {
    if (!file) return;
    if (trackFile === file && trackEl && !trackEl.paused) return;
    stopTrack();
    try {
      trackEl = new Audio(file);
      trackEl.loop = true;
      trackEl.volume = vol == null ? A.vol.music : vol;
      var pr = trackEl.play();
      if (pr && pr.catch) pr.catch(function () {});
      trackFile = file;
    } catch (e) { trackEl = null; }
  }

  function music(world, mood) {
    init();
    if (!A.ctx) return;
    stopMusic();
    A.currentMusic = world;
    var scale = SCALES[world] || SCALES.royal, rootHz = ROOTS[world] || 220, step = TEMPO[world] || 3.4;
    var idx = 0, bar = 0;
    function playBar() {
      if (!A.ctx || A.currentMusic !== world) return;
      var t = A.ctx.currentTime + 0.05;
      var degs = [0, 3, 4, 2][bar % 4];
      var chord = [0, 2, 4].map(function (k) { return scale[(degs + k) % scale.length] + (degs + k >= scale.length ? 12 : 0); });
      chord.forEach(function (semi, k) {
        var f = rootHz * Math.pow(2, semi / 12) / (k === 0 ? 2 : 1);
        var o = A.ctx.createOscillator(), g = A.ctx.createGain(), fl = A.ctx.createBiquadFilter();
        o.type = k === 0 ? 'sine' : 'triangle';
        o.frequency.value = f;
        fl.type = 'lowpass'; fl.frequency.value = 1200 + (mood === 'tension' ? 400 : 0);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.05 / (k + 1), t + 1.2);
        g.gain.linearRampToValueAtTime(0.0001, t + step * 1.15);
        o.connect(fl); fl.connect(g); g.connect(A.music);
        o.start(t); o.stop(t + step * 1.2);
      });
      // sparse melody
      var n = 2 + Math.floor(Math.random() * 3);
      for (var i = 0; i < n; i++) {
        var st2 = (Math.random() < 0.5 ? 0 : 12) + scale[Math.floor(Math.random() * scale.length)];
        var f2 = rootHz * 2 * Math.pow(2, st2 / 12);
        var o2 = A.ctx.createOscillator(), g2 = A.ctx.createGain();
        o2.type = world === 'cyber' ? 'square' : 'sine';
        o2.frequency.value = f2;
        var tt = t + Math.random() * step * 0.8;
        g2.gain.setValueAtTime(0, tt);
        g2.gain.linearRampToValueAtTime(0.035, tt + 0.02);
        g2.gain.exponentialRampToValueAtTime(0.0001, tt + 0.9);
        o2.connect(g2); g2.connect(A.music);
        o2.start(tt); o2.stop(tt + 1);
      }
      bar++;
      A.timer = setTimeout(playBar, step * 1000);
    }
    playBar();
  }

  var api = {
    init: init, resume: resume, setVols: setVols, mute: mute, vol: A.vol,
    move: move, capture: capture, check: check, checkmate: checkmate, tick: tick,
    ui: ui, connect: connect, hover: hover, ambience: ambience, music: music, track: track, stopTrack: stopTrack,
    stopMusic: stopMusic, stopAmb: stopAmb,
    get muted() { return A.muted; }
  };
  root.Sound = api;
})(typeof window !== 'undefined' ? window : globalThis);
