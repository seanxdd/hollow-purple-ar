import { CursedAudioEngine } from './audio.js?v=10';
import { classifyHandPose, HollowPurpleStateMachine } from './gesture.js?v=10';
import { HollowPurpleVFX } from './vfx.js?v=10';
import { HandTracker, buildSyntheticHand } from './tracker.js?v=10';

const PREFS_KEY = 'hollow_purple_prefs_v1';

const el = {
  stage: document.getElementById('stage'),
  video: document.getElementById('cameraVideo'),
  glCanvas: document.getElementById('glCanvas'),
  canvas: document.getElementById('vfxCanvas'),
  cutinBanner: document.getElementById('cutinBanner'),
  cutinSub: document.getElementById('cutinSub'),
  cutinTitle: document.getElementById('cutinTitle'),
  statusPill: document.getElementById('statusPill'),
  statusDot: document.getElementById('statusDot'),
  statusText: document.getElementById('statusText'),
  fpsReadout: document.getElementById('fpsReadout'),
  hudBottom: document.getElementById('hudBottom'),
  nextHint: document.getElementById('nextHint'),
  btnAutoCombo: document.getElementById('btnAutoCombo'),
  btnLensZoom: document.getElementById('btnLensZoom'),
  btnFlipCamera: document.getElementById('btnFlipCamera'),
  btnMute: document.getElementById('btnMute'),
  iconSoundOn: document.getElementById('iconSoundOn'),
  iconSoundOff: document.getElementById('iconSoundOff'),
  btnSettings: document.getElementById('btnSettings'),
  startOverlay: document.getElementById('startOverlay'),
  btnStartCamera: document.getElementById('btnStartCamera'),
  btnStartSim: document.getElementById('btnStartSim'),
  loadingWrap: document.getElementById('loadingWrap'),
  loadingMessage: document.getElementById('loadingMessage'),
  errorBanner: document.getElementById('errorBanner'),
  settingsBackdrop: document.getElementById('settingsBackdrop'),
  btnCloseSettings: document.getElementById('btnCloseSettings'),
  toggleCutin: document.getElementById('toggleCutin'),
  toggleStatusPill: document.getElementById('toggleStatusPill'),
  toggleBottomHud: document.getElementById('toggleBottomHud'),
  toggleSkeleton: document.getElementById('toggleSkeleton'),
  toggleEasyMode: document.getElementById('toggleEasyMode'),
  rangeSensitivity: document.getElementById('rangeSensitivity'),
  sensitivityVal: document.getElementById('sensitivityVal'),
  btnSwitchMode: document.getElementById('btnSwitchMode'),
  btnResetCombo: document.getElementById('btnResetCombo'),
  stepBlue: document.getElementById('stepBlue'),
  stepRed: document.getElementById('stepRed'),
  stepConverge: document.getElementById('stepConverge'),
  stepPurple: document.getElementById('stepPurple'),
  fillBlue: document.getElementById('fillBlue'),
  fillRed: document.getElementById('fillRed'),
  fillConverge: document.getElementById('fillConverge'),
  fillPurple: document.getElementById('fillPurple')
};

const prefs = {
  showCutin: true,
  showStatusPill: true,
  showBottomHud: true,
  showSkeleton: true,
  easyMode: false,
  sensitivity: 1.0
};

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      Object.assign(prefs, saved);
    }
  } catch (_) {}
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch (_) {}
}

const audio = new CursedAudioEngine();
const vfx = new HollowPurpleVFX(el.glCanvas, el.canvas);
const tracker = new HandTracker(el.video, (msg) => {
  el.loadingMessage.textContent = msg;
});

let mode = 'NONE'; // NONE | CAMERA | SIM
let latestLandmarks = null;
let cutinTimeout = null;

// Simulator state (pointer-driven virtual hand)
const sim = {
  x: 0.5,
  y: 0.64,
  pose: 'POINT_BLUE',
  autoComboActive: false,
  autoTimers: []
};

