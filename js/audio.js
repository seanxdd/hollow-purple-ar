/**
 * Studio-Mastered Stereo Audio Engine for Gojo Satoru's Hollow Purple (虛式「茈」).
 * Loads pre-mastered 44.1kHz stereo cinema MP3 assets (with convolution reverb,
 * reverse-reverb vacuum implosion, warm phone-speaker sub-bass saturation, granular
 * lightning crackles, 50ms anime silence drop, Doppler fly-away & distant thunder)
 * and plays them via Web Audio API with zero-latency scheduling & stereo panning.
 */

const SFX_FILES = {
  blueSummon: './assets/sfx/blue_summon.mp3?v=6',
  blueLoop: './assets/sfx/blue_loop.mp3?v=6',
  redSummon: './assets/sfx/red_summon.mp3?v=6',
  redLoop: './assets/sfx/red_loop.mp3?v=6',
  convergeRiser: './assets/sfx/converge_riser.mp3?v=6',
  purpleLaunch: './assets/sfx/purple_launch.mp3?v=6',
  purpleDetonate: './assets/sfx/purple_detonate.mp3?v=6'
};

export class CursedAudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;

    this.rawCache = new Map();     // key -> ArrayBuffer (prefetched immediately)
    this.buffers = new Map();      // key -> AudioBuffer (decoded once AudioContext exists)
    this.decoding = false;

    // Active looping / sustained voice handles
    this.activeLoops = {
      blue: null,
      red: null,
      converge: null
    };

    // Start prefetching raw MP3 bytes immediately (only ~264 KB total)
    this.prefetchPromise = this._prefetchAll();
  }

  _prefetchAll() {
    const tasks = Object.entries(SFX_FILES).map(([key, url]) =>
      fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((ab) => {
          if (ab) {
            this.rawCache.set(key, ab);
            if (this.ctx) return this._decodeOne(key, ab);
          }
          return null;
        })
        .catch(() => null)
    );
    return Promise.all(tasks);
  }

  async warmup(timeoutMs = 500) {
    this.ensureContext();
    const decodeAll = async () => {
      await this.prefetchPromise;
      const jobs = [];
      for (const [key, ab] of this.rawCache.entries()) {
        if (!this.buffers.has(key)) jobs.push(this._decodeOne(key, ab));
      }
      await Promise.all(jobs);
    };
    await Promise.race([
      decodeAll(),
      new Promise((resolve) => setTimeout(resolve, timeoutMs))
    ]);
  }

  async _decodeOne(key, arrayBuffer) {
    if (!this.ctx || this.buffers.has(key)) return;
    try {
      // Slice creates a copy so decodeAudioData can safely detach it
      const decoded = await this.ctx.decodeAudioData(arrayBuffer.slice(0));
      this.buffers.set(key, decoded);
    } catch (err) {
      console.warn(`Failed to decode SFX ${key}:`, err);
    }
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.92;

      // Gentle safety limiter so overlapping summon + loop + blast stays crystal clear
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -4;
      comp.knee.value = 8;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.14;

      this.master.connect(comp);
      comp.connect(this.ctx.destination);

      // Decode any already-fetched MP3 buffers right away
      for (const [key, ab] of this.rawCache.entries()) {
        this._decodeOne(key, ab);
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.92, this.ctx.currentTime, 0.03);
    }
  }

  /**
   * Play a one-shot studio stereo AudioBuffer with optional spatial panning (-1..1).
   */
  _playOneShot(key, { gain = 1.0, rate = 1.0, pan = 0.0 } = {}) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const buffer = this.buffers.get(key);
    if (!buffer) return false;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;

    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, now);

    src.connect(g);
    if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.02) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.75, Math.min(0.75, pan));
      g.connect(panner);
      panner.connect(this.master);
    } else {
      g.connect(this.master);
    }

    src.start(now);
    return true;
  }

  _startLoop(slot, key, targetGain = 0.45, loop = true) {
    if (this.activeLoops[slot]) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const buffer = this.buffers.get(key);
    if (!buffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = loop;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(targetGain, now + 0.16);

    src.connect(g);
    g.connect(this.master);
    src.start(now);

    const handle = { src, gain: g, stopped: false };
    src.onended = () => {
      if (this.activeLoops[slot] === handle) {
        this.activeLoops[slot] = null;
      }
    };
    this.activeLoops[slot] = handle;
  }

  _stopLoop(slot, fadeSec = 0.14) {
    const handle = this.activeLoops[slot];
    if (!handle || handle.stopped || !this.ctx) return;
    handle.stopped = true;
    this.activeLoops[slot] = null;

    const now = this.ctx.currentTime;
    handle.gain.gain.cancelScheduledValues(now);
    handle.gain.gain.setValueAtTime(Math.max(0.0001, handle.gain.gain.value), now);
    handle.gain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
    setTimeout(() => {
      try {
        handle.src.stop();
        handle.src.disconnect();
      } catch (_) {}
    }, Math.ceil(fadeSec * 1000) + 40);
  }

  _stopAllLoops(fadeSec = 0.06) {
    this._stopLoop('blue', fadeSec);
    this._stopLoop('red', fadeSec);
    this._stopLoop('converge', fadeSec);
  }

  playBlueSummon(anchorX = 0.5) {
    const pan = (anchorX - 0.5) * 1.1;
    this._playOneShot('blueSummon', { gain: 0.95, pan });
  }

  playRedSummon(anchorX = 0.5) {
    const pan = (anchorX - 0.5) * 1.1;
    this._playOneShot('redSummon', { gain: 0.95, pan });
  }

  /**
   * Synchronize continuous stereo loops & convergence tension riser with combo state.
   */
  updateLoopState(state, convergeProgress = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return;

    if (state === 'BLUE') {
      this._startLoop('blue', 'blueLoop', 0.48, true);
    } else {
      this._stopLoop('blue', 0.18);
    }

    if (state === 'RED') {
      this._startLoop('red', 'redLoop', 0.5, true);
    } else {
      this._stopLoop('red', 0.18);
    }

    if (state === 'CONVERGING') {
      this._startLoop('converge', 'convergeRiser', 0.78, true);
      const h = this.activeLoops.converge;
      if (h) {
        const p = Math.max(0, Math.min(1, convergeProgress));
        const now = this.ctx.currentTime;
        h.src.playbackRate.setTargetAtTime(0.92 + p * 0.34, now, 0.08);
        h.gain.gain.setTargetAtTime(0.55 + p * 0.42, now, 0.06);
      }
    } else {
      this._stopLoop('converge', 0.08);
    }
  }

  /**
   * Hollow Technique: Purple (虛式「茈」) — Finger Snap + 50ms Silence + Nuke Drop + Doppler Fly-Away!
   */
  playHollowPurpleFire(originX = 0.5) {
    // Hard-cut sustained loops immediately so the 50ms anime silence drop hits with maximum drama!
    this._stopAllLoops(0.02);
    const pan = (originX - 0.5) * 0.8;
    this._playOneShot('purpleLaunch', { gain: 1.0, pan });
  }

  /**
   * Delayed distant horizon shock-boom & cathedral void echo
   */
  playDistantDetonation(targetX = 0.5) {
    const pan = (targetX - 0.5) * 0.9;
    this._playOneShot('purpleDetonate', { gain: 0.95, pan });
  }
}
