// audio.js — all sound is synthesized with WebAudio oscillators; there are
// no audio files. Everything is guarded so the game runs silently (and
// never throws) before the first user gesture unlocks the AudioContext.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.musicTimer = null;
    this.noteIndex = 0;
  }

  // Call from a click / keypress handler. Safe to call repeatedly.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.ctx.destination);
      this.startEngine();
      this.startMusic();
    } catch (err) {
      this.ctx = null; // stay silent rather than break the game
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  tone(freq, seconds, type, volume, slideTo) {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + seconds);
      gain.gain.setValueAtTime(volume || 0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
      osc.connect(gain).connect(this.master);
      osc.start(t);
      osc.stop(t + seconds + 0.02);
    } catch (err) { /* audio is decoration; ignore failures */ }
  }

  startEngine() {
    try {
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 62;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;
      this.engineOsc.connect(filter).connect(this.engineGain).connect(this.master);
      this.engineOsc.start();
    } catch (err) { this.engineOsc = null; }
  }

  // Pitch and loudness follow the player kart's speed; silent in menus.
  setEngine(speedRatio, racing) {
    if (!this.ctx || !this.engineOsc) return;
    try {
      const t = this.ctx.currentTime;
      const freq = 58 + Math.min(1, speedRatio) * 165;
      this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
      this.engineGain.gain.setTargetAtTime(racing && !this.muted ? 0.035 : 0.0, t, 0.09);
    } catch (err) { /* ignore */ }
  }

  // A lazy island loop: pentatonic plucks over a soft bass pulse.
  startMusic() {
    const melody = [523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 440.0,
      523.25, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 523.25];
    const bass = [130.81, 174.61, 196.0, 164.81];
    const step = () => {
      if (!this.ctx) return;
      if (!this.muted) {
        const i = this.noteIndex;
        this.tone(melody[i % melody.length], 0.34, 'triangle', 0.055);
        if (i % 4 === 0) this.tone(bass[(i / 4) % bass.length], 0.9, 'sine', 0.09);
        if (i % 2 === 1) this.tone(1567.98, 0.05, 'sine', 0.012); // shaker tick
      }
      this.noteIndex++;
      this.musicTimer = setTimeout(step, 315);
    };
    step();
  }

  pickup() { this.tone(880, 0.12, 'sine', 0.14, 1320); }
  boost() { this.tone(220, 0.45, 'sawtooth', 0.1, 720); }
  hit() { this.tone(320, 0.4, 'square', 0.13, 70); }
  slip() { this.tone(700, 0.35, 'sine', 0.13, 180); }
  bump() { this.tone(120, 0.12, 'square', 0.09, 70); }
  blocked() { this.tone(990, 0.16, 'sine', 0.12, 1240); }
  throwItem() { this.tone(500, 0.22, 'sine', 0.1, 950); }
  shieldUp() { this.tone(660, 0.25, 'sine', 0.1, 990); }
  starUp() { [784, 988, 1175, 1568].forEach((f, i) => setTimeout(() => this.tone(f, 0.18, 'triangle', 0.12), i * 70)); }
  countBeep(final) { this.tone(final ? 1046 : 523, final ? 0.5 : 0.18, 'square', 0.12); }
  lapJingle() { [659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.2, 'triangle', 0.12), i * 90)); }
  finishJingle() { [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => this.tone(f, 0.32, 'triangle', 0.13), i * 130)); }
}