const fsm = new HollowPurpleStateMachine({
  blueSummon: (snap) => {
    audio.playBlueSummon(snap.anchor.x);
    showCutin('術式順轉', '蒼', 'theme-blue', 1200);
  },
  redSummon: (snap) => {
    audio.playRedSummon(snap.anchor.x);
    showCutin('術式反轉', '赫', 'theme-red', 1200);
  },
  purpleFire: (snap) => {
    audio.playHollowPurpleFire(snap.purpleOrigin.x);
    vfx.triggerImpactBurst(snap.purpleOrigin.x, snap.purpleOrigin.y, snap.purplePower);
    showCutin('順轉與反轉交匯', '虛式「茈」', 'theme-purple', 2200);
  },
  purpleDetonate: (snap) => {
    audio.playDistantDetonation(snap.purpleTarget.x);
    vfx.triggerDistantDetonation(snap.purpleTarget.x, snap.purpleTarget.y, snap.purplePower);
  },
  stateChange: (snap) => {
    if (snap.state === 'CONVERGING') {
      showCutin('術式順轉『蒼』 × 術式反轉『赫』', '融合蓄力', 'theme-purple', 1300);
    }
  }
});

function applyDisplayPrefs() {
  el.toggleCutin.checked = Boolean(prefs.showCutin);
  el.toggleStatusPill.checked = Boolean(prefs.showStatusPill);
  el.toggleBottomHud.checked = Boolean(prefs.showBottomHud);
  el.toggleSkeleton.checked = Boolean(prefs.showSkeleton);
  el.toggleEasyMode.checked = Boolean(prefs.easyMode);
  el.rangeSensitivity.value = String(prefs.sensitivity);
  el.sensitivityVal.textContent = `${Number(prefs.sensitivity).toFixed(1)}x`;

  el.statusPill.classList.toggle('hidden', !prefs.showStatusPill);
  el.hudBottom.classList.toggle('hidden', !prefs.showBottomHud);
  if (!prefs.showCutin) {
    if (cutinTimeout) clearTimeout(cutinTimeout);
    el.cutinBanner.classList.remove('visible');
  }
  el.stage.classList.toggle('clean-hud', !prefs.showStatusPill && !prefs.showBottomHud);

  vfx.setShowSkeleton(prefs.showSkeleton);
  fsm.setEasyMode(prefs.easyMode);
  fsm.setSensitivity(prefs.sensitivity);
}

loadPrefs();
applyDisplayPrefs();

function showCutin(sub, title, themeClass, durationMs) {
  if (!prefs.showCutin) return;
  if (cutinTimeout) clearTimeout(cutinTimeout);
  el.cutinSub.textContent = sub;
  el.cutinTitle.textContent = title;
  el.cutinBanner.className = `cutin-banner visible ${themeClass}`;
  cutinTimeout = setTimeout(() => {
    el.cutinBanner.classList.remove('visible');
  }, durationMs);
}

function setStatus(text, dotClass = '') {
  el.statusText.textContent = text;
  el.statusDot.className = `status-dot ${dotClass}`.trim();
}

function showError(msg) {
  if (!msg) {
    el.errorBanner.classList.add('hidden');
    el.errorBanner.textContent = '';
    return;
  }
  el.errorBanner.textContent = msg;
  el.errorBanner.classList.remove('hidden');
}

function clearAutoTimers() {
  for (const id of sim.autoTimers) clearTimeout(id);
  sim.autoTimers = [];
  sim.autoComboActive = false;
}

function runAutoComboDemo() {
  audio.ensureContext();
  clearAutoTimers();
  fsm.reset();
  sim.autoComboActive = true;
  sim.x = 0.5;
  sim.y = 0.56;
  sim.pose = 'POINT_BLUE';

  sim.autoTimers.push(
    setTimeout(() => { sim.pose = 'TWO_RED'; }, 1050),
    setTimeout(() => { sim.pose = 'PINCH'; }, 2150),
    setTimeout(() => { sim.pose = 'OPEN_PALM'; }, 3250),
    setTimeout(() => {
      sim.autoComboActive = false;
      sim.pose = 'NEUTRAL';
    }, 5900)
  );
}

function syncCameraUI(camInfo) {
  el.video.classList.toggle('mirrored', Boolean(camInfo.mirrored));
  const isRear = camInfo.facingMode === 'environment';
  const showLensToggle = isRear && Boolean(camInfo.supportsUltraWide);
  el.btnLensZoom.classList.toggle('hidden', !showLensToggle);
  if (showLensToggle) {
    const isUltra = camInfo.lensMode === 'ultrawide';
    el.btnLensZoom.textContent = isUltra ? '0.5x' : '1x';
    el.btnLensZoom.classList.toggle('ultrawide', isUltra);
  }
  const label = isRear
    ? (camInfo.lensMode === 'ultrawide' ? '超廣角・追蹤中' : '後鏡頭・追蹤中')
    : '前鏡頭・追蹤中';
  setStatus(label, 'active');
}

