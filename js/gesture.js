/**
 * Single-hand gesture classifier & Gojo Satoru "Hollow Purple (虛式・茈)"
 * combo state machine built on 21-point MediaPipe hand landmarks.
 */

function dist2D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function fingerCosine(mcp, pip, tip) {
  const v1x = pip.x - mcp.x;
  const v1y = pip.y - mcp.y;
  const v2x = tip.x - pip.x;
  const v2y = tip.y - pip.y;
  const l1 = Math.hypot(v1x, v1y) || 1e-6;
  const l2 = Math.hypot(v2x, v2y) || 1e-6;
  return (v1x * v2x + v1y * v2y) / (l1 * l2);
}

/**
 * Rotation- and scale-invariant pose classification from 21 normalized landmarks.
 * Returns { pose, fingers, palmCenter, indexTip, middleTip, palmSize }.
 */
export function classifyHandPose(landmarks) {
  if (!landmarks || landmarks.length < 21) {
    return { pose: 'NONE', fingers: null, palmCenter: null, indexTip: null, middleTip: null, palmSize: 0 };
  }

  const wrist = landmarks[0];
  const indexMcp = landmarks[5];
  const middleMcp = landmarks[9];
  const pinkyMcp = landmarks[17];

  const palmSize = Math.max(
    dist2D(wrist, middleMcp),
    dist2D(indexMcp, pinkyMcp),
    0.04
  );

  const isExtended = (mcpIdx, pipIdx, tipIdx) => {
    const mcp = landmarks[mcpIdx];
    const pip = landmarks[pipIdx];
    const tip = landmarks[tipIdx];
    const ratio = dist2D(tip, wrist) / (dist2D(pip, wrist) || 1e-6);
    const cos = fingerCosine(mcp, pip, tip);
    return ratio > 1.12 && cos > 0.32;
  };

  const indexUp = isExtended(5, 6, 8);
  const middleUp = isExtended(9, 10, 12);
  const ringUp = isExtended(13, 14, 16);
  const pinkyUp = isExtended(17, 18, 20);

  // Thumb check relative to pinky base & index base
  const thumbRatio = dist2D(landmarks[4], pinkyMcp) / (dist2D(landmarks[3], pinkyMcp) || 1e-6);
  const thumbOut = thumbRatio > 1.1 && dist2D(landmarks[4], indexMcp) > palmSize * 0.42;

  const nonThumbCount = [indexUp, middleUp, ringUp, pinkyUp].filter(Boolean).length;

  // Pinch detection (snap wind-up: thumb tip close to middle or index tip)
  const pinchIndex = dist2D(landmarks[4], landmarks[8]) / palmSize;
  const pinchMiddle = dist2D(landmarks[4], landmarks[12]) / palmSize;
  const isPinch = (pinchMiddle < 0.36 || pinchIndex < 0.34) && !ringUp && !pinkyUp;

  let pose = 'NEUTRAL';
  if (nonThumbCount === 0 && !thumbOut) {
    pose = 'FIST';
  } else if (isPinch && nonThumbCount <= 2) {
    pose = 'PINCH';
  } else if (indexUp && !middleUp && !ringUp && !pinkyUp) {
    pose = 'POINT_BLUE';
  } else if (indexUp && middleUp && !ringUp && !pinkyUp) {
    pose = 'TWO_RED';
  } else if (nonThumbCount >= 4 || (nonThumbCount >= 3 && thumbOut)) {
    pose = 'OPEN_PALM';
  } else if (nonThumbCount === 0) {
    pose = 'FIST';
  }

  const palmCenter = {
    x: (wrist.x + indexMcp.x + middleMcp.x + pinkyMcp.x) / 4,
    y: (wrist.y + indexMcp.y + middleMcp.y + pinkyMcp.y) / 4
  };

  // Hover just off the exact tip of each finger along its DIP -> TIP bone direction
  const tipOffset = (dipIdx, tipIdx, factor = 0.42) => {
    const dip = landmarks[dipIdx];
    const tip = landmarks[tipIdx];
    return {
      x: tip.x + (tip.x - dip.x) * factor,
      y: tip.y + (tip.y - dip.y) * factor
    };
  };

  const indexTip = tipOffset(7, 8, 0.45);
  const middleTip = tipOffset(11, 12, 0.45);
  const twoFingerMid = {
    x: (indexTip.x + middleTip.x) / 2,
    y: (indexTip.y + middleTip.y) / 2
  };

  return {
    pose,
    fingers: { thumbOut, indexUp, middleUp, ringUp, pinkyUp, nonThumbCount },
    palmCenter,
    indexTip,
    middleTip,
    twoFingerMid,
    palmSize
  };
}

