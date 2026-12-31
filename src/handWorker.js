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
    const canvas = new OffscreenCanvas(96, 72);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#7a7a7a';
    ctx.fillRect(0, 0, 96, 72);
    const bitmap = await createImageBitmap(canvas);
    lm.detectForVideo(bitmap, 1);
    bitmap.close?.();
    lastTimestamp = 1;
  } catch (err) {
    console.warn('[hand] warmup skipped:', err?.message || err);
  }
}

async function createLandmarker(preferGpu) {
  self.postMessage({ type: 'progress', stage: 'wasm' });
  const fileset = await FilesetResolver.forVisionTasks(wasmBase);
  const options = (delegate) => ({
    baseOptions: {
      modelAssetPath: modelPath,
      delegate,
    },
    runningMode: 'VIDEO',
    numHands: 1,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });

  if (preferGpu) {
    try {
      self.postMessage({ type: 'progress', stage: 'model-gpu' });
      const lm = await HandLandmarker.createFromOptions(fileset, options('GPU'));
      return { landmarker: lm, delegate: 'GPU' };
    } catch (err) {
      console.warn('[hand] GPU delegate unavailable, falling back to CPU:', err?.message || err);
    }
  }

  self.postMessage({ type: 'progress', stage: 'model-cpu' });
  const lm = await HandLandmarker.createFromOptions(fileset, options('CPU'));
  return { landmarker: lm, delegate: 'CPU' };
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
      const created = await createLandmarker(msg.preferGpu !== false);
      await warmup(created.landmarker);
      landmarker = created.landmarker;
      self.postMessage({ type: 'ready', delegate: created.delegate });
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
      const result = landmarker.detectForVideo(bitmap, ts);
      self.postMessage({ type: 'result', id, hand: serializeHandResult(result) });
    } catch (err) {
      self.postMessage({
        type: 'error',
        message: err?.message ? String(err.message) : String(err),
      });
    } finally {
      bitmap?.close?.();
      busy = false;
    }
  }
};