async function enterCameraMode() {
  audio.ensureContext();
  audio.warmup(1000);
  showError('');
  el.btnStartCamera.disabled = true;
  el.loadingWrap.classList.remove('hidden');
  el.loadingMessage.textContent = '正在請求相機權限...';

  try {
    const camInfo = await tracker.startCamera();
    await tracker.initModel();

    mode = 'CAMERA';
    clearAutoTimers();
    el.stage.classList.remove('sim-mode');
    el.btnAutoCombo.classList.add('hidden');
    el.btnFlipCamera.classList.remove('hidden');
    el.btnSwitchMode.textContent = '切換至免相機模擬模式';
    syncCameraUI(camInfo);

    el.startOverlay.classList.add('fade-out');
    setTimeout(() => el.startOverlay.classList.add('hidden'), 340);
  } catch (err) {
    console.error(err);
    const reason = err && err.name === 'NotAllowedError'
      ? '相機權限被拒絕。請在瀏覽器網址列允許相機權限，或點選下方「免相機模擬試玩」。'
      : (err && err.message) || '無法啟動相機或載入模型，請改用「免相機模擬試玩」。';
    showError(reason);
  } finally {
    el.btnStartCamera.disabled = false;
    el.loadingWrap.classList.add('hidden');
  }
}

function enterSimMode() {
  audio.ensureContext();
  const readyPromise = audio.warmup(600);
  tracker.stopCamera();
  mode = 'SIM';
  fsm.reset();
  sim.pose = 'NEUTRAL';
  sim.x = 0.5;
  sim.y = 0.64;

  el.stage.classList.add('sim-mode');
  el.btnAutoCombo.classList.remove('hidden');
  el.btnFlipCamera.classList.add('hidden');
  el.btnLensZoom.classList.add('hidden');
  el.btnSwitchMode.textContent = '切換至實景相機模式';
  setStatus('模擬練習模式', 'sim');

  el.startOverlay.classList.add('fade-out');
  setTimeout(() => el.startOverlay.classList.add('hidden'), 340);

  // Wait briefly for MP3 decode before running the opening auto-combo demo
  readyPromise.then(() => {
    setTimeout(() => {
      if (mode === 'SIM' && fsm.castCount === 0 && sim.pose === 'NEUTRAL') {
        runAutoComboDemo();
      }
    }, 180);
  });
}

// Button & HUD event bindings
el.btnStartCamera.addEventListener('click', enterCameraMode);
el.btnStartSim.addEventListener('click', enterSimMode);
el.btnAutoCombo.addEventListener('click', runAutoComboDemo);

el.btnLensZoom.addEventListener('click', async () => {
  if (mode !== 'CAMERA') return;
  try {
    setStatus('正在切換廣角焦段...', '');
    const camInfo = await tracker.toggleRearLens();
    if (camInfo) syncCameraUI(camInfo);
  } catch (err) {
    console.warn('Lens toggle failed:', err);
    setStatus('後鏡頭・追蹤中', 'active');
  }
});

el.btnFlipCamera.addEventListener('click', async () => {
  if (mode !== 'CAMERA') return;
  try {
    setStatus('正在切換鏡頭...', '');
    const camInfo = await tracker.flipCamera();
    syncCameraUI(camInfo);
  } catch (err) {
    console.warn('Flip camera failed:', err);
    setStatus('無法切換鏡頭', '');
  }
});

el.btnMute.addEventListener('click', () => {
  audio.ensureContext();
  const nextMuted = !audio.muted;
  audio.setMuted(nextMuted);
  el.iconSoundOn.classList.toggle('hidden', nextMuted);
  el.iconSoundOff.classList.toggle('hidden', !nextMuted);
});

el.btnSettings.addEventListener('click', () => {
  el.settingsBackdrop.classList.remove('hidden');
});

el.btnCloseSettings.addEventListener('click', () => {
  el.settingsBackdrop.classList.add('hidden');
});

el.settingsBackdrop.addEventListener('click', (e) => {
  if (e.target === el.settingsBackdrop) {
    el.settingsBackdrop.classList.add('hidden');
  }
});

el.toggleCutin.addEventListener('change', () => {
  prefs.showCutin = el.toggleCutin.checked;
  applyDisplayPrefs();
  savePrefs();
});

el.toggleStatusPill.addEventListener('change', () => {
  prefs.showStatusPill = el.toggleStatusPill.checked;
  applyDisplayPrefs();
  savePrefs();
});

