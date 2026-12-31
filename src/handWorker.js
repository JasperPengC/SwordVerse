importScripts('../vendor/mediapipe-tasks/vision_bundle.js');

const { FilesetResolver, HandLandmarker } = self.Vision;
const wasmBase = new URL('../vendor/mediapipe-tasks/wasm', self.location.href).href;
const modelPath = new URL('../vendor/models/hand_landmarker.task', self.location.href).href;

let landmarker = null;
let lastTimestamp = 0;
let busy = false;

function fail(err) {
  busy = false;
  self.postMessage({
    type: 'error',
    message: err?.message ? String(err.message) : String(err),
  });
}

async function warmup(lm) {
  try {
    const canvas = new OffscreenCanvas(384, 288);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#7a7a7a';
    ctx.fillRect(0, 0, 384, 288);
    const bitmap = await createImageBitmap(canvas);
    for (let i = 1; i <= 3; i++) {
      lm.detectForVideo(bitmap, i);
      lastTimestamp = i;
    }
    bitmap.close?.();
  } catch (err) {
    console.warn('[hand] warmup skipped:', err?.message || err);
  }
}

async function createLandmarker() {
  self.postMessage({ type: 'progress', stage: 'model' });
  const fileset = await FilesetResolver.forVisionTasks(wasmBase);
  const lm = await HandLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: modelPath,
      delegate: 'CPU',
    },
    runningMode: 'VIDEO',
    numHands: 1,
    minHandDetectionConfidence: 0.45,
    minHandPresenceConfidence: 0.45,
    minTrackingConfidence: 0.45,
  });
  return lm;
}

function serializeHandResult(result) {
  const landmarks = result?.landmarks?.[0];
  if (!landmarks || landmarks.length < 21) return null;
  const handedness = result.handedness?.[0]?.[0];
  return {
    landmarks: landmarks.map((p) => ({ x: p.x, y: p.y, z: p.z })),
    handedness: handedness?.categoryName ?? '',
    score: handedness?.score ?? 1,
  };
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || !msg.type) return;

  if (msg.type === 'init') {
    try {
      const lm = await createLandmarker();
      await warmup(lm);
      landmarker = lm;
      self.postMessage({ type: 'ready', delegate: 'CPU' });
    } catch (err) {
      fail(err);
    }
    return;
  }

  if (msg.type === 'frame') {
    const { bitmap, timestamp, id } = msg;
    if (!landmarker || busy) {
      bitmap?.close?.();
      self.postMessage({ type: 'result', id, hand: null, dropped: true });
      return;
    }
    busy = true;
    try {
      const ts = Math.max(timestamp, lastTimestamp + 1);
      lastTimestamp = ts;
      const t0 = performance.now();
      const result = landmarker.detectForVideo(bitmap, ts);
      const inferenceMs = performance.now() - t0;
      self.postMessage({ type: 'result', id, hand: serializeHandResult(result), inferenceMs });
    } catch (err) {
      self.postMessage({
        type: 'result',
        id,
        hand: null,
        error: err?.message ? String(err.message) : String(err),
      });
    } finally {
      bitmap?.close?.();
      busy = false;
    }
  }
};
