import { SwordScene } from './scene.js';
import { HandTracker } from './tracker.js';
import { classifyHand, GestureStabilizer, OneEuroFilter, GESTURE } from './gesture.js';

const MODE_INFO = {
  idle: { name: '剑阵归位', sub: '握拳 · 收剑入阵', accent: '#7df9d4' },
  fly: { name: '御剑飞行', sub: '一指 · 随心而动', accent: '#8fd8ff' },
  formation: { name: '大庚剑阵', sub: '三指 · 万剑成阵', accent: '#f3d28a' },
  scatter: { name: '天女散剑', sub: '五指 · 剑雨纷飞', accent: '#b9f2ff' },
};

const GESTURE_TO_MODE = {
  [GESTURE.FIST]: 'idle',
  [GESTURE.POINT]: 'fly',
  [GESTURE.THREE]: 'formation',
  [GESTURE.OPEN]: 'scatter',
};

const KEY_TO_MODE = { 1: 'fly', 2: 'formation', 3: 'scatter', 4: 'idle' };

const canvas = document.getElementById('stage');
const video = document.getElementById('camera-video');
const overlayCanvas = document.getElementById('camera-canvas');
const loadingEl = document.getElementById('loading');
const loadingText = document.getElementById('loading-text');
const modeReadout = document.getElementById('mode-readout');
const modeName = document.getElementById('mode-name');
const modeSub = document.getElementById('mode-sub');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const fpsEl = document.getElementById('fps');
const guideRows = Array.from(document.querySelectorAll('.guide-row'));

let scene = null;
let tracker = null;
let currentMode = null;
let ready = false;
let delegate = '';
let manualMode = false;
let lastHandSeen = 0;
let lastResultAt = 0;
let lastStatusAt = 0;
let lastPointerAt = 0;
let lastFrameTs = 0;
let fpsUpdatedAt = 0;
let smoothedFps = 60;
let failed = false;

const pointer = { x: 0, y: 0, active: false };
const stabilizer = new GestureStabilizer({ windowSize: 5, switchFrames: 4, handLostMs: 220 });
const filterX = new OneEuroFilter({ minCutoff: 1.35, beta: 1.15, dCutoff: 1.0 });
const filterY = new OneEuroFilter({ minCutoff: 1.35, beta: 1.15, dCutoff: 1.0 });

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function showLoading(text) {
  if (!loadingEl || !loadingText) return;
  loadingEl.classList.remove('hidden', 'error');
  loadingText.textContent = text;
}

function showError(message) {
  if (!loadingEl || !loadingText) return;
  window.__appStarted = true;
  loadingEl.classList.remove('hidden');
  loadingEl.classList.add('error');
  loadingText.textContent = message;
}

function hideLoading() {
  if (!loadingEl) return;
  loadingEl.classList.remove('error');
  loadingEl.classList.add('hidden');
}

function setStatus(kind, text) {
  const nextClass = kind ? `status-dot ${kind}` : 'status-dot';
  if (statusDot.className !== nextClass) statusDot.className = nextClass;
  if (statusText.textContent !== text) statusText.textContent = text;
}

function applyMode(mode) {
  const info = MODE_INFO[mode];
  if (!info || mode === currentMode) return;
  currentMode = mode;
  scene?.setMode(mode);
  document.documentElement.style.setProperty('--accent', info.accent);
  modeName.textContent = info.name;
  modeSub.textContent = info.sub;
  modeReadout.classList.remove('swap');
  void modeReadout.offsetWidth;
  modeReadout.classList.add('swap');
  for (const row of guideRows) row.classList.toggle('active', row.dataset.mode === mode);
}

function handleStage(stage) {
  if (stage === 'camera') {
    showLoading('正在启动摄像头...');
  } else if (stage === 'model' || stage === 'wasm' || stage === 'model-gpu' || stage === 'model-cpu') {
    showLoading('正在加载手势识别模型...');
  }
}

function handleRuntimeError(err) {
  if (failed) return;
  failed = true;
  ready = false;
  tracker?.stop();
  setStatus('wait', '已停止');
  showError(err?.message || '运行出错，请重新加载重试。');
}

