// All sound is made in the browser with the Web Audio API: no audio files.
// It listens to the same game events as the renderer.
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
// An original, sunny I-vi-IV-V loop: lead in eighth notes (0 = rest), one bass root per bar.
const LEAD = [
  76, 0, 79, 0, 84, 79, 81, 79,
  76, 0, 72, 0, 74, 76, 72, 69,
  77, 0, 81, 0, 84, 81, 79, 77,
  79, 0, 83, 0, 86, 0, 83, 81,
];
const BASS = [48, 45, 41, 43];
const VOL = 0.6;

export class Sound {
  constructor() {
    this.ac = null; this.muted = false; this.musicOn = false; this.boss = false;
    this.step = 0; this.nextT = 0; this.last = {};
  }

  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ac = new AC(); } catch { return; }
    const ac = this.ac;
    this.master = ac.createGain();
    this.master.gain.value = this.muted ? 0 : VOL;
    this.master.connect(ac.destination);
    this.sfx = ac.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
    this.mus = ac.createGain(); this.mus.gain.value = 0.22; this.mus.connect(this.master);
    const len = ac.sampleRate * 2;
    this.noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.timer = setInterval(() => this.schedule(), 30);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : VOL, this.ac.currentTime, 0.02);
  }

  suspend(on) {
    if (!this.ac) return;
    (on ? this.ac.suspend() : this.ac.resume()).catch(() => {});
  }

  tone(f, dur, { type = 'square', vol = 0.1, to = 0, t = this.ac.currentTime, out = this.sfx, attack = 0.005 } = {}) {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise(dur, { vol = 0.2, f = 1200, to = 200, q = 0.7, type = 'lowpass', t = this.ac.currentTime, out = this.sfx } = {}) {
    const ac = this.ac, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = this.noiseBuf; s.loop = true;
    fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f, t);
    fl.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(out);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  notes(list, gap, opts) {
    const now = this.ac.currentTime;
    list.forEach((m, i) => this.tone(mtof(m), opts.dur || 0.1, { ...opts, t: now + i * gap }));
  }

  throttle(name, ms) {
    const now = performance.now();
    if (now - (this.last[name] || 0) < ms) return true;
    this.last[name] = now;
    return false;
  }

  onEvent(e) {
    if (e.type === 'takeoff') { this.musicOn = true; this.boss = false; }
    if (e.type === 'gameover') this.musicOn = false;
    if (e.type === 'boss') this.boss = true;
    if (e.type === 'boss-down') this.boss = false;
    if (!this.ac || this.muted) return;
    const now = this.ac.currentTime;
    switch (e.type) {
      case 'shoot':
        if (!this.throttle('shoot', 70)) this.tone(1200, 0.06, { vol: 0.035, to: 500 });
        break;
      case 'hit':
        if (!this.throttle('hit', 40)) this.tone(e.kind === 'armor' ? 1500 : 260, 0.05, { type: 'triangle', vol: 0.07, to: e.kind === 'armor' ? 900 : 180 });
        break;
      case 'explode': {
        const s = Math.min(e.size || 1, 4);
        if (this.throttle(s > 2 ? 'exB' : 'exS', 45)) break;
        this.noise(0.25 + 0.12 * s, { vol: 0.12 + 0.06 * s, f: 2400, to: 120 });
        this.tone(140, 0.2 + 0.1 * s, { type: 'sine', vol: 0.12 + 0.05 * s, to: 35 });
        break;
      }
      case 'player-down': this.tone(500, 0.9, { type: 'sawtooth', vol: 0.08, to: 60 }); break;
      case 'pickup': this.notes([76, 80, 83, 88], 0.055, { vol: 0.06, dur: 0.09 }); break;
      case 'squad': this.notes([72, 76, 79, 84, 88], 0.06, { vol: 0.06, dur: 0.1, type: 'triangle' }); break;
      case 'roll': this.noise(0.5, { vol: 0.12, f: 400, to: 2400, type: 'bandpass', q: 2 }); break;
      case 'bomb':
        this.noise(1.4, { vol: 0.35, f: 1800, to: 60 });
        this.tone(90, 1.0, { type: 'sine', vol: 0.3, to: 30 });
        break;
      case 'cancel': if (!this.throttle('cancel', 30)) this.tone(2000, 0.04, { type: 'sine', vol: 0.02 }); break;
      case 'banner':
        if (e.warn) {
          for (let i = 0; i < 4; i++) {
            this.tone(660, 0.22, { type: 'sawtooth', vol: 0.05, t: now + i * 0.5 });
            this.tone(520, 0.22, { type: 'sawtooth', vol: 0.05, t: now + i * 0.5 + 0.25 });
          }
        }
        break;
      case 'launch': this.tone(70, 2.2, { type: 'sawtooth', vol: 0.05, to: 240, attack: 0.3 }); break;
      case 'touchdown':
        this.noise(0.3, { vol: 0.2, f: 800, to: 100 });
        this.tone(80, 0.25, { type: 'sine', vol: 0.2, to: 40 });
        break;
      case 'stage-clear': this.notes([72, 76, 79, 84, 79, 84], 0.13, { vol: 0.09, dur: 0.16, type: 'triangle' }); break;
      case 'gameover': this.notes([67, 63, 60, 55], 0.3, { vol: 0.12, dur: 0.35, type: 'triangle' }); break;
      case 'shield-break': this.tone(1800, 0.3, { type: 'triangle', vol: 0.08, to: 600 }); break;
      case 'respawn': this.notes([60, 67, 72], 0.07, { vol: 0.05, dur: 0.1 }); break;
    }
  }

  schedule() {
    if (!this.ac || !this.musicOn || this.ac.state !== 'running') { this.nextT = 0; return; }
    const ac = this.ac, spb = 60 / 138 / 4;
    if (this.nextT < ac.currentTime) this.nextT = ac.currentTime + 0.05;
    while (this.nextT < ac.currentTime + 0.12) {
      this.playStep(this.step, this.nextT);
      this.step = (this.step + 1) % 64;
      this.nextT += spb;
    }
  }

  playStep(s, t) {
    const bar = s >> 4, b = s & 15, out = this.mus;
    if (b % 2 === 0) this.tone(mtof(BASS[bar] + (b % 4 === 2 ? 12 : 0)), 0.12, { type: 'triangle', vol: 0.5, t, out });
    if (b % 4 === 0) this.tone(150, 0.12, { type: 'sine', vol: 0.6, to: 45, t, out });
    if (b === 4 || b === 12) this.noise(0.12, { vol: 0.25, f: 3000, to: 1500, type: 'bandpass', t, out });
    if (b % 2 === 1 || this.boss) this.noise(0.03, { vol: 0.08, f: 8000, to: 6000, type: 'highpass', t, out });
    if (b % 2 === 0) {
      const n = LEAD[bar * 8 + (b >> 1)];
      if (n) this.tone(mtof(n), 0.16, { vol: 0.18, t, out });
    }
  }
}
