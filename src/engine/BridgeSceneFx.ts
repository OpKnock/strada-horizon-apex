import * as THREE from 'three';
import type { CarStyleConfig } from './sliceTypes';
import { getRosterCar, type RosterCarId } from './vehicleRoster';

function drawPlateTexture(canvas: HTMLCanvasElement, text: string): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0e1116'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f2ede2'; ctx.fillRect(4, 4, w - 8, h - 8);
  const grad = ctx.createLinearGradient(4, 4, 4, h - 4);
  grad.addColorStop(0, '#991b1b'); grad.addColorStop(1, '#f59e0b');
  ctx.fillStyle = grad; ctx.fillRect(4, 4, 34, h - 8);
  ctx.fillStyle = '#fff8eb'; ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('HZ', 21, h * 0.52);
  ctx.fillStyle = '#141820'; ctx.fillRect(w - 22, 4, 18, h - 8);
  ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(w - 13, h * 0.5, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#101318'; ctx.font = '800 34px "JetBrains Mono", ui-monospace, monospace';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText((text || 'HZ 001 APX').toUpperCase().slice(0, 10), (w + 12) * 0.5, h * 0.54);
}

function drawCheckpointBannerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, 'rgba(245, 158, 11, 0.12)');
  grad.addColorStop(0.5, 'rgba(245, 158, 11, 0.72)');
  grad.addColorStop(1, 'rgba(245, 158, 11, 0.12)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = 'rgba(255, 240, 200, 0.9)'; ctx.lineWidth = 4; ctx.strokeRect(4, 4, 504, 88);
  ctx.fillStyle = '#fffbeb'; ctx.font = '800 40px "JetBrains Mono", ui-monospace, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('CHECKPOINT', 256, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Manages Horizon-exclusive 3D scene overlays attached to `og_strada`:
 * - Dynamic rear license plate (`HZ 001 APX`)
 * - Carbon GT aero variant kits (wing, splitter, diffuser, DRLs, wheel stance)
 * - Dual exhaust backfire flame cones & thermal glowing brake rotors
 * - Glowing Checkpoint Rush arch on layer 7
 * - Translucent Fresnel cyan `0-lite.car` Time-Trial ghost mesh on layer 7
 */
export class BridgeSceneFx {
  public carAttachGroup: THREE.Group | null = null;
  public cpArchGroup: THREE.Group | null = null;
  public ghostCarGroup: THREE.Group | null = null;
  public plateCanvas: HTMLCanvasElement | null = null;
  public plateTex: THREE.CanvasTexture | null = null;
  public flameMeshes: THREE.Mesh[] = [];
  public flameMats: THREE.MeshBasicMaterial[] = [];
  public rotorMeshes: THREE.Mesh[] = [];
  public rotorMats: THREE.MeshBasicMaterial[] = [];
  private sakuraMesh: THREE.InstancedMesh | null = null;
  private readonly sakuraCount = 180;
  private readonly sakuraOffsets = new Float32Array(180 * 4); // dx, dy, dz, phase
  private readonly _sakuraMat4 = new THREE.Matrix4();
  private readonly _sakuraPos = new THREE.Vector3();
  private readonly _sakuraQuat = new THREE.Quaternion();
  private readonly _sakuraEuler = new THREE.Euler();
  private readonly _sakuraScale = new THREE.Vector3(1, 1, 1);
  private sakuraTime = 0;
  private sandMesh: THREE.InstancedMesh | null = null;
  private readonly sandCount = 110;
  private readonly sandOffsets = new Float32Array(110 * 4);

  private carDisposables: Array<{ dispose: () => void }> = [];
  private sceneDisposables: Array<{ dispose: () => void }> = [];

  public detachCarAttachments(): void {
    this.carAttachGroup?.removeFromParent();
    this.carAttachGroup = null;
    for (const m of this.rotorMeshes) m.removeFromParent();
    this.rotorMeshes = [];
    this.rotorMats = [];
    this.flameMeshes = [];
    this.flameMats = [];
    this.plateCanvas = null;
    this.plateTex = null;
    for (const d of this.carDisposables) d.dispose();
    this.carDisposables.length = 0;
  }

  public updatePlateText(text: string): void {
    if (!this.plateCanvas || !this.plateTex) return;
    drawPlateTexture(this.plateCanvas, text);
    this.plateTex.needsUpdate = true;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public attachCarRebrandAndFx(ogRenderer: any, carId: RosterCarId, style: CarStyleConfig): void {
    const car = ogRenderer?.car;
    if (!car) return;
    this.detachCarAttachments();

    const spec = getRosterCar(carId);
    const data = car.data ?? {};
    const tailZ = typeof data.tail === 'number' && data.tail > 1.5 ? data.tail : 2.274;
    const noseZ = -tailZ + 0.12;
    const wheelR = typeof data.radius === 'number' ? data.radius : 0.352;
    const frontR = typeof data.frontRadius === 'number' ? data.frontRadius : wheelR;

    const grp = new THREE.Group();
    grp.name = `Horizon · CarKit · ${spec.id}`;
    car.shell?.add?.(grp);
    this.carAttachGroup = grp;

    // 1. Dynamic Rear License Plate flush on rear fascia
    const pCanvas = document.createElement('canvas');
    pCanvas.width = 320; pCanvas.height = 72;
    drawPlateTexture(pCanvas, style.plateText);
    const pTex = new THREE.CanvasTexture(pCanvas);
    pTex.colorSpace = THREE.SRGBColorSpace;
    pTex.anisotropy = 4;
    pTex.needsUpdate = true;
    this.plateCanvas = pCanvas;
    this.plateTex = pTex;

    const plateGeo = new THREE.BoxGeometry(0.52, 0.118, 0.018);
    const plateFaceMat = new THREE.MeshBasicMaterial({ map: pTex });
    const plateEdgeMat = new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.5, metalness: 0.6 });
    const plateMesh = new THREE.Mesh(plateGeo, [plateEdgeMat, plateEdgeMat, plateEdgeMat, plateEdgeMat, plateFaceMat, plateEdgeMat]);
    plateMesh.position.set(0, 0.565, tailZ - 0.012);
    plateMesh.rotation.x = -0.06;
    plateMesh.layers.set(2);
    grp.add(plateMesh);
    this.carDisposables.push(plateGeo, plateFaceMat, plateEdgeMat, pTex);

    // 2. Dual Exhaust Backfire Flame Cones
    const flameGeo = new THREE.ConeGeometry(0.068, 0.44, 8, 1, true);
    flameGeo.rotateX(Math.PI * 0.5);
    flameGeo.translate(0, 0, 0.22);
    for (const sx of [-0.52, 0.52]) {
      const fMat = new THREE.MeshBasicMaterial({
        color: '#ff8a2a', transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      const flame = new THREE.Mesh(flameGeo, fMat);
      flame.position.set(sx, 0.275, tailZ - 0.04);
      flame.layers.set(2);
      flame.visible = false;
      grp.add(flame);
      this.flameMeshes.push(flame);
      this.flameMats.push(fMat);
      this.carDisposables.push(fMat);
    }
    this.carDisposables.push(flameGeo);

    // 3. Distinct Carbon Aero Hardware for Secondary Variants
    if (spec.isAeroVariant) {
      const ap = spec.aeroProfile;
      const carbonMat = new THREE.MeshStandardMaterial({ color: '#17191e', roughness: 0.34, metalness: 0.55 });
      const drlMat = new THREE.MeshBasicMaterial({ color: ap.drlTintHex, transparent: true, opacity: 0.92 });

      const bladeGeo = new THREE.BoxGeometry(ap.wingWidth, 0.04, 0.28);
      const blade = new THREE.Mesh(bladeGeo, carbonMat);
      blade.position.set(0, 0.88 + ap.wingHeight, tailZ - 0.28);
      blade.rotation.x = 0.08;
      blade.layers.set(2);
      grp.add(blade);

      const postGeo = new THREE.BoxGeometry(0.032, ap.wingHeight + 0.08, 0.14);
      for (const sx of [-0.36, 0.36]) {
        const post = new THREE.Mesh(postGeo, carbonMat);
        post.position.set(sx, 0.85 + ap.wingHeight * 0.45, tailZ - 0.32);
        post.rotation.x = -0.18;
        post.layers.set(2);
        grp.add(post);
      }

      const endGeo = new THREE.BoxGeometry(0.022, 0.22, 0.36);
      for (const sx of [-ap.wingWidth * 0.5, ap.wingWidth * 0.5]) {
        const ep = new THREE.Mesh(endGeo, carbonMat);
        ep.position.set(sx, 0.86 + ap.wingHeight, tailZ - 0.28);
        ep.layers.set(2);
        grp.add(ep);
      }

      const splitGeo = new THREE.BoxGeometry(1.92, 0.035, ap.splitterDepth);
      const splitter = new THREE.Mesh(splitGeo, carbonMat);
      splitter.position.set(0, 0.18, noseZ - ap.splitterDepth * 0.25);
      splitter.layers.set(2);
      grp.add(splitter);

      const finGeo = new THREE.BoxGeometry(0.025, 0.16, 0.26);
      const count = ap.diffuserFins;
      for (let i = 0; i < count; i++) {
        const fx = ((i / Math.max(1, count - 1)) - 0.5) * 1.15;
        const fin = new THREE.Mesh(finGeo, carbonMat);
        fin.position.set(fx, 0.22, tailZ - 0.08);
        fin.layers.set(2);
        grp.add(fin);
      }

      const drlGeo = new THREE.BoxGeometry(0.32, 0.026, 0.03);
      for (const sx of [-0.62, 0.62]) {
        const drl = new THREE.Mesh(drlGeo, drlMat);
        drl.position.set(sx, 0.58, noseZ + 0.04);
        drl.layers.set(2);
        grp.add(drl);
      }
      this.carDisposables.push(carbonMat, drlMat, bladeGeo, postGeo, endGeo, splitGeo, finGeo, drlGeo);
    }

    // Apply unique stance directly on mounted car
    const rimList = car.rims ?? [];
    const baseOffset = typeof data.offset === 'number' ? data.offset : 0.84;
    for (let i = 0; i < rimList.length; i++) {
      const sgn = i % 2 === 0 ? -1 : 1;
      rimList[i].position.x = sgn * baseOffset * spec.aeroProfile.trackStance;
    }

    // 4. Thermal Glowing Brake Rotor Rings
    const rotorGeo = new THREE.RingGeometry(0.105, 0.195, 18);
    rotorGeo.rotateY(Math.PI * 0.5);
    for (let i = 0; i < Math.min(4, rimList.length); i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: '#ff4510', transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      const disc = new THREE.Mesh(rotorGeo, rMat);
      disc.position.set(i % 2 === 1 ? -0.055 : 0.055, 0, 0);
      disc.scale.setScalar((i >= 2 ? frontR : wheelR) / 0.352);
      disc.layers.set(2);
      disc.visible = false;
      rimList[i].add?.(disc);
      this.rotorMeshes.push(disc);
      this.rotorMats.push(rMat);
      this.carDisposables.push(rMat);
    }
    this.carDisposables.push(rotorGeo);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public attachSceneOverlays(ogRenderer: any): void {
    const scene = ogRenderer?.scene;
    if (!scene) return;

    if (!this.cpArchGroup) {
      const grp = new THREE.Group();
      grp.name = 'Horizon · Checkpoint Arch';
      const tex = drawCheckpointBannerTexture();
      const beamGeo = new THREE.CylinderGeometry(0.28, 0.65, 42, 10, 1, true);
      const beamMat = new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const pL = new THREE.Mesh(beamGeo, beamMat); pL.position.set(-5.4, 21, 0); pL.layers.set(7);
      const pR = new THREE.Mesh(beamGeo, beamMat); pR.position.set(5.4, 21, 0); pR.layers.set(7);
      const barGeo = new THREE.BoxGeometry(11.4, 1.35, 0.22);
      const barMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const banner = new THREE.Mesh(barGeo, barMat); banner.position.set(0, 6.2, 0); banner.layers.set(7);
      const trimGeo = new THREE.BoxGeometry(11.8, 0.14, 0.26);
      const trimMat = new THREE.MeshBasicMaterial({ color: '#fff4d4', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
      const trimTop = new THREE.Mesh(trimGeo, trimMat); trimTop.position.set(0, 6.95, 0); trimTop.layers.set(7);
      grp.add(pL, pR, banner, trimTop);
      scene.add(grp);
      this.cpArchGroup = grp;
      this.sceneDisposables.push(beamGeo, beamMat, barGeo, barMat, trimGeo, trimMat, tex);
    }

    if (!this.ghostCarGroup && ogRenderer?.trafficData?.[0]?.body) {
      const liteData = ogRenderer.trafficData[0];
      const ghostMat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color('#38bdf8') } },
        vertexShader: `
          varying vec3 vN, vV;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: `
          uniform vec3 uColor;
          varying vec3 vN, vV;
          void main() {
            float fres = pow(1.0 - max(0.0, abs(dot(normalize(vN), normalize(vV)))), 2.2);
            float alpha = 0.14 + fres * 0.56;
            gl_FragColor = vec4(uColor * (0.9 + fres * 1.1), alpha);
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const g = new THREE.Group();
      g.name = 'Horizon · TimeTrial Ghost Car';
      const body = new THREE.Mesh(liteData.body, ghostMat);
      body.layers.set(7);
      g.add(body);
      for (const z of [liteData.rear, liteData.front]) {
        for (const sx of [-1, 1]) {
          const r = z > 0 ? liteData.radius : liteData.frontRadius;
          const wMesh = new THREE.Mesh(liteData.wheel, ghostMat);
          wMesh.position.set(sx * liteData.offset, r, z);
          wMesh.scale.set(sx, r / liteData.radius, sx * r / liteData.radius);
          wMesh.layers.set(7);
          g.add(wMesh);
        }
      }
      g.visible = false;
      scene.add(g);
      this.ghostCarGroup = g;
      this.sceneDisposables.push(ghostMat);
    }

    // Pooled 180-petal falling pink Sakura emitter (Japan biome only, layer 7, Zero-GC!)
    if (!this.sakuraMesh) {
      const pGeo = new THREE.PlaneGeometry(0.11, 0.065);
      const pMat = new THREE.MeshBasicMaterial({
        color: '#ffb7cc', transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false,
      });
      const mesh = new THREE.InstancedMesh(pGeo, pMat, this.sakuraCount);
      mesh.name = 'Horizon · Sakura Petals';
      mesh.layers.set(7);
      mesh.frustumCulled = false;
      mesh.visible = false;
      const tmpC = new THREE.Color();
      for (let i = 0; i < this.sakuraCount; i++) {
        this.sakuraOffsets[i * 4 + 0] = (Math.random() - 0.5) * 32;
        this.sakuraOffsets[i * 4 + 1] = Math.random() * 14;
        this.sakuraOffsets[i * 4 + 2] = (Math.random() - 0.5) * 36;
        this.sakuraOffsets[i * 4 + 3] = Math.random() * Math.PI * 2;
        tmpC.setHex(i % 3 === 0 ? 0xffdbe6 : i % 3 === 1 ? 0xf7b2c4 : 0xf28ca8);
        mesh.setColorAt(i, tmpC);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
      this.sakuraMesh = mesh;
      this.sceneDisposables.push(pGeo, pMat);
    }

    // Pooled blowing golden desert sand-wisp shoulder particles (Middle East biome only, layer 7!)
    if (!this.sandMesh) {
      const sGeo = new THREE.PlaneGeometry(0.95, 0.22);
      const sMat = new THREE.MeshBasicMaterial({
        color: '#e5b878', transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false,
      });
      const sm = new THREE.InstancedMesh(sGeo, sMat, this.sandCount);
      sm.name = 'Horizon · Desert Sand Wisps';
      sm.layers.set(7);
      sm.frustumCulled = false;
      sm.visible = false;
      for (let i = 0; i < this.sandCount; i++) {
        this.sandOffsets[i * 4 + 0] = (Math.random() - 0.5) * 44;
        this.sandOffsets[i * 4 + 1] = 0.15 + Math.random() * 1.45;
        this.sandOffsets[i * 4 + 2] = (Math.random() - 0.5) * 48;
        this.sandOffsets[i * 4 + 3] = Math.random() * Math.PI * 2;
      }
      scene.add(sm);
      this.sandMesh = sm;
      this.sceneDisposables.push(sGeo, sMat);
    }
  }

  public updateSandWisps(dt: number, active: boolean, cx: number, cy: number, cz: number): void {
    const mesh = this.sandMesh;
    if (!mesh) return;
    mesh.visible = active;
    if (!active) return;
    this.sakuraTime += dt * 0.5;
    const t = this.sakuraTime;
    for (let i = 0; i < this.sandCount; i++) {
      const o = i * 4;
      const ph = this.sandOffsets[o + 3];
      const x = cx + (((this.sandOffsets[o + 0] + t * (9.5 + (i % 4) * 2.1)) % 44 + 44) % 44 - 22);
      const y = cy + this.sandOffsets[o + 1] + Math.sin(t * 2.3 + ph) * 0.22;
      const z = cz + this.sandOffsets[o + 2] + Math.cos(t * 1.4 + ph) * 1.6;
      this._sakuraPos.set(x, y, z);
      this._sakuraEuler.set(0.15, ph * 0.25, 0);
      this._sakuraQuat.setFromEuler(this._sakuraEuler);
      this._sakuraScale.set(1.2 + (i % 3) * 0.5, 0.7 + (i % 2) * 0.4, 1);
      this._sakuraMat4.compose(this._sakuraPos, this._sakuraQuat, this._sakuraScale);
      mesh.setMatrixAt(i, this._sakuraMat4);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this._sakuraScale.set(1, 1, 1);
  }

  public updateSakura(dt: number, active: boolean, cx: number, cy: number, cz: number): void {
    const mesh = this.sakuraMesh;
    if (!mesh) return;
    mesh.visible = active;
    if (!active) return;
    this.sakuraTime += dt;
    const t = this.sakuraTime;
    for (let i = 0; i < this.sakuraCount; i++) {
      const o = i * 4;
      const ph = this.sakuraOffsets[o + 3];
      const y = ((this.sakuraOffsets[o + 1] - t * (1.2 + (i % 5) * 0.22)) % 14 + 14) % 14;
      const x = cx + this.sakuraOffsets[o + 0] + Math.sin(t * 1.4 + ph) * 1.6;
      const z = cz + this.sakuraOffsets[o + 2] + Math.cos(t * 1.1 + ph) * 1.4;
      this._sakuraPos.set(x, cy + y, z);
      this._sakuraEuler.set(t * 2.1 + ph, t * 1.6 + ph * 0.5, t * 1.2);
      this._sakuraQuat.setFromEuler(this._sakuraEuler);
      this._sakuraMat4.compose(this._sakuraPos, this._sakuraQuat, this._sakuraScale);
      mesh.setMatrixAt(i, this._sakuraMat4);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.detachCarAttachments();
    this.cpArchGroup?.removeFromParent();
    this.cpArchGroup = null;
    this.ghostCarGroup?.removeFromParent();
    this.ghostCarGroup = null;
    this.sakuraMesh?.removeFromParent();
    this.sakuraMesh = null;
    this.sandMesh?.removeFromParent();
    this.sandMesh = null;
    for (const d of this.sceneDisposables) d.dispose();
    this.sceneDisposables.length = 0;
  }
}
