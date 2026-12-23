/**
 * MediaPipe HandLandmarker wrapper + Multi-Lens Mobile Camera Manager + Synthetic Hand Simulator.
 *
 * Key mobile camera features:
 * - Explicitly avoids iPhone/Android Telephoto lenses so single-hand framing is effortless
 * - Uses full-sensor 4:3 HD framing (avoids 9:16 portrait crop zoom)
 * - Supports 1x Wide & 0.5x Ultra-Wide lens switching via enumerateDevices() and hardware zoom API
 * - Runs MediaPipe 100% on-device via WebAssembly / WebGL with automatic GPU -> CPU fallback
 */

const MEDIAPIPE_ESM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm';
const MEDIAPIPE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const HAND_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const RE_TELEPHOTO = /telephoto|tele\b|望遠|長焦|长焦/i;
const RE_ULTRAWIDE = /ultra\s*-?\s*wide|超廣角|超广角/i;
const RE_FRONT = /front|facetime|truedepth|前置|前鏡頭|前镜头|自拍/i;
const RE_TRIPLE_OR_DUAL = /triple|dual|三鏡頭|雙鏡頭|三摄|双摄/i;
const RE_WIDE = /wide|back camera|廣角|广角|後置相機|后置相机/i;

export class HandTracker {
  constructor(videoEl, onStatus = () => {}) {
    this.video = videoEl;
    this.onStatus = onStatus;
    this.landmarker = null;
    this.stream = null;
    this.facingMode = this._isMobile() ? 'environment' : 'user';
    this.mirrored = this.facingMode === 'user';
    this.lensMode = 'wide'; // 'wide' (1x) | 'ultrawide' (0.5x)
    this.rearLenses = { wide: null, ultrawide: null };
    this.supportsUltraWide = false;
    this.lastVideoTime = -1;
    this.ready = false;
    this.cameraActive = false;
  }

  _isMobile() {
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  }

  async initModel() {
    if (this.ready && this.landmarker) return true;
    this.onStatus('正在載入 MediaPipe 手部辨識引擎...');
    const visionModule = await import(MEDIAPIPE_ESM_URL);
    const { FilesetResolver, HandLandmarker } = visionModule;

    const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

    this.onStatus('正在下載 21 點手部關節模型（約 7.5 MB）...');
    const createOpts = (delegate) => ({
      baseOptions: {
        modelAssetPath: HAND_MODEL_URL,
        delegate
      },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5
    });

    try {
      this.landmarker = await HandLandmarker.createFromOptions(vision, createOpts('GPU'));
    } catch (gpuErr) {
      console.warn('GPU delegate failed, falling back to CPU:', gpuErr);
      this.onStatus('正在切換至相容模式（CPU 推論）...');
      this.landmarker = await HandLandmarker.createFromOptions(vision, createOpts('CPU'));
    }

    this.ready = true;
    this.onStatus('手部辨識模型就緒');
    return true;
  }

