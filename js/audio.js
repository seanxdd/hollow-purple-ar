/**
 * Procedural Web Audio API sound engine for Jujutsu Kaisen:
 * Cursed Technique Lapse: Blue (蒼), Reversal: Red (赫),
 * Convergence (融合), and Hollow Technique: Purple (虛式・茈).
 * Zero external audio assets required.
 */
export class CursedAudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noiseBuffer = null;

    // Sustained loop nodes
    this.blueLoop = null;
    this.redLoop = null;
    this.convergeLoop = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.78;

      // Soft limiter / compressor so bass drops stay punchy without clipping
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 12;
      compressor.ratio.value = 8;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.16;

      this.master.connect(compressor);
      compressor.connect(this.ctx.destination);
      this.noiseBuffer = this._createNoiseBuffer(2.5);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.78, this.ctx.currentTime, 0.03);
    }
  }

  _createNoiseBuffer(seconds) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * One-shot summon chime for Blue (蒼) — vacuum inward pull
   */
  playBlueSummon() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Deep downward-then-upward gravity pull
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.22);
    osc.frequency.exponentialRampToValueAtTime(130, now + 0.45);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.52);

    // High crystalline shimmer
    const shimmer = ctx.createOscillator();
    const sGain = ctx.createGain();
    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(780, now);
    shimmer.frequency.exponentialRampToValueAtTime(1320, now + 0.3);

    sGain.gain.setValueAtTime(0.001, now);
    sGain.gain.linearRampToValueAtTime(0.09, now + 0.05);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    shimmer.connect(sGain);
    sGain.connect(this.master);
    shimmer.start(now);
    shimmer.stop(now + 0.38);
  }

  /**
   * One-shot summon burst for Red (赫) — pressurized repulsion spark
   */
  playRedSummon() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc2.type = 'square';
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.42);

    osc2.frequency.setValueAtTime(147, now);
    osc2.frequency.exponentialRampToValueAtTime(420, now + 0.14);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.42);
    filter.Q.value = 5;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.48);
    osc2.stop(now + 0.48);
  }

  /**
   * Update continuous ambient humming based on current combo state
   */
  updateLoopState(state, convergeProgress = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const wantBlue = state === 'BLUE';
    const wantRed = state === 'RED';
    const wantConverge = state === 'CONVERGING';

    if (wantBlue && !this.blueLoop) {
      this.blueLoop = this._startHum(82, 164, 520, 0.12, 'sine');
    } else if (!wantBlue && this.blueLoop) {
      this._stopHum(this.blueLoop);
      this.blueLoop = null;
    }

    if (wantRed && !this.redLoop) {
      this.redLoop = this._startHum(110, 165, 680, 0.11, 'sawtooth');
    } else if (!wantRed && this.redLoop) {
      this._stopHum(this.redLoop);
      this.redLoop = null;
    }

    if (wantConverge) {
      if (!this.convergeLoop) {
        this.convergeLoop = this._startHum(95, 190, 900, 0.16, 'sawtooth');
      }
      const p = Math.max(0, Math.min(1, convergeProgress));
      this.convergeLoop.osc1.frequency.setTargetAtTime(95 + p * 180, now, 0.06);
      this.convergeLoop.osc2.frequency.setTargetAtTime(192 + p * 420, now, 0.06);
      this.convergeLoop.filter.frequency.setTargetAtTime(600 + p * 2600, now, 0.06);
      this.convergeLoop.gain.gain.setTargetAtTime(0.14 + p * 0.16, now, 0.06);
    } else if (this.convergeLoop) {
      this._stopHum(this.convergeLoop);
      this.convergeLoop = null;
    }
  }

  _startHum(f1, f2, cutoff, level, type) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = type;
    osc2.type = 'triangle';
    osc1.frequency.value = f1;
    osc2.frequency.value = f2;

    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    filter.Q.value = 3.5;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(level, now + 0.18);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);

    osc1.start(now);
    osc2.start(now);
    return { osc1, osc2, filter, gain };
  }

  _stopHum(loop) {
    const ctx = this.ctx;
    if (!ctx || !loop) return;
    const now = ctx.currentTime;
    loop.gain.gain.cancelScheduledValues(now);
    loop.gain.gain.setTargetAtTime(0.0001, now, 0.06);
    setTimeout(() => {
      try {
        loop.osc1.stop();
        loop.osc2.stop();
        loop.osc1.disconnect();
        loop.osc2.disconnect();
      } catch (_) {}
    }, 260);
  }

  /**
   * Hollow Technique: Purple (虛式「茈」) — snap + spatial tear + massive sub-bass drop
   */
  playHollowPurpleFire() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    this.updateLoopState('IDLE', 0);

    // 1. Crisp finger-snap / spatial crack transient
    const snapSrc = ctx.createBufferSource();
    snapSrc.buffer = this.noiseBuffer;
    const snapFilter = ctx.createBiquadFilter();
    snapFilter.type = 'bandpass';
    snapFilter.frequency.setValueAtTime(2400, now);
    snapFilter.Q.value = 2.2;
    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.55, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    snapSrc.connect(snapFilter);
    snapFilter.connect(snapGain);
    snapGain.connect(this.master);
    snapSrc.start(now);
    snapSrc.stop(now + 0.1);

    // 2. Massive anime sub-bass impact drop (0.04s delay for dramatic breath)
    const dropStart = now + 0.045;
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(155, dropStart);
    sub.frequency.exponentialRampToValueAtTime(34, dropStart + 0.95);
    sub.frequency.exponentialRampToValueAtTime(26, dropStart + 1.85);

    subGain.gain.setValueAtTime(0.001, dropStart);
    subGain.gain.linearRampToValueAtTime(0.85, dropStart + 0.03);
    subGain.gain.exponentialRampToValueAtTime(0.001, dropStart + 1.9);

    sub.connect(subGain);
    subGain.connect(this.master);
    sub.start(dropStart);
    sub.stop(dropStart + 1.95);

    // 3. Dimensional roar (filtered noise swell + decay)
    const roar = ctx.createBufferSource();
    roar.buffer = this.noiseBuffer;
    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'lowpass';
    roarFilter.frequency.setValueAtTime(3600, dropStart);
    roarFilter.frequency.exponentialRampToValueAtTime(220, dropStart + 1.75);
    roarFilter.Q.value = 3.2;

    const roarGain = ctx.createGain();
    roarGain.gain.setValueAtTime(0.001, dropStart);
    roarGain.gain.linearRampToValueAtTime(0.42, dropStart + 0.05);
    roarGain.gain.exponentialRampToValueAtTime(0.001, dropStart + 1.8);

    roar.connect(roarFilter);
    roarFilter.connect(roarGain);
    roarGain.connect(this.master);
    roar.start(dropStart);
    roar.stop(dropStart + 1.85);

    // 4. Doppler-shifting fly-away hollow resonance (pitch drops as orb rockets into distance)
    const freqs = [240, 360, 510, 720];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(f * 1.25, dropStart);
      osc.frequency.exponentialRampToValueAtTime(f * 0.52, dropStart + 1.8);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2400, dropStart);
      lp.frequency.exponentialRampToValueAtTime(240, dropStart + 1.8);

      g.gain.setValueAtTime(0.001, dropStart);
      g.gain.linearRampToValueAtTime(0.068, dropStart + 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, dropStart + 1.85);

      osc.connect(lp);
      lp.connect(g);
      g.connect(this.master);
      osc.start(dropStart);
      osc.stop(dropStart + 1.9);
    });
  }

  /**
   * Delayed distant horizon detonation shock-boom when Hollow Purple hits max depth
   */
  playDistantDetonation() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.95);
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.68, now + 0.025);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    sub.connect(subG);
    subG.connect(this.master);
    sub.start(now);
    sub.stop(now + 1.15);

    const rumble = ctx.createBufferSource();
    rumble.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 1.05);
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0.001, now);
    rg.gain.linearRampToValueAtTime(0.32, now + 0.04);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    rumble.connect(lp);
    lp.connect(rg);
    rg.connect(this.master);
    rumble.start(now);
    rumble.stop(now + 1.15);
  }
}
