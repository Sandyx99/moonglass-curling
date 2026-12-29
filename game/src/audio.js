// MOONGLASS sound: every noise is synthesised with WebAudio at runtime — the low hiss of a
// stone on pebble, the scrub of a brush, the granite clack, a shoreline crowd finding its
// voice, and a slow ambient pad for music. No audio files, no network. The context is created
// lazily on the first user gesture (browser autoplay rules) and both toggles are independent:
// sound effects and music can each be silenced without touching the other.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.sfxOn = true;
    this.musicOn = true;
    this.slideNodes = null;
    this.sweepNodes = null;
    this.musicTimer = 0;
    this.chordStep = 0;
  }

  // Create (or resume) the context. Safe to call on every gesture; returns false when the
  // browser has no WebAudio so callers never need to guard.
  ensure() {
    if (typeof window === 'undefined') return false;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    if (!this.ctx) {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxOn ? 1 : 0;
      this.sfxGain.connect(this.master);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicOn ? 0.5 : 0;
      this.musicGain.connect(this.master);
      // One shared white-noise buffer, reused by hiss, scrub and crowd.
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  setSfx(on) {
    this.sfxOn = on;
    if (this.sfxGain) this.sfxGain.gain.linearRampToValueAtTime(on ? 1 : 0, this.ctx.currentTime + 0.08);
    if (!on) { this.stopSlide(); this.stopSweep(); }
  }

  setMusic(on) {
    this.musicOn = on;
    if (this.musicGain) this.musicGain.gain.linearRampToValueAtTime(on ? 0.5 : 0, this.ctx.currentTime + 0.4);
  }

  noiseSource(loop = true) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = loop;
    return src;
  }

  // --- continuous stone hiss, pitched and gained by speed -------------------------------
  startSlide() {
    if (!this.ensure() || this.slideNodes) return;
    const src = this.noiseSource();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.7;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.sfxGain);
    src.start();
    this.slideNodes = { src, filter, gain };
  }

  updateSlide(speed, sweeping) {
    if (!this.slideNodes) return;
    const t = this.ctx.currentTime;
    const level = Math.min(0.16, speed * 0.035) * (sweeping ? 0.55 : 1);
    this.slideNodes.gain.gain.setTargetAtTime(level, t, 0.06);
    this.slideNodes.filter.frequency.setTargetAtTime(500 + speed * 260, t, 0.08);
  }

  stopSlide() {
    if (!this.slideNodes) return;
    const { src, gain } = this.slideNodes;
    gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    setTimeout(() => { try { src.stop(); } catch (e) { /* already stopped */ } }, 220);
    this.slideNodes = null;
  }

  // --- brush scrub while sweeping --------------------------------------------------------
  startSweep() {
    if (!this.ensure() || this.sweepNodes) return;
    const src = this.noiseSource();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2400;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    // A slow LFO on the gain gives the back-and-forth scrub rhythm of a real brush.
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 5.2;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.035;
    lfo.connect(lfoGain).connect(gain.gain);
    src.connect(filter).connect(gain).connect(this.sfxGain);
    src.start();
    lfo.start();
    this.sweepNodes = { src, gain, lfo };
    gain.gain.setTargetAtTime(0.055, this.ctx.currentTime, 0.05);
  }

  stopSweep() {
    if (!this.sweepNodes) return;
    const { src, gain, lfo } = this.sweepNodes;
    gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    setTimeout(() => { try { src.stop(); lfo.stop(); } catch (e) { /* already stopped */ } }, 200);
    this.sweepNodes = null;
  }

  // --- one-shot effects ------------------------------------------------------------------
  clack(strength = 1) {
    if (!this.ensure() || !this.sfxOn) return;
    const t = this.ctx.currentTime;
    const vol = Math.min(0.5, 0.12 + strength * 0.3);
    // Granite body: two short detuned sine partials with a fast decay.
    for (const [freq, amp] of [[1180, 1], [1975, 0.55], [3120, 0.25]]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * (0.94 + Math.random() * 0.12);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol * amp, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(g).connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.18);
    }
    // Contact tick: a burst of highpassed noise.
    const src = this.noiseSource(false);
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 0.7, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    src.connect(hp).connect(g).connect(this.sfxGain);
    src.start(t);
    src.stop(t + 0.07);
  }

  click() {
    if (!this.ensure() || !this.sfxOn) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(740, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.07);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(g).connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  release() {
    if (!this.ensure() || !this.sfxOn) return;
    const t = this.ctx.currentTime;
    const src = this.noiseSource(false);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(500, t);
    bp.frequency.exponentialRampToValueAtTime(1600, t + 0.22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    src.connect(bp).connect(g).connect(this.sfxGain);
    src.start(t);
    src.stop(t + 0.35);
  }

  cheer(big = false) {
    if (!this.ensure() || !this.sfxOn) return;
    const t = this.ctx.currentTime;
    // Crowd swell: bandpassed noise rising and falling like a shoreline roar.
    const src = this.noiseSource(false);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 0.45;
    const g = this.ctx.createGain();
    const peak = big ? 0.30 : 0.17;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + (big ? 0.55 : 0.35));
    g.gain.exponentialRampToValueAtTime(0.0001, t + (big ? 2.6 : 1.7));
    src.connect(bp).connect(g).connect(this.sfxGain);
    src.start(t);
    src.stop(t + 2.8);
    // A few individual whoops riding on top.
    const whoops = big ? 7 : 4;
    for (let i = 0; i < whoops; i++) {
      const start = t + 0.1 + Math.random() * 0.7;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const base = 620 + Math.random() * 520;
      osc.frequency.setValueAtTime(base, start);
      osc.frequency.exponentialRampToValueAtTime(base * 1.5, start + 0.16);
      osc.frequency.exponentialRampToValueAtTime(base * 1.1, start + 0.34);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.0001, start);
      og.gain.exponentialRampToValueAtTime(0.045, start + 0.08);
      og.gain.exponentialRampToValueAtTime(0.0001, start + 0.4);
      osc.connect(og).connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.45);
    }
  }

  groan() {
    if (!this.ensure() || !this.sfxOn) return;
    const t = this.ctx.currentTime;
    const src = this.noiseSource(false);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(700, t);
    bp.frequency.exponentialRampToValueAtTime(380, t + 0.9);
    bp.Q.value = 0.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.13, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    src.connect(bp).connect(g).connect(this.sfxGain);
    src.start(t);
    src.stop(t + 1.3);
  }

  measureTick() {
    if (!this.ensure() || !this.sfxOn) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 1560;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.03, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(g).connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  fanfare(win = true) {
    if (!this.ensure() || !this.sfxOn) return;
    const notes = win ? [523.25, 659.25, 783.99, 1046.5] : [392, 349.23, 311.13, 261.63];
    notes.forEach((freq, i) => {
      const t = this.ctx.currentTime + i * 0.17;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.14, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.connect(g).connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }

  // --- ambient music: a slow aurora pad -----------------------------------------------
  // Called once per frame with elapsed seconds; schedules a new chord every ~7 seconds from
  // a minor-key progression (Am – F – C – G colour), each voice a detuned triangle pair
  // through a lowpass, swelling in and out so chords overlap like curtains of light.
  updateMusic(dt) {
    if (!this.ctx || !this.musicOn) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 7;
    const chords = [
      [110.0, 164.81, 261.63, 329.63],   // A minor
      [87.31, 130.81, 220.0, 349.23],    // F major
      [98.0, 146.83, 246.94, 392.0],     // G major colour
      [110.0, 164.81, 220.0, 440.0],     // A minor, lifted
      [82.41, 123.47, 196.0, 329.63],    // E minor
      [87.31, 174.61, 261.63, 440.0],    // F, open
    ];
    const chord = chords[this.chordStep % chords.length];
    this.chordStep++;
    const t = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.connect(this.musicGain);
    chord.forEach((freq, i) => {
      for (const detune of [-4, 4]) {
        const osc = this.ctx.createOscillator();
        osc.type = i === 0 ? 'sine' : 'triangle';
        osc.frequency.value = freq;
        osc.detune.value = detune;
        const g = this.ctx.createGain();
        const peak = i === 0 ? 0.055 : 0.028;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + 2.6);
        g.gain.setValueAtTime(peak, t + 5.2);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 9.5);
        osc.connect(g).connect(filter);
        osc.start(t);
        osc.stop(t + 9.6);
      }
    });
    // A sparse bell sparkle, like ice cracking far away.
    if (Math.random() < 0.7) {
      const start = t + 1 + Math.random() * 4;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = chord[2] * 4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.02, start + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 1.8);
      osc.connect(g).connect(this.musicGain);
      osc.start(start);
      osc.stop(start + 1.9);
    }
  }
}
