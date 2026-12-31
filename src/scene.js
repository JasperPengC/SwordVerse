import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const FORMATION_COUNT = 760;
const ESCORT_COUNT = 140;
const SWORD_COUNT = FORMATION_COUNT + ESCORT_COUNT;
const STAR_COUNT = 1500;
const MOTE_COUNT = 170;
const TRAIL_CAPACITY = 96;
const TRAIL_SAMPLES = 26;
const TRAIL_LIFE = 1.25;
const RIPPLE_COUNT = 5;
const SPARK_COUNT = 420;
const TWIN_MAIN_COUNT = 520;
const TWIN_STRAND_COUNT = 260;
const TWIN_RING_COUNT = 120;
const FOCUS_HELIX_COUNT = 64;
const FOCUS_STRAND_COUNT = 32;
const FOCUS_RING_COUNT = 232;
const FORM_CENTERS = [[0, 3.0], [-4.05, -2.4], [4.05, -2.4]];
const TAU = Math.PI * 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const MIN_PIXEL_RATIO = 0.65;
const MAX_PIXEL_RATIO = 1.5;
const INITIAL_PIXEL_RATIO = 1.25;

export const MODE_ACCENT = {
  idle: '#7df9d4',
  fly: '#8fd8ff',
  twin: '#c2a6ff',
  formation: '#f3d28a',
  scatter: '#b9f2ff',
  surge: '#ffb86b',
  focus: '#ffe2a6',
};

export const MODE_SETTINGS = {
  idle: { k: 11, zeta: 0.82, scale: 0.92, trailBase: 0.16, trailSpeed: 0.0, trailMax: 0.45, followX: 3.8, followY: 2.2, focusK: 32, focusZeta: 0.82, cameraZ: 21.2 },
  fly: { k: 30, zeta: 0.78, scale: 1.02, trailBase: 0.42, trailSpeed: 0.14, trailMax: 3.4, followX: 9.0, followY: 4.9, focusK: 62, focusZeta: 0.86, cameraZ: 20.4 },
  twin: { k: 15, zeta: 0.76, scale: 0.98, trailBase: 0.28, trailSpeed: 0.045, trailMax: 1.4, followX: 5.2, followY: 2.9, focusK: 42, focusZeta: 0.82, cameraZ: 20.8 },
  formation: { k: 13, zeta: 0.78, scale: 0.94, trailBase: 0.25, trailSpeed: 0.03, trailMax: 1.0, followX: 5.0, followY: 2.8, focusK: 38, focusZeta: 0.82, cameraZ: 20.8 },
  scatter: { k: 6.5, zeta: 0.64, scale: 0.88, trailBase: 0.28, trailSpeed: 0.045, trailMax: 1.35, followX: 3.4, followY: 2.0, focusK: 28, focusZeta: 0.8, cameraZ: 21.4 },
  surge: { k: 12, zeta: 0.74, scale: 0.96, trailBase: 0.26, trailSpeed: 0.04, trailMax: 1.25, followX: 4.6, followY: 2.6, focusK: 36, focusZeta: 0.82, cameraZ: 20.8 },
  focus: { k: 34, zeta: 0.74, scale: 0.94, trailBase: 0.36, trailSpeed: 0.1, trailMax: 2.2, followX: 6.8, followY: 3.8, focusK: 66, focusZeta: 0.86, cameraZ: 19.6 },
};

const MODE_FX = {
  idle: { aura: 0.15, auraScale: 33, spin: 0.035, sparkSpin: 0.28, sparkRise: 0.35, sparkSize: 0.24, sparkIntensity: 0.55 },
  fly: { aura: 0.2, auraScale: 35, spin: 0.07, sparkSpin: 0.55, sparkRise: 0.5, sparkSize: 0.25, sparkIntensity: 0.62 },
  twin: { aura: 0.18, auraScale: 33, spin: 0.05, sparkSpin: 0.42, sparkRise: 0.3, sparkSize: 0.24, sparkIntensity: 0.6 },
  formation: { aura: 0.2, auraScale: 37, spin: 0.04, sparkSpin: 0.3, sparkRise: 0.3, sparkSize: 0.25, sparkIntensity: 0.6 },
  scatter: { aura: 0.16, auraScale: 35, spin: 0.06, sparkSpin: 0.5, sparkRise: 0.35, sparkSize: 0.23, sparkIntensity: 0.55 },
  surge: { aura: 0.22, auraScale: 33, spin: 0.08, sparkSpin: 0.75, sparkRise: 1.15, sparkSize: 0.25, sparkIntensity: 0.68 },
  focus: { aura: 0.12, auraScale: 27, spin: 0.05, sparkSpin: 0.7, sparkRise: 0.28, sparkSize: 0.24, sparkIntensity: 0.62 },
};

