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
const TAU = Math.PI * 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const FORWARD = new THREE.Vector3(0, 0, 1);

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
  fly: { k: 30, zeta: 0.78, scale: 1.08, trailBase: 0.42, trailSpeed: 0.14, trailMax: 3.4, followX: 9.0, followY: 4.9, focusK: 62, focusZeta: 0.86, cameraZ: 20.4 },
  twin: { k: 15, zeta: 0.76, scale: 1.02, trailBase: 0.28, trailSpeed: 0.045, trailMax: 1.4, followX: 5.2, followY: 2.9, focusK: 42, focusZeta: 0.82, cameraZ: 20.8 },
  formation: { k: 13, zeta: 0.78, scale: 1.02, trailBase: 0.25, trailSpeed: 0.03, trailMax: 1.0, followX: 5.0, followY: 2.8, focusK: 38, focusZeta: 0.82, cameraZ: 20.8 },
  scatter: { k: 6.5, zeta: 0.64, scale: 0.92, trailBase: 0.28, trailSpeed: 0.045, trailMax: 1.35, followX: 3.4, followY: 2.0, focusK: 28, focusZeta: 0.8, cameraZ: 21.4 },
  surge: { k: 12, zeta: 0.74, scale: 1.04, trailBase: 0.26, trailSpeed: 0.04, trailMax: 1.25, followX: 4.6, followY: 2.6, focusK: 36, focusZeta: 0.82, cameraZ: 20.8 },
  focus: { k: 34, zeta: 0.74, scale: 0.99, trailBase: 0.48, trailSpeed: 0.13, trailMax: 2.8, followX: 6.8, followY: 3.8, focusK: 66, focusZeta: 0.86, cameraZ: 19.6 },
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