  async _discoverRearLenses() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === 'videoinput');
      const rear = cams.filter((d) => d.label && !RE_FRONT.test(d.label));

      let ultrawide = rear.find((d) => RE_ULTRAWIDE.test(d.label)) || null;
      // Prefer dedicated main wide camera (non-telephoto, non-ultrawide), falling back to non-telephoto rear camera
      let wide =
        rear.find((d) => RE_WIDE.test(d.label) && !RE_ULTRAWIDE.test(d.label) && !RE_TELEPHOTO.test(d.label) && !RE_TRIPLE_OR_DUAL.test(d.label)) ||
        rear.find((d) => !RE_TELEPHOTO.test(d.label) && !RE_ULTRAWIDE.test(d.label) && !RE_TRIPLE_OR_DUAL.test(d.label)) ||
        rear.find((d) => !RE_TELEPHOTO.test(d.label) && !RE_ULTRAWIDE.test(d.label)) ||
        null;

      this.rearLenses = { wide, ultrawide };
    } catch (_) {}
  }

  async _openStream(videoConstraints) {
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: videoConstraints
    });
  }

  async _applyLensZoom(track, mode) {
    if (!track || typeof track.getCapabilities !== 'function') return false;
    try {
      const caps = track.getCapabilities();
      if (caps && caps.zoom && typeof caps.zoom.min === 'number') {
        const minZ = caps.zoom.min;
        const maxZ = caps.zoom.max || 1;
        const targetZ = mode === 'ultrawide'
          ? minZ
          : Math.max(minZ, Math.min(maxZ, 1.0));
        await track.applyConstraints({ advanced: [{ zoom: targetZ }] });
        return minZ < 0.95;
      }
    } catch (_) {}
    return false;
  }

  async _bindVideo(stream) {
    this.stopCamera();
    this.stream = stream;
    this.video.srcObject = stream;
    this.video.setAttribute('playsinline', 'true');
    this.video.muted = true;
    await this.video.play();

    if (this.video.videoWidth === 0 || this.video.videoHeight === 0) {
      await new Promise((resolve) => {
        const done = () => {
          this.video.removeEventListener('loadedmetadata', done);
          this.video.removeEventListener('resize', done);
          resolve();
        };
        this.video.addEventListener('loadedmetadata', done, { once: true });
        this.video.addEventListener('resize', done, { once: true });
        setTimeout(done, 800);
      });
    }
  }

  async startCamera(facingMode = this.facingMode, lensMode = this.lensMode) {
    this.stopCamera();
    this.facingMode = facingMode;
    this.lensMode = lensMode;
    this.mirrored = facingMode === 'user';

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('此瀏覽器不支援相機存取（請確認使用 HTTPS 網址並授權相機）。');
    }

    // Use native 4:3 full-sensor framing (1280x960) — widest FOV with crisp HD and no 9:16 crop zoom!
    const baseVideo = {
      width: { ideal: 1280 },
      height: { ideal: 960 },
      frameRate: { ideal: 30, max: 60 }
    };

    let stream = null;
    const requestedDevice = facingMode === 'environment'
      ? (lensMode === 'ultrawide' ? this.rearLenses.ultrawide : this.rearLenses.wide)
      : null;

    if (requestedDevice && requestedDevice.deviceId) {
      try {
        stream = await this._openStream({
          ...baseVideo,
          deviceId: { exact: requestedDevice.deviceId }
        });
      } catch (_) {}
    }

    if (!stream) {
      try {
        stream = await this._openStream({
          ...baseVideo,
          facingMode: { exact: facingMode }
        });
      } catch (_) {
        try {
          stream = await this._openStream({
            ...baseVideo,
            facingMode: { ideal: facingMode }
          });
        } catch (__) {
          stream = await this._openStream({ facingMode: { ideal: facingMode } });
        }
      }
    }

    // Now that camera permission is granted, inspect all rear lenses to ensure we NEVER stay on Telephoto!
    if (facingMode === 'environment') {
      await this._discoverRearLenses();
      const activeTrack = stream.getVideoTracks()[0];
      const activeLabel = (activeTrack && activeTrack.label) || '';
      const desired = lensMode === 'ultrawide'
        ? (this.rearLenses.ultrawide || this.rearLenses.wide)
        : (this.rearLenses.wide || this.rearLenses.ultrawide);

      const isTelephoto = RE_TELEPHOTO.test(activeLabel);
      const wrongLens =
        (lensMode === 'ultrawide' && this.rearLenses.ultrawide && !RE_ULTRAWIDE.test(activeLabel)) ||
        (lensMode === 'wide' && (isTelephoto || (this.rearLenses.wide && RE_ULTRAWIDE.test(activeLabel))));

      if (desired && desired.deviceId && (isTelephoto || wrongLens)) {
        try {
          for (const t of stream.getTracks()) t.stop();
          stream = await this._openStream({
            ...baseVideo,
            deviceId: { exact: desired.deviceId }
          });
        } catch (_) {
          // Reopen fallback if exact device switch failed
          stream = await this._openStream({
            ...baseVideo,
            facingMode: { ideal: 'environment' }
          });
        }
      }
    }

    await this._bindVideo(stream);

    const track = this.stream.getVideoTracks()[0];
    const settings = track && track.getSettings ? track.getSettings() : {};
    if (settings.facingMode) {
      this.facingMode = settings.facingMode;
      this.mirrored = this.facingMode === 'user';
    }

    // Check / apply hardware zoom (also detects 0.5x capability on Back Triple Camera)
    const hasWideZoomCap = this.facingMode === 'environment'
      ? await this._applyLensZoom(track, this.lensMode)
      : false;

    this.supportsUltraWide = Boolean(
      this.facingMode === 'environment' && (this.rearLenses.ultrawide || hasWideZoomCap)
    );

    this.cameraActive = true;
    this.lastVideoTime = -1;
    return {
      facingMode: this.facingMode,
      mirrored: this.mirrored,
      lensMode: this.lensMode,
      supportsUltraWide: this.supportsUltraWide
    };
  }

  async toggleRearLens() {
    if (this.facingMode !== 'environment') return null;
    const nextLens = this.lensMode === 'wide' ? 'ultrawide' : 'wide';
    // Fast path: if current track supports hardware zoom < 1.0 and no distinct ultrawide deviceId, just zoom smoothly
    const track = this.stream && this.stream.getVideoTracks()[0];
    const hasDistinctDevices = Boolean(this.rearLenses.wide && this.rearLenses.ultrawide);
    if (!hasDistinctDevices && track) {
      const zoomed = await this._applyLensZoom(track, nextLens);
      if (zoomed) {
        this.lensMode = nextLens;
        return {
          facingMode: this.facingMode,
          mirrored: this.mirrored,
          lensMode: this.lensMode,
          supportsUltraWide: this.supportsUltraWide
        };
      }
    }
    return this.startCamera('environment', nextLens);
  }

  async flipCamera() {
    const next = this.facingMode === 'environment' ? 'user' : 'environment';
    return this.startCamera(next, 'wide');
  }

  stopCamera() {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.cameraActive = false;
  }

  /**
   * Detect 21 landmarks for current video frame.
   * Coordinates are returned in viewport-normalized (0..1) space matching object-fit: cover.
   */
  detect(canvasWidth, canvasHeight) {
    if (!this.ready || !this.landmarker || !this.cameraActive) return null;
    const video = this.video;
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return null;

    if (video.currentTime === this.lastVideoTime) {
      return undefined; // No new frame yet — keep previous landmarks
    }
    this.lastVideoTime = video.currentTime;

    const result = this.landmarker.detectForVideo(video, performance.now());
    if (!result || !result.landmarks || result.landmarks.length === 0) {
      return null;
    }

    const raw = result.landmarks[0];

    // Map video normalized coords (0..1) through CSS object-fit: cover crop
    const videoRatio = video.videoWidth / video.videoHeight;
    const viewRatio = canvasWidth / Math.max(1, canvasHeight);
    let scaleX = 1;
    let scaleY = 1;
    let offsetX = 0;
    let offsetY = 0;

    if (videoRatio > viewRatio) {
      scaleX = videoRatio / viewRatio;
      offsetX = (scaleX - 1) / 2;
    } else {
      scaleY = viewRatio / videoRatio;
      offsetY = (scaleY - 1) / 2;
    }

    return raw.map((pt) => {
      const mx = this.mirrored ? 1 - pt.x : pt.x;
      return {
        x: mx * scaleX - offsetX,
        y: pt.y * scaleY - offsetY,
        z: pt.z
      };
    });
  }
}