export class HollowPurpleStateMachine {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.easyMode = false; // If true, FIST/PINCH charges both Blue+Red directly
    this.sensitivity = 1.0; // Multiplier on charge speed

    // Smoothed anchors (normalized 0..1)
    this.anchor = { x: 0.5, y: 0.52 };
    this.indexTip = { x: 0.45, y: 0.46 };
    this.middleTip = { x: 0.55, y: 0.45 };
    this.prevAnchor = { x: 0.5, y: 0.52 };
    this.anchorVel = { x: 0, y: 0 };
    this.aimDir = { x: 0, y: -0.25 };
    this.palm = { x: 0.5, y: 0.62 };
    this.palmSize = 0.16;
    this.prevPalmSize = 0.16;
    this.handPresent = false;
    this.handLostTimer = 0;

    // Pose debouncing ring buffer
    this.poseHistory = [];
    this.stablePose = 'NONE';
    this.rawPose = 'NONE';

    // Technique state
    this.state = 'IDLE'; // IDLE | BLUE | RED | CONVERGING | PURPLE_FIRE
    this.blueCharge = 0;
    this.redCharge = 0;
    this.blueReady = false;
    this.redReady = false;
    this.blueExpire = 0;
    this.redExpire = 0;

    this.convergeCharge = 0;
    this.convergeGrace = 0;

