import * as THREE from 'three';
import type { SlicePhysics } from '../slicePhysics';

export type ObstacleKind = 'roadworks' | 'rockfall' | 'stalledCar' | 'chicane' | 'patch' | 'convoy';

interface ActiveHazard {
  chunkIdx: number;
  kind: ObstacleKind;
  d: number;
  side: -1 | 1;
  offset: number;
  halfLen: number;
  halfWidth: number;
  label: string;
  dodged: boolean;
  hit: boolean;
}

const CHUNK_LEN = 80;
const MAX_BLOCKS = 64;
const MAX_CONES = 80;
const MAX_BEACONS = 48;
const MAX_PATCHES = 24;

function hash2(a: number, b: number): number {
  let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13) ^ b, 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Dynamic Per-Loop Road Obstacle Director (`ObstacleDirector.ts`).
 * Deterministically spawns passable roadworks, rockfalls, stalled vehicles, chicanes,
 * puddle/sand patches, and slow convoy packs using `(mapId, loopIndex, chunkIndex)`.
 * Uses only 4 pooled InstancedMesh draws on layer 7 (Zero-GC ticks, < 4 draw calls!).
 */
export class ObstacleDirector {
  public readonly group = new THREE.Group();
  private readonly blockMesh: THREE.InstancedMesh;
  private readonly coneMesh: THREE.InstancedMesh;
  private readonly beaconMesh: THREE.InstancedMesh;
  private readonly patchMesh: THREE.InstancedMesh;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private readonly hazards: ActiveHazard[] = [];
  private lastCenterChunk = -99999;
  private lastMapId = '';
  private lastLoop = -1;
  private blinkTime = 0;

