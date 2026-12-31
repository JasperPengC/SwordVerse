import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyHand, GestureStabilizer, OneEuroFilter, GESTURE } from '../src/gesture.js';

const ASPECT = 4 / 3;

function toLandmark(x, y, z = 0) {
  return { x: x / ASPECT, y, z };
}

function fingerChain(mcp, dir, length, extended, curlSide = 1) {
  const d = Math.hypot(dir[0], dir[1]);
  const ux = dir[0] / d;
  const uy = dir[1] / d;
  const l1 = 0.42 * length;
  const l2 = 0.32 * length;
  const l3 = 0.26 * length;
  const pts = [mcp];
  if (extended) {
    pts.push([mcp[0] + ux * l1, mcp[1] + uy * l1]);
    pts.push([mcp[0] + ux * (l1 + l2), mcp[1] + uy * (l1 + l2)]);
    pts.push([mcp[0] + ux * (l1 + l2 + l3), mcp[1] + uy * (l1 + l2 + l3)]);
  } else {
    const pip = [mcp[0] + ux * l1, mcp[1] + uy * l1];
    const dip = [pip[0] + curlSide * 0.18 * length, pip[1] - uy * l2];
    const tip = [dip[0] - curlSide * 0.06 * length, dip[1] - uy * l3 * 0.8];
    pts.push(pip, dip, tip);
  }
  return pts;
}

function makeHand({ fingers, thumb = true }) {
  const wrist = [0.5, 0.92];
  const mcps = [
    [0.42, 0.63],
    [0.5, 0.6],
    [0.585, 0.625],
    [0.66, 0.66],
  ];
  const dirs = [
    [-0.12, -1],
    [-0.02, -1],
    [0.08, -1],
    [0.18, -1],
  ];
  const lengths = [0.3, 0.33, 0.31, 0.25];
  const lm = new Array(21).fill(null);
  lm[0] = toLandmark(wrist[0], wrist[1]);

  // thumb
  const thumbBase = [0.4, 0.78];
  lm[1] = toLandmark(thumbBase[0], thumbBase[1]);
  if (thumb) {
    lm[2] = toLandmark(0.33, 0.72);
    lm[3] = toLandmark(0.28, 0.65);
    lm[4] = toLandmark(0.25, 0.59);
  } else {
    lm[2] = toLandmark(0.36, 0.75);
    lm[3] = toLandmark(0.41, 0.7);
    lm[4] = toLandmark(0.44, 0.68);
  }

  for (let f = 0; f < 4; f++) {
    const chain = fingerChain(mcps[f], dirs[f], lengths[f], fingers[f], f % 2 === 0 ? 1 : -1);
    const base = 5 + f * 4;
    for (let j = 0; j < 4; j++) {
      lm[base + j] = toLandmark(chain[j][0], chain[j][1]);
    }
  }
  return lm;
}

const HANDS = {
  fist: makeHand({ fingers: [false, false, false, false], thumb: false }),
  point: makeHand({ fingers: [true, false, false, false], thumb: false }),
  three: makeHand({ fingers: [true, true, true, false], thumb: true }),
  open: makeHand({ fingers: [true, true, true, true], thumb: true }),
  two: makeHand({ fingers: [true, true, false, false], thumb: false }),
  middleOnly: makeHand({ fingers: [false, true, false, false], thumb: false }),
};

test('classifyHand recognizes the four target gestures', () => {
  assert.equal(classifyHand(HANDS.fist).gesture, GESTURE.FIST);
  assert.equal(classifyHand(HANDS.point).gesture, GESTURE.POINT);
  assert.equal(classifyHand(HANDS.three).gesture, GESTURE.THREE);
  assert.equal(classifyHand(HANDS.open).gesture, GESTURE.OPEN);
  assert.equal(classifyHand(HANDS.two).gesture, GESTURE.UNKNOWN);
  assert.equal(classifyHand(HANDS.middleOnly).gesture, GESTURE.UNKNOWN);
  assert.equal(classifyHand(null), null);
  assert.equal(classifyHand([]), null);
});

test('classifyHand reports extended fingers and palm center', () => {
  const res = classifyHand(HANDS.three);
  assert.deepEqual(res.extended, [true, true, true, false]);
  assert.equal(res.count, 3);
  assert.ok(res.center.x > 0.34 && res.center.x < 0.45);
  assert.ok(res.center.y > 0.6 && res.center.y < 0.85);
  assert.ok(res.palmSize > 0.2 && res.palmSize < 0.4);
});

