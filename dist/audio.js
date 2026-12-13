// Gesture-activated, local Web Audio. No frame updates or audio files required.
export class Sound {
  constructor() {
    this.muted = this.paused = false;
    this.last = Object.create(null);
  }

  start() {
    if (this.ctx && this.ctx.state !== 'closed') {
      if (!this.muted && !this.paused && this.ctx.state !== 'running') this._sync();
      return;
    }
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context) return;
    let c;
    try { c = new Context({ latencyHint: 'interactive' }); } catch { return; }
    this.ctx = c;
    // Unlock output inside the original touch/click handler on mobile Safari.
    const wake = c.createBufferSource();
    wake.buffer = c.createBuffer(1, 1, c.sampleRate);
    wake.connect(c.destination);
    wake.start();
    this.out = c.createGain();
    this.out.gain.value = 0;
    this.out.connect(c.destination);
    this.effects = c.createGain();
    this.effects.connect(this.out);
    this.last = Object.create(null);
    c.onstatechange = () => this._birds();
    this._sync();
    this.noise = c.createBuffer(2, Math.floor(c.sampleRate * 5.6), c.sampleRate);
    for (let i = 0; i < 2; i++) {
      const samples = this.noise.getChannelData(i);
      for (let j = 0; j < samples.length; j++) samples[j] = Math.random() * 2 - 1;
    }
    // Different periods for wind, wash and foam prevent an audible loop.
    this._surf('lowpass', 230, .205, .055, .059, .83);
    this._surf('bandpass', 585, .089, .056, .129, .94);
    this._surf('bandpass', 2460, .023, .018, .138, 1.03);
    this.wash=this._surf('bandpass', 1240, 0, 0, .15, 1.07);
  }

  mute(yes) {
    if (this.muted !== !!yes) { this.muted = !!yes; this._sync(); }
  }

  pause(yes) {
    if (this.paused !== !!yes) { this.paused = !!yes; this._sync(); }
  }

  _sync() {
    const c = this.ctx;
    if (!c || c.state === 'closed') return;
    if (this.muted || this.paused) {
      clearTimeout(this.birds);
      this.birds = null;
      this.effects.disconnect();
      this.effects = c.createGain();
      this.effects.connect(this.out);
      this.out.gain.cancelScheduledValues(c.currentTime);
      this.out.gain.value = 0;
      c.suspend().catch(() => {});
    } else {
      c.resume().catch(() => {});
      this.out.gain.setTargetAtTime(.82, c.currentTime, .065);
      this._birds();
    }
  }

  _surf(type, hz, level, swing, rate, pitch) {
    const c = this.ctx, src = c.createBufferSource(), filter = c.createBiquadFilter();
    const amp = c.createGain(), lfo = c.createOscillator(), depth = c.createGain();
    src.buffer = this.noise;
    src.loop = true;
    src.playbackRate.value = pitch;
    filter.type = type;
    filter.frequency.value = hz;
    filter.Q.value = 1.15;
    amp.gain.value = level;
    depth.gain.value = swing;
    lfo.frequency.value = rate;
    lfo.connect(depth).connect(amp.gain);
    src.connect(filter).connect(amp).connect(this.out);
    lfo.start();
    src.start(0, Math.random() * 5);
    return amp.gain;
  }

  surf(energy) {
    if (!this.wash || this.muted || this.paused) return;
    const level = .133 * Math.sqrt(energy);
    if (Math.abs((this.lastWash || 0) - level) < .003 && level) return;
    if (this.lastWash === level) return;
    this.wash.setTargetAtTime(level, this.ctx.currentTime, level > (this.lastWash || 0) ? .12 : .57);
    this.lastWash = level;
  }

  // A quiet, distant two-part gull call, scheduled only while the sea is audible.
  _birds() {
    const c = this.ctx;
    if (this.paused || this.muted || c.state !== 'running') {
      clearTimeout(this.birds);
      this.birds = null;
      return;
    }
    if (this.birds) return;
    this.birds = setTimeout(() => {
      this.birds = null;
      if (this.paused || this.muted || c.state !== 'running') return;
      const pitch = 880 + Math.random() * 145;
      for (let i = 0; i < 2; i++) {
        const f = pitch * (1 - i * .105), t = c.currentTime + i * .51;
        const bird = c.createOscillator();
        bird.frequency.setValueAtTime(f * .83, t);
        bird.frequency.linearRampToValueAtTime(f * 1.23, t + .11);
        bird.frequency.linearRampToValueAtTime(f * 1.16, t + .19);
        bird.frequency.exponentialRampToValueAtTime(f * .82, t + .42);
        this._shape(bird, bird, t, .47, .009 - i * .003, .12);
      }
      this._birds();
    }, 24000 + Math.random() * 48000);
  }

  _shape(src, end, t, duration, volume, attack) {
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(volume, t + attack);
    env.gain.exponentialRampToValueAtTime(.0001, t + duration);
    end.connect(env).connect(this.effects);
    if (src.buffer) src.start(t, Math.random() * 2.3);
    else src.start(t);
    src.stop(t + duration + .01);
  }

  play(id) {
    const c = this.ctx;
    if (!c || this.paused || this.muted || c.state === 'closed') return;
    const now = c.currentTime;
    const cool = id === 'wave' ? 1.2 : id === 'click' ? .06 : .105;
    if (now - this.last[id] < cool) return;
    this.last[id] = now;
    const pitch = .925 + Math.random() * .15;
    const note = (f, to, seconds, v, delay = 0, type = 'sine') => {
      const src = c.createOscillator(), t = now + delay;
      src.type = type;
      src.frequency.setValueAtTime(f, t);
      src.frequency.exponentialRampToValueAtTime(to, t + seconds);
      this._shape(src, src, t, seconds, v, .006);
    };
    const sand = (f, to, seconds, v, delay = 0, attack = .02) => {
      const src = c.createBufferSource(), filter = c.createBiquadFilter(), t = now + delay;
      src.buffer = this.noise;
      src.playbackRate.value = pitch;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(f * pitch, t);
      filter.frequency.exponentialRampToValueAtTime(to * pitch, t + seconds);
      filter.Q.value = .82;
      src.connect(filter);
      this._shape(src, filter, t, seconds, v, attack);
    };
    const tap = (f, delay = 0) => {
      note(f * pitch, f * pitch * .73, .128, .062, delay, 'triangle');
      sand(1350, 480, .109, .105, delay, .004);
    };
    switch (id) {
      case 'dig':
        sand(1150, 2700, .26, .245);
        sand(510, 235, .21, .24, .035);
        break;
      case 'pour': sand(2450, 1650, .46, .112, 0, .065); break;
      case 'raise':
        sand(2120, 660, .39, .2, 0, .055);
        note(162 * pitch, 80, .19, .052, .054);
        break;
      case 'smooth': sand(840, 1810, .34, .139, 0, .064); break;
      case 'wall': case 'tower': case 'arch':
        sand(1100, 440, .34, .206);
        note(205 * pitch, 84, .225, .084, .019);
        if (id !== 'wall') tap(id === 'tower' ? 465 : 392, .125);
        break;
      case 'bridge': tap(280); tap(351, .07); break;
      case 'chest': tap(242); note(988, 983, .45, .032, .12); break;
      case 'decor': case 'torch': tap(400); sand(1600, 900, .32, .14, .045); break;
      case 'boat':
        sand(2180, 490, .45, .228);
        note(311 * pitch, 603 * pitch, .115, .048, .042);
        note(415 * pitch, 805 * pitch, .089, .034, .118);
        break;
      case 'erase': sand(1600, 330, .317, .227); note(384, 180, .123, .043); break;
      case 'star': case 'shell':
        (id === 'star' ? [659.26, 830.61, 987.77] : [493.88, 659.26])
          .forEach((f, i) => note(f, f, .5, .047 - .005 * i, .079 * i));
        break;
      case 'click': note(594, 428, .073, .04); break;
      case 'undo': note(587, 392, .148, .042); break;
      case 'crab': tap(660); tap(625, .059); break;
      case 'collapse':
        sand(490, 155, 1.46, .36, 0, .26);
        sand(1640, 390, 1.23, .24, .29, .21);
        for(let i=0;i<5;i++)sand(230+i*34, 104, .35, .26-i*.026, .42+i*.112, .032);
        break;
      case 'wave':
        sand(310, 540, 3.1, .247, 0, 1.12);
        sand(1350, 2600, 2.65, .092, .32, .86);
        break;
    }
  }
}