export class SwordScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.mode = 'idle';
    this.count = SWORD_COUNT;
    this._rand = mulberry32(20261231);
    this._initData();

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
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
    this._buildBackdrop();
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

    this.curK = MODE_SETTINGS.idle.k;
    this.curC = 2 * MODE_SETTINGS.idle.zeta * Math.sqrt(MODE_SETTINGS.idle.k);
    this.curScale = MODE_SETTINGS.idle.scale;

    this._vPos = new THREE.Vector3();
    this._vDir = new THREE.Vector3();
    this._vScale = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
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
    this.twinStrand = new Uint8Array(n);
    this.twinT = new Float32Array(n);
    this.surgeT = new Float32Array(n);
    this.surgeAngle = new Float32Array(n);
    this.focusT = new Float32Array(n);
    this.focusAngle = new Float32Array(n);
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
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl;
      dy /= dl;
      dz /= dl;
      this.scatterDir[ix] = dx;
      this.scatterDir[ix + 1] = dy;
      this.scatterDir[ix + 2] = dz;
      this.scatterH[i] = Math.hypot(dx, dz);
      this.scatterY[i] = dy;
      this.scatterAngle[i] = Math.atan2(dz, dx);
      this.scatterRadius[i] = 4.3 + 7.6 * Math.pow(this.randB[i], 0.85);
      this.scatterOmega[i] = 0.07 + 0.16 * this.randC[i];

      this.flyS[i] = (i + 0.5) / n;
      this.flyPhase[i] = theta;
      this.flyRadius[i] = 0.55 + 0.62 * Math.sqrt(rand());

      if (i < FORMATION_COUNT) {
        this.idleShell[i] = this.randC[i] < 0.24 ? 1 : 0;
        this.twinStrand[i] = i % 2;
        this.twinT[i] = (Math.floor(i / 2) + 0.5) / (FORMATION_COUNT / 2);
        this.surgeT[i] = (i + 0.5) / FORMATION_COUNT;
        this.surgeAngle[i] = theta + (rand() - 0.5) * 0.35;
        this.focusT[i] = (i + 0.5) / FORMATION_COUNT;
        this.focusAngle[i] = theta + (rand() - 0.5) * 0.5;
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
      const tl = Math.hypot(tx, ty, tz);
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

  resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const pr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.cameraFit = clamp(1.3 / aspect, 1, 2.6);
    this.camera.updateProjectionMatrix();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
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
      if (this.idleShell[i] === 1) {
        a = PALETTE.gold;
        b = PALETTE.jade;
        t = 0.22 + 0.38 * mix;
        br = 0.96;
      } else {
        a = PALETTE.jade;
        b = PALETTE.ice;
        t = 0.08 + 0.3 * mix;
      }
    } else if (mode === 'fly') {
      a = PALETTE.jade;
      b = PALETTE.ice;
      t = 0.42 + 0.5 * mix;
      if (this.gold[i]) {
        a = PALETTE.gold;
        t = 0.15;
      }
      br = 0.96;
    } else if (mode === 'twin') {
      if (this.twinStrand[i] === 0) {
        a = PALETTE.aqua;
        b = PALETTE.jade;
        t = 0.25 + 0.5 * mix;
      } else {
        a = PALETTE.violet;
        b = PALETTE.rose;
        t = 0.2 + 0.5 * mix;
        if (this.gold[i]) {
          a = PALETTE.gold;
          b = PALETTE.rose;
          t = 0.25;
        }
      }
      br = 0.96;
    } else if (mode === 'formation') {
      if (this.gold[i]) {
        a = PALETTE.gold;
        b = PALETTE.gold;
        t = 0;
        br = 0.96;
      } else {
        a = PALETTE.jade;
        b = PALETTE.ice;
        t = 0.05 + 0.25 * mix;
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
      if (this.gold[i] || this.randA[i] > 0.55) {
        a = PALETTE.amber;
        b = PALETTE.gold;
        t = 0.3 + 0.5 * mix;
        br = 0.88;
      } else {
        a = PALETTE.jade;
        b = PALETTE.gold;
        t = 0.25 + 0.4 * mix;
        br = 0.9;
      }
    } else {
      if (this.gold[i]) {
        a = PALETTE.gold;
        b = PALETTE.white;
        t = 0.15 + 0.3 * mix;
        br = 0.9;
      } else {
        a = PALETTE.aqua;
        b = PALETTE.white;
        t = 0.1 + 0.35 * mix;
        br = 0.88;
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
      pathLen += Math.hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]);
    }
    this.trailLength = pathLen;

    const tan = this.trailSampleTan;
    for (let s = 0; s < TRAIL_SAMPLES; s++) {
      const a = Math.max(0, s - 1) * 3;
      const b = Math.min(TRAIL_SAMPLES - 1, s + 1) * 3;
      let dx = pos[a] - pos[b];
      let dy = pos[a + 1] - pos[b + 1];
      let dz = pos[a + 2] - pos[b + 2];
      const l = Math.hypot(dx, dy, dz);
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
      const tl = Math.hypot(tx, ty);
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
    const tmpCol = [0, 0, 0];
    const pos = this.targetPos;
    const dir = this.targetDir;
    const col = this.targetCol;
    const tilt = this.pointerTilt;

    if (this.mode === 'idle') {
      const yawOuter = time * 0.16 + hx * 0.45 + tilt * 0.32;
      const pitchOuter = Math.sin(time * 0.25) * 0.18 + hy * 0.28;
      const cyO = Math.cos(yawOuter);
      const syO = Math.sin(yawOuter);
      const cpO = Math.cos(pitchOuter);
      const spO = Math.sin(pitchOuter);
      const yawInner = -time * 0.34 + hx * 0.62 + tilt * 0.24;
      const pitchInner = Math.sin(time * 0.31 + 1.3) * 0.22 - hy * 0.24;
      const cyI = Math.cos(yawInner);
      const syI = Math.sin(yawInner);
      const cpI = Math.cos(pitchInner);
      const spI = Math.sin(pitchInner);

      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const dx = this.sphereDir[ix];
        const dy = this.sphereDir[ix + 1];
        const dz = this.sphereDir[ix + 2];
        const inner = this.idleShell[i] === 1;
        const cy = inner ? cyI : cyO;
        const sy = inner ? syI : syO;
        const cp = inner ? cpI : cpO;
        const sp = inner ? spI : spO;
        const x1 = dx * cy + dz * sy;
        const z1 = -dx * sy + dz * cy;
        const y2 = dy * cp - z1 * sp;
        const z2 = dy * sp + z1 * cp;
        const baseR = inner ? 3.0 * (0.88 + 0.24 * this.randA[i]) : 7.2 * (0.93 + 0.14 * this.randA[i]);
        const radius = baseR * (1 + 0.035 * Math.sin(time * 0.9 + this.phase[i]));
        pos[ix] = x1 * radius;
        pos[ix + 1] = y2 * radius;
        pos[ix + 2] = z2 * radius;

        let ty = x1 * sp;
        let tangX = z1;
        let tangZ = -x1 * cp;
        const l = Math.hypot(tangX, ty, tangZ);
        if (l < 1e-3) {
          tangX = 1;
          ty = 0;
          tangZ = 0;
        } else {
          tangX /= l;
          ty /= l;
          tangZ /= l;
        }
        if (inner) {
          tangX = -tangX;
          ty = -ty;
          tangZ = -tangZ;
        }
        const rx = 0.12 * dx;
        const ry = 0.12 * dy;
        const rz = 0.12 * dz;
        const dl = Math.hypot(tangX + rx, ty + ry, tangZ + rz) || 1;
        dir[ix] = (tangX + rx) / dl;
        dir[ix + 1] = (ty + ry) / dl;
        dir[ix + 2] = (tangZ + rz) / dl;

        this._pointerColor('idle', i, tmpCol);
        col[ix] = tmpCol[0];
        col[ix + 1] = tmpCol[1];
        col[ix + 2] = tmpCol[2];
      }
    } else if (this.mode === 'fly') {
      const speed = Math.hypot(this.focusVelX, this.focusVelY);
      let axisBaseX = Math.cos(time * 0.45) * 0.68;
      let axisBaseY = Math.sin(time * 0.33) * 0.36;
      let axisBaseZ = -0.62;
      const bl = Math.hypot(axisBaseX, axisBaseY, axisBaseZ) || 1;
      axisBaseX /= bl;
      axisBaseY /= bl;
      axisBaseZ /= bl;

      const w = clamp(speed / 7, 0, 0.82);
      const inv = 1 / (speed || 1);
      const tx = axisBaseX * (1 - w) + this.focusVelX * inv * w;
      const ty = axisBaseY * (1 - w) + this.focusVelY * inv * w;
      const tz = axisBaseZ * (1 - w);
      const tl = Math.hypot(tx, ty, tz) || 1;
      const aa = 1 - Math.exp(-4.5 * dt);
      const axx = this.flyAxis[0] + (tx / tl - this.flyAxis[0]) * aa;
      const axy = this.flyAxis[1] + (ty / tl - this.flyAxis[1]) * aa;
      const axz = this.flyAxis[2] + (tz / tl - this.flyAxis[2]) * aa;
      const al = Math.hypot(axx, axy, axz);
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
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul;
      uy /= ul;
      uz /= ul;
      const vx2 = ay * uz - az * uy;
      const vy2 = az * ux - ax * uz;
      const vz2 = ax * uy - ay * ux;
      const vl = Math.hypot(vx2, vy2, vz2) || 1;
      const px2 = vx2 / vl;
      const py2 = vy2 / vl;
      const pz2 = vz2 / vl;

      const spin = 1.35 + Math.min(speed, 8) * 0.09;
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const s = this.flyS[i];
        const along = (0.28 - s) * 14.2;
        const shape = Math.sin(Math.PI * s);
        const radial = (0.32 + 2.2 * shape) * this.flyRadius[i] + 0.12 * shape * Math.sin(time * 2.2 + this.phase[i]);
        const ang = this.flyPhase[i] + s * 7.2 + time * spin;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const ox = (ux * ca + px2 * sa) * radial;
        const oy = (uy * ca + py2 * sa) * radial;
        const oz = (uz * ca + pz2 * sa) * radial;
        pos[ix] = ax * along + ox;
        pos[ix + 1] = ay * along + oy;
        pos[ix + 2] = az * along + oz;

        const swirl = 0.42 * (0.5 + 0.5 * shape);
        let ddx = ax - (ux * sa - px2 * ca) * swirl - (ox / (radial || 1)) * 0.08;
        let ddy = ay - (uy * sa - py2 * ca) * swirl - (oy / (radial || 1)) * 0.08;
        let ddz = az - (uz * sa - pz2 * ca) * swirl - (oz / (radial || 1)) * 0.08;
        const dl = Math.hypot(ddx, ddy, ddz) || 1;
        dir[ix] = ddx / dl;
        dir[ix + 1] = ddy / dl;
        dir[ix + 2] = ddz / dl;

        this._pointerColor('fly', i, tmpCol);
        col[ix] = tmpCol[0];
        col[ix + 1] = tmpCol[1];
        col[ix + 2] = tmpCol[2];
      }
    } else if (this.mode === 'twin') {
      const yaw = time * 0.32 + hx * 0.52 + tilt * 0.3;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const lean = 0.1 * Math.sin(time * 0.37) + hy * 0.1;
      const surge = 0.4 * Math.sin(time * 0.8);
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const strand = this.twinStrand[i];
        const t = clamp(this.twinT[i] + 0.045 * Math.sin(time * surge), 0, 1);
        const y = (t - 0.5) * 12.8;
        const sinPi = Math.sin(Math.PI * t);
        const env = 0.34 + 0.66 * sinPi;
        const radBase = 3.25 * (0.92 + 0.14 * this.randA[i]);
        const rad = radBase * env * (1 + 0.035 * Math.sin(time * 1.2 + this.phase[i]));
        const ang = t * 9.4 + strand * Math.PI + time * 1.5 + this.phase[i] * 0.12;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        let x = ca * rad + y * lean;
        let z = sa * rad * 0.9;
        pos[ix] = x * cy + z * sy;
        pos[ix + 1] = y;
        pos[ix + 2] = -x * sy + z * cy;

        const drdt = radBase * 0.66 * Math.PI * Math.cos(Math.PI * t);
        let dx = -sa * rad * 9.4 + ca * drdt + 12.8 * lean;
        let dy = 12.8;
        let dz = (ca * rad * 9.4 + sa * drdt) * 0.9;
        const rx = dx * cy + dz * sy;
        const rz = -dx * sy + dz * cy;
        const dl = Math.hypot(rx, dy, rz) || 1;
        dir[ix] = rx / dl;
        dir[ix + 1] = dy / dl;
        dir[ix + 2] = rz / dl;

        this._pointerColor('twin', i, tmpCol);
        col[ix] = tmpCol[0];
        col[ix + 1] = tmpCol[1];
        col[ix + 2] = tmpCol[2];
      }
    } else if (this.mode === 'formation') {
      const eye = [
        [0.26 * Math.sin(time * 0.32 + 0.5 * hy), time * 0.24 + hx * 0.85 + tilt * 0.35, 0.35 * Math.sin(time * 0.27)],
        [1.02 + 0.32 * Math.sin(time * 0.36 + hy * 0.5), -time * 0.19 - hx * 0.6, 0.5 + 0.22 * Math.sin(time * 0.23 + 1)],
        [-0.85 + 0.28 * Math.sin(time * 0.29 + 1.7), 1.3 + time * 0.16 + hx * 0.7 + tilt * 0.3, 0.55 + 0.2 * Math.sin(time * 0.21 + hy * 0.4 + 2.2)],
      ];
      const mats = this._ringMats;
      for (let r = 0; r < 3; r++) {
        this._euler.set(eye[r][0], eye[r][1], eye[r][2], 'XYZ');
        this._mat.makeRotationFromEuler(this._euler);
        mats[r].set(this._mat.elements);
      }
      const radii = [7.2, 5.9, 6.5];
      const omega = [0.5, -0.36, 0.42];
      const pulse = 1 + 0.1 * Math.sin(time * 1.6);
      const centerY = 0.15 * Math.sin(time * 0.5);

      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const r = this.ring[i];
        const e = mats[r];
        const a = this.ringT[i] * TAU + time * omega[r];
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const radius = radii[r] * (1 + 0.035 * Math.sin(time * 0.8 + this.phase[i])) + 0.18 * Math.sin(time * 0.6 + r * 2.1);
        const lx = ca * radius;
        const ly = sa * radius;
        pos[ix] = e[0] * lx + e[4] * ly;
        pos[ix + 1] = e[1] * lx + e[5] * ly + centerY;
        pos[ix + 2] = e[2] * lx + e[6] * ly;

        const tlx = (-sa * 0.86 + ca * 0.24) * radius;
        const tly = (ca * 0.86 + sa * 0.24) * radius;
        let dx = e[0] * tlx + e[4] * tly;
        let dy = e[1] * tlx + e[5] * tly;
        let dz = e[2] * tlx + e[6] * tly;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dir[ix] = dx / dl;
        dir[ix + 1] = dy / dl;
        dir[ix + 2] = dz / dl;

        this._pointerColor('formation', i, tmpCol);
        col[ix] = tmpCol[0] * pulse;
        col[ix + 1] = tmpCol[1] * pulse;
        col[ix + 2] = tmpCol[2] * pulse;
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

        let dx = lx * 0.75 - lz * 0.5;
        let dy = ly * 0.55 + 0.18 * Math.sin(time * 0.8 + this.phase[i]);
        let dz = lz * 0.75 + lx * 0.5;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dir[ix] = dx / dl;
        dir[ix + 1] = dy / dl;
        dir[ix + 2] = dz / dl;

        this._pointerColor('scatter', i, tmpCol);
        col[ix] = tmpCol[0] * pulse;
        col[ix + 1] = tmpCol[1] * pulse;
        col[ix + 2] = tmpCol[2] * pulse;
      }
    } else if (this.mode === 'surge') {
      const leanX = 0.14 * Math.sin(time * 0.41 + 0.4) + hy * 0.1;
      const leanZ = 0.1 * Math.sin(time * 0.33 + 1.1) - hx * 0.06;
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const t = this.surgeT[i];
        const y = (t - 0.46) * 12.6;
        const taper = Math.pow(t, 0.72);
        const radBase = 5.4 * (1 - taper) + 1.35 * taper;
        const breathe = 1 + 0.045 * Math.sin(time * 1.1 + this.phase[i]);
        const rad = radBase * breathe;
        const speed = 1.25 + 0.6 * (1 - t);
        const ang = this.surgeAngle[i] + t * 10.5 + time * speed;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        pos[ix] = ca * rad + y * leanX;
        pos[ix + 1] = y + 0.16 * Math.sin(time * 1.4 + this.phase[i]);
        pos[ix + 2] = sa * rad * 0.9 + y * leanZ;

        const tClamp = Math.max(t, 0.04);
        const dRad = (1.35 - 5.4) * 0.72 * Math.pow(tClamp, -0.28) * 12.6 * breathe;
        let dx = -sa * rad * 10.5 + ca * dRad + 12.6 * leanX;
        let dy = 12.6;
        let dz = (ca * rad * 10.5 + sa * dRad) * 0.9 + 12.6 * leanZ;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dir[ix] = dx / dl;
        dir[ix + 1] = dy / dl;
        dir[ix + 2] = dz / dl;

        this._pointerColor('surge', i, tmpCol);
        const boost = 0.82 + 0.16 * (1 - t);
        col[ix] = tmpCol[0] * boost;
        col[ix + 1] = tmpCol[1] * boost;
        col[ix + 2] = tmpCol[2] * boost;
      }
    } else {
      const leanX = 0.2 * Math.sin(time * 0.55) + hy * 0.16;
      const leanZ = 0.14 * Math.cos(time * 0.42);
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const t = this.focusT[i];
        const y = (t - 0.5) * 13.0;
        const run = Math.max(Math.sin(Math.PI * t), 0.001);
        const radEnv = Math.pow(run, 0.72);
        const radScale = 0.78 + 0.4 * this.randA[i];
        const rad = (0.22 + 1.38 * radEnv) * radScale;
        const ang = this.focusAngle[i] + t * 12.5 + time * 6.0;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        pos[ix] = ca * rad + y * leanX;
        pos[ix + 1] = y;
        pos[ix + 2] = sa * rad + y * leanZ;

        const dRad = 1.38 * 0.72 * Math.pow(run, -0.28) * Math.PI * Math.cos(Math.PI * t) * radScale;
        let dx = -sa * rad * 12.5 + ca * dRad + 13.0 * leanX;
        let dy = 13.0;
        let dz = ca * rad * 12.5 + sa * dRad + 13.0 * leanZ;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dir[ix] = dx / dl;
        dir[ix + 1] = dy / dl;
        dir[ix + 2] = dz / dl;

        this._pointerColor('focus', i, tmpCol);
        col[ix] = tmpCol[0];
        col[ix + 1] = tmpCol[1];
        col[ix + 2] = tmpCol[2];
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
    const tan = [0, 0, 0];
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
      const sl = Math.hypot(sideX, sideY) || 1;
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
      const ddl = Math.hypot(ddx, ddy, ddz) || 1;
      ddx /= ddl;
      ddy /= ddl;
      ddz /= ddl;

      const orbitAng = u * TAU + time * 0.5 + 0.25 * Math.sin(time * 0.3);
      const orbR = 7.5 + 0.55 * Math.sin(time * 0.6 + phase);
      const ocx = this.focusX * 0.92 + Math.cos(orbitAng) * orbR;
      const ocy = this.focusY * 0.92 + 1.25 * Math.sin(orbitAng * 2 + time * 0.7 + phase * 0.3) + 0.5 * Math.cos(orbitAng * 3);
      const ocz = Math.sin(orbitAng) * orbR * 0.42 + 0.6 * Math.sin(orbitAng * 2 + time * 0.4);
      let odx = -Math.sin(orbitAng) * orbR;
      let ody = 2.5 * Math.cos(orbitAng * 2 + time * 0.7 + phase * 0.3) - 1.5 * Math.sin(orbitAng * 3);
      let odz = Math.cos(orbitAng) * orbR * 0.42 + 1.2 * Math.cos(orbitAng * 2 + time * 0.4);
      const odl = Math.hypot(odx, ody, odz) || 1;
      odx /= odl;
      ody /= odl;
      odz /= odl;

      pos[ix] = ocx + (dragonX - ocx) * blend;
      pos[ix + 1] = ocy + (dragonY - ocy) * blend;
      pos[ix + 2] = ocz + (dragonZ - ocz) * blend;

      let fx = odx + (ddx - odx) * blend;
      let fy = ody + (ddy - ody) * blend;
      let fz = odz + (ddz - odz) * blend;
      const fl = Math.hypot(fx, fy, fz) || 1;
      dir[ix] = fx / fl;
      dir[ix + 1] = fy / fl;
      dir[ix + 2] = fz / fl;

      const shimmer = 0.82 + 0.28 * this.randB[i];
      const head = Math.max(0, 1 - u * 3.0);
      const dragonBr = (0.58 + 0.42 * (1 - u)) * shimmer;
      const dr = (accent.r * 1.02 + 0.3 * head) * dragonBr;
      const dg = (accent.g * 1.02 + 0.3 * head) * dragonBr;
      const db = (accent.b * 1.02 + 0.22 * head) * dragonBr;
      const orbitBr = 0.42 * shimmer;
      const or = (accent.r * 1.05 + 0.05) * orbitBr;
      const og = (accent.g * 1.05 + 0.05) * orbitBr;
      const ob = (accent.b * 1.05 + 0.05) * orbitBr;
      col[ix] = or + (dr - or) * blend;
      col[ix + 1] = og + (dg - og) * blend;
      col[ix + 2] = ob + (db - ob) * blend;
    }
    return tan;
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
    const rawSpeed = Math.hypot(this.cursorX - this._prevCursorX, this.cursorY - this._prevCursorY) / dt;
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
      const dl = Math.hypot(cdx, cdy, cdz);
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
      this._vPos.set(pos[ix], pos[ix + 1], pos[ix + 2]);
      this._vDir.set(cdx, cdy, cdz);
      this._quat.setFromUnitVectors(FORWARD, this._vDir);
      this._vScale.set(s, s, s);
      this._mat.compose(this._vPos, this._quat, this._vScale);
      this.swordsMesh.setMatrixAt(i, this._mat);

      const speed = Math.hypot(vel[ix], vel[ix + 1], vel[ix + 2]);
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
      this._cursorGlow.material.color.copy(this.accent).lerp(new THREE.Color(1, 1, 1), 0.15);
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

  focusSpeedSafe() {
    return Math.hypot(this.focusVelX, this.focusVelY);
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
    this.composer?.dispose?.();
    this.renderer.dispose();
  }

  _normalize3(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    v[0] /= l;
    v[1] /= l;
    v[2] /= l;
    return v;
  }
}
