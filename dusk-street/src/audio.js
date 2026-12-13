// Procedural sound: engine, wind, tyres, footsteps, door. No audio files.
export class Sound {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.stepPhase = 0;
  }

  start() {
    if (this.ready) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
      this.master = master;

      // engine: two detuned saws through a lowpass
      const engGain = ctx.createGain();
      engGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 700;
      filter.Q.value = 3;
      engGain.connect(filter);
      filter.connect(master);
      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 42;
      const oscB = ctx.createOscillator();
      oscB.type = 'square';
      oscB.frequency.value = 21;
      const oscGainB = ctx.createGain();
      oscGainB.gain.value = 0.5;
      oscA.connect(engGain);
      oscB.connect(oscGainB);
      oscGainB.connect(engGain);
      oscA.start();
      oscB.start();
      this.engine = { oscA, oscB, gain: engGain, filter };

      // wind / road noise
      const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      noise.loop = true;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = 900;
      noiseFilter.Q.value = 0.6;
      const noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(master);
      noise.start();
      this.wind = { gain: noiseGain, filter: noiseFilter };

      // tyre squeal
      const squeal = ctx.createOscillator();
      squeal.type = 'triangle';
      squeal.frequency.value = 1750;
      const squealGain = ctx.createGain();
      squealGain.gain.value = 0;
      squeal.connect(squealGain);
      squealGain.connect(master);
      squeal.start();
      this.squeal = { osc: squeal, gain: squealGain };

      this.ready = true;
      if (ctx.state === 'suspended') ctx.resume();
    } catch (err) {
      this.ready = false;
    }
  }

  update(dt, { mode, speed, throttle, brake, handbrake, walking, onGround }) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const absSpeed = Math.abs(speed);

    if (mode === 'car') {
      const gearSpan = 9.5;
      const gear = Math.min(4, Math.floor(absSpeed / gearSpan));
      const withinGear = (absSpeed - gear * gearSpan) / gearSpan;
      const rpm = 0.18 + withinGear * 0.82;
      const base = 34 + rpm * 74 + throttle * 12;
      this.engine.oscA.frequency.setTargetAtTime(base, now, 0.08);
      this.engine.oscB.frequency.setTargetAtTime(base * 0.5, now, 0.08);
      this.engine.filter.frequency.setTargetAtTime(420 + rpm * 1500 + throttle * 500, now, 0.1);
      this.engine.gain.gain.setTargetAtTime(0.075 + throttle * 0.075 + rpm * 0.03, now, 0.12);
      this.wind.gain.gain.setTargetAtTime(Math.min(0.13, absSpeed * 0.0032), now, 0.15);
      this.wind.filter.frequency.setTargetAtTime(600 + absSpeed * 22, now, 0.2);
      const slipping = (handbrake && absSpeed > 4) || (brake > 0.5 && absSpeed > 12);
      this.squeal.gain.gain.setTargetAtTime(slipping ? 0.035 : 0, now, 0.08);
    } else {
      this.engine.gain.gain.setTargetAtTime(0, now, 0.15);
      this.squeal.gain.gain.setTargetAtTime(0, now, 0.1);
      this.wind.gain.gain.setTargetAtTime(0, now, 0.2);
      if (walking && onGround) {
        this.stepPhase += dt * (absSpeed > 4 ? 2.6 : 1.9);
        if (this.stepPhase > 1) {
          this.stepPhase -= 1;
          this.footstep(absSpeed > 4 ? 0.10 : 0.06);
        }
      }
    }
  }

  footstep(level) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.09), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 240 + Math.random() * 120;
    f.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.value = level;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(now);
  }

  door() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g); g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.24);
  }
}
