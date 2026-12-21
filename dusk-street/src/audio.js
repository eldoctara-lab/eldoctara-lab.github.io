// Procedural sound: engine, wind, tyres, footsteps, door. No audio files.
export class Sound {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.stepPhase = 0;
    this.pedStepPhase = 0;
    this.pedSteps = 0;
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
      this.noiseBuf = noiseBuf;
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

      // street ambience: brown-ish noise under a lowpass, so the street is never silent
      const ambBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 3), ctx.sampleRate);
      const ad = ambBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < ad.length; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        ad[i] = last * 3.2;
      }
      const amb = ctx.createBufferSource();
      amb.buffer = ambBuf;
      amb.loop = true;
      const ambFilter = ctx.createBiquadFilter();
      ambFilter.type = 'lowpass';
      ambFilter.frequency.value = 520;
      ambFilter.Q.value = 0.4;
      const ambGain = ctx.createGain();
      ambGain.gain.value = 0;
      amb.connect(ambFilter);
      ambFilter.connect(ambGain);
      ambGain.connect(master);
      amb.start();
      this.ambience = { gain: ambGain, filter: ambFilter };
      // a car going past with its windows down: a bass line you hear before the car arrives and for a
      // second after it has gone. It only exists while a car is close, and it beats instead of droning,
      // because a drone is a fridge and a beat is somebody else's music. Four notes, no samples.
      const musicOsc = ctx.createOscillator();
      musicOsc.type = 'triangle';
      musicOsc.frequency.value = 55;
      const musicSub = ctx.createOscillator();
      musicSub.type = 'sine';
      musicSub.frequency.value = 27.5;
      const musicSubGain = ctx.createGain();
      musicSubGain.gain.value = 0.5;
      const musicFilter = ctx.createBiquadFilter();
      musicFilter.type = 'lowpass';
      musicFilter.frequency.value = 210;
      musicFilter.Q.value = 1.2;
      const musicBeat = ctx.createGain();
      musicBeat.gain.value = 0.55;
      const musicBeatLfo = ctx.createOscillator();
      musicBeatLfo.type = 'sine';
      musicBeatLfo.frequency.value = 1.9;
      const musicBeatDepth = ctx.createGain();
      musicBeatDepth.gain.value = 0.45;
      const musicGain = ctx.createGain();
      musicGain.gain.value = 0;
      musicOsc.connect(musicFilter);
      musicSub.connect(musicSubGain);
      musicSubGain.connect(musicFilter);
      musicFilter.connect(musicBeat);
      musicBeat.connect(musicGain);
      musicGain.connect(master);
      musicBeatLfo.connect(musicBeatDepth);
      musicBeatDepth.connect(musicBeat.gain);
      musicOsc.start();
      musicSub.start();
      musicBeatLfo.start();
      this.carMusic = { gain: musicGain, filter: musicFilter, osc: musicOsc, sub: musicSub, beat: musicBeat, step: 0, t: 0, scale: 1 };

      // the queue at the lights: a car waiting at a red is not silent, it sits there with its engine
      // turning over. Two detuned saws an octave apart through a lowpass, with a slow tremolo, so the
      // whole street breathes at the crossing instead of going quiet every time the light goes red.
      const idleFilter = ctx.createBiquadFilter();
      idleFilter.type = 'lowpass';
      idleFilter.frequency.value = 150;
      idleFilter.Q.value = 0.9;
      const idleGain = ctx.createGain();
      idleGain.gain.value = 0;
      const idleOsc = ctx.createOscillator();
      idleOsc.type = 'sawtooth';
      idleOsc.frequency.value = 48;
      const idleOsc2 = ctx.createOscillator();
      idleOsc2.type = 'sawtooth';
      idleOsc2.frequency.value = 72.4;
      const idleTrem = ctx.createGain();
      idleTrem.gain.value = 0.7;
      const idleLfo = ctx.createOscillator();
      idleLfo.type = 'sine';
      idleLfo.frequency.value = 0.7;
      const idleLfoDepth = ctx.createGain();
      idleLfoDepth.gain.value = 0.3;
      idleOsc.connect(idleFilter);
      idleOsc2.connect(idleFilter);
      idleFilter.connect(idleTrem);
      idleTrem.connect(idleGain);
      idleGain.connect(master);
      idleLfo.connect(idleLfoDepth);
      idleLfoDepth.connect(idleTrem.gain);
      idleOsc.start();
      idleOsc2.start();
      idleLfo.start();
      this.trafficIdle = { gain: idleGain, filter: idleFilter, osc: idleOsc, osc2: idleOsc2, scale: 1 };

      // a radio inside the deli, coming out of the doorway: a tinny little tune on a bandpass, so it
      // sounds like a speaker behind a counter and not like a synth in the street. Six notes, no samples.
      const tuneOsc = ctx.createOscillator();
      tuneOsc.type = 'triangle';
      tuneOsc.frequency.value = 523.25;
      const tuneFilter = ctx.createBiquadFilter();
      tuneFilter.type = 'bandpass';
      tuneFilter.frequency.value = 1150;
      tuneFilter.Q.value = 1.7;
      const tuneGain = ctx.createGain();
      tuneGain.gain.value = 0;
      tuneOsc.connect(tuneFilter);
      tuneFilter.connect(tuneGain);
      tuneGain.connect(master);
      tuneOsc.start();
      this.shopTune = { gain: tuneGain, osc: tuneOsc, step: 0, t: 0, mute: false };


      // traffic passing on the road: a low roar that comes up and fades away with the nearest car, so
      // a car going by is something you hear and not only something you see
      const passSrc = ctx.createBufferSource();
      passSrc.buffer = noiseBuf;
      passSrc.loop = true;
      const passFilter = ctx.createBiquadFilter();
      passFilter.type = 'lowpass';
      passFilter.frequency.value = 380;
      passFilter.Q.value = 0.9;
      const passGain = ctx.createGain();
      passGain.gain.value = 0;
      passSrc.connect(passFilter);
      passFilter.connect(passGain);
      passGain.connect(master);
      passSrc.start();
      this.passing = { gain: passGain, filter: passFilter };

      // crowd murmur: a soft band of noise for the people standing about, with a slow wobble so it does
      // not sit on one tone
      const crowdSrc = ctx.createBufferSource();
      crowdSrc.buffer = noiseBuf;
      crowdSrc.loop = true;
      const crowdFilter = ctx.createBiquadFilter();
      crowdFilter.type = 'bandpass';
      crowdFilter.frequency.value = 620;
      crowdFilter.Q.value = 1.3;
      const crowdGain = ctx.createGain();
      crowdGain.gain.value = 0;
      const wobble = ctx.createOscillator();
      wobble.type = 'sine';
      wobble.frequency.value = 0.8;
      const wobbleGain = ctx.createGain();
      wobbleGain.gain.value = 110;
      wobble.connect(wobbleGain);
      wobbleGain.connect(crowdFilter.frequency);
      wobble.start();
      crowdSrc.connect(crowdFilter);
      crowdFilter.connect(crowdGain);
      crowdGain.connect(master);
      crowdSrc.start();
      this.crowd = { gain: crowdGain, filter: crowdFilter };

      // the delivery scooter: a thin electric whine with a fast wobble and a tyre hiss, so it is heard
      // coming before it is seen. Silent unless one is close.
      const whineA = ctx.createOscillator();
      whineA.type = 'sawtooth';
      whineA.frequency.value = 620;
      const whineB = ctx.createOscillator();
      whineB.type = 'triangle';
      whineB.frequency.value = 935;
      const whineFilter = ctx.createBiquadFilter();
      whineFilter.type = 'bandpass';
      whineFilter.frequency.value = 900;
      whineFilter.Q.value = 5;
      const whineGain = ctx.createGain();
      whineGain.gain.value = 0;
      whineA.connect(whineFilter);
      whineB.connect(whineFilter);
      whineFilter.connect(whineGain);
      whineGain.connect(master);
      whineA.start();
      whineB.start();
      const whineWobble = ctx.createOscillator();
      whineWobble.type = 'sine';
      whineWobble.frequency.value = 5.5;
      const whineWobbleGain = ctx.createGain();
      whineWobbleGain.gain.value = 12;
      whineWobble.connect(whineWobbleGain);
      whineWobbleGain.connect(whineA.frequency);
      whineWobble.start();
      const hissSrc = ctx.createBufferSource();
      hissSrc.buffer = noiseBuf;
      hissSrc.loop = true;
      const hissFilter = ctx.createBiquadFilter();
      hissFilter.type = 'highpass';
      hissFilter.frequency.value = 2200;
      const hissGain = ctx.createGain();
      hissGain.gain.value = 0;
      hissSrc.connect(hissFilter);
      hissFilter.connect(hissGain);
      hissGain.connect(master);
      hissSrc.start();
      this.scooter = { whine: whineGain, hiss: hissGain, filter: whineFilter };

      // the busker on the east pavement actually plays: a nylon-string guitar, notes plucked on a
      // fixed 16-step phrase in A minor pentatonic with a bass note on the first and ninth step.
      // Every note is scheduled a step ahead with its own decay envelope, so it reads as somebody
      // playing a tune and not a drone. Silent until you are within earshot of the corner.
      const buskerGain = ctx.createGain();
      buskerGain.gain.value = 0;
      buskerGain.connect(master);
      this.busker = {
        gain: buskerGain,
        next: 0,
        step: 0,
        phrase: [440, 0, 523.25, 329.63, 0, 293.66, 0, 261.63, 220, 0, 329.63, 0, 392, 0, 440, 0],
        bars: 0,
        // the phrase moves up a little every time round (0, +2, +4, +2 semitones) so a busker playing
        // the same four seconds all night does not wear thin, while the bass stays on A underneath
        shifts: [1, 1.1225, 1.2599, 1.1225],
      };

      // the pedestrian crossing ticker: the beeper at the zebra that tells you the cars are held.
      // A 2100 Hz square through a bandpass, chopped by a 1.6 Hz square LFO so it ticks instead of
      // humming, and silent unless the player is near the crossing while the light is red.
      const tickOsc = ctx.createOscillator();
      tickOsc.type = 'square';
      tickOsc.frequency.value = 2100;
      const tickFilter = ctx.createBiquadFilter();
      tickFilter.type = 'bandpass';
      tickFilter.frequency.value = 2100;
      tickFilter.Q.value = 3;
      const tickGate = ctx.createGain();
      tickGate.gain.value = 0.5;
      const tickLfo = ctx.createOscillator();
      tickLfo.type = 'square';
      tickLfo.frequency.value = 1.6;
      const tickDepth = ctx.createGain();
      tickDepth.gain.value = 0.5;
      tickLfo.connect(tickDepth);
      tickDepth.connect(tickGate.gain);
      const tickGain = ctx.createGain();
      tickGain.gain.value = 0;
      tickOsc.connect(tickFilter);
      tickFilter.connect(tickGate);
      tickGate.connect(tickGain);
      tickGain.connect(master);
      tickOsc.start();
      tickLfo.start();
      this.ticker = { gain: tickGain };

      // the manhole at z -24 vents steam, and a venting manhole hisses: a slow low rush of noise
      // through a 620 Hz lowpass, with a 0.7 Hz wobble on its level so it breathes instead of
      // sounding like a hiss loop. Silent unless the player is near that stretch of road.
      const ventSrc = ctx.createBufferSource();
      ventSrc.buffer = this.noiseBuf;
      ventSrc.loop = true;
      const ventFilter = ctx.createBiquadFilter();
      ventFilter.type = 'lowpass';
      ventFilter.frequency.value = 620;
      ventFilter.Q.value = 0.7;
      const ventWobble = ctx.createGain();
      ventWobble.gain.value = 0.6;
      const ventLfo = ctx.createOscillator();
      ventLfo.type = 'sine';
      ventLfo.frequency.value = 0.7;
      const ventDepth = ctx.createGain();
      ventDepth.gain.value = 0.4;
      ventLfo.connect(ventDepth);
      ventDepth.connect(ventWobble.gain);
      const ventGain = ctx.createGain();
      ventGain.gain.value = 0;
      ventSrc.connect(ventFilter);
      ventFilter.connect(ventWobble);
      ventWobble.connect(ventGain);
      ventGain.connect(master);
      ventSrc.start();
      ventLfo.start();
      this.vent = { gain: ventGain };

      // Inside a shop the street drops away and the room takes over: the arcade blips, the deli fridge
      // hums, the barber has a radio on. One layer each, all silent unless the player is in that shop.
      const arcadeOsc = ctx.createOscillator();
      arcadeOsc.type = 'square';
      arcadeOsc.frequency.value = 880;
      const arcadeOsc2 = ctx.createOscillator();
      arcadeOsc2.type = 'square';
      arcadeOsc2.frequency.value = 1318;
      const arcadeFilter = ctx.createBiquadFilter();
      arcadeFilter.type = 'bandpass';
      arcadeFilter.frequency.value = 1400;
      arcadeFilter.Q.value = 2.2;
      const arcadeGate = ctx.createGain();
      arcadeGate.gain.value = 0.5;
      const arcadeLfo = ctx.createOscillator();
      arcadeLfo.type = 'square';
      arcadeLfo.frequency.value = 2.6;
      const arcadeLfoDepth = ctx.createGain();
      arcadeLfoDepth.gain.value = 0.5;
      const arcadeGain = ctx.createGain();
      arcadeGain.gain.value = 0;
      arcadeOsc.connect(arcadeFilter);
      arcadeOsc2.connect(arcadeFilter);
      arcadeFilter.connect(arcadeGate);
      arcadeGate.connect(arcadeGain);
      arcadeGain.connect(master);
      arcadeLfo.connect(arcadeLfoDepth);
      arcadeLfoDepth.connect(arcadeGate.gain);
      arcadeOsc.start();
      arcadeOsc2.start();
      arcadeLfo.start();

      const fridgeOsc = ctx.createOscillator();
      fridgeOsc.type = 'sine';
      fridgeOsc.frequency.value = 58;
      const fridgeNoise = ctx.createBufferSource();
      fridgeNoise.buffer = noiseBuf;
      fridgeNoise.loop = true;
      const fridgeFilter = ctx.createBiquadFilter();
      fridgeFilter.type = 'lowpass';
      fridgeFilter.frequency.value = 240;
      const fridgeGain = ctx.createGain();
      fridgeGain.gain.value = 0;
      fridgeOsc.connect(fridgeGain);
      fridgeNoise.connect(fridgeFilter);
      fridgeFilter.connect(fridgeGain);
      fridgeGain.connect(master);
      fridgeOsc.start();
      fridgeNoise.start();

      const radioSrc = ctx.createBufferSource();
      radioSrc.buffer = noiseBuf;
      radioSrc.loop = true;
      const radioFilter = ctx.createBiquadFilter();
      radioFilter.type = 'bandpass';
      radioFilter.frequency.value = 900;
      radioFilter.Q.value = 1.1;
      const radioGain = ctx.createGain();
      radioGain.gain.value = 0;
      radioSrc.connect(radioFilter);
      radioFilter.connect(radioGain);
      radioGain.connect(master);
      radioSrc.start();

      // the laundromat: five drums turning behind closed doors is a low rumble with a slow wobble on
      // it and a wash of filtered noise over the top, not the flat hum the deli fridge makes. Silent
      // unless the player is in that room, like every other shop layer.
      const washOsc = ctx.createOscillator();
      washOsc.type = 'sine';
      washOsc.frequency.value = 41;
      const washOsc2 = ctx.createOscillator();
      washOsc2.type = 'triangle';
      washOsc2.frequency.value = 63;
      const washNoise = ctx.createBufferSource();
      washNoise.buffer = noiseBuf;
      washNoise.loop = true;
      const washFilter = ctx.createBiquadFilter();
      washFilter.type = 'lowpass';
      washFilter.frequency.value = 430;
      washFilter.Q.value = 0.9;
      const washWobble = ctx.createGain();
      washWobble.gain.value = 0.6;
      const washLfo = ctx.createOscillator();
      washLfo.type = 'sine';
      washLfo.frequency.value = 1.3;
      const washDepth = ctx.createGain();
      washDepth.gain.value = 0.35;
      const washGain = ctx.createGain();
      washGain.gain.value = 0;
      washOsc.connect(washGain);
      washOsc2.connect(washGain);
      washNoise.connect(washFilter);
      washFilter.connect(washWobble);
      washWobble.connect(washGain);
      washGain.connect(master);
      washLfo.connect(washDepth);
      washDepth.connect(washWobble.gain);
      washOsc.start();
      washOsc2.start();
      washNoise.start();
      washLfo.start();
      this.shop = { arcade: arcadeGain, fridge: fridgeGain, radio: radioGain, wash: washGain };

      this.ready = true;
      if (ctx.state === 'suspended') ctx.resume();
    } catch (err) {
      this.ready = false;
    }
  }

  // one step of the busker's phrase, scheduled slightly ahead of the clock so the timing does not
  // jitter with the frame rate
  strum(now) {
    const b = this.busker;
    if (!b.next || b.next < now - 0.5) b.next = now + 0.05;
    let guard = 0;
    while (b.next < now + 0.35 && guard++ < 6) {
      const i = b.step % 16;
      const t = b.next;
      const f = b.phrase[i];
      const down = i === 0 || i === 8;
      const shift = b.shifts[b.bars % 4];
      if (f) this.pluck(t, f * shift, down ? 0.078 : 0.046, 0.6);
      if (down) this.pluck(t, 110, 0.07, 1.0);
      b.next = t + (i % 4 === 3 ? 0.42 : 0.26);
      b.step = (b.step + 1) % 16;
      if (b.step === 0) b.bars = (b.bars + 1) % 4;
    }
  }

  // a plucked string: a triangle plus a quiet sawtooth an octave up through a lowpass, with a fast
  // attack and an exponential decay. Short-lived nodes, so nothing is left running in the graph.
  pluck(t, freq, amp, decay) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = freq * 2.006;
    const g2 = ctx.createGain();
    g2.gain.value = 0.22;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2400;
    f.Q.value = 0.7;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(amp, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(env);
    o2.connect(g2);
    g2.connect(env);
    env.connect(f);
    f.connect(this.busker.gain);
    o.start(t); o2.start(t);
    o.stop(t + decay + 0.05); o2.stop(t + decay + 0.05);
  }

  update(dt, { mode, speed, throttle, brake, handbrake, walking, onGround, inside, nearCar = 0, nearPed = 0, nearScooter = 0, nearBusker = 0, nearCrossing = 0, nearVent = 0, shopKind = '', shopNear = 0, nearDeli = 0, nearStop = 0, signalRed = false }) {
    // the mix hook the probes read is defined in main.js after this module has already been constructed,
    // so wrap it on the first frame: the step count then shows up in __mix without touching that file
    if (!this.mixHooked && typeof window.__mix === 'function') {
      const baseMix = window.__mix;
      window.__mix = () => Object.assign(baseMix(), { pedSteps: this.pedSteps | 0 });
      this.mixHooked = true;
    }
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const absSpeed = Math.abs(speed);

    // ambience: the street breathes, and a shop interior muffles it
    if (this.ambience) {
      const target = inside ? 0.035 : 0.085;
      this.ambience.gain.gain.setTargetAtTime(target, now, 0.25);
      this.ambience.filter.frequency.setTargetAtTime(inside ? 260 : 520, now, 0.3);
    }

    // two more layers of street, both driven by how close the nearest car and person are
    if (this.passing) {
      const nc = nearCar < 0 ? 0 : nearCar > 1 ? 1 : nearCar;
      this.passing.gain.gain.setTargetAtTime(nc * 0.22, now, 0.18);
      this.passing.filter.frequency.setTargetAtTime(300 + nc * 520, now, 0.25);
    }
    // somebody's stereo: the bass that comes at you from a car with the windows down, louder as it gets
    // nearer and gone the moment it is past. Steps a four-note riff so it never sits on one tone.
    // the deli radio: six notes, stepping, and it dies off by the kerb
    if (this.shopTune) {
      const st = this.shopTune;
      const nd = nearDeli < 0 ? 0 : nearDeli > 1 ? 1 : nearDeli;
      st.gain.gain.setTargetAtTime(inside || st.mute ? 0 : Math.pow(nd, 1.3) * 0.055, now, 0.25);
      if (nd > 0.02 && !inside) {
        st.t += dt;
        if (st.t > 0.27) {
          st.t -= 0.27;
          st.step = (st.step + 1) % 6;
          const TUNE = [523.25, 587.33, 659.25, 587.33, 523.25, 392.0];
          st.osc.frequency.setTargetAtTime(TUNE[st.step], now, 0.02);
        }
      } else {
        st.t = 0;
        st.step = 0;
      }
    }
    if (this.trafficIdle) {
      const ti = this.trafficIdle;
      const ns = nearStop < 0 ? 0 : nearStop > 1 ? 1 : nearStop;
      // only a red light builds a queue: on green the same cars are moving and their engines are the
      // passing layer's job, not this one
      const want = signalRed ? ns * 0.05 * ti.scale : 0;
      ti.gain.gain.setTargetAtTime(want, now, 0.4);
      ti.filter.frequency.setTargetAtTime(120 + ns * 60, now, 0.3);
    }
    if (this.carMusic) {
      const cm = this.carMusic;
      const nc = nearCar < 0 ? 0 : nearCar > 1 ? 1 : nearCar;
      const want = nc > 0.12 ? Math.pow(nc, 1.5) * 0.08 * cm.scale : 0;
      cm.gain.gain.setTargetAtTime(want, now, 0.22);
      if (want > 0.004) {
        cm.t += dt;
        if (cm.t > 0.30) {
          cm.t -= 0.30;
          cm.step = (cm.step + 1) % 4;
          const RIFF = [55, 55, 65.41, 49];
          cm.osc.frequency.setTargetAtTime(RIFF[cm.step], now, 0.03);
          cm.sub.frequency.setTargetAtTime(RIFF[cm.step] / 2, now, 0.03);
        }
      } else {
        cm.t = 0;
        cm.step = 0;
      }
    }
    if (this.crowd) {
      const np = nearPed < 0 ? 0 : nearPed > 1 ? 1 : nearPed;
      this.crowd.gain.gain.setTargetAtTime(inside ? 0 : np * 0.12, now, 0.3);
    }
    // somebody else's shoes: a person walking past close enough to hear their steps. The murmur alone
    // made the pavement feel like a recording of a crowd; this is the layer that says there are feet.
    if (!inside && mode !== 'car' && nearPed > 0.55) {
      this.pedStepPhase += dt * 1.85;
      if (this.pedStepPhase > 1) {
        this.pedStepPhase -= 1;
        this.footstep(0.17);
        this.pedSteps++;
        window.__pedSteps = this.pedSteps;
      }
    }
    if (this.scooter) {
      const ns = nearScooter < 0 ? 0 : nearScooter > 1 ? 1 : nearScooter;
      this.scooter.whine.gain.setTargetAtTime(ns * 0.07, now, 0.16);
      this.scooter.hiss.gain.setTargetAtTime(ns * ns * 0.032, now, 0.2);
      this.scooter.filter.frequency.setTargetAtTime(700 + ns * 900, now, 0.25);
    }
    if (this.busker) {
      const nb = nearBusker < 0 ? 0 : nearBusker > 1 ? 1 : nearBusker;
      this.busker.gain.gain.setTargetAtTime(nb, now, 0.25);
      if (nb > 0.02) this.strum(now);
      else this.busker.next = 0;
    }
    if (this.ticker) {
      const nc = nearCrossing < 0 ? 0 : nearCrossing > 1 ? 1 : nearCrossing;
      this.ticker.gain.gain.setTargetAtTime(nc * 0.022, now, 0.2);
    }
    if (this.vent) {
      const nv = nearVent < 0 ? 0 : nearVent > 1 ? 1 : nearVent;
      this.vent.gain.gain.setTargetAtTime(nv * 0.32, now, 0.3);
    }
    if (this.shop) {
      const on = shopKind ? (shopNear < 0 ? 0 : shopNear > 1 ? 1 : shopNear) : 0;
      this.shop.arcade.gain.setTargetAtTime(shopKind === 'ARCADE' ? on * 0.02 : 0, now, 0.25);
      this.shop.fridge.gain.setTargetAtTime(shopKind === 'DELI' ? on * 0.013 : 0, now, 0.25);
      this.shop.radio.gain.setTargetAtTime(shopKind === 'BARBER' ? on * 0.15 : 0, now, 0.25);
      this.shop.wash.gain.setTargetAtTime(shopKind === 'WASH' ? on * 0.05 : 0, now, 0.25);
    }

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
        this.stepPhase += dt * (absSpeed > 4 ? 2.9 : 2.15);
        if (this.stepPhase > 1) {
          this.stepPhase -= 1;
          this.footstep(absSpeed > 4 ? 0.5 : 0.36);
        }
      }
    }
  }

  footstep(level) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    // a step is two layers: a short scuff high enough to survive a phone speaker, and a low thump under
    // it for weight. The old single low bandpass sat under the city and could not be heard at all.
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.07), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.2);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 820 + Math.random() * 380;
    f.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.value = level * 0.8;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(now);

    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(118, now);
    thump.frequency.exponentialRampToValueAtTime(72, now + 0.07);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, now);
    tg.gain.exponentialRampToValueAtTime(level * 0.5, now + 0.008);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    thump.connect(tg); tg.connect(this.master);
    thump.start(now);
    thump.stop(now + 0.1);
  }

  // a dog barking: two short bursts, a sawtooth dropping through a bandpass with a rasp of noise over
  // it. Fired when somebody walks up to the dog tied outside the deli.
  bark(level = 1) {
    if (!this.ready || level <= 0.03) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (let k = 0; k < 2; k++) {
      const t = now + k * 0.17;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(440 - k * 45, t);
      o.frequency.exponentialRampToValueAtTime(150, t + 0.13);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(920, t);
      f.frequency.exponentialRampToValueAtTime(430, t + 0.13);
      f.Q.value = 1.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.19 * level, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      o.connect(f); f.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.16);
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      const nf = ctx.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.value = 1450;
      nf.Q.value = 0.9;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.exponentialRampToValueAtTime(0.055 * level, t + 0.01);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      n.connect(nf); nf.connect(ng); ng.connect(this.master);
      n.start(t); n.stop(t + 0.12);
    }
  }

  // a payphone ringing in its booth: the double bell, two strikes, a short gap, two more, with a
  // tremolo on top so it reads as a mechanical bell rather than a tone. Nothing answers it.
  ring(level = 1) {
    if (!this.ready || level <= 0.03) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (let k = 0; k < 2; k++) {
      const t0 = now + k * 0.62;
      for (const [freq, amp] of [[1046, 0.55], [1568, 0.3]]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = freq;
        const trem = ctx.createGain();
        trem.gain.value = 0.5;
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 21;
        const depth = ctx.createGain();
        depth.gain.value = 0.5;
        lfo.connect(depth);
        depth.connect(trem.gain);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(amp * 0.16 * level, t0 + 0.02);
        g.gain.setValueAtTime(amp * 0.16 * level, t0 + 0.38);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.46);
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 3400;
        o.connect(trem); trem.connect(g); g.connect(f); f.connect(this.master);
        o.start(t0); o.stop(t0 + 0.48);
        lfo.start(t0); lfo.stop(t0 + 0.48);
      }
    }
  }

  // a car horn somewhere down the street: level falls off with distance
  horn(level = 1) {
    if (!this.ready || level <= 0.03) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.17 * level, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2100;
    g.connect(f);
    f.connect(this.master);
    for (const freq of [392, 494]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = freq;
      o.connect(g);
      o.start(now);
      o.stop(now + 0.52);
    }
  }

  // the player's own horn: same two tones as the street's, but louder, longer and a little flat, so
  // it reads as the car you are sitting in rather than one down the road
  playerHorn() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.30, now + 0.015);
    g.gain.setValueAtTime(0.30, now + 0.34);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2600;
    g.connect(f);
    f.connect(this.master);
    for (const freq of [386, 486]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = freq;
      o.connect(g);
      o.start(now);
      o.stop(now + 0.64);
    }
  }

  // the bus's air brakes: a hard hiss of released air with a low thump under it. Fired when the bus
  // settles at the stop and again when it lets go, scaled by how close the player is.
  airBrake(level = 1) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.value = Math.max(0, Math.min(1, level)) * 0.5;
    g.connect(this.master);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1500;
    f.Q.value = 0.8;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.22, now + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    src.connect(f);
    f.connect(env);
    env.connect(g);
    src.start(now);
    src.stop(now + 0.5);
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(95, now);
    thump.frequency.exponentialRampToValueAtTime(52, now + 0.18);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.16, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    thump.connect(tg);
    tg.connect(g);
    thump.start(now);
    thump.stop(now + 0.24);
  }

  // shop door bell
  chime() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (const [freq, delay] of [[1046, 0], [1568, 0.09]]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.exponentialRampToValueAtTime(0.09, now + delay + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.7);
      o.connect(g);
      g.connect(this.master);
      o.start(now + delay);
      o.stop(now + delay + 0.75);
    }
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
