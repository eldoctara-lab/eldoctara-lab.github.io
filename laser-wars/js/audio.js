/* حرب الليزر — الصوت كله متولّد جوه اللعبة (من غير أي ملفات صوت) */
"use strict";
window.LW = window.LW || {};

LW.audio = (function () {
  let ctx = null, master = null, sfxBus = null, musBus = null, noiseBuf = null;
  let enabled = true, musicEnabled = true, started = false;
  let hum = null, musicTimer = null, musicStep = 0;

  function makeNoise() {
    const n = ctx.sampleRate * 1.0;
    const b = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  function init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.85; sfxBus.connect(master);
    musBus = ctx.createGain(); musBus.gain.value = 0.22; musBus.connect(master);
    noiseBuf = makeNoise();
    started = true;
    return ctx;
  }

  function resume() {
    init();
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
  }

  function now() { return ctx ? ctx.currentTime : 0; }

  function tone(o) {
    if (!enabled || !ctx) return;
    const t = now() + (o.delay || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type || "sine";
    osc.frequency.setValueAtTime(o.f0, t);
    if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + (o.dur || 0.15));
    const peak = (o.gain == null ? 0.25 : o.gain);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.02, (o.dur || 0.15) * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + (o.dur || 0.15));
    let node = osc;
    if (o.filter) {
      const f = ctx.createBiquadFilter();
      f.type = o.filter.type || "lowpass";
      f.frequency.setValueAtTime(o.filter.f0 || 1200, t);
      if (o.filter.f1) f.frequency.exponentialRampToValueAtTime(o.filter.f1, t + (o.dur || 0.15));
      node.connect(f); f.connect(g);
    } else node.connect(g);
    g.connect(o.bus || sfxBus);
    osc.start(t); osc.stop(t + (o.dur || 0.15) + 0.05);
  }

  function noise(o) {
    if (!enabled || !ctx) return;
    const t = now() + (o.delay || 0);
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    src.playbackRate.value = o.rate || 1;
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = o.type || "bandpass";
    f.frequency.setValueAtTime(o.f0 || 900, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(60, o.f1), t + (o.dur || 0.2));
    f.Q.value = o.q == null ? 0.9 : o.q;
    const peak = (o.gain == null ? 0.3 : o.gain);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (o.dur || 0.2));
    src.connect(f); f.connect(g); g.connect(sfxBus);
    src.start(t); src.stop(t + (o.dur || 0.2) + 0.05);
  }

  /* ------- المؤثرات ------- */
  const api = {
    init, resume,
    get ready() { return !!ctx; },
    setEnabled(v) { enabled = !!v; if (master) master.gain.value = enabled ? 0.9 : 0.0; },
    setMusicEnabled(v) { musicEnabled = !!v; if (musBus) musBus.gain.value = musicEnabled ? 0.22 : 0.0; if (musicEnabled) api.startMusic(); else api.stopMusic(); },

    shoot(weapon) {
      if (!ctx) return;
      const col = weapon && weapon.color ? weapon.color : "#39f2ff";
      const heavy = weapon && (weapon.splash || weapon.zoom > 2);
      if (heavy) {
        noise({ f0: 1600, f1: 180, dur: 0.28, gain: 0.34, q: 0.7 });
        tone({ type: "sawtooth", f0: 190, f1: 60, dur: 0.26, gain: 0.22 });
      } else {
        tone({ type: "square", f0: 1400, f1: 320, dur: 0.075, gain: 0.16, filter: { f0: 4200, f1: 900 } });
        noise({ f0: 2600, f1: 900, dur: 0.07, gain: 0.12, q: 1.2 });
      }
    },
    hit() { tone({ type: "triangle", f0: 1500, f1: 2200, dur: 0.07, gain: 0.16 }); },
    crit() { tone({ type: "triangle", f0: 2100, f1: 2900, dur: 0.09, gain: 0.2 }); },
    explosion() {
      noise({ type: "lowpass", f0: 1800, f1: 120, dur: 0.5, gain: 0.42, q: 0.6 });
      tone({ type: "sine", f0: 140, f1: 40, dur: 0.45, gain: 0.3 });
    },
    damage() {
      tone({ type: "sawtooth", f0: 220, f1: 90, dur: 0.25, gain: 0.24 });
      noise({ type: "lowpass", f0: 700, f1: 200, dur: 0.3, gain: 0.2 });
    },
    reload() {
      noise({ f0: 900, dur: 0.06, gain: 0.16, q: 2 });
      noise({ f0: 1400, dur: 0.06, gain: 0.16, q: 2, delay: 0.16 });
    },
    empty() { noise({ f0: 400, dur: 0.05, gain: 0.14, q: 3 }); },
    tap() { tone({ type: "sine", f0: 900, f1: 1200, dur: 0.05, gain: 0.1 }); },
    buy() { tone({ type: "triangle", f0: 700, f1: 1400, dur: 0.12, gain: 0.16 }); tone({ type: "triangle", f0: 1400, f1: 2100, dur: 0.14, gain: 0.13, delay: 0.1 }); },
    waveStart() { tone({ type: "sawtooth", f0: 320, f1: 620, dur: 0.35, gain: 0.18, filter: { f0: 1800 } }); },
    bossIn() {
      tone({ type: "sawtooth", f0: 90, f1: 55, dur: 0.9, gain: 0.28, filter: { type: "lowpass", f0: 700 } });
      noise({ type: "lowpass", f0: 500, f1: 120, dur: 1.0, gain: 0.25 });
    },
    death() { tone({ type: "sawtooth", f0: 420, f1: 60, dur: 0.8, gain: 0.26, filter: { f0: 1200, f1: 200 } }); },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone({ type: "triangle", f0: f, dur: 0.22, gain: 0.16, delay: i * 0.1 })); },
    kill() { tone({ type: "triangle", f0: 1200, f1: 1800, dur: 0.08, gain: 0.18 }); tone({ type: "triangle", f0: 1800, f1: 2400, dur: 0.1, gain: 0.14, delay: 0.07 }); },

    /* همهمة الدرونات — بتزيد لما يقرّبوا */
    humStart() {
      if (!ctx || hum) return;
      const osc = ctx.createOscillator(); osc.type = "sawtooth"; osc.frequency.value = 58;
      const osc2 = ctx.createOscillator(); osc2.type = "square"; osc2.frequency.value = 87;
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 340;
      const g = ctx.createGain(); g.gain.value = 0.0;
      osc.connect(f); osc2.connect(f); f.connect(g); g.connect(sfxBus);
      osc.start(); osc2.start();
      hum = { osc, osc2, g, f };
    },
    humLevel(v) {
      if (!hum || !ctx) return;
      const g = Math.max(0, Math.min(1, v));
      hum.g.gain.setTargetAtTime(g * 0.09, ctx.currentTime, 0.25);
      hum.f.frequency.setTargetAtTime(280 + g * 500, ctx.currentTime, 0.3);
    },
    humStop() { if (hum) { try { hum.osc.stop(); hum.osc2.stop(); } catch (e) {} hum = null; } },

    /* مزيكا بسيطة متكررة */
    startMusic() {
      if (!ctx || !musicEnabled || musicTimer) return;
      const scale = [110, 130.81, 146.83, 174.61, 196, 220, 261.63];
      musicTimer = setInterval(() => {
        if (!ctx || !musicEnabled) return;
        const i = musicStep % 16;
        const root = scale[i % scale.length];
        tone({ type: "triangle", f0: root * 2, dur: 0.32, gain: 0.06, bus: musBus, filter: { f0: 1400, f1: 500 } });
        if (i % 4 === 0) tone({ type: "sine", f0: root / 2, dur: 0.9, gain: 0.1, bus: musBus });
        if (i % 8 === 4) noise({ f0: 4000, dur: 0.05, gain: 0.03 });
        musicStep++;
      }, 220);
    },
    stopMusic() { if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } }
  };
  return api;
})();
