const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const TIP_INDICES = [4, 8, 12, 16, 20];
const INPUT_MAX_SIDE = 384;
const MAX_CONSECUTIVE_ERRORS = 8;

function makeError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function withTimeout(promise, ms, code, onLate) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(makeError(code, code));
    }, ms);
    promise.then(
      (value) => {
        if (settled) {
          onLate?.(value);
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function waitForVideoMetadata(video, timeoutMs) {
  if (video.readyState >= 1 && video.videoWidth > 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let done = false;
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('error', onError);
    };
    const finish = (err) => {
      if (done) return;
      done = true;
      cleanup();
      if (err) reject(err);
      else resolve();
    };
    const onLoaded = () => {
      if (video.videoWidth > 0) finish(null);
      else finish(makeError('NO_FRAME', '摄像头没有输出画面'));
    };
    const onError = () => finish(makeError('VIDEO_ERROR', video.error?.message || '摄像头画面错误'));
    const timer = setTimeout(() => finish(makeError('VIDEO_TIMEOUT', '摄像头画面加载超时')), timeoutMs);
    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('error', onError);
    if (video.readyState >= 1 && video.videoWidth > 0) onLoaded();
  });
}

export function describeCameraError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return '无法访问摄像头：浏览器拒绝了摄像头权限，请在地址栏允许访问后重新加载。';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return '未检测到摄像头：请确认摄像头已连接后重新加载。';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return '摄像头无法启动：可能被其他程序占用，请关闭占用摄像头的程序后重新加载。';
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return '摄像头不支持所需参数：请更换摄像头后重试。';
  }
  return `摄像头初始化失败：${err?.message || '未知错误'}`;
}

export class HandTracker {
  constructor({ video, overlayCanvas, onResult, onError, onStage }) {
    this.video = video;
    this.overlayCanvas = overlayCanvas;
    this.onResult = onResult;
    this.onError = onError;
    this.onStage = onStage;
    this.worker = null;
    this.workerReady = false;
    this.busy = false;
    this._framePending = false;
    this.failed = false;
    this.stopped = false;
    this.delegate = '';
    this.stream = null;
    this._frameHandle = null;
    this._interval = null;
    this._errors = 0;
    this._lastResultAt = 0;
    this._lastCaptureAt = 0;
    this.stats = {
      frames: 0,
      hands: 0,
      drops: 0,
      errors: 0,
      inferMs: 0,
      resultFps: 0,
      captureFps: 0,
    };
  }

  getStats() {
    const r = (v) => Math.round(v * 10) / 10;
    return {
      captureFps: r(this.stats.captureFps),
      resultFps: r(this.stats.resultFps),
      inferenceMs: r(this.stats.inferMs),
      frames: this.stats.frames,
      hands: this.stats.hands,
      drops: this.stats.drops,
      errors: this.stats.errors,
      inputMaxSide: INPUT_MAX_SIDE,
    };
  }

  async start() {
    this.onStage?.('camera');
    await this._startCamera();
    this.onStage?.('model');
    await this._startWorker();
    this._startFrameLoop();
    this.onStage?.('ready');
  }

