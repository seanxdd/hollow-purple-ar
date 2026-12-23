/**
 * High-FPS Canvas 2D Anime VFX Renderer for Jujutsu Kaisen:
 * - Cursed Technique Lapse: Blue (術式順轉「蒼」) — gravitational inward vortex
 * - Cursed Technique Reversal: Red (術式反轉「赫」) — pressurized repulsive blasts
 * - Binary Convergence (蒼 × 赫 融合) — orbiting collision & dimensional cracks
 * - Hollow Technique: Purple (虛式「茈」) — impact frame + 3D perspective blast + lightning
 */

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
];

export class HollowPurpleVFX {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 0;
    this.height = 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.time = 0;
    this.particles = [];
    this.shockwaves = [];
    this.cracks = [];
    this.maxParticles = 240;

    this.showSkeleton = true;
    this.shake = 0;
    this.purpleBurstSeeded = false;

    // Persistent smoothed orb positions in pixel coordinates
    this.bluePos = null;
    this.redPos = null;

    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, Math.floor(rect.width));
    this.height = Math.max(1, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
  }

  setShowSkeleton(show) {
    this.showSkeleton = Boolean(show);
  }

  triggerImpactBurst(nx, ny, power = 1.0) {
    const cx = nx * this.width;
    const cy = ny * this.height;
    this.shake = 28 * power;
    this.purpleBurstSeeded = true;

    // Concentric shockwaves
    this.shockwaves.push(
      { x: cx, y: cy, r: 16, maxR: Math.max(this.width, this.height) * 0.95, alpha: 1.0, width: 12, color: '#ffffff', speed: 1250 },
      { x: cx, y: cy, r: 10, maxR: Math.max(this.width, this.height) * 1.15, alpha: 0.95, width: 22, color: '#c084fc', speed: 920 },
      { x: cx, y: cy, r: 4, maxR: Math.max(this.width, this.height) * 0.78, alpha: 0.9, width: 8, color: '#f0abfc', speed: 680 }
    );

    // Dimensional shatter cracks radiating from blast
    this.cracks = [];
    const crackCount = 10;
    for (let i = 0; i < crackCount; i++) {
      const baseAngle = (i / crackCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const pts = [{ x: cx, y: cy }];
      let x = cx;
      let y = cy;
      let ang = baseAngle;
      const steps = 6 + Math.floor(Math.random() * 4);
      for (let s = 0; s < steps; s++) {
        const len = (35 + Math.random() * 65) * power;
        ang += (Math.random() - 0.5) * 0.52;
        x += Math.cos(ang) * len;
        y += Math.sin(ang) * len;
        pts.push({ x, y });
      }
      this.cracks.push({ pts, life: 1.0, maxLife: 0.85 + Math.random() * 0.45 });
    }

    // Explosive violet / cyan / crimson debris sparks
    for (let i = 0; i < 110; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (140 + Math.random() * 720) * power;
      const palette = ['#ffffff', '#e879f9', '#a855f7', '#7c3aed', '#38bdf8', '#fb7185'];
      this._pushParticle({
        x: cx + (Math.random() - 0.5) * 30,
        y: cy + (Math.random() - 0.5) * 30,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.2 + Math.random() * 5.8,
        life: 0.65 + Math.random() * 1.15,
        maxLife: 1.8,
        color: palette[Math.floor(Math.random() * palette.length)],
        drag: 0.94,
        mode: 'blast'
      });
    }
  }

  _pushParticle(p) {
    if (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }
    p.maxLife = p.life;
    this.particles.push(p);
  }

  render(dt, snap, landmarks = null) {
    const safeDt = Math.min(dt, 0.05);
    this.time += safeDt;

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    // Camera shake transform
    let sx = 0;
    let sy = 0;
    if (this.shake > 0.2) {
      sx = (Math.random() - 0.5) * this.shake * 2;
      sy = (Math.random() - 0.5) * this.shake * 2;
      this.shake *= Math.pow(0.06, safeDt);
    } else {
      this.shake = 0;
    }

    if (snap.state === 'CONVERGING') {
      const tremor = snap.convergeCharge * 6.5;
      sx += (Math.random() - 0.5) * tremor;
      sy += (Math.random() - 0.5) * tremor;
    }

    ctx.translate(sx, sy);

    const minDim = Math.min(this.width, this.height);
    const scale = Math.max(0.7, Math.min(1.45, minDim / 520));
    const ax = snap.anchor.x * this.width;
    const ay = snap.anchor.y * this.height;

    // 1. Atmospheric vignette during convergence / Hollow Purple
    this._drawAtmosphere(ctx, snap);

    // 2. Subtle Cursed Energy Hand Skeleton
    if (this.showSkeleton && landmarks && landmarks.length >= 21) {
      this._drawCursedSkeleton(ctx, landmarks, snap);
    }

    // 3. Technique orbs (Blue / Red / Converging)
    if (snap.state !== 'PURPLE_FIRE') {
      this.purpleBurstSeeded = false;
      this._renderPreBlastOrbs(ctx, safeDt, snap, ax, ay, scale);
    } else {
      this._renderHollowPurpleBlast(ctx, safeDt, snap, scale);
    }

    // 4. Particles, shockwaves, dimensional cracks
    this._updateAndDrawParticles(ctx, safeDt);
    this._updateAndDrawShockwaves(ctx, safeDt);
    this._updateAndDrawCracks(ctx, safeDt);

    // 5. Anime Impact Frame (classic black/white flash on first 110ms of Purple!)
    if (snap.state === 'PURPLE_FIRE' && snap.purpleTimer < 0.14) {
      this._drawImpactFrame(ctx, snap);
    }

    ctx.restore();
  }

  _drawAtmosphere(ctx, snap) {
    let darkAlpha = 0;
    let tint = 'rgba(8, 6, 18, 0.72)';

    if (snap.state === 'CONVERGING') {
      darkAlpha = 0.25 + snap.convergeCharge * 0.42;
      tint = 'rgba(18, 6, 36, 0.85)';
    } else if (snap.state === 'PURPLE_FIRE') {
      const fade = Math.max(0, 1 - snap.purpleProgress * 1.15);
      darkAlpha = 0.62 * fade;
      tint = 'rgba(14, 4, 28, 0.92)';
    } else if (snap.state === 'BLUE' || snap.state === 'RED') {
      darkAlpha = 0.18;
    }

    if (darkAlpha <= 0.01) return;

    const cx = snap.state === 'PURPLE_FIRE'
      ? snap.purpleOrigin.x * this.width
      : snap.anchor.x * this.width;
    const cy = snap.state === 'PURPLE_FIRE'
      ? snap.purpleOrigin.y * this.height
      : snap.anchor.y * this.height;

    const grad = ctx.createRadialGradient(
      cx, cy, Math.min(this.width, this.height) * 0.14,
      cx, cy, Math.max(this.width, this.height) * 0.78
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, tint);

    ctx.save();
    ctx.globalAlpha = darkAlpha;
    ctx.fillStyle = grad;
    ctx.fillRect(-40, -40, this.width + 80, this.height + 80);
    ctx.restore();
  }

  _drawCursedSkeleton(ctx, landmarks, snap) {
    let color = 'rgba(180, 225, 255, 0.42)';
    let glow = '#38bdf8';
    if (snap.state === 'BLUE') {
      color = 'rgba(56, 189, 248, 0.72)';
      glow = '#0ea5e9';
    } else if (snap.state === 'RED') {
      color = 'rgba(251, 113, 133, 0.75)';
      glow = '#f43f5e';
    } else if (snap.state === 'CONVERGING' || snap.state === 'PURPLE_FIRE') {
      color = 'rgba(216, 180, 254, 0.85)';
      glow = '#a855f7';
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.shadowColor = glow;
    ctx.shadowBlur = 10;

    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = landmarks[a];
      const pb = landmarks[b];
      ctx.moveTo(pa.x * this.width, pa.y * this.height);
      ctx.lineTo(pb.x * this.width, pb.y * this.height);
    }
    ctx.stroke();

    // Fingertip energy nodes
    const tips = [4, 8, 12, 16, 20];
    ctx.fillStyle = '#ffffff';
    for (const idx of tips) {
      const p = landmarks[idx];
      ctx.beginPath();
      ctx.arc(p.x * this.width, p.y * this.height, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderPreBlastOrbs(ctx, dt, snap, ax, ay, scale) {
    const showBlue = snap.state === 'BLUE' || snap.blueReady || snap.state === 'CONVERGING';
    const showRed = snap.state === 'RED' || snap.redReady || snap.state === 'CONVERGING';

    const smooth = 1 - Math.exp(-dt * 12);
    const orbitBase = 95 * scale;

    // Calculate target positions for Blue & Red orbs
    let targetBlue = null;
    let targetRed = null;

    if (snap.state === 'CONVERGING') {
      // High-speed binary star spiral closing in!
      const sep = orbitBase * (1.05 - snap.convergeCharge * 0.92);
      const omega = this.time * (5.5 + snap.convergeCharge * 16.0);
      targetBlue = {
        x: ax + Math.cos(omega) * sep,
        y: ay + Math.sin(omega) * sep * 0.72
      };
      targetRed = {
        x: ax - Math.cos(omega) * sep,
        y: ay - Math.sin(omega) * sep * 0.72
      };
    } else {
      if (showBlue) {
        if (snap.state === 'BLUE') {
          targetBlue = { x: ax, y: ay - 28 * scale };
        } else {
          // Hovering on left flank while user summons Red
          targetBlue = {
            x: ax - orbitBase * 0.95 + Math.cos(this.time * 2.6) * 8,
            y: ay - 36 * scale + Math.sin(this.time * 3.1) * 10
          };
        }
      }
      if (showRed) {
        if (snap.state === 'RED') {
          targetRed = { x: ax, y: ay - 28 * scale };
        } else {
          // Hovering on right flank
          targetRed = {
            x: ax + orbitBase * 0.95 + Math.sin(this.time * 2.8) * 8,
            y: ay - 36 * scale + Math.cos(this.time * 3.0) * 10
          };
        }
      }
    }

    if (targetBlue) {
      if (!this.bluePos) this.bluePos = { ...targetBlue };
      this.bluePos.x += (targetBlue.x - this.bluePos.x) * smooth;
      this.bluePos.y += (targetBlue.y - this.bluePos.y) * smooth;
    } else {
      this.bluePos = null;
    }

    if (targetRed) {
      if (!this.redPos) this.redPos = { ...targetRed };
      this.redPos.x += (targetRed.x - this.redPos.x) * smooth;
      this.redPos.y += (targetRed.y - this.redPos.y) * smooth;
    } else {
      this.redPos = null;
    }

    // Draw Blue Orb (蒼) — gravitational inward suction
    if (this.bluePos) {
      const intensity = snap.blueReady ? 1 : Math.max(0.25, snap.blueCharge);
      const radius = (22 + intensity * 26) * scale * (snap.state === 'CONVERGING' ? 0.92 : 1);
      this._drawBlueOrb(ctx, this.bluePos.x, this.bluePos.y, radius, intensity);

      // Spawn inward suction particles
      if (Math.random() < 0.72) {
        const ang = Math.random() * Math.PI * 2;
        const dist = radius * (2.2 + Math.random() * 1.8);
        const px = this.bluePos.x + Math.cos(ang) * dist;
        const py = this.bluePos.y + Math.sin(ang) * dist;
        const speed = 130 + Math.random() * 140;
        this._pushParticle({
          x: px,
          y: py,
          vx: -Math.cos(ang) * speed - Math.sin(ang) * speed * 0.45,
          vy: -Math.sin(ang) * speed + Math.cos(ang) * speed * 0.45,
          size: 1.8 + Math.random() * 2.6,
          life: 0.38 + Math.random() * 0.22,
          color: Math.random() > 0.3 ? '#38bdf8' : '#e0f2fe',
          drag: 0.98,
          mode: 'blue'
        });
      }
    }

    // Draw Red Orb (赫) — pressurized outward repulsion
    if (this.redPos) {
      const intensity = snap.redReady ? 1 : Math.max(0.25, snap.redCharge);
      const radius = (20 + intensity * 25) * scale * (snap.state === 'CONVERGING' ? 0.92 : 1);
      this._drawRedOrb(ctx, this.redPos.x, this.redPos.y, radius, intensity);

      // Spawn outward repulsive embers
      if (Math.random() < 0.78) {
        const ang = Math.random() * Math.PI * 2;
        const speed = 110 + Math.random() * 210;
        this._pushParticle({
          x: this.redPos.x + Math.cos(ang) * radius * 0.35,
          y: this.redPos.y + Math.sin(ang) * radius * 0.35,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          size: 2.0 + Math.random() * 3.0,
          life: 0.32 + Math.random() * 0.25,
          color: Math.random() > 0.3 ? '#fb7185' : '#ffe4e6',
          drag: 0.93,
          mode: 'red'
        });
      }
    }

    // Convergence core & violent arcs between Blue and Red
    if (snap.state === 'CONVERGING' && this.bluePos && this.redPos) {
      const p = snap.convergeCharge;
      const mx = (this.bluePos.x + this.redPos.x) / 2;
      const my = (this.bluePos.y + this.redPos.y) / 2;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Violent plasma lightning bridging Blue & Red
      const boltCount = 2 + Math.floor(p * 4);
      for (let i = 0; i < boltCount; i++) {
        this._drawLightning(
          ctx,
          this.bluePos.x, this.bluePos.y,
          this.redPos.x, this.redPos.y,
          18 + p * 30,
          i % 2 === 0 ? '#e879f9' : '#ffffff',
          1.6 + p * 1.8
        );
      }

      // Emerging unstable purple singularity at center
      const coreR = (14 + p * 46) * scale * (0.94 + Math.sin(this.time * 42) * 0.08);
      const grad = ctx.createRadialGradient(mx, my, 0, mx, my, coreR * 2.2);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.24, '#f5d0fe');
      grad.addColorStop(0.5, 'rgba(168, 85, 247, 0.92)');
      grad.addColorStop(0.8, 'rgba(88, 28, 135, 0.45)');
      grad.addColorStop(1, 'rgba(88, 28, 135, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(mx, my, coreR * 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Speed convergence rings
      ctx.strokeStyle = `rgba(232, 121, 249, ${0.35 + p * 0.5})`;
      ctx.lineWidth = 2.2;
      const ringR = coreR * (2.6 - ((this.time * 2.8) % 1) * 1.8);
      ctx.beginPath();
      ctx.arc(mx, my, ringR, 0, Math.PI * 2);
      ctx.stroke();

      // Radial speed lines when charge > 55% (Ready to release!)
      if (p > 0.55) {
        const lineAlpha = (p - 0.55) / 0.45;
        ctx.strokeStyle = `rgba(243, 232, 255, ${lineAlpha * 0.42})`;
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2 + this.time * 1.2;
          const r1 = coreR * 1.6 + Math.sin(this.time * 20 + i) * 10;
          const r2 = Math.max(this.width, this.height) * 0.65;
          ctx.beginPath();
          ctx.moveTo(mx + Math.cos(ang) * r1, my + Math.sin(ang) * r1);
          ctx.lineTo(mx + Math.cos(ang) * r2, my + Math.sin(ang) * r2);
          ctx.stroke();
        }
      }

      ctx.restore();
    }
  }

  _drawBlueOrb(ctx, x, y, r, intensity) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const pulse = 1 + Math.sin(this.time * 14) * 0.06;
    const rad = r * pulse;

    // Outer deep gravitational halo
    const outer = ctx.createRadialGradient(x, y, rad * 0.1, x, y, rad * 2.7);
    outer.addColorStop(0, '#ffffff');
    outer.addColorStop(0.22, '#bae6fd');
    outer.addColorStop(0.45, 'rgba(14, 165, 233, 0.92)');
    outer.addColorStop(0.75, 'rgba(29, 78, 216, 0.42)');
    outer.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.arc(x, y, rad * 2.7, 0, Math.PI * 2);
    ctx.fill();

    // Tilted swirling accretion rings
    for (let i = 0; i < 2; i++) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(this.time * (i === 0 ? 4.2 : -3.4) + i * 1.1);
      ctx.scale(1, 0.42);
      ctx.strokeStyle = i === 0 ? 'rgba(186, 230, 253, 0.85)' : 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, rad * (1.28 + i * 0.24), 0, Math.PI * 1.65);
      ctx.stroke();
      ctx.restore();
    }

    // Micro blue lightning arcs around rim
    if (intensity > 0.5 && Math.random() < 0.55) {
      const a1 = Math.random() * Math.PI * 2;
      const a2 = a1 + 0.9 + Math.random() * 1.2;
      this._drawLightning(
        ctx,
        x + Math.cos(a1) * rad * 1.15,
        y + Math.sin(a1) * rad * 1.15,
        x + Math.cos(a2) * rad * 1.15,
        y + Math.sin(a2) * rad * 1.15,
        14,
        '#7dd3fc',
        1.5
      );
    }

    ctx.restore();
  }

  _drawRedOrb(ctx, x, y, r, intensity) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const pulse = 1 + Math.sin(this.time * 22) * 0.08;
    const rad = r * pulse;

    const outer = ctx.createRadialGradient(x, y, rad * 0.08, x, y, rad * 2.8);
    outer.addColorStop(0, '#ffffff');
    outer.addColorStop(0.24, '#fecdd3');
    outer.addColorStop(0.48, 'rgba(244, 63, 94, 0.95)');
    outer.addColorStop(0.76, 'rgba(159, 18, 57, 0.48)');
    outer.addColorStop(1, 'rgba(69, 10, 10, 0)');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.arc(x, y, rad * 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Expanding repulsive pressure wave ring
    const wavePhase = (this.time * 2.2) % 1;
    ctx.strokeStyle = `rgba(255, 160, 178, ${(1 - wavePhase) * 0.78 * intensity})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(x, y, rad * (0.7 + wavePhase * 2.1), 0, Math.PI * 2);
    ctx.stroke();

    // High-voltage crimson arcs
    if (intensity > 0.5 && Math.random() < 0.65) {
      const a = Math.random() * Math.PI * 2;
      this._drawLightning(
        ctx,
        x, y,
        x + Math.cos(a) * rad * 2.1,
        y + Math.sin(a) * rad * 2.1,
        16,
        '#fda4af',
        1.7
      );
    }

    ctx.restore();
  }

  _renderHollowPurpleBlast(ctx, dt, snap, scale) {
    const t = snap.purpleProgress; // 0..1
    const power = snap.purplePower || 1.0;

    // 3D perspective launch: starts at hand origin and surges slightly toward center/camera!
    const ox = snap.purpleOrigin.x * this.width;
    const oy = snap.purpleOrigin.y * this.height;
    const cx = ox + (this.width * 0.5 - ox) * Math.min(1, t * 1.4);
    const cy = oy + (this.height * 0.46 - oy) * Math.min(1, t * 1.4);

    // Growth curve: explosive surge, hold massive, then dissolve into void
    let growth = 0;
    let alpha = 1;
    if (t < 0.14) {
      growth = 0.25 + (t / 0.14) * 0.95;
    } else if (t < 0.68) {
      const mid = (t - 0.14) / 0.54;
      growth = 1.2 + Math.sin(mid * Math.PI * 0.5) * 0.85;
    } else {
      const end = (t - 0.68) / 0.32;
      growth = 2.05 + end * 0.45;
      alpha = Math.max(0, 1 - end * end);
    }

    const baseR = Math.min(this.width, this.height) * 0.21 * growth * power;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = 'lighter';

    // 1. Massive outer void aura
    const outerGrad = ctx.createRadialGradient(cx, cy, baseR * 0.15, cx, cy, baseR * 2.35);
    outerGrad.addColorStop(0, '#ffffff');
    outerGrad.addColorStop(0.24, '#f5d0fe');
    outerGrad.addColorStop(0.46, 'rgba(192, 38, 211, 0.95)');
    outerGrad.addColorStop(0.68, 'rgba(109, 40, 217, 0.72)');
    outerGrad.addColorStop(0.86, 'rgba(59, 7, 100, 0.32)');
    outerGrad.addColorStop(1, 'rgba(15, 5, 30, 0)');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, baseR * 2.35, 0, Math.PI * 2);
    ctx.fill();

    // 2. Churning dual-spiral imaginary mass plasma rings
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      const dir = i % 2 === 0 ? 1 : -1;
      ctx.rotate(this.time * (3.2 + i * 1.4) * dir + i * 0.8);
      ctx.scale(1, 0.46 + (i % 2) * 0.22);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(240, 171, 252, 0.78)' : 'rgba(167, 139, 250, 0.72)';
      ctx.lineWidth = (3.5 - i * 0.5) * scale;
      ctx.beginPath();
      ctx.arc(0, 0, baseR * (0.85 + i * 0.18), 0, Math.PI * 1.55);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Blinding white-violet core with slight unstable jitter
    const coreGrad = ctx.createRadialGradient(
      cx + (Math.random() - 0.5) * 6,
      cy + (Math.random() - 0.5) * 6,
      0,
      cx,
      cy,
      baseR * 0.72
    );
    coreGrad.addColorStop(0, '#ffffff');
    coreGrad.addColorStop(0.55, '#fae8ff');
    coreGrad.addColorStop(0.88, 'rgba(168, 85, 247, 0.85)');
    coreGrad.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, baseR * 0.72, 0, Math.PI * 2);
    ctx.fill();

    // 4. Violent jagged purple/white lightning tendrils lashing out
    const bolts = t < 0.65 ? 9 : 4;
    for (let i = 0; i < bolts; i++) {
      const ang = Math.random() * Math.PI * 2;
      const startR = baseR * (0.45 + Math.random() * 0.35);
      const endR = baseR * (1.45 + Math.random() * 1.15);
      this._drawLightning(
        ctx,
        cx + Math.cos(ang) * startR,
        cy + Math.sin(ang) * startR,
        cx + Math.cos(ang + (Math.random() - 0.5) * 0.45) * endR,
        cy + Math.sin(ang + (Math.random() - 0.5) * 0.45) * endR,
        28 * scale,
        i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? '#e879f9' : '#a855f7',
        2.0 + Math.random() * 2.2
      );
    }

    // 5. Continuous swirling void embers during blast
    if (t < 0.72) {
      for (let i = 0; i < 3; i++) {
        const ang = Math.random() * Math.PI * 2;
        const speed = 220 + Math.random() * 440;
        this._pushParticle({
          x: cx + Math.cos(ang) * baseR * 0.65,
          y: cy + Math.sin(ang) * baseR * 0.65,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          size: 2.2 + Math.random() * 4.5,
          life: 0.45 + Math.random() * 0.45,
          color: Math.random() > 0.4 ? '#e879f9' : '#c4b5fd',
          drag: 0.94,
          mode: 'blast'
        });
      }
    }

    // 6. Subtle floating kanji watermark 「茈」 inside the blast peak
    if (t > 0.08 && t < 0.58) {
      const kAlpha = Math.sin(((t - 0.08) / 0.5) * Math.PI) * 0.36;
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.font = `700 ${Math.floor(baseR * 1.05)}px "Noto Serif TC", "Songti TC", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = `rgba(255, 255, 255, ${kAlpha})`;
      ctx.shadowColor = '#a855f7';
      ctx.shadowBlur = 24;
      ctx.fillText('茈', cx, cy + 4);
      ctx.restore();
    }

    ctx.restore();
  }

  _drawImpactFrame(ctx, snap) {
    const t = snap.purpleTimer;
    ctx.save();
    if (t < 0.055) {
      // Crisp anime pure-white flash
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.fillRect(-40, -40, this.width + 80, this.height + 80);
    } else if (t < 0.11) {
      // High-contrast ink-black inverted anime impact frame with stark white radial lines!
      ctx.fillStyle = 'rgba(8, 3, 18, 0.78)';
      ctx.fillRect(-40, -40, this.width + 80, this.height + 80);

      const cx = snap.purpleOrigin.x * this.width;
      const cy = snap.purpleOrigin.y * this.height;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * 45, cy + Math.sin(ang) * 45);
        ctx.lineTo(cx + Math.cos(ang) * Math.max(this.width, this.height), cy + Math.sin(ang) * Math.max(this.width, this.height));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawLightning(ctx, x1, y1, x2, y2, displace, color, lineWidth) {
    const pts = [{ x: x1, y: y1 }, { x: x2, y: y2 }];
    const subdivisions = 4;
    let d = displace;

    for (let s = 0; s < subdivisions; s++) {
      const next = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const mx = (a.x + b.x) / 2 + (Math.random() - 0.5) * d;
        const my = (a.y + b.y) / 2 + (Math.random() - 0.5) * d;
        next.push({ x: mx, y: my }, b);
      }
      pts.length = 0;
      pts.push(...next);
      d *= 0.55;
    }

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  _updateAndDrawParticles(ctx, dt) {
    if (this.particles.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      const dragFactor = Math.pow(p.drag || 0.95, dt * 60);
      p.vx *= dragFactor;
      p.vy *= dragFactor;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const ratio = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = ratio;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + ratio * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _updateAndDrawShockwaves(ctx, dt) {
    if (this.shockwaves.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const w = this.shockwaves[i];
      w.r += w.speed * dt;
      w.alpha = Math.max(0, 1 - w.r / w.maxR);
      if (w.alpha <= 0.01) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = w.color;
      ctx.globalAlpha = w.alpha;
      ctx.lineWidth = Math.max(1, w.width * w.alpha);
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _updateAndDrawCracks(ctx, dt) {
    if (this.cracks.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let i = this.cracks.length - 1; i >= 0; i--) {
      const c = this.cracks[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.cracks.splice(i, 1);
        continue;
      }
      const alpha = Math.min(1, c.life / c.maxLife);
      ctx.strokeStyle = `rgba(245, 208, 254, ${alpha * 0.9})`;
      ctx.lineWidth = 2.4 * alpha;
      ctx.shadowColor = '#c084fc';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(c.pts[0].x, c.pts[0].y);
      for (let j = 1; j < c.pts.length; j++) {
        ctx.lineTo(c.pts[j].x, c.pts[j].y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}