const PALETTE = {
  jade: [0.06, 0.8, 0.54],
  ice: [0.08, 0.48, 0.94],
  gold: [0.96, 0.6, 0.16],
  violet: [0.54, 0.3, 0.96],
  rose: [0.95, 0.36, 0.68],
  amber: [0.92, 0.38, 0.06],
  aqua: [0.14, 0.8, 0.9],
  white: [0.95, 0.9, 0.78],
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function createGlowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBackdropTexture() {
  const w = 1024;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(20261231);

  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#020811');
  base.addColorStop(0.52, '#040d17');
  base.addColorStop(1, '#010409');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'lighter';

  const blobs = [
    [0.16, 0.24, 0.46, 'rgba(22, 128, 138, 0.14)'],
    [0.82, 0.2, 0.42, 'rgba(48, 72, 168, 0.16)'],
    [0.52, 0.68, 0.55, 'rgba(16, 88, 112, 0.15)'],
    [0.72, 0.58, 0.32, 'rgba(96, 54, 154, 0.1)'],
    [0.18, 0.7, 0.34, 'rgba(18, 104, 86, 0.1)'],
  ];
  for (const [bx, by, br, color] of blobs) {
    const x = bx * w;
    const y = by * h;
    const r = br * w;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  for (let i = 0; i < 64; i++) {
    const x = (i / 64 + (rand() - 0.5) * 0.018) * w;
    const topY = h * (0.04 + rand() * 0.22);
    const bottomY = h * (0.38 + rand() * 0.32);
    const width = w * (0.012 + rand() * 0.055);
    const lean = (rand() - 0.5) * width * 2.4;
    const pick = rand();
    const hue = pick < 0.45 ? '44, 190, 190' : pick < 0.78 ? '70, 110, 236' : '124, 72, 216';
    const alpha = 0.035 + rand() * 0.06;
    const g = ctx.createLinearGradient(0, topY, 0, bottomY);
    g.addColorStop(0, `rgba(${hue}, 0)`);
    g.addColorStop(0.22, `rgba(${hue}, ${alpha})`);
    g.addColorStop(0.72, `rgba(${hue}, ${alpha * 0.55})`);
    g.addColorStop(1, `rgba(${hue}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.quadraticCurveTo(x + width + lean, (topY + bottomY) / 2, x + lean, bottomY);
    ctx.quadraticCurveTo(x - width * 0.55 + lean, (topY + bottomY) / 2, x - width * 0.35, topY);
    ctx.closePath();
    ctx.fill();
  }

  const halo = ctx.createRadialGradient(w * 0.5, h * 0.48, 0, w * 0.5, h * 0.48, w * 0.52);
  halo.addColorStop(0, 'rgba(28, 112, 122, 0.18)');
  halo.addColorStop(0.42, 'rgba(18, 64, 94, 0.09)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  const mist = ctx.createLinearGradient(0, h * 0.65, 0, h);
  mist.addColorStop(0, 'rgba(0, 0, 0, 0)');
  mist.addColorStop(1, 'rgba(18, 74, 88, 0.15)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, h * 0.65, w, h * 0.35);

  ctx.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRaysTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(4242);
  const cx = size / 2;
  const cy = size / 2;
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 110; i++) {
    const ang = rand() * TAU;
    const len = size * (0.22 + Math.pow(rand(), 1.4) * 0.32);
    const w = size * (0.004 + rand() * 0.018);
    const alpha = 0.04 + rand() * 0.13;
    const x0 = cx + Math.cos(ang) * size * 0.04;
    const y0 = cy + Math.sin(ang) * size * 0.04;
    const x1 = cx + Math.cos(ang) * len;
    const y1 = cy + Math.sin(ang) * len;
    const nx = -Math.sin(ang) * w;
    const ny = Math.cos(ang) * w;
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.55, `rgba(255,255,255,${alpha * 0.45})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1 + nx, y1 + ny);
    ctx.lineTo(x1 - nx, y1 - ny);
    ctx.closePath();
    ctx.fill();
  }
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.3);
  core.addColorStop(0, 'rgba(255,255,255,0.5)');
  core.addColorStop(0.25, 'rgba(255,255,255,0.18)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBladeGeometry() {
  const positions = [];
  const colors = [];
  const pushVert = (p, c) => {
    positions.push(p[0], p[1], p[2]);
    colors.push(c[0], c[1], c[2]);
  };
  const tri = (a, ca, b, cb, c, cc) => {
    pushVert(a, ca);
    pushVert(b, cb);
    pushVert(c, cc);
  };
  const ring = (z, r) => [
    [r, 0, z],
    [0, r, z],
    [-r, 0, z],
    [0, -r, z],
  ];
  const ringCol = (b) => [b, b, b];

  const tip = [0, 0, 1.1];
  const tipCol = [1.28, 1.28, 1.28];
  const sections = [
    { z: 0.54, r: 0.08, b: 0.94 },
    { z: -0.02, r: 0.1, b: 0.74 },
    { z: -0.46, r: 0.062, b: 0.46 },
  ];
  const rings = sections.map((s) => ring(s.z, s.r));
  const cols = sections.map((s) => ringCol(s.b));

  for (let k = 0; k < 4; k++) {
    const k2 = (k + 1) % 4;
    tri(tip, tipCol, rings[0][k], cols[0], rings[0][k2], cols[0]);
  }
  for (let s = 0; s < sections.length - 1; s++) {
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      const a0 = rings[s][k];
      const a1 = rings[s][k2];
      const b0 = rings[s + 1][k];
      const b1 = rings[s + 1][k2];
      tri(a0, cols[s], b0, cols[s + 1], b1, cols[s + 1]);
      tri(a0, cols[s], b1, cols[s + 1], a1, cols[s]);
    }
  }

  const guardCol = [0.82, 0.82, 0.74];
  const guardDim = [0.55, 0.55, 0.5];
  const gz = -0.49;
  const gL = [-0.25, 0, gz];
  const gR = [0.25, 0, gz];
  const gU = [0, 0.05, gz];
  const gD = [0, -0.05, gz];
  const gF = [0, 0, gz + 0.07];
  const gB = [0, 0, gz - 0.07];
  const guardRing = [gL, gU, gR, gD];
  for (let k = 0; k < 4; k++) {
    const a = guardRing[k];
    const b = guardRing[(k + 1) % 4];
    tri(gF, guardCol, a, guardCol, b, guardCol);
    tri(gB, guardDim, b, guardDim, a, guardDim);
  }

  const hiltA = ring(-0.54, 0.036);
  const hiltB = ring(-0.78, 0.03);
  const hiltColA = ringCol(0.4);
  const hiltColB = ringCol(0.26);
  for (let k = 0; k < 4; k++) {
    const k2 = (k + 1) % 4;
    tri(hiltA[k], hiltColA, hiltB[k], hiltColB, hiltB[k2], hiltColB);
    tri(hiltA[k], hiltColA, hiltB[k2], hiltColB, hiltA[k2], hiltColA);
  }
  const pommel = [0, 0, -0.89];
  const pommelCol = [0.56, 0.56, 0.5];
  for (let k = 0; k < 4; k++) {
    const k2 = (k + 1) % 4;
    tri(pommel, pommelCol, hiltB[k2], hiltColB, hiltB[k], hiltColB);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  return geo;
}

const BACKDROP_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const BACKDROP_OVERLAY_FRAG = `
uniform float uTime;
uniform vec3 uAccent;
uniform vec2 uPointer;
uniform float uActive;
varying vec2 vUv;

void main() {
  vec2 uv = vUv;
  float wave1 = sin(uv.x * 5.2 + uTime * 0.08 + sin(uv.y * 4.0 + uTime * 0.05) * 2.0) * 0.5 + 0.5;
  float bandY = 0.7 + sin(uv.x * 3.1 + uTime * 0.06) * 0.1;
  float band = exp(-pow((uv.y - bandY) / 0.17, 2.0));
  vec3 col = mix(vec3(0.02, 0.2, 0.26), vec3(0.09, 0.15, 0.46), wave1) * band * 0.09;

  vec2 c = vec2(0.5 + uPointer.x * 0.08, 0.5 + uPointer.y * 0.05);
  vec2 d2 = (uv - c) * vec2(1.45, 1.0);
  float glow = exp(-dot(d2, d2) * 7.0);
  col += uAccent * glow * (0.04 + 0.07 * uActive);

  float low = exp(-pow((uv.y - 0.12) / 0.2, 2.0));
  col += vec3(0.015, 0.05, 0.07) * low * (0.5 + 0.5 * wave1);

  gl_FragColor = vec4(col, 1.0);
}
`;

const SPARK_VERT = `
attribute vec3 aBase;
attribute vec2 aSeed;
uniform float uTime;
uniform float uSpinPhase;
uniform float uRisePhase;
uniform float uViewHeight;
uniform float uSize;
uniform float uFocusX;
uniform float uFocusY;
varying float vTwinkle;
void main() {
  float sp = 0.45 + 0.55 * aBase.z;
  float ang = aSeed.x + uSpinPhase * sp;
  float rad = aBase.x * (0.78 + 0.22 * sin(uTime * 0.6 + aSeed.y));
  float y = mod(aBase.y + uRisePhase * (0.5 + aBase.z) + 10.0, 20.0) - 10.0;
  vec3 p = vec3(cos(ang) * rad + uFocusX, y + uFocusY + 0.22 * sin(uTime * 0.9 + aSeed.y), sin(ang) * rad * 0.62);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.65 + 0.7 * aBase.z) * (uViewHeight / max(2.0, -mv.z));
  float tw = 0.5 + 0.5 * sin(uTime * 2.1 * sp + aSeed.y * 3.0);
  vTwinkle = 0.25 + 0.75 * pow(tw, 1.6);
}
`;

const SPARK_FRAG = `
uniform vec3 uColor;
uniform float uIntensity;
varying float vTwinkle;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float a = pow(1.0 - d * 2.0, 2.2);
  float core = pow(max(0.0, 1.0 - d * 4.5), 2.0);
  vec3 col = uColor * (0.9 + core * 1.8) + vec3(1.0, 0.95, 0.85) * core * 0.5;
  gl_FragColor = vec4(col * uIntensity, a * vTwinkle * uIntensity);
}
`;

const FOCUS_SWORD_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FOCUS_SWORD_FRAG = `
uniform float uTime;
uniform vec3 uAccent;
uniform float uStrength;
varying vec2 vUv;
void main() {
  vec2 uv = vUv;
  float x = (uv.x - 0.5) * 10.0;
  float y = (uv.y - 0.5) * 18.0;
  float ax = abs(x);
  float tt = clamp((y + 2.4) / 10.5, 0.0, 1.0);
  float taper = smoothstep(0.62, 1.0, tt);
  float hw = (0.05 + 1.12 * (1.0 - taper)) * (0.9 + 0.1 * sin(tt * 3.14159));
  float inBlade = step(-2.4, y) * (1.0 - step(8.1, y));
  float inside = (1.0 - smoothstep(hw * 0.9, hw, ax)) * inBlade;
  float edge = (1.0 - smoothstep(0.0, 0.055, abs(ax - hw * 0.96))) * inBlade;
  float fuller = exp(-ax * ax * 22.0) * inBlade;
  float flow = 0.7 + 0.3 * sin(y * 2.6 - uTime * 5.0 + sin(x * 2.2 + uTime * 1.4) * 0.7);
  float facet = inside * (0.14 + 0.1 * sin(y * 5.0 - uTime * 3.0 + x * 2.0)) * flow;
  float pulse = 0.85 + 0.15 * sin(uTime * 2.2);
  vec3 hot = mix(uAccent, vec3(1.0, 0.98, 0.94), 0.68);
  vec3 col = uAccent * facet * 0.55;
  col += hot * (edge + fuller * 0.62) * pulse;
  float gx = ax / 3.05;
  float gy = y + 2.68 + 0.42 * pow(clamp(gx, 0.0, 1.0), 2.0);
  float gIn = (1.0 - smoothstep(0.26, 0.42, abs(gy))) * (1.0 - smoothstep(2.8, 3.05, ax));
  float gEdge = (1.0 - smoothstep(0.0, 0.07, abs(abs(gy) - 0.32))) * (1.0 - smoothstep(2.55, 3.0, ax));
  float gem = 1.0 - smoothstep(0.0, 0.34, length(vec2(x, y + 2.68)));
  float hilt = (1.0 - smoothstep(0.28, 0.4, ax)) * step(y, -3.0) * step(-5.85, y);
  float wrap = 0.55 + 0.45 * sin(y * 11.0);
  float hEdge = (1.0 - smoothstep(0.0, 0.06, abs(ax - 0.33))) * step(y, -3.0) * step(-5.85, y);
  float pr = length(vec2(x, y + 6.2));
  float ring = 1.0 - smoothstep(0.0, 0.12, abs(pr - 0.64));
  float orb = 1.0 - smoothstep(0.0, 0.3, pr);
  col += uAccent * (gIn * 0.32 + hilt * wrap * 0.26) * pulse;
  col += hot * (gEdge * 0.9 + hEdge * 0.8 + ring * 0.85 + orb * 0.75 + gem * 0.85) * pulse;
  col *= smoothstep(0.0, 0.04, uv.y) * (1.0 - smoothstep(0.96, 1.0, uv.y));
  gl_FragColor = vec4(col * uStrength * 0.86, 1.0);
}
`;

export class SwordScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.mode = 'idle';
    this.count = SWORD_COUNT;
    this._rand = mulberry32(20261231);
    this._initData();
    this._buildModeColors();

    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const maxPR = Math.min(dpr, MAX_PIXEL_RATIO);
    const startPR = Math.min(maxPR, INITIAL_PIXEL_RATIO);
    this._quality = {
      pixelRatio: startPR,
      maxPixelRatio: maxPR,
      minPixelRatio: Math.min(maxPR, Math.max(MIN_PIXEL_RATIO, dpr >= 1.5 ? 1.0 : 0)),
      ceiling: maxPR,
      probeFrom: startPR,
      probeLeftMs: 0,
      avgFrameMs: 16.7,
      slowRatio: 0,
      frames: 0,
      cooldown: 0,
      goodMs: 0,
      badMs: 0,
    };

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(startPR);
    this.renderer.setClearColor(0x02050a, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x02050a);

    this.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 240);
    this.camera.position.set(0, 0.35, 21.2);

    this._glowTex = createGlowTexture();
    this._backdropTex = createBackdropTexture();
    this._raysTex = createRaysTexture();
    this._buildBackdrop();
    this._buildAmbientFX();
    this._buildSwords();
    this._buildPointerFX();

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.6, 0.46, 0.7);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.targetPos = new Float32Array(this.count * 3);
    this.targetDir = new Float32Array(this.count * 3);
    this.targetCol = new Float32Array(this.count * 3);

    this.pointerX = 0;
    this.pointerY = 0;
    this.pointerActive = 0;
    this.pointerRoll = 0;
    this.pointerTilt = 0;
    this.pointerSpeed = 0;
    this.cursorX = 0;
    this.cursorY = 0;
    this.cursorZ = 2.2;
    this._prevCursorX = 0;
    this._prevCursorY = 0;
    this._lastTrailTan = [0.6, -0.8, 0];

    this.camX = 0;
    this.camY = 0;
    this.camZ = MODE_SETTINGS.idle.cameraZ;
    this.cameraFit = 1;
    this.focusX = 0;
    this.focusY = 0;
    this.focusVelX = 0;
    this.focusVelY = 0;
    this.flyAxis = [0.6, 0.2, -0.75];
    this._normalize3(this.flyAxis);

    this.trailHead = -1;
    this.trailCount = 0;
    this.trailSpan = 0;
    this.trailLength = 0;
    this.escortBlend = 0;
    this._rippleCooldown = 0;

    this.accent = new THREE.Color(MODE_ACCENT.idle);
    this.targetAccent = new THREE.Color(MODE_ACCENT.idle);
    this.bloomBoost = 0;
    this._fx = { ...MODE_FX.idle };
    this._fxTarget = MODE_FX.idle;
    this._focusVis = 0;
    this._auraSpin = 0;
    this._sparkSpin = 0;
    this._sparkRise = 0;
    this.flySpin = 0;

    this.curK = MODE_SETTINGS.idle.k;
    this.curC = 2 * MODE_SETTINGS.idle.zeta * Math.sqrt(MODE_SETTINGS.idle.k);
    this.curScale = MODE_SETTINGS.idle.scale;

    this._mat = new THREE.Matrix4();
    this._euler = new THREE.Euler();
    this._ringMats = [new Float32Array(16), new Float32Array(16), new Float32Array(16)];

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.resize();
    this.camZ = MODE_SETTINGS.idle.cameraZ * this.cameraFit;

    this.update(1 / 60, 0, { x: 0, y: 0, roll: 0, tilt: 0, active: false });
  }

  _initData() {
    const n = this.count;
    const rand = this._rand;
    this.phase = new Float32Array(n);
    this.randA = new Float32Array(n);
    this.randB = new Float32Array(n);
    this.randC = new Float32Array(n);
    this.baseScale = new Float32Array(n);
    this.gold = new Uint8Array(n);
    this.idleShell = new Uint8Array(n);
    this.flyStrand = new Uint8Array(n);
    this.twinStrand = new Uint8Array(n);
    this.twinT = new Float32Array(n);
    this.formJitRad = new Float32Array(FORMATION_COUNT);
    this.formJitNorm = new Float32Array(FORMATION_COUNT);
    this.surgeLayer = new Uint8Array(FORMATION_COUNT);
    this.surgeAngle = new Float32Array(FORMATION_COUNT);
    this.focusStrand = new Uint8Array(FORMATION_COUNT);
    this.focusAngle = new Float32Array(FORMATION_COUNT);
    this.sphereDir = new Float32Array(n * 3);
    this.scatterDir = new Float32Array(n * 3);
    this.scatterH = new Float32Array(n);
    this.scatterY = new Float32Array(n);
    this.scatterAngle = new Float32Array(n);
    this.scatterRadius = new Float32Array(n);
    this.scatterOmega = new Float32Array(n);
    this.flyS = new Float32Array(n);
    this.flyPhase = new Float32Array(n);
    this.flyRadius = new Float32Array(n);
    this.ring = new Uint8Array(n);
    this.ringT = new Float32Array(n);
    this.escortPhase = new Float32Array(ESCORT_COUNT);
    this.escortRand = new Float32Array(ESCORT_COUNT);
    this.escortU = new Float32Array(ESCORT_COUNT);
    this.surgeY = new Float32Array(FORMATION_COUNT);
    this.surgeRad = new Float32Array(FORMATION_COUNT);
    this.surgeDRad = new Float32Array(FORMATION_COUNT);
    this.surgeTwirl = new Float32Array(FORMATION_COUNT);
    this.surgeSpeed = new Float32Array(FORMATION_COUNT);
    this.surgeBoost = new Float32Array(FORMATION_COUNT);
    this.focusT = new Float32Array(FORMATION_COUNT);
    this.focusBaseRad = new Float32Array(FORMATION_COUNT);
    this.focusDRad = new Float32Array(FORMATION_COUNT);
    this.focusHelixY = new Float32Array(FORMATION_COUNT);

    for (let i = 0; i < n; i++) {
      this.phase[i] = rand() * TAU;
      this.randA[i] = rand();
      this.randB[i] = rand();
      this.randC[i] = rand();
      this.baseScale[i] = 0.58 + 0.44 * this.randB[i];
      this.gold[i] = this.randA[i] < 0.15 ? 1 : 0;

      const y = 1 - (i / (n - 1)) * 2;
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = GOLDEN_ANGLE * i;
      const ix = i * 3;
      this.sphereDir[ix] = Math.cos(theta) * rad;
      this.sphereDir[ix + 1] = y;
      this.sphereDir[ix + 2] = Math.sin(theta) * rad;

      let dx = rand() * 2 - 1;
      let dy = (rand() * 2 - 1) * 0.52;
      let dz = rand() * 2 - 1;
      const dl = Math.sqrt((dx) * (dx) + (dy) * (dy) + (dz) * (dz)) || 1;
      dx /= dl;
      dy /= dl;
      dz /= dl;
      this.scatterDir[ix] = dx;
      this.scatterDir[ix + 1] = dy;
      this.scatterDir[ix + 2] = dz;
      this.scatterH[i] = Math.sqrt((dx) * (dx) + (dz) * (dz));
      this.scatterY[i] = dy;
      this.scatterAngle[i] = Math.atan2(dz, dx);
      this.scatterRadius[i] = 6.0 + 8.2 * Math.pow(this.randB[i], 0.72);
      this.scatterOmega[i] = 0.07 + 0.16 * this.randC[i];

      this.flyStrand[i] = i % 3;
      this.flyS[i] = i < FORMATION_COUNT ? (Math.floor(i / 3) + 0.5) / (FORMATION_COUNT / 3) : 0.5;
      this.flyPhase[i] = theta + (rand() - 0.5) * 0.45;
      this.flyRadius[i] = 0.3 + 0.65 * Math.sqrt(rand());

      if (i < FORMATION_COUNT) {
        this.idleShell[i] = this.randC[i] < 0.22 ? 1 : 0;

        if (i < TWIN_MAIN_COUNT) {
          this.twinStrand[i] = i % 2;
          this.twinT[i] = (Math.floor(i / 2) + 0.5) / TWIN_STRAND_COUNT;
        } else {
          const j = i - TWIN_MAIN_COUNT;
          this.twinStrand[i] = j < TWIN_RING_COUNT ? 2 : 3;
          this.twinT[i] = ((j % TWIN_RING_COUNT) + 0.5) / TWIN_RING_COUNT;
        }

        const arm = i % 6;
        const outer = arm >= 3 ? 1 : 0;
        const lane = Math.floor(i / 6);
        const tSurge = (lane + 0.5) / Math.ceil(FORMATION_COUNT / 6);
        const radJit = 0.9 + 0.2 * this.randA[i];
        const twirl = outer ? 5.4 : 9.2;
        this.surgeLayer[i] = outer;
        this.surgeAngle[i] = arm * (TAU / 6) + (rand() - 0.5) * 0.22 + tSurge * twirl;
        this.surgeRad[i] = (outer ? 5.0 + 2.9 * tSurge : 2.0 + 1.8 * tSurge) * radJit;
        this.surgeDRad[i] = (outer ? 2.9 : 1.8) * radJit;
        this.surgeY[i] = (tSurge - 0.47) * (outer ? 14.2 : 12.6) + (rand() - 0.5) * 0.3;
        this.surgeTwirl[i] = twirl;
        this.surgeSpeed[i] = outer ? 0.84 + (arm - 3) * 0.09 : 1.42 + arm * 0.06;
        this.surgeBoost[i] = outer ? 0.78 + 0.12 * (1 - tSurge) : 0.84 + 0.16 * (1 - tSurge);

        if (i < FOCUS_HELIX_COUNT) {
          this.focusStrand[i] = i % 2;
          this.focusT[i] = (Math.floor(i / 2) + 0.5) / FOCUS_STRAND_COUNT;
          this.focusAngle[i] = theta + (rand() - 0.5) * 0.35;
          this.focusHelixY[i] = (this.focusT[i] - 0.5) * 13.0;
          this.focusBaseRad[i] = 0.88 + 0.26 * this.randA[i];
        } else {
          const j = i - FOCUS_HELIX_COUNT;
          const ringIdx = Math.floor(j / FOCUS_RING_COUNT);
          const idx = j % FOCUS_RING_COUNT;
          this.focusStrand[i] = 2 + ringIdx;
          this.focusT[i] = (idx + 0.5) / FOCUS_RING_COUNT;
          this.focusAngle[i] = this.focusT[i] * TAU + (rand() - 0.5) * 0.04;
          this.focusHelixY[i] = -1.2 + rand() * 1.0 - ringIdx * 0.15;
          this.focusBaseRad[i] = (ringIdx === 0 ? 6.05 : ringIdx === 1 ? 6.85 : 7.65) + (rand() - 0.5) * 0.22;
        }

        this.formJitRad[i] = (this.randB[i] - 0.5) * 1.15;
        this.formJitNorm[i] = (this.randA[i] - 0.5) * 2.4;
      }
    }

    for (let j = 0; j < ESCORT_COUNT; j++) {
      this.escortPhase[j] = rand() * TAU;
      this.escortRand[j] = rand();
      this.escortU[j] = ESCORT_COUNT > 1 ? j / (ESCORT_COUNT - 1) : 0;
    }

    const ringCounts = [Math.round(FORMATION_COUNT * 0.38), Math.round(FORMATION_COUNT * 0.31), 0];
    ringCounts[2] = FORMATION_COUNT - ringCounts[0] - ringCounts[1];
    let cursor = 0;
    for (let r = 0; r < 3; r++) {
      for (let j = 0; j < ringCounts[r]; j++) {
        const i = cursor + j;
        this.ring[i] = r;
        this.ringT[i] = (j + 0.5) / ringCounts[r];
      }
      cursor += ringCounts[r];
    }

    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.dir = new Float32Array(n * 3);
    this.trailLen = new Float32Array(n);
    this.color = new Float32Array(n * 3);
    this.trailPos = new Float32Array(n * 2 * 3);
    this.trailCol = new Float32Array(n * 2 * 3);

    this.trailT = new Float64Array(TRAIL_CAPACITY);
    this.trailX = new Float32Array(TRAIL_CAPACITY);
    this.trailY = new Float32Array(TRAIL_CAPACITY);
    this.trailZ = new Float32Array(TRAIL_CAPACITY);
    this.trailSamplePos = new Float32Array(TRAIL_SAMPLES * 3);
    this.trailSampleTan = new Float32Array(TRAIL_SAMPLES * 3);

    for (let i = 0; i < n; i++) {
      const ix = i * 3;
      const sx = this.sphereDir[ix];
      const sy = this.sphereDir[ix + 1];
      const sz = this.sphereDir[ix + 2];
      const radius = 6.9 * (0.92 + 0.16 * this.randA[i]);
      this.pos[ix] = sx * radius;
      this.pos[ix + 1] = sy * radius;
      this.pos[ix + 2] = sz * radius;

      let tx = sz;
      let ty = 0;
      let tz = -sx;
      const tl = Math.sqrt((tx) * (tx) + (ty) * (ty) + (tz) * (tz));
      if (tl < 1e-4) {
        tx = 1;
        ty = 0;
        tz = 0;
      } else {
        tx /= tl;
        tz /= tl;
      }
      this.dir[ix] = tx;
      this.dir[ix + 1] = ty;
      this.dir[ix + 2] = tz;
    }
  }

  _buildBackdrop() {
    const rand = mulberry32(77);

    const bgGeo = new THREE.PlaneGeometry(190, 115);
    const bgMat = new THREE.MeshBasicMaterial({ map: this._backdropTex, depthWrite: false, depthTest: false });
    this.backdrop = new THREE.Mesh(bgGeo, bgMat);
    this.backdrop.position.set(0, 0, -62);
    this.backdrop.renderOrder = -10;
    this.backdrop.frustumCulled = false;
    this.scene.add(this.backdrop);

    this._backdropMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAccent: { value: new THREE.Color(MODE_ACCENT.idle) },
        uPointer: { value: new THREE.Vector2(0, 0) },
        uActive: { value: 0 },
      },
      vertexShader: BACKDROP_VERT,
      fragmentShader: BACKDROP_OVERLAY_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    this._backdropOverlay = new THREE.Mesh(new THREE.PlaneGeometry(190, 115), this._backdropMat);
    this._backdropOverlay.position.set(0, 0, -61.5);
    this._backdropOverlay.renderOrder = -9;
    this._backdropOverlay.frustumCulled = false;
    this.scene.add(this._backdropOverlay);

    const starPositions = new Float32Array(STAR_COUNT * 3);
    const starColors = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const ix = i * 3;
      starPositions[ix] = (rand() * 2 - 1) * 82;
      starPositions[ix + 1] = (rand() * 2 - 1) * 52;
      starPositions[ix + 2] = -88 + rand() * 78;
      const b = 0.28 + Math.pow(rand(), 1.8) * 0.95;
      const warm = rand() < 0.2;
      starColors[ix] = b * (warm ? 1.0 : 0.68);
      starColors[ix + 1] = b * 0.9;
      starColors[ix + 2] = b * (warm ? 0.7 : 1.0);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.15,
      map: this._glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.stars = new THREE.Points(starGeo, starMat);
    this.stars.renderOrder = -5;
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);

    const motePositions = new Float32Array(MOTE_COUNT * 3);
    const moteColors = new Float32Array(MOTE_COUNT * 3);
    for (let i = 0; i < MOTE_COUNT; i++) {
      const ix = i * 3;
      motePositions[ix] = (rand() * 2 - 1) * 19;
      motePositions[ix + 1] = (rand() * 2 - 1) * 11;
      motePositions[ix + 2] = -10 + rand() * 20;
      const warm = rand() < 0.22;
      const b = 0.24 + rand() * 0.46;
      moteColors[ix] = b * (warm ? 1.15 : 0.52);
      moteColors[ix + 1] = b * 0.95;
      moteColors[ix + 2] = b * (warm ? 0.52 : 0.86);
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    moteGeo.setAttribute('color', new THREE.BufferAttribute(moteColors, 3));
    const moteMat = new THREE.PointsMaterial({
      size: 0.23,
      map: this._glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.motes = new THREE.Points(moteGeo, moteMat);
    this.motes.renderOrder = -4;
    this.motes.frustumCulled = false;
    this.scene.add(this.motes);
  }

  _buildAmbientFX() {
    const auraMat = new THREE.SpriteMaterial({
      map: this._raysTex,
      color: MODE_ACCENT.idle,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    this._aura = new THREE.Sprite(auraMat);
    this._aura.position.set(0, 0, -13);
    this._aura.scale.set(33, 33, 1);
    this._aura.renderOrder = -3;
    this.scene.add(this._aura);

    const sparkRand = mulberry32(9091);
    const bases = new Float32Array(SPARK_COUNT * 3);
    const seeds = new Float32Array(SPARK_COUNT * 2);
    for (let i = 0; i < SPARK_COUNT; i++) {
      const bi = i * 3;
      bases[bi] = 3.2 + Math.pow(sparkRand(), 0.8) * 10.5;
      bases[bi + 1] = (sparkRand() * 2 - 1) * 10;
      bases[bi + 2] = 0.45 + sparkRand() * 0.9;
      const si = i * 2;
      seeds[si] = sparkRand() * TAU;
      seeds[si + 1] = sparkRand() * TAU;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARK_COUNT * 3), 3));
    sparkGeo.setAttribute('aBase', new THREE.BufferAttribute(bases, 3));
    sparkGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 2));
    this._sparkMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSpinPhase: { value: 0 },
        uRisePhase: { value: 0 },
        uViewHeight: { value: 450 },
        uSize: { value: 0.24 },
        uFocusX: { value: 0 },
        uFocusY: { value: 0 },
        uColor: { value: new THREE.Color(MODE_ACCENT.idle) },
        uIntensity: { value: 0.55 },
      },
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    this._sparks = new THREE.Points(sparkGeo, this._sparkMat);
    this._sparks.frustumCulled = false;
    this._sparks.renderOrder = 6;
    this.scene.add(this._sparks);

    this._focusSwordMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAccent: { value: new THREE.Color(MODE_ACCENT.focus) },
        uStrength: { value: 0 },
      },
      vertexShader: FOCUS_SWORD_VERT,
      fragmentShader: FOCUS_SWORD_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    this._focusSword = new THREE.Mesh(new THREE.PlaneGeometry(10, 18), this._focusSwordMat);
    this._focusSword.frustumCulled = false;
    this._focusSword.renderOrder = 5;
    this._focusSword.visible = false;
    this.scene.add(this._focusSword);
  }

  _buildModeColors() {
    const tmp = [0, 0, 0];
    const cache = {};
    for (const mode of Object.keys(MODE_SETTINGS)) {
      const arr = new Float32Array(FORMATION_COUNT * 3);
      for (let i = 0; i < FORMATION_COUNT; i++) {
        this._pointerColor(mode, i, tmp);
        const ix = i * 3;
        arr[ix] = tmp[0];
        arr[ix + 1] = tmp[1];
        arr[ix + 2] = tmp[2];
      }
      cache[mode] = arr;
    }
    this._modeColors = cache;
  }

  _buildSwords() {
    const geo = createBladeGeometry();
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    this.swordsMesh = new THREE.InstancedMesh(geo, mat, this.count);
    this.swordsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.swordsMesh.frustumCulled = false;
    this.scene.add(this.swordsMesh);

    const dummy = new THREE.Color(1, 1, 1);
    for (let i = 0; i < this.count; i++) this.swordsMesh.setColorAt(i, dummy);
    this.swordsMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.instanceColorArray = this.swordsMesh.instanceColor.array;

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3).setUsage(THREE.DynamicDrawUsage));
    trailGeo.setAttribute('color', new THREE.BufferAttribute(this.trailCol, 3).setUsage(THREE.DynamicDrawUsage));
    const trailMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.trails = new THREE.LineSegments(trailGeo, trailMat);
    this.trails.frustumCulled = false;
    this.scene.add(this.trails);
  }

  _buildPointerFX() {
    const ribbonVerts = TRAIL_SAMPLES * 2;
    const ribbonPositions = new Float32Array(ribbonVerts * 3);
    const ribbonColors = new Float32Array(ribbonVerts * 3);
    const ribbonIndices = [];
    for (let s = 0; s < TRAIL_SAMPLES - 1; s++) {
      const a = s * 2;
      ribbonIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(ribbonPositions, 3).setUsage(THREE.DynamicDrawUsage));
    ribbonGeo.setAttribute('color', new THREE.BufferAttribute(ribbonColors, 3).setUsage(THREE.DynamicDrawUsage));
    ribbonGeo.setIndex(ribbonIndices);
    const ribbonMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    this.ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
    this.ribbon.frustumCulled = false;
    this.ribbon.renderOrder = 8;
    this.ribbon.visible = false;
    this.ribbonPositions = ribbonPositions;
    this.ribbonColors = ribbonColors;
    this.scene.add(this.ribbon);

    this._cursorGroup = new THREE.Group();
    this._cursorGroup.position.set(0, 0, 2.5);
    this._cursorGroup.visible = false;

    const ringMatA = new THREE.MeshBasicMaterial({
      color: 0x7df9d4,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    const ringMatB = new THREE.MeshBasicMaterial({
      color: 0x7df9d4,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    const ringMatC = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    this._cursorRingA = new THREE.Mesh(new THREE.RingGeometry(0.84, 0.92, 48, 1, 0, Math.PI * 1.45), ringMatA);
    this._cursorRingB = new THREE.Mesh(new THREE.RingGeometry(1.08, 1.13, 40, 1, 0, Math.PI * 0.62), ringMatB);
    this._cursorRingC = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.632, 48), ringMatC);
    this._cursorRingA.renderOrder = 11;
    this._cursorRingB.renderOrder = 11;
    this._cursorRingC.renderOrder = 10;
    this._cursorGroup.add(this._cursorRingA, this._cursorRingB, this._cursorRingC);

    const glowMat = new THREE.SpriteMaterial({
      map: this._glowTex,
      color: 0x7df9d4,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    this._cursorGlow = new THREE.Sprite(glowMat);
    this._cursorGlow.scale.set(2.6, 2.6, 1);
    this._cursorGlow.renderOrder = 12;
    this._cursorGroup.add(this._cursorGlow);
    this.scene.add(this._cursorGroup);

    this.ripples = [];
    const rippleGeo = new THREE.RingGeometry(0.86, 0.96, 64);
    for (let i = 0; i < RIPPLE_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x7df9d4,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(rippleGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 7;
      this.scene.add(mesh);
      this.ripples.push({ mesh, age: -1, life: 1, maxScale: 4, startScale: 0.4, x: 0, y: 0, z: 0 });
    }
    this._rippleCursor = 0;
  }

  _applyRenderSize(w, h) {
    const pr = this._quality.pixelRatio;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    if (this._sparkMat) this._sparkMat.uniforms.uViewHeight.value = Math.max(1, h * pr) * 0.5;
  }

  resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const q = this._quality;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const maxPR = Math.min(dpr, MAX_PIXEL_RATIO);
    if (q.maxPixelRatio !== maxPR) {
      q.maxPixelRatio = maxPR;
      q.minPixelRatio = Math.min(maxPR, Math.max(MIN_PIXEL_RATIO, dpr >= 1.5 ? 1.0 : 0));
      q.ceiling = maxPR;
      q.probeLeftMs = 0;
      q.pixelRatio = clamp(q.pixelRatio, q.minPixelRatio, q.ceiling);
    }
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.cameraFit = clamp(1.3 / aspect, 1, 2.6);
    this.camera.updateProjectionMatrix();
    this._applyRenderSize(w, h);
  }

  _setQualityPixelRatio(pr) {
    const q = this._quality;
    const next = clamp(pr, q.minPixelRatio, q.ceiling);
    if (Math.abs(next - q.pixelRatio) < 0.005) return;
    q.pixelRatio = next;
    this._applyRenderSize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight));
  }

  adaptFrame(rawDtMs) {
    if (!(rawDtMs > 0) || rawDtMs > 150) return;
    const q = this._quality;
    q.frames++;
    const slow = rawDtMs > 22 ? 1 : 0;
    if (q.frames <= 75) {
      q.avgFrameMs = rawDtMs;
      q.slowRatio = slow;
      return;
    }
    q.avgFrameMs += (rawDtMs - q.avgFrameMs) * 0.06;
    q.slowRatio += (slow - q.slowRatio) * 0.06;
    if (q.probeLeftMs > 0) q.probeLeftMs -= rawDtMs;
    if (q.cooldown > 0) {
      q.cooldown -= rawDtMs;
      return;
    }
    if (q.avgFrameMs > 19.2 && q.slowRatio > 0.12) {
      q.goodMs = 0;
      q.badMs += rawDtMs;
      if (q.badMs > 650) {
        q.badMs = 0;
        if (q.probeLeftMs > 0) {
          const back = q.probeFrom;
          q.ceiling = Math.min(q.ceiling, back);
          q.probeLeftMs = 0;
          this._setQualityPixelRatio(back);
        } else if (q.pixelRatio > q.minPixelRatio + 0.005) {
          this._setQualityPixelRatio(q.pixelRatio - 0.14);
        }
        q.cooldown = 1100;
      }
    } else if (q.avgFrameMs < 17.2 && q.slowRatio < 0.06) {
      q.badMs = 0;
      q.goodMs += rawDtMs;
      if (q.goodMs > 4000 && q.pixelRatio < q.ceiling - 0.005) {
        q.probeFrom = q.pixelRatio;
        this._setQualityPixelRatio(Math.min(q.ceiling, q.pixelRatio + 0.08));
        q.probeLeftMs = 4000;
        q.cooldown = 1400;
        q.goodMs = 0;
      }
    } else {
      q.badMs = 0;
      q.goodMs = 0;
    }
  }

  _spawnRipple(x, y, z, maxScale, life, color, startScale = 0.45) {
    const r = this.ripples[this._rippleCursor];
    this._rippleCursor = (this._rippleCursor + 1) % this.ripples.length;
    r.age = 0;
    r.life = life;
    r.maxScale = maxScale;
    r.startScale = startScale;
    r.x = x;
    r.y = y;
    r.z = z;
    r.mesh.visible = true;
    r.mesh.position.set(x, y, z);
    r.mesh.scale.setScalar(startScale);
    r.mesh.material.opacity = 0.7;
    r.mesh.material.color.copy(color);
  }

  setMode(mode) {
    if (!MODE_SETTINGS[mode] || mode === this.mode) return false;
    const prev = this.mode;
    this.mode = mode;
    this.targetAccent.set(MODE_ACCENT[mode]);
    this._fxTarget = MODE_FX[mode];
    this.bloomBoost = Math.max(this.bloomBoost, 0.22);

    const n = FORMATION_COUNT;
    const pos = this.pos;
    const vel = this.vel;
    if (mode === 'scatter' && prev !== 'scatter') {
      for (let i = 0; i < this.count; i++) {
        const ix = i * 3;
        const kick = 1.6 + 1.4 * this.randC[i];
        vel[ix] += this.scatterDir[ix] * kick;
        vel[ix + 1] += this.scatterDir[ix + 1] * kick;
        vel[ix + 2] += this.scatterDir[ix + 2] * kick;
      }
    } else if (mode === 'surge') {
      for (let i = 0; i < this.count; i++) {
        const ix = i * 3;
        vel[ix + 1] += 1.6 + 2.2 * this.randB[i];
      }
    } else if (mode === 'focus') {
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        vel[ix] += (this.focusX - pos[ix]) * 0.4;
        vel[ix + 1] += (this.focusY - pos[ix + 1]) * 0.4;
      }
    } else if (mode === 'twin') {
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const x = pos[ix];
        const y = pos[ix + 1];
        vel[ix] += y * 0.28;
        vel[ix + 1] += -x * 0.28;
      }
    }

    this._spawnRipple(this.focusX, this.focusY, 0.8, mode === 'focus' ? 5.8 : 5.0, 0.95, this.targetAccent, 0.5);
    return true;
  }

  _pointerColor(mode, i, out) {
    const mix = this.randB[i];
    const v = 0.68 + 0.28 * this.randC[i];
    let a;
    let b;
    let t;
    let br = 0.92;

    if (mode === 'idle') {
      const arm = i % 3;
      const tRank = (Math.floor(i / 3) + 0.5) / (FORMATION_COUNT / 3);
      if (this.gold[i]) {
        a = PALETTE.gold;
        b = PALETTE.white;
        t = 0.15 + 0.3 * mix;
        br = 0.96;
      } else if (tRank < 0.2) {
        a = PALETTE.gold;
        b = PALETTE.amber;
        t = 0.2 + 0.5 * mix;
        br = 0.96;
      } else if (arm === 0) {
        a = PALETTE.jade;
        b = PALETTE.ice;
        t = 0.08 + 0.35 * mix;
      } else if (arm === 1) {
        a = PALETTE.aqua;
        b = PALETTE.jade;
        t = 0.2 + 0.45 * mix;
      } else {
        a = PALETTE.ice;
        b = PALETTE.violet;
        t = 0.1 + 0.35 * mix;
      }
    } else if (mode === 'fly') {
      if (this.gold[i]) {
        a = PALETTE.gold;
        b = PALETTE.white;
        t = 0.1 + 0.25 * mix;
      } else if (this.flyStrand[i] === 0) {
        a = PALETTE.jade;
        b = PALETTE.aqua;
        t = 0.25 + 0.45 * mix;
      } else if (this.flyStrand[i] === 1) {
        a = PALETTE.ice;
        b = PALETTE.aqua;
        t = 0.2 + 0.45 * mix;
      } else {
        a = PALETTE.aqua;
        b = PALETTE.white;
        t = 0.12 + 0.35 * mix;
      }
      br = 0.96;
    } else if (mode === 'twin') {
      if (this.twinStrand[i] === 0) {
        a = PALETTE.aqua;
        b = PALETTE.jade;
        t = 0.25 + 0.5 * mix;
      } else if (this.twinStrand[i] === 1) {
        a = PALETTE.violet;
        b = PALETTE.rose;
        t = 0.2 + 0.5 * mix;
        if (this.gold[i]) {
          a = PALETTE.gold;
          b = PALETTE.rose;
          t = 0.25;
        }
      } else if (this.twinStrand[i] === 2) {
        a = PALETTE.aqua;
        b = PALETTE.white;
        t = 0.15 + 0.4 * mix;
        br = 0.86;
      } else {
        a = PALETTE.violet;
        b = PALETTE.gold;
        t = 0.2 + 0.4 * mix;
        br = 0.88;
      }
      br = this.twinStrand[i] < 2 ? 0.96 : br;
    } else if (mode === 'formation') {
      const r = this.ring[i];
      if (this.gold[i]) {
        a = PALETTE.gold;
        b = PALETTE.white;
        t = 0.1 + 0.25 * mix;
        br = 0.96;
      } else if (r === 1) {
        a = PALETTE.gold;
        b = PALETTE.amber;
        t = 0.15 + 0.4 * mix;
        br = 0.92;
      } else {
        a = PALETTE.jade;
        b = r === 0 ? PALETTE.ice : PALETTE.aqua;
        t = 0.08 + 0.38 * mix;
      }
    } else if (mode === 'scatter') {
      a = PALETTE.jade;
      b = PALETTE.ice;
      t = 0.2 + 0.55 * mix;
      if (this.gold[i]) {
        a = PALETTE.gold;
        t = 0.25;
      }
      br = 0.9;
    } else if (mode === 'surge') {
      if (this.surgeLayer[i] === 1) {
        if (this.gold[i]) {
          a = PALETTE.gold;
          b = PALETTE.white;
          t = 0.2 + 0.3 * mix;
          br = 0.9;
        } else {
          a = PALETTE.jade;
          b = PALETTE.ice;
          t = 0.1 + 0.4 * mix;
          br = 0.82;
        }
      } else if (this.gold[i] || this.randA[i] > 0.3) {
        a = PALETTE.amber;
        b = PALETTE.gold;
        t = 0.25 + 0.55 * mix;
        br = 0.92;
      } else {
        a = PALETTE.gold;
        b = PALETTE.white;
        t = 0.15 + 0.3 * mix;
        br = 0.9;
      }
    } else {
      if (this.gold[i]) {
        a = PALETTE.gold;
        b = PALETTE.white;
        t = 0.15 + 0.3 * mix;
        br = 0.9;
      } else if (this.focusStrand[i] === 0) {
        a = PALETTE.aqua;
        b = PALETTE.white;
        t = 0.15 + 0.4 * mix;
        br = 0.9;
      } else if (this.focusStrand[i] === 1) {
        a = PALETTE.gold;
        b = PALETTE.white;
        t = 0.12 + 0.38 * mix;
        br = 0.9;
      } else if (this.focusStrand[i] === 2) {
        a = PALETTE.gold;
        b = PALETTE.white;
        t = 0.18 + 0.34 * mix;
        br = 0.88;
      } else if (this.focusStrand[i] === 3) {
        a = PALETTE.aqua;
        b = PALETTE.ice;
        t = 0.12 + 0.42 * mix;
        br = 0.84;
      } else {
        a = PALETTE.gold;
        b = PALETTE.aqua;
        t = 0.12 + 0.46 * mix;
        br = 0.8;
      }
    }

    const f = v * br;
    out[0] = (a[0] + (b[0] - a[0]) * t) * f;
    out[1] = (a[1] + (b[1] - a[1]) * t) * f;
    out[2] = (a[2] + (b[2] - a[2]) * t) * f;
  }

  _recordTrail(now, x, y, z) {
    const head = this.trailHead;
    if (head >= 0 && this.trailCount > 0 && now - this.trailT[head] < 0.016) return;
    const next = (head + 1) % TRAIL_CAPACITY;
    this.trailHead = next;
    this.trailT[next] = now;
    this.trailX[next] = x;
    this.trailY[next] = y;
    this.trailZ[next] = z;
    if (this.trailCount < TRAIL_CAPACITY) this.trailCount++;
  }

  _buildTrailSamples(now) {
    const count = this.trailCount;
    if (count === 0) {
      this.trailSpan = 0;
      this.trailLength = 0;
      return;
    }
    const head = this.trailHead;
    let oldestK = -1;
    for (let k = 0; k < count; k++) {
      const idx = (head - k + TRAIL_CAPACITY) % TRAIL_CAPACITY;
      if (now - this.trailT[idx] > TRAIL_LIFE) break;
      oldestK = k;
    }
    if (oldestK < 0) {
      this.trailSpan = 0;
      this.trailLength = 0;
      return;
    }
    const newestT = this.trailT[head];
    const oldestIdx = (head - oldestK + TRAIL_CAPACITY) % TRAIL_CAPACITY;
    const span = Math.max(0, newestT - this.trailT[oldestIdx]);
    this.trailSpan = span;

    const pos = this.trailSamplePos;
    for (let s = 0; s < TRAIL_SAMPLES; s++) {
      const u = s / (TRAIL_SAMPLES - 1);
      const targetT = newestT - u * span;
      let chosen = oldestK;
      for (let k = 0; k <= oldestK; k++) {
        const idx = (head - k + TRAIL_CAPACITY) % TRAIL_CAPACITY;
        if (this.trailT[idx] <= targetT) {
          chosen = k;
          break;
        }
      }
      const idxOlder = (head - chosen + TRAIL_CAPACITY) % TRAIL_CAPACITY;
      let px;
      let py;
      let pz;
      if (chosen === 0) {
        px = this.trailX[head];
        py = this.trailY[head];
        pz = this.trailZ[head];
      } else {
        const idxNewer = (head - (chosen - 1) + TRAIL_CAPACITY) % TRAIL_CAPACITY;
        const tOlder = this.trailT[idxOlder];
        const tNewer = this.trailT[idxNewer];
        const frac = tNewer > tOlder ? (tNewer - targetT) / (tNewer - tOlder) : 0;
        px = this.trailX[idxNewer] + (this.trailX[idxOlder] - this.trailX[idxNewer]) * frac;
        py = this.trailY[idxNewer] + (this.trailY[idxOlder] - this.trailY[idxNewer]) * frac;
        pz = this.trailZ[idxNewer] + (this.trailZ[idxOlder] - this.trailZ[idxNewer]) * frac;
      }
      const ix = s * 3;
      pos[ix] = px;
      pos[ix + 1] = py;
      pos[ix + 2] = pz;
    }

    let pathLen = 0;
    for (let s = 1; s < TRAIL_SAMPLES; s++) {
      const a = (s - 1) * 3;
      const b = s * 3;
      pathLen += Math.sqrt((pos[b] - pos[a]) * (pos[b] - pos[a]) + (pos[b + 1] - pos[a + 1]) * (pos[b + 1] - pos[a + 1]) + (pos[b + 2] - pos[a + 2]) * (pos[b + 2] - pos[a + 2]));
    }
    this.trailLength = pathLen;

    const tan = this.trailSampleTan;
    for (let s = 0; s < TRAIL_SAMPLES; s++) {
      const a = Math.max(0, s - 1) * 3;
      const b = Math.min(TRAIL_SAMPLES - 1, s + 1) * 3;
      let dx = pos[a] - pos[b];
      let dy = pos[a + 1] - pos[b + 1];
      let dz = pos[a + 2] - pos[b + 2];
      const l = Math.sqrt((dx) * (dx) + (dy) * (dy) + (dz) * (dz));
      if (l > 1e-4) {
        dx /= l;
        dy /= l;
        dz /= l;
        this._lastTrailTan[0] = dx;
        this._lastTrailTan[1] = dy;
        this._lastTrailTan[2] = dz;
      } else {
        dx = this._lastTrailTan[0];
        dy = this._lastTrailTan[1];
        dz = this._lastTrailTan[2];
      }
      const ix = s * 3;
      tan[ix] = dx;
      tan[ix + 1] = dy;
      tan[ix + 2] = dz;
    }
  }

  _updateRibbon(activeVis, time) {
    const show = activeVis > 0.02 && this.trailSpan > 0.04 && this.trailLength > 0.12;
    this.ribbon.visible = show;
    if (!show) return;
    const positions = this.ribbonPositions;
    const colors = this.ribbonColors;
    const pos = this.trailSamplePos;
    const tan = this.trailSampleTan;
    const accent = this.accent;
    for (let s = 0; s < TRAIL_SAMPLES; s++) {
      const u = s / (TRAIL_SAMPLES - 1);
      const pi = s * 3;
      let tx = tan[pi];
      let ty = tan[pi + 1];
      const tl = Math.sqrt((tx) * (tx) + (ty) * (ty));
      if (tl > 1e-3) {
        tx /= tl;
        ty /= tl;
      } else {
        tx = 0.6;
        ty = -0.8;
      }
      const sideX = -ty;
      const sideY = tx;
      const w = (0.014 + 0.125 * Math.pow(1 - u, 0.75)) * (0.72 + 0.28 * activeVis);
      const x = pos[pi];
      const y = pos[pi + 1];
      const z = pos[pi + 2] + 0.12;
      const vi = s * 6;
      positions[vi] = x + sideX * w;
      positions[vi + 1] = y + sideY * w;
      positions[vi + 2] = z;
      positions[vi + 3] = x - sideX * w;
      positions[vi + 4] = y - sideY * w;
      positions[vi + 5] = z;

      const head = Math.max(0, 1 - u * 3.5);
      const bright = Math.pow(1 - u, 1.35) * activeVis * 0.24;
      const shimmer = 0.82 + 0.18 * Math.sin(time * 7 + s * 0.9);
      const r = (accent.r * 1.15 + head * 0.28) * bright * shimmer;
      const g = (accent.g * 1.15 + head * 0.28) * bright * shimmer;
      const b = (accent.b * 1.15 + head * 0.2) * bright * shimmer;
      colors[vi] = r;
      colors[vi + 1] = g;
      colors[vi + 2] = b;
      colors[vi + 3] = r;
      colors[vi + 4] = g;
      colors[vi + 5] = b;
    }
    this.ribbon.geometry.attributes.position.needsUpdate = true;
    this.ribbon.geometry.attributes.color.needsUpdate = true;
  }

  _fillTargets(time, hx, hy, dt) {
    const n = FORMATION_COUNT;
    const pos = this.targetPos;
    const dir = this.targetDir;
    const col = this.targetCol;
    const modeCol = this._modeColors[this.mode];
    const tilt = this.pointerTilt;

    if (this.mode === 'idle') {
      const yaw = time * 0.14 + hx * 0.42 + tilt * 0.26;
      const diskTilt = 0.95 + 0.1 * Math.sin(time * 0.22) + hy * 0.14;
      const diskRoll = 0.2 * Math.sin(time * 0.17);
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const ct = Math.cos(diskTilt);
      const st = Math.sin(diskTilt);
      const cr = Math.cos(diskRoll);
      const sr = Math.sin(diskRoll);
      const perArm = n / 3;
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const arm = i % 3;
        const t = (Math.floor(i / 3) + 0.5) / perArm;
        const radius = 2.0 + 8.8 * Math.pow(t, 0.88) + 0.3 * Math.sin(time * 0.7 + this.phase[i]) + (this.randC[i] - 0.5) * (0.35 + 0.7 * t);
        const ang = arm * (TAU / 3) + radius * 0.58 + time * 0.24 + 0.06 * Math.sin(time * 0.6 + this.phase[i]);
        const armW = 0.26 + 0.85 * Math.pow(t, 1.15);
        const lat = (this.randA[i] - 0.5) * 2 * armW;
        const vert = (this.randB[i] - 0.5) * 2 * (0.22 + 0.5 * t) + 0.2 * Math.sin(time * 0.55 + this.phase[i]);
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const lx = radius * ca - lat * sa;
        const ly = radius * sa + lat * ca + 0.3 * Math.sin(ang * 2 + time * 0.4) * t;
        const lz = vert;
        const y1 = ly * ct - lz * st;
        const z1 = ly * st + lz * ct;
        const x2 = lx * cr - y1 * sr;
        const y2 = lx * sr + y1 * cr;
        pos[ix] = x2 * cy + z1 * sy;
        pos[ix + 1] = y2;
        pos[ix + 2] = -x2 * sy + z1 * cy;

        const tx = -sa * 0.86 + ca * 0.24;
        const ty = ca * 0.86 + sa * 0.24;
        const dlx = tx * 0.98;
        const dly = ty * 0.98 + 0.08 * Math.sin(time * 0.8 + this.phase[i]);
        const dlz = -0.12 * Math.sign(lat || 1) * 0.4;
        const dy1 = dly * ct - dlz * st;
        const dz1 = dly * st + dlz * ct;
        const dx2 = dlx * cr - dy1 * sr;
        const dy2 = dlx * sr + dy1 * cr;
        const fx = dx2 * cy + dz1 * sy;
        const fy = dy2;
        const fz = -dx2 * sy + dz1 * cy;
        const fl = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
        dir[ix] = fx / fl;
        dir[ix + 1] = fy / fl;
        dir[ix + 2] = fz / fl;

        col[ix] = modeCol[ix];
        col[ix + 1] = modeCol[ix + 1];
        col[ix + 2] = modeCol[ix + 2];
      }
    } else if (this.mode === 'fly') {
      const speed = Math.sqrt((this.focusVelX) * (this.focusVelX) + (this.focusVelY) * (this.focusVelY));
      let axisBaseX = Math.cos(time * 0.45) * 0.68;
      let axisBaseY = Math.sin(time * 0.33) * 0.36;
      let axisBaseZ = -0.62;
      const bl = Math.sqrt((axisBaseX) * (axisBaseX) + (axisBaseY) * (axisBaseY) + (axisBaseZ) * (axisBaseZ)) || 1;
      axisBaseX /= bl;
      axisBaseY /= bl;
      axisBaseZ /= bl;

      const w = clamp(speed / 7, 0, 0.82);
      const inv = 1 / (speed || 1);
      const tx = axisBaseX * (1 - w) + this.focusVelX * inv * w;
      const ty = axisBaseY * (1 - w) + this.focusVelY * inv * w;
      const tz = axisBaseZ * (1 - w);
      const tl = Math.sqrt((tx) * (tx) + (ty) * (ty) + (tz) * (tz)) || 1;
      const aa = 1 - Math.exp(-4.5 * dt);
      const axx = this.flyAxis[0] + (tx / tl - this.flyAxis[0]) * aa;
      const axy = this.flyAxis[1] + (ty / tl - this.flyAxis[1]) * aa;
      const axz = this.flyAxis[2] + (tz / tl - this.flyAxis[2]) * aa;
      const al = Math.sqrt((axx) * (axx) + (axy) * (axy) + (axz) * (axz));
      if (al > 0.05) {
        this.flyAxis[0] = axx / al;
        this.flyAxis[1] = axy / al;
        this.flyAxis[2] = axz / al;
      }

      const ax = this.flyAxis[0];
      const ay = this.flyAxis[1];
      const az = this.flyAxis[2];
      let ux;
      let uy;
      let uz;
      if (Math.abs(ay) < 0.85) {
        ux = -az;
        uy = 0;
        uz = ax;
      } else {
        ux = 0;
        uy = az;
        uz = -ay;
      }
      const ul = Math.sqrt((ux) * (ux) + (uy) * (uy) + (uz) * (uz)) || 1;
      ux /= ul;
      uy /= ul;
      uz /= ul;
      const vx2 = ay * uz - az * uy;
      const vy2 = az * ux - ax * uz;
      const vz2 = ax * uy - ay * ux;
      const vl = Math.sqrt((vx2) * (vx2) + (vy2) * (vy2) + (vz2) * (vz2)) || 1;
      const px2 = vx2 / vl;
      const py2 = vy2 / vl;
      const pz2 = vz2 / vl;

      const spin = 1.35 + Math.min(speed, 8) * 0.09;
      this.flySpin += spin * dt;
      const flySpin = this.flySpin;
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const s = this.flyS[i];
        const strand = this.flyStrand[i];
        const along = (0.26 - s) * 16.2;
        const shape = Math.sin(Math.PI * s);
        const lane = (0.55 + 2.05 * shape) * (0.88 + 0.12 * Math.sin(s * 9.0 - time * 2.1 + strand * 2.1));
        const ang = strand * (TAU / 3) + s * 5.4 + flySpin * 0.9;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const ux2 = ux * ca + px2 * sa;
        const uy2 = uy * ca + py2 * sa;
        const uz2 = uz * ca + pz2 * sa;
        const tx2 = ux * (-sa) + px2 * ca;
        const ty2 = uy * (-sa) + py2 * ca;
        const tz2 = uz * (-sa) + pz2 * ca;
        const tube = (0.12 + 0.55 * shape) * this.flyRadius[i];
        const tubeAng = this.flyPhase[i] + s * 2.2 + time * (1.6 + strand * 0.25);
        const rMain = lane + Math.cos(tubeAng) * tube;
        const thick = Math.sin(tubeAng) * tube;
        const ox = ux2 * rMain + tx2 * thick;
        const oy = uy2 * rMain + ty2 * thick;
        const oz = uz2 * rMain + tz2 * thick;
        pos[ix] = ax * along + ox;
        pos[ix + 1] = ay * along + oy;
        pos[ix + 2] = az * along + oz;

        const swirl = 0.34 * (0.35 + 0.65 * shape);
        const ddx = ax - tx2 * swirl - ux2 * 0.1 * shape;
        const ddy = ay - ty2 * swirl - uy2 * 0.1 * shape;
        const ddz = az - tz2 * swirl - uz2 * 0.1 * shape;
        const dl = Math.sqrt((ddx) * (ddx) + (ddy) * (ddy) + (ddz) * (ddz)) || 1;
        dir[ix] = ddx / dl;
        dir[ix + 1] = ddy / dl;
        dir[ix + 2] = ddz / dl;

        col[ix] = modeCol[ix];
        col[ix + 1] = modeCol[ix + 1];
        col[ix + 2] = modeCol[ix + 2];
      }
    } else if (this.mode === 'twin') {
      const yaw = time * 0.32 + hx * 0.52 + tilt * 0.3;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const lean = 0.1 * Math.sin(time * 0.37) + hy * 0.1;
      const surge = 0.4 * Math.sin(time * 0.8);
      const surgeWave = 0.045 * Math.sin(time * surge);
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const strand = this.twinStrand[i];
        if (strand < 2) {
          const t = clamp(this.twinT[i] + surgeWave, 0, 1);
          const y = (t - 0.5) * 15.2;
          const sinPi = Math.sin(Math.PI * t);
          const env = 0.3 + 0.7 * sinPi;
          const radBase = 4.2 * (0.9 + 0.18 * this.randA[i]);
          const rad = radBase * env * (1 + 0.035 * Math.sin(time * 1.2 + this.phase[i]));
          const swirl = 8.4;
          const ang = t * swirl + strand * Math.PI + time * 1.15 + this.phase[i] * 0.12;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const x = ca * rad + y * lean;
          const z = sa * rad * 0.9;
          pos[ix] = x * cy + z * sy;
          pos[ix + 1] = y;
          pos[ix + 2] = -x * sy + z * cy;

          const drdt = radBase * 0.7 * Math.PI * Math.cos(Math.PI * t);
          const dx = -sa * rad * swirl + ca * drdt + 15.2 * lean;
          const dy = 15.2;
          const dz = (ca * rad * swirl + sa * drdt) * 0.9;
          const rx = dx * cy + dz * sy;
          const rz = -dx * sy + dz * cy;
          const dl = Math.sqrt((rx) * (rx) + (dy) * (dy) + (rz) * (rz)) || 1;
          dir[ix] = rx / dl;
          dir[ix + 1] = dy / dl;
          dir[ix + 2] = rz / dl;
        } else {
          const ring = strand - 2;
          const sp = ring === 0 ? 0.58 : -0.46;
          const a = this.twinT[i] * TAU + time * sp + ring * 1.5 + this.phase[i] * 0.12;
          const tiltX = ring === 0 ? 0.46 : -0.74;
          const ct = Math.cos(tiltX);
          const st = Math.sin(tiltX);
          const rad = (ring === 0 ? 7.6 : 8.7) * (0.93 + 0.14 * this.randA[i]) * (1 + 0.025 * Math.sin(time * 0.9 + this.phase[i]));
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const ly0 = (this.randB[i] - 0.5) * 1.1 + 0.3 * Math.sin(time * 1.1 + this.phase[i]);
          const wx = ca * rad + (ly0 * ct - sa * rad * st) * lean;
          const wy = ly0 * ct - sa * rad * st;
          const wz = ly0 * st + sa * rad * ct;
          pos[ix] = wx * cy + wz * sy;
          pos[ix + 1] = wy;
          pos[ix + 2] = -wx * sy + wz * cy;

          let ddx = -sa * rad * sp;
          const ddy = -ca * rad * sp * st;
          let ddz = ca * rad * sp * ct;
          const rx = ddx * cy + ddz * sy;
          const rz = -ddx * sy + ddz * cy;
          const dl = Math.sqrt((rx) * (rx) + (ddy) * (ddy) + (rz) * (rz)) || 1;
          dir[ix] = rx / dl;
          dir[ix + 1] = ddy / dl;
          dir[ix + 2] = rz / dl;
        }

        col[ix] = modeCol[ix];
        col[ix + 1] = modeCol[ix + 1];
        col[ix + 2] = modeCol[ix + 2];
      }
    } else if (this.mode === 'formation') {
      const eye = [
        [1.02 + 0.1 * Math.sin(time * 0.3), time * 0.26 + hx * 0.85 + tilt * 0.35, 0.16 * Math.sin(time * 0.27)],
        [0.32 + 0.12 * Math.sin(time * 0.35 + 0.5 * hy), 0.52 + 0.24 * Math.sin(time * 0.22) + hx * 0.6, 0.58 + 0.12 * Math.sin(time * 0.25 + 1)],
        [0.34 + 0.12 * Math.sin(time * 0.33 + 2.0), -0.52 - 0.24 * Math.sin(time * 0.24 + 1.2) - hx * 0.6, -0.58 + 0.12 * Math.sin(time * 0.26 + 2.5)],
      ];
      const mats = this._ringMats;
      for (let r = 0; r < 3; r++) {
        this._euler.set(eye[r][0], eye[r][1], eye[r][2], 'XYZ');
        this._mat.makeRotationFromEuler(this._euler);
        mats[r].set(this._mat.elements);
      }
      const radii = [3.6, 3.8, 3.8];
      const omega = [0.55, -0.46, 0.48];
      const pulse = 1 + 0.08 * Math.sin(time * 1.6);
      const ringWave = [
        0.16 * Math.sin(time * 0.6),
        0.16 * Math.sin(time * 0.6 + 2.1),
        0.16 * Math.sin(time * 0.6 + 4.2),
      ];
      const c0x = FORM_CENTERS[0][0] + 0.16 * Math.sin(time * 0.27);
      const c0y = FORM_CENTERS[0][1] + 0.18 * Math.sin(time * 0.31 + 1.2);
      const c1x = FORM_CENTERS[1][0] + 0.18 * Math.sin(time * 0.29 + 2.2);
      const c1y = FORM_CENTERS[1][1] + 0.16 * Math.sin(time * 0.26 + 0.4);
      const c2x = FORM_CENTERS[2][0] + 0.18 * Math.sin(time * 0.25 + 4.0);
      const c2y = FORM_CENTERS[2][1] + 0.16 * Math.sin(time * 0.28 + 2.7);

      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const r = this.ring[i];
        const e = mats[r];
        const a = this.ringT[i] * TAU + time * omega[r];
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const radius = radii[r] + this.formJitRad[i] + ringWave[r] + 0.1 * Math.sin(time * 0.8 + this.phase[i]);
        const lx = ca * radius;
        const ly = sa * radius;
        const lz = this.formJitNorm[i] + 0.2 * Math.sin(time * 0.7 + this.phase[i]);
        const cx = r === 0 ? c0x : r === 1 ? c1x : c2x;
        const cy = r === 0 ? c0y : r === 1 ? c1y : c2y;
        pos[ix] = e[0] * lx + e[4] * ly + e[8] * lz + cx;
        pos[ix + 1] = e[1] * lx + e[5] * ly + e[9] * lz + cy;
        pos[ix + 2] = e[2] * lx + e[6] * ly + e[10] * lz;

        const rr = radii[r];
        const tlx = (-sa * 0.84 + ca * 0.24) * rr;
        const tly = (ca * 0.84 + sa * 0.24) * rr;
        const dx = e[0] * tlx + e[4] * tly + e[8] * 0.16 * Math.sin(this.phase[i]);
        const dy = e[1] * tlx + e[5] * tly + e[9] * 0.16 * Math.sin(this.phase[i]);
        const dz = e[2] * tlx + e[6] * tly + e[10] * 0.16 * Math.sin(this.phase[i]);
        const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        dir[ix] = dx / dl;
        dir[ix + 1] = dy / dl;
        dir[ix + 2] = dz / dl;

        col[ix] = modeCol[ix] * pulse;
        col[ix + 1] = modeCol[ix + 1] * pulse;
        col[ix + 2] = modeCol[ix + 2] * pulse;
      }
    } else if (this.mode === 'scatter') {
      const yaw = time * 0.16 + hx * 0.52 + tilt * 0.28;
      const pulse = 1 + 0.07 * Math.sin(time * 0.9);
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const ang = this.scatterAngle[i] + yaw + this.scatterOmega[i] * time;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const h = this.scatterH[i];
        const radius = this.scatterRadius[i] * (1 + 0.07 * Math.sin(time * 0.55 + this.phase[i]));
        const lx = ca * h;
        const lz = sa * h;
        const ly = this.scatterY[i] + 0.09 * Math.sin(time * 0.7 + this.phase[i]);
        pos[ix] = lx * radius;
        pos[ix + 1] = ly * radius;
        pos[ix + 2] = lz * radius;

        const dx = lx * 0.85 - lz * 0.32 + 0.06 * Math.sin(lx * 3 + time * 0.7);
        const dy = ly * 0.78 + 0.16 * Math.sin(time * 0.8 + this.phase[i]) + 0.04;
        const dz = lz * 0.85 + lx * 0.32;
        const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        dir[ix] = dx / dl;
        dir[ix + 1] = dy / dl;
        dir[ix + 2] = dz / dl;

        col[ix] = modeCol[ix] * pulse;
        col[ix + 1] = modeCol[ix + 1] * pulse;
        col[ix + 2] = modeCol[ix + 2] * pulse;
      }
    } else if (this.mode === 'surge') {
      const leanX = 0.14 * Math.sin(time * 0.41 + 0.4) + hy * 0.1;
      const leanZ = 0.1 * Math.sin(time * 0.33 + 1.1) - hx * 0.06;
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const outer = this.surgeLayer[i];
        const height = outer ? 14.2 : 12.6;
        const twirl = this.surgeTwirl[i];
        const y = this.surgeY[i];
        const breathe = 1 + (outer ? 0.03 : 0.05) * Math.sin(time * (outer ? 0.85 : 1.2) + this.phase[i]);
        const rad = this.surgeRad[i] * breathe;
        const ang = this.surgeAngle[i] + time * this.surgeSpeed[i];
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        pos[ix] = ca * rad + y * leanX;
        pos[ix + 1] = y + 0.16 * Math.sin(time * 1.4 + this.phase[i]);
        pos[ix + 2] = sa * rad * 0.88 + y * leanZ;

        const dRad = this.surgeDRad[i] * breathe;
        const dx = -sa * rad * twirl + ca * dRad + height * leanX;
        const dy = height;
        const dz = (ca * rad * twirl + sa * dRad) * 0.88 + height * leanZ;
        const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        dir[ix] = dx / dl;
        dir[ix + 1] = dy / dl;
        dir[ix + 2] = dz / dl;

        const boost = this.surgeBoost[i] * (1 + 0.055 * Math.sin(time * 1.6 - y * 0.6));
        col[ix] = modeCol[ix] * boost;
        col[ix + 1] = modeCol[ix + 1] * boost;
        col[ix + 2] = modeCol[ix + 2] * boost;
      }
    } else {
      const leanX = 0.16 * Math.sin(time * 0.55) + hy * 0.16;
      const leanZ = 0.12 * Math.cos(time * 0.42);
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const strand = this.focusStrand[i];
        if (strand < 2) {
          const t = this.focusT[i];
          const y = this.focusHelixY[i];
          const run = Math.max(Math.sin(Math.PI * t), 0.02);
          const env = Math.pow(run, 0.62);
          const rad = (1.0 + 0.85 * env) * this.focusBaseRad[i];
          const swirl = 8.2;
          const ang = strand * Math.PI + t * swirl + time * 1.8 + this.focusAngle[i] * 0.12;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          pos[ix] = ca * rad + y * leanX;
          pos[ix + 1] = y;
          pos[ix + 2] = sa * rad + y * leanZ;

          const dRad = 0.85 * 0.62 * Math.pow(run, -0.38) * Math.PI * Math.cos(Math.PI * t) * this.focusBaseRad[i];
          const dx = -sa * rad * swirl + ca * dRad + 13.0 * leanX;
          const dy = 13.0;
          const dz = ca * rad * swirl + sa * dRad + 13.0 * leanZ;
          const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
          dir[ix] = dx / dl;
          dir[ix + 1] = dy / dl;
          dir[ix + 2] = dz / dl;
        } else {
          const ct0 = 1.42 + 0.05 * Math.sin(time * 0.4);
          const ct = Math.cos(ct0);
          const st = Math.sin(ct0);
          const yawS = 0.16 * Math.sin(time * 0.33);
          const cyw = Math.cos(yawS);
          const syw = Math.sin(yawS);
          const rad = this.focusBaseRad[i] * (1 + 0.02 * Math.sin(time * 0.7 + this.phase[i]));
          const ang = this.focusAngle[i] + time * 0.5;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const hy = this.focusHelixY[i] + 0.15 * Math.sin(time * 0.8 + this.phase[i]);
          const x0 = ca * rad;
          const y = hy * ct - sa * rad * st;
          const z0 = hy * st + sa * rad * ct;
          const x = x0 * cyw + z0 * syw;
          const z = -x0 * syw + z0 * cyw;
          pos[ix] = x + y * leanX;
          pos[ix + 1] = y;
          pos[ix + 2] = z + y * leanZ;

          const dx0 = -sa * rad;
          const dz0 = ca * rad * ct;
          const dx = dx0 * cyw + dz0 * syw + y * leanX;
          const dy = -ca * rad * st + 0.2 * Math.sin(this.phase[i]);
          const dz = -dx0 * syw + dz0 * cyw + y * leanZ;
          const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
          dir[ix] = dx / dl;
          dir[ix + 1] = dy / dl;
          dir[ix + 2] = dz / dl;
        }

        col[ix] = modeCol[ix];
        col[ix + 1] = modeCol[ix + 1];
        col[ix + 2] = modeCol[ix + 2];
      }
    }

    const rollAngle = this.pointerRoll * 0.55;
    const cr = Math.cos(rollAngle);
    const sr = Math.sin(rollAngle);
    for (let i = 0; i < n; i++) {
      const ix = i * 3;
      const lx = pos[ix];
      const ly = pos[ix + 1];
      pos[ix] = lx * cr - ly * sr + this.focusX;
      pos[ix + 1] = lx * sr + ly * cr + this.focusY;
      const dx = dir[ix];
      const dy = dir[ix + 1];
      dir[ix] = dx * cr - dy * sr;
      dir[ix + 1] = dx * sr + dy * cr;
    }

    const blend = this.escortBlend;
    const accent = this.accent;
    const trailPos = this.trailSamplePos;
    const trailTan = this.trailSampleTan;
    for (let j = 0; j < ESCORT_COUNT; j++) {
      const i = FORMATION_COUNT + j;
      const ix = i * 3;
      const u = this.escortU[j];
      const phase = this.escortPhase[j];
      const randV = this.escortRand[j];

      const fs = u * (TRAIL_SAMPLES - 1);
      const s0 = Math.min(TRAIL_SAMPLES - 2, Math.floor(fs));
      const s1 = s0 + 1;
      const ft = fs - s0;
      const p0 = s0 * 3;
      const p1 = s1 * 3;
      const snx = trailPos[p0] + (trailPos[p1] - trailPos[p0]) * ft;
      const sny = trailPos[p0 + 1] + (trailPos[p1 + 1] - trailPos[p0 + 1]) * ft;
      const snz = trailPos[p0 + 2] + (trailPos[p1 + 2] - trailPos[p0 + 2]) * ft;
      const ttx = trailTan[s0 * 3];
      const tty = trailTan[s0 * 3 + 1];
      const ttz = trailTan[s0 * 3 + 2];
      let sideX = -tty;
      let sideY = ttx;
      const sl = Math.sqrt((sideX) * (sideX) + (sideY) * (sideY)) || 1;
      sideX /= sl;
      sideY /= sl;

      const rad = (0.42 + 0.86 * Math.sin(Math.PI * Math.pow(u, 0.9))) * (0.55 + 0.6 * randV);
      const ang = phase + u * 17.5 + time * 5.2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const dragonX = snx + sideX * ca * rad;
      const dragonY = sny + sideY * ca * rad;
      const dragonZ = snz + sa * rad * 0.85 + 0.18 * Math.sin(time * 1.7 + phase);
      let ddx = ttx - sideX * sa * 0.45;
      let ddy = tty - sideY * sa * 0.45;
      let ddz = ttz + ca * 0.35;
      const ddl = Math.sqrt((ddx) * (ddx) + (ddy) * (ddy) + (ddz) * (ddz)) || 1;
      ddx /= ddl;
      ddy /= ddl;
      ddz /= ddl;

      const ringIdx = j & 1;
      const orbU = Math.floor(j / 2) / (ESCORT_COUNT / 2 - 1);
      const orbSp = ringIdx ? -0.46 : 0.56;
      const orbA = orbU * TAU + time * orbSp + 0.2 * Math.sin(time * 0.35 + ringIdx * 1.7) + phase * 0.06;
      const focusMode = this.mode === 'focus';
      const orbR = (ringIdx ? 8.9 : 7.3) * (0.95 + 0.1 * randV) * (focusMode ? 1.32 : 1);
      const orbTiltX = ringIdx ? -0.56 : 0.82;
      const orbTiltZ = ringIdx ? 0.52 : -0.36;
      const oct = Math.cos(orbTiltX);
      const ost = Math.sin(orbTiltX);
      const oczr = Math.cos(orbTiltZ);
      const oszr = Math.sin(orbTiltZ);
      const oca = Math.cos(orbA);
      const osa = Math.sin(orbA);
      const olx = oca * orbR;
      const oly = osa * orbR;
      const oy1 = oly * oct;
      const oz1 = oly * ost;
      const ocx = this.focusX * 0.92 + (olx * oczr - oy1 * oszr) + 0.22 * Math.sin(time * 0.7 + phase);
      const ocy = this.focusY * 0.92 + (olx * oszr + oy1 * oczr);
      const ocz = oz1 * 0.8 + 0.3 * Math.sin(time * 0.5 + phase);
      const odlx = -osa * orbR * orbSp;
      const odly = oca * orbR * orbSp * oct;
      const odz1 = oca * orbR * orbSp * ost * 0.8;
      const odx = odlx * oczr - odly * oszr;
      const ody = odlx * oszr + odly * oczr;
      const odz = odz1;
      const odl = Math.sqrt((odx) * (odx) + (ody) * (ody) + (odz) * (odz)) || 1;
      const ndx = odx / odl;
      const ndy = ody / odl;
      const ndz = odz / odl;

      pos[ix] = ocx + (dragonX - ocx) * blend;
      pos[ix + 1] = ocy + (dragonY - ocy) * blend;
      pos[ix + 2] = ocz + (dragonZ - ocz) * blend;

      let fx = ndx + (ddx - ndx) * blend;
      let fy = ndy + (ddy - ndy) * blend;
      let fz = ndz + (ddz - ndz) * blend;
      const fl = Math.sqrt((fx) * (fx) + (fy) * (fy) + (fz) * (fz)) || 1;
      dir[ix] = fx / fl;
      dir[ix + 1] = fy / fl;
      dir[ix + 2] = fz / fl;

      const shimmer = 0.82 + 0.28 * this.randB[i];
      const head = Math.max(0, 1 - u * 3.0);
      const dragonBr = (0.58 + 0.42 * (1 - u)) * shimmer;
      const dr = (accent.r * 1.02 + 0.3 * head) * dragonBr;
      const dg = (accent.g * 1.02 + 0.3 * head) * dragonBr;
      const db = (accent.b * 1.02 + 0.22 * head) * dragonBr;
      const orbitBr = (ringIdx ? 0.42 : 0.52) * shimmer * (this.mode === 'focus' ? 0.58 : 1);
      const or = (accent.r * 1.05 + 0.05) * orbitBr;
      const og = (accent.g * 1.05 + 0.05) * orbitBr;
      const ob = (accent.b * 1.05 + 0.05) * orbitBr;
      col[ix] = or + (dr - or) * blend;
      col[ix + 1] = og + (dg - og) * blend;
      col[ix + 2] = ob + (db - ob) * blend;
    }
  }

  update(dt, timeSeconds, pointer) {
    dt = clamp(dt, 0.0005, 0.05);
    const t = timeSeconds;
    const pointerX = pointer?.x ?? 0;
    const pointerY = pointer?.y ?? 0;
    const pointerActive = pointer?.active ? 1 : 0;
    const pointerRoll = clamp(pointer?.roll ?? 0, -1, 1);
    const pointerTilt = clamp(pointer?.tilt ?? 0, -1, 1);

    const pointerEase = 1 - Math.exp(-7 * dt);
    this.pointerX += (pointerX - this.pointerX) * pointerEase;
    this.pointerY += (pointerY - this.pointerY) * pointerEase;
    this.pointerActive += (pointerActive - this.pointerActive) * (1 - Math.exp(-4.5 * dt));
    this.pointerRoll += (pointerRoll * this.pointerActive - this.pointerRoll) * (1 - Math.exp(-6 * dt));
    this.pointerTilt += (pointerTilt * this.pointerActive - this.pointerTilt) * (1 - Math.exp(-5 * dt));

    const hx = this.pointerX * this.pointerActive;
    const hy = this.pointerY * this.pointerActive;

    const settings = MODE_SETTINGS[this.mode];
    const targetK = settings.k;
    const targetC = 2 * settings.zeta * Math.sqrt(targetK);
    const modeEase = 1 - Math.exp(-2.5 * dt);
    this.curK += (targetK - this.curK) * modeEase;
    this.curC += (targetC - this.curC) * modeEase;
    this.curScale += (settings.scale - this.curScale) * (1 - Math.exp(-4 * dt));

    const desiredFX = this.pointerX * settings.followX * this.pointerActive;
    const desiredFY = this.pointerY * settings.followY * this.pointerActive;
    const fk = settings.focusK;
    const fc = 2 * settings.focusZeta * Math.sqrt(fk);
    this.focusVelX += ((desiredFX - this.focusX) * fk - this.focusVelX * fc) * dt;
    this.focusVelY += ((desiredFY - this.focusY) * fk - this.focusVelY * fc) * dt;
    this.focusX += this.focusVelX * dt;
    this.focusY += this.focusVelY * dt;

    this.cursorX = this.pointerX * 8.4;
    this.cursorY = this.pointerY * 4.6;
    const rawSpeed = Math.sqrt((this.cursorX - this._prevCursorX) * (this.cursorX - this._prevCursorX) + (this.cursorY - this._prevCursorY) * (this.cursorY - this._prevCursorY)) / dt;
    this._prevCursorX = this.cursorX;
    this._prevCursorY = this.cursorY;
    this.pointerSpeed += (rawSpeed - this.pointerSpeed) * (1 - Math.exp(-6 * dt));

    if (pointer?.active && this.pointerActive > 0.15) {
      this._recordTrail(t, this.cursorX, this.cursorY, this.cursorZ);
    }
    this._buildTrailSamples(t);

    const escortTarget = pointer?.active && this.pointerActive > 0.25 && this.trailLength > 0.55 ? 1 : 0;
    this.escortBlend += (escortTarget - this.escortBlend) * (1 - Math.exp(-3.2 * dt));

    this._fillTargets(t, hx, hy, dt);

    const n = this.count;
    const k = this.curK;
    const c = this.curC;
    const escortK = 30;
    const escortC = 2 * 0.8 * Math.sqrt(escortK);
    const rotEase = 1 - Math.exp(-9 * dt);
    const colEase = 1 - Math.exp(-3.5 * dt);
    const trailEase = 1 - Math.exp(-5 * dt);
    const scaleMul = this.curScale;
    const trailSpeed = settings.trailSpeed;
    const trailBase = settings.trailBase;
    const trailMax = settings.trailMax;
    const pos = this.pos;
    const vel = this.vel;
    const dir = this.dir;
    const tPos = this.targetPos;
    const tDir = this.targetDir;
    const col = this.color;
    const tCol = this.targetCol;
    const instanceCol = this.instanceColorArray;
    const instMat = this.swordsMesh.instanceMatrix.array;
    const trailPos = this.trailPos;
    const trailCol = this.trailCol;
    const trailLen = this.trailLen;
    const baseScale = this.baseScale;

    for (let i = 0; i < n; i++) {
      const ix = i * 3;
      const isEscort = i >= FORMATION_COUNT;
      const ki = isEscort ? escortK : k;
      const ci = isEscort ? escortC : c;
      const ax = (tPos[ix] - pos[ix]) * ki - vel[ix] * ci;
      const ay = (tPos[ix + 1] - pos[ix + 1]) * ki - vel[ix + 1] * ci;
      const az = (tPos[ix + 2] - pos[ix + 2]) * ki - vel[ix + 2] * ci;
      vel[ix] += ax * dt;
      vel[ix + 1] += ay * dt;
      vel[ix + 2] += az * dt;
      pos[ix] += vel[ix] * dt;
      pos[ix + 1] += vel[ix + 1] * dt;
      pos[ix + 2] += vel[ix + 2] * dt;

      let dx = tDir[ix];
      let dy = tDir[ix + 1];
      let dz = tDir[ix + 2];
      let cdx = dir[ix] + (dx - dir[ix]) * rotEase;
      let cdy = dir[ix + 1] + (dy - dir[ix + 1]) * rotEase;
      let cdz = dir[ix + 2] + (dz - dir[ix + 2]) * rotEase;
      const dl = Math.sqrt((cdx) * (cdx) + (cdy) * (cdy) + (cdz) * (cdz));
      if (dl < 1e-4) {
        cdx = dx;
        cdy = dy;
        cdz = dz;
      } else {
        cdx /= dl;
        cdy /= dl;
        cdz /= dl;
      }
      dir[ix] = cdx;
      dir[ix + 1] = cdy;
      dir[ix + 2] = cdz;

      col[ix] += (tCol[ix] - col[ix]) * colEase;
      col[ix + 1] += (tCol[ix + 1] - col[ix + 1]) * colEase;
      col[ix + 2] += (tCol[ix + 2] - col[ix + 2]) * colEase;
      instanceCol[ix] = col[ix];
      instanceCol[ix + 1] = col[ix + 1];
      instanceCol[ix + 2] = col[ix + 2];

      const s = baseScale[i] * scaleMul;
      const oi = i * 16;
      let r00;
      let r01;
      let r11;
      let r12;
      let r20;
      let r21;
      let r22;
      let r02;
      let r10;
      if (cdz > -0.999999) {
        const inv = 1 / (1 + cdz);
        const dxx = cdx * cdx * inv;
        const dyy = cdy * cdy * inv;
        const dxy = cdx * cdy * inv;
        r00 = 1 - dxx;
        r01 = -dxy;
        r02 = cdx;
        r10 = -dxy;
        r11 = 1 - dyy;
        r12 = cdy;
        r20 = -cdx;
        r21 = -cdy;
        r22 = cdz;
      } else {
        r00 = -1;
        r01 = 0;
        r02 = 0;
        r10 = 0;
        r11 = 1;
        r12 = 0;
        r20 = 0;
        r21 = 0;
        r22 = -1;
      }
      instMat[oi] = r00 * s;
      instMat[oi + 1] = r10 * s;
      instMat[oi + 2] = r20 * s;
      instMat[oi + 3] = 0;
      instMat[oi + 4] = r01 * s;
      instMat[oi + 5] = r11 * s;
      instMat[oi + 6] = r21 * s;
      instMat[oi + 7] = 0;
      instMat[oi + 8] = r02 * s;
      instMat[oi + 9] = r12 * s;
      instMat[oi + 10] = r22 * s;
      instMat[oi + 11] = 0;
      instMat[oi + 12] = pos[ix];
      instMat[oi + 13] = pos[ix + 1];
      instMat[oi + 14] = pos[ix + 2];
      instMat[oi + 15] = 1;

      const speed = Math.sqrt(vel[ix] * vel[ix] + vel[ix + 1] * vel[ix + 1] + vel[ix + 2] * vel[ix + 2]);
      const targetTrail = Math.min(trailMax, trailBase + speed * trailSpeed);
      trailLen[i] += (targetTrail - trailLen[i]) * trailEase;
      const len = trailLen[i];
      const back = 0.62 * s;
      const startX = pos[ix] - cdx * back;
      const startY = pos[ix + 1] - cdy * back;
      const startZ = pos[ix + 2] - cdz * back;
      const ti = i * 6;
      trailPos[ti] = startX;
      trailPos[ti + 1] = startY;
      trailPos[ti + 2] = startZ;
      trailPos[ti + 3] = startX - cdx * len;
      trailPos[ti + 4] = startY - cdy * len;
      trailPos[ti + 5] = startZ - cdz * len;
      const tb = 0.2;
      trailCol[ti] = col[ix] * tb;
      trailCol[ti + 1] = col[ix + 1] * tb;
      trailCol[ti + 2] = col[ix + 2] * tb;
      trailCol[ti + 3] = 0;
      trailCol[ti + 4] = 0;
      trailCol[ti + 5] = 0;
    }

    this.swordsMesh.instanceMatrix.needsUpdate = true;
    this.swordsMesh.instanceColor.needsUpdate = true;
    this.trails.geometry.attributes.position.needsUpdate = true;
    this.trails.geometry.attributes.color.needsUpdate = true;

    const accentEase = 1 - Math.exp(-4 * dt);
    this.accent.r += (this.targetAccent.r - this.accent.r) * accentEase;
    this.accent.g += (this.targetAccent.g - this.accent.g) * accentEase;
    this.accent.b += (this.targetAccent.b - this.accent.b) * accentEase;

    if (this._backdropMat) {
      const u = this._backdropMat.uniforms;
      u.uTime.value = t;
      u.uAccent.value.copy(this.accent);
      u.uPointer.value.set(hx, hy);
      u.uActive.value = this.pointerActive;
    }

    this._updateAmbientFX(t, dt);

    const activeVis = clamp(this.pointerActive, 0, 1);
    this._updateRibbon(activeVis, t);

    this._cursorGroup.visible = activeVis > 0.02;
    if (this._cursorGroup.visible) {
      const pulse = 1 + 0.05 * Math.sin(t * 2.6) + clamp(this.pointerSpeed / 14, 0, 0.28);
      this._cursorGroup.position.set(this.cursorX, this.cursorY, 2.5);
      this._cursorGroup.scale.setScalar(activeVis * pulse);
      this._cursorRingA.rotation.z = t * 0.85 + this.pointerRoll * 0.7;
      this._cursorRingB.rotation.z = -t * 1.35 + 1.2 + this.pointerRoll * 0.4;
      this._cursorRingA.material.color.copy(this.accent);
      this._cursorRingB.material.color.copy(this.accent);
      this._cursorGlow.material.color.setRGB(
        this.accent.r * 0.85 + 0.15,
        this.accent.g * 0.85 + 0.15,
        this.accent.b * 0.85 + 0.15
      );
      this._cursorGlow.material.opacity = 0.4 * activeVis;
      this._cursorRingA.material.opacity = 0.82 * activeVis;
      this._cursorRingB.material.opacity = 0.58 * activeVis;
      this._cursorRingC.material.opacity = 0.16 * activeVis;
      this._cursorGlow.scale.set(2.0 + 0.28 * Math.sin(t * 2.2), 2.0 + 0.28 * Math.sin(t * 2.2), 1);
    }

    this._rippleCooldown -= dt;
    if (this.pointerActive > 0.5 && this.pointerSpeed > 4.5 && this._rippleCooldown <= 0) {
      this._spawnRipple(this.cursorX, this.cursorY, 2.0, 2.8, 0.72, this.accent, 0.45);
      this._rippleCooldown = 0.42;
    }
    for (const r of this.ripples) {
      if (r.age < 0) continue;
      r.age += dt;
      if (r.age >= r.life) {
        r.age = -1;
        r.mesh.visible = false;
        continue;
      }
      const kR = r.age / r.life;
      const ease = 1 - Math.pow(1 - kR, 2.4);
      const sc = r.startScale + (r.maxScale - r.startScale) * ease;
      r.mesh.scale.setScalar(sc);
      r.mesh.material.opacity = Math.pow(1 - kR, 1.7) * 0.68;
    }

    this.bloomBoost += (0 - this.bloomBoost) * (1 - Math.exp(-2.4 * dt));
    this.bloomPass.strength = 0.6 + this.bloomBoost + 0.03 * Math.sin(t * 1.1);

    const camEase = 1 - Math.exp(-3.2 * dt);
    const idleSwayX = Math.sin(t * 0.12) * 0.4 * (1 - this.pointerActive);
    const idleSwayY = Math.sin(t * 0.17) * 0.3;
    const targetCamX = this.pointerX * this.pointerActive * 1.45 + idleSwayX;
    const targetCamY = this.pointerY * this.pointerActive * 0.85 + idleSwayY;
    this.camX += (targetCamX - this.camX) * camEase;
    this.camY += (targetCamY - this.camY) * camEase;
    const targetCamZ = settings.cameraZ * this.cameraFit - clamp(this.focusSpeedSafe(), 0, 9) * 0.05;
    this.camZ += (targetCamZ - this.camZ) * (1 - Math.exp(-2.2 * dt));
    this.camera.position.set(this.camX, 0.35 + this.camY, this.camZ);
    this.camera.lookAt(this.focusX * 0.18, this.focusY * 0.14, 0);
    this.camera.rotateZ(this.pointerRoll * 0.075);
    if (this._cursorGroup.visible) {
      this._cursorGroup.quaternion.copy(this.camera.quaternion);
    }

    this.stars.rotation.y = t * 0.006;
    this.stars.material.opacity = 0.82 + 0.06 * Math.sin(t * 1.3);
    this.motes.rotation.y = t * 0.02;
    this.motes.position.y = Math.sin(t * 0.25) * 0.35;
  }

  _updateAmbientFX(time, dt) {
    const fx = this._fx;
    const target = this._fxTarget;
    const ease = 1 - Math.exp(-2.6 * dt);
    fx.aura += (target.aura - fx.aura) * ease;
    fx.auraScale += (target.auraScale - fx.auraScale) * ease;
    fx.spin += (target.spin - fx.spin) * ease;
    fx.sparkSpin += (target.sparkSpin - fx.sparkSpin) * ease;
    fx.sparkRise += (target.sparkRise - fx.sparkRise) * ease;
    fx.sparkSize += (target.sparkSize - fx.sparkSize) * ease;
    fx.sparkIntensity += (target.sparkIntensity - fx.sparkIntensity) * ease;

    this._auraSpin += fx.spin * dt;
    this._sparkSpin += fx.sparkSpin * dt;
    this._sparkRise += fx.sparkRise * dt;
    const auraMat = this._aura.material;
    auraMat.color.copy(this.accent);
    auraMat.opacity = fx.aura * (0.86 + 0.14 * Math.sin(time * 0.8));
    auraMat.rotation = this._auraSpin + this.pointerRoll * 0.18;
    const auraScale = fx.auraScale * (1 + 0.03 * Math.sin(time * 0.6));
    this._aura.scale.set(auraScale, auraScale, 1);
    this._aura.position.set(this.focusX * 0.35, this.focusY * 0.35, -13);

    const su = this._sparkMat.uniforms;
    su.uTime.value = time;
    su.uSpinPhase.value = this._sparkSpin;
    su.uRisePhase.value = this._sparkRise;
    su.uSize.value = fx.sparkSize;
    su.uIntensity.value = fx.sparkIntensity;
    su.uColor.value.copy(this.accent);
    su.uFocusX.value = this.focusX * 0.45;
    su.uFocusY.value = this.focusY * 0.45;

    const focusTarget = this.mode === 'focus' ? 1 : 0;
    this._focusVis += (focusTarget - this._focusVis) * (1 - Math.exp(-5 * dt));
    const vis = this._focusVis;
    this._focusSword.visible = vis > 0.01;
    if (this._focusSword.visible) {
      const fu = this._focusSwordMat.uniforms;
      fu.uTime.value = time;
      fu.uAccent.value.copy(this.accent);
      fu.uStrength.value = vis;
      const sc = 0.7 + 0.06 * vis;
      this._focusSword.scale.set(sc, sc, 1);
      this._focusSword.position.set(this.focusX, this.focusY - 0.48, -2.6);
      this._focusSword.rotation.z = this.pointerRoll * 0.55 + 0.02 * Math.sin(time * 0.8);
    }
  }

  focusSpeedSafe() {
    return Math.sqrt((this.focusVelX) * (this.focusVelX) + (this.focusVelY) * (this.focusVelY));
  }

  getDebugState() {
    return {
      mode: this.mode,
      swordCount: this.count,
      focus: [Number(this.focusX.toFixed(3)), Number(this.focusY.toFixed(3))],
      roll: Number(this.pointerRoll.toFixed(3)),
      tilt: Number(this.pointerTilt.toFixed(3)),
      pointerActive: Number(this.pointerActive.toFixed(3)),
      escortBlend: Number(this.escortBlend.toFixed(3)),
      trailSpan: Number(this.trailSpan.toFixed(3)),
      trailLength: Number(this.trailLength.toFixed(3)),
      accent: `#${this.accent.getHexString()}`,
      pixelRatio: Number(this._quality.pixelRatio.toFixed(2)),
      avgFrameMs: Number(this._quality.avgFrameMs.toFixed(1)),
    };
  }

  render() {
    this.composer.render();
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (obj.material.map) obj.material.map.dispose();
        obj.material.dispose();
      }
    });
    this._glowTex?.dispose();
    this._backdropTex?.dispose();
    this._raysTex?.dispose();
    this.composer?.dispose?.();
    this.renderer.dispose();
  }

  _normalize3(v) {
    const l = Math.sqrt((v[0]) * (v[0]) + (v[1]) * (v[1]) + (v[2]) * (v[2])) || 1;
    v[0] /= l;
    v[1] /= l;
    v[2] /= l;
    return v;
  }
}