  async _startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('当前浏览器不支持摄像头访问，请使用最新版 Chrome 或 Edge 打开页面。');
    }
    let stream;
    try {
      stream = await withTimeout(
        navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30, max: 30 },
          },
        }),
        30000,
        'CAMERA_TIMEOUT',
        (late) => late.getTracks().forEach((t) => t.stop())
      );
    } catch (err) {
      if (err?.code === 'CAMERA_TIMEOUT') {
        throw new Error('启动摄像头超时：请在浏览器地址栏允许摄像头权限后重新加载。');
      }
      throw new Error(describeCameraError(err));
    }

    this.stream = stream;
    const video = this.video;
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;

    try {
      await waitForVideoMetadata(video, 10000);
    } catch (err) {
      this._stopStream();
      if (err?.code === 'VIDEO_TIMEOUT') {
        throw new Error('摄像头画面加载超时：请关闭占用摄像头的程序后重新加载。');
      }
      throw new Error(`摄像头画面异常：${err?.message || '未知错误'}`);
    }

    try {
      await video.play();
    } catch (err) {
      this._stopStream();
      throw new Error(`无法播放摄像头画面：${err?.message || '未知错误'}`);
    }

    const ratio = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 4 / 3;
    const panel = this.overlayCanvas.parentElement;
    if (panel) panel.style.aspectRatio = `${ratio}`;
    this.canvasWidth = 320;
    this.canvasHeight = Math.round(320 / ratio);
    this.overlayCanvas.width = this.canvasWidth;
    this.overlayCanvas.height = this.canvasHeight;
  }

  _startWorker() {
    return new Promise((resolve, reject) => {
      let worker;
      try {
        worker = new Worker(new URL('./handWorker.js', import.meta.url));
      } catch (err) {
        reject(new Error(`无法启动手势识别线程：${err?.message || '未知错误'}`));
        return;
      }
      this.worker = worker;
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        worker.onmessage = null;
        worker.onerror = null;
        worker.terminate();
        this.worker = null;
        reject(new Error('手势识别模型加载超时：请检查本地服务是否正常后重新加载。'));
      }, 45000);

      worker.onerror = (event) => {
        const message = event?.message || '未知错误';
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          worker.terminate();
          this.worker = null;
          reject(new Error(`手势识别线程加载失败：${message}`));
          return;
        }
        this._emitError(new Error(`手势识别线程异常：${message}`));
      };

      worker.onmessage = (event) => {
        const msg = event.data;
        if (!msg) return;

        if (msg.type === 'progress') {
          this.onStage?.(msg.stage);
          return;
        }

        if (msg.type === 'ready') {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this.workerReady = true;
          this.delegate = msg.delegate || 'CPU';
          resolve();
          return;
        }

        if (msg.type === 'error') {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            worker.terminate();
            this.worker = null;
            reject(new Error(`手势识别模型加载失败：${msg.message}`));
          } else {
            this._emitError(new Error(`手势识别异常：${msg.message}`));
          }
          return;
        }

        if (msg.type === 'result') {
          this.busy = false;
          const kick = () => {
            if (this._framePending) this._sendFrame();
          };
          const now = performance.now();
          if (msg.dropped) {
            this.stats.drops++;
            kick();
            return;
          }
          if (msg.error) {
            this._errors++;
            this.stats.errors++;
            if (this._errors >= MAX_CONSECUTIVE_ERRORS) {
              this._emitError(new Error(`手势识别异常：${msg.error}`));
            } else {
              this.onResult?.(null, now);
            }
            kick();
            return;
          }
          this._errors = 0;
          this.stats.hands++;
          if (msg.inferenceMs > 0) {
            this.stats.inferMs = this.stats.inferMs
              ? this.stats.inferMs * 0.85 + msg.inferenceMs * 0.15
              : msg.inferenceMs;
          }
          if (this._lastResultAt) {
            const dt = now - this._lastResultAt;
            if (dt > 0) {
              const inst = 1000 / dt;
              this.stats.resultFps = this.stats.resultFps
                ? this.stats.resultFps * 0.9 + inst * 0.1
                : inst;
            }
          }
          this._lastResultAt = now;
          this.onResult?.(msg.hand, now);
          kick();
        }
      };

      worker.postMessage({ type: 'init' });
    });
  }

  _startFrameLoop() {
    this.stopped = false;
    const video = this.video;
    if (typeof video.requestVideoFrameCallback === 'function') {
      const onVideoFrame = () => {
        if (this.stopped) return;
        this._framePending = true;
        this._frameHandle = video.requestVideoFrameCallback(onVideoFrame);
        this._sendFrame();
      };
      this._frameHandle = video.requestVideoFrameCallback(onVideoFrame);
    } else {
      this._interval = setInterval(() => {
        if (this.stopped) return;
        this._framePending = true;
        this._sendFrame();
      }, 33);
    }
  }

  async _sendFrame() {
    if (this.busy || this.failed || this.stopped || !this.workerReady || !this.worker) return;
    const video = this.video;
    if (video.readyState < 2 || !video.videoWidth) return;
    this.busy = true;
    this._framePending = false;
    const timestamp = performance.now();
    const maxDim = Math.max(video.videoWidth, video.videoHeight);
    const scale = maxDim > INPUT_MAX_SIDE ? INPUT_MAX_SIDE / maxDim : 1;
    let bitmap;
    try {
      if (scale < 1) {
        bitmap = await createImageBitmap(video, {
          resizeWidth: Math.max(1, Math.round(video.videoWidth * scale)),
          resizeHeight: Math.max(1, Math.round(video.videoHeight * scale)),
          resizeQuality: 'medium',
        });
      } else {
        bitmap = await createImageBitmap(video);
      }
    } catch {
      try {
        bitmap = await createImageBitmap(video);
      } catch {
        this.busy = false;
        return;
      }
    }
    if (this.stopped || this.failed || !this.worker) {
      bitmap.close?.();
      this.busy = false;
      return;
    }
    const now = performance.now();
    if (this._lastCaptureAt) {
      const dt = now - this._lastCaptureAt;
      if (dt > 0) {
        const inst = 1000 / dt;
        this.stats.captureFps = this.stats.captureFps
          ? this.stats.captureFps * 0.9 + inst * 0.1
          : inst;
      }
    }
    this._lastCaptureAt = now;
    this.stats.frames++;
    this.worker.postMessage({ type: 'frame', bitmap, timestamp }, [bitmap]);
  }

  _emitError(err) {
    if (this.failed) return;
    this.failed = true;
    this.onError?.(err);
  }

  drawOverlay(hand, classification) {
    const canvas = this.overlayCanvas;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (!hand || !hand.landmarks || hand.landmarks.length < 21) return;
    const lm = hand.landmarks;
    const mx = (p) => (1 - p.x) * w;
    const my = (p) => p.y * h;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.moveTo(mx(lm[a]), my(lm[a]));
      ctx.lineTo(mx(lm[b]), my(lm[b]));
    }
    ctx.strokeStyle = 'rgba(125, 249, 212, 0.16)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(170, 255, 230, 0.72)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    const extended = classification?.extended || [];
    const thumbActive = !!classification?.thumbActive;
    for (let i = 0; i < 21; i++) {
      const p = lm[i];
      const tipPos = TIP_INDICES.indexOf(i);
      let color = 'rgba(170, 255, 230, 0.6)';
      let radius = 1.7;
      if (tipPos >= 0) {
        const active = tipPos === 0 ? thumbActive : extended[tipPos - 1];
        color = active ? 'rgba(255, 230, 165, 0.95)' : 'rgba(170, 255, 230, 0.45)';
        radius = active ? 3 : 2.1;
      }
      ctx.beginPath();
      ctx.arc(mx(p), my(p), radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }

    if (classification?.pinch) {
      const tx = mx(lm[4]);
      const ty = my(lm[4]);
      const ix = mx(lm[8]);
      const iy = my(lm[8]);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(ix, iy);
      ctx.strokeStyle = 'rgba(194, 166, 255, 0.5)';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(230, 220, 255, 0.95)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc((tx + ix) / 2, (ty + iy) / 2, 6, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(220, 205, 255, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    if (classification?.center) {
      const cx = (1 - classification.center.x) * w;
      const cy = classification.center.y * h;
      ctx.beginPath();
      ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(125, 249, 212, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 1.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(235, 255, 248, 0.95)';
      ctx.fill();
    }
  }

  _stopStream() {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
    }
  }

  stop() {
    this.stopped = true;
    this._framePending = false;
    if (this._frameHandle != null && typeof this.video.cancelVideoFrameCallback === 'function') {
      this.video.cancelVideoFrameCallback(this._frameHandle);
    }
    if (this._interval) {
      clearInterval(this._interval);
      this._interval = null;
    }
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.workerReady = false;
    this._stopStream();
  }
}
