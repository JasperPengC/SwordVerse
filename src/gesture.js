export const GESTURE = Object.freeze({
  FIST: 'fist',
  POINT: 'point',
  TWO: 'two',
  THREE: 'three',
  OPEN: 'open',
  THUMB: 'thumb',
  PINCH: 'pinch',
  UNKNOWN: 'unknown',
});

const FINGER_CHAINS = [
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];

const THUMB_CHAIN = [2, 3, 4];
const THUMB_FULL_CHAIN = [1, 2, 3, 4];
const FEATURE_COUNT = 6;

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function sub(a, b) {
  return [a.x - b.x, a.y - b.y, a.z - b.z];
}

function length(v) {
  return Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
}

function normalize(v) {
  const l = length(v) || 1e-9;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function chainRatio(pts, chain) {
  let total = 0;
  for (let i = 0; i < chain.length - 1; i++) {
    total += length(sub(pts[chain[i + 1]], pts[chain[i]]));
  }
  const chord = length(sub(pts[chain[chain.length - 1]], pts[chain[0]]));
  return chord / (total || 1e-9);
}

function analyzeChain(pts, chain, palmSize) {
  const a = pts[chain[0]];
  const b = pts[chain[1]];
  const c = pts[chain[2]];
  const d = pts[chain[3]];

  const ab = sub(b, a);
  const bc = sub(c, b);
  const cd = sub(d, c);
  const l1 = length(ab);
  const l2 = length(bc);
  const l3 = length(cd);
  const total = l1 + l2 + l3 || 1e-9;
  const chordRatio = length(sub(d, a)) / total;

  const angle1 = l1 > 1e-6 && l2 > 1e-6 ? dot(normalize(ab), normalize(bc)) : 0;
  const angle2 = l2 > 1e-6 && l3 > 1e-6 ? dot(normalize(bc), normalize(cd)) : 0;
  const angleScore = 0.55 * angle1 + 0.45 * angle2;

  const reach = length(sub(d, pts[0])) / palmSize;
  const chordScore = clamp01((chordRatio - 0.52) / 0.34);
  const anglePart = clamp01((angleScore - 0.05) / 0.55);
  const reachPart = clamp01((reach - 0.95) / 0.5);
  const score = chordScore * anglePart * reachPart;
  const extended = chordRatio > 0.72 && angleScore > 0.52 && reach > 1.2;

  return { extended, score, chordRatio, angleScore, reach };
}

function analyzeThumb(pts, palmSize, upX, upY) {
  const a = pts[THUMB_CHAIN[0]];
  const b = pts[THUMB_CHAIN[1]];
  const c = pts[THUMB_CHAIN[2]];
  const ab = sub(b, a);
  const bc = sub(c, b);
  const l1 = length(ab);
  const l2 = length(bc);
  const total = l1 + l2 || 1e-9;
  const chordRatio = length(sub(c, a)) / total;
  const angleScore = l1 > 1e-6 && l2 > 1e-6 ? dot(normalize(ab), normalize(bc)) : 0;
  const fullChordRatio = chainRatio(pts, THUMB_FULL_CHAIN);
  const extended = chordRatio > 0.82 && angleScore > 0.55 && fullChordRatio > 0.78;
  const score =
    clamp01((chordRatio - 0.62) / 0.3) *
    clamp01((angleScore - 0.25) / 0.6) *
    clamp01((fullChordRatio - 0.6) / 0.3);

  const tipAlong = ((c.x - pts[0].x) * upX + (c.y - pts[0].y) * upY) / palmSize;
  const tipToIndexMcp = length(sub(c, pts[5])) / palmSize;
  const tipToMiddleMcp = length(sub(c, pts[9])) / palmSize;
  const raised = extended && tipAlong > 0.78 && tipToIndexMcp > 0.5 && tipToMiddleMcp > 0.72;

  return {
    extended,
    raised,
    score,
    chordRatio,
    angleScore,
    fullChordRatio,
    tipAlong,
    tipToIndexMcp,
    tipToMiddleMcp,
  };
}

function gestureFromFeatures(extended, thumbRaised, pinch) {
  if (pinch) return GESTURE.PINCH;
  const [index, middle, ring, pinky] = extended;
  if (!index && !middle && !ring && !pinky) return thumbRaised ? GESTURE.THUMB : GESTURE.FIST;
  if (index && !middle && !ring && !pinky) return GESTURE.POINT;
  if (index && middle && !ring && !pinky) return GESTURE.TWO;
  if (index && middle && ring && !pinky) return GESTURE.THREE;
  if (index && middle && ring && pinky) return GESTURE.OPEN;
  return GESTURE.UNKNOWN;
}

export function classifyHand(landmarks, aspect = 4 / 3) {
  if (!landmarks || landmarks.length < 21) return null;

  const pts = new Array(21);
  for (let i = 0; i < 21; i++) {
    const p = landmarks[i];
    pts[i] = { x: p.x * aspect, y: p.y, z: (p.z ?? 0) * aspect };
  }

  const palmVec = sub(pts[9], pts[0]);
  const palmSize = length(palmVec);
  if (palmSize < 1e-4) return null;
  const up = normalize(palmVec);
  const upX = up[0];
  const upY = up[1];

  const fingers = FINGER_CHAINS.map((chain) => analyzeChain(pts, chain, palmSize));
  const thumb = analyzeThumb(pts, palmSize, upX, upY);
  const extended = fingers.map((f) => f.extended);
  const count = extended.reduce((n, e) => n + (e ? 1 : 0), 0);

  const pinchDist = length(sub(pts[4], pts[8])) / palmSize;
  const pinch =
    pinchDist < 0.38 &&
    fingers[0].chordRatio > 0.62 &&
    fingers[0].reach > 1.15 &&
    thumb.extended;

  const gesture = gestureFromFeatures(extended, thumb.raised, pinch);

  const palmWeights = [
    [0, 0.12],
    [5, 0.2],
    [9, 0.3],
    [13, 0.22],
    [17, 0.16],
  ];
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const [idx, w] of palmWeights) {
    const p = landmarks[idx];
    cx += p.x * w;
    cy += p.y * w;
    cz += (p.z ?? 0) * w;
  }

  const roll = Math.atan2(upX, -upY);
  const tilt = clamp(upX, -1, 1);

  return {
    gesture,
    extended,
    count,
    thumbExtended: thumb.extended,
    thumbActive: thumb.raised,
    pinch,
    pinchDist,
    scores: fingers.map((f) => f.score),
    thumbScore: thumb.score,
    palmSize,
    roll,
    tilt,
    center: { x: cx, y: cy, z: cz },
  };
}

