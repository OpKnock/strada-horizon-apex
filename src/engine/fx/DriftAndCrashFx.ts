import * as THREE from 'three';

const SMOKE_CAP = 150;
const SPARK_CAP = 110;
const SKID_QUADS = 280; // 140 pairs RL + RR

interface ParticleSlot {
  active: boolean;
  age: number;
  life: number;
  px: number; py: number; pz: number;
  vx: number; vy: number; vz: number;
  size: number;
  grow: number;
  rot: number;
  alpha: number;
}

function makeSmokeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(240, 238, 234, 0.72)');
  g.addColorStop(0.45, 'rgba(215, 214, 212, 0.36)');
  g.addColorStop(0.8, 'rgba(180, 182, 186, 0.08)');
  g.addColorStop(1, 'rgba(180, 182, 186, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * Zero-GC Pooled GPU-Instanced Drift & Crash VFX System:
 *  - Soft volumetric tire smoke billowing from RL & RR contact patches (+ hood smoke on heavy crash)
 *  - Ballistic metallic sparks with gravity & asphalt bounce on scrapes/impacts
 *  - Persistent dark rubber skidmark ribbon decals using polygonOffset (zero z-fighting)
 */
export class DriftAndCrashFx {
  public readonly root = new THREE.Group();

  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly smokeGeo: THREE.PlaneGeometry;
  private readonly smokeMat: THREE.MeshBasicMaterial;
  private readonly smokeTex: THREE.CanvasTexture;
  private readonly smokePool: ParticleSlot[];
  private smokeHead = 0;

  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparkGeo: THREE.BoxGeometry;
  private readonly sparkMat: THREE.MeshBasicMaterial;
  private readonly sparkPool: ParticleSlot[];
  private sparkHead = 0;

  private readonly skidMesh: THREE.Mesh;
  private readonly skidGeo: THREE.BufferGeometry;
  private readonly skidMat: THREE.MeshBasicMaterial;
  private readonly skidPos: Float32Array;
  private readonly skidAlpha: Float32Array;
  private skidHead = 0;
  private hasPrevRL = false;
  private hasPrevRR = false;
  private prevRLx = 0; private prevRLy = 0; private prevRLz = 0;
  private prevRRx = 0; private prevRRy = 0; private prevRRz = 0;

  // Pre-allocated math scratch objects (Zero-GC!)
  private readonly _mat = new THREE.Matrix4();
  private readonly _pos = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _scale = new THREE.Vector3();
  private readonly _color = new THREE.Color();
  private readonly _euler = new THREE.Euler();

  private smokeAccum = 0;
  private hoodSmokeAccum = 0;

  constructor(scene: THREE.Scene, layer = 7) {
    this.root.name = 'Horizon · Drift & Crash VFX';
    scene.add(this.root);

    // 1. Volumetric Tire & Hood Smoke (InstancedMesh on OG contact-trails layer 7!)
    this.smokeTex = makeSmokeTexture();
    this.smokeGeo = new THREE.PlaneGeometry(1, 1);
    this.smokeMat = new THREE.MeshBasicMaterial({
      map: this.smokeTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.smokeMesh = new THREE.InstancedMesh(this.smokeGeo, this.smokeMat, SMOKE_CAP);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.layers.set(layer);
    this.smokeMesh.renderOrder = 14;
    // Pre-initialize instanceColor BEFORE first render so Three.js compiles USE_INSTANCING_COLOR!
    this._color.setRGB(0.92, 0.91, 0.89);
    for (let i = 0; i < SMOKE_CAP; i++) this.smokeMesh.setColorAt(i, this._color);
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    this.root.add(this.smokeMesh);

    this.smokePool = Array.from({ length: SMOKE_CAP }, () => ({
      active: false, age: 0, life: 1,
      px: 0, py: -999, pz: 0, vx: 0, vy: 0, vz: 0,
      size: 0.4, grow: 1.4, rot: 0, alpha: 0.6,
    }));

    // 2. Ballistic Metallic Sparks (InstancedMesh)
    this.sparkGeo = new THREE.BoxGeometry(0.032, 0.032, 0.28);
    this.sparkMat = new THREE.MeshBasicMaterial({
      color: '#ffcf6e',
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, SPARK_CAP);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.layers.set(layer);
    this.sparkMesh.renderOrder = 15;
    this.root.add(this.sparkMesh);

    this.sparkPool = Array.from({ length: SPARK_CAP }, () => ({
      active: false, age: 0, life: 0.4,
      px: 0, py: -999, pz: 0, vx: 0, vy: 0, vz: 0,
      size: 1, grow: 0, rot: 0, alpha: 1,
    }));

    // 3. Persistent Skidmark Ribbon Decals (Pre-allocated Ring Buffer)
    this.skidPos = new Float32Array(SKID_QUADS * 6 * 3);
    this.skidAlpha = new Float32Array(SKID_QUADS * 6 * 3);
    this.skidGeo = new THREE.BufferGeometry();
    this.skidGeo.setAttribute('position', new THREE.BufferAttribute(this.skidPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.skidGeo.setAttribute('color', new THREE.BufferAttribute(this.skidAlpha, 3).setUsage(THREE.DynamicDrawUsage));
    this.skidMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      vertexColors: true,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
      side: THREE.DoubleSide,
    });
    this.skidMesh = new THREE.Mesh(this.skidGeo, this.skidMat);
    this.skidMesh.frustumCulled = false;
    this.skidMesh.layers.set(layer);
    this.skidMesh.renderOrder = 2;
    this.root.add(this.skidMesh);

    this.clear();
  }

  public clear(): void {
    this._mat.makeScale(0, 0, 0);
    for (let i = 0; i < SMOKE_CAP; i++) {
      this.smokePool[i].active = false;
      this.smokeMesh.setMatrixAt(i, this._mat);
    }
    for (let i = 0; i < SPARK_CAP; i++) {
      this.sparkPool[i].active = false;
      this.sparkMesh.setMatrixAt(i, this._mat);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.skidPos.fill(-9999);
    this.skidAlpha.fill(0);
    (this.skidGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.skidGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.hasPrevRL = false;
    this.hasPrevRR = false;
  }

  public spawnSmoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grow: number, life: number, tint = 0.92): void {
    const p = this.smokePool[this.smokeHead];
    this.smokeHead = (this.smokeHead + 1) % SMOKE_CAP;
    p.active = true;
    p.age = 0;
    p.life = life;
    p.px = x; p.py = y; p.pz = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.size = size;
    p.grow = grow;
    p.rot = Math.random() * Math.PI * 2;
    p.alpha = tint;
    this._color.setRGB(tint, tint * 0.98, tint * 0.95);
    this.smokeMesh.setColorAt(this.smokeHead === 0 ? SMOKE_CAP - 1 : this.smokeHead - 1, this._color);
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
  }

  public spawnSparks(x: number, y: number, z: number, nx: number, nz: number, count: number, power = 1): void {
    for (let i = 0; i < count; i++) {
      const s = this.sparkPool[this.sparkHead];
      this.sparkHead = (this.sparkHead + 1) % SPARK_CAP;
      s.active = true;
      s.age = 0;
      s.life = 0.22 + Math.random() * 0.34;
      s.px = x;
      s.py = y + 0.15 + Math.random() * 0.2;
      s.pz = z;
      const spread = (Math.random() - 0.5) * 9.0 * power;
      s.vx = nx * (3.5 + Math.random() * 7.5) * power + spread;
      s.vy = 2.0 + Math.random() * 5.2 * power;
      s.vz = nz * (3.5 + Math.random() * 7.5) * power + spread;
      s.size = 0.65 + Math.random() * 0.8;
    }
  }

  private pushSkidQuad(
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    rx: number, rz: number,
    intensity: number,
  ): void {
    const hw = 0.145;
    const dx = rx * hw;
    const dz = rz * hw;
    const base = this.skidHead * 18;
    this.skidHead = (this.skidHead + 1) % SKID_QUADS;

    const p = this.skidPos;
    const c = this.skidAlpha;
    // Triangle 1 (+0.036m above tarmac crown with polygonOffset -> zero z-fighting)
    p[base] = x0 - dx; p[base + 1] = y0 + 0.036; p[base + 2] = z0 - dz;
    p[base + 3] = x0 + dx; p[base + 4] = y0 + 0.036; p[base + 5] = z0 + dz;
    p[base + 6] = x1 + dx; p[base + 7] = y1 + 0.036; p[base + 8] = z1 + dz;
    // Triangle 2
    p[base + 9] = x0 - dx; p[base + 10] = y0 + 0.036; p[base + 11] = z0 - dz;
    p[base + 12] = x1 + dx; p[base + 13] = y1 + 0.036; p[base + 14] = z1 + dz;
    p[base + 15] = x1 - dx; p[base + 16] = y1 + 0.036; p[base + 17] = z1 - dz;

    const shade = 0.04 + (1 - Math.min(1, intensity)) * 0.06;
    for (let i = 0; i < 18; i += 3) {
      c[base + i] = shade;
      c[base + i + 1] = shade;
      c[base + i + 2] = shade;
    }
    (this.skidGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.skidGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  public update(
    dt: number,
    camera: THREE.Camera,
    carX: number, carY: number, carZ: number,
    fx: number, fz: number, rx: number, rz: number,
    drifting: boolean,
    heavyBraking: boolean,
    slipIntensity: number,
    hoodDamaged: boolean,
  ): void {
    // 1. Rear tire world contact positions (RL & RR)
    const rlx = carX - fx * 1.32 - rx * 0.84;
    const rlz = carZ - fz * 1.32 - rz * 0.84;
    const rrx = carX - fx * 1.32 + rx * 0.84;
    const rrz = carZ - fz * 1.32 + rz * 0.84;

    if (drifting || heavyBraking) {
      const inten = Math.max(0.45, Math.min(1, slipIntensity));
      if (this.hasPrevRL && Math.hypot(rlx - this.prevRLx, rlz - this.prevRLz) < 4.5) {
        this.pushSkidQuad(this.prevRLx, this.prevRLy, this.prevRLz, rlx, carY, rlz, rx, rz, inten);
      }
      if (this.hasPrevRR && Math.hypot(rrx - this.prevRRx, rrz - this.prevRRz) < 4.5) {
        this.pushSkidQuad(this.prevRRx, this.prevRRy, this.prevRRz, rrx, carY, rrz, rx, rz, inten);
      }
      this.prevRLx = rlx; this.prevRLy = carY; this.prevRLz = rlz;
      this.prevRRx = rrx; this.prevRRy = carY; this.prevRRz = rrz;
      this.hasPrevRL = true;
      this.hasPrevRR = true;

      if (drifting) {
        this.smokeAccum += dt;
        const rate = Math.max(0.018, 0.055 - inten * 0.032);
        if (this.smokeAccum >= rate) {
          this.smokeAccum = 0;
          this.spawnSmoke(
            rlx + (Math.random() - 0.5) * 0.25, carY + 0.16, rlz + (Math.random() - 0.5) * 0.25,
            (Math.random() - 0.5) * 0.9, 0.65 + Math.random() * 0.55, (Math.random() - 0.5) * 0.9,
            0.48 + inten * 0.35, 1.8 + inten * 1.5, 0.85 + Math.random() * 0.55, 0.92,
          );
          this.spawnSmoke(
            rrx + (Math.random() - 0.5) * 0.25, carY + 0.16, rrz + (Math.random() - 0.5) * 0.25,
            (Math.random() - 0.5) * 0.9, 0.65 + Math.random() * 0.55, (Math.random() - 0.5) * 0.9,
            0.48 + inten * 0.35, 1.8 + inten * 1.5, 0.85 + Math.random() * 0.55, 0.92,
          );
        }
      }
    } else {
      this.hasPrevRL = false;
      this.hasPrevRR = false;
    }

    // Engine bay smoke puff after heavy crash
    if (hoodDamaged) {
      this.hoodSmokeAccum += dt;
      if (this.hoodSmokeAccum >= 0.09) {
        this.hoodSmokeAccum = 0;
        const hx = carX + fx * 1.35 + (Math.random() - 0.5) * 0.4;
        const hz = carZ + fz * 1.35 + (Math.random() - 0.5) * 0.4;
        this.spawnSmoke(hx, carY + 0.72, hz, (Math.random() - 0.5) * 0.4, 1.45 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4, 0.38, 1.5, 1.25, 0.42);
      }
    }

    // 2. Step & render smoke instances facing camera
    let smokeDirty = false;
    for (let i = 0; i < SMOKE_CAP; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      smokeDirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this._mat.makeScale(0, 0, 0);
        this.smokeMesh.setMatrixAt(i, this._mat);
        continue;
      }
      p.px += p.vx * dt;
      p.py += p.vy * dt;
      p.pz += p.vz * dt;
      p.vy += 0.25 * dt;
      p.rot += 0.45 * dt;
      const frac = p.age / p.life;
      const s = p.size + p.grow * frac;
      const fade = frac < 0.2 ? frac / 0.2 : Math.max(0, 1 - (frac - 0.2) / 0.8);
      this._pos.set(p.px, p.py, p.pz);
      this._quat.copy(camera.quaternion);
      this._scale.set(s * fade + 0.01, s * fade + 0.01, 1);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.smokeMesh.setMatrixAt(i, this._mat);
    }
    if (smokeDirty) this.smokeMesh.instanceMatrix.needsUpdate = true;

    // 3. Step & render metallic sparks (gravity + ground bounce)
    let sparkDirty = false;
    for (let i = 0; i < SPARK_CAP; i++) {
      const s = this.sparkPool[i];
      if (!s.active) continue;
      sparkDirty = true;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        this._mat.makeScale(0, 0, 0);
        this.sparkMesh.setMatrixAt(i, this._mat);
        continue;
      }
      s.vy -= 18.5 * dt;
      s.px += s.vx * dt;
      s.py += s.vy * dt;
      s.pz += s.vz * dt;
      if (s.py < carY + 0.05 && s.vy < 0) {
        s.py = carY + 0.05;
        s.vy = -s.vy * 0.42;
        s.vx *= 0.82;
        s.vz *= 0.82;
      }
      const fade = Math.max(0.05, 1 - s.age / s.life);
      this._pos.set(s.px, s.py, s.pz);
      this._euler.set(Math.atan2(s.vy, Math.hypot(s.vx, s.vz)), Math.atan2(s.vx, s.vz), 0);
      this._quat.setFromEuler(this._euler);
      this._scale.set(fade, fade, s.size * fade * 1.4);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.sparkMesh.setMatrixAt(i, this._mat);
    }
    if (sparkDirty) this.sparkMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.root.removeFromParent();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.smokeTex.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.skidGeo.dispose();
    this.skidMat.dispose();
  }
}