el.toggleBottomHud.addEventListener('change', () => {
  prefs.showBottomHud = el.toggleBottomHud.checked;
  applyDisplayPrefs();
  savePrefs();
});

el.toggleSkeleton.addEventListener('change', () => {
  prefs.showSkeleton = el.toggleSkeleton.checked;
  applyDisplayPrefs();
  savePrefs();
});

el.toggleEasyMode.addEventListener('change', () => {
  prefs.easyMode = el.toggleEasyMode.checked;
  applyDisplayPrefs();
  savePrefs();
});

el.rangeSensitivity.addEventListener('input', () => {
  prefs.sensitivity = parseFloat(el.rangeSensitivity.value);
  applyDisplayPrefs();
  savePrefs();
});

el.btnSwitchMode.addEventListener('click', () => {
  el.settingsBackdrop.classList.add('hidden');
  if (mode === 'SIM') {
    el.startOverlay.classList.remove('hidden', 'fade-out');
    enterCameraMode();
  } else {
    enterSimMode();
  }
});

el.btnResetCombo.addEventListener('click', () => {
  clearAutoTimers();
  fsm.reset();
  sim.pose = 'NEUTRAL';
  el.settingsBackdrop.classList.add('hidden');
});

// Combo step buttons act as direct pose triggers in Simulator Mode
const stepButtons = [el.stepBlue, el.stepRed, el.stepConverge, el.stepPurple];
for (const btn of stepButtons) {
  btn.addEventListener('click', () => {
    audio.ensureContext();
    if (mode !== 'SIM') return;
    clearAutoTimers();
    const targetPose = btn.dataset.simPose;
    if (targetPose === 'OPEN_PALM' && fsm.convergeCharge < 0.55) {
      // Allow tapping "茈" directly in sim mode to launch immediately
      fsm.forceFirePurple({ x: sim.x, y: sim.y - 0.05 });
      sim.pose = 'OPEN_PALM';
      return;
    }
    if (targetPose === 'PINCH') {
      fsm.blueReady = true;
      fsm.redReady = true;
      fsm.blueCharge = 1;
      fsm.redCharge = 1;
      fsm.blueExpire = 8;
      fsm.redExpire = 8;
    }
    sim.pose = targetPose;
  });
}

// Pointer / Touch tracking for virtual hand in Simulator Mode
function updateSimPointer(clientX, clientY) {
  if (mode !== 'SIM') return;
  const rect = el.stage.getBoundingClientRect();
  sim.x = Math.max(0.12, Math.min(0.88, (clientX - rect.left) / rect.width));
  sim.y = Math.max(0.2, Math.min(0.78, (clientY - rect.top) / rect.height));
}

el.stage.addEventListener('pointermove', (e) => {
  if (mode !== 'SIM') return;
  if (e.target.closest('button, aside, .start-panel')) return;
  updateSimPointer(e.clientX, e.clientY);
});

el.stage.addEventListener('pointerdown', (e) => {
  if (mode !== 'SIM') return;
  if (e.target.closest('button, aside, .start-panel')) return;
  audio.ensureContext();
  updateSimPointer(e.clientX, e.clientY);
});

// Keyboard shortcuts (1/2/3/4 or Space) for desktop testing
window.addEventListener('keydown', (e) => {
  if (mode !== 'SIM') return;
  if (e.key === '1') { clearAutoTimers(); sim.pose = 'POINT_BLUE'; }
  if (e.key === '2') { clearAutoTimers(); sim.pose = 'TWO_RED'; }
  if (e.key === '3') {
    clearAutoTimers();
    fsm.blueReady = true; fsm.redReady = true;
    fsm.blueCharge = 1; fsm.redCharge = 1;
    fsm.blueExpire = 8; fsm.redExpire = 8;
    sim.pose = 'PINCH';
  }
  if (e.key === '4' || e.code === 'Space') {
    clearAutoTimers();
    if (fsm.convergeCharge >= 0.55) {
      sim.pose = 'OPEN_PALM';
    } else {
      fsm.forceFirePurple({ x: sim.x, y: sim.y - 0.05 });
    }
  }
});

window.addEventListener('resize', () => vfx.resize());
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => vfx.resize());
}
window.addEventListener('orientationchange', () => setTimeout(() => vfx.resize(), 180));