test('classifyHand stays stable under landmark noise', () => {
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };
  for (let i = 0; i < 200; i++) {
    const noisy = HANDS.three.map((p) => ({ x: p.x + rand() * 0.01, y: p.y + rand() * 0.01, z: p.z }));
    assert.equal(classifyHand(noisy).gesture, GESTURE.THREE);
  }
});

test('GestureStabilizer requires consecutive stable frames and rejects flicker', () => {
  const st = new GestureStabilizer({ windowSize: 5, switchFrames: 4, handLostMs: 220 });
  let t = 0;
  const feed = (lm, dt = 33) => {
    t += dt;
    const cls = lm ? classifyHand(lm) : null;
    return st.update(cls, t);
  };

  // 4 frames of point switch
  let s;
  for (let i = 0; i < 3; i++) s = feed(HANDS.point);
  assert.equal(s.stableGesture, null);
  s = feed(HANDS.point);
  assert.equal(s.stableGesture, GESTURE.POINT);
  assert.equal(s.present, true);

  // a 3-frame blip of open must not switch
  for (let i = 0; i < 3; i++) s = feed(HANDS.open);
  assert.equal(s.stableGesture, GESTURE.POINT);
  s = feed(HANDS.point);
  assert.equal(s.stableGesture, GESTURE.POINT);

  // unknown gesture holds current mode
  for (let i = 0; i < 8; i++) s = feed(HANDS.two);
  assert.equal(s.stableGesture, GESTURE.POINT);

  // sustained open switches after window lag + confirmation frames
  for (let i = 0; i < 4; i++) s = feed(HANDS.open);
  assert.equal(s.stableGesture, GESTURE.POINT);
  for (let i = 0; i < 2; i++) s = feed(HANDS.open);
  assert.equal(s.stableGesture, GESTURE.OPEN);

  // intermittent flicker during open should not break stabilized fingers
  for (let i = 0; i < 12; i++) {
    s = feed(i % 3 === 0 ? HANDS.three : HANDS.open);
  }
  assert.equal(s.stableGesture, GESTURE.OPEN);
});

test('GestureStabilizer handles hand loss with grace period', () => {
  const st = new GestureStabilizer({ windowSize: 5, switchFrames: 4, handLostMs: 220 });
  let t = 0;
  const feed = (lm, dt) => {
    t += dt;
    return st.update(lm ? classifyHand(lm) : null, t);
  };
  for (let i = 0; i < 6; i++) feed(HANDS.fist, 33);
  let s = st.state(t);
  assert.equal(s.stableGesture, GESTURE.FIST);
  assert.equal(s.present, true);

  s = feed(null, 100);
  assert.equal(s.present, true);
  s = feed(null, 200);
  assert.equal(s.present, false);
  assert.deepEqual(s.fingers, [false, false, false, false]);

  // reacquire requires fresh confirmation
  s = feed(HANDS.three, 33);
  assert.equal(s.present, true);
  assert.equal(s.stableGesture, null);
  for (let i = 0; i < 3; i++) s = feed(HANDS.three, 33);
  assert.equal(s.stableGesture, GESTURE.THREE);
});

test('OneEuroFilter smooths jitter and follows fast motion', () => {
  const f = new OneEuroFilter({ minCutoff: 1.4, beta: 1.2, dCutoff: 1.0 });
  assert.equal(f.filter(0.5, 0.033), 0.5);
  assert.equal(f.filter(0.6, 0), 0.5);

  let x = 0.5;
  let prev = x;
  for (let i = 0; i < 60; i++) {
    const noisy = 0.5 + (i % 2 === 0 ? 0.02 : -0.02);
    x = f.filter(noisy, 0.033);
    assert.ok(Math.abs(x - prev) < 0.05);
    prev = x;
  }
  assert.ok(Math.abs(x - 0.5) < 0.02);

  f.reset();
  assert.equal(f.filter(0, 0.033), 0);
  let y = 0;
  let steps = 0;
  while (y < 0.95 && steps < 60) {
    y = f.filter(1, 0.033);
    steps++;
  }
  assert.ok(steps < 30, `expected fast tracking, took ${steps} frames`);
});