/**
 * Generates realistic 21-point synthetic hand landmarks for Interactive Practice /
 * No-Camera Simulation mode so users can test gestures on any device immediately.
 */
export function buildSyntheticHand(cx, cy, pose = 'POINT_BLUE', scale = 0.22, aspect = 1) {
  const sxScale = scale * Math.max(1, aspect);
  const syScale = scale;
  const mk = (dx, dy) => ({ x: cx + dx * sxScale, y: cy + dy * syScale, z: 0 });
  const wrist = mk(0, 0.42);

  const finger = (baseX, baseY, spreadX, extended) => {
    const mcp = mk(baseX, baseY);
    if (extended) {
      return [
        mcp,
        mk(baseX + spreadX * 0.35, baseY - 0.22),
        mk(baseX + spreadX * 0.6, baseY - 0.40),
        mk(baseX + spreadX * 0.82, baseY - 0.56)
      ];
    }
    return [
      mcp,
      mk(baseX + spreadX * 0.1, baseY - 0.10),
      mk(baseX - spreadX * 0.05, baseY + 0.06),
      mk(baseX - spreadX * 0.08, baseY + 0.16)
    ];
  };

  const open = pose === 'OPEN_PALM';
  const blue = pose === 'POINT_BLUE';
  const red = pose === 'TWO_RED';
  const pinch = pose === 'PINCH';

  let thumb;
  if (open) {
    thumb = [mk(-0.18, 0.36), mk(-0.34, 0.2), mk(-0.48, 0.04), mk(-0.58, -0.12)];
  } else if (pinch) {
    thumb = [mk(-0.16, 0.36), mk(-0.24, 0.18), mk(-0.12, -0.02), mk(-0.02, -0.16)];
  } else {
    thumb = [mk(-0.16, 0.36), mk(-0.22, 0.22), mk(-0.12, 0.14), mk(-0.02, 0.18)];
  }

  let index;
  if (pinch) {
    index = [mk(-0.18, 0.02), mk(-0.18, -0.22), mk(-0.10, -0.26), mk(-0.02, -0.18)];
  } else {
    const idxSpread = open ? -0.18 : red ? -0.22 : -0.05;
    index = finger(-0.18, 0.02, idxSpread, open || blue || red);
  }

  const midSpread = open ? -0.02 : red ? 0.22 : 0.04;
  const middle = finger(-0.04, -0.02, midSpread, open || red);
  const ring = finger(0.11, 0.02, 0.12, open);
  const pinky = finger(0.24, 0.10, 0.24, open);

  return [wrist, ...thumb, ...index, ...middle, ...ring, ...pinky];
}
