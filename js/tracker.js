/**
 * MediaPipe HandLandmarker wrapper + Mobile Camera Manager + Synthetic Hand Simulator.
 * Runs 100% on-device via WebAssembly / WebGL with automatic GPU -> CPU fallback.
 */

const MEDIAPIPE_ESM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm';
const MEDIAPIPE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const HAND_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export class HandTracker {
  constructor(videoEl, onStatus = () => {}) {
    this.video = videoEl;
    this.onStatus = onStatus;
    this.landmarker = null;
    this.stream = null;
    this.facingMode = this._isMobile() ? 'environment' : 'user';
    this.mirrored = this.facingMode === 'user';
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

  async startCamera(facingMode = this.facingMode) {
    this.stopCamera();
    this.facingMode = facingMode;
    this.mirrored = facingMode === 'user';

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('此瀏覽器不支援相機存取（請確認使用 HTTPS 網址並授權相機）。');
    }

    // Request native HD matching current screen orientation (never set restrictive max height that breaks iOS portrait!)
    const isPortrait = window.innerHeight >= window.innerWidth;
    const primaryConstraints = {
      audio: false,
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: isPortrait ? 1080 : 1280 },
        height: { ideal: isPortrait ? 1920 : 720 },
        frameRate: { ideal: 30, max: 60 }
      }
    };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia(primaryConstraints);
    } catch (err) {
      // Clean fallback preserving facingMode without resolution lock
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: facingMode } }
        });
      } catch (_) {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
      }
    }

    const track = this.stream.getVideoTracks()[0];
    const settings = track && track.getSettings ? track.getSettings() : {};
    if (settings.facingMode) {
      this.facingMode = settings.facingMode;
      this.mirrored = this.facingMode === 'user';
    }

    this.video.srcObject = this.stream;
    this.video.setAttribute('playsinline', 'true');
    this.video.muted = true;
    await this.video.play();

    // Wait briefly until iOS Safari populates real videoWidth / videoHeight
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

    this.cameraActive = true;
    this.lastVideoTime = -1;
    return { facingMode: this.facingMode, mirrored: this.mirrored };
  }

  async flipCamera() {
    const next = this.facingMode === 'environment' ? 'user' : 'environment';
    return this.startCamera(next);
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
      // Video is wider -> cropped horizontally
      scaleX = videoRatio / viewRatio;
      offsetX = (scaleX - 1) / 2;
    } else {
      // Video is taller -> cropped vertically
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

  // Helper to build a 4-joint finger chain (mcp, pip, dip, tip)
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
    // Curled inward toward palm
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

  // Thumb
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
    index = finger(-0.18, 0.02, open ? -0.16 : -0.05, open || blue || red);
  }

  const middle = finger(-0.04, -0.02, open ? -0.02 : 0.04, open || red);
  const ring = finger(0.11, 0.02, 0.12, open);
  const pinky = finger(0.24, 0.10, 0.24, open);

  return [wrist, ...thumb, ...index, ...middle, ...ring, ...pinky];
}
