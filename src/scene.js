import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const SWORD_COUNT = 600;
const STAR_COUNT = 900;
const MOTE_COUNT = 110;
const TAU = Math.PI * 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const FORWARD = new THREE.Vector3(0, 0, 1);

export const MODE_SETTINGS = {
  idle: { k: 11, zeta: 0.82, scale: 0.92, trailBase: 0.16, trailSpeed: 0.0, trailMax: 0.32 },
  fly: { k: 30, zeta: 0.78, scale: 1.06, trailBase: 0.5, trailSpeed: 0.16, trailMax: 3.4 },
  formation: { k: 13, zeta: 0.78, scale: 1.0, trailBase: 0.24, trailSpeed: 0.02, trailMax: 0.8 },
  scatter: { k: 6.5, zeta: 0.64, scale: 0.88, trailBase: 0.34, trailSpeed: 0.05, trailMax: 1.2 },
};

const PALETTE = {
  jade: [0.07, 0.86, 0.58],
  ice: [0.1, 0.56, 1.0],
  gold: [1.0, 0.68, 0.2],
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
  g.addColorStop(0.25, 'rgba(255,255,255,0.7)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBladeGeometry() {
  const tipZ = 0.96;
  const tailZ = -0.78;
  const midZ = 0.1;
  const r = 0.085;
  const mids = [
    [r, 0, midZ],
    [0, r, midZ],
    [-r, 0, midZ],
    [0, -r, midZ],
  ];
  const positions = [];
  const colors = [];
  const push = (p, c) => {
    positions.push(p[0], p[1], p[2]);
    colors.push(c[0], c[1], c[2]);
  };
  const tip = [0, 0, tipZ];
  const tail = [0, 0, tailZ];
  const tipCol = [1.2, 1.2, 1.2];
  const tailCol = [0.14, 0.14, 0.14];
  const midCol = [0.72, 0.72, 0.72];
  for (let i = 0; i < 4; i++) {
    const a = mids[i];
    const b = mids[(i + 1) % 4];
    push(tip, tipCol);
    push(a, midCol);
    push(b, midCol);
    push(tail, tailCol);
    push(b, midCol);
    push(a, midCol);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  return geo;
}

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
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x02050a);

    this.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 220);
    this.camera.position.set(0, 0.3, 21);

    this._glowTex = createGlowTexture();
    this._buildBackdrop();
    this._buildSwords();

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.75, 0.46, 0.68);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.targetPos = new Float32Array(this.count * 3);
    this.targetDir = new Float32Array(this.count * 3);
    this.targetCol = new Float32Array(this.count * 3);

    this.pointerX = 0;
    this.pointerY = 0;
    this.pointerActive = 0;
    this.camX = 0;
    this.camY = 0;
    this.flyCenter = [0, 0, 0];
    this.flyVel = [0, 0, 0];
    this.flyAxis = [0.6, 0.2, -0.75];
    this._normalize3(this.flyAxis);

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

    this.update(1 / 60, 0, { x: 0, y: 0, active: false });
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

    for (let i = 0; i < n; i++) {
      this.phase[i] = rand() * TAU;
      this.randA[i] = rand();
      this.randB[i] = rand();
      this.randC[i] = rand();
      this.baseScale[i] = 0.78 + 0.55 * this.randB[i];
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
      this.scatterRadius[i] = 4.2 + 7.4 * Math.pow(this.randB[i], 0.85);
      this.scatterOmega[i] = 0.07 + 0.16 * this.randC[i];

      this.flyS[i] = (i + 0.5) / n;
      this.flyPhase[i] = theta;
      this.flyRadius[i] = 0.55 + 0.62 * Math.sqrt(rand());
    }

    const ringCounts = [
      Math.round(n * 0.4),
      Math.round(n * 0.33),
      0,
    ];
    ringCounts[2] = n - ringCounts[0] - ringCounts[1];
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

    const starPositions = new Float32Array(STAR_COUNT * 3);
    const starColors = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const ix = i * 3;
      starPositions[ix] = (rand() * 2 - 1) * 75;
      starPositions[ix + 1] = (rand() * 2 - 1) * 48;
      starPositions[ix + 2] = -92 + rand() * 84;
      const b = 0.3 + rand() * 0.85;
      const warm = rand() < 0.18;
      starColors[ix] = b * (warm ? 1.0 : 0.7);
      starColors[ix + 1] = b * 0.92;
      starColors[ix + 2] = b * (warm ? 0.75 : 1.0);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.135,
      map: this._glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.stars = new THREE.Points(starGeo, starMat);
    this.scene.add(this.stars);

    const motePositions = new Float32Array(MOTE_COUNT * 3);
    const moteColors = new Float32Array(MOTE_COUNT * 3);
    for (let i = 0; i < MOTE_COUNT; i++) {
      const ix = i * 3;
      motePositions[ix] = (rand() * 2 - 1) * 18;
      motePositions[ix + 1] = (rand() * 2 - 1) * 10;
      motePositions[ix + 2] = -10 + rand() * 20;
      const warm = rand() < 0.2;
      const b = 0.25 + rand() * 0.45;
      moteColors[ix] = b * (warm ? 1.15 : 0.55);
      moteColors[ix + 1] = b * 0.95;
      moteColors[ix + 2] = b * (warm ? 0.55 : 0.85);
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    moteGeo.setAttribute('color', new THREE.BufferAttribute(moteColors, 3));
    const moteMat = new THREE.PointsMaterial({
      size: 0.22,
      map: this._glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.motes = new THREE.Points(moteGeo, moteMat);
    this.scene.add(this.motes);
  }

  _buildSwords() {
    const geo = createBladeGeometry();
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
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

  resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const pr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
  }

  setMode(mode) {
    if (!MODE_SETTINGS[mode] || mode === this.mode) return false;
    const prev = this.mode;
    this.mode = mode;
    if (prev === 'fly') {
      this.flyVel[0] = 0;
      this.flyVel[1] = 0;
      this.flyVel[2] = 0;
    }
    if (mode === 'scatter' && prev !== 'scatter') {
      const n = this.count;
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const kick = 1.6 + 1.4 * this.randC[i];
        this.vel[ix] += this.scatterDir[ix] * kick;
        this.vel[ix + 1] += this.scatterDir[ix + 1] * kick;
        this.vel[ix + 2] += this.scatterDir[ix + 2] * kick;
      }
    }
    return true;
  }

  _pointerColor(mode, i, out) {
    const mix = this.randB[i];
    const v = 0.84 + 0.34 * this.randC[i];
    let a;
    let b;
    let t;
    if (mode === 'idle') {
      a = PALETTE.jade;
      b = PALETTE.ice;
      t = 0.08 + 0.3 * mix;
    } else if (mode === 'fly') {
      a = PALETTE.jade;
      b = PALETTE.ice;
      t = 0.4 + 0.55 * mix;
    } else if (mode === 'formation') {
      if (this.gold[i]) {
        a = PALETTE.gold;
        b = PALETTE.gold;
        t = 0;
      } else {
        a = PALETTE.jade;
        b = PALETTE.ice;
        t = 0.05 + 0.25 * mix;
      }
    } else {
      a = PALETTE.jade;
      b = PALETTE.ice;
      t = 0.2 + 0.55 * mix;
      if (this.gold[i]) {
        a = PALETTE.gold;
        t = 0.25;
      }
    }
    const br = v * (mode === 'fly' ? 1.08 : 1);
    out[0] = (a[0] + (b[0] - a[0]) * t) * br;
    out[1] = (a[1] + (b[1] - a[1]) * t) * br;
    out[2] = (a[2] + (b[2] - a[2]) * t) * br;
  }

  _fillTargets(time, hx, hy, pActive, dt) {
    const n = this.count;
    const tmpCol = [0, 0, 0];

    if (this.mode === 'idle') {
      const yaw = time * 0.16 + hx * 0.5;
      const pitch = Math.sin(time * 0.25) * 0.18 + hy * 0.32;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const dx = this.sphereDir[ix];
        const dy = this.sphereDir[ix + 1];
        const dz = this.sphereDir[ix + 2];
        const x1 = dx * cy + dz * sy;
        const z1 = -dx * sy + dz * cy;
        const y2 = dy * cp - z1 * sp;
        const z2 = dy * sp + z1 * cp;
        const radius = 6.9 * (0.92 + 0.16 * this.randA[i]) * (1 + 0.035 * Math.sin(time * 0.9 + this.phase[i]));
        this.targetPos[ix] = x1 * radius;
        this.targetPos[ix + 1] = y2 * radius;
        this.targetPos[ix + 2] = z2 * radius;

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
        const rx = 0.12 * dx;
        const ry = 0.12 * dy;
        const rz = 0.12 * dz;
        const dl = Math.hypot(tangX + rx, ty + ry, tangZ + rz) || 1;
        this.targetDir[ix] = (tangX + rx) / dl;
        this.targetDir[ix + 1] = (ty + ry) / dl;
        this.targetDir[ix + 2] = (tangZ + rz) / dl;

        this._pointerColor('idle', i, tmpCol);
        this.targetCol[ix] = tmpCol[0];
        this.targetCol[ix + 1] = tmpCol[1];
        this.targetCol[ix + 2] = tmpCol[2];
      }
      return;
    }

    if (this.mode === 'fly') {
      const desiredX = this.pointerX * 9.2 * pActive;
      const desiredY = this.pointerY * 5.0 * pActive;
      const follow = 1 - Math.exp(-6.5 * dt);
      const nx = this.flyCenter[0] + (desiredX - this.flyCenter[0]) * follow;
      const ny = this.flyCenter[1] + (desiredY - this.flyCenter[1]) * follow;
      const vx = (nx - this.flyCenter[0]) / dt;
      const vy = (ny - this.flyCenter[1]) / dt;
      this.flyCenter[0] = nx;
      this.flyCenter[1] = ny;
      this.flyCenter[2] = 0;
      const velEase = 1 - Math.exp(-9 * dt);
      this.flyVel[0] += (vx - this.flyVel[0]) * velEase;
      this.flyVel[1] += (vy - this.flyVel[1]) * velEase;
      this.flyVel[2] += (0 - this.flyVel[2]) * velEase;
      const speed = Math.hypot(this.flyVel[0], this.flyVel[1], this.flyVel[2]);

      let axisBaseX = Math.cos(time * 0.45) * 0.68;
      let axisBaseY = Math.sin(time * 0.33) * 0.36;
      let axisBaseZ = -0.62;
      const bl = Math.hypot(axisBaseX, axisBaseY, axisBaseZ) || 1;
      axisBaseX /= bl;
      axisBaseY /= bl;
      axisBaseZ /= bl;

      const w = clamp(speed / 7, 0, 0.82);
      const inv = 1 / (speed || 1);
      const tx = axisBaseX * (1 - w) + this.flyVel[0] * inv * w;
      const ty = axisBaseY * (1 - w) + this.flyVel[1] * inv * w;
      const tz = axisBaseZ * (1 - w) + this.flyVel[2] * inv * w;
      const tl = Math.hypot(tx, ty, tz) || 1;
      const aa = 1 - Math.exp(-4.5 * dt);
      let axx = this.flyAxis[0] + (tx / tl - this.flyAxis[0]) * aa;
      let axy = this.flyAxis[1] + (ty / tl - this.flyAxis[1]) * aa;
      let axz = this.flyAxis[2] + (tz / tl - this.flyAxis[2]) * aa;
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
      const cx = this.flyCenter[0];
      const cyy = this.flyCenter[1];
      const cz = this.flyCenter[2];

      for (let i = 0; i < n; i++) {
        const ix = i * 3;
        const s = this.flyS[i];
        const along = (0.28 - s) * 12.2;
        const shape = Math.sin(Math.PI * s);
        const radial = (0.42 + 2.65 * shape) * this.flyRadius[i] + 0.12 * shape * Math.sin(time * 2.2 + this.phase[i]);
        const ang = this.flyPhase[i] + s * 7.2 + time * spin;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const ox = (ux * ca + px2 * sa) * radial;
        const oy = (uy * ca + py2 * sa) * radial;
        const oz = (uz * ca + pz2 * sa) * radial;
        this.targetPos[ix] = cx + ax * along + ox;
        this.targetPos[ix + 1] = cyy + ay * along + oy;
        this.targetPos[ix + 2] = cz + az * along + oz;

        const swirl = 0.42 * (0.5 + 0.5 * shape);
        let tx = ax - (ux * sa - px2 * ca) * swirl - (ox / (radial || 1)) * 0.08;
        let ty = ay - (uy * sa - py2 * ca) * swirl - (oy / (radial || 1)) * 0.08;
        let tz = az - (uz * sa - pz2 * ca) * swirl - (oz / (radial || 1)) * 0.08;
        const tl = Math.hypot(tx, ty, tz) || 1;
        this.targetDir[ix] = tx / tl;
        this.targetDir[ix + 1] = ty / tl;
        this.targetDir[ix + 2] = tz / tl;

        this._pointerColor('fly', i, tmpCol);
        this.targetCol[ix] = tmpCol[0];
        this.targetCol[ix + 1] = tmpCol[1];
        this.targetCol[ix + 2] = tmpCol[2];
      }
      return;
    }

    if (this.mode === 'formation') {
      const eye = [
        [0.26 * Math.sin(time * 0.32 + 0.5 * hy), time * 0.24 + hx * 0.85, 0.35 * Math.sin(time * 0.27)],
        [1.02 + 0.32 * Math.sin(time * 0.36 + hy * 0.5), -time * 0.19 - hx * 0.6, 0.5 + 0.22 * Math.sin(time * 0.23 + 1)],
        [-0.85 + 0.28 * Math.sin(time * 0.29 + 1.7), 1.3 + time * 0.16 + hx * 0.7, 0.55 + 0.2 * Math.sin(time * 0.21 + hy * 0.4 + 2.2)],
      ];
      const mats = this._ringMats;
      for (let r = 0; r < 3; r++) {
        this._euler.set(eye[r][0], eye[r][1], eye[r][2], 'XYZ');
        this._mat.makeRotationFromEuler(this._euler);
        mats[r].set(this._mat.elements);
      }
      const radii = [7.1, 5.9, 6.5];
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
        this.targetPos[ix] = e[0] * lx + e[4] * ly;
        this.targetPos[ix + 1] = e[1] * lx + e[5] * ly + centerY;
        this.targetPos[ix + 2] = e[2] * lx + e[6] * ly;

        const tlx = (-sa * 0.86 + ca * 0.24) * radius;
        const tly = (ca * 0.86 + sa * 0.24) * radius;
        let dx = e[0] * tlx + e[4] * tly;
        let dy = e[1] * tlx + e[5] * tly;
        let dz = e[2] * tlx + e[6] * tly;
        const dl = Math.hypot(dx, dy, dz) || 1;
        this.targetDir[ix] = dx / dl;
        this.targetDir[ix + 1] = dy / dl;
        this.targetDir[ix + 2] = dz / dl;

        this._pointerColor('formation', i, tmpCol);
        this.targetCol[ix] = tmpCol[0] * pulse;
        this.targetCol[ix + 1] = tmpCol[1] * pulse;
        this.targetCol[ix + 2] = tmpCol[2] * pulse;
      }
      return;
    }

    // scatter
    const yaw = time * 0.16 + hx * 0.55;
    const centerX = hx * 3.2;
    const centerY = hy * 1.8;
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
      const ly = this.scatterY[i] + 0.07 * Math.sin(time * 0.7 + this.phase[i]);
      this.targetPos[ix] = centerX + lx * radius;
      this.targetPos[ix + 1] = centerY + ly * radius;
      this.targetPos[ix + 2] = lz * radius;

      let dx = lx * 0.75 - lz * 0.5;
      let dy = ly * 0.55 + 0.18 * Math.sin(time * 0.8 + this.phase[i]);
      let dz = lz * 0.75 + lx * 0.5;
      const dl = Math.hypot(dx, dy, dz) || 1;
      this.targetDir[ix] = dx / dl;
      this.targetDir[ix + 1] = dy / dl;
      this.targetDir[ix + 2] = dz / dl;

      this._pointerColor('scatter', i, tmpCol);
      this.targetCol[ix] = tmpCol[0] * pulse;
      this.targetCol[ix + 1] = tmpCol[1] * pulse;
      this.targetCol[ix + 2] = tmpCol[2] * pulse;
    }
  }

  update(dt, timeSeconds, pointer) {
    dt = clamp(dt, 0.0005, 0.05);
    const t = timeSeconds;
    const pointerX = pointer?.x ?? 0;
    const pointerY = pointer?.y ?? 0;
    const pointerActive = pointer?.active ? 1 : 0;

    const pointerEase = 1 - Math.exp(-7 * dt);
    this.pointerX += (pointerX - this.pointerX) * pointerEase;
    this.pointerY += (pointerY - this.pointerY) * pointerEase;
    this.pointerActive += (pointerActive - this.pointerActive) * (1 - Math.exp(-4 * dt));
    const hx = this.pointerX * this.pointerActive;
    const hy = this.pointerY * this.pointerActive;

    const settings = MODE_SETTINGS[this.mode];
    const targetK = settings.k;
    const targetC = 2 * settings.zeta * Math.sqrt(targetK);
    const modeEase = 1 - Math.exp(-2.5 * dt);
    this.curK += (targetK - this.curK) * modeEase;
    this.curC += (targetC - this.curC) * modeEase;
    this.curScale += (settings.scale - this.curScale) * (1 - Math.exp(-4 * dt));

    this._fillTargets(t, hx, hy, this.pointerActive, dt);

    const n = this.count;
    const k = this.curK;
    const c = this.curC;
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
      const ax = (tPos[ix] - pos[ix]) * k - vel[ix] * c;
      const ay = (tPos[ix + 1] - pos[ix + 1]) * k - vel[ix + 1] * c;
      const az = (tPos[ix + 2] - pos[ix + 2]) * k - vel[ix + 2] * c;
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
      const tb = 0.28;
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

    const camEase = 1 - Math.exp(-3 * dt);
    const idleSwayX = Math.sin(t * 0.12) * 0.35 * (1 - this.pointerActive);
    const idleSwayY = Math.sin(t * 0.17) * 0.25;
    this.camX += (this.pointerX * this.pointerActive * 1.15 + idleSwayX - this.camX) * camEase;
    this.camY += (this.pointerY * this.pointerActive * 0.65 + idleSwayY - this.camY) * camEase;
    this.camera.position.set(this.camX, 0.3 + this.camY, 21);
    this.camera.lookAt(0, 0, 0);

    this.stars.rotation.y = t * 0.006;
    this.motes.rotation.y = t * 0.02;
    this.motes.position.y = Math.sin(t * 0.25) * 0.35;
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