function handleResult(hand, now) {
  if (failed) return;
  lastResultAt = now;

  let classification = null;
  if (hand && hand.landmarks && hand.landmarks.length >= 21) {
    const aspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 4 / 3;
    classification = classifyHand(hand.landmarks, aspect);
  }

  if (classification) {
    lastHandSeen = now;
    manualMode = false;
    const gap = now - lastPointerAt;
    if (gap > 350) {
      filterX.reset();
      filterY.reset();
    }
    const dt = lastPointerAt > 0 ? gap / 1000 : 0.033;
    const gain = 1.28;
    const rawX = clamp((0.5 - classification.center.x) * 2 * gain, -1, 1);
    const rawY = clamp((0.5 - classification.center.y) * 2 * gain, -1, 1);
    pointer.x = filterX.filter(rawX, dt);
    pointer.y = filterY.filter(rawY, dt);
    pointer.active = true;
    lastPointerAt = now;
  } else {
    pointer.active = false;
  }

  const state = stabilizer.update(classification, now);
  if (state.present && state.stableGesture && state.stableGesture !== GESTURE.UNKNOWN) {
    const mode = GESTURE_TO_MODE[state.stableGesture];
    if (mode && mode !== currentMode) applyMode(mode);
  }

  tracker?.drawOverlay(hand, classification);

  if (now - lastStatusAt > 180) {
    lastStatusAt = now;
    if (state.present) {
      setStatus('live', `识别中 · ${delegate}`);
    } else {
      setStatus('wait', `等待手势 · ${delegate}`);
    }
  }
}

function frame(now) {
  const rawDtMs = Math.max(0, now - lastFrameTs);
  lastFrameTs = now;
  const dt = clamp(rawDtMs / 1000, 0.0005, 0.05);

  if (scene) {
    scene.update(dt, now / 1000, pointer);
    scene.render();
  }

  if (rawDtMs > 1 && rawDtMs < 250) {
    const instant = 1000 / rawDtMs;
    smoothedFps += (instant - smoothedFps) * 0.08;
  }

  if (ready) {
    if (!manualMode && currentMode !== 'idle' && now - lastHandSeen > 1600) {
      applyMode('idle');
    }
    if (now - fpsUpdatedAt > 500) {
      fpsUpdatedAt = now;
      fpsEl.textContent = `${Math.round(smoothedFps)} FPS`;
    }
    if (now - lastResultAt > 1000 && now - lastStatusAt > 400) {
      lastStatusAt = now;
      pointer.active = false;
      setStatus('wait', `等待手势 · ${delegate}`);
    }
  }

  requestAnimationFrame(frame);
}

async function boot() {
  window.__appStarted = true;
  showLoading('正在初始化 3D 场景...');

  try {
    scene = new SwordScene(canvas);
  } catch (err) {
    scene = null;
    showError(`3D 场景初始化失败：${err?.message || err}。请确认浏览器支持 WebGL 且已开启硬件加速（可在 chrome://gpu 检查显卡驱动状态）。`);
    return;
  }

  applyMode('idle');
  lastFrameTs = performance.now();
  requestAnimationFrame(frame);

  tracker = new HandTracker({
    video,
    overlayCanvas,
    onResult: handleResult,
    onError: handleRuntimeError,
    onStage: handleStage,
  });

  try {
    await tracker.start();
  } catch (err) {
    showError(err?.message || '启动失败，请刷新页面重试。');
    return;
  }

  ready = true;
  delegate = tracker.delegate || 'CPU';
  lastHandSeen = performance.now();
  setStatus('wait', `等待手势 · ${delegate}`);
  document.body.classList.add('app-ready');
  hideLoading();
}

window.addEventListener('keydown', (event) => {
  if (!ready) return;
  const mode = KEY_TO_MODE[event.key];
  if (!mode) return;
  manualMode = true;
  applyMode(mode);
});

window.addEventListener('beforeunload', () => {
  tracker?.stop();
  scene?.dispose();
});

window.__swordApp = {
  get ready() {
    return ready;
  },
  get mode() {
    return currentMode;
  },
  get delegate() {
    return delegate;
  },
  get pointer() {
    return { x: pointer.x, y: pointer.y, active: pointer.active };
  },
  get fps() {
    return smoothedFps;
  },
  get gesture() {
    return stabilizer.state(performance.now());
  },
  setMode(mode) {
    if (!MODE_INFO[mode]) return;
    manualMode = true;
    applyMode(mode);
  },
};

boot().catch((err) => {
  showError(`启动失败：${err?.message || err}`);
});