  private readonly _mat = new THREE.Matrix4();
  private readonly _pos = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _euler = new THREE.Euler();
  private readonly _scale = new THREE.Vector3();
  private readonly _color = new THREE.Color();
  private readonly _tmpRoad = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.group.name = 'Horizon · ObstacleDirector';

    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    const bMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62, metalness: 0.25 });
    this.blockMesh = new THREE.InstancedMesh(bGeo, bMat, MAX_BLOCKS);
    this.blockMesh.count = 0;
    this.blockMesh.frustumCulled = false;
    this.blockMesh.layers.set(7);
    this.blockMesh.setColorAt(0, new THREE.Color(1, 1, 1));

    const cGeo = new THREE.ConeGeometry(0.24, 0.72, 6);
    const cMat = new THREE.MeshStandardMaterial({ color: '#ff5f1a', roughness: 0.45, metalness: 0.05 });
    this.coneMesh = new THREE.InstancedMesh(cGeo, cMat, MAX_CONES);
    this.coneMesh.count = 0;
    this.coneMesh.frustumCulled = false;
    this.coneMesh.layers.set(7);

    const fGeo = new THREE.BoxGeometry(0.36, 0.28, 0.24);
    const fMat = new THREE.MeshBasicMaterial({ color: '#ffb020' });
    this.beaconMesh = new THREE.InstancedMesh(fGeo, fMat, MAX_BEACONS);
    this.beaconMesh.count = 0;
    this.beaconMesh.frustumCulled = false;
    this.beaconMesh.layers.set(7);

    const pGeo = new THREE.PlaneGeometry(1, 1);
    pGeo.rotateX(-Math.PI * 0.5);
    const pMat = new THREE.MeshBasicMaterial({
      color: '#ffffff', transparent: true, opacity: 0.42, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    this.patchMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PATCHES);
    this.patchMesh.count = 0;
    this.patchMesh.frustumCulled = false;
    this.patchMesh.layers.set(7);
    this.patchMesh.setColorAt(0, new THREE.Color(1, 1, 1));

    this.group.add(this.blockMesh, this.coneMesh, this.beaconMesh, this.patchMesh);
    scene.add(this.group);
    this.disposables.push(bGeo, bMat, cGeo, cMat, fGeo, fMat, pGeo, pMat);
  }

  public clear(): void {
    this.hazards.length = 0;
    this.lastCenterChunk = -99999;
    this.blockMesh.count = 0;
    this.coneMesh.count = 0;
    this.beaconMesh.count = 0;
    this.patchMesh.count = 0;
  }

  /**
   * Rebuilds active obstacle window ahead/behind player and updates pooled InstancedMeshes.
   */
  public update(
    dt: number,
    playerD: number,
    mapId: string,
    loopIndex: number,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    route: any,
    travelDir: 1 | -1,
  ): string | null {
    this.blinkTime += dt;
    const centerChunk = Math.floor(playerD / CHUNK_LEN);
    const loopSeed = Math.imul(loopIndex + 1, 0x45d9f3b) ^ mapId.charCodeAt(0) * 131;

    if (centerChunk !== this.lastCenterChunk || mapId !== this.lastMapId || loopIndex !== this.lastLoop) {
      this.lastCenterChunk = centerChunk;
      this.lastMapId = mapId;
      this.lastLoop = loopIndex;
      this.rebuildWindow(centerChunk, mapId, loopIndex, loopSeed, route);
    }

    // Update pulsing amber warning beacons cleanly (Zero-GC)
    const blinkOn = Math.sin(this.blinkTime * 9.5) > -0.15;
    let nB = 0;
    if (blinkOn && route) {
      for (let i = 0; i < this.hazards.length; i++) {
        const h = this.hazards[i];
        if (h.kind === 'rockfall' || h.kind === 'patch' || nB >= MAX_BEACONS) continue;
        const a = route.heading(h.d);
        route.roadPoint(h.d, h.offset, h.kind === 'stalledCar' ? 1.0 : 2.35, this._tmpRoad);
        this._euler.set(0, -a, 0);
        this._quat.setFromEuler(this._euler);
        this._scale.set(h.kind === 'roadworks' ? 3.2 : 1.0, h.kind === 'roadworks' ? 1.8 : 0.7, 0.5);
        this._mat.compose(this._tmpRoad, this._quat, this._scale);
        this.beaconMesh.setMatrixAt(nB++, this._mat);
      }
    }
    this.beaconMesh.count = nB;
    this.beaconMesh.instanceMatrix.needsUpdate = true;

    // Return advance warning sign banner (150m ahead in travel direction!)
    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      const ahead = (h.d - playerD) * travelDir;
      if (ahead > 12 && ahead < 165) {
        return `${h.label} · ${Math.round(ahead)}M`;
      }
    }
    return null;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private rebuildWindow(centerChunk: number, mapId: string, loopIndex: number, loopSeed: number, route: any): void {
    this.hazards.length = 0;
    if (!route) return;
    const isDesert = (route.activeBiomeAt?.(centerChunk * CHUNK_LEN)?.desertSand ?? 0) > 0.5;
    const len = route.LENGTH ?? 132000;

    let nBlock = 0, nCone = 0, nPatch = 0;

    for (let c = centerChunk - 2; c <= centerChunk + 6; c++) {
      const dBase = c * CHUNK_LEN;
      if (dBase < 360 || (!route.isInfiniteMode?.() && dBase > len - 400)) continue;
      // Sparse density (~1 hazard every 4–5 chunks so driving stays exciting & fair!)
      const roll = hash2(c, loopSeed);
      if (roll > 0.24) continue;
      if (route.ranges?.(dBase + 40, route.tunnels, 30)) continue;

      const d = dBase + 40;
      const hw = typeof route.roadHalfWidthAt === 'function' ? route.roadHalfWidthAt(d) : 4.25;
      // Guarantee at least 1 clean drivable lane open on 1-lane narrow sections (skip hard blockers)
      if (hw < 3.4) continue;

      const kindRoll = hash2(c * 7 + 3, loopSeed + 19);
      const side: -1 | 1 = hash2(c * 13, loopSeed + 7) < 0.5 ? -1 : 1;
      let kind: ObstacleKind;
      let label: string;
      let offset = side * (hw * 0.52);
      let halfLen = 2.8;
      let halfWidth = 1.3;

      if (kindRoll < 0.20) {
        kind = 'roadworks'; label = 'ROADWORKS AHEAD'; halfLen = 4.2; halfWidth = Math.min(2.1, hw * 0.44);
        offset = side * (hw - halfWidth - 0.15);
      } else if (kindRoll < 0.38) {
        kind = 'rockfall'; label = 'ROCKFALL DEBRIS'; halfLen = 2.2; halfWidth = 1.35;
        offset = side * (hw - 1.3);
      } else if (kindRoll < 0.56) {
        kind = 'stalledCar'; label = 'STALLED VEHICLE'; halfLen = 2.3; halfWidth = 0.98;
        offset = side * (hw - 1.25);
      } else if (kindRoll < 0.72 && hw >= 4.0) {
        kind = 'chicane'; label = 'CHICANE SLALOM'; halfLen = 1.4; halfWidth = 1.65;
        offset = side * (hw * 0.48);
      } else if (kindRoll < 0.88) {
        kind = 'patch'; label = isDesert ? 'SAND DRIFT PATCH' : 'STANDING WATER'; halfLen = 6.5; halfWidth = hw * 0.55;
        offset = side * (hw * 0.35);
      } else {
        kind = 'convoy'; label = 'SLOW CONVOY'; halfLen = 4.8; halfWidth = 1.18;
        offset = side * (hw - 1.5);
      }

      this.hazards.push({ chunkIdx: c, kind, d, side, offset, halfLen, halfWidth, label, dodged: false, hit: false });
      const a = route.heading(d);
      this._euler.set(0, -a, 0);
      this._quat.setFromEuler(this._euler);

      const pushBlock = (sd: number, off: number, y: number, sx: number, sy: number, sz: number, hex: number) => {
        if (nBlock >= MAX_BLOCKS) return;
        route.roadPoint(sd, off, y, this._tmpRoad);
        this._scale.set(sx, sy, sz);
        this._mat.compose(this._tmpRoad, this._quat, this._scale);
        this.blockMesh.setMatrixAt(nBlock, this._mat);
        this._color.setHex(hex);
        this.blockMesh.setColorAt(nBlock, this._color);
        nBlock++;
      };
      const pushCone = (sd: number, off: number) => {
        if (nCone >= MAX_CONES) return;
        route.roadPoint(sd, off, 0.36, this._tmpRoad);
        this._scale.set(1, 1, 1);
        this._mat.compose(this._tmpRoad, this._quat, this._scale);
        this.coneMesh.setMatrixAt(nCone++, this._mat);
      };

      // Advance warning cone / triangle 140m before hazard (visible warning!)
      if (d - 135 > 120) pushCone(d - 135, side * (hw - 0.55));

      if (kind === 'roadworks') {
        pushBlock(d, offset, 0.55, halfWidth * 1.9, 1.05, 0.55, 0xf97316);
        pushBlock(d + 5.0, offset, 0.55, halfWidth * 1.9, 1.05, 0.55, 0xe2e8f0);
        for (let k = -2; k <= 2; k++) pushCone(d - 14 + k * 5.2, offset - side * (halfWidth * 0.65));
      } else if (kind === 'rockfall') {
        pushBlock(d, offset, 0.65, 1.85, 1.35, 1.7, isDesert ? 0xa6603b : 0x5d646e);
        pushBlock(d + 2.1, offset + side * 0.4, 0.42, 1.15, 0.85, 1.2, isDesert ? 0x8f5032 : 0x4b515a);
      } else if (kind === 'stalledCar') {
        pushBlock(d, offset, 0.58, 1.86, 0.92, 4.35, 0x334155);
        pushBlock(d - 0.2, offset, 1.18, 1.48, 0.52, 2.05, 0x475569);
        pushCone(d - 10.5, offset);
      } else if (kind === 'chicane') {
        pushBlock(d, offset, 0.56, halfWidth * 2, 1.1, 0.68, 0xe5e7eb);
        pushBlock(d + 16, -offset, 0.56, halfWidth * 2, 1.1, 0.68, 0xf59e0b);
        pushCone(d - 8, offset);
        pushCone(d + 8, -offset);
      } else if (kind === 'convoy') {
        pushBlock(d, offset, 1.45, 2.28, 2.75, 8.2, 0xd4d4d8);
        pushBlock(d + 4.8, offset, 1.05, 2.2, 1.95, 1.8, 0xb91c1c);
      } else if (kind === 'patch' && nPatch < MAX_PATCHES) {
        route.roadPoint(d, offset, 0.04, this._tmpRoad);
        this._scale.set(halfWidth * 2, 1, halfLen * 2);
        this._mat.compose(this._tmpRoad, this._quat, this._scale);
        this.patchMesh.setMatrixAt(nPatch, this._mat);
        this._color.setHex(isDesert ? 0xd9a15b : 0x1e3a5f);
        this.patchMesh.setColorAt(nPatch, this._color);
        nPatch++;
      }
    }

    this.blockMesh.count = nBlock;
    this.coneMesh.count = nCone;
    this.patchMesh.count = nPatch;
    this.blockMesh.instanceMatrix.needsUpdate = true;
    if (this.blockMesh.instanceColor) this.blockMesh.instanceColor.needsUpdate = true;
    this.coneMesh.instanceMatrix.needsUpdate = true;
    this.patchMesh.instanceMatrix.needsUpdate = true;
    if (this.patchMesh.instanceColor) this.patchMesh.instanceColor.needsUpdate = true;
    void mapId; void loopIndex;
  }

  /**
   * 120 Hz substep collision + puddle/sand grip modifier + clean Dodge bonus trigger!
   * Returns `{ dodged: boolean; label: string }`.
   */
  public checkSubstep(
    hzPhysics: SlicePhysics,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    route: any,
    crashEnabled: boolean,
    travelDir: 1 | -1,
  ): { dodgedLabel: string | null } {
    const pd = hzPhysics.roadS;
    const pl = hzPhysics.roadOffset;
    let grip = 1.0;
    let dodgedLabel: string | null = null;

    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      const dd = Math.abs(pd - h.d);
      const dl = Math.abs(pl - h.offset);

      if (h.kind === 'patch') {
        if (dd < h.halfLen && dl < h.halfWidth) {
          grip = (route?.activeBiomeAt?.(pd)?.desertSand ?? 0) > 0.5 ? 0.74 : 0.68;
        }
        continue;
      }

      // Award Obstacle Dodge / Near-Miss bonus once cleanly passed at speed!
      const passed = (pd - h.d) * travelDir > h.halfLen + 4;
      if (passed && !h.dodged && !h.hit && hzPhysics.speedKmh > 65) {
        h.dodged = true;
        dodgedLabel = 'OBSTACLE DODGE';
      }

      if (dd < h.halfLen + 1.4 && dl < h.halfWidth + 0.92 && !h.hit) {
        h.hit = true;
        if (!crashEnabled) continue;
        const side = Math.sign(pl - h.offset || -h.side);
        hzPhysics.roadOffset += side * clamp(h.halfWidth + 1.15 - dl, 0.35, 1.8);
        hzPhysics.fwdVel *= h.kind === 'roadworks' ? 0.78 : 0.56;
        hzPhysics.latVel += side * 3.8;
        hzPhysics.hoodDamaged = h.kind !== 'roadworks';
        if (hzPhysics.speedKmh >= 115 && h.kind !== 'roadworks') hzPhysics.wrecked = true;
        route?.roadPoint?.(h.d, h.offset, 0.6, this._tmpRoad);
        const hdg = route?.heading?.(pd) ?? 0;
        hzPhysics.recordImpact(
          Math.max(38, hzPhysics.speedKmh * 0.65),
          hzPhysics.speedKmh >= 55,
          hzPhysics.speedKmh >= 115,
          h.kind === 'stalledCar' || h.kind === 'convoy',
          side,
          this._tmpRoad.x, this._tmpRoad.y, this._tmpRoad.z,
          side * Math.cos(hdg), side * Math.sin(hdg),
          Math.max(3.5, hzPhysics.speedKmh / 5),
        );
      }
    }

    hzPhysics.surfaceGripMult = grip;
    return { dodgedLabel };
  }

  public dispose(): void {
    this.group.removeFromParent();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