function updateHUD(snap) {
  // Fill bars
  el.fillBlue.style.height = `${Math.round(snap.blueCharge * 100)}%`;
  el.fillRed.style.height = `${Math.round(snap.redCharge * 100)}%`;
  el.fillConverge.style.height = `${Math.round(snap.convergeCharge * 100)}%`;
  el.fillPurple.style.height = snap.state === 'PURPLE_FIRE'
    ? `${Math.round((1 - snap.purpleProgress) * 100)}%`
    : snap.convergeCharge >= 0.58 ? '100%' : '0%';

  el.stepBlue.classList.toggle('ready', snap.blueReady);
  el.stepBlue.classList.toggle('active', snap.state === 'BLUE');

  el.stepRed.classList.toggle('ready', snap.redReady);
  el.stepRed.classList.toggle('active', snap.state === 'RED');

  el.stepConverge.classList.toggle('ready', snap.convergeCharge >= 0.58);
  el.stepConverge.classList.toggle('active', snap.state === 'CONVERGING');

  el.stepPurple.classList.toggle('ready', snap.convergeCharge >= 0.58);
  el.stepPurple.classList.toggle('active', snap.state === 'PURPLE_FIRE');

  // Contextual next-step prompt
  if (snap.state === 'PURPLE_FIRE') {
    el.nextHint.textContent = '虛式「茈」發動中！';
  } else if (snap.state === 'CONVERGING') {
    el.nextHint.textContent = snap.convergeCharge >= 0.58
      ? '融合就緒！瞬間彈指或五指張開發射「茈」'
      : '保持握拳或捏指，蒼與赫正在高速融合...';
  } else if (snap.blueReady && snap.redReady) {
    el.nextHint.textContent = '食指「蒼」× 中指「赫」就緒！握拳或捏指融合';
  } else if (snap.blueReady) {
    el.nextHint.textContent = '「蒼」已停在食指！伸出中指（比 2）讓「赫」停在中指';
  } else if (snap.redReady) {
    el.nextHint.textContent = '「赫」已停在中指！只伸食指（比 1）召喚「蒼」';
  } else if (snap.easyMode) {
    el.nextHint.textContent = '簡易模式：握拳或捏指直接融合，張開發射「茈」';
  } else if (mode === 'SIM') {
    el.nextHint.textContent = '滑動畫面移動手勢，點選下方 01→02→03→04 或按「自動試播」';
  } else if (!snap.handPresent) {
    el.nextHint.textContent = '請將單手舉到鏡頭前，比出食指（1）召喚「蒼」';
  } else {
    el.nextHint.textContent = '比「1」食指召喚「蒼」，或比「2」召喚「赫」';
  }
}

// Main 60fps animation loop
let lastTime = performance.now();
let fpsFrames = 0;
let fpsClock = performance.now();

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.max(0.001, (now - lastTime) / 1000);
  lastTime = now;

  fpsFrames += 1;
  if (now - fpsClock >= 500) {
    const fps = Math.round((fpsFrames * 1000) / (now - fpsClock));
    if (mode !== 'NONE') {
      el.fpsReadout.textContent = `${fps} FPS`;
    }
    fpsFrames = 0;
    fpsClock = now;
  }

  let detection = null;
  if (mode === 'CAMERA') {
    const detected = tracker.detect(vfx.width, vfx.height);
    if (detected !== undefined) {
      latestLandmarks = detected;
    }
    if (latestLandmarks) {
      detection = classifyHandPose(latestLandmarks);
    }
  } else if (mode === 'SIM') {
    // Subtle natural breathing motion for virtual hand
    const swayX = Math.sin(now * 0.0018) * 0.012;
    const swayY = Math.cos(now * 0.0022) * 0.012;
    const aspect = vfx.height / Math.max(1, vfx.width);
    latestLandmarks = buildSyntheticHand(sim.x + swayX, sim.y + swayY, sim.pose, 0.24, aspect);
    detection = classifyHandPose(latestLandmarks);
    // Guarantee exact intended pose in simulator mode
    detection.pose = sim.pose;
  }

  const snap = fsm.update(dt, detection);
  audio.updateLoopState(snap.state, snap.convergeCharge);
  const cameraLive = mode === 'CAMERA' && tracker.cameraActive;
  if (!vfx.glRenderer.ready && cameraLive) {
    el.video.style.opacity = '1';
  }
  vfx.render(dt, snap, latestLandmarks, {
    video: el.video,
    cameraActive: cameraLive,
    mirrored: tracker.mirrored
  });
  updateHUD(snap);
}

requestAnimationFrame(tick);

// Register PWA Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