    this.purpleTimer = 0;
    this.purpleDuration = 2.85;
    this.purpleOrigin = { x: 0.5, y: 0.56 };
    this.purpleTarget = { x: 0.5, y: 0.34 };
    this.purplePower = 1.0;
    this.purpleDetonated = false;
    this.castCount = 0;
  }

  setEasyMode(enabled) {
    this.easyMode = Boolean(enabled);
  }

  setSensitivity(val) {
    this.sensitivity = Math.max(0.6, Math.min(1.8, Number(val) || 1.0));
  }

  reset() {
    this.state = 'IDLE';
    this.blueCharge = 0;
    this.redCharge = 0;
    this.blueReady = false;
    this.redReady = false;
    this.blueExpire = 0;
    this.redExpire = 0;
    this.convergeCharge = 0;
    this.convergeGrace = 0;
    this.purpleTimer = 0;
    this.poseHistory = [];
    this.stablePose = 'NONE';
    this._emit('stateChange', this.getSnapshot());
  }

  _emit(name, payload) {
    if (this.cb && typeof this.cb[name] === 'function') {
      this.cb[name](payload);
    }
  }

  /**
   * Update state machine with either detected hand landmarks or an override pose (for demo/touch mode).
   */
  update(dt, detection) {
    const safeDt = Math.min(dt, 0.08);

    // Handle active Hollow Purple 3D forward launch & distant detonation
    if (this.state === 'PURPLE_FIRE') {
      this.purpleTimer += safeDt;
      const prog = this.purpleTimer / this.purpleDuration;
      if (!this.purpleDetonated && prog >= 0.68) {
        this.purpleDetonated = true;
        if (navigator.vibrate) {
          try { navigator.vibrate([80, 30, 140]); } catch (_) {}
        }
        this._emit('purpleDetonate', this.getSnapshot());
      }
      if (this.purpleTimer >= this.purpleDuration) {
        this.state = 'IDLE';
        this.blueCharge = 0;
        this.redCharge = 0;
        this.blueReady = false;
        this.redReady = false;
        this.convergeCharge = 0;
        this.convergeGrace = 0;
        this.purpleTimer = 0;
        this.purpleDetonated = false;
        this._emit('stateChange', this.getSnapshot());
      }
      return this.getSnapshot();
    }

    // Track hand presence & smooth coordinates
    if (detection && detection.pose && detection.pose !== 'NONE') {
      this.handPresent = true;
      this.handLostTimer = 0;
      this.rawPose = detection.pose;

      const targetAnchor =
        detection.pose === 'POINT_BLUE' && detection.indexTip
          ? detection.indexTip
          : detection.pose === 'TWO_RED' && detection.twoFingerMid
            ? detection.twoFingerMid
            : detection.palmCenter || this.anchor;

      const targetPalm = detection.palmCenter || targetAnchor;
      const smooth = 1 - Math.exp(-safeDt * 18);
      const tipSmooth = 1 - Math.exp(-safeDt * 24);
      this.prevAnchor.x = this.anchor.x;
      this.prevAnchor.y = this.anchor.y;
      this.anchor.x += (targetAnchor.x - this.anchor.x) * smooth;
      this.anchor.y += (targetAnchor.y - this.anchor.y) * smooth;
      this.palm.x += (targetPalm.x - this.palm.x) * smooth;
      this.palm.y += (targetPalm.y - this.palm.y) * smooth;

      if (detection.indexTip) {
        this.indexTip.x += (detection.indexTip.x - this.indexTip.x) * tipSmooth;
        this.indexTip.y += (detection.indexTip.y - this.indexTip.y) * tipSmooth;
      }
      if (detection.middleTip) {
        this.middleTip.x += (detection.middleTip.x - this.middleTip.x) * tipSmooth;
        this.middleTip.y += (detection.middleTip.y - this.middleTip.y) * tipSmooth;
      }

      // Track smoothed flick velocity & palm-to-finger aim vector
      const vx = (this.anchor.x - this.prevAnchor.x) / Math.max(safeDt, 0.008);
      const vy = (this.anchor.y - this.prevAnchor.y) / Math.max(safeDt, 0.008);
      this.anchorVel.x += (vx - this.anchorVel.x) * 0.35;
      this.anchorVel.y += (vy - this.anchorVel.y) * 0.35;

      if (detection.indexTip && detection.palmCenter) {
        const dx = detection.indexTip.x - detection.palmCenter.x;
        const dy = detection.indexTip.y - detection.palmCenter.y;
        const len = Math.hypot(dx, dy) || 1;
        this.aimDir.x += ((dx / len) - this.aimDir.x) * 0.25;
        this.aimDir.y += ((dy / len) - this.aimDir.y) * 0.25;
      }

      this.prevPalmSize = this.palmSize;
      if (detection.palmSize) {
        this.palmSize += (detection.palmSize - this.palmSize) * smooth;
      }

      // 4-frame majority vote to kill pose flicker
      this.poseHistory.push(detection.pose);
      if (this.poseHistory.length > 4) this.poseHistory.shift();
      this.stablePose = this._majorityPose();
    } else {
      this.handLostTimer += safeDt;
      if (this.handLostTimer > 0.35) {
        this.handPresent = false;
        this.rawPose = 'NONE';
        this.stablePose = 'NONE';
        this.poseHistory = [];
      }
    }

    // Decay ready grace timers when idle
    if (this.blueReady && this.state !== 'BLUE' && this.state !== 'CONVERGING') {
      this.blueExpire -= safeDt;
      if (this.blueExpire <= 0) {
        this.blueReady = false;
        this.blueCharge = 0;
      }
    }
    if (this.redReady && this.state !== 'RED' && this.state !== 'CONVERGING') {
      this.redExpire -= safeDt;
      if (this.redExpire <= 0) {
        this.redReady = false;
        this.redCharge = 0;
      }
    }
    if (this.convergeGrace > 0) {
      this.convergeGrace = Math.max(0, this.convergeGrace - safeDt);
    }

    const prevState = this.state;
    const pose = this.stablePose;
    const rate = this.sensitivity;

    // Step 4: Fire Hollow Purple forward if converged and hand snaps/opens!
    const canFirePurple = this.convergeCharge >= 0.58 || this.convergeGrace > 0;
    if (canFirePurple && (pose === 'OPEN_PALM' || (this.rawPose === 'OPEN_PALM' && this.convergeCharge >= 0.72))) {
      this._triggerPurple();
      return this.getSnapshot();
    }

    // Step 3: Converging (Blue + Red both ready, or Easy Mode)
    const isGatherPose = pose === 'FIST' || pose === 'PINCH';
    if (isGatherPose && ((this.blueReady && this.redReady) || this.easyMode)) {
      if (this.easyMode) {
        this.blueReady = true;
        this.redReady = true;
        this.blueCharge = 1;
        this.redCharge = 1;
        this.blueExpire = 8;
        this.redExpire = 8;
      }
      this.state = 'CONVERGING';
      this.convergeCharge = Math.min(1, this.convergeCharge + safeDt * 1.25 * rate);
      if (this.convergeCharge >= 0.58) {
        this.convergeGrace = 1.1;
      }
    } else if (pose === 'POINT_BLUE') {
      const enteringBlue = this.state !== 'BLUE' && this.blueCharge < 0.25;
      this.state = 'BLUE';
      this.blueCharge = Math.min(1, this.blueCharge + safeDt * 1.7 * rate);
      this.blueExpire = 7.5;
      if (this.blueCharge >= 0.8) {
        this.blueReady = true;
      }
      if (enteringBlue) {
        this._emit('blueSummon', this.getSnapshot());
      }
      this.convergeCharge = Math.max(0, this.convergeCharge - safeDt * 1.5);
    } else if (pose === 'TWO_RED') {
      const enteringRed = this.state !== 'RED' && this.redCharge < 0.25;
      this.state = 'RED';
      this.redCharge = Math.min(1, this.redCharge + safeDt * 1.7 * rate);
      this.redExpire = 7.5;
      if (this.redCharge >= 0.8) {
        this.redReady = true;
      }
      if (enteringRed) {
        this._emit('redSummon', this.getSnapshot());
      }
      this.convergeCharge = Math.max(0, this.convergeCharge - safeDt * 1.5);
    } else {
      if (this.convergeGrace > 0) {
        this.state = 'CONVERGING';
      } else {
        this.state = 'IDLE';
        this.convergeCharge = Math.max(0, this.convergeCharge - safeDt * 1.2);
        if (!this.blueReady) this.blueCharge = Math.max(0, this.blueCharge - safeDt * 1.8);
        if (!this.redReady) this.redCharge = Math.max(0, this.redCharge - safeDt * 1.8);
      }
    }

    if (this.state !== prevState) {
      this._emit('stateChange', this.getSnapshot());
    }

    return this.getSnapshot();
  }

  _triggerPurple() {
    this.state = 'PURPLE_FIRE';
    this.purpleTimer = 0;
    this.purpleDetonated = false;

    // Launch starts right above the hand/fingertips
    const ox = Math.max(0.14, Math.min(0.86, this.anchor.x));
    const oy = Math.max(0.24, Math.min(0.82, this.anchor.y - 0.03));
    this.purpleOrigin = { x: ox, y: oy };

    // Calculate dramatic forward vanishing-point target influenced by hand flick & aim vector
    const flickX = Math.max(-0.22, Math.min(0.22, this.anchorVel.x * 0.14 + this.aimDir.x * 0.12));
    const flickY = Math.max(-0.18, Math.min(0.10, this.anchorVel.y * 0.10));
    const tx = Math.max(0.22, Math.min(0.78, 0.5 + (ox - 0.5) * 0.25 + flickX));
    // Project upward/forward into perspective horizon so forward travel is unmistakable!
    const baseHorizonY = oy > 0.45 ? Math.max(0.22, oy - 0.26) : 0.24;
    const ty = Math.max(0.18, Math.min(0.56, baseHorizonY + flickY));
    this.purpleTarget = { x: tx, y: ty };

    const pushDelta = Math.max(0, this.palmSize - this.prevPalmSize);
    this.purplePower = Math.min(1.4, 1.0 + this.convergeCharge * 0.24 + pushDelta * 4.5);
    this.castCount += 1;
    this.convergeGrace = 0;

    if (navigator.vibrate) {
      try {
        navigator.vibrate([45, 25, 130]);
      } catch (_) {}
    }

    this._emit('purpleFire', this.getSnapshot());
    this._emit('stateChange', this.getSnapshot());
  }

  /**
   * Manually trigger Hollow Purple forward launch (e.g., from quick demo button)
   */
  forceFirePurple(origin = { x: 0.5, y: 0.62 }) {
    this.anchor = { x: origin.x, y: origin.y + 0.03 };
    this.anchorVel = { x: 0, y: 0 };
    this.blueReady = true;
    this.redReady = true;
    this.blueCharge = 1;
    this.redCharge = 1;
    this.convergeCharge = 1;
    this._triggerPurple();
  }

  _majorityPose() {
    if (this.poseHistory.length === 0) return 'NONE';
    const counts = {};
    let best = this.poseHistory[this.poseHistory.length - 1];
    let bestCount = 0;
    for (const p of this.poseHistory) {
      counts[p] = (counts[p] || 0) + 1;
      if (counts[p] >= bestCount) {
        best = p;
        bestCount = counts[p];
      }
    }
    return best;
  }

  getSnapshot() {
    return {
      state: this.state,
      stablePose: this.stablePose,
      rawPose: this.rawPose,
      handPresent: this.handPresent,
      anchor: { ...this.anchor },
      indexTip: { ...this.indexTip },
      middleTip: { ...this.middleTip },
      palm: { ...this.palm },
      palmSize: this.palmSize,
      blueCharge: this.blueCharge,
      redCharge: this.redCharge,
      blueReady: this.blueReady,
      redReady: this.redReady,
      convergeCharge: this.convergeCharge,
      purpleTimer: this.purpleTimer,
      purpleDuration: this.purpleDuration,
      purpleProgress: this.state === 'PURPLE_FIRE' ? this.purpleTimer / this.purpleDuration : 0,
      purpleOrigin: { ...this.purpleOrigin },
      purpleTarget: { ...this.purpleTarget },
      purplePower: this.purplePower,
      purpleDetonated: this.purpleDetonated,
      castCount: this.castCount,
      easyMode: this.easyMode
    };
  }
}