function featuresOf(result) {
  const ext = result?.extended || [];
  return [
    !!ext[0],
    !!ext[1],
    !!ext[2],
    !!ext[3],
    !!result?.thumbActive,
    !!result?.pinch,
  ];
}

export class GestureStabilizer {
  constructor({
    windowMs = 160,
    minFrames = 2,
    confirmMs = 75,
    handLostMs = 420,
    resetMs = 1000,
  } = {}) {
    this.windowMs = windowMs;
    this.minFrames = minFrames;
    this.confirmMs = confirmMs;
    this.handLostMs = handLostMs;
    this.resetMs = resetMs;
    this.history = [];
    this.stableFeatures = new Array(FEATURE_COUNT).fill(false);
    this.stableGesture = null;
    this.pending = null;
    this.pendingFrames = 0;
    this.pendingSince = 0;
    this.present = false;
    this.lastSeen = -Infinity;
    this.stableSince = 0;
  }

  _resetPending() {
    this.pending = null;
    this.pendingFrames = 0;
    this.pendingSince = 0;
  }

  _majority(now) {
    while (this.history.length && now - this.history[0].t > this.windowMs) {
      this.history.shift();
    }
    const n = this.history.length;
    if (!n) return new Array(FEATURE_COUNT).fill(false);
    const need = Math.floor(n / 2) + 1;
    const out = new Array(FEATURE_COUNT).fill(false);
    for (let k = 0; k < FEATURE_COUNT; k++) {
      let votes = 0;
      for (const item of this.history) {
        if (item.f[k]) votes++;
      }
      out[k] = votes >= need;
    }
    return out;
  }

  update(result, now) {
    if (!result) {
      this._resetPending();
      const gap = now - this.lastSeen;
      if (gap > this.handLostMs) {
        this.present = false;
        this.history.length = 0;
        this.stableFeatures = new Array(FEATURE_COUNT).fill(false);
        if (gap > this.resetMs && this.stableGesture !== null) {
          this.stableGesture = null;
          this.stableSince = now;
        }
      }
      return this.state(now);
    }

    const gap = now - this.lastSeen;
    if (!this.present) {
      this.present = true;
      this.history.length = 0;
      this._resetPending();
      if (gap > this.resetMs) {
        this.stableGesture = null;
        this.stableSince = now;
      }
    }
    this.lastSeen = now;

    this.history.push({ t: now, f: featuresOf(result) });
    const features = this._majority(now);
    this.stableFeatures = features;

    const candidate = gestureFromFeatures(features.slice(0, 4), features[4], features[5]);
    if (candidate === GESTURE.UNKNOWN) {
      this._resetPending();
    } else if (candidate === this.pending) {
      this.pendingFrames++;
    } else {
      this.pending = candidate;
      this.pendingFrames = 1;
      this.pendingSince = now;
    }

    if (
      this.pending &&
      this.pendingFrames >= this.minFrames &&
      now - this.pendingSince >= this.confirmMs
    ) {
      if (this.stableGesture !== this.pending) {
        this.stableGesture = this.pending;
        this.stableSince = now;
      }
    }

    return this.state(now);
  }

  state(now) {
    return {
      present: this.present,
      stableGesture: this.stableGesture,
      candidate: this.pending,
      pendingFrames: this.pendingFrames,
      fingers: this.stableFeatures.slice(0, 4),
      thumb: this.stableFeatures[4],
      pinch: this.stableFeatures[5],
      since: this.stableSince,
    };
  }
}

function smoothingAlpha(cutoff, dt) {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

export class OneEuroFilter {
  constructor({ minCutoff = 1.4, beta = 1.2, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.reset();
  }

  reset() {
    this.primed = false;
    this.value = 0;
    this.derivative = 0;
  }

  filter(value, dt) {
    if (!this.primed) {
      this.primed = true;
      this.value = value;
      this.derivative = 0;
      return value;
    }
    if (!(dt > 0)) return this.value;
    const step = Math.min(dt, 0.1);
    const rawDerivative = (value - this.value) / step;
    const dAlpha = smoothingAlpha(this.dCutoff, step);
    this.derivative += dAlpha * (rawDerivative - this.derivative);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.derivative);
    const alpha = smoothingAlpha(cutoff, step);
    this.value += alpha * (value - this.value);
    return this.value;
  }
}
