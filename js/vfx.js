/**
 * Dual-Layer Anime VFX Composer for Hollow Purple (虛式「茈」) — 3D Forward Launch Edition:
 * - Layer 1 (WebGL GPU Shader): Live camera gravitational lensing, 3D conical erasure wake beam,
 *   speeding turbulent Hollow Purple orb shrinking into depth, and distant horizon detonation dome.
 * - Layer 2 (2D Additive Electric Overlay): Perspective-tilted supersonic wake rings pinned along
 *   the flight trajectory, trailing forked lightning crackling back along the wake, motion sparks,
 *   and subtle dark rubble specks.
 */

import { AnimeShaderRenderer } from './shader.js?v=10';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
];

export class HollowPurpleVFX {
  constructor(glCanvas, overlayCanvas) {
    this.glRenderer = new AnimeShaderRenderer(glCanvas);
    this.canvas = overlayCanvas;
    this.ctx = overlayCanvas.getContext('2d');
    this.width = 1;
    this.height = 1;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.time = 0;
    this.showSkeleton = true;
    this.shake = 0;

    this.blueNorm = { x: 0.5, y: 0.45 };
    this.redNorm = { x: 0.5, y: 0.45 };
    this.hasBluePos = false;
    this.hasRedPos = false;

    this.sparks = [];
    this.debris = [];
    this.rings = [];      // Flat screen-space shockwaves (muzzle & detonation)
    this.wakeRings = [];  // 3D perspective-tilted sonic boom rings along flight path
    this.lastWakeRingT = -1;

    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w !== this.width || h !== this.height || dpr !== this.dpr || this.canvas.width !== Math.floor(w * dpr)) {
      this.width = w;
      this.height = h;
      this.dpr = dpr;
      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
    }
    this.glRenderer.resize();
  }

  setShowSkeleton(show) {
    this.showSkeleton = Boolean(show);
  }

  /**
   * Muzzle ignition recoil burst right at the user's hand as Hollow Purple launches forward!
   */
  triggerImpactBurst(nx, ny, power = 1.0) {
    const cx = nx * this.width;
    const cy = ny * this.height;
    this.shake = 22 * power;
    this.lastWakeRingT = 0.06;

    // Sharp muzzle launch shockwaves at hand
    this.rings.push(
      { x: cx, y: cy, r: 16, maxR: Math.max(this.width, this.height) * 0.72, speed: 1380, w: 3.4, color: '#ffffff' },
      { x: cx, y: cy, r: 10, maxR: Math.max(this.width, this.height) * 0.88, speed: 980, w: 5.0, color: '#d8b4fe' }
    );

    // Muzzle recoil sparks blasting outward from hand
    const palette = ['#ffffff', '#f5d0fe', '#d946ef', '#a855f7', '#38bdf8', '#fb7185'];
    for (let i = 0; i < 80; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (180 + Math.random() * 820) * power;
      this._pushSpark({
        x: cx + Math.cos(ang) * 14,
        y: cy + Math.sin(ang) * 14,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 1.0 + Math.random() * 2.2,
        tail: 0.048,
        color: palette[i % palette.length],
        life: 0.4 + Math.random() * 0.85,
        drag: 0.93
      });
    }

    // Small rubble specks kicked up by launch recoil
    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (150 + Math.random() * 440) * power;
      const poly = this._makePoly();
      this.debris.push({
        x: cx + Math.cos(ang) * 26,
        y: cy + Math.sin(ang) * 26,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.2 + Math.random() * 4.5,
        grow: 0.65,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 16,
        poly,
        life: 0.5 + Math.random() * 0.75,
        maxLife: 1.2
      });
    }
  }

  /**
   * Distant horizon impact detonation when the launched orb hits maximum Z depth!
   */
  triggerDistantDetonation(tx, ty, power = 1.0) {
    const cx = tx * this.width;
    const cy = ty * this.height;
    this.shake = 16 * power;

    this.rings.push(
      { x: cx, y: cy, r: 8, maxR: Math.max(this.width, this.height) * 0.85, speed: 1050, w: 3.5, color: '#ffffff' },
      { x: cx, y: cy, r: 6, maxR: Math.max(this.width, this.height) * 1.0, speed: 780, w: 5.5, color: '#c084fc' }
    );

    const palette = ['#ffffff', '#f5d0fe', '#e879f9', '#a855f7'];
    for (let i = 0; i < 75; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (140 + Math.random() * 640) * power;
      this._pushSpark({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 1.0 + Math.random() * 2.0,
        tail: 0.045,
        color: palette[i % palette.length],
        life: 0.45 + Math.random() * 0.85,
        drag: 0.94
      });
    }
  }

  _makePoly() {
    const sides = 4 + Math.floor(Math.random() * 2);
    const poly = [];
    for (let k = 0; k < sides; k++) {
      const pa = (k / sides) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const pr = 0.5 + Math.random() * 0.5;
      poly.push({ x: Math.cos(pa) * pr, y: Math.sin(pa) * pr });
    }
    return poly;
  }

  _pushSpark(s) {
    if (this.sparks.length > 220) this.sparks.shift();
    s.maxLife = s.life;
    this.sparks.push(s);
  }

  render(dt, snap, landmarks = null, videoInfo = {}) {
    this.resize();
    const safeDt = Math.min(dt, 0.05);
    this.time += safeDt;

    // Camera shake
    let shakePxX = 0;
    let shakePxY = 0;
    if (this.shake > 0.25) {
      shakePxX = (Math.random() - 0.5) * this.shake * 2;
      shakePxY = (Math.random() - 0.5) * this.shake * 2;
      this.shake *= Math.pow(0.045, safeDt);
    } else {
      this.shake = 0;
    }

    if (snap.state === 'CONVERGING') {
      const tremor = snap.convergeCharge * 6.0;
      shakePxX += (Math.random() - 0.5) * tremor;
      shakePxY += (Math.random() - 0.5) * tremor;
    }

    // Pre-launch Blue & Red positions — locked directly onto Index (#8) & Middle (#12) fingertips!
    const aspect = this.width / Math.max(1, this.height);
    const orbitY = 0.11;
    const orbitX = orbitY / Math.max(0.55, aspect);
    const smooth = 1 - Math.exp(-safeDt * (snap.state === 'CONVERGING' ? 14 : 26));

    const showBlue = snap.state === 'BLUE' || snap.blueReady || snap.state === 'CONVERGING';
    const showRed = snap.state === 'RED' || snap.redReady || snap.state === 'CONVERGING';

    let targetBlue = null;
    let targetRed = null;

    if (snap.state === 'CONVERGING') {
      const sep = 0.95 - snap.convergeCharge * 0.88;
      const omega = this.time * (6.4 + snap.convergeCharge * 17.5);
      targetBlue = {
        x: snap.anchor.x + Math.cos(omega) * orbitX * sep,
        y: snap.anchor.y - 0.03 + Math.sin(omega) * orbitY * 0.6 * sep
      };
      targetRed = {
        x: snap.anchor.x - Math.cos(omega) * orbitX * sep,
        y: snap.anchor.y - 0.03 - Math.sin(omega) * orbitY * 0.6 * sep
      };
    } else {
      if (showBlue) {
        targetBlue = snap.indexTip
          ? { x: snap.indexTip.x, y: snap.indexTip.y }
          : { x: snap.anchor.x, y: snap.anchor.y - 0.04 };
      }
      if (showRed) {
        targetRed = snap.middleTip
          ? { x: snap.middleTip.x, y: snap.middleTip.y }
          : { x: snap.anchor.x, y: snap.anchor.y - 0.04 };
      }
    }

    if (targetBlue) {
      if (!this.hasBluePos) {
        this.blueNorm = { ...targetBlue };
        this.hasBluePos = true;
      } else {
        this.blueNorm.x += (targetBlue.x - this.blueNorm.x) * smooth;
        this.blueNorm.y += (targetBlue.y - this.blueNorm.y) * smooth;
      }
    } else {
      this.hasBluePos = false;
    }

    if (targetRed) {
      if (!this.hasRedPos) {
        this.redNorm = { ...targetRed };
        this.hasRedPos = true;
      } else {
        this.redNorm.x += (targetRed.x - this.redNorm.x) * smooth;
        this.redNorm.y += (targetRed.y - this.redNorm.y) * smooth;
      }
    } else {
      this.hasRedPos = false;
    }

    const blueStr = showBlue ? (snap.blueReady ? 1 : Math.max(0.28, snap.blueCharge)) : 0;
    const redStr = showRed ? (snap.redReady ? 1 : Math.max(0.28, snap.redCharge)) : 0;

    // 3-frame anime impact flash at launch (0..135ms)
    let impactPhase = 0;
    if (snap.state === 'PURPLE_FIRE') {
      if (snap.purpleTimer < 0.045) impactPhase = 1;
      else if (snap.purpleTimer < 0.092) impactPhase = 2;
      else if (snap.purpleTimer < 0.135) impactPhase = 3;
    }

    // Compute 3D Forward Launch trajectory: origin -> target across z = 0..1!
    let purpleZ = 0;
    let purplePos = { x: snap.anchor.x, y: snap.anchor.y - 0.03 };
    let centerPos = { x: snap.anchor.x, y: snap.anchor.y - 0.03 };

    if (snap.state === 'PURPLE_FIRE') {
      const t = snap.purpleProgress;
      const origin = snap.purpleOrigin;
      const target = snap.purpleTarget || { x: 0.5, y: 0.3 };
      centerPos = origin;

      // Rocket forward from t = 0.07 to t = 0.68 with explosive ballistic acceleration!
      if (t <= 0.07) {
        purpleZ = 0;
      } else if (t < 0.68) {
        const u = (t - 0.07) / 0.61;
        purpleZ = Math.pow(u, 0.72);
      } else {
        purpleZ = 1.0;
      }

      purplePos = {
        x: origin.x + (target.x - origin.x) * purpleZ,
        y: origin.y + (target.y - origin.y) * purpleZ
      };
    } else if (this.hasBluePos && this.hasRedPos && snap.state === 'CONVERGING') {
      centerPos = {
        x: (this.blueNorm.x + this.redNorm.x) * 0.5,
        y: (this.blueNorm.y + this.redNorm.y) * 0.5
      };
      purplePos = centerPos;
    }

    // === LAYER 1: GPU SHADER (Warped Camera + 3D Wake Tunnel + Speeding Orb + Horizon Detonation) ===
    this.glRenderer.render({
      video: videoInfo.video || null,
      cameraActive: Boolean(videoInfo.cameraActive),
      mirrored: Boolean(videoInfo.mirrored),
      time: this.time,
      bluePos: this.blueNorm,
      blueStr: snap.state === 'PURPLE_FIRE' ? 0 : blueStr,
      redPos: this.redNorm,
      redStr: snap.state === 'PURPLE_FIRE' ? 0 : redStr,
      centerPos,
      purplePos,
      purpleZ,
      converge: snap.state === 'CONVERGING' ? snap.convergeCharge : 0,
      purpleT: snap.state === 'PURPLE_FIRE' ? snap.purpleProgress : 0,
      purplePower: snap.purplePower || 1.0,
      impactPhase,
      shakeX: shakePxX / Math.max(1, this.width),
      shakeY: shakePxY / Math.max(1, this.height)
    });

    // === LAYER 2: 3D SONIC BOOM WAKE RINGS, TRAILING LIGHTNING, SPARKS & SKELETON ===
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.translate(shakePxX, shakePxY);

    const scale = Math.max(0.7, Math.min(1.35, Math.min(this.width, this.height) / 520));

    if (this.showSkeleton && landmarks && landmarks.length >= 21 && impactPhase === 0) {
      this._drawCursedSkeleton(ctx, landmarks, snap);
    }

    const bx = this.blueNorm.x * this.width;
    const by = this.blueNorm.y * this.height;
    const rx = this.redNorm.x * this.width;
    const ry = this.redNorm.y * this.height;

    if (snap.state !== 'PURPLE_FIRE') {
      this.lastWakeRingT = -1;

      if (blueStr > 0.1) {
        for (let k = 0; k < 2; k++) {
          if (Math.random() < 0.72) {
            const ang = Math.random() * Math.PI * 2;
            const dist = (55 + Math.random() * 85) * scale;
            const spd = 175 + Math.random() * 165;
            this._pushSpark({
              x: bx + Math.cos(ang) * dist,
              y: by + Math.sin(ang) * dist,
              vx: -Math.cos(ang) * spd - Math.sin(ang) * spd * 0.5,
              vy: -Math.sin(ang) * spd + Math.cos(ang) * spd * 0.5,
              size: 1.0 + Math.random() * 1.6,
              tail: 0.045,
              color: Math.random() > 0.35 ? '#7dd3fc' : '#ffffff',
              life: 0.3 + Math.random() * 0.16,
              drag: 0.98
            });
          }
        }
        if (blueStr > 0.5 && Math.random() < 0.55) {
          const a1 = Math.random() * Math.PI * 2;
          const a2 = a1 + 0.9 + Math.random() * 1.3;
          const rr = (34 + Math.random() * 16) * scale;
          this._drawElectricArc(
            ctx,
            bx + Math.cos(a1) * rr, by + Math.sin(a1) * rr,
            bx + Math.cos(a2) * rr, by + Math.sin(a2) * rr,
            15 * scale, '#38bdf8', 1.35, false
          );
        }
      }

      if (redStr > 0.1) {
        for (let k = 0; k < 2; k++) {
          if (Math.random() < 0.78) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 160 + Math.random() * 310;
            this._pushSpark({
              x: rx + Math.cos(ang) * 10,
              y: ry + Math.sin(ang) * 10,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              size: 1.1 + Math.random() * 1.8,
              tail: 0.042,
              color: Math.random() > 0.35 ? '#fb7185' : '#ffe4e6',
              life: 0.25 + Math.random() * 0.22,
              drag: 0.93
            });
          }
        }
        if (redStr > 0.5 && Math.random() < 0.65) {
          const a = Math.random() * Math.PI * 2;
          this._drawElectricArc(
            ctx,
            rx, ry,
            rx + Math.cos(a) * (46 + Math.random() * 44) * scale,
            ry + Math.sin(a) * (46 + Math.random() * 44) * scale,
            16 * scale, '#ff2a4b', 1.4, true
          );
        }
      }

      // Subtle crackling resonance jumping between Index Finger (蒼) & Middle Finger (赫) when both are active!
      if (blueStr > 0.6 && redStr > 0.6 && snap.state !== 'CONVERGING' && Math.random() < 0.35) {
        this._drawElectricArc(
          ctx,
          bx, by,
          rx, ry,
          14 * scale,
          Math.random() > 0.5 ? '#c084fc' : '#e879f9',
          1.15,
          false
        );
      }

      if (snap.state === 'CONVERGING') {
        const p = snap.convergeCharge;
        const cx = centerPos.x * this.width;
        const cy = centerPos.y * this.height;
        const bridges = 2 + Math.floor(p * 4);
        for (let i = 0; i < bridges; i++) {
          this._drawElectricArc(
            ctx, bx, by, rx, ry,
            (18 + p * 32) * scale,
            i % 3 === 0 ? '#38bdf8' : i % 3 === 1 ? '#fb7185' : '#e879f9',
            1.4 + p * 0.9,
            true
          );
        }
        if (p > 0.5) {
          this._drawSpeedLines(ctx, cx, cy, (p - 0.5) / 0.5, 'rgba(245, 208, 254, 0.32)', 22);
        }
      }
    } else {
      // === HOLLOW PURPLE 3D FORWARD FLIGHT OVERLAY ===
      const t = snap.purpleProgress;
      const ox = centerPos.x * this.width;
      const oy = centerPos.y * this.height;
      const px = purplePos.x * this.width;
      const py = purplePos.y * this.height;
      const persp = 1.0 / (1.0 + purpleZ * 2.85);
      const rPx = this.height * 0.145 * persp * Math.min(1.22, snap.purplePower || 1);
      const flightAngle = Math.atan2(py - oy, px - ox);

      // Spawn perspective-tilted 3D Sonic Boom Rings along the flight tunnel!
      if (t >= 0.08 && t < 0.66 && t - this.lastWakeRingT >= 0.055) {
        this.lastWakeRingT = t;
        this.wakeRings.push({
          x: px,
          y: py,
          r: rPx * 0.85,
          maxR: rPx * 3.1,
          speed: (260 + 220 * persp) * scale,
          tiltAngle: flightAngle + Math.PI * 0.5,
          squash: 0.42 + purpleZ * 0.18, // Perspective ellipse squash
          w: Math.max(1.0, 2.8 * persp),
          life: 0.48,
          maxLife: 0.48,
          color: Math.random() > 0.35 ? '#e879f9' : '#ffffff'
        });
      }

      // While flying forward (t < 0.68): orbital rings + crackling lightning back along wake!
      if (t < 0.68 && impactPhase === 0) {
        // Spinning orbital rings shrinking with orb perspective
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.82;
        for (let i = 0; i < 2; i++) {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(this.time * (i === 0 ? 5.6 : -4.8) + i * 1.2);
          ctx.scale(1, 0.38 + i * 0.16);
          ctx.strokeStyle = i === 0 ? '#ffffff' : '#e879f9';
          ctx.shadowColor = '#c084fc';
          ctx.shadowBlur = 12;
          ctx.lineWidth = Math.max(0.9, (2.2 - i * 0.5) * persp * scale);
          ctx.beginPath();
          ctx.arc(0, 0, rPx * (1.12 + i * 0.18), 0, Math.PI * 1.4);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();

        // Trailing forked lightning whipping back from the speeding orb along its flight path!
        const trailX = px + (ox - px) * 0.48;
        const trailY = py + (oy - py) * 0.48;
        for (let i = 0; i < 3; i++) {
          const jitter = rPx * 1.45;
          this._drawElectricArc(
            ctx,
            px + (Math.random() - 0.5) * rPx * 0.7,
            py + (Math.random() - 0.5) * rPx * 0.7,
            trailX + (Math.random() - 0.5) * jitter,
            trailY + (Math.random() - 0.5) * jitter,
            18 * persp * scale,
            i === 0 ? '#e879f9' : '#a855f7',
            Math.max(0.9, 1.7 * persp),
            true
          );
        }

        // Local surface crackling arcs around speeding orb
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * Math.PI * 2;
          this._drawElectricArc(
            ctx,
            px + Math.cos(a) * rPx * 0.7,
            py + Math.sin(a) * rPx * 0.7,
            px + Math.cos(a) * rPx * 1.85,
            py + Math.sin(a) * rPx * 1.85,
            16 * persp * scale,
            '#d946ef',
            Math.max(0.85, 1.45 * persp),
            false
          );
        }

        // Wake sparks streaming backward from speeding orb
        for (let k = 0; k < 3; k++) {
          const spread = (Math.random() - 0.5) * 1.1;
          const backAng = flightAngle + Math.PI + spread;
          const spd = (140 + Math.random() * 320) * persp;
          this._pushSpark({
            x: px + (Math.random() - 0.5) * rPx * 0.9,
            y: py + (Math.random() - 0.5) * rPx * 0.9,
            vx: Math.cos(backAng) * spd,
            vy: Math.sin(backAng) * spd,
            size: Math.max(0.8, (1.1 + Math.random() * 1.6) * persp),
            tail: 0.055,
            color: Math.random() > 0.35 ? '#f0abfc' : '#ffffff',
            life: 0.35 + Math.random() * 0.4,
            drag: 0.94
          });
        }
      } else if (t >= 0.68 && t < 0.92) {
        // Distant horizon detonation lightning arcs!
        const detProgress = (t - 0.68) / 0.24;
        const detR = this.height * (0.08 + detProgress * 0.18);
        for (let i = 0; i < 4; i++) {
          const a = Math.random() * Math.PI * 2;
          this._drawElectricArc(
            ctx,
            px, py,
            px + Math.cos(a) * detR * (0.9 + Math.random() * 0.6),
            py + Math.sin(a) * detR * (0.9 + Math.random() * 0.6),
            22 * scale,
            i % 2 === 0 ? '#e879f9' : '#a855f7',
            1.4 * (1 - detProgress * 0.5),
            true
          );
        }
      }

      if (t < 0.2 && impactPhase === 0) {
        this._drawSpeedLines(ctx, ox, oy, 1 - t / 0.2, 'rgba(255, 255, 255, 0.26)', 26);
      }
    }

    this._drawWakeRings(ctx, safeDt);
    this._drawRings(ctx, safeDt);
    this._drawDebris(ctx, safeDt);
    this._drawSparks(ctx, safeDt);

    ctx.restore();
  }

  _drawWakeRings(ctx, dt) {
    if (this.wakeRings.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = this.wakeRings.length - 1; i >= 0; i--) {
      const wr = this.wakeRings[i];
      wr.life -= dt;
      wr.r += wr.speed * dt;
      if (wr.life <= 0 || wr.r >= wr.maxR) {
        this.wakeRings.splice(i, 1);
        continue;
      }
      const k = wr.life / wr.maxLife;
      ctx.save();
      ctx.translate(wr.x, wr.y);
      ctx.rotate(wr.tiltAngle);
      ctx.scale(1, wr.squash);
      ctx.globalAlpha = k * 0.82;
      ctx.strokeStyle = wr.color;
      ctx.shadowColor = '#c084fc';
      ctx.shadowBlur = 12;
      ctx.lineWidth = Math.max(0.8, wr.w * k);
      ctx.beginPath();
      ctx.arc(0, 0, wr.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawElectricArc(ctx, x1, y1, x2, y2, displace, color, width, allowBranch) {
    const build = (ax, ay, bx, by, disp, depth) => {
      let pts = [{ x: ax, y: ay }, { x: bx, y: by }];
      let d = disp;
      for (let s = 0; s < depth; s++) {
        const next = [pts[0]];
        for (let i = 0; i < pts.length - 1; i++) {
          const p = pts[i];
          const q = pts[i + 1];
          next.push(
            { x: (p.x + q.x) * 0.5 + (Math.random() - 0.5) * d, y: (p.y + q.y) * 0.5 + (Math.random() - 0.5) * d },
            q
          );
        }
        pts = next;
        d *= 0.54;
      }
      return pts;
    };

    const mainPts = build(x1, y1, x2, y2, displace, 4);
    const branches = [];
    if (allowBranch && mainPts.length > 6) {
      const idx = 3 + Math.floor(Math.random() * (mainPts.length - 6));
      const p = mainPts[idx];
      const ang = Math.atan2(y2 - y1, x2 - x1) + (Math.random() > 0.5 ? 0.6 : -0.6);
      const len = Math.hypot(x2 - x1, y2 - y1) * (0.28 + Math.random() * 0.28);
      branches.push(build(p.x, p.y, p.x + Math.cos(ang) * len, p.y + Math.sin(ang) * len, displace * 0.48, 3));
    }

    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(mainPts[0].x, mainPts[0].y);
      for (let i = 1; i < mainPts.length; i++) ctx.lineTo(mainPts[i].x, mainPts[i].y);
      for (const br of branches) {
        ctx.moveTo(br[0].x, br[0].y);
        for (let i = 1; i < br.length; i++) ctx.lineTo(br[i].x, br[i].y);
      }
    };

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.lineWidth = width * 2.1;
    ctx.globalAlpha = 0.72;
    trace();
    ctx.stroke();

    ctx.shadowBlur = 4;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(0.75, width * 0.65);
    ctx.globalAlpha = 0.96;
    trace();
    ctx.stroke();

    ctx.restore();
  }

  _drawSpeedLines(ctx, cx, cy, intensity, color, count) {
    if (intensity <= 0.02) return;
    const maxR = Math.max(this.width, this.height) * 0.95;
    const innerR = Math.min(this.width, this.height) * 0.22;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = color;
    ctx.globalAlpha = intensity;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.sin(this.time * 14 + i * 2.3) * 0.03;
      const r0 = innerR * (0.85 + (i % 3) * 0.25);
      ctx.lineWidth = i % 4 === 0 ? 1.6 : 0.8;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * maxR, cy + Math.sin(ang) * maxR);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawRings(ctx, dt) {
    if (this.rings.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const rg = this.rings[i];
      rg.r += rg.speed * dt;
      const alpha = Math.max(0, 1 - rg.r / rg.maxR);
      if (alpha <= 0.01) {
        this.rings.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = alpha * 0.82;
      ctx.strokeStyle = rg.color;
      ctx.shadowColor = '#c084fc';
      ctx.shadowBlur = 12;
      ctx.lineWidth = Math.max(0.8, rg.w * alpha);
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawSparks(ctx, dt) {
    if (this.sparks.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      const drag = Math.pow(s.drag || 0.94, dt * 60);
      s.vx *= drag;
      s.vy *= drag;
      s.x += s.vx * dt;
      s.y += s.vy * dt;

      const k = s.life / s.maxLife;
      ctx.globalAlpha = k;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size * (0.45 + k * 0.55);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * s.tail, s.y - s.vy * s.tail);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawDebris(ctx, dt) {
    if (this.debris.length === 0) return;
    ctx.save();
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.debris.splice(i, 1);
        continue;
      }
      d.vx *= Math.pow(1.02, dt * 60);
      d.vy *= Math.pow(1.02, dt * 60);
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.rot += d.vrot * dt;
      d.size += d.grow * dt * 8;

      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      ctx.globalAlpha = Math.min(0.92, (d.life / d.maxLife) * 1.4);
      ctx.beginPath();
      d.poly.forEach((pt, idx) => {
        const px = pt.x * d.size;
        const py = pt.y * d.size;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = '#080412';
      ctx.fill();
      ctx.strokeStyle = 'rgba(216, 180, 254, 0.72)';
      ctx.lineWidth = 1.0;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawCursedSkeleton(ctx, landmarks, snap) {
    let color = 'rgba(186, 230, 253, 0.34)';
    let glow = '#38bdf8';
    if (snap.state === 'BLUE') {
      color = 'rgba(56, 189, 248, 0.62)';
      glow = '#0ea5e9';
    } else if (snap.state === 'RED') {
      color = 'rgba(251, 113, 133, 0.68)';
      glow = '#f43f5e';
    } else if (snap.state === 'CONVERGING' || snap.state === 'PURPLE_FIRE') {
      color = 'rgba(232, 121, 249, 0.72)';
      glow = '#a855f7';
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.shadowColor = glow;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = landmarks[a];
      const pb = landmarks[b];
      ctx.moveTo(pa.x * this.width, pa.y * this.height);
      ctx.lineTo(pb.x * this.width, pb.y * this.height);
    }
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    for (const idx of [4, 8, 12, 16, 20]) {
      const p = landmarks[idx];
      ctx.beginPath();
      ctx.arc(p.x * this.width, p.y * this.height, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
